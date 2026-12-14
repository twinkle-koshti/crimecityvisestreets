"""Inference module for the advisory difficulty model.

The FastAPI backend calls this module. If the joblib model (or its metadata)
is missing or fails to load, prediction degrades safely to a documented
rule-based heuristic instead of raising an error.
"""

from __future__ import annotations

import json
import os
from pathlib import Path

import joblib
import pandas as pd

from .features import (
    FEATURE_COLUMNS,
    LABEL_DESCRIPTIONS,
    LABEL_TO_DIFFICULTY,
    validate_features,
)

BACKEND_DIR = Path(__file__).resolve().parents[2]
DEFAULT_ARTIFACT_DIR = BACKEND_DIR / "ml" / "artifacts"
DEFAULT_MODEL_PATH = DEFAULT_ARTIFACT_DIR / "difficulty_model.joblib"
DEFAULT_METADATA_PATH = DEFAULT_ARTIFACT_DIR / "model_metadata.json"
DEFAULT_METRICS_PATH = DEFAULT_ARTIFACT_DIR / "evaluation_metrics.json"

FALLBACK_EASY_THRESHOLD = 0.20
FALLBACK_HARD_THRESHOLD = 0.38

_MODEL_CACHE: dict = {}


def _resolve_paths(model_path=None, metadata_path=None, metrics_path=None):
    model = Path(model_path or os.environ.get("ARENA_ML_MODEL") or DEFAULT_MODEL_PATH)
    metadata = Path(metadata_path or os.environ.get("ARENA_ML_METADATA") or DEFAULT_METADATA_PATH)
    metrics = Path(metrics_path or os.environ.get("ARENA_ML_METRICS") or DEFAULT_METRICS_PATH)
    return model, metadata, metrics


def reset_cache():
    _MODEL_CACHE.clear()


def _load_model(model_path: Path):
    try:
        stat = model_path.stat()
    except OSError:
        return None, "model_file_missing"
    key = str(model_path.resolve())
    mtime = stat.st_mtime_ns
    cached = _MODEL_CACHE.get(key)
    if cached and cached.get("mtime") == mtime:
        return cached["model"], cached.get("error")
    try:
        model = joblib.load(model_path)
        if not hasattr(model, "predict"):
            raise TypeError("artifact has no predict()")
        _MODEL_CACHE[key] = {"mtime": mtime, "model": model, "error": None}
        return model, None
    except Exception as exc:  # corrupt or incompatible artifact -> safe fallback
        error = f"model_load_failed: {type(exc).__name__}"
        _MODEL_CACHE[key] = {"mtime": mtime, "model": None, "error": error}
        return None, error


