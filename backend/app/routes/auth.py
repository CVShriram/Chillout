from fastapi import APIRouter, HTTPException, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, EmailStr, Field
from pwdlib import PasswordHash
from datetime import datetime, timedelta, timezone, date
from typing import Optional
import os
import secrets

import jwt

from backend.app.config import is_development, jwt_secret
from backend.app.database import get_db_connection
from backend.app.mailer import (
    email_is_configured,
    send_login_code_email,
    send_password_reset_email,
)


router = APIRouter(
    prefix="/auth",
    tags=["Authentication"]
)

password_hash = PasswordHash.recommended()

security = HTTPBearer()


# =========================
# JWT SETTINGS
# =========================

# Production deployments MUST set JWT_SECRET_KEY in the environment. The
# fallback is for local development and the test suite only.
SECRET_KEY = jwt_secret()
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60


# =========================
# REQUEST MODELS
# =========================

def _calculate_age(date_of_birth: date) -> int:
    today = datetime.now().date()
    return today.year - date_of_birth.year - (
        (today.month, today.day) < (date_of_birth.month, date_of_birth.day)
    )


def _enforce_real_email(email: str) -> str:
    email = _normalised_email(email)
    # Real-account gate: require an inbox the user can receive OTPs at.
    # Production default: Gmail/Googlemail only. Dev/test can override via ALLOWED_EMAIL_DOMAINS.
    default = "*" if is_development() else "gmail.com,googlemail.com"
    allowed = os.getenv("ALLOWED_EMAIL_DOMAINS", default)
    allowed_domains = {d.strip().lower() for d in allowed.split(",") if d.strip()}
    if allowed_domains and "*" not in allowed_domains:
        domain = email.rsplit("@", 1)[-1]
        if domain not in allowed_domains:
            raise HTTPException(
                status_code=400,
                detail="Use a real Gmail address (example@gmail.com) so we can verify your account."
            )
    return email


def _enforce_adult(date_of_birth: Optional[date], terms_accepted: bool) -> None:
    if date_of_birth is None:
        raise HTTPException(status_code=400, detail="Date of birth is required. You must be 18+ to use Chillout.")
    age = _calculate_age(date_of_birth)
    if age < 18:
        raise HTTPException(status_code=403, detail="Chillout is for adults only (18+).")
    if not terms_accepted:
        raise HTTPException(status_code=400, detail="You must accept the Terms, Safety Rules, and 18+ disclaimer to continue.")


def _account_block_reason(row) -> Optional[str]:
    # row indexes depend on query; helper expects (account_status, suspension_reason)
    status = (row[0] or "active").lower()
    if status == "banned":
        return row[1] or "This account has been banned for repeated reports or safety violations."
    if status == "suspended":
        return row[1] or "This account is suspended while reports are reviewed."
    return None


class RegisterRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: EmailStr
    password: str = Field(min_length=6)
    date_of_birth: Optional[date] = None
    terms_accepted: bool = False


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


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    email: EmailStr
    code: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")
    new_password: str = Field(min_length=6)


class RequestOtpRequest(BaseModel):
    email: EmailStr
    name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    date_of_birth: Optional[date] = None
    terms_accepted: bool = False


class VerifyOtpRequest(BaseModel):
    email: EmailStr
    code: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")
    date_of_birth: Optional[date] = None
    terms_accepted: bool = False


class PushTokenRequest(BaseModel):
    token: str = Field(min_length=10, max_length=255)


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

def _decode_user_id(token: str) -> int:
    """Decode a bearer token and return its numeric subject."""
    payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    user_id = payload.get("sub")
    if user_id is None:
        raise HTTPException(status_code=401, detail="Invalid authentication token")
    try:
        return int(user_id)
    except (TypeError, ValueError):
        raise HTTPException(status_code=401, detail="Invalid authentication token")


def _load_account_status(user_id: int):
    connection = get_db_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            "SELECT COALESCE(account_status,'active'), suspension_reason FROM users WHERE id=%s",
            (user_id,),
        )
        return cursor.fetchone()
    finally:
        cursor.close()
        connection.close()


