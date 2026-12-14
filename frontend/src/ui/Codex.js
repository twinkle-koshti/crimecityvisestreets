import { CONFIG } from '../config.js';
import {
  ACHIEVEMENTS,
  levelProgress,
  xpForLevel,
} from '../core/Progression.js';
import {
  STORY_LEVELS,
  CLUE_ERAS,
  UPGRADES,
  CORE_TYPES,
  MAX_STORY_LEVEL,
} from '../core/Campaign.js';

const pct = (n) => `${Math.round(n * 100)}%`;
const esc = (text) =>
  String(text ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[ch]);

function sec(num, title, html) {
  return `
    <section class="codex-sec" id="rule-sec-${num}">
      <h3><span>${num}</span>${title}</h3>
      ${html}
    </section>
  `;
}

function ul(items) {
  return `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;
}

function kv(rows) {
  return `<div class="rule-kv">${rows
    .map(([k, v]) => `<div><label>${k}</label><p>${v}</p></div>`)
    .join('')}</div>`;
}

function pagerShell(prefix, pages, kicker = 'CATEGORY') {
  return `
    <nav class="codex-cats" aria-label="${esc(kicker)} categories">
      ${pages
        .map(
          (p, i) => `<button type="button" data-page-target="${i}" class="${i === 0 ? 'active' : ''}" aria-pressed="${i === 0}">${i + 1}. ${esc(p.title)}</button>`
        )
        .join('')}
    </nav>
    <div class="codex-pager">
      <div class="codex-pager-view">
        ${pages
          .map(
            (p, i) => `
          <section class="codex-sec rule-page" data-page="${i}" id="${prefix}-page-${i + 1}" ${i === 0 ? '' : 'hidden'}>
            <h3><span>${String(i + 1).padStart(2, '0')}</span>${esc(p.title)}</h3>
            ${p.html}
          </section>`
          )
          .join('')}
      </div>
      <div class="codex-pager-foot">
        <button type="button" class="pager-btn" data-page-prev>PREVIOUS</button>
        <span class="page-status" data-page-status>${kicker} 1 / ${pages.length} · ${esc(pages[0].title)}</span>
        <button type="button" class="pager-btn" data-page-next>NEXT</button>
      </div>
    </div>`;
}

function wirePager(el, pages, kicker = 'CATEGORY') {
  const pageEls = [...el.querySelectorAll('.rule-page')];
  const tabs = [...el.querySelectorAll('[data-page-target]')];
  const status = el.querySelector('[data-page-status]');
  const prev = el.querySelector('[data-page-prev]');
  const next = el.querySelector('[data-page-next]');
  if (!pageEls.length || !prev || !next) return;
  let index = 0;

  const show = (target) => {
    index = Math.max(0, Math.min(pageEls.length - 1, target));
    pageEls.forEach((page, i) => {
      page.hidden = i !== index;
      page.classList.toggle('active', i === index);
    });
    tabs.forEach((tab, i) => {
      tab.classList.toggle('active', i === index);
      tab.setAttribute('aria-pressed', String(i === index));
    });
    status.textContent = `${kicker} ${index + 1} / ${pages.length} · ${pages[index].title}`;
    prev.disabled = index === 0;
    next.disabled = index === pages.length - 1;
    const view = el.querySelector('.codex-pager-view');
    if (view) view.scrollTop = 0;
    tabs[index]?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  };

  tabs.forEach((tab) =>
    tab.addEventListener('click', () => show(Number(tab.dataset.pageTarget)))
  );
  prev.addEventListener('click', () => show(index - 1));
  next.addEventListener('click', () => show(index + 1));
  show(0);
  el.classList.add('has-pager');
}

function paginateExistingSections(el, labels, kicker) {
  const honesty = el.querySelector('.ai-honesty');
  const sections = [...el.querySelectorAll(':scope > .codex-sec')];
  const pages = sections.map((section, i) => {
    const clone = section.cloneNode(true);
    clone.querySelector('h3')?.remove();
    return {
      title: labels[i] || section.querySelector('h3')?.textContent?.trim() || `Section ${i + 1}`,
      html: clone.innerHTML,
    };
  });
  el.innerHTML = `${honesty ? honesty.outerHTML : ''}${pagerShell('guide', pages, kicker)}`;
  el.classList.add('has-pager');
  wirePager(el, pages, kicker);
}

// ---------------------------------------------------------------------------
// RULEBOOK
// ---------------------------------------------------------------------------

export function renderRulebook(el) {
  const P = CONFIG.player;
  const C = CONFIG.combat;
  const E = CONFIG.enemy;
  const B = CONFIG.boss;
  const A = CONFIG.companion;
  const D = CONFIG.director;
  const G = CONFIG.progression;

  const levelRows = STORY_LEVELS.map(
    (lvl) => `
      <tr>
        <td><b>${lvl.level}</b></td>
        <td><b>${esc(lvl.title)}</b><br><span class="muted">${esc(lvl.tagline)}</span></td>
        <td>${lvl.steps.map((s) => esc(s.title)).join(' → ')}</td>
        <td>${esc(lvl.optional.text)} <span class="muted">(+${lvl.optional.xp} XP)</span></td>
        <td>+${lvl.rewardXp} XP</td>
      </tr>`
  ).join('');

  const modeCards = [
    {
      title: 'STORY CAMPAIGN',
      rows: [
        ['Objective', 'Clear the 6-level story campaign. Each level teaches a new mechanic and ends with the NEXUS-9 final boss.'],
        [
          'How to start',
          'Pick <b>STORY</b> in the menu, choose any unlocked level (1–6) and press <b>ENTER ARENA</b>, then <b>DEPLOY</b> on the briefing screen.',
        ],
        [
          'How to play',
          'Follow the objective tracker at the top of the screen. Every level is a short chain of mission steps: fight, decide, investigate, manage oxygen or fuse cores. AEGIS can help if enabled.',
        ],
        [
          'Winning condition',
          'Complete every step of the selected level. Clearing a level for the first time unlocks the next level.',
        ],
        [
          'Losing condition',
          'Level 2 fails if the rescue beacon is destroyed. Level 4 fails if oxygen reaches 0. Optional objectives fail if their condition breaks (for example taking damage or dying). On other levels you simply respawn after ' +
            P.respawnSeconds +
            's.',
        ],
        ['Duration', 'No timer — play at your own pace (typically 1–4 minutes per level).'],
        [
          'Rewards',
          `Kill XP (${G.xpPerKill} per Voidbot), step XP shown in the tracker, a first-clear level bonus, an optional-objective bonus and, on Level 5, a permanent fusion upgrade. Replaying a cleared level gives 50% XP and no duplicate bonus.`,
        ],
        [
          'Available abilities',
          'Punch, Bolt, Nova, jump and sprint. Level 4 limits Bolt/Nova with oxygen costs, and Level 5 lets you fuse permanent upgrades.',
        ],
      ],
    },
    {
      title: 'SURVIVAL',
      tag: 'ENDLESS SWARM',
      rows: [
        ['Objective', 'Stay alive against an escalating Voidbot swarm.'],
        ['How to start', 'Pick <b>SURVIVAL</b> and press <b>ENTER ARENA</b>.'],
        [
          'How to play',
          'Enemies keep spawning around the arena. Adaptive difficulty adjusts enemy health, damage, speed and spawn rate. A new wave starts every 30s; the alive-enemy cap grows with the wave. AEGIS assists if enabled.',
        ],
        [
          'Winning condition',
          `Reach 0:00 on the ${CONFIG.modes.survival.seconds}s countdown.`,
        ],
        ['Losing condition', 'There is no hard fail — if you fall you respawn after ' + P.respawnSeconds + 's and the timer keeps running.'],
        ['Duration', `${CONFIG.modes.survival.seconds} seconds (4 minutes).`],
        [
          'Rewards',
          `${G.xpPerKill} XP per Voidbot kill + step reward 150 XP + survival bonus ${G.xpSurvivalComplete} XP + achievements.`,
        ],
        ['Available abilities', 'Punch, Bolt, Nova, jump, sprint (plus AEGIS support).'],
      ],
    },
    {
      title: 'BOSS BATTLE',
      tag: 'DUEL',
      rows: [
        ['Objective', 'Defeat NEXUS-9 through all three combat phases.'],
        ['How to start', 'Pick <b>BOSS BATTLE</b> and press <b>ENTER ARENA</b>.'],
        [
          'How to play',
          'Two Voidbots guard the boss. Watch the telegraphed windups, sidestep slams/charges/nova, and punish NEXUS-9 after it attacks or during its ' +
            B.staggerSeconds +
            's phase-change stagger.',
        ],
        ['Winning condition', `Reduce NEXUS-9 below 0 HP (${B.hp} HP base) and finish the defeat sequence.`],
        ['Losing condition', `No hard fail — you respawn after ${P.respawnSeconds}s while the boss keeps its damage.`],
        ['Duration', 'No timer — until the boss falls.'],
        ['Rewards', `${G.xpBossWin} XP boss reward + ${G.xpPerKill} XP per kill + step XP 200 + achievements (Warden Slayer).`],
        ['Available abilities', 'Punch, Bolt, Nova, jump, sprint (plus AEGIS support).'],
      ],
    },
    {
      title: 'TRAINING',
      tag: 'PRACTICE',
      rows: [
        ['Objective', 'Practice movement, combos and cooldown timings against harmless training dummies.'],
        ['How to start', 'Pick <b>TRAINING</b> and press <b>ENTER ARENA</b>.'],
        [
          'How to play',
          'Four dummies stand in the arena and never attack. Destroyed dummies respawn after ~2.5s. The clock counts down from 3:00.',
        ],
        ['Winning condition', 'The 3:00 clock runs out — the session completes.'],
        ['Losing condition', 'None — dummies deal no damage and there are no enemies.'],
        ['Duration', `${CONFIG.modes.training.seconds} seconds (3 minutes).`],
        [
          'Rewards',
          `Dummy hits give +10 score. If you train for at least 15 seconds you earn ${G.xpTrainingSession} XP.`,
        ],
        ['Available abilities', 'Punch, Bolt, Nova, jump, sprint (plus AEGIS support).'],
      ],
    },
    {
      title: 'MULTIPLAYER',
      tag: 'FRIENDS ROOM · LAN',
      rows: [
        [
          'Objective',
          'Brawl other players connected to the same backend — either as a private Friends Room (up to 4 players, 6-character code) or the classic open Free Brawl.',
        ],
        [
          'How to start a room',
          'Pick <b>MULTIPLAYER</b>, type a nickname and press <b>CREATE ROOM</b>. Share the 6-character code; friends enter it under <b>FRIENDS ROOM</b> and press <b>JOIN ROOM</b>. Everyone toggles <b>READY</b>, then the host presses <b>START MATCH</b>.',
        ],
        [
          'Host controls',
          'The host can start the match once every connected player is ready, reset the room back to the lobby, or kick an offline/trolling player in the lobby.',
        ],
        [
          'Classic free brawl',
          'To keep the original behaviour, picking <b>MULTIPLAYER</b> and pressing <b>ENTER ARENA</b> without joining a room still enters the shared open arena.',
        ],
        [
          'How to play',
          'You share the arena with 3 local Voidbot minions each plus other players. Movement is synced at ' +
            CONFIG.net.sendHz +
            ' updates/s over WebSocket. PvP hits are validated by the server (cooldown and range checks) — server-confirmed hits grant score. AEGIS is disabled in multiplayer.',
        ],
        ['Winning condition', 'Highest score when the 3:00 match timer ends.'],
        ['Losing condition', 'No hard fail — you respawn after ' + P.respawnSeconds + 's.'],
        ['Duration', `${CONFIG.modes.multiplayer.seconds} seconds (3 minutes).`],
        [
          'Rewards',
          'Match score is saved to the Top Commanders leaderboard. Multiplayer matches do not award campaign progression XP or achievements.',
        ],
        [
          'Available abilities',
          'Punch (server-validated melee, 12 dmg, range 2.6, 0.35s cooldown), Nova (server-validated 22 dmg, range 6.0, 4.5s cooldown), Bolt, jump, sprint.',
        ],
      ],
    },
  ];

  const enemyRows = Object.entries(E.personalities)
    .filter(([, conf]) => conf.role !== 'dummy')
    .map(
      ([id, conf]) => `
        <tr>
          <td><b>${esc(conf.label)}</b></td>
          <td>${conf.role === 'dummy' ? 'target' : conf.role}</td>
          <td>${Math.round(E.hp * conf.hp)} HP</td>
          <td>${pct(conf.dodgeChance)} dodge</td>
          <td>${Math.round(conf.retreatHp * 100)}% HP</td>
          <td>${conf.rangedDamage ? `Ranged shot ${conf.rangedDamage} dmg, range ${conf.rangedRange}` : `Melee ~${Math.round(E.damage * conf.damage)} dmg`}</td>
        </tr>`
    )
    .join('');

  const modeHtml = modeCards
    .map(
      (m) => `
      <article class="rule-card">
        <h4>${m.title} ${m.tag ? `<span class="tag-pill">${m.tag}</span>` : ''}</h4>
        ${kv(m.rows)}
      </article>`
    )
    .join('');

  const storyRows = modeCards[0].rows;
  const survivalRows = modeCards[1].rows;
  const bossRows = modeCards[2].rows;
  const trainingRows = modeCards[3].rows;
  const multiplayerRows = modeCards[4].rows;

  const heroRows = CONFIG.heroes
    .map(
      (h) => `<tr><td><b>${esc(h.name)}</b></td><td>${esc(h.role)}</td><td><span class="core-pill" style="--core:#${h.accent.toString(16).padStart(6, '0')}">#${h.accent.toString(16).padStart(6, '0')}</span></td><td>${esc(h.desc)}</td></tr>`
    )
    .join('');

  const pages = [
    {
      title: 'Introduction & Main Objective',
      html: `<p><b>Superhero Arena 3D</b> is a free, local, original 3D arena action game. You play as one of three original cartoon heroes — <b>Blaze</b> (Flame Striker), <b>Volt</b> (Storm Scout) or <b>Nova</b> (Cosmic Guardian) — in a neon arena full of smart Voidbots, the three-phase boss NEXUS-9 and AEGIS, a cute floating AI companion.</p>
      <h4>MAIN OBJECTIVE</h4>
      ${ul([
        '<b>Story:</b> clear all six campaign levels and defeat NEXUS-9 to become Arena Champion.',
        '<b>Survival:</b> survive four minutes of escalating waves.',
        '<b>Boss Battle:</b> defeat NEXUS-9 through its three combat phases.',
        '<b>Training:</b> learn movement, aiming and cooldowns against harmless dummies.',
        '<b>Multiplayer:</b> create or join a 6-character Friends Room (up to 4 players) or use the open Free Brawl.',
        'Earn XP, level up, unlock permanent upgrades and collect achievements along the way.',
      ])}
      <p>Everything runs in your browser with Three.js and a small local Python (FastAPI + SQLite) server for profiles, leaderboards, a trained advisory ML model, data analytics and LAN multiplayer. No account, paid service or cloud AI is used.</p>
      <p class="muted">All realtime gameplay AI is local, rule-based code. A separate, honestly-labelled ML advisory model (trained on synthetic data) suggests the next run's difficulty and is documented in the AI LAB screen and AI Guide.</p>`,
    },
    {
      title: 'Hero Selection',
      html: `<p>Pick a hero card in the main menu before pressing <b>ENTER ARENA</b>. The selected card is highlighted and each hero has an original cartoon portrait.</p>
      <div class="table-wrap"><table class="rule-table"><thead><tr><th>Hero</th><th>Role label</th><th>Accent</th><th>Identity</th></tr></thead><tbody>${heroRows}</tbody></table></div>
      <p>Hero choice changes the cartoon model, colours, costume details and energy accent. All three heroes share the same <b>${P.maxHp} HP</b>, movement speeds, punch, bolt and Nova cooldowns and damage.</p>
      <p class="muted">Heroes, AEGIS and all 3D assets are original procedural/modelled-in-code designs. No copyrighted characters are used.</p>`,
    },
    {
      title: 'PC Controls',
      html: `<div class="two-col">
        <div><h4>MOVEMENT</h4>${ul([
          '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrow keys — move (' + P.walkSpeed + ' u/s)',
          '<kbd>Shift</kbd> — sprint (' + P.runSpeed + ' u/s)',
          '<kbd>Space</kbd> — jump (speed ' + P.jumpSpeed + ')',
          'Mouse — look (click the arena once to lock the pointer)',
          '<kbd>Esc</kbd> — pause / release mouse',
        ])}</div>
        <div><h4>COMBAT</h4>${ul([
          '<kbd>LMB</kbd> — Punch (after pointer lock)',
          '<kbd>RMB</kbd> or <kbd>Q</kbd> — Energy Bolt',
          '<kbd>F</kbd> — Nova shockwave',
          'Bolt softly auto-aims at the nearest target in front',
          'Cooldown cards (PUNCH / BOLT / NOVA) show readiness',
        ])}</div>
      </div>
      <p class="muted">The first left click locks the mouse; after that, left click punches. Press Esc to pause.</p>`,
    },
    {
      title: 'Mobile Controls',
      html: `${ul([
        '<b>Left joystick</b> — move; push it to the edge to sprint automatically.',
        '<b>Drag anywhere on the 3D view</b> — rotate the camera.',
        '<b>JUMP</b>, <b>PUNCH</b>, <b>BOLT</b>, <b>NOVA</b> — on-screen action buttons.',
        'The layout respects phone safe areas (notch / home bar).',
        'Story briefings, decisions, fusion screens and menus use large touch targets.',
        'Touch controls appear automatically on coarse-pointer devices; all menus also work with touch on any device.',
        'The whole app stays inside one viewport: panels scroll internally instead of scrolling the page.',
      ])}`,
    },
    {
      title: 'Combat & Abilities',
      html: `<div class="table-wrap"><table class="rule-table">
        <thead><tr><th>Ability</th><th>Input</th><th>Damage</th><th>Cooldown</th><th>Range / Details</th></tr></thead>
        <tbody>
          <tr><td><b>Punch</b></td><td>LMB / PUNCH</td><td>${C.melee.damage}</td><td>${C.melee.cooldown}s</td><td>${C.melee.range} u cone (${pct(C.melee.arc / (Math.PI * 2))} of a circle ≈ 117° arc)</td></tr>
          <tr><td><b>Energy Bolt</b></td><td>RMB, Q / BOLT</td><td>${C.projectile.damage}</td><td>${C.projectile.cooldown}s</td><td>Projectile speed ${C.projectile.speed}, lives ${C.projectile.life}s, soft auto-aim</td></tr>
          <tr><td><b>Nova Shockwave</b></td><td>F / NOVA</td><td>${C.special.damage}</td><td>${C.special.cooldown}s</td><td>${C.special.radius} u radius around you</td></tr>
          <tr><td><b>Jump</b></td><td>Space / JUMP</td><td>—</td><td>—</td><td>Jump speed ${P.jumpSpeed}, gravity ${P.gravity}</td></tr>
          <tr><td><b>Sprint</b></td><td>Shift / full joystick</td><td>—</td><td>—</td><td>${P.walkSpeed} → ${P.runSpeed} u/s</td></tr>
        </tbody>
      </table></div>
      <p>Every enemy melee hit is telegraphed by a windup (${E.windup}s for base Voidbots). Step out of range or sprint sideways. Attacking nearby enemies can trigger their dodge roll, so vary punch, bolt and Nova.</p>
      <p>Fusion upgrades from Story Level 5 can raise punch damage (+20%), cut bolt cooldown (−20%), grow Nova radius (+20%) or add +15 max HP.</p>`,
    },
    {
      title: 'Health, Death & Respawn',
      html: `${ul([
        `You start with <b>${P.maxHp} HP</b>. With the Nano Plating fusion upgrade your maximum becomes ${P.maxHp + 15} HP.`,
        `When HP reaches 0 you respawn after <b>${P.respawnSeconds}s</b> with <b>${P.invulnSeconds}s</b> of invulnerability.`,
        'The bottom-left HP bar and number show your current health. A red damage flash and vignette warn you when hit.',
        'Enemy melee, Void Seer/Arc bolts, boss slams, volleys, charges and nova deal damage. Level 4 also fails if oxygen reaches 0.',
        `AEGIS can heal you for <b>${A.healAmount} HP</b> when your HP is at or below <b>${pct(A.healAt)}</b>, once every ${A.healCooldown}s.`,
        'Level 2 fails if the rescue beacon is destroyed. Optional objectives can fail after taking damage or dying.',
        'In Multiplayer you also respawn after ' + P.respawnSeconds + 's; PvP damage and KO scoring are server-validated.',
        'Training dummies deal no damage, so Training has no losing condition.',
      ])}`,
    },
    {
      title: 'Story Mode Rules',
      html: `${kv(storyRows)}
      <h4>CAMPAIGN LEVEL GUIDE</h4>
      <div class="table-wrap"><table class="rule-table">
        <thead><tr><th>Lv</th><th>Level</th><th>Mission steps</th><th>Optional objective</th><th>First-clear bonus</th></tr></thead>
        <tbody>${levelRows}</tbody>
      </table></div>
      <p><b>Level 2 decision:</b> reinforce the beacon (+120 HP) or chase the raiders (+60 XP, 2 extra enemies). <b>Level 4 decision:</b> vent the cargo bay (+25 oxygen, 2 extra enemies) or seal the bulkhead (no breach, +15 XP). <b>Level 3:</b> ${CLUE_ERAS.length} time periods with 2 clues each.</p>
      <p><b>Replay policy:</b> a cleared level gives 50% run XP, no duplicate first-clear bonus and no new unlock. An owned fusion recipe can still be refined once per run for +40 XP.</p>`,
    },
    {
      title: 'Survival Mode Rules',
      html: `${kv(survivalRows)}
      <p>Waves advance every <b>30 seconds</b>. The alive-enemy cap grows with the wave, and the local Adaptive Director slowly adjusts enemy health, damage, speed and spawn interval inside its safe bounds.</p>
      <p class="muted">There is no hard fail: falling in battle only costs respawn time while the match clock keeps running.</p>`,
    },
    {
      title: 'Boss Battle Rules',
      html: `${kv(bossRows)}
      <h4>NEXUS-9 PHASES</h4>
      <div class="table-wrap"><table class="rule-table">
        <thead><tr><th>Phase</th><th>Health</th><th>Speed</th><th>Attack speed</th><th>Unlocks / behavior</th></tr></thead>
        <tbody>
          <tr><td><b>1</b></td><td>${pct(1)} → ${pct(B.phaseThresholds[0])}</td><td>×1.0</td><td>×1.0</td><td>Slam, Volley, Charge</td></tr>
          <tr><td><b>2</b></td><td>${pct(B.phaseThresholds[0])} → ${pct(B.phaseThresholds[1])}</td><td>×1.15</td><td>×0.88 (faster)</td><td>Adds Nova shockwave and Voidbot Summon</td></tr>
          <tr><td><b>3</b></td><td>${pct(B.phaseThresholds[1])} → 0%</td><td>×1.3</td><td>×0.74 (fastest)</td><td>All attacks, highest dodge chance, more summons</td></tr>
        </tbody>
      </table></div>
      <div class="two-col">
        <div><h4>ATTACKS</h4>${ul([
          `<b>Slam</b> — ${B.slam.windup}s windup, ${B.slam.radius} u radius, ${B.slam.damage} dmg, ${B.slam.cooldown}s cooldown.`,
          `<b>Volley</b> — ${B.volley.windup}s windup, ${B.volley.shots} shots in a spread, ${B.volley.damage} dmg each, ${B.volley.cooldown}s cooldown.`,
          `<b>Charge</b> — ${B.charge.windup}s windup, dashes at speed ${B.charge.speed} for up to ${B.charge.maxTime}s, ${B.charge.damage} dmg, ${B.charge.cooldown}s cooldown.`,
          `<b>Nova</b> (Phase 2+) — ${B.nova.windup}s windup, ${B.nova.radius} u radius, ${B.nova.damage} dmg, ${B.nova.cooldown}s cooldown.`,
          `<b>Summon</b> (Phase 2+) — calls ${B.summon.count} Voidbots, ${B.summon.cooldown}s cooldown.`,
        ])}</div>
        <div><h4>COUNTERS</h4>${ul([
          `Each phase change triggers a <b>${B.staggerSeconds}s stagger</b> — your best free-damage window.`,
          `NEXUS-9 can sidestep attacks within 7 u (base ${pct(B.dodgeChance)} + style/phase bonuses) and counter with a fast slam.`,
          'Its local style tracker counts melee vs ranged attacks and close-range time. Ranged-heavy players get charged; melee-heavy players get volleys and novas.',
          'Attack after the boss finishes an attack, and leave the red/telegraph area during windups.',
        ])}</div>
      </div>`,
    },
    {
      title: 'Training Mode Rules',
      html: `${kv(trainingRows)}
      <p>Dummies never move or attack, and destroyed dummies respawn after about 2.5 seconds. Use this mode to learn punch range, bolt travel time, Nova radius and cooldown timing.</p>`,
    },
    {
      title: 'Multiplayer Rules',
      html: `${kv(multiplayerRows)}
      <h4>FRIENDS ROOM FLOW</h4>
      ${ul([
        'Room codes are <b>6 characters</b> (letters + digits, no confusing 0/O/1/I). Maximum <b>4 players</b> per room.',
        'The server is authoritative for joining, ready state, kick, room start, PvP hits and score. Invalid actions return a visible room error.',
        '<b>Ready / Unready</b> is toggled per player; the host can start only when every connected player is ready.',
        'If a player disconnects mid-room they keep their slot for a <b>20 second grace period</b> and the client auto-reconnects with a saved session token. After the grace period the room cleans up the player.',
        'Empty rooms are removed by a background cleanup task; the host returning to the lobby sends everyone back.',
      ])}
      <h4>CONNECTION & FAIR PLAY</h4>
      ${ul([
        'Players connect through the local WebSocket server on port 8000. The HUD shows ONLINE and the player count.',
        'Same-computer testing: open two browser tabs. LAN testing: open the game on another device using your PC LAN IP (e.g. <code>http://192.168.x.x:5173</code> with backend on port 8000 reachable).',
        '<b>Internet play</b> requires the FastAPI backend to be publicly reachable (for example a free tunnel or hosting you set up yourself) — it does not work while the backend only listens on localhost. No paid matchmaking service is used.',
        'Each client predicts its own hero and interpolates remote heroes; positions are sent at ' + CONFIG.net.sendHz + ' updates/s.',
        'The server rate-limits updates and rejects impossible movement speed.',
        'PvP attacks are server-validated: Punch 12 dmg within 2.6 u (0.35s cooldown), Nova 22 dmg within 6.0 u (4.5s cooldown). The server applies damage, broadcasts pvphit and grants score for confirmed hits plus a KO bonus.',
        'Bolt projectiles and local minion damage are simulated per client; Voidbot hits on other players are not synced.',
        'AEGIS, campaign missions and adaptive difficulty are disabled in multiplayer.',
        'Matches last 3 minutes; scores are saved to the shared Top Commanders leaderboard.',
      ])}`,
    },
    {
      title: 'XP, Levels & Progression',
      html: `<p>XP is saved locally in your browser (<code>arena.progress.v2</code>) and synced to the SQLite backend (<code>progress</code> table) when the backend is reachable. Progress restores after reload and merges with server values.</p>
      <p><b>Level formula:</b> <code>Level = 1 + floor(sqrt(XP / ${G.levelXpBase}))</code>. XP needed for level L is <code>${G.levelXpBase} × (L−1)²</code>. Level 2 needs ${xpForLevel(2)} XP, Level 3 ${xpForLevel(3)}, Level 4 ${xpForLevel(4)}, Level 5 ${xpForLevel(5)}.</p>
      <div class="two-col">
        <div><h4>XP SOURCES</h4>${ul([
          `Voidbot kill: <b>+${G.xpPerKill} XP</b>`,
          'Story step XP: shown on each briefing and in the objective tracker',
          'Story first-clear bonus: +60 (L1) to +200 (L6) XP',
          'Optional objective bonus: +30 to +80 XP',
          'Boss defeat: +' + G.xpBossWin + ' XP',
          'Survival completion: +' + G.xpSurvivalComplete + ' XP',
          'Training session of at least 15s: +' + G.xpTrainingSession + ' XP',
          'Multiplayer: no progression XP',
        ])}</div>
        <div><h4>RULES</h4>${ul([
          'The HUD XP bar shows live XP including the current run; a LEVEL UP toast appears mid-run.',
          'Level-up notifications also appear on the results screen.',
          'Replaying a cleared Story level gives 50% XP and no duplicate first-clear bonus or unlock.',
          'Step and optional missions are recorded once per run; achievements unlock once.',
          'Level unlocks and upgrades are stored in SQLite and persist across reloads.',
        ])}</div>
      </div>`,
    },
    {
      title: 'Cores, Fusion & Upgrades',
      html: `<p>In Story Level 5, variant Voidbots drop three core types: <b>Ember</b>, <b>Arc</b> and <b>Void</b>. Defeat variants, walk over the glowing drops and collect 4 cores for the fusion chamber.</p>
      <div class="table-wrap"><table class="rule-table">
        <thead><tr><th>Upgrade</th><th>Recipe</th><th>Effect (permanent)</th></tr></thead>
        <tbody>${UPGRADES.map(
          (u) =>
            `<tr><td><b>${esc(u.name)}</b></td><td>${u.cores
              .map((c) => `<span class="core-pill" style="--core:${CORE_TYPES[c].css}">${CORE_TYPES[c].name}</span>`)
              .join(' + ')}</td><td>${esc(u.desc)}</td></tr>`
        ).join('')}</tbody>
      </table></div>
      <p>Any 4 collected cores are guaranteed to contain a craftable pair. Fusing a new recipe unlocks a permanent upgrade; fusing an owned recipe again refines it for <b>+40 XP</b>. Upgrades are stored in SQLite (<code>player_upgrades</code>) and apply to every future run.</p>
      <p class="muted">Level 5 flow: collect cores → choose a fusion → destroy 5 remaining variants. The optional objective is completing the lab without dying.</p>`,
    },
    {
      title: 'Achievements & Victory Conditions',
      html: `<div class="two-col">
        <div><h4>VICTORY CONDITIONS</h4>${ul([
          'Story: complete every step of the selected level; Level 6 ends with the NEXUS-9 defeat sequence.',
          'Survival: reach 0:00 on the four-minute countdown.',
          'Boss Battle: reduce NEXUS-9 to 0 HP through all three phases.',
          'Training: let the 3:00 session clock run out.',
          'Multiplayer: highest score when the 3:00 match timer ends.',
        ])}</div>
        <div><h4>SCORING & RESULTS</h4>${ul([
          `Voidbot defeat: +${E.scoreValue} score`,
          `NEXUS-9 defeat: +${B.scoreValue} score`,
          'Training dummy hit: +10 score',
          'Multiplayer PvP: server grants score per confirmed hit plus a KO bonus',
          'Results show title, score, kills, time, XP, bonus badges, achievements, leaderboard and next-level button.',
        ])}</div>
      </div>
      <h4>ACHIEVEMENTS (${ACHIEVEMENTS.length})</h4>
      <div class="ach-grid">${ACHIEVEMENTS.map(
        (a) => `<div class="ach-card"><b>${esc(a.title)}</b><span>${esc(a.desc)}</span></div>`
      ).join('')}</div>
      <h4>BEGINNER TIPS</h4>
      ${ul([
        'Start with Story Level 1 or Training to learn punch range and bolt cooldown.',
        'Watch enemy windups and strafe sideways to avoid telegraphed hits.',
        'Save Nova for groups or to break a boss phase — it has a ' + C.special.cooldown + 's cooldown.',
        'In Level 4, Punch is free; bolts cost 2 O2, Nova 5 O2, and kills restore 6 O2.',
        'In Level 5, 4 cores always guarantee a fusion; choose the upgrade that covers your weak spot.',
        'Against NEXUS-9, punish after its attacks and during the phase-change stagger.',
      ])}`,
    },
  ];

  el.innerHTML = pagerShell('rule', pages, 'RULEBOOK');
  wirePager(el, pages, 'RULEBOOK');
}

