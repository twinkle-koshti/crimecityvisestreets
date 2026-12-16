"""Reproducible ML datasets for the mission-outcome model.

Two clearly separated sources:

``generate_synthetic_dataset``
    A deterministic, code-generated DEMONSTRATION dataset. It simulates
    plausible pre-run feature rows and mission outcomes so the training,
    evaluation and serialization pipeline can be reproduced without shipping
    anybody's gameplay. Every row carries ``data_origin = synthetic_generated``
    and ``is_synthetic = 1``. It is never presented as real player behaviour.

``build_dataset_from_runs``
    A dataset built ONLY from rows actually stored in SQLite. Each row uses the
    player's earlier runs as features and that run's real ``completed`` value
    as the label. It refuses to pretend when there is not enough history; the
    caller decides whether the minimum row count is met.
"""

from __future__ import annotations

import hashlib
from pathlib import Path

import numpy as np
import pandas as pd

from .features import (
    CHARACTER_FEATURES,
    FEATURE_COLUMNS,
    OBJECTIVE_FEATURES,
    feature_row,
    level_tier,
)

DEFAULT_ROWS = 1600
DEFAULT_SEED = 42
DATASET_LABEL = "SYNTHETIC_GENERATED_DATASET_NOT_REAL_PLAYER_DATA"
REAL_DATASET_LABEL = "REAL_STORED_GAMEPLAY_RUNS"

DATASET_DESCRIPTION = (
    "Synthetic pre-run feature rows generated with numpy.random.default_rng(seed=42). "
    "A latent skill value drives prior-run aggregates; a logistic outcome function "
    "with noise produces the completed label. No real player records are used."
)


def _sigmoid(x):
    return 1.0 / (1.0 + np.exp(-x))


def generate_synthetic_dataset(rows: int = DEFAULT_ROWS, seed: int = DEFAULT_SEED) -> pd.DataFrame:
    """Generate the clearly labelled synthetic demonstration dataset."""
    rows = max(120, int(rows))
    rng = np.random.default_rng(seed)

    player_level = rng.integers(1, 101, rows).astype(float)
    # Players usually attempt missions near their progression level.
    mission_level = np.clip(
        player_level + rng.integers(-18, 9, rows), 1, 100
    ).astype(float)
    mission_tier = np.array([level_tier(int(l)) for l in mission_level], dtype=float)
    mission_timed = (rng.random(rows) < 0.30).astype(float)

    skill = (
        0.65 * ((player_level - 50.0) / 50.0)
        + rng.normal(0.0, 1.0, rows)
    )
    skill = np.clip(skill, -3.0, 3.0)
    prior_runs = rng.integers(0, 90, rows).astype(float)

    prior_completion_rate = np.clip(
        0.42 + 0.18 * skill + rng.normal(0.0, 0.13, rows), 0.02, 0.99
    )
    prior_avg_time_s = np.clip(
        150.0 - 40.0 * skill + rng.normal(0.0, 30.0, rows), 18.0, 320.0
    )
    prior_avg_takedowns = np.clip(
        4.5 + 2.6 * skill + rng.normal(0.0, 1.8, rows), 0.0, 24.0
    )
    prior_avg_alerts = np.clip(
        3.6 - 1.7 * skill + rng.normal(0.0, 1.4, rows), 0.0, 18.0
    )
    prior_avg_ability_uses = np.clip(
        2.2 + 1.9 * skill + rng.normal(0.0, 1.1, rows), 0.0, 14.0
    )
    prior_avg_survival_s = np.clip(
        165.0 + 38.0 * skill + rng.normal(0.0, 28.0, rows), 20.0, 360.0
    )
    prior_takedown_accuracy = np.clip(
        0.62 + 0.11 * skill + rng.normal(0.0, 0.10, rows), 0.05, 0.99
    )
    prior_death_rate = np.clip(
        0.48 - 0.14 * skill + rng.normal(0.0, 0.15, rows), 0.0, 1.0
    )

    characters = rng.choice(list(CHARACTER_FEATURES), size=rows, p=[0.55, 0.27, 0.18])
    objectives = rng.choice(
        list(OBJECTIVE_FEATURES), size=rows, p=[0.38, 0.20, 0.18, 0.16, 0.08]
    )

    objective_effect = np.select(
        [
            objectives == "survive",
            objectives == "targets",
            objectives == "extract",
        ],
        [-0.35, -0.20, 0.10],
        default=0.0,
    )
    level_gap = (mission_level - player_level) / 100.0
    logit = (
        -0.25
        + 2.35 * (prior_completion_rate - 0.5)
        + 1.15 * (prior_takedown_accuracy - 0.5)
        + 0.45 * np.tanh(prior_avg_takedowns / 8.0)
        - 0.55 * np.tanh(prior_avg_alerts / 6.0)
        + 0.35 * np.tanh(prior_avg_ability_uses / 6.0)
        + 0.55 * ((prior_avg_survival_s - 165.0) / 120.0)
        - 1.15 * np.maximum(level_gap, -0.05)
        - 0.45 * (mission_tier / 10.0)
        - 0.55 * mission_timed
        + objective_effect
        + rng.normal(0.0, 0.35, rows)
    )
    completed = (rng.random(rows) < _sigmoid(logit)).astype(int)

    frame = pd.DataFrame(
        {
            "player_level": player_level,
            "mission_level": mission_level,
            "mission_tier": mission_tier,
            "mission_timed": mission_timed,
            "prior_runs": prior_runs,
            "prior_completion_rate": np.round(prior_completion_rate, 4),
            "prior_avg_time_s": np.round(prior_avg_time_s, 2),
            "prior_avg_takedowns": np.round(prior_avg_takedowns, 2),
            "prior_avg_alerts": np.round(prior_avg_alerts, 2),
            "prior_avg_ability_uses": np.round(prior_avg_ability_uses, 2),
            "prior_avg_survival_s": np.round(prior_avg_survival_s, 2),
            "prior_takedown_accuracy": np.round(prior_takedown_accuracy, 4),
            "prior_death_rate": np.round(prior_death_rate, 4),
        }
    )
    for cid, feature in CHARACTER_FEATURES.items():
        frame[feature] = (characters == cid).astype(float)
    for oid, feature in OBJECTIVE_FEATURES.items():
        frame[feature] = (objectives == oid).astype(float)

    frame["completed"] = completed
    frame = frame[FEATURE_COLUMNS + ["completed"]]
    frame["data_origin"] = "synthetic_generated"
    frame["is_synthetic"] = 1
    return frame


