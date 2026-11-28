"""Communities: announcement feeds + events for groups (run clubs, nightlife…).

A community has one or more admins and any number of members. Admins publish
updates and events. An event is linked to a Hangout (an ``activities`` row) so
it also shows up in discovery and gains chat/album features; registering for an
event joins that linked hangout.
"""

import uuid
from datetime import datetime
from pathlib import Path
from typing import List, Optional

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    UploadFile,
)
from pydantic import BaseModel, Field

from backend.app.database import get_db_connection
from backend.app.routes.auth import get_current_user, get_optional_user
from backend.app.storage import MEDIA_ROOT


router = APIRouter(
    prefix="/communities",
    tags=["Communities"]
)

MAX_IMAGES = 6
MAX_UPLOAD_BYTES = 25 * 1024 * 1024  # 25 MB

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".heic"}
IMAGE_CONTENT_TYPES = {
    ".jpg": ".jpg",
    ".jpeg": ".jpeg",
    ".png": ".png",
    ".webp": ".webp",
    ".heic": ".heic",
}


# =========================
# REQUEST MODELS
# =========================

class CommunityCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: Optional[str] = Field(default=None, max_length=2000)
    city: Optional[str] = Field(default=None, max_length=120)


class CommunityUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    description: Optional[str] = Field(default=None, max_length=2000)
    city: Optional[str] = Field(default=None, max_length=120)


# =========================
# HELPERS
# =========================

def require_community(cursor, community_id: int) -> int:
    cursor.execute(
        "SELECT created_by FROM communities WHERE id = %s",
        (community_id,)
    )

    row = cursor.fetchone()

    if not row:
        raise HTTPException(status_code=404, detail="Community not found")

    return row[0]


def membership_role(cursor, community_id: int, user_id: Optional[int]):
    if user_id is None:
        return None

    cursor.execute(
        """
        SELECT role
        FROM community_members
        WHERE community_id = %s
          AND user_id = %s
        """,
        (community_id, user_id)
    )

    row = cursor.fetchone()

    return row[0] if row else None


def require_membership(cursor, community_id: int, user_id: int):
    if membership_role(cursor, community_id, user_id) is None:
        raise HTTPException(
            status_code=403,
            detail="Join this community to take part"
        )


def require_admin(cursor, community_id: int, user_id: int) -> int:
    created_by = require_community(cursor, community_id)

    if membership_role(cursor, community_id, user_id) != "admin":
        raise HTTPException(
            status_code=403,
            detail="Only community admins can do this"
        )

    return created_by


def member_count(cursor, community_id: int) -> int:
    cursor.execute(
        "SELECT COUNT(*) FROM community_members WHERE community_id = %s",
        (community_id,)
    )

    return cursor.fetchone()[0]


def save_image(community_id: int, upload: UploadFile, contents: bytes) -> str:
    suffix = Path(upload.filename or "").suffix.lower()

    if suffix not in IMAGE_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Unsupported image format")

    folder = MEDIA_ROOT / "communities" / str(community_id)
    folder.mkdir(parents=True, exist_ok=True)

    filename = f"{uuid.uuid4().hex}{suffix}"

    (folder / filename).write_bytes(contents)

    return f"/media/communities/{community_id}/{filename}"


def images_for(cursor, post_id: int) -> List[str]:
    cursor.execute(
        """
        SELECT url
        FROM community_post_images
        WHERE post_id = %s
        ORDER BY position ASC, id ASC
        """,
        (post_id,)
    )

    return [row[0] for row in cursor.fetchall()]


POST_COLUMNS = """
    p.id,
    p.community_id,
    p.author_id,
    p.kind,
    p.title,
    p.body,
    p.activity_id,
    p.start_time,
    p.location_name,
    p.external_url,
    p.created_at,
    u.name
"""


def fetch_post(cursor, post_id: int):
    cursor.execute(
        f"""
        SELECT {POST_COLUMNS}
        FROM community_posts p
        JOIN users u ON u.id = p.author_id
        WHERE p.id = %s
        """,
        (post_id,)
    )

    return cursor.fetchone()


