// Persistence layer: FastAPI/SQLite backend with a transparent localStorage
// fallback so the game keeps working if the backend is temporarily offline.

import { API_BASE, DEFAULT_SETTINGS, CHARACTERS, CHARACTERS_BY_ID, PRODUCT_VERSION } from './config.js';
import { normalizePlayerProfile } from './levels.js';

const KEY_PLAYER = 'shadowHunter.playerKey.v1';
const KEY_PROFILE = 'shadowHunter.profile.v1';
const RATING_RANK = { B: 1, A: 2, S: 3 };

function randomKey() {
  const bytes = new Uint8Array(5);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `hunter-${hex}`;
}

function clampVol(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.min(1, Math.max(0, n)) * 1000) / 1000;
}

export function sanitizeSettings(raw, base = DEFAULT_SETTINGS) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const prev = base && typeof base === 'object' ? { ...DEFAULT_SETTINGS, ...base } : DEFAULT_SETTINGS;
  const out = {
    soundEnabled: typeof src.soundEnabled === 'boolean' ? src.soundEnabled : prev.soundEnabled,
    musicEnabled: typeof src.musicEnabled === 'boolean' ? src.musicEnabled : prev.musicEnabled,
    sfxEnabled: typeof src.sfxEnabled === 'boolean' ? src.sfxEnabled : prev.sfxEnabled,
    masterVolume: 'masterVolume' in src ? clampVol(src.masterVolume, prev.masterVolume) : prev.masterVolume,
    musicVolume: 'musicVolume' in src ? clampVol(src.musicVolume, prev.musicVolume) : prev.musicVolume,
    sfxVolume: 'sfxVolume' in src ? clampVol(src.sfxVolume, prev.sfxVolume) : prev.sfxVolume,
    showVisionCones:
      typeof src.showVisionCones === 'boolean' ? src.showVisionCones : prev.showVisionCones,
    screenShake: typeof src.screenShake === 'boolean' ? src.screenShake : prev.screenShake,
    showEnemyMarkers:
      typeof src.showEnemyMarkers === 'boolean'
        ? src.showEnemyMarkers
        : prev.showEnemyMarkers ?? DEFAULT_SETTINGS.showEnemyMarkers,
    tutorialCompleted:
      typeof src.tutorialCompleted === 'boolean'
        ? src.tutorialCompleted
        : prev.tutorialCompleted ?? DEFAULT_SETTINGS.tutorialCompleted,
    theme: src.theme === 'light' || src.theme === 'dark' ? src.theme : prev.theme || 'dark',
  };
  return out;
}

export function defaultProfile(playerKey = 'hunter-local') {
  return {
    player_key: playerKey,
    coins: 0,
    gems: 0,
    total_coins_earned: 0,
    total_gems_collected: 0,
    selected_character: 'kestrel',
    unlocked_characters: ['kestrel'],
    settings: { ...DEFAULT_SETTINGS },
    levels: {},
    unlocked_levels: [1],
    total_takedowns: 0,
    total_completions: 0,
    created_at: null,
    updated_at: null,
  };
}

function finalizeProfile(profile) {
  const base = defaultProfile(profile.player_key || 'hunter-local');
  const merged = { ...base, ...profile };
  merged.settings = sanitizeSettings(profile.settings, DEFAULT_SETTINGS);
  if (!Array.isArray(merged.unlocked_characters) || merged.unlocked_characters.length === 0) {
    merged.unlocked_characters = ['kestrel'];
  }
  merged.unlocked_characters = merged.unlocked_characters.filter((id) => CHARACTERS_BY_ID[id]);
  if (!merged.unlocked_characters.includes('kestrel')) merged.unlocked_characters.unshift('kestrel');
  if (!merged.unlocked_characters.includes(merged.selected_character)) {
    merged.selected_character = 'kestrel';
  }
  if (!merged.levels || typeof merged.levels !== 'object') merged.levels = {};
  merged.unlocked_levels = normalizePlayerProfile(merged).unlocked;
  merged.total_coins_earned = merged.total_coins_earned ?? 0;
  merged.total_gems_collected = merged.total_gems_collected ?? 0;
  merged.total_takedowns = merged.total_takedowns ?? 0;
  merged.total_completions = merged.total_completions ?? 0;
  return merged;
}

