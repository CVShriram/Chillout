from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.app.database import get_db_connection
from backend.app.routes.auth import router as auth_router
from backend.app.routes.interests import router as interests_router
from backend.app.routes.activities import router as activities_router


app = FastAPI(title="Hangout App API")


# =========================
# CORS
# =========================
# Required for Expo web / browser-based debugging.
# Native mobile fetch is unaffected by CORS.

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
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


# =========================
# ROOT
# =========================

@app.get("/")
def root():
    return {
        "message": "Hangout App API is running!"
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
    connection = get_db_connection()

    try:
        cursor = connection.cursor()

        cursor.execute(
            "SELECT current_database();"
        )

        database_name = cursor.fetchone()[0]

        return {
            "database": database_name,
            "status": "connected"
        }

    finally:
        cursor.close()
        connection.close()