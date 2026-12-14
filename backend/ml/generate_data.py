#!/usr/bin/env python
"""Regenerate the clearly labelled synthetic training CSV only.

Usage (from the backend folder):
    .venv/Scripts/python ml/generate_data.py
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.ml.dataset import (  # noqa: E402
    DATASET_LABEL,
    DEFAULT_ROWS,
    DEFAULT_SEED,
    generate_synthetic_dataset,
    save_dataset,
)
from app.ml.trainer import DEFAULT_ARTIFACT_DIR, DATASET_FILENAME  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rows", type=int, default=DEFAULT_ROWS)
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED)
    parser.add_argument("--output", default=str(DEFAULT_ARTIFACT_DIR / DATASET_FILENAME))
    args = parser.parse_args()

    frame = generate_synthetic_dataset(rows=args.rows, seed=args.seed)
    sha = save_dataset(frame, Path(args.output))
    print(
        json.dumps(
            {
                "dataset_label": DATASET_LABEL,
                "rows": int(len(frame)),
                "seed": args.seed,
                "sha256": sha,
                "label_counts": frame["recommended_difficulty_label"].value_counts().to_dict(),
                "output": str(args.output),
            },
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
