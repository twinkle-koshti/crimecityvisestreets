import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MISSION_CONFIGS,
  MISSION_COUNT,
  REGIONS,
  REGIONS as REGION_LIST,
  REGION_THEMES,
  getLevel,
  getLevelConfig,
  clearLevelCache,
  tileCounts,
  levelLootValues,
  normalizePlayerProfile,
  objectiveLabel,
  objectiveSummary,
} from '../src/levels.js';
import { CHARACTERS, GUARD_TYPES, TAKEDOWN_RANGE, API_BASE, WS_URL, normalizeApiBase, resolveApiBase, toWebSocketUrl } from '../src/config.js';
import { GridPathfinder } from '../src/pathfinding.js';
import {
  resolveCircle,
  segmentHitsAabb,
  losBlocked,
  raycast2D,
  angleDiff,
  damp,
} from '../src/geometry.js';

const LEVELS = MISSION_CONFIGS.map((cfg) => getLevel(cfg.id));

function buildColliders(level, tileSize = 2.0) {
  const rows = level.map.length;
  const cols = level.map[0].length;
  const colliders = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ch = level.map[r][c];
      if (ch !== '#' && ch !== 'C') continue;
      colliders.push({
        minX: (c - cfgHalf(cols)) * tileSize - tileSize / 2,
        maxX: (c - cfgHalf(cols)) * tileSize + tileSize / 2,
        minZ: (r - cfgHalf(rows)) * tileSize - tileSize / 2,
        maxZ: (r - cfgHalf(rows)) * tileSize + tileSize / 2,
        type: ch,
      });
    }
  }
  return colliders;
}

function cfgHalf(n) {
  return (n - 1) / 2;
}

function bfsReachable(level) {
  const rows = level.map.length;
  const cols = level.map[0].length;
  let start = null;
  for (let r = 0; r < rows; r++) {
    const c = level.map[r].indexOf('S');
    if (c >= 0) start = [c, r];
  }
  const seen = new Set();
  const queue = [start];
  seen.add(`${start[0]},${start[1]}`);
  for (let head = 0; head < queue.length; head++) {
    const [c, r] = queue[head];
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      const ch = level.map[nr][nc];
      if (ch === '#' || ch === 'C') continue;
      const k = `${nc},${nr}`;
      if (seen.has(k)) continue;
      seen.add(k);
      queue.push([nc, nr]);
    }
  }
  return { start, seen };
}

test('config sanity: three original assassins with distinct abilities and valid costs', () => {
  assert.equal(CHARACTERS.length, 3);
  const ids = new Set(CHARACTERS.map((c) => c.id));
  assert.deepEqual([...ids], ['kestrel', 'vesper', 'mistral']);
  assert.equal(CHARACTERS[0].cost, 0);
  assert.ok(CHARACTERS[1].cost > 0);
  assert.ok(CHARACTERS[2].cost > CHARACTERS[1].cost);
  const abilities = new Set(CHARACTERS.map((c) => c.ability.id));
  assert.equal(abilities.size, 3);
  for (const c of CHARACTERS) {
    assert.ok(c.hp >= 80);
    assert.ok(c.speed > 3);
    assert.ok(c.runSpeed > c.speed);
  }
  for (const t of ['sentry', 'warden', 'scout']) {
    const g = GUARD_TYPES[t];
    assert.ok(g, `guard type ${t} exists`);
    assert.ok(g.visionRange > 5);
    assert.ok(g.chaseSpeed > g.speed);
    assert.ok(g.attackDamage > 0);
    assert.ok(TAKEDOWN_RANGE > g.attackRange);
  }
});