def get_current_user_unblocked(
    credentials: HTTPAuthorizationCredentials = Depends(security)
) -> int:
    """Authenticate a token without blocking suspended/banned accounts.

    Used only for endpoints a restricted user must still be able to read,
    such as their safety status and the reports filed against them.
    """
    try:
        user_id = _decode_user_id(credentials.credentials)
    except (jwt.ExpiredSignatureError, jwt.InvalidTokenError):
        raise HTTPException(status_code=401, detail="Invalid or expired authentication token")
    row = _load_account_status(user_id)
    if not row:
        raise HTTPException(status_code=401, detail="Invalid authentication token")
    return user_id


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security)
):
    try:
        user_id = _decode_user_id(credentials.credentials)
    except (jwt.ExpiredSignatureError, jwt.InvalidTokenError):
        raise HTTPException(status_code=401, detail="Invalid or expired authentication token")

    row = _load_account_status(user_id)
    if not row:
        raise HTTPException(status_code=401, detail="Invalid authentication token")
    reason = _account_block_reason(row)
    if reason:
        raise HTTPException(status_code=403, detail=reason)
    return user_id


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
    Suspended/banned accounts are treated as unauthenticated here.
    """

    if credentials is None:
        return None

    try:
        user_id = _decode_user_id(credentials.credentials)
    except (jwt.ExpiredSignatureError, jwt.InvalidTokenError):
        return None

    row = _load_account_status(user_id)
    if not row or _account_block_reason(row):
        return None
    return user_id


# =========================
# REGISTER
# =========================

@router.post("/register")
def register_user(user: RegisterRequest):
    email = _enforce_real_email(user.email)
    _enforce_adult(user.date_of_birth, user.terms_accepted)
    connection = get_db_connection()

    try:
        cursor = connection.cursor()
        cursor.execute("SELECT id, COALESCE(email_verified,false) FROM users WHERE lower(email)=lower(%s)", (email,))
        existing = cursor.fetchone()
        if existing:
            if existing[1]:
                raise HTTPException(status_code=400, detail="Email already registered")
            # Allow re-claiming an unverified account (OTP never completed).
            cursor.execute("DELETE FROM users WHERE id=%s AND COALESCE(email_verified,false)=false", (existing[0],))

        hashed_password = password_hash.hash(user.password)
        now = datetime.now()
        cursor.execute(
            """
            INSERT INTO users (name, email, password_hash, date_of_birth, age_verified_at, terms_accepted_at, email_verified)
            VALUES (%s, %s, %s, %s, %s, %s, false)
            RETURNING id, name, email
            """,
            (user.name.strip(), email, hashed_password, user.date_of_birth, now if _calculate_age(user.date_of_birth) >= 18 else None, now)
        )
        new_user = cursor.fetchone()
        connection.commit()

        # Send verification OTP so fake/unowned emails cannot log in.
        code = f"{secrets.randbelow(1000000):06d}"
        cursor.execute(
            """
            UPDATE users SET otp_hash=%s, otp_expires_at=%s, otp_attempts=0, otp_last_sent_at=%s WHERE id=%s
            """,
            (password_hash.hash(code), now + timedelta(minutes=LOGIN_CODE_MINUTES), now, new_user[0])
        )
        connection.commit()
        delivered = False
        try:
            delivered = send_login_code_email(email, code)
        except Exception as exc:
            print(f"Warning: verification email could not be sent: {exc}")

        result = {
            "message": "Account created. Enter the 6-digit code sent to your email to verify your account.",
            "requires_verification": True,
            "user": {"id": new_user[0], "name": new_user[1], "email": new_user[2]}
        }
        if not delivered and is_development() and not email_is_configured():
            result["dev_code"] = code
        return result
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

        cursor.execute(
            """
            SELECT id, name, email, password_hash, COALESCE(account_status,'active'), suspension_reason, COALESCE(email_verified,false)
            FROM users
            WHERE lower(email) = lower(%s)
            """,
            (user.email,)
        )

        existing_user = cursor.fetchone()

        if not existing_user:
            raise HTTPException(status_code=401, detail="Invalid email or password")

        user_id, name, email, stored_password_hash, account_status, suspension_reason, email_verified = existing_user

        if not password_hash.verify(user.password, stored_password_hash):
            raise HTTPException(status_code=401, detail="Invalid email or password")

        if account_status in ("banned", "suspended"):
            raise HTTPException(status_code=403, detail=suspension_reason or f"Account is {account_status}.")

        if not email_verified:
            raise HTTPException(status_code=403, detail="Please verify your email with a sign-in code before using password login.")

        access_token = create_access_token(user_id)

        return {
            "message": "Login successful",
            "access_token": access_token,
            "token_type": "bearer",
            "user": {"id": user_id, "name": name, "email": email}
        }

    finally:
        cursor.close()
        connection.close()


# =========================
# GET CURRENT USER PROFILE
# =========================

@router.get("/me")
def get_my_profile(
    user_id: int = Depends(get_current_user_unblocked)
):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        cursor.execute(
            """
            SELECT id, name, email, bio,
                   COALESCE(account_status,'active'),
                   suspension_reason,
                   CASE WHEN date_of_birth IS NULL OR terms_accepted_at IS NULL
                        THEN true ELSE false END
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
            "bio": user[3],
            "account_status": user[4],
            "suspension_reason": user[5],
            "requires_age_consent": user[6]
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


