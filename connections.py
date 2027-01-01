"""Connection requests, direct messages and contact privacy."""
from flask import abort, jsonify, request

WHO = ("Everyone", "My communities", "Nobody")


def register(app, db, current_user):
    models = {m.class_.__name__: m.class_ for m in db.Model.registry.mappers}
    User, Corner, Membership, Block, Report, Notice = (models[n] for n in
        ("User", "Corner", "Membership", "Block", "Report", "Notice"))

    class Connection(db.Model):
        id = db.Column(db.Integer, primary_key=True)
        from_id = db.Column(db.ForeignKey("user.id"), nullable=False, index=True)
        to_id = db.Column(db.ForeignKey("user.id"), nullable=False, index=True)
        status = db.Column(db.String(10), nullable=False, default="pending")

    class DirectMessage(db.Model):
        id = db.Column(db.Integer, primary_key=True)
        sender_id = db.Column(db.ForeignKey("user.id"), nullable=False, index=True)
        to_id = db.Column(db.ForeignKey("user.id"), nullable=False, index=True)
        text = db.Column(db.String(500), nullable=False)

    class Privacy(db.Model):
        user_id = db.Column(db.ForeignKey("user.id"), primary_key=True)
        requests = db.Column(db.String(20), nullable=False)

    class DirectRead(db.Model):  # newest message from other_id that user_id has seen
        user_id = db.Column(db.Integer, primary_key=True)
        other_id = db.Column(db.Integer, primary_key=True)
        last_id = db.Column(db.Integer, nullable=False)

    def unread(user_id, other_id):
        row = db.session.get(DirectRead, (user_id, other_id))
        return DirectMessage.query.filter(DirectMessage.sender_id == other_id, DirectMessage.to_id == user_id,
                                          DirectMessage.id > (row.last_id if row else 0)).count()

    def me():
        return current_user() or abort(401)

    def gone(a, b):
        return (app.extensions["is_suspended"](b) or db.session.get(Block, (a, b)) is not None
                or db.session.get(Block, (b, a)) is not None)

    def link(a, b):
        return Connection.query.filter(db.or_(db.and_(Connection.from_id == a, Connection.to_id == b),
                                              db.and_(Connection.from_id == b, Connection.to_id == a))).first()

    def groups(user_id):
        return {m.name for m in Membership.query.filter_by(user_id=user_id)}

    def discoverable(user_id):
        row = db.session.get(Corner, user_id)
        return bool(row and row.found)

    def who_can_ask(user_id):
        row = db.session.get(Privacy, user_id)
        return row.requests if row else "Everyone"

    def may_request(viewer, other):
        setting = who_can_ask(other.id)
        return discoverable(other.id) and (setting == "Everyone" or (
            setting == "My communities" and bool(groups(viewer.id) & groups(other.id))))

    def state(row, viewer_id):
        if not row:
            return "none"
        if row.status == "accepted":
            return "connected"
        if row.from_id == viewer_id:
            return "sent"  # a declined request looks the same to the sender
        return "incoming" if row.status == "pending" else "none"

    def overview(user):
        ids = {c.user_id for c in Corner.query.filter(Corner.found.is_(True))}
        for c in Connection.query.filter(db.or_(Connection.from_id == user.id, Connection.to_id == user.id)):
            ids.add(c.to_id if c.from_id == user.id else c.from_id)
        mine = {i.name for i in user.interests}
        people = []
        for other_id in ids - {user.id}:
            status = state(link(user.id, other_id), user.id)
            visible = discoverable(other_id)
            if gone(user.id, other_id) or (status == "none" and not visible):
                continue
            other = db.session.get(User, other_id)
            people.append({"id": other.id, "name": other.name, "status": status, "visitable": visible,
                           "common": sorted(mine & {i.name for i in other.interests}),
                           "circles": sorted(groups(user.id) & groups(other.id)) if visible else [],
                           "unread": unread(user.id, other.id) if status == "connected" else 0,
                           "canRequest": status == "none" and may_request(user, other)})
        people.sort(key=lambda p: (-p["unread"], -len(p["common"]), -len(p["circles"]), p["name"].lower()))
        blocked = [{"id": b.blocked_id, "name": db.session.get(User, b.blocked_id).name}
                   for b in Block.query.filter_by(blocker_id=user.id)]
        return jsonify({"people": people, "blocked": blocked, "requests": who_can_ask(user.id)})

    def notify_once(user_id, text):
        Notice.query.filter_by(user_id=user_id, text=text).delete()
        app.extensions["notify"](user_id, text)

    @app.get("/api/connections")
    def connections():
        return overview(me())

    @app.post("/api/connections/privacy")
    def privacy():
        user = me()
        value = request.get_json().get("requests")
        if value not in WHO:
            abort(400)
        db.session.merge(Privacy(user_id=user.id, requests=value))
        db.session.commit()
        return overview(user)

    @app.post("/api/connections/<int:other_id>/<action>")
    def act(other_id, action):
        user = me()
        other = db.session.get(User, other_id)
        if not other or other.id == user.id or gone(user.id, other.id):
            abort(404)
        row = link(user.id, other.id)
        status = state(row, user.id)
        if action == "request" and status == "none" and may_request(user, other):
            if row:  # you declined them earlier and have changed your mind
                db.session.delete(row)
            db.session.add(Connection(from_id=user.id, to_id=other.id))
            notify_once(other.id, f"{user.name} wants to connect with you.")
        elif action == "accept" and status == "incoming":
            row.status = "accepted"
            notify_once(other.id, f"{user.name} accepted your connection request.")
        elif action == "decline" and status == "incoming":
            row.status = "declined"
        elif action == "remove" and row and (status == "connected" or (status == "sent" and row.status == "pending")):
            db.session.delete(row)
        elif action == "block":
            db.session.merge(Block(blocker_id=user.id, blocked_id=other.id))
            if row:
                db.session.delete(row)
        else:
            abort(400)
        db.session.commit()
        return overview(user)

    @app.route("/api/dm/<int:other_id>", methods=["GET", "POST"])
    def direct(other_id):
        user = me()
        row = link(user.id, other_id)
        if not row or row.status != "accepted" or gone(user.id, other_id):
            abort(404)
        if request.method == "POST":
            text = str(request.get_json().get("text", "")).strip()[:500]
            if not text:
                return jsonify({"error": "Write a message first."}), 400
            db.session.add(DirectMessage(sender_id=user.id, to_id=other_id, text=text))
            notify_once(other_id, f"New message from {user.name}.")
            db.session.commit()
        rows = DirectMessage.query.filter(db.or_(
            db.and_(DirectMessage.sender_id == user.id, DirectMessage.to_id == other_id),
            db.and_(DirectMessage.sender_id == other_id, DirectMessage.to_id == user.id))
        ).order_by(DirectMessage.id.desc()).limit(100).all()
        newest = next((m.id for m in rows if m.sender_id == other_id), None)
        seen = db.session.get(DirectRead, (user.id, other_id))
        if newest and (not seen or seen.last_id < newest):
            db.session.merge(DirectRead(user_id=user.id, other_id=other_id, last_id=newest))
            db.session.commit()
        return jsonify({"messages": [{"id": m.id, "text": m.text, "own": m.sender_id == user.id}
                                     for m in reversed(rows)]})

    @app.post("/api/dm-report/<int:message_id>")
    def report_message(message_id):
        user = me()
        message = db.session.get(DirectMessage, message_id)
        if not message or message.to_id != user.id:
            abort(404)
        db.session.add(Report(reporter_id=user.id, reported_id=message.sender_id,
                              plan_title=f"DM: {message.text}"[:80]))
        db.session.commit()
        return jsonify({"ok": True})