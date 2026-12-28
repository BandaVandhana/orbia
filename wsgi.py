"""Production entry point. Local development still uses `python app.py`."""
import os

for name in ("SECRET_KEY", "DATABASE_URL"):
    if not os.environ.get(name):
        raise RuntimeError(f"Set the {name} environment variable before deploying.")

url = os.environ["DATABASE_URL"]
for prefix in ("postgres://", "postgresql://"):
    if url.startswith(prefix):
        os.environ["DATABASE_URL"] = "postgresql+psycopg://" + url[len(prefix):]

from werkzeug.middleware.proxy_fix import ProxyFix  # noqa: E402

from app import app  # noqa: E402

app.config.update(SESSION_COOKIE_SECURE=True, MAX_CONTENT_LENGTH=10_000_000)
# Behind the host's proxy, so the login limit sees each visitor's real address.
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1)