"""Data-science analytics over real stored gameplay records.

Every number is computed from SQLite rows via pandas. When a field is missing
(older rows before stats_version=1, or an empty database) the result is None
and the coverage note explains why - no values are invented.
"""

from __future__ import annotations

import io
import math

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from . import db  # noqa: E402

CSV_COLUMNS = [
    "id",
    "player_key",
    "player_name",
    "mode",
    "kills",
    "deaths",
    "damage_taken",
    "damage_dealt",
    "accuracy",
    "duration_s",
    "difficulty",
    "player_level",
    "level",
    "missions_total",
    "missions_completed",
    "ability_uses",
    "score",
    "won",
    "stats_version",
    "created_at",
]

CHART_NAMES = [
    "difficulty_distribution",
    "kill_death_by_mode",
    "mission_completion",
    "survival_duration",
    "ability_usage",
    "player_performance",
]

_BG = "#0d1424"
_PANEL = "#121b30"
_TEXT = "#d7e6ff"
_MUTED = "#7f93b3"
_CYAN = "#45e0ff"
_ORANGE = "#ff8a3d"
_PURPLE = "#b06bff"
_GRID = "#243250"


def _num(value):
    if value is None:
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(number):
        return None
    return number


def _round(value, digits: int = 4):
    number = _num(value)
    return None if number is None else round(number, digits)


def _load_frames():
    runs = db.get_difficulty_stats()
    matches = db.get_matches()
    runs_df = pd.DataFrame(runs)
    matches_df = pd.DataFrame(matches)
    return runs_df, matches_df


def _prepare_runs(runs_df: pd.DataFrame) -> pd.DataFrame:
    if runs_df.empty:
        return runs_df
    df = runs_df.copy()
    for col in (
        "kills",
        "deaths",
        "damage_taken",
        "damage_dealt",
        "accuracy",
        "duration_s",
        "difficulty",
        "player_level",
        "level",
        "missions_total",
        "missions_completed",
        "ability_uses",
        "score",
        "stats_version",
    ):
        if col not in df.columns:
            df[col] = np.nan
        df[col] = pd.to_numeric(df[col], errors="coerce")
    if "won" not in df.columns:
        df["won"] = np.nan
    df["won"] = pd.to_numeric(df["won"], errors="coerce")
    df["mode"] = df["mode"].fillna("unknown").astype(str)
    df["player_name"] = df["player_name"].fillna(df.get("player_key", "unknown")).astype(str)
    df["survival_est_s"] = df["duration_s"] / (df["deaths"].fillna(0) + 1.0)
    return df


