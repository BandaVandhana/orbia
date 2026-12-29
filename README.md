# ORBIA

**Your corner. Your people. Your experiences.**

ORBIA is a social discovery platform where you build a personal corner, find people who share your interests, and turn those interests into small real-world plans.

## Features

- **Story landing page:** a scroll-driven animated introduction.
- **Personal corner:** profile and cover images, layouts, app-wide themes, thoughts, and dated memories with photos.
- **People:** opt-in public corners, shared interests, reactions, comments, connection requests and direct messages.
- **Communities:** dedicated pages, discussions, member lists, outings and moderator tools.
- **Explore and outings:** suggested places, recommendations with reasons, area map, filters and an optional meeting spot pin.
- **Plans:** host approval, group chat, host and participant profiles, weekly repeat, attendance and cancellations.
- **Safety:** 18+ date of birth check (self-declared), report and block, login attempt limit, admin review, content removal and suspension.
- **Also:** in-app notifications, light and dark modes.

## Privacy

- The exact meeting place and map pin are shown only to the host and approved participants.
- Direct messages work only between accepted connections, and you choose who can send requests.
- Community discussions are readable only by members and moderators.
- Corners are hidden from others unless **Discoverable** is turned on.
- Memories are private unless the owner shares them with their communities or publicly, and only discoverable corners show them.
- Photo metadata, including location, is removed on upload.
- Reaction counts are visible only to the author.

## Architecture

```mermaid
flowchart TB
    user(["👤 User's browser"])

    subgraph FE["🎨 Frontend · React + Vite"]
        direction LR
        landing["Story landing"]
        corner["Corner & People"]
        groups["Communities"]
        plans["Explore, Plans & Map"]
    end

    subgraph BE["⚙️ Backend · Flask + Gunicorn (Docker on Render)"]
        direction LR
        auth["app.py<br/>Accounts & login"]
        plan["plans.py<br/>Plans, chat, safety"]
        cor["corner.py<br/>Thoughts & memories"]
        soc["social.py<br/>Sharing & notifications"]
        con["connections.py<br/>Requests & messages"]
        com["communities.py<br/>Groups & moderation"]
        out["outings.py<br/>Details & attendance"]
    end

    db[("🗄️ PostgreSQL · Neon<br/>Data & photos")]
    osm["🗺️ OpenStreetMap<br/>Map tiles"]
    git["🐙 GitHub"]

    user --> FE
    FE -->|"JSON over HTTPS /api"| BE
    BE -->|"SQLAlchemy"| db
    plans -.->|"loads tiles"| osm
    git -.->|"push to main auto-deploys"| BE

    classDef ui fill:#ece6f6,stroke:#8a78b8,color:#2f2a45
    classDef api fill:#e2efe8,stroke:#4a7262,color:#203a30
    classDef data fill:#fbe6da,stroke:#b06a4c,color:#4a2a1c
    classDef ext fill:#e0ecf4,stroke:#4d7596,color:#1f3547

    class landing,corner,groups,plans ui
    class auth,plan,cor,soc,con,com,out api
    class db data
    class user,osm,git ext
```

In production, Flask also serves the built React app, so both run as one web service.

## Tech stack

React and Vite, Flask, SQLAlchemy, Leaflet with OpenStreetMap, Pillow. SQLite for local development and PostgreSQL in production.

## Project structure

| Path | Purpose |
|---|---|
| `app.py` | Flask app, accounts and login |
| `plans.py` | Plans, join requests, discussion, reports |
| `corner.py` | Thoughts, communities, memories, photos |
| `social.py` | Public corners, comments, notifications |
| `connections.py` | Connection requests, direct messages, contact privacy |
| `communities.py` | Community pages, discussions, moderation |
| `outings.py` | Outing details, profiles, attendance, meeting pins |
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
- Admins can delete only content that has been reported.
- Suggested places are not verified for opening times or rules.
- Plan times are treated as India time.
- Notifications are in-app only.
- This is an early prototype that has not been security audited.