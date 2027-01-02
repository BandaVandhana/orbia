"""Location privacy, weekly cancellation and host memories. Run: python -m pytest"""
from test_app import User, host_plan, seen_by


def test_pin_only_reaches_approved_people():
    host, guest = User(), User()
    plan = host_plan(host)
    host.post(f"/outings/{plan}/details", lat=12.97, lng=77.6)
    extra = lambda u: u.get("/outings").json["extras"][str(plan)]
    guest.post(f"/plans/{plan}/join")
    assert extra(guest)["pin"] is None
    host.post(f"/joins/{seen_by(host, plan)['requests'][0]['id']}/approve")
    assert extra(guest)["pin"] == [12.97, 77.6]
    guest.post(f"/outings/{plan}/leave")
    assert extra(guest)["pin"] is None


def test_cancelling_one_week_keeps_the_series():
    host = User()
    plan = host_plan(host)
    host.post(f"/outings/{plan}/details", weekly=True)
    title = seen_by(host, plan)["title"]
    assert host.post(f"/outings/{plan}/cancel", keep="on").status_code == 200
    later = [p for p in host.get("/plans").json["plans"] if p["title"] == title]
    assert [p["when"] for p in later] == ["2027-01-16T09:00"]


def test_old_cancel_route_is_gone():
    host = User()
    assert host.post(f"/plans/{host_plan(host)}/cancel").status_code == 400