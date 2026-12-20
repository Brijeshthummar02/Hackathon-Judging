# HackJudge

**Score it once. See it everywhere.**

HackJudge is an open-source, role-based judging platform for hackathons. Judges score teams with sliders, and the leaderboard re-ranks live for every admin, in every room. No clipboards, no spreadsheets, no re-typing.

## Features

- **Three roles, one login.** Admins run the event, judges score, assistants handle attendance.
- **Live results.** Rankings update in real time over WebSockets, with an HTTP fallback.
- **Team import.** Bulk-import teams from an Excel file, with duplicate detection.
- **Assignments.** Map teams to judges by domain. A team assigned to one judge is locked for others.
- **Weighted criteria.** Define criteria with max points; judges score in 0.5 steps, with remarks.
- **Attendance.** Assistants mark teams present or absent and track GitHub submissions from their phones.
- **Exports.** CSV and PDF exports of rankings, per-criterion averages and judge scores.

## Tech stack

| Layer | Stack |
|---|---|
| Frontend | React 19, Vite, Tailwind CSS, shadcn/ui, React Router |
| Backend | FastAPI, asyncpg, JWT (HS256) auth, bcrypt |
| Database | PostgreSQL |

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the schema, API reference and real-time design.

## Getting started

### Prerequisites

- Node.js 18+
- Python 3.10+
- PostgreSQL 14+

### 1. Backend

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate    macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env    # then edit .env
python server.py        # http://localhost:8000
```

Environment variables (`backend/.env`):

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `SECRET_KEY` | yes | JWT signing key. Generate with `python -c "import secrets; print(secrets.token_urlsafe(48))"` |
| `CORS_ORIGINS` | no | Comma-separated extra frontend origins (localhost is allowed by default) |
| `ADMIN_USERNAME` | no | Username of the first admin (default `admin`) |
| `ADMIN_PASSWORD` | no | Password of the first admin. If empty, a random one is generated and printed once to the server log |

The database schema is created automatically on startup.

### 2. Frontend

```bash
cd frontend
npm install
cp .env.example .env    # VITE_BACKEND_URL=http://localhost:8000
npm run dev             # http://localhost:5173
```

### 3. First login

On first startup the backend creates an admin account (see `ADMIN_USERNAME` / `ADMIN_PASSWORD` above). Sign in, change the password, then create judges, assistants, criteria and teams from the admin portal.

`backend/seed_admin.py` resets the database: it **deletes all data** and creates a fresh admin. Use it only on a database you mean to wipe.

## Deployment

- **Backend:** `backend/render.yaml` is a Render blueprint. Set `DATABASE_URL`, `CORS_ORIGINS` and optionally `ADMIN_PASSWORD` in the Render dashboard; `SECRET_KEY` is generated for you.
- **Frontend:** `frontend/vercel.json` configures Vercel (SPA rewrites, asset caching). Set `VITE_BACKEND_URL` in the Vercel project's environment variables.

Never commit `.env` files. Only the `.env.example` templates belong in git.

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). To report a security issue, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