def build_summary() -> dict:
    runs_raw, matches_raw = _load_frames()
    runs = _prepare_runs(runs_raw)
    has_runs = not runs.empty
    has_matches = not matches_raw.empty

    total_runs = int(len(runs))
    legacy_rows = int((runs["stats_version"].fillna(0) == 0).sum()) if has_runs else 0
    enriched = runs[runs["stats_version"].fillna(0) >= 1].copy() if has_runs else runs
    enriched_rows = int(len(enriched))

    if has_runs:
        total_kills = int(runs["kills"].fillna(0).sum())
        total_deaths = int(runs["deaths"].fillna(0).sum())
        avg_kills = _round(runs["kills"].mean())
        avg_deaths = _round(runs["deaths"].mean())
        avg_accuracy = _round(runs["accuracy"].mean())
        avg_survival = _round(runs["survival_est_s"].mean())
        avg_duration = _round(runs["duration_s"].mean())
        avg_damage_taken = _round(runs["damage_taken"].mean())
        avg_damage_dealt = _round(runs["damage_dealt"].mean())
        avg_difficulty = _round(runs["difficulty"].mean())
        kd_ratio = _round(total_kills / total_deaths, 2) if total_deaths > 0 else None
        unique_players = int(runs["player_key"].nunique())
        overall_win_rate = _round((runs["won"] == 1).mean()) if runs["won"].notna().any() else None
        mode_counts = {str(k): int(v) for k, v in runs["mode"].value_counts().items()}
        difficulty_distribution = [
            {"bucket": "easy (<0.95)", "count": int((runs["difficulty"] < 0.95).sum())},
            {
                "bucket": "standard (0.95-1.08)",
                "count": int(((runs["difficulty"] >= 0.95) & (runs["difficulty"] < 1.08)).sum()),
            },
            {"bucket": "hard (>=1.08)", "count": int((runs["difficulty"] >= 1.08).sum())},
        ]
        modes = []
        for mode, group in runs.groupby("mode"):
            modes.append(
                {
                    "mode": str(mode),
                    "runs": int(len(group)),
                    "total_kills": int(group["kills"].fillna(0).sum()),
                    "total_deaths": int(group["deaths"].fillna(0).sum()),
                    "avg_kills": _round(group["kills"].mean()),
                    "avg_deaths": _round(group["deaths"].mean()),
                    "avg_duration_s": _round(group["duration_s"].mean()),
                }
            )
        modes.sort(key=lambda m: m["runs"], reverse=True)
    else:
        total_kills = 0
        total_deaths = 0
        avg_kills = avg_deaths = avg_accuracy = avg_survival = avg_duration = None
        avg_damage_taken = avg_damage_dealt = avg_difficulty = None
        kd_ratio = None
        unique_players = 0
        overall_win_rate = None
        mode_counts = {}
        difficulty_distribution = []
        modes = []

    # Mission completion (only enriched rows record missions_total/missions_completed).
    if enriched_rows > 0:
        enriched_has_missions = enriched[enriched["missions_total"].fillna(0) > 0]
        if not enriched_has_missions.empty:
            m_total = int(enriched_has_missions["missions_total"].fillna(0).sum())
            m_done = int(enriched_has_missions["missions_completed"].fillna(0).sum())
            mission_completion_rate = _round(m_done / m_total) if m_total > 0 else None
            mission_rows = int(len(enriched_has_missions))
        else:
            mission_completion_rate = None
            mission_rows = 0
        enriched_known = enriched[enriched["won"].notna()]
        known_rows = int(len(enriched_known))
        if known_rows > 0:
            wins = int((enriched_known["won"] == 1).sum())
            failures = int((enriched_known["won"] == 0).sum())
            win_rate = _round(wins / known_rows)
            level_failure_rate = _round(failures / known_rows)
        else:
            win_rate = None
            level_failure_rate = None
        ability_rows = int(len(enriched))
        avg_ability_uses = _round(enriched["ability_uses"].mean())
        total_minutes = float(enriched["duration_s"].fillna(0).sum()) / 60.0
        ability_per_min = (
            _round(float(enriched["ability_uses"].fillna(0).sum()) / total_minutes)
            if total_minutes > 0
            else None
        )
        avg_run_score = _round(enriched["score"].mean())
    else:
        mission_completion_rate = None
        mission_rows = 0
        known_rows = 0
        win_rate = None
        level_failure_rate = None
        ability_rows = 0
        avg_ability_uses = None
        ability_per_min = None
        avg_run_score = None

    # Level failure breakdown (story levels, only rows with known win state).
    level_failures = []
    if enriched_rows > 0:
        story_known = enriched[(enriched["mode"] == "story") & enriched["won"].notna()]
        for lvl, group in story_known.groupby("level"):
            if pd.isna(lvl):
                continue
            fails = int((group["won"] == 0).sum())
            level_failures.append(
                {
                    "level": int(lvl),
                    "runs": int(len(group)),
                    "failures": fails,
                    "failure_rate": _round(fails / len(group)),
                }
            )
        level_failures.sort(key=lambda item: item["level"])

    # Score KPIs come from the matches table (stored for every finished run).
    if has_matches:
        scores = pd.to_numeric(matches_raw.get("score"), errors="coerce").dropna()
        match_kills = pd.to_numeric(matches_raw.get("kills"), errors="coerce").dropna()
        total_matches = int(len(matches_raw))
        avg_score = _round(scores.mean()) if not scores.empty else None
        max_score = int(scores.max()) if not scores.empty else None
        avg_match_kills = _round(match_kills.mean()) if not match_kills.empty else None
    else:
        total_matches = 0
        avg_score = max_score = avg_match_kills = None

    top_players = []
    if has_runs:
        grouped = (
            runs.groupby("player_name")
            .agg(
                runs=("id", "count"),
                total_kills=("kills", "sum"),
                total_deaths=("deaths", "sum"),
                avg_kills=("kills", "mean"),
                avg_deaths=("deaths", "mean"),
                avg_accuracy=("accuracy", "mean"),
                avg_survival_s=("survival_est_s", "mean"),
            )
            .sort_values("total_kills", ascending=False)
            .head(8)
        )
        for name, row in grouped.iterrows():
            top_players.append(
                {
                    "player_name": str(name),
                    "runs": int(row["runs"]),
                    "total_kills": int(row["total_kills"]),
                    "total_deaths": int(row["total_deaths"]),
                    "avg_kills": _round(row["avg_kills"]),
                    "avg_deaths": _round(row["avg_deaths"]),
                    "avg_accuracy": _round(row["avg_accuracy"]),
                    "avg_survival_s": _round(row["avg_survival_s"]),
                }
            )

    return {
        "generated_at": pd.Timestamp.now(tz="UTC").isoformat(),
        "data_source": {
            "tables": ["difficulty_stats", "matches", "players"],
            "database": "SQLite (backend/data/arena.db)",
            "records_used": {
                "difficulty_stats": total_runs,
                "matches": total_matches,
            },
            "enriched_rows": enriched_rows,
            "legacy_rows": legacy_rows,
        },
        "empty": total_runs == 0 and total_matches == 0,
        "no_run_data": total_runs == 0,
        "coverage_notes": [
            "core metrics come from all difficulty_stats rows; legacy rows (stats_version=0) lack mission, score, win and ability fields.",
            "mission_completion_rate, win_rate, level_failure_rate and ability usage only use enriched rows (stats_version>=1).",
            "avg_score is computed from the matches table because every finished run stores a match record there.",
            "kd_ratio is total kills / total deaths and is None when total deaths is 0.",
        ],
        "kpis": {
            "total_runs": total_runs,
            "unique_players": unique_players,
            "total_matches": total_matches,
            "total_kills": total_kills,
            "total_deaths": total_deaths,
            "kd_ratio": kd_ratio,
            "avg_kills": avg_kills,
            "avg_deaths": avg_deaths,
            "avg_accuracy": avg_accuracy,
            "avg_survival_s": avg_survival,
            "avg_duration_s": avg_duration,
            "avg_damage_taken": avg_damage_taken,
            "avg_damage_dealt": avg_damage_dealt,
            "avg_difficulty": avg_difficulty,
            "avg_score": avg_score,
            "max_score": max_score,
            "avg_match_kills": avg_match_kills,
            "mission_completion_rate": mission_completion_rate,
            "win_rate": win_rate,
            "overall_win_rate_all_runs": overall_win_rate,
            "level_failure_rate": level_failure_rate,
            "avg_ability_uses": avg_ability_uses,
            "ability_usage_per_min": ability_per_min,
            "avg_run_score": avg_run_score,
        },
        "coverage": {
            "mission_rows": mission_rows,
            "outcome_known_rows": known_rows,
            "ability_rows": ability_rows,
        },
        "mode_counts": mode_counts,
        "modes": modes,
        "difficulty_distribution": difficulty_distribution,
        "level_failures": level_failures,
        "top_players": top_players,
        "charts": [f"/api/analytics/chart/{name}.png" for name in CHART_NAMES],
    }


