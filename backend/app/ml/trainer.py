"""Training pipeline for the advisory difficulty classifier.

Reproducible: the synthetic dataset is deterministic for a given seed and the
train/test split, cross-validation folds and model random states are fixed.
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
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_recall_fscore_support,
)
from sklearn.model_selection import StratifiedKFold, cross_validate, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from .dataset import (
    DATASET_DESCRIPTION,
    DATASET_LABEL,
    DEFAULT_ROWS,
    DEFAULT_SEED,
    EASY_THRESHOLD,
    HARD_THRESHOLD,
    generate_synthetic_dataset,
    save_dataset,
)
from .features import (
    FEATURE_BOUNDS,
    FEATURE_COLUMNS,
    FEATURE_LABELS,
    LABEL_DESCRIPTIONS,
    LABEL_TO_DIFFICULTY,
)

MODEL_VERSION = "1.0.0"
BACKEND_DIR = Path(__file__).resolve().parents[2]
DEFAULT_ARTIFACT_DIR = BACKEND_DIR / "ml" / "artifacts"
MODEL_FILENAME = "difficulty_model.joblib"
DATASET_FILENAME = "training_data.csv"
METADATA_FILENAME = "model_metadata.json"
METRICS_FILENAME = "evaluation_metrics.json"


def _candidate_models(seed: int) -> dict:
    return {
        "logistic_regression": Pipeline(
            [
                ("scaler", StandardScaler()),
                (
                    "classifier",
                    LogisticRegression(max_iter=2000, random_state=seed),
                ),
            ]
        ),
        "random_forest": RandomForestClassifier(
            n_estimators=180,
            max_depth=7,
            min_samples_leaf=2,
            random_state=seed,
            n_jobs=1,
        ),
    }


def _extract_interpretability(model) -> dict:
    result: dict = {}
    if isinstance(model, Pipeline):
        estimator = model.named_steps.get("classifier")
    else:
        estimator = model
    if hasattr(estimator, "coef_"):
        coef = np.asarray(estimator.coef_)
        classes = [str(c) for c in estimator.classes_]
        result["kind"] = "standardized_coefficients"
        result["classes"] = classes
        result["values"] = {
            cls: {feature: round(float(value), 4) for feature, value in zip(FEATURE_COLUMNS, coef[i])}
            for i, cls in enumerate(classes)
        }
    elif hasattr(estimator, "feature_importances_"):
        result["kind"] = "feature_importances"
        result["values"] = {
            feature: round(float(value), 4)
            for feature, value in zip(FEATURE_COLUMNS, estimator.feature_importances_)
        }
    return result


def train_difficulty_model(
    rows: int = DEFAULT_ROWS,
    seed: int = DEFAULT_SEED,
    artifact_dir: Path | str | None = None,
    model_filename: str = MODEL_FILENAME,
) -> dict:
    """Generate the labelled synthetic dataset, train, evaluate and save artifacts."""
    artifact_dir = Path(artifact_dir) if artifact_dir else DEFAULT_ARTIFACT_DIR
    artifact_dir.mkdir(parents=True, exist_ok=True)

    dataset_path = artifact_dir / DATASET_FILENAME
    frame = generate_synthetic_dataset(rows=rows, seed=seed)
    dataset_sha = save_dataset(frame, dataset_path)

    X = frame[FEATURE_COLUMNS]
    y = frame["recommended_difficulty_label"].astype(str)

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=seed, stratify=y
    )

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=seed)
    candidates = _candidate_models(seed)
    candidate_cv: dict = {}
    fitted_candidates: dict = {}
    with warnings.catch_warnings():
        # scipy 1.18 emits a harmless OptimizeWarning for sklearn 1.6's lbfgs options.
        warnings.simplefilter("ignore")
        for name, model in candidates.items():
            scores = cross_validate(
                model,
                X_train,
                y_train,
                cv=cv,
                scoring=("accuracy", "f1_macro"),
                return_train_score=False,
            )
            candidate_cv[name] = {
                "cv_accuracy_mean": round(float(np.mean(scores["test_accuracy"])), 4),
                "cv_accuracy_std": round(float(np.std(scores["test_accuracy"])), 4),
                "cv_f1_macro_mean": round(float(np.mean(scores["test_f1_macro"])), 4),
                "cv_f1_macro_std": round(float(np.std(scores["test_f1_macro"])), 4),
            }
            fitted_candidates[name] = model

        best_name = max(
            candidate_cv,
            key=lambda name: (candidate_cv[name]["cv_f1_macro_mean"], candidate_cv[name]["cv_accuracy_mean"]),
        )
        best_model = fitted_candidates[best_name]
        best_model.fit(X_train, y_train)

    y_pred = best_model.predict(X_test)
    labels = sorted(y.unique().tolist())
    precision, recall, f1, _ = precision_recall_fscore_support(
        y_test, y_pred, average="macro", zero_division=0
    )
    report = classification_report(
        y_test, y_pred, labels=labels, output_dict=True, zero_division=0
    )
    matrix = confusion_matrix(y_test, y_pred, labels=labels)

    model_path = artifact_dir / model_filename
    joblib.dump(best_model, model_path)
    model_sha = hashlib.sha256(model_path.read_bytes()).hexdigest()

    trained_at = datetime.now(timezone.utc).isoformat()
    metadata = {
        "model_name": "SuperheroArena3D Advisory Difficulty Classifier",
        "model_version": MODEL_VERSION,
        "trained_at": trained_at,
        "model_file": model_filename,
        "model_type": best_name,
        "model_class": type(best_model).__name__,
        "task": "3-class classification: easy / standard / hard",
        "features": FEATURE_COLUMNS,
        "feature_labels": FEATURE_LABELS,
        "feature_bounds": {k: list(v) for k, v in FEATURE_BOUNDS.items()},
        "classes": labels,
        "label_to_difficulty": LABEL_TO_DIFFICULTY,
        "label_descriptions": LABEL_DESCRIPTIONS,
        "dataset": {
            "label": DATASET_LABEL,
            "synthetic": True,
            "is_real_player_data": False,
            "description": DATASET_DESCRIPTION,
            "file": DATASET_FILENAME,
            "rows": int(len(frame)),
            "seed": int(seed),
            "sha256": dataset_sha,
            "label_thresholds": {"easy_below": EASY_THRESHOLD, "hard_from": HARD_THRESHOLD},
            "columns": list(frame.columns),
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
        "controls_multiplayer": False,
    }
    metrics = {
        "trained_at": trained_at,
        "model_version": MODEL_VERSION,
        "selected_model": best_name,
        "candidate_cv": candidate_cv,
        "train_rows": int(len(X_train)),
        "test_rows": int(len(X_test)),
        "class_counts": {cls: int((y == cls).sum()) for cls in labels},
        "test_accuracy": round(float(accuracy_score(y_test, y_pred)), 4),
        "test_balanced_accuracy": round(float(balanced_accuracy_score(y_test, y_pred)), 4),
        "test_f1_macro": round(float(f1_score(y_test, y_pred, average="macro", zero_division=0)), 4),
        "test_precision_macro": round(float(precision), 4),
        "test_recall_macro": round(float(recall), 4),
        "confusion_matrix": {
            "labels": labels,
            "matrix": matrix.astype(int).tolist(),
        },
        "classification_report": {
            key: {k: (round(float(v), 4) if isinstance(v, (int, float, np.floating)) else v) for k, v in val.items()}
            if isinstance(val, dict)
            else round(float(val), 4)
            for key, val in report.items()
        },
        "interpretability": _extract_interpretability(best_model),
        "dataset_label": DATASET_LABEL,
        "dataset_rows": int(len(frame)),
        "note": "Metrics are measured on a held-out split of synthetic data, not real player data.",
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
        "test_f1_macro": metrics["test_f1_macro"],
        "candidate_cv": candidate_cv,
    }