# =========================
# FORGOT PASSWORD / OTP RESET
# =========================

RESET_MESSAGE = "If that email is registered, a reset code has been sent."
RESET_CODE_MINUTES = 15
RESET_RESEND_SECONDS = 60
RESET_MAX_ATTEMPTS = 5

OTP_LOGIN_MESSAGE = "If that email can be used, a sign-in code has been sent."
LOGIN_CODE_MINUTES = 15
LOGIN_RESEND_SECONDS = 60
LOGIN_MAX_ATTEMPTS = 5


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest):
    """Email a short-lived six-digit code.

    The response is deliberately identical for registered and unknown emails so
    the endpoint cannot be used to enumerate accounts. In local development,
    when SMTP is not configured, the code is also returned as ``dev_code``.
    """

    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        cursor.execute(
            """
            SELECT id, otp_last_sent_at
            FROM users
            WHERE email = %s
            """,
            (payload.email,)
        )
        row = cursor.fetchone()

        if not row:
            return {"message": RESET_MESSAGE}

        user_id, last_sent_at = row
        now = datetime.now()

        # Throttle resends without revealing whether the address exists.
        if last_sent_at and (now - last_sent_at).total_seconds() < RESET_RESEND_SECONDS:
            return {"message": RESET_MESSAGE}

        code = f"{secrets.randbelow(1000000):06d}"

        cursor.execute(
            """
            UPDATE users
            SET otp_hash = %s,
                otp_expires_at = %s,
                otp_last_sent_at = %s
            WHERE id = %s
            """,
            (
                password_hash.hash(code),
                now + timedelta(minutes=RESET_CODE_MINUTES),
                now,
                user_id,
            )
        )
        connection.commit()

        delivered = False

        try:
            delivered = send_password_reset_email(payload.email, code)
        except Exception as exc:
            print(f"Warning: password reset email could not be sent: {exc}")

        result = {"message": RESET_MESSAGE}

        if (
            not delivered
            and is_development()
            and not email_is_configured()
        ):
            result["dev_code"] = code

        return result

    finally:
        cursor.close()
        connection.close()


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest):
    """Exchange a valid OTP for a new password and clear the recovery code."""

    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        cursor.execute(
            """
            SELECT id, otp_hash, otp_expires_at, otp_attempts
            FROM users
            WHERE email = %s
            """,
            (payload.email,)
        )
        row = cursor.fetchone()

        invalid = HTTPException(
            status_code=400,
            detail="Invalid or expired reset code"
        )

        if not row:
            raise invalid

        user_id, stored_hash, expires_at, attempts = row
        attempts = attempts or 0

        if (
            not stored_hash
            or not expires_at
            or expires_at < datetime.now()
            or attempts >= RESET_MAX_ATTEMPTS
        ):
            raise invalid

        if not password_hash.verify(payload.code, stored_hash):
            cursor.execute(
                """
                UPDATE users
                SET otp_attempts = otp_attempts + 1
                WHERE id = %s
                """,
                (user_id,)
            )
            connection.commit()
            raise invalid

        cursor.execute(
            """
            UPDATE users
            SET password_hash = %s,
                otp_hash = NULL,
                otp_expires_at = NULL,
                otp_attempts = 0,
                otp_last_sent_at = NULL
            WHERE id = %s
            """,
            (password_hash.hash(payload.new_password), user_id)
        )

        # Force devices to register their push token again with the new session.
        cursor.execute("DELETE FROM user_push_tokens WHERE user_id = %s", (user_id,))
        connection.commit()

        return {"message": "Password reset successfully"}

    finally:
        cursor.close()
        connection.close()



