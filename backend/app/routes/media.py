import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile

from backend.app.database import get_db_connection
from backend.app.routes.auth import get_current_user
from backend.app.routes.community import require_member
from backend.app.storage import MEDIA_ROOT


router = APIRouter(
    prefix="/activities",
    tags=["Album"]
)

MAX_UPLOAD_BYTES = 25 * 1024 * 1024  # 25 MB

ALLOWED_EXTENSIONS = {
    "photo": {".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic"},
    "video": {".mp4", ".mov", ".m4v", ".webm", ".3gp"},
}

CONTENT_TYPE_EXTENSIONS = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/heic": ".heic",
    "video/mp4": ".mp4",
    "video/quicktime": ".mov",
    "video/x-m4v": ".m4v",
    "video/webm": ".webm",
    "video/3gpp": ".3gp",
}


def _extension_for(upload: UploadFile, media_type: str) -> str:
    suffix = Path(upload.filename or "").suffix.lower()

    if suffix in ALLOWED_EXTENSIONS[media_type]:
        return suffix

    guess = CONTENT_TYPE_EXTENSIONS.get((upload.content_type or "").lower())

    if guess and guess in ALLOWED_EXTENSIONS[media_type]:
        return guess

    raise HTTPException(
        status_code=400,
        detail=f"Unsupported {media_type} format"
    )


def serialize_media(row, viewer_id: int) -> dict:
    return {
        "id": row[0],
        "activity_id": row[1],
        "user_id": row[2],
        "user_name": row[3],
        "media_type": row[4],
        "url": row[5],
        "caption": row[6],
        "created_at": row[7],
        "is_mine": row[2] == viewer_id,
    }


@router.get("/{activity_id}/media")
def list_media(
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
                m.id,
                m.activity_id,
                m.user_id,
                u.name,
                m.media_type,
                m.url,
                m.caption,
                m.created_at
            FROM activity_media m
            JOIN users u
                ON u.id = m.user_id
            WHERE m.activity_id = %s
            ORDER BY m.id DESC
            """,
            (activity_id,)
        )

        return [serialize_media(row, user_id) for row in cursor.fetchall()]

    finally:
        cursor.close()
        connection.close()


@router.post("/{activity_id}/media")
async def upload_media(
    activity_id: int,
    file: UploadFile = File(...),
    media_type: str = Form("photo"),
    caption: str = Form(""),
    user_id: int = Depends(get_current_user)
):
    media_type = media_type.strip().lower()

    if media_type not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=422,
            detail="media_type must be 'photo' or 'video'"
        )

    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        require_member(cursor, activity_id, user_id)

        extension = _extension_for(file, media_type)

        contents = await file.read()

        if len(contents) == 0:
            raise HTTPException(status_code=400, detail="Empty upload")

        if len(contents) > MAX_UPLOAD_BYTES:
            raise HTTPException(
                status_code=413,
                detail="File is larger than 25 MB"
            )

        folder = MEDIA_ROOT / str(activity_id)
        folder.mkdir(parents=True, exist_ok=True)

        filename = f"{uuid.uuid4().hex}{extension}"

        (folder / filename).write_bytes(contents)

        url = f"/media/{activity_id}/{filename}"

        cursor.execute(
            """
            INSERT INTO activity_media (
                activity_id,
                user_id,
                media_type,
                url,
                caption
            )
            VALUES (%s, %s, %s, %s, %s)
            RETURNING
                id,
                activity_id,
                user_id,
                media_type,
                url,
                caption,
                created_at
            """,
            (
                activity_id,
                user_id,
                media_type,
                url,
                caption.strip() or None
            )
        )

        row = cursor.fetchone()

        connection.commit()

        cursor.execute("SELECT name FROM users WHERE id = %s", (user_id,))
        name = cursor.fetchone()

        return {
            "id": row[0],
            "activity_id": row[1],
            "user_id": row[2],
            "user_name": name[0] if name else "",
            "media_type": row[3],
            "url": row[4],
            "caption": row[5],
            "created_at": row[6],
            "is_mine": True,
        }

    finally:
        cursor.close()
        connection.close()


@router.delete("/{activity_id}/media/{media_id}")
def delete_media(
    activity_id: int,
    media_id: int,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        creator_id = require_member(cursor, activity_id, user_id)

        cursor.execute(
            """
            SELECT user_id, url
            FROM activity_media
            WHERE id = %s
              AND activity_id = %s
            """,
            (media_id, activity_id)
        )

        media = cursor.fetchone()

        if not media:
            raise HTTPException(
                status_code=404,
                detail="Media not found"
            )

        if media[0] != user_id and creator_id != user_id:
            raise HTTPException(
                status_code=403,
                detail="Only the uploader or the host can delete this"
            )

        stored = media[1]

        cursor.execute(
            """
            DELETE FROM activity_media
            WHERE id = %s
            """,
            (media_id,)
        )

        connection.commit()

        # Best-effort removal of the file on disk.
        if stored.startswith("/media/"):
            relative = stored[len("/media/"):]
            target = MEDIA_ROOT / relative

            try:
                target.unlink(missing_ok=True)
            except OSError:
                pass

        return {
            "message": "Media removed",
            "id": media_id,
        }

    finally:
        cursor.close()
        connection.close()
