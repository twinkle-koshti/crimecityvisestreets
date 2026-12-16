// Central tuning for Crime City: Vice Streets.
// All characters, environments and audio are original procedural assets.

export const GAME = {
  title: 'Crime City: Vice Streets',
  subtitle: 'Vice Streets',
  version: '1.0.0',
  tagline: 'Sunset heists, crooked cops and a neon city that never sleeps. Steal rides, take the rooftops and outrun the Watch.',
  apiPort: 8000,
};

// ---------------------------------------------------------------------------
// Deployment endpoints
//
// Production builds read VITE_API_BASE_URL at build time (see
// frontend/.env.production). The API base URL is public information - no
// secret is stored here.
//
// Local development keeps working with no env file: on a loopback/LAN host the
// backend defaults to <same-host>:8000. If a build has no env value and is
// served from a public host, API_BASE stays empty (same-origin requests) so no
// private/incorrect backend host is invented.
// ---------------------------------------------------------------------------
export const DEV_API_PORT = 8000;
const DEV_LOOPBACK_HOST = '127.0.0.1';
const PRIVATE_HOST_RE =
  /^(?:localhost|127\.0\.0\.1|\[::1\]|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2})$/i;

export function normalizeApiBase(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim().replace(/\/+$/, '');
  return /^https?:\/\/[^\s/]+/i.test(trimmed) ? trimmed : '';
}

export function resolveApiBase(envValue, currentLocation = typeof location !== 'undefined' ? location : null) {
  const fromEnv = normalizeApiBase(envValue);
  if (fromEnv) return fromEnv;
  if (!currentLocation) return `http://${DEV_LOOPBACK_HOST}:${DEV_API_PORT}`;
  const hostname = currentLocation.hostname || '';
  if (PRIVATE_HOST_RE.test(hostname)) {
    return `http://${hostname}:${DEV_API_PORT}`;
  }
  return '';
}

export function toWebSocketUrl(
  apiBase,
  path = '/ws',
  currentLocation = typeof location !== 'undefined' ? location : null,
) {
  let base = normalizeApiBase(apiBase);
  if (!base) {
    // Mirror resolveApiBase: only assume a local backend for dev hosts. Never
    // guess a WebSocket host for a public deployment.
    if (!currentLocation) {
      base = `http://${DEV_LOOPBACK_HOST}:${DEV_API_PORT}`;
    } else if (PRIVATE_HOST_RE.test(currentLocation.hostname || '')) {
      base = `http://${currentLocation.hostname}:${DEV_API_PORT}`;
    } else {
      return '';
    }
  }
  // http -> ws, https -> wss (TLS is required for wss in production).
  const wsBase = base.replace(/^http/i, 'ws').replace(/\/+$/, '');
  const cleanPath = path ? (path.startsWith('/') ? path : `/${path}`) : '';
  return `${wsBase}${cleanPath}`;
}

const ENV_API_BASE =
  typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_API_BASE_URL : '';

export const API_BASE = resolveApiBase(ENV_API_BASE);
export const WS_URL = toWebSocketUrl(API_BASE);

export const TILE_SIZE = 2.0;
export const PLAYER_RADIUS = 0.42;
export const TAKEDOWN_RANGE = 2.45;
export const TAKEDOWN_COOLDOWN = 0.5;
export const ATTACK_ANIM_TIME = 0.34;
export const PICKUP_RADIUS = 1.15;
export const EXIT_RADIUS = 1.35;
export const HIDE_EXPOSE_RADIUS = 1.35;
export const HIDE_RING_RADIUS = 1.35;
export const PLAYER_INVULN_SECONDS = 0.8;
export const MAX_ATTACKERS = 2;
export const RUN_DETECTION_MULT = 1.35;

export const REWARDS = {
  coin: { label: 'Gold Coin', value: 10, color: 0xffc857, css: '#ffc857' },
  gem: { label: 'Vice Gem', value: 25, color: 0x53e6ff, css: '#53e6ff' },
};

export const PRODUCT_VERSION = '1.0.0';

export const DEFAULT_SETTINGS = {
  soundEnabled: true,
  musicEnabled: true,
  sfxEnabled: true,
  masterVolume: 0.8,
  musicVolume: 0.45,
  sfxVolume: 0.75,
  showVisionCones: true,
  screenShake: true,
  showEnemyMarkers: true,
  tutorialCompleted: false,
  theme: 'dark',
};

