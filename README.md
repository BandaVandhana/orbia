# ORBIA

**Your corner. Your people. Your experiences.**

ORBIA is a social discovery platform where you build a personal corner, find people who share your interests, and turn those interests into small real-world plans.

## Features

- **Onboarding:** interests, a privacy explanation, suggested communities and people, and a first action.
- **Story landing page:** a scroll-driven animated introduction.
- **Personal corner:** profile and cover images, layouts, app-wide themes, editable thoughts, and dated memories with photos, added by hand or from a plan you attended. A setup checklist guides new users.
- **People:** opt-in public corners, shared interests, profile previews, reactions, comments, connection requests and direct messages with unread counts. Search by name, interest or community.
- **Communities:** dedicated pages, discussions, member lists, upcoming outings, interest matches, search, and moderator tools including removal and reinstatement.
- **Explore and outings:** suggested places, recommendations with reasons, area map, search and filters (interest, area, next 7 days, open spots, free) and an optional meeting spot pin.
- **Plans:** host approval, group chat, host and participant profiles, editing, participant removal, weekly repeat, attendance and cancellations.
- **Safety:** 18+ date of birth check (self-declared), report and block, login and rate limits, admin review, content removal and suspension.
- **Memory albums:** multiple photos with a full-screen viewer, and who went and where (visible only to you).
- **Notification centre:** connections, outings, comments and messages, with filters and unread counts. Some categories can be muted; outing notices are always sent.
- **Feedback and metrics:** in-app tester feedback and an admin page with aggregate engagement counts.
- **Account:** change password or permanently delete your account.
- **Navigation:** text-only bottom bar, with a light/dark toggle and a settings menu (account and log out) at the top right.
- **Also:** mobile layout, confirmation before destructive actions, inline form errors, offline notice and an error recovery screen.

## Privacy

- The exact meeting place and map pin are shown only to the host and approved participants.
- Direct messages work only between accepted connections, and you choose who can send requests.
- Community discussions are readable only by members and moderators.
- Corners are hidden from others unless **Discoverable** is turned on.
- Memories are private unless the owner shares them with their communities or publicly, and only discoverable corners show them.
- Photo metadata, including location, is removed on upload.
- Reaction counts are visible only to the author.
- The app records which days each account was active, to count weekly and returning users.
- You can turn comments on your corner off.
- You can preview what others, or your community members, see on your corner.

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
        cplus["corner_plus.py<br/>Edits & previews"]
        soc["social.py<br/>Sharing & notifications"]
        con["connections.py<br/>Requests & messages"]
        com["communities.py<br/>Groups & moderation"]
        out["outings.py<br/>Details & attendance"]
        mem["memories.py<br/>Albums & inbox"]
        acc["account.py<br/>Password & deletion"]
        eng["engage.py<br/>Preferences & feedback"]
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
    class auth,plan,cor,cplus,soc,con,com,out,mem,acc,eng api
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
| `corner_plus.py` | Thought editing, hand-written memories, comment controls, previews |
| `social.py` | Public corners, comments, notifications |
| `connections.py` | Connection requests, direct messages, contact privacy |
| `communities.py` | Community pages, discussions, moderation |
| `outings.py` | Outing details, profiles, attendance, meeting pins |
| `memories.py` | Memory details and notification centre |
| `account.py` | Password change and account deletion |
| `engage.py` | Notification preferences, feedback, engagement metrics |
| `hardening.py` | Security headers, rate limits, API errors, health check |
| `migrate.py` | Database migrations |
| `wsgi.py`, `Dockerfile` | Production setup |
| `tests/` | Backend tests |
| `docs/AUDIT.md` | Code audit, known risks and technical debt |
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

## Testing

```bash
pip install pytest
python -m pytest                 # backend, uses an in-memory database

cd frontend
npm test
npm run lint
npm run build
```

## Environment variables

| Variable | Local | Production | Purpose |
|---|---|---|---|
| `SECRET_KEY` | optional | required | Signs login sessions |
| `DATABASE_URL` | optional | required | Database connection (SQLite if unset locally) |
| `ADMIN_USERS` | optional | recommended | Comma-separated admin usernames |

Never commit real values.

Admin pages are at `/admin/reports` and `/admin/metrics` on the Flask server. Register the admin account before sharing a deployed link.

## Deployment

The app deploys as a Docker web service on Render with a Neon PostgreSQL database. Set the three variables above. Pushes to `main` deploy automatically, and `/healthz` can be used as the health check path.

## Known limitations

- New tables are created automatically; changes to existing columns need a numbered step in `migrate.py`.
- Login and rate limits are kept in memory, so they reset on restart and need a single server worker.
- There is no reset for a forgotten password.
- Tests run on SQLite, not PostgreSQL.
- Admins can delete only content that has been reported.
- Suggested places are not verified for opening times or rules.
- Plan times are treated as India time.
- Notifications are in-app only.
- This is an early prototype that has not been security audited.
## Email and reminders

Optional variables: `BREVO_API_KEY`, `MAIL_FROM` (a sender verified in Brevo), `APP_URL` (the deployed address) and `CRON_KEY`. Email is hidden until the first three are set. Have a scheduler send `POST /tasks/run` with the header `X-Cron-Key` every 10 minutes to create reminders and send mail.