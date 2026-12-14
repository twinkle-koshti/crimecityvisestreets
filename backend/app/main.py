import json
import math
import re
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator

from . import db

# Arena is 70x70 units, so the playable half-size (inside walls) is about 33.
ARENA_LIMIT = 33.0
MAX_SPEED = 14.0  # max horizontal units per second the server accepts (run is 7.5)
STATE_MIN_INTERVAL = 1 / 20  # drop state updates faster than 20 per second
ATTACK_COOLDOWNS = {"melee": 0.35, "projectile": 0.7, "special": 4.5}
ATTACK_RANGE = {"melee": 2.6, "special": 6.0}
ATTACK_DAMAGE = {"melee": 12, "special": 22}
VALID_ANIMS = {"idle", "walk", "run", "jump", "attack", "shoot", "special", "hurt", "dead"}

_NAME_RE = re.compile(r"[^A-Za-z0-9 _-]")


def clean_name(raw, limit: int = 16) -> str:
    if not isinstance(raw, str):
        return "Hero"
    name = _NAME_RE.sub("", raw).strip()[:limit]
    return name or "Hero"


class MatchReport(BaseModel):
    player_id: str = Field(min_length=1, max_length=64)
    player_name: str = Field(min_length=1, max_length=24)
    score: int = Field(ge=0, le=1_000_000)
    kills: int = Field(ge=0, le=10_000)
    duration_s: float = Field(ge=5, le=7200)

    @field_validator("player_name")
    @classmethod
    def sanitize_name(cls, v: str) -> str:
        return clean_name(v)


VALID_MODES = {"story", "survival", "boss", "training", "multiplayer"}
VALID_MISSION_TYPES = {
    "eliminate",
    "survive",
    "protect",
    "boss",
    "training",
    "decision",
    "clues",
    "collectCores",
    "fuse",
}
VALID_UPGRADES = {"overcharge_punch", "rapid_bolt", "plasma_nova", "nano_plating"}
VALID_ACHIEVEMENTS = {
    "first_blood",
    "void_hunter",
    "boss_slayer",
    "last_stand",
    "untouchable",
    "guardian",
    "field_medic",
    "rising_star",
    "chapter_two",
    "veteran",
    "campaign_start",
    "rescue_hero",
    "time_detective",
    "core_tech",
    "champion",
}
_CTRL_RE = re.compile(r"[\x00-\x1f\x7f]")


class RunMission(BaseModel):
    type: str = Field(default="unknown", max_length=20)
    title: str = Field(default="Mission", max_length=60)
    xp: int = Field(default=0, ge=0, le=500)
    completed: bool = False

    @field_validator("type")
    @classmethod
    def sanitize_type(cls, v: str) -> str:
        return v if v in VALID_MISSION_TYPES else "unknown"

    @field_validator("title")
    @classmethod
    def sanitize_title(cls, v: str) -> str:
        return clean_name(v, 60)


class RunDecision(BaseModel):
    level: int = Field(default=1, ge=1, le=6)
    decision: str = Field(default="", max_length=40)
    choice: str = Field(default="", max_length=40)
    outcome: str = Field(default="", max_length=120)

    @field_validator("decision", "choice", "outcome")
    @classmethod
    def sanitize_text(cls, v: str) -> str:
        return _CTRL_RE.sub("", v).strip()[:120]


class RunReport(BaseModel):
    player_id: str = Field(min_length=1, max_length=64)
    player_name: str = Field(min_length=1, max_length=24)
    mode: str = Field(default="story", max_length=20)
    score: int = Field(default=0, ge=0, le=2_000_000)
    kills: int = Field(default=0, ge=0, le=10_000)
    deaths: int = Field(default=0, ge=0, le=1_000)
    duration_s: float = Field(default=0, ge=0, le=7200)
    damage_taken: int = Field(default=0, ge=0, le=50_000)
    damage_dealt: int = Field(default=0, ge=0, le=50_000)
    accuracy: float = Field(default=0, ge=0, le=1)
    difficulty: float = Field(default=1.0, ge=0.5, le=2.0)
    xp: int = Field(default=0, ge=0, le=5000)
    boss_victory: bool = False
    story_complete: bool = False
    missions: list[RunMission] = Field(default_factory=list, max_length=12)
    achievements: list[str] = Field(default_factory=list, max_length=24)
    story_level: int = Field(default=1, ge=1, le=6)
    level_cleared: bool = False
    optional_done: bool = False
    replay: bool = False
    upgrades: list[str] = Field(default_factory=list, max_length=8)
    decisions: list[RunDecision] = Field(default_factory=list, max_length=20)

    @field_validator("player_name")
    @classmethod
    def sanitize_name(cls, v: str) -> str:
        return clean_name(v)

    @field_validator("mode")
    @classmethod
    def sanitize_mode(cls, v: str) -> str:
        return v if v in VALID_MODES else "story"

    @field_validator("achievements")
    @classmethod
    def sanitize_achievements(cls, v: list[str]) -> list[str]:
        seen = []
        for item in v:
            if item in VALID_ACHIEVEMENTS and item not in seen:
                seen.append(item)
        return seen

    @field_validator("upgrades")
    @classmethod
    def sanitize_upgrades(cls, v: list[str]) -> list[str]:
        seen = []
        for item in v:
            if item in VALID_UPGRADES and item not in seen:
                seen.append(item)
        return seen


