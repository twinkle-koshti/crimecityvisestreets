# Architecture — Crime City: Vice Streets

## 1. System overview

```
┌────────────────────────────────────────────────────────────────────┐
│ Browser (Cloudflare Pages)                                         │
│                                                                    │
│  Three.js game loop (Game.js)                                      │
│   ├─ gameplay: Arena/City/Guard/Assassin/Vehicles/…                │
│   ├─ telemetry counters per run                                    │
│   ├─ adaptive vision multiplier (analytics.js)                     │
│   ├─ UI.js (menu/HUD/overlays) + DataLab.js (dashboard markup)     │
│   └─ Persistence.js ── fetch ──┐                                   │
└────────────────────────────────┼───────────────────────────────────┘
                                 │ HTTPS / JSON (CORS allowlist)
┌────────────────────────────────▼───────────────────────────────────┐
│ FastAPI backend (Render)                                           │
│                                                                    │
│  main.py ── routes + Pydantic validation                           │
│   ├─ /api/hunter/*     profiles + runs (telemetry persisted)       │
│   ├─ /api/analytics/*  analytics.py (pandas over SQLite)           │
│   └─ /api/ml/*         ml/inference.py                             │
│                                                                    │
│  db.py ── SQLite (hunter_*, ml_*, server_events)                   │
│  analytics.py ── cleaning + summaries + CSV export                 │
│  ml/segmentation.py ── KMeans over real aggregates                 │
│  ml/inference.py ── cached Joblib model + heuristic fallback       │
│  ml/artifacts/*.joblib, *.json ── read-only model artifacts        │
└────────────────────────────────────────────────────────────────────┘
                                 ▲
                                 │ offline training CLI
┌────────────────────────────────┴───────────────────────────────────┐
│ backend/ml/train_model.py                                          │
│  dataset.py (synthetic demo | real stored runs)                    │
│  → trainer.py (validate → split → CV → select → evaluate → save)   │
│  → artifacts + optional SQLite model registry                      │
└────────────────────────────────────────────────────────────────────┘
```

## 2. Runtime request flows

### 2.1 Profile load / update

1. `Persistence.loadProfile()` → `GET /api/hunter/profile/{key}` (or PUT for changes).
2. Backend creates the profile additively if missing, returns the full profile.
3. On network failure the client uses the local mirror and shows the offline chip; the next success re-syncs.

### 2.2 Mission start (adaptive difficulty)

1. Client selects a mission and calls `GET /api/ml/recommend/{key}?level_id=…&objective_type=…&mission_timed=…&mission_tier=…`.
2. Backend loads the profile + the player's last 100 runs, builds the 21-feature row, predicts completion probability, maps it to a band, logs the prediction to `ml_predictions`, and returns the recommendation.
3. Client stores the recommendation. When the mission starts, it applies the vision multiplier **only if** the recommendation's `level_id` equals the mission being started.
4. Guards and reinforcements receive the adjusted `visionScale`.

### 2.3 Mission end (telemetry + next recommendation)

1. Client submits `POST /api/hunter/run` with the full telemetry payload.
2. Backend validates/clamps fields, inserts one `hunter_runs` row, updates `hunter_levels` / `hunter_profiles` exactly as before (rewards and sequential unlocks only on completion).
3. The same request then calls `recommend_for_player` for the next mission and returns it as `adaptive`. A failure in the ML step is caught and returned as `{available: false, reason}` without failing the saved run.
4. Client stores the next recommendation and updates the menu chip.

### 2.4 Data Lab

1. `Game.openDataLab()` calls `Persistence.fetchAnalytics()`, which fans out to summary/dataset/missions/trends/difficulty/survival/abilities/retention/segments/model.
2. Each request is independent (`Promise.all` over optional fetches); a failed call becomes `null` plus an error key instead of breaking the dashboard.
3. `DataLab.js` renders KPIs, inline-SVG trends, tables, segments, model card and data quality, with explicit empty states for missing data.

## 3. Data model and persistence

- Single SQLite file (`backend/data/arena.db`, overridable via `SHADOW_HUNTER_DB`).
- Schema is **additive**: `CREATE TABLE IF NOT EXISTS` + `PRAGMA table_info`/`ALTER TABLE` for new telemetry columns. Existing profiles, levels, runs and any legacy tables are untouched.
- Writes happen inside short-lived connections with a 5 s timeout and a commit on context exit.
- `ml_predictions` stores the recommendation audit trail; `ml_models` stores the active artifact metadata. The model file itself is **not** in SQLite, so inference survives an empty database.

