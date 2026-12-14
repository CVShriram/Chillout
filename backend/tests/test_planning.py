"""End-to-end tests for finalizing planless hangouts.

A hangout can be created without a time ("just an idea"). The host can later
set or change the start time via PATCH /activities/{id}/schedule.

Usage (from the repository root):

    backend\\venv\\Scripts\\python.exe backend\\tests\\test_planning.py
"""

import os
import sys
import time
from datetime import datetime, timedelta, timezone

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

from fastapi.testclient import TestClient  # noqa: E402

from backend.app.main import app  # noqa: E402
from backend.app.database import get_db_connection  # noqa: E402


client = TestClient(app)

RUN_ID = str(int(time.time()))
HOST_EMAIL = f"plan_host_{RUN_ID}@example.com"
OTHER_EMAIL = f"plan_other_{RUN_ID}@example.com"
PASSWORD = "testpass123"

PASSED = []
FAILED = []


def check(name, condition, detail=""):
    if condition:
        PASSED.append(name)
        print(f"  PASS  {name}")
    else:
        FAILED.append(name)
        print(f"  FAIL  {name}  {detail}")


def register(name, email):
    os.environ.setdefault("ALLOWED_EMAIL_DOMAINS", "example.com")
    response = client.post(
        "/auth/register",
        json={"name": name, "email": email, "password": PASSWORD, "date_of_birth": "1990-01-01", "terms_accepted": True},
    )
    assert response.status_code == 200, response.text
    data = response.json()
    if data.get("requires_verification"):
        code = data.get("dev_code")
        v = client.post("/auth/verify-otp", json={"email": email, "code": code, "date_of_birth": "1990-01-01", "terms_accepted": True})
        assert v.status_code == 200, v.text
    return data["user"]["id"]


def login(email):
    response = client.post(
        "/auth/login",
        json={"email": email, "password": PASSWORD},
    )
    assert response.status_code == 200, response.text
    return response.json()["access_token"]


def auth_headers(token):
    return {"Authorization": f"Bearer {token}"}


def create_planless(token):
    response = client.post(
        "/activities/",
        headers=auth_headers(token),
        json={
            "title": f"Planless hangout {RUN_ID}",
            "description": "no time yet",
            "max_members": 5,
        },
    )
    assert response.status_code == 200, response.text
    return response.json()["activity"]["id"]


def schedule(activity_id, token, when):
    return client.patch(
        f"/activities/{activity_id}/schedule",
        headers=auth_headers(token),
        json={"start_time": when},
    )


def cleanup():
    connection = get_db_connection()

    try:
        cursor = connection.cursor()
        cursor.execute(
            "DELETE FROM users WHERE email IN (%s, %s)",
            (HOST_EMAIL, OTHER_EMAIL),
        )
        connection.commit()
        cursor.close()
    finally:
        connection.close()


def main():
    print("\n=== Planless hangout finalize tests ===\n")

    try:
        host_id = register("Plan Host", HOST_EMAIL)
        other_id = register("Plan Other", OTHER_EMAIL)
        check("registered users", host_id > 0 and other_id > 0)

        host_token = login(HOST_EMAIL)
        other_token = login(OTHER_EMAIL)

        activity_id = create_planless(host_token)

        detail = client.get(f"/activities/{activity_id}").json()
        check("new hangout is in planning", detail["is_planning"] is True)
        check("new hangout has no start time", detail["start_time"] is None)

        me = client.get(
            "/activities/me", headers=auth_headers(host_token)
        ).json()
        check(
            "planning hangout shows in My Hangouts",
            any(item["id"] == activity_id for item in me["created"]),
        )

        future = datetime.now(timezone.utc) + timedelta(days=2)

        response = schedule(activity_id, other_token, future.isoformat())
        check("non-host cannot set the time", response.status_code == 403)

        past = datetime.now(timezone.utc) - timedelta(days=1)

        response = schedule(activity_id, host_token, past.isoformat())
        check("past start time is rejected", response.status_code == 400)

        response = schedule(
            99999999, host_token, future.isoformat()
        )
        check("unknown hangout returns 404", response.status_code == 404)

        response = schedule(activity_id, host_token, future.isoformat())
        check("host sets the start time", response.status_code == 200)

        body = response.json()["activity"]
        check("response is no longer planning", body["is_planning"] is False)
        check("response includes a start time", body["start_time"] is not None)

        detail = client.get(f"/activities/{activity_id}").json()
        check("detail is no longer planning", detail["is_planning"] is False)
        check("detail shows a start time", detail["start_time"] is not None)

        rescheduled = datetime.now(timezone.utc) + timedelta(days=5)
        response = schedule(activity_id, host_token, rescheduled.isoformat())
        check("host can reschedule", response.status_code == 200)

        detail = client.get(f"/activities/{activity_id}").json()
        stored = datetime.fromisoformat(detail["start_time"])
        expected = rescheduled.astimezone(timezone.utc).replace(tzinfo=None)
        check(
            "rescheduled time is persisted",
            abs((stored - expected).total_seconds()) < 60,
            f"stored {stored} vs {expected}",
        )

        response = client.delete(
            f"/activities/{activity_id}", headers=auth_headers(host_token)
        )
        check("cleanup: hangout cancelled", response.status_code == 200)
    finally:
        cleanup()

    print(f"\n{len(PASSED)} passed, {len(FAILED)} failed\n")

    if FAILED:
        sys.exit(1)


if __name__ == "__main__":
    main()
