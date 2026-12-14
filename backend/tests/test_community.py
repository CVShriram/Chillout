"""End-to-end tests for the activity community features.

Covers group chat, polls, the shared album and the checklist, plus the
"planless" hangout flow. Runs the real FastAPI app against the configured
development database using Starlette's TestClient.

Usage (from the repository root):

    backend\\venv\\Scripts\\python.exe backend\\tests\\test_community.py
"""

import os
import shutil
import sys
import time

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

from fastapi.testclient import TestClient  # noqa: E402

from backend.app.main import app  # noqa: E402
from backend.app.database import get_db_connection  # noqa: E402
from backend.app.storage import MEDIA_ROOT  # noqa: E402


client = TestClient(app)

RUN_ID = str(int(time.time()))
HOST_EMAIL = f"community_host_{RUN_ID}@example.com"
GUEST_EMAIL = f"community_guest_{RUN_ID}@example.com"
OUTSIDER_EMAIL = f"community_outsider_{RUN_ID}@example.com"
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


def create_planless_activity(token):
    response = client.post(
        "/activities/",
        headers=auth_headers(token),
        json={
            "title": f"Planless Hangout {RUN_ID}",
            "location_name": "Some Cafe",
        },
    )
    assert response.status_code == 200, response.text
    return response.json()["activity"]


def cleanup(activity_ids):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()
        cursor.execute(
            "DELETE FROM users WHERE email IN (%s, %s, %s)",
            (HOST_EMAIL, GUEST_EMAIL, OUTSIDER_EMAIL),
        )
        connection.commit()
        cursor.close()
    finally:
        connection.close()

    for activity_id in activity_ids:
        shutil.rmtree(MEDIA_ROOT / str(activity_id), ignore_errors=True)


