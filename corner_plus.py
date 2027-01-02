"""Thought editing, hand-written memories, comment controls and visitor previews."""
import re
from datetime import date

from flask import abort, jsonify, request


def register(app, db, current_user):
    models = {m.class_.__name__: m.class_ for m in db.Model.registry.mappers}
    Corner, Thought, Memory, MemoryDate, MemoryShare, Photo, Style = (models[n] for n in
        ("Corner", "Thought", "Memory", "MemoryDate", "MemoryShare", "Photo", "Style"))

    class CornerPref(db.Model):
        user_id = db.Column(db.Integer, primary_key=True)
        comments = db.Column(db.Boolean, nullable=False, default=True)

    def me():
        return current_user() or abort(401)

    def allows_comments(user_id):
        row = db.session.get(CornerPref, user_id)
        return row.comments if row else True

    app.extensions["allows_comments"] = allows_comments

    @app.before_request
    def comments_off():
        found = re.fullmatch(r"/api/thoughts/(\d+)/comment", request.path)
        if found and request.method == "POST":
            user = me()
            thought = db.session.get(Thought, int(found[1]))
            if thought and thought.user_id != user.id and not allows_comments(thought.user_id):
                return jsonify({"error": "Comments are turned off on this corner."}), 403
        return None

    @app.route("/api/corner-prefs", methods=["GET", "POST"])
    def prefs():
        user = me()
        if request.method == "POST":
            db.session.merge(CornerPref(user_id=user.id, comments=request.get_json().get("comments") is True))
            db.session.commit()
        return jsonify({"comments": allows_comments(user.id)})

    @app.get("/api/corner-preview/<any(public, community):audience>")
    def preview(audience):
        user = me()
        allowed = ("Public",) if audience == "public" else ("Public", "My communities")
        corner = db.session.get(Corner, user.id)
        style = db.session.get(Style, user.id)
        shared = {s.memory_id for s in MemoryShare.query.filter(MemoryShare.vis.in_(allowed))}
        return jsonify({
            "visible": bool(corner and corner.found), "id": user.id, "name": user.name,
            "interests": [i.name for i in user.interests],
            "theme": style.theme if style else "sage", "avatar": bool(style and style.avatar), "bio": corner.bio if corner else "",
            "posts": [t.text for t in Thought.query.filter(Thought.user_id == user.id, Thought.vis.in_(allowed))],
            "memories": [m.title for m in Memory.query.filter_by(user_id=user.id) if m.id in shared]})

    @app.post("/api/thought-edit/<int:thought_id>")
    def edit_thought(thought_id):
        user = me()
        thought = db.session.get(Thought, thought_id)
        if not thought or thought.user_id != user.id:
            abort(404)
        data = request.get_json()
        text = str(data.get("text", "")).strip()[:1000]
        if not text or data.get("vis") not in ("Only me", "My communities", "Public"):
            return jsonify({"error": "Write something and pick who can see it."}), 400
        thought.text, thought.vis = text, data["vis"]
        db.session.commit()
        return jsonify({"ok": True})

    @app.post("/api/memory-new")
    def new_memory():
        user = me()
        data = request.get_json()
        title = str(data.get("title", "")).strip()[:80]
        if not title:
            return jsonify({"error": "Give your memory a title."}), 400
        try:
            day = date.fromisoformat(data.get("day") or date.today().isoformat())
        except (TypeError, ValueError):
            return jsonify({"error": "That date isn’t valid."}), 400
        memory = Memory(user_id=user.id, topic="Personal", title=title, note=str(data.get("note", "")).strip()[:1000])
        db.session.add(memory)
        db.session.flush()  # the date row is created here, then corrected
        db.session.get(MemoryDate, memory.id).day = day
        db.session.commit()
        return jsonify({"ok": True})

    @app.get("/api/previews")
    def previews():
        viewer = me()
        Block = models["Block"]
        result = {}
        for corner in Corner.query.filter(Corner.found.is_(True), Corner.user_id != viewer.id):
            other = corner.user_id
            if (app.extensions["is_suspended"](other) or db.session.get(Block, (viewer.id, other))
                    or db.session.get(Block, (other, viewer.id))):
                continue
            style = db.session.get(Style, other)
            result[other] = {"bio": corner.bio[:90], "theme": style.theme if style else "sage",
                             "avatar": bool(style and style.avatar),
                             "thoughts": [t.text[:80] for t in Thought.query.filter_by(user_id=other, vis="Public")
                                          .order_by(Thought.id.desc()).limit(1)]}
        return jsonify({"previews": result})