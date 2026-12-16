// Reusable 100-mission system for Crime City: Vice Streets.
//
// Architecture:
//   1. REGION_DEFS + MISSION_BLUEPRINTS describe 10 regions x 10 distinct
//      mission configurations as lightweight data (no maps stored here).
//   2. MISSION_CONFIGS (100 entries) is built deterministically at import time:
//      id, name, region, objective, modifiers, difficulty, rewards, par time.
//   3. getLevel(id) generates the full tile map, loot, hide spots and guard
//      patrol routes on demand from the mission seed, then caches the result.
//      Nothing is generated for missions the player has not opened yet.
//
// Tile legend: # wall, C crate/cover, H hide spot, S start, E extraction,
// c coin, g gem, I intel cache (collect objective), . walkable floor.

import { GUARD_TYPES, TILE_SIZE } from './config.js';
import { GridPathfinder } from './pathfinding.js';

export const MISSION_COUNT = 100;

// ------------------------------------------------------------------ themes

const FACILITY_THEME = {
  bg: 0x050c14,
  fog: 0x081521,
  fogDensity: 0.014,
  floorA: 0x132738,
  floorB: 0x1a3348,
  grid: 0x3a8ea0,
  wall: 0x243d50,
  wallTop: 0x4d7f92,
  trim: 0x37e0c8,
  crate: 0x445266,
  crateTrim: 0xc8a24c,
  ambient: 0x8ab9d0,
  ambientIntensity: 0.62,
  sun: 0xc8efff,
  sunIntensity: 1.35,
  sunPos: [9, 22, 10],
  exitLocked: 0xff6b6b,
  exitOpen: 0x4fffd0,
  hide: 0x252057,
  hideGlow: 0x8f83ff,
  deco: 'facility',
};

const WAREHOUSE_THEME = {
  bg: 0x100b07,
  fog: 0x1c120a,
  fogDensity: 0.015,
  floorA: 0x2b2119,
  floorB: 0x35281c,
  grid: 0x7a5d36,
  wall: 0x4b3424,
  wallTop: 0x7c5738,
  trim: 0xffb84d,
  crate: 0x7a4a2d,
  crateTrim: 0xf0a93f,
  ambient: 0xd0b08a,
  ambientIntensity: 0.58,
  sun: 0xffd5a0,
  sunIntensity: 1.25,
  sunPos: [-10, 20, 12],
  exitLocked: 0xff6b6b,
  exitOpen: 0x4fffc0,
  hide: 0x2c2346,
  hideGlow: 0x9d8cff,
  deco: 'warehouse',
};

const LABORATORY_THEME = {
  bg: 0x070b17,
  fog: 0x0b1226,
  fogDensity: 0.015,
  floorA: 0x142136,
  floorB: 0x1b2b45,
  grid: 0x4d8ca8,
  wall: 0x293c5a,
  wallTop: 0x5b7ea3,
  trim: 0x58e6ff,
  crate: 0x235a6e,
  crateTrim: 0x93f4ff,
  ambient: 0x9cc9ee,
  ambientIntensity: 0.64,
  sun: 0xd9e8ff,
  sunIntensity: 1.2,
  sunPos: [14, 24, -6],
  exitLocked: 0xff6b6b,
  exitOpen: 0x58e6ff,
  hide: 0x271c55,
  hideGlow: 0xb58cff,
  deco: 'laboratory',
};

const MILITARY_THEME = {
  bg: 0x0d0f0b,
  fog: 0x17190f,
  fogDensity: 0.013,
  floorA: 0x2f3227,
  floorB: 0x3b3f2f,
  grid: 0x8b8a55,
  wall: 0x4d4d3c,
  wallTop: 0x83805e,
  trim: 0xd7d16a,
  crate: 0x6a5d43,
  crateTrim: 0xffb15c,
  ambient: 0xd6d2a8,
  ambientIntensity: 0.58,
  sun: 0xffc98c,
  sunIntensity: 1.35,
  sunPos: [-14, 18, 14],
  exitLocked: 0xff6b6b,
  exitOpen: 0x9dff7a,
  hide: 0x2b294c,
  hideGlow: 0xffb86b,
  deco: 'military',
};

const FORTRESS_THEME = {
  bg: 0x05050f,
  fog: 0x0b0c22,
  fogDensity: 0.014,
  floorA: 0x161a36,
  floorB: 0x1e2244,
  grid: 0x5e6ab0,
  wall: 0x282c52,
  wallTop: 0x565d9a,
  trim: 0x9ab8ff,
  crate: 0x3a3963,
  crateTrim: 0xff6b8a,
  ambient: 0x9ca9e0,
  ambientIntensity: 0.58,
  sun: 0xd6dcff,
  sunIntensity: 1.3,
  sunPos: [10, 26, 14],
  exitLocked: 0xff6b8a,
  exitOpen: 0x8fe8ff,
  hide: 0x211a4d,
  hideGlow: 0xb79aff,
  deco: 'fortress',
};

