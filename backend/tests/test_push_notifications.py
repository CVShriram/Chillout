"""End-to-end tests for push registration and hangout notifications.

Usage (from the repository root):

    backend\\venv\\Scripts\\python.exe backend\\tests\\test_push_notifications.py
"""

import os
import sys
import time
from datetime import datetime, timedelta, timezone

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

from fastapi.testclient import TestClient  # noqa: E402

import backend.app.routes.community as community_routes  # noqa: E402
from backend.app.main import app  # noqa: E402
from backend.app.database import get_db_connection  # noqa: E402


client = TestClient(app)

RUN_ID = str(int(time.time()))
HOST_EMAIL = f"push_host_{RUN_ID}@example.com"
OTHER_EMAIL = f"push_other_{RUN_ID}@example.com"
PASSWORD = "testpass123"
TITLE = f"Push test hangout {RUN_ID}"

PASSED = []
FAILED = []
CALLS = []


def check(name, condition, detail=""):
    if condition:
        PASSED.append(name)
        print(f"  PASS  {name}")
    else:
        FAILED.append(name)
        print(f"  FAIL  {name}  {detail}")


def fake_send(user_ids, title, body, data=None):
    CALLS.append({"users": list(user_ids), "title": title, "body": body, "data": data})
    return len(user_ids)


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
        "/auth/login", json={"email": email, "password": PASSWORD}
    )
    assert response.status_code == 200, response.text
    return response.json()["access_token"]


def headers(token):
    return {"Authorization": f"Bearer {token}"}


def cleanup():
    connection = get_db_connection()

    try:
        cursor = connection.cursor()
        cursor.execute("DELETE FROM activities WHERE title = %s", (TITLE,))
        cursor.execute("DELETE FROM users WHERE email IN (%s, %s)", (HOST_EMAIL, OTHER_EMAIL))
        connection.commit()
        cursor.close()
    finally:
        connection.close()


def main():
    print("\n=== Push notification tests ===\n")

    original_send = community_routes.send_push_to_users
    community_routes.send_push_to_users = fake_send

    try:
        host_id = register("Push Host", HOST_EMAIL)
        other_id = register("Push Other", OTHER_EMAIL)
        host_token = login(HOST_EMAIL)
        other_token = login(OTHER_EMAIL)

        host_token_reg = client.post(
            "/auth/push-token",
            headers=headers(host_token),
            json={"token": f"ExponentPushToken[host-{RUN_ID}]"},
        )
        other_token_reg = client.post(
            "/auth/push-token",
            headers=headers(other_token),
            json={"token": f"ExponentPushToken[other-{RUN_ID}]"},
        )
        check("host registers push token", host_token_reg.status_code == 200, host_token_reg.text)
        check("member registers push token", other_token_reg.status_code == 200, other_token_reg.text)

        future = (datetime.now(timezone.utc) + timedelta(days=2)).isoformat()
        activity = client.post(
            "/activities/",
            headers=headers(host_token),
            json={
                "title": TITLE,
                "description": "push test",
                "activity_type": "Coffee",
                "start_time": future,
                "max_members": 5,
                "latitude": 13.0827,
                "longitude": 80.2707,
            },
        )
        check("activity created", activity.status_code == 200, activity.text)
        activity_id = activity.json()["activity"]["id"]

        interest = client.post(
            f"/activities/{activity_id}/interest", headers=headers(other_token)
        )
        check("other user expresses interest", interest.status_code == 200, interest.text)

        accepted = client.post(
            f"/activities/{activity_id}/interests/{other_id}/accept",
            headers=headers(host_token),
        )
        check("host accepts interest", accepted.status_code == 200, accepted.text)

        message = client.post(
            f"/activities/{activity_id}/messages",
            headers=headers(other_token),
            json={"body": "Hello from the other user"},
        )
        check("message created", message.status_code == 200, message.text)
        check("push sent for message", len(CALLS) == 1, str(CALLS))
        check(
            "message push excludes sender",
            CALLS and CALLS[0]["users"] == [host_id],
            str(CALLS),
        )
        check(
            "message push deep links to activity",
            CALLS and CALLS[0]["data"] == {
                "url": f"/activity/{activity_id}",
                "activityId": activity_id,
                "kind": "message",
            },
            str(CALLS),
        )

        poll = client.post(
            f"/activities/{activity_id}/polls",
            headers=headers(host_token),
            json={
                "question": "Where should we meet?",
                "options": ["Beach", "Cafe"],
            },
        )
        check("poll created", poll.status_code == 200, poll.text)
        check("push sent for poll", len(CALLS) == 2, str(CALLS))
        check(
            "poll push excludes creator",
            CALLS and CALLS[1]["users"] == [other_id],
            str(CALLS),
        )
        check("poll kind in payload", CALLS and CALLS[1]["data"]["kind"] == "poll")

        removed = client.delete("/auth/push-token", headers=headers(host_token))
        check("push token can be removed", removed.status_code == 200, removed.text)

    finally:
        community_routes.send_push_to_users = original_send
        cleanup()

    print(f"\n  {len(PASSED)} passed, {len(FAILED)} failed")
    if FAILED:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