def _normalised_email(email: str) -> str:
    return email.strip().lower()


def _name_from_email(email: str) -> str:
    local = email.split("@", 1)[0]
    name = local.replace(".", " ").replace("_", " ").replace("-", " ").strip()
    return (name.title() or "Chillout User")[:100]


@router.post("/request-otp")
def request_login_otp(payload: RequestOtpRequest):
    """Email a six-digit sign-in code.

    New email addresses become accounts when the code is verified, so users can
    sign up without choosing a password. Existing accounts keep their password
    and simply receive a code for the same address.
    """

    email = _enforce_real_email(payload.email)
    connection = get_db_connection()
    cursor = connection.cursor()

    try:
        cursor.execute(
            """
            SELECT id, otp_last_sent_at, COALESCE(email_verified,false), date_of_birth, COALESCE(account_status,'active'), suspension_reason
            FROM users
            WHERE lower(email) = lower(%s)
            """,
            (email,),
        )
        row = cursor.fetchone()
        now = datetime.now()

        if row:
            user_id, last_sent_at, email_verified, dob, account_status, suspension_reason = row
            if account_status in ("banned", "suspended"):
                # Same generic response as an unknown address: no account-state oracle.
                return {"message": OTP_LOGIN_MESSAGE}
            # New/unverified accounts must prove age/terms before receiving a code.
            if not email_verified or dob is None:
                _enforce_adult(payload.date_of_birth, payload.terms_accepted)
            if last_sent_at and (now - last_sent_at).total_seconds() < LOGIN_RESEND_SECONDS:
                return {"message": OTP_LOGIN_MESSAGE}
        else:
            _enforce_adult(payload.date_of_birth, payload.terms_accepted)
            display_name = (
                payload.name.strip()
                if payload.name and payload.name.strip()
                else _name_from_email(email)
            )
            cursor.execute(
                """
                INSERT INTO users (name, email, password_hash, date_of_birth, age_verified_at, terms_accepted_at, email_verified)
                VALUES (%s, %s, %s, %s, %s, %s, false)
                RETURNING id
                """,
                (
                    display_name,
                    email,
                    password_hash.hash(secrets.token_urlsafe(32)),
                    payload.date_of_birth,
                    now,
                    now,
                ),
            )
            user_id = cursor.fetchone()[0]

        # Store age/terms for existing unverified users too.
        if payload.date_of_birth and payload.terms_accepted:
            cursor.execute(
                """UPDATE users SET date_of_birth=COALESCE(date_of_birth,%s), age_verified_at=COALESCE(age_verified_at,%s), terms_accepted_at=COALESCE(terms_accepted_at,%s) WHERE id=%s""",
                (payload.date_of_birth, now, now, user_id)
            )

        code = f"{secrets.randbelow(1000000):06d}"

        cursor.execute(
            """
            UPDATE users
            SET otp_hash = %s,
                otp_expires_at = %s,
                otp_last_sent_at = %s
            WHERE id = %s
            """,
            (password_hash.hash(code), now + timedelta(minutes=LOGIN_CODE_MINUTES), now, user_id),
        )
        connection.commit()

        delivered = False
        try:
            delivered = send_login_code_email(email, code)
        except Exception as exc:
            print(f"Warning: sign-in email could not be sent: {exc}")

        result = {"message": OTP_LOGIN_MESSAGE}
        if not delivered and is_development() and not email_is_configured():
            result["dev_code"] = code
        return result
    finally:
        cursor.close()
        connection.close()


