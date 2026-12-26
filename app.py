import json, os, re, secrets
from datetime import date
from flask import Flask, abort, flash, redirect, render_template_string, request, session, url_for
from flask_sqlalchemy import SQLAlchemy
from werkzeug.security import check_password_hash, generate_password_hash

app = Flask(__name__)
app.config.update(
    SECRET_KEY=os.environ.get("SECRET_KEY") or secrets.token_hex(32),
    SQLALCHEMY_DATABASE_URI=os.environ.get("DATABASE_URL", "sqlite:///orbia.db"),
    SESSION_COOKIE_SAMESITE="Lax",
)
db = SQLAlchemy(app)
PRESETS = ["Photography", "Books", "Board games", "Art", "Nature", "Food"]

user_interest = db.Table(
    "user_interest",
    db.Column("user_id", db.ForeignKey("user.id"), primary_key=True),
    db.Column("interest_id", db.ForeignKey("interest.id"), primary_key=True),
)

class Interest(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(30), unique=True, nullable=False)

class User(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(20), unique=True, nullable=False)
    name = db.Column(db.String(60), nullable=False)
    dob = db.Column(db.Date, nullable=False)  # private: never show to others
    password_hash = db.Column(db.String(256), nullable=False)
    interests = db.relationship(Interest, secondary=user_interest)

def age(dob):
    t = date.today()
    return t.year - dob.year - ((t.month, t.day) < (dob.month, dob.day))

PAGE = """<!doctype html><meta name=viewport content="width=device-width,initial-scale=1">
<title>ORBIA</title><style>:root{--bg:#e5e6dc;--ink:#2f3a36;--line:#cfd3c6;--acc:#4a7262;--on:#f3f2e9;color-scheme:light}:root[data-theme=dark]{--bg:#1d2125;--ink:#e7e9e4;--line:#3a4147;--acc:#a3c9b5;--on:#16211c;color-scheme:dark}
body{font:16px system-ui;background:var(--bg);color:var(--ink);max-width:420px;margin:auto;padding:16px}a{color:var(--ink)}nav{display:flex;gap:16px;align-items:center}nav button{width:auto;margin-left:auto}
input,button,.btn{font:inherit;width:100%;box-sizing:border-box;padding:12px 16px;margin:6px 0;border-radius:999px;border:1px solid var(--line);background:var(--bg);color:var(--ink)}
button,.btn{background:var(--acc);color:var(--on);cursor:pointer}.btn{display:block;text-align:center;text-decoration:none}label.c{display:inline-block;margin:4px 10px 4px 0}label.c input{width:auto}</style>
<script>function mode(m){document.documentElement.dataset.theme=m;try{localStorage.setItem('mode',m)}catch(e){}}try{mode(localStorage.getItem('mode')||'light')}catch(e){}</script>
<nav><a href="/">ORBIA</a>{% if not session.uid %}<a href="/signup">Sign up</a><a href="/login">Log in</a>{% endif %}<button type=button onclick="mode(document.documentElement.dataset.theme=='dark'?'light':'dark')">Light / Dark</button></nav>
<h1>ORBIA</h1>{% for m in get_flashed_messages() %}<p><b>{{m}}</b></p>{% endfor %}
{% if page == 'land' %}<h2>A place to be yourself.<br>A place to find your people.</h2>
<p>Your own corner, communities you relate to and plans you can join, at your own pace.</p>
<a class=btn href="/signup">Sign up</a><a class=btn href="/login">Log in</a>
{% else %}<form method=post><input type=hidden name=csrf value="{{session.csrf}}">
{% if page == 'signup' %}<h2>Create your account</h2>
<input name=username placeholder=Username required><input name=name placeholder=Name required>
<label>Date of birth<input name=dob type=date required></label>
<input name=password type=password placeholder="Password (8+ characters)" required><button>Sign up</button>
{% elif page == 'login' %}<h2>Log in</h2><input name=username placeholder=Username required>
<input name=password type=password placeholder=Password required><button>Log in</button>
{% else %}<h2>Hi {{user.name}}, what do you love?</h2>
{% for i in options %}<label class=c><input type=checkbox name=interest value="{{i}}" {{'checked' if i in mine}}> {{i}}</label>{% endfor %}
<input name=own maxlength=30 placeholder="Type your own, e.g. Pottery"><button>Save interests</button>{% endif %}</form>
{% if page == 'signup' %}<a href="{{url_for('login')}}">I already have an account</a>
{% elif page == 'login' %}<a href="{{url_for('signup')}}">Create an account</a>
{% else %}<form method=post action="{{url_for('logout')}}"><input type=hidden name=csrf value="{{session.csrf}}"><button>Log out</button></form>{% endif %}{% endif %}"""