def main():
    print("\n=== Activity community feature tests ===\n")

    activity_ids = []

    try:
        health = client.get("/health")
        check("health endpoint ok", health.status_code == 200)

        host_id = register("Community Host", HOST_EMAIL)
        guest_id = register("Community Guest", GUEST_EMAIL)
        outsider_id = register("Community Outsider", OUTSIDER_EMAIL)
        check(
            "registered three users",
            host_id > 0 and guest_id > 0 and outsider_id > 0,
        )

        host_token = login(HOST_EMAIL)
        guest_token = login(GUEST_EMAIL)
        outsider_token = login(OUTSIDER_EMAIL)

        # ---- Planless hangout --------------------------------------------------

        activity = create_planless_activity(host_token)
        activity_id = activity["id"]
        activity_ids.append(activity_id)

        check("planless activity created", activity_id > 0, str(activity))
        check(
            "planless activity flagged as planning",
            activity.get("is_planning") is True,
            str(activity),
        )
        check(
            "planless activity defaults type to Hangout",
            activity.get("activity_type") == "Hangout",
            str(activity),
        )

        detail = client.get(f"/activities/{activity_id}")
        check(
            "detail is planning + has creator name",
            detail.status_code == 200
            and detail.json().get("is_planning") is True
            and detail.json().get("creator_name") == "Community Host",
            detail.text,
        )

        # ---- Membership gating -------------------------------------------------

        members_out = client.get(
            f"/activities/{activity_id}/members",
            headers=auth_headers(outsider_token),
        )
        check(
            "outsider cannot read members",
            members_out.status_code == 403,
            members_out.text,
        )

        # Guest asks to join and host accepts.
        interest = client.post(
            f"/activities/{activity_id}/interest",
            headers=auth_headers(guest_token),
        )
        check("guest can express interest", interest.status_code == 200, interest.text)

        accept = client.post(
            f"/activities/{activity_id}/interests/{guest_id}/accept",
            headers=auth_headers(host_token),
        )
        check("host can accept guest", accept.status_code == 200, accept.text)

        members = client.get(
            f"/activities/{activity_id}/members",
            headers=auth_headers(host_token),
        )
        check("host can read members", members.status_code == 200, members.text)
        people = members.json().get("members", []) if members.status_code == 200 else []
        check("two members listed", len(people) == 2, str(people))
        check(
            "creator flagged in member list",
            any(p["id"] == host_id and p["is_creator"] for p in people),
            str(people),
        )
        check(
            "host sees is_creator true",
            members.json().get("is_creator") is True,
            members.text,
        )

        # ---- Chat --------------------------------------------------------------

        msg = client.post(
            f"/activities/{activity_id}/messages",
            headers=auth_headers(host_token),
            json={"body": "Hey! What should we do?"},
        )
        check("member can post a message", msg.status_code == 200, msg.text)

        guest_msg = client.post(
            f"/activities/{activity_id}/messages",
            headers=auth_headers(guest_token),
            json={"body": "Let's grab coffee"},
        )
        check("other member can post a message", guest_msg.status_code == 200, guest_msg.text)

        outsider_msg = client.post(
            f"/activities/{activity_id}/messages",
            headers=auth_headers(outsider_token),
            json={"body": "I'm not a member"},
        )
        check(
            "non-member cannot post",
            outsider_msg.status_code == 403,
            outsider_msg.text,
        )

        messages = client.get(
            f"/activities/{activity_id}/messages",
            headers=auth_headers(guest_token),
        )
        body = messages.json() if messages.status_code == 200 else []
        check("messages list returns both", len(body) == 2, str(body))
        check(
            "messages carry author name",
            body and body[0].get("user_name") == "Community Host",
            str(body),
        )

        # ---- Polls -------------------------------------------------------------

        poll_msg = client.post(
            f"/activities/{activity_id}/polls",
            headers=auth_headers(host_token),
            json={"question": "Where should we eat?", "options": ["Pizza", "Sushi", "Biryani"]},
        )
        check("member can create a poll", poll_msg.status_code == 200, poll_msg.text)

        poll = poll_msg.json().get("poll") if poll_msg.status_code == 200 else None
        check("poll has three options", poll and len(poll["options"]) == 3, str(poll))

        option_ids = [o["id"] for o in poll["options"]] if poll else []
        poll_id = poll["id"] if poll else 0

        vote = client.post(
            f"/activities/{activity_id}/polls/{poll_id}/vote",
            headers=auth_headers(guest_token),
            json={"option_id": option_ids[0]},
        )
        check("member can vote", vote.status_code == 200, vote.text)
        voted = vote.json() if vote.status_code == 200 else {}
        first_option = next(
            (o for o in voted.get("options", []) if o["id"] == option_ids[0]),
            None,
        )
        check(
            "vote counted for the option",
            first_option is not None and first_option["votes"] == 1 and first_option["voted_by_me"],
            str(voted),
        )

        # Switch vote (single choice).
        switch = client.post(
            f"/activities/{activity_id}/polls/{poll_id}/vote",
            headers=auth_headers(guest_token),
            json={"option_id": option_ids[1]},
        )
        switched = switch.json() if switch.status_code == 200 else {}
        counts = {o["id"]: o["votes"] for o in switched.get("options", [])}
        check(
            "switching vote moves the single choice",
            counts.get(option_ids[0]) == 0 and counts.get(option_ids[1]) == 1,
            str(switched),
        )

        # Tap again to remove.
        unvote = client.post(
            f"/activities/{activity_id}/polls/{poll_id}/vote",
            headers=auth_headers(guest_token),
            json={"option_id": option_ids[1]},
        )
        unvoted = unvote.json() if unvote.status_code == 200 else {}
        counts = {o["id"]: o["votes"] for o in unvoted.get("options", [])}
        check(
            "tapping the current choice removes the vote",
            counts.get(option_ids[1]) == 0,
            str(unvoted),
        )

        # Poll shows up embedded in the message stream.
        messages2 = client.get(
            f"/activities/{activity_id}/messages",
            headers=auth_headers(host_token),
        )
        poll_entries = [
            m for m in (messages2.json() if messages2.status_code == 200 else [])
            if m.get("kind") == "poll"
        ]
        check(
            "poll message embedded with poll data",
            poll_entries and poll_entries[0]["poll"] is not None,
            str(poll_entries),
        )

        # ---- Checklist ---------------------------------------------------------

        item = client.post(
            f"/activities/{activity_id}/checklist",
            headers=auth_headers(guest_token),
            json={"text": "Book movie tickets"},
        )
        check("member can add checklist item", item.status_code == 200, item.text)
        item_id = item.json()["id"] if item.status_code == 200 else 0

        host_item = client.post(
            f"/activities/{activity_id}/checklist",
            headers=auth_headers(host_token),
            json={"text": "Turf cost is 800/hr"},
        )
        host_item_id = host_item.json()["id"] if host_item.status_code == 200 else 0

        toggled = client.patch(
            f"/activities/{activity_id}/checklist/{item_id}",
            headers=auth_headers(guest_token),
            json={"done": True},
        )
        check(
            "member can toggle checklist item",
            toggled.status_code == 200 and toggled.json()["done"] is True,
            toggled.text,
        )

        checklist = client.get(
            f"/activities/{activity_id}/checklist",
            headers=auth_headers(host_token),
        )
        items = checklist.json() if checklist.status_code == 200 else []
        check("checklist lists both items", len(items) == 2, str(items))

        blocked_delete = client.delete(
            f"/activities/{activity_id}/checklist/{host_item_id}",
            headers=auth_headers(guest_token),
        )
        check(
            "non-author non-host cannot delete item",
            blocked_delete.status_code == 403,
            blocked_delete.text,
        )

        host_delete = client.delete(
            f"/activities/{activity_id}/checklist/{item_id}",
            headers=auth_headers(host_token),
        )
        check("host can delete another's item", host_delete.status_code == 200, host_delete.text)

        # ---- Shared album ------------------------------------------------------

        fake_jpeg = b"\xff\xd8\xff\xe0" + b"0" * 256

        upload = client.post(
            f"/activities/{activity_id}/media",
            headers=auth_headers(guest_token),
            files={"file": ("photo.jpg", fake_jpeg, "image/jpeg")},
            data={"media_type": "photo", "caption": "first pic"},
        )
        check("member can upload media", upload.status_code == 200, upload.text)
        upload_body = upload.json() if upload.status_code == 200 else {}

        check(
            "upload returns a /media url",
            isinstance(upload_body.get("url"), str)
            and upload_body["url"].startswith(f"/media/{activity_id}/"),
            str(upload_body),
        )

        served = client.get(upload_body.get("url", "/media/missing"))
        check("uploaded media is served", served.status_code == 200, served.status_code)

        outsider_upload = client.post(
            f"/activities/{activity_id}/media",
            headers=auth_headers(outsider_token),
            files={"file": ("x.jpg", fake_jpeg, "image/jpeg")},
            data={"media_type": "photo"},
        )
        check(
            "non-member cannot upload",
            outsider_upload.status_code == 403,
            outsider_upload.text,
        )

        bad_type = client.post(
            f"/activities/{activity_id}/media",
            headers=auth_headers(host_token),
            files={"file": ("clip.mp4", b"123", "video/mp4")},
            data={"media_type": "photo"},
        )
        check(
            "mismatched media type rejected",
            bad_type.status_code == 400,
            bad_type.text,
        )

        media_list = client.get(
            f"/activities/{activity_id}/media",
            headers=auth_headers(host_token),
        )
        check("member can list album", media_list.status_code == 200, media_list.text)
        album = media_list.json() if media_list.status_code == 200 else []
        check("album has one item", len(album) == 1, str(album))
        check(
            "album item not flagged mine for other user",
            album and album[0].get("is_mine") is False,
            str(album),
        )

        media_id = upload_body.get("id")

        delete_media = client.delete(
            f"/activities/{activity_id}/media/{media_id}",
            headers=auth_headers(guest_token),
        )
        check("uploader can delete their media", delete_media.status_code == 200, delete_media.text)

    finally:
        cleanup(activity_ids)

    print(f"\n{len(PASSED)} passed, {len(FAILED)} failed\n")

    if FAILED:
        print("FAILURES:")
        for name in FAILED:
            print(f"  - {name}")
        sys.exit(1)


if __name__ == "__main__":
    main()