test('mission catalog defines 100 distinct missions across 10 regions', () => {
  assert.equal(MISSION_COUNT, 100);
  assert.equal(MISSION_CONFIGS.length, 100);
  assert.deepEqual(
    MISSION_CONFIGS.map((c) => c.id),
    Array.from({ length: 100 }, (_, i) => i + 1),
  );
  assert.equal(new Set(MISSION_CONFIGS.map((c) => c.codename)).size, 100);
  assert.equal(new Set(MISSION_CONFIGS.map((c) => c.name)).size, 100);
  assert.equal(MISSION_CONFIGS[0].codename, 'CONTRACT 001');
  assert.equal(MISSION_CONFIGS[99].codename, 'CONTRACT 100');

  assert.equal(REGIONS.length, 10);
  assert.deepEqual(
    REGIONS.map((r) => r.name),
    [
      'Training District',
      'Downtown',
      'Industrial Zone',
      'Harbour District',
      'Night City',
      'Military District',
      'Luxury District',
      'Airport & Transport Zone',
      'Government District',
      'Final City Operations',
    ],
  );
  for (let reg = 0; reg < 10; reg++) {
    const inRegion = MISSION_CONFIGS.filter((c) => c.regionIndex === reg);
    assert.equal(inRegion.length, 10, `region ${reg + 1} has 10 missions`);
    assert.equal(REGIONS[reg].tier, reg + 1);
    assert.equal(REGIONS[reg].firstLevelId, reg * 10 + 1);
    assert.equal(REGIONS[reg].lastLevelId, reg * 10 + 10);
    for (const cfg of inRegion) {
      assert.ok(cfg.name.length >= 4);
      assert.ok(cfg.codename.startsWith('CONTRACT '));
      assert.ok(cfg.difficulty >= 1 && cfg.difficulty <= 5);
      assert.ok(cfg.description.length > 20);
      assert.ok(cfg.brief.length > 10);
      assert.ok(cfg.tip.length > 10);
      assert.equal(objectiveLabel(cfg.objective).length > 0, true);
      assert.equal(objectiveSummary(cfg.objective).length > 0, true);
    }
  }

  const types = new Set(MISSION_CONFIGS.map((c) => c.objective.type));
  assert.deepEqual([...types].sort(), ['collect', 'eliminate', 'extract', 'survive', 'targets']);
  assert.ok(MISSION_CONFIGS.filter((c) => c.ghost).length >= 6, 'ghost contracts exist');
  assert.ok(MISSION_CONFIGS.filter((c) => c.timed).length >= 10, 'timed contracts exist');
  assert.ok(MISSION_CONFIGS.filter((c) => c.objective.boss).length >= 5, 'boss contracts exist');
  const layouts = new Set(MISSION_CONFIGS.map((c) => c.layout));
  assert.ok(layouts.size >= 5, 'multiple reusable layout styles');
  assert.equal(new Set(MISSION_CONFIGS.map((c) => c.themeId)).size, 10);
});

test('difficulty, guard counts and rewards scale up across regions', () => {
  const byRegion = (reg) => MISSION_CONFIGS.filter((c) => c.regionIndex === reg);
  const avg = (list, fn) => list.reduce((s, c) => s + fn(c), 0) / list.length;

  let prevGuards = 0;
  let prevPar = 0;
  for (let reg = 0; reg < 10; reg++) {
    const list = byRegion(reg);
    const guardAvg = avg(list, (c) => c.guardCount);
    const parAvg = avg(list, (c) => c.parTime);
    assert.ok(guardAvg > prevGuards, `region ${reg + 1} guard average increases`);
    assert.ok(parAvg > prevPar, `region ${reg + 1} par time average increases`);
    prevGuards = guardAvg;
    prevPar = parAvg;
  }
  const first = byRegion(0);
  const last = byRegion(9);
  assert.ok(avg(last, (c) => c.guardCount) > avg(first, (c) => c.guardCount) + 8);
  assert.ok(avg(last, (c) => c.parTime) > avg(first, (c) => c.parTime) + 80);
  assert.ok(avg(last, (c) => c.loot.gems) > avg(first, (c) => c.loot.gems));
  assert.ok(avg(last, (c) => c.loot.coins) > avg(first, (c) => c.loot.coins));
  assert.ok(last[0].visionScale > first[0].visionScale);
  for (const cfg of MISSION_CONFIGS) {
    assert.ok(cfg.guardCount >= 3);
    assert.ok(cfg.parTime >= 40);
    if (cfg.ghost) assert.equal(cfg.maxAlerts, 0);
    else assert.equal(cfg.maxAlerts, null);
    if (cfg.timed) {
      assert.ok(cfg.timeLimit >= 35);
      assert.ok(cfg.timeLimit > (cfg.objective.type === 'survive' ? cfg.objective.duration : 0));
    } else {
      assert.equal(cfg.timeLimit, null);
    }
    if (cfg.objective.type === 'targets') {
      assert.ok(cfg.guardCount >= cfg.objective.count + 2, 'target missions include optional guards');
      assert.ok(cfg.objective.count >= 1);
    }
    if (cfg.objective.type === 'collect') assert.ok(cfg.objective.required >= 2);
    if (cfg.objective.type === 'survive') assert.ok(cfg.objective.duration >= 45);
  }
});