def export_csv() -> str:
    runs_raw, _ = _load_frames()
    if runs_raw.empty:
        return ",".join(CSV_COLUMNS) + "\n"
    df = runs_raw.copy()
    for col in CSV_COLUMNS:
        if col not in df.columns:
            df[col] = np.nan
    df = df[CSV_COLUMNS]
    if "won" in df.columns:
        df["won"] = df["won"].map(lambda v: "" if v is None or pd.isna(v) else int(v))
    for col in ("accuracy", "duration_s", "difficulty", "damage_taken", "damage_dealt"):
        df[col] = pd.to_numeric(df[col], errors="coerce").round(4)
    return df.to_csv(index=False)


def _new_figure():
    fig, ax = plt.subplots(figsize=(6.4, 3.6), dpi=110)
    fig.patch.set_facecolor(_BG)
    ax.set_facecolor(_PANEL)
    ax.tick_params(colors=_TEXT, labelsize=8)
    for spine in ax.spines.values():
        spine.set_color(_GRID)
    ax.grid(True, axis="y", color=_GRID, linewidth=0.6, alpha=0.8)
    ax.set_axisbelow(True)
    return fig, ax


def _style_title(ax, title: str):
    ax.set_title(title, color=_TEXT, fontsize=11, pad=10, loc="left")


