"""Privacy and safety rules that must never break. Run: python -m pytest"""
import itertools
import os
import sys

import pytest

os.environ["DATABASE_URL"] = "sqlite://"  # in memory: never touches your real data
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from app import app  # noqa: E402

app.config["RATE_LIMITS"] = False  # tests create many accounts; the limit test turns it on

names = itertools.count()


class User:
    def __init__(self, dob="2000-01-01", password="password123"):
        self.client = app.test_client()
        self.csrf = self.client.get("/api/me").json["csrf"]
        self.username = f"user{next(names)}"
        self.signup = self.post("/signup", username=self.username, name=self.username, dob=dob, password=password)
        if self.signup.status_code < 300:
            self.csrf = self.signup.json["csrf"]

    def get(self, url):
        return self.client.get("/api" + url)

    def post(self, url, **data):
        return self.client.post("/api" + url, json={**data, "csrf": self.csrf})


def host_plan(host):
    reply = host.post("/plans", title=f"Walk {next(names)}", t="Nature", when="2027-01-09T09:00",
                      where="Secret gate", size="6", area="Indiranagar")
    return reply.json["plans"][0]["id"]


def seen_by(user, plan_id):
    return next(p for p in user.get("/plans").json["plans"] if p["id"] == plan_id)


@pytest.mark.parametrize("kwargs", [{"dob": "2015-01-01"}, {"password": "password"}])
def test_bad_signup_is_rejected(kwargs):
    assert User(**kwargs).signup.status_code == 400


def test_meeting_place_is_hidden_until_approved():
    host, guest = User(), User()
    plan = host_plan(host)
    assert seen_by(guest, plan)["where"] is None
    guest.post(f"/plans/{plan}/join")
    assert seen_by(guest, plan)["where"] is None
    request = seen_by(host, plan)["requests"][0]["id"]
    host.post(f"/joins/{request}/approve")
    assert seen_by(guest, plan)["where"] == "Secret gate"


def test_outsiders_cannot_read_plan_chat():
    host, stranger = User(), User()
    assert stranger.get(f"/plans/{host_plan(host)}/messages").status_code == 404


def test_thought_visibility():
    owner, viewer = User(), User()
    for vis in ("Only me", "Public"):
        owner.post("/corner/thought", text=vis, vis=vis)
    owner_id = owner.get("/style").json["id"]
    assert viewer.get(f"/people/{owner_id}").status_code == 404  # not discoverable
    owner.post("/corner/found", value=True)
    assert [p["text"] for p in viewer.get(f"/people/{owner_id}").json["posts"]] == ["Public"]


def test_direct_messages_need_a_connection():
    a, b = User(), User()
    assert a.post(f"/dm/{b.get('/style').json['id']}", text="hi").status_code == 404


def test_deleted_account_cannot_log_in():
    user = User()
    assert user.post("/account/delete", password="password123").status_code == 200
    user.csrf = user.client.get("/api/me").json["csrf"]
    assert user.post("/login", username=user.username, password="password123").status_code == 401


# --- security and authorisation ---

def test_posts_without_csrf_are_rejected():
    assert User().client.post("/api/corner/bio", json={"text": "x"}).status_code == 400


def test_others_cannot_change_your_things():
    owner, other = User(), User()
    plan = host_plan(owner)
    thought = owner.post("/corner/thought", text="mine", vis="Public").json["posts"][0]["id"]
    assert other.post("/corner/delete-thought", id=thought).status_code == 404
    assert other.post(f"/plans/{plan}/cancel").status_code == 400
    assert other.post(f"/outings/{plan}/cancel").status_code == 400
    assert seen_by(owner, plan)


def test_admin_page_is_hidden_from_users():
    assert User().client.get("/admin/reports").status_code == 404


def test_headers_and_health_check():
    reply = app.test_client().get("/healthz")
    assert reply.status_code == 200
    assert reply.headers["X-Frame-Options"] == "DENY"
    assert reply.headers["X-Content-Type-Options"] == "nosniff"


def test_migrations_can_run_twice():
    from app import db
    from migrate import upgrade
    with app.app_context():
        upgrade(db)

# --- API consistency ---

@pytest.mark.parametrize("url", ["/api/plans", "/api/corner/thought", "/api/style", "/api/interests"])
def test_malformed_bodies_do_not_crash(url):
    assert User().client.post(url, json=["not", "an", "object"]).status_code == 400


def test_api_errors_are_json():
    client = app.test_client()
    for url, status in (("/api/plans", 401), ("/api/nope", 404)):
        reply = client.get(url)
        assert (reply.status_code, "error" in reply.json) == (status, True)


# --- rate limits ---

@pytest.fixture
def limits():
    app.config["RATE_LIMITS"] = True
    yield
    app.config["RATE_LIMITS"] = False


def test_spam_is_limited(limits):
    user = User()
    for n in range(15):
        assert user.post("/corner/thought", text=f"t{n}", vis="Only me").status_code == 200
    reply = user.post("/corner/thought", text="too many", vis="Only me")
    assert reply.status_code == 429 and "error" in reply.json and reply.headers["Retry-After"]


def test_signups_are_limited_but_failures_are_free(limits):
    for _ in range(12):
        assert User(password="weak").signup.status_code == 400
    codes = [User().signup.status_code for _ in range(12)]
    assert codes.count(429) >= 2

# --- private and discoverable corner ---

def corner_with_content():
    owner, viewer = User(), User()
    for vis in ("Only me", "Public"):
        owner.post("/corner/thought", text=vis, vis=vis)
    return owner, viewer, owner.get("/style").json["id"]


