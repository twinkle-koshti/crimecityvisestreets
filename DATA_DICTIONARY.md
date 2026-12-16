# Data Dictionary — Crime City: Vice Streets

Every persistent field used by the game, the analytics layer and the ML layer. SQLite stores ISO-8601 UTC timestamps as `TEXT` and booleans as `INTEGER` (`0`/`1`). "Additive" means the column is created by `init_db()` only if missing; existing rows keep defaults.

---

## 1. `server_events`

Lightweight service log (start/stop and similar), not gameplay analytics.

| Column | Type | Null | Default | Meaning |
| --- | --- | --- | --- | --- |
| `id` | INTEGER | no | autoincrement | Primary key |
| `event` | TEXT | no | — | Event name, e.g. `server_started` |
| `created_at` | TEXT | no | — | UTC ISO-8601 timestamp |

## 2. `hunter_profiles`

One row per player key. Created on first profile fetch.

| Column | Type | Null | Default | Meaning |
| --- | --- | --- | --- | --- |
| `player_key` | TEXT | no | — | Opaque local profile id (`hunter-<hex>` or `?player=`). Primary key. Not authentication. |
| `coins` | INTEGER | no | 0 | Current Gold Coins wallet |
| `gems` | INTEGER | no | 0 | Current Vice Gems wallet |
| `total_coins_earned` | INTEGER | no | 0 | Lifetime coins collected |
| `total_gems_collected` | INTEGER | no | 0 | Lifetime gems collected |
| `selected_character` | TEXT | no | `kestrel` | Active operative id |
| `unlocked_characters` | TEXT (JSON) | no | `["kestrel"]` | Array of owned operative ids |
| `settings_json` | TEXT (JSON) | no | `{}` | Sanitised settings object |
| `created_at` | TEXT | no | — | First-seen timestamp |
| `updated_at` | TEXT | no | — | Last update timestamp |

### `settings_json` keys

`soundEnabled`, `musicEnabled`, `sfxEnabled` (bool); `masterVolume`, `musicVolume`, `sfxVolume` (0–1); `showVisionCones`, `screenShake`, `showEnemyMarkers`, `tutorialCompleted` (bool); `theme` (`light`/`dark`). Unknown keys are ignored.

## 3. `hunter_levels`

Per-player, per-mission aggregate. Composite primary key `(player_key, level_id)`.

| Column | Type | Null | Default | Meaning |
| --- | --- | --- | --- | --- |
| `player_key` | TEXT | no | — | Player reference |
| `level_id` | INTEGER | no | — | Mission id 1–100 |
| `completed` | INTEGER | no | 0 | Whether the mission has ever been completed |
| `best_time_s` | REAL | yes | NULL | Best completion time in seconds |
| `best_rating` | TEXT | yes | NULL | Best rating (`S`/`A`/`B`) |
| `total_takedowns` | INTEGER | no | 0 | Takedowns across completions |
| `completions` | INTEGER | no | 0 | Number of completions |
| `updated_at` | TEXT | no | — | Last update timestamp |

## 4. `hunter_runs` — one row per mission attempt

Base columns (original schema) plus additive telemetry columns. All telemetry columns are `NOT NULL` with defaults so pre-telemetry rows remain valid.

### Identity & outcome

| Column | Type | Default | Validation | Meaning |
| --- | --- | --- | --- | --- |
| `id` | INTEGER | autoincrement | — | Primary key / chronological ordering |
| `player_key` | TEXT | — | 1–64 chars, `[A-Za-z0-9_.:-]` | Player reference |
| `level_id` | INTEGER | — | 1–100 | Mission id |
| `character_id` | TEXT | `kestrel` | must be owned | Operative used |
| `completed` | INTEGER | 0 | 0/1 | 1 = mission cleared, 0 = failed |
| `time_s` | REAL | 0 | 0–3600 | Run duration in seconds |
| `takedowns` | INTEGER | 0 | 0–50 | Guards eliminated |
| `coins_collected` | INTEGER | 0 | 0–500 | Coins collected (stored only on completion) |
| `gems_collected` | INTEGER | 0 | 0–100 | Gems collected (stored only on completion) |
| `alerts` | INTEGER | 0 | 0–1000 | Alarms raised |
| `rating` | TEXT | `B` | `S`/`A`/`B` | Mission rating |
| `created_at` | TEXT | — | — | UTC submission timestamp |

### Gameplay telemetry (additive)

