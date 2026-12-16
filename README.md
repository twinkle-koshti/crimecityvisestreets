# CRIME CITY: VICE STREETS

**A 3D top-down open-world cartoon crime-action stealth game.** Slip through the neon-lit streets of **Vice Streets** as one of three original operatives, shadow the police patrols, steal and drive cars across the city, launch from sky pads and glide down under a parachute, eliminate or outwit your targets, and reach extraction before the alarm closes the net.

Crime City: Vice Streets is an original, fully playable Three.js + FastAPI browser game. All characters, maps, models, textures, icons, audio (synthesized at runtime) and branding in this repository are original and procedurally generated in code — no third-party or copyrighted game assets are used. The game has an original sunset-coast crime-action identity (tropical palette, palm-lined coastal roads, neon signs, beach, harbour, shops, hotels, bridges, parking bays, industrial yards, day/night lighting) — inspired by the *mood* of classic coastal open-world crime games, not a copy of any Rockstar artwork, characters, logos, maps or music.

![Crime City: Vice Streets main menu](docs/screenshots-crime-city/01-main-menu.png)

> **Scope note (current phase):** the game now ships with a **real, integrated AI/ML + Data Science layer** on top of the existing gameplay: genuine per-run telemetry, a reproducible Scikit-learn mission-outcome model used for an **advisory adaptive-difficulty** nudge, real-data KMeans player segmentation, and an in-game **Data Lab** dashboard computed only from stored rows (with explicit empty states). The committed model artifact is trained on a **clearly labelled synthetic demonstration dataset**; its metrics describe that dataset, not real players. Real-data training and segmentation exist but only activate when enough real runs are stored. Full details: [`AI_ML_DOCUMENTATION.md`](AI_ML_DOCUMENTATION.md), [`DATA_SCIENCE_DOCUMENTATION.md`](DATA_SCIENCE_DOCUMENTATION.md), [`MODEL_CARD.md`](MODEL_CARD.md), [`DATA_DICTIONARY.md`](DATA_DICTIONARY.md), [`ARCHITECTURE.md`](ARCHITECTURE.md).

---

## 0. What this update delivers (usability first)

- **Official branding — Crime City: Vice Streets.** Every user-visible surface (menu, logo, browser tab title, favicon, settings, loading, mission board, pause, victory, game over, toasts, README) uses the official name. The old *SuperheroArena3D / Neon Shores / Shadow Hunter* labels are gone from the UI; internal folder names are unchanged. A custom original icon (cartoon thief being chased by a police officer through a sunset neon coastal city) ships as favicon (`.ico`, `.svg`, 32/48 px), PWA icons (192/512/1024), `apple-touch-icon.png` and `manifest.webmanifest`.
- **Visible guards — fixed at the root cause.** Guard rigs previously produced `NaN` transforms (missing `lean`/`crouch` animation defaults), which made guards invisible. All **7 guard classes** now render as distinct cartoon humans in every district, day and night: Police Guard, Heavy Guard, Fast Scout, Tactical Guard, Sniper, Elite Guard and the boss **Boss Guard** (see §4).
- **First-time tutorial (5 steps + completion screen).** New players automatically get a guided crash course: move → find guards & stealth takedown → exit the mission area through the glowing gate → steal & drive a vehicle → Sky Launch + parachute. It is skippable (SKIP TUTORIAL), replayable from Settings and from the completion screen, saves `settings.tutorialCompleted`, and never interferes with mission unlocking.
- **Clear mission exits & city navigation.** Every arena has carved gate openings with glowing **EXIT TO VICE STREETS** markers, a HUD guide arrow with live distance, and minimap markers. From the city you can re-enter via **E — ENTER MISSION**. City markers show mission gates, vehicles, launch pads, safe house, garage and objectives.
- **Functional car theft & driving.** Walk up to any parked vehicle → **E — STEAL VEHICLE** (touch: INTERACT) → drive with full controls, follow camera, speed + vehicle-health HUD, engine audio and collisions → **F / EXIT** to get out safely. No static undrivable cars.
- **Understandable parachute.** Pink **SKY LAUNCH** platforms with floating parachute beacons: step on the pad → launch → wait until airborne → **J / CHUTE** to deploy → steer → land safely. HUD shows altitude and deployment state; the camera follows your altitude so you never lose sight of the character.
- **Readable minimap + contextual prompts.** A live minimap (player, visible enemies, objective, exit, gates, vehicles, launch pads, landmarks) with a toggleable legend, plus prompts that only appear for actions actually available right now. On touch devices prompts and tutorial text use the touch button names (INTERACT / TAKEDOWN / CHUTE / GAS…) instead of keyboard keys.
- **Integrated AI/ML + Data Science layer (new).** Every run now records genuine telemetry (outcome, survival, guard encounters, strike attempts/hits, ability usage, damage, deaths, applied difficulty, failure cause). A reproducible **Scikit-learn** mission-outcome model powers an **advisory adaptive-difficulty** nudge, real-data **KMeans** player segmentation is available once enough players exist, and an in-game **Data Lab** dashboard renders real analytics with explicit empty states. The committed model artifact is trained on a **clearly labelled synthetic demonstration dataset** — its metrics describe that data, not real players. See §11.1 and the documentation files below.

---

## 1. Gameplay overview & rules

1. First launch starts the **tutorial** (skippable). Afterwards pick a **district tab** and an unlocked **contract** (100 contracts across 10 districts) plus an unlocked **operative** from the main menu.
2. Spawn at `S`. Every guard patrols, watches its **vision cone** and reacts to what it can actually see (line-of-sight is blocked by walls and crates).
3. Complete the contract's **objective** using silent takedowns within range (Space or click when the prompt appears):
   - **Eliminate all** operatives — 24 contracts.
   - **Eliminate marked targets** (gold diamond marker over the guard, gold HUD pip) — 33 contracts, 10 of them **boss** contracts.
   - **Reach extraction** — 13 contracts where the exit is open from the start.
   - **Recover intel caches** (`I` violet caches) — 18 contracts; the required count equals the caches on the map.
   - **Survive** a hold timer (45–90s) — 12 contracts; extraction opens when the timer ends.
