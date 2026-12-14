"""End-to-end tests for free-form (custom) hangout types.

People are not limited to the suggested categories (Coffee, Football, ...).
`activity_type` is free text, so this verifies arbitrary values round-trip and
stay filterable from the discovery feeds.

Usage (from the repository root):

    backend\\venv\\Scripts\\python.exe backend\\tests\\test_custom_activity_type.py
"""

import os
import sys
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

from fastapi.testclient import TestClient  # noqa: E402

from backend.app.main import app  # noqa: E402
from backend.app.database import get_db_connection  # noqa: E402


client = TestClient(app)

RUN_ID = str(int(time.time()))
EMAIL = f"custom_type_{RUN_ID}@example.com"
PASSWORD = "testpass123"

HOME_LAT = 13.0827
HOME_LON = 80.2707

CUSTOM_TYPE = f"Pottery & Chai {RUN_ID}"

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


def create_activity(token, title, activity_type):
    response = client.post(
        "/activities/",
        headers=auth_headers(token),
        json={
            "title": title,
            "description": "custom type test",
            "activity_type": activity_type,
            "location_name": "Some Place",
            "start_time": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
            "max_members": 5,
        },
    )
    return response


def nearby(activity_type=None):
    path = (
        f"/activities/nearby?latitude={HOME_LAT}"
        f"&longitude={HOME_LON}&radius_km=10"
    )
    if activity_type:
        path += "&activity_type=" + quote(activity_type, safe=",")
    response = client.get(path)
    assert response.status_code == 200, response.text
    return response.json()


def all_activities(activity_type=None):
    path = "/activities/"
    if activity_type:
        path += "?activity_type=" + quote(activity_type, safe=",")
    response = client.get(path)
    assert response.status_code == 200, response.text
    return response.json()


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
    print("\n=== Custom activity type tests ===\n")

    try:
        user_id = register("Custom Type Creator", EMAIL)
        check("registered user", user_id > 0)

        token = login(EMAIL)

        response = create_activity(token, f"Pottery night {RUN_ID}", CUSTOM_TYPE)
        check("custom type is accepted", response.status_code == 200, response.text)

        activity = response.json()["activity"]
        activity_id = activity["id"]
        check(
            "custom type is stored verbatim",
            activity["activity_type"] == CUSTOM_TYPE,
            f"activity_type={activity['activity_type']!r}",
        )

        feed = nearby()
        match = next((a for a in feed if a["id"] == activity_id), None)
        check("custom hangout appears in nearby feed", match is not None)
        if match is not None:
            check(
                "nearby feed keeps the custom type",
                match["activity_type"] == CUSTOM_TYPE,
                f"activity_type={match['activity_type']!r}",
            )

        check(
            "nearby filter matches the custom type exactly",
            any(a["id"] == activity_id for a in nearby(activity_type=CUSTOM_TYPE)),
        )
        check(
            "nearby filter is case-insensitive for custom types",
            any(a["id"] == activity_id for a in nearby(activity_type=CUSTOM_TYPE.lower())),
        )
        check(
            "nearby filter excludes other types",
            all(a["id"] != activity_id for a in nearby(activity_type="Coffee")),
        )
        check(
            "nearby filter supports a comma-separated multi-select",
            any(
                a["id"] == activity_id
                for a in nearby(activity_type="Coffee," + CUSTOM_TYPE)
            ),
        )

        check(
            "full list includes the custom hangout",
            any(a["id"] == activity_id for a in all_activities()),
        )
        check(
            "full list filter matches the custom type",
            any(
                a["id"] == activity_id
                for a in all_activities(activity_type=CUSTOM_TYPE)
            ),
        )
        check(
            "full list filter excludes other types",
            all(a["id"] != activity_id for a in all_activities(activity_type="Gaming")),
        )

        blank = create_activity(token, f"Blank type {RUN_ID}", "   ")
        check("whitespace-only type is accepted", blank.status_code == 200, blank.text)
        if blank.status_code == 200:
            check(
                "whitespace-only type falls back to Hangout",
                blank.json()["activity"]["activity_type"] == "Hangout",
                f"activity_type={blank.json()['activity']['activity_type']!r}",
            )

        comma = create_activity(token, f"Comma type {RUN_ID}", "Board games, snacks")
        check("comma-containing type is accepted", comma.status_code == 200, comma.text)
        if comma.status_code == 200:
            comma_type = comma.json()["activity"]["activity_type"]
            check(
                "commas are removed so multi-select filters keep working",
                comma_type == "Board games snacks",
                f"activity_type={comma_type!r}",
            )
            check(
                "normalised custom type is filterable",
                any(a["id"] == comma.json()["activity"]["id"] for a in nearby(activity_type=comma_type)),
            )

        too_long = create_activity(token, f"Long type {RUN_ID}", "x" * 101)
        check(
            "types longer than 100 characters are rejected",
            too_long.status_code == 422,
            f"status={too_long.status_code}",
        )
    finally:
        cleanup()

    print(f"\n{len(PASSED)} passed, {len(FAILED)} failed\n")

    if FAILED:
        sys.exit(1)


if __name__ == "__main__":
    main()
