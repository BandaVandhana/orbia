"""Corner profile, thoughts, communities and memories."""
import re

from flask import abort, jsonify, request


def register(app, db, current_user):
    class Corner(db.Model):
        user_id = db.Column(db.ForeignKey("user.id"), primary_key=True)
        bio = db.Column(db.String(200), nullable=False, default="")
        color = db.Column(db.String(7), nullable=False, default="")
        found = db.Column(db.Boolean, nullable=False, default=False)

    class Membership(db.Model):
        user_id = db.Column(db.ForeignKey("user.id"), primary_key=True)
        name = db.Column(db.String(50), primary_key=True)

    class Thought(db.Model):
        id = db.Column(db.Integer, primary_key=True)
        user_id = db.Column(db.ForeignKey("user.id"), nullable=False, index=True)
        text = db.Column(db.String(1000), nullable=False)
        vis = db.Column(db.String(20), nullable=False)

    class Memory(db.Model):
        id = db.Column(db.Integer, primary_key=True)
        user_id = db.Column(db.ForeignKey("user.id"), nullable=False, index=True)
        topic = db.Column(db.String(30), nullable=False)
        title = db.Column(db.String(80), nullable=False)
        note = db.Column(db.String(1000), nullable=False, default="")

    # Called by plans.py when someone marks a plan attended.
    app.extensions["remember"] = lambda user, plan: db.session.add(
        Memory(user_id=user.id, topic=plan.topic, title=plan.title))

    def me():
        return current_user() or abort(401)

    def profile(user):
        row = db.session.get(Corner, user.id)
        if not row:
            row = Corner(user_id=user.id, bio="", color="", found=False)
            db.session.add(row)
        return row

    def everything(user):
        row = db.session.get(Corner, user.id)
        return jsonify({
            "bio": row.bio if row else "",
            "color": row.color if row else "",
            "found": bool(row and row.found),
            "joined": [m.name for m in Membership.query.filter_by(user_id=user.id)],
            "posts": [{"id": t.id, "text": t.text, "vis": t.vis}
                      for t in Thought.query.filter_by(user_id=user.id).order_by(Thought.id.desc())],
            "mem": [{"id": m.id, "t": m.topic, "title": m.title, "note": m.note}
                    for m in Memory.query.filter_by(user_id=user.id).order_by(Memory.id.desc())],
        })

    def owned(model, item_id, user):
        item = db.session.get(model, item_id)
        if not item or item.user_id != user.id:
            abort(404)
        return item

    @app.get("/api/corner")
    def get_corner():
        return everything(me())

    @app.post("/api/corner/<action>")
    def change_corner(action):
        user = me()
        data = request.get_json()
        text = str(data.get("text", "")).strip()
        if action == "bio":
            profile(user).bio = text[:200]
        elif action == "color" and (text == "" or re.fullmatch(r"#[0-9a-fA-F]{6}", text)):
            profile(user).color = text
        elif action == "found":
            profile(user).found = data.get("value") is True
        elif action == "community" and 0 < len(text) <= 50:
            row = db.session.get(Membership, (user.id, text))
            if row:
                db.session.delete(row)
            else:
                db.session.add(Membership(user_id=user.id, name=text))
        elif action == "thought" and text and data.get("vis") in ("Only me", "My communities", "Public"):
            db.session.add(Thought(user_id=user.id, text=text[:1000], vis=data["vis"]))
        elif action == "delete-thought":
            db.session.delete(owned(Thought, data.get("id"), user))
        elif action == "memory":
            owned(Memory, data.get("id"), user).note = text[:1000]
        else:
            abort(400)
        db.session.commit()
        return everything(user)