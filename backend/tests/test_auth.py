"""End-to-end tests for authentication and account management.

Runs the real FastAPI app against the configured development database using
Starlette's TestClient. Creates a uniquely named user and removes it in
teardown.

Usage (from the repository root):

    backend\\venv\\Scripts\\python.exe backend\\tests\\test_auth.py
"""

import os
import sys
import time

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

from fastapi.testclient import TestClient  # noqa: E402

from backend.app.main import app  # noqa: E402
from backend.app.database import get_db_connection  # noqa: E402


client = TestClient(app)

RUN_ID = str(int(time.time()))
EMAIL = f"auth_test_{RUN_ID}@example.com"
NAME = "Auth Test User"
PASSWORD = "originalpass123"
NEW_PASSWORD = "updatedpass456"

PASSED = []
FAILED = []


def check(name, condition, detail=""):
    if condition:
        PASSED.append(name)
        print(f"  PASS  {name}")
    else:
        FAILED.append(name)
        print(f"  FAIL  {name}  {detail}")


def auth_headers(token):
    return {"Authorization": f"Bearer {token}"}


def cleanup():
    connection = get_db_connection()

    try:
        cursor = connection.cursor()
        cursor.execute("DELETE FROM users WHERE email = %s", (EMAIL,))
        connection.commit()
        cursor.close()
    finally:
        connection.close()


def main():
    print("\n=== Auth / account management tests ===\n")

    # Register
    register = client.post(
        "/auth/register",
        json={"name": NAME, "email": EMAIL, "password": PASSWORD},
    )
    check("register succeeds", register.status_code == 200, register.text)

    # Duplicate registration blocked
    duplicate = client.post(
        "/auth/register",
        json={"name": NAME, "email": EMAIL, "password": PASSWORD},
    )
    check("duplicate email blocked", duplicate.status_code == 400, duplicate.text)

    # Short password rejected by validation
    short = client.post(
        "/auth/register",
        json={"name": NAME, "email": f"short_{EMAIL}", "password": "123"},
    )
    check("short password rejected", short.status_code == 422, short.text)

    # Login
    login = client.post(
        "/auth/login",
        json={"email": EMAIL, "password": PASSWORD},
    )
    check("login succeeds", login.status_code == 200, login.text)
    token = login.json()["access_token"]
    check("login returns token", bool(token))

    # Wrong password
    bad_login = client.post(
        "/auth/login",
        json={"email": EMAIL, "password": "wrongpassword"},
    )
    check("wrong password rejected", bad_login.status_code == 401, bad_login.text)

    # /me
    me = client.get("/auth/me", headers=auth_headers(token))
    check("me returns profile", me.status_code == 200, me.text)
    check("me returns correct email", me.json().get("email") == EMAIL)

    # Unauthenticated access blocked
    no_auth = client.get("/auth/me")
    check("me requires auth", no_auth.status_code in (401, 403), no_auth.text)

    # Update profile
    update = client.patch(
        "/auth/me",
        headers=auth_headers(token),
        json={"name": "Updated Name", "bio": "Hello there"},
    )
    check("profile update succeeds", update.status_code == 200, update.text)
    check(
        "profile update persisted",
        update.json()["user"]["name"] == "Updated Name"
        and update.json()["user"]["bio"] == "Hello there",
    )

    # Change password - wrong current password
    wrong_change = client.post(
        "/auth/change-password",
        headers=auth_headers(token),
        json={"current_password": "nope", "new_password": NEW_PASSWORD},
    )
    check(
        "change-password rejects wrong current password",
        wrong_change.status_code == 400,
        wrong_change.text,
    )

    # Change password - too short new password
    short_change = client.post(
        "/auth/change-password",
        headers=auth_headers(token),
        json={"current_password": PASSWORD, "new_password": "123"},
    )
    check(
        "change-password rejects short new password",
        short_change.status_code == 422,
        short_change.text,
    )

    # Change password - same as current
    same_change = client.post(
        "/auth/change-password",
        headers=auth_headers(token),
        json={"current_password": PASSWORD, "new_password": PASSWORD},
    )
    check(
        "change-password rejects reused password",
        same_change.status_code == 400,
        same_change.text,
    )

    # Change password - success
    change = client.post(
        "/auth/change-password",
        headers=auth_headers(token),
        json={"current_password": PASSWORD, "new_password": NEW_PASSWORD},
    )
    check("change-password succeeds", change.status_code == 200, change.text)

    # Old password no longer works
    old_login = client.post(
        "/auth/login",
        json={"email": EMAIL, "password": PASSWORD},
    )
    check("old password rejected after change", old_login.status_code == 401, old_login.text)

    # New password works
    new_login = client.post(
        "/auth/login",
        json={"email": EMAIL, "password": NEW_PASSWORD},
    )
    check("new password works", new_login.status_code == 200, new_login.text)

    print(f"\n=== {len(PASSED)} passed, {len(FAILED)} failed ===\n")

    if FAILED:
        for name in FAILED:
            print(f"  FAILED: {name}")
        return 1

    return 0


if __name__ == "__main__":
    exit_code = 1

    try:
        exit_code = main()
    finally:
        cleanup()

    sys.exit(exit_code)