test('all 100 generated missions have valid maps, loot and themes', () => {
  const allowed = new Set(['#', 'C', 'H', 'S', 'E', 'c', 'g', 'I', '.']);
  const requiredThemeKeys = [
    'bg', 'fog', 'fogDensity', 'floorA', 'floorB', 'grid', 'wall', 'wallTop', 'trim',
    'crate', 'crateTrim', 'ambient', 'ambientIntensity', 'sun', 'sunIntensity', 'sunPos',
    'exitLocked', 'exitOpen', 'hide', 'hideGlow', 'deco',
  ];
  const maps = new Set();
  const routeSignatures = new Set();
  for (const level of LEVELS) {
    assert.equal(level.id, level.id);
    const cfg = getLevelConfig(level.id);
    assert.equal(level.name, cfg.name);
    assert.equal(level.codename, cfg.codename);
    assert.equal(level.objective.type, cfg.objective.type);
    const width = level.map[0].length;
    assert.ok(level.map.length >= 12, `${level.name} has enough rows`);
    assert.ok(width >= 17, `${level.name} is a real map`);
    let start = 0;
    let exit = 0;
    for (let r = 0; r < level.map.length; r++) {
      const row = level.map[r];
      assert.equal(row.length, width, `${level.name} row ${r} width (${row.length} vs ${width})`);
      for (const ch of row) {
        assert.ok(allowed.has(ch), `${level.name} uses allowed tile '${ch}'`);
        if (ch === 'S') start++;
        if (ch === 'E') exit++;
      }
    }
    assert.equal(start, 1, `${level.name} has exactly one start`);
    assert.equal(exit, 1, `${level.name} has exactly one exit`);

    const counts = tileCounts(level);
    assert.equal(counts.rows, level.map.length);
    assert.equal(counts.cols, width);
    assert.ok(counts.walls > 20, `${level.name} has real walls`);
    assert.ok(counts.crates >= 3, `${level.name} has cover crates`);
    assert.ok(counts.hides >= 1, `${level.name} has hide spots`);
    assert.equal(counts.coins, level.loot.coins);
    assert.equal(counts.gems, level.loot.gems);
    assert.equal(counts.intel, level.loot.intel);
    assert.ok(counts.coins >= 2 && counts.gems >= 2);
    assert.deepEqual(levelLootValues(level), { coins: counts.coins * 10, gems: counts.gems * 25 });
    assert.equal(level.parTime, cfg.parTime);
    assert.equal(level.maxAlerts, cfg.maxAlerts);

    const theme = REGION_THEMES[level.themeId];
    assert.ok(theme, `${level.name} has a theme`);
    assert.equal(level.theme, theme);
    for (const k of requiredThemeKeys) assert.notEqual(theme[k], undefined, `theme.${k}`);
    assert.ok(level.guards.length === cfg.guardCount, `${level.name} guard count matches config`);

    maps.add(level.map.join('\n'));
    routeSignatures.add(level.guards.map((g) => `${g.type}:${g.target ? 1 : 0}:${g.route.map((p) => p.join('.')).join('|')}`).join(';'));
  }
  assert.equal(maps.size, 100, 'all 100 mission maps are unique');
  assert.equal(routeSignatures.size, 100, 'all 100 patrol route sets are unique');
  assert.equal(new Set(LEVELS.map((l) => l.theme.bg)).size, 10);
});

test('objective definitions map to generated content', () => {
  for (const level of LEVELS) {
    const obj = level.objective;
    const targets = level.guards.filter((g) => g.target);
    if (obj.type === 'collect') {
      assert.equal(tileCounts(level).intel, obj.required, `${level.name} has required intel`);
      assert.ok(obj.required >= 2);
      assert.equal(targets.length, 0);
    } else {
      assert.equal(tileCounts(level).intel, 0, `${level.name} has no stray intel`);
    }
    if (obj.type === 'targets') {
      assert.equal(targets.length, obj.count, `${level.name} marks the right number of targets`);
      assert.ok(targets.length < level.guards.length, 'targets are a subset');
      if (obj.boss) {
        for (const t of targets) assert.equal(t.type, 'warden', 'boss target is a warden');
      }
    } else {
      assert.equal(targets.length, 0, `${level.name} marks no targets`);
    }
  }
});

