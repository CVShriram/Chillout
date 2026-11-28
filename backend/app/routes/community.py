from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel, Field
from typing import Optional

from backend.app.database import get_db_connection
from backend.app.push import send_push_to_users
from backend.app.routes.auth import get_current_user


router = APIRouter(
    prefix="/activities",
    tags=["Community"]
)


# =========================
# REQUEST MODELS
# =========================

class MessageCreate(BaseModel):
    body: str = Field(min_length=1, max_length=2000)


class PollCreate(BaseModel):
    question: str = Field(min_length=1, max_length=300)
    options: list[str] = Field(min_length=2, max_length=10)
    allow_multiple: bool = False


class PollVote(BaseModel):
    option_id: int


class ChecklistCreate(BaseModel):
    text: str = Field(min_length=1, max_length=200)


class ChecklistUpdate(BaseModel):
    text: Optional[str] = Field(default=None, min_length=1, max_length=200)
    done: Optional[bool] = None


# =========================
# HELPERS
# =========================

def require_member(cursor, activity_id: int, user_id: int) -> int:
    """Ensure ``user_id`` belongs to ``activity_id``; return the creator id."""

    cursor.execute(
        """
        SELECT creator_id
        FROM activities
        WHERE id = %s
        """,
        (activity_id,)
    )

    activity = cursor.fetchone()

    if not activity:
        raise HTTPException(
            status_code=404,
            detail="Activity not found"
        )

    creator_id = activity[0]

    cursor.execute(
        """
        SELECT 1
        FROM activity_members
        WHERE activity_id = %s
          AND user_id = %s
        """,
        (activity_id, user_id)
    )

    if not cursor.fetchone():
        raise HTTPException(
            status_code=403,
            detail="Only members of this hangout can do that"
        )

    return creator_id


def notify_activity_members(
    activity_id: int,
    exclude_user_id: int,
    title: str,
    body: str,
    kind: str,
):
    """Best-effort push to everyone else in the hangout.

    Called only after the message/poll has been committed, so delivery failures
    can never roll back or fail the original request.
    """

    try:
        connection = get_db_connection()

        try:
            cursor = connection.cursor()
            cursor.execute(
                """
                SELECT user_id
                FROM activity_members
                WHERE activity_id = %s
                  AND user_id <> %s
                """,
                (activity_id, exclude_user_id),
            )
            user_ids = [row[0] for row in cursor.fetchall()]
        finally:
            connection.close()

        if user_ids:
            send_push_to_users(
                user_ids,
                title=title,
                body=body,
                data={
                    "url": f"/activity/{activity_id}",
                    "activityId": activity_id,
                    "kind": kind,
                },
            )
    except Exception as exc:
        print(f"Warning: could not notify hangout members: {exc}")


def fetch_poll(cursor, poll_id: int, viewer_id: int) -> dict:
    cursor.execute(
        """
        SELECT id, question, allow_multiple, created_by
        FROM activity_polls
        WHERE id = %s
        """,
        (poll_id,)
    )

    poll = cursor.fetchone()

    if not poll:
        return {}

    cursor.execute(
        """
        SELECT
            o.id,
            o.label,
            o.position,
            COUNT(v.user_id) AS votes
        FROM activity_poll_options o
        LEFT JOIN activity_poll_votes v
            ON v.option_id = o.id
        WHERE o.poll_id = %s
        GROUP BY o.id, o.label, o.position
        ORDER BY o.position ASC, o.id ASC
        """,
        (poll_id,)
    )

    option_rows = cursor.fetchall()

    cursor.execute(
        """
        SELECT v.option_id, u.name
        FROM activity_poll_votes v
        JOIN users u
            ON u.id = v.user_id
        WHERE v.poll_id = %s
        ORDER BY v.created_at ASC
        """,
        (poll_id,)
    )

    voters_by_option: dict[int, list[str]] = {}

    for option_id, name in cursor.fetchall():
        voters_by_option.setdefault(option_id, []).append(name)

    cursor.execute(
        """
        SELECT option_id
        FROM activity_poll_votes
        WHERE poll_id = %s
          AND user_id = %s
        """,
        (poll_id, viewer_id)
    )

    my_option_ids = [row[0] for row in cursor.fetchall()]

    options = [
        {
            "id": row[0],
            "label": row[1],
            "position": row[2],
            "votes": row[3],
            "voters": voters_by_option.get(row[0], []),
            "voted_by_me": row[0] in my_option_ids,
        }
        for row in option_rows
    ]

    return {
        "id": poll[0],
        "question": poll[1],
        "allow_multiple": poll[2],
        "created_by": poll[3],
        "total_votes": sum(option["votes"] for option in options),
        "my_option_ids": my_option_ids,
        "options": options,
    }


