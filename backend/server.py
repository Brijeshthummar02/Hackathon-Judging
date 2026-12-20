from contextlib import asynccontextmanager
from fastapi import FastAPI, APIRouter, HTTPException, Depends, status, Query, Request, Response, WebSocket, WebSocketDisconnect, UploadFile, File
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from starlette.middleware.gzip import GZipMiddleware
import asyncpg
from jose import JWTError, jwt
from passlib.context import CryptContext
import os
import secrets
import logging
import time
import hashlib
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional, Dict, Any
from collections import defaultdict
from datetime import datetime, timezone, timedelta
import io
import csv
import uuid
import json
import asyncio
import re
try:
    import openpyxl
    OPENPYXL_AVAILABLE = True
except ImportError:
    OPENPYXL_AVAILABLE = False
from reportlab.lib.pagesizes import letter, A4, landscape
from reportlab.lib import colors
from reportlab.lib.units import inch
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_CENTER
from fastapi.responses import StreamingResponse, JSONResponse

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# Security setup
SECRET_KEY = os.environ.get('SECRET_KEY')
if not SECRET_KEY:
    raise RuntimeError("SECRET_KEY is not set. Add it to backend/.env (see .env.example).")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 1440  # 24 hours

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
security = HTTPBearer()

# PostgreSQL connection pool (initialized at startup)
pool: asyncpg.Pool = None

DATABASE_URL = os.environ.get('DATABASE_URL', '')

# ──── In-Memory TTL Cache ────
class TTLCache:
    """Simple thread-safe in-memory cache with TTL expiry."""
    def __init__(self):
        self._store: Dict[str, Any] = {}
        self._expiry: Dict[str, float] = {}

    def get(self, key: str) -> Any:
        if key in self._store:
            if time.monotonic() < self._expiry[key]:
                return self._store[key]
            del self._store[key]
            del self._expiry[key]
        return None

    def set(self, key: str, value: Any, ttl_seconds: float = 5.0):
        self._store[key] = value
        self._expiry[key] = time.monotonic() + ttl_seconds

    def invalidate(self, *prefixes: str):
        """Invalidate all keys starting with any of the given prefixes."""
        keys_to_delete = [
            k for k in self._store
            if any(k.startswith(p) for p in prefixes)
        ]
        for k in keys_to_delete:
            self._store.pop(k, None)
            self._expiry.pop(k, None)

    def clear(self):
        self._store.clear()
        self._expiry.clear()

_cache = TTLCache()

# ──── WebSocket Connection Manager ────
class ConnectionManager:
    """Manages active WebSocket connections for real-time broadcasting."""
    def __init__(self):
        self.active_connections: list[WebSocket] = []
        self._lock = asyncio.Lock()

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        async with self._lock:
            self.active_connections.append(websocket)
            active = len(self.active_connections)
        logging.info(f"WebSocket connected. Active: {active}")

    async def disconnect(self, websocket: WebSocket):
        async with self._lock:
            try:
                self.active_connections.remove(websocket)
            except ValueError:
                return
            active = len(self.active_connections)
        logging.info(f"WebSocket disconnected. Active: {active}")

    async def broadcast_json(self, data: Any):
        """Send JSON data to all connected clients. Removes stale connections."""
        async with self._lock:
            connections = list(self.active_connections)

        stale = []
        for ws in connections:
            try:
                await ws.send_json(data)
            except Exception:
                stale.append(ws)
        if stale:
            async with self._lock:
                for ws in stale:
                    try:
                        self.active_connections.remove(ws)
                    except ValueError:
                        pass

ws_manager = ConnectionManager()

# ──── Excel Helper: smart multi-row team parsing ────
def parse_excel_teams(file_bytes: bytes) -> List[Dict]:
    """Parse Registration.xlsx-style data into team records.

    Expected fields:
    - Team ID (preferred for DB id)
    - Team Name
    - Candidate role / Candidate's Name (for leader + member count)
    - Candidate's Organisation (used as college/project name)
    """
    if not OPENPYXL_AVAILABLE:
        raise HTTPException(status_code=500, detail="openpyxl not installed on server")
    wb = openpyxl.load_workbook(io.BytesIO(file_bytes), data_only=True)
    ws = wb.active

    # Detect column positions from header row 1
    header_row = [
        str(cell.value).strip().lower() if cell.value else ''
        for cell in next(ws.iter_rows(min_row=1, max_row=1))
    ]

    def col_idx(required_keywords: List[str], fallback: Optional[int] = None) -> Optional[int]:
        for i, h in enumerate(header_row):
            if all(kw in h for kw in required_keywords):
                return i
        return fallback

    team_id_col = col_idx(['team', 'id'], 0)
    team_name_col = col_idx(['team', 'name'], 1)
    role_col = col_idx(['candidate', 'role'])
    if role_col is None:
        role_col = col_idx(['role'], 2)
    name_col = col_idx(["candidate's", 'name'])
    if name_col is None:
        name_col = col_idx(['name'], 3)
    org_col = col_idx(['organisation'])
    if org_col is None:
        org_col = col_idx(['organization'])
    if org_col is None:
        org_col = col_idx(['college'])
    if org_col is None:
        org_col = 10

    rows = list(ws.iter_rows(min_row=2, values_only=True))
    teams_map: Dict[str, Dict] = {}
    current_key: Optional[str] = None

    for row in rows:
        def cell(i: Optional[int]):
            if i is None:
                return None
            try:
                return row[i]
            except Exception:
                return None

        team_id_val = str(cell(team_id_col) or '').strip()
        team_name_val = str(cell(team_name_col) or '').strip()
        role_val = str(cell(role_col) or '').strip().lower()
        name_val = str(cell(name_col) or '').strip()
        college_val = str(cell(org_col) or '').strip()

        # A new team starts when Team ID or Team Name appears.
        if team_id_val or team_name_val:
            # Prefer Team ID as unique key. If absent, fall back to team name.
            current_key = team_id_val or team_name_val.lower()
            teams_map[current_key] = {
                'team_id': team_id_val,
                'team_name': team_name_val,
                'college_name': college_val,
                'project_name': college_val or team_name_val,
                'leader_name': '',
                'total_members': 0,
            }

        if not current_key or current_key not in teams_map:
            continue

        team = teams_map[current_key]

        # Fill missing team basics from subsequent continuation rows.
        if not team.get('team_name') and team_name_val:
            team['team_name'] = team_name_val
        if not team.get('college_name') and college_val:
            team['college_name'] = college_val
            team['project_name'] = college_val

        # Count only rows that represent a person.
        if name_val:
            team['total_members'] += 1
            if 'leader' in role_val and not team['leader_name']:
                team['leader_name'] = name_val

    parsed = []
    for team in teams_map.values():
        team_id = str(team.get('team_id') or '').strip()
        team_name = str(team.get('team_name') or '').strip()
        college_name = str(team.get('college_name') or '').strip()
        total_members = int(team.get('total_members') or 0)

        # Keep only usable teams: Team ID + Team Name + College + at least one member.
        # This drops footer/summary rows commonly present in exported spreadsheets.
        if not team_id or not team_name or not college_name or total_members <= 0:
            continue

        team['project_name'] = college_name or team_name
        parsed.append(team)

    return parsed

