"""End-to-end tests for hangout discovery.

Verifies that a hangout created WITHOUT a finalized location (the only kind the
mobile Create screen can make today) is still returned by the /activities/nearby
feed, with a null distance, so other accounts can find it.

Usage (from the repository root):

    backend\\venv\\Scripts\\python.exe backend\\tests\\test_discovery.py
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
CREATOR_EMAIL = f"disc_test_creator_{RUN_ID}@example.com"
VIEWER_EMAIL = f"disc_test_viewer_{RUN_ID}@example.com"
PASSWORD = "testpass123"

# Matches the coordinates the mobile Home screen currently uses.
HOME_LAT = 13.0827
HOME_LON = 80.2707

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


def create_activity(token, title, start_time, activity_type="Coffee"):
    response = client.post(
        "/activities/",
        headers=auth_headers(token),
        json={
            "title": title,
            "description": "discovery test activity",
            "activity_type": activity_type,
            "location_name": "Some Place",
            "start_time": start_time.isoformat(),
            "max_members": 5,
        },
    )
    assert response.status_code == 200, response.text
    return response.json()["activity"]["id"]


def nearby(activity_type=None):
    path = (
        f"/activities/nearby?latitude={HOME_LAT}"
        f"&longitude={HOME_LON}&radius_km=10"
    )
    if activity_type:
        path += f"&activity_type={activity_type}"
    response = client.get(path)
    assert response.status_code == 200, response.text
    return response.json()


def all_activities(activity_type=None):
    path = "/activities/"
    if activity_type:
        path += f"?activity_type={activity_type}"
    response = client.get(path)
    assert response.status_code == 200, response.text
    return response.json()


def cleanup():
    connection = get_db_connection()

    try:
        cursor = connection.cursor()
        cursor.execute(
            "DELETE FROM users WHERE email IN (%s, %s)",
            (CREATOR_EMAIL, VIEWER_EMAIL),
        )
        connection.commit()
        cursor.close()
    finally:
        connection.close()


def main():
    print("\n=== Hangout discovery tests ===\n")

    try:
        creator_id = register("Discovery Creator", CREATOR_EMAIL)
        register("Discovery Viewer", VIEWER_EMAIL)
        check("registered users", creator_id > 0)

        creator_token = login(CREATOR_EMAIL)

        now = datetime.now(timezone.utc)
        title = f"Discovery Coffee {RUN_ID}"
        activity_id = create_activity(
            creator_token, title, now + timedelta(days=1)
        )

        feed = nearby()
        match = next((a for a in feed if a["id"] == activity_id), None)

        check("created hangout appears in nearby feed", match is not None)
        if match is not None:
            check(
                "hangout has null distance when no location set",
                match["distance_km"] is None,
                f"distance_km={match['distance_km']}",
            )
            check(
                "hangout carries its location name",
                match["location_name"] == "Some Place",
                f"location_name={match['location_name']}",
            )
            check(
                "hangout reports member count",
                match["member_count"] == 1,
                f"member_count={match['member_count']}",
            )

        typed_feed = nearby(activity_type="Coffee")
        check(
            "type filter still includes the hangout",
            any(a["id"] == activity_id for a in typed_feed),
        )

        excluded_feed = nearby(activity_type="Gaming")
        check(
            "type filter excludes the hangout for other types",
            all(a["id"] != activity_id for a in excluded_feed),
        )

        listed = all_activities()
        check(
            "created hangout appears in the full list",
            any(a["id"] == activity_id for a in listed),
        )

        listed_typed = all_activities(activity_type="Coffee")
        check(
            "full list type filter includes the hangout",
            any(a["id"] == activity_id for a in listed_typed),
        )

        listed_excluded = all_activities(activity_type="Gaming")
        check(
            "full list type filter excludes other types",
            all(a["id"] != activity_id for a in listed_excluded),
        )
    finally:
        cleanup()

    print(f"\n{len(PASSED)} passed, {len(FAILED)} failed\n")

    if FAILED:
        sys.exit(1)


if __name__ == "__main__":
    main()