def test_private_user_is_invisible():
    owner, viewer, owner_id = corner_with_content()
    assert viewer.get(f"/people/{owner_id}").status_code == 404
    assert str(owner_id) not in viewer.get("/previews").json["previews"]
    assert owner.get("/corner-preview/public").json["visible"] is False


def test_discoverable_user_shows_only_shared_things():
    owner, viewer, owner_id = corner_with_content()
    owner.post("/corner/found", value=True)
    assert viewer.get("/previews").json["previews"][str(owner_id)]["thoughts"] == ["Public"]
    assert owner.get("/corner-preview/public").json["posts"] == ["Public"]


def test_comments_can_be_turned_off():
    owner, viewer, owner_id = corner_with_content()
    owner.post("/corner/found", value=True)
    thought = viewer.get(f"/people/{owner_id}").json["posts"][0]["id"]
    owner.post("/corner-prefs", comments=False)
    assert viewer.post(f"/thoughts/{thought}/comment", text="hi").status_code == 403


def test_edit_thought_and_add_memory():
    owner, other = User(), User()
    thought = owner.post("/corner/thought", text="a", vis="Public").json["posts"][0]["id"]
    assert other.post(f"/thought-edit/{thought}", text="x", vis="Public").status_code == 404
    assert owner.post(f"/thought-edit/{thought}", text="b", vis="Only me").status_code == 200
    assert owner.post("/memory-new", title="Rain", day="2026-01-05").status_code == 200
    memory = owner.get("/corner").json["mem"][0]["id"]
    assert owner.get("/style").json["dates"][str(memory)] == "2026-01-05"

def test_removed_member_cannot_rejoin_and_can_be_allowed_back():
    owner, guest = User(), User()
    name = f"Circle {next(names)}"
    made = owner.post("/communities", name=name, about="x").json["list"]
    cid = next(c["id"] for c in made if c["name"] == name)
    guest.post(f"/communities/{cid}/join")
    gid = guest.get("/me").json["id"] if "id" in guest.get("/me").json else guest.get("/style").json["id"]
    assert owner.post(f"/communities/{cid}/remove-member", user=gid).status_code == 200
    assert guest.post("/corner/community", text=name).status_code == 403
    owner.post(f"/communities/{cid}/unban", user=gid)
    assert guest.post(f"/communities/{cid}/join").json["page"]["member"]


def test_unread_messages_and_blocking():
    a, b = User(), User()
    aid, bid = a.get("/style").json["id"], b.get("/style").json["id"]
    b.post("/corner/found", value=True)
    assert a.post(f"/connections/{bid}/request").status_code == 200
    b.post(f"/connections/{aid}/accept")
    a.post(f"/dm/{bid}", text="hi")
    unread = lambda: next(p["unread"] for p in b.get("/connections").json["people"] if p["id"] == aid)
    assert unread() == 1
    b.get(f"/dm/{aid}")
    assert unread() == 0
    b.post(f"/connections/{aid}/block")
    assert a.get(f"/dm/{bid}").status_code == 404
    assert a.post(f"/connections/{bid}/request").status_code == 404


def test_outing_journey_from_creation_to_memory():
    host, guest, other = User(), User(), User()
    plan = host_plan(host)
    host.post(f"/outings/{plan}/details", lat="12.97", lng="77.6")
    gid = guest.get("/style").json["id"]
    extra = lambda user: user.get("/outings").json["extras"][str(plan)]
    guest.post(f"/plans/{plan}/join")
    assert extra(guest)["pin"] is None
    assert guest.get(f"/plans/{plan}/messages").status_code == 404
    join = seen_by(host, plan)["requests"][0]["id"]
    assert host.post(f"/joins/{join}/approve").status_code == 200
    assert seen_by(guest, plan)["where"] == "Secret gate"
    assert extra(guest)["pin"] and extra(other)["pin"] is None
    assert guest.post(f"/plans/{plan}/messages", text="see you").status_code == 200
    assert guest.post(f"/plans/{plan}/attended").status_code == 409  # not started yet
    assert host.post(f"/plans/{plan}/edit", when="2020-01-01T09:00").status_code == 400
    assert host.post(f"/outings/{plan}/remove", user=gid).status_code == 200
    assert seen_by(guest, plan)["where"] is None
    assert guest.post(f"/plans/{plan}/join").status_code == 403
    assert host.post(f"/outings/{plan}/cancel").status_code == 200
    assert str(plan) not in other.get("/outings").json["extras"]


def test_full_and_past_plans_are_refused():
    host = User()
    assert host.post("/plans", title="Old", t="Art", when="2020-01-01T09:00", where="x",
                     size="4", area="Indiranagar").status_code == 400
    plan = host_plan(host)
    host.post(f"/plans/{plan}/edit", size="4")
    for guest in [User() for _ in range(3)]:
        guest.post(f"/plans/{plan}/join")
        host.post(f"/joins/{seen_by(host, plan)['requests'][-1]['id']}/approve")
    assert User().post(f"/plans/{plan}/join").status_code == 409

def test_muted_notices_and_feedback():
    owner, guest = User(), User()
    name = f"Circle {next(names)}"
    made = owner.post("/communities", name=name, about="x").json["list"]
    cid = next(c["id"] for c in made if c["name"] == name)
    owner.post("/prefs", Communities=False)
    guest.post(f"/communities/{cid}/join")
    assert not any("joined your community" in n["text"] for n in owner.get("/notices").json["notices"])
    assert guest.post("/feedback", rating="4", text="Nice").status_code == 200
    assert guest.post("/feedback", rating="9", text="x").status_code == 400
    assert guest.client.get("/admin/metrics").status_code == 404