def serialize_post(cursor, row, viewer_id: Optional[int]) -> dict:
    (
        post_id,
        community_id,
        author_id,
        kind,
        title,
        body,
        activity_id,
        start_time,
        location_name,
        external_url,
        created_at,
        author_name,
    ) = row

    result = {
        "id": post_id,
        "community_id": community_id,
        "author_id": author_id,
        "author_name": author_name,
        "kind": kind,
        "title": title,
        "body": body,
        "images": images_for(cursor, post_id),
        "created_at": created_at,
        "activity_id": activity_id,
        "start_time": start_time,
        "location_name": location_name,
        "external_url": external_url,
        "going_count": 0,
        "is_registered": False,
    }

    if activity_id is not None:
        cursor.execute(
            "SELECT COUNT(*) FROM activity_members WHERE activity_id = %s",
            (activity_id,)
        )

        result["going_count"] = cursor.fetchone()[0]

        if viewer_id is not None:
            cursor.execute(
                """
                SELECT 1
                FROM activity_members
                WHERE activity_id = %s
                  AND user_id = %s
                """,
                (activity_id, viewer_id)
            )

            result["is_registered"] = cursor.fetchone() is not None

    return result


def serialize_community(cursor, row, viewer_id: Optional[int]) -> dict:
    community_id = row[0]
    role = membership_role(cursor, community_id, viewer_id)

    cursor.execute(
        "SELECT created_by FROM communities WHERE id = %s",
        (community_id,)
    )
    owner = cursor.fetchone()

    return {
        "id": community_id,
        "name": row[1],
        "description": row[2],
        "city": row[3],
        "cover_url": row[4],
        "created_at": row[5],
        "member_count": member_count(cursor, community_id),
        "is_member": role is not None,
        "is_admin": role == "admin",
        "is_owner": (
            viewer_id is not None
            and owner is not None
            and viewer_id == owner[0]
        ),
    }


# =========================
# COMMUNITIES
# =========================

