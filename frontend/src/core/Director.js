import { CONFIG } from '../config.js';
import { clamp } from './mathUtils.js';

// Adaptive difficulty director.
// Watches local run statistics and slowly moves one difficulty scalar.
// Changes are bounded (maxStepPerSecond) so the game never flips unfairly.
export class Director {
  constructor(enabled = true) {
    this.enabled = enabled;
    this.difficulty = CONFIG.director.start;
    this.target = CONFIG.director.start;
    this.pending = CONFIG.director.start;
    this.sampleTimer = 0;
    this.wave = 1;
  }

  setEnabled(enabled) {
    this.enabled = enabled;
  }

  reset() {
    this.difficulty = CONFIG.director.start;
    this.target = CONFIG.director.start;
    this.pending = CONFIG.director.start;
    this.sampleTimer = 0;
    this.wave = 1;
  }

  setWave(wave) {
    this.wave = wave;
  }

  // stats: { hpRatio, kills, killsDelta, deaths, damageTakenDelta, time }
  update(dt, stats) {
    if (!this.enabled) return;
    this.sampleTimer += dt;
    if (this.sampleTimer < CONFIG.director.sampleSeconds) return;
    const windowSeconds = this.sampleTimer;
    this.sampleTimer = 0;

    const killRate = stats.killsDelta / windowSeconds; // kills per second
    const damageRate = stats.damageTakenDelta / windowSeconds;
    const performance =
      stats.hpRatio * 0.45 +
      clamp(killRate * 25, 0, 0.35) -
      stats.deaths * 0.12 -
      clamp(damageRate * 1.2, 0, 0.35) +
      0.25;

    // Map performance 0..1-ish to difficulty range.
    this.target = clamp(
      CONFIG.director.min + performance * (CONFIG.director.max - CONFIG.director.min),
      CONFIG.director.min,
      CONFIG.director.max
    );
    this.target = clamp(this.target + (this.wave - 1) * 0.015, CONFIG.director.min, CONFIG.director.max);
  }

  tick(dt) {
    if (!this.enabled) return;
    const maxStep = CONFIG.director.maxStepPerSecond * dt;
    if (this.difficulty < this.target) {
      this.difficulty = Math.min(this.target, this.difficulty + maxStep);
    } else if (this.difficulty > this.target) {
      this.difficulty = Math.max(this.target, this.difficulty - maxStep);
    }
  }

  get scaling() {
    const d = this.difficulty;
    return {
      hp: 0.82 + 0.18 * d,
      damage: 0.8 + 0.2 * d,
      speed: 0.94 + 0.08 * d,
    };
  }

  get spawnInterval() {
    return CONFIG.enemy.spawnInterval / (0.85 + 0.3 * this.difficulty);
  }
}
