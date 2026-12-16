// Original WebAudio soundscape for Crime City: Vice Streets.
// Every sound effect and the ambient music loop are synthesized at runtime —
// there are no external audio files to download or break.

import { DEFAULT_SETTINGS } from './config.js';

const MUSIC_ROOT = 55; // A1
const MINOR_SCALE = [0, 3, 5, 7, 8, 10]; // natural minor intervals

function noteFreq(semitonesFromRoot) {
  return MUSIC_ROOT * Math.pow(2, semitonesFromRoot / 12);
}

export class ShadowAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicBus = null;
    this.sfxBus = null;
    this.noiseBuffer = null;
    this.settings = { ...DEFAULT_SETTINGS };
    this.musicTimer = null;
    this.musicStep = 0;
    this.nextNoteTime = 0;
    this.started = false;
    this.lastFootstep = 0;
    this.engine = null;
  }

  get supported() {
    return typeof window !== 'undefined' && !!(window.AudioContext || window.webkitAudioContext);
  }

  unlock() {
    if (!this.supported) return;
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.musicBus = this.ctx.createGain();
      this.sfxBus = this.ctx.createGain();
      this.musicBus.connect(this.master);
      this.sfxBus.connect(this.master);
      this.master.connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 1.2);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
      this._applyGains(true);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    this.started = true;
    this._startMusic();
  }

  setSettings(next) {
    this.settings = { ...this.settings, ...(next || {}) };
    if (this.ctx) {
      this._applyGains(false);
      if (this.settings.soundEnabled && this.settings.musicEnabled) this._startMusic();
      else this._stopMusic();
    }
  }

  _applyGains(immediate) {
    if (!this.ctx) return;
    const s = this.settings;
    const t = this.ctx.currentTime;
    const set = (param, value) => {
      param.cancelScheduledValues(t);
      if (immediate) param.setValueAtTime(value, t);
      else param.setTargetAtTime(value, t, 0.05);
    };
    const masterVol = s.soundEnabled ? Math.max(0, Math.min(1, s.masterVolume)) : 0;
    set(this.master.gain, masterVol);
    set(this.musicBus.gain, s.musicEnabled ? Math.max(0, Math.min(1, s.musicVolume)) * 0.5 : 0);
    set(this.sfxBus.gain, s.sfxEnabled ? Math.max(0, Math.min(1, s.sfxVolume)) : 0);
  }

  _startMusic() {
    if (!this.ctx || this.musicTimer) return;
    if (!(this.settings.soundEnabled && this.settings.musicEnabled)) return;
    this.nextNoteTime = this.ctx.currentTime + 0.15;
    this.musicTimer = setInterval(() => this._scheduleMusic(), 280);
    this._scheduleMusic();
  }

  _stopMusic() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  stopEngine() {
    if (!this.engine) return;
    try {
      this.engine.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      this.engine.osc.stop(this.ctx.currentTime + 0.35);
    } catch {
      /* ignore */
    }
    this.engine = null;
  }

  startEngine() {
    if (!this._enabled() || this.engine) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(58, ctx.currentTime);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320, ctx.currentTime);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.setTargetAtTime(0.035, ctx.currentTime, 0.12);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);
    osc.start();
    this.engine = { osc, filter, gain };
  }

  updateEngine(speedNorm = 0, boosting = false) {
    if (!this.engine || !this.ctx) return;
    const t = this.ctx.currentTime;
    const n = Math.max(0, Math.min(1, speedNorm));
    this.engine.osc.frequency.setTargetAtTime(58 + n * 110 + (boosting ? 38 : 0), t, 0.08);
    this.engine.gain.gain.setTargetAtTime(0.025 + n * 0.05 + (boosting ? 0.025 : 0), t, 0.1);
    this.engine.filter.frequency.setTargetAtTime(300 + n * 900 + (boosting ? 400 : 0), t, 0.12);
  }

  dispose() {
    this.stopEngine();
    this._stopMusic();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }

  _scheduleMusic() {
    if (!this.ctx) return;
    const spb = 0.46;
    const horizon = this.ctx.currentTime + 0.75;
    while (this.nextNoteTime < horizon) {
      this._scheduleStep(this.musicStep, this.nextNoteTime, spb);
      this.nextNoteTime += spb;
      this.musicStep++;
    }
  }

  _scheduleStep(step, time, spb) {
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    // Slow chord/drone pad at the start of each 4-bar phrase.
    if (s === 0) {
      const chordRoots = [0, -2, 3, -4];
      const root = chordRoots[bar];
      const chord = [root, root + 7, root + 12, root + 15];
      chord.forEach((semi, i) => {
        this._padNote(noteFreq(semi + 12), time, spb * 15, 0.065, i % 2 ? 'sine' : 'triangle');
      });
    }
    // Sparse mysterious motif.
    const pattern = [
      12, null, 15, null, 19, null, 17, 15, 12, null, 10, null, 12, null, null, null,
    ];
    if (pattern[s] !== null) {
      const semi = pattern[s] + [0, 0, 3, -2][bar];
      this._pluck(noteFreq(semi + 12), time, 0.5, 0.11, 'triangle');
      if (s % 4 === 0) this._pluck(noteFreq(semi + 24), time + 0.03, 0.35, 0.045, 'sine');
    }
    // Soft heartbeat pulse on off-beats.
    if (s % 4 === 2) this._softThump(time, 0.14);
  }

  _padNote(freq, time, dur, vol, type) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, time);
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    osc.detune.setValueAtTime((Math.random() - 0.5) * 8, time);
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(vol, time + dur * 0.28);
    gain.gain.linearRampToValueAtTime(vol * 0.7, time + dur * 0.7);
    gain.gain.linearRampToValueAtTime(0, time + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicBus);
    osc.start(time);
    osc.stop(time + dur + 0.05);
  }

  _pluck(freq, time, dur, vol, type) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0008, time + dur);
    osc.connect(gain);
    gain.connect(this.musicBus);
    osc.start(time);
    osc.stop(time + dur + 0.04);
  }

  _softThump(time, vol) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(72, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.16);
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0005, time + 0.26);
    osc.connect(gain);
    gain.connect(this.musicBus);
    osc.start(time);
    osc.stop(time + 0.3);
  }

  _tone({ freq = 440, endFreq = null, dur = 0.15, type = 'sine', vol = 0.2, delay = 0, attack = 0.005, bus = 'sfx' }) {
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0006, t0 + dur);
    osc.connect(gain);
    gain.connect(bus === 'music' ? this.musicBus : this.sfxBus);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  _noise({ dur = 0.14, vol = 0.18, freq = 900, q = 0.8, type = 'bandpass', delay = 0, sweepTo = null }) {
    if (!this.noiseBuffer) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    filter.Q.setValueAtTime(q, t0);
    if (sweepTo !== null) filter.frequency.exponentialRampToValueAtTime(Math.max(40, sweepTo), t0 + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0006, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  _enabled() {
    return (
      this.ctx &&
      this.settings.soundEnabled &&
      this.settings.sfxEnabled &&
      this.ctx.state !== 'closed'
    );
  }

  play(name, options = {}) {
    if (name !== 'music' && !this.ctx) {
      // Auto-unlock only if a context can be created; browsers may keep it suspended
      // until the next user gesture, which is fine.
      if (this.started) return;
      return;
    }
    if (!this.settings.soundEnabled) return;
    if (name !== 'music' && !this.settings.sfxEnabled) return;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    switch (name) {
      case 'click':
        this._tone({ freq: 620, endFreq: 760, dur: 0.07, type: 'triangle', vol: 0.12 });
        break;
      case 'hover':
        this._tone({ freq: 420, dur: 0.045, type: 'sine', vol: 0.05 });
        break;
      case 'select':
        this._tone({ freq: 520, dur: 0.08, type: 'triangle', vol: 0.11 });
        this._tone({ freq: 780, dur: 0.1, type: 'triangle', vol: 0.09, delay: 0.06 });
        break;
      case 'back':
        this._tone({ freq: 480, endFreq: 320, dur: 0.1, type: 'triangle', vol: 0.1 });
        break;
      case 'deny':
        this._tone({ freq: 190, endFreq: 140, dur: 0.16, type: 'sawtooth', vol: 0.1 });
        break;
      case 'footstep': {
        if (t - this.lastFootstep < 0.16) return;
        this.lastFootstep = t;
        const running = !!options.running;
        const pitch = (options.surface || 1) * (running ? 1.18 : 1) * (0.92 + Math.random() * 0.16);
        this._noise({
          dur: running ? 0.075 : 0.11,
          vol: running ? 0.085 : 0.05,
          freq: 520 * pitch,
          q: 1.2,
          sweepTo: 240 * pitch,
        });
        this._tone({ freq: 92 * pitch, endFreq: 55 * pitch, dur: 0.07, type: 'sine', vol: running ? 0.075 : 0.04 });
        break;
      }
      case 'suspicious':
        this._tone({ freq: 440, dur: 0.12, type: 'triangle', vol: 0.15 });
        this._tone({ freq: 660, dur: 0.16, type: 'triangle', vol: 0.17, delay: 0.1 });
        break;
      case 'alert':
        this._tone({ freq: 330, endFreq: 392, dur: 0.13, type: 'square', vol: 0.11 });
        this._tone({ freq: 494, endFreq: 660, dur: 0.3, type: 'sawtooth', vol: 0.13, delay: 0.11 });
        this._tone({ freq: 660, endFreq: 880, dur: 0.24, type: 'triangle', vol: 0.15, delay: 0.13 });
        break;
      case 'spring':
        this._tone({ freq: 540, endFreq: 740, dur: 0.09, type: 'square', vol: 0.09 });
        break;
      case 'takedown':
        this._noise({ dur: 0.16, vol: 0.2, freq: 1800, q: 0.7, sweepTo: 280 });
        this._tone({ freq: 165, endFreq: 60, dur: 0.22, type: 'sine', vol: 0.26, delay: 0.06 });
        this._tone({ freq: 1320, endFreq: 880, dur: 0.18, type: 'triangle', vol: 0.1, delay: 0.07 });
        this._noise({ dur: 0.07, vol: 0.11, freq: 4200, q: 2.5, delay: 0.09 });
        break;
      case 'takedown_miss':
        this._noise({ dur: 0.12, vol: 0.09, freq: 900, q: 0.8, sweepTo: 320 });
        break;
      case 'coin':
        this._tone({ freq: 1046, dur: 0.16, type: 'sine', vol: 0.15 });
        this._tone({ freq: 1568, dur: 0.24, type: 'sine', vol: 0.13, delay: 0.055 });
        break;
      case 'gem':
        this._tone({ freq: 1175, dur: 0.18, type: 'triangle', vol: 0.12 });
        this._tone({ freq: 1568, dur: 0.2, type: 'sine', vol: 0.12, delay: 0.06 });
        this._tone({ freq: 2093, dur: 0.3, type: 'sine', vol: 0.11, delay: 0.12 });
        break;
      case 'hide':
        this._noise({ dur: 0.3, vol: 0.08, freq: 1400, q: 0.6, sweepTo: 300 });
        this._tone({ freq: 392, endFreq: 294, dur: 0.24, type: 'sine', vol: 0.08 });
        break;
      case 'unhide':
        this._tone({ freq: 294, endFreq: 392, dur: 0.16, type: 'sine', vol: 0.06 });
        break;
      case 'ability':
        this._tone({ freq: 260, endFreq: 980, dur: 0.32, type: 'sawtooth', vol: 0.11 });
        this._noise({ dur: 0.32, vol: 0.12, freq: 600, q: 0.7, sweepTo: 2600 });
        this._tone({ freq: 1320, dur: 0.22, type: 'sine', vol: 0.1, delay: 0.12 });
        break;
      case 'ability_ready':
        this._tone({ freq: 660, dur: 0.1, type: 'triangle', vol: 0.07 });
        this._tone({ freq: 990, dur: 0.14, type: 'triangle', vol: 0.07, delay: 0.07 });
        break;
      case 'hurt':
        this._tone({ freq: 150, endFreq: 55, dur: 0.24, type: 'sawtooth', vol: 0.2 });
        this._noise({ dur: 0.14, vol: 0.16, freq: 520, q: 0.7 });
        break;
      case 'player_attack':
        this._noise({ dur: 0.11, vol: 0.12, freq: 2100, q: 0.9, sweepTo: 420 });
        break;
      case 'exit_locked':
        this._tone({ freq: 240, endFreq: 180, dur: 0.16, type: 'triangle', vol: 0.12 });
        break;
      case 'exit_unlock':
        this._tone({ freq: 392, dur: 0.16, type: 'triangle', vol: 0.14 });
        this._tone({ freq: 523, dur: 0.18, type: 'triangle', vol: 0.14, delay: 0.1 });
        this._tone({ freq: 784, dur: 0.34, type: 'sine', vol: 0.16, delay: 0.2 });
        break;
      case 'unlock':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          this._tone({ freq: f, dur: 0.26, type: 'triangle', vol: 0.13, delay: i * 0.075 }),
        );
        break;
      case 'victory':
        [392, 493.88, 587.33, 783.99, 987.77].forEach((f, i) =>
          this._tone({ freq: f, dur: 0.42, type: 'triangle', vol: 0.16, delay: i * 0.105 }),
        );
        this._tone({ freq: 987.77, dur: 0.8, type: 'sine', vol: 0.13, delay: 0.56 });
        this._tone({ freq: 587.33, dur: 1.0, type: 'sine', vol: 0.1, delay: 0.56 });
        break;
      case 'gameover':
        [392, 349.23, 293.66, 233.08, 174.61].forEach((f, i) =>
          this._tone({ freq: f, dur: 0.5, type: 'sawtooth', vol: 0.09, delay: i * 0.15 }),
        );
        this._tone({ freq: 87.31, dur: 1.4, type: 'sine', vol: 0.16, delay: 0.35 });
        break;
      case 'vehicle_enter':
        this._tone({ freq: 140, endFreq: 220, dur: 0.16, type: 'sawtooth', vol: 0.12 });
        this._noise({ dur: 0.12, vol: 0.08, freq: 900, q: 1.2, sweepTo: 400 });
        break;
      case 'vehicle_exit':
        this._tone({ freq: 220, endFreq: 120, dur: 0.14, type: 'sawtooth', vol: 0.1 });
        this._noise({ dur: 0.1, vol: 0.07, freq: 600, q: 1.2, sweepTo: 300 });
        break;
      case 'jump':
        this._tone({ freq: 300, endFreq: 620, dur: 0.16, type: 'sine', vol: 0.12 });
        this._noise({ dur: 0.09, vol: 0.05, freq: 1500, q: 0.8, sweepTo: 600 });
        break;
      case 'land':
        this._tone({ freq: 110, endFreq: 48, dur: 0.16, type: 'sine', vol: 0.2 });
        this._noise({ dur: 0.12, vol: 0.11, freq: 420, q: 0.8, sweepTo: 180 });
        break;
      case 'parachute':
        this._noise({ dur: 0.5, vol: 0.16, freq: 700, q: 0.5, sweepTo: 2200 });
        this._tone({ freq: 220, endFreq: 330, dur: 0.34, type: 'triangle', vol: 0.08 });
        break;
      case 'launch':
        this._tone({ freq: 180, endFreq: 1200, dur: 0.55, type: 'sawtooth', vol: 0.13 });
        this._noise({ dur: 0.6, vol: 0.18, freq: 500, q: 0.6, sweepTo: 3200 });
        this._tone({ freq: 1568, dur: 0.3, type: 'sine', vol: 0.1, delay: 0.38 });
        break;
      case 'strike':
        this._noise({ dur: 0.1, vol: 0.16, freq: 2400, q: 1.1, sweepTo: 380 });
        this._tone({ freq: 190, endFreq: 70, dur: 0.16, type: 'square', vol: 0.12, delay: 0.02 });
        break;
      case 'stagger':
        this._tone({ freq: 240, endFreq: 130, dur: 0.18, type: 'triangle', vol: 0.13 });
        break;
      case 'reinforce':
        this._tone({ freq: 392, dur: 0.14, type: 'square', vol: 0.09 });
        this._tone({ freq: 392, dur: 0.14, type: 'square', vol: 0.09, delay: 0.2 });
        this._tone({ freq: 587, dur: 0.26, type: 'sawtooth', vol: 0.1, delay: 0.4 });
        break;
      case 'boss_enrage':
        this._tone({ freq: 140, endFreq: 70, dur: 0.6, type: 'sawtooth', vol: 0.2 });
        this._noise({ dur: 0.5, vol: 0.16, freq: 420, q: 0.6, sweepTo: 1600 });
        this._tone({ freq: 523, endFreq: 660, dur: 0.4, type: 'square', vol: 0.1, delay: 0.18 });
        break;
      case 'pause':
        this._tone({ freq: 460, endFreq: 360, dur: 0.11, type: 'triangle', vol: 0.1 });
        break;
      case 'resume':
        this._tone({ freq: 360, endFreq: 520, dur: 0.12, type: 'triangle', vol: 0.1 });
        break;
      default:
        break;
    }
  }
}
