"""End-to-end tests for communities.

Covers creation, public reads, joining, posting permissions, update and event
posts (with image upload), the linked hangout for events, event registration,
admin promotion/demotion, post deletion, and leaving.

Usage (from the repository root):

    backend\\venv\\Scripts\\python.exe backend\\tests\\test_communities.py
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
ADMIN_EMAIL = f"cm_admin_{RUN_ID}@example.com"
MEMBER_EMAIL = f"cm_member_{RUN_ID}@example.com"
OUTSIDER_EMAIL = f"cm_outsider_{RUN_ID}@example.com"
PASSWORD = "testpass123"

COMMUNITY_NAME = f"Communities test {RUN_ID}"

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


def cleanup():
    connection = get_db_connection()

    try:
        cursor = connection.cursor()
        cursor.execute(
            "DELETE FROM communities WHERE name = %s",
            (COMMUNITY_NAME,),
        )
        cursor.execute(
            "DELETE FROM users WHERE email IN (%s, %s, %s)",
            (ADMIN_EMAIL, MEMBER_EMAIL, OUTSIDER_EMAIL),
        )
        connection.commit()
        cursor.close()
    finally:
        connection.close()


def main():
    print("\n=== Communities tests ===\n")

    try:
        admin_id = register("Admin", ADMIN_EMAIL)
        member_id = register("Member", MEMBER_EMAIL)
        outsider_id = register("Outsider", OUTSIDER_EMAIL)

        admin_token = login(ADMIN_EMAIL)
        member_token = login(MEMBER_EMAIL)
        outsider_token = login(OUTSIDER_EMAIL)

        check(
            "registered three users",
            admin_id > 0 and member_id > 0 and outsider_id > 0,
        )

        # --- Create ------------------------------------------------------
        response = client.post(
            "/communities",
            headers=auth_headers(admin_token),
            json={
                "name": COMMUNITY_NAME,
                "description": "Chennai runners",
                "city": "Chennai",
            },
        )
        check("admin creates a community", response.status_code == 200,
              response.text)
        community = response.json()["community"]
        community_id = community["id"]
        check("creator is admin", community["is_admin"] is True)
        check("creator is a member", community["is_member"] is True)
        check("member count starts at one", community["member_count"] == 1)

        # --- Public read -------------------------------------------------
        response = client.get(f"/communities/{community_id}")
        check("anyone can read a public community", response.status_code == 200)
        check("anonymous viewer is not a member",
              response.json()["is_member"] is False)

        response = client.get("/communities", params={"q": COMMUNITY_NAME})
        check("community is discoverable by name",
              any(c["id"] == community_id for c in response.json()))

        response = client.get("/communities",
                              headers=auth_headers(member_token),
                              params={"mine": "true"})
        check("non-member's 'mine' list excludes it",
              all(c["id"] != community_id for c in response.json()))

        # --- Join --------------------------------------------------------
        response = client.post(
            f"/communities/{community_id}/join",
            headers=auth_headers(member_token),
        )
        check("a user joins the community", response.status_code == 200)
        check("join reports two members", response.json()["member_count"] == 2)

        response = client.post(
            f"/communities/{community_id}/join",
            headers=auth_headers(member_token),
        )
        check("re-joining is rejected", response.status_code == 400)

        response = client.get(
            f"/communities/{community_id}",
            headers=auth_headers(member_token),
        )
        check("member sees is_member", response.json()["is_member"] is True)
        check("plain member is not admin", response.json()["is_admin"] is False)

        response = client.get("/communities",
                              headers=auth_headers(member_token),
                              params={"mine": "true"})
        check("member's 'mine' list includes it",
              any(c["id"] == community_id for c in response.json()))

        # --- Posting permissions ----------------------------------------
        response = client.post(
            f"/communities/{community_id}/posts",
            headers=auth_headers(outsider_token),
            data={"kind": "update", "body": "hi"},
        )
        check("outsiders cannot post", response.status_code == 403)

        response = client.post(
            f"/communities/{community_id}/posts",
            headers=auth_headers(member_token),
            data={"kind": "update", "body": "hi"},
        )
        check("plain members cannot post", response.status_code == 403)

        # --- Update post --------------------------------------------------
        response = client.post(
            f"/communities/{community_id}/posts",
            headers=auth_headers(admin_token),
            data={"kind": "update", "body": "First update"},
        )
        check("admin posts an update", response.status_code == 200,
              response.text)
        update_post = response.json()["post"]
        check("update has no linked hangout", update_post["activity_id"] is None)

        response = client.get(f"/communities/{community_id}/feed")
        check("feed is public", response.status_code == 200)
        check("feed contains the update",
              any(p["id"] == update_post["id"] for p in response.json()))

        # --- Event post (multipart image) -------------------------------
        response = client.post(
            f"/communities/{community_id}/posts",
            headers=auth_headers(admin_token),
            data={
                "kind": "event",
                "title": "Beach 5k",
                "body": "5k along the beach",
                "start_time": "2030-01-01T06:30:00",
                "location_name": "Marina Beach",
                "latitude": 13.05,
                "longitude": 80.28,
                "capacity": 10,
                "external_url": "https://example.com/rsvp",
            },
            files=[
                ("files", ("poster.jpg", b"\xff\xd8\xff\xe0" + b"0" * 64,
                           "image/jpeg")),
            ],
        )
        check("admin posts an event", response.status_code == 200,
              response.text)
        event = response.json()["post"]
        check("event is linked to a hangout", event["activity_id"] is not None)
        check("event poster image stored", len(event["images"]) == 1)
        check("admin is auto-registered", event["is_registered"] is True)
        check("going count starts at one", event["going_count"] == 1)

        linked_id = event["activity_id"]
        response = client.get(f"/activities/{linked_id}",
                              headers=auth_headers(admin_token))
        check("linked hangout exists", response.status_code == 200)

        # --- Event registration -----------------------------------------
        response = client.post(
            f"/communities/{community_id}/posts/{event['id']}/register",
            headers=auth_headers(member_token),
        )
        check("member registers for the event", response.status_code == 200)
        check("going count is two", response.json()["going_count"] == 2)

        response = client.get(
            f"/communities/{community_id}/feed",
            headers=auth_headers(member_token),
        )
        member_event = next(p for p in response.json() if p["id"] == event["id"])
        check("member sees is_registered", member_event["is_registered"] is True)

        response = client.post(
            f"/communities/{community_id}/posts/{event['id']}/register",
            headers=auth_headers(member_token),
        )
        check("registering twice is harmless", response.status_code == 200)

        response = client.delete(
            f"/communities/{community_id}/posts/{event['id']}/register",
            headers=auth_headers(member_token),
        )
        check("member cancels registration", response.status_code == 200)
        check("going count returns to one", response.json()["going_count"] == 1)

        # --- Admin management -------------------------------------------
        response = client.post(
            f"/communities/{community_id}/admins/{member_id}",
            headers=auth_headers(member_token),
        )
        check("non-admin cannot promote", response.status_code == 403)

        response = client.post(
            f"/communities/{community_id}/admins/{member_id}",
            headers=auth_headers(admin_token),
        )
        check("admin promotes a member", response.status_code == 200)

        response = client.get(
            f"/communities/{community_id}/members",
            headers=auth_headers(member_token),
        )
        check("promoted member sees is_admin",
              response.json()["is_admin"] is True)

        response = client.delete(
            f"/communities/{community_id}/admins/{admin_id}",
            headers=auth_headers(admin_token),
        )
        check("owner cannot be demoted", response.status_code == 400)

        response = client.delete(
            f"/communities/{community_id}/admins/{member_id}",
            headers=auth_headers(admin_token),
        )
        check("admin demotes a member", response.status_code == 200)

        # --- Deleting posts ---------------------------------------------
        response = client.delete(
            f"/communities/{community_id}/posts/{event['id']}",
            headers=auth_headers(member_token),
        )
        check("plain member cannot delete an event", response.status_code == 403)

        response = client.delete(
            f"/communities/{community_id}/posts/{event['id']}",
            headers=auth_headers(admin_token),
        )
        check("admin deletes the event", response.status_code == 200)

        response = client.get(f"/activities/{linked_id}",
                              headers=auth_headers(admin_token))
        check("linked hangout removed with event", response.status_code == 404)

        # --- Leave -------------------------------------------------------
        response = client.delete(
            f"/communities/{community_id}/leave",
            headers=auth_headers(admin_token),
        )
        check("owner cannot leave", response.status_code == 400)

        response = client.delete(
            f"/communities/{community_id}/leave",
            headers=auth_headers(member_token),
        )
        check("member leaves the community", response.status_code == 200)

        response = client.get(
            f"/communities/{community_id}",
            headers=auth_headers(member_token),
        )
        check("former member is no longer a member",
              response.json()["is_member"] is False)

        # --- Members listing --------------------------------------------
        response = client.get(f"/communities/{community_id}/members")
        listing = response.json()
        check("members list has one remaining", listing["member_count"] == 1)
        check("remaining member is the owner",
              listing["members"][0]["is_creator"] is True)

    finally:
        cleanup()

    print(f"\n{len(PASSED)} passed, {len(FAILED)} failed\n")

    if FAILED:
        sys.exit(1)


if __name__ == "__main__":
    main()
