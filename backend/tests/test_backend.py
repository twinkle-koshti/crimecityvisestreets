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

    def _preflight(self, origin: str):
        req = urllib.request.Request(
            f"http://127.0.0.1:{self.port}/api/health",
            method="OPTIONS",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "content-type",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                return resp.headers
        except urllib.error.HTTPError as err:
            return err.headers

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
        self.assertEqual(body["version"], "1.1.0")
        self.assertEqual(body["service"], "Crime City: Vice Streets")
        self.assertIn("recorded_runs", body)
        self.assertIn("ml_model_loaded", body)
        self.assertIn("ml_dataset_origin", body)
        status, root = self._request("GET", "/")
        self.assertEqual(status, 200)
        self.assertEqual(root["game"], "Crime City: Vice Streets")

    def test_cors_allows_production_frontend_and_local_development(self):
        self.assertEqual(main.cors_origins()[0], "https://crimecityvisestreets.pages.dev")
        for origin in (
            "https://crimecityvisestreets.pages.dev",
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:4173",
            "http://192.168.1.20:5173",
        ):
            headers = self._preflight(origin)
            self.assertEqual(
                headers.get("access-control-allow-origin"),
                origin,
                f"preflight should allow {origin}",
            )
        self.assertIn("GET", self._preflight("https://crimecityvisestreets.pages.dev").get(
            "access-control-allow-methods", ""
        ))
        blocked = self._preflight("https://evil.example")
        self.assertIsNone(blocked.get("access-control-allow-origin"))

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

    # ------------------------------------------------------ telemetry + AI/ML

    def _get_text(self, path: str):
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", method="GET")
        with urllib.request.urlopen(req, timeout=10) as resp:
            return resp.status, resp.read().decode("utf-8"), resp.headers

    def _run(self, key="telemetry-a", **overrides):
        payload = {
            "level_id": 1,
            "character_id": "kestrel",
            "completed": True,
            "time_s": 50.0,
            "takedowns": 3,
            "coins_collected": 10,
            "gems_collected": 0,
            "alerts": 1,
            "rating": "A",
            "survival_s": 50.0,
            "guard_encounters": 2,
            "takedown_attempts": 5,
            "takedown_hits": 3,
            "ability_uses": 2,
            "damage_taken": 15,
            "deaths": 0,
            "objective_type": "eliminate",
            "mission_timed": False,
            "applied_difficulty": "standard",
            "difficulty_multiplier": 1.0,
            "adaptive_applied": False,
            "failure_cause": "",
            "is_tutorial": False,
            "client_version": "1.1.0",
        }
        payload.update(overrides)
        return self._complete(key, **payload)

    def test_telemetry_fields_are_stored(self):
        status, data = self._run("telemetry-a")
        self.assertEqual(status, 200)
        run = db.recent_runs("telemetry-a")[0]
        self.assertEqual(run["survival_s"], 50.0)
        self.assertEqual(run["guard_encounters"], 2)
        self.assertEqual(run["takedown_attempts"], 5)
        self.assertEqual(run["takedown_hits"], 3)
        self.assertEqual(run["ability_uses"], 2)
        self.assertEqual(run["damage_taken"], 15)
        self.assertEqual(run["deaths"], 0)
        self.assertEqual(run["objective_type"], "eliminate")
        self.assertEqual(run["applied_difficulty"], "standard")
        self.assertEqual(run["client_version"], "1.1.0")
        self.assertEqual(run["is_tutorial"], 0)

    def test_telemetry_values_are_clamped(self):
        status, _ = self._run(
            "telemetry-b",
            takedown_attempts=4,
            takedown_hits=99,  # cannot exceed attempts
            applied_difficulty="impossible",
            failure_cause="nonsense",
            deaths=100,
        )
        self.assertEqual(status, 200)
        run = db.recent_runs("telemetry-b")[0]
        self.assertEqual(run["takedown_hits"], 4)
        self.assertEqual(run["applied_difficulty"], "standard")
        self.assertEqual(run["failure_cause"], "other")
        self.assertEqual(run["deaths"], 100)

    def test_run_response_includes_adaptive_recommendation(self):
        status, data = self._run("adaptive-a")
        self.assertEqual(status, 200)
        adaptive = data.get("adaptive")
        self.assertIsNotNone(adaptive)
        self.assertIn(adaptive["label"], ("easy", "standard", "hard"))
        self.assertIn(adaptive["source"], ("ml_model", "fallback_heuristic"))
        self.assertAlmostEqual(
            adaptive["difficulty_multiplier"],
            {"easy": 0.88, "standard": 1.0, "hard": 1.08}[adaptive["label"]],
        )
        self.assertTrue(adaptive["advisory_only"])
        self.assertGreaterEqual(len(db.prediction_rows()), 1)

    def test_ml_model_endpoint_reports_dataset_origin(self):
        status, info = self._request("GET", "/api/ml/model")
        self.assertEqual(status, 200)
        self.assertTrue(info["available"])
        self.assertIn(info["source"], ("ml_model", "fallback_heuristic"))
        self.assertEqual(info["dataset_origin"], "synthetic_generated")
        self.assertTrue(info["dataset_is_synthetic"])
        self.assertEqual(info["dataset_label"], "SYNTHETIC_GENERATED_DATASET_NOT_REAL_PLAYER_DATA")
        self.assertTrue(info["advisory_only"])
        self.assertFalse(info["controls_realtime_combat"])
        self.assertIn("metrics", info)
        self.assertIn("features", info)
        self.assertGreater(len(info["features"]), 10)

    def test_ml_predict_clamps_raw_features(self):
        status, result = self._request(
            "POST",
            "/api/ml/predict",
            {"features": {"player_level": 999, "mission_level": 0, "prior_completion_rate": 5}},
        )
        self.assertEqual(status, 200)
        self.assertEqual(result["features"]["player_level"], 100)
        self.assertEqual(result["features"]["mission_level"], 1)
        self.assertEqual(result["features"]["prior_completion_rate"], 1.0)
        self.assertIn(result["label"], ("easy", "standard", "hard"))
        self.assertTrue(result["advisory_only"])

    def test_ml_recommend_persists_prediction(self):
        self._run("ml-player", takedown_attempts=10, takedown_hits=7)
        status, rec = self._request("GET", "/api/ml/recommend/ml-player?level_id=2")
        self.assertEqual(status, 200)
        self.assertEqual(rec["player_key"], "ml-player")
        self.assertGreaterEqual(rec["runs_used"], 1)
        self.assertGreaterEqual(len(db.prediction_rows()), 2)

    def test_model_registry_records_active_model(self):
        db.register_model(
            model_version="2.0.0",
            model_type="random_forest",
            trained_at="2026-01-01T00:00:00+00:00",
            dataset_origin="synthetic_generated",
            dataset_rows=1600,
            artifact_sha256="deadbeef",
            metrics={"test_accuracy": 0.66},
        )
        status, info = self._request("GET", "/api/ml/model")
        self.assertEqual(status, 200)
        registry = info["registry"]
        self.assertIsNotNone(registry)
        self.assertEqual(registry["model_version"], "2.0.0")
        self.assertEqual(registry["metrics"]["test_accuracy"], 0.66)

    # ------------------------------------------------------------- analytics

    def test_analytics_empty_states_are_explicit(self):
        for path in (
            "/api/analytics/summary",
            "/api/analytics/dataset",
            "/api/analytics/missions",
            "/api/analytics/difficulty",
            "/api/analytics/survival",
            "/api/analytics/abilities",
            "/api/analytics/retention",
            "/api/analytics/segments",
        ):
            status, body = self._request("GET", path)
            self.assertEqual(status, 200, path)
            self.assertFalse(body.get("available", False), path)
            self.assertTrue(body.get("reason"), path)

        status, trends = self._request("GET", "/api/analytics/trends?days=7")
        self.assertEqual(status, 200)
        self.assertFalse(trends["available"])
        self.assertEqual(trends["points"], [])
        self.assertTrue(trends["reason"])

        status, text, headers = self._get_text("/api/analytics/export.csv")
        self.assertEqual(status, 200)
        self.assertIn("text/csv", headers.get("content-type", ""))
        lines = [line for line in text.strip().splitlines() if line]
        self.assertEqual(len(lines), 1)  # header only, no fabricated rows
        self.assertTrue(lines[0].startswith("id,player_key,level_id"))

    def test_analytics_computed_from_real_runs(self):
        self._run("analytics-a", time_s=40.0, survival_s=40.0)
        self._run(
            "analytics-a",
            completed=False,
            time_s=20.0,
            survival_s=20.0,
            takedowns=1,
            takedown_attempts=4,
            takedown_hits=2,
            ability_uses=1,
            alerts=3,
            deaths=1,
            coins_collected=0,
            failure_cause="death",
        )
        self._run(
            "analytics-b",
            time_s=70.0,
            survival_s=70.0,
            takedowns=0,
            takedown_attempts=1,
            takedown_hits=0,
        )

        status, summary = self._request("GET", "/api/analytics/summary")
        self.assertEqual(status, 200)
        self.assertTrue(summary["available"])
        self.assertEqual(summary["totals"]["players"], 2)
        self.assertEqual(summary["totals"]["runs"], 3)
        self.assertEqual(summary["totals"]["completions"], 2)
        self.assertEqual(summary["totals"]["failures"], 1)
        self.assertEqual(summary["kpis"]["completion_rate"], 0.6667)
        self.assertEqual(summary["kpis"]["takedown_accuracy"], 0.5)  # 5 hits / 10 attempts
        self.assertEqual(summary["kpis"]["avg_ability_uses_per_run"], 1.67)

        status, missions = self._request("GET", "/api/analytics/missions")
        self.assertTrue(missions["available"])
        self.assertEqual(missions["missions"][0]["attempts"], 3)
        self.assertEqual(missions["missions"][0]["top_failure_cause"], "death")

        status, trends = self._request("GET", "/api/analytics/trends?days=14")
        self.assertTrue(trends["available"])
        self.assertGreaterEqual(trends["window_runs"], 3)

        status, difficulty = self._request("GET", "/api/analytics/difficulty")
        self.assertTrue(difficulty["available"])
        applied = {row["difficulty"]: row for row in difficulty["applied"]}
        self.assertEqual(applied["standard"]["runs"], 3)

        status, survival = self._request("GET", "/api/analytics/survival")
        self.assertTrue(survival["available"])
        self.assertEqual(sum(b["runs"] for b in survival["buckets"]), 3)
        self.assertIsNotNone(survival["avg_completed_s"])

        status, abilities = self._request("GET", "/api/analytics/abilities")
        self.assertTrue(abilities["available"])
        self.assertEqual(abilities["characters"][0]["character_id"], "kestrel")
        self.assertEqual(abilities["characters"][0]["ability_uses"], 5)

    def test_segmentation_requires_distinct_profiles(self):
        # Same mission, same outcomes, same telemetry => identical profiles.
        for key in ("twin-a", "twin-b"):
            self._run(key, time_s=30.0, survival_s=30.0)
        status, segments = self._request("GET", "/api/analytics/segments")
        self.assertEqual(status, 200)
        self.assertFalse(segments["available"])
        self.assertIn("identical", segments["reason"].lower())

        # Give one player a distinctly different profile.
        self._run(
            "twin-b",
            completed=False,
            time_s=15.0,
            survival_s=15.0,
            alerts=6,
            deaths=1,
            takedown_attempts=8,
            takedown_hits=1,
            ability_uses=0,
            failure_cause="alarm",
        )
        status, segments = self._request("GET", "/api/analytics/segments")
        self.assertTrue(segments["available"])
        self.assertEqual(segments["n_players"], 2)
        self.assertEqual(segments["n_clusters"], 2)
        self.assertEqual(len(segments["segments"]), 2)

    def test_retention_requires_multiple_days(self):
        self._run("ret-a")
        self._run("ret-b")
        status, retention = self._request("GET", "/api/analytics/retention")
        self.assertFalse(retention["available"])
        self.assertIn("insufficient", retention["reason"].lower())

        conn = sqlite3.connect(db.DB_PATH)
        conn.execute(
            "UPDATE hunter_runs SET created_at = ? WHERE player_key = ?",
            ("2026-01-01T10:00:00+00:00", "ret-a"),
        )
        conn.execute(
            "UPDATE hunter_runs SET created_at = ? WHERE player_key = ?",
            ("2026-01-02T10:00:00+00:00", "ret-b"),
        )
        conn.commit()
        conn.close()

        status, retention = self._request("GET", "/api/analytics/retention")
        self.assertTrue(retention["available"])
        self.assertEqual(retention["players"], 2)
        self.assertEqual(retention["span_days"], 2)

    def test_csv_export_pseudonymises_player_keys(self):
        self._run("secret-player-key")
        status, text, headers = self._get_text("/api/analytics/export.csv")
        self.assertEqual(status, 200)
        self.assertIn("attachment", headers.get("content-disposition", ""))
        self.assertIn("player_", text)
        self.assertNotIn("secret-player-key", text)
        rows = [line for line in text.strip().splitlines() if line]
        self.assertEqual(len(rows), 2)  # header + one real run
        self.assertIn("survival_s", rows[0])

    def test_tutorial_runs_are_excluded_from_analytics(self):
        status, _ = self._run("tutorial-player", is_tutorial=True)
        self.assertEqual(status, 200)
        self.assertEqual(db.run_count(include_tutorial=True), 1)
        self.assertEqual(db.run_count(), 0)
        status, summary = self._request("GET", "/api/analytics/summary")
        self.assertFalse(summary["available"])
        self.assertEqual(summary["data_quality"]["tutorial_rows_excluded"], 1)


if __name__ == "__main__":
    unittest.main()