export const REGION_THEMES = {
  facility: FACILITY_THEME,
  downtown: {
    bg: 0x140a1e,
    fog: 0x241234,
    fogDensity: 0.015,
    floorA: 0x33223f,
    floorB: 0x402b4d,
    grid: 0xb065c8,
    wall: 0x4a2f5e,
    wallTop: 0x8a5bb0,
    trim: 0xff6bcb,
    crate: 0x5e3b52,
    crateTrim: 0xffb86b,
    ambient: 0xffc6e8,
    ambientIntensity: 0.62,
    sun: 0xffd2a8,
    sunIntensity: 1.35,
    sunPos: [12, 22, 10],
    exitLocked: 0xff6b6b,
    exitOpen: 0x6bffc8,
    hide: 0x2a1f4f,
    hideGlow: 0xff8fd6,
    deco: 'laboratory',
  },
  warehouse: WAREHOUSE_THEME,
  harbour: {
    bg: 0x06121a,
    fog: 0x0a1c26,
    fogDensity: 0.015,
    floorA: 0x16303a,
    floorB: 0x1d3f4a,
    grid: 0x4aa7b8,
    wall: 0x274652,
    wallTop: 0x4e8593,
    trim: 0x5fe0d0,
    crate: 0x3b5a64,
    crateTrim: 0xffc66b,
    ambient: 0xaedbe6,
    ambientIntensity: 0.62,
    sun: 0xd6f2ff,
    sunIntensity: 1.3,
    sunPos: [-12, 20, 12],
    exitLocked: 0xff6b6b,
    exitOpen: 0x6bffd6,
    hide: 0x1c2a5a,
    hideGlow: 0x8fa8ff,
    deco: 'warehouse',
  },
  nightcity: {
    bg: 0x060512,
    fog: 0x0c0a24,
    fogDensity: 0.014,
    floorA: 0x15132e,
    floorB: 0x1d1a3c,
    grid: 0x7a5bd6,
    wall: 0x2a2350,
    wallTop: 0x5b4fa0,
    trim: 0xff5fd2,
    crate: 0x3a3163,
    crateTrim: 0x53e6ff,
    ambient: 0xa89ce8,
    ambientIntensity: 0.6,
    sun: 0xd9d4ff,
    sunIntensity: 1.25,
    sunPos: [8, 25, 12],
    exitLocked: 0xff6b8a,
    exitOpen: 0x53e6ff,
    hide: 0x241a55,
    hideGlow: 0xff8fe6,
    deco: 'laboratory',
  },
  military: MILITARY_THEME,
  luxury: {
    bg: 0x140f08,
    fog: 0x241a0e,
    fogDensity: 0.014,
    floorA: 0x3a2c1a,
    floorB: 0x483621,
    grid: 0xc9a04a,
    wall: 0x5a4228,
    wallTop: 0x9a7642,
    trim: 0xffd36b,
    crate: 0x6a4a2f,
    crateTrim: 0xffe6a6,
    ambient: 0xf2d9ae,
    ambientIntensity: 0.64,
    sun: 0xffe2b0,
    sunIntensity: 1.3,
    sunPos: [10, 22, -8],
    exitLocked: 0xff6b6b,
    exitOpen: 0x7dffcf,
    hide: 0x30264e,
    hideGlow: 0xd9b3ff,
    deco: 'laboratory',
  },
  airport: {
    bg: 0x080c12,
    fog: 0x10161f,
    fogDensity: 0.014,
    floorA: 0x1d2632,
    floorB: 0x263140,
    grid: 0x6f8aa8,
    wall: 0x34404f,
    wallTop: 0x60758a,
    trim: 0x7fd4ff,
    crate: 0x44505e,
    crateTrim: 0xff9c58,
    ambient: 0xbcd2e8,
    ambientIntensity: 0.62,
    sun: 0xe6f2ff,
    sunIntensity: 1.3,
    sunPos: [-10, 24, 8],
    exitLocked: 0xff6b6b,
    exitOpen: 0x6bffd6,
    hide: 0x222a57,
    hideGlow: 0x9fb8ff,
    deco: 'warehouse',
  },
  government: {
    bg: 0x08100c,
    fog: 0x101a14,
    fogDensity: 0.014,
    floorA: 0x1c2a22,
    floorB: 0x24352c,
    grid: 0x5f9a7e,
    wall: 0x2e4036,
    wallTop: 0x5a7d68,
    trim: 0x8ff0b8,
    crate: 0x3c5044,
    crateTrim: 0xffd36b,
    ambient: 0xc2e2d0,
    ambientIntensity: 0.62,
    sun: 0xe3f7ea,
    sunIntensity: 1.3,
    sunPos: [12, 24, 10],
    exitLocked: 0xff6b6b,
    exitOpen: 0x8fffc0,
    hide: 0x1f2a4f,
    hideGlow: 0x9ad6ff,
    deco: 'military',
  },
  fortress: FORTRESS_THEME,
};

// ------------------------------------------------------------------ regions

