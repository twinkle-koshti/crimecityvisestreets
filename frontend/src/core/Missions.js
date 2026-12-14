import { CONFIG } from '../config.js';
import { storyLevelConfig } from './Campaign.js';

// Mission chains per game mode.
// Story uses the 6-level campaign from Campaign.js; other modes use a single
// objective built from CONFIG.
export function buildMissionChain(mode, chapter = 1) {
  if (mode === 'story') {
    const cfg = storyLevelConfig(chapter);
    return cfg.steps.map((step) => ({ ...step, level: cfg.level }));
  }
  if (mode === 'survival') {
    return [
      {
        type: 'survive',
        seconds: CONFIG.modes.survival.seconds,
        xp: 150,
        title: 'Extinction Protocol',
        desc: 'Survive the escalating swarm',
      },
    ];
  }
  if (mode === 'boss') {
    return [
      {
        type: 'boss',
        xp: 200,
        title: 'Warden Duel',
        desc: 'Defeat NEXUS-9',
      },
    ];
  }
  if (mode === 'training') {
    return [
      {
        type: 'training',
        xp: 0,
        title: 'Free Training',
        desc: 'Practice movement, combos and cooldowns',
      },
    ];
  }
  return []; // multiplayer has no mission chain
}

// Tracks the active mission and reports completion/failure events.
export class MissionManager {
  constructor(mode, chapter = 1) {
    this.mode = mode;
    this.level = chapter;
    this.chain = buildMissionChain(mode, chapter);
    this.index = -1;
    this.elapsed = 0;
    this.kills = 0;
    this.deaths = 0;
    this.failed = false;
    this.completed = false;
    this.decisionDone = false;
  }

  get current() {
    return this.chain[this.index] ?? null;
  }

  get total() {
    return this.chain.length;
  }

  get isLast() {
    return this.index >= this.chain.length - 1;
  }

  startNext() {
    this.index += 1;
    this.elapsed = 0;
    this.kills = 0;
    this.deaths = 0;
    this.failed = false;
    this.completed = false;
    this.decisionDone = false;
    return this.current;
  }

  resolveDecision() {
    this.decisionDone = true;
  }

  onKill() {
    this.kills += 1;
  }

  onDeath() {
    this.deaths += 1;
    const m = this.current;
    if (m?.noDeath) this.failed = true;
  }

  fail() {
    this.failed = true;
  }

  // ctx: { beaconHp, beaconMax, bossDefeated, bossRatio, cluesDone,
  //        coresCollected, fusions }
  update(dt, ctx = {}) {
    const m = this.current;
    if (!m || this.failed || this.completed) return null;
    this.elapsed += dt;

    if (m.type === 'eliminate' && this.kills >= m.target) {
      this.completed = true;
      return { complete: m };
    }
    if (m.type === 'training' && m.target && this.kills >= m.target) {
      this.completed = true;
      return { complete: m };
    }
    if (m.type === 'survive' && this.elapsed >= m.seconds) {
      this.completed = true;
      return { complete: m };
    }
    if (m.type === 'protect') {
      if (ctx.beaconHp !== undefined && ctx.beaconHp <= 0) {
        this.failed = true;
        return { failed: m, reason: 'beacon' };
      }
      if (this.elapsed >= m.seconds) {
        this.completed = true;
        return { complete: m };
      }
    }
    if (m.type === 'boss' && ctx.bossDefeated) {
      this.completed = true;
      return { complete: m };
    }
    if (m.type === 'decision' && this.decisionDone) {
      this.completed = true;
      return { complete: m };
    }
    if (m.type === 'clues' && ctx.cluesDone) {
      this.completed = true;
      return { complete: m };
    }
    if (m.type === 'collectCores' && (ctx.coresCollected ?? 0) >= m.target) {
      this.completed = true;
      return { complete: m };
    }
    if (m.type === 'fuse' && (ctx.fusions ?? 0) >= 1) {
      this.completed = true;
      return { complete: m };
    }
    return null;
  }

  // UI text/percentage for the objective banner.
  progress(ctx = {}) {
    const m = this.current;
    if (!m) return null;
    if (m.type === 'eliminate') {
      return {
        text: `${Math.min(this.kills, m.target)} / ${m.target}${m.noDeath ? ' · no deaths' : ''}`,
        frac: Math.min(1, this.kills / m.target),
      };
    }
    if (m.type === 'training') {
      if (!m.target) return { text: 'Free practice', frac: 1 };
      return {
        text: `Dummies destroyed ${Math.min(this.kills, m.target)} / ${m.target}`,
        frac: Math.min(1, this.kills / m.target),
      };
    }
    if (m.type === 'survive') {
      return {
        text: `${Math.max(0, Math.ceil(m.seconds - this.elapsed))}s left`,
        frac: Math.min(1, this.elapsed / m.seconds),
      };
    }
    if (m.type === 'protect') {
      const beaconFrac =
        ctx.beaconHp !== undefined && ctx.beaconMax
          ? Math.max(0, ctx.beaconHp / ctx.beaconMax)
          : 1;
      return {
        text: `${Math.max(0, Math.ceil(m.seconds - this.elapsed))}s · beacon ${Math.round(beaconFrac * 100)}%`,
        frac: Math.min(1, this.elapsed / m.seconds),
      };
    }
    if (m.type === 'boss') {
      const ratio = ctx.bossRatio ?? 0;
      return { text: ratio > 0 ? `${Math.round(ratio * 100)}% hull` : 'ENGAGE', frac: ratio };
    }
    if (m.type === 'decision') {
      return { text: 'Choose an option', frac: 1 };
    }
    if (m.type === 'clues') {
      const info = ctx.clueInfo || { eraName: '', found: 0, total: 2, collected: 0, grandTotal: 8 };
      return {
        text: `${info.eraName} · clue ${info.found}/${info.total} (${info.collected}/${info.grandTotal} total)`,
        frac: Math.min(1, info.collected / Math.max(1, info.grandTotal)),
      };
    }
    if (m.type === 'collectCores') {
      const got = Math.min(ctx.coresCollected ?? 0, m.target);
      return {
        text: `${got} / ${m.target} cores`,
        frac: Math.min(1, got / m.target),
      };
    }
    if (m.type === 'fuse') {
      return { text: 'Pick a fusion recipe', frac: 1 };
    }
    return null;
  }

  labelFor(index = this.index) {
    if (this.mode === 'story') {
      return `LEVEL ${this.level} · STEP ${index + 1}/${this.total}`;
    }
    return `MISSION ${index + 1}/${this.total}`;
  }
}
