"""Data-science analytics over the REAL gameplay rows stored in SQLite.

Every number here is computed from ``hunter_runs``. When the database is empty
(or a telemetry field predates the current schema) the result reports an empty
state / ``None`` instead of inventing values. No synthetic rows are mixed in.
"""

from __future__ import annotations

import hashlib
import io
from datetime import datetime, timedelta, timezone

import pandas as pd

from . import db
from .ml.segmentation import segment_players

NUMERIC_COLUMNS = [
    "time_s",
    "survival_s",
    "takedowns",
    "alerts",
    "guard_encounters",
    "takedown_attempts",
    "takedown_hits",
    "ability_uses",
    "damage_taken",
    "deaths",
    "difficulty_multiplier",
    "coins_collected",
    "gems_collected",
]

SURVIVAL_BUCKETS = [
    (0, 15, "0-15s"),
    (15, 30, "15-30s"),
    (30, 60, "30-60s"),
    (60, 120, "1-2m"),
    (120, 300, "2-5m"),
    (300, None, "5m+"),
]


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _load_frame() -> tuple[pd.DataFrame, dict]:
    """Load, validate and lightly clean real runs. Returns (frame, quality)."""
    all_runs = db.all_runs(include_tutorial=True)
    quality = {
        "total_rows": len(all_runs),
        "tutorial_rows_excluded": 0,
        "invalid_rows_excluded": 0,
        "rows_without_telemetry": 0,
        "duplicate_rows": 0,
        "cleaning_rules": [
            "Tutorial runs are excluded from analytics.",
            "Rows with out-of-range level ids, negative durations or non-binary completion are excluded.",
            "Rows created before telemetry existed keep zero defaults and are counted as 'without telemetry'.",
            "Completion rate = completed / all valid non-tutorial runs.",
        ],
    }
    if not all_runs:
        quality["valid_rows"] = 0
        return pd.DataFrame(), quality

    frame = pd.DataFrame(all_runs)
    quality["duplicate_rows"] = int(frame.duplicated(subset=["id"]).sum())
    frame = frame.drop_duplicates(subset=["id"])

    tutorial = frame["is_tutorial"].fillna(0).astype(int) == 1 if "is_tutorial" in frame else pd.Series(False, index=frame.index)
    quality["tutorial_rows_excluded"] = int(tutorial.sum())
    frame = frame[~tutorial]

    for column in NUMERIC_COLUMNS:
        if column not in frame.columns:
            frame[column] = 0.0
        frame[column] = pd.to_numeric(frame[column], errors="coerce").fillna(0.0)
    for column, default in (
        ("applied_difficulty", "standard"),
        ("character_id", "kestrel"),
        ("failure_cause", ""),
        ("objective_type", ""),
    ):
        if column not in frame.columns:
            frame[column] = default
        frame[column] = frame[column].fillna(default)
    frame["level_id"] = pd.to_numeric(frame.get("level_id"), errors="coerce")
    frame["completed"] = pd.to_numeric(frame.get("completed"), errors="coerce").fillna(0).astype(int)

    before = len(frame)
    valid = (
        frame["level_id"].between(1, db.MAX_LEVEL)
        & frame["completed"].isin([0, 1])
        & (frame["time_s"] >= 0)
        & (frame["time_s"] <= 3600)
    )
    frame = frame[valid].copy()
    quality["invalid_rows_excluded"] = int(before - len(frame))

    telemetry = (
        (frame["takedown_attempts"] > 0)
        | (frame["ability_uses"] > 0)
        | (frame["guard_encounters"] > 0)
        | (frame["survival_s"] > 0)
    )
    quality["rows_without_telemetry"] = int((~telemetry).sum())
    if not frame.empty:
        frame["level_id"] = frame["level_id"].astype(int)
        frame["created_at_dt"] = pd.to_datetime(frame["created_at"], errors="coerce", utc=True)
    quality["valid_rows"] = int(len(frame))
    return frame, quality


def _rate(part: int, whole: int):
    return round(part / whole, 4) if whole else None


def _safe_round(value, digits: int = 2):
    if value is None:
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if number != number:
        return None
    return round(number, digits)