# =========================
# MEMBERS
# =========================

@router.get("/{activity_id}/members")
def get_members(
    activity_id: int,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        creator_id = require_member(cursor, activity_id, user_id)

        cursor.execute(
            """
            SELECT u.id, u.name, am.joined_at
            FROM activity_members am
            JOIN users u
                ON u.id = am.user_id
            WHERE am.activity_id = %s
            ORDER BY
                (u.id = %s) DESC,
                am.joined_at ASC
            """,
            (activity_id, creator_id)
        )

        members = [
            {
                "id": row[0],
                "name": row[1],
                "is_creator": row[0] == creator_id,
                "joined_at": row[2],
            }
            for row in cursor.fetchall()
        ]

        return {
            "members": members,
            "is_creator": creator_id == user_id,
            "member_count": len(members),
        }

    finally:
        cursor.close()
        connection.close()


@router.delete("/{activity_id}/members/{member_id}")
def remove_member(
    activity_id: int,
    member_id: int,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        creator_id = require_member(cursor, activity_id, user_id)

        if creator_id != user_id:
            raise HTTPException(
                status_code=403,
                detail="Only the host can remove members"
            )

        if member_id == creator_id:
            raise HTTPException(
                status_code=400,
                detail="The host cannot be removed"
            )

        cursor.execute(
            """
            DELETE FROM activity_members
            WHERE activity_id = %s
              AND user_id = %s
            """,
            (activity_id, member_id)
        )

        if cursor.rowcount == 0:
            raise HTTPException(
                status_code=404,
                detail="That person is not a member of this hangout"
            )

        connection.commit()

        return {
            "message": "Member removed",
            "activity_id": activity_id,
            "user_id": member_id,
        }

    finally:
        cursor.close()
        connection.close()


# =========================
# MESSAGES (GROUP CHAT)
# =========================

@router.get("/{activity_id}/messages")
def get_messages(
    activity_id: int,
    after: Optional[int] = None,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        require_member(cursor, activity_id, user_id)

        if after is not None:
            cursor.execute(
                """
                SELECT
                    m.id,
                    m.user_id,
                    u.name,
                    m.kind,
                    m.body,
                    m.created_at,
                    p.id AS poll_id
                FROM activity_messages m
                JOIN users u
                    ON u.id = m.user_id
                LEFT JOIN activity_polls p
                    ON p.message_id = m.id
                WHERE m.activity_id = %s
                  AND m.id > %s
                ORDER BY m.id ASC
                """,
                (activity_id, after)
            )
        else:
            cursor.execute(
                """
                SELECT
                    m.id,
                    m.user_id,
                    u.name,
                    m.kind,
                    m.body,
                    m.created_at,
                    p.id AS poll_id
                FROM activity_messages m
                JOIN users u
                    ON u.id = m.user_id
                LEFT JOIN activity_polls p
                    ON p.message_id = m.id
                WHERE m.activity_id = %s
                ORDER BY m.id ASC
                """,
                (activity_id,)
            )

        rows = cursor.fetchall()

        messages = []

        for row in rows:
            poll_id = row[6]

            messages.append({
                "id": row[0],
                "user_id": row[1],
                "user_name": row[2],
                "kind": row[3],
                "body": row[4],
                "created_at": row[5],
                "poll": fetch_poll(cursor, poll_id, user_id) if poll_id else None,
            })

        return messages

    finally:
        cursor.close()
        connection.close()


@router.post("/{activity_id}/messages")
def create_message(
    activity_id: int,
    message: MessageCreate,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        require_member(cursor, activity_id, user_id)

        cursor.execute(
            """
            INSERT INTO activity_messages (
                activity_id,
                user_id,
                kind,
                body
            )
            VALUES (%s, %s, 'text', %s)
            RETURNING id, created_at
            """,
            (activity_id, user_id, message.body.strip())
        )

        row = cursor.fetchone()

        connection.commit()

        notify_activity_members(
            activity_id,
            user_id,
            title="New hangout message",
            body=message.body.strip()[:160],
            kind="message",
        )

        return {
            "id": row[0],
            "user_id": user_id,
            "kind": "text",
            "body": message.body.strip(),
            "created_at": row[1],
            "poll": None,
        }

    finally:
        cursor.close()
        connection.close()


# =========================
# POLLS
# =========================

@router.post("/{activity_id}/polls")
def create_poll(
    activity_id: int,
    poll: PollCreate,
    user_id: int = Depends(get_current_user)
):
    cleaned = [option.strip() for option in poll.options]
    cleaned = [option for option in cleaned if option]

    if len(cleaned) < 2:
        raise HTTPException(
            status_code=422,
            detail="A poll needs at least two non-empty options"
        )

    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        require_member(cursor, activity_id, user_id)

        question = poll.question.strip()

        cursor.execute(
            """
            INSERT INTO activity_messages (
                activity_id,
                user_id,
                kind,
                body
            )
            VALUES (%s, %s, 'poll', %s)
            RETURNING id, created_at
            """,
            (activity_id, user_id, question)
        )

        message_row = cursor.fetchone()
        message_id = message_row[0]

        cursor.execute(
            """
            INSERT INTO activity_polls (
                activity_id,
                message_id,
                question,
                created_by,
                allow_multiple
            )
            VALUES (%s, %s, %s, %s, %s)
            RETURNING id
            """,
            (
                activity_id,
                message_id,
                question,
                user_id,
                poll.allow_multiple
            )
        )

        poll_id = cursor.fetchone()[0]

        for position, label in enumerate(cleaned):
            cursor.execute(
                """
                INSERT INTO activity_poll_options (
                    poll_id,
                    label,
                    position
                )
                VALUES (%s, %s, %s)
                """,
                (poll_id, label, position)
            )

        connection.commit()

        notify_activity_members(
            activity_id,
            user_id,
            title="New hangout poll",
            body=question[:160],
            kind="poll",
        )

        return {
            "id": message_id,
            "user_id": user_id,
            "kind": "poll",
            "body": question,
            "created_at": message_row[1],
            "poll": fetch_poll(cursor, poll_id, user_id),
        }

    finally:
        cursor.close()
        connection.close()


@router.post("/{activity_id}/polls/{poll_id}/vote")
def vote_poll(
    activity_id: int,
    poll_id: int,
    vote: PollVote,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        require_member(cursor, activity_id, user_id)

        cursor.execute(
            """
            SELECT allow_multiple
            FROM activity_polls
            WHERE id = %s
              AND activity_id = %s
            """,
            (poll_id, activity_id)
        )

        poll = cursor.fetchone()

        if not poll:
            raise HTTPException(
                status_code=404,
                detail="Poll not found"
            )

        allow_multiple = poll[0]

        cursor.execute(
            """
            SELECT 1
            FROM activity_poll_options
            WHERE id = %s
              AND poll_id = %s
            """,
            (vote.option_id, poll_id)
        )

        if not cursor.fetchone():
            raise HTTPException(
                status_code=404,
                detail="Poll option not found"
            )

        cursor.execute(
            """
            SELECT 1
            FROM activity_poll_votes
            WHERE poll_id = %s
              AND option_id = %s
              AND user_id = %s
            """,
            (poll_id, vote.option_id, user_id)
        )

        already_voted = cursor.fetchone() is not None

        if allow_multiple:
            if already_voted:
                cursor.execute(
                    """
                    DELETE FROM activity_poll_votes
                    WHERE poll_id = %s
                      AND option_id = %s
                      AND user_id = %s
                    """,
                    (poll_id, vote.option_id, user_id)
                )
            else:
                cursor.execute(
                    """
                    INSERT INTO activity_poll_votes (
                        poll_id,
                        option_id,
                        user_id
                    )
                    VALUES (%s, %s, %s)
                    """,
                    (poll_id, vote.option_id, user_id)
                )
        else:
            # Single choice: tapping your current pick removes it,
            # tapping another option switches your vote.
            cursor.execute(
                """
                DELETE FROM activity_poll_votes
                WHERE poll_id = %s
                  AND user_id = %s
                """,
                (poll_id, user_id)
            )

            if not already_voted:
                cursor.execute(
                    """
                    INSERT INTO activity_poll_votes (
                        poll_id,
                        option_id,
                        user_id
                    )
                    VALUES (%s, %s, %s)
                    """,
                    (poll_id, vote.option_id, user_id)
                )

        connection.commit()

        return fetch_poll(cursor, poll_id, user_id)

    finally:
        cursor.close()
        connection.close()


# =========================
# CHECKLIST
# =========================

@router.get("/{activity_id}/checklist")
def get_checklist(
    activity_id: int,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        require_member(cursor, activity_id, user_id)

        cursor.execute(
            """
            SELECT
                c.id,
                c.text,
                c.done,
                c.created_by,
                u.name,
                c.created_at
            FROM activity_checklist_items c
            JOIN users u
                ON u.id = c.created_by
            WHERE c.activity_id = %s
            ORDER BY c.id ASC
            """,
            (activity_id,)
        )

        return [
            {
                "id": row[0],
                "text": row[1],
                "done": row[2],
                "created_by": row[3],
                "created_by_name": row[4],
                "created_at": row[5],
            }
            for row in cursor.fetchall()
        ]

    finally:
        cursor.close()
        connection.close()


@router.post("/{activity_id}/checklist")
def create_checklist_item(
    activity_id: int,
    item: ChecklistCreate,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        require_member(cursor, activity_id, user_id)

        cursor.execute(
            """
            INSERT INTO activity_checklist_items (
                activity_id,
                text,
                created_by
            )
            VALUES (%s, %s, %s)
            RETURNING id, done, created_at
            """,
            (activity_id, item.text.strip(), user_id)
        )

        row = cursor.fetchone()

        connection.commit()

        return {
            "id": row[0],
            "text": item.text.strip(),
            "done": row[1],
            "created_by": user_id,
            "created_at": row[2],
        }

    finally:
        cursor.close()
        connection.close()


@router.patch("/{activity_id}/checklist/{item_id}")
def update_checklist_item(
    activity_id: int,
    item_id: int,
    update: ChecklistUpdate,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        require_member(cursor, activity_id, user_id)

        cursor.execute(
            """
            SELECT id
            FROM activity_checklist_items
            WHERE id = %s
              AND activity_id = %s
            """,
            (item_id, activity_id)
        )

        if not cursor.fetchone():
            raise HTTPException(
                status_code=404,
                detail="Checklist item not found"
            )

        if update.text is not None:
            cursor.execute(
                """
                UPDATE activity_checklist_items
                SET text = %s
                WHERE id = %s
                """,
                (update.text.strip(), item_id)
            )

        if update.done is not None:
            cursor.execute(
                """
                UPDATE activity_checklist_items
                SET done = %s
                WHERE id = %s
                """,
                (update.done, item_id)
            )

        connection.commit()

        cursor.execute(
            """
            SELECT id, text, done, created_by, created_at
            FROM activity_checklist_items
            WHERE id = %s
            """,
            (item_id,)
        )

        row = cursor.fetchone()

        return {
            "id": row[0],
            "text": row[1],
            "done": row[2],
            "created_by": row[3],
            "created_at": row[4],
        }

    finally:
        cursor.close()
        connection.close()


@router.delete("/{activity_id}/checklist/{item_id}")
def delete_checklist_item(
    activity_id: int,
    item_id: int,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        creator_id = require_member(cursor, activity_id, user_id)

        cursor.execute(
            """
            SELECT created_by
            FROM activity_checklist_items
            WHERE id = %s
              AND activity_id = %s
            """,
            (item_id, activity_id)
        )

        item = cursor.fetchone()

        if not item:
            raise HTTPException(
                status_code=404,
                detail="Checklist item not found"
            )

        if item[0] != user_id and creator_id != user_id:
            raise HTTPException(
                status_code=403,
                detail="Only the item's author or the host can remove it"
            )

        cursor.execute(
            """
            DELETE FROM activity_checklist_items
            WHERE id = %s
            """,
            (item_id,)
        )

        connection.commit()

        return {
            "message": "Checklist item removed",
            "id": item_id,
        }

    finally:
        cursor.close()
        connection.close()
