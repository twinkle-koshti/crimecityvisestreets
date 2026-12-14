import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from math import isqrt
from pathlib import Path

DB_DIR = Path(__file__).resolve().parent.parent / "data"
DB_PATH = DB_DIR / "arena.db"
MAX_STORY_LEVEL = 6
XP_PER_LEVEL_BASE = 120


def _level_for_xp(xp: int) -> int:
    return 1 + isqrt(max(0, int(xp)) // XP_PER_LEVEL_BASE)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


@contextmanager
def _connect():
    DB_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=5)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db():
    with _connect() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS server_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                event TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS players (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                created_at TEXT NOT NULL,
                last_seen TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS matches (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                player_id TEXT NOT NULL,
                player_name TEXT NOT NULL,
                score INTEGER NOT NULL,
                kills INTEGER NOT NULL,
                duration_s REAL NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS progress (
                player_key TEXT PRIMARY KEY,
                xp INTEGER NOT NULL DEFAULT 0,
                story_chapter INTEGER NOT NULL DEFAULT 1,
                missions_completed INTEGER NOT NULL DEFAULT 0,
                boss_wins INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS missions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                player_key TEXT NOT NULL,
                player_name TEXT NOT NULL,
                mode TEXT NOT NULL,
                mission_type TEXT NOT NULL,
                title TEXT NOT NULL,
                xp INTEGER NOT NULL,
                completed INTEGER NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS boss_victories (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                player_key TEXT NOT NULL,
                player_name TEXT NOT NULL,
                duration_s REAL NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS achievements (
                player_key TEXT NOT NULL,
                achievement_id TEXT NOT NULL,
                unlocked_at TEXT NOT NULL,
                PRIMARY KEY (player_key, achievement_id)
            );

            CREATE TABLE IF NOT EXISTS difficulty_stats (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                player_key TEXT NOT NULL,
                mode TEXT NOT NULL,
                kills INTEGER NOT NULL,
                deaths INTEGER NOT NULL,
                damage_taken REAL NOT NULL,
                damage_dealt REAL NOT NULL,
                accuracy REAL NOT NULL,
                duration_s REAL NOT NULL,
                difficulty REAL NOT NULL,
                created_at TEXT NOT NULL
            );
            """
        )
        _migrate(conn)


def _ensure_column(conn, table: str, column: str, ddl: str):
    cols = {r["name"] for r in conn.execute(f"PRAGMA table_info({table})").fetchall()}
    if column not in cols:
        conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}")


def _migrate(conn):
    """Additive-only schema upgrades; never drops or rewrites existing rows."""
    _ensure_column(conn, "progress", "level", "INTEGER NOT NULL DEFAULT 1")
    _ensure_column(conn, "missions", "level", "INTEGER NOT NULL DEFAULT 1")
    # Analytics/ML columns on difficulty_stats. Legacy rows keep their original
    # values and receive stats_version=0 plus nullable won=NULL so reports can
    # distinguish old records from new ones instead of inventing data.
    _ensure_column(conn, "difficulty_stats", "player_level", "INTEGER NOT NULL DEFAULT 1")
    _ensure_column(conn, "difficulty_stats", "level", "INTEGER NOT NULL DEFAULT 1")
    _ensure_column(conn, "difficulty_stats", "missions_total", "INTEGER NOT NULL DEFAULT 0")
    _ensure_column(conn, "difficulty_stats", "missions_completed", "INTEGER NOT NULL DEFAULT 0")
    _ensure_column(conn, "difficulty_stats", "ability_uses", "INTEGER NOT NULL DEFAULT 0")
    _ensure_column(conn, "difficulty_stats", "score", "INTEGER NOT NULL DEFAULT 0")
    _ensure_column(conn, "difficulty_stats", "won", "INTEGER")
    _ensure_column(conn, "difficulty_stats", "stats_version", "INTEGER NOT NULL DEFAULT 0")
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS story_levels (
            player_key TEXT NOT NULL,
            level INTEGER NOT NULL,
            completed_at TEXT NOT NULL,
            PRIMARY KEY (player_key, level)
        );

        CREATE TABLE IF NOT EXISTS story_decisions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            player_key TEXT NOT NULL,
            player_name TEXT NOT NULL,
            level INTEGER NOT NULL,
            decision TEXT NOT NULL,
            choice TEXT NOT NULL,
            outcome TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS player_upgrades (
            player_key TEXT NOT NULL,
            upgrade_id TEXT NOT NULL,
            unlocked_at TEXT NOT NULL,
            PRIMARY KEY (player_key, upgrade_id)
        );
        """
    )
    # Keep the stored level consistent with the XP curve (level is derived from xp).
    rows = conn.execute("SELECT player_key, xp FROM progress").fetchall()
    for r in rows:
        conn.execute(
            "UPDATE progress SET level = ? WHERE player_key = ? AND level != ?",
            (_level_for_xp(int(r["xp"] or 0)), r["player_key"], _level_for_xp(int(r["xp"] or 0))),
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


def upsert_player(player_id: str, name: str):
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO players (id, name, created_at, last_seen)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET name = excluded.name, last_seen = excluded.last_seen
            """,
            (player_id, name, _now(), _now()),
        )


def touch_player(player_id: str):
    with _connect() as conn:
        conn.execute("UPDATE players SET last_seen = ? WHERE id = ?", (_now(), player_id))


def record_match(player_id: str, player_name: str, score: int, kills: int, duration_s: float) -> int:
    with _connect() as conn:
        cur = conn.execute(
            """
            INSERT INTO matches (player_id, player_name, score, kills, duration_s, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (player_id, player_name, int(score), int(kills), float(duration_s), _now()),
        )
        return int(cur.lastrowid)


def top_players(limit: int = 10):
    with _connect() as conn:
        rows = conn.execute(
            """
            SELECT player_name,
                   COUNT(*) AS matches_played,
                   SUM(score) AS total_score,
                   SUM(kills) AS total_kills,
                   MAX(score) AS best_score
            FROM matches
            GROUP BY lower(player_name)
            ORDER BY total_score DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
        return [dict(r) for r in rows]


def recent_matches(limit: int = 10):
    with _connect() as conn:
        rows = conn.execute(
            """
            SELECT player_name, score, kills, duration_s, created_at
            FROM matches
            ORDER BY id DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
        return [dict(r) for r in rows]


# ---------- progression ----------

DEFAULT_PROGRESS = {
    "xp": 0,
    "level": 1,
    "story_chapter": 1,
    "missions_completed": 0,
    "boss_wins": 0,
    "achievements": [],
    "completed_levels": [],
    "upgrades": [],
    "recent_missions": [],
}


def _profile_from_conn(conn, player_key: str) -> dict:
    row = conn.execute(
        "SELECT xp, level, story_chapter, missions_completed, boss_wins, updated_at FROM progress WHERE player_key = ?",
        (player_key,),
    ).fetchone()
    achievements = [
        r["achievement_id"]
        for r in conn.execute(
            "SELECT achievement_id FROM achievements WHERE player_key = ? ORDER BY unlocked_at",
            (player_key,),
        ).fetchall()
    ]
    completed_levels = [
        int(r["level"])
        for r in conn.execute(
            "SELECT level FROM story_levels WHERE player_key = ? ORDER BY level",
            (player_key,),
        ).fetchall()
    ]
    upgrades = [
        r["upgrade_id"]
        for r in conn.execute(
            "SELECT upgrade_id FROM player_upgrades WHERE player_key = ? ORDER BY unlocked_at",
            (player_key,),
        ).fetchall()
    ]
    recent_missions = [
        dict(r)
        for r in conn.execute(
            """
            SELECT id, mode, level, mission_type, title, xp, completed, created_at
            FROM missions WHERE player_key = ?
            ORDER BY id DESC LIMIT 12
            """,
            (player_key,),
        ).fetchall()
    ]
    if row is None:
        return {
            **DEFAULT_PROGRESS,
            "player_key": player_key,
            "achievements": achievements,
            "completed_levels": completed_levels,
            "upgrades": upgrades,
            "recent_missions": recent_missions,
        }
    return {
        "player_key": player_key,
        "xp": int(row["xp"]),
        "level": int(row["level"]),
        "story_chapter": int(row["story_chapter"]),
        "missions_completed": int(row["missions_completed"]),
        "boss_wins": int(row["boss_wins"]),
        "achievements": achievements,
        "completed_levels": completed_levels,
        "upgrades": upgrades,
        "recent_missions": recent_missions,
        "updated_at": row["updated_at"],
    }


def get_progress(player_key: str) -> dict:
    with _connect() as conn:
        return _profile_from_conn(conn, player_key)


def record_run(player_key: str, player_name: str, report: dict) -> dict:
    """Store one finished run and return the updated profile.

    All writes are additive: existing players/matches rows are never modified
    or deleted, and level clears are idempotent (first clear unlocks the next
    level, replays never duplicate unlocks).
    """
    now = _now()
    completed_missions = [m for m in report.get("missions", []) if m.get("completed")]
    boss_victory = bool(report.get("boss_victory"))
    story_complete = bool(report.get("story_complete"))
    mode = report.get("mode", "story")
    story_level = max(1, min(MAX_STORY_LEVEL, int(report.get("story_level", 1) or 1)))
    level_cleared = bool(report.get("level_cleared")) and mode == "story"
    upgrades = list(dict.fromkeys(report.get("upgrades", [])))
    decisions = report.get("decisions", [])
    add_xp = max(0, int(report.get("xp", 0)))
    new_achievements = []
    first_clear = False

    with _connect() as conn:
        row = conn.execute(
            "SELECT xp, story_chapter, level FROM progress WHERE player_key = ?",
            (player_key,),
        ).fetchone()
        old_chapter = int(row["story_chapter"]) if row else 1
        new_xp = (int(row["xp"]) if row else 0) + add_xp
        new_level = _level_for_xp(new_xp)
        new_chapter = max(1, old_chapter)

        if level_cleared:
            cur = conn.execute(
                "INSERT OR IGNORE INTO story_levels (player_key, level, completed_at) VALUES (?, ?, ?)",
                (player_key, story_level, now),
            )
            first_clear = cur.rowcount > 0
            if first_clear and story_level < MAX_STORY_LEVEL:
                new_chapter = max(new_chapter, story_level + 1)
        elif story_complete and story_level == 1:
            # Legacy clients (no level tracking) still advance the chapter.
            new_chapter = min(MAX_STORY_LEVEL, max(new_chapter, old_chapter + 1))

        if row is None:
            conn.execute(
                """
                INSERT INTO progress (player_key, xp, level, story_chapter, missions_completed, boss_wins, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    player_key,
                    new_xp,
                    new_level,
                    new_chapter,
                    len(completed_missions),
                    1 if boss_victory else 0,
                    now,
                ),
            )
        else:
            conn.execute(
                """
                UPDATE progress SET
                    xp = ?,
                    level = ?,
                    story_chapter = ?,
                    missions_completed = missions_completed + ?,
                    boss_wins = boss_wins + ?,
                    updated_at = ?
                WHERE player_key = ?
                """,
                (
                    new_xp,
                    new_level,
                    new_chapter,
                    len(completed_missions),
                    1 if boss_victory else 0,
                    now,
                    player_key,
                ),
            )

        mission_level = story_level if mode == "story" else 1
        for mission in completed_missions:
            conn.execute(
                """
                INSERT INTO missions
                    (player_key, player_name, mode, mission_type, title, xp, completed, level, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    player_key,
                    player_name,
                    mode,
                    mission.get("type", "unknown"),
                    mission.get("title", "Mission"),
                    max(0, min(500, int(mission.get("xp", 0)))),
                    1,
                    mission_level,
                    now,
                ),
            )

        for decision in decisions:
            conn.execute(
                """
                INSERT INTO story_decisions
                    (player_key, player_name, level, decision, choice, outcome, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    player_key,
                    player_name,
                    max(1, min(MAX_STORY_LEVEL, int(decision.get("level", story_level) or story_level))),
                    str(decision.get("decision", ""))[:40],
                    str(decision.get("choice", ""))[:40],
                    str(decision.get("outcome", ""))[:120],
                    now,
                ),
            )

        for upgrade_id in upgrades:
            conn.execute(
                "INSERT OR IGNORE INTO player_upgrades (player_key, upgrade_id, unlocked_at) VALUES (?, ?, ?)",
                (player_key, upgrade_id, now),
            )

        if boss_victory:
            conn.execute(
                "INSERT INTO boss_victories (player_key, player_name, duration_s, created_at) VALUES (?, ?, ?, ?)",
                (player_key, player_name, float(report.get("duration_s", 0)), now),
            )

        conn.execute(
            """
            INSERT INTO difficulty_stats
                (player_key, mode, kills, deaths, damage_taken, damage_dealt, accuracy,
                 duration_s, difficulty, created_at, player_level, level, missions_total,
                 missions_completed, ability_uses, score, won, stats_version)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                player_key,
                mode,
                int(report.get("kills", 0)),
                int(report.get("deaths", 0)),
                float(report.get("damage_taken", 0)),
                float(report.get("damage_dealt", 0)),
                float(report.get("accuracy", 0)),
                float(report.get("duration_s", 0)),
                float(report.get("difficulty", 1.0)),
                now,
                int(new_level),
                mission_level,
                int(report.get("missions_total", len(completed_missions))),
                len(completed_missions),
                int(report.get("ability_uses", 0)),
                int(report.get("score", 0)),
                None if report.get("win") is None else (1 if report.get("win") else 0),
                1,
            ),
        )

        for achievement_id in report.get("achievements", []):
            cur = conn.execute(
                "INSERT OR IGNORE INTO achievements (player_key, achievement_id, unlocked_at) VALUES (?, ?, ?)",
                (player_key, achievement_id, now),
            )
            if cur.rowcount > 0:
                new_achievements.append(achievement_id)

        profile = _profile_from_conn(conn, player_key)

    return {"profile": profile, "new_achievements": new_achievements, "first_clear": first_clear}


def get_difficulty_stats() -> list[dict]:
    """All stored run records (newest last), joined with player display names."""
    with _connect() as conn:
        rows = conn.execute(
            """
            SELECT ds.*, COALESCE(NULLIF(p.name, ''), ds.player_key) AS player_name
            FROM difficulty_stats ds
            LEFT JOIN players p ON p.id = ds.player_key
            ORDER BY ds.id ASC
            """
        ).fetchall()
        return [dict(r) for r in rows]


def recent_difficulty_stats(player_key: str, limit: int = 10) -> list[dict]:
    limit = max(1, min(100, int(limit)))
    with _connect() as conn:
        rows = conn.execute(
            """
            SELECT * FROM difficulty_stats
            WHERE player_key = ?
            ORDER BY id DESC
            LIMIT ?
            """,
            (player_key, limit),
        ).fetchall()
        return [dict(r) for r in rows]


def get_matches() -> list[dict]:
    with _connect() as conn:
        rows = conn.execute(
            "SELECT player_id, player_name, score, kills, duration_s, created_at FROM matches ORDER BY id ASC"
        ).fetchall()
        return [dict(r) for r in rows]
