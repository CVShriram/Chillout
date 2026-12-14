from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel, Field
from psycopg2.errors import UniqueViolation
from typing import Optional

from backend.app.database import get_db_connection
from backend.app.routes.auth import get_current_user, get_current_user_unblocked

router = APIRouter(prefix="/reports", tags=["Reports"])

REPORT_REASONS = {
    "harassment": "Harassment or bullying",
    "spam": "Spam or scam",
    "inappropriate": "Inappropriate or sexual content",
    "unsafe": "Unsafe behaviour / made me feel unsafe",
    "fake_profile": "Fake profile or impersonation",
    "underage": "Appears to be under 18",
    "threats": "Threats or violence",
    "other": "Other",
}

SUSPEND_AT = 3
BAN_AT = 5


class ReportCreate(BaseModel):
    reported_user_id: int
    reason: str = Field(min_length=1, max_length=60)
    details: Optional[str] = Field(default=None, max_length=1000)
    activity_id: Optional[int] = None


def _status_for_count(count: int) -> Optional[str]:
    if count >= BAN_AT:
        return "banned"
    if count >= SUSPEND_AT:
        return "suspended"
    return None


def _require_shared_hangout(cursor, reporter_id: int, target_id: int, activity_id: Optional[int]) -> None:
    """Only allow reports between people who actually shared a hangout."""
    if activity_id is not None:
        cursor.execute(
            "SELECT 1 FROM activity_members WHERE activity_id=%s AND user_id=%s",
            (activity_id, reporter_id),
        )
        if not cursor.fetchone():
            raise HTTPException(status_code=403, detail="You can only attach reports to hangouts you joined.")
        cursor.execute(
            "SELECT 1 FROM activity_members WHERE activity_id=%s AND user_id=%s",
            (activity_id, target_id),
        )
        if not cursor.fetchone():
            raise HTTPException(status_code=400, detail="That user was not part of this hangout.")
        return

    cursor.execute(
        """
        SELECT 1
        FROM activity_members me
        JOIN activity_members them ON them.activity_id = me.activity_id
        WHERE me.user_id=%s AND them.user_id=%s
        LIMIT 1
        """,
        (reporter_id, target_id),
    )
    if not cursor.fetchone():
        raise HTTPException(
            status_code=403,
            detail="You can only report people you shared a hangout with.",
        )


@router.post("/")
def report_user(payload: ReportCreate, user_id: int = Depends(get_current_user)):
    if payload.reported_user_id == user_id:
        raise HTTPException(status_code=400, detail="You cannot report your own account.")
    if payload.reason not in REPORT_REASONS:
        raise HTTPException(status_code=400, detail="Invalid report reason.")

    connection = get_db_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            "SELECT id, COALESCE(account_status,'active') FROM users WHERE id=%s",
            (payload.reported_user_id,),
        )
        target = cursor.fetchone()
        if not target:
            raise HTTPException(status_code=404, detail="User not found.")

        _require_shared_hangout(cursor, user_id, payload.reported_user_id, payload.activity_id)

        try:
            cursor.execute(
                """
                INSERT INTO user_reports (reporter_user_id, reported_user_id, activity_id, reason, details)
                VALUES (%s, %s, %s, %s, %s)
                RETURNING id
                """,
                (
                    user_id,
                    payload.reported_user_id,
                    payload.activity_id,
                    payload.reason,
                    (payload.details or "").strip() or None,
                ),
            )
        except UniqueViolation:
            connection.rollback()
            raise HTTPException(status_code=400, detail="You have already reported this user for this hangout.")
        except Exception:
            connection.rollback()
            raise

        report_id = cursor.fetchone()[0]
        # Count unique reporters, not rows: one account cannot ban another by repeating reports.
        cursor.execute(
            "SELECT COUNT(DISTINCT reporter_user_id) FROM user_reports WHERE reported_user_id=%s",
            (payload.reported_user_id,),
        )
        count = int(cursor.fetchone()[0] or 0)
        new_status = _status_for_count(count)
        if new_status:
            reason = (
                "Your account was banned after multiple safety reports. Contact support if this is a mistake."
                if new_status == "banned"
                else "Your account is temporarily suspended after multiple safety reports and is under review."
            )
            cursor.execute(
                """
                UPDATE users
                SET report_count=%s,
                    account_status=%s,
                    suspension_reason=%s,
                    suspended_at=COALESCE(suspended_at, CURRENT_TIMESTAMP)
                WHERE id=%s
                """,
                (count, new_status, reason, payload.reported_user_id),
            )
            cursor.execute("DELETE FROM user_push_tokens WHERE user_id=%s", (payload.reported_user_id,))
        else:
            cursor.execute("UPDATE users SET report_count=%s WHERE id=%s", (count, payload.reported_user_id))

        connection.commit()
        return {
            "message": "Report submitted. Thank you for helping keep Chillout safe.",
            "report_id": report_id,
            "reported_user_id": payload.reported_user_id,
            "report_count": count,
            "account_status": new_status or target[1] or "active",
            "thresholds": {"suspend_at": SUSPEND_AT, "ban_at": BAN_AT},
        }
    finally:
        cursor.close()
        connection.close()