// 10 regions, each with 10 mission blueprints. Blueprints are tiny declarative
// configs: `type` is the primary objective and the optional flags add
// constraints. This table is the single source of truth for mission variety.
export const REGION_DEFS = [
  {
    id: 'training',
    name: 'Training District',
    difficultyLabel: 'Easy',
    themeId: 'facility',
    layout: 'pillars',
    density: 0.62,
    lore: 'Calm induction yards and low walls where the Watch breaks in new sentries.',
    tip: 'Walk to stay quiet and use the dark pools to break line of sight.',
    blueprints: [
      { type: 'eliminate', name: 'Silent Induction' },
      { type: 'eliminate', name: 'Shadow Drill' },
      { type: 'extract', name: 'Quiet Exit' },
      { type: 'eliminate', name: 'Lesson in Grey' },
      { type: 'collect', count: 2, name: 'Cache Run' },
      { type: 'targets', count: 1, name: 'First Mark' },
      { type: 'extract', ghost: true, name: 'Ghost Walk' },
      { type: 'collect', count: 3, name: 'Supply Drop' },
      { type: 'targets', count: 2, name: 'Twin Targets' },
      { type: 'eliminate', name: 'Final Exam' },
    ],
  },
  {
    id: 'downtown',
    name: 'Downtown',
    difficultyLabel: 'Easy–Medium',
    themeId: 'downtown',
    layout: 'blocks',
    density: 0.68,
    lore: 'Neon-lit city blocks with tight alleys and patrols around every corner.',
    tip: 'City blocks cut sightlines — circle a building instead of crossing open streets.',
    blueprints: [
      { type: 'eliminate', name: 'Neon Rooftops' },
      { type: 'targets', count: 1, name: 'One Name' },
      { type: 'extract', name: 'Street Exit' },
      { type: 'collect', count: 2, name: 'Data Courier' },
      { type: 'eliminate', name: 'Crossfire Block' },
      { type: 'targets', count: 2, name: 'Two Marks' },
      { type: 'extract', ghost: true, name: 'Blackout Route' },
      { type: 'collect', count: 3, name: "Courier's Ledger" },
      { type: 'eliminate', timed: true, name: 'Rush Hour' },
      { type: 'targets', count: 2, timed: true, name: 'Double Deadline' },
    ],
  },
  {
    id: 'industrial',
    name: 'Industrial Zone',
    difficultyLabel: 'Medium',
    themeId: 'warehouse',
    layout: 'aisles',
    density: 0.72,
    lore: 'Long foundry aisles, freight rows and heavy iron cover under amber lamps.',
    tip: 'Aisles funnel patrols through gaps; watch the scout lanes before committing.',
    blueprints: [
      { type: 'eliminate', name: 'Foundry Shadows' },
      { type: 'collect', count: 2, name: 'Crate Cipher' },
      { type: 'targets', count: 2, name: "Foreman's List" },
      { type: 'survive', duration: 45, name: 'Smoke Break' },
      { type: 'eliminate', timed: true, name: 'Shift Change' },
      { type: 'extract', name: 'Loading Bay' },
      { type: 'collect', count: 3, timed: true, name: 'Conveyor Run' },
      { type: 'targets', count: 2, name: 'Night Shift' },
      { type: 'survive', duration: 60, name: 'Hold the Line' },
      { type: 'eliminate', name: 'Steel Silence' },
    ],
  },
  {
    id: 'harbour',
    name: 'Harbour District',
    difficultyLabel: 'Medium',
    themeId: 'harbour',
    layout: 'blocks',
    density: 0.76,
    lore: 'Dockside container stacks, salt air and long piers lit by cold floodlights.',
    tip: 'Containers make strong blind corners — break chase around a stack and re-hide.',
    blueprints: [
      { type: 'extract', ghost: true, name: 'Pier Ghost' },
      { type: 'collect', count: 3, name: 'Dockyard Cargo' },
      { type: 'targets', count: 2, name: 'Harbour Marks' },
      { type: 'eliminate', timed: true, name: 'Tide Deadline' },
      { type: 'survive', duration: 50, name: 'Breakwater Hold' },
      { type: 'targets', count: 1, name: 'Container King' },
      { type: 'collect', count: 3, timed: true, name: "Smuggler's Ledger" },
      { type: 'extract', name: 'Quiet Berth' },
      { type: 'eliminate', name: 'Wharf Watch' },
      { type: 'targets', count: 3, name: 'Three Anchors' },
    ],
  },
  {
    id: 'nightcity',
    name: 'Night City',
    difficultyLabel: 'Medium–Hard',
    themeId: 'nightcity',
    layout: 'chambers',
    density: 0.78,
    lore: 'A moonless neon quarter of shuttered rooms and watchful scouts.',
    tip: 'Scouts react fastest and wardens hit hardest — isolate them before the alarm spreads.',
    blueprints: [
      { type: 'targets', count: 2, timed: true, name: 'Midnight Rush' },
      { type: 'extract', ghost: true, name: 'Moonlit Ghost' },
      { type: 'survive', duration: 60, name: 'Hold the Neon' },
      { type: 'collect', count: 3, timed: true, name: 'After Hours' },
      { type: 'eliminate', name: 'Blackout Alley' },
      { type: 'targets', count: 2, name: 'Neon Targets' },
      { type: 'collect', count: 4, name: 'Data Vault' },
      { type: 'targets', count: 1, boss: true, name: 'Velvet Warden' },
      { type: 'survive', duration: 70, name: 'Last Call' },
      { type: 'eliminate', name: 'City of Shades' },
    ],
  },
  {
    id: 'military',
    name: 'Military District',
    difficultyLabel: 'Hard',
    themeId: 'military',
    layout: 'chambers',
    density: 0.8,
    lore: 'Fortified barracks, sandbag bays and overlapping dusk patrol lanes.',
    tip: 'Guards move in pairs and hear alerts 7.5 metres away — lure them apart one by one.',
    blueprints: [
      { type: 'eliminate', timed: true, name: 'Bunker Breach' },
      { type: 'targets', count: 2, name: 'Command Marks' },
      { type: 'survive', duration: 70, name: 'Barracks Hold' },
      { type: 'collect', count: 3, timed: true, name: 'Supply Ledger' },
      { type: 'extract', ghost: true, name: 'Silent Gate' },
      { type: 'targets', count: 1, boss: true, name: 'Iron Warden' },
      { type: 'targets', count: 3, name: 'Three Stripes' },
      { type: 'eliminate', name: 'Dusk Patrol' },
      { type: 'survive', duration: 80, name: 'Siege Clock' },
      { type: 'targets', count: 2, timed: true, name: 'Tactical Silence' },
    ],
  },
  {
    id: 'luxury',
    name: 'Luxury District',
    difficultyLabel: 'Hard',
    themeId: 'luxury',
    layout: 'blocks',
    density: 0.8,
    lore: 'Gilded penthouses and marble plazas guarded by the Watch elite.',
    tip: 'Vaults sit deep in the district — clear an escape lane before grabbing intel.',
    blueprints: [
      { type: 'targets', count: 2, timed: true, name: 'Golden Hour' },
      { type: 'collect', count: 4, name: 'Penthouse Vault' },
      { type: 'targets', count: 1, boss: true, name: 'Emerald Warden' },
      { type: 'extract', ghost: true, name: 'Terrace Ghost' },
      { type: 'survive', duration: 80, name: 'Gala Hold' },
      { type: 'eliminate', timed: true, name: 'Jewel Deadline' },
      { type: 'targets', count: 3, name: 'Three Guests' },
      { type: 'collect', count: 3, timed: true, name: 'Champagne Run' },
      { type: 'targets', count: 1, boss: true, timed: true, name: 'Gilded Target' },
      { type: 'eliminate', name: 'High Society' },
    ],
  },
  {
    id: 'airport',
    name: 'Airport & Transport Zone',
    difficultyLabel: 'Very Hard',
    themeId: 'airport',
    layout: 'aisles',
    density: 0.78,
    lore: 'Long hangars, cargo lanes and departure halls watched from every gate.',
    tip: 'Long sightlines favour scouts. Use hangar walls and time your runs between patrol sweeps.',
    blueprints: [
      { type: 'eliminate', timed: true, name: 'Runway Deadline' },
      { type: 'collect', count: 4, timed: true, name: 'Terminal Ledger' },
      { type: 'survive', duration: 80, name: 'Hangar Hold' },
      { type: 'targets', count: 3, name: 'Three Boarders' },
      { type: 'extract', ghost: true, name: 'Customs Ghost' },
      { type: 'targets', count: 1, boss: true, name: 'Sky Marshal' },
      { type: 'eliminate', timed: true, name: 'Departure Rush' },
      { type: 'collect', count: 4, name: 'Cargo Hold' },
      { type: 'survive', duration: 90, name: 'Long Layover' },
      { type: 'targets', count: 3, timed: true, name: 'Final Boarding' },
    ],
  },
  {
    id: 'government',
    name: 'Government District',
    difficultyLabel: 'Very Hard',
    themeId: 'government',
    layout: 'chambers',
    density: 0.82,
    lore: 'Marble corridors, sealed archives and a Watch garrison sworn to silence.',
    tip: 'Wardens anchor the chambers and scouts sweep the doors. Pick the outer guards first.',
    blueprints: [
      { type: 'extract', ghost: true, name: 'Capitol Ghost' },
      { type: 'targets', count: 3, timed: true, name: 'Senate Marks' },
      { type: 'targets', count: 1, boss: true, name: "Minister's Door" },
      { type: 'collect', count: 4, timed: true, name: 'Archive Run' },
      { type: 'eliminate', timed: true, name: 'Quorum Deadline' },
      { type: 'survive', duration: 90, name: 'Curfew Hold' },
      { type: 'targets', count: 3, name: 'Three Seals' },
      { type: 'targets', count: 1, boss: true, timed: true, name: 'State Target' },
      { type: 'collect', count: 4, name: 'Records Vault' },
      { type: 'eliminate', timed: true, name: 'Closed Session' },
    ],
  },
  {
    id: 'final',
    name: 'Final City Operations',
    difficultyLabel: 'Expert',
    themeId: 'fortress',
    layout: 'maze',
    density: 0.74,
    lore: 'The Watch stronghold — a labyrinth of rune-lit courts and elite patrols.',
    tip: 'The maze rewards patience: listen, wait for a patrol to turn, and strike from shadow.',
    blueprints: [
      { type: 'eliminate', timed: true, name: 'Operation Blackout' },
      { type: 'targets', count: 3, timed: true, name: 'City in Shadows' },
      { type: 'survive', duration: 90, name: 'Final Curfew' },
      { type: 'targets', count: 1, boss: true, name: 'The Last Warden' },
      { type: 'collect', count: 4, timed: true, name: 'Zero Hour' },
      { type: 'extract', ghost: true, name: 'Vanishing Act' },
      { type: 'targets', count: 4, name: 'Four Thrones' },
      { type: 'eliminate', name: 'Total Silence' },
      { type: 'targets', count: 1, boss: true, timed: true, name: 'The Long Night' },
      { type: 'targets', count: 2, boss: true, timed: true, name: 'Shadow Ascendant' },
    ],
  },
];

