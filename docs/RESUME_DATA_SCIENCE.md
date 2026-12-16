# Resume Description — Data Science

Ready-to-paste wording for the **data science / analytics** side of this project. All analytics described here are computed from genuinely stored gameplay rows; the only synthetic dataset is the separately labelled ML training CSV.

---

## Project line

**Crime City: Vice Streets** — Data Scientist / Analytics Engineer (personal project) · Python, pandas, SQL, KMeans, JavaScript dashboard
Designed the gameplay telemetry schema, cleaning pipeline and real-data analytics behind an in-game dashboard for a playable 3D browser game.

## Bullet points (pick 4–6)

- Designed and shipped **per-run gameplay telemetry** (completion/failure, survival time, guard encounters, strike attempts/hits, ability usage, damage, deaths, alerts, objective type, applied difficulty, failure cause) with an **additive SQLite migration** (`PRAGMA table_info` + `ALTER TABLE`) that preserved all existing player rows.
- Built a **pandas analytics layer** with explicit cleaning rules, exclusion counters and data-quality reporting (duplicates, tutorial runs, invalid levels/durations, rows without telemetry, coverage rate); empty databases return explicit empty states instead of fabricated metrics.
- Defined and implemented **KPIs**: completion/failure rates, average and median survival, average clear time, strike accuracy, ability uses per run and per minute, guard encounters, and per-mission best/average times.
- Delivered **10 analytics endpoints** (summary, dataset coverage, missions, daily trends, difficulty applied vs recommended, survival buckets, ability usage by operative, retention, segments, pseudonymised CSV) consumed by an in-game **Data Lab** dashboard.
- Implemented **KMeans player segmentation** over standardized real behavioural aggregates (completion rate, alerts, strike accuracy, ability usage, death rate, survival), with silhouette scoring and guards that return a reason when fewer than two distinct profiles exist — no synthetic players injected.
- Designed **retention analysis** with explicit validity gates (≥2 players across ≥2 UTC days) and day-granularity returning-player logic, avoiding misleading single-day retention claims.
- Produced a privacy-conscious **CSV export** that replaces player keys with SHA-256-derived pseudonyms, and documented every field in a data dictionary.
- Rendered all charts **client-side with SVG/CSS** (no charting library or server images), including empty/offline states when the backend is unreachable.
- Wrote **backend integration tests** for empty states, populated analytics, segmentation guards, retention thresholds, tutorial exclusion and CSV pseudonymisation, plus frontend tests for formatting, trend geometry and dashboard empty states.

## Short version (2 bullets)

- Designed additive gameplay telemetry and a pandas cleaning/analytics layer powering 10 real-data endpoints, an in-game Data Lab dashboard with explicit empty states, and a pseudonymised CSV export.
- Implemented gated KMeans player segmentation, retention analysis and data-quality reporting, with integration tests covering empty, populated and insufficient-data cases.

## Skills demonstrated

`Python` · `pandas` · `NumPy` · `SQL` · `SQLite` · `Data modeling` · `Schema migration` · `Data cleaning` · `Data quality` · `KPI design` · `Cohort/retention analysis` · `KMeans` · `StandardScaler` · `Silhouette score` · `Descriptive statistics` · `Data visualization (SVG/CSS)` · `CSV export` · `Pseudonymisation` · `FastAPI` · `pytest` · `JavaScript`

## Honest scope note (use if asked in interview)

> Analytics are computed only from rows actually stored in SQLite, and every endpoint returns an explicit empty state when the data is insufficient. Current data comes from local and QA runs, so rates are small-sample and not population estimates. The deployment uses Render's free tier, whose filesystem is ephemeral, so cloud analytics reset on restart; the docs cover persistent-disk and backup options.

## What I would do next

- Move the warehouse to Postgres and add dbt-style modelled tables for runs, sessions and players.
- Add funnel analysis (mission start → objective → extraction) once start events are collected.
- Add retention cohorts by acquisition week and operative usage, with confidence intervals.
- Add anomaly detection on failure rates and telemetry coverage.
- Build automated data-quality alerts (coverage drops, impossible values, duplicate submissions).
