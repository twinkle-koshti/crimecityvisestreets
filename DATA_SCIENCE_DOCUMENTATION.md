# Data Science Documentation — Crime City: Vice Streets

This document covers the **data collection, cleaning, analytics, segmentation and reporting** layer behind the in-game **Data Lab**, plus the data-engineering decisions that keep it honest and reproducible.

> **Data provenance.** Analytics and segmentation use **only real rows stored in SQLite** (`hunter_runs`, `ml_predictions`). No synthetic rows are ever counted as player behaviour. When there is not enough data, the API returns an explicit empty state (`{"available": false, "reason": ...}`) and the dashboard renders it instead of a fabricated number. The only synthetic dataset in the repo is the separately labelled ML training CSV.

---

## 1. Questions the analytics answer

1. **Outcomes** — How many players/runs, what completion and failure rates?
2. **Missions** — Which contracts are attempted most, where do players fail, what are the best times?
3. **Difficulty** — Which adaptive bands are recommended vs actually applied, and how do they perform?
4. **Survival** — How long do runs last, and are completed runs longer than failed ones?
5. **Abilities** — How often is each operative's signature ability used, and how does it relate to outcomes?
6. **Trends** — Daily runs, completions, failures and unique players.
7. **Retention** — Do players return on multiple days?
8. **Segments** — Are there distinct behavioural player groups?
9. **Data quality** — How much stored telemetry is usable and what was excluded?

---

## 2. Telemetry collection

The client instruments gameplay in `frontend/src/Game.js` and submits on completion/failure through `Persistence.submitRun`. Counters are reset at mission start.

| Signal | Where it is measured | Notes |
| --- | --- | --- |
| Completion / failure | `completeLevel()`, `gameOver()` | Failure causes: `death`, `alarm`, `time`, `objective`, `other` |
| Run time `time_s` | Run timer | Seconds |
| Survival `survival_s` | Run timer | Duration until completion/failure/extraction |
| Guard encounters | `_onGuardAlert` | Distinct guards that detected the player (`Set` size) |
| Takedown attempts | `attemptTakedown()` | One per valid attack input |
| Takedown hits | `_onGuardDown`, stagger/absorb branch | Damage actually connected, including non-lethal strikes |
| Strike accuracy | Derived | `takedown_hits / takedown_attempts` |
| Ability uses | `useAbility()` | Successful activations only |
| Damage taken | `_onPlayerHit` / damage handler | Integer HP |
| Deaths | `gameOver({death:true})` | 0/1 per run in current build |
| Objective type | Level config | `eliminate`, `extract`, `collect`, `targets`, `survive` |
| Timed mission | Level config | `mission_timed` |
| Applied difficulty | Adaptive band used on that run | `easy`/`standard`/`hard` |
| Difficulty multiplier | Band mapping | `0.88`/`1.0`/`1.08` |
| Adaptive applied | Recommendation matched the mission | Boolean |
| Tutorial flag | Tutorial mode | Excluded from analytics |
| Client version | `PRODUCT_VERSION` | For future segmentation by build |

Interpretation detail: "accuracy" here is **strike/takedown accuracy**, not aim accuracy — there is no bullet weapon in the game. This is documented in the UI label ("Strike accuracy").

---

## 3. Storage model

SQLite, additive schema (`backend/app/db.py`):

- `hunter_profiles` — coins, gems, selected/unlocked characters, settings JSON, timestamps.
- `hunter_levels` — per(player, mission) completion, best time/rating, takedowns.
- `hunter_runs` — one row per completed/failed run, including all telemetry columns (see `DATA_DICTIONARY.md`).
- `ml_predictions` — every recommendation shown/persisted, with band, probability, multiplier, model version and source.
- `ml_models` — registry of trained artifacts (type, dataset origin, rows, SHA-256, metrics, active flag).
- `server_events` — lightweight service events.

Migration strategy: `CREATE TABLE IF NOT EXISTS` plus `PRAGMA table_info` + `ALTER TABLE ADD COLUMN` for new telemetry fields. Existing rows are never rewritten; old rows simply default to `0`/`''`/`standard` and are counted as "rows without telemetry".

---

## 4. Cleaning rules

`backend/app/analytics.py::_load_frame` loads all runs (including tutorials), then:

1. Removes duplicate `id` values (defensive).
2. Excludes tutorial runs (`is_tutorial = 1`).
3. Coerces numeric columns with `pd.to_numeric(..., errors="coerce")`, filling missing values with 0.
4. Drops rows with an out-of-range `level_id`, non-binary `completed`, negative duration or duration > 3600 s.
5. Flags rows with no telemetry at all (no takedowns/abilities/encounters/survival) as `rows_without_telemetry`.
6. Parses `created_at` as UTC; trends/retention drop unparseable timestamps.

The exact counts are returned as `data_quality` and shown in the Data Lab, so exclusions are visible rather than silent.

---

## 5. Metric definitions

| Metric | Formula |
| --- | --- |
| Completion rate | `completions / valid runs` |
| Failure rate | `failures / valid runs` |
| Average survival | Mean `survival_s` over runs with `time_s > 0` |
| Median survival | Median of the same set |
| Average clear time | Mean `time_s` over completed runs |
| Strike accuracy | `Σ takedown_hits / Σ takedown_attempts` (null when no attempts) |
| Ability uses per run | Mean `ability_uses` |
| Ability uses per minute | `Σ ability_uses / (Σ time_s / 60)` |
| Guard encounters | Mean `guard_encounters` per run |
| Death rate (segmentation) | Share of runs with `deaths > 0` |
| Returning player | A player with runs on more than one distinct UTC date |
| Retention rate | `returning_players / players` (only when ≥2 players across ≥2 days) |