| Column | Type | Default | Validation | Meaning |
| --- | --- | --- | --- | --- |
| `survival_s` | REAL | 0 | 0–3600 | Seconds survived until outcome; falls back to `time_s` |
| `guard_encounters` | INTEGER | 0 | 0–1000 | Distinct guards that detected the player |
| `takedown_attempts` | INTEGER | 0 | 0–2000 | Valid takedown/strike inputs |
| `takedown_hits` | INTEGER | 0 | 0–2000, ≤ attempts, ≥ takedowns | Attacks that connected |
| `ability_uses` | INTEGER | 0 | 0–2000 | Successful signature-ability activations |
| `damage_taken` | INTEGER | 0 | 0–100000 | HP lost |
| `deaths` | INTEGER | 0 | 0–100 | Deaths in the run (0/1 in current build) |
| `objective_type` | TEXT | `''` | 32 chars | `eliminate`/`extract`/`collect`/`targets`/`survive` |
| `mission_timed` | INTEGER | 0 | 0/1 | Mission had an extraction time limit |
| `applied_difficulty` | TEXT | `standard` | `easy`/`standard`/`hard` | Adaptive band actually used |
| `difficulty_multiplier` | REAL | 1.0 | 0.5–2.0 | Vision multiplier applied |
| `adaptive_applied` | INTEGER | 0 | 0/1 | Recommendation matched this mission and was applied |
| `failure_cause` | TEXT | `''` | `''`/`death`/`alarm`/`time`/`objective`/`other` | Why the run failed |
| `is_tutorial` | INTEGER | 0 | 0/1 | Tutorial run; excluded from analytics/ML |
| `client_version` | TEXT | `''` | 24 chars | Frontend `PRODUCT_VERSION` |

Derived (not stored): **strike accuracy** = `takedown_hits / takedown_attempts`; **completion rate** = `completed / runs`.

## 5. `ml_predictions`

One row per recommendation logged (on run submission and on explicit recommend calls).

| Column | Type | Null | Default | Meaning |
| --- | --- | --- | --- | --- |
| `id` | INTEGER | no | autoincrement | Primary key |
| `player_key` | TEXT | no | — | Player the prediction was for |
| `level_id` | INTEGER | yes | NULL | Mission the recommendation targeted |
| `predicted_label` | TEXT | no | — | `easy`/`standard`/`hard` |
| `predicted_success` | REAL | yes | NULL | Completion probability 0–1 |
| `confidence` | REAL | yes | NULL | Max class probability from the model |
| `applied_difficulty` | TEXT | no | `standard` | Band recorded with the prediction |
| `difficulty_multiplier` | REAL | no | 1.0 | Multiplier for the band |
| `model_version` | TEXT | yes | NULL | Artifact version (`2.0.0`) |
| `source` | TEXT | no | `ml_model` | `ml_model` or `fallback_heuristic` |
| `created_at` | TEXT | no | — | UTC timestamp |

## 6. `ml_models`

Model registry. Exactly one row is active (`is_active = 1`); registering a new model deactivates the previous one.

| Column | Type | Null | Default | Meaning |
| --- | --- | --- | --- | --- |
| `id` | INTEGER | no | autoincrement | Primary key |
| `model_version` | TEXT | no | — | Artifact version |
| `model_type` | TEXT | no | — | e.g. `random_forest` |
| `trained_at` | TEXT | no | — | Training timestamp |
| `dataset_origin` | TEXT | no | — | `synthetic_generated` or `real_gameplay_runs` |
| `dataset_rows` | INTEGER | no | 0 | Training rows |
| `artifact_sha256` | TEXT | yes | NULL | Joblib artifact hash |
| `metrics_json` | TEXT (JSON) | no | `{}` | Accuracy/F1/AUC/CV snapshot |
| `is_active` | INTEGER | no | 0 | 1 = served by `GET /api/ml/model` registry field |
| `created_at` | TEXT | no | — | Registry insertion timestamp |

---

## 7. ML feature mapping

The model does not read raw columns directly; `backend/app/ml/features.py` derives 21 pre-run features. Key mappings:

| Feature | Derived from |
| --- | --- |
| `player_level` | Max unlocked mission in the profile |
| `mission_level` | Selected mission id |
| `mission_tier` | `((level_id - 1) // 10) + 1` |
| `mission_timed` | Level config time limit |
| `prior_*` | Rolling aggregates over the player's earlier `hunter_runs` rows |
| `prior_takedown_accuracy` | `Σ takedown_hits / Σ takedown_attempts` over prior runs |
| `prior_death_rate` | Share of prior runs with `deaths > 0` |
| `character_*`, `objective_*` | One-hot encodings with Kestrel/eliminate as defaults |

Feature bounds and defaults are declared in `FEATURE_BOUNDS` / `FEATURE_DEFAULTS`; `validate_features` clamps every value.

---

## 8. Analytics-derived fields

Computed in `backend/app/analytics.py`, not stored:

| Field | Definition |
| --- | --- |
| `completion_rate` | `completed / valid non-tutorial runs` (null when zero) |
| `failure_rate` | `1 − completion_rate` (null when zero) |
| `avg_survival_s` / `median_survival_s` | Over runs with `time_s > 0` |
| `avg_completion_time_s` | Mean `time_s` over completed runs |
| `takedown_accuracy` | `Σ takedown_hits / Σ takedown_attempts` |
| `avg_ability_uses_per_minute` | `Σ ability_uses / (Σ time_s / 60)` |
| `telemetry_coverage` | Runs with any telemetry / all valid runs |
| `returning_player_rate` | Players active on >1 UTC date / all players (gated) |
| `silhouette` | KMeans silhouette score when `1 < k < n_players` |

## 9. Retention, privacy and exports

- No names, emails, IPs, device fingerprints or auth secrets are stored.
- `GET /api/analytics/export.csv` replaces `player_key` with `player_<sha256(prefix)>`; the raw key never appears in the export.
- Tutorial runs are stored (for completeness) but excluded from analytics and ML.
- The database path is `backend/data/arena.db` unless `SHADOW_HUNTER_DB` overrides it.
