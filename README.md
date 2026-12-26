# ORBIA

React/Vite frontend with a Flask and SQLite backend.

## Development

Python 3.10+ and Node.js 20+:

```powershell
cd "C:\Users\Dell PC\Documents\Downloads\orbia"
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
python app.py
```

In a second terminal:

```powershell
cd "C:\Users\Dell PC\Documents\Downloads\orbia\frontend"
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` requests to Flask at `127.0.0.1:5000`.

## Production

```powershell
cd frontend
npm run build
cd ..
python app.py
```

Open `http://127.0.0.1:5000`.

The database (SQLite) is created automatically in `instance/`. Local environment variables:

- `SECRET_KEY`: Flask session signing key.
- `DATABASE_URL`: optional SQLAlchemy database URL.
