"""Community pages, member lists, discussions, outings and moderation."""
import os
import re
from datetime import datetime, timedelta, timezone

from flask import abort, jsonify, request

PRESETS = {
    "Slow Shutter Circle": "Photo walks and sharing what you noticed.",
    "Quiet Pages": "Reading together and talking about books.",
    "Table for Six": "Board games in small, friendly groups.",
    "Sketch Together": "Casual drawing sessions. All levels.",
    "Green Mornings": "Walks, parks and lakes.",
    "Shared Plates": "Trying food places together.",
}

TOPICS = dict(zip(PRESETS, ("Photography", "Books", "Board games", "Art", "Nature", "Food")))


def register(app, db, current_user):
    models = {m.class_.__name__: m.class_ for m in db.Model.registry.mappers}
    User, Corner, Membership, Plan, Report = (models[n] for n in ("User", "Corner", "Membership", "Plan", "Report"))

    class Community(db.Model):
        id = db.Column(db.Integer, primary_key=True)
        name = db.Column(db.String(50), unique=True, nullable=False)
        about = db.Column(db.String(300), nullable=False, default="")
        rules = db.Column(db.String(500), nullable=False, default="Be kind. Meet in public places.")
        owner_id = db.Column(db.ForeignKey("user.id"))  # moderator; preset groups have none

    class CommunityPost(db.Model):
        id = db.Column(db.Integer, primary_key=True)
        community_id = db.Column(db.ForeignKey("community.id"), nullable=False, index=True)
        parent_id = db.Column(db.Integer, index=True)  # set for replies
        user_id = db.Column(db.ForeignKey("user.id"), nullable=False)
        text = db.Column(db.String(500), nullable=False)

    class CommunityBan(db.Model):
        community_id = db.Column(db.ForeignKey("community.id"), primary_key=True)
        user_id = db.Column(db.ForeignKey("user.id"), primary_key=True)

    class Outing(db.Model):
        plan_id = db.Column(db.Integer, primary_key=True)
        community_id = db.Column(db.ForeignKey("community.id"), nullable=False, index=True)

    def me():
        return current_user() or abort(401)

    def hidden(viewer, other_id):
        Block = models["Block"]
        return (app.extensions["is_suspended"](other_id) or db.session.get(Block, (viewer.id, other_id)) is not None
                or db.session.get(Block, (other_id, viewer.id)) is not None)

    def can_moderate(community, user):
        admins = os.environ.get("ADMIN_USERS", "").lower().replace(" ", "").split(",")
        return community.owner_id == user.id or user.username in admins

    def is_member(community, user):
        return (db.session.get(Membership, (user.id, community.name)) is not None
                and db.session.get(CommunityBan, (community.id, user.id)) is None)

    def is_banned(user_id, name):
        community = Community.query.filter_by(name=name).first()
        return bool(community and db.session.get(CommunityBan, (community.id, user_id)))

    app.extensions["is_banned"] = is_banned

    def upcoming(community, user):  # plan times are India time
        now = datetime.now(timezone(timedelta(hours=5, minutes=30))).strftime("%Y-%m-%dT%H:%M")
        plans = (db.session.get(Plan, o.plan_id) for o in Outing.query.filter_by(community_id=community.id))
        return sorted((p for p in plans if p and p.when >= now and not hidden(user, p.host_id)), key=lambda p: p.when)

    def sync():
        """Create pages for the preset groups and any already joined."""
        have = {c.name for c in Community.query}
        for name in set(PRESETS) | {m.name for m in Membership.query}:
            if name not in have:
                db.session.add(Community(name=name, about=PRESETS.get(name, "A circle for people who share this interest.")))
        db.session.commit()

    def index(user):
        sync()
        mine = [i.name for i in user.interests]
        found = [
            {"match": [i for i in mine if i.lower() == TOPICS.get(c.name, "").lower()
                       or re.search(rf"(?<!\w){re.escape(i)}(?!\w)", f"{c.name} {c.about}", re.I)],
             "next": next(({"title": p.title, "when": p.when} for p in upcoming(c, user)), None),
             "upcoming": len(upcoming(c, user)), "id": c.id, "name": c.name, "about": c.about, "joined": is_member(c, user),
             "count": Membership.query.filter_by(name=c.name).count()}
            for c in Community.query.order_by(Community.name)]
        found.sort(key=lambda c: (not c["joined"], -len(c["match"]), -c["upcoming"]))
        return jsonify({"list": found})

    def page(community, user):
        member, mod = is_member(community, user), can_moderate(community, user)
        members = []
        for m in Membership.query.filter_by(name=community.name):
            corner = db.session.get(Corner, m.user_id)
            # Others are listed only if they chose to be discoverable.
            if (member or mod) and not hidden(user, m.user_id) and (mod or m.user_id == user.id or (corner and corner.found)):
                members.append({"id": m.user_id, "name": db.session.get(User, m.user_id).name})
        posts = []
        if member or mod:
            rows = CommunityPost.query.filter_by(community_id=community.id).order_by(CommunityPost.id).all()
            show = lambda p: {"id": p.id, "name": db.session.get(User, p.user_id).name, "text": p.text,
                              "own": p.user_id == user.id, "canDelete": mod or p.user_id == user.id}
            posts = [{**show(p), "replies": [show(r) for r in rows if r.parent_id == p.id and not hidden(user, r.user_id)]}
                     for p in reversed(rows) if p.parent_id is None and not hidden(user, p.user_id)]
        if mod:
            flagged = {(r.reported_id, r.plan_title) for r in Report.query}
            authors = {p.id: p for p in CommunityPost.query.filter_by(community_id=community.id)}
            for item in [x for p in posts for x in (p, *p["replies"])]:
                row = authors[item["id"]]
                item["reported"] = (row.user_id, f"Post: {row.text}"[:80]) in flagged
        outings = []
        for plan in upcoming(community, user):
                join = next((j for j in plan.joins if j.user_id == user.id), None)
                outings.append({"id": plan.id, "title": plan.title, "when": plan.when,
                                "area": plan.place.area if plan.place else "",
                                "own": plan.host_id == user.id, "status": join.status if join else None})
        return jsonify({"page": {
            "id": community.id, "name": community.name, "about": community.about, "rules": community.rules,
            "member": member, "mod": mod, "topic": TOPICS.get(community.name, community.name[:30]), "banned": db.session.get(CommunityBan, (community.id, user.id)) is not None,
            "count": Membership.query.filter_by(name=community.name).count(),
            "members": members, "posts": posts,
            "removed": [{"id": b.user_id, "name": db.session.get(User, b.user_id).name}
                        for b in CommunityBan.query.filter_by(community_id=community.id)] if mod else [], "outings": outings}})

    def text_of(key, limit):
        return str(request.get_json().get(key, "")).strip()[:limit]

    @app.route("/api/communities", methods=["GET", "POST"])
    def communities():
        user = me()
        if request.method == "POST":
            name, about = " ".join(text_of("name", 50).split()), text_of("about", 300)
            if len(name) < 3 or not about:
                return jsonify({"error": "Add a name (3+ characters) and a description."}), 400
            sync()
            if Community.query.filter(db.func.lower(Community.name) == name.lower()).first():
                return jsonify({"error": "That community already exists."}), 409
            db.session.add(Community(name=name, about=about, owner_id=user.id))
            db.session.add(Membership(user_id=user.id, name=name))
            db.session.commit()
        return index(user)

    @app.get("/api/communities/<int:cid>")
    def community_page(cid):
        return page(db.session.get(Community, cid) or abort(404), me())

    @app.post("/api/communities/<int:cid>/<action>")
    def community_action(cid, action):
        user = me()
        community = db.session.get(Community, cid) or abort(404)
        mod = can_moderate(community, user)
        data = request.get_json()
        if action == "join" and not db.session.get(CommunityBan, (cid, user.id)):
            if (community.owner_id not in (None, user.id) and not is_member(community, user)
                    and not hidden(user, community.owner_id)):
                app.extensions["notify"](community.owner_id, f"{user.name} joined your community {community.name}.")
            db.session.merge(Membership(user_id=user.id, name=community.name))
        elif action == "leave":
            Membership.query.filter_by(user_id=user.id, name=community.name).delete()
        elif action == "post" and is_member(community, user) and text_of("text", 500):
            parent = db.session.get(CommunityPost, data["parent"]) if data.get("parent") else None
            if parent and (parent.community_id != cid or parent.parent_id or hidden(user, parent.user_id)):
                abort(400)
            db.session.add(CommunityPost(community_id=cid, user_id=user.id, text=text_of("text", 500),
                                         parent_id=parent.id if parent else None))
            if parent and parent.user_id != user.id:
                app.extensions["notify"](parent.user_id, f"{user.name} replied to your post in {community.name}.")
            if not data.get("parent"):
                for m in Membership.query.filter_by(name=community.name):
                    if m.user_id != user.id and not hidden(user, m.user_id):
                        app.extensions["notify"](m.user_id, f"New posts in {community.name}.")
        elif action in ("delete", "report"):
            post = db.session.get(CommunityPost, data.get("post"))
            if not post or post.community_id != cid or not (is_member(community, user) or mod):
                abort(404)
            if action == "report":
                db.session.add(Report(reporter_id=user.id, reported_id=post.user_id, plan_title=f"Post: {post.text}"[:80]))
            elif mod or post.user_id == user.id:
                CommunityPost.query.filter_by(parent_id=post.id).delete()
                db.session.delete(post)
            else:
                abort(403)
        elif action == "remove-member" and mod and data.get("user") not in (user.id, community.owner_id):
            target = db.session.get(User, data.get("user")) or abort(404)
            Membership.query.filter_by(user_id=target.id, name=community.name).delete()
            db.session.merge(CommunityBan(community_id=cid, user_id=target.id))
        elif action == "unban" and mod:
            CommunityBan.query.filter_by(community_id=cid, user_id=data.get("user")).delete()
        elif action == "edit" and mod and text_of("about", 300):
            community.about, community.rules = text_of("about", 300), text_of("rules", 500)
        elif action == "outing" and is_member(community, user):
            plan = db.session.get(Plan, data.get("plan"))
            if not plan or plan.host_id != user.id:
                abort(404)
            if not db.session.get(Outing, plan.id):
                for m in Membership.query.filter_by(name=community.name):
                    if m.user_id != user.id and not hidden(user, m.user_id):
                        app.extensions["notify"](m.user_id, f"New outing in {community.name}: {plan.title}.")
            db.session.merge(Outing(plan_id=plan.id, community_id=cid))
        else:
            abort(400)
        db.session.commit()
        return page(community, user)