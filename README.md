# ORBIA

**Your corner. Your people. Your experiences.**

ORBIA is a social discovery platform where you build a personal corner, find people who share your interests, and turn those interests into small real-world plans.

## Features

- **Story landing page:** a scroll-driven animated introduction.
- **Personal corner:** profile and cover images, layouts, themes, thoughts, and a memory timeline with private photos.
- **Public corners:** opt-in discovery, per-thought visibility, reactions and comments.
- **Plans:** host or join, area map and filters, host approval, group discussion, updates and weekly repeat.
- **Safety:** 18+ date of birth check (self-declared), report and block, login attempt limit, admin review and suspension.
- **Also:** in-app notifications, light and dark modes.

## Privacy

- The exact meeting place is shown only to the host and approved participants.
- Corners are hidden from others unless **Discoverable** is turned on.
- Memories and their photos are visible only to their owner. Photo metadata, including location, is removed on upload.
- Reaction counts are visible only to the author.

## Tech stack

React and Vite, Flask, SQLAlchemy, Leaflet with OpenStreetMap, Pillow. SQLite for local development and PostgreSQL in production.

## Project structure

| Path | Purpose |
|---|---|
| `app.py` | Flask app, accounts and login |
| `plans.py` | Plans, join requests, discussion, reports |
| `corner.py` | Thoughts, communities, memories, photos |
| `social.py` | Public corners, comments, notifications |
| `wsgi.py`, `Dockerfile` | Production setup |
| `frontend/src/` | React app |

## Run locally

Requires Python 3.10+ and Node.js 20.19+ or 22.12+.

```bash
git clone https://github.com/BandaVandhana/orbia.git
cd orbia
python -m venv venv
source venv/bin/activate        # Windows PowerShell: .\venv\Scripts\Activate.ps1
pip install -r requirements.txt
python app.py
```

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. Requests to `/api` are forwarded to Flask on port 5000.

To serve everything from Flask instead, run `npm run build` in `frontend/`, then `python app.py`, and open http://127.0.0.1:5000.

## Environment variables

| Variable | Local | Production | Purpose |
|---|---|---|---|
| `SECRET_KEY` | optional | required | Signs login sessions |
| `DATABASE_URL` | optional | required | Database connection (SQLite if unset locally) |
| `ADMIN_USERS` | optional | recommended | Comma-separated admin usernames |

Never commit real values.

The admin page is at `/admin/reports` on the Flask server. Register the admin account before sharing a deployed link.

## Deployment

The app deploys as a Docker web service on Render with a Neon PostgreSQL database. Set the three variables above, and pushes to `main` deploy automatically.

## Known limitations

- New tables are created automatically, but changes to existing columns need a migration.
- The login limit is kept in memory, so it resets on restart and needs a single server worker.
- Admins cannot yet delete an individual comment or post.
- Notifications are in-app only.
- This is an early prototype that has not been security audited.