def empty_state(reason: str = "No gameplay runs have been recorded yet.") -> dict:
    return {"available": False, "reason": reason, "generated_at": _now_iso()}


def summary() -> dict:
    frame, quality = _load_frame()
    if frame.empty:
        result = empty_state()
        result["data_quality"] = quality
        return result

    total = len(frame)
    completions = int(frame["completed"].sum())
    failures = total - completions
    players = int(frame["player_key"].nunique())
    timed = frame[frame["time_s"] > 0]
    completed_runs = frame[frame["completed"] == 1]
    attempts = int(frame["takedown_attempts"].sum())
    hits = int(frame["takedown_hits"].sum())
    total_minutes = float(timed["time_s"].sum()) / 60.0

    return {
        "available": True,
        "generated_at": _now_iso(),
        "totals": {
            "players": players,
            "runs": total,
            "missions_attempted": int(frame["level_id"].nunique()),
            "completions": completions,
            "failures": failures,
            "takedowns": int(frame["takedowns"].sum()),
            "ability_uses": int(frame["ability_uses"].sum()),
        },
        "kpis": {
            "completion_rate": _rate(completions, total),
            "failure_rate": _rate(failures, total),
            "avg_survival_s": _safe_round(timed["survival_s"].mean()) if not timed.empty else None,
            "median_survival_s": _safe_round(timed["survival_s"].median()) if not timed.empty else None,
            "avg_completion_time_s": _safe_round(completed_runs["time_s"].mean())
            if not completed_runs.empty
            else None,
            "avg_alerts_per_run": _safe_round(frame["alerts"].mean()),
            "avg_ability_uses_per_run": _safe_round(frame["ability_uses"].mean()),
            "avg_ability_uses_per_minute": _safe_round(frame["ability_uses"].sum() / total_minutes, 3)
            if total_minutes
            else None,
            "takedown_accuracy": _rate(hits, attempts),
            "avg_guard_encounters": _safe_round(frame["guard_encounters"].mean()),
            "avg_damage_taken": _safe_round(frame["damage_taken"].mean()),
            "players_with_completion": int(completed_runs["player_key"].nunique()),
        },
        "data_quality": quality,
    }


def missions(limit: int = 100) -> dict:
    frame, quality = _load_frame()
    if frame.empty:
        result = empty_state()
        result["missions"] = []
        result["data_quality"] = quality
        return result

    rows = []
    for level_id, group in frame.groupby("level_id"):
        attempts = len(group)
        completions = int(group["completed"].sum())
        failures = attempts - completions
        takedown_attempts = int(group["takedown_attempts"].sum())
        takedown_hits = int(group["takedown_hits"].sum())
        completed_group = group[group["completed"] == 1]
        causes = group[(group["completed"] == 0) & (group["failure_cause"] != "")][
            "failure_cause"
        ]
        rows.append(
            {
                "level_id": int(level_id),
                "attempts": attempts,
                "completions": completions,
                "failures": failures,
                "completion_rate": _rate(completions, attempts),
                "avg_time_s": _safe_round(group["time_s"].mean()),
                "best_time_s": _safe_round(completed_group["time_s"].min())
                if not completed_group.empty
                else None,
                "avg_alerts": _safe_round(group["alerts"].mean()),
                "avg_survival_s": _safe_round(group["survival_s"].mean()),
                "avg_ability_uses": _safe_round(group["ability_uses"].mean()),
                "takedown_accuracy": _rate(takedown_hits, takedown_attempts),
                "top_failure_cause": causes.mode().iloc[0] if not causes.empty else None,
            }
        )
    rows.sort(key=lambda row: (-row["attempts"], row["level_id"]))
    return {
        "available": True,
        "generated_at": _now_iso(),
        "missions": rows[: max(1, min(100, int(limit)))],
        "data_quality": quality,
    }


