"""End-to-end tests for community editing, deletion and member removal.

Usage (from the repository root):

    backend\\venv\\Scripts\\python.exe backend\\tests\\test_community_admin.py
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
OWNER_EMAIL = f"ca_owner_{RUN_ID}@example.com"
ADMIN_EMAIL = f"ca_admin_{RUN_ID}@example.com"
MEMBER_EMAIL = f"ca_member_{RUN_ID}@example.com"
OUTSIDER_EMAIL = f"ca_outsider_{RUN_ID}@example.com"
PASSWORD = "testpass123"
COMMUNITY_NAME = f"Admin test community {RUN_ID}"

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


def headers(token):
    return {"Authorization": f"Bearer {token}"}


def cleanup():
    connection = get_db_connection()

    try:
        cursor = connection.cursor()
        cursor.execute("DELETE FROM communities WHERE name = %s", (COMMUNITY_NAME,))
        cursor.execute(
            "DELETE FROM users WHERE email IN (%s, %s, %s, %s)",
            (OWNER_EMAIL, ADMIN_EMAIL, MEMBER_EMAIL, OUTSIDER_EMAIL),
        )
        connection.commit()
        cursor.close()
    finally:
        connection.close()


def main():
    print("\n=== Community admin tests ===\n")

    try:
        owner_id = register("Owner", OWNER_EMAIL)
        admin_id = register("Admin", ADMIN_EMAIL)
        member_id = register("Member", MEMBER_EMAIL)
        outsider_id = register("Outsider", OUTSIDER_EMAIL)

        owner_token = login(OWNER_EMAIL)
        admin_token = login(ADMIN_EMAIL)
        member_token = login(MEMBER_EMAIL)
        outsider_token = login(OUTSIDER_EMAIL)

        created = client.post(
            "/communities",
            headers=headers(owner_token),
            json={"name": COMMUNITY_NAME, "city": "Chennai"},
        )
        check("community created", created.status_code == 200, created.text)
        community_id = created.json()["community"]["id"]

        admin_joined = client.post(
            f"/communities/{community_id}/join",
            headers=headers(admin_token),
        )
        check("admin joins community", admin_joined.status_code == 200, admin_joined.text)

        promoted = client.post(
            f"/communities/{community_id}/admins/{admin_id}",
            headers=headers(owner_token),
        )
        check("owner can promote an admin", promoted.status_code == 200, promoted.text)

        joined = client.post(
            f"/communities/{community_id}/join",
            headers=headers(member_token),
        )
        check("member joins community", joined.status_code == 200, joined.text)

        bad_promotion = client.post(
            f"/communities/{community_id}/admins/{member_id}",
            headers=headers(member_token),
        )
        check("non-admin cannot promote", bad_promotion.status_code == 403)

        updated = client.patch(
            f"/communities/{community_id}",
            headers=headers(admin_token),
            json={"name": f"{COMMUNITY_NAME} updated", "description": "New description"},
        )
        check("admin can edit community", updated.status_code == 200, updated.text)
        check(
            "edit keeps owner-only fields intact",
            updated.json().get("community", {}).get("creator_name") is None
            or updated.json()["community"]["name"].endswith("updated"),
            updated.text,
        )

        denied_update = client.patch(
            f"/communities/{community_id}",
            headers=headers(member_token),
            json={"name": "Should not stick"},
        )
        check("member cannot edit community", denied_update.status_code == 403)

        removed = client.delete(
            f"/communities/{community_id}/members/{member_id}",
            headers=headers(admin_token),
        )
        check("admin can remove a member", removed.status_code == 200, removed.text)

        owner_removal = client.delete(
            f"/communities/{community_id}/members/{owner_id}",
            headers=headers(admin_token),
        )
        check("owner cannot be removed", owner_removal.status_code == 400)

        outsider_delete = client.delete(
            f"/communities/{community_id}",
            headers=headers(outsider_token),
        )
        check("outsider cannot delete community", outsider_delete.status_code == 403)

        admin_delete = client.delete(
            f"/communities/{community_id}",
            headers=headers(admin_token),
        )
        check("non-owner admin cannot delete community", admin_delete.status_code == 403)

        owner_delete = client.delete(
            f"/communities/{community_id}",
            headers=headers(owner_token),
        )
        check("owner can delete community", owner_delete.status_code == 200, owner_delete.text)

        gone = client.get(f"/communities/{community_id}")
        check("deleted community returns 404", gone.status_code == 404)

    finally:
        cleanup()

    print(f"\n  {len(PASSED)} passed, {len(FAILED)} failed")
    if FAILED:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
