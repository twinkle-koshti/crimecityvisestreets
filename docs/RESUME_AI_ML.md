# Resume Description — AI/ML

Ready-to-paste wording for the **AI/ML engineering** side of this project. Keep the honesty notes: the shipped model is trained on a clearly labelled synthetic demo dataset, so the metrics below are demonstration metrics, not real-player production results.

---

## Project line

**Crime City: Vice Streets** — AI/ML Engineer (personal project) · Python, Scikit-learn, FastAPI, SQLite, JavaScript
A playable 3D browser game with an integrated, reproducible ML pipeline that predicts mission outcomes and drives an advisory adaptive-difficulty system.

## Bullet points (pick 4–6)

- Built an end-to-end binary classification pipeline in **Python/Scikit-learn** predicting mission completion from **21 leakage-free pre-run features** (progression, mission tier/objective, rolling prior-run aggregates), replacing hard-coded difficulty with a data-driven recommendation.
- Engineered the feature schema, validation/clamping layer and **rolling per-player history aggregation** shared by dataset generation, training and inference, preventing in-run information from leaking into predictions.
- Compared **Logistic Regression, Random Forest and Gradient Boosting** with stratified 5-fold cross-validation; selected the model by CV F1 and evaluated it on a held-out 20% split using accuracy, balanced accuracy, precision, recall, F1, ROC AUC, a confusion matrix and feature importance.
- Achieved **0.6594 held-out accuracy / 0.5401 F1 / 0.7107 ROC AUC** on a 1,600-row synthetic demonstration dataset (629 positive / 971 negative), with all metrics and dataset provenance exposed through the API and UI.
- Shipped **Joblib serialization with mtime-based model caching** and a FastAPI inference layer (`/api/ml/predict`, `/api/ml/recommend/{player}`, `/api/ml/model`) plus a documented rule-based fallback that reports its own degraded state instead of failing requests.
- Integrated inference into the **live run-submission endpoint**: each saved run immediately returns a next-mission recommendation, which the game converts into a bounded guard-vision multiplier (`0.88 / 1.0 / 1.08`) applied before the next mission — advisory only, never changing combat AI mid-run.
- Enforced **data provenance and model governance**: separate synthetic-demo and real-run training paths, a minimum-row gate for real data, dataset origin/hash in metadata, an SQLite model registry, and explicit "synthetic demonstration model" labelling in the UI and docs.
- Wrote **backend integration tests** covering recommendation output, model metadata, feature clamping, prediction logging and registry activation; added frontend tests for band mapping and the bounded multiplier.
- Authored a **model card, AI/ML documentation and reproducible training CLI** (`ml/train_model.py --rows 1600 --seed 42`), making the pipeline reproducible from a fixed seed and artifact hash.

## Short version (2 bullets)

- Developed a Scikit-learn mission-outcome classifier (21 pre-run features; LR/RF/GB compared with 5-fold CV; 0.66 held-out accuracy, 0.54 F1, 0.71 ROC AUC on a labelled synthetic dataset) and deployed it through cached Joblib inference in FastAPI.
- Wired predictions into a live game loop as an advisory adaptive-difficulty system, with feature validation, heuristic fallback, model registry, provenance labelling and integration tests.

## Skills demonstrated

`Python` · `Scikit-learn` · `pandas` · `NumPy` · `Joblib` · `FastAPI` · `Pydantic` · `SQLite` · `Feature engineering` · `Model selection` · `Cross-validation` · `Classification metrics` · `Confusion matrix` · `Feature importance` · `Model serialization` · `Inference caching` · `Offline evaluation` · `Data provenance` · `Model cards` · `pytest` · `JavaScript integration`

## Honest scope note (use if asked in interview)

> The committed artifact is trained on a code-generated demonstration dataset, and its 0.66 accuracy describes that dataset, not real players. The project also contains a gated real-data path (minimum row count, earlier-runs-only features) and a KMeans segmentation layer that stays empty until real distinct players exist. I deliberately labelled synthetic metrics everywhere rather than presenting them as production performance.

## What I would do next

- Calibrate probabilities (isotonic/Platt) and tune the decision threshold for the `easy`/`standard`/`hard` bands.
- Retrain on durable real gameplay once the minimum sample and class balance are met; add temporal validation instead of a random split.
- Track band-level completion rates to detect feedback loops and drift.
- Add experiment/version tracking (e.g. MLflow) and automated retraining checks.
