"""Plans, join requests, blocking and reporting."""
from datetime import datetime, timezone

from flask import abort, jsonify, request


def register(app, db, current_user):
    class Plan(db.Model):
        id = db.Column(db.Integer, primary_key=True)
        host_id = db.Column(db.ForeignKey("user.id"), nullable=False)
        title = db.Column(db.String(80), nullable=False)
        topic = db.Column(db.String(30), nullable=False)
        when = db.Column(db.String(60), nullable=False)
        where = db.Column(db.String(120), nullable=False)
        size = db.Column(db.Integer, nullable=False)
        host = db.relationship("User")
        joins = db.relationship("Join", cascade="all, delete-orphan")

    class Join(db.Model):
        id = db.Column(db.Integer, primary_key=True)
        plan_id = db.Column(db.ForeignKey("plan.id"), nullable=False)
        user_id = db.Column(db.ForeignKey("user.id"), nullable=False)
        status = db.Column(db.String(10), nullable=False, default="pending")
        user = db.relationship("User")
        __table_args__ = (db.UniqueConstraint("plan_id", "user_id"),)

    class Block(db.Model):
        blocker_id = db.Column(db.ForeignKey("user.id"), primary_key=True)
        blocked_id = db.Column(db.ForeignKey("user.id"), primary_key=True)

    class Report(db.Model):
        id = db.Column(db.Integer, primary_key=True)
        reporter_id = db.Column(db.ForeignKey("user.id"), nullable=False)
        reported_id = db.Column(db.ForeignKey("user.id"), nullable=False)
        plan_title = db.Column(db.String(80), nullable=False)
        created = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    def me():
        return current_user() or abort(401)

    def hidden_ids(user):
        return ({b.blocked_id for b in Block.query.filter_by(blocker_id=user.id)}
                | {b.blocker_id for b in Block.query.filter_by(blocked_id=user.id)})

    def visible_plan(plan_id, user):
        plan = db.session.get(Plan, plan_id)
        if not plan or plan.host_id in hidden_ids(user):
            abort(404)
        return plan

    def listing(user):
        hidden = hidden_ids(user)
        result = []
        for plan in Plan.query.order_by(Plan.id.desc()):
            if plan.host_id in hidden:
                continue
            own = plan.host_id == user.id
            mine = next((j for j in plan.joins if j.user_id == user.id), None)
            status = mine.status if mine else None
            item = {
                "id": plan.id, "title": plan.title, "t": plan.topic, "when": plan.when,
                "size": plan.size, "host": plan.host.name, "own": own, "status": status,
                # The exact place is only sent to the host and approved people.
                "where": plan.where if own or status in ("approved", "attended") else None,
            }
            if own:
                item["requests"] = [{"id": j.id, "name": j.user.name, "status": j.status}
                                    for j in plan.joins if j.user_id not in hidden]
            result.append(item)
        blocked = [{"id": b.blocked_id, "name": db.session.get(app.extensions["user_model"], b.blocked_id).name}
                   for b in Block.query.filter_by(blocker_id=user.id)]
        return jsonify({"plans": result, "blocked": blocked})

    @app.get("/api/plans")
    def list_plans():
        return listing(me())

    @app.post("/api/plans")
    def create_plan():
        user = me()
        data = request.get_json()
        text = {k: str(data.get(k, "")).strip() for k in ("title", "t", "when", "where")}
        size = str(data.get("size", ""))
        if not all(text.values()) or size not in ("4", "6", "10"):
            return jsonify({"error": "Fill in every field."}), 400
        db.session.add(Plan(host_id=user.id, title=text["title"][:80], topic=text["t"][:30],
                            when=text["when"][:60], where=text["where"][:120], size=int(size)))
        db.session.commit()
        return listing(user)

    @app.post("/api/plans/<int:plan_id>/<action>")
    def plan_action(plan_id, action):
        user = me()
        plan = visible_plan(plan_id, user)
        own = plan.host_id == user.id
        join = Join.query.filter_by(plan_id=plan.id, user_id=user.id).first()
        if action == "join" and not own and not join:
            db.session.add(Join(plan_id=plan.id, user_id=user.id))
        elif action == "leave" and join and join.status in ("pending", "approved"):
            db.session.delete(join)
        elif action == "attended" and join and join.status == "approved":
            join.status = "attended"
        elif action == "cancel" and own:
            db.session.delete(plan)
        elif action == "report" and not own:
            db.session.add(Report(reporter_id=user.id, reported_id=plan.host_id, plan_title=plan.title))
            db.session.merge(Block(blocker_id=user.id, blocked_id=plan.host_id))
        else:
            abort(400)
        db.session.commit()
        return listing(user)

    @app.post("/api/joins/<int:join_id>/<action>")
    def answer(join_id, action):
        user = me()
        join = db.session.get(Join, join_id)
        plan = db.session.get(Plan, join.plan_id) if join else None
        if not plan or plan.host_id != user.id or join.status != "pending":
            abort(404)
        if action == "approve":
            going = sum(j.status != "pending" for j in plan.joins)
            if going >= plan.size - 1:
                return jsonify({"error": "This plan is full."}), 409
            join.status = "approved"
        elif action == "decline":
            db.session.delete(join)
        else:
            abort(400)
        db.session.commit()
        return listing(user)

    @app.post("/api/unblock/<int:user_id>")
    def unblock(user_id):
        user = me()
        Block.query.filter_by(blocker_id=user.id, blocked_id=user_id).delete()
        db.session.commit()
        return listing(user)