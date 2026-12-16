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


def _coerce_int(value, default: int = 0, lo: int = 0, hi: int = 1_000_000) -> int:
    try:
        number = int(float(value))
    except (TypeError, ValueError):
        number = default
    return max(lo, min(hi, number))


def _coerce_float(value, default: float = 0.0, lo: float = 0.0, hi: float = 1_000_000.0) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        number = default
    if number != number or number in (float("inf"), float("-inf")):
        number = default
    return max(lo, min(hi, number))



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

            CREATE TABLE IF NOT EXISTS ml_predictions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                player_key TEXT NOT NULL,
                level_id INTEGER,
                predicted_label TEXT NOT NULL,
                predicted_success REAL,
                confidence REAL,
                applied_difficulty TEXT NOT NULL DEFAULT 'standard',
                difficulty_multiplier REAL NOT NULL DEFAULT 1.0,
                model_version TEXT,
                source TEXT NOT NULL DEFAULT 'ml_model',
                created_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_ml_predictions_player
                ON ml_predictions(player_key, created_at);

            CREATE TABLE IF NOT EXISTS ml_models (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                model_version TEXT NOT NULL,
                model_type TEXT NOT NULL,
                trained_at TEXT NOT NULL,
                dataset_origin TEXT NOT NULL,
                dataset_rows INTEGER NOT NULL DEFAULT 0,
                artifact_sha256 TEXT,
                metrics_json TEXT NOT NULL DEFAULT '{}',
                is_active INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );
            """
        )
        # Telemetry columns are added without touching existing rows. Older
        # databases (and older clients) keep working with default values.
        _ensure_columns(
            conn,
            "hunter_runs",
            {
                "survival_s": "REAL NOT NULL DEFAULT 0",
                "guard_encounters": "INTEGER NOT NULL DEFAULT 0",
                "takedown_attempts": "INTEGER NOT NULL DEFAULT 0",
                "takedown_hits": "INTEGER NOT NULL DEFAULT 0",
                "ability_uses": "INTEGER NOT NULL DEFAULT 0",
                "damage_taken": "INTEGER NOT NULL DEFAULT 0",
                "deaths": "INTEGER NOT NULL DEFAULT 0",
                "objective_type": "TEXT NOT NULL DEFAULT ''",
                "mission_timed": "INTEGER NOT NULL DEFAULT 0",
                "applied_difficulty": "TEXT NOT NULL DEFAULT 'standard'",
                "difficulty_multiplier": "REAL NOT NULL DEFAULT 1.0",
                "adaptive_applied": "INTEGER NOT NULL DEFAULT 0",
                "failure_cause": "TEXT NOT NULL DEFAULT ''",
                "is_tutorial": "INTEGER NOT NULL DEFAULT 0",
                "client_version": "TEXT NOT NULL DEFAULT ''",
            },
        )


def _ensure_columns(conn, table: str, columns: dict[str, str]):
    """Add missing columns to an existing table (SQLite has no IF NOT EXISTS)."""
    existing = {row[1] for row in conn.execute(f"PRAGMA table_info({table})").fetchall()}
    for name, ddl in columns.items():
        if name not in existing:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}")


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

    # Gameplay telemetry (all optional so older clients keep working).
    survival_s = _coerce_float(payload.get("survival_s"), default=time_s, lo=0.0, hi=3600.0)
    guard_encounters = _coerce_int(payload.get("guard_encounters"), lo=0, hi=1000)
    takedown_attempts = _coerce_int(payload.get("takedown_attempts"), lo=0, hi=2000)
    takedown_hits = _coerce_int(payload.get("takedown_hits"), lo=0, hi=takedown_attempts)
    if takedown_hits < takedowns:
        takedown_hits = takedowns
    ability_uses = _coerce_int(payload.get("ability_uses"), lo=0, hi=2000)
    damage_taken = _coerce_int(payload.get("damage_taken"), lo=0, hi=100000)
    deaths = _coerce_int(payload.get("deaths"), lo=0, hi=100)
    objective_type = str(payload.get("objective_type") or "")[:32]
    mission_timed = 1 if payload.get("mission_timed") else 0
    applied_difficulty = str(payload.get("applied_difficulty") or "standard").lower()
    if applied_difficulty not in ("easy", "standard", "hard"):
        applied_difficulty = "standard"
    difficulty_multiplier = _coerce_float(
        payload.get("difficulty_multiplier"), default=1.0, lo=0.5, hi=2.0
    )
    adaptive_applied = 1 if payload.get("adaptive_applied") else 0
    failure_cause = str(payload.get("failure_cause") or "").lower()[:24]
    if failure_cause not in ("", "death", "alarm", "time", "objective", "other"):
        failure_cause = "other"
    is_tutorial = 1 if payload.get("is_tutorial") else 0
    client_version = str(payload.get("client_version") or "")[:24]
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
                 coins_collected, gems_collected, alerts, rating, created_at,
                 survival_s, guard_encounters, takedown_attempts, takedown_hits,
                 ability_uses, damage_taken, deaths, objective_type, mission_timed,
                 applied_difficulty, difficulty_multiplier, adaptive_applied,
                 failure_cause, is_tutorial, client_version)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                round(survival_s, 2),
                guard_encounters,
                takedown_attempts,
                takedown_hits,
                ability_uses,
                damage_taken,
                deaths,
                objective_type,
                mission_timed,
                applied_difficulty,
                round(difficulty_multiplier, 3),
                adaptive_applied,
                failure_cause,
                is_tutorial,
                client_version,
            ),
        )
        return _profile_from_conn(conn, player_key)


def recent_runs(player_key: str, limit: int = 20, include_tutorial: bool = False) -> list[dict]:
    limit = max(1, min(100, int(limit)))
    where = "player_key = ?"
    if not include_tutorial:
        where += " AND is_tutorial = 0"
    with _connect() as conn:
        rows = conn.execute(
            f"""
            SELECT *
            FROM hunter_runs
            WHERE {where}
            ORDER BY id DESC
            LIMIT ?
            """,
            (player_key, limit),
        ).fetchall()
        return [dict(row) for row in rows]


def all_runs(include_tutorial: bool = False, limit: int | None = None) -> list[dict]:
    """Every stored run, newest last, for analytics/ML dataset building."""
    where = "" if include_tutorial else "WHERE is_tutorial = 0"
    sql = f"SELECT * FROM hunter_runs {where} ORDER BY id ASC"
    params: tuple = ()
    if limit is not None:
        sql += " LIMIT ?"
        params = (max(1, int(limit)),)
    with _connect() as conn:
        rows = conn.execute(sql, params).fetchall()
        return [dict(row) for row in rows]


def run_count(include_tutorial: bool = False) -> int:
    where = "" if include_tutorial else "WHERE is_tutorial = 0"
    with _connect() as conn:
        row = conn.execute(f"SELECT COUNT(*) FROM hunter_runs {where}").fetchone()
        return int(row[0])


def player_run_counts() -> list[dict]:
    with _connect() as conn:
        rows = conn.execute(
            """
            SELECT player_key, COUNT(*) AS runs
            FROM hunter_runs
            WHERE is_tutorial = 0
            GROUP BY player_key
            ORDER BY runs DESC
            """
        ).fetchall()
        return [dict(row) for row in rows]


def log_prediction(
    player_key: str,
    level_id: int | None,
    predicted_label: str,
    predicted_success: float | None,
    confidence: float | None,
    applied_difficulty: str,
    difficulty_multiplier: float,
    model_version: str | None,
    source: str,
) -> None:
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO ml_predictions
                (player_key, level_id, predicted_label, predicted_success,
                 confidence, applied_difficulty, difficulty_multiplier,
                 model_version, source, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                player_key,
                level_id,
                predicted_label,
                None if predicted_success is None else round(float(predicted_success), 4),
                None if confidence is None else round(float(confidence), 4),
                applied_difficulty,
                round(float(difficulty_multiplier), 3),
                model_version,
                source,
                _now(),
            ),
        )


def prediction_rows(limit: int = 1000) -> list[dict]:
    limit = max(1, min(100000, int(limit)))
    with _connect() as conn:
        rows = conn.execute(
            "SELECT * FROM ml_predictions ORDER BY id ASC LIMIT ?", (limit,)
        ).fetchall()
        return [dict(row) for row in rows]


def register_model(
    model_version: str,
    model_type: str,
    trained_at: str,
    dataset_origin: str,
    dataset_rows: int,
    artifact_sha256: str | None,
    metrics: dict | None = None,
) -> None:
    """Record a trained model and mark it as the active registry entry."""
    with _connect() as conn:
        conn.execute("UPDATE ml_models SET is_active = 0")
        conn.execute(
            """
            INSERT INTO ml_models
                (model_version, model_type, trained_at, dataset_origin,
                 dataset_rows, artifact_sha256, metrics_json, is_active, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
            """,
            (
                model_version,
                model_type,
                trained_at,
                dataset_origin,
                int(dataset_rows),
                artifact_sha256,
                json.dumps(metrics or {}),
                _now(),
            ),
        )


def active_model() -> dict | None:
    with _connect() as conn:
        row = conn.execute(
            "SELECT * FROM ml_models WHERE is_active = 1 ORDER BY id DESC LIMIT 1"
        ).fetchone()
        if row is None:
            return None
        data = dict(row)
        try:
            data["metrics"] = json.loads(data.pop("metrics_json") or "{}")
        except (TypeError, ValueError):
            data["metrics"] = {}
        return data

