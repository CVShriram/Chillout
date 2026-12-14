"""End-to-end tests for host member management.

Covers the host-only "remove member" and "cancel hangout" endpoints, plus their
permission and validation rules.

Usage (from the repository root):

    backend\\venv\\Scripts\\python.exe backend\\tests\\test_member_management.py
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
HOST_EMAIL = f"mm_host_{RUN_ID}@example.com"
MEMBER_A_EMAIL = f"mm_member_a_{RUN_ID}@example.com"
MEMBER_B_EMAIL = f"mm_member_b_{RUN_ID}@example.com"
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


def create_activity(token):
    response = client.post(
        "/activities/",
        headers=auth_headers(token),
        json={
            "title": f"Member management {RUN_ID}",
            "description": "member management test",
            "activity_type": "Coffee",
            "location_name": "Some Place",
            "start_time": (
                datetime.now(timezone.utc) + timedelta(days=1)
            ).isoformat(),
            "max_members": 5,
        },
    )
    assert response.status_code == 200, response.text
    return response.json()["activity"]["id"]


def members(activity_id, token):
    response = client.get(
        f"/activities/{activity_id}/members", headers=auth_headers(token)
    )
    return response


def cleanup():
    connection = get_db_connection()

    try:
        cursor = connection.cursor()
        cursor.execute(
            "DELETE FROM users WHERE email IN (%s, %s, %s)",
            (HOST_EMAIL, MEMBER_A_EMAIL, MEMBER_B_EMAIL),
        )
        connection.commit()
        cursor.close()
    finally:
        connection.close()


def main():
    print("\n=== Host member management tests ===\n")

    try:
        host_id = register("Host", HOST_EMAIL)
        member_a_id = register("Member A", MEMBER_A_EMAIL)
        member_b_id = register("Member B", MEMBER_B_EMAIL)
        check("registered users", host_id > 0 and member_a_id > 0 and member_b_id > 0)

        host_token = login(HOST_EMAIL)
        a_token = login(MEMBER_A_EMAIL)
        b_token = login(MEMBER_B_EMAIL)

        activity_id = create_activity(host_token)

        for token in (a_token, b_token):
            response = client.post(
                f"/activities/{activity_id}/interest",
                headers=auth_headers(token),
            )
            assert response.status_code == 200, response.text

        for uid in (member_a_id, member_b_id):
            response = client.post(
                f"/activities/{activity_id}/interests/{uid}/accept",
                headers=auth_headers(host_token),
            )
            assert response.status_code == 200, response.text

        listing = members(activity_id, host_token).json()
        check("host sees all three members", listing["member_count"] == 3)
        check("host is flagged as creator", listing["is_creator"] is True)

        response = client.delete(
            f"/activities/{activity_id}/members/{member_b_id}",
            headers=auth_headers(a_token),
        )
        check("non-host cannot remove members", response.status_code == 403)

        response = client.delete(
            f"/activities/{activity_id}/members/{host_id}",
            headers=auth_headers(host_token),
        )
        check("host cannot remove themselves", response.status_code == 400)

        response = client.delete(
            f"/activities/{activity_id}/members/99999999",
            headers=auth_headers(host_token),
        )
        check("removing a non-member returns 404", response.status_code == 404)

        response = client.delete(
            f"/activities/{activity_id}/members/{member_b_id}",
            headers=auth_headers(host_token),
        )
        check("host removes a member", response.status_code == 200)

        listing = members(activity_id, host_token).json()
        check("member count drops to two", listing["member_count"] == 2)
        check(
            "removed member is gone from the list",
            all(m["id"] != member_b_id for m in listing["members"]),
        )

        response = members(activity_id, b_token)
        check("removed member loses access", response.status_code == 403)

        response = client.delete(
            f"/activities/{activity_id}",
            headers=auth_headers(a_token),
        )
        check("non-host cannot cancel the hangout", response.status_code == 403)

        response = client.delete(
            f"/activities/{activity_id}",
            headers=auth_headers(host_token),
        )
        check("host cancels the hangout", response.status_code == 200)

        response = client.get(f"/activities/{activity_id}")
        check("cancelled hangout no longer exists", response.status_code == 404)

        response = members(activity_id, host_token)
        check("cancelled hangout has no members", response.status_code == 404)
    finally:
        cleanup()

    print(f"\n{len(PASSED)} passed, {len(FAILED)} failed\n")

    if FAILED:
        sys.exit(1)


if __name__ == "__main__":
    main()