4. Contract **modifiers:** **Timed** contracts (29) show a countdown and fail when it expires; **Silent Run** contracts (9) fail immediately if any guard detects you.
5. Guards that see you fill a detection meter: **suspicious → alert → chase → search**, raising the alarm and calling nearby guards. If they catch you they attack in telegraphed strikes; when your health reaches 0 the mission fails.
6. Optional: collect **Gold Coins (+10)** and **Vice Gems (+25)** scattered around the map and use **shadow pools** (`H` tiles) to hide.
7. When the objective is met the **extraction point** (`E` tile) unlocks. Reach it to complete the mission. You can also leave through any city gate at any time to explore Vice Streets, steal cars and use launch pads, then re-enter the mission.
8. Mission result: **rating (S/A/B)**, mission time vs. par, takedowns, loot and the newly unlocked next contract. Sequential progression unlocks contract *N+1* after completing contract *N* (up to 100).
9. Coins unlock new operatives in the roster; Vice Gems are a prestige currency tracked in the profile.

**Failure conditions:** caught/defeated (HP 0), a Silent Run alarm, or running out of time on a Timed contract. The Game Over screen states the exact failure cause and offers *Restart Contract* and *Main Menu*.

**Guaranteed fair starts:** the generator validates every guard waypoint and every A* patrol segment against the spawn point; unit tests re-verify across all 100 contracts that no patrol path enters the spawn's vision radius.

---

## 2. Controls

### Desktop

| Action | Keys / input |
| --- | --- |
| Move | `W A S D` or Arrow keys (screen-relative) |
| Run (faster, easier to notice) | Hold `Shift` |
| Takedown / Strike | `Space` or left click when the prompt appears near a guard |
| Signature ability | `Q` |
| Jump / deploy parachute | `J` |
| Interact — steal vehicle, exit area, enter mission, garage, safe house, Sky Launch pad | `E` (or `F`) |
| Exit vehicle | `F` (or `E`) |
| Driving | `W/S` accelerate / brake-reverse, `A/D` steer, `Shift` turbo |
| Parachute steering | `W A S D` while descending |
| Theme quick toggle | Sun/Moon button in the top bar (or Settings → Theme) |
| Pause / Resume | `Esc` or `P` |

### Mobile / touch

