"""Training pipeline for the mission-outcome (adaptive difficulty) model.

Task: binary classification. Given only pre-run features, predict whether the
player will complete the selected mission. The predicted probability is then
mapped to an advisory difficulty band used to nudge guard vision up or down.

The default reproducible path trains on the CLEARLY LABELLED synthetic
demonstration dataset. A separate path trains on real stored runs once enough
of them exist. Evaluation always happens on a held-out split, and the artifact
records which data origin it came from.
"""

from __future__ import annotations

import hashlib
import json
import warnings
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import StratifiedKFold, cross_validate, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from .dataset import (
    DATASET_DESCRIPTION,
    DATASET_LABEL,
    DEFAULT_ROWS,
    DEFAULT_SEED,
    REAL_DATASET_LABEL,
    build_dataset_from_runs,
    generate_synthetic_dataset,
    save_dataset,
)
from .features import (
    EASY_BAND,
    FEATURE_BOUNDS,
    FEATURE_COLUMNS,
    FEATURE_LABELS,
    HARD_BAND,
    LABEL_DESCRIPTIONS,
    LABEL_TO_DIFFICULTY,
)

MODEL_VERSION = "2.0.0"
BACKEND_DIR = Path(__file__).resolve().parents[2]
DEFAULT_ARTIFACT_DIR = BACKEND_DIR / "ml" / "artifacts"
MODEL_FILENAME = "mission_success_model.joblib"
DATASET_FILENAME = "training_data.csv"
METADATA_FILENAME = "model_metadata.json"
METRICS_FILENAME = "evaluation_metrics.json"
MIN_ROWS = 60
SCORE_THRESHOLD = 0.5


def _candidate_models(seed: int) -> dict:
    return {
        "logistic_regression": Pipeline(
            [
                ("scaler", StandardScaler()),
                ("classifier", LogisticRegression(max_iter=3000, random_state=seed)),
            ]
        ),
        "random_forest": RandomForestClassifier(
            n_estimators=240,
            max_depth=9,
            min_samples_leaf=3,
            random_state=seed,
            n_jobs=1,
            class_weight="balanced_subsample",
        ),
        "gradient_boosting": GradientBoostingClassifier(
            n_estimators=160,
            learning_rate=0.06,
            max_depth=3,
            random_state=seed,
        ),
    }


def _extract_interpretability(model) -> dict:
    estimator = model.named_steps.get("classifier") if isinstance(model, Pipeline) else model
    if hasattr(estimator, "coef_"):
        coef = np.asarray(estimator.coef_)[0]
        return {
            "kind": "standardized_coefficients",
            "note": "Positive values push the completion probability up.",
            "values": {
                feature: round(float(value), 4)
                for feature, value in zip(FEATURE_COLUMNS, coef)
            },
        }
    if hasattr(estimator, "feature_importances_"):
        return {
            "kind": "feature_importances",
            "note": "Impurity-based importance from the fitted tree ensemble.",
            "values": {
                feature: round(float(value), 4)
                for feature, value in zip(FEATURE_COLUMNS, estimator.feature_importances_)
            },
        }
    return {}