def build_dataset_from_runs(runs: list[dict], min_prior_runs: int = 1) -> pd.DataFrame:
    """Build a real dataset from stored runs using only pre-run history.

    ``runs`` must be ordered oldest-first. The first ``min_prior_runs`` runs of
    each player are skipped so every row has genuine prior behaviour features.
    """
    grouped: dict[str, list[dict]] = {}
    for run in runs:
        if int(run.get("is_tutorial") or 0):
            continue
        grouped.setdefault(str(run.get("player_key")), []).append(run)

    rows: list[dict] = []
    for player_key, history in grouped.items():
        history = sorted(history, key=lambda r: int(r.get("id") or 0))
        player_level = 1
        for index, run in enumerate(history):
            # unlocked progression at the time is approximated by the highest
            # mission attempted so far (a conservative, leakage-free signal).
            player_level = max(player_level, int(run.get("level_id") or 1))
            if index < max(1, int(min_prior_runs)):
                continue
            prior = history[:index]
            row = feature_row(
                player_level=player_level,
                mission_level=int(run.get("level_id") or 1),
                mission_tier=level_tier(int(run.get("level_id") or 1)),
                mission_timed=bool(run.get("mission_timed")),
                character_id=str(run.get("character_id") or "kestrel"),
                objective_type=str(run.get("objective_type") or "eliminate"),
                history=prior,
            )
            row["completed"] = 1 if int(run.get("completed") or 0) else 0
            row["run_id"] = int(run.get("id") or 0)
            row["player_key"] = player_key
            rows.append(row)

    columns = FEATURE_COLUMNS + ["completed", "run_id", "player_key"]
    if not rows:
        return pd.DataFrame(columns=columns)
    frame = pd.DataFrame(rows)[columns]
    frame["data_origin"] = "real_gameplay_runs"
    frame["is_synthetic"] = 0
    return frame


def save_dataset(frame: pd.DataFrame, path: Path) -> str:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    frame.to_csv(path, index=False)
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load_dataset(path: Path) -> pd.DataFrame:
    return pd.read_csv(path)
