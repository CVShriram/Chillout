"""End-to-end tests for reports, 18+ gate, and moderation thresholds.

Usage:
    backend\\venv\\Scripts\\python.exe backend\\tests\\test_reports.py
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
PASSWORD = "safetytest123"
DOB = "1990-01-01"
USERS = {
    "creator": f"safe_c_{RUN_ID}@example.com",
    "target": f"safe_t_{RUN_ID}@example.com",
    "r2": f"safe_r2_{RUN_ID}@example.com",
    "r3": f"safe_r3_{RUN_ID}@example.com",
    "r4": f"safe_r4_{RUN_ID}@example.com",
    "r5": f"safe_r5_{RUN_ID}@example.com",
    "outsider": f"safe_o_{RUN_ID}@example.com",
}

PASSED = []
FAILED = []


def check(name, condition, detail=""):
    if condition:
        PASSED.append(name)
        print(f"  PASS  {name}")
    else:
        FAILED.append(name)
        print(f"  FAIL  {name}  {detail}")


def auth_headers(token):
    return {"Authorization": f"Bearer {token}"}


def register_and_verify(email):
    r = client.post("/auth/register", json={
        "name": "Safety User", "email": email, "password": PASSWORD,
        "date_of_birth": DOB, "terms_accepted": True,
    })
    assert r.status_code == 200, r.text
    code = r.json().get("dev_code")
    assert code, r.text
    v = client.post("/auth/verify-otp", json={
        "email": email, "code": code, "date_of_birth": DOB, "terms_accepted": True,
    })
    assert v.status_code == 200, v.text
    return v.json()["access_token"], v.json()["user"]["id"]


def cleanup():
    connection = get_db_connection()
    try:
        cursor = connection.cursor()
        for email in USERS.values():
            cursor.execute("DELETE FROM users WHERE lower(email)=lower(%s)", (email,))
        connection.commit()
        cursor.close()
    finally:
        connection.close()


def main():
    os.environ["ALLOWED_EMAIL_DOMAINS"] = "example.com"
    print("\n=== Safety / reports tests ===\n")
    tokens = {}
    ids = {}
    try:
        for key, email in USERS.items():
            tokens[key], ids[key] = register_and_verify(email)
        check("registered and verified users", len(ids) == len(USERS))

        reasons = client.get("/reports/reasons")
        check("report reasons available", reasons.status_code == 200 and len(reasons.json()) >= 7, reasons.text)

        underage = client.post("/auth/register", json={
            "name": "Teen", "email": f"teen_{RUN_ID}@example.com", "password": PASSWORD,
            "date_of_birth": "2012-01-01", "terms_accepted": True,
        })
        check("underage blocked", underage.status_code == 403, underage.text)

        bad_domain = client.post("/auth/request-otp", json={
            "email": f"fake_{RUN_ID}@gmail.com", "date_of_birth": DOB, "terms_accepted": True,
        })
        check("unreal email domain blocked", bad_domain.status_code == 400, bad_domain.text)

        # Shared hangout is required before a report is accepted.
        no_share = client.post("/reports/", headers=auth_headers(tokens["outsider"]), json={
            "reported_user_id": ids["target"], "reason": "unsafe",
        })
        check("report requires shared hangout", no_share.status_code == 403, no_share.text)

        activity = client.post("/activities/", headers=auth_headers(tokens["creator"]), json={
            "title": f"Safety hangout {RUN_ID}",
            "activity_type": "Coffee",
            "location_name": "Central Park Cafe",
            "description": "Public venue only",
            "max_members": 10,
        })
        check("public hangout created", activity.status_code == 200, activity.text)
        activity_id = activity.json()["activity"]["id"]

        for key in ("target", "r2", "r3", "r4", "r5"):
            interest = client.post(
                f"/activities/{activity_id}/interest",
                headers=auth_headers(tokens[key]),
            )
            assert interest.status_code == 200, interest.text
            accepted = client.post(
                f"/activities/{activity_id}/interests/{ids[key]}/accept",
                headers=auth_headers(tokens["creator"]),
            )
            assert accepted.status_code == 200, accepted.text

        private_create = client.post("/activities/", headers=auth_headers(tokens["creator"]), json={
            "title": "Private place", "activity_type": "Coffee",
            "location_name": "Friend's House",
        })
        check("private-premises create blocked", private_create.status_code == 400, private_create.text)

        private_update = client.patch(
            f"/activities/{activity_id}/location",
            headers=auth_headers(tokens["creator"]),
            json={"latitude": 12.97, "longitude": 80.23, "location_name": "My Apartment"},
        )
        check("private-premises location update blocked", private_update.status_code == 400, private_update.text)

        reporters = ("creator", "r2", "r3", "r4", "r5")
        for i, key in enumerate(reporters):
            r = client.post("/reports/", headers=auth_headers(tokens[key]), json={
                "reported_user_id": ids["target"],
                "reason": "unsafe",
                "details": f"Report {i + 1}",
                "activity_id": activity_id,
            })
            if i == 0:
                check("first report accepted", r.status_code == 200, r.text)
                check("report count is one", r.json().get("report_count") == 1, r.text)
            if i == 2:
                check("third report suspends", r.json().get("account_status") == "suspended", r.text)
            if i == 4:
                check("fifth report bans", r.json().get("account_status") == "banned", r.text)

        duplicate = client.post("/reports/", headers=auth_headers(tokens["creator"]), json={
            "reported_user_id": ids["target"], "reason": "spam", "activity_id": activity_id,
        })
        check("duplicate same-hangout report blocked", duplicate.status_code == 400, duplicate.text)

        mine = client.get("/reports/mine", headers=auth_headers(tokens["target"]))
        check("banned user can still read own reports", mine.status_code == 200, mine.text)
        check("own report count visible", mine.json().get("report_count") == 5, mine.text)
        check("suspension reason visible", bool(mine.json().get("suspension_reason")), mine.text)

        me = client.get("/auth/me", headers=auth_headers(tokens["target"]))
        check("banned session still restores profile", me.status_code == 200, me.text)
        check("banned status visible in profile", me.json().get("account_status") == "banned", me.text)

        blocked = client.post("/activities/", headers=auth_headers(tokens["target"]), json={
            "title": "Banned hangout", "activity_type": "Coffee",
        })
        check("banned account cannot create hangouts", blocked.status_code == 403, blocked.text)

        self_report = client.post("/reports/", headers=auth_headers(tokens["creator"]), json={
            "reported_user_id": ids["creator"], "reason": "spam", "activity_id": activity_id,
        })
        check("self report blocked", self_report.status_code == 400, self_report.text)

        bad_reason = client.post("/reports/", headers=auth_headers(tokens["creator"]), json={
            "reported_user_id": ids["target"], "reason": "not_a_reason", "activity_id": activity_id,
        })
        check("invalid reason blocked", bad_reason.status_code == 400, bad_reason.text)

        outsider_view = client.get(f"/reports/user/{ids['target']}", headers=auth_headers(tokens["outsider"]))
        check("reports hidden from outsiders", outsider_view.status_code == 403, outsider_view.text)

        reporter_view = client.get(f"/reports/user/{ids['target']}", headers=auth_headers(tokens["creator"]))
        check("shared-hangout member sees report summary", reporter_view.status_code == 200, reporter_view.text)
        check("summary includes report count", reporter_view.json().get("report_count") == 5, reporter_view.text)

    finally:
        cleanup()
    print(f"\n=== {len(PASSED)} passed, {len(FAILED)} failed ===\n")
    if FAILED:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
