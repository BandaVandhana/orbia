"""Private vs discoverable corner. Run: python -m pytest"""
from test_app import User


def setup():
    owner, visitor = User(), User()
    ids = owner.get("/style").json["id"]
    owner.post("/corner/thought", text="open", vis="Public")
    owner.post("/corner/thought", text="secret", vis="Only me")
    owner.post("/corner/thought", text="circle", vis="My communities")
    owner.post("/memory-new", title="Hidden memory")
    return owner, visitor, ids


def test_private_corner_is_invisible():
    owner, visitor, uid = setup()
    assert visitor.get(f"/people/{uid}").status_code == 404
    assert str(uid) not in visitor.get("/previews").json["previews"]
    assert owner.get("/corner-preview/public").json["visible"] is False


def test_discoverable_corner_shows_only_shared_items():
    owner, visitor, uid = setup()
    owner.post("/corner/found", value=True)
    view = visitor.get(f"/people/{uid}").json
    assert [p["text"] for p in view["posts"]] == ["open"]
    assert view["memories"] == []
    owner.post("/corner/found", value=False)
    assert visitor.get(f"/people/{uid}").status_code == 404


def test_comments_off_and_name_change():
    owner, visitor, uid = setup()
    owner.post("/corner/found", value=True)
    owner.post("/corner-prefs", comments=False)
    assert visitor.get(f"/people/{uid}").json["commentsOn"] is False
    assert owner.post("/account/name", name="New Name").status_code == 200
    assert visitor.get(f"/people/{uid}").json["name"] == "New Name"