"""Corner profile, thoughts, communities and memories."""
import base64
import io
import re

from flask import Response, abort, jsonify, request
from PIL import Image, ImageOps

MAX_PHOTOS, MAX_UPLOAD = 4, 8_000_000


def clean_jpeg(data_url):
    """Re-encode the upload so location and other hidden metadata are dropped."""
    try:
        raw = base64.b64decode(str(data_url).split(",", 1)[1], validate=True)
        image = Image.open(io.BytesIO(raw))
        image = ImageOps.exif_transpose(image).convert("RGB")
        image.thumbnail((1280, 1280))
    except Exception:  # anything that is not a readable, sensibly sized picture
        return None
    out = io.BytesIO()
    image.save(out, "JPEG", quality=82)
    return out.getvalue()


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

    class Photo(db.Model):
        id = db.Column(db.Integer, primary_key=True)
        memory_id = db.Column(db.ForeignKey("memory.id"), nullable=False, index=True)
        user_id = db.Column(db.ForeignKey("user.id"), nullable=False)
        data = db.Column(db.LargeBinary, nullable=False)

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
            "mem": [{"id": m.id, "t": m.topic, "title": m.title, "note": m.note,
                     "photos": [p.id for p in Photo.query.filter_by(memory_id=m.id)]}
                    for m in Memory.query.filter_by(user_id=user.id).order_by(Memory.id.desc())],
        })

    def owned(model, item_id, user):
        item = db.session.get(model, item_id)
        if not item or item.user_id != user.id:
            abort(404)
        return item

    @app.get("/api/photos/<int:photo_id>")
    def photo(photo_id):
        item = owned(Photo, photo_id, me())
        return Response(item.data, mimetype="image/jpeg", headers={"Cache-Control": "private, no-store"})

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
            elif app.extensions["is_banned"](user.id, text):
                return jsonify({"error": "A moderator removed you from this community."}), 403
            else:
                db.session.add(Membership(user_id=user.id, name=text))
        elif action == "thought" and text and data.get("vis") in ("Only me", "My communities", "Public"):
            db.session.add(Thought(user_id=user.id, text=text[:1000], vis=data["vis"]))
        elif action == "delete-thought":
            db.session.delete(owned(Thought, data.get("id"), user))
        elif action == "memory":
            owned(Memory, data.get("id"), user).note = text[:1000]
        elif action == "photo":
            memory = owned(Memory, data.get("id"), user)
            if Photo.query.filter_by(memory_id=memory.id).count() >= MAX_PHOTOS:
                return jsonify({"error": "Up to 4 photos per memory."}), 400
            if len(str(data.get("image", ""))) > MAX_UPLOAD:
                return jsonify({"error": "That photo is too large (about 5 MB max)."}), 400
            jpeg = clean_jpeg(data.get("image"))
            if not jpeg:
                return jsonify({"error": "That file is not a photo we can read."}), 400
            db.session.add(Photo(memory_id=memory.id, user_id=user.id, data=jpeg))
        elif action == "delete-photo":
            db.session.delete(owned(Photo, data.get("id"), user))
        else:
            abort(400)
        db.session.commit()
        return everything(user)