export class Persistence {
  constructor(overrides = {}) {
    this.storage = overrides.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    // Production API host comes from VITE_API_BASE_URL (see config.js); local
    // development falls back to the loopback/LAN backend on port 8000.
    this.apiBase = overrides.apiBase || API_BASE;
    this.online = false;
    this.status = 'offline';
    this.timeoutMs = overrides.timeoutMs ?? 3500;
    this.playerKey = this._resolvePlayerKey(overrides.playerKey);
    this.profile = this._readLocalProfile() || defaultProfile(this.playerKey);
    this.profile.player_key = this.playerKey;
  }

  _resolvePlayerKey(explicit) {
    if (explicit && /^[A-Za-z0-9_.:-]{1,64}$/.test(explicit)) return explicit;
    try {
      const fromQuery =
        typeof location !== 'undefined' ? new URLSearchParams(location.search).get('player') : null;
      if (fromQuery && /^[A-Za-z0-9_.:-]{1,64}$/.test(fromQuery)) {
        this.storage?.setItem(KEY_PLAYER, fromQuery);
        return fromQuery;
      }
    } catch {
      /* ignore malformed query */
    }
    let key = null;
    try {
      key = this.storage?.getItem(KEY_PLAYER) || null;
    } catch {
      key = null;
    }
    if (!key || !/^[A-Za-z0-9_.:-]{1,64}$/.test(key)) {
      key = randomKey();
      try {
        this.storage?.setItem(KEY_PLAYER, key);
      } catch {
        /* storage disabled */
      }
    }
    return key;
  }

  _readLocalProfile() {
    try {
      const raw = this.storage?.getItem(KEY_PROFILE);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      return finalizeProfile(parsed);
    } catch {
      return null;
    }
  }

  saveLocal() {
    try {
      this.profile = finalizeProfile(this.profile);
      this.storage?.setItem(KEY_PROFILE, JSON.stringify(this.profile));
    } catch {
      /* storage may be unavailable in private mode */
    }
    return this.profile;
  }