export const CHARACTERS = [
  {
    id: 'kestrel',
    name: 'Kestrel',
    title: 'The Quiet Blade',
    role: 'Balanced Infiltrator',
    cost: 0,
    hp: 100,
    speed: 4.6,
    runSpeed: 6.2,
    stats: { Speed: 3, Stealth: 3, Power: 3 },
    ability: {
      id: 'dash',
      name: 'Phantom Dash',
      cooldown: 7,
      duration: 0.22,
      distance: 5.2,
      description: 'Slip through danger with a silent 5-metre dash and a brief flash of invulnerability.',
      icon: 'dash',
    },
    palette: {
      suit: 0x182433,
      secondary: 0x22384a,
      trim: 0x21d4c4,
      accent: 0x53f2df,
      cloth: 0x0e1723,
      skin: 0xd8b396,
      mask: 0x101820,
      metal: 0xb9c7d4,
      glow: 0x4cfff0,
    },
    description: 'A poised rooftop infiltrator with a teal-lined half cloak, twin whisper daggers and a steady nerve.',
  },
  {
    id: 'vesper',
    name: 'Vesper',
    title: 'The Crimson Veil',
    role: 'Stealth Specialist',
    cost: 60,
    hp: 100,
    speed: 4.4,
    runSpeed: 5.9,
    stats: { Speed: 3, Stealth: 5, Power: 3 },
    ability: {
      id: 'veil',
      name: 'Shadow Veil',
      cooldown: 15,
      duration: 5.0,
      description: 'Melt into the dark for 5 seconds — guards cannot see you unless they are right on top of you.',
      icon: 'veil',
    },
    palette: {
      suit: 0x25131b,
      secondary: 0x3d1d2a,
      trim: 0xe0475f,
      accent: 0xff6b82,
      cloth: 0x140d12,
      skin: 0xe0b9a3,
      mask: 0x1a0e14,
      metal: 0xb9b3c4,
      glow: 0xff5a76,
    },
    description: 'A theatrical night stalker in a wide-brim shadow hat and long crimson-lined coat, carrying paired curved fangs.',
  },
  {
    id: 'mistral',
    name: 'Mistral',
    title: 'The Gale Wraith',
    role: 'Swift Phantom',
    cost: 140,
    hp: 90,
    speed: 5.0,
    runSpeed: 6.7,
    stats: { Speed: 5, Stealth: 3, Power: 2 },
    ability: {
      id: 'gale',
      name: 'Gale Step',
      cooldown: 11,
      duration: 3.6,
      speedMult: 1.55,
      description: 'Ride the wind for 3.6 seconds, boosting movement speed by 55% to cross open ground or break pursuit.',
      icon: 'gale',
    },
    palette: {
      suit: 0x252a4d,
      secondary: 0x3a4278,
      trim: 0xb9c8ff,
      accent: 0xd8e4ff,
      cloth: 0x181c36,
      skin: 0xe7c6ad,
      mask: 0x171a2c,
      metal: 0xd7e1ef,
      glow: 0xb8d4ff,
    },
    description: 'A pale-haired wind runner in a split indigo cloak, fanned twin blades and a flowing white scarf.',
  },
];

export const CHARACTERS_BY_ID = Object.fromEntries(CHARACTERS.map((c) => [c.id, c]));