def _round_tree(value):
    if isinstance(value, dict):
        return {k: _round_tree(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_round_tree(v) for v in value]
    if isinstance(value, (int, float, np.integer, np.floating)) and not isinstance(value, bool):
        return round(float(value), 4)
    return value


def _prepare_frame(frame: pd.DataFrame, dataset_origin: str) -> pd.DataFrame:
    missing = [c for c in FEATURE_COLUMNS if c not in frame.columns]
    if missing:
        raise ValueError(f"dataset is missing feature columns: {missing}")
    if "completed" not in frame.columns:
        raise ValueError("dataset is missing the 'completed' label")
    clean = frame.copy()
    clean = clean.dropna(subset=FEATURE_COLUMNS + ["completed"])
    clean = clean[clean["completed"].isin([0, 1, True, False])]
    # Data-quality guard: impossible values are dropped rather than silently
    # trained on. The API already clamps incoming telemetry, so this mostly
    # protects manually edited CSVs.
    for column in ("player_level", "mission_level"):
        clean = clean[(clean[column] >= 1) & (clean[column] <= 100)]
    clean["completed"] = clean["completed"].astype(int)
    if len(clean) < MIN_ROWS:
        raise ValueError(
            f"need at least {MIN_ROWS} usable rows to train, got {len(clean)}"
        )
    if clean["completed"].nunique() < 2:
        raise ValueError("dataset contains only one outcome class")
    clean.attrs["dataset_origin"] = dataset_origin
    return clean.reset_index(drop=True)


def train_model(
    frame: pd.DataFrame,
    *,
    dataset_origin: str = "synthetic_generated",
    dataset_label: str = DATASET_LABEL,
    dataset_description: str = DATASET_DESCRIPTION,
    seed: int = DEFAULT_SEED,
    artifact_dir: Path | str | None = None,
    model_filename: str = MODEL_FILENAME,
) -> dict:
    """Train, compare, evaluate and serialize the binary success model."""
    artifact_dir = Path(artifact_dir) if artifact_dir else DEFAULT_ARTIFACT_DIR
    artifact_dir.mkdir(parents=True, exist_ok=True)

    frame = _prepare_frame(frame, dataset_origin)
    dataset_path = artifact_dir / DATASET_FILENAME
    dataset_sha = save_dataset(frame, dataset_path)

    X = frame[FEATURE_COLUMNS]
    y = frame["completed"].astype(int)

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=seed, stratify=y
    )

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=seed)
    candidates = _candidate_models(seed)
    candidate_cv: dict = {}
    fitted_candidates: dict = {}
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        for name, model in candidates.items():
            scores = cross_validate(
                model,
                X_train,
                y_train,
                cv=cv,
                scoring=("accuracy", "f1", "roc_auc"),
                return_train_score=False,
                error_score="raise",
            )
            candidate_cv[name] = {
                "cv_accuracy_mean": round(float(np.mean(scores["test_accuracy"])), 4),
                "cv_accuracy_std": round(float(np.std(scores["test_accuracy"])), 4),
                "cv_f1_mean": round(float(np.mean(scores["test_f1"])), 4),
                "cv_f1_std": round(float(np.std(scores["test_f1"])), 4),
                "cv_roc_auc_mean": round(float(np.mean(scores["test_roc_auc"])), 4),
            }
            fitted_candidates[name] = model

        best_name = max(
            candidate_cv,
            key=lambda n: (candidate_cv[n]["cv_f1_mean"], candidate_cv[n]["cv_roc_auc_mean"]),
        )
        best_model = fitted_candidates[best_name]
        best_model.fit(X_train, y_train)

    y_pred = best_model.predict(X_test)
    y_proba = best_model.predict_proba(X_test)[:, 1]
    labels = [0, 1]
    matrix = confusion_matrix(y_test, y_pred, labels=labels)
    report = classification_report(
        y_test, y_pred, labels=labels, output_dict=True, zero_division=0
    )
    metrics = {
        "task": "binary_classification",
        "target": "completed (0 = failed / 1 = completed)",
        "threshold": SCORE_THRESHOLD,
        "selected_model": best_name,
        "candidate_cv": candidate_cv,
        "train_rows": int(len(X_train)),
        "test_rows": int(len(X_test)),
        "class_counts": {
            "failed": int((y == 0).sum()),
            "completed": int((y == 1).sum()),
        },
        "test_positive_rate": round(float(y_test.mean()), 4),
        "test_accuracy": round(float(accuracy_score(y_test, y_pred)), 4),
        "test_balanced_accuracy": round(float(balanced_accuracy_score(y_test, y_pred)), 4),
        "test_precision": round(float(precision_score(y_test, y_pred, zero_division=0)), 4),
        "test_recall": round(float(recall_score(y_test, y_pred, zero_division=0)), 4),
        "test_f1": round(float(f1_score(y_test, y_pred, zero_division=0)), 4),
        "test_roc_auc": round(float(roc_auc_score(y_test, y_proba)), 4),
        "confusion_matrix": {
            "labels": labels,
            "matrix": matrix.astype(int).tolist(),
            "layout": "rows = actual [failed, completed]; columns = predicted",
        },
        "classification_report": _round_tree(report),
        "feature_importance": _extract_interpretability(best_model),
        "recommendation_bands": {
            "easy_below": EASY_BAND,
            "hard_from": HARD_BAND,
            "label_to_difficulty": LABEL_TO_DIFFICULTY,
        },
        "dataset_origin": dataset_origin,
        "dataset_label": dataset_label,
        "dataset_rows": int(len(frame)),
        "dataset_sha256": dataset_sha,
        "note": (
            "Metrics measured on a held-out split of SYNTHETIC demonstration data, "
            "not on real players."
            if dataset_origin == "synthetic_generated"
            else "Metrics measured on a held-out split of real stored gameplay runs."
        ),
    }

    model_path = artifact_dir / model_filename
    joblib.dump(best_model, model_path)
    model_sha = hashlib.sha256(model_path.read_bytes()).hexdigest()

    trained_at = datetime.now(timezone.utc).isoformat()
    metadata = {
        "model_name": "Crime City: Vice Streets Mission Outcome Model",
        "model_version": MODEL_VERSION,
        "trained_at": trained_at,
        "model_file": model_filename,
        "model_type": best_name,
        "model_class": type(best_model).__name__,
        "task": "binary classification: mission completed vs failed",
        "features": FEATURE_COLUMNS,
        "feature_labels": FEATURE_LABELS,
        "feature_bounds": {k: list(v) for k, v in FEATURE_BOUNDS.items()},
        "recommendation_bands": {
            "easy_below": EASY_BAND,
            "hard_from": HARD_BAND,
            "label_to_difficulty": LABEL_TO_DIFFICULTY,
            "label_descriptions": LABEL_DESCRIPTIONS,
        },
        "dataset": {
            "label": dataset_label,
            "origin": dataset_origin,
            "synthetic": dataset_origin == "synthetic_generated",
            "is_real_player_data": dataset_origin == "real_gameplay_runs",
            "description": dataset_description,
            "file": DATASET_FILENAME,
            "rows": int(len(frame)),
            "seed": int(seed),
            "sha256": dataset_sha,
        },
        "split": {
            "method": "stratified train_test_split",
            "test_size": 0.2,
            "random_state": int(seed),
            "train_rows": int(len(X_train)),
            "test_rows": int(len(X_test)),
        },
        "libraries": {
            "python": __import__("sys").version.split(" ")[0],
            "numpy": np.__version__,
            "pandas": pd.__version__,
            "scikit_learn": sklearn.__version__,
            "joblib": joblib.__version__,
        },
        "artifact_sha256": model_sha,
        "advisory_only": True,
        "controls_realtime_combat": False,
    }

    (artifact_dir / METADATA_FILENAME).write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    (artifact_dir / METRICS_FILENAME).write_text(json.dumps(metrics, indent=2), encoding="utf-8")

    return {
        "model_path": str(model_path),
        "dataset_path": str(dataset_path),
        "metadata_path": str(artifact_dir / METADATA_FILENAME),
        "metrics_path": str(artifact_dir / METRICS_FILENAME),
        "selected_model": best_name,
        "test_accuracy": metrics["test_accuracy"],
        "test_f1": metrics["test_f1"],
        "test_roc_auc": metrics["test_roc_auc"],
        "candidate_cv": candidate_cv,
        "dataset_origin": dataset_origin,
        "dataset_rows": int(len(frame)),
        "model_sha256": model_sha,
        "trained_at": trained_at,
        "metrics": metrics,
    }


