# SuperheroArena3D

A browser-based 3D superhero arena game for desktop and mobile browsers, built with Three.js, vanilla JavaScript, Python FastAPI, WebSockets, SQLite, pandas, matplotlib and scikit-learn. The project combines arcade combat and original cartoon superheroes with a six-level story campaign, persistent RPG progression, friends-room multiplayer, a real local ML advisory model, and a data-science analytics dashboard built from stored gameplay records.

The game is **100% free and local**: no paid services, cloud AI, LLM calls, API keys, or copyrighted assets are used. Real-time gameplay AI runs in the browser as lightweight rule-based state machines. A separate, clearly labelled **scikit-learn advisory model** recommends an optional next-run difficulty level; it is advisory only and never controls combat or multiplayer.

> **Repository visibility:** Private (`twinkle-koshti/SuperheroArena3D`). The game is not deployed online; it runs locally as described in [Step-by-Step Local Setup](#step-by-step-local-setup). Internet multiplayer requires a publicly reachable backend and is not provided by this local release.

---

## Project Title and Description

**SuperheroArena3D** is a third-person 3D arena game with:

- Three redesigned, original procedurally built cartoon heroes: **Blaze**, **Volt**, and **Nova**, each with a distinct silhouette, costume, emblem, portrait and animation set.
- A cute floating AI companion, **AEGIS**, with an expressive visor face, blink/heal/cheer reactions and support behaviour.
- Five game modes: Story, Survival, Boss Battle, Training, and Friends Room / LAN Multiplayer.
- A six-level story campaign with briefings, decisions, clues, oxygen management, fusion cores, upgrades, and a three-phase final boss.
- Rule-based enemy AI, boss AI, companion AI, and an adaptive difficulty director.
- A real **ML advisory module**: synthetic-data training pipeline, saved joblib model, reproducible training script, FastAPI inference endpoints, safe fallback heuristic, and in-app AI/ML documentation.
- A **Data Science analytics dashboard** computed with pandas/numpy from stored SQLite gameplay records and rendered with matplotlib server-side charts, plus CSV export and honest empty-data handling.
- **Friends rooms** over WebSockets: 6-character room codes, up to 4 players, host controls, ready checks, match start, kicks, leaving, disconnect grace and reconnect, server-validated room-scoped PvP.
- RPG progression with XP, levels, achievements, permanent upgrades, first-clear rewards, and replay rewards persisted in SQLite.
- Original brand emblem and icon set (`favicon.ico`, `favicon.svg`, PNG icons, web manifest) used in the browser tab, loading screen, menu, README and mobile metadata.
- A responsive fixed-viewport interface with a paged rulebook, AI guide, AI Lab, progress dashboard, settings and room panel.

---

## Main Objective

The main objective is to battle through the arena, complete mission objectives, and progress through the six-level story campaign to defeat **NEXUS-9**. Players earn XP, unlock story levels and achievements, and fuse enemy cores into permanent upgrades while surviving increasingly capable enemies.

Outside Story mode, players can:

- Hold out against escalating waves in **Survival**.
- Duel NEXUS-9 directly in **Boss Battle**.
- Practice controls against harmless dummies in **Training**.
- Create or join a 6-character **Friends Room** over the local backend, or use the classic **free brawl** without a room.

---

## Screenshots

All screenshots below are real captures from the running application at `http://127.0.0.1:5173` with the FastAPI backend on port `8000`, stored in [`docs/screenshots/`](docs/screenshots/).

### Current Act 4 Visuals

![Current main menu at 1920 by 1080 with brand emblem, original title, three original cartoon hero portraits and five utility buttons](docs/screenshots/01-main-menu.jpg)

![Menu branding and original hero cards for Blaze, Volt and Nova](docs/screenshots/12-menu-branding-heroes.jpg)

![Training gameplay with Volt and the floating AEGIS companion](docs/screenshots/13-training-volt-aegis.jpg)

![Front view of Nova with cosmic hood, crescent emblem and cape next to the AEGIS companion](docs/screenshots/19-nova-aegis-front.jpg)

### Friends Room Multiplayer

![Friends room lobby showing a 6-character room code, host and second player, ready badges and host controls](docs/screenshots/14-friends-room-lobby.jpg)

### ML Advisory Model and AI/ML Laboratory

![Training run results screen showing the ML advisory card with source, recommended difficulty, confidence and advisory-only note](docs/screenshots/15-results-ml-advisory.jpg)

![AI/ML Laboratory showing the Machine Learning Pipeline section with synthetic dataset label, model badges and pipeline facts](docs/screenshots/16-ai-lab-ml-pipeline.jpg)

### Data Science Analytics Dashboard

![AI Lab analytics dashboard showing record counts, coverage and KPI cards computed from stored SQLite runs and matches](docs/screenshots/17-analytics-dashboard.jpg)

![AI Lab analytics charts rendered with matplotlib, including difficulty distribution and kills versus deaths by mode](docs/screenshots/18-analytics-charts.jpg)

### Responsive Layout

![Mobile portrait menu at 390 by 844 with all controls visible and hero portraits](docs/screenshots/20-mobile-menu-act4.png)

![Compact mobile portrait menu at 360 by 640 with no horizontal overflow](docs/screenshots/21-mobile-menu-360.png)

Earlier campaign screenshots from the previous portfolio release are retained in `docs/screenshots/` (`03`–`09` and `11`) for release history; screens `06`–`08` were captured before the Act 4 character redesign. Current visuals are represented by `01`, `10`, `12`–`21`.

---

## Key Features

- **Procedural arena:** neon city arena with glowing lanes, walls, platforms, towers, pylons, floating orbs, gradient sky, stars and shadows.
- **Redesigned original heroes:** Blaze (flame quiff, ember scarf, flame chest emblem), Volt (storm spikes, pushed-up goggles, lightning emblem), Nova (cosmic hood, crescent crest, constellation cape). All have expressive faces with blinking, brow and mouth changes, and idle/walk/run/jump/attack/shoot/special/hurt/death animations.
- **AEGIS companion:** cream-and-blue hovering helper bot with glowing visor eyes, smile arc, blush cheeks, forehead gem, antenna, hover wings, thruster and orbit ring. It follows the player, fires support bolts, heals at low health, has its own health state, can be knocked down and rebooted, and can be disabled in the menu.
- **Combat:** melee punch arc, energy bolt projectile with soft auto-aim, shockwave nova special, cooldowns, hit effects, screen shake and damage feedback.
- **Enemy roster:** soldiers, brutes, stalkers, snipers, training dummies, and story-specific Ember, Arc and Void variants.
- **Three-phase boss:** NEXUS-9 with slam, bolt volley, charge, nova and summon attacks, plus phase transitions and a defeat sequence.
- **Mission system:** eliminate, survive, protect, training, boss, decision, clues, core collection and fusion missions with HUD objective tracking.
- **Adaptive difficulty director:** samples run statistics and adjusts one bounded difficulty scalar; disabled in Training and Multiplayer.
- **Story campaign:** six levels with briefings, branching decisions, clue eras, oxygen, fusion cores, upgrades and boss phases.
- **RPG progression:** XP, levels, first-clear rewards, replay rewards, achievements, permanent upgrades, mission history and difficulty statistics.
- **Friends rooms:** 6-character codes (unambiguous alphabet), up to 4 players, host-only start/reset/kick, ready/unready gating, room-scoped broadcast and room-scoped PvP, 20-second reconnect grace, server-side code/name/capacity validation, periodic cleanup and empty-room closure. Classic global free-brawl remains available.
- **Real ML advisory model:** scikit-learn logistic regression pipeline trained on a clearly labelled synthetic dataset, saved locally with joblib, served through FastAPI with fallback heuristic and exposed in the results screen and AI Lab.
- **Data Science analytics:** KPI summary, coverage notes, CSV export and six matplotlib charts computed from SQLite gameplay rows; legacy missing fields render as `—` / placeholders instead of fabricated values.
- **AI/ML documentation:** dedicated in-app AI Lab screen with three sections (ML pipeline, analytics dashboard, rule-based game AI vs ML) plus a Rulebook section explaining the ML pipeline and honesty boundaries.
- **Branding:** original emblem used for favicon.ico, favicon.svg, 32px icon, Apple touch icon, 192px/512px icons, web manifest, loading overlay, menu title and README.
- **Rulebook:** beginner-friendly paged manual with category tabs, Previous/Next controls and Back to Menu.
- **Settings:** local look sensitivity, screen shake and auto-follow camera preferences stored in `localStorage`.
- **Responsive UI:** fixed-viewport layout using `100dvh`, CSS Grid/Flexbox, safe-area insets, internal panel scrolling, virtual joystick and touch action buttons.

---

## Game Modes and Rules

| Mode | Duration | Objective | Winning / Losing Conditions | AI / Companion | Rewards |
| --- | --- | --- | --- | --- | --- |
| **Story** | Mission-based | Complete each level's mission chain, decisions, clues, oxygen, cores and boss encounters | Clear the level objective to win; dying with no respawn or failing a level rule loses | Adaptive Director on; AEGIS available | Mission XP, clear bonus, optional bonus, first-clear unlock, achievements |
| **Survival** | 240 seconds | Survive escalating waves of Voidbots | Survive until the timer ends to win; running out of lives loses | Adaptive Director on; AEGIS available | Kill XP, survival completion bonus, achievements |
| **Boss Battle** | Open duel | Defeat NEXUS-9 through all three combat phases | Boss HP reaches zero; hero defeat loses | Adaptive Director on; AEGIS available | Boss XP and boss-win tracking |
| **Training** | 180 seconds | Practice movement, attacks and combos on harmless respawning dummies | Free practice session; timer end completes the session | No adaptive director; AEGIS available | Training session XP after 15+ seconds |
| **Multiplayer** | 180 seconds | Friends room PvP or classic free brawl over the local backend | Server-validated PvP hits and knockouts update score; no campaign rewards | Companion, missions and Director disabled | PvP score and match history |

### Using the Main Menu

1. Enter a **Callsign**.
2. Choose a **Game Mode**.
3. Toggle the **AI COMPANION "AEGIS"** on or off.
4. Choose a hero and, in Story mode, choose an unlocked **Story Level**.
5. Select **ENTER ARENA**.
6. Read the briefing and select **DEPLOY** to begin gameplay.

The utility buttons **RULES**, **AI GUIDE**, **AI LAB**, **PROGRESS** and **SETTINGS** open dedicated screens without page scrolling.

### Friends Room Flow

1. Open **Multiplayer** mode.
2. Host selects **CREATE ROOM**; a 6-character code is shown.
3. Other players enter the code and select **JOIN ROOM** (up to 4 players total).
4. Every connected player toggles **READY**; the host can only start when all connected players are ready.
5. Host selects **START MATCH**. All clients enter the 180-second room PvP match with separate spawn points.
6. The host can **RESET READY**, return the room to lobby during a match (via the pause menu's restart control), or **KICK** a player. Any player can **LEAVE ROOM**.
7. If a player disconnects, their slot is held for **20 seconds**; the browser client auto-reconnects with the saved room token and restores the session/host role. Expired slots are cleaned up, and empty rooms are removed automatically.
8. Classic free brawl is still available by leaving the room panel empty and selecting **ENTER ARENA**.

---

## Six-Level Campaign Overview

| Level | Name | Core Mechanics | Clear Reward | Optional Bonus |
| --- | --- | --- | --- | --- |
| **1** | Training Grounds | Learn movement, camera, punch, bolt and nova on respawning harmless dummies | 60 XP | 30 XP |
| **2** | City Rescue | Clear raiders, make a branching relay/raider decision, protect the rescue beacon for 30 seconds | 80 XP | 40 XP |
| **3** | Abandoned Laboratory | Explore four time eras, collect two clues per era (8 total), read the clue log, solve the theory prompt | 100 XP | 50 XP |
| **4** | Space Station | Manage oxygen while eliminating guards; choose vent or seal bulkhead; survive until docking | 100 XP | 50 XP |
| **5** | Enemy Fusion Lab | Collect Ember, Arc and Void cores and fuse matching pairs into permanent upgrades; destroy remaining variants | 120 XP | 60 XP |
| **6** | NEXUS-9 Final Boss | Break outer guards and defeat NEXUS-9 across three combat phases | 200 XP | 80 XP |

### Story Progression Rules

- First clear of a story level awards the full run XP, the clear bonus, unlocks the next level, and records a permanent clear.
- Replaying a cleared level applies **50% run XP** and does not grant first-clear or unlock bonuses.
- Refining an already owned fusion recipe awards an intentional **+40 XP**.
- Achievements and story level clears are idempotent: repeated submissions do not duplicate unlocks.
- Progress is stored locally in `localStorage` and synchronized to SQLite under a stable browser player key.

---

## Hero Descriptions

| Hero | Identity | Look and Animation Notes | Shared Stats and Abilities |
| --- | --- | --- | --- |
| **Blaze** | Flame Striker | Orange/red suit, swept flame quiff with ember cones, heated ember scarf with trailing tails, flame/fire-bolt chest emblem | 100 HP, walk 4.2, run 7.4, jump 8.4; Punch 14 damage / 0.45 s cooldown, Bolt 16 damage / 0.9 s cooldown, Nova 26 damage in 5.5 radius / 9 s cooldown |
| **Volt** | Storm Scout | Electric blue suit, live-wire hair spikes, pushed-up storm goggles, lightning-bolt chest emblem, lightning ear clips | Same combat statistics and abilities; visual palette and model identity change only |
| **Nova** | Cosmic Guardian | Purple suit, cosmic hood with rim and glowing crescent crest, constellation cape with star specks, crescent chest emblem | Same combat statistics and abilities; visual palette and model identity change only |

All three heroes are original procedural models built from Three.js primitives; no copyrighted assets or characters are used. Each hero has an original SVG portrait for the menu selection cards. The shared model supports damped idle breathing, locomotion blending, jumping, attack/shoot/special/hurt/dead poses, blinking, facial expressions and secondary cape/scarf motion.

### AEGIS Companion Redesign

AEGIS is an original cute floating helper bot: a rounded cream orb body, dark visor screen, large glowing cyan eyes with white highlights, glowing smile arc, rosy cheeks, forehead gem badge, antenna with a glowing bulb, stubby hover wings with accent fins, underside thruster and an orbit ring with glowing sparks. It blinks, squints happily when healing, cheers when firing, and shows a powered-down expression while rebooting.

---

## PC and Mobile Controls

| Action | PC | Mobile |
| --- | --- | --- |
| Move | `W` `A` `S` `D` or arrow keys | Left virtual joystick |
| Run | Hold `Shift` | Push joystick fully |
| Jump | `Space` | `JUMP` button |
| Punch | Left mouse button after pointer lock | `PUNCH` button |
| Energy Bolt | Right mouse button or `Q` | `BOLT` button |
| Shockwave Nova | `F` | `NOVA` button |
| Look | Mouse after clicking the arena | Drag on the arena |
| Pause | `Esc` | Keyboard pause shortcut if available |

Touch controls are enabled on coarse-pointer devices via `window.matchMedia('(pointer: coarse)')`.

---

## Gameplay AI vs. Machine Learning (Important Distinction)

All real-time gameplay AI is **local, deterministic rule-based code** running in the browser. It is **not** a trained machine learning model, **not** ChatGPT, and **not** connected to any paid cloud AI service. No LLM requests occur in the real-time combat loop.

The Act 4 ML module is a separate, **offline-trained scikit-learn model used only for post-run difficulty advice**. It does not drive enemies, bosses, damage, hit detection, spawning, matchmaking or room state, and it never changes stored stats or multiplayer decisions.

### Voidbot AI

Voidbots use a lightweight finite state machine: patrol, detect, chase or strafe, attack windup, attack and recover. Personalities change behaviour weights:

- **Voidbot (soldier):** balanced melee unit.
- **Void Brute (bruiser):** higher health and damage, slower movement.
- **Void Stalker (striker):** faster, lower health, more likely to dodge and retreat.
- **Void Seer (sniper):** keeps distance, fires ranged bolts, has aim error.
- **Training Dummy:** harmless stationary target.
- **Ember / Arc / Void variants:** story Level 5 specialists that drop fusion cores.

Additional rules include low-health retreat, sidestep dodges and group attack tokens that limit how many melee/ranged bots commit at once.

### NEXUS-9 Boss AI

NEXUS-9 has 620 HP and three phases separated at 66% and 33% HP. Its attack set includes **Slam**, **Bolt Volley** (three-projectile spread), **Charge** (fast linear rush), **Nova** (large-radius burst) and **Summon** (adds minions). The boss tracks the player's local melee/ranged style ratio and adapts attack selection, dodges and counters. Phase transitions stagger the boss and introduce additional pressure.

### AEGIS Companion AI

AEGIS follows the player, avoids obstacles, engages nearby enemies with support bolts, and heals the player at low health. It has its own health state, can be knocked down, and reboots after a delay. It can be disabled in the main menu.

### Adaptive Difficulty Director

The Director samples health, kill rate, deaths and damage taken every 8 seconds. It moves a single difficulty scalar within **0.85–1.35**, changing by at most **0.02 per second**, and uses that scalar to adjust enemy health, damage, speed and spawn interval gradually. It is disabled in Training and Multiplayer.

---

## Machine Learning Pipeline

The ML module lives in `backend/app/ml/` with training scripts in `backend/ml/` and local artifacts in `backend/ml/artifacts/`.

### Dataset Honesty

- **Dataset label:** `SYNTHETIC_GENERATED_DATASET_NOT_REAL_PLAYER_DATA`
- **Generated rows:** 1200 rows using `numpy.random.default_rng(seed=42)`.
- **Reproducible:** fixed seed, deterministic generator script (`backend/ml/generate_data.py`), saved CSV with `data_origin` and `is_synthetic` columns.
- **No real player records** are used for training or evaluation in this release. Each synthetic row samples a latent player skill value and derives noisy gameplay features, then assigns an advisory label from fixed thresholds: `easy < 0.2`, `standard < 0.38`, `hard otherwise`.
- Metrics below are measured on a held-out split of **synthetic data** and are not a claim about real player populations.

### Features

| Feature | Meaning |
| --- | --- |
| `player_level` | Player level |
| `kills` | Kills per run |
| `deaths` | Deaths per run |
| `accuracy` | Bolt accuracy (0–1) |
| `avg_survival_s` | Average survival time in seconds |
| `mission_completion_rate` | Mission completion rate (0–1) |
| `damage_received` | Damage received per run |
| `ability_usage_per_min` | Ability uses per minute |

Features are validated, sanitised and clamped to documented bounds before inference.

### Training and Model Selection

- Split: stratified train/test split, 80/20, `random_state=42` — **960 train / 240 test** rows.
- Candidates compared with 5-fold cross-validation:
  - Logistic regression: CV accuracy **0.9135 ± 0.0303**, macro F1 **0.9138 ± 0.0303**
  - Random forest: CV accuracy **0.8823 ± 0.0301**, macro F1 **0.8830 ± 0.0297**
- Selected model: **logistic regression** pipeline (`v1.0.0`) saved with joblib.
- Held-out test metrics: accuracy **0.90**, balanced accuracy **0.8996**, macro F1 **0.9002**, macro precision **0.9039**, macro recall **0.8996**.
- Per-class F1: easy **0.9341**, hard **0.9128**, standard **0.8537**.
- Confusion matrix (labels easy, hard, standard): `[[78, 0, 3], [0, 68, 11], [8, 2, 70]]`.
- Interpretability: standardized coefficients are saved and displayed in the AI Lab.
- Artifacts are saved locally: `difficulty_model.joblib`, `training_data.csv`, `model_metadata.json`, `evaluation_metrics.json`.

### Advisory Labels and Safety

| Advisory label | Difficulty scalar | Meaning |
| --- | --- | --- |
| `easy` | ×0.85 | Relaxed enemies for new or recovering players |
| `standard` | ×1.00 | Balanced default adaptive baseline |
| `hard` | ×1.15 | Tougher, faster enemies for confident players |

- `advisory_only: true`, `controls_realtime_combat: false`, `controls_multiplayer: false`.
- The model only returns a suggestion for the **next run**. It is displayed on the results screen and in the AI Lab; it does not override the in-game Director, enemy logic, PvP validation or stored progression.
- **Safe fallback:** if the joblib artifact is missing or corrupt, inference returns `source: "fallback_heuristic"` with `fallback: true`, `fallback_reason`, and a documented rule-based heuristic suggestion instead of crashing.

### Inference Integration

- `POST /api/runs` stores the run and attaches an advisory `ml_recommendation` to the response; the results screen renders it as an `ML MODEL` card or a fallback card.
- `GET /api/ml/info` returns model status, metadata, metrics, features and honesty notes.
- `POST /api/ml/predict` accepts any subset of the 8 features (missing values are sanitised/clamped) and returns label, scalar, class probabilities, confidence, source and advisory flags.
- `GET /api/ml/recommend/{player_key}` aggregates stored run history into feature values and returns an advisory recommendation.
- Reproducible training command:

  ```bat
  cd backend
  .venv\Scripts\python.exe ml\train_model.py
  ```

  Optional flags: `--rows 1200 --seed 42 --output-dir path\to\artifacts`.

### In-App Documentation

The **AI LAB** screen (menu utility bar) contains three sections:

1. **Machine Learning Pipeline** — dataset honesty label, model/dataset facts, features, test metrics, candidate CV comparison, confusion matrix, per-class report, coefficients, API usage, and a live recommendation tester.
2. **Data Science Analytics Dashboard** — KPIs, record counts, coverage notes, CSV export and six charts.
3. **Rule-Based Game AI vs Machine Learning** — clear separation between real-time rule-based gameplay AI and the offline advisory ML model.

The Rulebook also includes a **Machine Learning Advisory Model** section and updated AI guide honesty notes.

---

## Data Science Analytics Dashboard

Analytics code lives in `backend/app/analytics.py`; the frontend renders the summary in `frontend/src/ui/AILab.js`.

- **Data source:** local SQLite database `backend/data/arena.db`, using `difficulty_stats`, `matches` and `players` tables joined as DataFrames with pandas and transformed with numpy.
- **KPI computation:** stored runs, unique players, total matches, average kills/deaths per run, K/D ratio, average bolt accuracy, average survival estimate, average difficulty, average/highest match score, mission completion rate, win rate, level failure rate, ability usage per run/minute and per-player performance summaries.
- **Coverage honesty:** legacy rows with `stats_version = 0` lack newer fields. The dashboard reports `enriched_rows` vs `legacy_rows` and displays `—` / "null when total deaths = 0" or "0 enriched rows" instead of inventing values. The current local database contains legacy rows only, so enriched-only KPIs intentionally show placeholders.
- **Charts (rendered server-side with matplotlib):** `difficulty_distribution`, `kill_death_by_mode`, `mission_completion`, `survival_duration`, `ability_usage`, `player_performance`. Charts use a consistent dark theme and show explicit "No ... data yet" placeholders when their source slice is empty.
- **Endpoints:** `GET /api/analytics/summary`, `GET /api/analytics/csv`, `GET /api/analytics/chart/{name}.png`.
- **Empty-dataset handling:** if tables are empty, the summary returns `None`/empty placeholders and the UI shows honest empty states; unit tests cover this.
- **CSV export:** exports raw `difficulty_stats` rows with joined player names; missing legacy fields remain blank.

---

## Friends Multiplayer Architecture

- **Code:** `backend/app/rooms.py` manages room membership, host rules, ready flags, reconnect grace data, validation and cleanup scheduling; `backend/app/main.py` owns WebSocket I/O and broadcasting.
- **Capacity and codes:** 6-character codes from an unambiguous alphabet (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`), maximum 4 players per room, maximum 500 rooms.
- **Host controls:** create, kick player, reset ready, start match only when every connected player is ready; host transfer on host disconnect/expiry.
- **Reconnect:** clients keep `{code, token}` in per-tab `sessionStorage` (`arena.room.v1`) and auto-send `reconnect_room` after WebSocket reconnect; the server holds disconnected slots for 20 seconds with a 2-second cleanup loop.
- **Room-scoped play:** room messages (`state`, `attack`, `pvphit`) are only broadcast inside the same room; match start sends each member a spawn point; PvP cooldown/range/damage/score validation remains server-side.
- **Legacy compatibility:** clients not in a room continue to use the original global free-brawl WebSocket flow.
- **LAN vs Internet honesty:** the backend binds `0.0.0.0:8000`, so devices on the same local network can reach `http://<PC-local-IP>:8000` (and `ws://<PC-local-IP>:8000/ws`) if the firewall allows it. This release has **not** been deployed to the internet and provides no paid matchmaking; playing over the internet would require running the backend on a publicly reachable host with proper TLS (`wss`) and configuration.

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| Frontend | Vite 8.4.2, vanilla JavaScript ES modules, HTML5, CSS3 (Grid/Flexbox, `100dvh`), Three.js 0.187.0 |
| Backend | Python 3.13.15, FastAPI 0.168.0, Uvicorn 0.56.0, WebSockets |
| Storage | SQLite (Python standard library `sqlite3`) |
| ML | pandas 3.1.2, numpy 2.2.6, scikit-learn 1.6.1, joblib 1.6.0 |
| Data Science / Charts | pandas, numpy, matplotlib 3.11.2, Pillow 13.0.0 |
| Game AI | Local rule-based state machines and bounded adaptive controller |
| Branding | Original SVG/ICO/PNG icons generated locally with Pillow (`tools/make_brand_icons.py`) |
| Tooling | npm, Python venv, unittest, git |

---

## System Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser Client (Vite + Vanilla JS)"]
    UI["UI.js / Codex.js / AILab.js<br/>screens, HUD, rulebook, room panel, AI Lab"]
    Game["Game.js<br/>match loop and mode rules"]
    AI["Rule-based gameplay AI<br/>Enemy.js, Boss.js, Companion.js, Director.js"]
    Three["Three.js scene<br/>Arena, HeroModel, Effects, CameraRig"]
    Controls["Controls.js<br/>keyboard, mouse, touch joystick"]
    Net["Network.js<br/>WebSocket client, rooms, reconnect"]
    Prog["Progression.js<br/>localStorage cache and API sync"]
    UI --> Game
    Game --> AI
    Game --> Three
    Controls --> Game
    Game --> Net
    Game --> Prog
  end

  subgraph Server["Backend (Python FastAPI + Uvicorn)"]
    API["REST API<br/>health, matches, runs, progress, ML, analytics"]
    WS["WebSocket hub /ws<br/>free brawl + friends rooms"]
    Rooms["rooms.py<br/>room state, host, ready, grace, cleanup"]
    Analytics["analytics.py<br/>pandas + matplotlib"]
    ML["app/ml inference<br/>joblib model + fallback"]
    DB[("SQLite<br/>backend/data/arena.db (gitignored)")]
    API --> DB
    API --> Analytics
    API --> ML
    WS --> Rooms
    WS --> DB
    Analytics --> DB
  end

  Prog -- "HTTP :8000/api" --> API
  Net -- "WebSocket :8000/ws" --> WS
```

---

## Frontend and Backend Folder Structure

```text
SuperheroArena/
├── start.bat                         Windows one-click launcher
├── README.md                         Project documentation
├── .gitignore                        Excludes node_modules, venv, dist, DBs, logs, secrets
├── docs/
│   └── screenshots/                  Real browser screenshots (Act 4 current + Act 3 history)
├── tools/
│   └── make_brand_icons.py           Local generator for favicon/PNG brand icons
├── backend/
│   ├── requirements.txt              FastAPI, uvicorn, numpy, pandas, scikit-learn, joblib, matplotlib, pillow
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py                   FastAPI app, REST endpoints, ML/analytics endpoints, WebSocket hub
│   │   ├── db.py                     SQLite schema, additive migrations, progression writes
│   │   ├── analytics.py              pandas/numpy KPI summary, CSV export, matplotlib charts
│   │   ├── rooms.py                  Friends room state, host/ready/reconnect validation
│   │   └── ml/
│   │       ├── dataset.py            Synthetic dataset generator with honesty label
│   │       ├── features.py           8-feature validation, bounds and clamping
│   │       ├── trainer.py            Candidate CV comparison, test metrics, joblib save
│   │       └── inference.py          Model loading, prediction, fallback heuristic, player advice
│   ├── ml/
│   │   ├── generate_data.py          Reproducible synthetic dataset CLI
│   │   ├── train_model.py            Reproducible training CLI
│   │   └── artifacts/                Saved model, synthetic dataset CSV, metadata, metrics (included)
│   ├── tests/
│   │   ├── test_backend.py           Legacy backend HTTP + WebSocket integration tests (6)
│   │   └── test_act4.py              Act 4 ML, analytics, rooms tests (17)
│   └── data/
│       └── arena.db                  Local runtime database (created automatically, gitignored)
└── frontend/
    ├── index.html                    Menu, HUD, codex, AI Lab, room panel, overlays, touch controls
    ├── package.json
    ├── package-lock.json
    ├── vite.config.js
    ├── public/
    │   ├── favicon.ico / favicon.svg / favicon-32.png
    │   ├── apple-touch-icon.png / icon-192.png / icon-512.png
    │   └── manifest.webmanifest
    ├── dist/                         Production build output (gitignored)
    └── src/
        ├── main.js                   App entry point, exposes window.game for debugging
        ├── style.css                 Responsive UI, AI Lab, room panel, branding styles
        ├── config.js                 Gameplay tuning, heroes, modes, API/WS URLs
        ├── core/
        │   ├── Game.js               Master game controller, match loop, room flow, run reporting
        │   ├── Arena.js              Procedural arena and collision helpers
        │   ├── HeroModel.js          Redesigned procedural cartoon hero models and animations
        │   ├── Companion.js          Redesigned AEGIS model, expressions and support behaviour
        │   ├── Enemy.js              Voidbot FSM and personalities
        │   ├── Boss.js               NEXUS-9 three-phase boss
        │   ├── Director.js           Adaptive difficulty controller
        │   ├── Campaign.js           Six-level story data, clues, cores, upgrades
        │   ├── Missions.js           Mission chains and objectives
        │   ├── Progression.js        XP, levels, achievements, localStorage/API sync
        │   ├── CameraRig.js          Smooth third-person follow camera
        │   ├── Controls.js           Keyboard, mouse, joystick, touch buttons
        │   ├── Effects.js            Pooled projectiles, shards, shockwaves
        │   ├── HealthBar.js          Billboard health bars
        │   └── mathUtils.js          Clamp, lerp, damping helpers
        ├── net/
        │   └── Network.js            WebSocket client, rooms, sessionStorage token, reconnect
        └── ui/
            ├── UI.js                 DOM screens, room panel, ML advice card, HUD
            ├── Codex.js              Rulebook, AI guide, ML advisory page, progress rendering
            ├── AILab.js              ML pipeline + analytics dashboard rendering
            └── heroArt.js            Original SVG hero portraits for menu cards
```

Note: `backend/ml/artifacts/` contains locally trained model artifacts (`difficulty_model.joblib`, `training_data.csv`, `model_metadata.json`, `evaluation_metrics.json`) and is intentionally included so the app works immediately after clone. No real player data is in those artifacts.

---

## Installation Requirements

- **Python:** 3.13+ (tested with 3.13.15).
- **Node.js:** 24+ (tested with 24.22.1) and npm 12+.
- **Git:** 2.52+ (optional for local play).
- **OS:** Windows, macOS, or Linux. `start.bat` is provided for Windows.
- A modern browser with WebGL, ES modules and WebSocket support.

No paid services, API keys, cloud accounts or external assets are required.

---

## Step-by-Step Local Setup

1. Open a terminal in the project root:

   ```bash
   cd E:\RobloxProjects\SuperheroArena
   ```

2. Create the backend virtual environment and install backend dependencies:

   ```bat
   cd backend
   python -m venv .venv
   .venv\Scripts\python.exe -m pip install -r requirements.txt
   ```

   On macOS/Linux use `.venv/bin/python -m pip install -r requirements.txt`.

3. Install frontend dependencies:

   ```bat
   cd ..\frontend
   npm install
   ```

4. Start the backend and frontend using either the one-click launcher or the manual commands below.

### Windows One-Click Launcher

```bat
start.bat
```

`start.bat` opens two console windows:

- Backend: `http://127.0.0.1:8000`
- Frontend: `http://localhost:5173`

It then waits briefly and opens the game in the default browser.

---

## Backend and Frontend Run Commands

### Backend (Terminal 1)

```bat
cd backend
.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### Frontend (Terminal 2)

```bat
cd frontend
npm run dev
```

Open `http://localhost:5173`.

Useful local endpoints and commands:

- Health check: `http://127.0.0.1:8000/api/health`
- Interactive API docs: `http://127.0.0.1:8000/docs`
- WebSocket URL: `ws://127.0.0.1:8000/ws`
- Production build: `cd frontend && npm run build` (output in `frontend/dist/`)
- Production preview: `cd frontend && npm run preview` (default port `4173`)
- Backend + Act 4 tests: `cd backend && .venv\Scripts\python.exe -m unittest discover -s tests -p "test_*.py" -v`
- Retrain ML model: `cd backend && .venv\Scripts\python.exe ml\train_model.py`
- Regenerate brand icons (optional): `python tools\make_brand_icons.py` (requires Pillow)

**Windows note:** if `pip` reports a permission error, use `python -m pip` or the virtual environment Python shown above.

---

## API and WebSocket Overview

### REST API

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/api/health` | GET | Service version, database status, server event count, connected players, active rooms |
| `/api/leaderboard` | GET | Top players by total score from legacy match history |
| `/api/matches` | GET | Recent legacy match results |
| `/api/matches` | POST | Record a match result (minimum 5 seconds duration) |
| `/api/runs` | POST | Record a full run: XP, story level, first clear, replay flag, missions, achievements, upgrades, decisions, boss win, difficulty stats; returns advisory `ml_recommendation` |
| `/api/progress/{player_key}` | GET | Return profile: XP, level, story chapter, missions completed, boss wins, achievements, completed levels, upgrades, recent missions |
| `/api/ml/info` | GET | Model info: status, metadata, metrics, dataset label, features, fallback behavior, advisory flags |
| `/api/ml/predict` | POST | Predict advisory difficulty from any subset of the 8 features; returns label, scalar, probabilities, confidence, source, fallback flags |
| `/api/ml/recommend/{player_key}` | GET | Recommend next-run difficulty from the player's stored run history |
| `/api/analytics/summary` | GET | KPI summary, record counts, coverage notes, chart URLs, generated timestamp, data source |
| `/api/analytics/csv` | GET | Download raw `difficulty_stats` rows joined with player names as CSV |
| `/api/analytics/chart/{name}.png` | GET | Render matplotlib chart PNG: `difficulty_distribution`, `kill_death_by_mode`, `mission_completion`, `survival_duration`, `ability_usage`, `player_performance` |
| `/ws` | WebSocket | Real-time multiplayer: classic free brawl or friends rooms |

### WebSocket Messages

| Message | Direction | Description |
| --- | --- | --- |
| `welcome` | Server → Client | Client ID, current player snapshot, arena limits |
| `join` / `name` | Client → Server / Server → Others | Player joins with name or renames |
| `state` | Client ↔ Server | Throttled position, rotation, health, animation; clamped and speed-checked server-side |
| `attack` | Client → Server / Server → Clients | Attack kind relayed for visuals; server validates cooldown |
| `attack_denied` | Server → Client | Attack rejected by cooldown check |
| `pvphit` | Server → Clients | Validated PvP damage, remaining HP, KO flag, score gain, attacker score |
| `leave` | Server → Others | Player disconnected |
| `ping` / `pong` | Client ↔ Server | Connectivity check |
| `create_room` / `join_room` / `reconnect_room` / `leave_room` | Client → Server | Friends room lifecycle requests |
| `ready` / `start_match` / `reset_room` / `kick_player` / `room_state` | Client → Server | Room controls and state request |
| `room_joined` / `room_rejoined` / `room_update` / `room_left` / `room_kicked` / `room_closed` / `room_error` | Server → Client | Room membership, updates, notifications and errors |
| `match_start` / `session_replaced` | Server → Client | Room match start with spawn points; duplicate session replacement notice |

Server-side PvP constants: melee cooldown 0.35 s, projectile 0.7 s, special 4.5 s; melee range 2.6, special range 6.0; melee damage 12, special damage 22; KO bonus 100. State updates are accepted at most 20 times per second and clamped to arena bounds and speed limits. Room actions are validated server-side (code format, capacity, host-only controls, ready gating, room membership).

---

## SQLite Database Information

- **Location:** `backend/data/arena.db` (created automatically on backend startup).
- **Version control:** `backend/data/` and all `*.db` files are gitignored; no runtime database is committed.
- **Migrations:** `db.init_db()` runs additive-only migrations at startup. Existing tables and rows are preserved; columns are added only when missing.
- **Player key:** the frontend generates and stores a per-browser key in `localStorage` (`arena.playerKey.v1`) and sends it as `player_id` to `/api/runs` and `/api/progress/{key}`.
- **Offline cache:** `arena.progress.v2` stores a local copy of XP, story chapter, completed levels, upgrades, achievements and history. On load, the client merges the newer server profile.
- **Room state:** rooms live in backend memory (no new room tables); room sessions are per-tab in `sessionStorage` under `arena.room.v1`.

### Tables

| Table | Purpose |
| --- | --- |
| `server_events` | Server start/stop event log |
| `players` | Player/display-name records keyed by player ID |
| `matches` | Legacy match scores, kills and duration |
| `progress` | XP, derived level, story chapter, missions completed, boss wins |
| `missions` | Completed mission records per player key, mode, level, type and XP |
| `boss_victories` | Boss victory records with duration |
| `achievements` | Unlocked achievement IDs per player key |
| `difficulty_stats` | Per-run stats for progression and ML/analytics; additive Act 4 columns include `player_level`, `level`, `missions_total`, `missions_completed`, `ability_uses`, `score`, `won`, `stats_version` |
| `story_levels` | First-clear records; unique per player key and level for idempotent unlocks |
| `story_decisions` | Story decision choices and outcomes |
| `player_upgrades` | Permanently unlocked fusion upgrades per player key |

The original tables are retained; all Act 2, Act 3 and Act 4 schema changes are additive. Legacy `difficulty_stats` rows with `stats_version = 0` are preserved and honestly reported as legacy/partial coverage by analytics.

---

## Testing Results and Evidence

Tests were run locally on **2026-12-14** on Windows with the backend on `127.0.0.1:8000` and Vite on `127.0.0.1:5173` (Python 3.13.15, Node 24.22.1, Vite 8.4.2, FastAPI 0.168.0). Backend tests use temporary SQLite files and do not modify `backend/data/arena.db`.

| Check | Result | Evidence |
| --- | --- | --- |
| Backend + Act 4 test suites | **PASS — 23/23** | `.venv\Scripts\python.exe -m unittest discover -s tests -p "test_*.py" -v`: 17 Act 4 tests (ML pipeline/dataset/inference/fallback, analytics KPIs/empty dataset, room manager rules/grace/host transfer/capacity, HTTP ML/analytics endpoints, runs + ML advice, room create/ready/start/PvP/kick flow, room disconnect/reconnect, room cleanup) plus 6 legacy backend tests; 10.635 s. |
| ML training reproducibility | **PASS** | `.venv\Scripts\python.exe ml\train_model.py` ran and saved local artifacts: dataset label `SYNTHETIC_GENERATED_DATASET_NOT_REAL_PLAYER_DATA`, selected `logistic_regression`, test accuracy 0.90, macro F1 0.9002, CV comparison reported, model saved to `backend/ml/artifacts/difficulty_model.joblib`. |
| Frontend production build | **PASS** | `npm run build`: Vite 8.4.2, 28 modules transformed, built in 767 ms; `dist/index.html` 14.26 kB, CSS 50.15 kB, JS 779.37 kB (gzip 206.08 kB). One non-fatal chunk-size warning because Three.js pushes the bundle over 500 kB. |
| ML API + fallback | **PASS** | Unit + HTTP tests cover model info, predict, corrupt/missing artifact fallback (`source: fallback_heuristic`), feature clamping/sanitising, player history recommendation, and `/api/runs` returning advisory `ml_recommendation`. Browser results-screen test showed `ML ADVISORY · NEXT RUN DIFFICULTY`, `ML MODEL`, `STANDARD · ×1`, `confidence 68.3% (easy 32% · hard 0% · standard 68%)`, `player_history_last_1_runs`, `advisory only — never changes combat or multiplayer`. |
| Analytics API, CSV and charts | **PASS** | Unit + HTTP tests cover controlled rows, K/D null handling when deaths = 0, legacy/enriched coverage, empty dataset placeholders, CSV export and all 6 chart names. Browser AI Lab loaded 22 KPI cards, all 6 chart images (704 px natural width; last lazy image required scrolling), CSV link to `/api/analytics/csv`, and recommendation button returned real model output. |
| AI Lab UI | **PASS** | Browser test: the AI Lab rendered the ML Pipeline, Analytics Dashboard and Rule-Based Game AI vs ML sections with honesty badges visible; chart images and CSV link loaded from the local backend (`docs/screenshots/16-ai-lab-ml-pipeline.jpg`, `17-analytics-dashboard.jpg`, `18-analytics-charts.jpg`). |
| Friends rooms — two independent browser clients | **PASS** | Two independent tabs with isolated profiles created/joined room `DNDKK4` (repeated with `QA2KGC`/`UJE3ZM`), ready/unready worked, host start enabled only when all ready, both clients entered match with separate spawns `[-6,0,-6]` and `[6,0,-6]`, HUD showed 2 players; real `KeyW` input on client B moved B from z = -6 to z = -1.6577 and client A synced remote `QA Two` to x = 6, z = -1.66. Backend WebSocket close on B made A show `RECONNECTING`; B auto-reconnected with a new socket id and same room token, restored the session and room, A saw B online again. Pause-menu reset returned both clients to lobby; host `KICK` removed B with toast "Removed from the room by the host"; host leave cleared session; `/api/health` showed `active_rooms: 0`. |
| Room server unit/integration tests | **PASS** | 6-character code normalisation/validation, capacity max 4, host transfer on grace expiry, reconnect with preserved token, ready/start gating, reset, kick, disconnect grace expiry, cleanup, room-scoped broadcast/PvP and error codes verified in `test_act4.py`. |
| Story regression smoke | **PASS** | Browser test entering Story Level 1 opened briefing "Training Grounds", `DEPLOY` entered playing state with `storyLevel: 1`, mission "Rookie Drills", companion active and enemies spawned; pause → Main Menu returned to menu. No QA rows were left in the real database. |
| Legacy free-brawl smoke | **PASS** | Browser test with no room session selecting Multiplayer → Enter Arena entered `state: playing`, `mode: multiplayer`, `_roomMatchActive: false`, `roomSession: null`, connected WebSocket; pause → Main Menu returned to menu. |
| Character / companion rendering | **PASS** | Browser checks: 3 hero portrait SVGs rendered in the menu cards; training run as Volt showed Volt model + AEGIS; debug front-view capture of Nova and AEGIS confirmed both redesigned models, expressions and HUD render as real 3D meshes (`docs/screenshots/19-nova-aegis-front.jpg`). |
| Branding, favicon and metadata | **PASS** | After a real browser reload: page title `Superhero Arena 3D — AI Arena Brawler`, loading overlay gone, brand title and 3 SVG portraits present; `<link rel="icon">` entries `/favicon.ico`, `/favicon.svg`, `/favicon-32.png`, `/apple-touch-icon.png`; manifest `/manifest.webmanifest` with name, short name, theme/background `#0a0d16`, 192/512 icons and maskable icon; all icon files and manifest returned HTTP 200; `theme-color` meta `#0a0d16`. |
| Responsive layout | **PASS — 5/5 viewports** | Headless Chrome CDP emulation at `360×640`, `390×844`, `768×1024`, `1024×768`, `1920×1080`: `document.scrollWidth == viewport width` and body scroll width equal viewport in all cases; menu panel within viewport; h1/panel no overflow; 3 hero SVGs present; loading overlay removed. 360/390 viewports show compact 5-button utility row and compact hero cards without clipping; actual captures saved as `20-mobile-menu-act4.png` and `21-mobile-menu-360.png`. Interactive in-app browser QA ran at 616×570 CSS viewport. |
| Database preservation / QA cleanup | **PASS** | QA-only rows (isolated profiles and temporary browser/WS player rows plus test runs) were removed by restoring the pre-QA SQLite backup; a table-by-table comparison against the pre-QA backup shows exact equality with zero diffs. Final counts: players 171, progress 5, difficulty_stats 13, matches 12, missions 22, achievements 21, story_levels 3, story_decisions 2, boss_victories 4, server_events 12. |

### Screenshot Capture Notes

- Current Act 4 screenshots `12`–`19` are real captures from the in-app browser (CSS viewport 616×570, device pixel ratio 1.25) using the running Vite app and backend; `15` shows a real training run submitted by an isolated QA profile; `17` and `18` were recaptured after restoring the clean pre-QA database so the KPIs/charts reflect the baseline data only.
- `01-main-menu.jpg`, `10-mobile-menu.jpg`, `20-mobile-menu-act4.png` and `21-mobile-menu-360.png` are real headless Chrome CDP captures with device-metric emulation at those exact viewport sizes; `01` is 1920×1080.
- `16-ai-lab-ml-pipeline.jpg` shows the ML pipeline section with real `/api/ml/info` and artifact data.
- QA profile data was removed from `backend/data/arena.db` after capture; pre-existing rows were preserved and verified.

---

## Technical Skills Demonstrated

### Full Stack

- **JavaScript (ES modules):** game loop, state management, procedural Three.js scene, input handling, modular UI, room client, reconnect/session handling.
- **HTML5:** semantic screens, canvas host, HUD, touch control buttons, room panel, AI Lab, overlays, favicon/manifest metadata.
- **CSS3:** responsive Grid/Flexbox layouts, `100dvh` fixed viewport, safe-area insets, internal scrolling, paged rulebook, dashboard/chart cards.
- **Three.js:** procedural geometry, lights, shadows, camera rig, character animation, pooled effects.
- **Vite:** development server, production bundling.
- **Python and FastAPI:** typed Pydantic request models, sanitisation, REST endpoints, WebSocket endpoint, ML and analytics services.
- **REST APIs:** health, leaderboard, matches, runs, progress, ML info/predict/recommend, analytics summary/CSV/charts.
- **WebSockets:** real-time state sync, validated PvP hits, room lifecycle events, reconnect token flow, room-scoped broadcasts.
- **SQLite:** schema creation, additive column/table migrations, persistent player progression and analytics records.
- **Original branding:** SVG emblem, ICO/PNG icon generation, web manifest, loading and menu identity.
- **Git:** repository structure, `.gitignore` hygiene, commit and remote workflow.

### Machine Learning

- **Problem framing:** next-run difficulty advisory as 3-class classification with a clear safety boundary (`advisory_only`, no combat/multiplayer control).
- **Data engineering:** reproducible synthetic dataset generator with fixed seed, explicit synthetic label, feature bounds and validation.
- **Model selection:** compared logistic regression and random forest with 5-fold cross-validation; selected and saved the stronger candidate.
- **Evaluation:** held-out stratified split, accuracy, balanced accuracy, macro F1/precision/recall, confusion matrix, per-class report and standardized coefficient interpretability.
- **Practical integration:** joblib artifact loading, cached inference, graceful fallback heuristic, FastAPI endpoints and frontend results card.

### Data Science and Analytics

- **SQLite → pandas:** table loading, joins, derived metrics, type handling and coverage tracking for legacy rows.
- **KPI design:** descriptive statistics with explicit `None` handling instead of fabricated values.
- **Visualization:** six matplotlib charts rendered server-side with consistent theming and empty-data placeholders.
- **Export:** CSV download of raw stored runs with player names.
- **Documentation:** in-app AI Lab explains data source, record counts and limitations.

### Game Intelligence and Gameplay Engineering

- **Rule-based enemy AI:** finite state machine, windups, personality profiles, dodge/retreat rules, attack tokens.
- **Boss phase logic:** three HP-threshold phases, attack patterns, style adaptation, phase transitions.
- **Companion behaviour:** follow, support fire, healing, knockdown/reboot, toggle control, expressive reactions.
- **Adaptive difficulty logic:** sampled run statistics and bounded, gradual difficulty scalar.
- **Procedural character art:** original costume/emblem/face construction with reusable geometry cache and animated expressions.

---

## Known Limitations

- **ML data honesty:** the advisory model is trained and evaluated on synthetic data only; its metrics (0.90 test accuracy etc.) do not describe real player populations. Retraining on real stored runs is future work once enough enriched data exists.
- **Analytics coverage:** the current local database contains legacy `stats_version = 0` rows, so enriched-only KPIs (mission completion, win rate, level failure rate, ability usage) intentionally display `—` placeholders until new runs are recorded.
- **Multiplayer transport:** tested with two independent browser tabs on the same machine/backend and via automated WebSocket clients. Same-LAN play is intended to work through the `0.0.0.0` bind and PC local IP, but two physical devices across a network were not tested in this session. Internet play requires a publicly reachable backend with TLS and is not provided by this local release; no paid matchmaking exists.
- **Reconnect UX:** browser auto-reconnect and restored room state were tested after a forced WebSocket close. Full 20-second grace expiry and host transfer are covered by unit tests, not by a browser countdown test.
- **Gameplay AI:** Voidbots, NEXUS-9, AEGIS and the Director are local rule-based code; they are not trained models and never call cloud/LLM services.
- **Multiplayer simulation:** enemies, the boss, clues and cores are simulated per client and are not synchronized between players. Projectiles are visual in multiplayer; PvP damage is determined by server-validated punch/shockwave proximity checks. Player health is client-reported; the server clamps values and validates PvP cooldown/range/scoring, but does not fully simulate combat.
- **Legacy endpoint rule:** `/api/matches` rejects matches shorter than 5 seconds; `/api/runs` has no minimum duration.
- **Bundle size:** the production JavaScript bundle exceeds Vite's 500 kB warning threshold because of Three.js; it remains a single local static asset with no CDN dependency.
- **Accounts:** there is no account system or authentication; progression keys are browser-generated and stored locally.
- **Touch controls:** rely on coarse-pointer detection; desktop browsers without touch emulation hide them by default.
- **Screenshots:** `06`–`08` and `11` in `docs/screenshots/` are retained Act 3 captures and predate the Act 4 character/branding redesign.

---

## Performance and Optimization Notes

- **Fixed viewport layout:** `100dvh` with `overflow: hidden` prevents page scroll and layout jumps on mobile browsers; panels scroll internally only where needed.
- **Shared geometry cache:** redesigned hero models reuse a module-level `THREE` geometry cache (spheres, capsules, cones, boxes, toruses) while disposing only owned materials and health bars.
- **Throttled network state:** position updates are sent at `CONFIG.net.sendHz` (12 Hz) rather than every frame; the server also drops updates faster than 20 Hz.
- **Pooled effects:** projectiles, shards, shockwaves and health bars reuse pooled objects to reduce allocations during combat.
- **Procedural assets:** arena, heroes, enemies, boss, companion, portraits and brand icons are generated locally; there are no large model or texture downloads.
- **Bounded AI cost:** gameplay AI logic is small state-machine code with a periodic 8-second director sample and a maximum of 8 active enemies. ML inference is cached after first load and only runs for advisory requests/post-run advice, never per frame.
- **Analytics cost:** summaries and charts are computed on demand from local SQLite; matplotlib figures are closed after rendering.
- **Single static build:** the production build is one HTML file plus one CSS and one JS asset; Three.js dominates bundle size, which is the main future optimization target via code-splitting or lazy loading.
- **No external calls in combat:** gameplay and AI decisions require no network round-trip.

No specific FPS or benchmark numbers are claimed here because they were not measured with a repeatable performance benchmark.

---

## Free and Local Development Information

- **Cost:** ₹0 / completely free to run and develop.
- **Paid services:** none.
- **AI/Cloud APIs:** none; no OpenAI, no cloud LLM, no external AI API keys.
- **Assets:** all models, effects, interfaces, arena geometry, hero portraits and brand icons are original and generated locally.
- **Libraries:** Three.js, Vite, FastAPI, Uvicorn, pandas, numpy, matplotlib, scikit-learn, joblib, Pillow and SQLite are free and open source.
- **Settings and progress:** browser preferences stay in `localStorage`; progression syncs only to your local FastAPI + SQLite backend.
- **Offline play:** single-player modes continue to work offline against the local build; the backend adds persistence, ML/analytics endpoints and multiplayer.

---

## Future Roadmap

- Collect a sufficient, consented set of real enriched gameplay runs and retrain/evaluate the ML advisory model on real data, keeping synthetic baseline comparisons for honesty.
- Add server-authoritative synchronization for enemies, the boss and pickups in Multiplayer.
- Add automated browser E2E coverage for every story level, boss phase and mobile touch interaction.
- Test and document multi-device LAN and optional secure internet deployment (`wss`, reverse proxy, rate limits).
- Split the Three.js production bundle to remove the Vite chunk-size warning.
- Expand accessibility support (remappable keys, additional reduced-motion options, screen-reader labels).
- Add optional local export/import for player progress backups.

---

## Contribution and Project Information

- **Project:** SuperheroArena3D
- **GitHub account:** [twinkle-koshti](https://github.com/twinkle-koshti)
- **Repository:** `twinkle-koshti/SuperheroArena3D` (private)
- **Branch:** `main`
- **Author/maintainer:** twinkle-koshti
- **Status:** Local portfolio release (Act 4) — playable, tested and documented as described above. No online deployment.

### Contribution Guidelines

1. Create a feature branch from `main`.
2. Keep existing player progression, SQLite rows and additive migrations intact.
3. Do not add paid services, cloud AI dependencies, API keys or secrets.
4. Do not commit `node_modules/`, `.venv/`, `frontend/dist/`, `backend/data/`, `*.db`, `.env` or log files.
5. Keep ML dataset labels honest: never present synthetic training data as real player data.
6. Run the verification commands before proposing a change:

   ```bat
   cd backend
   .venv\Scripts\python.exe -m unittest discover -s tests -p "test_*.py" -v
   .venv\Scripts\python.exe ml\train_model.py

   cd ..\frontend
   npm run build
   ```

7. Describe the feature, screenshots (if UI changed), and exact test results in the pull request.
