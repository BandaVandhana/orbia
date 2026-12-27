# ORBIA

Orbia is a social discovery platform where people can create their own personal spaces, discover like-minded communities, and turn shared interests into real-world experiences.

Built with a React/Vite frontend and Flask + SQLite backend.

## Prerequisites

Make sure you have installed:

- Python 3.10+
- Node.js 20+
- npm

## Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/BandaVandhana/orbia.git
cd orbia
```


### 2. Set up the backend

Create and activate a virtual environment.

**Windows (PowerShell):**

```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
```

**macOS / Linux:**

```bash
python3 -m venv venv
source venv/bin/activate
```

Install dependencies:

```bash
pip install -r requirements.txt
```

Start the Flask backend:

```bash
python app.py
```

The backend runs at `http://127.0.0.1:5000`.

### 3. Set up the frontend

Open a second terminal from the repository root:

```bash
cd frontend
npm install
npm run dev
```

Open the application at:

**http://localhost:5173**

Vite proxies `/api` requests to the Flask backend at `127.0.0.1:5000`.

## Production Build

Build the frontend:

```bash
cd frontend
npm run build
```

Return to the repository root and start Flask:

```bash
cd ..
python app.py
```

Open the application at:

**http://127.0.0.1:5000**

## Environment Variables

Configure the following environment variables if required:

| Variable | Description |
|---|---|
| `SECRET_KEY` | Flask session signing key |
| `DATABASE_URL` | Optional SQLAlchemy database URL |

Set a secure `SECRET_KEY` before deploying to production. Do not commit secret values to GitHub.

## Database

Orbia uses SQLite for local development. The database is automatically created in the `instance/` directory.

## Tech Stack

- **Frontend:** React, Vite
- **Backend:** Python, Flask
- **Database:** SQLite, SQLAlchemy

## Contributing

Contributions, suggestions and improvements are welcome!