## 4. ML lifecycle

```
generate synthetic demo CSV ─┐
or build features from real ─┤→ validate → stratified split → 5-fold CV
runs (earlier rows only)     │      (LR / RF / GB) → pick best by CV F1
                             └→ holdout metrics + confusion matrix + importance
                                → Joblib + metadata + metrics + dataset hash
                                → optional registry row → API loads on next call
```

Inference caches by artifact mtime, so replacing the artifact is picked up without a restart. Missing/corrupt artifacts degrade to a documented heuristic and are reported.

## 5. Deployment topology

| Component | Host | Notes |
| --- | --- | --- |
| Frontend | Cloudflare Pages | `npm run build`; API origin baked from `VITE_API_BASE_URL` |
| Backend | Render | `uvicorn app.main:app`; CORS allowlist; free tier has ephemeral disk |
| Database | SQLite inside backend container | Resets on restart/deploy unless a persistent disk is mounted |
| Model | Repo artifact | Shipped with the backend; not downloaded and not trained at runtime |

**Important:** the code in this repository includes the AI/ML + Data Lab integration, but the public deployment only serves it after the backend and frontend are **redeployed**. Until then the live site runs the previous bundle/API. Deployment steps are in README §16.

## 6. Failure modes and safeguards

| Failure | Behaviour |
| --- | --- |
| Backend unreachable | Client uses localStorage mirror, offline chip; Data Lab shows an offline banner + empty states |
| ML artifact missing/corrupt | Heuristic fallback, `source=fallback_heuristic`, visible in UI/API |
| ML exception during run save | Run still saved; `adaptive` returns unavailable |
| Empty database | Every analytics endpoint returns `available:false` + reason; no invented metrics |
| <2 distinct players | Segmentation returns a reason instead of clustering duplicates |
| <2 players / <2 days | Retention returns a reason |
| Invalid run payload | FastAPI 422; values otherwise clamped server-side |
| Duplicate profile/run request | Profile fetch is idempotent; run inserts are append-only |
| Large training CSV / edited values | Validation drops null/impossible rows; refuses <60 rows or a single class |

## 7. Security & privacy

- No authentication: player keys are opaque local identifiers and must not be treated as accounts. The API is a public demo.
- CORS is an explicit allowlist plus loopback/LAN regex; no credentials/cookies.
- No secrets in the frontend; `VITE_API_BASE_URL` is public by design.
- CSV export pseudonymises player keys.
- Analytics/ML are read-only GETs; the only write paths are profile update and run submission.
- Guard risk: public endpoints can be called directly. This is acceptable for a single-player demo but would need auth/rate limiting for a production service.

## 8. Testing boundaries

- **Frontend** (`node --test`): pure helpers and generated game data; no WebGL required for the analytics/Data Lab tests.
- **Backend** (`pytest`): starts a real Uvicorn server against a temporary SQLite DB, so routing, validation, persistence, analytics and inference are exercised end-to-end without touching local data.
- **Not covered automatically:** real-browser rendering, WebAudio, and the live Render instance. Those require manual/browser QA and a redeploy.
- Training is deterministic for a fixed seed, so artifact regeneration can be compared by hash.

## 9. Key files

| Concern | File |
| --- | --- |
| Routes/validation | `backend/app/main.py` |
| Schema + run persistence + queries | `backend/app/db.py` |
| Feature schema/bands | `backend/app/ml/features.py` |
| Dataset generation | `backend/app/ml/dataset.py` |
| Training/evaluation | `backend/app/ml/trainer.py` |
| Inference/fallback | `backend/app/ml/inference.py` |
| Segmentation | `backend/app/ml/segmentation.py` |
| Analytics/cleaning/CSV | `backend/app/analytics.py` |
| Training CLI | `backend/ml/train_model.py` |
| Telemetry/integration | `frontend/src/Game.js` |
| API client | `frontend/src/Persistence.js` |
| Adaptive/format helpers | `frontend/src/analytics.js` |
| Dashboard markup | `frontend/src/DataLab.js` |
| Menu/UI wiring | `frontend/src/UI.js` |
| Styles | `frontend/src/style.css` |