  async _fetchJson(path, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${this.apiBase}${path}`, {
        ...options,
        headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
        signal: controller.signal,
      });
      let body = null;
      try {
        body = await res.json();
      } catch {
        body = null;
      }
      if (!res.ok) {
        const detail = (body && (body.detail || body.message)) || `Request failed (${res.status})`;
        const err = new Error(typeof detail === 'string' ? detail : JSON.stringify(detail));
        err.status = res.status;
        throw err;
      }
      return body;
    } finally {
      clearTimeout(timer);
    }
  }

  _setOnline(flag) {
    this.online = flag;
    this.status = flag ? 'online' : 'offline';
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('shadowhunter:sync', { detail: { online: flag, status: this.status } }),
      );
    }
  }

  async loadProfile() {
    const local = this._readLocalProfile();
    if (local) this.profile = local;
    try {
      const server = await this._fetchJson(`/api/hunter/profile/${encodeURIComponent(this.playerKey)}`);
      if (server && typeof server === 'object') {
        this.profile = finalizeProfile({ ...server, player_key: this.playerKey });
        const localCoins = Number(local?.coins ?? 0);
        const localGems = Number(local?.gems ?? 0);
        // If a previous offline session earned more coins than the server knows
        // about, keep the local wallet rather than silently losing progress.
        if (local && (localCoins > this.profile.coins || localGems > this.profile.gems)) {
          const merged = {
            ...this.profile,
            coins: Math.max(this.profile.coins, localCoins),
            gems: Math.max(this.profile.gems, localGems),
          };
          this.profile = merged;
        }
        this._setOnline(true);
        this.saveLocal();
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('shadowhunter:profile', { detail: { profile: this.profile } }));
        }
        return this.profile;
      }
    } catch {
      /* fall back to local progress */
    }
    this._setOnline(false);
    this.profile = finalizeProfile(this.profile || defaultProfile(this.playerKey));
    this.saveLocal();
    return this.profile;
  }

  async updateProfile(patch) {
    try {
      const body = await this._fetchJson(`/api/hunter/profile/${encodeURIComponent(this.playerKey)}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      if (body && body.player_key) {
        this.profile = finalizeProfile(body);
        this._setOnline(true);
        this.saveLocal();
        return this.profile;
      }
    } catch (err) {
      if (err && err.status && err.status < 500) throw err;
      this._setOnline(false);
    }
    // Offline/local fallback mirroring backend validation rules.
    const next = { ...this.profile };
    next.unlocked_characters = [...next.unlocked_characters];
    next.levels = { ...next.levels };
    if (patch.unlock_character) {
      const id = patch.unlock_character;
      const cfg = CHARACTERS_BY_ID[id];
      if (!cfg) throw new Error('Unknown character');
      if (!next.unlocked_characters.includes(id)) {
        if (next.coins < cfg.cost) {
          throw new Error(
            `Not enough coins: need ${cfg.cost - next.coins} more for ${cfg.name}`,
          );
        }
        next.coins -= cfg.cost;
        next.unlocked_characters.push(id);
        if (!patch.selected_character) next.selected_character = id;
      }
    }
    if (patch.selected_character) {
      const id = patch.selected_character;
      if (!CHARACTERS_BY_ID[id]) throw new Error('Unknown character');
      if (!next.unlocked_characters.includes(id)) throw new Error('Character is locked');
      next.selected_character = id;
    }
    if (patch.settings) {
      next.settings = sanitizeSettings(patch.settings, next.settings);
    }
    this.profile = finalizeProfile(next);
    this.saveLocal();
    return this.profile;
  }

  _applyRunLocal(run) {
    const levelId = Math.max(1, Math.min(100, Number(run.level_id) || 1));
    const charId = run.character_id || 'kestrel';
    const next = { ...this.profile };
    next.levels = { ...next.levels };
    next.unlocked_characters = [...next.unlocked_characters];
    if (!CHARACTERS_BY_ID[charId]) throw new Error('Unknown character');
    if (!next.unlocked_characters.includes(charId)) throw new Error('Character is locked');
    const completed = !!run.completed;
    const timeS = Math.max(0, Number(run.time_s) || 0);
    const takedowns = Math.max(0, Math.min(50, Number(run.takedowns) || 0));
    const coins = completed ? Math.max(0, Math.min(500, Math.round(Number(run.coins_collected) || 0))) : 0;
    const gems = completed ? Math.max(0, Math.min(100, Math.round(Number(run.gems_collected) || 0))) : 0;
    const rating = RATING_RANK[String(run.rating || 'B').toUpperCase()] ? String(run.rating).toUpperCase() : 'B';

    if (completed) {
      if (levelId > 1 && !(next.levels[String(levelId - 1)]?.completed)) {
        throw new Error('Level is locked');
      }
      const key = String(levelId);
      const existing = next.levels[key];
      if (!existing) {
        next.levels[key] = {
          completed: true,
          best_time_s: Math.round(timeS * 100) / 100,
          best_rating: rating,
          total_takedowns: takedowns,
          completions: 1,
        };
      } else {
        next.levels[key] = {
          ...existing,
          completed: true,
          best_time_s: Math.min(existing.best_time_s ?? timeS, Math.round(timeS * 100) / 100),
          best_rating:
            RATING_RANK[rating] > (RATING_RANK[existing.best_rating] || 1) ? rating : existing.best_rating,
          total_takedowns: (existing.total_takedowns || 0) + takedowns,
          completions: (existing.completions || 0) + 1,
        };
      }
      next.coins += coins;
      next.gems += gems;
      next.total_coins_earned += coins;
      next.total_gems_collected += gems;
      next.total_takedowns = (next.total_takedowns || 0) + takedowns;
      next.total_completions = (next.total_completions || 0) + 1;
    }
    this.profile = finalizeProfile(next);
    this.saveLocal();
    return this.profile;
  }

  async submitRun(run) {
    const payload = {
      player_key: this.playerKey,
      level_id: run.level_id,
      character_id: run.character_id || this.profile.selected_character || 'kestrel',
      completed: !!run.completed,
      time_s: Math.round((Number(run.time_s) || 0) * 100) / 100,
      takedowns: Math.max(0, Math.round(Number(run.takedowns) || 0)),
      coins_collected: Math.max(0, Math.round(Number(run.coins_collected) || 0)),
      gems_collected: Math.max(0, Math.round(Number(run.gems_collected) || 0)),
      alerts: Math.max(0, Math.round(Number(run.alerts) || 0)),
      rating: run.rating || 'B',
      // Telemetry (optional server-side; older backends ignore unknown fields).
      survival_s: Math.round((Number(run.survival_s ?? run.time_s) || 0) * 100) / 100,
      guard_encounters: Math.max(0, Math.round(Number(run.guard_encounters) || 0)),
      takedown_attempts: Math.max(0, Math.round(Number(run.takedown_attempts) || 0)),
      takedown_hits: Math.max(0, Math.round(Number(run.takedown_hits) || 0)),
      ability_uses: Math.max(0, Math.round(Number(run.ability_uses) || 0)),
      damage_taken: Math.max(0, Math.round(Number(run.damage_taken) || 0)),
      deaths: Math.max(0, Math.round(Number(run.deaths) || 0)),
      objective_type: String(run.objective_type || ''),
      mission_timed: !!run.mission_timed,
      applied_difficulty: run.applied_difficulty || 'standard',
      difficulty_multiplier: Number(run.difficulty_multiplier) || 1,
      adaptive_applied: !!run.adaptive_applied,
      failure_cause: String(run.failure_cause || ''),
      is_tutorial: !!run.is_tutorial,
      client_version: PRODUCT_VERSION,
    };
    try {
      const body = await this._fetchJson('/api/hunter/run', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (body && body.profile) {
        this.profile = finalizeProfile(body.profile);
        this._setOnline(true);
        this.saveLocal();
        return {
          accepted: !!body.accepted,
          profile: this.profile,
          offline: false,
          adaptive: body.adaptive || null,
        };
      }
    } catch (err) {
      if (err && err.status && err.status < 500) throw err;
      this._setOnline(false);
    }
    const profile = this._applyRunLocal(payload);
    return { accepted: true, profile, offline: true, adaptive: null };
  }

  // ---------------------------------------------------------------- AI/ML + analytics

  async fetchAdaptive(levelId, opts = {}) {
    const params = new URLSearchParams({
      level_id: String(levelId || 1),
      objective_type: opts.objectiveType || 'eliminate',
      mission_timed: opts.missionTimed ? 'true' : 'false',
    });
    if (opts.characterId) params.set('character_id', opts.characterId);
    if (Number.isFinite(Number(opts.missionTier))) params.set('mission_tier', String(opts.missionTier));
    try {
      const data = await this._fetchJson(
        `/api/ml/recommend/${encodeURIComponent(this.playerKey)}?${params.toString()}`,
      );
      this._setOnline(true);
      return data;
    } catch {
      this._setOnline(false);
      return null;
    }
  }

  async _fetchOptional(path) {
    try {
      return { ok: true, data: await this._fetchJson(path) };
    } catch (err) {
      return { ok: false, error: err?.message || 'request failed' };
    }
  }

  async fetchAnalytics({ days = 14 } = {}) {
    const paths = {
      summary: '/api/analytics/summary',
      dataset: '/api/analytics/dataset',
      missions: '/api/analytics/missions?limit=100',
      trends: `/api/analytics/trends?days=${Math.max(1, Math.min(90, Number(days) || 14))}`,
      difficulty: '/api/analytics/difficulty',
      survival: '/api/analytics/survival',
      abilities: '/api/analytics/abilities',
      retention: '/api/analytics/retention',
      segments: '/api/analytics/segments',
      model: '/api/ml/model',
    };
    const keys = Object.keys(paths);
    const results = await Promise.all(keys.map((key) => this._fetchOptional(paths[key])));
    const out = { offline: true, fetchedAt: new Date().toISOString() };
    keys.forEach((key, index) => {
      const result = results[index];
      if (result.ok) {
        out[key] = result.data;
        out.offline = false;
      } else {
        out[key] = null;
        out[`${key}Error`] = result.error;
      }
    });
    if (!out.offline) this._setOnline(true);
    return out;
  }


  getCharacterConfig(id = this.profile.selected_character) {
    return CHARACTERS_BY_ID[id] || CHARACTERS[0];
  }
}

export { PRODUCT_VERSION };