@router.get("/reasons")
def report_reasons():
    return [{"value": k, "label": v} for k, v in REPORT_REASONS.items()]


@router.get("/mine")
def my_reports(user_id: int = Depends(get_current_user_unblocked)):
    connection = get_db_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            "SELECT COALESCE(account_status,'active'), COALESCE(report_count,0), suspension_reason FROM users WHERE id=%s",
            (user_id,),
        )
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="User not found")
        cursor.execute(
            """
            SELECT r.id, r.reason, r.details, r.created_at, r.activity_id, a.title
            FROM user_reports r
            LEFT JOIN activities a ON a.id = r.activity_id
            WHERE r.reported_user_id = %s
            ORDER BY r.created_at DESC
            LIMIT 20
            """,
            (user_id,),
        )
        reports = [
            {
                "id": r[0],
                "reason": r[1],
                "reason_label": REPORT_REASONS.get(r[1], r[1]),
                "details": r[2],
                "created_at": r[3],
                "activity_id": r[4],
                "activity_title": r[5],
            }
            for r in cursor.fetchall()
        ]
        return {
            "account_status": row[0],
            "report_count": row[1],
            "suspension_reason": row[2],
            "thresholds": {"suspend_at": SUSPEND_AT, "ban_at": BAN_AT},
            "reports": reports,
        }
    finally:
        cursor.close()
        connection.close()


@router.get("/user/{target_user_id}")
def reports_for_user(target_user_id: int, user_id: int = Depends(get_current_user)):
    connection = get_db_connection()
    try:
        cursor = connection.cursor()
        if target_user_id != user_id:
            cursor.execute(
                """
                SELECT 1
                FROM activity_members me
                JOIN activity_members them ON them.activity_id = me.activity_id
                WHERE me.user_id=%s AND them.user_id=%s
                LIMIT 1
                """,
                (user_id, target_user_id),
            )
            if not cursor.fetchone():
                raise HTTPException(status_code=403, detail="Reports are only visible for people you shared a hangout with.")
        cursor.execute(
            "SELECT name, COALESCE(account_status,'active'), COALESCE(report_count,0) FROM users WHERE id=%s",
            (target_user_id,),
        )
        u = cursor.fetchone()
        if not u:
            raise HTTPException(status_code=404, detail="User not found")
        cursor.execute(
            """
            SELECT reason, COUNT(*) FROM user_reports WHERE reported_user_id=%s GROUP BY reason ORDER BY COUNT(*) DESC
            """,
            (target_user_id,),
        )
        reasons = [{"reason": r[0], "label": REPORT_REASONS.get(r[0], r[0]), "count": int(r[1])} for r in cursor.fetchall()]
        return {
            "user_id": target_user_id,
            "name": u[0],
            "account_status": u[1],
            "report_count": u[2],
            "reasons": reasons,
            "thresholds": {"suspend_at": SUSPEND_AT, "ban_at": BAN_AT},
        }
    finally:
        cursor.close()
        connection.close()
