import asyncio
import json
import math
import re
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, Response, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field, field_validator

from . import analytics, db
from .ml import inference
from .rooms import SPAWN_POINTS, RoomError, RoomManager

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
    ability_uses: int = Field(default=0, ge=0, le=5000)
    missions_total: int = Field(default=0, ge=0, le=100)
    win: bool | None = None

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


class PredictRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    player_level: float | None = None
    kills: float | None = None
    deaths: float | None = None
    accuracy: float | None = None
    avg_survival_s: float | None = None
    mission_completion_rate: float | None = None
    damage_received: float | None = None
    ability_usage_per_min: float | None = None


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
        "room_code",
        "room_token",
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
        self.room_code: str | None = None
        self.room_token: str | None = None


room_manager = RoomManager()


class Hub:
    def __init__(self):
        self.clients: dict[str, ClientConn] = {}

    def snapshot(self) -> dict:
        # Only free-brawl (non-room) clients are visible in the legacy global snapshot.
        return {
            c.id: {
                "n": c.name,
                "p": [round(c.x, 2), round(c.y, 2), round(c.z, 2)],
                "r": round(c.rot, 2),
                "hp": c.hp,
                "a": c.anim,
            }
            for c in self.clients.values()
            if c.room_code is None
        }

    async def broadcast(self, payload: dict, exclude: str | None = None, room_code: str | None = None):
        dead = []
        for cid, client in list(self.clients.items()):
            if cid == exclude:
                continue
            if room_code is not None:
                if client.room_code != room_code:
                    continue
            elif client.room_code is not None:
                # Room members must not receive legacy free-brawl traffic.
                continue
            try:
                await client.ws.send_json(payload)
            except Exception:
                dead.append(cid)
        for cid in dead:
            self.clients.pop(cid, None)

    async def send(self, conn: ClientConn, payload: dict):
        try:
            await conn.ws.send_json(payload)
        except Exception:
            self.clients.pop(conn.id, None)


hub = Hub()

ROOM_CLEANUP_INTERVAL = 2.0


def _room_update_payload(room) -> dict:
    return {"type": "room_update", "room": room.snapshot()}


async def _broadcast_room_update(room, exclude: str | None = None):
    await hub.broadcast(_room_update_payload(room), exclude=exclude, room_code=room.code)


def _public_room(room) -> dict:
    payload = room.snapshot()
    if room.phase == "playing":
        payload["match"] = {
            "mode": "multiplayer",
            "arena": ARENA_LIMIT,
            "match_s": 180,
            "spawn_points": SPAWN_POINTS,
        }
    return payload


async def _room_error(conn: ClientConn, action: str, code: str, message: str):
    await hub.send(conn, {"type": "room_error", "action": action, "code": code, "message": message})


def _room_and_member(conn: ClientConn):
    if conn.room_code is None or conn.room_token is None:
        return None, None
    room = room_manager.rooms.get(conn.room_code)
    if room is None:
        return None, None
    return room, room.members.get(conn.room_token)


async def _expire_rooms():
    events = room_manager.expire_disconnected()
    for event in events:
        room = event["room"]
        if event["kind"] == "member_expired":
            await hub.broadcast(
                {"type": "leave", "id": event["member"].player_id, "reason": "reconnect_timeout"},
                room_code=room.code,
            )
        elif event["kind"] == "room_update":
            await _broadcast_room_update(room)
        elif event["kind"] == "room_closed":
            await hub.broadcast(
                {"type": "room_closed", "code": room.code, "reason": "room_empty"},
                room_code=room.code,
            )


async def _room_cleanup_loop():
    while True:
        await asyncio.sleep(ROOM_CLEANUP_INTERVAL)
        try:
            await _expire_rooms()
        except Exception:
            pass


@asynccontextmanager
async def lifespan(_app: FastAPI):
    db.init_db()
    db.log_event("server_start")
    cleanup_task = asyncio.create_task(_room_cleanup_loop())
    try:
        yield
    finally:
        cleanup_task.cancel()
        try:
            await cleanup_task
        except (asyncio.CancelledError, Exception):
            pass
        db.log_event("server_stop")


