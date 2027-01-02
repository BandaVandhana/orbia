"""Public corners, thought visibility, reactions, comments, images and memory dates."""
from datetime import date

from flask import Response, abort, jsonify, request
from sqlalchemy import delete, event

from corner import clean_jpeg

LAYOUTS, THEMES = ("stack", "grid", "journal"), ("sage", "lavender", "peach", "sky")


def register(app, db, current_user):
    models = {m.class_.__name__: m.class_ for m in db.Model.registry.mappers}
    User, Corner, Thought, Membership, Memory, Block, Report = (models[n] for n in
        ("User", "Corner", "Thought", "Membership", "Memory", "Block", "Report"))

    class Style(db.Model):
        user_id = db.Column(db.ForeignKey("user.id"), primary_key=True)
        layout = db.Column(db.String(10), nullable=False, default="stack")
        theme = db.Column(db.String(10), nullable=False, default="sage")
        avatar = db.Column(db.LargeBinary)
        cover = db.Column(db.LargeBinary)

    class Reaction(db.Model):
        thought_id = db.Column(db.ForeignKey("thought.id"), primary_key=True)
        user_id = db.Column(db.ForeignKey("user.id"), primary_key=True)

    class Comment(db.Model):
        id = db.Column(db.Integer, primary_key=True)
        thought_id = db.Column(db.ForeignKey("thought.id"), nullable=False, index=True)
        user_id = db.Column(db.ForeignKey("user.id"), nullable=False)
        text = db.Column(db.String(300), nullable=False)

    class MemoryDate(db.Model):
        memory_id = db.Column(db.ForeignKey("memory.id"), primary_key=True)
        day = db.Column(db.Date, nullable=False)

    class Notice(db.Model):
        id = db.Column(db.Integer, primary_key=True)
        user_id = db.Column(db.ForeignKey("user.id"), nullable=False, index=True)
        text = db.Column(db.String(200), nullable=False)

    def notify(user_id, text):  # saved with the caller's commit
        if app.extensions.get("muted") and app.extensions["muted"](user_id, text):
            return
        Notice.query.filter_by(user_id=user_id, text=text[:200]).delete()  # no repeats
        db.session.add(Notice(user_id=user_id, text=text[:200]))

    app.extensions["notify"] = notify

    def notices_for(user):
        rows = Notice.query.filter_by(user_id=user.id).order_by(Notice.id.desc()).limit(30)
        return jsonify({"notices": [{"id": n.id, "text": n.text} for n in rows]})

    @app.get("/api/notices")
    def notices():
        return notices_for(me())

    @app.post("/api/notices/clear")
    def clear_notices():
        user = me()
        Notice.query.filter_by(user_id=user.id).delete()
        db.session.commit()
        return notices_for(user)

    class MemoryShare(db.Model):  # no row means "Only me"
        memory_id = db.Column(db.ForeignKey("memory.id"), primary_key=True)
        vis = db.Column(db.String(20), nullable=False)

    Photo = models["Photo"]

    def can_see_memory(memory, viewer):
        if memory.user_id == viewer.id:
            return True
        share = db.session.get(MemoryShare, memory.id)
        if not share:
            return False
        return share.vis == "Public" or bool(groups(viewer.id) & groups(memory.user_id))

    def shared_memories(user_id, viewer):
        return [{"id": m.id, "title": m.title, "note": m.note,
                 "day": db.session.get(MemoryDate, m.id).day.isoformat() if db.session.get(MemoryDate, m.id) else None,
                 "photos": [p.id for p in Photo.query.filter_by(memory_id=m.id)]}
                for m in Memory.query.filter_by(user_id=user_id).order_by(Memory.id.desc())
                if db.session.get(MemoryShare, m.id) and can_see_memory(m, viewer)]

    @app.post("/api/memories/<int:memory_id>/<any(share, delete):action>")
    def memory_action(memory_id, action):
        user = me()
        memory = db.session.get(Memory, memory_id)
        if not memory or memory.user_id != user.id:
            abort(404)
        if action == "delete":
            for model in (Photo, MemoryShare, MemoryDate):
                model.query.filter_by(memory_id=memory.id).delete()
            db.session.delete(memory)
        else:
            vis = request.get_json().get("vis")
            MemoryShare.query.filter_by(memory_id=memory.id).delete()
            if vis in ("My communities", "Public"):
                db.session.add(MemoryShare(memory_id=memory.id, vis=vis))
            elif vis != "Only me":
                abort(400)
        db.session.commit()
        return my_style(user)

    @app.get("/api/people/<int:user_id>/photos/<int:photo_id>")
    def shared_photo(user_id, photo_id):
        viewer = me()
        visible_owner(user_id, viewer)
        photo = db.session.get(Photo, photo_id)
        memory = db.session.get(Memory, photo.memory_id) if photo else None
        if not memory or memory.user_id != user_id or not can_see_memory(memory, viewer):
            abort(404)
        return Response(photo.data, mimetype="image/jpeg", headers={"Cache-Control": "private, no-store"})

    @event.listens_for(Thought, "before_delete")
    def drop_replies(mapper, connection, thought):
        for model in (Reaction, Comment):
            connection.execute(delete(model.__table__).where(model.__table__.c.thought_id == thought.id))

    @event.listens_for(Memory, "after_insert")
    def stamp(mapper, connection, memory):
        connection.execute(MemoryDate.__table__.insert().values(memory_id=memory.id, day=date.today()))

    def me():
        return current_user() or abort(401)

    def gone(user_id, viewer):
        return (app.extensions["is_suspended"](user_id)
                or db.session.get(Block, (viewer.id, user_id)) is not None
                or db.session.get(Block, (user_id, viewer.id)) is not None)

    def groups(user_id):
        return {m.name for m in Membership.query.filter_by(user_id=user_id)}

    def visible_owner(user_id, viewer):
        """A corner is open to others only while its owner is discoverable."""
        owner = db.session.get(User, user_id)
        corner = db.session.get(Corner, user_id)
        if not owner or (owner.id != viewer.id and (gone(user_id, viewer) or not (corner and corner.found))):
            abort(404)
        return owner

    def can_see(thought, viewer):
        if thought.user_id == viewer.id or thought.vis == "Public":
            return True
        return thought.vis == "My communities" and bool(groups(viewer.id) & groups(thought.user_id))

    def visible_thought(thought_id, viewer):
        thought = db.session.get(Thought, thought_id) or abort(404)
        visible_owner(thought.user_id, viewer)
        if not can_see(thought, viewer):
            abort(404)
        return thought

    def style_of(user_id):
        row = db.session.get(Style, user_id)
        return {"layout": row.layout if row else "stack", "theme": row.theme if row else "sage",
                "avatar": bool(row and row.avatar), "cover": bool(row and row.cover)}

    def corner_view(user_id, viewer):
        owner = visible_owner(user_id, viewer)
        corner = db.session.get(Corner, user_id)
        own = owner.id == viewer.id
        posts = []
        for t in Thought.query.filter_by(user_id=user_id).order_by(Thought.id.desc()):
            if not can_see(t, viewer):
                continue
            comments = [{"id": c.id, "name": db.session.get(User, c.user_id).name, "text": c.text,
                         "own": c.user_id == viewer.id, "canDelete": viewer.id in (c.user_id, user_id)}
                        for c in Comment.query.filter_by(thought_id=t.id).order_by(Comment.id)
                        if not gone(c.user_id, viewer)]
            post = {"id": t.id, "text": t.text, "vis": t.vis, "comments": comments,
                    "reacted": db.session.get(Reaction, (t.id, viewer.id)) is not None}
            if own:  # counts are for the author only: no public popularity score
                post["count"] = Reaction.query.filter_by(thought_id=t.id).count()
            posts.append(post)
        return jsonify({"id": owner.id, "name": owner.name, "own": own,
                        "bio": corner.bio if corner else "", "interests": [i.name for i in owner.interests],
                        "commentsOn": own or app.extensions["allows_comments"](user_id),
                        "posts": posts, "memories": shared_memories(user_id, viewer), **style_of(user_id)})

    @app.get("/api/people")
    def people():
        viewer, mine = me(), None
        mine = groups(viewer.id)
        rows = Corner.query.filter(Corner.found.is_(True), Corner.user_id != viewer.id)
        return jsonify({"people": [
            {"id": c.user_id, "name": db.session.get(User, c.user_id).name,
             "shared": sorted(mine & groups(c.user_id)), "avatar": style_of(c.user_id)["avatar"]}
            for c in rows if not gone(c.user_id, viewer)]})

    @app.get("/api/people/<int:user_id>")
    def person(user_id):
        return corner_view(user_id, me())

    @app.post("/api/people/<int:user_id>/report")
    def report_person(user_id):
        viewer = me()
        owner = visible_owner(user_id, viewer)
        if owner.id == viewer.id:
            abort(400)
        db.session.add(Report(reporter_id=viewer.id, reported_id=owner.id, plan_title="Public corner"))
        db.session.merge(Block(blocker_id=viewer.id, blocked_id=owner.id))
        db.session.commit()
        return jsonify({"ok": True})

    @app.post("/api/thoughts/<int:thought_id>/<action>")
    def thought_action(thought_id, action):
        viewer = me()
        thought = visible_thought(thought_id, viewer)
        if action == "react" and thought.user_id != viewer.id:
            row = db.session.get(Reaction, (thought.id, viewer.id))
            if row:
                db.session.delete(row)
            else:
                db.session.add(Reaction(thought_id=thought.id, user_id=viewer.id))
        elif action == "comment":
            text = str(request.get_json().get("text", "")).strip()[:300]
            if not text:
                return jsonify({"error": "Write a comment first."}), 400
            db.session.add(Comment(thought_id=thought.id, user_id=viewer.id, text=text))
            if thought.user_id != viewer.id:
                notify(thought.user_id, f"{viewer.name} commented on your thought.")
        else:
            abort(400)
        db.session.commit()
        return corner_view(thought.user_id, viewer)

    @app.post("/api/comments/<int:comment_id>/<action>")
    def comment_action(comment_id, action):
        viewer = me()
        comment = db.session.get(Comment, comment_id) or abort(404)
        thought = visible_thought(comment.thought_id, viewer)
        if action == "delete" and viewer.id in (comment.user_id, thought.user_id):
            db.session.delete(comment)
        elif action == "report" and comment.user_id != viewer.id:
            db.session.add(Report(reporter_id=viewer.id, reported_id=comment.user_id,
                                  plan_title=f"Comment: {comment.text}"[:80]))
        else:
            abort(400)
        db.session.commit()
        return corner_view(thought.user_id, viewer)

    def my_style(user):
        dates = {d.memory_id: d.day.isoformat() for d in MemoryDate.query.join(
            Memory, Memory.id == MemoryDate.memory_id).filter(Memory.user_id == user.id)}
        shares = {s.memory_id: s.vis for s in MemoryShare.query.join(
            Memory, Memory.id == MemoryShare.memory_id).filter(Memory.user_id == user.id)}
        return jsonify({"id": user.id, "dates": dates, "shares": shares, **style_of(user.id)})

    @app.get("/api/style")
    def get_style():
        return my_style(me())

    @app.post("/api/style")
    def set_style():
        user = me()
        data = request.get_json()
        row = db.session.get(Style, user.id) or Style(user_id=user.id, layout="stack", theme="sage")
        if data.get("layout") in LAYOUTS:
            row.layout = data["layout"]
        if data.get("theme") in THEMES:
            row.theme = data["theme"]
        kind = data.get("kind")
        if kind in ("avatar", "cover"):
            image = str(data.get("image", ""))
            jpeg = clean_jpeg(image) if image and len(image) <= 8_000_000 else None
            if image and not jpeg:
                return jsonify({"error": "Use a photo under 5 MB."}), 400
            setattr(row, kind, jpeg)
        db.session.add(row)
        db.session.commit()
        return my_style(user)

    @app.get("/api/people/<int:user_id>/<any(avatar, cover):kind>")
    def image(user_id, kind):
        visible_owner(user_id, me())
        row = db.session.get(Style, user_id)
        data = getattr(row, kind) if row else None
        if not data:
            abort(404)
        return Response(data, mimetype="image/jpeg", headers={"Cache-Control": "private, no-store"})