def trends(days: int = 14) -> dict:
    days = max(1, min(90, int(days)))
    frame, _quality = _load_frame()
    if frame.empty:
        result = empty_state()
        result["points"] = []
        return result

    dated = frame.dropna(subset=["created_at_dt"]).copy()
    if dated.empty:
        result = empty_state("Stored runs have no parseable timestamps.")
        result["points"] = []
        return result

    dated["date"] = dated["created_at_dt"].dt.date
    end = datetime.now(timezone.utc).date()
    start = end - timedelta(days=days - 1)
    window = dated[dated["date"] >= start]

    points = []
    for offset in range(days):
        day = start + timedelta(days=offset)
        group = window[window["date"] == day]
        completions = int(group["completed"].sum())
        failures = len(group) - completions
        points.append(
            {
                "date": day.isoformat(),
                "runs": len(group),
                "completions": completions,
                "failures": failures,
                "players": int(group["player_key"].nunique()),
                "completion_rate": _rate(completions, len(group)),
            }
        )

    return {
        "available": bool(window["date"].nunique() > 0),
        "reason": None if window["date"].nunique() > 0 else f"No runs in the last {days} days.",
        "generated_at": _now_iso(),
        "days": days,
        "window_runs": int(len(window)),
        "first_activity": dated["date"].min().isoformat(),
        "last_activity": dated["date"].max().isoformat(),
        "points": points,
    }


def difficulty_distribution() -> dict:
    frame, _quality = _load_frame()
    predictions = pd.DataFrame(db.prediction_rows(limit=100000))
    if frame.empty and predictions.empty:
        result = empty_state()
        result["applied"] = []
        result["recommended"] = []
        return result

    applied = []
    if not frame.empty:
        for label in ("easy", "standard", "hard"):
            group = frame[frame["applied_difficulty"] == label]
            if group.empty:
                continue
            attempts = len(group)
            completions = int(group["completed"].sum())
            applied.append(
                {
                    "difficulty": label,
                    "runs": attempts,
                    "completions": completions,
                    "completion_rate": _rate(completions, attempts),
                    "share": _rate(attempts, len(frame)),
                }
            )

    recommended = []
    if not predictions.empty:
        for label in ("easy", "standard", "hard"):
            group = predictions[predictions["predicted_label"] == label]
            if group.empty:
                continue
            recommended.append(
                {
                    "difficulty": label,
                    "predictions": int(len(group)),
                    "share": _rate(len(group), len(predictions)),
                }
            )

    return {
        "available": bool(applied or recommended),
        "generated_at": _now_iso(),
        "applied": applied,
        "recommended": recommended,
        "note": "Applied bands come from stored runs; recommended bands come from logged ML predictions.",
    }


def survival_analysis() -> dict:
    frame, _quality = _load_frame()
    if frame.empty:
        result = empty_state()
        result["buckets"] = []
        return result

    valid = frame[frame["time_s"] > 0].copy()
    if valid.empty:
        result = empty_state("No runs have a positive survival duration yet.")
        result["buckets"] = []
        return result

    buckets = []
    for low, high, label in SURVIVAL_BUCKETS:
        if high is None:
            group = valid[valid["survival_s"] >= low]
        else:
            group = valid[(valid["survival_s"] >= low) & (valid["survival_s"] < high)]
        completions = int(group["completed"].sum())
        buckets.append(
            {
                "bucket": label,
                "runs": int(len(group)),
                "completions": completions,
                "failures": int(len(group) - completions),
            }
        )

    completed = valid[valid["completed"] == 1]["survival_s"]
    failed = valid[valid["completed"] == 0]["survival_s"]
    return {
        "available": True,
        "generated_at": _now_iso(),
        "buckets": buckets,
        "avg_completed_s": _safe_round(completed.mean()) if not completed.empty else None,
        "avg_failed_s": _safe_round(failed.mean()) if not failed.empty else None,
        "median_completed_s": _safe_round(completed.median()) if not completed.empty else None,
        "median_failed_s": _safe_round(failed.median()) if not failed.empty else None,
        "note": "Survival is the run duration up to completion, failure or extraction.",
    }


