# AI/ML Documentation — Crime City: Vice Streets

This document describes the machine-learning layer that ships with **Crime City: Vice Streets**: the problem it solves, the data it uses, how the model is trained and evaluated, how inference is wired into the live game, and what it deliberately does **not** do.

> **Synthetic-data disclosure (read first).** The committed artifact `backend/ml/artifacts/mission_success_model.joblib` is trained on a **code-generated demonstration dataset** (`dataset_origin = synthetic_generated`, `dataset_is_synthetic = true`, label `SYNTHETIC_GENERATED_DATASET_NOT_REAL_PLAYER_DATA`). Every metric in this document describes that synthetic dataset, **not real players**. The game UI, API responses and dashboard badge this clearly. A separate real-data training path exists but only runs when enough genuinely stored runs are present; it never silently replaces the demo artifact.

---

## 1. Problem framing

| Item | Value |
| --- | --- |
| Task | Binary classification |
| Question | Given **pre-run** information, will this player complete the selected mission? |
| Label | `completed` — `1` mission cleared, `0` mission failed |
| Output | Probability of completion, mapped to an advisory difficulty band |
| Consumer | `POST /api/hunter/run` (next-mission recommendation) and `GET /api/ml/recommend/{player_key}` |
| Effect in game | Bounded multiplier on guard **vision scale** for the next run (`easy 0.88`, `standard 1.0`, `hard 1.08`) |
| Not affected | Combat AI decisions, damage, health, guard count, rewards, progression rules |

The model is intentionally **advisory and pre-run only**. It cannot see anything that happens during the mission, so it cannot leak in-run information into the prediction, and it cannot change the difficulty while the player is playing.

---

## 2. Features (21, all pre-run)

Defined once in `backend/app/ml/features.py` and shared by dataset generation, training and inference.

### Progression & mission

| Feature | Type | Meaning |
| --- | --- | --- |
| `player_level` | int 1–100 | Highest mission the player has unlocked (progression proxy) |
| `mission_level` | int 1–100 | Mission being attempted |
| `mission_tier` | int 1–10 | District tier derived from the mission id |
| `mission_timed` | 0/1 | Mission has an extraction time limit |

### Rolling history (previous stored runs of this player)

| Feature | Type | Meaning |
| --- | --- | --- |
| `prior_runs` | int | Number of previous runs used |
| `prior_completion_rate` | 0–1 | Share of previous runs completed |
| `prior_avg_time_s` | seconds | Mean run duration |
| `prior_avg_takedowns` | count | Mean takedowns per run |
| `prior_avg_alerts` | count | Mean alarms raised per run |
| `prior_avg_ability_uses` | count | Mean signature-ability activations per run |
| `prior_avg_survival_s` | seconds | Mean survival time |
| `prior_takedown_accuracy` | 0–1 | `Σ takedown_hits / Σ takedown_attempts` |
| `prior_death_rate` | 0–1 | Share of previous runs with ≥1 death |

### Categorical one-hots

| Feature | Values |
| --- | --- |
| `character_kestrel`, `character_vesper`, `character_mistral` | exactly one is `1` |
| `objective_eliminate`, `objective_extract`, `objective_collect`, `objective_targets`, `objective_survive` | exactly one is `1` |

All values are clamped to documented bounds (`FEATURE_BOUNDS`) and non-finite values fall back to defaults (`validate_features`). The API validates incoming telemetry before it is stored, and the inference layer re-validates before prediction.

---

## 3. Data sources

### 3.1 Synthetic demonstration dataset (default, committed artifact)

`backend/app/ml/dataset.py::generate_synthetic_dataset`

- 1,600 rows, `numpy.random.default_rng(seed=42)`.
- A latent skill variable drives realistic prior-run aggregates; a logistic outcome function with noise generates `completed`.
- Class balance in the shipped artifact: **629 completed / 971 failed** (39.3% positive).
- Every row carries `data_origin = synthetic_generated` and `is_synthetic = 1` in `training_data.csv`.
- Deterministic for a fixed seed; regenerating produces the same SHA-256.

### 3.2 Real stored runs (opt-in, gated)

`backend/app/ml/dataset.py::build_dataset_from_runs`

- Reads genuine `hunter_runs` rows, oldest first.
- For each run after the first per player, builds features from **earlier runs only** and uses that run's real `completed` value as the label.
- Tutorial runs are excluded.
- Returns `data_origin = real_gameplay_runs`, `is_synthetic = 0`.
- Training refuses to run below the minimum row count (`MIN_ROWS = 60`, CLI default `--min-rows 200`) or with a single outcome class.

This path is intentionally not automatic: the project does not pretend a handful of runs is a production dataset.

---

## 4. Training pipeline

`backend/app/ml/trainer.py::train_model`

1. **Validation** — required columns present, rows with null/implausible values dropped, `player_level`/`mission_level` restricted to 1–100, at least `MIN_ROWS` usable rows, both classes present.
2. **Split** — stratified 80/20 train/test, `random_state=42`.
3. **Model comparison** — 5-fold stratified cross-validation on the training split:
   - `LogisticRegression` (standardized features, `max_iter=3000`)
   - `RandomForestClassifier` (240 trees, `max_depth=9`, `min_samples_leaf=3`, balanced subsampling)
   - `GradientBoostingClassifier` (160 estimators, `learning_rate=0.06`, `max_depth=3`)
4. **Selection** — highest CV mean F1, tie-broken by CV ROC AUC.
5. **Holdout evaluation** — accuracy, balanced accuracy, precision, recall, F1, ROC AUC, confusion matrix, per-class classification report.
6. **Interpretability** — standardized coefficients (linear) or impurity-based feature importances (trees).
7. **Serialization** — Joblib model plus `model_metadata.json`, `evaluation_metrics.json`, `training_data.csv` (with SHA-256 for model and dataset).