export const REGIONS = REGION_DEFS.map((region, index) => ({
  id: region.id,
  name: region.name,
  difficultyLabel: region.difficultyLabel,
  themeId: region.themeId,
  lore: region.lore,
  layout: region.layout,
  tier: index + 1,
  firstLevelId: index * 10 + 1,
  lastLevelId: index * 10 + 10,
}));

// ------------------------------------------------------------------ seeded rng

function hashSeed(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// ------------------------------------------------------------------ objectives

export function objectiveLabel(objective) {
  switch (objective?.type) {
    case 'extract':
      return 'Reach Extraction';
    case 'collect':
      return 'Recover Intel';
    case 'survive':
      return 'Survive';
    case 'targets':
      return objective.boss ? 'High-Value Target' : 'Marked Targets';
    default:
      return 'Eliminate All';
  }
}

export function objectiveSummary(objective) {
  if (!objective) return 'Contract';
  switch (objective.type) {
    case 'extract':
      return 'Reach extraction';
    case 'collect':
      return `Recover ${objective.required} intel`;
    case 'survive':
      return `Survive ${objective.duration}s`;
    case 'targets':
      return objective.boss
        ? `Eliminate ${objective.count} warden${objective.count === 1 ? '' : 's'}`
        : `Eliminate ${objective.count} target${objective.count === 1 ? '' : 's'}`;
    default:
      return 'Eliminate all';
  }
}

export function objectiveText(objective, config = {}) {
  if (!objective) return 'Complete the contract.';
  const mods = [];
  if (config.timeLimit) mods.push(`Extraction window: ${Math.min(59, Math.floor(config.timeLimit / 60))}:${String(config.timeLimit % 60).padStart(2, '0')}`);
  if (config.maxAlerts === 0) mods.push('Silent Run — raising any alarm fails the contract');
  const suffix = mods.length ? ` ${mods.join(' · ')}.` : '';
  switch (objective.type) {
    case 'extract':
      return `Infiltrate the district and reach the extraction pad${config.maxAlerts === 0 ? ' without being detected' : ''}.${suffix}`;
    case 'collect':
      return `Recover ${objective.required} intel cache${objective.required === 1 ? '' : 's'} hidden in the district, then extract.${suffix}`;
    case 'survive':
      return `Stay alive for ${objective.duration} seconds until the extraction window opens, then escape.${suffix}`;
    case 'targets':
      return objective.boss
        ? `Eliminate ${objective.count} marked high-value Warden target${objective.count === 1 ? '' : 's'}, then reach extraction.${suffix}`
        : `Eliminate ${objective.count} marked target${objective.count === 1 ? '' : 's'} (gold diamond marker), then reach extraction.${suffix}`;
    default:
      return `Neutralize every Watch operative in the district, then reach extraction.${suffix}`;
  }
}

// ------------------------------------------------------------------ mission configs

const SIZE_COLS = [17, 18, 19, 20, 21, 22, 23, 24, 25, 27];
const SIZE_ROWS = [12, 13, 13, 14, 14, 15, 16, 16, 17, 19];

function baseGuardCount(tier, within) {
  return Math.max(3, Math.round(3 + (tier - 1) * 1.05 + within * 0.08));
}

export function planGuards(config) {
  const rng = mulberry32((config.seed ^ 0x5bd1e995) >>> 0);
  const n = config.guardCount;
  const tier = config.tier;
  const obj = config.objective;
  const wWarden = tier <= 4 ? 0 : tier <= 6 ? 0.1 : tier <= 8 ? 0.16 : 0.22;
  const wScout = tier <= 2 ? 0 : tier <= 4 ? 0.18 : tier <= 6 ? 0.18 : 0.2;
  const wTactical = tier <= 2 ? 0 : tier <= 4 ? 0.14 : tier <= 6 ? 0.2 : 0.18;
  const wSniper = tier <= 3 ? 0 : tier <= 6 ? 0.1 : 0.14;
  const wElite = tier <= 6 ? 0 : tier <= 8 ? 0.12 : 0.18;

  let wardenCount = Math.round(n * wWarden);
  if (obj.type === 'targets' && obj.boss) {
    wardenCount = Math.max(wardenCount, Math.min(obj.count, Math.max(0, n - 1)));
  }
  if (wardenCount > Math.max(0, n - 1)) wardenCount = Math.max(0, n - 1);
  let eliteCount = Math.round(n * wElite);
  let tacticalCount = Math.round(n * wTactical);
  let sniperCount = Math.round(n * wSniper);
  let scoutCount = Math.round(n * wScout);
  const capacity = Math.max(0, n - 1 - wardenCount);
  const trim = (count) => Math.min(count, capacity);
  eliteCount = trim(eliteCount);
  tacticalCount = Math.min(tacticalCount, Math.max(0, capacity - eliteCount));
  sniperCount = Math.min(sniperCount, Math.max(0, capacity - eliteCount - tacticalCount));
  scoutCount = Math.min(scoutCount, Math.max(0, capacity - eliteCount - tacticalCount - sniperCount));
  const sentryCount = Math.max(0, n - wardenCount - eliteCount - tacticalCount - sniperCount - scoutCount);
  const types = [
    ...Array(wardenCount).fill('warden'),
    ...Array(eliteCount).fill('elite'),
    ...Array(tacticalCount).fill('tactical'),
    ...Array(sniperCount).fill('sniper'),
    ...Array(scoutCount).fill('scout'),
    ...Array(sentryCount).fill('sentry'),
  ].slice(0, n);
  while (types.length < n) types.push('sentry');
  shuffle(types, rng);

  const targetIndices = new Set();
  if (obj.type === 'targets') {
    const want = Math.max(1, Math.min(obj.count || 1, n));
    const priority = { warden: 4, elite: 3, tactical: 3, sniper: 3, scout: 2, sentry: 1 };
    const order = types
      .map((type, index) => ({ type, index }))
      .sort((a, b) => {
        if (obj.boss) {
          const aw = a.type === 'warden' ? 1 : 0;
          const bw = b.type === 'warden' ? 1 : 0;
          if (aw !== bw) return bw - aw;
        }
        return priority[b.type] - priority[a.type] || a.index - b.index;
      });
    for (let k = 0; k < want; k++) targetIndices.add(order[k].index);
  }

  return types.map((type, index) => ({ type, target: targetIndices.has(index) }));
}

function buildMissionConfig(regionDef, regionIndex, within, blueprint) {
  const tier = regionIndex + 1;
  const id = regionIndex * 10 + within + 1;
  const seed = hashSeed(`shadow-hunter-mission:${id}:${regionDef.id}`);
  const rng = mulberry32((seed ^ 0xa511e9b3) >>> 0);

  const cols = Math.min(28, SIZE_COLS[regionIndex] + Math.floor(rng() * 2));
  const rows = Math.min(20, SIZE_ROWS[regionIndex] + (rng() < 0.5 ? 0 : 1));

  const objective = { type: blueprint.type };
  if (blueprint.type === 'targets') {
    objective.count = blueprint.count || 1;
    if (blueprint.boss) objective.boss = true;
  } else if (blueprint.type === 'collect') {
    objective.required = blueprint.count || 2;
  } else if (blueprint.type === 'survive') {
    objective.duration = blueprint.duration || 45;
  }

  let guardCount = baseGuardCount(tier, within);
  if (objective.type === 'targets') {
    guardCount = Math.max(guardCount, objective.count + 2);
  }

  const cfg = {
    id,
    codename: `CONTRACT ${String(id).padStart(3, '0')}`,
    name: blueprint.name,
    regionId: regionDef.id,
    regionName: regionDef.name,
    regionIndex,
    tier,
    difficulty: Math.min(5, Math.ceil(tier / 2)),
    difficultyLabel: regionDef.difficultyLabel,
    themeId: regionDef.themeId,
    visionScale: Math.round((0.92 + (tier - 1) * 0.021) * 100) / 100,
    objective,
    ghost: !!blueprint.ghost,
    timed: !!blueprint.timed,
    maxAlerts: blueprint.ghost ? 0 : null,
    timeLimit: null,
    seed,
    cols,
    rows,
    layout: regionDef.layout,
    density: regionDef.density,
    guardCount,
    parTime: 0,
    loot: {
      coins: 2 + Math.floor((tier - 1) / 2) + (within >= 5 ? 1 : 0),
      gems: 2 + Math.floor((tier - 1) / 4),
      intel: objective.type === 'collect' ? objective.required : 0,
    },
  };

  cfg.guardCount = planGuards({ ...cfg, guardCount }).length;
  const tileFactor = Math.round(cols * rows * 0.11);
  const guards = cfg.guardCount;
  let par;
  if (objective.type === 'survive') {
    par = objective.duration + 28 + guards * 4 + Math.round(cols * rows * 0.04);
  } else if (objective.type === 'extract') {
    par = 30 + guards * 5 + tileFactor;
  } else if (objective.type === 'collect') {
    par = 34 + guards * 7 + tileFactor + objective.required * 8;
  } else if (objective.type === 'targets') {
    par = 32 + guards * 6 + tileFactor + Math.round(objective.count * 6);
  } else {
    par = 36 + guards * 9 + tileFactor;
  }
  if (cfg.ghost) par += 8;
  cfg.parTime = Math.round(par);
  if (blueprint.timed) {
    const factor = 1.3 - (tier - 1) * 0.008;
    cfg.timeLimit = Math.max(35, Math.round((cfg.parTime * factor) / 5) * 5);
  }

  const modText = `${cfg.ghost ? ' Silent Run: any alarm fails the contract.' : ''}${cfg.timed ? ' Timed extraction window.' : ''}`;
  cfg.description = `${regionDef.lore} ${objectiveText(objective, cfg)}`;
  cfg.brief = `${objectiveText(objective, cfg)}${modText}`.trim();
  const tips = [];
  if (objective.type === 'targets') {
    tips.push('Marked targets carry a gold diamond above their heads — optional guards can be avoided.');
  } else if (objective.type === 'collect') {
    tips.push('Intel caches glow violet and unlock extraction once every cache is recovered.');
  } else if (objective.type === 'survive') {
    tips.push('Stay mobile, use shadow pools and wait for the extraction window to open.');
  } else if (objective.type === 'extract') {
    tips.push('No kills are required — use shadow cover and keep moving.');
  }
  if (cfg.ghost) tips.push('Raising any alarm immediately fails this contract.');
  if (cfg.timed) tips.push('The extraction window closes when the timer runs out.');
  tips.push(regionDef.tip);
  cfg.tip = tips.join(' ');
  cfg.objectiveLabel = objectiveLabel(objective);
  cfg.objectiveSummary = objectiveSummary(objective);
  cfg.lootValue = { coins: cfg.loot.coins * 10, gems: cfg.loot.gems * 25 };
  return cfg;
}

export const MISSION_CONFIGS = REGION_DEFS.flatMap((regionDef, regionIndex) =>
  regionDef.blueprints.map((blueprint, within) => buildMissionConfig(regionDef, regionIndex, within, blueprint)),
);

const CONFIG_BY_ID = new Map(MISSION_CONFIGS.map((cfg) => [cfg.id, cfg]));

export function getLevelConfig(id) {
  return CONFIG_BY_ID.get(Number(id)) || null;
}

// ------------------------------------------------------------------ map generation

function makeGrid(cols, rows) {
  const grid = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let c = 0; c < cols; c++) {
      row.push(r === 0 || c === 0 || r === rows - 1 || c === cols - 1 ? '#' : '.');
    }
    grid.push(row);
  }
  return grid;
}

