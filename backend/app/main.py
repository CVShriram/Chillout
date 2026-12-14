from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from backend.app.config import cors_origins
from backend.app.database import get_db_connection
from backend.app.routes.auth import router as auth_router
from backend.app.routes.interests import router as interests_router
from backend.app.routes.activities import router as activities_router
from backend.app.routes.community import router as community_router
from backend.app.routes.communities import router as communities_router
from backend.app.routes.media import router as media_router
from backend.app.routes.reports import router as reports_router
from backend.app.storage import MEDIA_ROOT


app = FastAPI(title="Chillout App API")


# =========================
# CORS
# =========================
# Required for Expo web / browser-based debugging.
# Native mobile fetch is unaffected by CORS.

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins(),
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =========================
# ROUTERS
# =========================

app.include_router(auth_router)
app.include_router(interests_router)
app.include_router(activities_router)
app.include_router(community_router)
app.include_router(communities_router)
app.include_router(media_router)
app.include_router(reports_router)


# =========================
# UPLOADED MEDIA
# =========================
# Serves files written by the album endpoints from backend/uploads.

app.mount(
    "/media",
    StaticFiles(directory=str(MEDIA_ROOT)),
    name="media"
)


# =========================
# ROOT
# =========================

@app.get("/")
def root():
    return {
        "message": "Chillout App API is running!"
    }


# =========================
# HEALTH CHECK
# =========================

@app.get("/health")
def health_check():
    return {
        "status": "healthy"
    }


# =========================
# DATABASE TEST
# =========================

@app.get("/db-test")
def database_test():
    try:
        connection = get_db_connection()
    except Exception as exc:
        return {"status": "error", "detail": "Could not connect to the database.", "type": type(exc).__name__}

    try:
        cursor = connection.cursor()
        cursor.execute("SELECT current_database();")
        database_name = cursor.fetchone()[0]
        return {"database": database_name, "status": "connected"}
    finally:
        cursor.close()
        connection.close()