test('start, exit, pickups, intel, hides and patrol routes are reachable and spawn-safe', () => {
  for (const level of LEVELS) {
    const pf = new GridPathfinder(level);
    const { start, seen } = bfsReachable(level);
    assert.ok(start, `${level.name} has a spawn`);
    const spawnWorld = pf.tileToWorld(start[0], start[1]);

    const positions = { E: [], c: [], g: [], I: [], H: [] };
    level.map.forEach((row, r) => {
      [...row].forEach((ch, c) => {
        if (positions[ch]) positions[ch].push([c, r]);
      });
    });
    for (const [key, list] of Object.entries(positions)) {
      for (const [c, r] of list) {
        assert.ok(seen.has(`${c},${r}`), `${level.name} ${key}@${c},${r} reachable from start`);
      }
    }
    assert.equal(positions.E.length, 1);

    for (const [gi, guard] of level.guards.entries()) {
      const gCfg = GUARD_TYPES[guard.type];
      assert.ok(gCfg, `${level.name} guard ${gi} has valid type`);
      assert.ok(guard.route.length >= 2, `${level.name} guard ${gi} has a route`);
      const vision = gCfg.visionRange * level.visionScale;
      for (const [c, r] of guard.route) {
        assert.ok(pf.inBounds(c, r), `${level.name} guard ${gi} waypoint ${c},${r} in bounds`);
        assert.ok(
          pf.isWalkableTile(c, r),
          `${level.name} guard ${gi} waypoint ${c},${r} is walkable (${level.map[r][c]})`,
        );
        assert.ok(seen.has(`${c},${r}`), `${level.name} guard ${gi} waypoint reachable`);
        const w = pf.tileToWorld(c, r);
        const d = Math.hypot(w.x - spawnWorld.x, w.z - spawnWorld.z);
        assert.ok(d > vision + 0.5, `${level.name} guard ${gi} waypoint safe from spawn (${d.toFixed(2)} > ${vision})`);
      }
      for (let i = 0; i < guard.route.length; i++) {
        const a = guard.route[i];
        const b = guard.route[(i + 1) % guard.route.length];
        const wa = pf.tileToWorld(a[0], a[1]);
        const wb = pf.tileToWorld(b[0], b[1]);
        const path = pf.findPath(wa.x, wa.z, wb.x, wb.z);
        const same = wa.x === wb.x && wa.z === wb.z;
        assert.ok(same || path.length > 0, `${level.name} guard ${gi} segment ${i} reachable`);
        let px = wa.x;
        let pz = wa.z;
        for (const pt of path) {
          const segLen = Math.hypot(pt.x - px, pt.z - pz);
          const steps = Math.max(1, Math.ceil(segLen / 0.5));
          for (let s = 0; s <= steps; s++) {
            const x = px + ((pt.x - px) * s) / steps;
            const z = pz + ((pt.z - pz) * s) / steps;
            const d = Math.hypot(x - spawnWorld.x, z - spawnWorld.z);
            assert.ok(
              d > vision,
              `${level.name} guard ${gi} (${guard.type}) patrol enters spawn vision (${d.toFixed(2)} <= ${vision.toFixed(2)})`,
            );
          }
          px = pt.x;
          pz = pt.z;
        }
      }
    }
  }
});

test('A* pathfinding avoids walls and finds routes through doorways', () => {
  const level = {
    tileSize: 2.0,
    map: [
      '#######',
      '#..S..#',
      '#.###.#',
      '#.#...#',
      '#...#.#',
      '#E....#',
      '#######',
    ],
  };
  const pf = new GridPathfinder(level);
  const start = pf.tileToWorld(3, 1);
  const goal = pf.tileToWorld(1, 5);
  const path = pf.findPath(start.x, start.z, goal.x, goal.z);
  assert.ok(path.length > 0, 'path found');
  assert.ok(Math.abs(path[path.length - 1].x - goal.x) < 0.01);
  assert.ok(Math.abs(path[path.length - 1].z - goal.z) < 0.01);
  for (const p of path) {
    const t = pf.worldToTile(p.x, p.z);
    assert.ok(pf.isWalkableTile(t.c, t.r), `path point ${JSON.stringify(p)} is on walkable tile`);
  }
  const sealed = {
    tileSize: 2.0,
    map: [
      '#######',
      '#.S...#',
      '#.###.#',
      '#.#E#.#',
      '#.###.#',
      '#.....#',
      '#######',
    ],
  };
  const pf2 = new GridPathfinder(sealed);
  const s2 = pf2.tileToWorld(2, 1);
  const e2 = pf2.tileToWorld(3, 3);
  assert.deepEqual(pf2.findPath(s2.x, s2.z, e2.x, e2.z), []);
});

