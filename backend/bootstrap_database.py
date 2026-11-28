"""Bootstrap a fresh Hangout database (baseline schema + all migrations).

Usage from the repo root:

    backend\\venv\\Scripts\\python.exe backend\\bootstrap_database.py

DATABASE_URL must point at an empty PostgreSQL database where the current user
can create the PostGIS extension. This is intended for a new Supabase/Render
database; it is safe to re-run because the baseline uses IF NOT EXISTS-style
guards where needed and migrate.py tracks applied files.

The baseline schema is a pg_dump that contains psql-only meta commands
(\\restrict / \\unrestrict) and session SET statements. Those are stripped here
so the file can be executed through psycopg2 on hosted PostgreSQL.
"""

import os
import subprocess
import sys
from pathlib import Path

import psycopg2
from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(REPO_ROOT / "backend" / ".env")

DATABASE_URL = os.getenv("DATABASE_URL")


def clean_schema_sql(sql: str) -> str:
    """Remove psql meta commands and session settings from pg_dump output."""

    kept = []

    for line in sql.splitlines():
        stripped = line.strip().upper()

        if line.lstrip().startswith("\\"):
            continue

        if stripped.startswith("SET ") or stripped.startswith(
            "SELECT PG_CATALOG.SET_CONFIG"
        ):
            continue

        kept.append(line)

    return "\n".join(kept)


def main() -> None:
    if not DATABASE_URL:
        raise SystemExit(
            "DATABASE_URL is not set. Set it in the environment or backend/.env."
        )

    schema_path = REPO_ROOT / "backend" / "schema.sql"
    schema_sql = clean_schema_sql(schema_path.read_text(encoding="utf-8"))

    connection = psycopg2.connect(DATABASE_URL)

    try:
        with connection.cursor() as cursor:
            cursor.execute(
                "CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA public;"
            )
            cursor.execute(schema_sql)

        connection.commit()
    finally:
        connection.close()

    print("Baseline schema applied.")

    subprocess.run(
        [sys.executable, str(REPO_ROOT / "backend" / "migrate.py")],
        check=True,
    )

    print("Database bootstrap complete.")


if __name__ == "__main__":
    main()
