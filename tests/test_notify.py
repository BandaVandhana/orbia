"""Reminders, repeated notices and email delivery. Run: python -m pytest"""
import re

from test_app import User, app, host_plan
import notify


def texts(user):
    return [n["text"] for n in user.get("/inbox").json["notices"]]


def test_one_reminder_the_day_before(monkeypatch):
    monkeypatch.setattr(notify, "india_now", lambda: notify.datetime(2027, 1, 8, 10, 0))
    host = User()
    host_plan(host)
    texts(host)
    assert len([t for t in texts(host) if t.startswith("Reminder:")]) == 1


def test_email_needs_confirmation_and_retries(monkeypatch):
    for key, value in {"BREVO_API_KEY": "k", "MAIL_FROM": "a@b.co", "APP_URL": "https://x", "CRON_KEY": "c"}.items():
        monkeypatch.setenv(key, value)
    outbox, working = [], [True]
    def urlopen(req, timeout):
        if not working[0]:
            raise OSError
        outbox.append(req.data.decode())
        return open(__file__)
    monkeypatch.setattr(notify.urllib.request, "urlopen", urlopen)
    host, guest = User(), User()
    assert host.post("/email", address="host@example.com").status_code == 200
    path = re.search(r"https://x(/email/confirm/[\w.\-]+)", outbox[-1]).group(1)
    assert host.client.post(path).status_code == 200
    plan = host_plan(host)
    guest.post(f"/plans/{plan}/join")
    run = lambda: app.test_client().post("/tasks/run", headers={"X-Cron-Key": "c"}).json["emails"]
    working[0] = False
    assert run() == 0
    working[0] = True
    assert run() == 1
    assert run() == 0
    assert app.test_client().post("/tasks/run").status_code == 404