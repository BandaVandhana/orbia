"""Change password and delete account."""
from flask import abort, jsonify, request, session
from sqlalchemy import delete, or_, select, update
from werkzeug.security import check_password_hash, generate_password_hash


def register(app, db, current_user):
    def confirmed_user():
        user = current_user() or abort(401)
        given = str(request.get_json().get("password", ""))
        return user if check_password_hash(user.password_hash, given) else None

    def purge(table, condition):
        """Delete rows, first removing whatever points at them through a foreign key."""
        if "id" in table.c:
            ids = [row[0] for row in db.session.execute(select(table.c.id).where(condition))]
            if not ids:
                return
            for child in db.metadata.tables.values():
                for key in child.foreign_keys:
                    if key.column.table is table and child is not table:
                        purge(child, key.parent.in_(ids))
        db.session.execute(delete(table).where(condition))

    def erase(user):
        t = db.metadata.tables
        ids = lambda name, column: [r[0] for r in db.session.execute(
            select(t[name].c.id).where(t[name].c[column] == user.id))]
        plans, memories = ids("plan", "host_id"), ids("memory", "user_id")
        # Communities stay for their members; they just lose this moderator.
        db.session.execute(update(t["community"]).where(t["community"].c.owner_id == user.id).values(owner_id=None))
        posts = ids("community_post", "user_id")
        db.session.execute(delete(t["community_post"]).where(t["community_post"].c.parent_id.in_(posts)))
        # Tables that refer to ids without a foreign key.
        for table in t.values():
            keys = {k.parent.name for k in table.foreign_keys}
            for column, values in (("user_id", [user.id]), ("plan_id", plans), ("memory_id", memories)):
                if column in table.c and column not in keys and values:
                    db.session.execute(delete(table).where(table.c[column].in_(values)))
        purge(t["user"], t["user"].c.id == user.id)
        db.session.commit()

    @app.post("/api/account/name")
    def change_name():
        user = current_user() or abort(401)
        name = str(request.get_json().get("name", "")).strip()[:60]
        if not name:
            return jsonify({"error": "Enter your name."}), 400
        user.name = name
        db.session.commit()
        return jsonify({"ok": True})

    @app.post("/api/account/password")
    def change_password():
        user = confirmed_user()
        new = str(request.get_json().get("new", ""))
        if not user:
            return jsonify({"error": "Current password is wrong."}), 400
        if not (8 <= len(new) <= 64 and any(c.isalpha() for c in new) and any(c.isdigit() for c in new)):
            return jsonify({"error": "Use 8-64 characters with a letter and a number."}), 400
        user.password_hash = generate_password_hash(new)
        db.session.commit()
        return jsonify({"ok": True})

    @app.post("/api/account/delete")
    def delete_account():
        user = confirmed_user()
        if not user:
            return jsonify({"error": "Password is wrong."}), 400
        erase(user)
        session.clear()
        return jsonify({"ok": True})