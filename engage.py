"""Notification preferences, tester feedback and aggregate engagement numbers."""
import os
import re
from datetime import date, timedelta

from flask import abort, jsonify, render_template_string, request, session

# Outing notices (approvals, cancellations, changes) are always delivered.
KINDS = {"Messages": r"message", "Connections": r"connect", "Comments": r"comment",
         "Communities": r"replied to your post|joined your community|New outing in|^New posts in",
         "Reminders": r"^Reminder:"}


def register(app, db, current_user):
    class NoticePref(db.Model):
        user_id = db.Column(db.Integer, primary_key=True)
        muted = db.Column(db.String(80), nullable=False, default="")

    class Visit(db.Model):  # one row per person per day, nothing about what they did
        user_id = db.Column(db.Integer, primary_key=True)
        day = db.Column(db.Date, primary_key=True)

    class Feedback(db.Model):
        id = db.Column(db.Integer, primary_key=True)
        user_id = db.Column(db.Integer, nullable=False)
        rating = db.Column(db.Integer, nullable=False)
        text = db.Column(db.String(600), nullable=False)
        day = db.Column(db.Date, nullable=False, default=date.today)

    def muted(user_id, text):
        row = db.session.get(NoticePref, user_id)
        off = row.muted.split(",") if row else []
        return any(k in off and re.search(p, text, re.I) for k, p in KINDS.items())

    app.extensions["muted"] = muted

    def me():
        return current_user() or abort(401)

    @app.before_request
    def visit():
        user = current_user() if request.path == "/api/me" else None
        if user and not db.session.get(Visit, (user.id, date.today())):
            db.session.add(Visit(user_id=user.id, day=date.today()))
            db.session.commit()

    def prefs(user):
        row = db.session.get(NoticePref, user.id)
        off = row.muted.split(",") if row else []
        return jsonify({"prefs": {k: k not in off for k in KINDS}})

    @app.get("/api/prefs")
    def get_prefs():
        return prefs(me())

    @app.post("/api/prefs")
    def set_prefs():
        user, data = me(), request.get_json()
        db.session.merge(NoticePref(user_id=user.id, muted=",".join(k for k in KINDS if data.get(k) is False)))
        db.session.commit()
        return prefs(user)

    @app.post("/api/feedback")
    def feedback():
        user, data = me(), request.get_json()
        text, rating = str(data.get("text", "")).strip()[:600], str(data.get("rating", ""))
        if not text or rating not in ("1", "2", "3", "4", "5"):
            return jsonify({"error": "Add a rating and a few words."}), 400
        if Feedback.query.filter_by(user_id=user.id, day=date.today()).count() >= 5:
            return jsonify({"error": "That’s enough for today. Thank you."}), 429
        db.session.add(Feedback(user_id=user.id, rating=int(rating), text=text))
        db.session.commit()
        return jsonify({"ok": True})

    page = """<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>Metrics</title>
<body style="font:16px system-ui;max-width:640px;margin:auto;padding:20px"><h1>Engagement</h1>
<table>{% for k, v in numbers %}<tr><td>{{k}}</td><td><b>{{v}}</b></td></tr>{% endfor %}</table>
<h2>Feedback</h2>{% for f in notes %}<p>{{f.day}} · {{f.rating}}/5<br>{{f.text}}</p>{% else %}<p>None yet.</p>{% endfor %}"""

    @app.get("/admin/metrics")
    def metrics():
        user = current_user()
        admins = os.environ.get("ADMIN_USERS", "").lower().replace(" ", "").split(",")
        if not user or user.username not in admins:
            abort(404)
        t = db.metadata.tables
        people = lambda table, column="user_id": db.session.execute(
            db.select(db.func.count(db.distinct(t[table].c[column])))).scalar()
        seen = {}
        for v in Visit.query:
            seen.setdefault(v.user_id, set()).add(v.day)

        def returned(n):  # of those first seen at least n days ago, who was back exactly n days later
            due = [(min(d), d) for d in seen.values() if min(d) <= date.today() - timedelta(days=n)]
            back = sum(first + timedelta(days=n) in d for first, d in due)
            return f"{back} of {len(due)}"

        week = Visit.query.filter(Visit.day > date.today() - timedelta(days=7))
        days = db.session.query(Visit.user_id).group_by(Visit.user_id).having(db.func.count() > 1)
        numbers = [("Accounts", people("user", "id")), ("Chose interests", people("user_interest")),
                   ("Joined a community", people("membership")), ("Hosted an outing", people("plan", "host_id")),
                   ("Asked to join an outing", people("join")),
                   ("Active today", Visit.query.filter_by(day=date.today()).count()),
                   ("Active in last 7 days", len({v.user_id for v in week})),
                   ("Active in last 30 days", db.session.query(Visit.user_id).filter(
                       Visit.day > date.today() - timedelta(days=30)).distinct().count()),
                   ("Returned the next day", returned(1)), ("Returned after 7 days", returned(7)),
                   ("Outings attended", db.session.execute(db.select(db.func.count()).select_from(t["join"]).where(
                       t["join"].c.status == "attended")).scalar()),
                   ("Came back on another day", days.count())]
        return render_template_string(page, numbers=numbers, notes=Feedback.query.order_by(Feedback.id.desc()).limit(100))