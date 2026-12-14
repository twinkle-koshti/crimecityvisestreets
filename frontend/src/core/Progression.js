import { CONFIG, API_BASE } from '../config.js';
import { MAX_STORY_LEVEL, UPGRADE_IDS } from './Campaign.js';

const STORAGE_KEY = 'arena.progress.v2';

export const ACHIEVEMENTS = [
  { id: 'first_blood', title: 'First Blood', desc: 'Defeat your first Voidbot.' },
  { id: 'void_hunter', title: 'Void Hunter', desc: 'Defeat 25 enemies in a single run.' },
  { id: 'boss_slayer', title: 'Warden Slayer', desc: 'Defeat the NEXUS-9 boss.' },
  { id: 'last_stand', title: 'Last Stand', desc: 'Complete a Survival run.' },
  { id: 'untouchable', title: 'Untouchable', desc: 'Clear a no-death mission.' },
  { id: 'guardian', title: 'Guardian', desc: 'Protect the power beacon.' },
  { id: 'field_medic', title: 'Field Medic', desc: 'Get healed by Aegis three times in one run.' },
  { id: 'rising_star', title: 'Rising Star', desc: 'Reach level 5.' },
  { id: 'chapter_two', title: 'Chapter Two', desc: 'Clear a story campaign level.' },
  { id: 'veteran', title: 'Veteran', desc: 'Complete five missions (career).' },
  { id: 'campaign_start', title: 'Recruit', desc: 'Clear Level 1 - Training Grounds.' },
  { id: 'rescue_hero', title: 'Rescue Hero', desc: 'Clear Level 2 - City Rescue.' },
  { id: 'time_detective', title: 'Time Detective', desc: 'Clear Level 3 - Abandoned Laboratory.' },
  { id: 'core_tech', title: 'Core Tech', desc: 'Fuse enemy cores into an upgrade.' },
  { id: 'champion', title: 'Arena Champion', desc: 'Defeat NEXUS-9 in the final campaign level.' },
];

export function levelForXp(xp) {
  return 1 + Math.floor(Math.sqrt(Math.max(0, xp) / CONFIG.progression.levelXpBase));
}

export function xpForLevel(level) {
  return CONFIG.progression.levelXpBase * Math.pow(level - 1, 2);
}

export function levelProgress(xp) {
  const level = levelForXp(xp);
  const start = xpForLevel(level);
  const next = xpForLevel(level + 1);
  const span = Math.max(1, next - start);
  return { level, xp, start, next, frac: Math.min(1, Math.max(0, (xp - start) / span)) };
}