- Drag the **MOVE** virtual stick to move; push it to the edge to run.
- **TAKEDOWN** near a guard (silent execution if unaware, strike if aware).
- **ABILITY** (label shows the operative's power: DASH / VEIL / STEP).
- **JUMP** jumps; while airborne the button becomes **CHUTE** to deploy the parachute.
- **INTERACT** steals vehicles, exits/enters the mission area, uses garages, safe houses and launch pads — its label changes to STEAL / EXIT / ENTER / LAUNCH / HEAL / GARAGE for the action actually available.
- While driving, dedicated pedals appear: **GAS**, **BRAKE**, **◀ ▶** steer, **TURBO**, **EXIT**.
- Prompts and tutorial instructions automatically use these touch button names on touch devices.

---

## 3. Tutorial (first launch)

Auto-starts for new profiles; replay any time from **Settings → Replay Tutorial**, the menu **Tutorial** button, or the completion screen.

| Step | What you learn | Guidance shown |
| --- | --- | --- |
| 1 · Move around | WASD / MOVE stick | Golden marker + guide arrow + distance |
| 2 · Guards & stealth takedown | Vision cones, sneak behind, Space / TAKEDOWN | Target beacon over the nearest guard |
| 3 · Exit the mission area | Glowing gate, guide arrow, minimap | `FOLLOW THE ARROW — EXIT TO VICE STREETS`, `E — EXIT AREA` |
| 4 · Steal & drive a vehicle | `E — STEAL VEHICLE`, driving controls | Car beacon + minimap car icon, driving HUD |
| 5 · Sky Launch & parachute | Pad → launch → airborne → `J`/CHUTE → steer → land | Pink SKY LAUNCH beacon, altitude HUD, deploy prompt |

The completion screen offers **Continue to Mission 1**, **Replay Tutorial** and **Main Menu**. **SKIP TUTORIAL** is always visible on the tutorial card; skipping marks the tutorial complete and starts Mission 1 without touching mission unlocks. Completion is saved to the profile (`settings.tutorialCompleted`, local + backend).

---

## 4. Guards — 7 visible classes (finite state machine)

Each guard is an original 3D cartoon human with its own patrol route, palette, silhouette and stats. Guards navigate with **A\* pathfinding** on the tile grid (diagonal moves, no corner cutting, string-pull smoothing) plus collision-aware steering.

| Guard | Role | Patrol / chase speed | Vision | FOV | Notes |
| --- | --- | --- | --- | --- | --- |
| **Police Guard** (sentry) | Standard patrol | 2.15 / 3.20 | 10.5 | 64° | Blue uniform, baseline enemy. |
| **Heavy Guard** (warden) | Heavy bruiser | 1.65 / 2.65 | 11.5 | 58° | Bulky orange armour, slow, hardest hitter. |
| **Fast Scout** (scout) | Fast skirmisher | 2.55 / 3.75 | 10.0 | 72° | Green kit, wide fast cone, reacts fastest. |
| **Tactical Guard** | Balanced tactical | 2.05 / 3.35 | 10.8 | 68° | Teal tactical gear, mid-tier all-rounder. |
| **Sniper** | Long-range watcher | 1.90 / 2.80 | 14.0 | 42° | Dark hooded kit, longest sight, narrow cone. |
| **Elite Guard** | Veteran | 2.35 / 3.65 | 11.8 | 68° | Black/gold coat, fast and tanky. |
| **Boss Guard** (boss warden) | Contract boss | heavy stats | — | — | Larger rig, enrage at ≤50% HP, resists the first stealth takedown (−50% max HP instead of a kill). |

### Guard FSM states

| State | Behaviour |
| --- | --- |
| `PATROL` | Walks its waypoint loop, waits and looks around, moving its vision cone. |
| `DETECT` | Player visible in cone/range: awareness rises (faster if you run); decays when sight is lost. |
| `ALERT` | Awareness full: faces the player, raises the alarm; nearby idle guards within 7.5 m are sent to SEARCH. |
| `CHASE` | Pursues along A* paths; telegraphed melee attack when close (wind-up → strike → cooldown). |
| `SEARCH` | Investigates the last known position, then returns to patrol. |
| `RETURN` | Walks back to its patrol route. |

Extra rules: close-range FOV widening, per-contract `visionScale` (0.92–1.11), at most 2 simultaneous attackers, `loseSightTime` before giving up a chase, reinforcements from district tier 4+ (excluded from objective counts), cover/flank heuristics for aware guards, and boss **enrage** (faster chase, shorter wind-up, red effects, shake, toast).

**Why guards were invisible before:** the shared human animation rig accumulated `lean`/`crouch` offsets with `+=`, but guard part definitions lacked those fields — the first frame produced `NaN` rotations/positions and the whole guard mesh vanished. Guards now initialize finite `lean: 0, crouch: 0` defaults and every guard animation branch drives them explicitly. Verified visible at runtime for all 7 classes in day (facility), sunset (luxury) and night (fortress) districts.

---

## 5. Operatives (unlockable characters)

All three have original procedural 3D models, palettes, portrait art and distinct abilities. Selecting a character swaps the in-game model, stats, HP and ability.

| Operative | Title | Cost | HP | Walk / Run | Ability |
| --- | --- | --- | --- | --- | --- |
| **Kestrel** | The Quiet Blade · Balanced Infiltrator | Free (default) | 100 | 4.6 / 6.2 | **Phantom Dash** (`Q`) — 5.2 m dash, brief invulnerability (7s cooldown) |
| **Vesper** | The Crimson Veil · Stealth Specialist | 60 coins | 100 | 4.4 / 5.9 | **Shadow Veil** — hidden from guards for 5s (15s cooldown) |
| **Mistral** | The Gale Wraith · Swift Phantom | 140 coins | 90 | 5.0 / 6.7 | **Gale Step** — +55% speed for 3.6s (11s cooldown) |

Loot economy: a full clear of all 100 contracts yields **4,500 coins + 7,000 Vice Gems**; unlocking both paid operatives costs **200 coins**. Unlock attempts without enough coins are rejected with an explicit message.

---

## 6. Levels / contracts — 100 missions from a reusable system

100 genuinely different, playable contracts are produced by a **reusable, data-driven level system** instead of 100 hand-authored map files. Progression is sequential: completing contract *N* unlocks contract *N+1* (1 → 100). The tutorial never changes this unlocking.

**How it works (`frontend/src/levels.js`):**

- **`REGION_DEFS`** declares 10 districts, each with a theme, obstacle layout style, wall density, lore/tip and **10 mission blueprints** (unique name, objective, modifiers).
- **`MISSION_CONFIGS`** is a flat list of 100 lightweight metadata objects computed deterministically at import: codename `CONTRACT 001`–`100`, district, difficulty (1–5), guard count, loot, par time, optional `timeLimit` (Timed) or `maxAlerts: 0` (Silent Run), briefing and tip.
- **`getLevel(id)`** lazily generates a mission on first use with a seeded PRNG (mulberry32 + FNV-1a) and caches it in a `Map`; regeneration is byte-for-byte deterministic. The menu only builds the 10 cards of the active district tab.
- **Map generation:** border walls plus an open inner ring guarantee connectivity; one of five obstacle patterns (`pillars`, `blocks`, `aisles`, `chambers`, `maze`) is grown with seeded density; BFS from `S` places the extraction on the farthest reachable cell and verifies reachability of exit, loot, intel, hides and guard waypoints. **City gates are carved through the border walls** so every arena connects to the open world.
- **Guard planning:** deterministic class mixes by district tier (Scouts from district 3, Wardens from district 5, Tactical/Sniper/Elite in later districts; boss contracts ensure enough boss-capable guards), shuffled and marked as targets. Patrol loops of 2–4 waypoints are validated to stay outside the spawn's vision radius.
- **Scaling:** map size grows from 17×12 to 28×20, guards from 3 to 13, par time 69–219s, loot and `visionScale` rise by district. Every one of the 100 maps and patrol-route sets is unique (asserted in tests).

| # | District | Contracts | Difficulty | Theme · Layout | Notes |
| --- | --- | --- | --- | --- | --- |
| 1 | Training District | 1–10 | Easy | `facility` · pillars | Day lighting; Police Guards only |
| 2 | Downtown | 11–20 | Easy–Medium | `downtown` · blocks | First Timed contracts (#19, #20) |
| 3 | Industrial Zone | 21–30 | Medium | `warehouse` · aisles | + Fast Scouts / Tactical Guards |
| 4 | Harbour District | 31–40 | Medium | `harbour` · blocks | + Snipers; Silent Run extracts |
| 5 | Night City | 41–50 | Medium–Hard | `nightcity` · chambers | Night lighting; first boss (#48) |
| 6 | Military District | 51–60 | Hard | `military` · chambers | Boss #56; survive 70–80s |
| 7 | Luxury District | 61–70 | Hard | `luxury` · blocks | All 6 classes; bosses #63, #69 |
| 8 | Airport & Transport Zone | 71–80 | Very Hard | `airport` · aisles | Boss #76; survive 80–90s |
| 9 | Government District | 81–90 | Very Hard | `government` · chambers | Night; bosses #83, #88 |
| 10 | Final City Operations | 91–100 | Expert | `fortress` · maze | Night; all classes + Boss Guards; #100 finale (Timed) |

Map legend: `#` wall, `C` crate/cover, `H` shadow hide spot, `S` start, `E` extraction, `c` gold coin, `g` Vice Gem, `I` intel cache (violet), `.` floor.

---

## 7. Open world, vehicles & parachute

### Vice Streets city

Every mission arena sits inside an explorable coastal city (`frontend/src/City.js`): asphalt roads with lane dashes and crosswalks, sidewalks, themed buildings with lit windows and neon signs, beach and promenade, turquoise harbour with pier and boats, palms, benches, street lamps, industrial lots, bridges, parking bays and a perimeter wall. Lighting mood follows the district (vivid day, golden sunset, dusk, neon night). City colliders merge into the arena collision world.

**Navigation aids (all real, all live):**

- Glowing **EXIT TO VICE STREETS** gate markers with floating labels; walk through or press `E — EXIT AREA`.
- From the city: `E — ENTER MISSION` at the gate to return to the contract.
- HUD **guide chip**: rotating arrow, objective kicker, instruction text and live distance in metres.
- **Minimap** (top-right): player arrow, visible enemies only (never through walls), objective/target, extraction, mission gates, nearby vehicles, launch pads, safe house/garage landmarks, and the current guide destination. The **LEGEND** button toggles an 11-row icon legend.
- World beacons: car icons over stealable vehicles, parachute icons over SKY LAUNCH pads, exit/target/mission markers — labels auto-fit so nothing is clipped.

### Vehicles (all drivable)

| Vehicle | Type | Character |
| --- | --- | --- |
| **Neon GT** | Sports car | Fastest, grippy |
| **Ocean Cruiser** | Sedan | Balanced |
| **Dune Voyager** | SUV | Tough, heavier |
| **Palm Runner** | Motorcycle | Agile street bike |

Approach → `E — STEAL VEHICLE` (touch INTERACT / STEAL). The operative sits in the driver seat, the camera follows with look-ahead and a wider zoom, and the HUD shows vehicle name, **km/h speed** and a **vehicle health bar**. `W/S` accelerate / brake-reverse, `A/D` steer, `Shift` turbo, `F` exit (touch: GAS / BRAKE / ◀ ▶ / TURBO / EXIT). Arcade physics with speed-sensitive steering, swept-circle collisions against city/arena colliders, engine audio that follows RPM, headlight/brake visuals and damage. Exiting places you safely beside the vehicle; prompts never appear when you are too far away. The **Sunset Garage** repairs nearby vehicles.

### Sky Launch & parachute

Pink **SKY LAUNCH** platforms (e.g. SUNSET PLAZA, BEACH LAUNCH) are marked with floating parachute beacons and minimap icons. Step on the pad → `E` or `J` (touch JUMP) launches you upward → while airborne the prompt shows **DEPLOY PARACHUTE** with your altitude and the touch button becomes **CHUTE** → press `J` to open the canopy → steer with WASD / MOVE stick → land safely (no fall damage under canopy). The HUD mobility chip shows AIRBORNE / PARACHUTE + altitude, and the camera rises with you so the character stays on screen. Deployment is only possible while actually airborne — no ground deploy, no stuck-in-air state.

---

## 8. UI / HUD

- **Main menu:** original thief-vs-police emblem + **CRIME CITY / VICE STREETS** branding, tagline, Start Contract, Tutorial / Operatives / How to Play / **Data Lab** / Settings, live 3D coastal showcase with a neon CRIME CITY sign, wallet chips (coins, Vice Gems), backend sync status, theme and sound toggles, plus an **adaptive-difficulty chip** (band, predicted clear chance, guard-vision multiplier, synthetic/real-data badge). The **Mission Board** has 10 district tabs, region header and 10 contract cards per district (mini-map preview, objective, modifiers, guard count, difficulty pips, Ready/Locked/Done, best rating/time).
- **HUD:** contract codename/name + objective, detection chip (UNDETECTED / SUSPICIOUS / SEARCHING / HUNTED / CRUISING), guard tracker with target/dead/alerted pips, coin/gem/time stats, vitality bar, ability chip with cooldown, mobility chip (vehicle km/h + health, or parachute altitude), guide chip (arrow + distance), tutorial card with step dots and SKIP, contextual prompt, minimap + legend, pause button. Touch devices get the MOVE stick + TAKEDOWN / ABILITY / JUMP / INTERACT buttons, and dedicated driving pedals while in a vehicle.
- **Contextual prompts only for available actions:** `E — STEAL VEHICLE`, `E — ENTER GARAGE`, `E — ENTER SAFE HOUSE`, `E — SKY LAUNCH`, `E — EXIT AREA`, `E — ENTER MISSION`, `F — EXIT VEHICLE`, `J — DEPLOY PARACHUTE`, Space/click Takedown/Strike. On touch devices the key chips become the actual button names (STEAL / EXIT / ENTER / LAUNCH / TAKEDOWN / CHUTE…).
- **Light & Dark themes** restyle every screen, chip, modal and HUD token; the choice persists and is applied pre-paint on reload.
- **Responsive:** verified at 360×640, 390×844, 768×1024, 1024×768 and 1920×1080 — no horizontal overflow; guide/minimap/tutorial/tracker reflow into dedicated compact layouts on phones; driving pedals replace the stick while driving.

Current screenshots: [`docs/screenshots-crime-city/`](docs/screenshots-crime-city) — main menu, tutorial steps, visible guards (per class + day/night), city exit & exploration, car-steal prompt, driving HUD, parachute launch & air, minimap legend, light/dark gameplay, mobile gameplay/driving/parachute, plus per-viewport menu/gameplay/driving captures (`resp-*`).

---

## 9. Stealth & combat mechanics

- **Movement & collision:** circle-vs-AABB resolution with wall sliding; walls and crates block movement, movement rays and vision.
- **Line of sight:** 2D segment-vs-AABB raycasts against every wall/crate collider. Detection requires the player inside the FOV cone, within vision range, unobstructed, not hidden and not veiled.
- **Takedown vs. combat:** unaware guards can be silently executed within 2.45 units with clear LOS. Aware guards must be struck (Space/click) — scaled damage, stagger, hit reactions, knockback. Bosses resist the first stealth takedown (−50% max HP, alarm) and **enrage** at ≤50% HP.
- **Reinforcements & coordination:** alarms alert neighbours (`hearAlert`, 7.5 m); tier 4+ contracts spawn up to 3 reinforcements that hunt with A* and are excluded from objective counts. Aware guards use cover, flank, and at most two attack simultaneously.
- **Hiding:** shadow pools (`H`) conceal you with a purple ring + HUD chip; leaving breaks concealment.
- **Health & damage:** telegraphed attacks, short invulnerability after a hit, per-operative HP. Parachute landings are safe. Game Over shows the exact failure cause, killer, eliminations and survival time.
- **Pickups:** auto-collect within 1.15 units with particles, sound and toasts.
- **Extraction:** locked until the objective is met, with objective-specific hints (`TARGETS 1 LEFT`, `INTEL 1/2`, `HOLD 0:12`…).
- **Rating:** `score = 100 − 8·alerts − min(42, max(0, time − par)·0.55)`; `S ≥ 88`, `A ≥ 68`, else `B`.

---

## 10. Visuals & audio

- **Rendering:** Three.js `0.187` WebGL, ACES filmic tone mapping, PCF shadows, sRGB output; aspect-aware top-down gameplay camera with driving look-ahead and altitude follow; cinematic menu showcase.
- **Models & animation (`models.js`):** stylized cartoon humans from layered procedural geometry — expressive heads (eyes/brows/mouths), hair/hats/headsets, torsos, jackets, arms with hands, legs with shoes; distinct outfits per operative and per guard class; idle breathing/look-around, walk/run cycles, takedown, strike, stagger, alert point, attack wind-up/swing, parachute/air poses.
- **Effects:** takedown bursts, dash trails, pickups, hide rings, alert pulses, hit sparks, boss enrage ring, launch/parachute rings, vehicle dust/skid, extraction ring, screen shake, flashes.
- **Audio (all original, synthesized with Web Audio at runtime):** ambient synth loop, UI sounds, footsteps, suspicious sting, alert siren, boss enrage sting, takedown/strike impacts, vehicle enter/exit + engine, parachute/launch cues, coin/gem chimes, ability, hurt, exit lock/open, victory and game-over stings. Master/music/SFX volumes and toggles are wired to settings; audio unlocks on first user gesture.

---

## 11. Persistence & backend API

Progress is saved **locally** (`localStorage`: `shadowHunter.playerKey.v1`, `shadowHunter.profile.v1` — key names kept for save compatibility) and **server-side** via FastAPI + SQLite in `backend/`. Offline, the game falls back to a local mirror of the same rules and shows an offline sync chip; online it re-syncs.

- Profile key: generated `hunter-<hex>` per browser, or `?player=<key>` in the URL.
- API origin: `VITE_API_BASE_URL` at build time (production default in `.env.production`); local dev falls back to `http://127.0.0.1:8000`. See §16.
- Saved data: unlocked characters, selected character, coins/gems, totals, per-level completion/best time/rating/takedowns, settings (including `theme` and `tutorialCompleted`), run log with per-run telemetry.

| Method & path | Purpose |
| --- | --- |
| `GET /` | Service info (`Crime City: Vice Streets`) |
| `GET /api/health` | Health check (`status`, `service`, `database`, `server_events`, `recorded_runs`, `ml_model_loaded`, `version`) |
| `GET /api/hunter/profile/{player_key}` | Fetch (or create default) profile |
| `PUT /api/hunter/profile/{player_key}` | Update `selected_character`, `unlock_character`, `settings` |
| `POST /api/hunter/run` | Submit a run result; validates unlocks, banks rewards + sequential unlocks, stores telemetry, and returns the next-mission `adaptive` recommendation |
| `GET /api/ml/model` | Model metadata, held-out metrics, dataset origin and registry entry |
| `POST /api/ml/predict` | Predict from raw pre-run features, or recommend for a player + mission |
| `GET /api/ml/recommend/{player_key}` | Recommendation for a player/mission from stored history (and log the prediction) |
| `GET /api/analytics/{summary,dataset,missions,trends,difficulty,survival,abilities,retention,segments}` | Real-data analytics for the in-game Data Lab |
| `GET /api/analytics/export.csv` | Pseudonymised CSV export of stored runs |

SQLite schema is **additive**: `init_db()` creates `hunter_profiles`, `hunter_levels`, `hunter_runs`, `ml_predictions` and `ml_models` with `CREATE TABLE IF NOT EXISTS`, and adds new telemetry columns through `PRAGMA table_info` + `ALTER TABLE` only when missing. Existing profiles, rows and legacy tables are never dropped or rewritten.

### 11.1 Telemetry, AI/ML & Data Science

The gameplay client measures, per run: completion/failure, survival time, guard encounters, takedown attempts/hits (strike accuracy), ability uses, damage taken, deaths, alerts, objective type, timed-mission flag, applied difficulty + multiplier, adaptive flag, failure cause and client version. Values are validated and clamped server-side.

- **Model:** binary classification of mission completion from **pre-run features only** (progression, mission tier/timed flag, objective and character one-hots, rolling aggregates of that player's earlier runs). `RandomForest`/`LogisticRegression`/`GradientBoosting` are compared with 5-fold CV; the best by CV F1 is evaluated on a held-out 20% split (accuracy, precision, recall, F1, ROC AUC, confusion matrix, feature importance) and serialized with Joblib.
- **Adaptive difficulty:** predicted success probability maps to `easy < 0.42`, `standard 0.42–0.72`, `hard ≥ 0.72`, applied as a bounded multiplier (`0.88 / 1.0 / 1.08`) to each level's own guard-vision scale **before** the run. It is advisory and never changes combat decisions mid-run. The menu shows an adaptive chip that labels synthetic vs real-data models.
- **Data Lab:** an in-game dashboard with mission KPIs, activity trends, per-mission performance, applied vs recommended difficulty, survival buckets, ability usage, KMeans player segments, retention (only with enough history), the model card (metrics/confusion matrix/CV/importance) and a data-quality panel. Every section renders an explicit empty state when the database lacks the required rows; nothing is fabricated.
- **Synthetic vs real:** the committed artifact is trained on code-generated demo data (`dataset_origin = synthetic_generated`, `dataset_is_synthetic = true`, badge in UI). Training on real stored runs requires a minimum row count and writes a separate artifact; it is never silently substituted.

Commands:

```bash
cd backend
.venv\Scripts\python.exe ml/train_model.py --rows 1600 --seed 42   # synthetic demo artifact
.venv\Scripts\python.exe ml/train_model.py --from-db --min-rows 200  # real stored runs only
```

---

## 12. Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | Vanilla ES modules, Vite `^8.4.2`, Three.js `^0.187.0` (no UI framework) |
| Styling | Hand-written responsive CSS (`frontend/src/style.css`, charts as inline SVG/CSS) |
| Backend | Python, FastAPI `0.168.0`, Uvicorn `0.56.0`, SQLite (stdlib `sqlite3`) |
| AI/ML + data science | Scikit-learn `1.6.1`, pandas `3.1.2`, NumPy `2.2.6`, Joblib `1.6.0` |
| Frontend tests | Node.js built-in test runner (`node --test`), Node v24.21.0 |
| Backend tests | Python `unittest` via `pytest` (real Uvicorn server on a free port + temporary SQLite DB) |

**Dependencies:** frontend runtime dependency is `three` (dev: `vite`); the backend uses FastAPI/Uvicorn plus the scientific stack above for training, inference and analytics. No external services, paid APIs, hosted model providers or API keys are used (₹0 / free-only). Training runs offline and is reproducible from a fixed seed.

---

## 13. Folder structure

```
SuperheroArena/                      # internal folder name kept for compatibility
├─ README.md
├─ start.bat                         # one-click: backend :8000 + frontend :5173 + browser
├─ docs/
│  ├─ screenshots-crime-city/        # current Crime City QA screenshots (PNG)
│  ├─ screenshots-vice/              # earlier visual-overhaul QA screenshots
│  ├─ screenshots/                   # earlier Shadow Hunter QA screenshots
│  ├─ RESUME_AI_ML.md                # AI/ML resume description
│  └─ RESUME_DATA_SCIENCE.md         # data science resume description
├─ AI_ML_DOCUMENTATION.md            # model, features, training, inference, integration
├─ DATA_SCIENCE_DOCUMENTATION.md     # telemetry, cleaning, analytics, segmentation
├─ MODEL_CARD.md                     # intended use, data, metrics, limits, ethics
├─ DATA_DICTIONARY.md                # every stored field, type, source, meaning
├─ ARCHITECTURE.md                   # system/data-flow and persistence design
├─ tools/
│  └─ make_brand_icons.py            # regenerates PWA icons in frontend/public
├─ backend/
│  ├─ requirements.txt               # fastapi, uvicorn, numpy, pandas, scikit-learn, joblib
│  ├─ data/                          # arena.db (SQLite; additive at runtime)
│  ├─ tests/
│  │  ├─ test_backend.py             # 29 active integration tests (temp DB, real server)
│  │  └─ test_act4.py                # retired placeholder (1 test)
│  ├─ app/
│  │  ├─ main.py                     # FastAPI app: profiles, runs, analytics, ML endpoints
│  │  ├─ db.py                       # additive schema + telemetry/profile/analytics queries
│  │  ├─ analytics.py                # real-data pandas analytics, cleaning, CSV export
│  │  ├─ rooms.py                    # legacy room helpers (unused)
│  │  └─ ml/
│  │     ├─ features.py              # shared pre-run feature schema + bands
│  │     ├─ dataset.py               # synthetic demo generator + real-run dataset builder
│  │     ├─ trainer.py               # model comparison, CV, evaluation, serialization
│  │     ├─ inference.py             # cached model load, prediction, fallback, model info
│  │     └─ segmentation.py          # KMeans over real aggregates
│  └─ ml/
│     ├─ train_model.py              # reproducible training CLI (synthetic or --from-db)
│     ├─ generate_data.py            # regenerate the labelled synthetic CSV
│     └─ artifacts/                  # joblib model + metadata + metrics + training CSV
└─ frontend/
   ├─ index.html                     # title "Crime City: Vice Streets", favicon/manifest links
   ├─ vite.config.js, package.json
   ├─ public/                        # icon-1024/512/192.png, apple-touch-icon.png,
   │                                 # favicon.ico / favicon.svg / favicon-32/48.png, manifest.webmanifest
   ├─ tests/
   │  ├─ game-logic.test.mjs         # 19 gameplay/level/pathfinding tests
   │  └─ analytics.test.mjs          # 14 analytics/Data Lab/adaptive tests
   └─ src/
      ├─ main.js                     # bootstraps Game on #app ([CrimeCity] console prefix)
      ├─ config.js                   # characters, 7 guard classes, rewards, themes, settings, keys
      ├─ levels.js                   # reusable 100-mission system (districts, configs, seeded generator)
      ├─ geometry.js                 # circle/AABB, segment-AABB, LOS, raycast, angle helpers
      ├─ pathfinding.js              # tile-grid A* + string-pull smoothing
      ├─ models.js                   # procedural cartoon humans (operatives + 7 guard classes), animation rigs
      ├─ portraits.js                # original SVG portraits, map previews, UI icons
      ├─ Arena.js                    # arena/scene, lights, vision cones, exit visuals, city gate carving
      ├─ City.js                     # open-world Vice Streets: roads, beach, harbour, buildings,
      │                              # neon CRIME CITY signs, palms, launch pads, landmarks, showcase
      ├─ Markers.js                  # WorldBeacon floating markers (car/parachute/exit/target/…)
      ├─ Vehicles.js                 # 4 drivable vehicles, arcade physics, collisions, enter/exit
      ├─ Assassin.js                 # player controller, jump/launch/parachute, driving hand-off, abilities
      ├─ Guard.js                    # guard FSM, A* movement, combat/boss/reinforcements
      ├─ Effects.js                  # particles, rings, slashes, shake
      ├─ Audio.js                    # WebAudio synthesized music + SFX
      ├─ Input.js                    # keyboard/mouse + touch stick/buttons + driving pedals
      ├─ Persistence.js              # backend API client (runs, adaptive, analytics) + local fallback
      ├─ analytics.js                # pure formatting/trend/adaptive helpers (unit-tested)
      ├─ DataLab.js                  # Data Lab + adaptive-chip HTML builders (unit-tested)
      ├─ UI.js                       # menu, HUD, minimap + legend, tutorial card, roster, settings, overlays
      ├─ Game.js                     # game loop, camera, tutorial, guide/beacons, prompts, scoring, telemetry
      ├─ style.css                   # light/dark tokens + responsive styling + Data Lab
      └─ core/, ui/, net/            # legacy SuperheroArena modules, not imported or bundled
```

> Legacy leftovers (`frontend/src/core|ui|net`, `backend/app/rooms.py`, `backend/tests/test_act4.py`) are kept on disk but are not imported by the active game. The previously dormant `backend/app/analytics.py` and `backend/app/ml/` now power the live analytics/ML endpoints.

### Brand icon files

Original generated icon (cartoon thief + police officer chase, sunset neon coast): source render in `vibe_images/`, shipped sizes in `frontend/public/` — `icon-1024.png`, `icon-512.png`, `icon-192.png`, `apple-touch-icon.png`, `favicon-32.png`, `favicon-48.png`, `favicon.ico`, `favicon.svg`, `manifest.webmanifest`. `index.html` links them and sets the tab title **Crime City: Vice Streets**.

---

## 14. Install & run

**Prerequisites:** Node.js 18+ (tested v24.22.1) and Python 3.11+ (tested 3.13). Everything runs locally; no network access or paid services required.

### One-click (Windows)

Double-click `start.bat` — starts the backend (`:8000`), the Vite frontend (`:5173`) and opens the browser.

### Manual setup

```bash
# 1. Backend
cd backend
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt     # Windows
.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000

# 2. Frontend (new terminal)
cd frontend
npm install
npm run dev
# open http://127.0.0.1:5173
```

The game still works offline against `localStorage` if the backend is not running.

### Useful URLs

- Game: `http://localhost:5173` (add `?player=my-name` for a specific profile key)
- Backend health: `http://127.0.0.1:8000/api/health`
- API docs: `http://127.0.0.1:8000/docs`

### Tests & production build

```bash
cd frontend
npm test            # node --test tests/*.test.mjs   → 33 tests
npm run build       # Vite production build → frontend/dist

cd ../backend
.venv\Scripts\python.exe -m pytest -q               # 29 integration tests (temp DB, real server)
```

Model workflow (reproducible, offline):

```bash
cd backend
.venv\Scripts\python.exe ml/train_model.py --rows 1600 --seed 42
# optional: register the freshly trained artifact in the local SQLite registry
.venv\Scripts\python.exe ml/train_model.py --rows 1600 --seed 42 --register
```

---

## 15. Test results (actual runs, 2026-12-16)

| Check | Command | Result |
| --- | --- | --- |
| Frontend unit/logic tests | `cd frontend && npm test` | **33 passed, 0 failed** — gameplay/level/pathfinding suite (19) plus analytics/Data Lab/adaptive helpers (14: formatting, trend geometry, band mapping, bounded vision multiplier, markup escaping, empty states, synthetic-model labelling). |
| Production build | `cd frontend && npm run build` | **Success** (`dist/assets/index-*.js` ≈ 938 kB, gzip ≈ 252 kB; CSS ≈ 64 kB). Only advisory: JS chunk > 500 kB (Three.js). `VITE_API_BASE_URL` is baked into the bundle. |
| Backend tests | `cd backend && .venv\Scripts\python.exe -m pytest -q` | **29 passed, 0 failed** — profiles/unlocks/settings/legacy-table preservation/CORS plus telemetry persistence & clamping, adaptive recommendation in the run response, ML model metadata, prediction clamping, prediction logging, model registry, analytics empty states, populated analytics, segmentation guards, retention thresholds, pseudonymised CSV export and tutorial exclusion. |
| Model training (synthetic demo) | `cd backend && .venv\Scripts\python.exe ml/train_model.py --rows 1600 --seed 42` | **Reproducible artifact** — selected `random_forest`; held-out test accuracy **0.6594**, precision **0.5766**, recall **0.5079**, F1 **0.5401**, ROC AUC **0.7107**. CV means: LR `.6984/.5779/.7577`, RF `.6945/.6161/.7471`, GB `.7047/.5878/.7334` (accuracy/F1/AUC). Metrics describe synthetic demonstration data only. |

### 15.1 Live browser QA (headless Chrome + CDP, real WebGL via SwiftShader)

Screenshots in [`docs/screenshots-crime-city/`](docs/screenshots-crime-city). Console/exception log: **0 errors** in the final runs.

- **Branding:** tab title `Crime City: Vice Streets` (menu / tutorial / contract / completion variants), custom favicon + manifest linked, original emblem in topbar and hero, neon showcase sign reads CRIME CITY / VICE STREETS, backend `/api/health` service name updated.
- **Desktop tutorial (fresh profile, 1440×900):** auto-start → step 1 move → step 2 takedown prompt + guard eliminated → step 3 guide arrow + gate exit → step 4 steal Palm Runner + drive (speed ≈ 20.5) → step 5 launch pad → airborne (alt ≈ 9–10 m, DEPLOY PARACHUTE prompt) → chute open → safe landing → completion overlay, `tutorialCompleted` saved, `unlocked_levels = [1]`.
- **Visible guards:** all 7 classes verified at runtime with visible rigs — L63 sunset (Elite, Fast Scout, Tactical, Boss Guard, Police, Sniper), L6 day (3 Police Guards), L94 night fortress (13 guards incl. Boss Guard + Heavy Guards). Per-class screenshots in `guards/`.
- **City navigation:** gate exit prompt `E — EXIT AREA`, outside guide with distance, re-enter prompt `E — ENTER MISSION` at the gate, landmark prompts (safe house HEAL, garage GARAGE, pad LAUNCH), minimap legend (11 rows), Light/Dark gameplay toggle.
- **Mobile/touch (390×844, device emulation):** MOVE stick actually moves the player; touch TAKEDOWN eliminates the guard; touch INTERACT steals the Palm Runner; GAS holds accelerate (speed ≈ 22, `.pressed` state), ◀ steers, EXIT leaves the vehicle; JUMP launches, button becomes CHUTE, parachute deploys and lands; completion overlay; SKIP TUTORIAL saves completion and starts Mission 1; Replay from the completion screen and from Settings both restart the tutorial. Touch prompts/tutorial text use button names (STEAL / EXIT / CHUTE / TAKEDOWN).
- **Responsive:** menu + gameplay + driving HUD checked at 360×640, 390×844, 768×1024, 1024×768, 1920×1080 — `scrollWidth === innerWidth` (no horizontal overflow), no clipped controls; phone layouts reflow guide/minimap/tutorial/tracker; driving pedals replace the stick on touch.

**Honest caveats:** headless SwiftShader renders at a low frame rate, so gameplay was advanced with manual simulation steps (`_updatePlaying(1/60, …)`) plus real key/touch events rather than wall-clock playback; a GPU browser at normal frame rates was not screenshot-tested here. Mobile was verified with Chrome device emulation, not a physical phone. Full 100-contract regression was via unit tests + sampled live missions, not all 100 played in the browser. City traffic is decorative (NPC cars are not stealable); parked player vehicles are all drivable.

---

## 16. Production deployment

| Piece | URL |
| --- | --- |
| Frontend (Cloudflare Pages) | https://crimecityvisestreets.pages.dev |
| Backend (Render) | https://crime-city-vice-backend.onrender.com |
| API docs | https://crime-city-vice-backend.onrender.com/docs |

### Redeploying this update (required for the live site to show AI/ML)

The committed code is complete, but the public URLs still serve the previous bundle/API until both halves are redeployed:

1. **Backend (Render):** push/merge the changes, then trigger a redeploy. `backend/requirements.txt` now lists `numpy`, `pandas`, `scikit-learn` and `joblib`, so Render must rebuild the environment (it reinstalls on deploy). Confirm after deploy: `GET /api/health` returns `"version": "1.1.0"` with `recorded_runs` and `ml_model_loaded: true`, and `GET /api/ml/model` returns `"available": true`.
2. **Frontend (Cloudflare Pages):** trigger a new build of the `frontend` root (`npm run build`). The new bundle includes the Data Lab screen, adaptive chip and telemetry. Hard-refresh the site to drop the cached old bundle.
3. **Verify in the browser:** main menu shows the adaptive chip; the Data Lab opens and renders empty states on a fresh database; completing one mission stores a run and the next menu recommendation updates; no console errors.
4. **Model artifact:** `backend/ml/artifacts/mission_success_model.joblib` (+ `model_metadata.json`, `evaluation_metrics.json`, `training_data.csv`) must be part of the deployed backend tree. It is loaded read-only; no training happens on the server.

### Frontend configuration

The backend origin is a **build-time Vite variable** — public, never a secret:

```ini
# frontend/.env.production (committed; safe because it is a public URL)
VITE_API_BASE_URL=https://crime-city-vice-backend.onrender.com
```

- `frontend/src/config.js` exports `API_BASE` from `VITE_API_BASE_URL` and `WS_URL` derived from the same host (`https://` → `wss://`, path `/ws`).
- `Persistence.js` (all profile/run API calls) uses `API_BASE`; no runtime host/port guessing.
- Without an env value, development falls back to `http://<current-host>:8000` (loopback and private LAN only). A public-host build with no env value sends same-origin requests and degrades to the offline local save instead of inventing a backend.
- Cloudflare Pages build settings: root `frontend`, command `npm run build`, output `dist`. Either keep the committed `.env.production` or set `VITE_API_BASE_URL` in *Settings → Environment variables*. **Env values are baked in at build time, so re-deploy after changing them.**

### Backend configuration

- Start command (Render): `uvicorn app.main:app --host 0.0.0.0 --port $PORT` with root directory `backend/`.
- **Python runtime is pinned to `3.13.15`** by `backend/.python-version` (mirrored at the repo root). This is deliberate: `pandas==3.1.2` declares `numpy>=2.3.3` **only on Python ≥ 3.14**, which conflicts with the intentionally pinned `numpy==2.2.6`. On Python < 3.14, pandas only requires `numpy>=2.0.2`, so the existing pins resolve cleanly (verified with a fresh 3.13.15 virtualenv). Render resolves the version file relative to the service **Root Directory**, so keep it set to `backend`. As a guaranteed override, also set the `PYTHON_VERSION=3.13.15` environment variable in the Render dashboard. Do **not** raise NumPy to 2.3.3 to satisfy Python 3.14 — that diverges from the verified local environment.
- CORS is an explicit allowlist in `backend/app/main.py`: `https://crimecityvisestreets.pages.dev`, the local dev ports (`5173`, `4173`, `8000` on `localhost`/`127.0.0.1`) plus a regex for loopback and private LAN origins. Add extra origins with `CORS_ALLOW_ORIGINS=https://a.example,https://b.example` (comma-separated; defaults are preserved). `allow_credentials=False` because the game uses no cookies or auth headers.
- No secrets or credentials are required by the deployed backend.

### SQLite persistence on Render Free — limitation

- On startup `db.init_db()` creates `server_events`, `hunter_profiles`, `hunter_levels`, `hunter_runs`, `ml_predictions` and `ml_models` with `CREATE TABLE IF NOT EXISTS`, and adds missing telemetry columns with `ALTER TABLE` (existing data preserved). The database file is `backend/data/arena.db` unless `SHADOW_HUNTER_DB` points somewhere else.
- Render **Free** web services have an **ephemeral filesystem**. Every deploy, manual restart, or spin-down → spin-up starts a fresh container, so the SQLite file is recreated **empty**. There is no horizontal sharing and no backup on the free plan.
- Practical effect: cloud profiles, coins, unlocks, run history **and Data Lab analytics** reset on each deploy/restart. The browser still keeps the `localStorage` mirror; the next successful load keeps the higher coin/gem counts from local vs server, but server-side level completion and run history can be behind the browser. Nothing is migrated or deleted implicitly by the app.
- The **model artifact is not stored in SQLite**; it ships in the repo at `backend/ml/artifacts/` and is loaded read-only at runtime, so inference and the model card keep working after a Render restart even if the registry table is empty.
- Durable options (choose one, outside this code change):
  1. **Paid persistent disk** mounted at e.g. `/var/data` with `SHADOW_HUNTER_DB=/var/data/arena.db`. A disk path inside the repo or container root does **not** persist.
  2. **Managed Postgres** (requires a small db-layer port; the schema and queries are isolated in `backend/app/db.py`).
- Backups / exports:
  - Browser-friendly: `GET /api/analytics/export.csv` returns a pseudonymised CSV of stored runs (safe to share, player keys hashed).
  - SQLite snapshot (PowerShell, app stopped or DB copied with `.backup` to avoid a torn file):
    ```powershell
    cd backend
    .venv\Scripts\python.exe -c "import sqlite3; src=sqlite3.connect('data/arena.db'); dst=sqlite3.connect('data/arena-backup.db'); src.backup(dst); dst.close(); src.close()"
    ```
  - Restore by stopping the backend, replacing `arena.db` with the backup, and restarting. `init_db()` re-applies only missing columns/tables, so restores of older backups remain valid.
- Retraining on real data: once a durable database holds enough runs (`--min-rows`, default 200), run `ml/train_model.py --from-db --register` **inside the environment that owns that database** and redeploy the resulting artifacts. It is never run automatically at request time.

### WebSocket / multiplayer status

`frontend/src/net/Network.js` already points at `WS_URL` (`wss://crime-city-vice-backend.onrender.com/ws`) and guards against a missing URL, but the deployed backend exposes **no WebSocket route** (`/ws` answers HTTP 403) and the active game never opens a socket. `src/core/`, `src/ui/` and `src/net/` remain legacy, unreferenced modules (the production bundle confirms this). Multiplayer/rooms are therefore **not** part of this deployment. Analytics and ML **are** deployed, but over ordinary REST endpoints (`/api/analytics/*`, `/api/ml/*`) — they do not depend on WebSockets.

---

## 17. Known limitations

- **Committed model metrics are synthetic.** The shipped artifact is trained on a clearly labelled code-generated demonstration dataset; its 0.66 test accuracy describes that dataset, **not** real players. Real-data training and player segmentation only produce output once enough genuine runs exist, and the UI states this.
- **Adaptive difficulty is advisory and deliberately small** (±12% / +8% guard vision, bounded, applied before a run only when the recommendation matches the selected mission). It is not reinforcement learning and does not alter combat AI mid-run.
- **Analytics need stored history.** Retention requires ≥2 players across ≥2 UTC days; segmentation requires ≥2 distinct player profiles; most Data Lab sections show explicit empty states otherwise. On Render Free the database is ephemeral, so analytics reset on restart (see §16).
- **Legacy files remain on disk** (`frontend/src/core|ui|net`, `backend/app/rooms.py`, `backend/tests/test_act4.py`) — not bundled or imported; optional cleanup.
- **Auth:** player keys are local profile identifiers, not authentication.
- **Audio:** browsers block Web Audio until the first user gesture; all audio is synthesized.
- **Bundle size advisory:** the Three.js bundle exceeds Vite's 500 kB chunk warning; no code splitting applied.
- **Verification environment:** headless software WebGL + device emulation (see caveats above); physical-phone and GPU performance profiling not performed here.
- **Debug hooks:** `window.game` exposes QA helpers (`debugTeleport`, `debugSnapshot`, `_updatePlaying`) used for automated verification; harmless for normal play.

---

## 18. Originality & asset credits

- Game name, logo, UI copy, operative and guard designs, level layouts, decorations, icons, PWA icons and sounds are original to this project (procedural Three.js geometry, CSS, generated icon art and Web Audio synthesis).
- No copyrighted characters, maps, art, audio or other third-party game assets are included.
- Only open-source dependencies: Three.js (MIT) and Vite (MIT) on the frontend; FastAPI, Uvicorn, Scikit-learn (BSD-3), pandas (BSD-3), NumPy (BSD-3) and Joblib (BSD-3) on the backend.