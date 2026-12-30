# ORBIA code audit, 30 December 2026

Audited commit `09645bd`, plus the fixes listed below.

## Check results

| Check | Result |
|---|---|
| Backend tests | 12/12 passed before; 19/19 after adding tests for the fixes and rate limits |
| Frontend tests | 2/2 passed |
| Frontend build | Passes |
| Lint (oxlint) | 0 errors; 10 warnings before, 7 after |
| pyflakes | Clean after removing one unused import |
| npm audit | No known vulnerabilities |
| pip-audit | Pillow 13.0.0: CVE-2026-137940. No newer release available |

## Fixed in this audit
- A non-object JSON body (e.g. a list) crashed POST endpoints with a 500. Now 400.
- API errors were HTML pages. All are now `{"error": "..."}`.
- Unknown `/api/...` URLs returned the web page with status 200. Now 404 JSON.
- Deleting a memory left its place and participant list in the database.
- Weekly community outings dropped out of their community on repeat.
- Cancelling a community outing left its link behind.
- Removed unused code and a ref written during render.

## Frontend map (`frontend/src`)

| File | Role |
|---|---|
| `main.jsx`, `App.jsx` | Entry, session check, login, signup, interests, theme switch |
| `Dashboard.jsx` | Tabs, Discover, Plans, Host, Activity, shared state |
| `Landing.jsx`, `filmScenes.js`, `Landing.css` | Scroll story |
| `Corner.jsx`, `MemoryAlbum.jsx`, `Settings.jsx` | Personal corner, album, account |
| `People.jsx`, `Connections.jsx` | Public corners, requests, direct messages |
| `Communities.jsx` | Community list and pages |
| `OutingInfo.jsx`, `Chat.jsx` | Plan card details and group chat |
| `PlanMap.jsx`, `MapPicker.jsx`, `places.js` | Maps and suggested places |
| `Notifications.jsx`, `States.jsx` | Notification centre, loading and empty states |
| `social.js`, `interests.js`, `App.css`, `index.css` | Helpers and styles |

## Backend map

| Module | Endpoints |
|---|---|
| `app.py` | `/api/me`, `signup`, `login`, `logout`, `interests`; serves the frontend |
| `plans.py` | `/api/plans`, `joins`, `messages`, `unblock`; `/admin/reports` |
| `corner.py` | `/api/corner`, `photos` |
| `social.py` | `/api/people`, `thoughts`, `comments`, `style`, `memories`, `notices` |
| `connections.py` | `/api/connections`, `dm`, `dm-report` |
| `communities.py` | `/api/communities` |
| `outings.py` | `/api/outings` |
| `memories.py` | `/api/inbox`, `memory-info` |
| `account.py` | `/api/account/password`, `delete` |
| `hardening.py`, `migrate.py`, `wsgi.py` | Headers, errors, health check, migrations, production entry |

## Implementation status

**Implemented:** accounts, landing page, corner, visibility settings, public corners, comments and reactions, connections, direct messages, communities, plans with approval, group chat, cancellations, weekly repeat, meeting pin, memories with photos, in-app notifications, reports and suspension, account deletion.

**Partial**

| Feature | Missing |
|---|---|
| Notifications | No email or push |
| Moderation | Only reported text can be deleted; profile images and photos cannot |
| Map | Pins show area centres; venue choice is a suggestion list |
| Attendance | Recorded, but not used anywhere else |
| Community outings | Also visible to non-members in Plans |
| Recommendations | Simple rules in the browser |
| Password | Can be changed, but there is no reset for a forgotten one |

**Not built by choice:** one-way follow, public popularity counts.

**Unused**
- `GET /api/notices` (replaced by `/api/inbox`)
- `GET /api/people` (replaced by `/api/connections`)
- `POST /api/plans/<id>/leave` and `cancel` (the UI uses `/api/outings`; tests still cover `cancel`)
- Corner accent `color` field and action (replaced by themes)
- `src/assets/hero.png`, `react.svg`, `vite.svg`, `public/icons.svg`
- `.tsupgrader/` (migration tool leftovers), template `frontend/README.md`

## API consistency
- Errors now share one shape. Success responses do not: each module returns its own wrapper (`plans`, `extras`, `page`, `people`, or the whole corner).
- Most changes return the refreshed list. This is simple but sends more data than needed.
- Actions are often passed in the URL (`/<action>`), and deletes use POST.
- Two endpoints manage plan cancellation and leaving, with different side effects.

## Database review
- No foreign keys on `memory_info`, `notice_read`, `outing_detail`, `plan_pin`, `attendance` or `outing.plan_id`. Cleanup is done by hand and can be missed.
- The old `/api/plans/<id>/cancel` route leaves rows in those tables.
- `membership` and the community link by name, not by community ID.
- Migrations are a small custom runner with no rollback. New tables come from `create_all`; column changes need a numbered step.
- Tests use SQLite only. PostgreSQL behaviour is not covered.
- Photos are stored in the database, which will fill the free tier first.

## Duplicate code and dependencies
- `me()`, `gone()`/`hidden()` and the admin check are repeated across backend modules.
- Four separate frontend request helpers; photo reading is written twice.
- "Repeat next week" overlaps with "Repeat every week".
- `@types/react` and `@types/react-dom` are not needed in a JavaScript project.
- Python packages are unpinned, so builds can change without notice.

## Configuration

| Variable | Required in production | Note |
|---|---|---|
| `SECRET_KEY` | Yes | Random value if unset locally, so sessions reset on restart |
| `DATABASE_URL` | Yes | Defaults to SQLite locally |
| `ADMIN_USERS` | No | Without it, nobody can review reports unless they own a community |
| `FLASK_DEBUG` | No | Never set to 1 on a server |
| `PORT` | Set by host | Defaults to 10000 in Docker |

`.gitignore` covers `.env` and local databases.

## Known bugs and risks
1. Rate limits are kept in memory: they reset on restart, and testers on one network share the signup limit (10 per hour).
2. Deleting an account removes hosted plans without telling participants.
3. The 18+ check relies on the date the user types.
4. The login limit resets on restart and needs a single server worker.
5. Weekly plans are created while handling a read request; two requests at once could duplicate one.
6. Plan times assume India time.
7. Pages poll every few seconds, which adds load and keeps the free database awake.
8. `Dashboard.jsx` holds too many responsibilities and is the main source of lint warnings.
9. No browser tests or security review by another person.

## Suggested order of work
1. A cancellation notice when an account with hosted plans is deleted.
2. Pin Python versions and add a PostgreSQL run to CI.
3. Remove unused endpoints, fields and files.
4. Split `Dashboard.jsx` and share one request helper.