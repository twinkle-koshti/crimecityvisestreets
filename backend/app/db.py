import json
import os
import re
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DB_DIR = BASE_DIR / "data"
DB_PATH = Path(os.environ.get("SHADOW_HUNTER_DB", DB_DIR / "arena.db"))

MAX_LEVEL = 100
CHARACTERS = {
    "kestrel": {"name": "Kestrel", "cost": 0},
    "vesper": {"name": "Vesper", "cost": 60},
    "mistral": {"name": "Mistral", "cost": 140},
}
RATING_RANK = {"B": 1, "A": 2, "S": 3}
DEFAULT_SETTINGS = {
    "soundEnabled": True,
    "musicEnabled": True,
    "sfxEnabled": True,
    "masterVolume": 0.8,
    "musicVolume": 0.45,
    "sfxVolume": 0.75,
    "showVisionCones": True,
    "screenShake": True,
    "showEnemyMarkers": True,
    "tutorialCompleted": False,
    "theme": "dark",
}
PLAYER_KEY_RE = re.compile(r"^[A-Za-z0-9_.:-]{1,64}$")


class ProfileError(ValueError):
    """Raised when a profile/run request breaks game progression rules."""


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


@contextmanager
def _connect():
    path = Path(DB_PATH)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, timeout=5)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db():
    """Create the stealth-game tables additively; legacy tables are never touched."""
    with _connect() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS server_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                event TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS hunter_profiles (
                player_key TEXT PRIMARY KEY,
                coins INTEGER NOT NULL DEFAULT 0,
                gems INTEGER NOT NULL DEFAULT 0,
                total_coins_earned INTEGER NOT NULL DEFAULT 0,
                total_gems_collected INTEGER NOT NULL DEFAULT 0,
                selected_character TEXT NOT NULL DEFAULT 'kestrel',
                unlocked_characters TEXT NOT NULL DEFAULT '["kestrel"]',
                settings_json TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS hunter_levels (
                player_key TEXT NOT NULL,
                level_id INTEGER NOT NULL,
                completed INTEGER NOT NULL DEFAULT 0,
                best_time_s REAL,
                best_rating TEXT,
                total_takedowns INTEGER NOT NULL DEFAULT 0,
                completions INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT NOT NULL,
                PRIMARY KEY (player_key, level_id)
            );

            CREATE TABLE IF NOT EXISTS hunter_runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                player_key TEXT NOT NULL,
                level_id INTEGER NOT NULL,
                character_id TEXT NOT NULL,
                completed INTEGER NOT NULL DEFAULT 0,
                time_s REAL NOT NULL DEFAULT 0,
                takedowns INTEGER NOT NULL DEFAULT 0,
                coins_collected INTEGER NOT NULL DEFAULT 0,
                gems_collected INTEGER NOT NULL DEFAULT 0,
                alerts INTEGER NOT NULL DEFAULT 0,
                rating TEXT NOT NULL DEFAULT 'B',
                created_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_hunter_runs_player
                ON hunter_runs(player_key, created_at);
            """
        )


def log_event(event: str):
    with _connect() as conn:
        conn.execute(
            "INSERT INTO server_events (event, created_at) VALUES (?, ?)",
            (event, _now()),
        )


def count_events() -> int:
    with _connect() as conn:
        row = conn.execute("SELECT COUNT(*) FROM server_events").fetchone()
        return int(row[0])


def _sanitize_settings(raw: dict | None, base: dict | None = None) -> dict:
    settings = dict(DEFAULT_SETTINGS)
    if isinstance(base, dict):
        for key in DEFAULT_SETTINGS:
            if key in base:
                settings[key] = base[key]
    if isinstance(raw, dict):
        for key, default in DEFAULT_SETTINGS.items():
            if key not in raw:
                continue
            value = raw[key]
            if isinstance(default, bool):
                if isinstance(value, bool):
                    settings[key] = value
            elif isinstance(default, str):
                if isinstance(value, str) and value in ("light", "dark"):
                    settings[key] = value
            elif isinstance(default, (int, float)):
                if isinstance(value, bool) or not isinstance(value, (int, float)):
                    continue
                num = float(value)
                if num == num and num not in (float("inf"), float("-inf")):
                    settings[key] = round(max(0.0, min(1.0, num)), 3)
    return settings


def _ensure_profile_row(conn, player_key: str):
    now = _now()
    conn.execute(
        """
        INSERT OR IGNORE INTO hunter_profiles
            (player_key, coins, gems, total_coins_earned, total_gems_collected,
             selected_character, unlocked_characters, settings_json, created_at, updated_at)
        VALUES (?, 0, 0, 0, 0, 'kestrel', ?, ?, ?, ?)
        """,
        (player_key, json.dumps(["kestrel"]), json.dumps(DEFAULT_SETTINGS), now, now),
    )


def _profile_from_conn(conn, player_key: str) -> dict:
    row = conn.execute(
        "SELECT * FROM hunter_profiles WHERE player_key = ?", (player_key,)
    ).fetchone()
    if row is None:
        return {
            "player_key": player_key,
            "coins": 0,
            "gems": 0,
            "total_coins_earned": 0,
            "total_gems_collected": 0,
            "selected_character": "kestrel",
            "unlocked_characters": ["kestrel"],
            "settings": dict(DEFAULT_SETTINGS),
            "levels": {},
            "unlocked_levels": [1],
            "total_takedowns": 0,
            "total_completions": 0,
            "created_at": None,
            "updated_at": None,
        }

    try:
        unlocked = json.loads(row["unlocked_characters"] or '["kestrel"]')
    except (TypeError, ValueError):
        unlocked = ["kestrel"]
    unlocked = [cid for cid in unlocked if cid in CHARACTERS]
    if "kestrel" not in unlocked:
        unlocked.insert(0, "kestrel")
    try:
        stored_settings = json.loads(row["settings_json"] or "{}")
    except (TypeError, ValueError):
        stored_settings = {}
    settings = _sanitize_settings(stored_settings)

    level_rows = conn.execute(
        "SELECT * FROM hunter_levels WHERE player_key = ? ORDER BY level_id",
        (player_key,),
    ).fetchall()
    levels = {}
    total_takedowns = 0
    total_completions = 0
    for lr in level_rows:
        levels[str(int(lr["level_id"]))] = {
            "completed": bool(lr["completed"]),
            "best_time_s": lr["best_time_s"],
            "best_rating": lr["best_rating"],
            "total_takedowns": int(lr["total_takedowns"]),
            "completions": int(lr["completions"]),
        }
        total_takedowns += int(lr["total_takedowns"])
        total_completions += int(lr["completions"])

    unlocked_levels = [1]
    for lvl in range(2, MAX_LEVEL + 1):
        prev = levels.get(str(lvl - 1), {})
        if prev.get("completed"):
            unlocked_levels.append(lvl)
        else:
            break

    selected = row["selected_character"]
    if selected not in unlocked:
        selected = "kestrel"

    return {
        "player_key": player_key,
        "coins": int(row["coins"]),
        "gems": int(row["gems"]),
        "total_coins_earned": int(row["total_coins_earned"]),
        "total_gems_collected": int(row["total_gems_collected"]),
        "selected_character": selected,
        "unlocked_characters": unlocked,
        "settings": settings,
        "levels": levels,
        "unlocked_levels": unlocked_levels,
        "total_takedowns": total_takedowns,
        "total_completions": total_completions,
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def get_profile(player_key: str) -> dict:
    with _connect() as conn:
        _ensure_profile_row(conn, player_key)
        return _profile_from_conn(conn, player_key)


def update_profile(
    player_key: str,
    selected_character: str | None = None,
    unlock_character: str | None = None,
    settings: dict | None = None,
) -> dict:
    with _connect() as conn:
        _ensure_profile_row(conn, player_key)
        row = conn.execute(
            "SELECT * FROM hunter_profiles WHERE player_key = ?", (player_key,)
        ).fetchone()
        coins = int(row["coins"])
        try:
            unlocked = json.loads(row["unlocked_characters"] or '["kestrel"]')
        except (TypeError, ValueError):
            unlocked = ["kestrel"]
        unlocked = [cid for cid in unlocked if cid in CHARACTERS]
        if "kestrel" not in unlocked:
            unlocked.insert(0, "kestrel")
        selected = row["selected_character"] if row["selected_character"] in unlocked else "kestrel"

        if unlock_character is not None:
            if unlock_character not in CHARACTERS:
                raise ProfileError("Unknown character")
            if unlock_character not in unlocked:
                cost = int(CHARACTERS[unlock_character]["cost"])
                if coins < cost:
                    raise ProfileError(
                        f"Not enough coins: need {cost - coins} more for {CHARACTERS[unlock_character]['name']}"
                    )
                coins -= cost
                unlocked.append(unlock_character)
                if selected_character is None:
                    selected = unlock_character

        if selected_character is not None:
            if selected_character not in CHARACTERS:
                raise ProfileError("Unknown character")
            if selected_character not in unlocked:
                raise ProfileError("Character is locked")
            selected = selected_character

        try:
            stored_settings = json.loads(row["settings_json"] or "{}")
        except (TypeError, ValueError):
            stored_settings = {}
        new_settings = _sanitize_settings(settings, stored_settings)

        conn.execute(
            """
            UPDATE hunter_profiles SET
                coins = ?,
                selected_character = ?,
                unlocked_characters = ?,
                settings_json = ?,
                updated_at = ?
            WHERE player_key = ?
            """,
            (
                coins,
                selected,
                json.dumps(unlocked),
                json.dumps(new_settings),
                _now(),
                player_key,
            ),
        )
        return _profile_from_conn(conn, player_key)


def record_run(player_key: str, payload: dict) -> dict:
    level_id = int(payload.get("level_id", 1))
    if level_id < 1 or level_id > MAX_LEVEL:
        raise ProfileError("Invalid level")
    character_id = str(payload.get("character_id") or "kestrel")
    if character_id not in CHARACTERS:
        raise ProfileError("Unknown character")
    completed = bool(payload.get("completed"))
    time_s = max(0.0, float(payload.get("time_s", 0)))
    takedowns = max(0, min(50, int(payload.get("takedowns", 0))))
    coins_collected = max(0, min(500, int(payload.get("coins_collected", 0))))
    gems_collected = max(0, min(100, int(payload.get("gems_collected", 0))))
    alerts = max(0, min(1000, int(payload.get("alerts", 0))))
    rating = str(payload.get("rating", "B")).upper()
    if rating not in RATING_RANK:
        rating = "B"
    now = _now()

    with _connect() as conn:
        _ensure_profile_row(conn, player_key)
        profile_row = conn.execute(
            "SELECT * FROM hunter_profiles WHERE player_key = ?", (player_key,)
        ).fetchone()
        try:
            unlocked = json.loads(profile_row["unlocked_characters"] or '["kestrel"]')
        except (TypeError, ValueError):
            unlocked = ["kestrel"]
        if character_id not in unlocked:
            raise ProfileError("Character is locked")

        if completed:
            if level_id > 1:
                prev = conn.execute(
                    "SELECT completed FROM hunter_levels WHERE player_key = ? AND level_id = ?",
                    (player_key, level_id - 1),
                ).fetchone()
                if prev is None or not int(prev["completed"]):
                    raise ProfileError("Level is locked")

            existing = conn.execute(
                "SELECT * FROM hunter_levels WHERE player_key = ? AND level_id = ?",
                (player_key, level_id),
            ).fetchone()
            if existing is None:
                conn.execute(
                    """
                    INSERT INTO hunter_levels
                        (player_key, level_id, completed, best_time_s, best_rating,
                         total_takedowns, completions, updated_at)
                    VALUES (?, ?, 1, ?, ?, ?, 1, ?)
                    """,
                    (player_key, level_id, round(time_s, 2), rating, takedowns, now),
                )
            else:
                best_time = existing["best_time_s"]
                new_best_time = (
                    round(time_s, 2)
                    if best_time is None
                    else min(float(best_time), round(time_s, 2))
                )
                old_rating = existing["best_rating"] or "B"
                new_best_rating = (
                    rating if RATING_RANK[rating] > RATING_RANK.get(old_rating, 1) else old_rating
                )
                conn.execute(
                    """
                    UPDATE hunter_levels SET
                        completed = 1,
                        best_time_s = ?,
                        best_rating = ?,
                        total_takedowns = total_takedowns + ?,
                        completions = completions + 1,
                        updated_at = ?
                    WHERE player_key = ? AND level_id = ?
                    """,
                    (
                        new_best_time,
                        new_best_rating,
                        takedowns,
                        now,
                        player_key,
                        level_id,
                    ),
                )

            conn.execute(
                """
                UPDATE hunter_profiles SET
                    coins = coins + ?,
                    gems = gems + ?,
                    total_coins_earned = total_coins_earned + ?,
                    total_gems_collected = total_gems_collected + ?,
                    updated_at = ?
                WHERE player_key = ?
                """,
                (coins_collected, gems_collected, coins_collected, gems_collected, now, player_key),
            )

        conn.execute(
            """
            INSERT INTO hunter_runs
                (player_key, level_id, character_id, completed, time_s, takedowns,
                 coins_collected, gems_collected, alerts, rating, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                player_key,
                level_id,
                character_id,
                1 if completed else 0,
                round(time_s, 2),
                takedowns,
                coins_collected if completed else 0,
                gems_collected if completed else 0,
                alerts,
                rating,
                now,
            ),
        )
        return _profile_from_conn(conn, player_key)


def recent_runs(player_key: str, limit: int = 20) -> list[dict]:
    limit = max(1, min(100, int(limit)))
    with _connect() as conn:
        rows = conn.execute(
            """
            SELECT id, level_id, character_id, completed, time_s, takedowns,
                   coins_collected, gems_collected, alerts, rating, created_at
            FROM hunter_runs
            WHERE player_key = ?
            ORDER BY id DESC
            LIMIT ?
            """,
            (player_key, limit),
        ).fetchall()
        return [dict(row) for row in rows]
