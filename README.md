# SuperheroArena3D

A browser-based 3D superhero arena game for desktop and mobile browsers, built with Three.js, vanilla JavaScript, Python FastAPI, WebSockets, and SQLite. The project combines arcade combat with local rule-based game intelligence, a six-level story campaign, persistent RPG progression, and LAN-style multiplayer.

The game is **100% free and local**: no paid services, cloud AI, LLM calls, API keys, or copyrighted assets are used. All gameplay AI runs inside the browser with lightweight state machines, and player progress is stored in SQLite and mirrored in `localStorage` for offline play.

> **Repository visibility:** Private (`twinkle-koshti/SuperheroArena3D`). The game is not deployed online; it runs locally as described in [Step-by-Step Local Setup](#step-by-step-local-setup).

---

## Project Title and Description

**SuperheroArena3D** is a third-person 3D arena game with:

- Three original procedurally built heroes: **Blaze**, **Volt**, and **Nova**.
- Five game modes: Story, Survival, Boss Battle, Training, and Multiplayer.
- A six-level story campaign with briefings, decisions, clues, oxygen management, fusion cores, upgrades, and a three-phase final boss.
- Local rule-based enemy AI, boss AI, companion AI, and an adaptive difficulty director.
- RPG progression with XP, levels, achievements, permanent upgrades, first-clear rewards, and replay rewards persisted in SQLite.
- A responsive fixed-viewport interface with a paged 14-category rulebook, 4-section AI guide, progress dashboard, and local settings.

---

## Main Objective

The main objective is to battle through the arena, complete mission objectives, and progress through the six-level story campaign to defeat **NEXUS-9**. Players earn XP, unlock story levels and achievements, and fuse enemy cores into permanent upgrades while surviving increasingly capable enemies.

Outside Story mode, players can:

- Hold out against escalating waves in **Survival**.
- Duel NEXUS-9 directly in **Boss Battle**.
- Practice controls against harmless dummies in **Training**.
- Brawl with other local clients in **Multiplayer**.

---

## Screenshots

All screenshots below were captured from the running application at `http://127.0.0.1:5173` with the FastAPI backend on port `8000`. They are real browser captures stored in [`docs/screenshots/`](docs/screenshots/).

### Main Menu

![Main menu showing callsign, game modes, companion toggle, hero cards, level selector and utility buttons](docs/screenshots/01-main-menu.jpg)

### Hero Selection

![Desktop menu showing Volt selected with hero cards and full mode descriptions](docs/screenshots/02-hero-selection.jpg)

### Game Rules

![Rulebook showing Introduction and Main Objective category with 14 category tabs and pager controls](docs/screenshots/03-game-rules.jpg)

### AI Guide

![AI Intelligence Guide showing Voidbot AI page with honesty note and four AI system tabs](docs/screenshots/04-ai-guide.jpg)

### Story Level Selection

![Story level selector showing levels 1 to 5 cleared and level 6 unlocked](docs/screenshots/05-story-level-selection.jpg)

### Training Gameplay

![Training mode gameplay with training dummies, AEGIS companion, HUD and objective tracker](docs/screenshots/06-training-gameplay.jpg)

### Combat with Enemies

![Survival combat showing enemies attacking the hero, health damage, cooldown HUD and score](docs/screenshots/07-combat.jpg)

### Boss Battle

![Boss battle against NEXUS-9 showing the boss model, health bar, phase indicators and shockwave effect](docs/screenshots/08-boss-battle.jpg)

### Progress and Achievements

![Progress overview showing level 4, 1680 XP, story campaign, upgrades and mission history](docs/screenshots/09-progress-overview.jpg)

![Progress and achievements view showing all 15 achievement cards and mission history](docs/screenshots/09-progress-achievements.jpg)

### Mobile Responsive Menu

![Mobile portrait menu at 390 by 844 with all menu controls visible without page scrolling](docs/screenshots/10-mobile-menu.jpg)

### Mobile Gameplay Controls

![Mobile portrait gameplay showing virtual joystick, JUMP, PUNCH, BOLT and NOVA buttons with HUD](docs/screenshots/11-mobile-gameplay-controls.jpg)

---

## Key Features

- **Procedural arena:** neon city arena with glowing lanes, walls, platforms, towers, pylons, floating orbs, gradient sky, stars, and shadows.
- **Original heroes:** Blaze, Volt, and Nova with distinct procedural suit and energy palettes and idle, walk, run, jump, attack, shoot, special, hurt, and death animations.
- **Combat:** melee punch arc, energy bolt projectile with soft auto-aim, shockwave nova special, cooldowns, hit effects, screen shake, and damage feedback.
- **Enemy roster:** soldiers, brutes, stalkers, snipers, training dummies, and story-specific Ember, Arc, and Void variants.
- **Three-phase boss:** NEXUS-9 with slam, bolt volley, charge, nova, and summon attacks, plus phase transitions and defeat sequence.
- **AEGIS companion:** hovers near the player, fires support bolts, heals at low health, has its own health state, can be knocked down and rebooted, and can be disabled in the menu.
- **Mission system:** eliminate, survive, protect, training, boss, decision, clues, core collection, and fusion missions with HUD objective tracking.
- **Adaptive difficulty director:** samples run statistics and adjusts one bounded difficulty scalar; disabled in Training and Multiplayer.
- **Story campaign:** six levels with briefings, branching decisions, clue eras, oxygen, fusion cores, upgrades, and boss phases.
- **RPG progression:** XP, levels, first-clear rewards, replay rewards, achievements, permanent upgrades, mission history, and difficulty statistics.
- **Rulebook:** beginner-friendly 14-category paged manual with category tabs, Previous/Next controls, Back to Menu, and one page visible at a time.
- **AI guide:** four paged sections explaining Voidbot AI, NEXUS-9 Boss AI, AEGIS Companion AI, and Adaptive Difficulty Director, with an explicit local/rule-based honesty note.
- **Settings:** local look sensitivity, screen shake, and auto-follow camera preferences stored in `localStorage`.
- **Multiplayer:** WebSocket room with join/leave, state sync, attack relay, server-checked PvP damage, knockouts, and score sync.
- **Responsive UI:** fixed viewport layout using `100dvh`, CSS Grid and Flexbox, safe-area insets, internal panel scrolling, virtual joystick, and touch action buttons.

---

## Game Modes and Rules

| Mode | Duration | Objective | Winning / Losing Conditions | AI / Companion | Rewards |
| --- | --- | --- | --- | --- | --- |
| **Story** | Mission-based | Complete each level's mission chain, decisions, clues, oxygen, cores, and boss encounters | Clear the level objective to win; dying with no respawn or failing a level rule (oxygen depletion, beacon destruction, no-death failure) loses | Adaptive Director on; AEGIS available | Mission XP, clear bonus, optional bonus, first-clear unlock, achievements |
| **Survival** | 240 seconds | Survive escalating waves of Voidbots | Survive until the timer ends to win; running out of lives loses | Adaptive Director on; AEGIS available | Kill XP, survival completion bonus, achievements |
| **Boss Battle** | Open duel | Defeat NEXUS-9 through all three combat phases | Boss HP reaches zero; hero defeat loses | Adaptive Director on; AEGIS available | Boss XP and boss-win tracking |
| **Training** | 180 seconds | Practice movement, attacks, and combos on harmless respawning dummies | Free practice session; timer end completes the session | No adaptive director; AEGIS available | Training session XP after 15+ seconds |
| **Multiplayer** | 180 seconds | Free brawl with other connected clients on the network | Server-validated PvP hits and knockouts update score; no campaign rewards | Companion, missions, and Director disabled | PvP score and match history |

### Using the Main Menu

1. Enter a **Callsign**.
2. Choose a **Game Mode**.
3. Toggle the **AI COMPANION "AEGIS"** on or off.
4. Choose a hero and, in Story mode, choose an unlocked **Story Level**.
5. Select **ENTER ARENA**.
6. Read the briefing and select **DEPLOY** to begin gameplay.

The utility buttons **RULES**, **AI GUIDE**, **PROGRESS**, and **SETTINGS** open dedicated screens without page scrolling.

---

## Six-Level Campaign Overview

| Level | Name | Core Mechanics | Clear Reward | Optional Bonus |
| --- | --- | --- | --- | --- |
| **1** | Training Grounds | Learn movement, camera, punch, bolt, and nova on respawning harmless dummies | 60 XP | 30 XP |
| **2** | City Rescue | Clear raiders, make a branching relay/raider decision, protect the rescue beacon for 30 seconds | 80 XP | 40 XP |
| **3** | Abandoned Laboratory | Explore four time eras, collect two clues per era (8 total), read the clue log, solve the theory prompt | 100 XP | 50 XP |
| **4** | Space Station | Manage oxygen while eliminating guards; choose vent or seal bulkhead; survive until docking | 100 XP | 50 XP |
| **5** | Enemy Fusion Lab | Collect Ember, Arc, and Void cores and fuse matching pairs into permanent upgrades; destroy remaining variants | 120 XP | 60 XP |
| **6** | NEXUS-9 Final Boss | Break outer guards and defeat NEXUS-9 across three combat phases | 200 XP | 80 XP |

### Story Progression Rules

- First clear of a story level awards the full run XP, the clear bonus, unlocks the next level, and records a permanent clear.
- Replaying a cleared level applies **50% run XP** and does not grant first-clear or unlock bonuses.
- Refining an already owned fusion recipe awards an intentional **+40 XP**.
- Achievements and story level clears are idempotent: repeated submissions do not duplicate unlocks.
- Progress is stored locally in `localStorage` and synchronized to SQLite under a stable browser player key.

---

## Hero Descriptions

| Hero | Look | Shared Stats and Abilities |
| --- | --- | --- |
| **Blaze** | Orange suit, warm amber accents, orange energy | 100 HP, walk 4.2, run 7.4, jump 8.4; Punch 14 damage / 0.45 s cooldown, Bolt 16 damage / 0.9 s cooldown, Nova 26 damage in 5.5 radius / 9 s cooldown |
| **Volt** | Blue suit, cyan accents, electric blue energy | Same combat statistics and abilities as Blaze; visual palette changes only |
| **Nova** | White suit, magenta accents, pink energy | Same combat statistics and abilities as Blaze; visual palette changes only |

All three heroes are original procedural models. Hero selection changes the visual presentation and HUD color, not combat balance.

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

## AI System Explanation

All gameplay AI is **local, deterministic rule-based code** running in the browser. It is **not** a trained machine learning model, **not** ChatGPT, and **not** connected to any paid cloud AI service. No LLM requests occur in the real-time combat loop.

### Voidbot AI

Voidbots use a lightweight finite state machine: patrol, detect, chase or strafe, attack windup, attack, and recover. Personalities change behavior weights:

- **Voidbot (soldier):** balanced melee unit.
- **Void Brute (bruiser):** higher health and damage, slower movement.
- **Void Stalker (striker):** faster, lower health, more likely to dodge and retreat.
- **Void Seer (sniper):** keeps distance, fires ranged bolts, and has aim error.
- **Training Dummy:** harmless stationary target.
- **Ember / Arc / Void variants:** story Level 5 specialists that drop fusion cores.

Additional rules include low-health retreat, sidestep dodges, and group attack tokens that limit how many melee and ranged bots commit at once.

**Player counterplay:** watch attack windups, keep moving to avoid ranged lines, bait melee bots into committing, and use Nova when groups crowd together.

### NEXUS-9 Boss AI

NEXUS-9 has 620 HP and three phases separated at 66% and 33% HP. Its attack set includes:

- **Slam:** close-range area attack with windup.
- **Bolt Volley:** three-projectile spread.
- **Charge:** fast linear rush after windup.
- **Nova:** large-radius area burst.
- **Summon:** adds minions during the fight.

The boss tracks the player's local melee/ranged style ratio and adapts attack selection, dodges, and counters. Phase transitions stagger the boss and introduce additional pressure.

**Player counterplay:** move out of telegraphed slam and nova rings, sidestep charge lines, use cooldowns during recovery windows, and clear summoned minions before they overwhelm the arena.

### AEGIS Companion AI

AEGIS follows the player, avoids obstacles, engages nearby enemies with support bolts, and heals the player at low health. It has its own health state, can be knocked down, and reboots after a delay. It can be disabled in the main menu.

**Player counterplay / usage:** stay near AEGIS for healing support, draw enemy attention away from it when it is low, and toggle it off when practicing solo.

### Adaptive Difficulty Director

The Director samples health, kill rate, deaths, and damage taken every 8 seconds. It moves a single difficulty scalar within **0.85–1.35**, changing by at most **0.02 per second**, and uses that scalar to adjust enemy health, damage, speed, and spawn interval gradually. It is disabled in Training and Multiplayer.

**Player counterplay:** the adjustment is intentionally gradual; consistent survival lowers pressure while repeated deaths or damage raise it slowly.

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| Frontend | Vite 8.4.2, vanilla JavaScript ES modules, HTML5, CSS3 (Grid/Flexbox, `100dvh`), Three.js 0.187.0 |
| Backend | Python 3.13+, FastAPI 0.168.0, Uvicorn 0.56.0, WebSockets |
| Storage | SQLite (Python standard library `sqlite3`) |
| Game AI | Local rule-based state machines and bounded adaptive controller |
| Tooling | npm, Python venv, unittest, git |

---

## System Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser Client (Vite + Vanilla JS)"]
    UI["UI.js / Codex.js<br/>DOM screens, HUD, rulebook, AI guide, progress"]
    Game["Game.js<br/>Match loop and mode rules"]
    AI["Local rule-based AI<br/>Enemy.js, Boss.js, Companion.js, Director.js"]
    Three["Three.js scene<br/>Arena, HeroModel, Effects, CameraRig"]
    Controls["Controls.js<br/>Keyboard, mouse, touch joystick"]
    Net["Network.js<br/>WebSocket client and reconnect"]
    Prog["Progression.js<br/>localStorage cache and API sync"]
    UI --> Game
    Game --> AI
    Game --> Three
    Controls --> Game
    Game --> Net
    Game --> Prog
  end

  subgraph Server["Backend (Python FastAPI + Uvicorn)"]
    API["REST API<br/>health, leaderboard, matches, runs, progress"]
    WS["WebSocket hub /ws<br/>join, state, attack, pvphit, leave"]
    DB[("SQLite<br/>backend/data/arena.db (gitignored)")]
    API --> DB
    WS --> DB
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
│   └── screenshots/                  Real browser screenshots (12 JPEG files)
├── backend/
│   ├── requirements.txt              fastapi, uvicorn[standard]
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py                   FastAPI app, REST endpoints, WebSocket hub
│   │   └── db.py                     SQLite schema, additive migrations, progression writes
│   ├── tests/
│   │   └── test_backend.py           Backend HTTP + WebSocket integration tests
│   └── data/
│       └── arena.db                  Local runtime database (created automatically, gitignored)
└── frontend/
    ├── index.html                    Menu, HUD, codex screens, overlays, touch controls
    ├── package.json
    ├── package-lock.json
    ├── vite.config.js
    ├── public/                       Static public assets (none required)
    ├── dist/                         Production build output (gitignored)
    └── src/
        ├── main.js                   App entry point, exposes window.game for debugging
        ├── style.css                 Responsive UI and paged codex styles
        ├── config.js                 Gameplay tuning, heroes, modes, API/WS URLs
        ├── core/
        │   ├── Game.js               Master game controller and match loop
        │   ├── Arena.js              Procedural arena and collision helpers
        │   ├── HeroModel.js          Procedural hero model and animations
        │   ├── Enemy.js              Voidbot FSM and personalities
        │   ├── Boss.js               NEXUS-9 three-phase boss
        │   ├── Companion.js          AEGIS companion behavior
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
        │   └── Network.js            WebSocket client, throttled state sends, reconnect
        └── ui/
            ├── UI.js                 DOM screen management and HUD updates
            └── Codex.js              Rulebook, AI guide, progress rendering
```

---

## Installation Requirements

- **Python:** 3.13+ (tested with 3.13.15).
- **Node.js:** 24+ (tested with 24.22.1) and npm 12+.
- **Git:** 2.52+ (optional for local play).
- **OS:** Windows, macOS, or Linux. `start.bat` is provided for Windows.
- A modern browser with WebGL, ES modules, and WebSocket support.

No paid services, API keys, cloud accounts, or external assets are required.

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
- Backend tests: `cd backend && .venv\Scripts\python.exe -m unittest discover -s tests -v`

**Windows note:** if `pip` reports a permission error, use `python -m pip` or the virtual environment Python shown above.

---

## API and WebSocket Overview

### REST API

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/api/health` | GET | Service version, database status, server event count, connected player count |
| `/api/leaderboard` | GET | Top players by total score from legacy match history |
| `/api/matches` | GET | Recent legacy match results |
| `/api/matches` | POST | Record a legacy match result (minimum 5 seconds duration) |
| `/api/runs` | POST | Record a full run: XP, story level, first clear, replay flag, missions, achievements, upgrades, decisions, boss win, difficulty stats |
| `/api/progress/{player_key}` | GET | Return profile: XP, level, story chapter, missions completed, boss wins, achievements, completed levels, upgrades, recent missions |
| `/ws` | WebSocket | Real-time multiplayer room for state sync and PvP |

### WebSocket Messages

| Message | Direction | Description |
| --- | --- | --- |
| `welcome` | Server → Client | Client ID, current player snapshot, arena limits |
| `join` | Client → Server / Server → Others | Player joins with name; broadcast to other clients |
| `name` | Server → Others | Player renamed |
| `state` | Client ↔ Server | Throttled position, rotation, health, animation; clamped and speed-checked server-side |
| `attack` | Client → Server / Server → Clients | Attack kind relayed for visuals; server validates cooldown |
| `attack_denied` | Server → Client | Attack rejected by server cooldown check |
| `pvphit` | Server → Clients | Validated PvP damage, remaining HP, KO flag, score gain, attacker score |
| `leave` | Server → Others | Player disconnected |
| `ping` / `pong` | Client ↔ Server | Connectivity check |

Server-side PvP constants: melee cooldown 0.35 s, projectile 0.7 s, special 4.5 s; melee range 2.6, special range 6.0; melee damage 12, special damage 22; KO bonus 100. State updates are accepted at most 20 times per second and clamped to arena bounds and speed limits.

---

## SQLite Database Information

- **Location:** `backend/data/arena.db` (created automatically on backend startup).
- **Version control:** the `backend/data/` directory and all `*.db` files are gitignored; no runtime database is committed.
- **Migrations:** `db.init_db()` runs additive-only migrations at startup. Existing tables and rows are preserved; columns are added only when missing.
- **Player key:** the frontend generates and stores a per-browser key in `localStorage` (`arena.playerKey.v1`) and sends it as `player_id` to `/api/runs` and `/api/progress/{key}`.
- **Offline cache:** `arena.progress.v2` stores a local copy of XP, story chapter, completed levels, upgrades, achievements, and history. On load, the client merges the newer server profile.

### Tables

| Table | Purpose |
| --- | --- |
| `server_events` | Server start/stop event log |
| `players` | Player/display-name records keyed by player ID |
| `matches` | Legacy match scores, kills, and duration |
| `progress` | XP, derived level, story chapter, missions completed, boss wins |
| `missions` | Completed mission records per player key, mode, level, type, and XP |
| `boss_victories` | Boss victory records with duration |
| `achievements` | Unlocked achievement IDs per player key |
| `difficulty_stats` | Per-run kills, deaths, damage, accuracy, duration, difficulty |
| `story_levels` | First-clear records; unique per player key and level for idempotent unlocks |
| `story_decisions` | Story decision choices and outcomes |
| `player_upgrades` | Permanently unlocked fusion upgrades per player key |

The original `players`, `matches`, `server_events`, `progress`, `missions`, `boss_victories`, `achievements`, and `difficulty_stats` tables are retained, and the Act 2 tables/columns are additive.

---

## Testing Results and Evidence

Tests were run locally on **2026-12-14** on Windows with the backend on `127.0.0.1:8000` and Vite on `127.0.0.1:5173` (Python 3.13.15, Node 24.22.1, Vite 8.4.2, FastAPI 0.168.0). Backend integration tests use a temporary SQLite file and do not modify `backend/data/arena.db`.

| Check | Result | Evidence |
| --- | --- | --- |
| Frontend production build | **PASS** | `npm run build` — Vite 8.4.2, 26 modules transformed, built in 783 ms; `dist/index.html` 10.53 kB, CSS 38.96 kB, JS 719.61 kB (gzip 187.95 kB). One non-fatal chunk-size warning because the JS bundle exceeds 500 kB (Three.js). |
| Backend integration tests | **PASS — 6/6** | `python -m unittest discover -s tests -v`: `test_health_and_default_progress`, `test_story_first_clear_and_idempotent_replay`, `test_run_sanitization_and_validation`, `test_boss_win_upgrades_and_decisions`, `test_legacy_match_recording_and_leaderboard`, `test_websocket_two_clients_state_and_pvp_knockout`; 5.078 s. |
| Backend health endpoint | **PASS** | `GET /api/health` returned HTTP 200 with `status: ok`, `version: 0.4.0`, `database: ok`. |
| WebSocket multiplayer with two clients | **PASS** | Inside the backend suite: two clients connected, received `welcome`, exchanged `join`/`name`, `ping`/`pong`, `state` sync, `attack` relay, `pvphit` (12 damage, HP 88), cooldown `attack_denied`, and knockout after repeated hits (final hit `ko: true`, +100 KO bonus, attacker score 208). |
| Story progression — first clear | **PASS** | Browser test on a fresh profile: levels 2–6 locked at start; Story Level 1 briefing → Deploy → level clear showed **LEVEL CLEAR**, +60 clear XP and +30 optional XP (total 90 XP), **LEVEL 1 CLEARED**, **LEVEL 2 UNLOCKED**, achievements `campaign_start` and `chapter_two`. Server profile returned `xp: 90`, `story_chapter: 2`, `completed_levels: [1]`. |
| Story progression — replay protection | **PASS** | Replaying Level 1 showed **REPLAY: 50% RUN XP**, did not add first-clear or unlock bonus, kept `completed_levels: [1]` and `story_chapter: 2`; server profile rose only by run/optional XP to `xp: 120`. |
| Rulebook paged navigation | **PASS — 14/14 pages** | Automated browser test: 14 categories, 14 tabs, exactly one visible page at every step, Previous disabled on page 1, Next disabled on page 14, Next/Previous/tab jumps/status text worked, Back to Menu visible. At 360×640 the panel stayed inside the viewport with no document scroll; long category content scrolls inside the pager view. |
| AI guide navigation | **PASS — 4/4 pages** | Automated browser test: Voidbot AI, NEXUS-9 Boss AI, AEGIS Companion AI, Adaptive Difficulty Director; one page visible at a time, pager bounds and status worked, honesty note visible. |
| Settings persistence and camera wiring | **PASS** | Set look sensitivity to 1.6, disabled screen shake and auto-follow: saved to `arena.settings.v1`, survived iframe reload, `CameraRig` reported `lookSensitivity: 1.6`, `shakeScale: 0`; `onLook(100, 0)` changed yaw by −0.416 and `addShake` left shake at 0. Defaults restored afterwards (`1`, `true`, `true`). |
| Responsive viewports and no page scroll | **PASS — 5/5** | `360×640`, `390×844`, `768×1024`, `1024×768`, `1920×1080`: document `scrollWidth == clientWidth` and `scrollHeight == clientHeight`; menu panel inside viewport; callsign, all 5 mode cards, AI toggle, all 3 hero cards, all 6 level cards, Enter Arena, Rules, AI Guide, Progress, and Settings visible; menu panel internal `scrollHeight == clientHeight`. On 360×640, rulebook, AI guide, progress, and settings screens also stayed inside the viewport with no document overflow. |
| Progress screen persistence | **PASS** | Progress screen loaded the server-backed profile after reloads; at 360×640 the panel fit the viewport and content scrolled internally. |
| Screenshot files | **PASS — 12/12** | All files under `docs/screenshots/` verified as readable JPEGs with expected dimensions: 1600×900 or 1600×1125 desktop views, 1600×2250 tall progress view, and 488×1055 cropped mobile portrait views (marginally scaled captures of the 390×844 layout). |

### Screenshot Capture Notes

- Captures were taken from the running Vite app inside an iframe harness sized to the requested viewport, then saved as optimized JPEG files.
- Mobile portrait captures use the actual 390×844 layout with the app's touch HUD explicitly enabled for the desktop browser session (`game.ui.setTouchVisible(true)`), because the desktop test browser does not report a coarse pointer.
- QA profile data used to populate the progress and story screenshots was removed from `backend/data/arena.db` after capture; pre-existing rows were preserved.

---

## Technical Skills Demonstrated

### Full Stack

- **JavaScript (ES modules):** game loop, state management, procedural Three.js scene, input handling, client-side modules.
- **HTML5:** semantic screens, canvas host, HUD, touch control buttons, overlays.
- **CSS3:** responsive Grid/Flexbox layouts, `100dvh` fixed viewport, safe-area insets, internal scrolling, paged codex UI.
- **Three.js:** procedural geometry, lights, shadows, camera rig, animations, pooled effects.
- **Vite:** development server, production bundling.
- **Python and FastAPI:** typed Pydantic request models, sanitization, REST endpoints, WebSocket endpoint.
- **REST APIs:** health, leaderboard, matches, run reporting, player progress lookup.
- **WebSockets:** real-time state sync, attack relay, validated PvP hits, reconnect client.
- **SQLite:** schema creation, additive column/table migrations, persistent player progression and analytics records.
- **Git:** repository structure, `.gitignore` hygiene, commit and remote workflow.

### AI and Game Intelligence

- **Rule-based enemy AI:** finite state machine, windups, personality profiles, dodge/retreat rules, attack tokens.
- **State-based behavior:** local state transitions for enemies, boss, companion, and missions.
- **Boss phase logic:** three HP-threshold phases, attack patterns, style adaptation, phase transitions.
- **Companion behavior:** follow, support fire, healing, knockdown/reboot, toggle control.
- **Adaptive difficulty logic:** sampled run statistics and bounded, gradual difficulty scalar.

### Data and Analytics

- **SQLite persistence:** local progress, story levels, decisions, upgrades, achievements, boss victories, mission history, difficulty stats.
- **Match history:** legacy matches plus per-run mission history.
- **Player progression:** XP curve, level derivation, story chapter unlocks, first-clear and replay handling.
- **XP and achievement records:** idempotent achievements, upgrade unlocks, mission completion records.

### Implemented vs. Future Improvements

The items above are implemented features verified by the tests in this README. The project does **not** currently use machine learning, neural networks, LLM APIs, cloud AI services, training datasets, or predictive analytics. Future ML/Data Science work could analyze exported local gameplay statistics to tune difficulty or AI parameters offline, but that is not part of the current implementation.

---

## Known Limitations

- All gameplay AI (Voidbots, NEXUS-9, AEGIS, Director) is simulated locally per client; it never calls cloud or LLM services.
- In multiplayer, enemies, the boss, clues, and cores are simulated per client and are not synchronized between players.
- Projectiles are visual in multiplayer; PvP damage is determined by server-validated punch/shockwave proximity checks.
- Player health is client-reported; the server clamps values and validates PvP cooldown/range/scoring, but does not fully simulate combat.
- The legacy `/api/matches` endpoint rejects matches shorter than 5 seconds; `/api/runs` has no minimum duration.
- The production JavaScript bundle exceeds Vite's 500 kB warning threshold because of Three.js; it remains a single local static asset with no CDN dependency.
- The game is local-only and is not deployed online. Multiplayer is intended for tabs or devices on the same local network with port 8000 reachable.
- There is no account system or authentication; progression keys are browser-generated and stored locally.
- Touch controls rely on coarse-pointer detection; desktop browsers without touch emulation hide them by default.

---

## Performance and Optimization Notes

- **Fixed viewport layout:** `100dvh` with `overflow: hidden` prevents page scroll and layout jumps on mobile browsers; panels scroll internally only where needed.
- **Throttled network state:** position updates are sent at `CONFIG.net.sendHz` (12 Hz) rather than every frame; the server also drops updates faster than 20 Hz.
- **Pooled effects:** projectiles, shards, shockwaves, and health bars reuse pooled objects to reduce allocations during combat.
- **Procedural assets:** arena, heroes, enemies, and boss are built from Three.js primitives; there are no large model or texture downloads.
- **Bounded AI cost:** AI logic is small state-machine code with a periodic 8-second director sample and a maximum of 8 active enemies.
- **Single static build:** the production build is one HTML file plus one CSS and one JS asset; Three.js dominates bundle size, which is the main future optimization target via code-splitting or lazy loading.
- **No external calls in combat:** gameplay and AI decisions require no network round-trip.

No specific FPS or benchmark numbers are claimed here because they were not measured with a repeatable performance benchmark.

---

## Free and Local Development Information

- **Cost:** ₹0 / completely free to run and develop.
- **Paid services:** none.
- **AI/Cloud APIs:** none; no OpenAI, no cloud LLM, no external AI API keys.
- **Assets:** all models, effects, interfaces, and arena geometry are original and procedural.
- **Libraries:** Three.js, Vite, FastAPI, Uvicorn, and SQLite are free and open source.
- **Settings and progress:** browser preferences stay in `localStorage`; progression syncs only to your local FastAPI + SQLite backend.
- **Offline play:** single-player modes continue to work offline against the local build; the backend adds persistence and multiplayer.

---

## Future Roadmap

- Add server-authoritative synchronization for enemies, the boss, and pickups in Multiplayer.
- Increase automated browser E2E coverage for every story level, boss phase, and mobile touch interaction.
- Split the Three.js production bundle to remove the Vite chunk-size warning.
- Expand accessibility support (remappable keys, additional reduced-motion options, and screen-reader labels).
- Add optional local export/import for player progress backups.
- Explore offline analysis of exported local difficulty stats for future tuning experiments (not implemented today).

---

## Contribution and Project Information

- **Project:** SuperheroArena3D
- **GitHub account:** [twinkle-koshti](https://github.com/twinkle-koshti)
- **Repository:** `twinkle-koshti/SuperheroArena3D` (private)
- **Branch:** `main`
- **Author/maintainer:** twinkle-koshti
- **Status:** Local portfolio release — playable, tested, and documented as described above. No online deployment.

### Contribution Guidelines

1. Create a feature branch from `main`.
2. Keep existing player progression, SQLite rows, and additive migrations intact.
3. Do not add paid services, cloud AI dependencies, API keys, or secrets.
4. Do not commit `node_modules/`, `.venv/`, `frontend/dist/`, `backend/data/`, `*.db`, `.env`, or log files.
5. Run the verification commands before proposing a change:

   ```bat
   cd backend
   .venv\Scripts\python.exe -m unittest discover -s tests -v

   cd ..\frontend
   npm run build
   ```

6. Describe the feature, screenshots (if UI changed), and exact test results in the pull request.