async def init_db(conn_pool: asyncpg.Pool):
    """Create tables if they don't exist."""
    async with conn_pool.acquire() as conn:
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id VARCHAR(64) PRIMARY KEY,
                username VARCHAR(255) UNIQUE NOT NULL,
                password VARCHAR(255) NOT NULL,
                role VARCHAR(32) NOT NULL DEFAULT 'judge',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );

            CREATE TABLE IF NOT EXISTS teams (
                id VARCHAR(64) PRIMARY KEY,
                team_name VARCHAR(255) NOT NULL,
                project_name VARCHAR(255) NOT NULL,
                leader_name VARCHAR(255) NOT NULL DEFAULT '',
                total_members INTEGER NOT NULL DEFAULT 0,
                ps_no INTEGER,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );

            CREATE TABLE IF NOT EXISTS criteria (
                id VARCHAR(64) PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                max_points INTEGER NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );

            CREATE TABLE IF NOT EXISTS assignments (
                id VARCHAR(128) PRIMARY KEY,
                judge_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                team_id VARCHAR(64) NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );

            CREATE TABLE IF NOT EXISTS scores (
                id VARCHAR(128) PRIMARY KEY,
                judge_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                team_id VARCHAR(64) NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
                criterion_id VARCHAR(64) NOT NULL REFERENCES criteria(id) ON DELETE CASCADE,
                score DOUBLE PRECISION NOT NULL DEFAULT 0,
                remarks TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                UNIQUE (judge_id, team_id, criterion_id)
            );

            CREATE TABLE IF NOT EXISTS assistant_assignments (
                id VARCHAR(128) PRIMARY KEY,
                assistant_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                team_id VARCHAR(64) NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                UNIQUE (assistant_id, team_id)
            );

            CREATE TABLE IF NOT EXISTS attendance (
                id VARCHAR(128) PRIMARY KEY,
                assistant_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                team_id VARCHAR(64) NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
                status VARCHAR(16) NOT NULL DEFAULT 'absent',
                github_submitted BOOLEAN NOT NULL DEFAULT FALSE,
                marked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                UNIQUE (assistant_id, team_id)
            );

            -- Indexes for performance
            CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
            CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
            CREATE INDEX IF NOT EXISTS idx_assignments_judge_id ON assignments(judge_id);
            CREATE INDEX IF NOT EXISTS idx_assignments_team_id ON assignments(team_id);
            CREATE INDEX IF NOT EXISTS idx_scores_judge_id ON scores(judge_id);
            CREATE INDEX IF NOT EXISTS idx_scores_team_id ON scores(team_id);
            CREATE INDEX IF NOT EXISTS idx_scores_criterion_id ON scores(criterion_id);
            CREATE INDEX IF NOT EXISTS idx_assistant_assignments_assistant_id ON assistant_assignments(assistant_id);
            CREATE INDEX IF NOT EXISTS idx_attendance_assistant_id ON attendance(assistant_id);
            CREATE INDEX IF NOT EXISTS idx_attendance_team_id ON attendance(team_id);

            -- Compound indexes for hot query patterns
            CREATE INDEX IF NOT EXISTS idx_scores_judge_team ON scores(judge_id, team_id);
            CREATE INDEX IF NOT EXISTS idx_scores_team_criterion ON scores(team_id, criterion_id);
            CREATE INDEX IF NOT EXISTS idx_scores_judge_team_criterion ON scores(judge_id, team_id, criterion_id);
            CREATE INDEX IF NOT EXISTS idx_assignments_judge_team ON assignments(judge_id, team_id);
        """)
        # Migrate existing tables: add new columns if they don't exist yet
        await conn.execute("""
            DO $$
            BEGIN
                IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                               WHERE table_name='teams' AND column_name='leader_name') THEN
                    ALTER TABLE teams ADD COLUMN leader_name VARCHAR(255) NOT NULL DEFAULT '';
                END IF;
                IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                               WHERE table_name='teams' AND column_name='total_members') THEN
                    ALTER TABLE teams ADD COLUMN total_members INTEGER NOT NULL DEFAULT 0;
                END IF;
                IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                               WHERE table_name='teams' AND column_name='ps_no') THEN
                    ALTER TABLE teams ADD COLUMN ps_no INTEGER;
                END IF;
                IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                               WHERE table_name='attendance' AND column_name='github_submitted') THEN
                    ALTER TABLE attendance ADD COLUMN github_submitted BOOLEAN NOT NULL DEFAULT FALSE;
                END IF;

                -- Ensure unique index exists for score upserts used by judge batch submit.
                -- Some older databases may miss this if the table predated the UNIQUE definition.
                IF NOT EXISTS (
                    SELECT 1
                    FROM pg_indexes
                    WHERE schemaname = 'public'
                      AND tablename = 'scores'
                      AND indexname = 'idx_scores_judge_team_criterion_unique'
                ) THEN
                    -- Keep the most recently updated row for each (judge, team, criterion) key.
                    WITH ranked AS (
                        SELECT
                            id,
                            ROW_NUMBER() OVER (
                                PARTITION BY judge_id, team_id, criterion_id
                                ORDER BY updated_at DESC, created_at DESC, id DESC
                            ) AS rn
                        FROM scores
                    )
                    DELETE FROM scores s
                    USING ranked r
                    WHERE s.id = r.id
                      AND r.rn > 1;

                    CREATE UNIQUE INDEX idx_scores_judge_team_criterion_unique
                    ON scores (judge_id, team_id, criterion_id);
                END IF;

                -- Enforce one judge per team assignment.
                IF NOT EXISTS (
                    SELECT 1
                    FROM pg_indexes
                    WHERE schemaname = 'public'
                      AND tablename = 'assignments'
                      AND indexname = 'idx_assignments_team_unique'
                ) THEN
                    -- Keep the latest assignment when historical duplicates exist.
                    WITH ranked AS (
                        SELECT
                            id,
                            ROW_NUMBER() OVER (
                                PARTITION BY team_id
                                ORDER BY created_at DESC, id DESC
                            ) AS rn
                        FROM assignments
                    )
                    DELETE FROM assignments a
                    USING ranked r
                    WHERE a.id = r.id
                      AND r.rn > 1;

                    CREATE UNIQUE INDEX idx_assignments_team_unique
                    ON assignments (team_id);
                END IF;
            END $$;
        """)

# Lifespan handler for startup/shutdown
@asynccontextmanager
async def lifespan(app: FastAPI):
    global pool
    # Startup: Create PostgreSQL connection pool and initialize schema
    try:
        pool = await asyncpg.create_pool(
            DATABASE_URL,
            min_size=5,
            max_size=20,
            command_timeout=30,
            max_inactive_connection_lifetime=300,
        )
        logging.info("Successfully connected to PostgreSQL")
        await init_db(pool)
        await create_default_admin()
        logging.info("Application started")
    except Exception as e:
        logging.error(f"Failed to connect to PostgreSQL: {e}")
        raise
    yield
    # Shutdown: Close PostgreSQL connection pool
    await pool.close()
    logging.info("Application shutdown")

app = FastAPI(lifespan=lifespan)

# GZip compression for all responses > 500 bytes
app.add_middleware(GZipMiddleware, minimum_size=500)

# Add CORS middleware
# Configure allowed origins - production domain and localhost for development
ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://localhost:3000",
    "http://127.0.0.1:5173",
]

# Allow additional origins from environment variable
if os.environ.get('CORS_ORIGINS'):
    additional_origins = os.environ.get('CORS_ORIGINS').split(',')
    ALLOWED_ORIGINS.extend([origin.strip() for origin in additional_origins])

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"],
    allow_headers=["*"],
    expose_headers=["*", "X-Response-Time", "ETag"],
    max_age=86400,
)

# Request timing middleware
@app.middleware("http")
async def add_timing_header(request: Request, call_next):
    start = time.monotonic()
    response = await call_next(request)
    elapsed_ms = (time.monotonic() - start) * 1000
    response.headers["X-Response-Time"] = f"{elapsed_ms:.1f}ms"
    # Log slow requests (>500ms)
    if elapsed_ms > 500:
        logging.warning(f"Slow request: {request.method} {request.url.path} took {elapsed_ms:.1f}ms")
    return response

api_router = APIRouter(prefix="/api")

# Health check endpoint
@app.get("/health")
async def health_check():
    return {"status": "healthy", "service": "hackathon-judging-backend"}

# Pydantic Models
class UserLogin(BaseModel):
    username: str
    password: str

class UserCreate(BaseModel):
    username: str
    password: str
    role: str = "judge"

class UserUpdate(BaseModel):
    username: str
    password: Optional[str] = None

class User(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    username: str
    role: str
    created_at: str

class Token(BaseModel):
    access_token: str
    token_type: str
    user: User

class TeamCreate(BaseModel):
    team_name: str
    project_name: str
    leader_name: Optional[str] = ''
    total_members: Optional[int] = 0
    ps_no: Optional[int] = Field(default=None, ge=1, le=16)

class Team(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    team_name: str
    project_name: str
    leader_name: str = ''
    total_members: int = 0
    ps_no: Optional[int] = None
    created_at: str

class CriterionCreate(BaseModel):
    name: str
    max_points: int

class Criterion(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    name: str
    max_points: int
    created_at: str

class AssignmentCreate(BaseModel):
    judge_id: str
    team_ids: List[str]

class Assignment(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    judge_id: str
    team_id: str
    created_at: str

class ScoreCreate(BaseModel):
    team_id: str
    criterion_id: str
    score: float
    remarks: Optional[str] = ""

class Score(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    judge_id: str
    team_id: str
    criterion_id: str
    score: float
    remarks: str
    created_at: str
    updated_at: str

class AssistantAssignmentCreate(BaseModel):
    assistant_id: str
    team_ids: List[str]

class AttendanceCreate(BaseModel):
    team_id: str
    status: str  # 'present' or 'absent'

class GitHubSubmissionUpdate(BaseModel):
    team_id: str
    github_submitted: bool

class AttendanceRecord(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    assistant_id: str
    team_id: str
    status: str
    github_submitted: bool = False
    marked_at: str
    updated_at: str

# Helper functions
def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)

def get_password_hash(password: str) -> str:
    return pwd_context.hash(password)

def create_access_token(data: dict) -> str:
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    # Include role and username in JWT to avoid DB lookups on every request
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)) -> Dict[str, Any]:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        token = credentials.credentials
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: str = payload.get("sub")
        user_role: str = payload.get("role")
        if user_id is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception
    
    # Fast path: use JWT claims to avoid DB roundtrip
    # Only hit DB if role is missing from token (old tokens)
    if user_role:
        return {"id": user_id, "role": user_role, "username": payload.get("username", ""), "created_at": ""}
    
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            "SELECT id, username, role, created_at FROM users WHERE id = $1", user_id
        )
    if row is None:
        raise credentials_exception
    return dict(row)

async def get_current_admin(current_user: dict = Depends(get_current_user)) -> dict:
    if current_user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    return current_user

async def get_current_assistant(current_user: dict = Depends(get_current_user)) -> dict:
    if current_user["role"] != "assistant":
        raise HTTPException(status_code=403, detail="Assistant access required")
    return current_user

# Initialize default admin
async def create_default_admin():
    async with pool.acquire() as conn:
        admin_username = os.environ.get('ADMIN_USERNAME', 'admin')
        admin_exists = await conn.fetchrow(
            "SELECT id FROM users WHERE username = $1", admin_username
        )
        if not admin_exists:
            now = datetime.now(timezone.utc)
            admin_password = os.environ.get('ADMIN_PASSWORD')
            generated = not admin_password
            if generated:
                admin_password = secrets.token_urlsafe(12)
            await conn.execute(
                "INSERT INTO users (id, username, password, role, created_at) VALUES ($1, $2, $3, $4, $5)",
                "admin-001", admin_username, get_password_hash(admin_password), "admin", now
            )
            if generated:
                logging.warning(
                    f"Initial admin created: username={admin_username}, password={admin_password} "
                    "(generated; change it after first login)"
                )
            else:
                logging.info(f"Initial admin created: username={admin_username} (password from ADMIN_PASSWORD)")

# Authentication Routes
@api_router.post("/auth/login", response_model=Token)
async def login(user_login: UserLogin):
    async with pool.acquire() as conn:
        user = await conn.fetchrow(
            "SELECT id, username, password, role, created_at FROM users WHERE username = $1",
            user_login.username
        )
    if not user or not verify_password(user_login.password, user["password"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password"
        )
    
    access_token = create_access_token(data={"sub": user["id"], "role": user["role"], "username": user["username"]})
    user_data = User(
        id=user["id"],
        username=user["username"],
        role=user["role"],
        created_at=user["created_at"].isoformat()
    )
    return Token(access_token=access_token, token_type="bearer", user=user_data)

@api_router.get("/auth/me", response_model=User)
async def get_me(current_user: dict = Depends(get_current_user)):
    return User(
        id=current_user["id"],
        username=current_user["username"],
        role=current_user["role"],
        created_at=current_user["created_at"].isoformat() if isinstance(current_user["created_at"], datetime) else current_user["created_at"]
    )

# Admin Routes - Judge Management
@api_router.post("/admin/judges", response_model=User)
async def create_judge(user_create: UserCreate, admin: dict = Depends(get_current_admin)):
    async with pool.acquire() as conn:
        existing_user = await conn.fetchrow(
            "SELECT id FROM users WHERE username = $1", user_create.username
        )
        if existing_user:
            raise HTTPException(status_code=400, detail="Username already exists")
        
        # Use UUID for guaranteed unique ID (fixes issue with count-based IDs after deletion)
        now = datetime.now(timezone.utc)
        new_judge_id = f"judge-{uuid.uuid4().hex[:12]}"
        await conn.execute(
            "INSERT INTO users (id, username, password, role, created_at) VALUES ($1, $2, $3, $4, $5)",
            new_judge_id, user_create.username, get_password_hash(user_create.password), "judge", now
        )
    _cache.invalidate("judges")
    return User(
        id=new_judge_id,
        username=user_create.username,
        role="judge",
        created_at=now.isoformat()
    )

@api_router.get("/admin/judges", response_model=List[User])
async def get_judges(admin: dict = Depends(get_current_admin)):
    cached = _cache.get("judges")
    if cached is not None:
        return cached
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            "SELECT id, username, role, created_at FROM users WHERE role = 'judge' ORDER BY created_at"
        )
    result = [User(id=r["id"], username=r["username"], role=r["role"], created_at=r["created_at"].isoformat()) for r in rows]
    _cache.set("judges", result, ttl_seconds=15)
    return result

@api_router.put("/admin/judges/{judge_id}")
async def update_judge(judge_id: str, user_update: UserUpdate, admin: dict = Depends(get_current_admin)):
    async with pool.acquire() as conn:
        judge = await conn.fetchrow("SELECT id FROM users WHERE id = $1 AND role = 'judge'", judge_id)
        if not judge:
            raise HTTPException(status_code=404, detail="Judge not found")

        existing_user = await conn.fetchrow(
            "SELECT id FROM users WHERE username = $1 AND id != $2",
            user_update.username,
            judge_id,
        )
        if existing_user:
            raise HTTPException(status_code=400, detail="Username already exists")
        
        if user_update.password:
            await conn.execute(
                "UPDATE users SET username = $1, password = $2 WHERE id = $3",
                user_update.username, get_password_hash(user_update.password), judge_id
            )
        else:
            await conn.execute(
                "UPDATE users SET username = $1 WHERE id = $2",
                user_update.username, judge_id
            )
    _cache.invalidate("judges", "results")
    asyncio.create_task(_broadcast_results())
    return {"message": "Judge updated successfully"}

@api_router.delete("/admin/judges/{judge_id}")
async def delete_judge(judge_id: str, admin: dict = Depends(get_current_admin)):
    async with pool.acquire() as conn:
        result = await conn.execute(
            "DELETE FROM users WHERE id = $1 AND role = 'judge'", judge_id
        )
        if result == "DELETE 0":
            raise HTTPException(status_code=404, detail="Judge not found")
        # Cascade deletes handle assignments and scores via ON DELETE CASCADE
    _cache.invalidate("judges", "results", "assignments")
    asyncio.create_task(_broadcast_results())
    return {"message": "Judge deleted successfully"}

# Admin Routes - Assistant Management
@api_router.post("/admin/assistants", response_model=User)
async def create_assistant(user_create: UserCreate, admin: dict = Depends(get_current_admin)):
    async with pool.acquire() as conn:
        existing_user = await conn.fetchrow(
            "SELECT id FROM users WHERE username = $1", user_create.username
        )
        if existing_user:
            raise HTTPException(status_code=400, detail="Username already exists")
        now = datetime.now(timezone.utc)
        new_id = f"assistant-{uuid.uuid4().hex[:12]}"
        await conn.execute(
            "INSERT INTO users (id, username, password, role, created_at) VALUES ($1, $2, $3, $4, $5)",
            new_id, user_create.username, get_password_hash(user_create.password), "assistant", now
        )
    _cache.invalidate("assistants")
    return User(id=new_id, username=user_create.username, role="assistant", created_at=now.isoformat())

@api_router.get("/admin/assistants", response_model=List[User])
async def get_assistants(admin: dict = Depends(get_current_admin)):
    cached = _cache.get("assistants")
    if cached is not None:
        return cached
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            "SELECT id, username, role, created_at FROM users WHERE role = 'assistant' ORDER BY created_at"
        )
    result = [User(id=r["id"], username=r["username"], role=r["role"], created_at=r["created_at"].isoformat()) for r in rows]
    _cache.set("assistants", result, ttl_seconds=15)
    return result

@api_router.delete("/admin/assistants/{assistant_id}")
async def delete_assistant(assistant_id: str, admin: dict = Depends(get_current_admin)):
    async with pool.acquire() as conn:
        result = await conn.execute(
            "DELETE FROM users WHERE id = $1 AND role = 'assistant'", assistant_id
        )
        if result == "DELETE 0":
            raise HTTPException(status_code=404, detail="Assistant not found")
    _cache.invalidate("assistants", "assistant_assignments")
    return {"message": "Assistant deleted successfully"}

# Admin Routes - Assistant Assignments
@api_router.post("/admin/assistant-assignments")
async def assign_teams_to_assistant(assignment: AssistantAssignmentCreate, admin: dict = Depends(get_current_admin)):
    async with pool.acquire() as conn:
        async with conn.transaction():
            await conn.execute(
                "DELETE FROM assistant_assignments WHERE assistant_id = $1", assignment.assistant_id
            )
            if assignment.team_ids:
                now = datetime.now(timezone.utc)
                records = [
                    (f"aa-{uuid.uuid4().hex[:12]}", assignment.assistant_id, tid, now)
                    for tid in assignment.team_ids
                ]
                await conn.executemany(
                    "INSERT INTO assistant_assignments (id, assistant_id, team_id, created_at) VALUES ($1, $2, $3, $4)",
                    records
                )
    _cache.invalidate("assistant_assignments")
    return {"message": f"Assigned {len(assignment.team_ids)} teams to assistant"}

@api_router.get("/admin/assistant-assignments")
async def get_all_assistant_assignments(admin: dict = Depends(get_current_admin)):
    cached = _cache.get("assistant_assignments")
    if cached is not None:
        return cached
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            "SELECT assistant_id, team_id FROM assistant_assignments ORDER BY assistant_id, team_id"
        )
    result = defaultdict(list)
    for row in rows:
        result[row["assistant_id"]].append(row["team_id"])
    out = dict(result)
    _cache.set("assistant_assignments", out, ttl_seconds=10)
    return out

# Admin Routes - Excel Import
@api_router.post("/admin/import/excel")
async def import_teams_from_excel(file: UploadFile = File(...), admin: dict = Depends(get_current_admin)):
    if not file.filename.endswith(('.xlsx', '.xls')):
        raise HTTPException(status_code=422, detail="Only .xlsx or .xls files are accepted")
    content = await file.read()
    teams_data = parse_excel_teams(content)
    if not teams_data:
        raise HTTPException(status_code=422, detail="No valid team data found in the Excel file")
    
    created = 0
    skipped = 0
    async with pool.acquire() as conn:
        async with conn.transaction():
            for td in teams_data:
                extracted_team_id = str(td.get("team_id") or "").strip()
                # Keep IDs DB-safe and bounded.
                safe_team_id = re.sub(r'[^A-Za-z0-9_-]', '-', extracted_team_id)[:64] if extracted_team_id else ''

                existing = await conn.fetchrow(
                    "SELECT id FROM teams WHERE LOWER(team_name) = LOWER($1) OR ($2 <> '' AND id = $2)",
                    td["team_name"],
                    safe_team_id,
                )
                if existing:
                    skipped += 1
                    continue
                now = datetime.now(timezone.utc)
                new_id = safe_team_id or f"team-{uuid.uuid4().hex[:12]}"
                await conn.execute(
                    "INSERT INTO teams (id, team_name, project_name, leader_name, total_members, created_at) VALUES ($1, $2, $3, $4, $5, $6)",
                    new_id, td["team_name"], td["project_name"], td.get("leader_name", ""), td.get("total_members", 0), now
                )
                created += 1
    _cache.invalidate("teams", "results")
    asyncio.create_task(_broadcast_results())
    return {
        "message": f"Import complete: {created} teams created, {skipped} duplicates skipped.",
        "created": created,
        "skipped": skipped,
        "total_in_file": len(teams_data)
    }

# Admin Routes - Attendance Overview
@api_router.get("/admin/attendance")
async def get_all_attendance(admin: dict = Depends(get_current_admin)):
    async with pool.acquire() as conn:
        rows = await conn.fetch("""
            SELECT a.id, a.assistant_id, u.username as assistant_name,
                   a.team_id, t.team_name, t.leader_name, t.total_members,
                   a.status, a.github_submitted, a.marked_at, a.updated_at
            FROM attendance a
            JOIN users u ON u.id = a.assistant_id
            JOIN teams t ON t.id = a.team_id
            ORDER BY a.updated_at DESC
        """)
    return [
        {
            "id": r["id"],
            "assistant_id": r["assistant_id"],
            "assistant_name": r["assistant_name"],
            "team_id": r["team_id"],
            "team_name": r["team_name"],
            "leader_name": r["leader_name"],
            "total_members": r["total_members"],
            "status": r["status"],
            "github_submitted": r["github_submitted"],
            "marked_at": r["marked_at"].isoformat(),
            "updated_at": r["updated_at"].isoformat(),
        }
        for r in rows
    ]

@api_router.get("/admin/attendance/pdf")
async def export_attendance_pdf(admin: dict = Depends(get_current_admin)):
    """Generate and stream a PDF of all attendance records."""
    async with pool.acquire() as conn:
        # Get all teams with their attendance status (deduplicated by team)
        rows = await conn.fetch("""
            SELECT DISTINCT ON (t.id)
                   t.id, t.team_name, t.leader_name, t.total_members,
                   a.status, a.github_submitted, a.updated_at
            FROM teams t
            LEFT JOIN attendance a ON a.team_id = t.id
            ORDER BY t.id, a.updated_at DESC NULLS LAST
        """)

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        rightMargin=40, leftMargin=40,
        topMargin=50, bottomMargin=40
    )
    styles = getSampleStyleSheet()
    primary = colors.HexColor('#10367D')
    accent  = colors.HexColor('#A5CE00')
    light   = colors.HexColor('#F5F6FA')
    present_color = colors.HexColor('#10B981')
    absent_color  = colors.HexColor('#EF4444')
    pending_color = colors.HexColor('#F59E0B')
    github_yes_color = colors.HexColor('#6366F1')
    github_no_color  = colors.HexColor('#9CA3AF')

    title_style = ParagraphStyle(
        'Title', parent=styles['Heading1'],
        fontSize=20, textColor=primary,
        spaceAfter=4, fontName='Helvetica-Bold', alignment=TA_CENTER
    )
    sub_style = ParagraphStyle(
        'Sub', parent=styles['Normal'],
        fontSize=9, textColor=colors.HexColor('#6B7280'),
        alignment=TA_CENTER, spaceAfter=18
    )

    # Cell style for wrapping text inside table cells
    cell_style = ParagraphStyle(
        'Cell', parent=styles['Normal'],
        fontSize=8, fontName='Helvetica',
        leading=11, wordWrap='CJK'
    )
    header_cell_style = ParagraphStyle(
        'HeaderCell', parent=styles['Normal'],
        fontSize=9, fontName='Helvetica-Bold',
        textColor=colors.white, leading=12,
        alignment=TA_CENTER, wordWrap='CJK'
    )

    elements = []
    elements.append(Paragraph('Hackathon Attendance Report', title_style))
    now_str = datetime.now(timezone.utc).strftime('%d %b %Y, %I:%M %p UTC')
    present_count  = sum(1 for r in rows if r['status'] == 'present')
    absent_count   = sum(1 for r in rows if r['status'] == 'absent')
    github_count   = sum(1 for r in rows if r['github_submitted'])
    elements.append(Paragraph(
        f'Generated: {now_str} &nbsp;|&nbsp; Total Teams: {len(rows)} &nbsp;|&nbsp; '
        f'Present: {present_count} &nbsp;|&nbsp; Absent: {absent_count} &nbsp;|&nbsp; GitHub Submitted: {github_count}',
        sub_style
    ))

    # Helper to make a centered cell paragraph
    center_cell_style = ParagraphStyle(
        'CenterCell', parent=cell_style,
        alignment=TA_CENTER
    )

    # Table header — use Paragraph so headers also wrap cleanly
    table_data = [[
        Paragraph('#', header_cell_style),
        Paragraph('Team Name', header_cell_style),
        Paragraph('Leader Name', header_cell_style),
        Paragraph('Members', header_cell_style),
        Paragraph('Status', header_cell_style),
        Paragraph('GitHub', header_cell_style),
    ]]
    for idx, r in enumerate(rows, 1):
        status = (r['status'] or 'pending').capitalize()
        github_label = 'Submitted' if r['github_submitted'] else 'Pending'
        table_data.append([
            Paragraph(str(idx), center_cell_style),
            Paragraph(r['team_name'] or '', cell_style),
            Paragraph(r['leader_name'] or '—', cell_style),
            Paragraph(str(r['total_members'] or 0), center_cell_style),
            Paragraph(status, center_cell_style),
            Paragraph(github_label, center_cell_style),
        ])

    col_widths = [25, 155, 140, 48, 58, 65]
    table = Table(table_data, colWidths=col_widths, repeatRows=1)

    row_styles = [
        # Header
        ('BACKGROUND', (0,0), (-1,0), primary),
        ('TEXTCOLOR', (0,0), (-1,0), colors.white),
        ('BOTTOMPADDING', (0,0), (-1,0), 8),
        ('TOPPADDING', (0,0), (-1,0), 8),
        # Body
        ('TOPPADDING', (0,1), (-1,-1), 6),
        ('BOTTOMPADDING', (0,1), (-1,-1), 6),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
        ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor('#EBEBEB')),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, light]),
        ('LEFTPADDING', (0,0), (-1,-1), 6),
        ('RIGHTPADDING', (0,0), (-1,-1), 6),
    ]
    # Colour-code status and github cells using Paragraph style override
    # Since cells are now Paragraphs, we apply colour via TableStyle TEXTCOLOR directives
    # which ReportLab applies to Paragraph cells correctly.
    for i, r in enumerate(rows, 1):
        s = r['status']
        if s == 'present':
            row_styles.append(('TEXTCOLOR', (4,i), (4,i), present_color))
            row_styles.append(('FONTNAME', (4,i), (4,i), 'Helvetica-Bold'))
        elif s == 'absent':
            row_styles.append(('TEXTCOLOR', (4,i), (4,i), absent_color))
            row_styles.append(('FONTNAME', (4,i), (4,i), 'Helvetica-Bold'))
        else:
            row_styles.append(('TEXTCOLOR', (4,i), (4,i), pending_color))
        # GitHub column colouring
        if r['github_submitted']:
            row_styles.append(('TEXTCOLOR', (5,i), (5,i), github_yes_color))
            row_styles.append(('FONTNAME', (5,i), (5,i), 'Helvetica-Bold'))
        else:
            row_styles.append(('TEXTCOLOR', (5,i), (5,i), github_no_color))

    table.setStyle(TableStyle(row_styles))
    elements.append(table)

    doc.build(elements)
    buffer.seek(0)
    filename = f"attendance_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M')}.pdf"
    return StreamingResponse(
        buffer,
        media_type='application/pdf',
        headers={'Content-Disposition': f'attachment; filename="{filename}"'}
    )

# Admin Routes - Team Management
@api_router.post("/admin/teams", response_model=Team)
async def create_team(team_create: TeamCreate, admin: dict = Depends(get_current_admin)):
    async with pool.acquire() as conn:
        now = datetime.now(timezone.utc)
        new_team_id = f"team-{uuid.uuid4().hex[:12]}"
        await conn.execute(
            "INSERT INTO teams (id, team_name, project_name, leader_name, total_members, ps_no, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)",
            new_team_id, team_create.team_name, team_create.project_name,
            team_create.leader_name or '', team_create.total_members or 0, team_create.ps_no, now
        )
    _cache.invalidate("teams", "results")
    asyncio.create_task(_broadcast_results())
    return Team(
        id=new_team_id, team_name=team_create.team_name, project_name=team_create.project_name,
        leader_name=team_create.leader_name or '', total_members=team_create.total_members or 0,
        ps_no=team_create.ps_no,
        created_at=now.isoformat()
    )

@api_router.get("/admin/teams", response_model=List[Team])
async def get_all_teams_admin(admin: dict = Depends(get_current_admin)):
    cached = _cache.get("teams")
    if cached is not None:
        return cached
    async with pool.acquire() as conn:
        rows = await conn.fetch("SELECT id, team_name, project_name, leader_name, total_members, ps_no, created_at FROM teams ORDER BY created_at")
    result = [Team(
        id=r["id"], team_name=r["team_name"], project_name=r["project_name"],
        leader_name=r["leader_name"], total_members=r["total_members"], ps_no=r["ps_no"],
        created_at=r["created_at"].isoformat()
    ) for r in rows]
    _cache.set("teams", result, ttl_seconds=15)
    return result

@api_router.put("/admin/teams/{team_id}")
async def update_team(team_id: str, team_update: TeamCreate, admin: dict = Depends(get_current_admin)):
    async with pool.acquire() as conn:
        result = await conn.execute(
            "UPDATE teams SET team_name = $1, project_name = $2, leader_name = $3, total_members = $4, ps_no = $5 WHERE id = $6",
            team_update.team_name, team_update.project_name,
            team_update.leader_name or '', team_update.total_members or 0, team_update.ps_no, team_id
        )
        if result == "UPDATE 0":
            raise HTTPException(status_code=404, detail="Team not found")
    _cache.invalidate("teams", "results")
    asyncio.create_task(_broadcast_results())
    return {"message": "Team updated successfully"}

@api_router.delete("/admin/teams/{team_id}")
async def delete_team(team_id: str, admin: dict = Depends(get_current_admin)):
    async with pool.acquire() as conn:
        result = await conn.execute("DELETE FROM teams WHERE id = $1", team_id)
        if result == "DELETE 0":
            raise HTTPException(status_code=404, detail="Team not found")
        # Cascade deletes handle assignments and scores via ON DELETE CASCADE
    _cache.invalidate("teams", "results", "assignments")
    asyncio.create_task(_broadcast_results())
    return {"message": "Team deleted successfully"}

# Admin Routes - Criteria Management
@api_router.post("/admin/criteria", response_model=Criterion)
async def create_criterion(criterion_create: CriterionCreate, admin: dict = Depends(get_current_admin)):
    async with pool.acquire() as conn:
        # Use UUID for guaranteed unique ID (fixes issue with count-based IDs after deletion)
        now = datetime.now(timezone.utc)
        new_criterion_id = f"criterion-{uuid.uuid4().hex[:12]}"
        await conn.execute(
            "INSERT INTO criteria (id, name, max_points, created_at) VALUES ($1, $2, $3, $4)",
            new_criterion_id, criterion_create.name, criterion_create.max_points, now
        )
    _cache.invalidate("criteria", "results")
    asyncio.create_task(_broadcast_results())
    return Criterion(id=new_criterion_id, name=criterion_create.name, max_points=criterion_create.max_points, created_at=now.isoformat())

@api_router.get("/admin/criteria", response_model=List[Criterion])
async def get_all_criteria(admin: dict = Depends(get_current_admin)):
    cached = _cache.get("criteria")
    if cached is not None:
        return cached
    async with pool.acquire() as conn:
        rows = await conn.fetch("SELECT id, name, max_points, created_at FROM criteria ORDER BY created_at")
    result = [Criterion(id=r["id"], name=r["name"], max_points=r["max_points"], created_at=r["created_at"].isoformat()) for r in rows]
    _cache.set("criteria", result, ttl_seconds=15)
    return result

@api_router.put("/admin/criteria/{criterion_id}")
async def update_criterion(criterion_id: str, criterion_update: CriterionCreate, admin: dict = Depends(get_current_admin)):
    async with pool.acquire() as conn:
        result = await conn.execute(
            "UPDATE criteria SET name = $1, max_points = $2 WHERE id = $3",
            criterion_update.name, criterion_update.max_points, criterion_id
        )
        if result == "UPDATE 0":
            raise HTTPException(status_code=404, detail="Criterion not found")
    _cache.invalidate("criteria", "results")
    asyncio.create_task(_broadcast_results())
    return {"message": "Criterion updated successfully"}

@api_router.delete("/admin/criteria/{criterion_id}")
async def delete_criterion(criterion_id: str, admin: dict = Depends(get_current_admin)):
    async with pool.acquire() as conn:
        result = await conn.execute("DELETE FROM criteria WHERE id = $1", criterion_id)
        if result == "DELETE 0":
            raise HTTPException(status_code=404, detail="Criterion not found")
        # Cascade deletes handle scores via ON DELETE CASCADE
    _cache.invalidate("criteria", "results")
    asyncio.create_task(_broadcast_results())
    return {"message": "Criterion deleted successfully"}

# Admin Routes - Judge Assignments
@api_router.post("/admin/assignments")
async def assign_teams_to_judge(assignment: AssignmentCreate, admin: dict = Depends(get_current_admin)):
    team_ids = list(dict.fromkeys(assignment.team_ids))
    async with pool.acquire() as conn:
        async with conn.transaction():
            # Delete existing assignments for this judge
            await conn.execute("DELETE FROM assignments WHERE judge_id = $1", assignment.judge_id)

            # Block assigning teams already owned by another judge.
            conflicts = await conn.fetch(
                """
                SELECT a.team_id, u.username AS judge_name
                FROM assignments a
                JOIN users u ON u.id = a.judge_id
                WHERE a.team_id = ANY($1::varchar[])
                  AND a.judge_id <> $2
                ORDER BY u.username, a.team_id
                """,
                team_ids,
                assignment.judge_id,
            )
            if conflicts:
                locked = [
                    {"team_id": r["team_id"], "judge_name": r["judge_name"]}
                    for r in conflicts
                ]
                raise HTTPException(
                    status_code=409,
                    detail={
                        "message": "Some teams are already assigned to another judge",
                        "locked_teams": locked,
                    },
                )
            
            # Batch insert all new assignments in one executemany call
            if team_ids:
                now = datetime.now(timezone.utc)
                records = [
                    (f"assignment-{uuid.uuid4().hex[:12]}", assignment.judge_id, tid, now)
                    for tid in team_ids
                ]
                await conn.executemany(
                    "INSERT INTO assignments (id, judge_id, team_id, created_at) VALUES ($1, $2, $3, $4)",
                    records
                )
    
    _cache.invalidate("assignments", "results")
    return {"message": f"Assigned {len(team_ids)} teams to judge", "count": len(team_ids)}

@api_router.get("/admin/assignments")
async def get_all_assignments(admin: dict = Depends(get_current_admin)):
    cached = _cache.get("assignments")
    if cached is not None:
        return cached
    
    async with pool.acquire() as conn:
        rows = await conn.fetch("SELECT judge_id, team_id FROM assignments ORDER BY judge_id, team_id")
    
    # Group by judge_id using defaultdict
    judge_assignments: Dict[str, List[str]] = defaultdict(list)
    for row in rows:
        judge_assignments[row["judge_id"]].append(row["team_id"])
    
    result = dict(judge_assignments)
    _cache.set("assignments", result, ttl_seconds=10)
    return result

@api_router.get("/admin/assignments/pdf")
async def export_assignments_pdf(admin: dict = Depends(get_current_admin)):
    async with pool.acquire() as conn:
        judges = await conn.fetch(
            "SELECT id, username FROM users WHERE role = 'judge' ORDER BY username"
        )
        assignments_rows = await conn.fetch(
            """
            SELECT a.judge_id, t.team_name, t.project_name
            FROM assignments a
            JOIN teams t ON t.id = a.team_id
            ORDER BY a.judge_id, t.team_name
            """
        )
        pending_rows = await conn.fetch(
            """
            SELECT t.team_name, t.project_name
            FROM teams t
            LEFT JOIN assignments a ON a.team_id = t.id
            WHERE a.team_id IS NULL
            ORDER BY t.team_name
            """
        )

    assignments_by_judge: Dict[str, List[Dict[str, str]]] = defaultdict(list)
    for row in assignments_rows:
        assignments_by_judge[row["judge_id"]].append({
            "team_name": row["team_name"] or "",
            "project_name": row["project_name"] or "",
        })

    buffer = io.BytesIO()
    page = landscape(A4)
    left_m = right_m = 40
    usable_w = page[0] - left_m - right_m

    doc = SimpleDocTemplate(
        buffer,
        pagesize=page,
        rightMargin=right_m,
        leftMargin=left_m,
        topMargin=40,
        bottomMargin=40,
    )
    elements = []
    styles = getSampleStyleSheet()

    primary_color = colors.HexColor('#10367D')
    light_bg = colors.HexColor('#F5F6FA')

    title_style = ParagraphStyle(
        'AssignmentsTitle',
        parent=styles['Heading1'],
        fontSize=22,
        textColor=primary_color,
        alignment=TA_CENTER,
        spaceAfter=8,
    )
    subtitle_style = ParagraphStyle(
        'AssignmentsSubtitle',
        parent=styles['Normal'],
        fontSize=10,
        textColor=colors.HexColor('#6B7280'),
        alignment=TA_CENTER,
        spaceAfter=16,
    )
    section_style = ParagraphStyle(
        'AssignmentsSection',
        parent=styles['Heading2'],
        fontSize=13,
        textColor=primary_color,
        spaceBefore=8,
        spaceAfter=8,
    )
    hdr_style = ParagraphStyle(
        'AssignmentsHdr',
        parent=styles['Normal'],
        fontSize=10,
        fontName='Helvetica-Bold',
        textColor=colors.white,
        alignment=TA_CENTER,
        leading=13,
    )
    body_style = ParagraphStyle(
        'AssignmentsBody',
        parent=styles['Normal'],
        fontSize=9,
        fontName='Helvetica',
        leading=12,
    )
    muted_style = ParagraphStyle(
        'AssignmentsMuted',
        parent=styles['Normal'],
        fontSize=9,
        textColor=colors.HexColor('#6B7280'),
    )

    elements.append(Paragraph("Hackathon Judge-Team Assignments", title_style))
    elements.append(Paragraph(f"Generated on {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}", subtitle_style))

    elements.append(Paragraph("Assigned Teams by Judge", section_style))

    assignments_data = [[
        Paragraph('Judge', hdr_style),
        Paragraph('Team Name', hdr_style),
        Paragraph('Project Name', hdr_style),
    ]]

    for judge in judges:
        judge_teams = assignments_by_judge.get(judge["id"], [])
        if not judge_teams:
            assignments_data.append([
                Paragraph(judge["username"], body_style),
                Paragraph('No teams assigned', muted_style),
                Paragraph('-', muted_style),
            ])
            continue

        for idx, team_info in enumerate(judge_teams):
            assignments_data.append([
                Paragraph(judge["username"] if idx == 0 else '', body_style),
                Paragraph(team_info["team_name"], body_style),
                Paragraph(team_info["project_name"], body_style),
            ])

    assignments_table = Table(
        assignments_data,
        colWidths=[150, 230, usable_w - 380],
        repeatRows=1,
    )
    assignments_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), primary_color),
        ('TOPPADDING', (0, 0), (-1, 0), 8),
        ('BOTTOMPADDING', (0, 0), (-1, 0), 8),
        ('LEFTPADDING', (0, 0), (-1, -1), 6),
        ('RIGHTPADDING', (0, 0), (-1, -1), 6),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, light_bg]),
        ('TOPPADDING', (0, 1), (-1, -1), 5),
        ('BOTTOMPADDING', (0, 1), (-1, -1), 5),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#D1D5DB')),
    ]))
    elements.append(assignments_table)

    elements.append(Spacer(1, 0.25 * inch))
    elements.append(Paragraph("Pending Teams (Not Assigned)", section_style))

    if pending_rows:
        pending_data = [[
            Paragraph('Team Name', hdr_style),
            Paragraph('Project Name', hdr_style),
        ]]
        for row in pending_rows:
            pending_data.append([
                Paragraph(row["team_name"] or '', body_style),
                Paragraph(row["project_name"] or '', body_style),
            ])

        pending_table = Table(
            pending_data,
            colWidths=[250, usable_w - 250],
            repeatRows=1,
        )
        pending_table.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), primary_color),
            ('TOPPADDING', (0, 0), (-1, 0), 8),
            ('BOTTOMPADDING', (0, 0), (-1, 0), 8),
            ('LEFTPADDING', (0, 0), (-1, -1), 6),
            ('RIGHTPADDING', (0, 0), (-1, -1), 6),
            ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, light_bg]),
            ('TOPPADDING', (0, 1), (-1, -1), 5),
            ('BOTTOMPADDING', (0, 1), (-1, -1), 5),
            ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#D1D5DB')),
        ]))
        elements.append(pending_table)
    else:
        elements.append(Paragraph("All teams are assigned to judges.", muted_style))

    doc.build(elements)

    buffer.seek(0)
    return StreamingResponse(
        buffer,
        media_type="application/pdf",
        headers={"Content-Disposition": "attachment; filename=judge_team_assignments.pdf"},
    )

# Admin Routes - Results (OPTIMIZED: SQL aggregation + pre-indexed dicts + caching)
@api_router.get("/admin/results")
async def get_results(admin: dict = Depends(get_current_admin)):
    # Check cache first (5-second TTL prevents hammering DB on 10s polling)
    cached = _cache.get("results")
    if cached is not None:
        return cached

    async with pool.acquire() as conn:
        # Run all queries concurrently using a single connection
        teams = await conn.fetch(
            "SELECT id, team_name, project_name, created_at FROM teams ORDER BY created_at"
        )
        criteria = await conn.fetch(
            "SELECT id, name, max_points FROM criteria ORDER BY created_at"
        )

        # SQL aggregation: criterion averages per team (replaces O(T*C*S) Python loops)
        criterion_avgs = await conn.fetch("""
            SELECT team_id, criterion_id, AVG(score) as avg_score
            FROM scores
            GROUP BY team_id, criterion_id
        """)

        # SQL aggregation: judge totals per team (replaces O(T*J*S) Python loops)
        judge_totals = await conn.fetch("""
            SELECT s.team_id, u.username as judge_name, SUM(s.score) as total_score
            FROM scores s
            JOIN users u ON u.id = s.judge_id
            GROUP BY s.team_id, u.username
        """)

        # Only fetch remarks that exist (sparse data)
        remarks_rows = await conn.fetch("""
            SELECT s.team_id, u.username as judge_name, c.name as criterion_name, s.remarks
            FROM scores s
            JOIN users u ON u.id = s.judge_id
            JOIN criteria c ON c.id = s.criterion_id
            WHERE s.remarks IS NOT NULL AND s.remarks != ''
        """)

    # Pre-index everything into dicts for O(1) lookups
    criteria_map = {r["id"]: {"name": r["name"], "max_points": r["max_points"]} for r in criteria}

    # criterion_avgs: {team_id: {criterion_id: avg_score}}
    avg_by_team = defaultdict(dict)
    for r in criterion_avgs:
        avg_by_team[r["team_id"]][r["criterion_id"]] = float(r["avg_score"])

    # judge_totals: {team_id: {judge_name: total}}
    judge_by_team = defaultdict(dict)
    for r in judge_totals:
        judge_by_team[r["team_id"]][r["judge_name"]] = float(r["total_score"])

    # remarks: {team_id: {judge_name: [...]}}
    remarks_by_team_judge = defaultdict(lambda: defaultdict(list))
    for r in remarks_rows:
        remarks_by_team_judge[r["team_id"]][r["judge_name"]].append({
            "criterion": r["criterion_name"],
            "text": r["remarks"]
        })

    # Build results in a single pass
    results = []
    for team in teams:
        tid = team["id"]
        team_avgs = avg_by_team.get(tid, {})

        criterion_scores = {}
        for cid, cinfo in criteria_map.items():
            criterion_scores[cid] = {
                "name": cinfo["name"],
                "average": team_avgs.get(cid, 0),
                "max_points": cinfo["max_points"]
            }

        total_score = sum(team_avgs.values()) if team_avgs else 0

        # Judge scores with remarks
        judge_scores = {}
        team_judges = judge_by_team.get(tid, {})
        for judge_name, total in team_judges.items():
            judge_scores[judge_name] = {
                "total": total,
                "remarks": remarks_by_team_judge.get(tid, {}).get(judge_name, [])
            }

        results.append({
            "team": {
                "id": tid,
                "team_name": team["team_name"],
                "project_name": team["project_name"],
                "created_at": team["created_at"].isoformat()
            },
            "total_score": total_score,
            "criterion_scores": criterion_scores,
            "judge_scores": judge_scores
        })

    # Sort by total score descending, add rank
    results.sort(key=lambda x: x["total_score"], reverse=True)
    for idx, result in enumerate(results):
        result["rank"] = idx + 1

    _cache.set("results", results, ttl_seconds=5)
    return results

@api_router.get("/admin/export/csv")
async def export_csv(admin: dict = Depends(get_current_admin)):
    results = await get_results(admin)
    
    output = io.StringIO()
    writer = csv.writer(output)

    # Write header
    writer.writerow(["Rank", "Team Name", "Project Name", "Total Score"])

    # Write data
    for result in results:
        writer.writerow([
            result["rank"],
            result["team"]["team_name"],
            result["team"]["project_name"],
            f"{result['total_score']:.2f}"
        ])

    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=hackathon_results.csv"}
    )

@api_router.get("/admin/export/pdf")
async def export_pdf(
    pdf_type: str = Query("rankings", pattern="^(rankings|scoring)$"),
    admin: dict = Depends(get_current_admin),
):
    results = await get_results(admin)

    buffer = io.BytesIO()

    # Landscape A4: width=841.89pt, height=595.27pt
    # Usable width = 841.89 - 40(left) - 40(right) = 761.89pt
    page = landscape(A4)
    left_m = right_m = 40
    usable_w = page[0] - left_m - right_m  # ~761.89 pt

    doc = SimpleDocTemplate(
        buffer, pagesize=page,
        rightMargin=right_m, leftMargin=left_m,
        topMargin=40, bottomMargin=40
    )
    elements = []
    styles = getSampleStyleSheet()

    primary_color = colors.HexColor('#10367D')
    light_bg      = colors.HexColor('#F5F6FA')

    # Title
    title_style = ParagraphStyle(
        'CustomTitle',
        parent=styles['Heading1'],
        fontSize=22,
        textColor=primary_color,
        alignment=TA_CENTER,
        spaceAfter=20
    )
    elements.append(Paragraph(
        "Hackathon Judging Results" if pdf_type == "rankings" else "Hackathon Team Scoring Details",
        title_style,
    ))
    elements.append(Spacer(1, 0.2 * inch))

    # ── Cell paragraph styles ─────────────────────────────────────────────────
    # Do NOT use wordWrap='CJK' — that breaks English text at every character.
    # Plain Paragraph objects wrap at word boundaries when column width constrains them.
    hdr_style = ParagraphStyle(
        'ResultsHdr', parent=styles['Normal'],
        fontSize=10, fontName='Helvetica-Bold',
        textColor=colors.white, alignment=TA_CENTER,
        leading=13
    )
    body_style = ParagraphStyle(
        'ResultsBody', parent=styles['Normal'],
        fontSize=9, fontName='Helvetica',
        leading=12
    )
    center_body = ParagraphStyle(
        'ResultsCenter', parent=body_style,
        alignment=TA_CENTER
    )

    if pdf_type == "scoring":
        rank_w = 38
        team_w = 160
        criteria_w = 220
        judge_w = 220
        score_w = usable_w - rank_w - team_w - criteria_w - judge_w
        col_widths = [rank_w, team_w, criteria_w, judge_w, score_w]

        data = [[
            Paragraph('Rank', hdr_style),
            Paragraph('Team', hdr_style),
            Paragraph('Criteria Scores (Avg)', hdr_style),
            Paragraph('Judge Totals', hdr_style),
            Paragraph('Total', hdr_style),
        ]]

        for result in results:
            criterion_parts = []
            for criterion in result["criterion_scores"].values():
                criterion_parts.append(
                    f"{criterion['name']}: {criterion['average']:.2f}/{criterion['max_points']}"
                )

            judge_parts = []
            for judge_idx, judge_data in enumerate(result["judge_scores"].values(), start=1):
                judge_parts.append(f"Judge {judge_idx}: {judge_data['total']:.2f}")

            data.append([
                Paragraph(str(result['rank']), center_body),
                Paragraph(
                    f"<b>{result['team']['team_name'] or ''}</b><br/>{result['team']['project_name'] or ''}",
                    body_style,
                ),
                Paragraph("<br/>".join(criterion_parts) if criterion_parts else 'N/A', body_style),
                Paragraph("<br/>".join(judge_parts) if judge_parts else 'N/A', body_style),
                Paragraph(f"{result['total_score']:.2f}", center_body),
            ])
    else:
        # 4 columns: Rank | Team Name | Project / University Name | Total Score
        rank_w = 38
        score_w = 72
        team_w = 190
        proj_w = usable_w - rank_w - team_w - score_w
        col_widths = [rank_w, team_w, proj_w, score_w]

        data = [[
            Paragraph('Rank', hdr_style),
            Paragraph('Team Name', hdr_style),
            Paragraph('Project / University Name', hdr_style),
            Paragraph('Total Score', hdr_style),
        ]]
        for result in results:
            data.append([
                Paragraph(str(result['rank']), center_body),
                Paragraph(result['team']['team_name'] or '', body_style),
                Paragraph(result['team']['project_name'] or '', body_style),
                Paragraph(f"{result['total_score']:.2f}", center_body),
            ])

    table = Table(data, colWidths=col_widths, repeatRows=1)
    table.setStyle(TableStyle([
        # Header
        ('BACKGROUND',    (0, 0), (-1,  0), primary_color),
        ('TOPPADDING',    (0, 0), (-1,  0), 8),
        ('BOTTOMPADDING', (0, 0), (-1,  0), 8),
        ('LEFTPADDING',   (0, 0), (-1,  0), 6),
        ('RIGHTPADDING',  (0, 0), (-1,  0), 6),
        # Body
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, light_bg]),
        ('TOPPADDING',    (0, 1), (-1, -1), 5),
        ('BOTTOMPADDING', (0, 1), (-1, -1), 5),
        ('LEFTPADDING',   (0, 1), (-1, -1), 6),
        ('RIGHTPADDING',  (0, 1), (-1, -1), 6),
        ('VALIGN',  (0, 0), (-1, -1), 'MIDDLE'),
        ('GRID',    (0, 0), (-1, -1), 0.5, colors.HexColor('#D1D5DB')),
    ]))

    elements.append(table)
    doc.build(elements)

    buffer.seek(0)
    return StreamingResponse(
        buffer,
        media_type="application/pdf",
        headers={
            "Content-Disposition": (
                "attachment; filename=hackathon_scoring_results.pdf"
                if pdf_type == "scoring"
                else "attachment; filename=hackathon_results.pdf"
            )
        }
    )

# Judge Routes
@api_router.get("/judge/teams", response_model=List[Team])
async def get_assigned_teams(current_user: dict = Depends(get_current_user)):
    if current_user["role"] != "judge":
        raise HTTPException(status_code=403, detail="Judge access required")
    
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            """SELECT t.id, t.team_name, t.project_name, t.leader_name, t.total_members, t.ps_no, t.created_at
               FROM teams t
               INNER JOIN assignments a ON a.team_id = t.id
               WHERE a.judge_id = $1
               ORDER BY t.created_at""",
            current_user["id"]
        )
    return [
        Team(
            id=r["id"],
            team_name=r["team_name"],
            project_name=r["project_name"],
            leader_name=r["leader_name"] or '',
            total_members=r["total_members"] or 0,
            ps_no=r["ps_no"],
            created_at=r["created_at"].isoformat(),
        )
        for r in rows
    ]

@api_router.get("/judge/criteria", response_model=List[Criterion])
async def get_criteria(current_user: dict = Depends(get_current_user)):
    async with pool.acquire() as conn:
        rows = await conn.fetch("SELECT id, name, max_points, created_at FROM criteria ORDER BY created_at")
    return [Criterion(id=r["id"], name=r["name"], max_points=r["max_points"], created_at=r["created_at"].isoformat()) for r in rows]

@api_router.post("/judge/scores", response_model=Score)
async def submit_score(score_create: ScoreCreate, current_user: dict = Depends(get_current_user)):
    if current_user["role"] != "judge":
        raise HTTPException(status_code=403, detail="Judge access required")
    
    async with pool.acquire() as conn:
        # Combined assignment + criterion validation in a single query
        validation = await conn.fetchrow("""
            SELECT a.id as assignment_id, c.max_points
            FROM assignments a
            CROSS JOIN criteria c
            WHERE a.judge_id = $1 AND a.team_id = $2 AND c.id = $3
        """, current_user["id"], score_create.team_id, score_create.criterion_id)
        
        if not validation:
            raise HTTPException(status_code=403, detail="Not assigned to this team or invalid criterion")
        
        max_points = validation["max_points"]
        if score_create.score < 0 or score_create.score > max_points:
            raise HTTPException(status_code=400, detail=f"Score must be between 0 and {max_points}")
        
        now = datetime.now(timezone.utc)
        
        # Use UPSERT (INSERT ON CONFLICT UPDATE) — single query instead of SELECT+INSERT/UPDATE
        new_score_id = f"score-{uuid.uuid4().hex[:12]}"
        row = await conn.fetchrow("""
            INSERT INTO scores (id, judge_id, team_id, criterion_id, score, remarks, created_at, updated_at)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
            ON CONFLICT (judge_id, team_id, criterion_id)
            DO UPDATE SET score = EXCLUDED.score, remarks = EXCLUDED.remarks, updated_at = $7
            RETURNING id, created_at, updated_at
        """, new_score_id, current_user["id"], score_create.team_id,
            score_create.criterion_id, score_create.score, score_create.remarks or '', now)
    
    _cache.invalidate("results", "progress")

    # Broadcast updated results to all connected admin WebSocket clients
    asyncio.create_task(_broadcast_results())

    return Score(
        id=row["id"],
        judge_id=current_user["id"],
        team_id=score_create.team_id,
        criterion_id=score_create.criterion_id,
        score=score_create.score,
        remarks=score_create.remarks or '',
        created_at=row["created_at"].isoformat(),
        updated_at=row["updated_at"].isoformat()
    )

# Batch score submission — replaces N individual POST calls with 1
class BatchScoreCreate(BaseModel):
    scores: List[ScoreCreate]

@api_router.post("/judge/scores/batch")
async def submit_scores_batch(batch: BatchScoreCreate, current_user: dict = Depends(get_current_user)):
    if current_user["role"] != "judge":
        raise HTTPException(status_code=403, detail="Judge access required")
    
    if not batch.scores:
        return {"saved": 0}
    
    async with pool.acquire() as conn:
        async with conn.transaction():
            # Validate all at once: check assignments and criteria in bulk
            team_ids = list(set(s.team_id for s in batch.scores))
            criterion_ids = list(set(s.criterion_id for s in batch.scores))
            
            # Check all assignments exist
            assigned = await conn.fetch(
                "SELECT team_id FROM assignments WHERE judge_id = $1 AND team_id = ANY($2)",
                current_user["id"], team_ids
            )
            assigned_set = {r["team_id"] for r in assigned}
            for tid in team_ids:
                if tid not in assigned_set:
                    raise HTTPException(status_code=403, detail=f"Not assigned to team {tid}")
            
            # Get all criteria max_points
            criteria_rows = await conn.fetch(
                "SELECT id, max_points FROM criteria WHERE id = ANY($1)", criterion_ids
            )
            criteria_max = {r["id"]: r["max_points"] for r in criteria_rows}
            
            now = datetime.now(timezone.utc)
            saved = 0
            for sc in batch.scores:
                if sc.criterion_id not in criteria_max:
                    continue
                max_pts = criteria_max[sc.criterion_id]
                clamped = max(0, min(sc.score, max_pts))
                
                new_id = f"score-{uuid.uuid4().hex[:12]}"
                await conn.execute("""
                    INSERT INTO scores (id, judge_id, team_id, criterion_id, score, remarks, created_at, updated_at)
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
                    ON CONFLICT (judge_id, team_id, criterion_id)
                    DO UPDATE SET score = EXCLUDED.score, remarks = EXCLUDED.remarks, updated_at = $7
                """, new_id, current_user["id"], sc.team_id, sc.criterion_id, clamped, sc.remarks or '', now)
                saved += 1
    
    _cache.invalidate("results", "progress")

    # Broadcast updated results to all connected admin WebSocket clients
    asyncio.create_task(_broadcast_results())

    return {"saved": saved, "message": f"Successfully saved {saved} scores"}

@api_router.get("/judge/scores")
async def get_judge_scores(current_user: dict = Depends(get_current_user)):
    if current_user["role"] != "judge":
        raise HTTPException(status_code=403, detail="Judge access required")
    
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            """SELECT id, judge_id, team_id, criterion_id, score, remarks, created_at, updated_at
               FROM scores WHERE judge_id = $1 ORDER BY created_at""",
            current_user["id"]
        )
    return [
        {
            "id": r["id"],
            "judge_id": r["judge_id"],
            "team_id": r["team_id"],
            "criterion_id": r["criterion_id"],
            "score": r["score"],
            "remarks": r["remarks"],
            "created_at": r["created_at"].isoformat(),
            "updated_at": r["updated_at"].isoformat()
        }
        for r in rows
    ]

@api_router.get("/judge/progress")
async def get_progress(current_user: dict = Depends(get_current_user)):
    if current_user["role"] != "judge":
        raise HTTPException(status_code=403, detail="Judge access required")
    
    async with pool.acquire() as conn:
        # Single optimized query: get all progress data at once using SQL aggregation
        criteria_count = await conn.fetchval("SELECT COUNT(*) FROM criteria")
        
        progress_rows = await conn.fetch("""
            SELECT a.team_id, COUNT(DISTINCT s.criterion_id) as scored
            FROM assignments a
            LEFT JOIN scores s ON s.judge_id = a.judge_id AND s.team_id = a.team_id
            WHERE a.judge_id = $1
            GROUP BY a.team_id
        """, current_user["id"])
    
    progress = {}
    for r in progress_rows:
        scored = r["scored"]
        progress[r["team_id"]] = {
            "scored": scored,
            "total": criteria_count,
            "completed": scored == criteria_count
        }
    
    return progress

# ──── WebSocket endpoint for real-time admin results ────
async def _build_results_payload():
    """Shared helper: fetch results from DB (bypasses cache for freshness)."""
    async with pool.acquire() as conn:
        teams = await conn.fetch(
            "SELECT id, team_name, project_name, created_at FROM teams ORDER BY created_at"
        )
        criteria = await conn.fetch(
            "SELECT id, name, max_points FROM criteria ORDER BY created_at"
        )
        criterion_avgs = await conn.fetch("""
            SELECT team_id, criterion_id, AVG(score) as avg_score
            FROM scores GROUP BY team_id, criterion_id
        """)
        judge_totals = await conn.fetch("""
            SELECT s.team_id, u.username as judge_name, SUM(s.score) as total_score
            FROM scores s JOIN users u ON u.id = s.judge_id
            GROUP BY s.team_id, u.username
        """)
        remarks_rows = await conn.fetch("""
            SELECT s.team_id, u.username as judge_name, c.name as criterion_name, s.remarks
            FROM scores s
            JOIN users u ON u.id = s.judge_id
            JOIN criteria c ON c.id = s.criterion_id
            WHERE s.remarks IS NOT NULL AND s.remarks != ''
        """)

    criteria_map = {r["id"]: {"name": r["name"], "max_points": r["max_points"]} for r in criteria}
    avg_by_team = defaultdict(dict)
    for r in criterion_avgs:
        avg_by_team[r["team_id"]][r["criterion_id"]] = float(r["avg_score"])
    judge_by_team = defaultdict(dict)
    for r in judge_totals:
        judge_by_team[r["team_id"]][r["judge_name"]] = float(r["total_score"])
    remarks_by_team_judge = defaultdict(lambda: defaultdict(list))
    for r in remarks_rows:
        remarks_by_team_judge[r["team_id"]][r["judge_name"]].append({
            "criterion": r["criterion_name"], "text": r["remarks"]
        })

    results = []
    for team in teams:
        tid = team["id"]
        team_avgs = avg_by_team.get(tid, {})
        criterion_scores = {}
        for cid, cinfo in criteria_map.items():
            criterion_scores[cid] = {
                "name": cinfo["name"],
                "average": team_avgs.get(cid, 0),
                "max_points": cinfo["max_points"]
            }
        total_score = sum(team_avgs.values()) if team_avgs else 0
        judge_scores = {}
        for judge_name, total in judge_by_team.get(tid, {}).items():
            judge_scores[judge_name] = {
                "total": total,
                "remarks": remarks_by_team_judge.get(tid, {}).get(judge_name, [])
            }
        results.append({
            "team": {
                "id": tid, "team_name": team["team_name"],
                "project_name": team["project_name"],
                "created_at": team["created_at"].isoformat()
            },
            "total_score": total_score,
            "criterion_scores": criterion_scores,
            "judge_scores": judge_scores
        })
    results.sort(key=lambda x: x["total_score"], reverse=True)
    for idx, result in enumerate(results):
        result["rank"] = idx + 1
    return results


async def _broadcast_results():
    """Broadcast fresh results to all connected WebSocket clients."""
    if not ws_manager.active_connections:
        return
    try:
        results = await _build_results_payload()
        _cache.set("results", results, ttl_seconds=5)
        await ws_manager.broadcast_json({"type": "results_update", "data": results})
    except Exception as e:
        logging.error(f"WebSocket broadcast error: {e}")


@app.websocket("/ws/admin/results")
async def websocket_admin_results(websocket: WebSocket):
    """WebSocket endpoint for real-time admin results.
    
    Clients can optionally send a JWT token as the first message for auth,
    or pass it as a query param ?token=<jwt>.
    """
    token = websocket.query_params.get("token")
    if not token:
        await websocket.close(code=4001, reason="Missing token")
        return

    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        if payload.get("role") != "admin":
            await websocket.close(code=4003, reason="Admin access required")
            return
    except JWTError:
        await websocket.close(code=4001, reason="Invalid token")
        return

    await ws_manager.connect(websocket)
    try:
        # Send initial data immediately on connection
        try:
            results = await _build_results_payload()
            await websocket.send_json({"type": "results_update", "data": results})
        except Exception as e:
            logging.error(f"Failed to send initial WS data: {e}")

        # Keep connection alive, handle pings/close
        while True:
            data = await websocket.receive_text()
            # Client can send "ping" to keep alive
            if data == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        pass
    except Exception:
        logging.exception("Unexpected error in admin results websocket")
    finally:
        await ws_manager.disconnect(websocket)


# Assistant Routes
@api_router.get("/assistant/teams", response_model=List[Team])
async def get_assistant_teams(current_user: dict = Depends(get_current_user)):
    if current_user["role"] != "assistant":
        raise HTTPException(status_code=403, detail="Assistant access required")
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            """SELECT t.id, t.team_name, t.project_name, t.leader_name, t.total_members, t.created_at
               FROM teams t
               INNER JOIN assistant_assignments aa ON aa.team_id = t.id
               WHERE aa.assistant_id = $1
               ORDER BY t.created_at""",
            current_user["id"]
        )
    return [Team(
        id=r["id"], team_name=r["team_name"], project_name=r["project_name"],
        leader_name=r["leader_name"], total_members=r["total_members"],
        created_at=r["created_at"].isoformat()
    ) for r in rows]

@api_router.get("/assistant/attendance")
async def get_assistant_attendance(current_user: dict = Depends(get_current_user)):
    if current_user["role"] != "assistant":
        raise HTTPException(status_code=403, detail="Assistant access required")
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            """SELECT id, assistant_id, team_id, status, github_submitted, marked_at, updated_at
               FROM attendance WHERE assistant_id = $1 ORDER BY updated_at DESC""",
            current_user["id"]
        )
    return [
        {
            "id": r["id"],
            "assistant_id": r["assistant_id"],
            "team_id": r["team_id"],
            "status": r["status"],
            "github_submitted": r["github_submitted"],
            "marked_at": r["marked_at"].isoformat(),
            "updated_at": r["updated_at"].isoformat(),
        }
        for r in rows
    ]

@api_router.post("/assistant/attendance")
async def mark_attendance(att: AttendanceCreate, current_user: dict = Depends(get_current_user)):
    if current_user["role"] != "assistant":
        raise HTTPException(status_code=403, detail="Assistant access required")
    if att.status not in ("present", "absent"):
        raise HTTPException(status_code=400, detail="Status must be 'present' or 'absent'")
    
    async with pool.acquire() as conn:
        # Verify team is assigned to this assistant
        assigned = await conn.fetchrow(
            "SELECT id FROM assistant_assignments WHERE assistant_id = $1 AND team_id = $2",
            current_user["id"], att.team_id
        )
        if not assigned:
            raise HTTPException(status_code=403, detail="Team not assigned to this assistant")
        
        now = datetime.now(timezone.utc)
        new_id = f"att-{uuid.uuid4().hex[:12]}"
        row = await conn.fetchrow("""
            INSERT INTO attendance (id, assistant_id, team_id, status, github_submitted, marked_at, updated_at)
            VALUES ($1, $2, $3, $4, FALSE, $5, $5)
            ON CONFLICT (assistant_id, team_id)
            DO UPDATE SET status = EXCLUDED.status, updated_at = $5
            RETURNING id, github_submitted, marked_at, updated_at
        """, new_id, current_user["id"], att.team_id, att.status, now)
    
    return {
        "id": row["id"],
        "assistant_id": current_user["id"],
        "team_id": att.team_id,
        "status": att.status,
        "github_submitted": row["github_submitted"],
        "marked_at": row["marked_at"].isoformat(),
        "updated_at": row["updated_at"].isoformat(),
    }

@api_router.patch("/assistant/attendance/github")
async def toggle_github_submission(update: GitHubSubmissionUpdate, current_user: dict = Depends(get_current_user)):
    """Toggle GitHub submission status for a team. Creates an attendance record if one doesn't exist yet."""
    if current_user["role"] != "assistant":
        raise HTTPException(status_code=403, detail="Assistant access required")

    async with pool.acquire() as conn:
        # Verify team is assigned to this assistant
        assigned = await conn.fetchrow(
            "SELECT id FROM assistant_assignments WHERE assistant_id = $1 AND team_id = $2",
            current_user["id"], update.team_id
        )
        if not assigned:
            raise HTTPException(status_code=403, detail="Team not assigned to this assistant")

        now = datetime.now(timezone.utc)
        new_id = f"att-{uuid.uuid4().hex[:12]}"
        row = await conn.fetchrow("""
            INSERT INTO attendance (id, assistant_id, team_id, status, github_submitted, marked_at, updated_at)
            VALUES ($1, $2, $3, 'absent', $4, $5, $5)
            ON CONFLICT (assistant_id, team_id)
            DO UPDATE SET github_submitted = $4, updated_at = $5
            RETURNING id, status, github_submitted, marked_at, updated_at
        """, new_id, current_user["id"], update.team_id, update.github_submitted, now)

    return {
        "id": row["id"],
        "assistant_id": current_user["id"],
        "team_id": update.team_id,
        "status": row["status"],
        "github_submitted": row["github_submitted"],
        "marked_at": row["marked_at"].isoformat(),
        "updated_at": row["updated_at"].isoformat(),
    }


app.include_router(api_router)

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("server:app", host="0.0.0.0", port=8000, reload=True)