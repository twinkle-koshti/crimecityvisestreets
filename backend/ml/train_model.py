#!/usr/bin/env python
"""Reproducible training script for the advisory difficulty model.

Usage (from the backend folder):
    .venv/Scripts/python ml/train_model.py
    .venv/Scripts/python ml/train_model.py --rows 1200 --seed 42
    .venv/Scripts/python ml/train_model.py --output-dir path/to/artifacts

The dataset is generated synthetically with a fixed seed and is clearly
labelled as synthetic. No real player records are used.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.ml.dataset import DEFAULT_ROWS, DEFAULT_SEED, DATASET_LABEL  # noqa: E402
from app.ml.trainer import MODEL_FILENAME, train_difficulty_model  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rows", type=int, default=DEFAULT_ROWS, help="synthetic dataset rows")
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED, help="random seed")
    parser.add_argument("--output-dir", default=None, help="artifact output directory")
    parser.add_argument("--model-name", default=MODEL_FILENAME, help="joblib model filename")
    args = parser.parse_args()

    result = train_difficulty_model(
        rows=args.rows,
        seed=args.seed,
        artifact_dir=args.output_dir,
        model_filename=args.model_name,
    )
    summary = {
        "dataset_label": DATASET_LABEL,
        "selected_model": result["selected_model"],
        "test_accuracy": result["test_accuracy"],
        "test_f1_macro": result["test_f1_macro"],
        "candidate_cv": result["candidate_cv"],
        "model_path": result["model_path"],
        "dataset_path": result["dataset_path"],
    }
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
