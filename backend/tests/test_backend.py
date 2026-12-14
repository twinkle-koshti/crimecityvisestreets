"""Backend integration tests.

Runs the real FastAPI app (HTTP + WebSocket) against a temporary SQLite file,
so the local arena.db is never touched.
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

from app import db, main


def _free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def _run_payload(player_id: str, **overrides) -> dict:
    body = {
        "player_id": player_id,
        "player_name": "Tester",
        "mode": "story",
        "score": 0,
        "kills": 0,
        "deaths": 0,
        "duration_s": 60,
        "xp": 0,
        "missions": [],
        "achievements": [],
        "upgrades": [],
        "decisions": [],
    }
    body.update(overrides)
    return body


async def _recv_where(ws, predicate, timeout: float = 2.0) -> dict:
    deadline = time.monotonic() + timeout
    while True:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise AssertionError("timed out waiting for WebSocket message")
        raw = await asyncio.wait_for(ws.recv(), timeout=remaining)
        msg = json.loads(raw)
        if predicate(msg):
            return msg


class BackendIntegrationTests(unittest.IsolatedAsyncioTestCase):
    @classmethod
    def setUpClass(cls):
        cls._tmp = tempfile.TemporaryDirectory()
        tmp_path = Path(cls._tmp.name)
        db.DB_DIR = tmp_path
        db.DB_PATH = tmp_path / "test_arena.db"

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

    async def test_health_and_default_progress(self):
        status, health = await self._request("GET", "/api/health")
        self.assertEqual(status, 200)
        self.assertEqual(health["status"], "ok")
        self.assertEqual(health["database"], "ok")

        status, profile = await self._request("GET", "/api/progress/T-unknown")
        self.assertEqual(status, 200)
        self.assertEqual(profile["xp"], 0)
        self.assertEqual(profile["level"], 1)
        self.assertEqual(profile["story_chapter"], 1)
        self.assertEqual(profile["completed_levels"], [])
        self.assertEqual(profile["achievements"], [])

    async def test_story_first_clear_and_idempotent_replay(self):
        level_one = _run_payload(
            "T-story",
            mode="story",
            xp=170,
            story_level=1,
            level_cleared=True,
            optional_done=True,
            kills=4,
            score=900,
            missions=[
                {"type": "training", "title": "Learn the basics", "xp": 60, "completed": True},
                {"type": "eliminate", "title": "Knock down dummies", "xp": 50, "completed": True},
                {"type": "survive", "title": "Optional drill", "xp": 30, "completed": False},
            ],
            achievements=["first_blood", "campaign_start", "not_a_real_achievement"],
        )
        status, first = await self._request("POST", "/api/runs", level_one)
        self.assertEqual(status, 201)
        self.assertTrue(first["first_clear"])
        self.assertEqual(sorted(first["new_achievements"]), ["campaign_start", "first_blood"])
        profile = first["profile"]
        self.assertEqual(profile["xp"], 170)
        self.assertEqual(profile["level"], 2)
        self.assertEqual(profile["story_chapter"], 2)
        self.assertEqual(profile["completed_levels"], [1])
        self.assertEqual(profile["missions_completed"], 2)
        self.assertEqual(len(profile["recent_missions"]), 2)

        replay = _run_payload(
            "T-story",
            mode="story",
            xp=170,
            story_level=1,
            level_cleared=True,
            replay=True,
            missions=level_one["missions"],
            achievements=level_one["achievements"],
        )
        status, second = await self._request("POST", "/api/runs", replay)
        self.assertEqual(status, 201)
        self.assertFalse(second["first_clear"])
        self.assertEqual(second["new_achievements"], [])
        profile = second["profile"]
        self.assertEqual(profile["xp"], 340)
        self.assertEqual(profile["story_chapter"], 2)
        self.assertEqual(profile["completed_levels"], [1])
        self.assertEqual(profile["missions_completed"], 4)
        self.assertEqual(profile["achievements"].count("first_blood"), 1)

        status, fetched = await self._request("GET", "/api/progress/T-story")
        self.assertEqual(status, 200)
        self.assertEqual(fetched["xp"], 340)
        self.assertEqual(fetched["completed_levels"], [1])
        self.assertEqual(fetched["level"], 2)

    async def test_run_sanitization_and_validation(self):
        payload = _run_payload(
            "T-sanitize",
            mode="not-a-mode",
            achievements=["void_hunter", "void_hunter", "fake"],
            upgrades=["nano_plating", "nano_plating", "free_win"],
            missions=[{"type": "evil", "title": "Bad<script>", "xp": 500, "completed": True}],
        )
        status, result = await self._request("POST", "/api/runs", payload)
        self.assertEqual(status, 201)
        profile = result["profile"]
        self.assertEqual(profile["achievements"], ["void_hunter"])
        self.assertEqual(profile["upgrades"], ["nano_plating"])
        mission = profile["recent_missions"][0]
        self.assertEqual(mission["mission_type"], "unknown")
        self.assertEqual(mission["title"], "Badscript")
        self.assertEqual(mission["xp"], 500)

        invalid_level = _run_payload("T-invalid", story_level=99)
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            await self._request("POST", "/api/runs", invalid_level)
        self.assertEqual(ctx.exception.code, 422)

    async def test_boss_win_upgrades_and_decisions(self):
        payload = _run_payload(
            "T-boss",
            mode="boss",
            xp=205,
            kills=1,
            boss_victory=True,
            duration_s=75.5,
            upgrades=["overcharge_punch", "plasma_nova"],
            decisions=[
                {"level": 3, "decision": "lab_theory", "choice": "inside", "outcome": "Correct"}
            ],
        )
        status, result = await self._request("POST", "/api/runs", payload)
        self.assertEqual(status, 201)
        profile = result["profile"]
        self.assertEqual(profile["boss_wins"], 1)
        self.assertEqual(profile["upgrades"], ["overcharge_punch", "plasma_nova"])
        self.assertEqual(profile["xp"], 205)
        self.assertEqual(profile["completed_levels"], [])

        with contextlib.closing(sqlite3.connect(db.DB_PATH)) as conn:
            decision = conn.execute(
                "SELECT level, decision, choice, outcome FROM story_decisions WHERE player_key = ?",
                ("T-boss",),
            ).fetchone()
            boss_rows = conn.execute(
                "SELECT COUNT(*) FROM boss_victories WHERE player_key = ?", ("T-boss",)
            ).fetchone()[0]
        self.assertEqual(decision, (3, "lab_theory", "inside", "Correct"))
        self.assertEqual(boss_rows, 1)

    async def test_legacy_match_recording_and_leaderboard(self):
        status, created = await self._request(
            "POST",
            "/api/matches",
            {
                "player_id": "T-match",
                "player_name": "LegacyHero",
                "score": 420,
                "kills": 7,
                "duration_s": 33.2,
            },
        )
        self.assertEqual(status, 201)
        self.assertTrue(created["ok"])
        self.assertEqual(created["id"], 1)

        status, recent = await self._request("GET", "/api/matches?limit=5")
        self.assertEqual(status, 200)
        self.assertEqual(recent["matches"][0]["player_name"], "LegacyHero")
        status, board = await self._request("GET", "/api/leaderboard?limit=5")
        self.assertEqual(status, 200)
        self.assertEqual(board["leaders"][0]["player_name"], "LegacyHero")
        self.assertEqual(board["leaders"][0]["total_score"], 420)
        self.assertEqual(board["leaders"][0]["total_kills"], 7)

    async def test_websocket_two_clients_state_and_pvp_knockout(self):
        async with ws_connect(self.ws_url) as ws1:
            welcome1 = await _recv_where(ws1, lambda m: m["type"] == "welcome")
            id1 = welcome1["id"]
            self.assertTrue(id1.startswith("P-"))

            async with ws_connect(self.ws_url) as ws2:
                welcome2 = await _recv_where(ws2, lambda m: m["type"] == "welcome")
                id2 = welcome2["id"]
                self.assertIn(id1, welcome2["players"])
                self.assertIn(id2, welcome2["players"])

                join2 = await _recv_where(
                    ws1, lambda m: m["type"] == "join" and m["id"] == id2
                )
                self.assertEqual(join2["n"], "Hero")

                await ws2.send(json.dumps({"t": "join", "name": "Nova Tester"}))
                name2 = await _recv_where(
                    ws1, lambda m: m["type"] == "name" and m["id"] == id2
                )
                self.assertEqual(name2["n"], "Nova Tester")

                await ws1.send(json.dumps({"t": "join", "name": "Volt Tester"}))
                name1 = await _recv_where(
                    ws2, lambda m: m["type"] == "name" and m["id"] == id1
                )
                self.assertEqual(name1["n"], "Volt Tester")

                await ws1.send(json.dumps({"t": "ping", "ts": 1234}))
                pong = await _recv_where(ws1, lambda m: m["type"] == "pong")
                self.assertEqual(pong["t"], "ping")

                await ws1.send(
                    json.dumps(
                        {"t": "state", "p": [1, 0, 0], "r": 0.5, "hp": 100, "a": "walk"}
                    )
                )
                state = await _recv_where(
                    ws2, lambda m: m["type"] == "state" and m["id"] == id1
                )
                self.assertEqual(state["p"], [1, 0, 0])
                self.assertEqual(state["a"], "walk")

                await ws1.send(json.dumps({"t": "attack", "kind": "melee"}))
                attack = await _recv_where(
                    ws2, lambda m: m["type"] == "attack" and m["id"] == id1
                )
                self.assertEqual(attack["kind"], "melee")
                hit = await _recv_where(
                    ws2, lambda m: m["type"] == "pvphit" and m["attacker"] == id1
                )
                self.assertEqual(hit["victim"], id2)
                self.assertEqual(hit["damage"], 12)
                self.assertEqual(hit["hp"], 88)
                self.assertFalse(hit["ko"])
                self.assertEqual(hit["score_gain"], 12)

                await ws1.send(json.dumps({"t": "attack", "kind": "melee"}))
                denied = await _recv_where(ws1, lambda m: m["type"] == "attack_denied")
                self.assertEqual(denied["kind"], "melee")

                last_hit = None
                for _ in range(8):
                    await asyncio.sleep(0.4)
                    await ws1.send(json.dumps({"t": "attack", "kind": "melee"}))
                    last_hit = await _recv_where(
                        ws2, lambda m: m["type"] == "pvphit" and m["attacker"] == id1
                    )
                self.assertEqual(last_hit["hp"], 0)
                self.assertTrue(last_hit["ko"])
                self.assertEqual(last_hit["score_gain"], 112)
                self.assertEqual(last_hit["attacker_score"], 208)


if __name__ == "__main__":
    unittest.main()