export const GUARD_TYPES = {
  sentry: {
    id: 'sentry',
    name: 'Police Guard',
    radius: 0.5,
    speed: 2.15,
    chaseSpeed: 3.2,
    searchSpeed: 2.5,
    visionRange: 10.5,
    fovDeg: 64,
    detectTime: 0.95,
    alertTime: 0.55,
    loseSightTime: 2.4,
    searchTime: 5.2,
    attackRange: 1.35,
    attackDamage: 20,
    attackWindup: 0.46,
    attackCooldown: 1.55,
    waitTime: 1.2,
    xp: 1,
    palette: { coat: 0x3f6fb5, coatDark: 0x274a7c, trim: 0xffd166, metal: 0xc2d0de, skin: 0xe0b18e, lamp: 0xffd166, dark: 0x1a2c47 },
  },
  warden: {
    id: 'warden',
    name: 'Heavy Guard',
    radius: 0.58,
    speed: 1.65,
    chaseSpeed: 2.65,
    searchSpeed: 2.0,
    visionRange: 11.5,
    fovDeg: 58,
    detectTime: 0.9,
    alertTime: 0.65,
    loseSightTime: 2.8,
    searchTime: 5.8,
    attackRange: 1.55,
    attackDamage: 28,
    attackWindup: 0.62,
    attackCooldown: 1.95,
    waitTime: 1.6,
    xp: 2,
    palette: { coat: 0x6d5340, coatDark: 0x3d2e22, trim: 0xff9d4a, metal: 0xc4bdb2, skin: 0xd2a184, lamp: 0xffa64d, dark: 0x2a201a },
  },
  scout: {
    id: 'scout',
    name: 'Fast Scout',
    radius: 0.44,
    speed: 2.55,
    chaseSpeed: 3.75,
    searchSpeed: 2.9,
    visionRange: 10.0,
    fovDeg: 72,
    detectTime: 0.68,
    alertTime: 0.42,
    loseSightTime: 2.0,
    searchTime: 4.6,
    attackRange: 1.25,
    attackDamage: 15,
    attackWindup: 0.36,
    attackCooldown: 1.15,
    waitTime: 0.8,
    xp: 1,
    palette: { coat: 0xd23a52, coatDark: 0x7c1e30, trim: 0xffd36b, metal: 0xa7b0bf, skin: 0xe0b594, lamp: 0xff7b6b, dark: 0x2a1219 },
  },
  tactical: {
    id: 'tactical',
    name: 'Tactical Guard',
    radius: 0.52,
    speed: 2.05,
    chaseSpeed: 3.35,
    searchSpeed: 2.45,
    visionRange: 10.8,
    fovDeg: 68,
    detectTime: 0.82,
    alertTime: 0.48,
    loseSightTime: 2.3,
    searchTime: 5.2,
    attackRange: 1.45,
    attackDamage: 22,
    attackWindup: 0.48,
    attackCooldown: 1.5,
    waitTime: 1.1,
    xp: 2,
    palette: { coat: 0x1f8a8a, coatDark: 0x0f4f57, trim: 0xffe066, metal: 0xc8d4de, skin: 0xd8ad8e, lamp: 0x5ff0ff, dark: 0x0d1f24 },
  },
  sniper: {
    id: 'sniper',
    name: 'Sniper',
    radius: 0.46,
    speed: 1.9,
    chaseSpeed: 2.8,
    searchSpeed: 2.3,
    visionRange: 14.0,
    fovDeg: 42,
    detectTime: 0.85,
    alertTime: 0.5,
    loseSightTime: 2.6,
    searchTime: 5.4,
    attackRange: 1.3,
    attackDamage: 18,
    attackWindup: 0.5,
    attackCooldown: 1.7,
    waitTime: 1.4,
    xp: 2,
    palette: { coat: 0x6b7a3a, coatDark: 0x3c4522, trim: 0xffd36b, metal: 0xa8b09a, skin: 0xcfa58a, lamp: 0xffe36b, dark: 0x1c2112 },
  },
  elite: {
    id: 'elite',
    name: 'Elite Guard',
    radius: 0.54,
    speed: 2.35,
    chaseSpeed: 3.65,
    searchSpeed: 2.75,
    visionRange: 11.8,
    fovDeg: 68,
    detectTime: 0.72,
    alertTime: 0.42,
    loseSightTime: 2.5,
    searchTime: 5.6,
    attackRange: 1.5,
    attackDamage: 26,
    attackWindup: 0.46,
    attackCooldown: 1.35,
    waitTime: 0.9,
    xp: 3,
    palette: { coat: 0x2b2440, coatDark: 0x161228, trim: 0xffd166, metal: 0xe6e9f2, skin: 0xe0b9a3, lamp: 0xffcf5a, dark: 0x100d1c },
  },
};

export const MOVE_KEYS = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  run: ['ShiftLeft', 'ShiftRight'],
};

export const LEVEL_THEME_CSS = {
  facility: { accent: '#37e0c8', secondary: '#7a8cff' },
  warehouse: { accent: '#ffb84d', secondary: '#ff7a59' },
  laboratory: { accent: '#58e6ff', secondary: '#b58cff' },
  military: { accent: '#d7d16a', secondary: '#ff9c58' },
  fortress: { accent: '#9ab8ff', secondary: '#ff6b8a' },
  downtown: { accent: '#ff6bcb', secondary: '#ffb86b' },
  harbour: { accent: '#5fe0d0', secondary: '#7fb8ff' },
  nightcity: { accent: '#ff5fd2', secondary: '#53e6ff' },
  luxury: { accent: '#ffd36b', secondary: '#ff9c7a' },
  airport: { accent: '#7fd4ff', secondary: '#ffb86b' },
  government: { accent: '#8ff0b8', secondary: '#9ad6ff' },
};
