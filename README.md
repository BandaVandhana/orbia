# ORBIA

## Run the app
Needs Python 3.10 or newer. Open a terminal in this folder.

Windows:
    python -m venv venv
    venv\Scripts\activate
    pip install -r requirements.txt
    python app.py

macOS / Linux:
    python3 -m venv venv
    source venv/bin/activate
    pip install -r requirements.txt
    python app.py

Open http://127.0.0.1:5000. Stop with Ctrl+C.
Use the nav bar to switch light or dark mode.
The database (SQLite) is created automatically in the instance folder.
If installing psycopg fails, delete that line from requirements.txt (only PostgreSQL needs it).

The primary UI is `landing.html`, served by Flask. Account sessions and selected interests are stored by the backend; the remaining prototype data may still use browser local storage.
