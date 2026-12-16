"""Backend integration tests for Crime City: Vice Streets.

Starts the real FastAPI app with Uvicorn against a temporary SQLite database so
the local backend/data/arena.db is never touched.
"""

import json
import socket
import sqlite3
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

import uvicorn

from app import db, main


def _free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class HunterBackendTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._tmp = tempfile.TemporaryDirectory()
        cls.tmp_path = Path(cls._tmp.name)
        cls._old_db_dir, cls._old_db_path = db.DB_DIR, db.DB_PATH
        db.DB_DIR = cls.tmp_path
        db.DB_PATH = cls.tmp_path / "test_shadow_hunter.db"
        db.init_db()

        cls.port = _free_port()
        config = uvicorn.Config(
            main.app,
            host="127.0.0.1",
            port=cls.port,
            log_level="warning",
            lifespan="on",
        )
        cls.server = uvicorn.Server(config)
        cls.thread = threading.Thread(target=cls.server.run, daemon=True)
        cls.thread.start()
        deadline = time.monotonic() + 10
        while not cls.server.started and time.monotonic() < deadline:
            time.sleep(0.05)
        if not cls.server.started:
            raise RuntimeError("Test uvicorn server failed to start")
        # Let lifespan init complete.
        time.sleep(0.1)

    @classmethod
    def tearDownClass(cls):
        cls.server.should_exit = True
        cls.thread.join(timeout=5)
        db.DB_DIR, db.DB_PATH = cls._old_db_dir, cls._old_db_path
        cls._tmp.cleanup()

    def setUp(self):
        if db.DB_PATH.exists():
            db.DB_PATH.unlink()
        db.init_db()

    def _request(self, method: str, path: str, body: dict | None = None):
        data = None
        headers = {}
        if body is not None:
            data = json.dumps(body).encode("utf-8")
            headers["Content-Type"] = "application/json"
        req = urllib.request.Request(
            f"http://127.0.0.1:{self.port}{path}",
            data=data,
            headers=headers,
            method=method,
        )
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                return resp.status, json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as err:
            raw = err.read().decode("utf-8")
            try:
                parsed = json.loads(raw)
            except ValueError:
                parsed = {"detail": raw}
            return err.code, parsed

    def _complete(self, key="qa-player", level=1, character="kestrel", **overrides):
        payload = {
            "player_key": key,
            "level_id": level,
            "character_id": character,
            "completed": True,
            "time_s": 42.5,
            "takedowns": 3,
            "coins_collected": 30,
            "gems_collected": 25,
            "alerts": 1,
            "rating": "A",
        }
        payload.update(overrides)
        return self._request("POST", "/api/hunter/run", payload)

    def test_health_and_root(self):
        status, body = self._request("GET", "/api/health")
        self.assertEqual(status, 200)
        self.assertEqual(body["status"], "ok")
        self.assertEqual(body["version"], "1.0.0")
        self.assertEqual(body["service"], "Crime City: Vice Streets")
        status, root = self._request("GET", "/")
        self.assertEqual(status, 200)
        self.assertEqual(root["game"], "Crime City: Vice Streets")

    def test_default_profile(self):
        status, p = self._request("GET", "/api/hunter/profile/tester-1")
        self.assertEqual(status, 200)
        self.assertEqual(p["coins"], 0)
        self.assertEqual(p["gems"], 0)
        self.assertEqual(p["selected_character"], "kestrel")
        self.assertEqual(p["unlocked_characters"], ["kestrel"])
        self.assertEqual(p["unlocked_levels"], [1])
        self.assertEqual(p["levels"], {})
        self.assertTrue(p["settings"]["soundEnabled"])
        self.assertEqual(p["settings"]["masterVolume"], 0.8)

    def test_invalid_player_key_rejected(self):
        status, _ = self._request("GET", "/api/hunter/profile/badkey")
        self.assertEqual(status, 200)
        status, _ = self._request("GET", "/api/hunter/profile/bad%20key!!")
        self.assertIn(status, (400, 404, 422))
        status, _ = self._complete(key="bad key!!")
        self.assertIn(status, (400, 422))

    def test_complete_level_banks_rewards_and_unlocks_next(self):
        status, data = self._complete("player-a", level=1, coins_collected=30, gems_collected=25)
        self.assertEqual(status, 200)
        self.assertTrue(data["accepted"])
        p = data["profile"]
        self.assertEqual(p["coins"], 30)
        self.assertEqual(p["gems"], 25)
        self.assertEqual(p["total_coins_earned"], 30)
        self.assertEqual(p["unlocked_levels"], [1, 2])
        self.assertEqual(p["levels"]["1"]["completed"], True)
        self.assertEqual(p["levels"]["1"]["best_time_s"], 42.5)
        self.assertEqual(p["levels"]["1"]["best_rating"], "A")
        self.assertEqual(p["levels"]["1"]["completions"], 1)
        self.assertEqual(p["total_takedowns"], 3)
        self.assertEqual(p["total_completions"], 1)
        runs = db.recent_runs("player-a")
        self.assertEqual(len(runs), 1)
        self.assertEqual(runs[0]["completed"], 1)

    def test_locked_level_rejected(self):
        status, data = self._complete("player-b", level=2)
        self.assertEqual(status, 400)
        self.assertIn("locked", data["detail"].lower())

    def test_failed_run_does_not_bank_rewards_or_progress(self):
        status, data = self._complete(
            "player-c", level=1, completed=False, coins_collected=100, gems_collected=50
        )
        self.assertEqual(status, 200)
        p = data["profile"]
        self.assertEqual(p["coins"], 0)
        self.assertEqual(p["gems"], 0)
        self.assertEqual(p["unlocked_levels"], [1])
        self.assertEqual(p["levels"], {})
        runs = db.recent_runs("player-c")
        self.assertEqual(len(runs), 1)
        self.assertEqual(runs[0]["completed"], 0)
        self.assertEqual(runs[0]["coins_collected"], 0)

    def test_replay_updates_best_time_and_rating(self):
        self._complete("player-d", level=1, time_s=60, rating="B")
        status, data = self._complete("player-d", level=1, time_s=40, rating="S", coins_collected=10)
        self.assertEqual(status, 200)
        p = data["profile"]
        self.assertEqual(p["levels"]["1"]["best_time_s"], 40.0)
        self.assertEqual(p["levels"]["1"]["best_rating"], "S")
        self.assertEqual(p["levels"]["1"]["completions"], 2)
        self.assertEqual(p["coins"], 40)
        status, data2 = self._complete("player-d", level=1, time_s=80, rating="B")
        self.assertEqual(status, 200)
        p2 = data2["profile"]
        self.assertEqual(p2["levels"]["1"]["best_time_s"], 40.0)
        self.assertEqual(p2["levels"]["1"]["best_rating"], "S")
        self.assertEqual(p2["levels"]["1"]["completions"], 3)

    def test_character_unlock_deducts_coins_and_validates(self):
        self._complete("player-e", level=1, coins_collected=30)
        self._complete("player-e", level=1, coins_collected=30)
        status, p = self._request(
            "PUT", "/api/hunter/profile/player-e", {"unlock_character": "vesper"}
        )
        self.assertEqual(status, 200)
        self.assertEqual(p["coins"], 0)
        self.assertIn("vesper", p["unlocked_characters"])
        self.assertEqual(p["selected_character"], "vesper")

        status, poor = self._request(
            "PUT", "/api/hunter/profile/player-e", {"unlock_character": "mistral"}
        )
        self.assertEqual(status, 400)
        self.assertIn("not enough coins", poor["detail"].lower())

        status, locked = self._request(
            "PUT", "/api/hunter/profile/player-e", {"selected_character": "mistral"}
        )
        self.assertEqual(status, 400)
        self.assertIn("locked", locked["detail"].lower())

        status, _ = self._request(
            "PUT", "/api/hunter/profile/player-e", {"selected_character": "ghost"}
        )
        self.assertEqual(status, 400)

    def test_unlock_mistral_and_run_as_unlocked_character(self):
        self._complete("player-f", level=1, coins_collected=100)
        self._complete("player-f", level=1, coins_collected=100)
        status, p = self._request(
            "PUT", "/api/hunter/profile/player-f", {"unlock_character": "mistral"}
        )
        self.assertEqual(status, 200)
        self.assertEqual(p["coins"], 60)
        self.assertIn("mistral", p["unlocked_characters"])
        self.assertEqual(p["selected_character"], "mistral")
        status, _ = self._complete("player-f", level=2, character="mistral")
        self.assertEqual(status, 200)
        # Locked character cannot be used for runs.
        status, locked_run = self._complete("player-f", level=2, character="vesper")
        self.assertEqual(status, 400)
        self.assertIn("locked", locked_run["detail"].lower())

    def test_settings_sanitized_and_persisted(self):
        status, p = self._request(
            "PUT",
            "/api/hunter/profile/player-g",
            {
                "settings": {
                    "soundEnabled": False,
                    "musicVolume": 5,
                    "sfxVolume": -2,
                    "masterVolume": "loud",
                    "showVisionCones": False,
                    "unknownKey": 123,
                }
            },
        )
        self.assertEqual(status, 200)
        s = p["settings"]
        self.assertFalse(s["soundEnabled"])
        self.assertFalse(s["showVisionCones"])
        self.assertEqual(s["musicVolume"], 1.0)
        self.assertEqual(s["sfxVolume"], 0.0)
        self.assertEqual(s["masterVolume"], 0.8)
        self.assertNotIn("unknownKey", s)
        status, got = self._request("GET", "/api/hunter/profile/player-g")
        self.assertEqual(status, 200)
        self.assertFalse(got["settings"]["soundEnabled"])

    def test_invalid_run_payload_validation(self):
        status, _ = self._complete("player-h", level=101)
        self.assertEqual(status, 422)
        status, _ = self._complete("player-h", level=1, time_s=-1)
        self.assertEqual(status, 422)
        status, _ = self._complete("player-h", level=1, coins_collected=9999)
        self.assertEqual(status, 422)

    def test_level_range_supports_100_contracts(self):
        self.assertEqual(db.MAX_LEVEL, 100)
        status, locked = self._complete("player-100", level=100)
        self.assertEqual(status, 400)
        self.assertIn("locked", locked["detail"].lower())

        key = "player-100"
        db.get_profile(key)
        conn = sqlite3.connect(db.DB_PATH)
        now = "2026-01-01T00:00:00+00:00"
        for lvl in range(1, 100):
            conn.execute(
                """
                INSERT INTO hunter_levels
                    (player_key, level_id, completed, best_time_s, best_rating,
                     total_takedowns, completions, updated_at)
                VALUES (?, ?, 1, 30.0, 'S', 0, 1, ?)
                """,
                (key, lvl, now),
            )
        conn.commit()
        conn.close()

        status, data = self._complete(
            key, level=100, time_s=120.5, takedowns=5, coins_collected=20, gems_collected=10
        )
        self.assertEqual(status, 200)
        p = data["profile"]
        self.assertEqual(p["unlocked_levels"], list(range(1, 101)))
        self.assertTrue(p["levels"]["100"]["completed"])
        self.assertEqual(p["coins"], 20)
        self.assertEqual(p["gems"], 10)

        # Out-of-range level is rejected by request validation.
        status, _ = self._complete(key, level=0)
        self.assertEqual(status, 422)

    def test_legacy_tables_preserved_additively(self):
        legacy_db = self.tmp_path / "legacy.db"
        conn = sqlite3.connect(legacy_db)
        conn.execute("CREATE TABLE legacy_progress (player_key TEXT, xp INTEGER)")
        conn.execute("INSERT INTO legacy_progress VALUES ('old-player', 777)")
        conn.commit()
        conn.close()

        old_path = db.DB_PATH
        db.DB_PATH = legacy_db
        try:
            db.init_db()
            p = db.get_profile("new-player")
            self.assertEqual(p["coins"], 0)
            conn = sqlite3.connect(legacy_db)
            row = conn.execute(
                "SELECT xp FROM legacy_progress WHERE player_key = 'old-player'"
            ).fetchone()
            tables = {
                r[0]
                for r in conn.execute(
                    "SELECT name FROM sqlite_master WHERE type='table'"
                ).fetchall()
            }
            conn.close()
            self.assertEqual(row[0], 777)
            self.assertIn("hunter_profiles", tables)
            self.assertIn("hunter_levels", tables)
            self.assertIn("hunter_runs", tables)
        finally:
            db.DB_PATH = old_path

    def test_health_logs_server_events(self):
        before = db.count_events()
        status, body = self._request("GET", "/api/health")
        self.assertEqual(status, 200)
        self.assertGreaterEqual(body["server_events"], before)


if __name__ == "__main__":
    unittest.main()
