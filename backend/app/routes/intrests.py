from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from typing import List

from backend.app.database import get_db_connection
from backend.app.routes.auth import get_current_user


router = APIRouter(
    prefix="/interests",
    tags=["Interests"]
)


# =========================
# REQUEST MODEL
# =========================

class InterestSelection(BaseModel):
    interest_ids: List[int]


# =========================
# GET ALL INTERESTS
# =========================

@router.get("/")
def get_all_interests():
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        cursor.execute(
            """
            SELECT id, name
            FROM interests
            ORDER BY name
            """
        )

        interests = cursor.fetchall()

        return [
            {
                "id": interest[0],
                "name": interest[1]
            }
            for interest in interests
        ]

    finally:
        cursor.close()
        connection.close()


# =========================
# GET MY INTERESTS
# =========================

@router.get("/me")
def get_my_interests(
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        cursor.execute(
            """
            SELECT i.id, i.name
            FROM interests i
            JOIN user_interests ui
                ON i.id = ui.interest_id
            WHERE ui.user_id = %s
            ORDER BY i.name
            """,
            (user_id,)
        )

        interests = cursor.fetchall()

        return [
            {
                "id": interest[0],
                "name": interest[1]
            }
            for interest in interests
        ]

    finally:
        cursor.close()
        connection.close()


# =========================
# SET MY INTERESTS
# =========================

@router.post("/me")
def set_my_interests(
    selection: InterestSelection,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        # Check that all supplied interests exist
        if selection.interest_ids:

            cursor.execute(
                """
                SELECT id
                FROM interests
                WHERE id = ANY(%s)
                """,
                (selection.interest_ids,)
            )

            existing_ids = {
                row[0]
                for row in cursor.fetchall()
            }

            invalid_ids = (
                set(selection.interest_ids)
                - existing_ids
            )

            if invalid_ids:
                raise HTTPException(
                    status_code=400,
                    detail=f"Invalid interest IDs: {sorted(invalid_ids)}"
                )

        # Remove existing interests
        cursor.execute(
            """
            DELETE FROM user_interests
            WHERE user_id = %s
            """,
            (user_id,)
        )

        # Add new interests
        for interest_id in selection.interest_ids:

            cursor.execute(
                """
                INSERT INTO user_interests
                    (user_id, interest_id)
                VALUES
                    (%s, %s)
                ON CONFLICT DO NOTHING
                """,
                (
                    user_id,
                    interest_id
                )
            )

        connection.commit()

        return {
            "message": "Interests updated successfully",
            "interest_ids": selection.interest_ids
        }

    finally:
        cursor.close()
        connection.close()