def show(page, **kw):
    return render_template_string(PAGE, page=page, **kw)

@app.before_request
def csrf():
    session.setdefault("csrf", secrets.token_hex(16))
    if request.method == "POST":
        submitted = (request.get_json(silent=True) or {}).get("csrf") if request.is_json else request.form.get("csrf")
        if submitted != session["csrf"]:
            abort(400)

def app_page(user=None):
    data = {
        "user": user.username,
        "name": user.name,
        "csrf": session["csrf"],
        "interests": [interest.name for interest in user.interests],
    } if user else {"user": None, "csrf": session["csrf"]}
    with open(os.path.join(app.root_path, "landing.html"), encoding="utf-8") as f:
        page = f.read()
    safe = json.dumps(data).replace("<", "\\u003c")
    return page.replace("<script>", f"<script>window.ORBIA={safe}</script>\n<script>", 1)

def sign_in(user):
    session.clear()
    session["uid"] = user.id

@app.route("/signup", methods=["GET", "POST"])
def signup():
    if request.method == "POST":
        f = request.form
        username = f.get("username", "").strip().lower()
        name = f.get("name", "").strip()[:60]
        try:
            dob = date.fromisoformat(f.get("dob", ""))
        except ValueError:
            dob = None
        if not re.fullmatch(r"[a-z0-9_]{3,20}", username):
            flash("Username: 3-20 letters, numbers or _")
        elif not name or not dob:
            flash("Enter your name and date of birth")
        elif age(dob) < 18:
            flash("You need to be 18 or older")
        elif len(f.get("password", "")) < 8:
            flash("Password needs 8+ characters")
        elif User.query.filter_by(username=username).first():
            flash("That username is taken")
        else:
            user = User(username=username, name=name, dob=dob,
                        password_hash=generate_password_hash(f["password"]))
            db.session.add(user)
            db.session.commit()
            sign_in(user)
            return redirect(url_for("home"))
    return show("signup")

@app.route("/login", methods=["GET", "POST"])
def login():
    if request.method == "POST":
        user = User.query.filter_by(username=request.form.get("username", "").strip().lower()).first()
        if user and check_password_hash(user.password_hash, request.form.get("password", "")):
            sign_in(user)
            return redirect(url_for("home"))
        flash("Wrong username or password")
    return show("login")

@app.route("/")
def home():
    return app_page(db.session.get(User, session.get("uid", 0)))

@app.post("/logout")
def logout():
    session.clear()
    return redirect(url_for("login"))

@app.route("/interests", methods=["GET", "POST"])
def interests():
    user = db.session.get(User, session.get("uid", 0))
    if not user:
        return {"error": "Login required"}, 401

    if request.method == "POST":
        names = request.get_json(silent=True).get("names", [])
        if not isinstance(names, list):
            return {"error": "names must be a list"}, 400

        cleaned = []
        for name in names:
            if not isinstance(name, str):
                continue
            name = name.strip()[:30]
            if name and name not in cleaned:
                cleaned.append(name)
        if len(cleaned) > 20:
            return {"error": "Choose up to 20 interests"}, 400

        for name in cleaned:
            interest = Interest.query.filter(db.func.lower(Interest.name) == name.lower()).first()
            if not interest:
                interest = Interest(name=name)
                db.session.add(interest)
                db.session.flush()
            if interest not in user.interests:
                user.interests.append(interest)
        user.interests[:] = [interest for interest in user.interests if interest.name.lower() in {name.lower() for name in cleaned}]
        db.session.commit()

    return {"names": [interest.name for interest in user.interests]}

with app.app_context():
    db.create_all()
    for name in PRESETS:
        if not Interest.query.filter(db.func.lower(Interest.name) == name.lower()).first():
            db.session.add(Interest(name=name))
    db.session.commit()

if __name__ == "__main__":
    app.run(debug=os.environ.get("FLASK_DEBUG") == "1")
