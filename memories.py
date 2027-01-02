"""Who and where for each memory, and the notification centre."""
import json

from flask import abort, jsonify
from sqlalchemy import event, select


def register(app, db, current_user):
    models = {m.class_.__name__: m.class_ for m in db.Model.registry.mappers}
    User, Plan, Join, Memory, Notice, Block = (models[n] for n in ("User", "Plan", "Join", "Memory", "Notice", "Block"))

    class MemoryInfo(db.Model):
        memory_id = db.Column(db.Integer, primary_key=True)
        area = db.Column(db.String(30), nullable=False)
        place = db.Column(db.String(120), nullable=False)
        people = db.Column(db.Text, nullable=False)  # JSON list of user ids

    class NoticeRead(db.Model):
        user_id = db.Column(db.Integer, primary_key=True)
        last_id = db.Column(db.Integer, nullable=False)

    original = app.extensions["remember"]

    def remember(user, plan):  # capture who and where when the memory is made
        original(user, plan)
        db.session.flush()
        memory = Memory.query.filter_by(user_id=user.id).order_by(Memory.id.desc()).first()
        ids = {plan.host_id} | {j.user_id for j in plan.joins if j.status != "pending"}
        db.session.merge(MemoryInfo(memory_id=memory.id, area=plan.place.area if plan.place else "",
                                    place=plan.where, people=json.dumps(sorted(ids - {user.id}))))

    app.extensions["remember"] = remember

    def add_notice(connection, user_id, text):
        table = Notice.__table__
        connection.execute(table.delete().where(table.c.user_id == user_id, table.c.text == text[:200]))
        connection.execute(Notice.__table__.insert().values(user_id=user_id, text=text[:200]))

    def plan_row(connection, plan_id):
        return connection.execute(select(Plan.__table__.c.host_id, Plan.__table__.c.title)
                                  .where(Plan.__table__.c.id == plan_id)).first()

    @event.listens_for(Join, "after_insert")
    def requested(mapper, connection, join):
        plan = plan_row(connection, join.plan_id)
        add_notice(connection, plan.host_id, f"New request to join {plan.title}.")

    @event.listens_for(Join, "after_update")
    def approved(mapper, connection, join):
        if join.status == "approved":
            plan = plan_row(connection, join.plan_id)
            add_notice(connection, join.user_id, f"You’re in: {plan.title} (outing approved).")

    @event.listens_for(Memory, "after_delete")
    def forget(mapper, connection, memory):  # don't keep the place and names of a deleted memory
        connection.execute(MemoryInfo.__table__.delete().where(MemoryInfo.__table__.c.memory_id == memory.id))

    def me():
        return current_user() or abort(401)

    def inbox_of(user):
        row = db.session.get(NoticeRead, user.id)
        last = row.last_id if row else 0
        notices = Notice.query.filter_by(user_id=user.id).order_by(Notice.id.desc()).limit(50).all()
        return jsonify({"notices": [{"id": n.id, "text": n.text, "unread": n.id > last} for n in notices],
                        "messages": app.extensions["dm_unread"](user.id)})

    @app.get("/api/inbox")
    def inbox():
        return inbox_of(me())

    @app.post("/api/inbox/read")
    def mark_read():
        user = me()
        newest = Notice.query.filter_by(user_id=user.id).order_by(Notice.id.desc()).first()
        db.session.merge(NoticeRead(user_id=user.id, last_id=newest.id if newest else 0))
        db.session.commit()
        return inbox_of(user)

    @app.get("/api/memory-info")
    def memory_info():
        user = me()
        result = {}
        rows = MemoryInfo.query.join(Memory, Memory.id == MemoryInfo.memory_id).filter(Memory.user_id == user.id)
        for info in rows:  # owner only, even when the memory itself is shared
            people = [db.session.get(User, i).name for i in json.loads(info.people)
                      if not db.session.get(Block, (user.id, i)) and not db.session.get(Block, (i, user.id))]
            result[info.memory_id] = {"area": info.area, "place": info.place, "people": people}
        return jsonify({"info": result})