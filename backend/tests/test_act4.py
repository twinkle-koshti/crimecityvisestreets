"""Act 4 backend tests: ML pipeline, analytics, and friends rooms.

All database-touching tests use temporary SQLite paths; the real arena.db is
never modified.
"""

import asyncio
import contextlib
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
from websockets.asyncio.client import connect as ws_connect

from app import analytics, db, main
from app.ml import inference, trainer
from app.ml.dataset import DATASET_LABEL, generate_synthetic_dataset
from app.ml.features import FEATURE_COLUMNS, validate_features
from app.rooms import ROOM_GRACE_SECONDS, RoomError, RoomManager, normalize_code
from tests.test_backend import _free_port, _recv_where, _run_payload


class MLPipelineUnitTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp.name)

    def tearDown(self):
        self._tmp.cleanup()
        inference.reset_cache()

    def test_synthetic_dataset_is_labelled_and_reproducible(self):
        a = generate_synthetic_dataset(rows=240, seed=11)
        b = generate_synthetic_dataset(rows=240, seed=11)
        self.assertEqual(len(a), 240)
        self.assertTrue(a.equals(b))
        self.assertTrue((a["data_origin"] == "synthetic_generated").all())
        self.assertTrue((a["is_synthetic"] == 1).all())
        self.assertEqual(DATASET_LABEL, "SYNTHETIC_GENERATED_DATASET_NOT_REAL_PLAYER_DATA")
        self.assertEqual(sorted(a["recommended_difficulty_label"].unique()), ["easy", "hard", "standard"])
        c = generate_synthetic_dataset(rows=240, seed=12)
        self.assertFalse(a.equals(c))

    def test_train_reproducible_and_saves_artifacts(self):
        result = trainer.train_difficulty_model(rows=300, seed=9, artifact_dir=self.tmp)
        for name in (
            "difficulty_model.joblib",
            "training_data.csv",
            "model_metadata.json",
            "evaluation_metrics.json",
        ):
            self.assertTrue((self.tmp / name).exists(), name)
        metrics = json.loads((self.tmp / "evaluation_metrics.json").read_text())
        meta = json.loads((self.tmp / "model_metadata.json").read_text())
        self.assertIn(metrics["selected_model"], ("logistic_regression", "random_forest"))
        self.assertEqual(metrics["test_rows"], 60)
        self.assertGreater(metrics["test_accuracy"], 0.5)
        self.assertEqual(meta["dataset"]["label"], DATASET_LABEL)
        self.assertTrue(meta["dataset"]["synthetic"])
        self.assertFalse(meta["dataset"]["is_real_player_data"])
        self.assertTrue(meta["advisory_only"])
        self.assertFalse(meta["controls_realtime_combat"])
        self.assertFalse(meta["controls_multiplayer"])
        first_sha = meta["dataset"]["sha256"]

        again = trainer.train_difficulty_model(rows=300, seed=9, artifact_dir=self.tmp / "again")
        meta_again = json.loads((self.tmp / "again" / "model_metadata.json").read_text())
        self.assertEqual(meta_again["dataset"]["sha256"], first_sha)
        self.assertEqual(again["selected_model"], result["selected_model"])
        self.assertEqual(again["test_accuracy"], result["test_accuracy"])

    def test_feature_validation_clamps_and_sanitises(self):
        cleaned = validate_features(
            {
                "player_level": -5,
                "kills": "12.5",
                "deaths": "abc",
                "accuracy": 5,
                "avg_survival_s": float("nan"),
                "mission_completion_rate": 0.5,
                "extra": 99,
            }
        )
        self.assertEqual(list(cleaned.keys()), FEATURE_COLUMNS)
        self.assertEqual(cleaned["player_level"], 1.0)
        self.assertEqual(cleaned["kills"], 12.5)
        self.assertEqual(cleaned["deaths"], 0.0)
        self.assertEqual(cleaned["accuracy"], 1.0)
        self.assertEqual(cleaned["avg_survival_s"], 0.0)
        self.assertEqual(cleaned["mission_completion_rate"], 0.5)

    def test_inference_uses_model_and_falls_back_safely(self):
        trainer.train_difficulty_model(rows=260, seed=5, artifact_dir=self.tmp)
        inference.reset_cache()
        strong = inference.predict_difficulty(
            {
                "player_level": 18,
                "kills": 60,
                "deaths": 1,
                "accuracy": 0.92,
                "avg_survival_s": 190,
                "mission_completion_rate": 0.95,
                "damage_received": 120,
                "ability_usage_per_min": 45,
            },
            model_path=self.tmp / "difficulty_model.joblib",
            metadata_path=self.tmp / "model_metadata.json",
        )
        self.assertTrue(strong["model_loaded"])
        self.assertFalse(strong["fallback"])
        self.assertEqual(strong["source"], "ml_model")
        self.assertEqual(strong["label"], "hard")
        self.assertAlmostEqual(sum(strong["probabilities"].values()), 1.0, places=2)
        self.assertTrue(strong["advisory_only"])

        weak = inference.predict_difficulty(
            {
                "player_level": 1,
                "kills": 1,
                "deaths": 8,
                "accuracy": 0.12,
                "avg_survival_s": 8,
                "mission_completion_rate": 0.05,
                "damage_received": 1200,
                "ability_usage_per_min": 2,
            },
            model_path=self.tmp / "difficulty_model.joblib",
            metadata_path=self.tmp / "model_metadata.json",
        )
        self.assertEqual(weak["label"], "easy")

        missing = inference.predict_difficulty({}, model_path=self.tmp / "nope.joblib")
        self.assertTrue(missing["fallback"])
        self.assertFalse(missing["model_loaded"])
        self.assertEqual(missing["source"], "fallback_heuristic")
        self.assertEqual(missing["fallback_reason"], "model_file_missing")

        corrupt = self.tmp / "corrupt.joblib"
        corrupt.write_bytes(b"not-a-joblib-artifact")
        inference.reset_cache()
        broken = inference.predict_difficulty({}, model_path=corrupt)
        self.assertTrue(broken["fallback"])
        self.assertIn("model_load_failed", broken["fallback_reason"])
        self.assertIn(broken["recommended_difficulty"], (0.85, 1.0, 1.15))

    def test_default_artifacts_load(self):
        info = inference.model_info()
        self.assertTrue(info["available"])
        metrics = info["metrics"]
        self.assertGreater(metrics["test_accuracy"], 0.5)
        self.assertEqual(len(info["features"]), 8)
        self.assertFalse(info["controls_realtime_combat"])


class AnalyticsUnitTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp.name)
        self._old_dir, self._old_path = db.DB_DIR, db.DB_PATH
        db.DB_DIR = self.tmp
        db.DB_PATH = self.tmp / "analytics_test.db"
        db.init_db()

    def tearDown(self):
        db.DB_DIR, db.DB_PATH = self._old_dir, self._old_path
        self._tmp.cleanup()

    def test_empty_dataset_is_handled_honestly(self):
        summary = analytics.build_summary()
        self.assertTrue(summary["empty"])
        self.assertTrue(summary["no_run_data"])
        self.assertEqual(summary["data_source"]["records_used"]["difficulty_stats"], 0)
        self.assertIsNone(summary["kpis"]["avg_score"])
        self.assertIsNone(summary["kpis"]["mission_completion_rate"])
        self.assertIsNone(summary["kpis"]["level_failure_rate"])
        self.assertEqual(analytics.export_csv().strip(), ",".join(analytics.CSV_COLUMNS))
        for name in analytics.CHART_NAMES:
            png = analytics.build_chart(name)
            self.assertIsNotNone(png)
            self.assertTrue(png.startswith(b"\x89PNG"))
        self.assertIsNone(analytics.build_chart("does_not_exist"))

    def test_kpis_from_controlled_rows_and_legacy_coverage(self):
        # Legacy row written the old way (stats_version defaults to 0, won NULL).
        with contextlib.closing(sqlite3.connect(db.DB_PATH)) as conn:
            conn.execute(
                """INSERT INTO difficulty_stats
                   (player_key, mode, kills, deaths, damage_taken, damage_dealt, accuracy,
                    duration_s, difficulty, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                ("legacy-p", "survival", 10, 2, 200, 500, 0.5, 100, 1.0, "2026-01-01T00:00:00+00:00"),
            )
            conn.commit()
        db.upsert_player("p1", "Alpha")
        db.upsert_player("p2", "Bravo")
        db.record_run(
            "p1",
            "Alpha",
            {
                "mode": "story",
                "kills": 6,
                "deaths": 1,
                "damage_taken": 80,
                "damage_dealt": 300,
                "accuracy": 0.8,
                "duration_s": 90,
                "difficulty": 1.0,
                "score": 500,
                "story_level": 2,
                "missions_total": 4,
                "missions": [
                    {"type": "eliminate", "title": "A", "xp": 10, "completed": True},
                    {"type": "protect", "title": "B", "xp": 10, "completed": True},
                    {"type": "decision", "title": "C", "xp": 0, "completed": False},
                    {"type": "survive", "title": "D", "xp": 10, "completed": False},
                ],
                "ability_uses": 12,
                "win": True,
                "xp": 60,
            },
        )
        db.record_run(
            "p2",
            "Bravo",
            {
                "mode": "story",
                "kills": 4,
                "deaths": 3,
                "damage_taken": 160,
                "damage_dealt": 220,
                "accuracy": 0.5,
                "duration_s": 40,
                "difficulty": 1.15,
                "score": 300,
                "story_level": 2,
                "missions_total": 2,
                "missions": [{"type": "eliminate", "title": "E", "xp": 5, "completed": False}],
                "ability_uses": 6,
                "win": False,
                "xp": 10,
            },
        )
        db.record_match("p1", "Alpha", 500, 6, 90)
        db.record_match("p2", "Bravo", 300, 4, 40)

        summary = analytics.build_summary()
        self.assertFalse(summary["empty"])
        self.assertEqual(summary["data_source"]["records_used"]["difficulty_stats"], 3)
        self.assertEqual(summary["data_source"]["records_used"]["matches"], 2)
        self.assertEqual(summary["data_source"]["legacy_rows"], 1)
        self.assertEqual(summary["data_source"]["enriched_rows"], 2)
        kpis = summary["kpis"]
        self.assertEqual(kpis["total_runs"], 3)
        self.assertEqual(kpis["unique_players"], 3)
        self.assertEqual(kpis["total_kills"], 20)
        self.assertEqual(kpis["total_deaths"], 6)
        self.assertEqual(kpis["kd_ratio"], round(20 / 6, 2))
        self.assertAlmostEqual(kpis["avg_score"], 400.0)
        # Missions only from enriched rows: completed 2 of total 6.
        self.assertAlmostEqual(kpis["mission_completion_rate"], round(2 / 6, 4))
        # Outcomes only from enriched rows: 1 win, 1 failure.
        self.assertAlmostEqual(kpis["win_rate"], 0.5)
        self.assertAlmostEqual(kpis["level_failure_rate"], 0.5)
        self.assertEqual(kpis["avg_ability_uses"], 9.0)
        dist = {item["bucket"]: item["count"] for item in summary["difficulty_distribution"]}
        self.assertEqual(dist["standard (0.95-1.08)"], 2)
        self.assertEqual(dist["hard (>=1.08)"], 1)
        self.assertEqual(dist["easy (<0.95)"], 0)
        self.assertEqual(summary["level_failures"][0]["level"], 2)
        self.assertEqual(summary["level_failures"][0]["failures"], 1)

        csv_text = analytics.export_csv()
        lines = csv_text.strip().splitlines()
        self.assertEqual(len(lines), 4)
        self.assertEqual(lines[0], ",".join(analytics.CSV_COLUMNS))
        self.assertIn("Alpha", csv_text)
        self.assertIn("Bravo", csv_text)

    def test_player_recommendation_uses_run_history(self):
        db.record_run(
            "ml-player",
            "ML Tester",
            {
                "mode": "story",
                "kills": 12,
                "deaths": 1,
                "damage_taken": 50,
                "damage_dealt": 400,
                "accuracy": 0.9,
                "duration_s": 120,
                "difficulty": 1.0,
                "missions_total": 3,
                "missions": [{"type": "eliminate", "title": "A", "xp": 5, "completed": True}],
                "ability_uses": 20,
                "win": True,
                "xp": 40,
            },
        )
        rec = inference.recommend_for_player("ml-player")
        self.assertEqual(rec["runs_used"], 1)
        self.assertEqual(rec["feature_basis"], "player_history_last_1_runs")
        self.assertTrue(rec["advisory_only"])
        self.assertIn(rec["label"], ("easy", "standard", "hard"))
        fresh = inference.recommend_for_player("never-played")
        self.assertEqual(fresh["runs_used"], 0)
        self.assertEqual(fresh["feature_basis"], "defaults_no_run_history")


class RoomManagerUnitTests(unittest.TestCase):
    def test_code_validation_and_capacity(self):
        mgr = RoomManager()
        for bad in ("", "ABC", "ABCDE0", "ABCDE1", "ABCDEO", "ABCDEI", "ABCD!!", None, 123456):
            with self.assertRaises(RoomError) as ctx:
                normalize_code(bad)
            self.assertEqual(ctx.exception.code, "invalid_code")
        room, host = mgr.create_room("p0", "Host")
        self.assertEqual(len(room.code), 6)
        self.assertTrue(host.host)
        for idx in range(1, 4):
            mgr.join_room(room.code, f"p{idx}", f"Guest{idx}")
        with self.assertRaises(RoomError) as ctx:
            mgr.join_room(room.code, "p9", "TooMany")
        self.assertEqual(ctx.exception.code, "room_full")

    def test_host_rules_ready_start_and_reset(self):
        mgr = RoomManager()
        room, host = mgr.create_room("p0", "Host")
        _room, guest = mgr.join_room(room.code, "p1", "Guest")
        with self.assertRaises(RoomError) as ctx:
            mgr.start_match(room.code, guest.token)
        self.assertEqual(ctx.exception.code, "host_only")
        with self.assertRaises(RoomError) as ctx:
            mgr.start_match(room.code, host.token)
        self.assertEqual(ctx.exception.code, "players_not_ready")
        with self.assertRaises(RoomError) as ctx:
            mgr.set_ready(room.code, guest.token, "yes")
        self.assertEqual(ctx.exception.code, "invalid_ready")
        mgr.set_ready(room.code, host.token, True)
        mgr.set_ready(room.code, guest.token, True)
        started = mgr.start_match(room.code, host.token)
        self.assertEqual(started.phase, "playing")
        with self.assertRaises(RoomError) as ctx:
            mgr.set_ready(room.code, guest.token, False)
        self.assertEqual(ctx.exception.code, "bad_phase")
        with self.assertRaises(RoomError) as ctx:
            mgr.reset_room(room.code, guest.token)
        self.assertEqual(ctx.exception.code, "host_only")
        reset = mgr.reset_room(room.code, host.token)
        self.assertEqual(reset.phase, "lobby")
        self.assertFalse(any(m.ready for m in reset.members.values()))

    def test_reconnect_grace_expiry_and_host_transfer(self):
        mgr = RoomManager()
        room, host = mgr.create_room("p0", "Host")
        _room, guest = mgr.join_room(room.code, "p1", "Guest")
        mgr.mark_disconnected(room.code, guest.token, now=100.0)
        _room, _member, old_id = mgr.reconnect_room(room.code, guest.token, "p1-new", "Guest")
        self.assertEqual(old_id, "p1")
        self.assertTrue(room.members[guest.token].connected)
        mgr.mark_disconnected(room.code, host.token, now=200.0)
        events = mgr.expire_disconnected(now=200.0 + ROOM_GRACE_SECONDS + 1)
        kinds = [e["kind"] for e in events]
        self.assertIn("member_expired", kinds)
        self.assertIn("room_update", kinds)
        self.assertNotIn(host.token, room.members)
        self.assertTrue(room.members[guest.token].host)
        mgr.mark_disconnected(room.code, guest.token, now=400.0)
        events = mgr.expire_disconnected(now=400.0 + ROOM_GRACE_SECONDS + 1)
        self.assertIn("room_closed", [e["kind"] for e in events])
        self.assertNotIn(room.code, mgr.rooms)


class Act4ServerTests(unittest.IsolatedAsyncioTestCase):
    @classmethod
    def setUpClass(cls):
        cls._tmp = tempfile.TemporaryDirectory()
        tmp_path = Path(cls._tmp.name)
        db.DB_DIR = tmp_path
        db.DB_PATH = tmp_path / "test_act4_arena.db"
        cls.port = _free_port()
        config = uvicorn.Config(
            main.app, host="127.0.0.1", port=cls.port, log_level="warning", lifespan="on"
        )
        cls.server = uvicorn.Server(config)
        cls.thread = threading.Thread(target=cls.server.run, daemon=True)
        cls.thread.start()
        deadline = time.monotonic() + 10
        while not cls.server.started and time.monotonic() < deadline:
            time.sleep(0.05)
        if not cls.server.started:
            raise RuntimeError("uvicorn test server failed to start")
        cls.base = f"http://127.0.0.1:{cls.port}"
        cls.ws_url = f"ws://127.0.0.1:{cls.port}/ws"

    @classmethod
    def tearDownClass(cls):
        cls.server.should_exit = True
        cls.thread.join(timeout=5)
        cls._tmp.cleanup()

    async def _request(self, method: str, path: str, body: dict | None = None):
        def run():
            data = json.dumps(body).encode() if body is not None else None
            req = urllib.request.Request(
                self.base + path,
                data=data,
                method=method,
                headers={"Content-Type": "application/json"},
            )
            with urllib.request.urlopen(req, timeout=5) as resp:
                return resp.status, json.loads(resp.read().decode())

        return await asyncio.to_thread(run)

    async def _get_raw(self, path: str):
        def run():
            with urllib.request.urlopen(self.base + path, timeout=5) as resp:
                return resp.status, resp.headers.get("Content-Type", ""), resp.read()

        return await asyncio.to_thread(run)

    async def test_ml_http_endpoints(self):
        status, info = await self._request("GET", "/api/ml/info")
        self.assertEqual(status, 200)
        self.assertTrue(info["available"])
        self.assertFalse(info["controls_realtime_combat"])
        self.assertIn("training", "training")
        self.assertEqual(len(info["features"]), 8)

        status, pred = await self._request(
            "POST",
            "/api/ml/predict",
            {
                "player_level": 15,
                "kills": 40,
                "deaths": 1,
                "accuracy": 0.9,
                "avg_survival_s": 180,
                "mission_completion_rate": 0.9,
                "damage_received": 100,
                "ability_usage_per_min": 40,
            },
        )
        self.assertEqual(status, 200)
        self.assertEqual(pred["source"], "ml_model")
        self.assertEqual(pred["label"], "hard")
        self.assertTrue(pred["advisory_only"])

        with self.assertRaises(urllib.error.HTTPError) as ctx:
            await self._request(
                "POST", "/api/ml/predict", {"player_level": 1, "accuracy": "not-a-number"}
            )
        self.assertEqual(ctx.exception.code, 422)

        status, rec = await self._request("GET", "/api/ml/recommend/T-ml-user")
        self.assertEqual(status, 200)
        self.assertTrue(rec["advisory_only"])
        self.assertEqual(rec["feature_basis"], "defaults_no_run_history")
        self.assertIn(rec["recommended_difficulty"], (0.85, 1.0, 1.15))

    async def test_runs_store_analytics_fields_and_return_ml_advice(self):
        payload = _run_payload(
            "T-analytics-run",
            player_name="Stats Hero",
            mode="story",
            story_level=2,
            level_cleared=True,
            score=1234,
            kills=8,
            deaths=1,
            duration_s=95,
            damage_taken=60,
            damage_dealt=320,
            accuracy=0.75,
            ability_uses=14,
            missions_total=2,
            missions=[
                {"type": "eliminate", "title": "Clear", "xp": 20, "completed": True},
                {"type": "protect", "title": "Guard", "xp": 20, "completed": True},
            ],
            win=True,
        )
        status, result = await self._request("POST", "/api/runs", payload)
        self.assertEqual(status, 201)
        self.assertIn("ml_recommendation", result)
        self.assertTrue(result["ml_recommendation"]["advisory_only"])
        self.assertEqual(result["ml_recommendation"]["runs_used"], 1)

        with contextlib.closing(sqlite3.connect(db.DB_PATH)) as conn:
            conn.row_factory = sqlite3.Row
            row = conn.execute(
                "SELECT * FROM difficulty_stats WHERE player_key = ? ORDER BY id DESC LIMIT 1",
                ("T-analytics-run",),
            ).fetchone()
        self.assertEqual(row["stats_version"], 1)
        self.assertEqual(row["ability_uses"], 14)
        self.assertEqual(row["missions_total"], 2)
        self.assertEqual(row["missions_completed"], 2)
        self.assertEqual(row["score"], 1234)
        self.assertEqual(row["won"], 1)
        self.assertEqual(row["level"], 2)

    async def test_analytics_http_endpoints(self):
        # Make sure at least one row exists through the API.
        await self._request(
            "POST",
            "/api/runs",
            _run_payload(
                "T-http-analytics",
                player_name="Chart Hero",
                kills=5,
                deaths=2,
                duration_s=70,
                difficulty=1.0,
                accuracy=0.6,
                ability_uses=9,
                missions_total=1,
                missions=[{"type": "training", "title": "Drill", "xp": 10, "completed": True}],
                win=True,
            ),
        )
        await self._request(
            "POST",
            "/api/matches",
            {"player_id": "T-http-analytics", "player_name": "Chart Hero", "score": 777, "kills": 5, "duration_s": 70},
        )
        status, summary = await self._request("GET", "/api/analytics/summary")
        self.assertEqual(status, 200)
        self.assertIn("kpis", summary)
        self.assertIn("difficulty_stats", summary["data_source"]["records_used"])
        self.assertGreaterEqual(summary["data_source"]["records_used"]["difficulty_stats"], 1)
        self.assertGreaterEqual(summary["kpis"]["total_runs"], 1)
        self.assertFalse(summary["empty"])

        status, content_type, body = await self._get_raw("/api/analytics/csv")
        self.assertEqual(status, 200)
        self.assertIn("text/csv", content_type)
        text = body.decode("utf-8")
        self.assertTrue(text.startswith(",".join(analytics.CSV_COLUMNS)))
        self.assertIn("Chart Hero", text)

        for name in analytics.CHART_NAMES:
            status, content_type, png = await self._get_raw(f"/api/analytics/chart/{name}.png")
            self.assertEqual(status, 200, name)
            self.assertIn("image/png", content_type)
            self.assertTrue(png.startswith(b"\x89PNG"))

        with self.assertRaises(urllib.error.HTTPError) as ctx:
            await self._get_raw("/api/analytics/chart/not_a_chart.png")
        self.assertEqual(ctx.exception.code, 404)

    async def test_room_create_ready_start_pvp_kick_flow(self):
        async with ws_connect(self.ws_url) as host, ws_connect(self.ws_url) as guest:
            w1 = await _recv_where(host, lambda m: m["type"] == "welcome")
            w2 = await _recv_where(guest, lambda m: m["type"] == "welcome")
            host_id, guest_id = w1["id"], w2["id"]

            await host.send(json.dumps({"t": "create_room", "name": "Room Host"}))
            joined = await _recv_where(host, lambda m: m["type"] == "room_joined")
            code = joined["code"]
            self.assertEqual(len(code), 6)
            self.assertTrue(all(ch in "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" for ch in code))
            self.assertEqual(joined["you_id"], host_id)
            self.assertTrue(joined["room"]["players"][0]["host"])

            await guest.send(json.dumps({"t": "join_room", "code": code.lower(), "name": "Room Guest"}))
            gjoined = await _recv_where(guest, lambda m: m["type"] == "room_joined")
            self.assertEqual(gjoined["code"], code)
            update = await _recv_where(
                host,
                lambda m: m["type"] == "room_update"
                and len(m["room"]["players"]) == 2,
            )
            self.assertEqual(update["room"]["host_id"], host_id)
            self.assertEqual(sorted(p["name"] for p in update["room"]["players"]), ["Room Guest", "Room Host"])

            # Guest cannot start or kick; invalid ready payload rejected.
            await guest.send(json.dumps({"t": "start_match"}))
            err = await _recv_where(guest, lambda m: m["type"] == "room_error")
            self.assertEqual(err["code"], "host_only")
            await guest.send(json.dumps({"t": "ready", "ready": "yes"}))
            err = await _recv_where(guest, lambda m: m["type"] == "room_error")
            self.assertEqual(err["code"], "invalid_ready")

            # Attacks in the lobby are denied server-side.
            await host.send(json.dumps({"t": "attack", "kind": "melee"}))
            denied = await _recv_where(host, lambda m: m["type"] == "attack_denied")
            self.assertEqual(denied.get("reason"), "not_playing")

            await guest.send(json.dumps({"t": "ready", "ready": True}))
            await _recv_where(
                host,
                lambda m: m["type"] == "room_update"
                and any(p["id"] == guest_id and p["ready"] for p in m["room"]["players"]),
            )
            await host.send(json.dumps({"t": "ready", "ready": True}))
            await _recv_where(
                host,
                lambda m: m["type"] == "room_update"
                and any(p["id"] == host_id and p["ready"] for p in m["room"]["players"]),
            )
            await host.send(json.dumps({"t": "start_match"}))
            start = await _recv_where(host, lambda m: m["type"] == "match_start")
            self.assertEqual(start["mode"], "multiplayer")
            self.assertEqual(len(start["players"]), 2)
            self.assertEqual(len(start["spawn_points"]), 4)
            gstart = await _recv_where(guest, lambda m: m["type"] == "match_start")
            self.assertEqual(gstart["code"], code)

            # Room-scoped state + PvP validation.
            await host.send(
                json.dumps({"t": "state", "p": [2, 0, 1], "r": 0, "hp": 100, "a": "run"})
            )
            state = await _recv_where(
                guest, lambda m: m["type"] == "state" and m["id"] == host_id
            )
            self.assertEqual(state["p"], [2.0, 0.0, 1.0])
            self.assertEqual(state["a"], "run")
            await host.send(json.dumps({"t": "attack", "kind": "melee"}))
            hit = await _recv_where(
                guest, lambda m: m["type"] == "pvphit" and m["attacker"] == host_id
            )
            self.assertEqual(hit["damage"], 12)
            self.assertEqual(hit["hp"], 88)
            self.assertEqual(hit["score_gain"], 12)
            await host.send(json.dumps({"t": "attack", "kind": "melee"}))
            denied = await _recv_where(host, lambda m: m["type"] == "attack_denied")
            self.assertEqual(denied["kind"], "melee")

            # Non-host cannot kick; host can kick guest.
            await guest.send(json.dumps({"t": "kick_player", "player_id": host_id}))
            err = await _recv_where(guest, lambda m: m["type"] == "room_error")
            self.assertEqual(err["code"], "host_only")
            await host.send(json.dumps({"t": "kick_player", "player_id": guest_id}))
            kicked = await _recv_where(guest, lambda m: m["type"] == "room_kicked")
            self.assertEqual(kicked["code"], code)
            await _recv_where(
                host,
                lambda m: m["type"] == "room_update" and len(m["room"]["players"]) == 1,
            )

            await host.send(json.dumps({"t": "reset_room"}))
            reset = await _recv_where(
                host,
                lambda m: m["type"] == "room_update" and m["room"]["phase"] == "lobby",
            )
            self.assertEqual(reset["room"]["players"][0]["id"], host_id)

            await host.send(json.dumps({"t": "leave_room"}))
            left = await _recv_where(host, lambda m: m["type"] == "room_left")
            self.assertEqual(left["code"], code)

    async def test_room_errors_capacity_and_cleanup(self):
        async with ws_connect(self.ws_url) as ws1, ws_connect(self.ws_url) as ws2:
            await _recv_where(ws1, lambda m: m["type"] == "welcome")
            await _recv_where(ws2, lambda m: m["type"] == "welcome")
            await ws1.send(json.dumps({"t": "join_room", "code": "BAD"}))
            err = await _recv_where(ws1, lambda m: m["type"] == "room_error")
            self.assertEqual(err["code"], "invalid_code")
            await ws1.send(json.dumps({"t": "join_room", "code": "ZZZZZZ"}))
            err = await _recv_where(ws1, lambda m: m["type"] == "room_error")
            self.assertIn(err["code"], ("room_not_found", "invalid_code"))

            await ws1.send(json.dumps({"t": "create_room", "name": "Cap Host"}))
            joined = await _recv_where(ws1, lambda m: m["type"] == "room_joined")
            code = joined["code"]
            await ws1.send(json.dumps({"t": "create_room"}))
            err = await _recv_where(ws1, lambda m: m["type"] == "room_error")
            self.assertEqual(err["code"], "already_in_room")

            await ws2.send(json.dumps({"t": "leave_room"}))
            err = await _recv_where(ws2, lambda m: m["type"] == "room_error")
            self.assertEqual(err["code"], "not_in_room")

            # Fill the remaining 3 seats with short-lived clients, then reject a 5th.
            extra = [await ws_connect(self.ws_url) for _ in range(4)]
            try:
                for idx, sock in enumerate(extra):
                    await _recv_where(sock, lambda m: m["type"] == "welcome")
                    if idx < 3:
                        await sock.send(json.dumps({"t": "join_room", "code": code, "name": f"Cap{idx}"}))
                        await _recv_where(sock, lambda m: m["type"] == "room_joined")
                    else:
                        await sock.send(json.dumps({"t": "join_room", "code": code, "name": "CapFull"}))
                        err = await _recv_where(sock, lambda m: m["type"] == "room_error")
                        self.assertEqual(err["code"], "room_full")
            finally:
                for sock in extra:
                    await sock.close()
            await ws1.send(json.dumps({"t": "leave_room"}))
            await _recv_where(ws1, lambda m: m["type"] == "room_left")

    async def test_room_disconnect_and_reconnect_preserves_host(self):
        async with ws_connect(self.ws_url) as host, ws_connect(self.ws_url) as guest:
            await _recv_where(host, lambda m: m["type"] == "welcome")
            w2 = await _recv_where(guest, lambda m: m["type"] == "welcome")
            guest_id = w2["id"]
            await host.send(json.dumps({"t": "create_room", "name": "Re Host"}))
            joined = await _recv_where(host, lambda m: m["type"] == "room_joined")
            code, token = joined["code"], joined["token"]
            await guest.send(json.dumps({"t": "join_room", "code": code, "name": "Re Guest"}))
            await _recv_where(guest, lambda m: m["type"] == "room_joined")
            await _recv_where(
                host,
                lambda m: m["type"] == "room_update" and len(m["room"]["players"]) == 2,
            )
            await host.close()

            disconnected = await _recv_where(
                guest,
                lambda m: m["type"] == "room_update"
                and any(p["host"] and not p["connected"] for p in m["room"]["players"]),
            )
            self.assertEqual(disconnected["room"]["host_id"] is not None, True)

            async with ws_connect(self.ws_url) as rehost:
                await _recv_where(rehost, lambda m: m["type"] == "welcome")
                await rehost.send(
                    json.dumps({"t": "reconnect_room", "code": code, "token": token, "name": "Re Host"})
                )
                rejoined = await _recv_where(rehost, lambda m: m["type"] == "room_rejoined")
                self.assertTrue(rejoined["rejoined"])
                self.assertEqual(rejoined["token"], token)
                self.assertEqual(rejoined["room"]["phase"], "lobby")
                host_entry = next(p for p in rejoined["room"]["players"] if p["id"] == rejoined["you_id"])
                self.assertTrue(host_entry["host"])
                self.assertTrue(host_entry["connected"])
                self.assertTrue(
                    any(p["id"] == guest_id and p["connected"] for p in rejoined["room"]["players"])
                )
                update = await _recv_where(
                    guest,
                    lambda m: m["type"] == "room_update"
                    and any(p["id"] == rejoined["you_id"] and p["connected"] and p["host"] for p in m["room"]["players"]),
                )
                self.assertEqual(update["room"]["host_id"], rejoined["you_id"])

                await rehost.send(
                    json.dumps({"t": "reconnect_room", "code": code, "token": "invalid-token"})
                )
                err = await _recv_where(rehost, lambda m: m["type"] == "room_error")
                self.assertEqual(err["code"], "already_in_room")

            async with ws_connect(self.ws_url) as bad:
                await _recv_where(bad, lambda m: m["type"] == "welcome")
                await bad.send(
                    json.dumps({"t": "reconnect_room", "code": code, "token": "invalid-token"})
                )
                err = await _recv_where(bad, lambda m: m["type"] == "room_error")
                self.assertEqual(err["code"], "reconnect_failed")

            await guest.send(json.dumps({"t": "leave_room"}))
            await _recv_where(guest, lambda m: m["type"] == "room_left")


if __name__ == "__main__":
    unittest.main()
