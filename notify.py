"""Outing reminders, email delivery and your own activity counts."""
import json
import os
import re
import urllib.request
from datetime import datetime, timedelta, timezone

from flask import abort, jsonify, render_template_string, request
from itsdangerous import BadSignature, URLSafeTimedSerializer

# Only outing notices are emailed.
EMAILED = r"^(You’re in:|Cancelled:|Reminder:|New request to join|The host )| was updated by the host\.$"


def india_now():
    return datetime.now(timezone(timedelta(hours=5, minutes=30))).replace(tzinfo=None)


def register(app, db, current_user):
    models = {m.class_.__name__: m.class_ for m in db.Model.registry.mappers}
    Plan, Notice, Post = models["Plan"], models["Notice"], models["CommunityPost"]

    class EmailPref(db.Model):
        user_id = db.Column(db.Integer, primary_key=True)
        address = db.Column(db.String(120), nullable=False)
        confirmed = db.Column(db.Boolean, nullable=False, default=False)
        last_id = db.Column(db.Integer, nullable=False, default=0)  # newest notice already handled

    class Reminder(db.Model):
        plan_id = db.Column(db.Integer, primary_key=True)
        user_id = db.Column(db.Integer, primary_key=True)

    def send_mail(to, subject, body):
        """Brevo's HTTPS API (free Render services block SMTP). True only if accepted."""
        message = {"sender": {"email": os.environ["MAIL_FROM"], "name": "ORBIA"},
                   "to": [{"email": to}], "subject": subject, "textContent": body}
        req = urllib.request.Request("https://api.brevo.com/v3/smtp/email", json.dumps(message).encode(),
                                     {"api-key": os.environ["BREVO_API_KEY"], "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=8):
                return True
        except OSError:
            app.logger.warning("email not sent", exc_info=True)
            return False

    app.extensions["send_mail"] = send_mail

    def ready():
        return all(os.environ.get(k) for k in ("BREVO_API_KEY", "MAIL_FROM", "APP_URL"))

    def signer():
        return URLSafeTimedSerializer(app.secret_key, salt="email")

    def link(user_id, address, action):
        return f"{os.environ['APP_URL'].rstrip('/')}/email/{action}/{signer().dumps([user_id, address])}"

    def remind(user_id=None):
        """One reminder per person per outing, within 24 hours of the start."""
        now = india_now()
        soon = Plan.query.filter(Plan.when > now.strftime("%Y-%m-%dT%H:%M"),
                                 Plan.when <= (now + timedelta(days=1)).strftime("%Y-%m-%dT%H:%M"))
        for plan in soon:
            going = {plan.host_id} | {j.user_id for j in plan.joins if j.status == "approved"}
            for uid in going if user_id is None else going & {user_id}:
                if not db.session.get(Reminder, (plan.id, uid)):
                    db.session.add(Reminder(plan_id=plan.id, user_id=uid))
                    app.extensions["notify"](uid, f"Reminder: {plan.title} is at {plan.when[11:]} on {plan.when[:10]}.")
        db.session.commit()

    def deliver():
        sent = 0
        for pref in EmailPref.query.filter_by(confirmed=True).all() if ready() else []:
            new = Notice.query.filter(Notice.user_id == pref.user_id, Notice.id > pref.last_id).order_by(Notice.id).all()
            if not new:
                continue
            lines = [n.text for n in new if re.search(EMAILED, n.text)]
            stop = f"\n\nStop these emails: {link(pref.user_id, pref.address, 'stop')}"
            if lines and not send_mail(pref.address, "ORBIA: your outings", "\n".join(lines) + stop):
                continue  # kept for the next run
            pref.last_id = new[-1].id
            db.session.commit()
            sent += bool(lines)
        return sent

    @app.before_request
    def reminders_on_visit():  # works even without a scheduler
        if request.path == "/api/inbox" and current_user():
            remind(current_user().id)

    @app.post("/tasks/run")
    def run_tasks():
        key = os.environ.get("CRON_KEY")
        if not key or request.headers.get("X-Cron-Key") != key:
            abort(404)
        remind()
        return jsonify({"emails": deliver()})

    def me():
        return current_user() or abort(401)

    def state(user):
        pref = db.session.get(EmailPref, user.id)
        return jsonify({"available": ready(), "address": pref.address if pref else "",
                        "confirmed": bool(pref and pref.confirmed)})

    @app.get("/api/email")
    def email_state():
        return state(me())

    @app.post("/api/email")
    def set_email():
        user = me()
        address = str(request.get_json().get("address", "")).strip()[:120]
        if not address:
            EmailPref.query.filter_by(user_id=user.id).delete()
            db.session.commit()
            return state(user)
        if not re.fullmatch(r"[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+", address):
            return jsonify({"error": "Enter a valid email address."}), 400
        if not ready():
            return jsonify({"error": "Email isn’t set up on this server yet."}), 503
        if not send_mail(address, "Confirm your ORBIA email", f"Confirm: {link(user.id, address, 'confirm')}\n\n"
                         "If you didn’t ask for this, ignore it."):
            return jsonify({"error": "The email couldn’t be sent. Try again later."}), 502
        db.session.merge(EmailPref(user_id=user.id, address=address, confirmed=False))
        db.session.commit()
        return state(user)

    page = """<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>ORBIA email</title>
<body style="font:16px system-ui;max-width:420px;margin:auto;padding:24px">
{% if done %}<p>{{done}}</p>{% else %}<form method=post><button>{{label}}</button></form>{% endif %}<p><a href="/">Open ORBIA</a>"""

    @app.route("/email/<any(confirm, stop):action>/<token>", methods=["GET", "POST"])
    def email_link(action, token):  # a button, so mail scanners that open links change nothing
        try:
            user_id, address = signer().loads(token, max_age=3 * 86400 if action == "confirm" else None)
        except BadSignature:
            return render_template_string(page, done="This link has expired or isn’t valid.")
        pref = db.session.get(EmailPref, user_id)
        if not pref or pref.address != address:
            return render_template_string(page, done="This link is no longer in use.")
        if request.method == "GET":
            return render_template_string(page, done="", label="Confirm email" if action == "confirm" else "Stop emails")
        if action == "confirm":
            newest = Notice.query.filter_by(user_id=user_id).order_by(Notice.id.desc()).first()
            pref.confirmed, pref.last_id = True, newest.id if newest else 0
        else:
            db.session.delete(pref)
        db.session.commit()
        return render_template_string(page, done="Email confirmed." if action == "confirm" else "Emails stopped.")

    @app.get("/api/activity")
    def activity():
        user = me()
        Join = models["Join"]
        return jsonify({"attended": Join.query.filter_by(user_id=user.id, status="attended").count(),
                        "hosted": Plan.query.filter(Plan.host_id == user.id,
                                                    Plan.when <= india_now().strftime("%Y-%m-%dT%H:%M")).count(),
                        "posts": Post.query.filter_by(user_id=user.id).count()})