function innerBounds(cols, rows) {
  return { c0: 2, c1: cols - 3, r0: 2, r1: rows - 3 };
}

function tryPlaceRect(grid, bounds, rng, c, r, w, h, ch, prob = 1) {
  if (c < bounds.c0 || r < bounds.r0) return false;
  if (c + w - 1 > bounds.c1 || r + h - 1 > bounds.r1) return false;
  for (let rr = r; rr < r + h; rr++) {
    for (let cc = c; cc < c + w; cc++) {
      if (grid[rr][cc] !== '.') return false;
    }
  }
  if (prob < 1 && rng() > prob) return false;
  for (let rr = r; rr < r + h; rr++) {
    for (let cc = c; cc < c + w; cc++) grid[rr][cc] = ch;
  }
  return true;
}

function countChar(grid, ch) {
  let n = 0;
  for (const row of grid) for (const cell of row) if (cell === ch) n++;
  return n;
}

function buildPillars(grid, rng, b, density, cols, rows) {
  const area = (b.c1 - b.c0 + 1) * (b.r1 - b.r0 + 1);
  const wallTarget = Math.round(area * 0.13 * density);
  const crateTarget = Math.round(area * 0.07 * density);
  for (let i = 0; i < wallTarget * 5 && countChar(grid, '#') < 54 + wallTarget; i++) {
    const c = b.c0 + Math.floor(rng() * Math.max(1, b.c1 - b.c0));
    const r = b.r0 + Math.floor(rng() * Math.max(1, b.r1 - b.r0));
    const roll = rng();
    if (roll < 0.55) tryPlaceRect(grid, b, rng, c, r, 1, 1, '#', 0.75);
    else if (roll < 0.85) tryPlaceRect(grid, b, rng, c, r, 2, 2, '#', 0.65);
    else tryPlaceRect(grid, b, rng, c, r, 1, 2, '#', 0.6);
  }
  for (let i = 0; i < crateTarget * 6 && countChar(grid, 'C') < crateTarget; i++) {
    const c = b.c0 + Math.floor(rng() * Math.max(1, b.c1 - b.c0));
    const r = b.r0 + Math.floor(rng() * Math.max(1, b.r1 - b.r0));
    const roll = rng();
    if (roll < 0.55) tryPlaceRect(grid, b, rng, c, r, 1, 1, 'C', 0.8);
    else if (roll < 0.85) tryPlaceRect(grid, b, rng, c, r, 2, 1, 'C', 0.7);
    else tryPlaceRect(grid, b, rng, c, r, 1, 2, 'C', 0.7);
  }
}

