"""Shared feature schema and validation for the ML difficulty model."""

from __future__ import annotations

import math

FEATURE_COLUMNS = [
    "player_level",
    "kills",
    "deaths",
    "accuracy",
    "avg_survival_s",
    "mission_completion_rate",
    "damage_received",
    "ability_usage_per_min",
]

FEATURE_BOUNDS = {
    "player_level": (1.0, 100.0),
    "kills": (0.0, 100000.0),
    "deaths": (0.0, 100000.0),
    "accuracy": (0.0, 1.0),
    "avg_survival_s": (0.0, 7200.0),
    "mission_completion_rate": (0.0, 1.0),
    "damage_received": (0.0, 1000000.0),
    "ability_usage_per_min": (0.0, 100000.0),
}

FEATURE_DEFAULTS = {
    "player_level": 1.0,
    "kills": 0.0,
    "deaths": 0.0,
    "accuracy": 0.0,
    "avg_survival_s": 0.0,
    "mission_completion_rate": 0.0,
    "damage_received": 0.0,
    "ability_usage_per_min": 0.0,
}

FEATURE_LABELS = {
    "player_level": "Player level",
    "kills": "Kills per run",
    "deaths": "Deaths per run",
    "accuracy": "Bolt accuracy (0-1)",
    "avg_survival_s": "Average survival time (s)",
    "mission_completion_rate": "Mission completion rate (0-1)",
    "damage_received": "Damage received per run",
    "ability_usage_per_min": "Ability uses per minute",
}

LABEL_TO_DIFFICULTY = {
    "easy": 0.85,
    "standard": 1.0,
    "hard": 1.15,
}

LABEL_DESCRIPTIONS = {
    "easy": "Relaxed enemies - recommended for new or recovering players.",
    "standard": "Balanced enemies - the default adaptive baseline.",
    "hard": "Tougher, faster enemies - recommended for confident players.",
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
