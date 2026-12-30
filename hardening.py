"""Security headers, caching, compression and a health check."""
from flask import jsonify, request
from werkzeug.exceptions import HTTPException


def register(app):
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