// Player profile: XP, level, campaign levels, upgrades and achievements.
// Stored locally for offline play and synced with the backend when available.
export class Progression {
  constructor() {
    this.playerKey = null;
    this.data = {
      xp: 0,
      storyChapter: 1,
      missionsCompleted: 0,
      bossWins: 0,
      achievements: {},
      completedLevels: [],
      upgrades: [],
      history: [],
    };
    this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      const levels = Array.isArray(parsed.completedLevels)
        ? parsed.completedLevels
            .map((n) => Math.round(Number(n)))
            .filter((n) => n >= 1 && n <= MAX_STORY_LEVEL)
        : [];
      const upgrades = Array.isArray(parsed.upgrades)
        ? parsed.upgrades.filter((id) => UPGRADE_IDS.includes(id))
        : [];
      this.data = {
        xp: Math.max(0, Number(parsed.xp) || 0),
        storyChapter: Math.max(
          1,
          Math.min(MAX_STORY_LEVEL, Number(parsed.storyChapter) || 1)
        ),
        missionsCompleted: Math.max(0, Number(parsed.missionsCompleted) || 0),
        bossWins: Math.max(0, Number(parsed.bossWins) || 0),
        achievements:
          parsed.achievements && typeof parsed.achievements === 'object'
            ? parsed.achievements
            : {},
        completedLevels: [...new Set(levels)].sort((a, b) => a - b),
        upgrades: [...new Set(upgrades)],
        history: Array.isArray(parsed.history) ? parsed.history.slice(0, 12) : [],
      };
    } catch {
      /* corrupted storage: start fresh */
    }
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      /* storage may be unavailable in private mode */
    }
  }

  bindPlayer(playerKey) {
    if (playerKey && playerKey !== this.playerKey) {
      this.playerKey = playerKey;
    }
  }

  get xp() {
    return this.data.xp;
  }

  get level() {
    return levelForXp(this.data.xp);
  }

  get levelInfo() {
    return levelProgress(this.data.xp);
  }

  // Highest unlocked campaign level (1..6).
  get storyChapter() {
    return Math.max(1, Math.min(MAX_STORY_LEVEL, this.data.storyChapter));
  }

  get missionsCompleted() {
    return this.data.missionsCompleted;
  }

  get bossWins() {
    return this.data.bossWins;
  }

  get completedLevels() {
    return [...this.data.completedLevels];
  }

  get upgrades() {
    return [...this.data.upgrades];
  }

  get history() {
    return [...this.data.history];
  }

  isLevelCompleted(level) {
    return this.data.completedLevels.includes(level);
  }

  hasUpgrade(id) {
    return this.data.upgrades.includes(id);
  }

  hasAchievement(id) {
    return !!this.data.achievements[id];
  }

  achievementTitles(ids) {
    return ids
      .map((id) => ACHIEVEMENTS.find((a) => a.id === id))
      .filter(Boolean)
      .map((a) => a.title);
  }

  addXp(amount) {
    const before = this.level;
    this.data.xp += Math.max(0, Math.round(amount));
    this.save();
    const after = this.level;
    return { leveledUp: after > before, from: before, to: after };
  }

  completeMission(count = 1) {
    this.data.missionsCompleted += count;
    this.save();
  }

  // Marks a story level as cleared. First clears unlock the next level;
  // replays are allowed but do not unlock anything new.
  completeLevel(level) {
    const n = Math.max(1, Math.min(MAX_STORY_LEVEL, Number(level) || 1));
    const firstClear = !this.data.completedLevels.includes(n);
    if (firstClear) {
      this.data.completedLevels.push(n);
      this.data.completedLevels.sort((a, b) => a - b);
    }
    let unlockedLevel = null;
    if (firstClear && n < MAX_STORY_LEVEL && this.data.storyChapter < n + 1) {
      this.data.storyChapter = n + 1;
      unlockedLevel = n + 1;
    }
    if (this.data.storyChapter < 1) this.data.storyChapter = 1;
    this.save();
    return {
      firstClear,
      unlockedLevel,
      campaignComplete: firstClear && n === MAX_STORY_LEVEL,
    };
  }

  unlockUpgrade(id) {
    if (!UPGRADE_IDS.includes(id)) return false;
    if (this.data.upgrades.includes(id)) return false;
    this.data.upgrades.push(id);
    this.save();
    return true;
  }

  recordBossWin() {
    this.data.bossWins += 1;
    this.save();
  }

  unlock(id) {
    if (this.data.achievements[id]) return false;
    this.data.achievements[id] = new Date().toISOString();
    this.save();
    return true;
  }

  addHistory(entry) {
    this.data.history.unshift({ ...entry, at: new Date().toISOString() });
    if (this.data.history.length > 12) this.data.history.length = 12;
    this.save();
  }

  // ctx: { kills, deaths, bossWin, survivalComplete, noDeathMission,
  //        protectSuccess, companionHeals, storyComplete, levelCleared,
  //        fused }
  evaluateRun(ctx) {
    const unlocked = [];
    const tryUnlock = (id) => {
      if (this.unlock(id)) unlocked.push(id);
    };
    if ((ctx.kills ?? 0) >= 1) tryUnlock('first_blood');
    if ((ctx.kills ?? 0) >= 25) tryUnlock('void_hunter');
    if (ctx.bossWin) tryUnlock('boss_slayer');
    if (ctx.survivalComplete) tryUnlock('last_stand');
    if (ctx.noDeathMission) tryUnlock('untouchable');
    if (ctx.protectSuccess) tryUnlock('guardian');
    if ((ctx.companionHeals ?? 0) >= 3) tryUnlock('field_medic');
    if (this.level >= 5) tryUnlock('rising_star');
    if (ctx.storyComplete) tryUnlock('chapter_two');
    if (this.missionsCompleted >= 5) tryUnlock('veteran');
    if (ctx.levelCleared === 1) tryUnlock('campaign_start');
    if (ctx.levelCleared === 2) tryUnlock('rescue_hero');
    if (ctx.levelCleared === 3) tryUnlock('time_detective');
    if (ctx.fused) tryUnlock('core_tech');
    if (ctx.levelCleared === MAX_STORY_LEVEL) tryUnlock('champion');
    return unlocked;
  }

  mergeServer(profile) {
    if (!profile) return;
    this.data.xp = Math.max(this.data.xp, Number(profile.xp) || 0);
    this.data.storyChapter = Math.max(
      this.data.storyChapter,
      Math.min(MAX_STORY_LEVEL, Number(profile.story_chapter) || 1)
    );
    this.data.missionsCompleted = Math.max(
      this.data.missionsCompleted,
      Number(profile.missions_completed) || 0
    );
    this.data.bossWins = Math.max(this.data.bossWins, Number(profile.boss_wins) || 0);
    for (const level of profile.completed_levels || []) {
      const n = Math.round(Number(level));
      if (n >= 1 && n <= MAX_STORY_LEVEL && !this.data.completedLevels.includes(n)) {
        this.data.completedLevels.push(n);
      }
    }
    this.data.completedLevels.sort((a, b) => a - b);
    for (const id of profile.upgrades || []) {
      if (UPGRADE_IDS.includes(id) && !this.data.upgrades.includes(id)) {
        this.data.upgrades.push(id);
      }
    }
    for (const id of profile.achievements || []) {
      if (!this.data.achievements[id]) {
        this.data.achievements[id] = new Date().toISOString();
      }
    }
    this.save();
  }

  async fetchServerProfile() {
    if (!this.playerKey) return null;
    try {
      const res = await fetch(`${API_BASE}/api/progress/${encodeURIComponent(this.playerKey)}`);
      if (!res.ok) return null;
      const profile = await res.json();
      this.mergeServer(profile);
      return profile;
    } catch {
      return null; // offline is fine, local profile still works
    }
  }

  // Sends the finished run and merges the authoritative server profile.
  async syncRun(report) {
    if (!this.playerKey) return null;
    try {
      const res = await fetch(`${API_BASE}/api/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...report, player_id: this.playerKey }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      this.mergeServer(data.profile);
      for (const id of data.new_achievements || []) this.data.achievements[id] = new Date().toISOString();
      this.save();
      return data;
    } catch {
      return null;
    }
  }
}
