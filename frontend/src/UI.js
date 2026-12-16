// DOM user interface for Crime City: Vice Streets — main menu, contract
// board, operative roster, settings (incl. Light/Dark + tutorial), field
// manual, in-game HUD with minimap, guide arrow, tutorial card, vehicle /
// altitude readouts and overlays.

import { CHARACTERS, CHARACTERS_BY_ID, GAME, LEVEL_THEME_CSS, DEFAULT_SETTINGS, API_BASE } from './config.js';
import { MISSION_CONFIGS, REGIONS, getLevel, getLevelConfig } from './levels.js';
import {
  assassinPortraitSVG,
  mapPreviewSVG,
  iconSVG,
  difficultyPips,
} from './portraits.js';
import { adaptiveChipHtml, dataLabHtml, dataLabStatusHtml } from './DataLab.js';

function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

function formatTimePrecise(seconds) {
  const s = Math.max(0, Number(seconds) || 0);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r.toFixed(1).padStart(4, '0')}`;
}

export class UI {
  constructor(root, handlers = {}) {
    this.root = root;
    this.handlers = handlers;
    this.cache = {};
    this.menuState = { selectedLevelId: 1, profile: null };
    this.sliderTimers = new Map();
    this.screen = 'none';
    this.overlay = null;
    this.panelReturn = 'menu';
    this._theme = 'dark';
    this._build();
    this._bind();
  }

  _sound(name) {
    this.handlers.sound?.(name);
  }

  _build() {
    const charCardsHelp = CHARACTERS.map(
      (c) => `<div class="help-char"><b>${c.name}</b><span>${c.ability.name} — ${c.ability.description}</span></div>`,
    ).join('');

    this.root.innerHTML = `
      <section id="screen-menu" class="screen screen-menu hidden" aria-label="Main menu">
        <div class="menu-shade"></div>
        <header class="menu-topbar">
          <div class="brand-mini">
            <span class="brand-emblem"><img src="/icon-192.png" alt="Crime City: Vice Streets" /></span>
            <div class="brand-text"><b>CRIME <span>CITY</span></b><small>VICE STREETS</small></div>
          </div>
          <div class="topbar-right">
            <div class="wallet">
              <span class="wallet-chip coin" title="Gold Coins">${iconSVG('coin')}<b data-wallet-coins>0</b></span>
              <span class="wallet-chip gem" title="Vice Gems">${iconSVG('gem')}<b data-wallet-gems>0</b></span>
            </div>
            <span class="sync-chip offline" id="sync-chip" title="Backend sync status"><i></i><span id="sync-label">LOCAL</span></span>
            <button class="icon-btn theme-toggle" id="btn-theme-toggle" aria-label="Switch light or dark mode" title="Switch theme">${iconSVG('moon')}</button>
            <button class="icon-btn" id="btn-sound-toggle" aria-label="Toggle sound" title="Sound on/off">${iconSVG('sound')}</button>
          </div>
        </header>

        <div class="menu-layout">
          <div class="menu-left glass-panel">
            <div class="hero-emblem"><img src="/icon-512.png" alt="Crime City: Vice Streets emblem" /></div>
            <div class="hero-eyebrow">OPEN-WORLD CARTOON CRIME ACTION</div>
            <h1 class="hero-title">CRIME <span>CITY</span></h1>
            <div class="hero-subtitle">VICE STREETS</div>
            <p class="hero-tagline">${GAME.tagline}</p>
            <button id="btn-play" class="btn btn-primary btn-play">
              ${iconSVG('play')}<span class="btn-play-text"><b id="play-btn-title">START CONTRACT</b><small id="play-contract-label">Contract 001 · Silent Induction</small></span>
            </button>
            <div class="assigned-chip" id="assigned-chip"></div>
            <div class="adaptive-chip offline" id="adaptive-chip"></div>
            <div class="menu-actions">
              <button class="btn btn-ghost" id="btn-tutorial">${iconSVG('target')}<span>Tutorial</span></button>
              <button class="btn btn-ghost" id="btn-characters">${iconSVG('enemy')}<span>Operatives</span></button>
              <button class="btn btn-ghost" id="btn-help">${iconSVG('keyboard')}<span>How to Play</span></button>
              <button class="btn btn-ghost" id="btn-datalab">${iconSVG('chart')}<span>Data Lab</span></button>
              <button class="btn btn-ghost" id="btn-settings">${iconSVG('gear')}<span>Settings</span></button>
            </div>
            <div class="hero-footer">
              <span>${iconSVG('spark')} Original coastal city · 100 contracts · 10 districts · drivable streets · sky launch</span>
            </div>
          </div>

          <div class="menu-center" aria-hidden="true">
            <div class="showcase-caption">
              <span class="live-dot"></span> LIVE SHOWCASE
              <small id="showcase-label">Kestrel · The Quiet Blade</small>
            </div>
          </div>

          <div class="menu-right glass-panel">
            <div class="panel-head">
              <div>
                <span class="eyebrow">MISSION BOARD</span>
                <h2>Choose Contract</h2>
              </div>
              <div class="contract-count"><b id="completed-count">0</b><span>/100</span></div>
            </div>
            <div class="region-head">
              <div class="region-title">
                <span class="eyebrow" id="region-eyebrow">REGION 1 · EASY</span>
                <b id="region-name">Training District</b>
              </div>
              <div class="region-count"><b id="region-completed">0</b><span>/10</span></div>
            </div>
            <div class="region-tabs" id="region-tabs" role="tablist" aria-label="City districts"></div>
            <div id="level-list" class="level-list"></div>
            <div class="board-hint" id="board-hint">${iconSVG('eye')} Select a contract to preview it on the board, then hit Start.</div>
          </div>
        </div>
      </section>

      <section id="screen-characters" class="screen modal-screen hidden" aria-label="Operative roster">
        <div class="modal-panel glass-panel wide">
          <div class="modal-head">
            <button class="icon-btn" id="btn-characters-back" aria-label="Back">${iconSVG('back')}</button>
            <div class="modal-title"><span class="eyebrow">ROSTER</span><h2>Operatives</h2></div>
            <div class="wallet">
              <span class="wallet-chip coin">${iconSVG('coin')}<b data-wallet-coins>0</b></span>
              <span class="wallet-chip gem">${iconSVG('gem')}<b data-wallet-gems>0</b></span>
            </div>
          </div>
          <p class="modal-lead">Every operative swaps your 3D cartoon hero, movement stats and signature ability. Unlock new characters with coins earned from completed contracts.</p>
          <div id="char-grid" class="char-grid"></div>
        </div>
      </section>

      <section id="screen-settings" class="screen modal-screen hidden" aria-label="Settings">
        <div class="modal-panel glass-panel settings-panel">
          <div class="modal-head">
            <button class="icon-btn" id="btn-settings-back" aria-label="Back">${iconSVG('back')}</button>
            <div class="modal-title"><span class="eyebrow">CONFIGURATION</span><h2>Settings</h2></div>
          </div>
          <div class="settings-grid">
            <div class="setting-group">
              <h3>${iconSVG('palette')} Appearance</h3>
              <div class="setting-block">
                <span><b>Theme</b><small>Sunset light mode or neon night mode — saved automatically</small></span>
                <div class="theme-choice" role="group" aria-label="Colour theme">
                  <button type="button" class="theme-opt" data-theme-choice="light">${iconSVG('sun')}<span>Light</span></button>
                  <button type="button" class="theme-opt" data-theme-choice="dark">${iconSVG('moon')}<span>Dark</span></button>
                </div>
              </div>
              <h3>${iconSVG('sound')} Audio</h3>
              <label class="setting-row">
                <span><b>Sound</b><small>Master switch for all audio</small></span>
                <span class="switch"><input type="checkbox" data-setting="soundEnabled"><span class="switch-track"></span></span>
              </label>
              <label class="setting-row">
                <span><b>Music</b><small>Ambient sunset synth loop</small></span>
                <span class="switch"><input type="checkbox" data-setting="musicEnabled"><span class="switch-track"></span></span>
              </label>
              <label class="setting-row">
                <span><b>Sound effects</b><small>Footsteps, engines, alerts, takedowns, rewards</small></span>
                <span class="switch"><input type="checkbox" data-setting="sfxEnabled"><span class="switch-track"></span></span>
              </label>
              <div class="slider-row">
                <label for="set-masterVolume"><span>Master volume</span><output data-out="masterVolume">80%</output></label>
                <input id="set-masterVolume" type="range" min="0" max="100" step="1" data-setting="masterVolume">
              </div>
              <div class="slider-row">
                <label for="set-musicVolume"><span>Music volume</span><output data-out="musicVolume">45%</output></label>
                <input id="set-musicVolume" type="range" min="0" max="100" step="1" data-setting="musicVolume">
              </div>
              <div class="slider-row">
                <label for="set-sfxVolume"><span>SFX volume</span><output data-out="sfxVolume">75%</output></label>
                <input id="set-sfxVolume" type="range" min="0" max="100" step="1" data-setting="sfxVolume">
              </div>
            </div>
            <div class="setting-group">
              <h3>${iconSVG('eye')} Gameplay &amp; Video</h3>
              <label class="setting-row">
                <span><b>Show vision cones</b><small>Display guard sight cones clipped by walls</small></span>
                <span class="switch"><input type="checkbox" data-setting="showVisionCones"><span class="switch-track"></span></span>
              </label>
              <label class="setting-row">
                <span><b>Show enemy markers</b><small>Floating class badges above visible guards only</small></span>
                <span class="switch"><input type="checkbox" data-setting="showEnemyMarkers"><span class="switch-track"></span></span>
              </label>
              <label class="setting-row">
                <span><b>Screen shake</b><small>Camera impact feedback when hit</small></span>
                <span class="switch"><input type="checkbox" data-setting="screenShake"><span class="switch-track"></span></span>
              </label>
              <div class="setting-block">
                <span><b>Playable tutorial</b><small>Replay the guided 5-step crash course any time</small></span>
                <button type="button" class="btn btn-ghost" id="btn-replay-tutorial">${iconSVG('play')}<span>Replay Tutorial</span></button>
              </div>
              <div class="settings-note">
                <b>Controls</b>
                <p>Desktop: WASD / Arrows move or drive, Shift run / turbo, Space or Click takedown or strike, Q operative ability, J jump &amp; parachute, E or F steal / enter / exit area / use sky launch, Esc pause. Mobile: virtual stick, INTERACT, JUMP / PARACHUTE, ABILITY, TAKEDOWN and dedicated driving buttons.</p>
              </div>
              <div class="settings-note">
                <b>Progress &amp; persistence</b>
                <p>Progress, rewards, unlocks, theme, tutorial progress and settings are saved to the Crime City backend when available, with an automatic offline fallback in this browser.</p>
              </div>
            </div>
          </div>
          <div class="settings-foot">Changes apply immediately and are saved automatically.</div>
        </div>
      </section>

      <section id="screen-help" class="screen modal-screen hidden" aria-label="How to play">
        <div class="modal-panel glass-panel wide help-panel">
          <div class="modal-head">
            <button class="icon-btn" id="btn-help-back" aria-label="Back">${iconSVG('back')}</button>
            <div class="modal-title"><span class="eyebrow">FIELD MANUAL</span><h2>How to Play</h2></div>
          </div>
          <div class="help-grid">
            <div class="help-card">
              <h3>${iconSVG('keyboard')} Controls — Desktop</h3>
              <ul class="key-list">
                <li><span class="key">W</span><span class="key">A</span><span class="key">S</span><span class="key">D</span> or <span class="key">Arrows</span><span>Move on foot · accelerate, brake/reverse and steer in vehicles</span></li>
                <li><span class="key">Shift</span><span>Run on foot (guards notice faster) · turbo boost while driving</span></li>
                <li><span class="key">Space</span> or <span class="key">Click</span><span>Takedown unaware guards · strike aware ones</span></li>
                <li><span class="key">Q</span><span>Use your operative's signature ability</span></li>
                <li><span class="key">J</span><span>Jump · deploy the parachute while airborne · steer with WASD</span></li>
                <li><span class="key">E</span> / <span class="key">F</span><span>Steal cars · exit vehicles · exit mission area · sky launch · safe house &amp; garage</span></li>
                <li><span class="key">Esc</span> / <span class="key">P</span><span>Pause · Resume</span></li>
              </ul>
              <h3 class="sub">${iconSVG('touch')} Controls — Mobile</h3>
              <p>Drag the virtual stick to move (push to the edge to run). Use the on-screen buttons for ABILITY, TAKEDOWN, JUMP / PARACHUTE and INTERACT. While driving, dedicated LEFT, GAS, BRAKE, BOOST and EXIT buttons appear.</p>
            </div>
            <div class="help-card">
              <h3>${iconSVG('eye')} Stealth Rules</h3>
              <ul class="rule-list">
                <li><b>Vision cones</b> show real guard sight, clipped by walls and crates. Guards can never see through solid cover.</li>
                <li><b>Dark pools (shadow cover)</b> hide you while you stand inside them — unless a guard walks right next to you.</li>
                <li><b>Line of sight</b> requires distance, facing angle and an unobstructed path. Break line of sight to make pursuers search — they will move to cover and scan from there.</li>
                <li><b>Takedowns</b> silently drop unaware guards. Aware guards (alert or chasing) block executions: your strike instead lands damage and staggers them.</li>
                <li><b>Bosses</b> shrug off the first takedown, hit far harder and <b>enrage</b> at half health — dodge their telegraphed strikes and punish the recovery.</li>
                <li><b>Reinforcements</b> sweep in from across the district after alarms in later regions. They do not count toward your objective, so watch your flank.</li>
                <li><b>Every contract has its own objective</b> — eliminate operatives, hunt marked targets, recover intel caches, hold out until extraction opens, or slip out unseen. Then reach the extraction pad.</li>
                <li>Guards out of sight will <b>seek cover</b> and flank you while their squadmates press the attack. If your vitality reaches 0, the contract fails.</li>
              </ul>
            </div>
            <div class="help-card">
              <h3>${iconSVG('car')} City, Vehicles &amp; Air</h3>
              <ul class="rule-list">
                <li>The open city wraps every mission arena: ring roads, boulevards, neon streets, a beach, a pier and harbour are all walkable and drivable.</li>
                <li><b>Neon GT sports cars, Ocean Cruiser sedans, Dune Voyager SUVs and Palm Runner motorcycles</b> are parked around the city with floating car icons and minimap markers. Walk close and press <b>E — STEAL VEHICLE</b>; <b>W/S</b> throttle and brake/reverse, <b>A/D</b> steer, <b>Shift</b> turbo. Press <b>F — EXIT VEHICLE</b> to hop out safely.</li>
                <li><b>Mission gates</b> are marked <b>EXIT TO VICE STREETS</b>. Follow the large HUD guide arrow and minimap marker, or press <b>E — EXIT AREA</b> at the gate to step into the city. Come back through the same gate with <b>E — ENTER MISSION</b>.</li>
                <li><b>Jump</b> with <b>J</b>. While falling, press <b>J</b> (or PARACHUTE on mobile) to deploy for a slow, steerable descent with <b>WASD</b>. You cannot deploy on the ground, and landing without a chute from high up hurts.</li>
                <li><b>Sky Launch pads</b> (glowing rings + vertical beam + parachute icon) launch you high with <b>E</b>. Wait until airborne, deploy the parachute, steer and land safely.</li>
                <li><b>Solara Safe House</b> heals your operative, and <b>Sunset Garage</b> repairs and tunes the nearest vehicle. Both appear on the minimap and have floating markers.</li>
                <li>Driving across a vision cone gets you spotted fast — park outside patrol routes and continue on foot.</li>
              </ul>
            </div>
            <div class="help-card">
              <h3>${iconSVG('target')} Guard States &amp; Squad Tactics</h3>
              <div class="state-legend">
                <span class="state-chip patrol">PATROL</span><p>Walks the route, pausing to scan. Vision cone is teal.</p>
                <span class="state-chip detect">DETECT</span><p>Spots something and stops to look; a <b>?</b> fills as awareness rises. Amber cone.</p>
                <span class="state-chip alert">ALERT</span><p>Raises the alarm with a <b>!</b> and faces your last seen position. Crimson cone.</p>
                <span class="state-chip chase">CHASE</span><p>Runs along A* paths, telegraphs strikes (two attackers at once; the rest flank around you).</p>
                <span class="state-chip search">SEARCH</span><p>Lost sight — heads for nearby cover, then scans the area for you.</p>
                <span class="state-chip return">RETURN</span><p>Gives up and heads back to its patrol route.</p>
              </div>
            </div>
            <div class="help-card">
              <h3>${iconSVG('trophy')} Rewards &amp; Operatives</h3>
              <ul class="rule-list">
                <li><b>Gold Coins</b> are worth 10 coins each; <b>Vice Gems</b> are worth 25 coins each. Rewards bank only when the contract is completed.</li>
                <li><b>Strikes &amp; takedowns</b> lower the remaining operative count. Hostile classes: <b>Police Guard</b> (balanced), <b>Heavy Guard</b> (armored), <b>Fast Scout</b> (quick, fragile), <b>Tactical Guard</b> (shield), <b>Sniper</b> (long sight), <b>Elite Guard</b> (deadly) and the gold <b>Boss Guard</b>. Badges above visible guards show their class.</li>
                <li><b>Minimap</b> (top-right) tracks you, visible guards, objectives, exits, nearby vehicles, launch pads, safe house, garage and mission compound. Tap <b>LEGEND</b> for the icon key.</li>
                <li><b>Rating:</b> S, A or B based on speed and how many alerts you triggered.</li>
                <li>Each contract unlocks the next one across <b>10 districts (100 contracts)</b>, and your best time/rating is saved. Switch <b>Light</b> or <b>Dark</b> mode any time from the top bar or Settings.</li>
              </ul>
              <div class="help-chars">${charCardsHelp}</div>
            </div>
          </div>
          <div class="help-foot">Tip: hold Shift only when you need it — running multiplies how quickly guards notice you inside their cones.</div>
        </div>
      </section>

      <section id="screen-datalab" class="screen modal-screen hidden" aria-label="Data Lab">
        <div class="modal-panel glass-panel datalab-panel">
          <div class="modal-head">
            <button class="icon-btn" id="btn-datalab-back" aria-label="Back">${iconSVG('back')}</button>
            <div class="modal-title"><span class="eyebrow">TELEMETRY · MACHINE LEARNING · ANALYTICS</span><h2>Data Lab</h2></div>
            <div class="datalab-actions">
              <a class="btn btn-mini" id="datalab-export" href="#" target="_blank" rel="noopener">${iconSVG('arrow')} Export CSV</a>
              <button class="btn btn-mini" id="btn-datalab-refresh">${iconSVG('restart')} Refresh</button>
            </div>
          </div>
          <div class="datalab-status" id="datalab-status">Loading live backend data…</div>
          <div id="datalab-content" class="datalab-content"></div>
        </div>
      </section>

      <div id="hud" class="hud hidden" data-alert="undetected" aria-live="off">
        <div class="hud-vignette" id="hud-vignette"></div>
        <div class="hud-top">
          <div class="hud-left glass-chip">
            <div class="hud-contract">
              <span class="eyebrow" id="hud-codename">CONTRACT 01</span>
              <b id="hud-level-name">Training Facility</b>
            </div>
            <div class="hud-objective"><span class="obj-dot"></span><span id="hud-objective-text">Eliminate 3 operatives</span></div>
          </div>
          <div class="hud-center">
            <div class="detect-chip" id="hud-detect" data-state="undetected">
              <span class="detect-eye">${iconSVG('eye')}</span>
              <span id="hud-detect-label">UNDETECTED</span>
            </div>
          </div>
          <div class="hud-right">
            <div class="hud-stat coin" title="Coins collected this run">${iconSVG('coin')}<b id="hud-coins">0</b></div>
            <div class="hud-stat gem" title="Gems collected this run">${iconSVG('gem')}<b id="hud-gems">0</b></div>
            <div class="hud-stat timer" title="Mission time">${iconSVG('clock')}<b id="hud-timer">0:00</b></div>
            <button id="btn-hud-pause" class="icon-btn" aria-label="Pause mission" title="Pause (Esc)">${iconSVG('pause')}</button>
          </div>
        </div>

        <div class="hud-guide glass-chip hidden" id="hud-guide">
          <span class="guide-arrow" id="hud-guide-arrow" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M12 2l7 18-7-4-7 4z"/></svg>
          </span>
          <div class="guide-meta">
            <span class="eyebrow" id="hud-guide-kicker">GUIDE</span>
            <b id="hud-guide-text">Follow the arrow</b>
          </div>
          <b class="guide-dist" id="hud-guide-dist">0m</b>
        </div>

        <div class="hud-enemies glass-chip">
          <span class="enemy-ico">${iconSVG('enemy')}</span>
          <div class="enemy-meta"><span class="eyebrow">PATROLLING GUARDS</span><b id="hud-enemies">0 / 0</b></div>
          <div class="enemy-pips" id="hud-enemy-pips"></div>
        </div>

        <div class="minimap-panel glass-chip" id="minimap-panel">
          <div class="minimap-head">
            <span class="eyebrow">VICE STREETS</span>
            <button type="button" id="btn-minimap-legend" aria-expanded="false">LEGEND</button>
          </div>
          <canvas id="minimap-canvas" width="220" height="220" aria-label="City minimap"></canvas>
          <div class="minimap-legend hidden" id="minimap-legend"></div>
        </div>

        <div class="tutorial-card glass-chip hidden" id="tutorial-card">
          <div class="tutorial-head">
            <span class="eyebrow" id="tutorial-step-label">TUTORIAL · STEP 1/5</span>
            <button type="button" id="btn-skip-tutorial">SKIP TUTORIAL</button>
          </div>
          <b id="tutorial-title">Move around</b>
          <p id="tutorial-detail">Use WASD or the joystick to reach the glowing marker.</p>
          <div class="tutorial-dots" id="tutorial-dots"></div>
        </div>

        <div class="hud-mobility glass-chip hidden" id="hud-mobility">
          <span class="mobility-ico" id="hud-mobility-icon">${iconSVG('car')}</span>
          <div class="mobility-meta"><span class="eyebrow" id="hud-mobility-label">VEHICLE</span><b id="hud-mobility-value">0 km/h</b>
            <div class="veh-health"><i id="hud-veh-hp-fill"></i></div>
          </div>
        </div>

        <div class="drive-controls glass-chip hidden" id="drive-controls">
          <span class="drive-title">DRIVING</span>
          <span class="drive-row"><kbd>W</kbd> Accelerate</span>
          <span class="drive-row"><kbd>S</kbd> Brake / Reverse</span>
          <span class="drive-row"><kbd>A</kbd><kbd>D</kbd> Steer</span>
          <span class="drive-row"><kbd>Shift</kbd> Turbo</span>
          <span class="drive-row"><kbd>F</kbd> Exit vehicle</span>
        </div>

        <div class="hud-bottom">
          <div class="hud-vitals glass-chip">
            <span class="hp-label">${iconSVG('shield')} VITALITY</span>
            <div class="hp-bar"><i id="hud-hp-fill"></i></div>
            <b id="hud-hp-text">100</b>
          </div>
          <button id="hud-ability" class="ability-chip" aria-label="Use ability">
            <span class="ability-ico" id="hud-ability-icon">${iconSVG('dash')}</span>
            <span class="ability-meta"><b id="hud-ability-name">Phantom Dash</b><span id="hud-ability-state">READY · Q</span></span>
            <span class="ability-cool" id="hud-ability-cool"></span>
          </button>
        </div>

        <div id="takedown-prompt" class="takedown-prompt hidden"></div>

        <div class="touch-controls" id="touch-controls">
          <div class="touch-stick" id="touch-stick" aria-label="Movement joystick">
            <div class="touch-stick-inner"></div>
            <div class="touch-knob" id="touch-knob"></div>
            <span class="touch-label">MOVE</span>
          </div>
          <div class="touch-actions">
            <div class="touch-row secondary">
              <button class="touch-btn interact" id="touch-interact" aria-label="Interact">${iconSVG('interact')}<span id="touch-interact-label">INTERACT</span></button>
              <button class="touch-btn jump" id="touch-jump" aria-label="Jump or parachute">${iconSVG('jump')}<span id="touch-jump-label">JUMP</span></button>
            </div>
            <div class="touch-row">
              <button class="touch-btn ability" id="touch-ability" aria-label="Use ability">${iconSVG('spark')}<span id="touch-ability-label">ABILITY</span></button>
              <button class="touch-btn takedown" id="touch-takedown" aria-label="Takedown">${iconSVG('target')}<span>TAKEDOWN</span></button>
            </div>
          </div>
        </div>

        <div class="touch-driving hidden" id="touch-driving">
          <div class="td-steer">
            <button type="button" class="td-btn steer" id="touch-drive-left" aria-label="Steer left">◀</button>
            <button type="button" class="td-btn steer" id="touch-drive-right" aria-label="Steer right">▶</button>
          </div>
          <div class="td-pedals">
            <button type="button" class="td-btn small" id="touch-drive-boost" aria-label="Turbo boost">TURBO</button>
            <button type="button" class="td-btn brake" id="touch-drive-brake" aria-label="Brake or reverse">BRAKE</button>
            <button type="button" class="td-btn accel" id="touch-drive-accel" aria-label="Accelerate">GAS</button>
          </div>
          <button type="button" class="td-btn exit" id="touch-drive-exit" aria-label="Exit vehicle">EXIT</button>
        </div>
      </div>

      <div id="overlay-pause" class="overlay hidden" role="dialog" aria-modal="true" aria-label="Paused">
        <div class="overlay-card glass-panel">
          <span class="eyebrow">OPERATION ON HOLD</span>
          <h2>Paused</h2>
          <p class="overlay-sub" id="pause-meta">Contract 01 · Training Facility</p>
          <div class="pause-summary" id="pause-summary"></div>
          <div class="overlay-actions">
            <button id="btn-resume" class="btn btn-primary">${iconSVG('play')}<span>Resume</span></button>
            <button id="btn-pause-restart" class="btn btn-ghost">${iconSVG('restart')}<span>Restart</span></button>
            <button id="btn-pause-settings" class="btn btn-ghost">${iconSVG('gear')}<span>Settings</span></button>
            <button id="btn-pause-menu" class="btn btn-danger">${iconSVG('home')}<span>Main Menu</span></button>
          </div>
        </div>
      </div>

      <div id="overlay-victory" class="overlay hidden" role="dialog" aria-modal="true" aria-label="Mission complete">
        <div class="overlay-card glass-panel victory-card">
          <div class="result-emblem">${iconSVG('trophy')}</div>
          <span class="eyebrow">CONTRACT COMPLETE</span>
          <h2>Mission Complete</h2>
          <p class="overlay-sub" id="victory-level">Training Facility</p>
          <div class="victory-rating-wrap">
            <div class="rating-badge" id="victory-rating">A</div>
            <div class="rating-copy"><b id="victory-rating-note">Clean work.</b><span id="victory-character"></span></div>
          </div>
          <div class="result-stats" id="victory-stats"></div>
          <div class="unlock-note hidden" id="victory-unlock-note"></div>
          <div class="all-clear hidden" id="victory-all-clear">${iconSVG('spark')} All 100 contracts complete — the shore belongs to you.</div>
          <div class="overlay-actions">
            <button id="btn-next-level" class="btn btn-primary">${iconSVG('arrow')}<span>Next Contract</span></button>
            <button id="btn-victory-replay" class="btn btn-ghost">${iconSVG('restart')}<span>Replay</span></button>
            <button id="btn-victory-menu" class="btn btn-ghost">${iconSVG('home')}<span>Main Menu</span></button>
          </div>
        </div>
      </div>

      <div id="overlay-tutorial-done" class="overlay hidden" role="dialog" aria-modal="true" aria-label="Tutorial complete">
        <div class="overlay-card glass-panel victory-card tutorial-done-card">
          <div class="result-emblem">${iconSVG('check')}</div>
          <span class="eyebrow">TUTORIAL COMPLETE</span>
          <h2>Ready for Vice Streets</h2>
          <p class="overlay-sub">You moved, took down a guard, left the mission through the gate, stole a ride, launched from the sky pad and landed with a parachute.</p>
          <div class="result-stats">
            <div class="result-stat">${iconSVG('target')}<div><span>Movement</span><b>Done</b></div></div>
            <div class="result-stat">${iconSVG('eye')}<div><span>Stealth takedown</span><b>Done</b></div></div>
            <div class="result-stat">${iconSVG('car')}<div><span>Car theft &amp; driving</span><b>Done</b></div></div>
            <div class="result-stat">${iconSVG('parachute')}<div><span>Sky launch &amp; landing</span><b>Done</b></div></div>
          </div>
          <div class="overlay-actions">
            <button id="btn-tutorial-continue" class="btn btn-primary">${iconSVG('play')}<span>Continue to Mission 1</span></button>
            <button id="btn-tutorial-replay" class="btn btn-ghost">${iconSVG('restart')}<span>Replay Tutorial</span></button>
            <button id="btn-tutorial-menu" class="btn btn-ghost">${iconSVG('home')}<span>Return to Main Menu</span></button>
          </div>
        </div>
      </div>

      <div id="overlay-gameover" class="overlay hidden" role="dialog" aria-modal="true" aria-label="Mission failed">
        <div class="overlay-card glass-panel gameover-card">
          <div class="result-emblem danger">${iconSVG('skull')}</div>
          <span class="eyebrow danger">OPERATION FAILED</span>
          <h2>Mission Failed</h2>
          <p class="overlay-sub" id="gameover-reason">The Watch caught you. Break line of sight and try a quieter route.</p>
          <div class="result-stats" id="gameover-stats"></div>
          <div class="overlay-actions">
            <button id="btn-gameover-restart" class="btn btn-primary">${iconSVG('restart')}<span>Restart Contract</span></button>
            <button id="btn-gameover-menu" class="btn btn-ghost">${iconSVG('home')}<span>Main Menu</span></button>
          </div>
        </div>
      </div>

      <div id="toast-root" class="toast-root" aria-live="polite"></div>
    `;
    this.refs = {
      menu: this.root.querySelector('#screen-menu'),
      characters: this.root.querySelector('#screen-characters'),
      settings: this.root.querySelector('#screen-settings'),
      help: this.root.querySelector('#screen-help'),
      datalab: this.root.querySelector('#screen-datalab'),
      datalabContent: this.root.querySelector('#datalab-content'),
      datalabStatus: this.root.querySelector('#datalab-status'),
      datalabExport: this.root.querySelector('#datalab-export'),
      adaptiveChip: this.root.querySelector('#adaptive-chip'),
      hud: this.root.querySelector('#hud'),
      pause: this.root.querySelector('#overlay-pause'),
      victory: this.root.querySelector('#overlay-victory'),
      gameover: this.root.querySelector('#overlay-gameover'),
      tutorialDone: this.root.querySelector('#overlay-tutorial-done'),
      playBtnTitle: this.root.querySelector('#play-btn-title'),
      guide: this.root.querySelector('#hud-guide'),
      guideArrow: this.root.querySelector('#hud-guide-arrow'),
      guideKicker: this.root.querySelector('#hud-guide-kicker'),
      guideText: this.root.querySelector('#hud-guide-text'),
      guideDist: this.root.querySelector('#hud-guide-dist'),
      tutorialCard: this.root.querySelector('#tutorial-card'),
      tutorialStepLabel: this.root.querySelector('#tutorial-step-label'),
      tutorialTitle: this.root.querySelector('#tutorial-title'),
      tutorialDetail: this.root.querySelector('#tutorial-detail'),
      tutorialDots: this.root.querySelector('#tutorial-dots'),
      driveControls: this.root.querySelector('#drive-controls'),
      touchDriving: this.root.querySelector('#touch-driving'),
      minimapCanvas: this.root.querySelector('#minimap-canvas'),
      minimapLegend: this.root.querySelector('#minimap-legend'),
      minimapLegendBtn: this.root.querySelector('#btn-minimap-legend'),
      touchInteractLabel: this.root.querySelector('#touch-interact-label'),
      touchJumpLabel: this.root.querySelector('#touch-jump-label'),
      levelList: this.root.querySelector('#level-list'),
      regionTabs: this.root.querySelector('#region-tabs'),
      regionEyebrow: this.root.querySelector('#region-eyebrow'),
      regionName: this.root.querySelector('#region-name'),
      regionCompleted: this.root.querySelector('#region-completed'),
      boardHint: this.root.querySelector('#board-hint'),
      charGrid: this.root.querySelector('#char-grid'),
      assignedChip: this.root.querySelector('#assigned-chip'),
      showcaseLabel: this.root.querySelector('#showcase-label'),
      playContractLabel: this.root.querySelector('#play-contract-label'),
      completedCount: this.root.querySelector('#completed-count'),
      syncChip: this.root.querySelector('#sync-chip'),
      syncLabel: this.root.querySelector('#sync-label'),
      soundToggle: this.root.querySelector('#btn-sound-toggle'),
      themeToggle: this.root.querySelector('#btn-theme-toggle'),
      toastRoot: this.root.querySelector('#toast-root'),
      touch: {
        zone: this.root.querySelector('#touch-stick'),
        knob: this.root.querySelector('#touch-knob'),
        takedownBtn: this.root.querySelector('#touch-takedown'),
        abilityBtn: this.root.querySelector('#touch-ability'),
        jumpBtn: this.root.querySelector('#touch-jump'),
        interactBtn: this.root.querySelector('#touch-interact'),
      },
      drive: {
        accelBtn: this.root.querySelector('#touch-drive-accel'),
        brakeBtn: this.root.querySelector('#touch-drive-brake'),
        leftBtn: this.root.querySelector('#touch-drive-left'),
        rightBtn: this.root.querySelector('#touch-drive-right'),
        boostBtn: this.root.querySelector('#touch-drive-boost'),
        exitBtn: this.root.querySelector('#touch-drive-exit'),
      },
    };
    this.cache.minimapLegendSig = '';
  }

  _bind() {
    const h = this.handlers;
    const click = (selector, fn) => {
      const el = this.root.querySelector(selector);
      if (el) el.addEventListener('click', (e) => {
        this._sound('click');
        fn(e);
      });
    };
    click('#btn-play', () => h.play?.());
    click('#btn-tutorial', () => h.startTutorial?.());
    click('#btn-characters', () => h.openCharacters?.());
    click('#btn-help', () => h.openHelp?.());
    click('#btn-datalab', () => h.openDataLab?.());
    click('#btn-settings', () => h.openSettings?.());
    click('#btn-replay-tutorial', () => h.replayTutorial?.());
    click('#btn-skip-tutorial', () => h.skipTutorial?.());
    click('#btn-tutorial-continue', () => h.tutorialContinue?.());
    click('#btn-tutorial-replay', () => h.replayTutorial?.());
    click('#btn-tutorial-menu', () => h.mainMenu?.());
    click('#btn-minimap-legend', () => {
      const panel = this.refs.minimapLegend;
      if (!panel) return;
      const open = panel.classList.toggle('hidden') === false;
      this.refs.minimapLegendBtn?.setAttribute('aria-expanded', String(open));
    });
    click('#btn-sound-toggle', () => h.toggleSound?.());
    click('#btn-characters-back', () => { this._sound('back'); h.backFromPanel?.(); });
    click('#btn-settings-back', () => { this._sound('back'); h.backFromPanel?.(); });
    click('#btn-help-back', () => { this._sound('back'); h.backFromPanel?.(); });
    click('#btn-datalab-back', () => { this._sound('back'); h.backFromPanel?.(); });
    click('#btn-datalab-refresh', () => h.openDataLab?.());
    click('#btn-hud-pause', () => h.pause?.());
    click('#hud-ability', () => h.useAbility?.());
    click('#btn-resume', () => h.resume?.());
    click('#btn-pause-restart', () => h.restart?.());
    click('#btn-pause-settings', () => h.openSettings?.());
    click('#btn-pause-menu', () => h.mainMenu?.());
    click('#btn-next-level', () => h.nextLevel?.());
    click('#btn-victory-replay', () => h.restart?.());
    click('#btn-victory-menu', () => h.mainMenu?.());
    click('#btn-gameover-restart', () => h.restart?.());
    click('#btn-gameover-menu', () => h.mainMenu?.());

    if (this.refs.themeToggle) {
      this.refs.themeToggle.addEventListener('click', () => {
        this._sound('click');
        const next = this._theme === 'dark' ? 'light' : 'dark';
        this.setTheme(next);
        h.changeSetting?.('theme', next);
      });
    }

    const settingsScreen = this.refs.settings;
    settingsScreen.addEventListener('click', (e) => {
      const choice = e.target.closest('[data-theme-choice]');
      if (!choice) return;
      this._sound('click');
      const val = choice.dataset.themeChoice === 'light' ? 'light' : 'dark';
      this.setTheme(val);
      h.changeSetting?.('theme', val);
    });

    this.refs.levelList.addEventListener('click', (e) => {
      const card = e.target.closest('[data-level-id]');
      if (!card) return;
      this._sound('click');
      h.selectLevel?.(Number(card.dataset.levelId));
    });

    if (this.refs.regionTabs) {
      this.refs.regionTabs.addEventListener('click', (e) => {
        const tab = e.target.closest('[data-region-index]');
        if (!tab) return;
        this._sound('click');
        h.selectRegion?.(Number(tab.dataset.regionIndex));
      });
    }

    this.refs.charGrid.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-char-action]');
      if (!btn) return;
      const id = btn.dataset.charId;
      const action = btn.dataset.charAction;
      if (action === 'select') {
        this._sound('select');
        h.selectCharacter?.(id);
      } else if (action === 'unlock') {
        this._sound('click');
        h.unlockCharacter?.(id);
      }
    });

    // Settings controls.
    settingsScreen.addEventListener('change', (e) => {
      const input = e.target.closest('[data-setting]');
      if (!input || input.type !== 'checkbox') return;
      h.changeSetting?.(input.dataset.setting, input.checked);
    });
    settingsScreen.addEventListener('input', (e) => {
      const input = e.target.closest('input[type="range"][data-setting]');
      if (!input) return;
      const key = input.dataset.setting;
      const value = Number(input.value) / 100;
      const out = settingsScreen.querySelector(`[data-out="${key}"]`);
      if (out) out.textContent = `${Math.round(value * 100)}%`;
      // Update immediately in the audio engine; debounce persistence slightly.
      clearTimeout(this.sliderTimers.get(key));
      h.changeSetting?.(key, value, { transient: true });
      this.sliderTimers.set(
        key,
        setTimeout(() => {
          h.changeSetting?.(key, value);
          this.sliderTimers.delete(key);
        }, 180),
      );
    });

    // Subtle hover feedback for pointer devices.
    this.root.addEventListener('pointerover', (e) => {
      const t = e.target.closest('.btn, .icon-btn, .level-card, .char-card, .ability-chip, .region-tab, .theme-opt');
      if (t && !t.dataset.hovered) {
        t.dataset.hovered = '1';
        this._sound('hover');
      }
    });
    this.root.addEventListener('pointerout', (e) => {
      const t = e.target.closest('.btn, .icon-btn, .level-card, .char-card, .ability-chip, .region-tab, .theme-opt');
      if (t) delete t.dataset.hovered;
    });
  }

  setTheme(theme) {
    const t = theme === 'light' ? 'light' : 'dark';
    this._theme = t;
    if (this.refs.themeToggle) {
      this.refs.themeToggle.innerHTML = iconSVG(t === 'light' ? 'sun' : 'moon');
      this.refs.themeToggle.title = t === 'light' ? 'Switch to dark mode' : 'Switch to light mode';
      this.refs.themeToggle.setAttribute('aria-label', this.refs.themeToggle.title);
    }
    this.refs.settings?.querySelectorAll('[data-theme-choice]').forEach((btn) => {
      const active = btn.dataset.themeChoice === t;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  getTouchRefs() {
    return this.refs.touch;
  }

  getDriveRefs() {
    return this.refs.drive;
  }

  setTouchInteractLabel(text) {
    const key = text || 'INTERACT';
    if (this.cache.touchInteractLabel === key) return;
    this.cache.touchInteractLabel = key;
    if (this.refs.touchInteractLabel) this.refs.touchInteractLabel.textContent = key;
  }

  setTouchJumpLabel(text) {
    const key = text || 'JUMP';
    if (this.cache.touchJumpLabel === key) return;
    this.cache.touchJumpLabel = key;
    if (this.refs.touchJumpLabel) this.refs.touchJumpLabel.textContent = key;
    const btn = this.refs.touch?.jumpBtn;
    if (btn) {
      const on = key === 'CHUTE';
      btn.classList.toggle('parachute', on);
      if (!btn.dataset.baseIcon) btn.dataset.baseIcon = btn.innerHTML;
      btn.innerHTML = `${iconSVG(key === 'CHUTE' ? 'parachute' : 'jump')}<span>${key}</span>`;
      this.refs.touchJumpLabel = this.root.querySelector('#touch-jump-label');
      if (on) btn.classList.add('parachute');
    }
  }

  setAbilityKeyHint(label) {
    if (this.refs.abilityKeyHint) this.refs.abilityKeyHint.textContent = label;
  }

  setTouchAbilityIcon() {
    const btn = this.refs.touch?.abilityBtn;
    if (!btn) return;
    const char = CHARACTERS_BY_ID[this._selectedCharacterId] || CHARACTERS[0];
    const shortLabel = char.ability.name.split(' ').pop().toUpperCase();
    btn.title = char.ability.name;
    btn.innerHTML = `${iconSVG(char.ability.icon)}<span>${shortLabel}</span>`;
  }

  showScreen(name) {
    this.screen = name;
    const map = {
      menu: this.refs.menu,
      characters: this.refs.characters,
      settings: this.refs.settings,
      help: this.refs.help,
      datalab: this.refs.datalab,
    };
    for (const [key, el] of Object.entries(map)) {
      el.classList.toggle('hidden', key !== name);
      el.classList.toggle('active', key === name);
    }
  }

  showHud(show) {
    this.refs.hud.classList.toggle('hidden', !show);
  }

  showOverlay(name) {
    this.overlay = name;
    for (const [key, el] of Object.entries({
      pause: this.refs.pause,
      victory: this.refs.victory,
      gameover: this.refs.gameover,
      tutorialDone: this.refs.tutorialDone,
    })) {
      el.classList.toggle('hidden', key !== name);
    }
  }

  setSyncStatus(online) {
    const chip = this.refs.syncChip;
    if (!chip) return;
    chip.classList.toggle('offline', !online);
    chip.classList.toggle('online', !!online);
    this.refs.syncLabel.textContent = online ? 'SYNCED' : 'LOCAL';
    chip.title = online
      ? 'Connected to the Crime City backend'
      : 'Backend offline — progress is saved in this browser';
  }

  updateWallet(profile) {
    const coins = profile?.coins ?? 0;
    const gems = profile?.gems ?? 0;
    this.root.querySelectorAll('[data-wallet-coins]').forEach((el) => {
      el.textContent = String(coins);
    });
    this.root.querySelectorAll('[data-wallet-gems]').forEach((el) => {
      el.textContent = String(gems);
    });
    const sndOn = profile?.settings?.soundEnabled !== false;
    if (this.refs.soundToggle) {
      this.refs.soundToggle.innerHTML = iconSVG(sndOn ? 'sound' : 'mute');
      this.refs.soundToggle.classList.toggle('muted', !sndOn);
      this.refs.soundToggle.setAttribute('aria-pressed', String(sndOn));
    }
  }

  setAdaptiveRecommendation(view, level = null) {
    const chip = this.refs.adaptiveChip;
    if (!chip) return;
    chip.className = `adaptive-chip ${view?.available ? view.label : 'offline'}`;
    chip.innerHTML = adaptiveChipHtml(view, level);
  }

  renderDataLabLoading() {
    if (this.refs.datalabStatus) this.refs.datalabStatus.textContent = 'Loading live backend data…';
    if (this.refs.datalabContent) {
      this.refs.datalabContent.innerHTML = '<div class="dl-empty">Fetching telemetry, model metrics and analytics…</div>';
    }
    if (this.refs.datalabExport) this.refs.datalabExport.href = `${API_BASE}/api/analytics/export.csv`;
  }

  renderDataLab(data) {
    if (this.refs.datalabStatus) this.refs.datalabStatus.innerHTML = dataLabStatusHtml(data);
    if (this.refs.datalabExport) {
      this.refs.datalabExport.href = `${API_BASE}/api/analytics/export.csv`;
      this.refs.datalabExport.classList.toggle('disabled', data?.offline === true);
    }
    if (this.refs.datalabContent) this.refs.datalabContent.innerHTML = dataLabHtml(data);
  }

  renderMenu(profile, selectedLevelId, regionIndex = null) {
    const selectedId = selectedLevelId || 1;
    const unlocked = new Set(profile?.unlocked_levels || [1]);
    const levels = profile?.levels || {};
    const selectedCfg = getLevelConfig(selectedId) || MISSION_CONFIGS[0];
    const activeRegionIndex =
      typeof regionIndex === 'number' && REGIONS[regionIndex] ? regionIndex : selectedCfg.regionIndex;
    const region = REGIONS[activeRegionIndex];
    this.menuState = { profile, selectedLevelId: selectedId, regionIndex: activeRegionIndex };
    this.updateWallet(profile);
    const completed = Object.values(levels).filter((l) => l && l.completed).length;
    this.refs.completedCount.textContent = String(completed);
    const regionMissions = MISSION_CONFIGS.filter((m) => m.regionIndex === activeRegionIndex);
    const regionDone = regionMissions.filter((m) => levels[String(m.id)]?.completed).length;

    if (this.refs.regionEyebrow) {
      this.refs.regionEyebrow.textContent = `REGION ${region.tier} · ${region.difficultyLabel.toUpperCase()} · CONTRACTS ${region.firstLevelId}–${region.lastLevelId}`;
    }
    if (this.refs.regionName) this.refs.regionName.textContent = region.name;
    if (this.refs.regionCompleted) this.refs.regionCompleted.textContent = String(regionDone);

    const shortNames = ['TRN', 'DWN', 'IND', 'HRB', 'NGT', 'MIL', 'LUX', 'AIR', 'GOV', 'FIN'];
    if (this.refs.regionTabs) {
      this.refs.regionTabs.innerHTML = REGIONS.map((r, idx) => {
        const missions = MISSION_CONFIGS.filter((m) => m.regionIndex === idx);
        const isUnlocked = missions.some((m) => unlocked.has(m.id));
        const done = missions.filter((m) => levels[String(m.id)]?.completed).length;
        const active = idx === activeRegionIndex;
        return `<button class="region-tab ${active ? 'active' : ''} ${isUnlocked ? '' : 'locked'}" data-region-index="${idx}" role="tab" aria-selected="${active}" title="${r.name} · ${r.difficultyLabel}${isUnlocked ? '' : ' (locked)'}">
          <b>${String(r.tier).padStart(2, '0')}</b><span>${shortNames[idx]}</span>${done ? `<i>${done}</i>` : ''}
        </button>`;
      }).join('');
    }

    this.refs.levelList.innerHTML = regionMissions
      .map((cfg) => {
        const level = getLevel(cfg.id);
        const isUnlocked = unlocked.has(cfg.id);
        const stats = levels[String(cfg.id)];
        const isSelected = cfg.id === selectedId && isUnlocked;
        const theme = LEVEL_THEME_CSS[cfg.themeId] || { accent: '#ff5fc8' };
        const status = !isUnlocked
          ? `<span class="level-state locked">${iconSVG('lock')} Locked</span>`
          : stats?.completed
            ? `<span class="level-state done">${iconSVG('check')} ${stats.best_rating || 'B'} · ${formatTime(stats.best_time_s || 0)}</span>`
            : `<span class="level-state ready">Ready</span>`;
        const boss = !!level.objective?.boss;
        return `<button class="level-card ${isSelected ? 'selected' : ''} ${!isUnlocked ? 'locked' : ''} ${boss ? 'boss' : ''}" data-level-id="${cfg.id}" style="--theme-accent:${theme.accent}" title="${cfg.brief}">
          <span class="level-thumb">${mapPreviewSVG(level)}</span>
          <span class="level-info">
            <span class="level-top"><span class="level-code">${cfg.codename}</span><span class="level-diff">${difficultyPips(cfg)}</span></span>
            <b class="level-name">${cfg.name}</b>
            <span class="level-meta"><span>${iconSVG('target')} ${cfg.objectiveSummary}${cfg.ghost ? ' · Ghost' : ''}${cfg.timed ? ' · Timed' : ''}${boss ? ' · Boss' : ''}</span><span>${iconSVG('enemy')} ${level.guards.length} guards</span><span>${iconSVG('coin')} ${stats?.completed ? `Best ${formatTime(stats.best_time_s || 0)}` : cfg.difficultyLabel}</span></span>
          </span>
          ${status}
        </button>`;
      })
      .join('');

    const chosen = getLevelConfig(selectedId) && unlocked.has(selectedId) ? selectedCfg : MISSION_CONFIGS[0];
    this.refs.playContractLabel.textContent = `${chosen.codename} · ${chosen.name}`;
    if (this.refs.playBtnTitle) {
      this.refs.playBtnTitle.textContent = profile?.settings?.tutorialCompleted ? 'PLAY CONTRACT' : 'START CONTRACT';
    }
    if (this.refs.boardHint) {
      const inRegion = chosen.regionIndex === activeRegionIndex;
      const lead = inRegion
        ? `<b>${chosen.codename} · ${chosen.name}:</b> ${chosen.brief}`
        : `<b>${region.name}:</b> ${region.lore || `Contracts ${region.firstLevelId}–${region.lastLevelId}.`}`;
      this.refs.boardHint.innerHTML = `${iconSVG('eye')}<span>${lead}</span>`;
    }
    const char = CHARACTERS_BY_ID[profile?.selected_character] || CHARACTERS[0];
    this._selectedCharacterId = char.id;
    this.refs.assignedChip.innerHTML = `
      <span class="assigned-portrait">${assassinPortraitSVG(char.id)}</span>
      <span class="assigned-meta"><span class="eyebrow">ACTIVE OPERATIVE</span><b>${char.name} · ${char.title}</b><small>${char.ability.name}</small></span>
      <button class="btn btn-mini" id="btn-quick-roster">Change</button>`;
    const quick = this.root.querySelector('#btn-quick-roster');
    if (quick) quick.addEventListener('click', () => {
      this._sound('click');
      this.handlers.openCharacters?.();
    });
    if (this.refs.showcaseLabel) {
      this.refs.showcaseLabel.textContent = `${char.name} · ${char.title}`;
    }
    this.cache.menuCharId = char.id;
  }

  renderCharacters(profile) {
    this.updateWallet(profile);
    const owned = new Set(profile?.unlocked_characters || ['kestrel']);
    const selected = profile?.selected_character || 'kestrel';
    this._selectedCharacterId = selected;
    const coins = profile?.coins ?? 0;
    this.refs.charGrid.innerHTML = CHARACTERS.map((c) => {
      const isOwned = owned.has(c.id);
      const isSelected = selected === c.id;
      const canAfford = coins >= c.cost;
      const statRows = Object.entries(c.stats)
        .map(
          ([label, value]) =>
            `<div class="stat-row"><span>${label}</span><div class="stat-track">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= value ? 'on' : ''}"></i>`).join('')}</div></div>`,
        )
        .join('');
      const action = isSelected ? 'selected' : isOwned ? 'select' : 'unlock';
      const btnLabel = isSelected
        ? `${iconSVG('check')} Selected`
        : isOwned
          ? `${iconSVG('play')} Select Operative`
          : `${iconSVG('lock')} Unlock · ${c.cost} coins`;
      return `<article class="char-card ${isSelected ? 'selected' : ''} ${isOwned ? 'owned' : 'locked'}" data-char-card="${c.id}">
        <div class="char-portrait">
          ${assassinPortraitSVG(c.id)}
          ${isSelected ? '<span class="char-badge selected-badge">ACTIVE</span>' : ''}
          ${!isOwned ? `<span class="char-badge cost-badge ${canAfford ? '' : 'poor'}">${iconSVG('coin')} ${c.cost}</span>` : ''}
        </div>
        <div class="char-body">
          <div class="char-head">
            <div><h3>${c.name}</h3><span class="char-subtitle">${c.title} · ${c.role}</span></div>
            <span class="char-hp">${iconSVG('heart')} ${c.hp}</span>
          </div>
          <p class="char-desc">${c.description}</p>
          <div class="stat-bars">${statRows}</div>
          <div class="ability-box">
            <span class="ability-box-ico">${iconSVG(c.ability.icon)}</span>
            <div><b>${c.ability.name}</b><span class="ability-cd">Cooldown ${c.ability.cooldown}s</span><p>${c.ability.description}</p></div>
          </div>
          <button class="btn ${isSelected ? 'btn-selected' : isOwned ? 'btn-primary' : 'btn-unlock'}" data-char-action="${action}" data-char-id="${c.id}" ${isSelected ? 'disabled' : ''}>${btnLabel}</button>
        </div>
      </article>`;
    }).join('');
  }

  renderSettings(settings) {
    const s = { ...DEFAULT_SETTINGS, ...settings };
    this.refs.settings.querySelectorAll('input[type="checkbox"][data-setting]').forEach((input) => {
      input.checked = !!s[input.dataset.setting];
    });
    this.refs.settings.querySelectorAll('input[type="range"][data-setting]').forEach((input) => {
      const key = input.dataset.setting;
      const val = Math.round((Number(s[key]) || 0) * 100);
      input.value = String(val);
      const out = this.refs.settings.querySelector(`[data-out="${key}"]`);
      if (out) out.textContent = `${val}%`;
    });
    this.setTheme(s.theme === 'light' ? 'light' : 'dark');
  }

  updateMenuCharacterIfNeeded(profile, selectedLevelId) {
    if (this.screen === 'menu' || this.cache.menuCharId !== profile?.selected_character) {
      this.renderMenu(profile, selectedLevelId);
    }
  }

  showPause(meta) {
    this.root.querySelector('#pause-meta').textContent = meta.title;
    const summary = this.root.querySelector('#pause-summary');
    summary.innerHTML = meta.chips
      .map((c) => `<span class="pause-chip">${iconSVG(c.icon)}<b>${c.value}</b><small>${c.label}</small></span>`)
      .join('');
    this.showOverlay('pause');
  }

  showVictory(data) {
    this.root.querySelector('#victory-level').textContent = `${data.codename} · ${data.levelName}`;
    const rating = this.root.querySelector('#victory-rating');
    rating.textContent = data.rating;
    rating.dataset.rating = data.rating;
    const notes = {
      S: 'Sunset legend — flawless work.',
      A: 'Clean and quiet. Almost untraceable.',
      B: 'Contract complete. Room to sharpen your approach.',
    };
    this.root.querySelector('#victory-rating-note').textContent = notes[data.rating] || notes.B;
    this.root.querySelector('#victory-character').textContent = `${data.character} · ${data.ability}`;
    const stats = [
      { icon: 'clock', label: 'Mission time', value: formatTimePrecise(data.time), sub: data.bestTime != null ? `Best ${formatTimePrecise(data.bestTime)}` : '' },
      { icon: 'enemy', label: 'Eliminations', value: `${data.takedowns} / ${data.totalGuards}`, sub: '' },
      { icon: 'coin', label: 'Gold coins earned', value: `+${data.coins}`, sub: '' },
      { icon: 'gem', label: 'Vice gems earned', value: `+${data.gems}`, sub: '' },
      { icon: 'eye', label: 'Alerts triggered', value: String(data.alerts), sub: data.alerts === 0 ? 'Silent run' : '' },
    ];
    this.root.querySelector('#victory-stats').innerHTML = stats
      .map(
        (st) => `<div class="result-stat">${iconSVG(st.icon)}<div><span>${st.label}</span><b>${st.value}</b>${st.sub ? `<small>${st.sub}</small>` : ''}</div></div>`,
      )
      .join('');
    const unlockNote = this.root.querySelector('#victory-unlock-note');
    if (data.unlockedNextName) {
      unlockNote.classList.remove('hidden');
      unlockNote.innerHTML = `${iconSVG('lock')} <b>New contract unlocked:</b> ${data.unlockedNextName}`;
    } else {
      unlockNote.classList.add('hidden');
    }
    const nextBtn = this.root.querySelector('#btn-next-level');
    const allClear = this.root.querySelector('#victory-all-clear');
    if (data.nextLevelId) {
      nextBtn.classList.remove('hidden');
      nextBtn.innerHTML = `${iconSVG('arrow')}<span>Next Contract · ${data.nextLevelName}</span>`;
      allClear.classList.add('hidden');
    } else {
      nextBtn.classList.add('hidden');
      allClear.classList.remove('hidden');
    }
    this.showOverlay('victory');
  }

  showGameOver(data) {
    this.root.querySelector('#gameover-reason').textContent =
      data.reason || 'The Watch caught you. Break line of sight and try a quieter route.';
    const stats = [
      { icon: 'enemy', label: 'Eliminations', value: `${data.takedowns} / ${data.totalGuards}`, sub: '' },
      { icon: 'clock', label: 'Survived', value: formatTime(data.time), sub: '' },
      { icon: 'shield', label: data.killerLabel || 'Last hit by', value: data.killer || 'Watch patrol', sub: '' },
    ];
    this.root.querySelector('#gameover-stats').innerHTML = stats
      .map(
        (st) => `<div class="result-stat">${iconSVG(st.icon)}<div><span>${st.label}</span><b>${st.value}</b>${st.sub ? `<small>${st.sub}</small>` : ''}</div></div>`,
      )
      .join('');
    this.showOverlay('gameover');
  }

  toast(message, kind = 'info', icon = 'spark') {
    const el = document.createElement('div');
    el.className = `toast toast-${kind}`;
    el.innerHTML = `${iconSVG(icon)}<span>${message}</span>`;
    this.refs.toastRoot.appendChild(el);
    while (this.refs.toastRoot.children.length > 4) {
      this.refs.toastRoot.firstChild.remove();
    }
    setTimeout(() => {
      el.classList.add('leaving');
      setTimeout(() => el.remove(), 320);
    }, 2900);
  }

  updateGuide(guide) {
    const el = this.refs.guide;
    if (!el) return;
    if (!guide) {
      if (!el.classList.contains('hidden')) el.classList.add('hidden');
      this.cache.guideKey = null;
      return;
    }
    el.classList.remove('hidden');
    const key = `${guide.kicker}|${guide.text}|${Math.round(guide.distance)}|${Math.round(guide.angle || 0)}`;
    if (this.cache.guideKey === key) return;
    this.cache.guideKey = key;
    if (this.refs.guideKicker) this.refs.guideKicker.textContent = guide.kicker || 'GUIDE';
    if (this.refs.guideText) this.refs.guideText.textContent = guide.text || 'Follow the arrow';
    if (this.refs.guideDist) this.refs.guideDist.textContent = `${Math.max(0, Math.round(guide.distance || 0))}m`;
    if (this.refs.guideArrow) {
      this.refs.guideArrow.style.transform = `rotate(${Math.round(guide.angle || 0)}deg)`;
    }
    el.dataset.kind = guide.kind || 'guide';
  }

  updateTutorial(tut) {
    const card = this.refs.tutorialCard;
    if (!card) return;
    if (!tut) {
      if (!card.classList.contains('hidden')) card.classList.add('hidden');
      this.cache.tutorialKey = null;
      return;
    }
    card.classList.remove('hidden');
    const key = `${tut.step}|${tut.total}|${tut.title}|${tut.detail}`;
    if (this.cache.tutorialKey === key) return;
    this.cache.tutorialKey = key;
    if (this.refs.tutorialStepLabel) {
      this.refs.tutorialStepLabel.textContent = `TUTORIAL · STEP ${tut.step}/${tut.total}`;
    }
    if (this.refs.tutorialTitle) this.refs.tutorialTitle.textContent = tut.title || '';
    if (this.refs.tutorialDetail) this.refs.tutorialDetail.textContent = tut.detail || '';
    if (this.refs.tutorialDots) {
      this.refs.tutorialDots.innerHTML = Array.from({ length: tut.total }, (_, i) => {
        const idx = i + 1;
        const cls = idx < tut.step ? 'done' : idx === tut.step ? 'current' : '';
        return `<i class="${cls}"></i>`;
      }).join('');
    }
  }

  renderMinimap(data) {
    const canvas = this.refs.minimapCanvas;
    if (!canvas || !data) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    const light = this._theme === 'light';
    const bx = data.bx || 60;
    const bz = data.bz || 60;
    const pad = 10;
    const scale = Math.min((W - pad * 2) / (bx * 2), (H - pad * 2) / (bz * 2));
    const cx = W / 2;
    const cy = H / 2;
    const px = (x) => cx + x * scale;
    const pz = (z) => cy + z * scale;
    const now = performance.now() / 1000;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = light ? '#fff6e9' : '#0d0a24';
    ctx.fillRect(0, 0, W, H);
    // land bounds
    ctx.fillStyle = light ? '#f6dfbf' : '#1a1540';
    ctx.strokeStyle = light ? 'rgba(80,40,100,0.35)' : 'rgba(160,220,255,0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(px(-bx), pz(-bz), bx * 2 * scale, bz * 2 * scale, 8);
    ctx.fill();
    ctx.stroke();
    // main roads cross
    ctx.strokeStyle = light ? 'rgba(180,120,80,0.35)' : 'rgba(255,211,107,0.22)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(px(-bx + 6), pz(0)); ctx.lineTo(px(bx - 6), pz(0));
    ctx.moveTo(px(0), pz(-bz + 6)); ctx.lineTo(px(0), pz(bz - 20));
    ctx.stroke();
    // beach strip (south)
    ctx.fillStyle = light ? 'rgba(255,200,120,0.55)' : 'rgba(255,190,110,0.28)';
    ctx.fillRect(px(-bx), pz(bz - 14), bx * 2 * scale, 14 * scale);

    // police compound / mission arena
    const arena = data.arena;
    if (arena) {
      ctx.fillStyle = light ? 'rgba(255,95,110,0.16)' : 'rgba(255,95,110,0.22)';
      ctx.strokeStyle = '#ff6b7d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.rect(px(arena.x0), pz(arena.z0), (arena.x1 - arena.x0) * scale, (arena.z1 - arena.z0) * scale);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ff8f9c';
      ctx.font = '800 9px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('POLICE', px((arena.x0 + arena.x1) / 2), pz((arena.z0 + arena.z1) / 2) + 3);
    }

    // gates
    for (const g of data.gates || []) {
      ctx.fillStyle = '#4cecff';
      ctx.strokeStyle = 'rgba(10,10,30,0.8)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px(g.x), pz(g.z), 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#4cecff';
      ctx.font = '900 10px "Trebuchet MS", sans-serif';
      const ax = px(g.x) + (g.dirX || 0) * 9;
      const az = pz(g.z) + (g.dirZ || 0) * 9;
      ctx.fillText('›', ax, az + 3);
    }

    // landmarks
    for (const lm of data.landmarks || []) {
      const x = px(lm.x);
      const z = pz(lm.z);
      if (lm.kind === 'safe') {
        ctx.fillStyle = '#5fffa8';
        ctx.fillRect(x - 5, z - 1.5, 10, 3);
        ctx.fillRect(x - 1.5, z - 5, 3, 10);
      } else if (lm.kind === 'garage') {
        ctx.fillStyle = '#ffd36b';
        ctx.strokeStyle = '#3a2a10';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(x - 5, z - 5, 10, 10, 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#3a2a10';
        ctx.fillRect(x - 3, z - 2, 6, 1.6);
        ctx.fillRect(x - 3, z + 1, 6, 1.6);
      }
    }

    // launch pads
    for (const p of data.launchPads || []) {
      const x = px(p.x);
      const z = pz(p.z);
      const pulse = 5 + Math.sin(now * 3 + p.x) * 1.2;
      ctx.strokeStyle = '#ff5fc8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, z, pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ff5fc8';
      ctx.beginPath();
      ctx.arc(x, z, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // parked vehicles (nearby)
    for (const v of data.vehicles || []) {
      if (v.occupied) continue;
      const x = px(v.x);
      const z = pz(v.z);
      ctx.fillStyle = '#7ff3ff';
      ctx.strokeStyle = '#073b4c';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(x - 3.5, z - 2.4, 7, 4.8, 1.6);
      ctx.fill();
      ctx.stroke();
    }

    // exit marker
    if (data.exit) {
      const x = px(data.exit.x);
      const z = pz(data.exit.z);
      const col = data.exit.unlocked ? '#5fffa8' : '#ff7a7a';
      ctx.fillStyle = col;
      ctx.strokeStyle = 'rgba(10,10,30,0.85)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, z - 6);
      ctx.lineTo(x + 6, z);
      ctx.lineTo(x, z + 6);
      ctx.lineTo(x - 6, z);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (data.exit.unlocked) {
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.5 + Math.sin(now * 5) * 0.3;
        ctx.beginPath();
        ctx.arc(x, z, 9 + Math.sin(now * 4) * 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    // mission targets (guards that are objective targets)
    for (const t of data.targets || []) {
      const x = px(t.x);
      const z = pz(t.z);
      ctx.fillStyle = '#ffd36b';
      ctx.strokeStyle = 'rgba(10,10,30,0.85)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, z - 6.5);
      ctx.lineTo(x + 5.5, z);
      ctx.lineTo(x, z + 6.5);
      ctx.lineTo(x - 5.5, z);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // guards (visible-only data from the game)
    for (const g of data.guards || []) {
      const x = px(g.x);
      const z = pz(g.z);
      const hot = g.state === 'alert' || g.state === 'hunt' || g.state === 'hunted';
      ctx.fillStyle = hot ? '#ff4d6d' : '#ff9a48';
      ctx.strokeStyle = 'rgba(10,10,30,0.85)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, z, hot ? 5 : 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (hot) {
        ctx.strokeStyle = '#ff4d6d';
        ctx.globalAlpha = 0.35 + Math.sin(now * 6 + g.x) * 0.2;
        ctx.beginPath();
        ctx.arc(x, z, 8.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (Number.isFinite(g.facing)) {
        ctx.strokeStyle = hot ? '#ffd6dd' : '#ffe0bd';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x, z);
        ctx.lineTo(x + Math.sin(g.facing) * 8, z + Math.cos(g.facing) * 8);
        ctx.stroke();
      }
    }

    // guide target pulse
    if (data.guide) {
      const x = px(data.guide.x);
      const z = pz(data.guide.z);
      ctx.strokeStyle = data.guide.color || '#4cecff';
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(x, z, 8 + ((now * 14) % 8), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // player arrow (screen north-up)
    if (data.player) {
      const x = px(data.player.x);
      const z = pz(data.player.z);
      ctx.save();
      ctx.translate(x, z);
      ctx.rotate(Math.PI - (data.player.facing || 0));
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#18d8ff';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, -7.5);
      ctx.lineTo(5.5, 6);
      ctx.lineTo(0, 3);
      ctx.lineTo(-5.5, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // compass
    ctx.fillStyle = light ? '#4a2a6a' : '#9fe8ff';
    ctx.font = '900 10px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', W - 13, 15);

    // legend content (static markup)
    const legendSig = 'v1';
    if (this.cache.minimapLegendSig !== legendSig && this.refs.minimapLegend) {
      this.cache.minimapLegendSig = legendSig;
      const rows = [
        ['#ffffff', 'You'],
        ['#ff9a48', 'Visible guard'],
        ['#ff4d6d', 'Alerted guard'],
        ['#ffd36b', 'Objective target'],
        ['#5fffa8', 'Exit open'],
        ['#ff7a7a', 'Exit locked'],
        ['#4cecff', 'Mission gate'],
        ['#7ff3ff', 'Parked vehicle'],
        ['#ff5fc8', 'Sky launch pad'],
        ['#5fffa8', 'Safe house'],
        ['#ffd36b', 'Garage'],
      ];
      this.refs.minimapLegend.innerHTML = rows
        .map(([c, label]) => `<span class="legend-row"><i style="background:${c}"></i>${label}</span>`)
        .join('');
    }
  }

  updateHud(data) {
    const c = this.cache;
    const setText = (key, el, value) => {
      if (c[key] !== value) {
        c[key] = value;
        if (el) el.textContent = value;
      }
    };
    const hud = this.refs.hud;
    if (c.alertState !== data.alertState) {
      c.alertState = data.alertState;
      hud.dataset.alert = data.alertState;
    }
    if (c.awareness !== data.awarenessRounded) {
      c.awareness = data.awarenessRounded;
      hud.style.setProperty('--awareness', String(data.awarenessRounded ?? 0));
    }
    setText('levelName', this.root.querySelector('#hud-level-name'), data.levelName);
    setText('codename', this.root.querySelector('#hud-codename'), data.codename);
    setText('objective', this.root.querySelector('#hud-objective-text'), data.objective);
    setText('enemies', this.root.querySelector('#hud-enemies'), `${data.guardsRemaining} / ${data.guardsTotal}`);
    setText('coins', this.root.querySelector('#hud-coins'), String(data.coins));
    setText('gems', this.root.querySelector('#hud-gems'), String(data.gems));
    setText('timer', this.root.querySelector('#hud-timer'), formatTime(data.timer));
    setText('detectLabel', this.root.querySelector('#hud-detect-label'), data.detectLabel);

    const detectChip = this.root.querySelector('#hud-detect');
    if (detectChip && c.detectState !== data.alertState) {
      c.detectState = data.alertState;
      detectChip.dataset.state = data.alertState;
    }

    // Mobility chip: vehicle speed or air altitude / parachute.
    const mobility = this.root.querySelector('#hud-mobility');
    if (mobility) {
      const veh = data.vehicle;
      let mode = 'none';
      let label = '';
      let value = '';
      if (veh?.driving) {
        mode = 'vehicle';
        label = veh.name.toUpperCase();
        value = `${veh.speed} km/h`;
      } else if (data.airborne) {
        mode = data.parachute ? 'parachute' : 'air';
        label = data.parachute ? 'PARACHUTE' : 'AIRBORNE';
        value = `${(data.altitude || 0).toFixed(1)} m`;
      }
      if (c.mobilityMode !== mode) {
        c.mobilityMode = mode;
        mobility.classList.toggle('hidden', mode === 'none');
        mobility.dataset.mode = mode;
        if (mode !== 'none') {
          this.root.querySelector('#hud-mobility-icon').innerHTML = iconSVG(mode === 'vehicle' ? 'car' : 'parachute');
        }
      }
      if (mode !== 'none') {
        setText('mobilityLabel', this.root.querySelector('#hud-mobility-label'), label);
        setText('mobilityValue', this.root.querySelector('#hud-mobility-value'), value);
      }
    }

    // Enemy pips.
    const targetSig = (data.guardTargets || []).map((t) => (t ? 1 : 0)).join('');
    const pipsKey = `${data.levelId}:${data.guardsTotal}:${targetSig}`;
    const pipsEl = this.root.querySelector('#hud-enemy-pips');
    if (c.pipsKey !== pipsKey) {
      c.pipsKey = pipsKey;
      pipsEl.innerHTML = Array.from({ length: data.guardsTotal }, (_, i) => {
        const isTarget = !!(data.guardTargets && data.guardTargets[i]);
        return `<span class="enemy-pip${isTarget ? ' target' : ''}"${isTarget ? ' title="Marked target"' : ''}></span>`;
      }).join('');
      c.pipStates = '';
    }
    const pipStates = data.guardStates || '';
    if (c.pipStates !== pipStates) {
      c.pipStates = pipStates;
      [...pipsEl.children].forEach((el, i) => {
        el.classList.toggle('alive', data.guardStates[i] !== 'dead');
        el.classList.toggle('dead', data.guardStates[i] === 'dead');
        el.classList.toggle('alerted', data.guardStates[i] === 'alerted');
      });
    }

    // Vitality bar.
    const hpPct = Math.max(0, Math.min(100, (data.hp / data.maxHp) * 100));
    const hpRounded = Math.round(hpPct);
    if (c.hp !== hpRounded) {
      c.hp = hpRounded;
      const fill = this.root.querySelector('#hud-hp-fill');
      fill.style.width = `${hpPct}%`;
      fill.classList.toggle('low', hpPct <= 35);
      const wrap = fill.closest('.hud-vitals');
      if (wrap) wrap.classList.toggle('low', hpPct <= 35);
    }
    setText('hpText', this.root.querySelector('#hud-hp-text'), String(Math.max(0, Math.round(data.hp))));

    // Ability chip.
    const ab = data.ability;
    if (c.abilityId !== ab.id) {
      c.abilityId = ab.id;
      this.root.querySelector('#hud-ability-icon').innerHTML = iconSVG(ab.icon);
      this.root.querySelector('#hud-ability-name').textContent = ab.name;
    }
    const abState = !ab.ready
      ? `COOLDOWN ${ab.cooldown.toFixed(1)}s`
      : ab.active
        ? 'ACTIVE'
        : 'READY · Q';
    setText('abilityState', this.root.querySelector('#hud-ability-state'), abState);
    const coolFrac = ab.cooldownMax > 0 ? Math.min(1, ab.cooldown / ab.cooldownMax) : 0;
    const coolRounded = Math.round(coolFrac * 100);
    if (c.abilityCool !== coolRounded) {
      c.abilityCool = coolRounded;
      const chip = this.root.querySelector('#hud-ability');
      chip.style.setProperty('--cool', String(coolFrac));
      chip.classList.toggle('ready', ab.ready && !ab.active);
      chip.classList.toggle('active', ab.active);
      chip.classList.toggle('cooling', !ab.ready);
    }

    // Prompt line (takedown / strike / vehicle / launch pad / extraction hint).
    const promptEl = this.root.querySelector('#takedown-prompt');
    if (c.promptHtml !== data.promptHtml) {
      c.promptHtml = data.promptHtml;
      if (data.promptHtml) {
        promptEl.innerHTML = data.promptHtml;
        promptEl.classList.remove('hidden');
        promptEl.dataset.kind = data.promptKind || 'takedown';
      } else {
        promptEl.classList.add('hidden');
      }
    }
    if (c.hiddenFlag !== data.isHidden) {
      c.hiddenFlag = data.isHidden;
      hud.classList.toggle('is-hidden', !!data.isHidden);
    }

    // Driving mode: show vehicle touch pad + desktop driving strip + health.
    const driving = !!data.vehicle?.driving;
    if (c.drivingFlag !== driving) {
      c.drivingFlag = driving;
      hud.classList.toggle('driving', driving);
      this.root.classList.toggle('driving', driving);
      this.refs.driveControls?.classList.toggle('hidden', !driving);
      this.refs.touchDriving?.classList.toggle('hidden', !driving);
      const mob = this.root.querySelector('#hud-mobility');
      if (mob) mob.classList.toggle('has-vehicle', driving);
    }
    if (driving) {
      const pct = Math.max(0, Math.min(100, Number(data.vehicle.health ?? 100)));
      const r = Math.round(pct);
      if (c.vehHp !== r) {
        c.vehHp = r;
        const fill = this.root.querySelector('#hud-veh-hp-fill');
        if (fill) {
          fill.style.width = `${pct}%`;
          fill.classList.toggle('low', pct <= 35);
        }
      }
      setText('mobilityLabel', this.root.querySelector('#hud-mobility-label'), data.vehicle.name.toUpperCase());
      setText(
        'mobilityValue',
        this.root.querySelector('#hud-mobility-value'),
        `${data.vehicle.speed} km/h${data.vehicle.boosting ? ' · TURBO' : ''}`,
      );
    }

    if (data.touchInteract) this.setTouchInteractLabel(data.touchInteract);
    if (data.touchJump) this.setTouchJumpLabel(data.touchJump);
    this.updateGuide(data.guide || null);
    this.updateTutorial(data.tutorial || null);
    if (data.minimap) this.renderMinimap(data.minimap);
  }

  resetHudCache() {
    this.cache = { menuCharId: this.cache.menuCharId, minimapLegendSig: this.cache.minimapLegendSig };
    this.refs.guide?.classList.add('hidden');
    this.refs.tutorialCard?.classList.add('hidden');
    this.refs.driveControls?.classList.add('hidden');
    this.refs.touchDriving?.classList.add('hidden');
    this.refs.hud?.classList.remove('driving');
    this.root.classList.remove('driving');
    this.setTouchJumpLabel('JUMP');
    this.setTouchInteractLabel('INTERACT');
  }
}

export { formatTime, formatTimePrecise };
