"""End-to-end tests for the My Hangouts contract and interest flow.

Runs the real FastAPI app against the configured development database using
Starlette's TestClient. Every user it creates is uniquely named and removed in
teardown, so the test is safe to re-run.

Usage (from the repository root):

    backend\\venv\\Scripts\\python.exe backend\\tests\\test_my_hangouts.py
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
CREATOR_EMAIL = f"mh_test_creator_{RUN_ID}@example.com"
APPLICANT_EMAIL = f"mh_test_applicant_{RUN_ID}@example.com"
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


def create_activity(token, title, start_time, max_members=5):
    response = client.post(
        "/activities/",
        headers=auth_headers(token),
        json={
            "title": title,
            "description": "test activity",
            "activity_type": "Coffee",
            "location_name": "Test Cafe",
            "start_time": start_time.isoformat(),
            "max_members": max_members,
        },
    )
    assert response.status_code == 200, response.text
    return response.json()["activity"]["id"]


def my_hangouts(token):
    response = client.get("/activities/me", headers=auth_headers(token))
    assert response.status_code == 200, response.text
    return response.json()


def cleanup():
    connection = get_db_connection()

    try:
        cursor = connection.cursor()
        cursor.execute(
            "DELETE FROM users WHERE email IN (%s, %s)",
            (CREATOR_EMAIL, APPLICANT_EMAIL),
        )
        connection.commit()
        cursor.close()
    finally:
        connection.close()


def main():
    print("\n=== My Hangouts / interest flow tests ===\n")

    health = client.get("/health")
    check("health endpoint ok", health.status_code == 200)

    creator_id = register("My Hangouts Creator", CREATOR_EMAIL)
    applicant_id = register("My Hangouts Applicant", APPLICANT_EMAIL)
    check("registered two users", creator_id > 0 and applicant_id > 0)

    creator_token = login(CREATOR_EMAIL)
    applicant_token = login(APPLICANT_EMAIL)

    now = datetime.now(timezone.utc)
    future_id = create_activity(
        creator_token, f"Future Meetup {RUN_ID}", now + timedelta(days=2)
    )
    past_id = create_activity(
        creator_token, f"Past Meetup {RUN_ID}", now - timedelta(days=2)
    )

    # Creator view right after creation
    creator_view = my_hangouts(creator_token)
    created_ids = [a["id"] for a in creator_view["created"]]
    past_ids = [a["id"] for a in creator_view["past"]]

    check("future activity appears in created", future_id in created_ids)
    check("past activity not in created", past_id not in created_ids)
    check("past activity appears in past", past_id in past_ids)

    past_entry = next((a for a in creator_view["past"] if a["id"] == past_id), None)
    check(
        "past activity role is creator",
        past_entry is not None and past_entry.get("role") == "creator",
        str(past_entry),
    )

    # Applicant interest
    interest = client.post(
        f"/activities/{future_id}/interest",
        headers=auth_headers(applicant_token),
    )
    check("applicant can express interest", interest.status_code == 200, interest.text)

    duplicate = client.post(
        f"/activities/{future_id}/interest",
        headers=auth_headers(applicant_token),
    )
    check("duplicate interest blocked", duplicate.status_code == 400, duplicate.text)

    self_interest = client.post(
        f"/activities/{future_id}/interest",
        headers=auth_headers(creator_token),
    )
    check("creator cannot express interest on own activity", self_interest.status_code == 400, self_interest.text)

    # Applicant pending
    applicant_view = my_hangouts(applicant_token)
    pending_ids = [p["activity_id"] for p in applicant_view["pending_requests"]]
    check("activity in applicant pending_requests", future_id in pending_ids)
    check(
        "pending applicant not yet in joined",
        future_id not in [a["id"] for a in applicant_view["joined"]],
    )

    # Creator incoming
    creator_view = my_hangouts(creator_token)
    incoming = [
        r for r in creator_view["incoming_requests"] if r["activity_id"] == future_id
    ]
    check("activity in creator incoming_requests", len(incoming) == 1)
    check(
        "incoming request references applicant",
        len(incoming) == 1 and incoming[0]["user_id"] == applicant_id,
    )
    check(
        "created entry reports pending count",
        next(
            (a.get("pending_count", 0) for a in creator_view["created"] if a["id"] == future_id),
            0,
        )
        == 1,
    )

    # Accept
    accept = client.post(
        f"/activities/{future_id}/interests/{applicant_id}/accept",
        headers=auth_headers(creator_token),
    )
    check("creator can accept interest", accept.status_code == 200, accept.text)

    applicant_view = my_hangouts(applicant_token)
    check(
        "accepted activity now in joined",
        future_id in [a["id"] for a in applicant_view["joined"]],
    )
    check(
        "accepted activity no longer pending",
        future_id not in [p["activity_id"] for p in applicant_view["pending_requests"]],
    )

    # Leave resets state
    leave = client.delete(
        f"/activities/{future_id}/leave",
        headers=auth_headers(applicant_token),
    )
    check("applicant can leave", leave.status_code == 200, leave.text)

    applicant_view = my_hangouts(applicant_token)
    check(
        "after leaving, activity not in joined",
        future_id not in [a["id"] for a in applicant_view["joined"]],
    )

    re_request = client.post(
        f"/activities/{future_id}/interest",
        headers=auth_headers(applicant_token),
    )
    check("applicant can re-request after leaving", re_request.status_code == 200, re_request.text)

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