Rates are returned as fractions rounded to 4 decimals; the UI formats them as percentages. A rate is `null` when its denominator is zero — never zero.

---

## 6. Endpoints

All endpoints are read-only GETs and return `available`, `generated_at` and (where relevant) `reason`, `data_quality`.

| Endpoint | Output |
| --- | --- |
| `/api/analytics/summary` | Totals + KPIs |
| `/api/analytics/dataset` | Rows, players, telemetry coverage, first/last run, quality |
| `/api/analytics/missions` | Per-mission attempts, completions, rate, avg/best time, alerts, survival, abilities, strike accuracy, top failure cause |
| `/api/analytics/trends?days=N` | Daily runs/completions/failures/players in a 1–90 day window |
| `/api/analytics/difficulty` | Applied bands from runs + recommended bands from logged predictions |
| `/api/analytics/survival` | Fixed duration buckets and completed/failed averages and medians |
| `/api/analytics/abilities` | Per-character runs, completion, ability uses, per-minute rate, accuracy |
| `/api/analytics/retention` | Players, returning players, span, avg active days (gated) |
| `/api/analytics/segments` | KMeans clusters over real aggregates (gated) |
| `/api/analytics/export.csv` | Pseudonymised CSV |

Query limits: `missions.limit` 1–100, `trends.days` 1–90. CSV export replaces `player_key` with `player_<sha256 prefix>`; it never exposes raw player keys.

---

## 7. Player segmentation (KMeans)

`backend/app/ml/segmentation.py`

- Aggregates each real player over their stored non-tutorial runs: completion rate, average alerts, strike accuracy, ability uses per run, death rate, average survival.
- Requires **≥2 players** and **≥2 distinct standardized profiles**; otherwise returns an explicit reason (identical profiles cannot be meaningfully clustered).
- Standardizes features (`StandardScaler`), runs `KMeans(n_clusters=min(4, distinct_profiles), n_init=10, random_state=42)`.
- Reports cluster size, runs, mean profile, inertia, silhouette (when `1 < k < n_players`) and a descriptive label built from thresholds (e.g. "high completion, quiet runs").
- Labels are descriptions of real aggregates, not fixed personas.

No synthetic players are injected, so the Data Lab segments section stays empty until real distinct players exist.

---

## 8. Data Lab dashboard

`frontend/src/DataLab.js` + `frontend/src/analytics.js`, rendered inside the game (`Data Lab` on the main menu). CSS: `.datalab-*`, `.dl-*` in `frontend/src/style.css`.

Sections: Mission KPIs, activity trends (inline SVG), mission performance table, difficulty distribution, survival buckets, ability usage, player segments, retention, model card (artifact + metrics + confusion matrix + CV + importances) and data quality.

Behaviour:

- If the backend is unreachable, a banner says so and sections show empty states — no cached fake numbers.
- If a request fails, that section shows an empty/error state while other sections still render.
- Charts are pure SVG/CSS, so there is no charting dependency or server-side image generation.
- An "Export CSV" link points at `/api/analytics/export.csv` and is disabled when offline.

---

## 9. Reproducible analysis

The analytics are ordinary pandas groupby/aggregation functions over SQLite rows, so they can be reproduced outside the API:

```bash
cd backend
.venv\Scripts\python.exe -c "from app import analytics; import json; print(json.dumps(analytics.summary(), indent=2))"
```

Retraining the real-data model:

```bash
.venv\Scripts\python.exe ml/train_model.py --from-db --min-rows 200 --register
```

Useful SQL checks:

```sql
-- telemetry coverage
SELECT COUNT(*) AS runs,
       SUM(takedown_attempts > 0 OR ability_uses > 0 OR guard_encounters > 0) AS with_telemetry
FROM hunter_runs WHERE is_tutorial = 0;

-- completion by applied difficulty
SELECT applied_difficulty, COUNT(*) AS runs, AVG(completed) AS completion_rate
FROM hunter_runs WHERE is_tutorial = 0
GROUP BY applied_difficulty;
```

---

## 10. Validation & tests

- Backend integration tests (`pytest`, 29 tests) cover empty states for every endpoint, populated analytics, clamping, segmentation guards, retention thresholds, pseudonymised CSV export and tutorial exclusion.
- Frontend tests cover formatting (including null ≠ 0), trend geometry, adaptive mapping, escaping and dashboard empty-state markup.
- The dashboard's own "Data quality" panel exposes exclusions and telemetry coverage at runtime.

---

## 11. Limitations

- **Small samples.** Current analytics come from local/QA runs; rates will be unstable and should not be presented as population statistics.
- **Ephemeral deployment DB.** Render Free resets SQLite on restart, so cloud analytics are not durable (see README §16 for persistence options).
- **Self-selected telemetry.** Only players who use this build submit runs; there is no sampling frame.
- **Definitional limits.** Strike accuracy measures inputs that connected, not aim; guard encounters counts distinct alerting guards, not all sightings.
- **Retention** is day-granularity UTC and needs multi-day history; **segmentation** needs distinct profiles and is descriptive only.
- **No causal claims.** Correlations between abilities/alerts and completion are observational.
