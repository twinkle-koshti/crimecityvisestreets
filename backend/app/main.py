import os
import re
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, HTTPException, Query, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field

from . import analytics, db
from .ml import inference

VERSION = "1.1.0"
GAME_NAME = "Crime City: Vice Streets"
PLAYER_KEY_RE = re.compile(r"^[A-Za-z0-9_.:-]{1,64}$")

# Browser origins allowed to call the API.
# - Production frontend (Cloudflare Pages)
# - Local development servers used by start.bat / npm run dev / npm run preview
# Extra origins can be appended at deploy time with a comma-separated
# CORS_ALLOW_ORIGINS environment variable (never needed for secrets).
PRODUCTION_ORIGINS = ("https://crimecityvisestreets.pages.dev",)
LOCAL_DEV_ORIGINS = (
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
)
# Loopback + private LAN ranges (any port) so local multiplayer testing from a
# phone/another PC on the same network keeps working.
LOCAL_DEV_ORIGIN_REGEX = (
    r"^https?://(?:localhost|127\.0\.0\.1|\[::1\]"
    r"|10(?:\.\d{1,3}){3}"
    r"|192\.168(?:\.\d{1,3}){2}"
    r"|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2})(?::\d+)?$"
)


def cors_origins() -> list[str]:
    origins = list(PRODUCTION_ORIGINS) + list(LOCAL_DEV_ORIGINS)
    extra = os.environ.get("CORS_ALLOW_ORIGINS", "")
    for item in extra.split(","):
        origin = item.strip().rstrip("/")
        if origin and origin not in origins:
            origins.append(origin)
    return origins


def _validate_key(player_key: str) -> str:
    if not PLAYER_KEY_RE.match(player_key or ""):
        raise HTTPException(status_code=400, detail="Invalid player key")
    return player_key


@asynccontextmanager
async def lifespan(_app: FastAPI):
    db.init_db()
    db.log_event("server_started")
    yield
    db.log_event("server_stopped")


app = FastAPI(
    title=f"{GAME_NAME} API",
    description="Local player progress, rewards, unlocks and mission records for Crime City: Vice Streets.",
    version=VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins(),
    allow_origin_regex=LOCAL_DEV_ORIGIN_REGEX,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
    max_age=600,
)


class ProfileUpdate(BaseModel):
    model_config = ConfigDict(extra="ignore")

    selected_character: str | None = Field(default=None, max_length=24)
    unlock_character: str | None = Field(default=None, max_length=24)
    settings: dict | None = None


class RunSubmit(BaseModel):
    model_config = ConfigDict(extra="ignore")

    player_key: str = Field(min_length=1, max_length=64)
    level_id: int = Field(ge=1, le=db.MAX_LEVEL)
    character_id: str = Field(default="kestrel", max_length=24)
    completed: bool = False
    time_s: float = Field(default=0, ge=0, le=3600)
    takedowns: int = Field(default=0, ge=0, le=50)
    coins_collected: int = Field(default=0, ge=0, le=500)
    gems_collected: int = Field(default=0, ge=0, le=100)
    alerts: int = Field(default=0, ge=0, le=1000)
    rating: str = Field(default="B", max_length=2)
    # Gameplay telemetry collected by the client. Optional so older clients
    # and previously recorded runs remain valid.
    survival_s: float | None = Field(default=None, ge=0, le=3600)
    guard_encounters: int = Field(default=0, ge=0, le=1000)
    takedown_attempts: int = Field(default=0, ge=0, le=2000)
    takedown_hits: int = Field(default=0, ge=0, le=2000)
    ability_uses: int = Field(default=0, ge=0, le=2000)
    damage_taken: int = Field(default=0, ge=0, le=100000)
    deaths: int = Field(default=0, ge=0, le=100)
    objective_type: str = Field(default="", max_length=32)
    mission_timed: bool = False
    applied_difficulty: str = Field(default="standard", max_length=16)
    difficulty_multiplier: float = Field(default=1.0, ge=0.5, le=2.0)
    adaptive_applied: bool = False
    failure_cause: str = Field(default="", max_length=24)
    is_tutorial: bool = False
    client_version: str = Field(default="", max_length=24)

    @property
    def safe_player_key(self) -> str:
        return _validate_key(self.player_key)


class PredictRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    player_key: str | None = Field(default=None, max_length=64)
    level_id: int | None = Field(default=None, ge=1, le=db.MAX_LEVEL)
    character_id: str | None = Field(default=None, max_length=24)
    objective_type: str = Field(default="eliminate", max_length=32)
    mission_timed: bool = False
    mission_tier: int | None = Field(default=None, ge=1, le=10)
    features: dict | None = None


