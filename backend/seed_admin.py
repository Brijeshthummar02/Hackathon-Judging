"""
seed_admin.py
─────────────
Wipes ALL data from every table (in safe FK order) and creates a fresh admin.
Run from the backend/ directory:
    python seed_admin.py
"""
import asyncio
import os
import secrets
from pathlib import Path
from dotenv import load_dotenv
import asyncpg
from passlib.context import CryptContext

load_dotenv(Path(__file__).parent / ".env")

DATABASE_URL = os.environ["DATABASE_URL"]
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# ── Credentials ──────────────────────────────────────────────────
# Set ADMIN_USERNAME / ADMIN_PASSWORD in backend/.env, or a random
# password is generated and printed below. Change it after first login.
ADMIN_ID       = "admin-001"
ADMIN_USERNAME = os.environ.get("ADMIN_USERNAME", "admin")
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD") or secrets.token_urlsafe(12)
# ─────────────────────────────────────────────────────────────────

async def main():
    conn = await asyncpg.connect(DATABASE_URL)
    try:
        print("[*] Clearing all tables (respecting FK order)...")
        await conn.execute("""
            TRUNCATE TABLE
                attendance,
                scores,
                assistant_assignments,
                assignments,
                criteria,
                teams,
                users
            RESTART IDENTITY CASCADE;
        """)
        print("[OK] Tables cleared.")

        hashed = pwd_context.hash(ADMIN_PASSWORD)
        from datetime import datetime, timezone
        now = datetime.now(timezone.utc)
        await conn.execute(
            "INSERT INTO users (id, username, password, role, created_at) VALUES ($1, $2, $3, $4, $5)",
            ADMIN_ID, ADMIN_USERNAME, hashed, "admin", now
        )
        print("\n[OK] Admin seeded successfully!")
        print(f"    Username : {ADMIN_USERNAME}")
        print(f"    Password : {ADMIN_PASSWORD}")
        print(f"    ID       : {ADMIN_ID}")
    finally:
        await conn.close()

if __name__ == "__main__":
    asyncio.run(main())
