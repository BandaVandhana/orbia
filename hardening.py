"""Security headers, caching, compression and a health check."""
import re
import threading
import time
from collections import defaultdict, deque

from flask import g, jsonify, request, session
from werkzeug.exceptions import HTTPException


# (group, path pattern, how many, per how many seconds). Only successful actions count.
LIMITS = [
    ("signup", r"/api/signup", 10, 3600),  # per network address
    ("message", r"/api/(dm/\d+|plans/\d+/messages)", 30, 60),
    ("post", r"/api/(corner/thought|thoughts/\d+/comment|communities/\d+/post)", 15, 60),
    ("request", r"/api/(plans/\d+/join|connections/\d+/request)", 20, 3600),
    ("create", r"/api/(plans|plans/\d+/repeat|communities)", 10, 3600),
    ("email", r"/api/email", 3, 3600),
    ("report", r".*(/report|/dm-report/\d+)", 10, 3600),
]


def register(app):
    hits, lock = defaultdict(deque), threading.Lock()  # in memory: needs a single worker

    @app.before_request
    def limit():
        if request.method != "POST" or not app.config.get("RATE_LIMITS", True):
            return None
        for group, pattern, most, seconds in LIMITS:
            if re.fullmatch(pattern, request.path):
                who = request.remote_addr if group == "signup" else session.get("uid") or request.remote_addr
                now = time.monotonic()
                with lock:
                    recent = hits[group, who]
                    while recent and now - recent[0] > seconds:
                        recent.popleft()
                    if len(recent) >= most:
                        reply = jsonify({"error": "You’re doing that too often. Please try again later."})
                        reply.headers["Retry-After"] = str(int(seconds - (now - recent[0])) + 1)
                        return reply, 429
                    recent.append(now)  # reserved now; released below if the action fails
                    g.hit = (recent, now)
                return None
        return None

    @app.after_request
    def release(response):
        if "hit" in g and response.status_code >= 400:
            recent, stamp = g.pop("hit")
            with lock:
                if stamp in recent:
                    recent.remove(stamp)
        return response

    try:
        from flask_compress import Compress
        Compress(app)  # gzip for pages, scripts and JSON
    except ImportError:
        pass

    @app.before_request
    def unknown_api():  # otherwise the page's catch-all answers with HTML and status 200
        if request.path.startswith("/api/") and request.url_rule and request.url_rule.rule == "/<path:path>":
            return jsonify({"error": "Not found."}), 404

    @app.errorhandler(HTTPException)
    def api_errors(error):  # every API error has the same shape: {"error": "..."}
        if not request.path.startswith("/api/"):
            return error
        messages = {400: "Bad request. Refresh and try again.", 401: "Please log in.",
                    404: "Not found.", 405: "Method not allowed.", 413: "That upload is too large."}
        return jsonify({"error": messages.get(error.code, "Something went wrong.")}), error.code

    @app.get("/healthz")
    def healthz():
        return {"ok": True}

    @app.after_request
    def headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"  # map tiles need a referrer
        response.headers["Permissions-Policy"] = "geolocation=(), camera=(), microphone=()"
        if request.is_secure:
            response.headers["Strict-Transport-Security"] = "max-age=31536000"
        if request.path.startswith("/assets/") and response.status_code == 200:
            # Vite puts a content hash in these names, so they can be cached for a year.
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        elif request.path.startswith("/api/"):
            response.headers["Cache-Control"] = "private, no-store"
        return response