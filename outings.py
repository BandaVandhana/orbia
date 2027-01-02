"""Outing details, profiles, weekly series, attendance and cancellations."""
from datetime import datetime, timedelta, timezone

from flask import abort, jsonify, request
from sqlalchemy import event


def register(app, db, current_user):
    models = {m.class_.__name__: m.class_ for m in db.Model.registry.mappers}
    User, Corner, Plan, PlanArea, Join, Block = (models[n] for n in ("User", "Corner", "Plan", "PlanArea", "Join", "Block"))

    class OutingDetail(db.Model):
        plan_id = db.Column(db.Integer, primary_key=True)
        about = db.Column(db.String(600), nullable=False, default="")
        cost = db.Column(db.String(40), nullable=False, default="Free")
        access = db.Column(db.String(200), nullable=False, default="")
        weekly = db.Column(db.Boolean, nullable=False, default=False)

    class PlanPin(db.Model):
        plan_id = db.Column(db.Integer, primary_key=True)
        lat = db.Column(db.Float, nullable=False)
        lng = db.Column(db.Float, nullable=False)
        place = db.Column(db.String(120), nullable=False)  # hides the pin if the meeting place changes

    class Attendance(db.Model):
        plan_id = db.Column(db.Integer, primary_key=True)
        user_id = db.Column(db.Integer, primary_key=True)
        present = db.Column(db.Boolean, nullable=False)

    class Removed(db.Model):  # people a host took off a plan
        plan_id = db.Column(db.Integer, primary_key=True)
        user_id = db.Column(db.Integer, primary_key=True)

    app.extensions["was_removed"] = lambda plan_id, user_id: db.session.get(Removed, (plan_id, user_id)) is not None

    @event.listens_for(Plan, "after_delete")
    def forget(mapper, connection, plan):  # every way of deleting a plan clears its extras
        for name in ("outing_detail", "plan_pin", "attendance", "removed", "outing"):
            table = db.metadata.tables[name]
            connection.execute(table.delete().where(table.c.plan_id == plan.id))

    def me():
        return current_user() or abort(401)

    def now():  # plan times are entered in India time
        return datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(hours=5, minutes=30)

    def started(plan):
        try:
            return datetime.fromisoformat(plan.when) <= now()
        except ValueError:
            return False

    def hidden(user, other):
        return (app.extensions["is_suspended"](other) or db.session.get(Block, (user.id, other)) is not None
                or db.session.get(Block, (other, user.id)) is not None)

    def next_week(plan, detail):
        """Create the following occurrence of a weekly plan and hand the series over to it."""
        later = datetime.fromisoformat(plan.when) + timedelta(days=7)
        while later <= now():
            later += timedelta(days=7)
        when = later.strftime("%Y-%m-%dT%H:%M")
        new = Plan.query.filter_by(host_id=plan.host_id, title=plan.title, when=when).first()
        if not new:
            new = Plan(host_id=plan.host_id, title=plan.title, topic=plan.topic, when=when, where=plan.where,
                       size=plan.size, place=PlanArea(area=plan.place.area) if plan.place else None)
            db.session.add(new)
            db.session.flush()
        pin = db.session.get(PlanPin, plan.id)
        if pin:
            db.session.merge(PlanPin(plan_id=new.id, lat=pin.lat, lng=pin.lng, place=pin.place))
        db.session.merge(OutingDetail(plan_id=new.id, about=detail.about, cost=detail.cost,
                                      access=detail.access, weekly=True))
        for gone in Removed.query.filter_by(plan_id=plan.id):  # removed people stay removed
            db.session.merge(Removed(plan_id=new.id, user_id=gone.user_id))
        links = db.metadata.tables["outing"]  # keep a community outing in its community
        link = db.session.execute(links.select().where(links.c.plan_id == plan.id)).first()
        if link and not db.session.execute(links.select().where(links.c.plan_id == new.id)).first():
            db.session.execute(links.insert().values(plan_id=new.id, community_id=link.community_id))
        detail.weekly = False

    def roll_weekly():
        for detail in OutingDetail.query.filter_by(weekly=True).all():
            plan = db.session.get(Plan, detail.plan_id)
            if not plan or not started(plan):
                continue
            next_week(plan, detail)
        db.session.commit()

    def person(user_id):
        corner = db.session.get(Corner, user_id)
        return {"id": user_id, "name": db.session.get(User, user_id).name, "visitable": bool(corner and corner.found)}

    def extras(user):
        roll_weekly()
        result = {}
        for plan in Plan.query.all():
            if hidden(user, plan.host_id):
                continue
            detail = db.session.get(OutingDetail, plan.id)
            host = db.session.get(User, plan.host_id)
            corner = db.session.get(Corner, host.id)
            own = host.id == user.id
            going = [j for j in plan.joins if j.status != "pending"]
            member = own or any(j.user_id == user.id for j in going)
            people = []
            if member:
                for j in going:
                    if not hidden(user, j.user_id):
                        mark = db.session.get(Attendance, (plan.id, j.user_id))
                        entry = person(j.user_id)
                        if mark and (own or j.user_id == user.id):
                            entry["present"] = mark.present
                        people.append(entry)
            open_profile = bool(corner and corner.found)
            pin = db.session.get(PlanPin, plan.id) if member else None  # host and approved only
            result[plan.id] = {
                "about": detail.about if detail else "", "cost": detail.cost if detail else "",
                "access": detail.access if detail else "", "weekly": bool(detail and detail.weekly),
                "pin": [pin.lat, pin.lng] if pin and pin.place == plan.where else None,
                "saved": own and db.session.get(Attendance, (plan.id, user.id)) is not None,
                "spots": max(plan.size - 1 - len(going), 0), "started": started(plan), "people": people,
                "host": {**person(host.id), "bio": corner.bio if open_profile else "",
                         "interests": [i.name for i in host.interests] if open_profile else [],
                         "hosting": Plan.query.filter_by(host_id=host.id).count()},
            }
        return jsonify({"extras": result})

    @app.get("/api/outings")
    def outings():
        return extras(me())

    @app.post("/api/outings/<int:plan_id>/<action>")
    def outing_action(plan_id, action):
        user = me()
        plan = db.session.get(Plan, plan_id)
        if not plan or hidden(user, plan.host_id):
            abort(404)
        own = plan.host_id == user.id
        data = request.get_json()
        text = lambda key, limit: str(data.get(key, "")).strip()[:limit]
        notify = app.extensions["notify"]
        if action == "details" and own:
            db.session.merge(OutingDetail(plan_id=plan.id, about=text("about", 600), cost=text("cost", 40) or "Free",
                                          access=text("access", 200), weekly=data.get("weekly") in (True, "on")))
            try:
                lat, lng = float(data.get("lat")), float(data.get("lng"))
            except (TypeError, ValueError):
                lat = lng = None
            if lat is not None and 12.6 < lat < 13.4 and 77.2 < lng < 78.0:  # around Bengaluru
                db.session.merge(PlanPin(plan_id=plan.id, lat=lat, lng=lng, place=plan.where))
        elif action == "stop-weekly" and own:
            detail = db.session.get(OutingDetail, plan.id) or abort(404)
            detail.weekly = False
        elif action == "attendance" and own and started(plan):
            join = next((j for j in plan.joins if j.user_id == data.get("user") and j.status != "pending"), None) or abort(404)
            db.session.merge(Attendance(plan_id=plan.id, user_id=join.user_id, present=data.get("present") is True))
        elif action == "remove" and own and not started(plan):
            join = next((j for j in plan.joins if j.user_id == data.get("user") and j.status != "pending"), None) or abort(404)
            notify(join.user_id, f"The host removed you from {plan.title}.")
            db.session.merge(Removed(plan_id=plan.id, user_id=join.user_id))
            db.session.delete(join)
        elif action == "leave":
            join = Join.query.filter_by(plan_id=plan.id, user_id=user.id).first() or abort(404)
            if join.status == "attended":
                abort(400)
            reason = text("reason", 100)
            notify(plan.host_id, f"{user.name} left {plan.title}." + (f" Reason: {reason}" if reason else ""))
            db.session.delete(join)
        elif action == "remember" and own and started(plan):
            if not db.session.get(Attendance, (plan.id, user.id)):
                db.session.add(Attendance(plan_id=plan.id, user_id=user.id, present=True))
                app.extensions["remember"](user, plan)
        elif action == "cancel" and own:
            if started(plan):
                return jsonify({"error": "This plan has already started, so it can’t be cancelled."}), 409
            detail = db.session.get(OutingDetail, plan.id)
            if data.get("keep") and detail and detail.weekly:
                next_week(plan, detail)
            reason = text("reason", 100)
            for join in plan.joins:
                notify(join.user_id, f"Cancelled: {plan.title}. Please don't travel to it."
                       + (f" Reason: {reason}" if reason else ""))
            db.session.delete(plan)
        else:
            abort(400)
        db.session.commit()
        return extras(user)