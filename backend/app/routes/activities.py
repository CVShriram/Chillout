from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel, Field
from typing import Optional
from datetime import datetime, timezone
import re

from backend.app.database import get_db_connection
from backend.app.routes.auth import get_current_user
from backend.app.storage import MEDIA_ROOT


router = APIRouter(
    prefix="/activities",
    tags=["Activities"]
)


# =========================
# REQUEST MODELS
# =========================

class ActivityCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: Optional[str] = None

    # Planless hangouts may omit the type; it defaults to "Hangout".
    activity_type: Optional[str] = Field(
        default=None,
        max_length=100
    )

    # Location is optional because an activity
    # can initially be created without a finalized location.
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    location_name: Optional[str] = Field(default=None, max_length=255)

    # Planless hangouts have no time yet; the group decides later.
    start_time: Optional[datetime] = None
    max_members: int = Field(default=10, ge=2, le=100)


class ActivityLocationUpdate(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    location_name: str = Field(min_length=1, max_length=255)


class ActivityScheduleUpdate(BaseModel):
    start_time: datetime


# =========================
# SAFETY: PUBLIC VENUES ONLY
# =========================

_PRIVATE_TOKEN_BLOCKLIST = {
    "apartment", "apt", "airbnb", "bungalow", "condo", "dorm", "dormitory",
    "flat", "hostel", "household", "private", "residence", "residency",
    "residential", "townhouse", "villa",
}

_PRIVATE_PHRASE_BLOCKLIST = {
    " my home", " our home", " his home", " her home", " their home",
    " at home", " home address", " private home", " family home",
    " friend s home", " friend s house", " my house", " our house",
    " his house", " her house", " their house", " house party",
    " my place", " your place", " his place", " her place", " their place",
    " friend s place", " private place", " private property",
    " private residence", " private premises", " living room", " backyard",
    " back yard", " hostel room", " dorm room",
}


def _reject_private_premises(location_name: Optional[str]) -> None:
    """Block home/residence hangouts; only public venues are allowed."""
    if not location_name:
        return
    normalised = re.sub(r"[^a-z0-9]+", " ", location_name.lower()).strip()
    tokens = set(normalised.split())
    if tokens & _PRIVATE_TOKEN_BLOCKLIST:
        raise HTTPException(
            status_code=400,
            detail="For safety, hangouts cannot be created at private homes or residences. Pick a public place (cafe, park, mall, venue).",
        )
    padded = f" {normalised} "
    if any(phrase in padded for phrase in _PRIVATE_PHRASE_BLOCKLIST):
        raise HTTPException(
            status_code=400,
            detail="For safety, hangouts cannot be created at private homes or residences. Pick a public place (cafe, park, mall, venue).",
        )


# =========================
# CREATE ACTIVITY
# =========================

@router.post("/")
def create_activity(
    activity: ActivityCreate,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        # Check that creator exists and is eligible
        cursor.execute(
            """
            SELECT id, COALESCE(email_verified,false), date_of_birth
            FROM users
            WHERE id = %s
            """,
            (user_id,)
        )
        creator = cursor.fetchone()
        if not creator:
            raise HTTPException(status_code=404, detail="User not found")
        if not creator[1] or creator[2] is None:
            raise HTTPException(status_code=403, detail="Verify your email and confirm you are 18+ before creating a hangout.")

        # Determine whether location is finalized
        location_finalized = (
            activity.latitude is not None
            and activity.longitude is not None
            and activity.location_name is not None
        )

        # Safety: block private-premises hangouts even before the location is finalized.
        _reject_private_premises(activity.location_name)

        # A hangout with no decided time yet is "planning".
        # Commas are stripped because the feed filters accept a
        # comma-separated list of types.
        activity_type = (
            " ".join((activity.activity_type or "").replace(",", " ").split())
            or "Hangout"
        )
        start_time = activity.start_time

        # Create activity
        if location_finalized:
            cursor.execute(
                """
                INSERT INTO activities (
                    creator_id,
                    title,
                    description,
                    activity_type,
                    location,
                    location_name,
                    start_time,
                    max_members,
                    location_finalized
                )
                VALUES (
                    %s,
                    %s,
                    %s,
                    %s,
                    ST_SetSRID(
                        ST_MakePoint(%s, %s),
                        4326
                    )::geography,
                    %s,
                    %s,
                    %s,
                    TRUE
                )
                RETURNING id
                """,
                (
                    user_id,
                    activity.title,
                    activity.description,
                    activity_type,
                    activity.longitude,
                    activity.latitude,
                    activity.location_name,
                    start_time,
                    activity.max_members
                )
            )

        else:
            cursor.execute(
                """
                INSERT INTO activities (
                    creator_id,
                    title,
                    description,
                    activity_type,
                    location_name,
                    start_time,
                    max_members,
                    location_finalized
                )
                VALUES (
                    %s,
                    %s,
                    %s,
                    %s,
                    %s,
                    %s,
                    %s,
                    FALSE
                )
                RETURNING id
                """,
                (
                    user_id,
                    activity.title,
                    activity.description,
                    activity_type,
                    activity.location_name,
                    start_time,
                    activity.max_members
                )
            )

        activity_id = cursor.fetchone()[0]

        # Creator automatically becomes the first member
        cursor.execute(
            """
            INSERT INTO activity_members (
                activity_id,
                user_id
            )
            VALUES (
                %s,
                %s
            )
            """,
            (
                activity_id,
                user_id
            )
        )

        connection.commit()

        return {
            "message": "Activity created successfully",
            "activity": {
                "id": activity_id,
                "title": activity.title,
                "activity_type": activity_type,
                "location_finalized": location_finalized,
                "max_members": activity.max_members,
                "is_planning": start_time is None
            }
        }

    finally:
        cursor.close()
        connection.close()


# =========================
# GET ACTIVITIES
# =========================

@router.get("/")
def get_activities(activity_type: Optional[str] = None):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        cursor.execute(
            """
            SELECT
                a.id,
                a.creator_id,
                a.title,
                a.description,
                a.activity_type,
                a.location_name,
                a.start_time,
                a.max_members,
                a.location_finalized,
                COUNT(am.user_id) AS member_count
            FROM activities a
            LEFT JOIN activity_members am
                ON a.id = am.activity_id

            WHERE (
                    %s IS NULL
                    OR LOWER(a.activity_type) = ANY(
                        string_to_array(LOWER(%s), ',')
                    )
            )

            GROUP BY
                a.id,
                a.creator_id,
                a.title,
                a.description,
                a.activity_type,
                a.location_name,
                a.start_time,
                a.max_members,
                a.location_finalized
            ORDER BY a.start_time ASC
            """,
            (
                activity_type,
                activity_type
            )
        )

        activities = cursor.fetchall()

        return [
            {
                "id": row[0],
                "creator_id": row[1],
                "title": row[2],
                "description": row[3],
                "activity_type": row[4],
                "location_name": row[5],
                "start_time": row[6],
                "max_members": row[7],
                "location_finalized": row[8],
                "member_count": row[9],
                "is_planning": row[6] is None
            }
            for row in activities
        ]

    finally:
        cursor.close()
        connection.close()


# =========================
# GET NEARBY ACTIVITIES
# =========================

@router.get("/nearby")
def get_nearby_activities(
    latitude: float,
    longitude: float,
    radius_km: float = 5,
    activity_type: Optional[str] = None
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        cursor.execute(
            """
            SELECT
                a.id,
                a.creator_id,
                a.title,
                a.description,
                a.activity_type,
                a.location_name,
                a.start_time,
                a.max_members,
                a.location_finalized,
                COUNT(am.user_id) AS member_count,
                CASE
                    WHEN a.location IS NOT NULL THEN
                        ROUND(
                            (
                                ST_Distance(
                                    a.location,
                                    ST_SetSRID(
                                        ST_MakePoint(%s, %s),
                                        4326
                                    )::geography
                                ) / 1000
                            )::numeric,
                            2
                        )
                    ELSE NULL
                END AS distance_km
            FROM activities a
            LEFT JOIN activity_members am
                ON a.id = am.activity_id

            WHERE (
                    (
                        a.location_finalized = TRUE
                        AND a.location IS NOT NULL
                        AND ST_DWithin(
                            a.location,
                            ST_SetSRID(
                                ST_MakePoint(%s, %s),
                                4326
                            )::geography,
                            %s * 1000
                        )
                    )
                    OR a.location_finalized = FALSE
                  )

              AND (
                    %s IS NULL
                    OR LOWER(a.activity_type) = ANY(
                        string_to_array(LOWER(%s), ',')
                    )
              )

            GROUP BY
                a.id,
                a.creator_id,
                a.title,
                a.description,
                a.activity_type,
                a.location_name,
                a.start_time,
                a.max_members,
                a.location_finalized,
                a.location

            ORDER BY distance_km ASC NULLS LAST, a.start_time ASC
            """,
            (
                longitude,
                latitude,
                longitude,
                latitude,
                radius_km,
                activity_type,
                activity_type
            )
        )

        activities = cursor.fetchall()

        return [
            {
                "id": row[0],
                "creator_id": row[1],
                "title": row[2],
                "description": row[3],
                "activity_type": row[4],
                "location_name": row[5],
                "start_time": row[6],
                "max_members": row[7],
                "location_finalized": row[8],
                "member_count": row[9],
                "distance_km": float(row[10]) if row[10] is not None else None,
                "is_planning": row[6] is None
            }
            for row in activities
        ]

    finally:
        cursor.close()
        connection.close()
# =========================
# EXPRESS INTEREST IN ACTIVITY
# =========================
# =========================
# ACCEPT INTEREST
# =========================

@router.post("/{activity_id}/interests/{interested_user_id}/accept")
def accept_activity_interest(
    activity_id: int,
    interested_user_id: int,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        # Check activity and verify creator.
        # FOR UPDATE serializes concurrent accepts so the
        # capacity check below cannot be raced into overbooking.
        cursor.execute(
            """
            SELECT creator_id, max_members
            FROM activities
            WHERE id = %s
            FOR UPDATE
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
        max_members = activity[1]

        if creator_id != user_id:
            raise HTTPException(
                status_code=403,
                detail="Only the activity creator can accept interests"
            )

        # Check if interest exists
        cursor.execute(
            """
            SELECT status
            FROM activity_interests
            WHERE activity_id = %s
              AND user_id = %s
            """,
            (activity_id, interested_user_id)
        )

        interest = cursor.fetchone()

        if not interest:
            raise HTTPException(
                status_code=404,
                detail="Interest not found"
            )

        if interest[0] != "pending":
            raise HTTPException(
                status_code=400,
                detail=f"Interest is already {interest[0]}"
            )

        # Check activity capacity
        cursor.execute(
            """
            SELECT COUNT(*)
            FROM activity_members
            WHERE activity_id = %s
            """,
            (activity_id,)
        )

        member_count = cursor.fetchone()[0]

        if member_count >= max_members:
            raise HTTPException(
                status_code=400,
                detail="Activity is already full"
            )

        # Mark interest as accepted
        cursor.execute(
            """
            UPDATE activity_interests
            SET status = 'accepted'
            WHERE activity_id = %s
              AND user_id = %s
            """,
            (activity_id, interested_user_id)
        )

        # Add user to activity members
        cursor.execute(
            """
            INSERT INTO activity_members (activity_id, user_id)
            VALUES (%s, %s)
            ON CONFLICT (activity_id, user_id) DO NOTHING
            """,
            (activity_id, interested_user_id)
        )

        connection.commit()

        return {
            "message": "Interest accepted successfully",
            "activity_id": activity_id,
            "user_id": interested_user_id,
            "status": "accepted"
        }

    finally:
        cursor.close()
        connection.close()
# =========================
# REJECT INTEREST
# =========================

@router.post("/{activity_id}/interests/{interested_user_id}/reject")
def reject_activity_interest(
    activity_id: int,
    interested_user_id: int,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        # Check activity and verify creator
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

        if creator_id != user_id:
            raise HTTPException(
                status_code=403,
                detail="Only the activity creator can reject interests"
            )

        # Check if interest exists
        cursor.execute(
            """
            SELECT status
            FROM activity_interests
            WHERE activity_id = %s
              AND user_id = %s
            """,
            (activity_id, interested_user_id)
        )

        interest = cursor.fetchone()

        if not interest:
            raise HTTPException(
                status_code=404,
                detail="Interest not found"
            )

        if interest[0] != "pending":
            raise HTTPException(
                status_code=400,
                detail=f"Interest is already {interest[0]}"
            )

        # Mark interest as rejected
        cursor.execute(
            """
            UPDATE activity_interests
            SET status = 'rejected'
            WHERE activity_id = %s
              AND user_id = %s
            """,
            (activity_id, interested_user_id)
        )

        connection.commit()

        return {
            "message": "Interest rejected successfully",
            "activity_id": activity_id,
            "user_id": interested_user_id,
            "status": "rejected"
        }

    finally:
        cursor.close()
        connection.close()
@router.post("/{activity_id}/interest")
def express_interest(
    activity_id: int,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        # Get activity details
        cursor.execute(
            """
            SELECT creator_id, max_members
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

        # Creator cannot express interest in their own activity
        if creator_id == user_id:
            raise HTTPException(
                status_code=400,
                detail="You cannot express interest in your own activity"
            )

        # Check whether user is already a member
        cursor.execute(
            """
            SELECT 1
            FROM activity_members
            WHERE activity_id = %s
              AND user_id = %s
            """,
            (
                activity_id,
                user_id
            )
        )

        if cursor.fetchone():
            raise HTTPException(
                status_code=400,
                detail="You are already a member of this activity"
            )

        # Check whether an interest already exists
        cursor.execute(
            """
            SELECT status
            FROM activity_interests
            WHERE activity_id = %s
              AND user_id = %s
            """,
            (
                activity_id,
                user_id
            )
        )

        existing_interest = cursor.fetchone()

        if existing_interest:

            status = existing_interest[0]

            if status == "pending":
                raise HTTPException(
                    status_code=400,
                    detail="You have already expressed interest in this activity"
                )

            if status == "accepted":
                # Accepted AND still a member: nothing to request.
                # Accepted but membership was removed (user left):
                # fall through and allow a fresh pending request.
                cursor.execute(
                    """
                    SELECT 1
                    FROM activity_members
                    WHERE activity_id = %s
                      AND user_id = %s
                    """,
                    (
                        activity_id,
                        user_id
                    )
                )

                if cursor.fetchone():
                    raise HTTPException(
                        status_code=400,
                        detail="Your interest has already been accepted"
                    )

            # Previously rejected, or re-joining after leaving:
            # reset the interest back to pending.
            cursor.execute(
                """
                UPDATE activity_interests
                SET status = 'pending',
                    created_at = CURRENT_TIMESTAMP
                WHERE activity_id = %s
                  AND user_id = %s
                """,
                (
                    activity_id,
                    user_id
                )
            )

        else:

            # Create new interest
            cursor.execute(
                """
                INSERT INTO activity_interests (
                    activity_id,
                    user_id,
                    status
                )
                VALUES (
                    %s,
                    %s,
                    'pending'
                )
                """,
                (
                    activity_id,
                    user_id
                )
            )

        connection.commit()

        return {
            "message": "Interest expressed successfully",
            "activity_id": activity_id,
            "status": "pending"
        }

    finally:
        cursor.close()
        connection.close()
# =========================
# GET PEOPLE INTERESTED IN ACTIVITY
# =========================

@router.get("/{activity_id}/interests")
def get_activity_interests(
    activity_id: int,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        # Check activity and verify that the current user is the creator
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

        if creator_id != user_id:
            raise HTTPException(
                status_code=403,
                detail="Only the activity creator can view interested users"
            )

        # Get users who expressed interest
        cursor.execute(
            """
            SELECT
                u.id,
                u.name,
                ai.status,
                ai.created_at
            FROM activity_interests ai
            JOIN users u
                ON u.id = ai.user_id
            WHERE ai.activity_id = %s
              AND ai.status = 'pending'
            ORDER BY ai.created_at ASC
            """,
            (activity_id,)
        )

        interests = cursor.fetchall()

        return [
            {
                "user_id": row[0],
                "name": row[1],
                "status": row[2],
                "created_at": row[3]
            }
            for row in interests
        ]

    finally:
        cursor.close()
        connection.close()
# =========================
# RECOMMENDED USERS
# =========================

@router.get("/{activity_id}/recommended-users")
def get_recommended_users(
    activity_id: int,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        # Get the activity type
        cursor.execute(
            """
            SELECT activity_type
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

        activity_type = activity[0]

        # Find users whose interests match the activity type
        # Exclude:
        # 1. The current user
        # 2. Users already in the activity
        cursor.execute(
            """
            SELECT DISTINCT
                u.id,
                u.name
            FROM users u
            JOIN user_interests ui
                ON u.id = ui.user_id
            JOIN interests i
                ON i.id = ui.interest_id
            WHERE LOWER(i.name) = LOWER(%s)
              AND u.id != %s
              AND u.id NOT IN (
                  SELECT user_id
                  FROM activity_members
                  WHERE activity_id = %s
              )
            ORDER BY u.name
            """,
            (
                activity_type,
                user_id,
                activity_id
            )
        )

        users = cursor.fetchall()

        return [
            {
                "id": row[0],
                "name": row[1]
            }
            for row in users
        ]

    finally:
        cursor.close()
        connection.close()

# =========================
# GET MY HANGOUTS
# =========================
# NOTE: start_time is stored as timestamp-without-time-zone in UTC
# (the mobile client always sends ISO-8601 UTC strings), so past/future
# comparisons use (NOW() AT TIME ZONE 'UTC').

@router.get("/me")
def get_my_activities(user_id: int = Depends(get_current_user)):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        # Hangouts I created that have not started yet
        cursor.execute(
            """
            SELECT
                a.id,
                a.title,
                a.description,
                a.activity_type,
                a.location_name,
                a.start_time,
                a.max_members,
                COUNT(DISTINCT am.user_id) AS member_count,
                COUNT(DISTINCT CASE WHEN ai.status = 'pending' THEN ai.user_id END) AS pending_count
            FROM activities a
            LEFT JOIN activity_members am
                ON a.id = am.activity_id
            LEFT JOIN activity_interests ai
                ON a.id = ai.activity_id
            WHERE a.creator_id = %s
              AND (
                    a.start_time IS NULL
                    OR a.start_time >= (NOW() AT TIME ZONE 'UTC')
                  )
            GROUP BY
                a.id, a.title, a.description, a.activity_type,
                a.location_name, a.start_time, a.max_members
            ORDER BY a.start_time ASC NULLS FIRST
            """,
            (user_id,)
        )

        created = cursor.fetchall()

        # Upcoming hangouts I joined as a member (not the creator)
        cursor.execute(
            """
            SELECT
                a.id,
                a.creator_id,
                a.title,
                a.description,
                a.activity_type,
                a.location_name,
                a.start_time,
                a.max_members,
                COUNT(DISTINCT am2.user_id) AS member_count
            FROM activity_members am
            JOIN activities a
                ON a.id = am.activity_id
            LEFT JOIN activity_members am2
                ON a.id = am2.activity_id
            WHERE am.user_id = %s
              AND a.creator_id <> %s
              AND (
                    a.start_time IS NULL
                    OR a.start_time >= (NOW() AT TIME ZONE 'UTC')
                  )
            GROUP BY
                a.id, a.creator_id, a.title, a.description,
                a.activity_type, a.location_name, a.start_time, a.max_members
            ORDER BY a.start_time ASC NULLS FIRST
            """,
            (user_id, user_id)
        )

        joined = cursor.fetchall()

        # Pending requests from other people, on hangouts I created
        cursor.execute(
            """
            SELECT
                ai.activity_id,
                ai.user_id,
                u.name,
                a.title,
                a.activity_type,
                a.start_time,
                ai.created_at
            FROM activity_interests ai
            JOIN activities a
                ON a.id = ai.activity_id
            JOIN users u
                ON u.id = ai.user_id
            WHERE a.creator_id = %s
              AND ai.status = 'pending'
            ORDER BY ai.created_at ASC
            """,
            (user_id,)
        )

        incoming_requests = cursor.fetchall()

        # My own pending requests, on hangouts created by other people
        cursor.execute(
            """
            SELECT
                ai.activity_id,
                a.title,
                a.activity_type,
                a.start_time,
                ai.status
            FROM activity_interests ai
            JOIN activities a
                ON a.id = ai.activity_id
            WHERE ai.user_id = %s
              AND ai.status = 'pending'
              AND a.creator_id <> %s
            ORDER BY ai.created_at ASC
            """,
            (user_id, user_id)
        )

        pending_requests = cursor.fetchall()

        # Hangouts I hosted or joined that have already started
        cursor.execute(
            """
            SELECT
                a.id,
                a.creator_id,
                a.title,
                a.description,
                a.activity_type,
                a.location_name,
                a.start_time,
                a.max_members,
                COUNT(DISTINCT am2.user_id) AS member_count
            FROM activities a
            JOIN (
                SELECT activity_id
                FROM activity_members
                WHERE user_id = %s

                UNION

                SELECT id
                FROM activities
                WHERE creator_id = %s
            ) mine
                ON mine.activity_id = a.id
            LEFT JOIN activity_members am2
                ON a.id = am2.activity_id
            WHERE a.start_time < (NOW() AT TIME ZONE 'UTC')
            GROUP BY
                a.id, a.creator_id, a.title, a.description,
                a.activity_type, a.location_name, a.start_time, a.max_members
            ORDER BY a.start_time DESC
            """,
            (user_id, user_id)
        )

        past_rows = cursor.fetchall()

        return {
            "created": [{
                "id": r[0],
                "title": r[1],
                "description": r[2],
                "activity_type": r[3],
                "location_name": r[4],
                "start_time": r[5],
                "max_members": r[6],
                "member_count": r[7],
                "pending_count": r[8],
                "is_planning": r[5] is None
            } for r in created],

            "joined": [{
                "id": r[0],
                "creator_id": r[1],
                "title": r[2],
                "description": r[3],
                "activity_type": r[4],
                "location_name": r[5],
                "start_time": r[6],
                "max_members": r[7],
                "member_count": r[8],
                "is_planning": r[6] is None
            } for r in joined],

            "incoming_requests": [{
                "activity_id": r[0],
                "user_id": r[1],
                "user_name": r[2],
                "activity_title": r[3],
                "activity_type": r[4],
                "start_time": r[5],
                "created_at": r[6]
            } for r in incoming_requests],

            "pending_requests": [{
                "activity_id": r[0],
                "activity_title": r[1],
                "activity_type": r[2],
                "start_time": r[3],
                "status": r[4]
            } for r in pending_requests],

            "past": [{
                "id": r[0],
                "creator_id": r[1],
                "title": r[2],
                "description": r[3],
                "activity_type": r[4],
                "location_name": r[5],
                "start_time": r[6],
                "max_members": r[7],
                "member_count": r[8],
                "role": "creator" if r[1] == user_id else "member"
            } for r in past_rows]
        }

    finally:
        cursor.close()
        connection.close()


@router.get("/{activity_id}")
def get_activity(activity_id: int):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        cursor.execute(
            """
            SELECT
                a.id,
                a.creator_id,
                a.title,
                a.description,
                a.activity_type,
                a.location_name,
                a.start_time,
                a.max_members,
                a.location_finalized,
                COUNT(am.user_id) AS member_count,
                u.name AS creator_name
            FROM activities a
            LEFT JOIN activity_members am
                ON a.id = am.activity_id
            LEFT JOIN users u
                ON u.id = a.creator_id
            WHERE a.id = %s
            GROUP BY
                a.id,
                a.creator_id,
                a.title,
                a.description,
                a.activity_type,
                a.location_name,
                a.start_time,
                a.max_members,
                a.location_finalized,
                u.name
            """,
            (activity_id,)
        )

        activity = cursor.fetchone()

        if not activity:
            raise HTTPException(
                status_code=404,
                detail="Activity not found"
            )

        return {
            "id": activity[0],
            "creator_id": activity[1],
            "title": activity[2],
            "description": activity[3],
            "activity_type": activity[4],
            "location_name": activity[5],
            "start_time": activity[6],
            "max_members": activity[7],
            "location_finalized": activity[8],
            "member_count": activity[9],
            "creator_name": activity[10],
            "is_planning": activity[6] is None
        }

    finally:
        cursor.close()
        connection.close()


# =========================
# FINALIZE / UPDATE LOCATION
# =========================

@router.patch("/{activity_id}/location")
def update_activity_location(
    activity_id: int,
    location: ActivityLocationUpdate,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        # Only the creator can finalize the location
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

        if activity[0] != user_id:
            raise HTTPException(
                status_code=403,
                detail="Only the activity creator can update the location"
            )

        _reject_private_premises(location.location_name)

        cursor.execute(
            """
            UPDATE activities
            SET
                location = ST_SetSRID(
                    ST_MakePoint(%s, %s),
                    4326
                )::geography,
                location_name = %s,
                location_finalized = TRUE
            WHERE id = %s
            RETURNING id, location_name, location_finalized
            """,
            (
                location.longitude,
                location.latitude,
                location.location_name,
                activity_id
            )
        )

        updated_activity = cursor.fetchone()

        connection.commit()

        return {
            "message": "Activity location finalized",
            "activity": {
                "id": updated_activity[0],
                "location_name": updated_activity[1],
                "location_finalized": updated_activity[2]
            }
        }

    finally:
        cursor.close()
        connection.close()


# =========================
# SET / UPDATE START TIME
# =========================

@router.patch("/{activity_id}/schedule")
def update_activity_schedule(
    activity_id: int,
    schedule: ActivityScheduleUpdate,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        # Only the creator can set or change the time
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

        if activity[0] != user_id:
            raise HTTPException(
                status_code=403,
                detail="Only the activity creator can update the schedule"
            )

        when = schedule.start_time

        # Naive datetimes are treated as UTC (the column stores UTC).
        if when.tzinfo is None:
            when = when.replace(tzinfo=timezone.utc)

        if when <= datetime.now(timezone.utc):
            raise HTTPException(
                status_code=400,
                detail="The start time must be in the future"
            )

        stored_start_time = when.astimezone(timezone.utc).replace(
            tzinfo=None
        )

        cursor.execute(
            """
            UPDATE activities
            SET start_time = %s
            WHERE id = %s
            RETURNING id, start_time
            """,
            (stored_start_time, activity_id)
        )

        updated_activity = cursor.fetchone()

        connection.commit()

        return {
            "message": "Hangout schedule updated",
            "activity": {
                "id": updated_activity[0],
                "start_time": updated_activity[1],
                "is_planning": updated_activity[1] is None
            }
        }

    finally:
        cursor.close()
        connection.close()


# =========================
# JOIN ACTIVITY
# =========================

@router.post("/{activity_id}/join")
def join_activity(
    activity_id: int,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        # Get activity capacity.
        # FOR UPDATE serializes concurrent joins so the
        # capacity check cannot be raced into overbooking.
        cursor.execute(
            """
            SELECT max_members
            FROM activities
            WHERE id = %s
            FOR UPDATE
            """,
            (activity_id,)
        )

        activity = cursor.fetchone()

        if not activity:
            raise HTTPException(
                status_code=404,
                detail="Activity not found"
            )

        max_members = activity[0]

        # Check if already a member
        cursor.execute(
            """
            SELECT 1
            FROM activity_members
            WHERE activity_id = %s
              AND user_id = %s
            """,
            (
                activity_id,
                user_id
            )
        )

        if cursor.fetchone():
            raise HTTPException(
                status_code=400,
                detail="You are already a member of this activity"
            )

        # Count members
        cursor.execute(
            """
            SELECT COUNT(*)
            FROM activity_members
            WHERE activity_id = %s
            """,
            (activity_id,)
        )

        member_count = cursor.fetchone()[0]

        if member_count >= max_members:
            raise HTTPException(
                status_code=400,
                detail="Activity is full"
            )

        # Add member
        cursor.execute(
            """
            INSERT INTO activity_members (
                activity_id,
                user_id
            )
            VALUES (
                %s,
                %s
            )
            """,
            (
                activity_id,
                user_id
            )
        )

        connection.commit()

        return {
            "message": "Joined activity successfully",
            "activity_id": activity_id
        }

    finally:
        cursor.close()
        connection.close()


# =========================
# LEAVE ACTIVITY
# =========================

@router.delete("/{activity_id}/leave")
def leave_activity(
    activity_id: int,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        # Check membership
        cursor.execute(
            """
            SELECT 1
            FROM activity_members
            WHERE activity_id = %s
              AND user_id = %s
            """,
            (
                activity_id,
                user_id
            )
        )

        if not cursor.fetchone():
            raise HTTPException(
                status_code=400,
                detail="You are not a member of this activity"
            )

        # Prevent creator from leaving their own activity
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

        if activity[0] == user_id:
            raise HTTPException(
                status_code=400,
                detail="The creator cannot leave their own activity"
            )

        cursor.execute(
            """
            DELETE FROM activity_members
            WHERE activity_id = %s
              AND user_id = %s
            """,
            (
                activity_id,
                user_id
            )
        )

        connection.commit()

        return {
            "message": "Left activity successfully",
            "activity_id": activity_id
        }

    finally:
        cursor.close()
        connection.close()


# =========================
# CANCEL ACTIVITY (HOST ONLY)
# =========================

@router.delete("/{activity_id}")
def cancel_activity(
    activity_id: int,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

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

        if activity[0] != user_id:
            raise HTTPException(
                status_code=403,
                detail="Only the host can cancel this hangout"
            )

        cursor.execute(
            """
            SELECT url
            FROM activity_media
            WHERE activity_id = %s
            """,
            (activity_id,)
        )

        stored_urls = [row[0] for row in cursor.fetchall()]

        # Deleting the activity cascades to members, chat, polls, album rows
        # and checklist items (all FKs are ON DELETE CASCADE).
        cursor.execute(
            "DELETE FROM activities WHERE id = %s",
            (activity_id,)
        )

        connection.commit()

        # Best-effort removal of the album files on disk.
        for stored in stored_urls:
            if stored and stored.startswith("/media/"):
                target = MEDIA_ROOT / stored[len("/media/"):]

                try:
                    target.unlink(missing_ok=True)
                except OSError:
                    pass

        return {
            "message": "Hangout cancelled",
            "activity_id": activity_id
        }

    finally:
        cursor.close()
        connection.close()