@router.post("/verify-otp")
def verify_login_otp(payload: VerifyOtpRequest):
    """Exchange a valid sign-in code for an access token."""

    email = _enforce_real_email(payload.email)
    connection = get_db_connection()
    cursor = connection.cursor()

    try:
        cursor.execute(
            """
            SELECT id, name, email, otp_hash, otp_expires_at, otp_attempts, date_of_birth,
                   COALESCE(account_status,'active'), suspension_reason, terms_accepted_at
            FROM users
            WHERE lower(email) = lower(%s)
            """,
            (email,),
        )
        row = cursor.fetchone()
        invalid = HTTPException(status_code=400, detail="Invalid or expired sign-in code")

        if not row:
            raise invalid

        user_id, name, stored_email, stored_hash, expires_at, attempts, dob, account_status, suspension_reason, stored_terms = row
        attempts = attempts or 0

        if not stored_hash or not expires_at or expires_at < datetime.now() or attempts >= LOGIN_MAX_ATTEMPTS:
            raise invalid

        if not password_hash.verify(payload.code, stored_hash):
            cursor.execute("UPDATE users SET otp_attempts = otp_attempts + 1 WHERE id = %s", (user_id,))
            connection.commit()
            raise invalid

        if account_status in ("banned", "suspended"):
            raise HTTPException(status_code=403, detail=suspension_reason or f"Account is {account_status}.")

        # Enforce 18+ and terms at verification for first-time/legacy users.
        effective_dob = dob or payload.date_of_birth
        terms_ok = bool(payload.terms_accepted or stored_terms)
        _enforce_adult(effective_dob, terms_ok)

        now = datetime.now()
        cursor.execute(
            """
            UPDATE users
            SET otp_hash = NULL,
                otp_expires_at = NULL,
                otp_attempts = 0,
                otp_last_sent_at = NULL,
                email_verified = true,
                email_verified_at = COALESCE(email_verified_at, %s),
                date_of_birth = COALESCE(date_of_birth, %s),
                age_verified_at = COALESCE(age_verified_at, %s),
                terms_accepted_at = COALESCE(terms_accepted_at, %s)
            WHERE id = %s
            """,
            (now, effective_dob, now, now, user_id)
        )
        connection.commit()

        access_token = create_access_token(user_id)
        return {
            "message": "Login successful",
            "access_token": access_token,
            "token_type": "bearer",
            "user": {"id": user_id, "name": name, "email": stored_email},
        }
    finally:
        cursor.close()
        connection.close()


# =========================
# PUSH TOKEN REGISTRATION
# =========================

@router.post("/push-token")
def register_push_token(
    payload: PushTokenRequest,
    user_id: int = Depends(get_current_user)
):
    token = payload.token.strip()
    now = datetime.now()

    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        cursor.execute(
            """
            INSERT INTO user_push_tokens (user_id, token, created_at, updated_at)
            VALUES (%s, %s, %s, %s)
            ON CONFLICT (token) DO UPDATE
            SET user_id = EXCLUDED.user_id,
                updated_at = EXCLUDED.updated_at
            """,
            (user_id, token, now, now)
        )

        connection.commit()

        return {"message": "Push token registered"}

    finally:
        cursor.close()
        connection.close()


@router.delete("/push-token")
def remove_push_token(user_id: int = Depends(get_current_user)):
    connection = get_db_connection()

    try:
        cursor = connection.cursor()
        cursor.execute("DELETE FROM user_push_tokens WHERE user_id = %s", (user_id,))
        connection.commit()

        return {"message": "Push token removed"}

    finally:
        cursor.close()
        connection.close()