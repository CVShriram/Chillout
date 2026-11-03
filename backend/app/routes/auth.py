from fastapi import APIRouter, HTTPException, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, EmailStr, Field
from pwdlib import PasswordHash
from datetime import datetime, timedelta, timezone
from typing import Optional
import os

import jwt

from backend.app.database import get_db_connection


router = APIRouter(
    prefix="/auth",
    tags=["Authentication"]
)

password_hash = PasswordHash.recommended()

security = HTTPBearer()


# =========================
# JWT SETTINGS
# =========================

# Production deployments MUST set JWT_SECRET_KEY in the environment.
# The fallback is for local development only.
SECRET_KEY = os.getenv(
    "JWT_SECRET_KEY",
    "hangout-app-development-secret-change-later"
)
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60


# =========================
# REQUEST MODELS
# =========================

class RegisterRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: EmailStr
    password: str = Field(min_length=6)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class ProfileUpdateRequest(BaseModel):
    name: Optional[str] = Field(
        default=None,
        min_length=1,
        max_length=100
    )

    bio: Optional[str] = Field(
        default=None,
        max_length=500
    )


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1)
    new_password: str = Field(min_length=6)


# =========================
# CREATE JWT TOKEN
# =========================

def create_access_token(user_id: int):
    expire = datetime.now(timezone.utc) + timedelta(
        minutes=ACCESS_TOKEN_EXPIRE_MINUTES
    )

    payload = {
        "sub": str(user_id),
        "exp": expire
    }

    return jwt.encode(
        payload,
        SECRET_KEY,
        algorithm=ALGORITHM
    )


# =========================
# VERIFY JWT TOKEN
# =========================

def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security)
):
    token = credentials.credentials

    try:
        payload = jwt.decode(
            token,
            SECRET_KEY,
            algorithms=[ALGORITHM]
        )

        user_id = payload.get("sub")

        if user_id is None:
            raise HTTPException(
                status_code=401,
                detail="Invalid authentication token"
            )

        return int(user_id)

    except (jwt.ExpiredSignatureError, jwt.InvalidTokenError):
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired authentication token"
        )


# =========================
# OPTIONAL JWT (PUBLIC READS)
# =========================

optional_security = HTTPBearer(auto_error=False)


def get_optional_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(
        optional_security
    )
):
    """Like get_current_user, but returns None instead of 401 when no token.

    Used by public read endpoints that still personalise the response
    (e.g. the is_member / is_admin flags) when a valid token is present.
    """

    if credentials is None:
        return None

    try:
        payload = jwt.decode(
            credentials.credentials,
            SECRET_KEY,
            algorithms=[ALGORITHM]
        )

        user_id = payload.get("sub")

        if user_id is None:
            return None

        return int(user_id)

    except (jwt.ExpiredSignatureError, jwt.InvalidTokenError):
        return None


# =========================
# REGISTER
# =========================

@router.post("/register")
def register_user(user: RegisterRequest):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        # Check whether email already exists
        cursor.execute(
            "SELECT id FROM users WHERE email = %s",
            (user.email,)
        )

        if cursor.fetchone():
            raise HTTPException(
                status_code=400,
                detail="Email already registered"
            )

        # Hash password securely
        hashed_password = password_hash.hash(user.password)

        # Insert new user
        cursor.execute(
            """
            INSERT INTO users (name, email, password_hash)
            VALUES (%s, %s, %s)
            RETURNING id, name, email
            """,
            (
                user.name,
                user.email,
                hashed_password
            )
        )

        new_user = cursor.fetchone()

        connection.commit()

        return {
            "message": "User registered successfully",
            "user": {
                "id": new_user[0],
                "name": new_user[1],
                "email": new_user[2]
            }
        }

    finally:
        cursor.close()
        connection.close()


# =========================
# LOGIN
# =========================