function buildBlocks(grid, rng, b, density, cols, rows) {
  const stepC = 4;
  const stepR = 3;
  for (let r = b.r0; r <= b.r1 - 1; r += stepR) {
    for (let c = b.c0; c <= b.c1 - 1; c += stepC) {
      const rr = r + Math.floor(rng() * 2);
      const cc = c + Math.floor(rng() * 2);
      if (rng() < 0.82 * density + 0.1) {
        const roll = rng();
        const w = roll < 0.45 ? 2 : roll < 0.8 ? 3 : 2;
        const h = roll < 0.6 ? 2 : 2;
        tryPlaceRect(grid, b, rng, cc, rr, w, h, '#', 0.85);
      }
      if (rng() < 0.55 * density) {
        const side = rng();
        if (side < 0.5) tryPlaceRect(grid, b, rng, cc, rr + 2, rng() < 0.5 ? 1 : 2, 1, 'C', 0.8);
        else tryPlaceRect(grid, b, rng, cc + 2, rr, 1, rng() < 0.5 ? 1 : 2, 'C', 0.8);
      }
    }
  }
  const area = (b.c1 - b.c0 + 1) * (b.r1 - b.r0 + 1);
  const crateTarget = Math.max(4, Math.round(area * 0.06 * density));
  for (let i = 0; i < crateTarget * 8 && countChar(grid, 'C') < crateTarget; i++) {
    const c = b.c0 + Math.floor(rng() * Math.max(1, b.c1 - b.c0));
    const r = b.r0 + Math.floor(rng() * Math.max(1, b.r1 - b.r0));
    tryPlaceRect(grid, b, rng, c, r, 1, 1, 'C', 0.85);
  }
}

function buildAisles(grid, rng, b, density, cols, rows) {
  const horizontal = rng() < 0.6;
  const length = horizontal ? b.c1 - b.c0 + 1 : b.r1 - b.r0 + 1;
  const laneStep = 3;
  if (horizontal) {
    for (let r = b.r0 + 1; r <= b.r1; r += laneStep) {
      let gapPlaced = false;
      for (let c = b.c0; c <= b.c1; c++) {
        const gap = rng() < 0.16;
        if (gap) {
          gapPlaced = true;
          continue;
        }
        if (grid[r][c] === '.') grid[r][c] = '#';
      }
      if (!gapPlaced) {
        const gc = b.c0 + 1 + Math.floor(rng() * Math.max(1, length - 2));
        grid[r][clampInt(gc, b.c0, b.c1)] = '.';
      }
    }
  } else {
    for (let c = b.c0 + 1; c <= b.c1; c += laneStep) {
      let gapPlaced = false;
      for (let r = b.r0; r <= b.r1; r++) {
        const gap = rng() < 0.16;
        if (gap) {
          gapPlaced = true;
          continue;
        }
        if (grid[r][c] === '.') grid[r][c] = '#';
      }
      if (!gapPlaced) {
        const gr = b.r0 + 1 + Math.floor(rng() * Math.max(1, length - 2));
        grid[clampInt(gr, b.r0, b.r1)][c] = '.';
      }
    }
  }
  const area = (b.c1 - b.c0 + 1) * (b.r1 - b.r0 + 1);
  const crateTarget = Math.max(4, Math.round(area * 0.09 * density));
  for (let i = 0; i < crateTarget * 8 && countChar(grid, 'C') < crateTarget; i++) {
    const c = b.c0 + Math.floor(rng() * Math.max(1, b.c1 - b.c0));
    const r = b.r0 + Math.floor(rng() * Math.max(1, b.r1 - b.r0));
    const roll = rng();
    if (roll < 0.6) tryPlaceRect(grid, b, rng, c, r, 1, 1, 'C', 0.85);
    else if (roll < 0.85) tryPlaceRect(grid, b, rng, c, r, 2, 1, 'C', 0.75);
    else tryPlaceRect(grid, b, rng, c, r, 1, 2, 'C', 0.75);
  }
}

function buildChambers(grid, rng, b, density, cols, rows) {
  const doors = new Set();
  const key = (c, r) => `${c},${r}`;
  for (let c = b.c0 + 4; c <= b.c1 - 1; c += 5) {
    for (let r = b.r0; r <= b.r1; r++) grid[r][c] = '#';
    const doorCount = rng() < 0.55 ? 2 : 1;
    for (let d = 0; d < doorCount; d++) {
      const dr = b.r0 + 1 + Math.floor(rng() * Math.max(1, b.r1 - b.r0 - 1));
      grid[dr][c] = '.';
      doors.add(key(c, dr));
    }
  }
  for (let r = b.r0 + 3; r <= b.r1 - 1; r += 4) {
    for (let c = b.c0; c <= b.c1; c++) {
      if (doors.has(key(c, r))) continue;
      if (rng() < 0.16) continue;
      if (grid[r][c] === '.') grid[r][c] = '#';
    }
  }
  const area = (b.c1 - b.c0 + 1) * (b.r1 - b.r0 + 1);
  const crateTarget = Math.max(4, Math.round(area * 0.09 * density));
  for (let i = 0; i < crateTarget * 8 && countChar(grid, 'C') < crateTarget; i++) {
    const c = b.c0 + Math.floor(rng() * Math.max(1, b.c1 - b.c0));
    const r = b.r0 + Math.floor(rng() * Math.max(1, b.r1 - b.r0));
    const roll = rng();
    if (roll < 0.55) tryPlaceRect(grid, b, rng, c, r, 1, 1, 'C', 0.85);
    else if (roll < 0.85) tryPlaceRect(grid, b, rng, c, r, 2, 1, 'C', 0.75);
    else tryPlaceRect(grid, b, rng, c, r, 1, 2, 'C', 0.75);
  }
}

