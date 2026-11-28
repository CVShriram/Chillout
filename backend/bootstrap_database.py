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
import re
import subprocess
import sys
from pathlib import Path

import psycopg2
from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(REPO_ROOT / "backend" / ".env")

DATABASE_URL = os.getenv("DATABASE_URL")


def clean_schema_sql(sql: str) -> str:
    """Make the pg_dump baseline executable on a fresh hosted database.

    Removes psql-only meta commands and session settings, then converts inline
    REFERENCES clauses into ALTER TABLE statements appended after every table
    exists. The dump was taken from a database where ``users`` and
    ``activities`` already had primary keys, so fresh databases cannot create
    the inline foreign keys in their original position.
    """

    kept: list[str] = []
    deferred_fks: list[str] = []
    current_table: str | None = None
    pending_column: str | None = None

    create_table_re = re.compile(r"CREATE TABLE public\.(\w+)")
    inline_fk_re = re.compile(
        r"^\s*REFERENCES public\.(\w+)\((\w+)\) ON DELETE CASCADE,\s*$"
    )

    for line in sql.splitlines():
        stripped = line.strip().upper()

        if line.lstrip().startswith("\\"):
            continue

        if stripped.startswith("SET ") or stripped.startswith(
            "SELECT PG_CATALOG.SET_CONFIG"
        ):
            continue

        create_match = create_table_re.search(line)
        if create_match:
            current_table = create_match.group(1)
            pending_column = None
            kept.append(line)
            continue

        fk_match = inline_fk_re.match(line)
        if fk_match and current_table and pending_column:
            target_table, target_column = fk_match.groups()
            column = pending_column.strip().rstrip(",").split()[0]
            constraint = f"{current_table}_{column}_fkey"
            deferred_fks.append(
                f"ALTER TABLE ONLY public.{current_table}\n"
                f"    ADD CONSTRAINT {constraint} FOREIGN KEY ({column}) "
                f"REFERENCES public.{target_table}({target_column}) "
                "ON DELETE CASCADE;"
            )
            # Keep the column's comma now that its REFERENCES clause is gone.
            kept.append(",")
            pending_column = None
            continue

        if (
            current_table
            and stripped
            and not stripped.startswith("--")
            and not stripped.startswith("CREATE TABLE")
            and not stripped.startswith(")")
            and not stripped.startswith("CONSTRAINT")
            and not stripped.startswith("PRIMARY KEY")
            and not stripped.startswith("CHECK")
            and not stripped.startswith("ALTER SEQUENCE")
        ):
            pending_column = line

        kept.append(line)

    if deferred_fks:
        kept.extend(
            ["", "-- Inline foreign keys, added after all tables exist."]
            + deferred_fks
        )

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
            cursor.execute("SELECT to_regclass('public.activities')")
            already_initialized = cursor.fetchone()[0] is not None

            if already_initialized:
                print("Baseline schema already present; skipping.")
            else:
                cursor.execute(
                    "CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA public;"
                )
                cursor.execute(schema_sql)
                print("Baseline schema applied.")

        connection.commit()
    finally:
        connection.close()

    subprocess.run(
        [sys.executable, str(REPO_ROOT / "backend" / "migrate.py")],
        check=True,
    )

    print("Database bootstrap complete.")


if __name__ == "__main__":
    main()