// ---------------------------------------------------------------------------
// AI GUIDE
// ---------------------------------------------------------------------------

function flow(states) {
  return `<div class="ai-flow">${states
    .map((s, i) => `${i ? '<span class="ai-arrow">→</span>' : ''}<span class="state-chip">${s}</span>`)
    .join('')}</div>`;
}

export function renderAiGuide(el) {
  const E = CONFIG.enemy;
  const B = CONFIG.boss;
  const A = CONFIG.companion;
  const D = CONFIG.director;

  const html = `
    <div class="ai-honesty">
      <b>Honest note:</b> All realtime gameplay AI in Superhero Arena 3D is <b>local, rule-based decision code</b> —
      finite state machines, threshold checks and a small bounded difficulty controller that runs inside your browser.
      It is <b>not</b> a cloud LLM, makes <b>zero</b> network or API calls during combat, and works fully offline.
      A separate <b>real machine-learning model</b> (scikit-learn Logistic Regression trained on a clearly-labelled
      <b>synthetic</b> dataset) only produces an <b>advisory</b> next-run difficulty suggestion through FastAPI; it never
      controls realtime combat or multiplayer outcomes. See section 5 and the <b>AI LAB</b> screen for the pipeline,
      metrics and live analytics dashboard.
    </div>

    <section class="codex-sec">
      <h3><span>1</span>VOIDBOT AI — Local State Machine</h3>
      <p>Each Voidbot runs the same finite state machine; its personality changes stats, ranges and probabilities.</p>
      ${flow(['PATROL', 'CHASE', 'STRAFE', 'WINDUP', 'HIT', 'RETREAT', 'DODGE', 'BACKOFF'])}
      <div class="two-col">
        <div><h4>STATE EXPLANATIONS</h4>${ul([
          `<b>patrol</b> — wanders around its spawn anchor when no player is within ${E.detectRange} u.`,
          '<b>chase</b> — moves toward the player (or the beacon when a protect mission marks it as a targeter).',
          '<b>strafe</b> — circles at attack distance while its attack cooldown ticks down; keeps melee pressure without clumping.',
          `<b>windup</b> — pauses to telegraph an attack for ${E.windup}s (melee) or the ranged windup; group tokens limit concurrent windups.`,
          '<b>retreat</b> — after losing a fight or dropping below its retreat HP threshold, backs away briefly to reset spacing.',
          `<b>dodge</b> — when you attack within 6.5 u, rolls its dodge chance for a 0.22s sideways dash (${E.dodgeSpeed} u/s, ${E.dodgeCooldown}s cooldown). A dodge flash shows it worked.`,
          '<b>backoff</b> — briefly steps away after landing an attack so fights stay readable.',
          '<b>dummy</b> — training dummies stay idle and never damage you.',
        ])}</div>
        <div><h4>GROUP BEHAVIOR</h4>${ul([
          'Shared <b>attack tokens</b>: only one melee enemy and one ranged enemy may wind up at the same time, so numbers create pressure without unavoidable damage.',
          'Pairwise separation keeps Voidbots from stacking into one point.',
          'Spawn cap per mode: Story elimination scales with remaining targets (max 7), Survival uses min(9, 3 + wave), Boss keeps up to 4 adds.',
          'Adaptive difficulty scales enemy HP, damage and speed before it changes spawn rate.',
          'Ranged Void Seers (and Arc Variants) fire projectiles with an aim error so moving targets can sidestep.',
        ])}</div>
      </div>
    </section>

    <section class="codex-sec">
      <h3><span>2</span>NEXUS-9 BOSS AI</h3>
      ${flow(['APPROACH', 'STRAFE', 'WINDUP', 'CHARGE', 'STAGGER', 'DEAD'])}
      <div class="two-col">
        <div><h4>PHASE & ATTACK SELECTION</h4>${ul([
          `Three phases split at <b>${pct(1 - B.phaseThresholds[0])}</b> and <b>${pct(1 - B.phaseThresholds[1])}</b> of its ${B.hp} HP.`,
          'Every attack begins with a visible windup (arms raise, core brightens) so you can react.',
          'Attack priority is threshold-based: Summon/Nova unlock from Phase 2 when their cooldowns are ready and you are close (≤ 8.5 u for Nova); Charge is preferred when you are far (> 7.5 u); Volley when you are far and favour melee; Slam when you are within 4.6 u.',
          'The boss tracks distance every frame (target position) and circles at ~5.6 u if you are melee-heavy, ~3.6 u if ranged-heavy.',
          `Phase 2+ adds Nova (${B.nova.radius} u) and Summon (${B.summon.count} Voidbots); Phase 3 increases chase speed ×1.3 and cuts attack cooldowns to 74%.`,
        ])}</div>
        <div><h4>DODGE, COUNTER & ADAPTATION</h4>${ul([
          `When you attack within 7 u the boss may sidestep (base ${pct(B.dodgeChance)} + up to 18% for melee style + 6% per phase above 1) and queue a fast counter-slam.`,
          'Its style tracker counts your melee/special vs ranged attacks and close-range time. This is a small local counter, not a trained model.',
          `Phase transitions add a ${B.staggerSeconds}s stagger where it cannot dodge or attack — your best damage window.`,
          'Health bar in the HUD shows hull % and 3 phase pips; the 3D health bar floats above the boss.',
          'On death it collapses over 2 seconds and grants the boss bonus.',
        ])}</div>
      </div>
    </section>

    <section class="codex-sec">
      <h3><span>3</span>AEGIS COMPANION AI</h3>
      ${flow(['FOLLOW', 'ENGAGE', 'HEAL', 'DOWN', 'REBOOT'])}
      ${ul([
        `<b>Following:</b> stays near you (${A.followDistance} u); if you get more than 18 u away it snaps back beside you.`,
        `<b>Enemy detection:</b> scans live enemies and the boss for the closest target within ${A.attackRange} u, moves toward firing position and shoots a bolt every ${A.attackCooldown}s for ${A.damage} dmg.`,
        `<b>Low-health assistance:</b> checks your HP ratio each frame. At ≤ ${pct(A.healAt)} it triggers a repair pulse (+${A.healAmount} HP) if its ${A.healCooldown}s heal cooldown is ready, and announces it on the radio.`,
        `<b>Down & reboot:</b> AEGIS has ${A.hp} HP. If enemies shoot it down (DOWN state) it spins out and reboots beside you after ${A.respawnSeconds}s.`,
        '<b>Contextual warnings:</b> radio lines are rate-limited by a ' + A.speechCooldown + 's speech cooldown; important lines (heal, reboot, mission start) use priority so they are never skipped.',
        'AEGIS is disabled in Multiplayer and can be toggled off in the menu.',
      ])}
    </section>

    <section class="codex-sec">
      <h3><span>4</span>ADAPTIVE DIFFICULTY DIRECTOR</h3>
      <p>In Story, Survival and Boss modes a local <b>Director</b> samples your performance every <b>${D.sampleSeconds} seconds</b> and slowly moves a single difficulty scalar between <b>${D.min}</b> and <b>${D.max}</b>.</p>
      <div class="formula-box">
        performance = HP ratio × 0.45 + min(killRate × 25, 0.35) − deaths × 0.12 − min(damageRate × 1.2, 0.35) + 0.25<br>
        target = clamp(min + performance × (max − min) + (wave − 1) × 0.015)<br>
        difficulty moves toward target by at most <b>${D.maxStepPerSecond} per second</b>
      </div>
      ${ul([
        `<b>Inputs analyzed:</b> current HP ratio, kills in the window, deaths in the window, damage taken in the window and the Survival wave number.`,
        `<b>What it changes:</b> enemy HP = 0.82 + 0.18 × difficulty, enemy damage = 0.80 + 0.20 × difficulty, enemy speed = 0.94 + 0.08 × difficulty, spawn interval = ${E.spawnInterval} / (0.85 + 0.30 × difficulty).`,
        '<b>Wave changes (Survival):</b> wave increments every 30s, adds pressure via the wave term and raises the alive-enemy cap (min(9, 3 + wave)).',
        '<b>Fairness guard:</b> because it moves at most ' + D.maxStepPerSecond + ' per second, difficulty can never jump instantly. Training and Multiplayer disable adaptive scaling; Story, Survival and Boss Battle enable it.',
      ])}
      <p class="muted">The current difficulty value is readable in the browser console via <code>window.__arena.match.director.difficulty</code> if you want to verify it.</p>
    </section>

    <section class="codex-sec">
      <h3><span>5</span>MACHINE LEARNING ADVISORY MODEL</h3>
      <p>A genuine Python ML pipeline lives in <code>backend/ml/</code> and <code>backend/app/ml/</code>. It is intentionally <b>separate</b> from realtime combat AI.</p>
      <div class="two-col">
        <div><h4>PIPELINE</h4>${ul([
          '<b>Dataset:</b> 1200 synthetic gameplay profiles generated with a fixed seed (42) by <code>ml/generate_data.py</code>. It is labelled <code>SYNTHETIC_GENERATED_DATASET_NOT_REAL_PLAYER_DATA</code> — never presented as real player data.',
          '<b>Features (8):</b> player_level, kills, deaths, accuracy, avg_survival_s, mission_completion_rate, damage_received, ability_usage_per_min.',
          '<b>Labels:</b> advisory difficulty class easy / standard / hard, mapped to multipliers 0.85 / 1.0 / 1.15.',
          '<b>Training:</b> <code>ml/train_model.py</code> compares a scaled LogisticRegression pipeline against RandomForest with 5-fold cross-validation, then evaluates the winner on a stratified 80/20 held-out split (960 train / 240 test).',
        ])}</div>
        <div><h4>HONEST METRICS & USE</h4>${ul([
          '<b>Selected model:</b> Logistic Regression (model_version 1.0.0), saved locally as <code>difficulty_model.joblib</code>.',
          '<b>Held-out test (synthetic data):</b> accuracy 0.90, balanced accuracy 0.8996, macro F1 0.9002.',
          '<b>Cross-validation:</b> LogisticRegression accuracy 0.9135 ± 0.0303; RandomForest 0.8823 ± 0.0301.',
          '<b>Inference:</b> FastAPI calls the Python inference module. If the joblib file is missing or corrupt, it safely returns a documented rule-based fallback heuristic (never crashes).',
          '<b>Advisory only:</b> predictions appear on the results screen and AI LAB — they recommend the next run difficulty and never control combat or multiplayer.',
        ])}</div>
      </div>
      <p class="muted">Endpoints: <code>GET /api/ml/info</code>, <code>POST /api/ml/predict</code>, <code>GET /api/ml/recommend/{player_key}</code>, <code>GET /api/analytics/summary</code>, <code>GET /api/analytics/csv</code>, <code>GET /api/analytics/chart/{name}.png</code>. Open <b>AI LAB</b> in the menu for the full documentation page, charts and CSV export.</p>
    </section>
  `;
  el.innerHTML = html;
  paginateExistingSections(
    el,
    ['Voidbot AI', 'NEXUS-9 Boss AI', 'AEGIS Companion AI', 'Adaptive Difficulty Director', 'ML Advisory Model'],
    'AI SYSTEM'
  );
}

