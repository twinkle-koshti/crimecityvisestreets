"""Shared feature schema for the mission-outcome (adaptive difficulty) model.

Every feature is available BEFORE a mission starts, so inference never leaks
in-run information:

* player progression (level, selected character)
* the mission being attempted (level, tier, objective, time limit)
* rolling aggregates of that player's previous stored runs (completion rate,
  time, alerts, takedowns, ability uses, survival time, strike accuracy,
  death rate)

The model predicts the probability that this player completes this mission.
The recommendation band derived from that probability is what the game uses to
scale guard vision slightly up or down on the NEXT run.
"""

from __future__ import annotations

import math

FEATURE_COLUMNS = [
    "player_level",
    "mission_level",
    "mission_tier",
    "mission_timed",
    "prior_runs",
    "prior_completion_rate",
    "prior_avg_time_s",
    "prior_avg_takedowns",
    "prior_avg_alerts",
    "prior_avg_ability_uses",
    "prior_avg_survival_s",
    "prior_takedown_accuracy",
    "prior_death_rate",
    "character_kestrel",
    "character_vesper",
    "character_mistral",
    "objective_eliminate",
    "objective_extract",
    "objective_collect",
    "objective_targets",
    "objective_survive",
]

FEATURE_BOUNDS = {
    "player_level": (1.0, 100.0),
    "mission_level": (1.0, 100.0),
    "mission_tier": (1.0, 10.0),
    "mission_timed": (0.0, 1.0),
    "prior_runs": (0.0, 100000.0),
    "prior_completion_rate": (0.0, 1.0),
    "prior_avg_time_s": (0.0, 3600.0),
    "prior_avg_takedowns": (0.0, 200.0),
    "prior_avg_alerts": (0.0, 1000.0),
    "prior_avg_ability_uses": (0.0, 200.0),
    "prior_avg_survival_s": (0.0, 3600.0),
    "prior_takedown_accuracy": (0.0, 1.0),
    "prior_death_rate": (0.0, 1.0),
    "character_kestrel": (0.0, 1.0),
    "character_vesper": (0.0, 1.0),
    "character_mistral": (0.0, 1.0),
    "objective_eliminate": (0.0, 1.0),
    "objective_extract": (0.0, 1.0),
    "objective_collect": (0.0, 1.0),
    "objective_targets": (0.0, 1.0),
    "objective_survive": (0.0, 1.0),
}

FEATURE_DEFAULTS = {name: 0.0 for name in FEATURE_COLUMNS}

FEATURE_LABELS = {
    "player_level": "Player progression level",
    "mission_level": "Mission level id",
    "mission_tier": "Mission tier (1-10)",
    "mission_timed": "Mission has a time limit",
    "prior_runs": "Previous recorded runs",
    "prior_completion_rate": "Previous completion rate",
    "prior_avg_time_s": "Previous average run time (s)",
    "prior_avg_takedowns": "Previous takedowns per run",
    "prior_avg_alerts": "Previous alerts per run",
    "prior_avg_ability_uses": "Previous ability uses per run",
    "prior_avg_survival_s": "Previous average survival time (s)",
    "prior_takedown_accuracy": "Previous strike accuracy",
    "prior_death_rate": "Previous death rate",
    "character_kestrel": "Character: Kestrel",
    "character_vesper": "Character: Vesper",
    "character_mistral": "Character: Mistral",
    "objective_eliminate": "Objective: eliminate",
    "objective_extract": "Objective: extract",
    "objective_collect": "Objective: collect",
    "objective_targets": "Objective: targets",
    "objective_survive": "Objective: survive",
}

CHARACTER_FEATURES = {
    "kestrel": "character_kestrel",
    "vesper": "character_vesper",
    "mistral": "character_mistral",
}

OBJECTIVE_FEATURES = {
    "eliminate": "objective_eliminate",
    "extract": "objective_extract",
    "collect": "objective_collect",
    "targets": "objective_targets",
    "survive": "objective_survive",
}

# Recommendation bands on predicted success probability.
HARD_BAND = 0.72
EASY_BAND = 0.42

