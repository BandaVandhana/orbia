"""Blocking, unread counts and matching. Run: python -m pytest"""
from test_app import User, host_plan, seen_by


def pair():
    a, b = User(), User()
    for u in (a, b):
        u.uid = u.get("/style").json["id"]
        u.post("/corner/found", value=True)
    a.post(f"/connections/{b.uid}/request")
    b.post(f"/connections/{a.uid}/accept")
    return a, b


def test_unread_count_clears_when_opened():
    a, b = pair()
    a.post(f"/dm/{b.uid}", text="hi")
    assert b.get("/inbox").json["messages"] == 1
    b.get(f"/dm/{a.uid}")
    assert b.get("/inbox").json["messages"] == 0


def test_block_cuts_every_route():
    a, b = pair()
    plan = host_plan(a)
    b.post(f"/plans/{plan}/join")
    a.post(f"/people/{b.uid}/report")  # report-and-block from the corner
    assert b.post(f"/dm/{a.uid}", text="x").status_code == 404
    assert b.get(f"/people/{a.uid}").status_code == 404
    assert b.post(f"/plans/{plan}/join").status_code == 404
    assert a.uid not in [p["id"] for p in b.get("/connections").json["people"]]
    a.post(f"/unblock/{b.uid}")
    assert seen_by(b, plan)["status"] is None
    assert b.get(f"/dm/{a.uid}").status_code == 404


def test_blocked_posts_are_hidden_and_mods_see_reports():
    owner, member = pair()
    listing = owner.post("/communities", name="Clay Corner", about="Pottery").json["list"]
    cid = next(c["id"] for c in listing if c["name"] == "Clay Corner")
    member.post(f"/communities/{cid}/join")
    post = member.post(f"/communities/{cid}/post", text="spam").json["page"]["posts"][0]["id"]
    owner.post(f"/communities/{cid}/report", post=post)
    assert owner.get(f"/communities/{cid}").json["page"]["posts"][0]["reported"]
    owner.post(f"/connections/{member.uid}/block")
    assert owner.get(f"/communities/{cid}").json["page"]["posts"] == []