def _placeholder(ax, message: str):
    ax.clear()
    ax.set_facecolor(_PANEL)
    ax.axis("off")
    ax.text(
        0.5,
        0.5,
        message,
        color=_MUTED,
        fontsize=10,
        ha="center",
        va="center",
        wrap=True,
        transform=ax.transAxes,
    )


def _fig_to_png(fig) -> bytes:
    buffer = io.BytesIO()
    fig.tight_layout()
    fig.savefig(buffer, format="png", facecolor=fig.get_facecolor())
    plt.close(fig)
    return buffer.getvalue()


def _chart_difficulty(runs: pd.DataFrame) -> bytes:
    fig, ax = _new_figure()
    if runs.empty:
        _placeholder(ax, "No gameplay runs recorded yet")
        return _fig_to_png(fig)
    buckets = [
        ("easy\n<0.95", int((runs["difficulty"] < 0.95).sum()), _CYAN),
        (
            "standard\n0.95-1.08",
            int(((runs["difficulty"] >= 0.95) & (runs["difficulty"] < 1.08)).sum()),
            _ORANGE,
        ),
        ("hard\n>=1.08", int((runs["difficulty"] >= 1.08).sum()), _PURPLE),
    ]
    labels = [b[0] for b in buckets]
    values = [b[1] for b in buckets]
    bars = ax.bar(labels, values, color=[b[2] for b in buckets], width=0.55)
    for bar, value in zip(bars, values):
        ax.text(
            bar.get_x() + bar.get_width() / 2,
            bar.get_height(),
            str(value),
            ha="center",
            va="bottom",
            color=_TEXT,
            fontsize=9,
        )
    _style_title(ax, "Difficulty distribution (stored runs)")
    ax.set_ylabel("runs", color=_MUTED, fontsize=8)
    return _fig_to_png(fig)


def _chart_kill_death(runs: pd.DataFrame) -> bytes:
    fig, ax = _new_figure()
    if runs.empty:
        _placeholder(ax, "No gameplay runs recorded yet")
        return _fig_to_png(fig)
    modes = list(runs["mode"].unique())
    avg_kills = [float(runs.loc[runs["mode"] == m, "kills"].mean()) for m in modes]
    avg_deaths = [float(runs.loc[runs["mode"] == m, "deaths"].mean()) for m in modes]
    x = np.arange(len(modes))
    width = 0.36
    b1 = ax.bar(x - width / 2, avg_kills, width, label="avg kills", color=_CYAN)
    b2 = ax.bar(x + width / 2, avg_deaths, width, label="avg deaths", color=_ORANGE)
    for bars in (b1, b2):
        for bar in bars:
            ax.text(
                bar.get_x() + bar.get_width() / 2,
                bar.get_height(),
                f"{bar.get_height():.1f}",
                ha="center",
                va="bottom",
                color=_TEXT,
                fontsize=7,
            )
    ax.set_xticks(x)
    ax.set_xticklabels(modes)
    legend = ax.legend(facecolor=_PANEL, edgecolor=_GRID, labelcolor=_TEXT, fontsize=8)
    legend.get_frame().set_alpha(0.9)
    _style_title(ax, "Average kills vs deaths by mode")
    return _fig_to_png(fig)


