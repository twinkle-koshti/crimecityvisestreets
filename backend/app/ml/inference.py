"""Inference for the mission-outcome (adaptive difficulty) model.

The FastAPI backend calls this module. The model predicts the probability that
a player completes the selected mission from PRE-RUN features only. That
probability maps to an advisory difficulty band (easy / standard / hard) which
the game uses to nudge guard vision slightly on the next run.

If the joblib artifact or metadata is missing/corrupt, prediction degrades to a
documented rule-based fallback instead of raising. Every response states its
``source`` and ``dataset_origin`` so a synthetic demo model is never confused
with a model trained on real players.
"""

from __future__ import annotations

import json
import os
from pathlib import Path

import joblib
import pandas as pd

from .features import (
    EASY_BAND,
    FEATURE_COLUMNS,
    HARD_BAND,
    LABEL_DESCRIPTIONS,
    LABEL_TO_DIFFICULTY,
    feature_row,
    recommend_label,
    validate_features,
)

BACKEND_DIR = Path(__file__).resolve().parents[2]
DEFAULT_ARTIFACT_DIR = BACKEND_DIR / "ml" / "artifacts"
DEFAULT_MODEL_PATH = DEFAULT_ARTIFACT_DIR / "mission_success_model.joblib"
DEFAULT_METADATA_PATH = DEFAULT_ARTIFACT_DIR / "model_metadata.json"
DEFAULT_METRICS_PATH = DEFAULT_ARTIFACT_DIR / "evaluation_metrics.json"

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
        if not hasattr(model, "predict_proba"):
            raise TypeError("artifact has no predict_proba()")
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


def _fallback_probability(features: dict) -> float:
    """Documented rule-based fallback when no model artifact is available."""
    level_gap = max(0.0, (features["mission_level"] - features["player_level"]) / 100.0)
    score = (
        0.05
        + 2.10 * (features["prior_completion_rate"] - 0.5)
        + 0.90 * (features["prior_takedown_accuracy"] - 0.5)
        + 0.25 * min(features["prior_avg_takedowns"] / 8.0, 1.0)
        - 0.35 * min(features["prior_avg_alerts"] / 6.0, 1.0)
        + 0.20 * min(features["prior_avg_ability_uses"] / 6.0, 1.0)
        - 0.80 * level_gap
        - 0.30 * (features["mission_tier"] / 10.0)
        - 0.35 * features["mission_timed"]
    )
    probability = 1.0 / (1.0 + pow(2.718281828, -4.0 * score))
    return round(min(0.98, max(0.02, probability)), 4)


def _build_response(
    features: dict,
    probability: float,
    *,
    source: str,
    model_loaded: bool,
    metadata: dict | None = None,
    confidence: float | None = None,
    fallback_reason: str | None = None,
    features_source: str = "request",
    extra: dict | None = None,
) -> dict:
    label = recommend_label(probability)
    metadata = metadata or {}
    dataset = metadata.get("dataset") or {}
    response = {
        "model_loaded": model_loaded,
        "fallback": not model_loaded,
        "source": source,
        "model_version": metadata.get("model_version") if model_loaded else None,
        "model_type": metadata.get("model_type") if model_loaded else None,
        "dataset_origin": dataset.get("origin", "rule_based_fallback"),
        "dataset_label": dataset.get("label"),
        "dataset_is_synthetic": bool(dataset.get("synthetic", False)),
        "success_probability": round(float(probability), 4),
        "confidence": confidence,
        "label": label,
        "label_description": LABEL_DESCRIPTIONS.get(label, ""),
        "recommended_difficulty": LABEL_TO_DIFFICULTY[label],
        "difficulty_multiplier": LABEL_TO_DIFFICULTY[label],
        "probabilities": {
            "failed": round(1.0 - float(probability), 4),
            "completed": round(float(probability), 4),
        },
        "bands": {"easy_below": EASY_BAND, "hard_from": HARD_BAND},
        "features": features,
        "feature_source": features_source,
        "advisory_only": True,
        "note": (
            "Advisory recommendation from pre-run features. It nudges guard vision "
            "slightly on the next run and never controls realtime combat directly."
        ),
    }
    if fallback_reason:
        response["fallback_reason"] = fallback_reason
    if extra:
        response.update(extra)
    return response


