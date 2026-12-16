import re
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field

from . import db

VERSION = "1.0.0"
GAME_NAME = "Crime City: Vice Streets"
PLAYER_KEY_RE = re.compile(r"^[A-Za-z0-9_.:-]{1,64}$")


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
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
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

    @property
    def safe_player_key(self) -> str:
        return _validate_key(self.player_key)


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
        database = "ok"
    except Exception:
        events = 0
        database = "error"
    return {
        "status": "ok" if database == "ok" else "degraded",
        "service": GAME_NAME,
        "version": VERSION,
        "database": database,
        "server_events": events,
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
    return {"accepted": True, "profile": profile}