// ---------------------------------------------------------------------------
// PROGRESSION SCREEN
// ---------------------------------------------------------------------------

export function renderProgress(el, data = {}) {
  const progression = data.progression;
  if (!progression) {
    el.innerHTML = '<p>No profile loaded yet. Play a run to start earning XP.</p>';
    return;
  }
  const xp = progression.xp;
  const info = levelProgress(xp);
  const completed = new Set(progression.completedLevels);
  const unlockedLevel = progression.storyChapter;
  const upgrades = new Set(progression.upgrades);
  const server = data.serverProfile || null;
  const recentMissions = server?.recent_missions || [];
  const localHistory = progression.history || [];

  const levelCards = STORY_LEVELS.map((lvl) => {
    const isDone = completed.has(lvl.level);
    const isUnlocked = lvl.level <= unlockedLevel;
    const status = isDone ? 'COMPLETED' : isUnlocked ? 'UNLOCKED' : 'LOCKED';
    return `
      <div class="progress-level ${isDone ? 'done' : isUnlocked ? 'open' : 'locked'}">
        <div class="pl-head"><b>${lvl.level}</b><span>${status}</span></div>
        <h4>${esc(lvl.title)}</h4>
        <p>${esc(lvl.tagline)}</p>
        <small>Clear bonus +${lvl.rewardXp} XP · Optional +${lvl.optional.xp} XP</small>
      </div>`;
  }).join('');

  const upgradeCards = UPGRADES.map((u) => {
    const owned = upgrades.has(u.id);
    return `
      <div class="upgrade-card ${owned ? 'owned' : ''}">
        <div class="up-head"><b>${esc(u.name)}</b><span>${owned ? 'UNLOCKED' : 'LOCKED'}</span></div>
        <p>${esc(u.desc)}</p>
        <small>${u.cores.map((c) => `<span class="core-pill" style="--core:${CORE_TYPES[c].css}">${CORE_TYPES[c].name}</span>`).join(' + ')}</small>
      </div>`;
  }).join('');

  const achievementCards = ACHIEVEMENTS.map((a) => {
    const owned = progression.hasAchievement(a.id);
    return `
      <div class="ach-card ${owned ? 'owned' : ''}">
        <b>${owned ? '[OWNED] ' : ''}${esc(a.title)}</b>
        <span>${esc(a.desc)}</span>
      </div>`;
  }).join('');

  let historyHtml = '';
  if (recentMissions.length) {
    historyHtml = `<ul class="history-list">${recentMissions
      .slice(0, 10)
      .map(
        (m) => `
        <li>
          <span class="h-mode">${esc(String(m.mode || '').toUpperCase())}${m.mode === 'story' ? ` · LV ${m.level ?? 1}` : ''}</span>
          <b>${esc(m.title)}</b>
          <i>+${m.xp} XP</i>
          <small>${esc(String(m.created_at || '').slice(0, 10))}</small>
        </li>`
      )
      .join('')}</ul>`;
  } else if (localHistory.length) {
    historyHtml = `<ul class="history-list">${localHistory
      .slice(0, 10)
      .map(
        (h) => `
        <li>
          <span class="h-mode">${esc(String(h.mode || '').toUpperCase())}${h.level ? ` · LV ${h.level}` : ''}${h.win === false ? ' · FAILED' : ''}</span>
          <b>${esc(h.title || h.mode)}</b>
          <i>+${h.xp ?? 0} XP</i>
          <small>${esc(String(h.at || '').slice(0, 10))}</small>
        </li>`
      )
      .join('')}</ul>`;
  } else {
    historyHtml = '<p class="muted">No missions recorded yet. Finish a run to build your history.</p>';
  }

  el.innerHTML = `
    <div class="progress-hero">
      <div class="prog-level-badge">
        <label>LEVEL</label>
        <b>${info.level}</b>
      </div>
      <div class="prog-xp">
        <div class="prog-xp-row">
          <span>${Math.round(xp)} XP</span>
          <span>${Math.round(info.next - xp)} XP to Level ${info.level + 1}</span>
        </div>
        <div class="prog-bar"><i style="width:${Math.round(info.frac * 100)}%"></i></div>
        <div class="prog-stats">
          <span><b>${progression.missionsCompleted}</b> missions completed</span>
          <span><b>${progression.bossWins}</b> boss wins</span>
          <span><b>${progression.completedLevels.length}/${MAX_STORY_LEVEL}</b> story levels</span>
          <span><b>${ACHIEVEMENTS.filter((a) => progression.hasAchievement(a.id)).length}/${ACHIEVEMENTS.length}</b> achievements</span>
        </div>
      </div>
    </div>

    <section class="codex-sec">
      <h3><span>01</span>STORY CAMPAIGN</h3>
      <div class="progress-levels">${levelCards}</div>
    </section>

    <section class="codex-sec">
      <h3><span>02</span>UNLOCKABLE UPGRADES</h3>
      <div class="upgrade-grid">${upgradeCards}</div>
      <p class="muted">Upgrades are unlocked by fusing enemy cores in Story Level 5 and persist on this profile (SQLite + local).</p>
    </section>

    <section class="codex-sec">
      <h3><span>03</span>ACHIEVEMENTS</h3>
      <div class="ach-grid">${achievementCards}</div>
    </section>

    <section class="codex-sec">
      <h3><span>04</span>MISSION HISTORY</h3>
      ${historyHtml}
    </section>
  `;
}