class ClientConn:
    __slots__ = (
        "id",
        "ws",
        "name",
        "x",
        "y",
        "z",
        "rot",
        "hp",
        "anim",
        "last_state",
        "cooldowns",
        "pvp_score",
    )

    def __init__(self, pid: str, ws: WebSocket):
        self.id = pid
        self.ws = ws
        self.name = "Hero"
        self.x = 0.0
        self.y = 0.0
        self.z = 0.0
        self.rot = 0.0
        self.hp = 100
        self.anim = "idle"
        self.last_state = 0.0
        self.cooldowns: dict[str, float] = {}
        self.pvp_score = 0


class Hub:
    def __init__(self):
        self.clients: dict[str, ClientConn] = {}

    def snapshot(self) -> dict:
        return {
            c.id: {
                "n": c.name,
                "p": [round(c.x, 2), round(c.y, 2), round(c.z, 2)],
                "r": round(c.rot, 2),
                "hp": c.hp,
                "a": c.anim,
            }
            for c in self.clients.values()
        }

    async def broadcast(self, payload: dict, exclude: str | None = None):
        dead = []
        for cid, client in list(self.clients.items()):
            if cid == exclude:
                continue
            try:
                await client.ws.send_json(payload)
            except Exception:
                dead.append(cid)
        for cid in dead:
            self.clients.pop(cid, None)


hub = Hub()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    db.init_db()
    db.log_event("server_start")
    yield
    db.log_event("server_stop")


