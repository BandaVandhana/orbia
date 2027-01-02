import os
import re
import secrets
import time
from datetime import date

from flask import Flask, abort, jsonify, request, send_from_directory, session
from flask_sqlalchemy import SQLAlchemy
from werkzeug.security import check_password_hash, generate_password_hash

from corner import register as register_corner
from plans import register as register_plans
from social import register as register_social
from connections import register as register_connections
from communities import register as register_communities
from outings import register as register_outings
from memories import register as register_memories
from account import register as register_account
from corner_plus import register as register_corner_plus
from engage import register as register_engage
from hardening import register as register_hardening
from migrate import upgrade
from notify import register as register_notify

app = Flask(__name__)
app.config.update(
    SECRET_KEY=os.environ.get("SECRET_KEY") or secrets.token_hex(32),
    SQLALCHEMY_DATABASE_URI=os.environ.get("DATABASE_URL", "sqlite:///orbia.db"),
    SESSION_COOKIE_SAMESITE="Lax",
)
app.config["SQLALCHEMY_ENGINE_OPTIONS"] = {"pool_pre_ping": True}
db = SQLAlchemy(app)
PRESETS = ["Photography", "Books", "Board games", "Art", "Nature", "Food"]
FRONTEND_DIST = os.path.join(app.root_path, "frontend", "dist")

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
    dob = db.Column(db.Date, nullable=False)
    password_hash = db.Column(db.String(256), nullable=False)
    interests = db.relationship(Interest, secondary=user_interest)


def age(dob):
    today = date.today()
    return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))


def current_user():
    user = db.session.get(User, session.get("uid", 0))
    if user and app.extensions["is_suspended"](user.id):
        session.pop("uid", None)
        return None
    return user


# Login limit: 5 wrong passwords for one username (20 from one address) locks for 15 minutes.
# Kept in memory, so it resets on restart and isn't shared between server processes.
FAILS = {}
WINDOW = 15 * 60


def too_many(key, limit):
    recent = [t for t in FAILS.get(key, []) if time.time() - t < WINDOW]
    FAILS[key] = recent
    return len(recent) >= limit


def user_payload(user):
    return {
        "user": user.username,
        "name": user.name,
        "interests": [interest.name for interest in user.interests],
    }


def sign_in(user):
    session.clear()
    session["uid"] = user.id
    session["csrf"] = secrets.token_hex(16)


@app.before_request
def csrf():
    session.setdefault("csrf", secrets.token_hex(16))
    if request.method == "POST" and request.path.startswith("/api/"):
        body = request.get_json(silent=True) or {}
        if not isinstance(body, dict) or body.get("csrf") != session["csrf"]:
            abort(400)


@app.get("/api/me")
def me():
    user = current_user()
    if not user:
        return jsonify({"user": None, "csrf": session["csrf"]})
    payload = user_payload(user)
    payload["csrf"] = session["csrf"]
    return jsonify(payload)


@app.post("/api/signup")
def signup():
    data = request.get_json(silent=True) or {}
    username = str(data.get("username", "")).strip().lower()
    name = str(data.get("name", "")).strip()[:60]
    password = str(data.get("password", ""))
    try:
        dob = date.fromisoformat(str(data.get("dob", "")))
    except ValueError:
        dob = None

    if not re.fullmatch(r"[a-z][a-z0-9_]{2,19}", username):
        return jsonify({"error": "Username: 3-20 characters, starting with a letter; only letters, numbers and _."}), 400
    if not name or not dob:
        return jsonify({"error": "Enter your name and date of birth."}), 400
    if age(dob) < 18:
        return jsonify({"error": "You need to be 18 or older."}), 400
    if not (8 <= len(password) <= 64 and re.search(r"[A-Za-z]", password) and re.search(r"[0-9]", password)):
        return jsonify({"error": "Password: 8-64 characters with at least one letter and one number."}), 400
    if User.query.filter_by(username=username).first():
        return jsonify({"error": "That username is taken."}), 409

    user = User(
        username=username,
        name=name,
        dob=dob,
        password_hash=generate_password_hash(password),
    )
    db.session.add(user)
    db.session.commit()
    sign_in(user)
    payload = user_payload(user)
    payload["csrf"] = session["csrf"]
    return jsonify(payload), 201


@app.post("/api/login")
def login():
    data = request.get_json(silent=True) or {}
    username = str(data.get("username", "")).strip().lower()
    by_user, by_ip = (request.remote_addr, username[:20]), request.remote_addr
    if too_many(by_user, 5) or too_many(by_ip, 20):
        return jsonify({"error": "Too many attempts. Try again in 15 minutes."}), 429
    user = User.query.filter_by(username=username).first()
    if not user or not check_password_hash(user.password_hash, str(data.get("password", ""))):
        FAILS[by_user].append(time.time())
        FAILS[by_ip].append(time.time())
        return jsonify({"error": "Wrong username or password."}), 401
    if app.extensions["is_suspended"](user.id):
        return jsonify({"error": "This account is suspended."}), 403
    FAILS.pop(by_user, None)
    sign_in(user)
    payload = user_payload(user)
    payload["csrf"] = session["csrf"]
    return jsonify(payload)


@app.post("/api/logout")
def logout():
    session.clear()
    session["csrf"] = secrets.token_hex(16)
    return jsonify({"user": None, "csrf": session["csrf"]})


@app.route("/api/interests", methods=["GET", "POST"])
def interests():
    user = current_user()
    if not user:
        return jsonify({"error": "Login required"}), 401

    if request.method == "POST":
        data = request.get_json(silent=True) or {}
        names = data.get("names", [])
        if not isinstance(names, list):
            return jsonify({"error": "names must be a list"}), 400

        cleaned = []
        for name in names:
            if not isinstance(name, str):
                continue
            name = name.strip()[:30]
            if name and name not in cleaned:
                cleaned.append(name)
        if len(cleaned) > 20:
            return jsonify({"error": "Choose up to 20 interests"}), 400

        selected = []
        for name in cleaned:
            interest = Interest.query.filter(db.func.lower(Interest.name) == name.lower()).first()
            if not interest:
                interest = Interest(name=name)
                db.session.add(interest)
                db.session.flush()
            selected.append(interest)
        user.interests[:] = selected
        db.session.commit()

    return jsonify({"names": [interest.name for interest in user.interests], "presets": PRESETS})


@app.route("/", defaults={"path": ""})
@app.route("/<path:path>")
def frontend(path):
    if path and os.path.isfile(os.path.join(FRONTEND_DIST, path)):
        return send_from_directory(FRONTEND_DIST, path)
    index = os.path.join(FRONTEND_DIST, "index.html")
    if os.path.isfile(index):
        return send_from_directory(FRONTEND_DIST, "index.html")
    return (
        "React build not found. Run `cd frontend && npm install && npm run dev`, "
        "or run `npm run build` for Flask to serve the production build.",
        503,
    )


app.extensions["user_model"] = User
register_plans(app, db, current_user)
register_corner(app, db, current_user)
register_social(app, db, current_user)
register_connections(app, db, current_user)
register_communities(app, db, current_user)
register_outings(app, db, current_user)
register_memories(app, db, current_user)
register_account(app, db, current_user)
register_corner_plus(app, db, current_user)
register_engage(app, db, current_user)
register_notify(app, db, current_user)
register_hardening(app)

with app.app_context():
    upgrade(db)
    for name in PRESETS:
        if not Interest.query.filter(db.func.lower(Interest.name) == name.lower()).first():
            db.session.add(Interest(name=name))
    db.session.commit()


if __name__ == "__main__":
    app.run(debug=os.environ.get("FLASK_DEBUG") == "1")