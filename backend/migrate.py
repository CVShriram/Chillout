"""Tiny SQL migration runner.

Applies every ``backend/migrations/*.sql`` file (sorted by name) exactly once,
recording applied files in a ``schema_migrations`` table.

Usage (from the repo root):

    .\\backend\\venv\\Scripts\\python.exe backend\\migrate.py
"""

import os
import sys
from pathlib import Path

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

from backend.app.database import get_db_connection  # noqa: E402

MIGRATIONS_DIR = Path(__file__).resolve().parent / "migrations"


def main() -> None:
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS schema_migrations (
                name text PRIMARY KEY,
                applied_at timestamp without time zone
                    NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
            """
        )

        connection.commit()

        cursor.execute("SELECT name FROM schema_migrations")

        applied = {row[0] for row in cursor.fetchall()}

        files = sorted(MIGRATIONS_DIR.glob("*.sql"))

        if not files:
            print("No migrations found.")
            return

        for path in files:
            if path.name in applied:
                print(f"skip    {path.name}")
                continue

            sql = path.read_text(encoding="utf-8")

            cursor.execute(sql)

            cursor.execute(
                "INSERT INTO schema_migrations (name) VALUES (%s)",
                (path.name,),
            )

            connection.commit()

            print(f"applied {path.name}")

    finally:
        cursor.close()
        connection.close()


if __name__ == "__main__":
    main()