app = FastAPI(title="SuperheroArena3D API", version="0.4.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3})(:\d+)?$",
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root():
    return {"service": "SuperheroArena3D backend", "docs": "/docs"}


@app.get("/api/health")
def health():
    try:
        events = db.count_events()
        db_status = "ok"
    except Exception:
        events = None
        db_status = "error"

    return {
        "status": "ok",
        "service": "SuperheroArena3D backend",
        "version": "0.4.0",
        "database": db_status,
        "server_events": events,
        "online_players": len(hub.clients),
        "time": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/leaderboard")
def leaderboard(limit: int = 10):
    limit = max(1, min(50, limit))
    return {"leaders": db.top_players(limit)}


@app.get("/api/matches")
def matches(limit: int = 10):
    limit = max(1, min(50, limit))
    return {"matches": db.recent_matches(limit)}


@app.post("/api/matches", status_code=201)
def report_match(report: MatchReport):
    db.upsert_player(report.player_id, report.player_name)
    match_id = db.record_match(
        report.player_id,
        report.player_name,
        report.score,
        report.kills,
        report.duration_s,
    )
    return {"ok": True, "id": match_id}


@app.post("/api/runs", status_code=201)
def report_run(report: RunReport):
    db.upsert_player(report.player_id, report.player_name)
    result = db.record_run(report.player_id, report.player_name, report.model_dump())
    return {"ok": True, **result}


@app.get("/api/progress/{player_key}")
def progress(player_key: str):
    key = player_key.strip()[:64]
    return db.get_progress(key)


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket):
    await ws.accept()
    pid = f"P-{uuid.uuid4().hex[:8]}"
    conn = ClientConn(pid, ws)
    hub.clients[pid] = conn

    await ws.send_json(
        {
            "type": "welcome",
            "id": pid,
            "players": hub.snapshot(),
            "limits": {"arena": ARENA_LIMIT, "max_enemies": 8, "match_s": 180},
        }
    )
    await hub.broadcast(
        {"type": "join", "id": pid, "n": conn.name, "p": [0, 0, 0], "r": 0, "hp": 100, "a": "idle"},
        exclude=pid,
    )

    try:
        while True:
            raw = await ws.receive_text()
            if len(raw) > 2000:
                continue
            try:
                msg = json.loads(raw)
            except (json.JSONDecodeError, TypeError):
                continue
            if not isinstance(msg, dict):
                continue

            kind = msg.get("t")
            now = time.monotonic()

            if kind == "join":
                conn.name = clean_name(msg.get("name"))
                db.upsert_player(conn.id, conn.name)
                await hub.broadcast({"type": "name", "id": conn.id, "n": conn.name}, exclude=conn.id)
            elif kind == "state":
                await handle_state(conn, msg, now)
            elif kind == "attack":
                await handle_attack(conn, msg, now)
            elif kind == "ping":
                await ws.send_json({"type": "pong", "t": msg.get("t")})
    except WebSocketDisconnect:
        pass
    finally:
        hub.clients.pop(pid, None)
        await hub.broadcast({"type": "leave", "id": pid})
        db.touch_player(pid)


async def handle_state(conn: ClientConn, msg: dict, now: float):
    if now - conn.last_state < STATE_MIN_INTERVAL:
        return
    pos = msg.get("p")
    if not isinstance(pos, list) or len(pos) != 3:
        return
    try:
        x, y, z = float(pos[0]), float(pos[1]), float(pos[2])
    except (TypeError, ValueError):
        return
    if not all(math.isfinite(v) for v in (x, y, z)):
        return

    # Clamp to arena bounds and reject teleports faster than allowed speed.
    x = max(-ARENA_LIMIT, min(ARENA_LIMIT, x))
    z = max(-ARENA_LIMIT, min(ARENA_LIMIT, z))
    y = max(0.0, min(30.0, y))
    dt = max(now - conn.last_state, 0.001)
    max_move = MAX_SPEED * dt + 0.75
    dx, dz = x - conn.x, z - conn.z
    dist = math.hypot(dx, dz)
    if dist > max_move:
        scale = max_move / dist
        x = conn.x + dx * scale
        z = conn.z + dz * scale

    rot = msg.get("r", conn.rot)
    try:
        rot = float(rot)
    except (TypeError, ValueError):
        rot = conn.rot
    if not math.isfinite(rot):
        rot = conn.rot

    hp = msg.get("hp", conn.hp)
    try:
        hp = max(0, min(100, int(hp)))
    except (TypeError, ValueError):
        hp = conn.hp

    anim = msg.get("a")
    if anim not in VALID_ANIMS:
        anim = conn.anim

    conn.x, conn.y, conn.z = x, y, z
    conn.rot = rot
    conn.hp = hp
    conn.anim = anim
    conn.last_state = now

    await hub.broadcast(
        {
            "type": "state",
            "id": conn.id,
            "p": [round(x, 2), round(y, 2), round(z, 2)],
            "r": round(rot, 2),
            "hp": hp,
            "a": anim,
        },
        exclude=conn.id,
    )


async def handle_attack(conn: ClientConn, msg: dict, now: float):
    kind = msg.get("kind")
    if kind not in ATTACK_COOLDOWNS:
        return
    if now - conn.cooldowns.get(kind, 0.0) < ATTACK_COOLDOWNS[kind]:
        await conn.ws.send_json({"type": "attack_denied", "kind": kind})
        return
    conn.cooldowns[kind] = now

    # Relay the attack for visuals, then validate melee/special hits server-side.
    await hub.broadcast({"type": "attack", "id": conn.id, "kind": kind}, exclude=conn.id)

    if kind in ATTACK_RANGE:
        for other in list(hub.clients.values()):
            if other.id == conn.id or other.hp <= 0:
                continue
            distance = math.hypot(other.x - conn.x, other.z - conn.z)
            if distance <= ATTACK_RANGE[kind]:
                damage = ATTACK_DAMAGE[kind]
                was_alive = other.hp > 0
                other.hp = max(0, other.hp - damage)
                ko_bonus = 100 if was_alive and other.hp <= 0 else 0
                gain = damage + ko_bonus
                conn.pvp_score += gain
                await hub.broadcast(
                    {
                        "type": "pvphit",
                        "attacker": conn.id,
                        "victim": other.id,
                        "kind": kind,
                        "damage": damage,
                        "hp": other.hp,
                        "ko": ko_bonus > 0,
                        "score_gain": gain,
                        "attacker_score": conn.pvp_score,
                    }
                )