def train_synthetic_model(
    rows: int = DEFAULT_ROWS,
    seed: int = DEFAULT_SEED,
    artifact_dir: Path | str | None = None,
    model_filename: str = MODEL_FILENAME,
) -> dict:
    frame = generate_synthetic_dataset(rows=rows, seed=seed)
    return train_model(
        frame,
        dataset_origin="synthetic_generated",
        dataset_label=DATASET_LABEL,
        dataset_description=DATASET_DESCRIPTION,
        seed=seed,
        artifact_dir=artifact_dir,
        model_filename=model_filename,
    )


def train_real_model(
    runs: list[dict],
    *,
    min_rows: int = 200,
    seed: int = DEFAULT_SEED,
    artifact_dir: Path | str | None = None,
    model_filename: str = "mission_success_model_real.joblib",
) -> dict:
    """Train from stored runs. Raises when there is not enough real data."""
    frame = build_dataset_from_runs(runs)
    if len(frame) < max(MIN_ROWS, int(min_rows)):
        raise ValueError(
            f"real dataset has {len(frame)} usable rows; minimum is {max(MIN_ROWS, int(min_rows))}. "
            "Keep using the labelled synthetic demo model until enough real runs exist."
        )
    return train_model(
        frame.drop(columns=["run_id", "player_key"], errors="ignore"),
        dataset_origin="real_gameplay_runs",
        dataset_label=REAL_DATASET_LABEL,
        dataset_description=(
            "Features are rolling aggregates of each player's earlier stored runs; "
            "labels are the real completed value of the next stored run."
        ),
        seed=seed,
        artifact_dir=artifact_dir,
        model_filename=model_filename,
    )


def train_from_db(
    *,
    min_rows: int = 200,
    seed: int = DEFAULT_SEED,
    artifact_dir: Path | str | None = None,
    model_filename: str = "mission_success_model_real.joblib",
) -> dict:
    from .. import db

    runs = db.all_runs(include_tutorial=False)
    return train_real_model(
        runs,
        min_rows=min_rows,
        seed=seed,
        artifact_dir=artifact_dir,
        model_filename=model_filename,
    )


# Backwards-compatible alias used by the old script name.
train_difficulty_model = train_synthetic_model