function buildMaze(grid, rng, b, density, cols, rows) {
  for (let r = b.r0; r <= b.r1; r++) {
    for (let c = b.c0; c <= b.c1; c++) {
      const lc = c - b.c0;
      const lr = r - b.r0;
      const onLine = lc % 2 === 0 || lr % 2 === 0;
      if (!onLine) continue;
      const pillar = lc % 2 === 0 && lr % 2 === 0;
      if (pillar) {
        if (rng() < 0.62) grid[r][c] = '#';
      } else if (rng() < 0.34 + density * 0.1) {
        grid[r][c] = '#';
      }
    }
  }
  const area = (b.c1 - b.c0 + 1) * (b.r1 - b.r0 + 1);
  const crateTarget = Math.max(4, Math.round(area * 0.06 * density));
  for (let i = 0; i < crateTarget * 8 && countChar(grid, 'C') < crateTarget; i++) {
    const c = b.c0 + Math.floor(rng() * Math.max(1, b.c1 - b.c0));
    const r = b.r0 + Math.floor(rng() * Math.max(1, b.r1 - b.r0));
    tryPlaceRect(grid, b, rng, c, r, 1, 1, 'C', 0.85);
  }
}

function clampInt(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function buildObstacles(grid, config, rng) {
  const cols = config.cols;
  const rows = config.rows;
  const b = innerBounds(cols, rows);
  switch (config.layout) {
    case 'blocks':
      buildBlocks(grid, rng, b, config.density, cols, rows);
      break;
    case 'aisles':
      buildAisles(grid, rng, b, config.density, cols, rows);
      break;
    case 'chambers':
      buildChambers(grid, rng, b, config.density, cols, rows);
      break;
    case 'maze':
      buildMaze(grid, rng, b, config.density, cols, rows);
      break;
    default:
      buildPillars(grid, rng, b, config.density, cols, rows);
  }
  // Guarantee a minimum of cover crates and avoid pathological empty layouts.
  let guard = 0;
  while (countChar(grid, 'C') < 3 && guard < 80) {
    guard++;
    const c = b.c0 + Math.floor(rng() * Math.max(1, b.c1 - b.c0));
    const r = b.r0 + Math.floor(rng() * Math.max(1, b.r1 - b.r0));
    tryPlaceRect(grid, b, rng, c, r, 1, 1, 'C', 1);
  }
}

function walkable(ch) {
  return ch !== '#' && ch !== 'C';
}

function bfsFrom(grid, sc, sr) {
  const rows = grid.length;
  const cols = grid[0].length;
  const dist = new Int32Array(cols * rows).fill(-1);
  const queue = [[sc, sr]];
  const startIdx = sr * cols + sc;
  dist[startIdx] = 0;
  for (let head = 0; head < queue.length; head++) {
    const [c, r] = queue[head];
    const d = dist[r * cols + c];
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      if (!walkable(grid[nr][nc])) continue;
      const ni = nr * cols + nc;
      if (dist[ni] !== -1) continue;
      dist[ni] = d + 1;
      queue.push([nc, nr]);
    }
  }
  return { dist, cells: queue };
}

