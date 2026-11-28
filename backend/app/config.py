"""Deployment configuration shared by backend modules.

Development defaults keep local runs and the test suite simple. Production
settings fail fast so a deployed API never silently uses a public JWT secret or
an unrestricted CORS policy.
"""

import os
from typing import List

DEV_ENVIRONMENTS = {"dev", "development", "local"}
PRODUCTION_ENVIRONMENTS = {"prod", "production"}

DEVELOPMENT_JWT_SECRET = "hangout-app-development-secret-change-later"


def app_env() -> str:
    return os.getenv("APP_ENV", "development").strip().lower()


def is_production() -> bool:
    return app_env() in PRODUCTION_ENVIRONMENTS


def is_development() -> bool:
    return app_env() in DEV_ENVIRONMENTS


def jwt_secret() -> str:
    """Return the signing secret, rejecting unsafe production configuration."""

    configured = os.getenv("JWT_SECRET_KEY", "").strip()

    if configured:
        if is_production() and (
            configured == DEVELOPMENT_JWT_SECRET or len(configured) < 32
        ):
            raise RuntimeError(
                "JWT_SECRET_KEY must be a unique random secret of at least "
                "32 characters when APP_ENV=production"
            )

        return configured

    if is_production():
        raise RuntimeError(
            "JWT_SECRET_KEY is required when APP_ENV=production"
        )

    return DEVELOPMENT_JWT_SECRET


def cors_origins() -> List[str]:
    """Return explicit CORS origins, requiring an explicit list in production."""

    configured = os.getenv("ALLOWED_ORIGINS", "").strip()

    if configured:
        origins = [origin.strip() for origin in configured.split(",") if origin.strip()]
        return origins or ["*"]

    if is_production():
        raise RuntimeError(
            "ALLOWED_ORIGINS is required when APP_ENV=production "
            "(use '*' only if the API is called exclusively by native apps)"
        )

    return ["*"]