test('circle vs AABB collision resolves out of walls and allows sliding', () => {
  const colliders = buildColliders({
    map: ['#####', '#...#', '#.#.#', '#...#', '#####'],
  });
  const pos = { x: 0, z: 0, y: 0 };
  const collided = resolveCircle(pos, 0.42, colliders);
  assert.equal(collided, true);
  assert.ok(Math.abs(pos.x) > 0.6 || Math.abs(pos.z) > 0.6, 'pushed out of center crate');
  const p2 = { x: 0, z: 0 };
  const wallColliders = buildColliders({ map: ['###', '#.#', '###'] });
  p2.x = 0;
  p2.z = 1.9;
  const hit = resolveCircle(p2, 0.5, wallColliders);
  assert.equal(hit, true);
  assert.ok(p2.z <= 2.0 - 0.5 + 0.01);
});

test('line of sight and 2D raycast are blocked by walls and crates', () => {
  const level = {
    map: [
      '#######',
      '#.....#',
      '#..#..#',
      '#.....#',
      '#..C..#',
      '#.....#',
      '#######',
    ],
  };
  const colliders = buildColliders(level);
  const t = (c, r) => ({ x: (c - 3) * 2, z: (r - 3) * 2 });
  const a = t(1, 2);
  const b = t(5, 2);
  const hitWall = colliders.find(
    (x) => x.type === '#' && segmentHitsAabb(a.x, a.z, b.x, b.z, x),
  );
  assert.ok(hitWall, 'a wall tile intersects the horizontal sightline');
  assert.equal(losBlocked(a.x, a.z, b.x, b.z, colliders), true);

  const wallStart = t(3, 1);
  const wallEnd = t(3, 3);
  assert.equal(losBlocked(wallStart.x, wallStart.z, wallEnd.x, wallEnd.z, colliders), true);
  const crateStart = t(3, 3);
  const crateEnd = t(3, 5);
  assert.equal(losBlocked(crateStart.x, crateStart.z, crateEnd.x, crateEnd.z, colliders), true);

  const clearA = t(1, 1);
  const clearB = t(5, 1);
  assert.equal(losBlocked(clearA.x, clearA.z, clearB.x, clearB.z, colliders), false);

  const hit = raycast2D(a.x, a.z, 1, 0, 20, colliders);
  assert.ok(hit > 0 && hit < 4, `raycast stops at nearest wall, got ${hit}`);
  const noHit = raycast2D(clearA.x, clearA.z, 1, 0, 10, colliders);
  assert.ok(noHit > 1.5);
});

test('angle helpers wrap correctly', () => {
  assert.ok(Math.abs(angleDiff(0, Math.PI)) - Math.PI < 1e-6);
  assert.ok(Math.abs(angleDiff(Math.PI - 0.1, -Math.PI + 0.1)) < 0.25);
  let v = 0;
  for (let i = 0; i < 60; i++) v = damp(v, 10, 10, 1 / 60);
  assert.ok(v > 9.5);
});

test('profile normalization derives sequential unlocks across 100 contracts', () => {
  assert.deepEqual([...normalizePlayerProfile({}).unlocked], [1]);
  const p = normalizePlayerProfile({
    levels: {
      1: { completed: true },
      2: { completed: true },
      4: { completed: true },
    },
  });
  assert.deepEqual([...p.unlocked], [1, 2, 3]);
  assert.equal(p.completed.has(4), true);

  const levels = {};
  for (let i = 1; i <= 99; i++) levels[String(i)] = { completed: true };
  const nearEnd = normalizePlayerProfile({ levels });
  assert.equal(nearEnd.unlocked.length, 100);
  assert.equal(nearEnd.unlocked[99], 100);
  levels['100'] = { completed: true };
  const allDone = normalizePlayerProfile({ levels });
  assert.equal(allDone.completed.size, 100);
  assert.equal(allDone.unlocked[99], 100);
});

