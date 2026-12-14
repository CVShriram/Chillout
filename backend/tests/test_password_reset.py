"""End-to-end tests for forgot-password OTP reset.

Usage (from the repository root):

    backend\\venv\\Scripts\\python.exe backend\\tests\\test_password_reset.py
"""

import os
import sys
import time

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

from fastapi.testclient import TestClient  # noqa: E402

import backend.app.routes.auth as auth_routes  # noqa: E402
from backend.app.main import app  # noqa: E402
from backend.app.database import get_db_connection  # noqa: E402


client = TestClient(app)

RUN_ID = str(int(time.time()))
EMAIL = f"reset_{RUN_ID}@example.com"
UNKNOWN_EMAIL = f"reset_unknown_{RUN_ID}@example.com"
PASSWORD = "originalpass123"
NEW_PASSWORD = "brandnewpass456"

PASSED = []
FAILED = []
SENT_CODES = []


def check(name, condition, detail=""):
    if condition:
        PASSED.append(name)
        print(f"  PASS  {name}")
    else:
        FAILED.append(name)
        print(f"  FAIL  {name}  {detail}")


def fake_send(email, code):
    SENT_CODES.append((email, code))
    return True


def cleanup():
    connection = get_db_connection()

    try:
        cursor = connection.cursor()
        cursor.execute("DELETE FROM users WHERE email IN (%s, %s)", (EMAIL, UNKNOWN_EMAIL))
        connection.commit()
        cursor.close()
    finally:
        connection.close()


def main():
    print("\n=== Password reset tests ===\n")

    original_send = auth_routes.send_password_reset_email
    auth_routes.send_password_reset_email = fake_send

    try:
        os.environ.setdefault("ALLOWED_EMAIL_DOMAINS", "example.com")
        registered = client.post(
            "/auth/register",
            json={"name": "Reset User", "email": EMAIL, "password": PASSWORD, "date_of_birth": "1990-01-01", "terms_accepted": True},
        )
        check("user registered", registered.status_code == 200, registered.text)
        dev_code = registered.json().get("dev_code")
        if dev_code:
            v = client.post('/auth/verify-otp', json={"email": EMAIL, "code": dev_code, "date_of_birth": "1990-01-01", "terms_accepted": True})
            check("registration verified", v.status_code == 200, v.text)

        requested = client.post("/auth/forgot-password", json={"email": EMAIL})
        check("reset code requested", requested.status_code == 200, requested.text)
        check("email was not enumerated", "dev_code" not in requested.json())
        check("email sender was called", len(SENT_CODES) == 1, str(SENT_CODES))
        code = SENT_CODES[0][1] if SENT_CODES else ""

        unknown = client.post("/auth/forgot-password", json={"email": UNKNOWN_EMAIL})
        check("unknown email gets same response", unknown.status_code == 200)
        check(
            "unknown email does not reveal itself",
            unknown.json().get("message") == requested.json().get("message"),
        )

        wrong = client.post(
            "/auth/reset-password",
            json={"email": EMAIL, "code": "000000" if code != "000000" else "111111", "new_password": NEW_PASSWORD},
        )
        check("wrong code rejected", wrong.status_code == 400, wrong.text)

        reset = client.post(
            "/auth/reset-password",
            json={"email": EMAIL, "code": code, "new_password": NEW_PASSWORD},
        )
        check("valid code resets password", reset.status_code == 200, reset.text)

        old_login = client.post(
            "/auth/login", json={"email": EMAIL, "password": PASSWORD}
        )
        check("old password no longer works", old_login.status_code == 401)

        new_login = client.post(
            "/auth/login", json={"email": EMAIL, "password": NEW_PASSWORD}
        )
        check("new password works", new_login.status_code == 200, new_login.text)

        reuse = client.post(
            "/auth/reset-password",
            json={"email": EMAIL, "code": code, "new_password": "anotherpass789"},
        )
        check("code cannot be reused", reuse.status_code == 400)

        invalid_code = client.post(
            "/auth/reset-password",
            json={"email": EMAIL, "code": "12ab34", "new_password": NEW_PASSWORD},
        )
        check("malformed code rejected by validation", invalid_code.status_code == 422)

    finally:
        auth_routes.send_password_reset_email = original_send
        cleanup()

    print(f"\n  {len(PASSED)} passed, {len(FAILED)} failed")
    if FAILED:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