def _chart_mission(enriched: pd.DataFrame) -> bytes:
    fig, ax = _new_figure()
    relevant = enriched[enriched["missions_total"].fillna(0) > 0] if not enriched.empty else enriched
    if relevant.empty:
        _placeholder(ax, "No mission outcome data yet\n(new runs record missions_total / missions_completed)")
        return _fig_to_png(fig)
    total = int(relevant["missions_total"].sum())
    done = int(relevant["missions_completed"].sum())
    failed = max(0, total - done)
    bars = ax.bar(["completed", "not completed"], [done, failed], color=[_CYAN, _ORANGE], width=0.5)
    for bar, value in zip(bars, [done, failed]):
        ax.text(
            bar.get_x() + bar.get_width() / 2,
            bar.get_height(),
            str(value),
            ha="center",
            va="bottom",
            color=_TEXT,
            fontsize=9,
        )
    _style_title(ax, f"Mission completion ({done}/{total} = {done / total * 100:.0f}%)")
    return _fig_to_png(fig)


def _chart_survival(runs: pd.DataFrame) -> bytes:
    fig, ax = _new_figure()
    if runs.empty:
        _placeholder(ax, "No gameplay runs recorded yet")
        return _fig_to_png(fig)
    values = runs["survival_est_s"].dropna().to_numpy()
    ax.hist(values, bins=min(12, max(3, len(values))), color=_PURPLE, edgecolor=_BG)
    _style_title(ax, "Estimated survival time per run (duration / (deaths + 1))")
    ax.set_xlabel("seconds", color=_MUTED, fontsize=8)
    ax.set_ylabel("runs", color=_MUTED, fontsize=8)
    return _fig_to_png(fig)


def _chart_ability(enriched: pd.DataFrame) -> bytes:
    fig, ax = _new_figure()
    if enriched.empty:
        _placeholder(ax, "No ability usage data yet\n(new runs record ability_uses)")
        return _fig_to_png(fig)
    grouped = enriched.groupby("mode")["ability_uses"].mean().sort_values(ascending=False)
    bars = ax.bar(list(grouped.index), [float(v) for v in grouped.values], color=_CYAN, width=0.5)
    for bar in bars:
        ax.text(
            bar.get_x() + bar.get_width() / 2,
            bar.get_height(),
            f"{bar.get_height():.1f}",
            ha="center",
            va="bottom",
            color=_TEXT,
            fontsize=8,
        )
    _style_title(ax, "Average ability uses per run by mode")
    ax.set_ylabel("uses / run", color=_MUTED, fontsize=8)
    return _fig_to_png(fig)


def _chart_player_performance(runs: pd.DataFrame) -> bytes:
    fig, ax = _new_figure()
    if runs.empty:
        _placeholder(ax, "No player performance data yet")
        return _fig_to_png(fig)
    grouped = (
        runs.groupby("player_name")
        .agg(total_kills=("kills", "sum"), avg_survival=("survival_est_s", "mean"))
        .sort_values("total_kills", ascending=False)
        .head(8)
        .iloc[::-1]
    )
    bars = ax.barh(
        [str(i) for i in grouped.index],
        [float(v) for v in grouped["total_kills"]],
        color=_ORANGE,
        height=0.6,
    )
    for bar in bars:
        ax.text(
            bar.get_width(),
            bar.get_y() + bar.get_height() / 2,
            f" {int(bar.get_width())}",
            va="center",
            color=_TEXT,
            fontsize=8,
        )
    _style_title(ax, "Top players by total kills (stored runs)")
    ax.set_xlabel("total kills", color=_MUTED, fontsize=8)
    return _fig_to_png(fig)


def build_chart(name: str) -> bytes | None:
    if name not in CHART_NAMES:
        return None
    runs_raw, _ = _load_frames()
    runs = _prepare_runs(runs_raw)
    enriched = runs[runs["stats_version"].fillna(0) >= 1] if not runs.empty else runs
    builders = {
        "difficulty_distribution": lambda: _chart_difficulty(runs),
        "kill_death_by_mode": lambda: _chart_kill_death(runs),
        "mission_completion": lambda: _chart_mission(enriched),
        "survival_duration": lambda: _chart_survival(runs),
        "ability_usage": lambda: _chart_ability(enriched),
        "player_performance": lambda: _chart_player_performance(runs),
    }
    png = builders[name]()
    try:
        out_dir = db.DB_DIR / "analytics"
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / f"{name}.png").write_bytes(png)
    except OSError:
        pass
    return png