### Reproduce

```bash
cd backend
.venv\Scripts\python.exe ml/train_model.py --rows 1600 --seed 42
.venv\Scripts\python.exe ml/train_model.py --rows 1600 --seed 42 --register   # + SQLite registry
.venv\Scripts\python.exe ml/train_model.py --from-db --min-rows 200          # real runs only
```

---

## 5. Results (synthetic held-out split, 320 rows)

Selected model: **RandomForestClassifier**.

| Metric | Value |
| --- | --- |
| Accuracy | 0.6594 |
| Balanced accuracy | 0.6328 |
| Precision (completed) | 0.5766 |
| Recall (completed) | 0.5079 |
| F1 (completed) | 0.5401 |
| ROC AUC | 0.7107 |
| Precision (failed) | 0.7033 |
| Recall (failed) | 0.7577 |

Confusion matrix (rows = actual, columns = predicted; failed/completed):

|  | pred failed | pred completed |
| --- | --- | --- |
| **actual failed** | 147 | 47 |
| **actual completed** | 62 | 64 |

Cross-validation means (train split, 5-fold):

| Model | Accuracy | F1 | ROC AUC |
| --- | --- | --- | --- |
| Logistic regression | 0.6984 | 0.5779 | 0.7577 |
| Random forest | 0.6945 | **0.6161** | 0.7471 |
| Gradient boosting | 0.7047 | 0.5878 | 0.7334 |

Top impurity-based importances: `prior_completion_rate` 0.155, `prior_avg_time_s` 0.101, `prior_takedown_accuracy` 0.099, `prior_avg_survival_s` 0.098, `prior_avg_takedowns` 0.088.

### Honest interpretation

- Accuracy is **~66% on synthetic data with a ~39% positive rate**. This is a demonstration of a complete, measured pipeline — not evidence of predictive skill on real players.
- Random forest was chosen on CV F1 even though logistic regression had higher CV accuracy/AUC and better holdout accuracy; this is disclosed rather than cherry-picked.
- On real data the same pipeline would need re-evaluation, recalibration and probably class weighting/threshold tuning.

---

## 6. Inference and game integration

`backend/app/ml/inference.py`

- Loads the Joblib artifact once per process, cached by file mtime; reloads automatically if the artifact changes.
- Re-validates features, calls `predict_proba`, maps probability to a band:
  - `easy` if `p < 0.42`
  - `standard` if `0.42 ≤ p < 0.72`
  - `hard` if `p ≥ 0.72`
- Returns `success_probability`, `label`, `difficulty_multiplier`, `source` (`ml_model` or `fallback_heuristic`), `dataset_origin`, `dataset_is_synthetic`, `model_version`, `advisory_only`, `controls_realtime_combat: false`.
- If the artifact is missing/corrupt, a documented logistic heuristic (`_fallback_probability`) is used and `source = fallback_heuristic`; the game still works and the UI labels it.

### Active endpoints

| Endpoint | Behaviour |
| --- | --- |
| `POST /api/hunter/run` | Stores the run, then immediately recommends for the **next** mission and returns it as `adaptive` |
| `GET /api/ml/recommend/{player_key}?level_id=…` | Builds history from stored runs, predicts, logs the prediction |
| `POST /api/ml/predict` | Raw feature prediction (`{"features": {...}}`) or player-scoped recommendation |
| `GET /api/ml/model` | Artifact metadata, metrics, dataset origin, registry entry |

### Frontend flow

1. On boot, mission selection, region change and return-to-menu the game calls `fetchAdaptive`.
2. When a mission starts, the recommendation is applied **only if it was computed for that exact mission id**.
3. `applyAdaptiveVision(base, view)` multiplies the level's own `visionScale` by the band multiplier, clamped to `0.5–2.0`, and passes it to regular guards, reinforcements and boss guards.
4. A toast announces the band, predicted clear chance and (when applicable) the synthetic-model badge.
5. After completion/failure the new `adaptive` payload is stored for the next run.

The multiplier is small by design: ±12% vision for `easy`, +8% for `hard`. It nudges the experience without overriding hand-authored level difficulty.

---

## 7. Evaluation & tests

- `backend/tests/test_backend.py` verifies:
  - the run response contains a valid band and matching multiplier;
  - `GET /api/ml/model` reports the synthetic origin and metrics;
  - raw feature prediction clamps out-of-range values;
  - recommendations are logged to `ml_predictions`;
  - the model registry records the active artifact.
- `frontend/tests/analytics.test.mjs` verifies band mapping, probability formatting, the synthetic-model label and the bounded vision multiplier.
- The dashboard shows accuracy, precision, recall, F1, ROC AUC, confusion matrix, CV comparison and feature importances directly from the artifact, not from hard-coded values.

---

## 8. Limitations and responsible use

- **Synthetic metrics are not player claims.** Do not cite 0.66 accuracy as real-player performance.
- **Small/biased real data.** Real gameplay from a few QA profiles is not representative; real-data training is gated and must be re-evaluated.
- **No personal data used as a feature.** Features are behavioural aggregates; player keys are opaque local identifiers, not authentication.
- **No online learning.** The artifact is retrained offline and versioned; there is no per-request training.
- **Fallback is visible.** Missing/corrupt artifacts are reported, not hidden.
- **No dynamic combat tampering.** Only pre-run guard vision scaling is affected.
- **Not reinforcement learning.** The band policy is a fixed, documented mapping from predicted probability.