@router.get("")
def list_communities(
    q: Optional[str] = None,
    mine: bool = False,
    user_id: Optional[int] = Depends(get_optional_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        where = []
        params: list = []

        if q and q.strip():
            like = f"%{q.strip()}%"
            where.append(
                "(c.name ILIKE %s OR c.city ILIKE %s OR c.description ILIKE %s)"
            )
            params.extend([like, like, like])

        if mine and user_id is not None:
            where.append(
                """
                EXISTS (
                    SELECT 1 FROM community_members m
                    WHERE m.community_id = c.id AND m.user_id = %s
                )
                """
            )
            params.append(user_id)

        clause = f"WHERE {' AND '.join(where)}" if where else ""

        cursor.execute(
            f"""
            SELECT c.id, c.name, c.description, c.city, c.cover_url, c.created_at
            FROM communities c
            {clause}
            ORDER BY c.created_at DESC
            """,
            tuple(params)
        )

        return [serialize_community(cursor, row, user_id) for row in cursor.fetchall()]

    finally:
        cursor.close()
        connection.close()


@router.post("")
def create_community(
    community: CommunityCreate,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        cursor.execute(
            """
            INSERT INTO communities (name, description, city, created_by)
            VALUES (%s, %s, %s, %s)
            RETURNING id, name, description, city, cover_url, created_at
            """,
            (
                community.name.strip(),
                (community.description or "").strip() or None,
                (community.city or "").strip() or None,
                user_id,
            )
        )

        row = cursor.fetchone()
        community_id = row[0]

        cursor.execute(
            """
            INSERT INTO community_members (community_id, user_id, role)
            VALUES (%s, %s, 'admin')
            """,
            (community_id, user_id)
        )

        connection.commit()

        return {
            "message": "Community created",
            "community": {
                "id": community_id,
                "name": row[1],
                "description": row[2],
                "city": row[3],
                "cover_url": row[4],
                "created_at": row[5],
                "member_count": 1,
                "is_member": True,
                "is_admin": True,
                "is_owner": True,
            },
        }

    finally:
        cursor.close()
        connection.close()


@router.get("/{community_id}")
def get_community(
    community_id: int,
    user_id: Optional[int] = Depends(get_optional_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        cursor.execute(
            """
            SELECT id, name, description, city, cover_url, created_at
            FROM communities
            WHERE id = %s
            """,
            (community_id,)
        )

        row = cursor.fetchone()

        if not row:
            raise HTTPException(status_code=404, detail="Community not found")

        result = serialize_community(cursor, row, user_id)

        cursor.execute(
            """
            SELECT u.name
            FROM communities c
            JOIN users u ON u.id = c.created_by
            WHERE c.id = %s
            """,
            (community_id,)
        )

        creator = cursor.fetchone()
        result["creator_name"] = creator[0] if creator else None

        return result

    finally:
        cursor.close()
        connection.close()


@router.patch("/{community_id}")
def update_community(
    community_id: int,
    patch: CommunityUpdate,
    user_id: int = Depends(get_current_user)
):
    """Admins can edit the name, description and city of their community."""

    connection = get_db_connection()

    try:
        cursor = connection.cursor()
        require_admin(cursor, community_id, user_id)

        cursor.execute(
            """
            SELECT name, description, city
            FROM communities
            WHERE id = %s
            """,
            (community_id,)
        )
        current = cursor.fetchone()

        name = (
            patch.name.strip()
            if patch.name is not None
            else current[0]
        )

        if not name:
            raise HTTPException(status_code=422, detail="Name cannot be blank")

        description = (
            patch.description.strip() or None
            if patch.description is not None
            else current[1]
        )
        city = (
            patch.city.strip() or None
            if patch.city is not None
            else current[2]
        )

        cursor.execute(
            """
            UPDATE communities
            SET name = %s, description = %s, city = %s
            WHERE id = %s
            RETURNING id, name, description, city, cover_url, created_at
            """,
            (name, description, city, community_id)
        )

        row = cursor.fetchone()
        connection.commit()

        return {"message": "Community updated", "community": serialize_community(cursor, row, user_id)}

    finally:
        cursor.close()
        connection.close()


@router.delete("/{community_id}")
def delete_community(
    community_id: int,
    user_id: int = Depends(get_current_user)
):
    """Only the owner can delete a community and its feed."""

    connection = get_db_connection()

    try:
        cursor = connection.cursor()
        created_by = require_community(cursor, community_id)

        if created_by != user_id:
            raise HTTPException(
                status_code=403,
                detail="Only the community owner can delete it"
            )

        cursor.execute("DELETE FROM communities WHERE id = %s", (community_id,))

        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Community not found")

        connection.commit()

        return {"message": "Community deleted", "id": community_id}

    finally:
        cursor.close()
        connection.close()


@router.post("/{community_id}/join")
def join_community(
    community_id: int,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        require_community(cursor, community_id)

        if membership_role(cursor, community_id, user_id) is not None:
            raise HTTPException(
                status_code=400,
                detail="You have already joined this community"
            )

        cursor.execute(
            """
            INSERT INTO community_members (community_id, user_id, role)
            VALUES (%s, %s, 'member')
            """,
            (community_id, user_id)
        )

        connection.commit()

        return {
            "message": "Joined community",
            "community_id": community_id,
            "member_count": member_count(cursor, community_id),
        }

    finally:
        cursor.close()
        connection.close()


@router.delete("/{community_id}/leave")
def leave_community(
    community_id: int,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        if require_community(cursor, community_id) == user_id:
            raise HTTPException(
                status_code=400,
                detail="The community owner cannot leave"
            )

        cursor.execute(
            """
            DELETE FROM community_members
            WHERE community_id = %s
              AND user_id = %s
            """,
            (community_id, user_id)
        )

        if cursor.rowcount == 0:
            raise HTTPException(
                status_code=404,
                detail="You are not a member of this community"
            )

        connection.commit()

        return {"message": "Left community", "community_id": community_id}

    finally:
        cursor.close()
        connection.close()


@router.get("/{community_id}/members")
def list_members(
    community_id: int,
    user_id: Optional[int] = Depends(get_optional_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        created_by = require_community(cursor, community_id)

        cursor.execute(
            """
            SELECT u.id, u.name, cm.role, cm.joined_at
            FROM community_members cm
            JOIN users u ON u.id = cm.user_id
            WHERE cm.community_id = %s
            ORDER BY (cm.role = 'admin') DESC, cm.joined_at ASC
            """,
            (community_id,)
        )

        return {
            "members": [
                {
                    "id": row[0],
                    "name": row[1],
                    "role": row[2],
                    "is_creator": row[0] == created_by,
                    "joined_at": row[3],
                }
                for row in cursor.fetchall()
            ],
            "member_count": member_count(cursor, community_id),
            "is_admin": membership_role(cursor, community_id, user_id) == "admin",
        }

    finally:
        cursor.close()
        connection.close()


@router.delete("/{community_id}/members/{member_id}")
def remove_community_member(
    community_id: int,
    member_id: int,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()
        created_by = require_admin(cursor, community_id, user_id)

        if member_id == created_by:
            raise HTTPException(
                status_code=400,
                detail="The community owner cannot be removed"
            )

        cursor.execute(
            """
            DELETE FROM community_members
            WHERE community_id = %s AND user_id = %s
            """,
            (community_id, member_id)
        )

        if cursor.rowcount == 0:
            raise HTTPException(
                status_code=404,
                detail="That person is not a member of this community"
            )

        connection.commit()

        return {
            "message": "Member removed",
            "community_id": community_id,
            "user_id": member_id,
        }

    finally:
        cursor.close()
        connection.close()


@router.post("/{community_id}/admins/{member_id}")
def promote_admin(
    community_id: int,
    member_id: int,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        require_admin(cursor, community_id, user_id)

        cursor.execute(
            """
            UPDATE community_members
            SET role = 'admin'
            WHERE community_id = %s
              AND user_id = %s
            """,
            (community_id, member_id)
        )

        if cursor.rowcount == 0:
            raise HTTPException(
                status_code=404,
                detail="That person is not a member of this community"
            )

        connection.commit()

        return {"message": "Admin added", "community_id": community_id,
                "user_id": member_id}

    finally:
        cursor.close()
        connection.close()


@router.delete("/{community_id}/admins/{member_id}")
def demote_admin(
    community_id: int,
    member_id: int,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        created_by = require_admin(cursor, community_id, user_id)

        if member_id == created_by:
            raise HTTPException(
                status_code=400,
                detail="The community owner cannot be demoted"
            )

        cursor.execute(
            """
            UPDATE community_members
            SET role = 'member'
            WHERE community_id = %s
              AND user_id = %s
              AND role = 'admin'
            """,
            (community_id, member_id)
        )

        if cursor.rowcount == 0:
            raise HTTPException(
                status_code=404,
                detail="That person is not an admin"
            )

        connection.commit()

        return {"message": "Admin removed", "community_id": community_id,
                "user_id": member_id}

    finally:
        cursor.close()
        connection.close()


# =========================
# FEED (UPDATES + EVENTS)
# =========================

@router.get("/{community_id}/feed")
def get_feed(
    community_id: int,
    user_id: Optional[int] = Depends(get_optional_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        require_community(cursor, community_id)

        cursor.execute(
            f"""
            SELECT {POST_COLUMNS}
            FROM community_posts p
            JOIN users u ON u.id = p.author_id
            WHERE p.community_id = %s
            ORDER BY p.created_at DESC, p.id DESC
            """,
            (community_id,)
        )

        return [
            serialize_post(cursor, row, user_id)
            for row in cursor.fetchall()
        ]

    finally:
        cursor.close()
        connection.close()


@router.post("/{community_id}/posts")
async def create_post(
    community_id: int,
    kind: str = Form("update"),
    title: str = Form(""),
    body: str = Form(""),
    start_time: Optional[str] = Form(None),
    location_name: Optional[str] = Form(None),
    latitude: Optional[float] = Form(None),
    longitude: Optional[float] = Form(None),
    capacity: Optional[int] = Form(None),
    external_url: Optional[str] = Form(None),
    files: List[UploadFile] = File(default=[]),
    user_id: int = Depends(get_current_user)
):
    kind = (kind or "update").strip().lower()

    if kind not in ("update", "event"):
        raise HTTPException(
            status_code=422,
            detail="kind must be 'update' or 'event'"
        )

    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        require_admin(cursor, community_id, user_id)

        title = (title or "").strip()
        body = (body or "").strip()
        external_url = (external_url or "").strip() or None
        location_name = (location_name or "").strip() or None

        if kind == "update" and not title and not body and not files:
            raise HTTPException(
                status_code=422,
                detail="Add a message or an image"
            )

        parsed_start = None

        if kind == "event":
            if not title:
                raise HTTPException(
                    status_code=422,
                    detail="Events need a title"
                )

            if start_time:
                try:
                    parsed_start = datetime.fromisoformat(
                        start_time.strip()
                    )
                except ValueError:
                    raise HTTPException(
                        status_code=422,
                        detail="start_time must be an ISO date/time"
                    )

        activity_id = None

        if kind == "event":
            location_finalized = (
                location_name is not None
                and latitude is not None
                and longitude is not None
            )

            if location_finalized:
                cursor.execute(
                    """
                    INSERT INTO activities (
                        creator_id, title, description, activity_type,
                        location, location_name, start_time, max_members,
                        location_finalized
                    )
                    VALUES (
                        %s, %s, %s, 'Event',
                        ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography,
                        %s, %s, %s, TRUE
                    )
                    RETURNING id
                    """,
                    (
                        user_id,
                        title,
                        (body or None),
                        longitude,
                        latitude,
                        location_name,
                        start_time,
                        capacity if capacity and capacity >= 2 else 100,
                    )
                )
            else:
                cursor.execute(
                    """
                    INSERT INTO activities (
                        creator_id, title, description, activity_type,
                        location_name, start_time, max_members,
                        location_finalized
                    )
                    VALUES (%s, %s, %s, 'Event', %s, %s, %s, FALSE)
                    RETURNING id
                    """,
                    (
                        user_id,
                        title,
                        (body or None),
                        location_name,
                        start_time,
                        capacity if capacity and capacity >= 2 else 100,
                    )
                )

            activity_id = cursor.fetchone()[0]

            cursor.execute(
                """
                SELECT 1 FROM activity_members
                WHERE activity_id = %s AND user_id = %s
                """,
                (activity_id, user_id)
            )

            if cursor.fetchone() is None:
                cursor.execute(
                    """
                    INSERT INTO activity_members (activity_id, user_id)
                    VALUES (%s, %s)
                    """,
                    (activity_id, user_id)
                )

        cursor.execute(
            """
            INSERT INTO community_posts (
                community_id, author_id, kind, title, body,
                activity_id, start_time, location_name, external_url
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING id
            """,
            (
                community_id,
                user_id,
                kind,
                (title or None),
                (body or None),
                activity_id,
                start_time,
                location_name if kind == "event" else None,
                external_url,
            )
        )

        post_id = cursor.fetchone()[0]

        position = 0

        for upload in (files or [])[:MAX_IMAGES]:
            contents = await upload.read()

            if not contents:
                continue

            if len(contents) > MAX_UPLOAD_BYTES:
                raise HTTPException(
                    status_code=413,
                    detail="An image is larger than 25 MB"
                )

            url = save_image(community_id, upload, contents)

            cursor.execute(
                """
                INSERT INTO community_post_images (post_id, url, position)
                VALUES (%s, %s, %s)
                """,
                (post_id, url, position)
            )

            position += 1

        connection.commit()

        row = fetch_post(cursor, post_id)

        return {
            "message": "Posted",
            "post": serialize_post(cursor, row, user_id),
        }

    finally:
        cursor.close()
        connection.close()


@router.delete("/{community_id}/posts/{post_id}")
def delete_post(
    community_id: int,
    post_id: int,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        require_community(cursor, community_id)

        cursor.execute(
            """
            SELECT author_id, activity_id, id
            FROM community_posts
            WHERE id = %s AND community_id = %s
            """,
            (post_id, community_id)
        )

        post = cursor.fetchone()

        if not post:
            raise HTTPException(status_code=404, detail="Post not found")

        if (
            membership_role(cursor, community_id, user_id) != "admin"
            and post[0] != user_id
        ):
            raise HTTPException(
                status_code=403,
                detail="Only admins or the author can delete this"
            )

        cursor.execute("DELETE FROM community_posts WHERE id = %s", (post_id,))

        if post[1] is not None:
            cursor.execute("DELETE FROM activities WHERE id = %s", (post[1],))

        connection.commit()

        return {"message": "Post deleted", "id": post_id}

    finally:
        cursor.close()
        connection.close()


@router.post("/{community_id}/posts/{post_id}/register")
def register_for_event(
    community_id: int,
    post_id: int,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        require_community(cursor, community_id)
        require_membership(cursor, community_id, user_id)

        cursor.execute(
            """
            SELECT kind, activity_id
            FROM community_posts
            WHERE id = %s AND community_id = %s
            """,
            (post_id, community_id)
        )

        post = cursor.fetchone()

        if not post:
            raise HTTPException(status_code=404, detail="Post not found")

        if post[0] != "event" or post[1] is None:
            raise HTTPException(
                status_code=400,
                detail="This post is not a registrable event"
            )

        activity_id = post[1]

        cursor.execute(
            "SELECT max_members FROM activities WHERE id = %s",
            (activity_id,)
        )

        activity = cursor.fetchone()

        if not activity:
            raise HTTPException(status_code=404, detail="Event not found")

        cursor.execute(
            """
            SELECT 1 FROM activity_members
            WHERE activity_id = %s AND user_id = %s
            """,
            (activity_id, user_id)
        )

        if cursor.fetchone() is None:
            cursor.execute(
                "SELECT COUNT(*) FROM activity_members WHERE activity_id = %s",
                (activity_id,)
            )

            if cursor.fetchone()[0] >= activity[0]:
                raise HTTPException(status_code=400, detail="Event is full")

            cursor.execute(
                """
                INSERT INTO activity_members (activity_id, user_id)
                VALUES (%s, %s)
                """,
                (activity_id, user_id)
            )

        connection.commit()

        cursor.execute(
            "SELECT COUNT(*) FROM activity_members WHERE activity_id = %s",
            (activity_id,)
        )

        return {
            "message": "You're registered",
            "activity_id": activity_id,
            "going_count": cursor.fetchone()[0],
        }

    finally:
        cursor.close()
        connection.close()


@router.delete("/{community_id}/posts/{post_id}/register")
def unregister_for_event(
    community_id: int,
    post_id: int,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        require_community(cursor, community_id)
        require_membership(cursor, community_id, user_id)

        cursor.execute(
            """
            SELECT kind, activity_id
            FROM community_posts
            WHERE id = %s AND community_id = %s
            """,
            (post_id, community_id)
        )

        post = cursor.fetchone()

        if not post:
            raise HTTPException(status_code=404, detail="Post not found")

        if post[0] != "event" or post[1] is None:
            raise HTTPException(
                status_code=400,
                detail="This post is not a registrable event"
            )

        activity_id = post[1]

        cursor.execute(
            """
            DELETE FROM activity_members
            WHERE activity_id = %s AND user_id = %s
            """,
            (activity_id, user_id)
        )

        connection.commit()

        cursor.execute(
            "SELECT COUNT(*) FROM activity_members WHERE activity_id = %s",
            (activity_id,)
        )

        return {
            "message": "Registration cancelled",
            "activity_id": activity_id,
            "going_count": cursor.fetchone()[0],
        }

    finally:
        cursor.close()
        connection.close()