def ability_analysis() -> dict:
    frame, _quality = _load_frame()
    if frame.empty:
        result = empty_state()
        result["characters"] = []
        return result

    rows = []
    for character_id, group in frame.groupby("character_id"):
        minutes = float(group["time_s"].sum()) / 60.0
        attempts = int(group["takedown_attempts"].sum())
        hits = int(group["takedown_hits"].sum())
        completions = int(group["completed"].sum())
        rows.append(
            {
                "character_id": str(character_id),
                "runs": int(len(group)),
                "completions": completions,
                "completion_rate": _rate(completions, len(group)),
                "ability_uses": int(group["ability_uses"].sum()),
                "avg_ability_uses": _safe_round(group["ability_uses"].mean()),
                "ability_uses_per_minute": _safe_round(group["ability_uses"].sum() / minutes, 3)
                if minutes
                else None,
                "avg_takedowns": _safe_round(group["takedowns"].mean()),
                "takedown_accuracy": _rate(hits, attempts),
                "avg_survival_s": _safe_round(group["survival_s"].mean()),
            }
        )
    rows.sort(key=lambda row: -row["runs"])
    return {
        "available": True,
        "generated_at": _now_iso(),
        "characters": rows,
        "note": "Ability usage is the number of successful signature-ability activations per run.",
    }


def retention_analysis() -> dict:
    frame, _quality = _load_frame()
    minimum_players = 2
    minimum_span_days = 2
    if frame.empty:
        return empty_state("No runs have been recorded yet.")

    dated = frame.dropna(subset=["created_at_dt"]).copy()
    if dated.empty:
        return empty_state("Stored runs have no parseable timestamps.")

    dated["date"] = dated["created_at_dt"].dt.date
    span_days = (dated["date"].max() - dated["date"].min()).days + 1
    players = int(dated["player_key"].nunique())
    if players < minimum_players or span_days < minimum_span_days:
        result = empty_state(
            "Insufficient timestamped history for retention analysis "
            f"(need >= {minimum_players} players across >= {minimum_span_days} days; "
            f"found {players} players across {span_days} day(s))."
        )
        result.update({"players": players, "span_days": span_days})
        return result

    per_player = dated.groupby("player_key")["date"].nunique()
    returning = int((per_player > 1).sum())
    active_days = per_player.values
    return {
        "available": True,
        "generated_at": _now_iso(),
        "players": players,
        "span_days": span_days,
        "returning_players": returning,
        "returning_player_rate": _rate(returning, players),
        "avg_active_days": _safe_round(float(active_days.mean())) if len(active_days) else None,
        "note": "A returning player has recorded runs on more than one distinct UTC date.",
    }


def segments() -> dict:
    runs = db.all_runs(include_tutorial=False)
    result = segment_players(runs)
    result["generated_at"] = _now_iso()
    return result


def _pseudonym(player_key: str) -> str:
    digest = hashlib.sha256(f"crime-city-analytics::{player_key}".encode("utf-8")).hexdigest()
    return f"player_{digest[:12]}"


def export_csv() -> str:
    frame, _quality = _load_frame()
    columns = [
        "id",
        "player_key",
        "level_id",
        "character_id",
        "completed",
        "time_s",
        "survival_s",
        "takedowns",
        "takedown_attempts",
        "takedown_hits",
        "guard_encounters",
        "ability_uses",
        "damage_taken",
        "deaths",
        "alerts",
        "objective_type",
        "mission_timed",
        "applied_difficulty",
        "difficulty_multiplier",
        "adaptive_applied",
        "failure_cause",
        "rating",
        "created_at",
    ]
    if frame.empty:
        return ",".join(columns) + "\n"
    out = frame.copy()
    out["player_key"] = out["player_key"].map(_pseudonym)
    for column in columns:
        if column not in out.columns:
            out[column] = ""
    buffer = io.StringIO()
    out[columns].to_csv(buffer, index=False)
    return buffer.getvalue()


def dataset_overview() -> dict:
    """Compact coverage view used by the dashboard's data-quality panel."""
    frame, quality = _load_frame()
    if frame.empty:
        return {"available": False, "reason": "No gameplay rows stored yet.", "data_quality": quality}
    telemetry = frame[
        (frame["takedown_attempts"] > 0)
        | (frame["ability_uses"] > 0)
        | (frame["guard_encounters"] > 0)
    ]
    return {
        "available": True,
        "generated_at": _now_iso(),
        "players": int(frame["player_key"].nunique()),
        "runs": int(len(frame)),
        "runs_with_telemetry": int(len(telemetry)),
        "telemetry_coverage": _rate(len(telemetry), len(frame)),
        "first_run": frame["created_at"].min(),
        "last_run": frame["created_at"].max(),
        "data_quality": quality,
    }
