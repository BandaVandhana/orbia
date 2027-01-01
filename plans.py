"""Plans, join requests, blocking and reporting."""
from datetime import datetime, timedelta, timezone

import os

from flask import abort, jsonify, redirect, render_template_string, request, session


AREAS = ['Central Bengaluru', 'Indiranagar', 'Koramangala', 'Jayanagar', 'Basavanagudi', 'Malleshwaram', 'HSR Layout', 'Whitefield', 'Electronic City', 'Yelahanka']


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
        place = db.relationship("PlanArea", uselist=False, cascade="all, delete-orphan")
        messages = db.relationship("Message", cascade="all, delete-orphan")
        updates = db.relationship("PlanUpdate", cascade="all, delete-orphan")

    class PlanUpdate(db.Model):
        id = db.Column(db.Integer, primary_key=True)
        plan_id = db.Column(db.ForeignKey("plan.id"), nullable=False, index=True)
        text = db.Column(db.String(200), nullable=False)

    class Message(db.Model):
        id = db.Column(db.Integer, primary_key=True)
        plan_id = db.Column(db.ForeignKey("plan.id"), nullable=False, index=True)
        user_id = db.Column(db.ForeignKey("user.id"), nullable=False)
        text = db.Column(db.String(500), nullable=False)
        user = db.relationship("User")

    class PlanArea(db.Model):  # separate table, so existing databases keep working
        plan_id = db.Column(db.ForeignKey("plan.id"), primary_key=True)
        area = db.Column(db.String(30), nullable=False)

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

    class Suspended(db.Model):
        user_id = db.Column(db.ForeignKey("user.id"), primary_key=True)

    app.extensions["is_suspended"] = lambda user_id: db.session.get(Suspended, user_id) is not None

    def me():
        return current_user() or abort(401)

    def india_now():  # plan times are entered in India time
        return datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(hours=5, minutes=30)

    def past(when):
        try:
            return datetime.fromisoformat(when) <= india_now()
        except ValueError:
            return False  # older plans may hold free text

    def bad_time(when):
        try:
            return datetime.fromisoformat(when).replace(tzinfo=None) <= india_now()
        except (ValueError, TypeError):
            return True

    def full(plan):
        return sum(j.status != "pending" for j in plan.joins) >= plan.size - 1

    def hidden_ids(user):
        return ({s.user_id for s in Suspended.query}
                | {b.blocked_id for b in Block.query.filter_by(blocker_id=user.id)}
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
                "id": plan.id, "area": plan.place.area if plan.place else None, "title": plan.title, "t": plan.topic, "when": plan.when,
                "size": plan.size, "host": plan.host.name, "own": own, "status": status,
                # The exact place is only sent to the host and approved people.
                "where": plan.where if own or status in ("approved", "attended") else None,
            }
            # Update texts never contain the place itself, so pending people can see them.
            item["updates"] = [u.text for u in plan.updates] if own or status else []
            if own:
                item["requests"] = [{"id": j.id, "name": j.user.name, "status": j.status}
                                    for j in plan.joins if j.user_id not in hidden]
            result.append(item)
        blocked = [{"id": b.blocked_id, "name": db.session.get(app.extensions["user_model"], b.blocked_id).name}
                   for b in Block.query.filter_by(blocker_id=user.id)]
        return jsonify({"plans": result, "blocked": blocked})

    def member_plan(plan_id, user):
        """Only the host and approved people may read or write the discussion."""
        plan = visible_plan(plan_id, user)
        approved = any(j.user_id == user.id and j.status != "pending" for j in plan.joins)
        if plan.host_id != user.id and not approved:
            abort(404)
        return plan

    def thread(plan, user):
        hidden = hidden_ids(user)
        return jsonify({"messages": [
            {"id": m.id, "name": m.user.name, "text": m.text, "own": m.user_id == user.id,
             "canDelete": user.id in (m.user_id, plan.host_id)}
            for m in Message.query.filter_by(plan_id=plan.id).order_by(Message.id)
            if m.user_id not in hidden]})

    @app.route("/api/plans/<int:plan_id>/messages", methods=["GET", "POST"])
    def messages(plan_id):
        user = me()
        plan = member_plan(plan_id, user)
        if request.method == "POST":
            text = str(request.get_json().get("text", "")).strip()[:500]
            if not text:
                return jsonify({"error": "Write a message first."}), 400
            db.session.add(Message(plan_id=plan.id, user_id=user.id, text=text))
            db.session.commit()
        return thread(plan, user)

    @app.post("/api/messages/<int:message_id>/<action>")
    def message_action(message_id, action):
        user = me()
        message = db.session.get(Message, message_id) or abort(404)
        plan = member_plan(message.plan_id, user)
        if action == "delete" and user.id in (message.user_id, plan.host_id):
            db.session.delete(message)
        elif action == "report" and message.user_id != user.id:
            db.session.add(Report(reporter_id=user.id, reported_id=message.user_id,
                                  plan_title=f"Message: {message.text}"[:80]))
        else:
            abort(400)
        db.session.commit()
        return thread(plan, user)

    @app.post("/api/plans/<int:plan_id>/edit")
    def edit_plan(plan_id):
        user = me()
        plan = visible_plan(plan_id, user)
        if plan.host_id != user.id:
            abort(404)
        data = request.get_json()
        when = str(data.get("when", "")).strip()[:60]
        where = str(data.get("where", "")).strip()[:120]
        title = str(data.get("title", "")).strip()[:80]
        size = str(data.get("size", ""))
        if when and when != plan.when and bad_time(when):
            return jsonify({"error": "Pick a day and time in the future."}), 400
        if size and size not in ("4", "6", "10"):
            return jsonify({"error": "Pick a group size."}), 400
        if size and sum(j.status != "pending" for j in plan.joins) > int(size) - 1:
            return jsonify({"error": "More people are already going than that size allows."}), 409
        changed = []
        if title and title != plan.title:
            plan.title = title
            changed.append("title")
        if size and int(size) != plan.size:
            plan.size = int(size)
            changed.append("group size")
        if when and when != plan.when:
            plan.when = when
            changed.append("time")
        if where and where != plan.where:
            plan.where = where
            changed.append("meeting place")
        if changed:
            plan.updates.append(PlanUpdate(text=f"The host changed the {' and '.join(changed)}."))
            for join in plan.joins:
                app.extensions["notify"](join.user_id, f"{plan.title} was updated by the host.")
            db.session.commit()
        return listing(user)

    @app.post("/api/plans/<int:plan_id>/repeat")
    def repeat_plan(plan_id):
        user = me()
        plan = visible_plan(plan_id, user)
        if plan.host_id != user.id:
            abort(404)
        try:
            later = datetime.fromisoformat(plan.when) + timedelta(days=7)
            while later < datetime.now():
                later += timedelta(days=7)
        except ValueError:
            return jsonify({"error": "Set a date on this plan first."}), 400
        when = later.strftime("%Y-%m-%dT%H:%M")
        if Plan.query.filter_by(host_id=user.id, title=plan.title, when=when).first():
            return jsonify({"error": "Next week's plan already exists."}), 409
        place = PlanArea(area=plan.place.area) if plan.place else None
        db.session.add(Plan(host_id=user.id, title=plan.title, topic=plan.topic, when=when,
                            where=plan.where, size=plan.size, place=place))
        db.session.commit()
        return listing(user)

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
        area = data.get("area")
        if area not in AREAS:
            return jsonify({"error": "Pick an area."}), 400
        if bad_time(text["when"]):
            return jsonify({"error": "Pick a day and time in the future."}), 400
        db.session.add(Plan(place=PlanArea(area=area), host_id=user.id, title=text["title"][:80], topic=text["t"][:30],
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
            if past(plan.when):
                return jsonify({"error": "This plan has already started."}), 409
            if full(plan):
                return jsonify({"error": "This plan is full."}), 409
            if app.extensions["was_removed"](plan.id, user.id):
                return jsonify({"error": "The host removed you from this plan."}), 403
            db.session.add(Join(plan_id=plan.id, user_id=user.id))
        elif action == "leave" and join and join.status in ("pending", "approved"):
            db.session.delete(join)
        elif action == "attended" and join and join.status == "approved":
            if not past(plan.when):
                return jsonify({"error": "You can mark this once the plan starts."}), 409
            join.status = "attended"
            app.extensions["remember"](user, plan)
        elif action == "cancel" and own:
            for other in plan.joins:
                app.extensions["notify"](other.user_id, f"Cancelled: {plan.title}. Please don't travel to it.")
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
            app.extensions["notify"](join.user_id, f"The host couldn't add you to {plan.title}.")
            db.session.delete(join)
        else:
            abort(400)
        db.session.commit()
        return listing(user)

    admin_page = """<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>Reports</title>
<body style="font:16px system-ui;max-width:640px;margin:auto;padding:20px">
<h1>Reports ({{rows|length}})</h1>
{% for r, by, who in rows %}<div style="border:1px solid #ccc;border-radius:12px;padding:12px;margin:10px 0">
<b>{{who.name}} (@{{who.username}})</b> reported by @{{by.username}}<br>Plan: {{r.plan_title}} · {{r.created.strftime('%d %b %H:%M')}} UTC
<form method=post action="/admin/reports/{{r.id}}"><input type=hidden name=csrf value="{{csrf}}">
{% if r.plan_title.startswith(("Message: ", "Comment: ", "DM: ", "Post: ")) %}<button name=action value=remove>Delete content</button> {% endif %}<button name=action value=dismiss>Dismiss</button> <button name=action value=suspend>Suspend user</button></form></div>
{% else %}<p>No open reports.</p>{% endfor %}"""

    def remove_content(report):
        """Delete what this person wrote that matches the reported text."""
        models = {m.class_.__name__: m.class_ for m in db.Model.registry.mappers}
        for prefix, name, author in (("Message: ", "Message", "user_id"), ("Comment: ", "Comment", "user_id"),
                                     ("DM: ", "DirectMessage", "sender_id"),
                                     ("Post: ", "CommunityPost", "user_id")):
            if report.plan_title.startswith(prefix) and name in models:
                for row in models[name].query.filter(getattr(models[name], author) == report.reported_id):
                    if (prefix + row.text)[:80] == report.plan_title:
                        db.session.delete(row)

    def admin():
        admins = os.environ.get("ADMIN_USERS", "").lower().replace(" ", "").split(",")
        user = current_user()
        if not user or user.username not in admins:
            abort(404)

    @app.get("/admin/reports")
    def reports():
        admin()
        user_model = app.extensions["user_model"]
        rows = [(r, db.session.get(user_model, r.reporter_id), db.session.get(user_model, r.reported_id))
                for r in Report.query.order_by(Report.id.desc())]
        return render_template_string(admin_page, rows=rows, csrf=session["csrf"])

    @app.post("/admin/reports/<int:report_id>")
    def handle_report(report_id):
        admin()
        if request.form.get("csrf") != session["csrf"]:
            abort(400)
        report = db.session.get(Report, report_id) or abort(404)
        if request.form.get("action") == "suspend":
            db.session.merge(Suspended(user_id=report.reported_id))
            Report.query.filter_by(reported_id=report.reported_id).delete()
        elif request.form.get("action") == "remove":
            remove_content(report)
            Report.query.filter_by(reported_id=report.reported_id, plan_title=report.plan_title).delete()
        elif request.form.get("action") == "dismiss":
            db.session.delete(report)
        else:
            abort(400)
        db.session.commit()
        return redirect("/admin/reports")

    @app.post("/api/unblock/<int:user_id>")
    def unblock(user_id):
        user = me()
        Block.query.filter_by(blocker_id=user.id, blocked_id=user_id).delete()
        db.session.commit()
        return listing(user)