# HackJudge — Hackathon Judging System

---

## 📌 What Is This?

**HackJudge** is a full-stack, role-based web platform for managing hackathon judging workflows end-to-end. It enables:

- **Admins** to configure judges, assistants, teams, scoring criteria, and assignments — and view live ranked results with export options.
- **Judges** to score their assigned teams per criterion, with real-time save feedback.
- **Assistants** to mark team attendance and track GitHub submission status.

The system replaces manual spreadsheet workflows with a structured, real-time, and exportable judging pipeline.

---

## 🏗️ System Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        FRONTEND                             │
│          React 19 + Vite + Tailwind CSS                     │
│          Hosted on Vercel (hackathon-judging-rho.vercel.app)│
│                                                             │
│  ┌──────────┐  ┌──────────┐  ┌─────────────┐               │
│  │  Admin   │  │  Judge   │  │  Assistant  │               │
│  │  Portal  │  │  Portal  │  │   Portal    │               │
│  └──────────┘  └──────────┘  └─────────────┘               │
│       │               │              │                      │
│  AuthContext (JWT stored in localStorage)                   │
│  Axios API client with Bearer token interceptors            │
│  useQuery hook (SWR-like caching + polling)                 │
│  useRealtimeResults hook (WebSocket + HTTP fallback)        │
└───────────────────────────┬─────────────────────────────────┘
                            │ HTTPS REST + WSS
┌───────────────────────────▼─────────────────────────────────┐
│                      PYTHON BACKEND                         │
│          FastAPI + asyncpg + Uvicorn                        │
│          Hosted on Render (hackathon-judging-backend)       │
│                                                             │
│  Middleware: CORS, GZip, Request-Timing                     │
│  Auth: JWT (HS256, 24h expiry) + bcrypt passwords           │
│  Cache: In-memory TTL Cache (5–15s TTL per resource)        │
│  WebSocket: /ws/admin/results (JWT-authenticated)           │
│  PDF Export: ReportLab                                      │
│  Excel Import: openpyxl                                     │
└───────────────────────────┬─────────────────────────────────┘
                            │ asyncpg connection pool (5–20)