@router.post("/login")
def login_user(user: LoginRequest):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        # Find user by email
        cursor.execute(
            """
            SELECT id, name, email, password_hash
            FROM users
            WHERE email = %s
            """,
            (user.email,)
        )

        existing_user = cursor.fetchone()

        if not existing_user:
            raise HTTPException(
                status_code=401,
                detail="Invalid email or password"
            )

        user_id, name, email, stored_password_hash = existing_user

        # Verify password
        if not password_hash.verify(
            user.password,
            stored_password_hash
        ):
            raise HTTPException(
                status_code=401,
                detail="Invalid email or password"
            )

        # Generate JWT
        access_token = create_access_token(user_id)

        return {
            "message": "Login successful",
            "access_token": access_token,
            "token_type": "bearer",
            "user": {
                "id": user_id,
                "name": name,
                "email": email
            }
        }

    finally:
        cursor.close()
        connection.close()


# =========================
# GET CURRENT USER PROFILE
# =========================

@router.get("/me")
def get_my_profile(
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        cursor.execute(
            """
            SELECT id, name, email, bio
            FROM users
            WHERE id = %s
            """,
            (user_id,)
        )

        user = cursor.fetchone()

        if not user:
            raise HTTPException(
                status_code=404,
                detail="User not found"
            )

        return {
            "id": user[0],
            "name": user[1],
            "email": user[2],
            "bio": user[3]
        }

    finally:
        cursor.close()
        connection.close()


# =========================
# UPDATE CURRENT USER PROFILE
# =========================

@router.patch("/me")
def update_my_profile(
    profile: ProfileUpdateRequest,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        # Check that the user exists
        cursor.execute(
            """
            SELECT id
            FROM users
            WHERE id = %s
            """,
            (user_id,)
        )

        if not cursor.fetchone():
            raise HTTPException(
                status_code=404,
                detail="User not found"
            )

        # Get current profile
        cursor.execute(
            """
            SELECT name, bio
            FROM users
            WHERE id = %s
            """,
            (user_id,)
        )

        current_user = cursor.fetchone()

        current_name = current_user[0]
        current_bio = current_user[1]

        # Keep existing values if they weren't provided
        new_name = (
            profile.name
            if profile.name is not None
            else current_name
        )

        new_bio = (
            profile.bio
            if profile.bio is not None
            else current_bio
        )

        # Update profile
        cursor.execute(
            """
            UPDATE users
            SET name = %s,
                bio = %s
            WHERE id = %s
            RETURNING id, name, email, bio
            """,
            (
                new_name,
                new_bio,
                user_id
            )
        )

        updated_user = cursor.fetchone()

        connection.commit()

        return {
            "message": "Profile updated successfully",
            "user": {
                "id": updated_user[0],
                "name": updated_user[1],
                "email": updated_user[2],
                "bio": updated_user[3]
            }
        }

    finally:
        cursor.close()
        connection.close()


# =========================
# CHANGE PASSWORD
# =========================

@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    user_id: int = Depends(get_current_user)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        cursor.execute(
            """
            SELECT password_hash
            FROM users
            WHERE id = %s
            """,
            (user_id,)
        )

        row = cursor.fetchone()

        if not row:
            raise HTTPException(
                status_code=404,
                detail="User not found"
            )

        stored_password_hash = row[0]

        # A wrong current password is a client error (400), not an auth
        # failure (401), so the app does not treat it as an expired session.
        if not password_hash.verify(
            payload.current_password,
            stored_password_hash
        ):
            raise HTTPException(
                status_code=400,
                detail="Current password is incorrect"
            )

        if payload.current_password == payload.new_password:
            raise HTTPException(
                status_code=400,
                detail="New password must be different from the current password"
            )

        new_password_hash = password_hash.hash(payload.new_password)

        cursor.execute(
            """
            UPDATE users
            SET password_hash = %s
            WHERE id = %s
            """,
            (new_password_hash, user_id)
        )

        connection.commit()

        return {
            "message": "Password changed successfully"
        }

    finally:
        cursor.close()
        connection.close()