app = FastAPI(title="SuperheroArena3D API", version="0.5.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?$",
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
        "version": "0.5.0",
        "database": db_status,
        "server_events": events,
        "online_players": len(hub.clients),
        "active_rooms": len(room_manager.rooms),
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
    # Advisory ML suggestion for the next run; never allowed to alter stored stats.
    try:
        recommendation = inference.recommend_for_player(report.player_id)
    except Exception:
        recommendation = None
    return {"ok": True, **result, "ml_recommendation": recommendation}


@app.get("/api/ml/info")
def ml_info():
    return inference.model_info()


@app.post("/api/ml/predict")
def ml_predict(payload: PredictRequest):
    return inference.predict_difficulty(payload.model_dump(exclude_none=True))


@app.get("/api/ml/recommend/{player_key}")
def ml_recommend(player_key: str):
    key = player_key.strip()[:64] or "anonymous"
    return inference.recommend_for_player(key)


@app.get("/api/analytics/summary")
def analytics_summary():
    return analytics.build_summary()


@app.get("/api/analytics/csv")
def analytics_csv():
    csv_text = analytics.export_csv()
    return Response(
        content=csv_text,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="superhero_arena_runs.csv"'},
    )


@app.get("/api/analytics/chart/{name}.png")
def analytics_chart(name: str):
    png = analytics.build_chart(name)
    if png is None:
        return Response(status_code=404, content=b"Unknown chart")
    return Response(
        content=png,
        media_type="image/png",
        headers={"Cache-Control": "no-store"},
    )


@app.get("/api/progress/{player_key}")
def progress(player_key: str):
    key = player_key.strip()[:64]
    return db.get_progress(key)


ROOM_MESSAGE_KINDS = {
    "create_room",
    "join_room",
    "reconnect_room",
    "leave_room",
    "ready",
    "start_match",
    "reset_room",
    "kick_player",
    "room_state",
}


async def handle_room_message(conn: ClientConn, kind: str, msg: dict, _now: float):
    if kind == "create_room":
        if conn.room_code:
            return await _room_error(conn, kind, "already_in_room", "Leave your current room first.")
        name = clean_name(msg.get("name") or conn.name)
        try:
            room, member = room_manager.create_room(conn.id, name)
        except RoomError as exc:
            return await _room_error(conn, kind, exc.code, exc.message)
        conn.name = name
        conn.room_code = room.code
        conn.room_token = member.token
        db.upsert_player(conn.id, name)
        await hub.send(
            conn,
            {
                "type": "room_joined",
                "code": room.code,
                "you_id": conn.id,
                "token": member.token,
                "rejoined": False,
                "room": _public_room(room),
            },
        )
        return

    if kind == "join_room":
        if conn.room_code:
            return await _room_error(conn, kind, "already_in_room", "Leave your current room first.")
        name = clean_name(msg.get("name") or conn.name)
        try:
            room, member = room_manager.join_room(msg.get("code"), conn.id, name)
        except RoomError as exc:
            return await _room_error(conn, kind, exc.code, exc.message)
        conn.name = name
        conn.room_code = room.code
        conn.room_token = member.token
        db.upsert_player(conn.id, name)
        await hub.send(
            conn,
            {
                "type": "room_joined",
                "code": room.code,
                "you_id": conn.id,
                "token": member.token,
                "rejoined": False,
                "room": _public_room(room),
            },
        )
        await hub.broadcast(
            {
                "type": "join",
                "id": conn.id,
                "n": name,
                "p": SPAWN_POINTS[member.spawn],
                "r": 0,
                "hp": 100,
                "a": "idle",
            },
            exclude=conn.id,
            room_code=room.code,
        )
        await _broadcast_room_update(room, exclude=conn.id)
        return

    if kind == "reconnect_room":
        if conn.room_code:
            return await _room_error(conn, kind, "already_in_room", "Already in a room.")
        name = clean_name(msg.get("name")) if msg.get("name") else None
        try:
            room, member, old_id = room_manager.reconnect_room(
                msg.get("code"), msg.get("token"), conn.id, name
            )
        except RoomError as exc:
            return await _room_error(conn, kind, exc.code, exc.message)
        # Takeover: detach any older socket still attached to this room token.
        for other_conn in list(hub.clients.values()):
            if (
                other_conn.id != conn.id
                and other_conn.room_code == room.code
                and other_conn.room_token == member.token
            ):
                other_conn.room_code = None
                other_conn.room_token = None
                await hub.send(other_conn, {"type": "session_replaced", "code": room.code})
        conn.name = member.name
        conn.room_code = room.code
        conn.room_token = member.token
        db.upsert_player(conn.id, conn.name)
        await hub.send(
            conn,
            {
                "type": "room_rejoined",
                "code": room.code,
                "you_id": conn.id,
                "token": member.token,
                "previous_id": old_id,
                "rejoined": True,
                "room": _public_room(room),
            },
        )
        await hub.broadcast(
            {
                "type": "join",
                "id": conn.id,
                "n": conn.name,
                "p": SPAWN_POINTS[member.spawn],
                "r": 0,
                "hp": 100,
                "a": "idle",
            },
            exclude=conn.id,
            room_code=room.code,
        )
        await _broadcast_room_update(room, exclude=conn.id)
        return

    if kind == "leave_room":
        room, member = _room_and_member(conn)
        if not room or not member:
            return await _room_error(conn, kind, "not_in_room", "You are not in a room.")
        code = room.code
        old_id = conn.id
        conn.room_code = None
        conn.room_token = None
        room_after, _removed = room_manager.leave_room(code, member.token)
        await hub.send(conn, {"type": "room_left", "code": code})
        await hub.broadcast({"type": "leave", "id": old_id, "reason": "left_room"}, room_code=code)
        if room_after is not None:
            await _broadcast_room_update(room_after)
        return

    if kind == "ready":
        room, member = _room_and_member(conn)
        if not room or not member:
            return await _room_error(conn, kind, "not_in_room", "You are not in a room.")
        try:
            room, _member = room_manager.set_ready(room.code, member.token, msg.get("ready"))
        except RoomError as exc:
            return await _room_error(conn, kind, exc.code, exc.message)
        await _broadcast_room_update(room)
        return

    if kind == "start_match":
        room, member = _room_and_member(conn)
        if not room or not member:
            return await _room_error(conn, kind, "not_in_room", "You are not in a room.")
        try:
            room = room_manager.start_match(room.code, member.token)
        except RoomError as exc:
            return await _room_error(conn, kind, exc.code, exc.message)
        for m in room.members.values():
            c = hub.clients.get(m.player_id)
            if c:
                c.pvp_score = 0
        snapshot = room.snapshot()
        match_payload = {
            "type": "match_start",
            "code": room.code,
            "mode": "multiplayer",
            "arena": ARENA_LIMIT,
            "match_s": 180,
            "spawn_points": SPAWN_POINTS,
            "players": [m.public() for m in room.members.values()],
            "host_id": snapshot["host_id"],
        }
        await _broadcast_room_update(room)
        await hub.broadcast(match_payload, room_code=room.code)
        return

    if kind == "reset_room":
        room, member = _room_and_member(conn)
        if not room or not member:
            return await _room_error(conn, kind, "not_in_room", "You are not in a room.")
        try:
            room = room_manager.reset_room(room.code, member.token)
        except RoomError as exc:
            return await _room_error(conn, kind, exc.code, exc.message)
        for m in room.members.values():
            c = hub.clients.get(m.player_id)
            if c:
                c.pvp_score = 0
        await _broadcast_room_update(room)
        return

    if kind == "kick_player":
        room, member = _room_and_member(conn)
        if not room or not member:
            return await _room_error(conn, kind, "not_in_room", "You are not in a room.")
        target_id = msg.get("player_id") or msg.get("id")
        try:
            room, target = room_manager.kick_member(room.code, member.token, target_id)
        except RoomError as exc:
            return await _room_error(conn, kind, exc.code, exc.message)
        target_conn = hub.clients.get(target.player_id)
        if target_conn and target_conn.room_token == target.token:
            target_conn.room_code = None
            target_conn.room_token = None
            await hub.send(
                target_conn,
                {"type": "room_kicked", "code": room.code, "reason": "kicked_by_host"},
            )
        await hub.broadcast(
            {"type": "leave", "id": target.player_id, "reason": "kicked"}, room_code=room.code
        )
        await _broadcast_room_update(room)
        return

    if kind == "room_state":
        room, member = _room_and_member(conn)
        if not room or not member:
            return await _room_error(conn, kind, "not_in_room", "You are not in a room.")
        await hub.send(conn, {"type": "room_update", "room": _public_room(room)})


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
                room, member = _room_and_member(conn)
                if room and member:
                    member.name = conn.name
                    await _broadcast_room_update(room)
                await hub.broadcast(
                    {"type": "name", "id": conn.id, "n": conn.name},
                    exclude=conn.id,
                    room_code=conn.room_code,
                )
            elif kind == "state":
                await handle_state(conn, msg, now)
            elif kind == "attack":
                await handle_attack(conn, msg, now)
            elif kind == "ping":
                await ws.send_json({"type": "pong", "t": msg.get("t")})
            elif kind in ROOM_MESSAGE_KINDS:
                await handle_room_message(conn, kind, msg, now)
    except WebSocketDisconnect:
        pass
    finally:
        room, member = _room_and_member(conn)
        hub.clients.pop(pid, None)
        if room and member:
            room_after, _disconnected = room_manager.mark_disconnected(room.code, member.token)
            await hub.broadcast(
                {"type": "leave", "id": pid, "reason": "disconnected"}, room_code=room.code
            )
            if room_after is not None:
                await _broadcast_room_update(room_after)
        await hub.broadcast({"type": "leave", "id": pid})
        db.touch_player(pid)


async def handle_state(conn: ClientConn, msg: dict, now: float):
    if conn.room_code:
        room = room_manager.rooms.get(conn.room_code)
        if room is None or room.phase != "playing":
            return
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
        room_code=conn.room_code,
    )