function buildGuardRoutes(config, grid, reachable, spawn, pathfinder, occupied) {
  const rng = mulberry32((config.seed ^ 0x27d4eb2f) >>> 0);
  const plan = planGuards(config);
  const spawnWorld = pathfinder.tileToWorld(spawn.c, spawn.r);
  const tileOf = (key) => key.split(',').map(Number);
  const taken = new Set(occupied);
  const guards = [];

  for (let gi = 0; gi < plan.length; gi++) {
    const spec = plan[gi];
    const gCfg = GUARD_TYPES[spec.type];
    const vision = gCfg.visionRange * config.visionScale;
    const safeTiles = (vision + 1.8) / TILE_SIZE;
    const candidates = reachable.filter(([c, r]) => {
      if (taken.has(`${c},${r}`)) return false;
      return Math.hypot(c - spawn.c, r - spawn.r) > safeTiles;
    });
    if (candidates.length < 2) return null;

    const wanted = 2 + (rng() < 0.6 ? 1 : 0) + (config.tier >= 6 && rng() < 0.45 ? 1 : 0);
    let route = null;
    for (let attempt = 0; attempt < 70 && !route; attempt++) {
      const count = attempt < 40 ? wanted : 2;
      const picks = [];
      const local = new Set();
      let tries = 0;
      while (picks.length < count && tries < 90) {
        tries++;
        const [c, r] = candidates[Math.floor(rng() * candidates.length)];
        const k = `${c},${r}`;
        if (local.has(k)) continue;
        let ok = true;
        for (const p of picks) {
          if (Math.hypot(c - p[0], r - p[1]) < 2.2) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        local.add(k);
        picks.push([c, r]);
      }
      if (picks.length < 2) continue;

      let safe = true;
      for (let i = 0; i < picks.length && safe; i++) {
        const a = picks[i];
        const b = picks[(i + 1) % picks.length];
        const wa = pathfinder.tileToWorld(a[0], a[1]);
        const wb = pathfinder.tileToWorld(b[0], b[1]);
        const path = pathfinder.findPath(wa.x, wa.z, wb.x, wb.z);
        if (!path.length) {
          safe = false;
          break;
        }
        let px = wa.x;
        let pz = wa.z;
        for (const pt of path) {
          const segLen = Math.hypot(pt.x - px, pt.z - pz);
          const steps = Math.max(1, Math.ceil(segLen / 0.6));
          for (let s = 0; s <= steps; s++) {
            const x = px + ((pt.x - px) * s) / steps;
            const z = pz + ((pt.z - pz) * s) / steps;
            if (Math.hypot(x - spawnWorld.x, z - spawnWorld.z) <= vision + 0.9) {
              safe = false;
              break;
            }
          }
          if (!safe) break;
          px = pt.x;
          pz = pt.z;
        }
      }
      if (safe) route = picks;
    }
    if (!route) return null;

    for (const [c, r] of route) taken.add(`${c},${r}`);
    for (const [c, r] of route) {
      const tile = pathfinder.tileToWorld(c, r);
      // Extract world coords later when building the level.
      void tile;
    }
    const baseWait = gCfg.waitTime;
    const wait = Math.max(
      0.55,
      Math.round((baseWait * (1 - config.tier * 0.02) + (rng() - 0.5) * 0.24) * 100) / 100,
    );
    guards.push({
      type: spec.type,
      route: route.map(([c, r]) => [c, r]),
      wait,
      target: spec.target,
    });
  }
  void tileOf;
  return guards;
}

function tryGenerateLevel(config, attempt, lightMode = false) {
  const rng = mulberry32((config.seed + attempt * 7919 + 0x85ebca6b) >>> 0);
  const cols = config.cols;
  const rows = config.rows;
  const grid = makeGrid(cols, rows);
  const b = innerBounds(cols, rows);

  if (lightMode) {
    // Ultra-safe fallback: a handful of crates only.
    for (let i = 0; i < 6; i++) {
      const c = b.c0 + Math.floor(rng() * Math.max(1, b.c1 - b.c0));
      const r = b.r0 + Math.floor(rng() * Math.max(1, b.r1 - b.r0));
      tryPlaceRect(grid, b, rng, c, r, 1, 1, 'C', 1);
    }
  } else {
    buildObstacles(grid, config, rng);
  }

  // Start on a corner of the obstacle-free inner ring, so the outer walkway
  // always stays connected regardless of the generated interior.
  const corners = [
    [1, 1],
    [cols - 2, 1],
    [1, rows - 2],
    [cols - 2, rows - 2],
  ];
  const [sc, sr] = corners[Math.floor(rng() * corners.length)];
  // Clear a small pocket beside the insertion corner.
  for (const [dc, dr] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) {
    const c = sc + dc;
    const r = sr + dr;
    if (c > 0 && r > 0 && c < cols - 1 && r < rows - 1 && grid[r][c] === '#') {
      grid[r][c] = '.';
    }
  }
  grid[sr][sc] = 'S';

  const { dist, cells } = bfsFrom(grid, sc, sr);
  const innerArea = Math.max(1, (b.c1 - b.c0 + 1) * (b.r1 - b.r0 + 1));
  if (cells.length < Math.max(30, Math.round((cols + rows) * 2 + innerArea * 0.28))) return null;

  const reachable = cells.filter(([c, r]) => !(c === sc && r === sr));
  if (reachable.length < config.guardCount * 3 + 12) return null;

  // Exit at the reachable tile farthest from the insertion point.
  let exit = null;
  let bestDist = -1;
  for (const [c, r] of reachable) {
    const d = dist[r * cols + c] + rng() * 0.4;
    if (d > bestDist) {
      bestDist = d;
      exit = [c, r];
    }
  }
  if (!exit) return null;
  grid[exit[1]][exit[0]] = 'E';

  const occupied = new Set([`${sc},${sr}`, `${exit[0]},${exit[1]}`]);
  const takeCell = (list, predicate = null) => {
    const pool = list.filter(([c, r]) => {
      const k = `${c},${r}`;
      if (occupied.has(k)) return false;
      return predicate ? predicate(c, r) : true;
    });
    if (!pool.length) return null;
    const [c, r] = pool[Math.floor(rng() * pool.length)];
    occupied.add(`${c},${r}`);
    return [c, r];
  };

  // Hide spots: prefer tiles tucked beside cover.
  const coverAdjacent = ([c, r]) => {
    let walls = 0;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const cell = grid[r + dr]?.[c + dc];
      if (cell === '#' || cell === 'C') walls++;
    }
    return walls;
  };
  const hideCount = 1 + Math.floor(config.tier / 3);
  const hideCandidates = reachable
    .filter(([c, r]) => dist[r * cols + c] >= 2)
    .map((cell) => ({ cell, cover: coverAdjacent(cell) + rng() * 1.5 }))
    .sort((a, b2) => b2.cover - a.cover)
    .slice(0, Math.max(hideCount * 5, 12))
    .map((x) => x.cell);
  for (let i = 0; i < hideCount; i++) {
    const spot =
      takeCell(hideCandidates) ||
      takeCell(reachable, (c, r) => dist[r * cols + c] >= 2);
    if (!spot) return null;
    grid[spot[1]][spot[0]] = 'H';
  }

  const pathfinder = new GridPathfinder({ map: grid.map((row) => row.join('')) });
  const guards = buildGuardRoutes(config, grid, reachable, { c: sc, r: sr }, pathfinder, occupied);
  if (!guards) return null;

  // Reserve waypoint tiles so pickups never sit under a guard post.
  for (const g of guards) for (const [c, r] of g.route) occupied.add(`${c},${r}`);

  const placePickups = (count, ch) => {
    for (let i = 0; i < count; i++) {
      const spot =
        takeCell(reachable, (c, r) => dist[r * cols + c] >= 1 && grid[r][c] === '.') ||
        takeCell(reachable, (c, r) => grid[r][c] === '.');
      if (!spot) return false;
      grid[spot[1]][spot[0]] = ch;
    }
    return true;
  };
  if (!placePickups(config.loot.coins, 'c')) return null;
  if (!placePickups(config.loot.gems, 'g')) return null;
  if (!placePickups(config.loot.intel, 'I')) return null;

  // Final sanity: map has all required tile types.
  const counts = countGrid(grid);
  if (counts.crates < 3 || counts.hides < 1 || counts.coins < 2 || counts.gems < 2) return null;
  if (counts.intel < config.loot.intel) return null;

  const map = grid.map((row) => row.join(''));
  return {
    ...config,
    map,
    guards,
    theme: REGION_THEMES[config.themeId] || FACILITY_THEME,
  };
}

function countGrid(grid) {
  const out = { walls: 0, crates: 0, hides: 0, coins: 0, gems: 0, intel: 0 };
  for (const row of grid) {
    for (const ch of row) {
      if (ch === '#') out.walls++;
      else if (ch === 'C') out.crates++;
      else if (ch === 'H') out.hides++;
      else if (ch === 'c') out.coins++;
      else if (ch === 'g') out.gems++;
      else if (ch === 'I') out.intel++;
    }
  }
  return out;
}

function generateLevel(config) {
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      const level = tryGenerateLevel(config, attempt, false);
      if (level) return level;
    } catch {
      /* retry with a new deterministic seed */
    }
  }
  // Last-resort deterministic fallback; the light layout virtually always
  // succeeds on the first try.
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      const level = tryGenerateLevel(config, 100 + attempt, true);
      if (level) return level;
    } catch {
      /* keep trying */
    }
  }
  throw new Error(`Could not generate mission ${config.id} (${config.name})`);
}

const LEVEL_CACHE = new Map();

export function getLevel(id) {
  const numeric = Number(id);
  const config = getLevelConfig(numeric);
  if (!config) return null;
  if (LEVEL_CACHE.has(numeric)) return LEVEL_CACHE.get(numeric);
  const level = generateLevel(config);
  LEVEL_CACHE.set(numeric, level);
  return level;
}

export function clearLevelCache() {
  LEVEL_CACHE.clear();
}

// ------------------------------------------------------------------ legacy helpers

export function tileCounts(level) {
  const counts = countGrid(level.map.map((row) => [...row]));
  return {
    rows: level.map.length,
    cols: level.map[0].length,
    ...counts,
  };
}

export function levelLootValues(level) {
  const t = tileCounts(level);
  return { coins: t.coins * 10, gems: t.gems * 25 };
}

export function normalizePlayerProfile(profile) {
  const levels = profile && typeof profile.levels === 'object' && profile.levels ? profile.levels : {};
  const completed = new Set();
  for (let i = 1; i <= MISSION_COUNT; i++) {
    if (levels[String(i)] && levels[String(i)].completed) completed.add(i);
  }
  const unlocked = [1];
  for (let i = 2; i <= MISSION_COUNT; i++) {
    if (completed.has(i - 1)) unlocked.push(i);
    else break;
  }
  return { completed, unlocked };
}