test('level cache is lazy, deterministic and config lookup is O(1)-style direct', () => {
  assert.equal(getLevelConfig(1), MISSION_CONFIGS[0]);
  assert.equal(getLevelConfig(100), MISSION_CONFIGS[99]);
  assert.equal(getLevelConfig(0), null);
  assert.equal(getLevelConfig(101), null);
  assert.equal(getLevel(0), null);
  assert.equal(getLevel(101), null);

  const cached = getLevel(37);
  assert.equal(cached, LEVELS[36]);
  assert.equal(getLevel(37), cached);

  clearLevelCache();
  const regenerated = getLevel(37);
  assert.notEqual(regenerated, cached, 'cache clear regenerates a fresh level');
  assert.equal(regenerated.map.join('\n'), cached.map.join('\n'), 'generation is deterministic');
  assert.deepEqual(regenerated.guards, cached.guards);
  assert.equal(getLevel(37), regenerated);
  assert.notEqual(getLevel(37), cached);
});

test('generating all 100 missions from scratch stays fast (on-demand generator)', () => {
  clearLevelCache();
  const t0 = performance.now();
  const generated = MISSION_CONFIGS.map((cfg) => getLevel(cfg.id));
  const elapsed = performance.now() - t0;
  assert.equal(generated.length, 100);
  assert.ok(generated.every(Boolean));
  assert.equal(new Set(generated).size, 100, 'each mission has its own cached object');
  assert.ok(elapsed < 8000, `100 generated missions in ${elapsed.toFixed(0)}ms`);
  // Cache hits are trivial.
  const t1 = performance.now();
  for (let i = 0; i < 1000; i++) getLevel((i % 100) + 1);
  assert.ok(performance.now() - t1 < 200);
});

test('deployment config resolves the production API base and wss WebSocket URL', () => {
  const PROD = 'https://crime-city-vice-backend.onrender.com';

  assert.equal(normalizeApiBase(`${PROD}/`), PROD);
  assert.equal(normalizeApiBase('  '), '');
  assert.equal(normalizeApiBase('not-a-url'), '');

  // Env value wins in production builds.
  assert.equal(resolveApiBase(PROD, null), PROD);
  // Local development keeps loopback/LAN URLs on port 8000.
  assert.equal(resolveApiBase('', { hostname: 'localhost' }), 'http://localhost:8000');
  assert.equal(resolveApiBase('', { hostname: '127.0.0.1' }), 'http://127.0.0.1:8000');
  assert.equal(resolveApiBase('', { hostname: '192.168.1.20' }), 'http://192.168.1.20:8000');
  // A public host with no env value never invents a backend host.
  assert.equal(resolveApiBase('', { hostname: 'crimecityvisestreets.pages.dev' }), '');
  // Tooling/Node (no location) falls back to the local backend.
  assert.equal(resolveApiBase(undefined, null), 'http://127.0.0.1:8000');

  // https -> wss, http -> ws, always on the configured backend host.
  assert.equal(toWebSocketUrl(PROD), 'wss://crime-city-vice-backend.onrender.com/ws');
  assert.equal(toWebSocketUrl('http://127.0.0.1:8000'), 'ws://127.0.0.1:8000/ws');
  assert.equal(toWebSocketUrl(PROD, 'ws'), 'wss://crime-city-vice-backend.onrender.com/ws');
  // Same-origin fallback is only assumed for local dev hosts; a public host
  // with no configured backend never guesses a WebSocket target.
  assert.equal(
    toWebSocketUrl('', '/ws', { hostname: 'crimecityvisestreets.pages.dev' }),
    '',
  );
  assert.equal(
    toWebSocketUrl('', '/ws', { hostname: '192.168.1.20' }),
    'ws://192.168.1.20:8000/ws',
  );
  // No browser location (tooling) uses the local backend.
  assert.equal(toWebSocketUrl('', '/ws', null), 'ws://127.0.0.1:8000/ws');

  // Build-time exports exist and use a WebSocket scheme.
  assert.equal(typeof API_BASE, 'string');
  assert.match(WS_URL, /^wss?:\/\//);
});