def predict_features(raw_features: dict | None, *, model_path=None, metadata_path=None) -> dict:
    """Predict mission success for one pre-run feature vector."""
    features = validate_features(raw_features)
    model_file, metadata_file, _ = _resolve_paths(model_path=model_path, metadata_path=metadata_path)
    model, load_error = _load_model(model_file)
    metadata = _load_json(metadata_file) or {}

    if model is not None:
        try:
            frame = pd.DataFrame([features], columns=FEATURE_COLUMNS)
            proba = model.predict_proba(frame)[0]
            classes = [int(c) for c in model.classes_]
            completed_index = classes.index(1) if 1 in classes else 1
            probability = float(proba[completed_index])
            return _build_response(
                features,
                probability,
                source="ml_model",
                model_loaded=True,
                metadata=metadata,
                confidence=round(max(float(p) for p in proba), 4),
            )
        except Exception as exc:
            load_error = f"prediction_failed: {type(exc).__name__}"

    probability = _fallback_probability(features)
    return _build_response(
        features,
        probability,
        source="fallback_heuristic",
        model_loaded=False,
        metadata=metadata,
        fallback_reason=load_error or "model_unavailable",
    )


def recommend_for_player(
    player_key: str,
    *,
    level_id: int,
    character_id: str | None = None,
    objective_type: str = "eliminate",
    mission_timed: bool = False,
    mission_tier: int | None = None,
    persist: bool = True,
) -> dict:
    """Recommend a difficulty band for this player and mission."""
    from .. import db

    profile = db.get_profile(player_key)
    history = list(reversed(db.recent_runs(player_key, limit=100)))
    player_level = max(profile.get("unlocked_levels") or [1])
    character = character_id or profile.get("selected_character") or "kestrel"
    features = feature_row(
        player_level=player_level,
        mission_level=level_id,
        mission_tier=mission_tier,
        mission_timed=mission_timed,
        character_id=character,
        objective_type=objective_type,
        history=history,
    )
    result = predict_features(features)
    result.update(
        {
            "player_key": player_key,
            "level_id": level_id,
            "character_id": character,
            "runs_used": len(history),
            "player_level": player_level,
            "feature_source": (
                f"profile + last {len(history)} stored runs" if history else "profile only (no run history)"
            ),
        }
    )
    if persist:
        try:
            db.log_prediction(
                player_key,
                level_id,
                result["label"],
                result["success_probability"],
                result.get("confidence"),
                result["label"],
                result["difficulty_multiplier"],
                result.get("model_version"),
                result["source"],
            )
        except Exception:
            pass
    return result


def model_info() -> dict:
    model_file, metadata_file, metrics_file = _resolve_paths()
    model, load_error = _load_model(model_file)
    metadata = _load_json(metadata_file)
    metrics = _load_json(metrics_file)
    registry = None
    try:
        from .. import db

        registry = db.active_model()
    except Exception:
        registry = None
    dataset = (metadata or {}).get("dataset") or {}
    info = {
        "available": model is not None,
        "model_loaded": model is not None,
        "load_error": load_error if model is None else None,
        "source": "ml_model" if model is not None else "fallback_heuristic",
        "features": FEATURE_COLUMNS,
        "recommendation_bands": {
            "easy_below": EASY_BAND,
            "hard_from": HARD_BAND,
            "label_to_difficulty": LABEL_TO_DIFFICULTY,
            "label_descriptions": LABEL_DESCRIPTIONS,
        },
        "dataset_origin": dataset.get("origin"),
        "dataset_label": dataset.get("label"),
        "dataset_is_synthetic": bool(dataset.get("synthetic", False)),
        "metadata": metadata,
        "metrics": metrics,
        "registry": registry,
        "advisory_only": True,
        "controls_realtime_combat": False,
        "fallback_behavior": (
            "If the joblib artifact is missing or corrupt, predictions use the "
            "documented rule-based fallback heuristic and report source='fallback_heuristic'."
        ),
    }
    if model is None:
        info["note"] = (
            "Model artifact unavailable. Run 'python ml/train_model.py' from backend/ "
            "to regenerate the labelled synthetic demonstration model."
        )
    return info
