"""Player behaviour segmentation using KMeans over REAL stored runs.

There is no synthetic fallback here: segmentation is only reported when the
database contains at least two players with recorded runs. Otherwise the API
returns an explicit empty state so the dashboard never invents player groups.
"""

from __future__ import annotations

import warnings

import numpy as np
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score
from sklearn.preprocessing import StandardScaler

SEGMENT_FEATURES = [
    "completion_rate",
    "avg_alerts",
    "takedown_accuracy",
    "ability_uses_per_run",
    "death_rate",
    "avg_survival_s",
]

MIN_PLAYERS = 2


def _mean(values) -> float:
    values = list(values)
    return float(sum(values) / len(values)) if values else 0.0


def player_aggregates(runs: list[dict]) -> list[dict]:
    grouped: dict[str, list[dict]] = {}
    for run in runs:
        if int(run.get("is_tutorial") or 0):
            continue
        grouped.setdefault(str(run.get("player_key")), []).append(run)

    players = []
    for player_key, items in grouped.items():
        n = len(items)
        attempts = sum(int(r.get("takedown_attempts") or 0) for r in items)
        hits = sum(int(r.get("takedown_hits") or 0) for r in items)
        players.append(
            {
                "player_key": player_key,
                "runs": n,
                "completion_rate": sum(1 for r in items if int(r.get("completed") or 0)) / n,
                "avg_alerts": _mean(float(r.get("alerts") or 0) for r in items),
                "takedown_accuracy": (hits / attempts) if attempts else 0.0,
                "ability_uses_per_run": _mean(float(r.get("ability_uses") or 0) for r in items),
                "death_rate": sum(1 for r in items if int(r.get("deaths") or 0) > 0) / n,
                "avg_survival_s": _mean(
                    float(r.get("survival_s") or r.get("time_s") or 0) for r in items
                ),
            }
        )
    return players


def _describe_cluster(profile: dict) -> str:
    bits = []
    if profile["completion_rate"] >= 0.66:
        bits.append("high completion")
    elif profile["completion_rate"] <= 0.34:
        bits.append("low completion")
    else:
        bits.append("mixed completion")
    if profile["avg_alerts"] >= 2.5:
        bits.append("frequent alerts")
    elif profile["avg_alerts"] <= 0.8:
        bits.append("quiet runs")
    if profile["death_rate"] >= 0.5:
        bits.append("high death rate")
    elif profile["death_rate"] <= 0.15:
        bits.append("rarely dies")
    return ", ".join(bits)


def segment_players(runs: list[dict], random_state: int = 42) -> dict:
    players = player_aggregates(runs)
    n_players = len(players)
    base = {
        "available": False,
        "n_players": n_players,
        "n_runs": sum(int(p["runs"]) for p in players),
        "features": SEGMENT_FEATURES,
        "algorithm": "KMeans (standardized features)",
        "note": "Segmentation uses real stored runs only; no synthetic players are injected.",
    }
    if n_players < MIN_PLAYERS:
        base["reason"] = (
            f"Need at least {MIN_PLAYERS} players with recorded runs to cluster; "
            f"found {n_players}."
        )
        return base

    matrix = np.array(
        [[float(player[name]) for name in SEGMENT_FEATURES] for player in players],
        dtype=float,
    )
    scaled = StandardScaler().fit_transform(matrix)
    distinct_rows = np.unique(np.round(scaled, 6), axis=0)
    if len(distinct_rows) < 2:
        base["reason"] = (
            "The stored players have identical aggregate behaviour profiles, so clustering "
            "would not produce meaningful segments yet."
        )
        return base
    n_clusters = min(4, len(distinct_rows))
    model = KMeans(n_clusters=n_clusters, n_init=10, random_state=random_state)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        assignments = model.fit_predict(scaled)

    segments = []
    for cluster_id in range(n_clusters):
        members = [p for p, a in zip(players, assignments) if int(a) == cluster_id]
        if not members:
            continue
        profile = {
            name: round(_mean(float(m[name]) for m in members), 4)
            for name in SEGMENT_FEATURES
        }
        segments.append(
            {
                "cluster": cluster_id,
                "label": _describe_cluster(profile),
                "players": len(members),
                "runs": sum(int(m["runs"]) for m in members),
                "profile": profile,
            }
        )
    segments.sort(key=lambda s: s["profile"]["completion_rate"], reverse=True)

    silhouette = None
    if 1 < n_clusters < n_players:
        try:
            silhouette = round(float(silhouette_score(scaled, assignments)), 4)
        except Exception:
            silhouette = None

    base.update(
        {
            "available": True,
            "n_clusters": n_clusters,
            "segments": segments,
            "inertia": round(float(model.inertia_), 4),
            "silhouette": silhouette,
            "interpretation": (
                "Cluster labels are descriptive summaries of each group's real aggregate "
                "statistics, not fixed personas."
            ),
        }
    )
    return base