@app.get("/")
def root():
    return {
        "service": GAME_NAME,
        "game": GAME_NAME,
        "version": VERSION,
        "docs": "/docs",
        "health": "/api/health",
    }


@app.get("/api/health")
def health():
    try:
        events = db.count_events()
        runs = db.run_count()
        database = "ok"
    except Exception:
        events = 0
        runs = 0
        database = "error"
    model = inference.model_info()
    return {
        "status": "ok" if database == "ok" else "degraded",
        "service": GAME_NAME,
        "version": VERSION,
        "database": database,
        "server_events": events,
        "recorded_runs": runs,
        "ml_model_loaded": bool(model.get("model_loaded")),
        "ml_dataset_origin": model.get("dataset_origin"),
        "time": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/hunter/profile/{player_key}")
def get_hunter_profile(player_key: str):
    key = _validate_key(player_key)
    return db.get_profile(key)


@app.put("/api/hunter/profile/{player_key}")
def update_hunter_profile(player_key: str, body: ProfileUpdate):
    key = _validate_key(player_key)
    try:
        return db.update_profile(
            key,
            selected_character=body.selected_character,
            unlock_character=body.unlock_character,
            settings=body.settings,
        )
    except db.ProfileError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/hunter/run")
def submit_hunter_run(body: RunSubmit):
    key = body.safe_player_key
    try:
        profile = db.record_run(key, body.model_dump())
    except db.ProfileError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    response = {"accepted": True, "profile": profile}
    # Inference is integrated into this active endpoint: the freshly updated
    # history immediately produces the recommendation for the next mission.
    try:
        next_level = min(db.MAX_LEVEL, int(body.level_id) + 1)
        response["adaptive"] = inference.recommend_for_player(
            key,
            level_id=next_level,
            character_id=profile.get("selected_character"),
            objective_type=body.objective_type or "eliminate",
            mission_timed=bool(body.mission_timed),
            persist=True,
        )
    except Exception as exc:  # never fail a saved run because analytics/ML failed
        response["adaptive"] = {
            "available": False,
            "reason": f"recommendation_unavailable: {type(exc).__name__}",
        }
    return response


# ---------------------------------------------------------------- analytics
#
# All analytics are computed from real rows in hunter_runs. Empty databases
# return {"available": false, "reason": ...} rather than fabricated metrics.


@app.get("/api/analytics/summary")
def analytics_summary():
    return analytics.summary()


@app.get("/api/analytics/dataset")
def analytics_dataset():
    return analytics.dataset_overview()


@app.get("/api/analytics/missions")
def analytics_missions(limit: int = Query(default=100, ge=1, le=100)):
    return analytics.missions(limit=limit)


@app.get("/api/analytics/trends")
def analytics_trends(days: int = Query(default=14, ge=1, le=90)):
    return analytics.trends(days=days)


@app.get("/api/analytics/difficulty")
def analytics_difficulty():
    return analytics.difficulty_distribution()


@app.get("/api/analytics/survival")
def analytics_survival():
    return analytics.survival_analysis()


@app.get("/api/analytics/abilities")
def analytics_abilities():
    return analytics.ability_analysis()


@app.get("/api/analytics/retention")
def analytics_retention():
    return analytics.retention_analysis()


@app.get("/api/analytics/segments")
def analytics_segments():
    return analytics.segments()


@app.get("/api/analytics/export.csv")
def analytics_export():
    return Response(
        content=analytics.export_csv(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=crime_city_runs.csv"},
    )


# ------------------------------------------------------------------------ ML


@app.get("/api/ml/model")
def ml_model():
    return inference.model_info()


@app.post("/api/ml/predict")
def ml_predict(body: PredictRequest):
    if body.player_key and body.level_id:
        key = _validate_key(body.player_key)
        return inference.recommend_for_player(
            key,
            level_id=body.level_id,
            character_id=body.character_id,
            objective_type=body.objective_type,
            mission_timed=body.mission_timed,
            mission_tier=body.mission_tier,
            persist=False,
        )
    return inference.predict_features(body.features)


@app.get("/api/ml/recommend/{player_key}")
def ml_recommend(
    player_key: str,
    level_id: int = Query(default=1, ge=1, le=db.MAX_LEVEL),
    character_id: str | None = Query(default=None, max_length=24),
    objective_type: str = Query(default="eliminate", max_length=32),
    mission_timed: bool = False,
    mission_tier: int | None = Query(default=None, ge=1, le=10),
):
    key = _validate_key(player_key)
    return inference.recommend_for_player(
        key,
        level_id=level_id,
        character_id=character_id,
        objective_type=objective_type,
        mission_timed=mission_timed,
        mission_tier=mission_tier,
        persist=True,
    )