def _pvp_targets(conn: ClientConn) -> list[ClientConn]:
    if conn.room_code:
        room = room_manager.rooms.get(conn.room_code)
        if room is None:
            return []
        return [
            hub.clients[m.player_id]
            for m in room.members.values()
            if m.connected and m.player_id != conn.id and m.player_id in hub.clients
        ]
    return [c for c in hub.clients.values() if c.id != conn.id and c.room_code is None]


async def handle_attack(conn: ClientConn, msg: dict, now: float):
    kind = msg.get("kind")
    if kind not in ATTACK_COOLDOWNS:
        return
    if conn.room_code:
        room = room_manager.rooms.get(conn.room_code)
        if room is None or room.phase != "playing":
            await hub.send(conn, {"type": "attack_denied", "kind": kind, "reason": "not_playing"})
            return
    if now - conn.cooldowns.get(kind, 0.0) < ATTACK_COOLDOWNS[kind]:
        await hub.send(conn, {"type": "attack_denied", "kind": kind})
        return
    conn.cooldowns[kind] = now

    # Relay the attack for visuals, then validate melee/special hits server-side.
    await hub.broadcast(
        {"type": "attack", "id": conn.id, "kind": kind},
        exclude=conn.id,
        room_code=conn.room_code,
    )

    if kind in ATTACK_RANGE:
        for other in _pvp_targets(conn):
            if other.hp <= 0:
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
                    },
                    room_code=conn.room_code,
                )
