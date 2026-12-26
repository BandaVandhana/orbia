# React migration inventory

- Source: Flask-rendered HTML (`landing.html`) plus browser local state.
- Target: React 19/Vite frontend with Flask JSON API and SQLite.
- Frontend: `frontend/`
- API: `/api/me`, `/api/signup`, `/api/login`, `/api/logout`, `/api/interests`
- Source baseline: Flask routes and account/interests smoke-tested before migration.
- Target validation: frontend `node --test` and `npm run build`; Flask syntax/API smoke tests.