LABEL_TO_DIFFICULTY = {
    "easy": 0.88,
    "standard": 1.0,
    "hard": 1.08,
}

LABEL_DESCRIPTIONS = {
    "easy": "Guard vision reduced ~12%: recommended while the model expects a low completion chance.",
    "standard": "Baseline guard vision: the model expects a balanced mission.",
    "hard": "Guard vision increased ~8%: recommended when the model expects a comfortable win.",
}


def clamp_feature(name: str, value) -> float:
    lo, hi = FEATURE_BOUNDS[name]
    try:
        number = float(value)
    except (TypeError, ValueError):
        number = FEATURE_DEFAULTS[name]
    if not math.isfinite(number):
        number = FEATURE_DEFAULTS[name]
    return round(min(hi, max(lo, number)), 4)


def validate_features(raw: dict | None) -> dict:
    """Coerce, clamp and order a raw feature mapping."""
    raw = raw if isinstance(raw, dict) else {}
    return {name: clamp_feature(name, raw.get(name, FEATURE_DEFAULTS[name])) for name in FEATURE_COLUMNS}


def level_tier(level_id: int) -> int:
    """Mirror the frontend's 10 districts of 10 contracts."""
    return max(1, min(10, (max(1, int(level_id)) - 1) // 10 + 1))


def recommend_label(success_probability: float) -> str:
    if success_probability >= HARD_BAND:
        return "hard"
    if success_probability < EASY_BAND:
        return "easy"
    return "standard"


def aggregate_history(runs: list[dict]) -> dict:
    """Rolling per-player aggregates from chronologically ordered runs."""
    n = len(runs)
    if n == 0:
        return {
            "prior_runs": 0.0,
            "prior_completion_rate": 0.0,
            "prior_avg_time_s": 0.0,
            "prior_avg_takedowns": 0.0,
            "prior_avg_alerts": 0.0,
            "prior_avg_ability_uses": 0.0,
            "prior_avg_survival_s": 0.0,
            "prior_takedown_accuracy": 0.0,
            "prior_death_rate": 0.0,
        }

    def avg(key: str, fallback: str | None = None) -> float:
        total = 0.0
        for run in runs:
            value = run.get(key)
            if value is None and fallback:
                value = run.get(fallback)
            total += float(value or 0.0)
        return total / n

    attempts = sum(int(run.get("takedown_attempts") or 0) for run in runs)
    hits = sum(int(run.get("takedown_hits") or 0) for run in runs)
    return {
        "prior_runs": float(n),
        "prior_completion_rate": sum(1 for r in runs if int(r.get("completed") or 0)) / n,
        "prior_avg_time_s": avg("time_s"),
        "prior_avg_takedowns": avg("takedowns"),
        "prior_avg_alerts": avg("alerts"),
        "prior_avg_ability_uses": avg("ability_uses"),
        "prior_avg_survival_s": avg("survival_s", fallback="time_s"),
        "prior_takedown_accuracy": (hits / attempts) if attempts else 0.0,
        "prior_death_rate": sum(1 for r in runs if int(r.get("deaths") or 0) > 0) / n,
    }


def feature_row(
    *,
    player_level: int,
    mission_level: int,
    mission_tier: int | None = None,
    mission_timed: bool = False,
    character_id: str = "kestrel",
    objective_type: str = "eliminate",
    history: list[dict] | None = None,
) -> dict:
    """Build one validated, model-ready feature row."""
    history = history or []
    row = {
        "player_level": player_level,
        "mission_level": mission_level,
        "mission_tier": mission_tier if mission_tier is not None else level_tier(mission_level),
        "mission_timed": 1.0 if mission_timed else 0.0,
    }
    row.update(aggregate_history(history))
    character = character_id if character_id in CHARACTER_FEATURES else "kestrel"
    for cid, feature in CHARACTER_FEATURES.items():
        row[feature] = 1.0 if cid == character else 0.0
    objective = objective_type if objective_type in OBJECTIVE_FEATURES else "eliminate"
    for oid, feature in OBJECTIVE_FEATURES.items():
        row[feature] = 1.0 if oid == objective else 0.0
    return validate_features(row)
