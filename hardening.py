"""Security headers, caching, compression and a health check."""
from flask import request


def register(app):
    try:
        from flask_compress import Compress
        Compress(app)  # gzip for pages, scripts and JSON
    except ImportError:
        pass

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