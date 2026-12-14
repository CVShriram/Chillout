"""End-to-end tests for passwordless email OTP sign-in.

Usage (from the repository root):

    backend\\venv\\Scripts\\python.exe backend\\tests\\test_otp_login.py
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
NEW_EMAIL = f"otp_new_{RUN_ID}@example.com"
EXISTING_EMAIL = f"otp_existing_{RUN_ID}@example.com"
PASSWORD = "password123"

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
    """Simulate an SMTP provider that is not configured."""

    SENT_CODES.append((email, code))
    return False


def auth_headers(token):
    return {"Authorization": f"Bearer {token}"}


def clear_otp_state(email):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()
        cursor.execute(
            """
            UPDATE users
            SET otp_hash = NULL,
                otp_expires_at = NULL,
                otp_attempts = 0,
                otp_last_sent_at = NULL
            WHERE lower(email) = lower(%s)
            """,
            (email,),
        )
        connection.commit()
        cursor.close()
    finally:
        connection.close()


def set_attempts(email, attempts):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()
        cursor.execute(
            "UPDATE users SET otp_attempts = %s WHERE lower(email) = lower(%s)",
            (attempts, email),
        )
        connection.commit()
        cursor.close()
    finally:
        connection.close()


def cleanup():
    connection = get_db_connection()

    try:
        cursor = connection.cursor()
        cursor.execute(
            "DELETE FROM users WHERE email IN (%s, %s)",
            (NEW_EMAIL, EXISTING_EMAIL),
        )
        connection.commit()
        cursor.close()
    finally:
        connection.close()


def main():
    print("\n=== Passwordless email OTP login tests ===\n")

    # Force the local development behaviour where the code is returned to the
    # caller when no SMTP provider is configured.
    os.environ["APP_ENV"] = "development"
    for key in ("SMTP_HOST", "SMTP_FROM", "SMTP_USERNAME", "SMTP_PASSWORD"):
        os.environ.pop(key, None)

    original_send = auth_routes.send_login_code_email
    auth_routes.send_login_code_email = fake_send

    try:
        os.environ.setdefault("ALLOWED_EMAIL_DOMAINS", "example.com")
        registered = client.post(
            "/auth/register",
            json={
                "name": "OTP Existing User",
                "email": EXISTING_EMAIL,
                "password": PASSWORD,
                "date_of_birth": "1990-01-01",
                "terms_accepted": True,
            },
        )
        check("existing account registered", registered.status_code == 200, registered.text)
        reg_code = registered.json().get("dev_code")
        check("register returns verification code", bool(reg_code), registered.text)
        verified_reg = client.post('/auth/verify-otp', json={"email": EXISTING_EMAIL, "code": reg_code, "date_of_birth": "1990-01-01", "terms_accepted": True})
        check("registered account verified", verified_reg.status_code == 200, verified_reg.text)

        # A brand-new email can request a code and becomes an account on verify.
        requested = client.post(
            "/auth/request-otp",
            json={"email": NEW_EMAIL, "name": "New OTP User", "date_of_birth": "1990-01-01", "terms_accepted": True},
        )
        check("new email requests code", requested.status_code == 200, requested.text)
        check("dev code returned without SMTP", bool(requested.json().get("dev_code")))
        check("email sender was called", len(SENT_CODES) == 2, str(SENT_CODES))
        code = requested.json().get("dev_code", "")
        check("code is six digits", code.isdigit() and len(code) == 6, code)

        wrong = client.post(
            "/auth/verify-otp",
            json={"email": NEW_EMAIL, "code": "000000" if code != "000000" else "111111"},
        )
        check("wrong code rejected", wrong.status_code == 400, wrong.text)

        verified = client.post(
            "/auth/verify-otp",
            json={"email": NEW_EMAIL, "code": code, "date_of_birth": "1990-01-01", "terms_accepted": True},
        )
        check("valid code signs in", verified.status_code == 200, verified.text)
        token = verified.json().get("access_token", "")
        check("token returned", bool(token))
        check(
            "returned user email",
            verified.json().get("user", {}).get("email") == NEW_EMAIL,
        )

        me = client.get("/auth/me", headers=auth_headers(token))
        check("token authenticates", me.status_code == 200, me.text)
        check("new account name from request", me.json().get("name") == "New OTP User")

        reuse = client.post(
            "/auth/verify-otp",
            json={"email": NEW_EMAIL, "code": code},
        )
        check("code cannot be reused", reuse.status_code == 400, reuse.text)

        malformed = client.post(
            "/auth/verify-otp",
            json={"email": NEW_EMAIL, "code": "12ab34"},
        )
        check("malformed code rejected", malformed.status_code == 422, malformed.text)

        unknown = client.post(
            "/auth/verify-otp",
            json={"email": f"otp_unknown_{RUN_ID}@example.com", "code": "123456"},
        )
        check("unknown email rejected", unknown.status_code == 400, unknown.text)

        # Existing password accounts can also sign in with an emailed code.
        existing = client.post(
            "/auth/request-otp",
            json={"email": EXISTING_EMAIL.upper()},
        )
        check("existing email requests code", existing.status_code == 200, existing.text)
        existing_code = existing.json().get("dev_code", "")
        check("existing email gets code", bool(existing_code), existing.text)

        throttled = client.post(
            "/auth/request-otp",
            json={"email": EXISTING_EMAIL},
        )
        check("resend is throttled", throttled.status_code == 200, throttled.text)
        check(
            "throttled request sends no email",
            len(SENT_CODES) == 3,
            str(SENT_CODES),
        )
        check("throttled request hides code", "dev_code" not in throttled.json())

        existing_login = client.post(
            "/auth/verify-otp",
            json={"email": EXISTING_EMAIL, "code": existing_code},
        )
        check("existing account signs in", existing_login.status_code == 200, existing_login.text)

        password_login = client.post(
            "/auth/login",
            json={"email": EXISTING_EMAIL, "password": PASSWORD},
        )
        check("password still works after OTP login", password_login.status_code == 200)

        # Attempt limit is enforced.
        clear_otp_state(EXISTING_EMAIL)
        limited = client.post(
            "/auth/request-otp",
            json={"email": EXISTING_EMAIL},
        )
        limited_code = limited.json().get("dev_code", "")
        check("code issued for attempt-limit test", bool(limited_code), limited.text)
        set_attempts(EXISTING_EMAIL, 5)
        blocked = client.post(
            "/auth/verify-otp",
            json={"email": EXISTING_EMAIL, "code": limited_code},
        )
        check("attempt limit blocks code", blocked.status_code == 400, blocked.text)

    finally:
        auth_routes.send_login_code_email = original_send
        cleanup()

    print(f"\n  {len(PASSED)} passed, {len(FAILED)} failed")
    if FAILED:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