def _load_json(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return None


def _fallback_heuristic(features: dict) -> tuple[str, float]:
    level_norm = (features["player_level"] - 1.0) / 19.0
    score = (
        0.30 * features["accuracy"]
        + 0.26 * features["mission_completion_rate"]
        + 0.14 * min(features["avg_survival_s"] / 240.0, 1.0)
        + 0.10 * min(features["ability_usage_per_min"] / 80.0, 1.0)
        + 0.08 * min(features["kills"] / 80.0, 1.0)
        + 0.06 * min(max(level_norm, 0.0), 1.0)
        - 0.28 * min(features["deaths"] / 12.0, 1.0)
        - 0.22 * min(features["damage_received"] / 1500.0, 1.0)
    )
    if score < FALLBACK_EASY_THRESHOLD:
        return "easy", score
    if score < FALLBACK_HARD_THRESHOLD:
        return "standard", score
    return "hard", score


def predict_difficulty(
    raw_features: dict | None,
    model_path=None,
    metadata_path=None,
) -> dict:
    """Return an advisory difficulty recommendation for one feature vector."""
    features = validate_features(raw_features)
    model_file, metadata_file, _ = _resolve_paths(model_path=model_path, metadata_path=metadata_path)
    model, load_error = _load_model(model_file)
    metadata = _load_json(metadata_file) or {}

    if model is not None:
        try:
            frame = pd.DataFrame([features], columns=FEATURE_COLUMNS)
            pred = model.predict(frame)[0]
            label = str(pred)
            probabilities: dict = {}
            confidence = None
            if hasattr(model, "predict_proba"):
                proba = model.predict_proba(frame)[0]
                classes = [str(c) for c in model.classes_]
                probabilities = {
                    cls: round(float(prob), 4) for cls, prob in zip(classes, proba)
                }
                confidence = round(float(max(proba)), 4)
            if label not in LABEL_TO_DIFFICULTY:
                raise ValueError("unknown predicted label")  # type: ignore[arg-type]
            return {
                "model_loaded": True,
                "fallback": False,
                "source": "ml_model",
                "model_version": metadata.get("model_version", "unknown"),
                "label": label,
                "label_description": LABEL_DESCRIPTIONS.get(label, ""),
                "recommended_difficulty": LABEL_TO_DIFFICULTY[label],
                "confidence": confidence,
                "probabilities": probabilities,
                "features": features,
                "data_origin": "synthetic_generated",
                "advisory_only": True,
                "note": "Advisory suggestion from a locally trained model. It does not control "
                "realtime combat or multiplayer outcomes.",
            }
        except Exception as exc:
            load_error = f"prediction_failed: {type(exc).__name__}"

    label, score = _fallback_heuristic(features)
    return {
        "model_loaded": False,
        "fallback": True,
        "source": "fallback_heuristic",
        "fallback_reason": load_error or "model_unavailable",
        "model_version": None,
        "label": label,
        "label_description": LABEL_DESCRIPTIONS.get(label, ""),
        "recommended_difficulty": LABEL_TO_DIFFICULTY[label],
        "confidence": None,
        "probabilities": {},
        "heuristic_score": round(float(score), 4),
        "features": features,
        "data_origin": "rule_based_fallback",
        "advisory_only": True,
        "note": "ML artifact unavailable; used the documented rule-based fallback heuristic. "
        "No realtime combat decision depends on this value.",
    }


def model_info() -> dict:
    model_file, metadata_file, metrics_file = _resolve_paths()
    model, load_error = _load_model(model_file)
    metadata = _load_json(metadata_file)
    metrics = _load_json(metrics_file)
    info = {
        "available": model is not None,
        "model_loaded": model is not None,
        "load_error": load_error if model is None else None,
        "model_path": str(model_file).replace("\\", "/"),
        "metadata_path": str(metadata_file).replace("\\", "/"),
        "metrics_path": str(metrics_file).replace("\\", "/"),
        "features": FEATURE_COLUMNS,
        "label_to_difficulty": LABEL_TO_DIFFICULTY,
        "label_descriptions": LABEL_DESCRIPTIONS,
        "advisory_only": True,
        "controls_realtime_combat": False,
        "controls_multiplayer": False,
        "fallback_behavior": "If the joblib artifact is missing or corrupt, /api/ml/predict "
        "returns source='fallback_heuristic' with a documented rule-based suggestion.",
        "metadata": metadata,
        "metrics": metrics,
    }
    if model is None:
        info["note"] = (
            "Model artifact is unavailable. Run 'python ml/train_model.py' from the backend "
            "folder to generate the documented synthetic dataset and train the model."
        )
    return info


def recommend_for_player(player_key: str) -> dict:
    """Build features from real stored run history and return a recommendation."""
    from .. import db

    profile = db.get_progress(player_key)
    rows = db.recent_difficulty_stats(player_key, limit=10)
    if rows:
        n = len(rows)
        kills = sum(float(r.get("kills", 0)) for r in rows) / n
        deaths = sum(float(r.get("deaths", 0)) for r in rows) / n
        accuracy = sum(float(r.get("accuracy", 0)) for r in rows) / n
        avg_survival = sum(
            float(r.get("duration_s", 0)) / (float(r.get("deaths", 0)) + 1.0) for r in rows
        ) / n
        total_missions = sum(int(r.get("missions_total", 0) or 0) for r in rows)
        completed_missions = sum(int(r.get("missions_completed", 0) or 0) for r in rows)
        mission_rate = (completed_missions / total_missions) if total_missions > 0 else 0.0
        damage = sum(float(r.get("damage_taken", 0)) for r in rows) / n
        total_minutes = sum(float(r.get("duration_s", 0)) for r in rows) / 60.0
        total_abilities = sum(int(r.get("ability_uses", 0) or 0) for r in rows)
        ability_pm = (total_abilities / total_minutes) if total_minutes > 0 else 0.0
        features = {
            "player_level": profile.get("level", 1),
            "kills": kills,
            "deaths": deaths,
            "accuracy": accuracy,
            "avg_survival_s": avg_survival,
            "mission_completion_rate": mission_rate,
            "damage_received": damage,
            "ability_usage_per_min": ability_pm,
        }
        basis = f"player_history_last_{n}_runs"
        note = "Features are aggregates of this player's most recent stored difficulty_stats rows."
    else:
        features = {
            "player_level": profile.get("level", 1),
            "kills": 0,
            "deaths": 0,
            "accuracy": 0,
            "avg_survival_s": 0,
            "mission_completion_rate": 0,
            "damage_received": 0,
            "ability_usage_per_min": 0,
        }
        basis = "defaults_no_run_history"
        note = "No finished runs stored yet, so baseline defaults are used with the player's level."

    result = predict_difficulty(features)
    result.update(
        {
            "player_key": player_key,
            "runs_used": len(rows),
            "feature_basis": basis,
            "feature_note": note,
        }
    )
    return result