┌───────────────────────────▼─────────────────────────────────┐
│                     PostgreSQL DATABASE                      │
│              Hosted on Render (Singapore region)            │
│  Tables: users, teams, criteria, assignments,               │
│          scores, assistant_assignments, attendance          │
└─────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────┐
│            JAVA BACKEND (Secondary / Alternate)              │
│     Spring Boot project at /java-backend (not deployed)      │
└──────────────────────────────────────────────────────────────┘
```

---

## 🗂️ Repository Structure

```
Hackathon-Judging/
├── backend/                   # Python FastAPI backend
│   ├── server.py              # Entire backend (2162 lines) — all routes, models, DB
│   ├── requirements.txt       # Python dependencies
│   ├── seed_admin.py          # Script to seed default admin user
│   ├── render.yaml            # Render deployment config
│   ├── .env / .env.example    # Environment variable templates
│   └── tests/                 # Backend test suite
│
├── frontend/                  # React + Vite frontend
│   ├── src/
│   │   ├── App.jsx            # Root app — routing, error boundary, lazy loading
│   │   ├── main.jsx           # React DOM entry point
│   │   ├── index.css          # Global design system / Tailwind config
│   │   ├── context/
│   │   │   └── AuthContext.jsx  # Auth state, JWT logic, Axios instance
│   │   ├── hooks/
│   │   │   ├── useQuery.js      # SWR-like data fetching with TTL cache
│   │   │   ├── useRealtimeResults.js  # WebSocket + fallback polling
│   │   │   └── useDebounce.js   # Input debounce utility
│   │   ├── components/
│   │   │   ├── AdminLayout.jsx   # Admin sidebar + responsive shell
│   │   │   ├── JudgeLayout.jsx   # Judge layout shell
│   │   │   ├── AssistantLayout.jsx  # Assistant layout shell
│   │   │   └── ui/              # Radix UI primitives (dialog, checkbox, slider…)
│   │   └── pages/
│   │       ├── Login.jsx        # Unified login page (all roles)
│   │       ├── admin/
│   │       │   ├── Dashboard.jsx         # Stats + live activity
│   │       │   ├── JudgeManagement.jsx   # CRUD judges
│   │       │   ├── AssistantManagement.jsx # CRUD assistants
│   │       │   ├── TeamManagement.jsx    # CRUD teams + Excel import
│   │       │   ├── CriteriaManagement.jsx # CRUD scoring criteria
│   │       │   ├── AssignmentManagement.jsx # Assign judges to teams
│   │       │   ├── AttendanceImport.jsx  # View + export attendance
│   │       │   └── Results.jsx          # Live ranked results + export
│   │       ├── judge/
│   │       │   ├── Dashboard.jsx        # Judge's assigned team list + progress
│   │       │   └── TeamScoring.jsx      # Score a team per criterion
│   │       └── assistant/
│   │           └── Dashboard.jsx        # Attendance + GitHub tracking
│   ├── vercel.json            # Vercel deployment + SPA rewrite rules
│   ├── package.json           # npm dependencies
│   └── vite.config.js         # Vite build config
│
├── java-backend/              # Spring Boot alternate backend (not in production)
│   └── src/main/java/com/hackathon/judging/
│
├── Registration.xlsx          # Sample team registration spreadsheet
└── README.md                  # Quick-start guide
```

---

## 🗄️ Database Schema

### `users`

| Column | Type | Notes |
| -------- | ------ | ------- |
| id | VARCHAR(64) PK | `admin-001`, `judge-<uuid>`, `assistant-<uuid>` |
| username | VARCHAR(255) UNIQUE | Login handle |
| password | VARCHAR(255) | bcrypt hashed |
| role | VARCHAR(32) | `admin`, `judge`, `assistant` |
| created_at | TIMESTAMPTZ | Auto |

### `teams`

| Column | Type | Notes |
| -------- | ------ | ------- |
| id | VARCHAR(64) PK | `team-<uuid>` or from Excel |
| team_name | VARCHAR(255) | Display name |
| project_name | VARCHAR(255) | Project / college name |
| leader_name | VARCHAR(255) | Team leader |
| total_members | INTEGER | Count from Excel |
| ps_no | INTEGER (1–16) | Problem Statement number |
| created_at | TIMESTAMPTZ | Auto |

### `criteria`

| Column | Type | Notes |
| -------- | ------ | ------- |
| id | VARCHAR(64) PK | `criterion-<uuid>` |
| name | VARCHAR(255) | e.g. "Innovation" |
| max_points | INTEGER | Maximum score for this criterion |
| created_at | TIMESTAMPTZ | Auto |

### `assignments`

| Column | Type | Notes |
| -------- | ------ | ------- |
| id | VARCHAR(128) PK | `assignment-<uuid>` |
| judge_id | VARCHAR(64) FK→users | CASCADE delete |
| team_id | VARCHAR(64) FK→teams | CASCADE delete, UNIQUE (one judge per team) |
| created_at | TIMESTAMPTZ | Auto |

### `scores`

| Column | Type | Notes |
| -------- | ------ | ------- |
| id | VARCHAR(128) PK | `score-<uuid>` |
| judge_id | VARCHAR(64) FK→users | CASCADE delete |
| team_id | VARCHAR(64) FK→teams | CASCADE delete |
| criterion_id | VARCHAR(64) FK→criteria | CASCADE delete |
| score | DOUBLE PRECISION | 0 to max_points |
| remarks | TEXT | Optional judge notes |
| created_at / updated_at | TIMESTAMPTZ | Upsert pattern |
| UNIQUE | (judge_id, team_id, criterion_id) | Upsert key |

### `assistant_assignments`

| Column | Type | Notes |
| -------- | ------ | ------- |
| id | VARCHAR(128) PK | `aa-<uuid>` |
| assistant_id | VARCHAR(64) FK→users | CASCADE delete |
| team_id | VARCHAR(64) FK→teams | CASCADE delete |
| UNIQUE | (assistant_id, team_id) | One record per pair |

### `attendance`

| Column | Type | Notes |
| -------- | ------ | ------- |
| id | VARCHAR(128) PK | `att-<uuid>` |
| assistant_id | VARCHAR(64) FK→users | CASCADE delete |
| team_id | VARCHAR(64) FK→teams | CASCADE delete |
| status | VARCHAR(16) | `present` or `absent` |
| github_submitted | BOOLEAN | GitHub link submitted flag |
| marked_at / updated_at | TIMESTAMPTZ | Upsert pattern |
| UNIQUE | (assistant_id, team_id) | One record per pair |

**Performance indexes:** Compound indexes on `(judge_id, team_id)`, `(team_id, criterion_id)`, `(judge_id, team_id, criterion_id)` for hot query paths.

---

## 🔐 Authentication & RBAC

### Authentication Flow

```
1. User → POST /api/auth/login { username, password }
2. Backend verifies bcrypt password hash
3. Backend issues JWT (HS256, 24h expiry) containing { sub: user_id, role, username }
4. Frontend stores JWT in localStorage
5. All subsequent requests include: Authorization: Bearer <token>
6. Backend decodes JWT claims (role embedded) — no DB roundtrip for validation
7. On 401 response → AuthContext clears token and redirects to /login
```

### Role-Based Access Control (RBAC)

| Role | Access Level | Accessible Routes |
| ------ | ------------- | ------------------- |
| **admin** | Full system control | `/admin`, `/admin/judges`, `/admin/assistants`, `/admin/teams`, `/admin/criteria`, `/admin/assignments`, `/admin/attendance`, `/admin/results` |
| **judge** | Score assigned teams only | `/judge`, `/judge/team/:teamId` |
| **assistant** | Mark attendance for assigned teams | `/assistant` |

### Frontend Route Guards (`PrivateRoute` component)

- Unauthenticated users → redirect to `/login`
- Wrong role → redirect to own role's home (e.g., judge visiting `/admin` → redirected to `/judge`)
- Loading state shows animated spinner during token verification

### Backend Guards (FastAPI `Depends`)

- `get_current_user` — validates any JWT, returns user dict
- `get_current_admin` — `get_current_user` + role check (403 if not admin)
- `get_current_assistant` — `get_current_user` + role check (403 if not assistant)
- Judge routes inline-check `current_user["role"] != "judge"`

---

## 📄 Pages — Detailed Breakdown

### `/login` — Login Page

- **Access:** Public
- **Role routing after login:**
  - `admin` → `/admin`
  - `judge` → `/judge`
  - `assistant` → `/assistant`
- Single unified form, username + password, error toast on failure

---

### Admin Portal (`/admin/*`)

All admin pages use `AdminLayout` — a fixed 260px sidebar with navigation links, user avatar, logout button, and mobile hamburger menu.

#### `/admin` — Admin Dashboard

- **Stats cards:** Total judges, teams, criteria, scores submitted
- **Live activity feed:** Recent scoring events
- **Real-time ranking preview** via WebSocket (`useRealtimeResults`)
- **Quick navigation** to all management sections

#### `/admin/judges` — Judge Management

- **List** all judges with creation date
- **Create** new judge (username + password)
- **Edit** judge username and/or password
- **Delete** judge (cascades: removes all their assignments and scores)
- Inline validation for duplicate usernames

#### `/admin/assistants` — Assistant Management

- **List** all assistants
- **Create** / **Delete** assistants
- **Assign teams** to each assistant (controls which teams they can mark attendance for)
- Multi-select team picker with current assignment display

#### `/admin/teams` — Team Management

- **List** all teams with project name, leader, member count, PS number
- **Create** team manually (team name, project name, leader, members, PS number 1–16)
- **Edit** team details
- **Delete** team (cascades: removes assignments, scores, attendance)
- **Excel Import** — upload `.xlsx`/`.xls` file (Registration.xlsx format); auto-parses multi-row teams (one row per member); deduplicates by team name or Team ID; reports created/skipped counts

#### `/admin/criteria` — Criteria Management

- **List** all scoring criteria with max points
- **Create** criterion (e.g., "Innovation" — 30 points)
- **Edit** name and max points
- **Delete** criterion (cascades: removes all scores for it)
- Criteria are shared across all judges and teams

#### `/admin/assignments` — Assignment Management

- **Assign teams to judges** — select a judge, pick teams from the unassigned pool
- **Conflict detection** — prevents assigning a team already owned by another judge (409 conflict with team/judge details)
- **One judge per team** enforced at DB level (unique index on `assignments.team_id`)
- **View** current assignments per judge
- **Export to PDF** — landscape A4 PDF with judge-team table + pending (unassigned) teams section

#### `/admin/attendance` — Attendance Overview

- **View** all attendance records across all assistants
- Shows team name, leader, status (present/absent), GitHub submission flag, assistant name, timestamp
- **Export to PDF** — styled A4 PDF with color-coded status cells (green=present, red=absent) and GitHub column

#### `/admin/results` — Live Results

- **Real-time ranked leaderboard** via WebSocket (falls back to 15s polling if WS unavailable)
- Displays: Rank, Team Name, Project, Total Score, per-criterion averages, per-judge totals, judge remarks
- **WebSocket status indicator** (connected/polling)
- **Export CSV** — Rank, Team Name, Project Name, Total Score
- **Export PDF (Rankings)** — landscape A4, clean ranking table
- **Export PDF (Scoring)** — detailed table with criteria breakdown and judge totals

---

### Judge Portal (`/judge/*`)

All judge pages use `JudgeLayout` — a simpler header layout with logout.

#### `/judge` — Judge Dashboard

- Lists all teams assigned to the logged-in judge
- Shows **scoring progress** per team (e.g., "3/5 criteria scored")
- Progress bars with completion percentage
- Clicking a team navigates to `/judge/team/:teamId`

#### `/judge/team/:teamId` — Team Scoring

- Displays team details (name, project, leader, members, PS number)
- Lists all criteria with **sliders** (0 to max_points) for score input
- Optional **remarks** text field per criterion
- **Batch submit** — sends all scores in a single POST `/api/judge/scores/batch`
- **Upsert logic** — re-submitting updates existing scores (no duplicates)
- Shows previously saved scores pre-populated
- Score validation: clamps to [0, max_points]

---

### Assistant Portal (`/assistant`)

Uses `AssistantLayout` — minimal header with logout.

#### `/assistant` — Assistant Dashboard

- Lists only teams assigned to the logged-in assistant
- **Mark attendance** per team: toggle Present / Absent (PATCH upsert)
- **GitHub Submission toggle** per team — separate PATCH endpoint
- Visual status badges (green = present, grey = absent, purple = GitHub submitted)
- Changes persist immediately via API upsert

---

## 🔌 Complete API Reference

### Auth

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/auth/login` | None | Login → returns JWT + user object |
| GET | `/api/auth/me` | Any | Get current user profile |

### Admin — Judges

| Method | Endpoint | Auth | Description |
| -------- | ---------- | ------ | ------------- |
| GET | `/api/admin/judges` | Admin | List all judges (cached 15s) |
| POST | `/api/admin/judges` | Admin | Create judge |
| PUT | `/api/admin/judges/:id` | Admin | Update judge username/password |
| DELETE | `/api/admin/judges/:id` | Admin | Delete judge (cascade) |

### Admin — Assistants

| Method | Endpoint | Auth | Description |
| -------- | ---------- | ------ | ------------- |
| GET | `/api/admin/assistants` | Admin | List all assistants |
| POST | `/api/admin/assistants` | Admin | Create assistant |
| DELETE | `/api/admin/assistants/:id` | Admin | Delete assistant |
| POST | `/api/admin/assistant-assignments` | Admin | Set teams for assistant |
| GET | `/api/admin/assistant-assignments` | Admin | Get all assistant→team mappings |

### Admin — Teams

| Method | Endpoint | Auth | Description |
| -------- | ---------- | ------ | ------------- |
| GET | `/api/admin/teams` | Admin | List all teams (cached 15s) |
| POST | `/api/admin/teams` | Admin | Create team manually |
| PUT | `/api/admin/teams/:id` | Admin | Update team |
| DELETE | `/api/admin/teams/:id` | Admin | Delete team (cascade) |
| POST | `/api/admin/import/excel` | Admin | Bulk import teams from .xlsx |

### Admin — Criteria

| Method | Endpoint | Auth | Description |
| -------- | ---------- | ------ | ------------- |
| GET | `/api/admin/criteria` | Admin | List all criteria (cached 15s) |
| POST | `/api/admin/criteria` | Admin | Create criterion |
| PUT | `/api/admin/criteria/:id` | Admin | Update criterion |
| DELETE | `/api/admin/criteria/:id` | Admin | Delete criterion (cascade) |

### Admin — Assignments

| Method | Endpoint | Auth | Description |
| -------- | ---------- | ------ | ------------- |
| GET | `/api/admin/assignments` | Admin | Judge→team map (cached 10s) |
| POST | `/api/admin/assignments` | Admin | Set teams for judge (conflict check) |
| GET | `/api/admin/assignments/pdf` | Admin | Export assignments PDF |

### Admin — Attendance

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/admin/attendance` | Admin | All attendance records |
| GET | `/api/admin/attendance/pdf` | Admin | Export attendance PDF |

### Admin — Results & Exports

| Method | Endpoint | Auth | Description |
| -------- | ---------- | ------ | ------------- |
| GET | `/api/admin/results` | Admin | Ranked results (cached 5s) |
| GET | `/api/admin/export/csv` | Admin | Download results CSV |
| GET | `/api/admin/export/pdf?pdf_type=rankings` | Admin | Rankings PDF |
| GET | `/api/admin/export/pdf?pdf_type=scoring` | Admin | Detailed scoring PDF |

### Judge

| Method | Endpoint | Auth | Description |
| -------- | ---------- | ------ | ------------- |
| GET | `/api/judge/teams` | Judge | Assigned teams only |
| GET | `/api/judge/criteria` | Judge | All criteria |
| POST | `/api/judge/scores` | Judge | Submit single score (upsert) |
| POST | `/api/judge/scores/batch` | Judge | Submit all scores at once |
| GET | `/api/judge/scores` | Judge | Get my submitted scores |
| GET | `/api/judge/progress` | Judge | Completion progress per team |

### Assistant

| Method | Endpoint | Auth | Description |
| -------- | ---------- | ------ | ------------- |
| GET | `/api/assistant/teams` | Assistant | Assigned teams only |
| GET | `/api/assistant/attendance` | Assistant | My attendance records |
| POST | `/api/assistant/attendance` | Assistant | Mark/update attendance (upsert) |
| PATCH | `/api/assistant/attendance/github` | Assistant | Toggle GitHub submitted flag |

### WebSocket

| Endpoint | Auth | Description |
|----------|------|-------------|
| `WS /ws/admin/results?token=<jwt>` | Admin JWT in query param | Real-time results broadcast |

---

## ⚡ Real-Time Architecture

### WebSocket Flow

1. Admin opens Results page → `useRealtimeResults` connects to `wss://backend/ws/admin/results?token=<jwt>`
2. Backend validates JWT, rejects if not admin (code 4003)
3. On connect: backend immediately sends current results snapshot
4. On any judge score submission: `_broadcast_results()` fires asynchronously to all connected admins
5. Heartbeat: client sends `"ping"` every 30s; server responds `{"type": "pong"}`
6. On disconnect: client exponential backoff reconnect (1s → 2s → 4s … max 30s, max 10 attempts)
7. During reconnect window: falls back to HTTP polling every 15s
8. Change deduplication: JSON hash comparison prevents unnecessary React re-renders

---

## 🧩 Frontend Architecture

### State Management

- **AuthContext** — global user/token state; Axios instance with auto-token injection; 401 → auto-logout redirect
- **useQuery** — SWR-like hook; in-memory TTL cache (30s default); stale-while-revalidate; request deduplication; optimistic `mutate()`
- **useRealtimeResults** — WebSocket with HTTP fallback for admin live results
- **useDebounce** — debounces search inputs

### Code Splitting

All pages are lazy-loaded via `React.lazy()` + `<Suspense>` with a branded loading spinner. Error Boundary catches render errors with a reload prompt.

### UI Components

- **Radix UI primitives**: Dialog, Checkbox, Label, Separator, Slider, Slot
- **Lucide React** icons
- **Sonner** toast notifications (top-right, rich colors)
- **Tailwind CSS** with custom design tokens

### Design System Colors

| Token | Value | Usage |
| ------- | ------- | ------- |
| Primary | `#10367D` | Sidebar, buttons, headers |
| Accent | `#A5CE00` | Active indicators, highlights |
| Surface | `#FAFBFE` | Page background |
| Border | `#EBEBEB` | Card and sidebar borders |
| Text Primary | `#111827` | Main body text |
| Text Muted | `#6B7280` | Labels, subtitles |

---

## 🚀 Deployment

### Frontend — Vercel

- **URL:** `https://hackathon-judging-rho.vercel.app` and `https://www.uniattend.live`
- **Build:** `npm run build` → Vite output to `/build`
- **SPA routing:** All paths rewrite to `index.html`
- **Static asset caching:** 1 year immutable cache on `/assets/*`
- **Env:** `VITE_BACKEND_URL=https://hackathon-judging-backend.onrender.com`

### Backend — Render

- **URL:** `https://hackathon-judging-backend.onrender.com`
- **Runtime:** Python, free plan
- **Start command:** `uvicorn server:app --host 0.0.0.0 --port $PORT`
- **Health check:** `GET /health`
- **DB:** PostgreSQL on Render (Singapore, `hackathon_judging_db`)
- **Env vars:** `DATABASE_URL`, `SECRET_KEY` (auto-generated), `CORS_ORIGINS`, `ADMIN_PASSWORD` (optional)

### Database — Render PostgreSQL (Singapore)

- External URL for local dev, internal URL for production
- Connection pool: min 5, max 20 connections, 30s command timeout

---

## 🔧 Backend Performance Features

| Feature | Implementation |
| --------- | --------------- |
| **Connection Pooling** | asyncpg pool (5–20 connections) |
| **In-Memory Cache** | TTLCache: judges/assistants (15s), teams (15s), criteria (15s), assignments (10s), results (5s) |
| **Cache Invalidation** | Prefix-based invalidation on every mutating operation |
| **SQL Aggregation** | `AVG()`, `SUM()` in DB instead of Python loops for results |
| **Compound Indexes** | `(judge_id, team_id)`, `(team_id, criterion_id)`, `(judge_id, team_id, criterion_id)` |
| **Upsert Pattern** | `INSERT ... ON CONFLICT DO UPDATE` for scores and attendance |
| **Batch Operations** | `executemany()` for bulk assignment inserts |
| **GZip Compression** | All responses > 500 bytes compressed |
| **Request Timing** | `X-Response-Time` header; warns on requests > 500ms |
| **JWT Fast Path** | Role embedded in JWT → no DB lookup per request |

---

## 🧪 First Admin Account

On first startup the backend creates an admin account if none exists:

- **Username:** `ADMIN_USERNAME` (defaults to `admin`)
- **Password:** `ADMIN_PASSWORD` from the environment, or, if unset, a random password printed once to the server log

Change the password after first login. Judges and assistants are created by the admin via the UI. Their passwords are set at creation time and can be updated by the admin.

---

## 📦 Tech Stack Summary

### Frontend

| Technology | Version | Purpose |
| ----------- | --------- | --------- |
| React | 19.x | UI framework |
| Vite | 6.x | Build tool |
| React Router DOM | 7.x | Client-side routing |
| Tailwind CSS | 3.x | Utility-first styling |
| Radix UI | Latest | Accessible UI primitives |
| Axios | 1.x | HTTP client |
| Lucide React | Latest | Icon library |
| Sonner | 2.x | Toast notifications |
| jsPDF + autotable | Latest | Client-side PDF (judge side) |
| Vercel Analytics | 1.x | Usage analytics |

### Backend

| Technology | Version | Purpose |
| ----------- | --------- | --------- |
| FastAPI | 0.110.1 | Async REST framework |
| Uvicorn | 0.25.0 | ASGI server |
| asyncpg | 0.30.0 | Async PostgreSQL driver |
| Pydantic | 2.12.5 | Data validation |
| python-jose | 3.3.0 | JWT encoding/decoding |
| passlib + bcrypt | 1.7.4 / 4.1.3 | Password hashing |
| ReportLab | 4.4.9 | Server-side PDF generation |
| openpyxl | ≥3.1.0 | Excel file parsing |
| python-dotenv | 1.2.1 | Env variable loading |

---

## 🔄 Key Workflows

### Hackathon Setup Workflow (Admin)

1. **Import Teams** → Upload Registration.xlsx (or add manually)
2. **Create Judges** → Add judge accounts with credentials
3. **Create Criteria** → Define scoring dimensions with max points
4. **Assign Teams** → Map each judge to their batch of teams
5. **Create Assistants** → Add assistant accounts
6. **Assign Teams to Assistants** → Map teams for attendance tracking

### Judging Workflow

1. Judge logs in → sees assigned teams and progress
2. Clicks a team → scoring sliders appear per criterion
3. Scores + optional remarks → batch submit
4. Admin Results page updates in real-time via WebSocket

### Attendance Workflow

1. Assistant logs in → sees assigned teams
2. Marks each team as Present/Absent
3. Toggles GitHub submission status per team
4. Admin can view full attendance report and export PDF

### Results Workflow

1. Admin opens Results page → WebSocket connects
2. Live ranking updates as judges submit scores
3. Scoring uses **average across judges** per criterion
4. Total = sum of all criterion averages
5. Admin exports CSV or PDF (rankings or detailed scoring)
