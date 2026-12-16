// Core game controller: Three.js renderer/scene/camera, menu showcase,
// level lifecycle, input wiring, scoring, persistence and the main loop.

import * as THREE from 'three';
import {
  GAME,
  CHARACTERS,
  CHARACTERS_BY_ID,
  DEFAULT_SETTINGS,
  MAX_ATTACKERS,
  TAKEDOWN_RANGE,
  PICKUP_RADIUS,
  EXIT_RADIUS,
  REWARDS,
  PRODUCT_VERSION,
} from './config.js';
import { clamp, damp, dist2D } from './geometry.js';
import { MISSION_CONFIGS, REGIONS, getLevel, getLevelConfig } from './levels.js';
import { Persistence, sanitizeSettings } from './Persistence.js';
import { ShadowAudio } from './Audio.js';
import { Effects } from './Effects.js';
import { Arena } from './Arena.js';
import { City, createShowcaseBackdrop } from './City.js';
import { VehicleManager } from './Vehicles.js';
import { Assassin } from './Assassin.js';
import { Guard } from './Guard.js';
import { Input } from './Input.js';
import { WorldBeacon } from './Markers.js';
import { UI, formatTime } from './UI.js';
import { adaptiveView, applyAdaptiveVision } from './analytics.js';
import { createAssassinModel, updateAssassinRig, disposeModel } from './models.js';

const MENU_CAM_POS = new THREE.Vector3(0, 3.15, 8.9);
const MENU_CAM_LOOK = new THREE.Vector3(0, 1.32, 0);

export class Game {
  constructor(root) {
    this.rootEl = root;
    this.uiRoot = root.querySelector('#ui');
    this.viewport = root.querySelector('#viewport');

    this.state = 'boot';
    this.levelId = null;
    this.level = null;
    this.selectedLevelId = 1;
    this.characterId = 'kestrel';
    this.arena = null;
    this.city = null;
    this.vehicles = null;
    this.driving = false;
    this.assassin = null;
    this.guards = [];
    this.effects = null;
    this.showcase = null;
    this._tier = 1;
    this._maxReinforcements = 0;
    this._reinforcementsSpawned = 0;
    this._lastStrikeToast = -10;
    this._lastPadHint = -10;
    this._lastVehicleHint = -10;
    this._lastLandmarkHint = -10;
    this._theme = 'dark';
    this.tutorial = null;
    this._tutorialActive = false;
    this._tutorialAutoTimer = null;
    this.beacons = [];
    this.tutorialBeacon = null;
    this.guideBeacon = null;
    this._guideBeaconKey = '';
    this._tutorialToastStep = 0;
    this._lastLmSave = null;

    this.elapsed = 0;
    this.alerts = 0;
    this.takedowns = 0;
    this.rewards = { coins: 0, gems: 0 };
    // Gameplay telemetry for the ML/analytics pipeline.
    this.takedownAttempts = 0;
    this.takedownHits = 0;
    this.abilityUses = 0;
    this.guardEncounters = 0;
    this.damageTaken = 0;
    this.deaths = 0;
    this.failureCause = '';
    this._encounteredGuards = new Set();
    this.adaptive = null;
    this.adaptiveView = null;
    this.runDifficultyMode = 'standard';
    this.runDifficultyMultiplier = 1;
    this.runObjectiveType = 'eliminate';
    this.runMissionTimed = false;
    this.runAdaptiveApplied = false;
    this._adaptiveRequest = 0;
    this.objectiveCollected = 0;
    this.exitUnlocked = false;
    this.exitUnlockedAnnounced = false;
    this._exitVisualKey = null;
    this._runSeq = 0;
    this._runResolved = false;
    this._nextLevelId = null;
    this._lastAlertToast = -10;
    this._lastExitHint = -10;
    this._lastHitGuard = null;

    this.activePanel = null;
    this.panelReturn = 'menu';
    this._settingsSaveTimer = null;
    this._settingsChain = Promise.resolve();
    this._settingsRev = 0;

    this.shakeTime = 0;
    this.shakeDuration = 0.3;
    this.shakeAmp = 0;

    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();

    this._initThree();
    this.persistence = new Persistence({});
    this.audio = new ShadowAudio();
    this.ui = new UI(this.uiRoot, {
      sound: (name) => this.audio.play(name),
      play: () => this.playSelectedLevel(),
      selectLevel: (id) => this.selectLevel(id),
      selectRegion: (index) => this.selectRegion(index),
      startTutorial: () => this.startTutorial(),
      replayTutorial: () => this.replayTutorial(),
      skipTutorial: () => this.skipTutorial(),
      tutorialContinue: () => this.tutorialContinue(),
      openCharacters: () => this.openPanel('characters'),
      openHelp: () => this.openPanel('help'),
      openSettings: () => this.openPanel('settings'),
      openDataLab: () => this.openDataLab(),
      backFromPanel: () => this.closePanel(),
      toggleSound: () => this.toggleSound(),
      changeSetting: (key, value, opts) => this.changeSetting(key, value, opts),
      selectCharacter: (id) => this.selectCharacter(id),
      unlockCharacter: (id) => this.unlockCharacter(id),
      pause: () => this.pause(),
      resume: () => this.resume(),
      restart: () => this.restart(),
      mainMenu: () => this.returnToMenu(),
      nextLevel: () => this.nextLevel(),
      useAbility: () => this.useAbility(),
    });

    this.input = new Input(this.renderer.domElement, {
      isGameplayActive: () => this.state === 'playing',
      onGesture: () => this.audio.unlock(),
      onTakedown: () => this.attemptTakedown(),
      onAbility: () => this.useAbility(),
      onPause: () => this.handleEscape(),
      onJump: () => this.handleJump(),
      onInteract: () => this.handleInteract(),
    });
    if (this.input.isTouchDevice) document.body.classList.add('is-touch');
    this.input.bindTouchControls(this.ui.getTouchRefs());
    this.input.bindDriveControls(this.ui.getDriveRefs());

    this._bindWindowEvents();
    this._lastFrame = performance.now();
    this._loop = this._loop.bind(this);
    this._unlockAudio = () => this.audio.unlock();
    window.addEventListener('pointerdown', this._unlockAudio, { passive: true });
    window.addEventListener('keydown', this._unlockAudio);
  }

  _initThree() {
    let canvas = this.rootEl.querySelector('#game-canvas');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'game-canvas';
      this.viewport.appendChild(canvas);
    }
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060a12);
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 300);
    this.camera.position.copy(MENU_CAM_POS);
    this.camera.lookAt(MENU_CAM_LOOK);
    this.camPos.copy(MENU_CAM_POS);
    this.camLook.copy(MENU_CAM_LOOK);
    this.resize();
  }

  resize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  _bindWindowEvents() {
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    window.addEventListener('orientationchange', this._onResize);
    window.addEventListener('shadowhunter:sync', (e) => {
      this.ui.setSyncStatus(!!e.detail?.online);
    });
  }

  async init() {
    this.profile = await this.persistence.loadProfile();
    this.audio.setSettings(this.profile.settings);
    this._applyTheme(this.profile.settings?.theme);
    this.ui.setSyncStatus(this.persistence.online);
    this._ensureSelectedLevel();
    this.ui.renderMenu(this.profile, this.selectedLevelId);
    this.ui.renderCharacters(this.profile);
    this.ui.renderSettings(this.profile.settings);
    this.ui.updateWallet(this.profile);
    this.refreshAdaptive().catch(() => {});

    this.state = 'menu';
    this.ui.showScreen('menu');
    this.ui.showOverlay(null);
    this.ui.showHud(false);
    this._setShowcaseCharacter(this.profile.selected_character || 'kestrel');
    this._snapMenuCamera();
    this._hideLoading();
    document.title = 'Crime City: Vice Streets';
    this._raf = requestAnimationFrame(this._loop);
    const noProgress = !Object.values(this.profile.levels || {}).some((l) => l && l.completed);
    if (!this.profile.settings?.tutorialCompleted && noProgress) {
      clearTimeout(this._tutorialAutoTimer);
      this._tutorialAutoTimer = setTimeout(() => {
        if (this.state === 'menu' && !this.activePanel && !this.profile?.settings?.tutorialCompleted) {
          this.startTutorial();
        }
      }, 650);
    }
    return this;
  }

  _hideLoading() {
    const loading = document.getElementById('loading');
    if (!loading) return;
    loading.classList.add('loading-done');
    setTimeout(() => loading.remove(), 550);
  }

  _ensureSelectedLevel() {
    const unlocked = this.profile?.unlocked_levels || [1];
    if (unlocked.includes(this.selectedLevelId)) return;
    this.selectedLevelId = unlocked[unlocked.length - 1] || 1;
  }

  _applyProfile(profile, opts = {}) {
    if (!profile) return;
    this.profile = profile;
    this.ui.setSyncStatus(this.persistence.online);
    this.ui.updateWallet(profile);
    this.audio.setSettings(profile.settings);
    this._applyTheme(profile.settings?.theme);
    const unlocked = profile.unlocked_levels || [1];
    if (!unlocked.includes(this.selectedLevelId)) {
      this.selectedLevelId = unlocked[unlocked.length - 1] || 1;
    }
    if (this.ui.screen === 'menu') this.ui.renderMenu(profile, this.selectedLevelId);
    else if (this.ui.screen === 'characters') this.ui.renderCharacters(profile);
    else if (this.ui.screen === 'settings' && !opts.skipSettingsRender) {
      this.ui.renderSettings(profile.settings);
    }
  }

  _applyTheme(theme) {
    const t = theme === 'light' ? 'light' : 'dark';
    this._theme = t;
    document.documentElement.dataset.theme = t;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'light' ? '#fff1e2' : '#140a2e');
    this.ui?.setTheme?.(t);
  }

  // ---------------------------------------------------------------- showcase

  _setShowcaseCharacter(characterId) {
    this._clearShowcase();
    const cfg = CHARACTERS_BY_ID[characterId] || CHARACTERS[0];
    this.scene.background = new THREE.Color(0x1a0b45);
    this.scene.fog = new THREE.FogExp2(0x2a1048, 0.009);

    const backdrop = createShowcaseBackdrop(cfg.palette.glow);
    backdrop.group.name = 'showcase';
    this.scene.add(backdrop.group);

    const model = createAssassinModel(cfg.id);
    model.root.position.set(0, 0.5, 0);
    backdrop.group.add(model.root);

    this.showcase = {
      backdrop,
      group: backdrop.group,
      model,
      disposables: backdrop.disposables,
    };
  }

  _clearShowcase() {
    if (!this.showcase) return;
    const sh = this.showcase;
    this.scene.remove(sh.group);
    disposeModel(sh.model);
    for (const item of sh.disposables) item?.dispose?.();
    this.showcase = null;
  }

  _updateShowcase(dt, now) {
    const sh = this.showcase;
    if (!sh) return;
    sh.model.root.rotation.y = Math.sin(now * 0.42) * 0.7;
    updateAssassinRig(sh.model, dt, now, { moving: false, hidden: false, speedNorm: 0 });
    sh.backdrop.update(dt, now);
  }

  // ---------------------------------------------------------------- accounts

  async selectCharacter(id) {
    const cfg = CHARACTERS_BY_ID[id];
    if (!cfg) return;
    const owned = (this.profile.unlocked_characters || ['kestrel']).includes(id);
    if (!owned) {
      await this.unlockCharacter(id);
      return;
    }
    if (this.profile.selected_character === id) return;
    try {
      const updated = await this.persistence.updateProfile({ selected_character: id });
      this._applyProfile(updated);
      this.audio.play('select');
      this._setShowcaseCharacter(id);
      if (this.ui.screen === 'characters') this.ui.renderCharacters(this.profile);
      this.ui.toast(`${cfg.name} is now your active assassin`, 'success', 'check');
    } catch (err) {
      this.audio.play('deny');
      this.ui.toast(err?.message || 'Could not select assassin', 'error', 'lock');
    }
  }

  async unlockCharacter(id) {
    const cfg = CHARACTERS_BY_ID[id];
    if (!cfg) return;
    const owned = (this.profile.unlocked_characters || ['kestrel']).includes(id);
    if (owned) {
      await this.selectCharacter(id);
      return;
    }
    const coins = this.profile.coins ?? 0;
    if (coins < cfg.cost) {
      this.audio.play('deny');
      this.ui.toast(`Need ${cfg.cost - coins} more coins to unlock ${cfg.name}`, 'error', 'lock');
      return;
    }
    try {
      const updated = await this.persistence.updateProfile({
        unlock_character: id,
        selected_character: id,
      });
      this._applyProfile(updated);
      this.audio.play('unlock');
      this.audio.play('select');
      this._setShowcaseCharacter(id);
      if (this.ui.screen === 'characters') this.ui.renderCharacters(this.profile);
      this.ui.toast(`Unlocked ${cfg.name} — ${cfg.title}`, 'success', 'spark');
    } catch (err) {
      this.audio.play('deny');
      this.ui.toast(err?.message || 'Could not unlock assassin', 'error', 'lock');
    }
  }

  toggleSound() {
    this.audio.unlock();
    const next = !(this.profile.settings?.soundEnabled !== false);
    this.changeSetting('soundEnabled', next);
    if (next) this.audio.play('click');
  }

  changeSetting(key, value, opts = {}) {
    if (!(key in DEFAULT_SETTINGS)) return;
    const next = sanitizeSettings({ ...this.profile.settings, [key]: value }, DEFAULT_SETTINGS);
    this.profile = { ...this.profile, settings: next };
    this.audio.setSettings(next);
    this.ui.updateWallet(this.profile);
    if (key === 'theme') this._applyTheme(next.theme);
    if (key === 'showEnemyMarkers') {
      for (const g of this.guards) g.setShowEnemyMarkers?.(next.showEnemyMarkers !== false);
    }
    if (key === 'showVisionCones') {
      for (const g of this.guards) g.setShowCone?.(next.showVisionCones !== false);
    }
    if (key === 'tutorialCompleted' && this.ui.screen === 'menu') {
      this.ui.renderMenu(this.profile, this.selectedLevelId);
    }
    if (!opts.transient) this._queueSettingsSave();
  }

  _queueSettingsSave() {
    clearTimeout(this._settingsSaveTimer);
    this._settingsSaveTimer = setTimeout(() => {
      this._settingsSaveTimer = null;
      this._persistSettings();
    }, 90);
  }

  _persistSettings() {
    const rev = ++this._settingsRev;
    const snapshot = { ...this.profile.settings };
    this._settingsChain = this._settingsChain.then(async () => {
      try {
        const updated = await this.persistence.updateProfile({ settings: snapshot });
        if (rev === this._settingsRev) {
          this._applyProfile(updated, { skipSettingsRender: true });
        } else {
          const localSettings = sanitizeSettings(this.profile.settings, DEFAULT_SETTINGS);
          this.profile = { ...updated, settings: localSettings };
          this.persistence.profile = this.profile;
          this.persistence.saveLocal();
          this.ui.setSyncStatus(this.persistence.online);
          this.ui.updateWallet(this.profile);
        }
      } catch (err) {
        this.ui.setSyncStatus(this.persistence.online);
        this.ui.toast(err?.message || 'Could not save settings', 'error', 'gear');
      }
    });
    return this._settingsChain;
  }

  // ---------------------------------------------------------------- panels

  openPanel(name) {
    if (name === 'settings') {
      this.panelReturn = this.state === 'paused' || this.state === 'tutorialDone' ? 'pause' : 'menu';
      this.activePanel = 'settings';
      this.ui.showOverlay(null);
      this.ui.renderSettings(this.profile.settings);
      this.ui.showScreen('settings');
      return;
    }
    if (name === 'characters') {
      this.panelReturn = 'menu';
      this.activePanel = 'characters';
      this.ui.renderCharacters(this.profile);
      this.ui.showScreen('characters');
      return;
    }
    if (name === 'help') {
      this.panelReturn = 'menu';
      this.activePanel = 'help';
      this.ui.showScreen('help');
    }
  }

  closePanel() {
    const from = this.panelReturn;
    this.activePanel = null;
    if (from === 'pause' && this.state === 'paused') {
      this.ui.showScreen('none');
      this.ui.showOverlay('pause');
      return;
    }
    if (from === 'pause' && this.state === 'tutorialDone') {
      this.ui.showScreen('none');
      this.ui.showOverlay('tutorialDone');
      this.panelReturn = 'menu';
      return;
    }
    this.ui.showOverlay(null);
    this.ui.showScreen('menu');
    this.panelReturn = 'menu';
    if (this.state === 'menu') this.ui.renderMenu(this.profile, this.selectedLevelId);
  }

  async refreshAdaptive(levelId = this.selectedLevelId) {
    const level = getLevelConfig(levelId);
    if (!level) return null;
    const requestId = ++this._adaptiveRequest;
    const data = await this.persistence.fetchAdaptive(level.id, {
      characterId: this.profile?.selected_character,
      objectiveType: level.objective?.type || 'eliminate',
      missionTimed: !!level.timeLimit,
      missionTier: level.tier,
    });
    if (requestId !== this._adaptiveRequest) return null;
    this.adaptive = data;
    this.adaptiveView = adaptiveView(data);
    this.ui.setAdaptiveRecommendation?.(this.adaptiveView, level);
    return data;
  }

  async openDataLab() {
    this.panelReturn = this.state === 'paused' || this.state === 'tutorialDone' ? 'pause' : 'menu';
    this.activePanel = 'datalab';
    this.ui.showOverlay(null);
    this.ui.renderDataLabLoading?.();
    this.ui.showScreen('datalab');
    const data = await this.persistence.fetchAnalytics({ days: 14 });
    const rec = this.adaptiveView || adaptiveView(this.adaptive);
    this.ui.renderDataLab(data, rec);
  }

  handleEscape() {
    if (this.activePanel) {
      this.audio.play('back');
      this.closePanel();
      return;
    }
    if (this.state === 'playing') this.pause();
    else if (this.state === 'paused') this.resume();
    else if (this.state === 'tutorialDone') this.returnToMenu();
  }

  // ---------------------------------------------------------------- levels

  selectLevel(id) {
    const level = getLevelConfig(id);
    if (!level) return;
    const unlocked = this.profile.unlocked_levels || [1];
    if (!unlocked.includes(level.id)) {
      this.audio.play('deny');
      this.ui.toast(
        `${level.codename} · ${level.name} is locked — complete the previous contract first.`,
        'error',
        'lock',
      );
      return;
    }
    if (this.selectedLevelId === level.id) return;
    this.selectedLevelId = level.id;
    this.audio.play('select');
    this.ui.renderMenu(this.profile, this.selectedLevelId);
    this.refreshAdaptive(level.id).catch(() => {});
  }

  selectRegion(index) {
    const region = REGIONS[index];
    if (!region) return;
    const unlocked = this.profile?.unlocked_levels || [1];
    const regionMissions = MISSION_CONFIGS.filter((m) => m.regionIndex === index);
    const pick = [...regionMissions].reverse().find((m) => unlocked.includes(m.id));
    if (pick) this.selectedLevelId = pick.id;
    this.ui.renderMenu(this.profile, this.selectedLevelId, index);
    this.refreshAdaptive(this.selectedLevelId).catch(() => {});
  }

  playSelectedLevel() {
    const unlocked = this.profile.unlocked_levels || [1];
    const id = unlocked.includes(this.selectedLevelId)
      ? this.selectedLevelId
      : unlocked[unlocked.length - 1] || 1;
    this.startLevel(id);
  }

  startTutorial() {
    clearTimeout(this._tutorialAutoTimer);
    this._tutorialAutoTimer = null;
    this.activePanel = null;
    this.ui.showOverlay(null);
    this.ui.showScreen('none');
    return this.startLevel(1, { tutorial: true });
  }

  skipTutorial() {
    if (!this.tutorial) return;
    this.changeSetting('tutorialCompleted', true);
    this.ui.toast('Tutorial skipped — starting Mission 1', 'info', 'play');
    this.startLevel(1);
  }

  replayTutorial() {
    clearTimeout(this._tutorialAutoTimer);
    this._tutorialAutoTimer = null;
    this.activePanel = null;
    this.ui.showOverlay(null);
    this.ui.showScreen('none');
    this.startTutorial();
  }

  tutorialContinue() {
    if (this.state !== 'tutorialDone' && !this.tutorial?.completed) return;
    this.activePanel = null;
    this.ui.showOverlay(null);
    this.startLevel(1);
  }

  startLevel(levelId, opts = {}) {
    const level = getLevel(levelId);
    if (!level) return false;
    const unlocked = this.profile.unlocked_levels || [1];
    if (!unlocked.includes(level.id)) {
      this.audio.play('deny');
      this.ui.toast('Contract is locked — clear the previous contract first.', 'error', 'lock');
      return false;
    }
    const tutorialMode = !!opts.tutorial;
    if (!tutorialMode) clearTimeout(this._tutorialAutoTimer);
    this._tutorialAutoTimer = null;
    this.audio.unlock();

    this._clearLevel();
    this._clearShowcase();

    this.levelId = level.id;
    this.level = level;
    this.selectedLevelId = level.id;
    this._tutorialActive = tutorialMode;
    this.tutorial = tutorialMode
      ? {
          step: 1,
          total: 5,
          phase: 'pad',
          moveTarget: null,
          gateTarget: null,
          vehicleTarget: null,
          padTarget: null,
          takedownDone: false,
          vehicleStolen: false,
          launched: false,
          chuteUsed: false,
          completed: false,
        }
      : null;
    this._tutorialToastStep = 0;
    this._runResolved = false;
    this._nextLevelId = null;
    this.elapsed = 0;
    this.alerts = 0;
    this.takedowns = 0;
    this.rewards = { coins: 0, gems: 0 };
    this.takedownAttempts = 0;
    this.takedownHits = 0;
    this.abilityUses = 0;
    this.guardEncounters = 0;
    this.damageTaken = 0;
    this.deaths = 0;
    this.failureCause = '';
    this._encounteredGuards = new Set();
    this.objectiveCollected = 0;
    this.exitUnlocked = false;
    this.exitUnlockedAnnounced = false;
    this._exitVisualKey = null;
    this._lastAlertToast = -10;
    this._lastExitHint = -10;
    this._lastHitGuard = null;
    this._lastStrikeToast = -10;
    this._lastPadHint = -10;
    this._lastVehicleHint = -10;
    this._lastLandmarkHint = -10;
    this._guideBeaconKey = '';
    this.driving = false;
    this._tier = level.tier || 1;
    this._maxReinforcements = tutorialMode || level.maxAlerts === 0 ? 0 : Math.min(3, Math.floor((this._tier - 1) / 3));
    this._reinforcementsSpawned = 0;
    this.shakeTime = 0;

    let characterId = this.profile.selected_character || 'kestrel';
    const owned = this.profile.unlocked_characters || ['kestrel'];
    if (!CHARACTERS_BY_ID[characterId] || !owned.includes(characterId)) characterId = 'kestrel';
    this.characterId = characterId;

    // Adaptive difficulty: only apply a recommendation that was computed for
    // this exact mission; otherwise fall back to the level's own baseline.
    const recForLevel = this.adaptive && Number(this.adaptive.level_id) === level.id;
    this.adaptiveView = adaptiveView(recForLevel ? this.adaptive : null);
    this.runAdaptiveApplied = !!this.adaptiveView.available;
    this.runDifficultyMode = this.adaptiveView.available ? this.adaptiveView.label : 'standard';
    this.runDifficultyMultiplier = this.adaptiveView.available ? this.adaptiveView.multiplier : 1;
    this.runObjectiveType = level.objective?.type || 'eliminate';
    this.runMissionTimed = !!level.timeLimit;
    if (!tutorialMode && this.runAdaptiveApplied) {
      const demo = this.adaptiveView.isDemo ? ' · demo model' : '';
      const chance = this.adaptiveView.successPercent
        ? ` · predicted clear chance ${this.adaptiveView.successPercent}`
        : '';
      this.ui.toast(
        `Adaptive difficulty: ${this.runDifficultyMode.toUpperCase()}${chance}${demo}`,
        'info',
        'chart',
      );
    }

    this.arena = new Arena(this.scene, level);
    this.city = new City(this.scene, this.arena, { themeId: level.themeId, tier: this._tier });
    this.effects = new Effects(this.scene);
    this.vehicles = new VehicleManager(this.scene, {
      arena: this.arena,
      city: this.city,
      audio: this.audio,
    });

    this.assassin = new Assassin(
      this.scene,
      characterId,
      this.arena.start.x,
      this.arena.start.z,
      this.arena,
      this.audio,
      this.effects,
      {
        onHideChange: (hidden) => this._onHideChange(hidden),
        onHurt: (amount) => this._onHurt(amount),
        onDeath: () => {
          this.gameOver(null, { death: true, cause: 'death' });
        },
        onLand: (impact, hadChute) => {
          if (hadChute) this.ui.toast('Touchdown — parachute stowed', 'info', 'parachute');
        },
        onLaunch: () => {
          this.ui.toast(this.input?.isTouchDevice
            ? 'Sky Launch! Wait until airborne, then tap CHUTE to deploy the parachute'
            : 'Sky Launch! Wait until airborne, then press J to deploy the parachute', 'info', 'parachute');
          if (this.tutorial && this.tutorial.step === 5) {
            this.tutorial.launched = true;
            this.tutorial.phase = 'air';
          }
        },
        onParachute: () => {
          this.ui.toast(this.input?.isTouchDevice
            ? 'Parachute deployed — steer with the MOVE stick and land safely'
            : 'Parachute deployed — steer with WASD and land safely', 'info', 'parachute');
          if (this.tutorial && this.tutorial.step === 5) {
            this.tutorial.chuteUsed = true;
            this.tutorial.phase = 'chute';
          }
        },
      },
    );
    this.vehicles.pushPlayerOut(this.assassin, this.assassin.radius);
    this.assassin.syncRoot();

    const combat = { attackers: new Set(), maxAttackers: MAX_ATTACKERS };
    this._combat = combat;
    const hooks = {
      onAlert: (guard, player) => this._onGuardAlert(guard, player),
      onStateChange: (guard, prev, next) => this._onGuardStateChange(guard, prev, next),
      onSwing: (guard, hit) => {
        if (hit) this.shake(0.28, 0.28);
      },
      onBossEnrage: (guard) => this._onBossEnrage(guard),
    };
    this._hooks = hooks;
    this.guards = level.guards.map((g, index) => {
      const waypoints = g.route.map(([c, r]) => this.arena.tileToWorld(c, r));
      return new Guard(this.scene, g.type, waypoints, {
        arena: this.arena,
        pathfinder: this.arena.pathfinder,
        audio: this.audio,
        effects: this.effects,
        hooks,
        combat,
        index,
        wait: g.wait,
        target: !!g.target,
        boss: !!(level.objective?.boss && g.target),
        tier: this._tier,
        visionScale: applyAdaptiveVision(level.visionScale ?? 1, this.adaptiveView),
        showEnemyMarkers: this.profile?.settings?.showEnemyMarkers !== false,
      });
    });
    const showCones = this.profile?.settings?.showVisionCones !== false;
    for (const g of this.guards) g.setShowCone?.(showCones);

    this._initExitState();
    this._initBeacons();
    if (this.tutorial) this._initTutorial();

    this.state = 'playing';
    this.input.clear();
    this.ui.resetHudCache();
    this.ui.showScreen('none');
    this.ui.showOverlay(null);
    this.ui.showHud(true);
    this.ui.setTouchAbilityIcon?.();
    this.ui.updateHud(this._buildHudData());
    this._snapGameplayCamera();
    document.title = tutorialMode
      ? `Tutorial — ${GAME.title}`
      : `${level.codename} · ${level.name} — ${GAME.title}`;
    if (tutorialMode) {
      this.ui.toast('Welcome to Crime City — follow the golden marker', 'info', 'target');
    }
    return true;
  }

  _clearLevel() {
    this._runSeq++;
    this.driving = false;
    this.audio?.stopEngine?.();
    if (this.beacons && this.beacons.length) {
      for (const b of this.beacons) b.dispose();
    }
    this.beacons = [];
    this.tutorialBeacon = null;
    this.guideBeacon = null;
    this._guideBeaconKey = '';
    if (this.effects) {
      this.effects.dispose();
      this.effects = null;
    }
    if (this.guards && this.guards.length) {
      for (const g of this.guards) g.dispose();
    }
    this.guards = [];
    this._combat = null;
    if (this.vehicles) {
      this.vehicles.dispose();
      this.vehicles = null;
    }
    if (this.city) {
      this.city.dispose();
      this.city = null;
    }
    if (this.assassin) {
      this.assassin.dispose();
      this.assassin = null;
    }
    if (this.arena) {
      this.arena.dispose();
      this.arena = null;
    }
    this.exitUnlocked = false;
    this._nextLevelId = null;
    if (!this._tutorialActive) this.tutorial = null;
    this._tutorialActive = false;
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.input.clear();
    this.audio.play('pause');
    const remaining = this.guards.filter((g) => g.alive && !g.isReinforcement).length;
    const meta = {
      title: this.tutorial
        ? 'Tutorial · Vice Streets Crash Course'
        : `${this.level.codename} · ${this.level.name}`,
      chips: [
        { icon: 'clock', label: 'Elapsed', value: formatTime(this.elapsed) },
        { icon: 'enemy', label: 'Operatives left', value: String(remaining) },
        { icon: 'coin', label: 'Coins', value: String(this.rewards.coins) },
        { icon: 'gem', label: 'Gems', value: String(this.rewards.gems) },
      ],
    };
    this.ui.showPause(meta);
    this.ui.showHud(false);
  }

  resume() {
    if (this.state !== 'paused') return;
    this.activePanel = null;
    this.panelReturn = 'menu';
    this.state = 'playing';
    this.input.clear();
    this.ui.showOverlay(null);
    this.ui.showScreen('none');
    this.ui.showHud(true);
    this.ui.resetHudCache();
    this.ui.updateHud(this._buildHudData());
    this.audio.play('resume');
  }

  restart() {
    if (this.tutorial || this._tutorialActive) {
      this.activePanel = null;
      this.ui.showOverlay(null);
      this.startTutorial();
      return;
    }
    if (this.levelId == null) return;
    this.activePanel = null;
    this.ui.showOverlay(null);
    this.startLevel(this.levelId);
  }

  nextLevel() {
    if (!this._nextLevelId) {
      this.returnToMenu();
      return;
    }
    const target = this._nextLevelId;
    this._clearLevel();
    this.startLevel(target);
  }

  returnToMenu() {
    clearTimeout(this._tutorialAutoTimer);
    this._tutorialAutoTimer = null;
    this._clearLevel();
    this.activePanel = null;
    this.panelReturn = 'menu';
    this.state = 'menu';
    this.input.clear();
    this.level = null;
    this.elapsed = 0;
    this.tutorial = null;
    this._tutorialActive = false;
    this.ui.showOverlay(null);
    this.ui.showHud(false);
    this.ui.showScreen('menu');
    this._ensureSelectedLevel();
    this.ui.renderMenu(this.profile, this.selectedLevelId);
    this.refreshAdaptive(this.selectedLevelId).catch(() => {});
    this._setShowcaseCharacter(this.profile.selected_character || 'kestrel');
    this._snapMenuCamera();
    document.title = GAME.title;
  }

  // ---------------------------------------------------------------- gameplay

  _onHideChange(hidden) {
    if (this.state !== 'playing') return;
    if (hidden) this.ui.toast('Hidden in shadow', 'hidden', 'hide');
  }

  _onHurt(amount) {
    if (this.tutorial) {
      if (this.assassin) this.assassin.hp = this.assassin.maxHp;
      if (this.elapsed - (this._lastTutHurtToast ?? -10) > 4) {
        this._lastTutHurtToast = this.elapsed;
        this.ui.toast('Tutorial tip: you cannot be defeated here — break line of sight!', 'warn', 'shield');
      }
      return;
    }
    this.damageTaken += Math.max(0, Math.round(Number(amount) || 0));
    this.shake(0.34, 0.34);
    if (this.assassin && this.assassin.alive) {
      this.ui.toast(`-${amount} vitality`, 'error', 'heart');
    }
  }

  _onGuardAlert(guard, player) {
    if (this.state !== 'playing') return;
    if (this.tutorial) {
      if (this.elapsed - this._lastAlertToast > 3.5) {
        this._lastAlertToast = this.elapsed;
        this.ui.toast('Spotted! Break line of sight, hide in shadow, or strike with SPACE.', 'warn', 'eye');
      }
      this.shake(0.12, 0.16);
      return;
    }
    this._encounteredGuards.add(guard);
    this.guardEncounters = this._encounteredGuards.size;
    this.alerts++;
    if (this.level?.maxAlerts === 0) {
      this.gameOver('Alarm raised — this Silent Run contract fails if any guard detects you.', {
        cause: 'alarm',
      });
      return;
    }
    const px = player?.x ?? guard.lastKnown.x;
    const pz = player?.z ?? guard.lastKnown.z;
    for (const other of this.guards) {
      if (other !== guard && other.alive) other.hearAlert(px, pz, 7.5);
    }
    this._maybeSpawnReinforcements(px, pz);
    this.shake(0.16, 0.22);
    if (this.elapsed - this._lastAlertToast > 3.2) {
      this._lastAlertToast = this.elapsed;
      this.ui.toast('Alert raised — break line of sight!', 'error', 'eye');
    }
  }

  _onGuardStateChange() {
    // Reserved for future analytics hooks; state visuals are handled by Guard.
  }

  _onBossEnrage(guard) {
    this.audio.play('boss_enrage');
    this.shake(0.42, 0.34);
    const name = guard.displayName || guard.cfg.name;
    this.ui.toast(`${name} is enraged — faster strikes and relentless pursuit!`, 'error', 'skull');
  }

  _findReinforcementSpawn(px, pz, seed = 0) {
    const pf = this.arena?.pathfinder;
    if (!pf) return null;
    const cands = [];
    for (let r = 1; r < pf.rows - 1; r += 2) {
      for (let c = 1; c < pf.cols - 1; c += 2) {
        if (!pf.isWalkableTile(c, r)) continue;
        const w = pf.tileToWorld(c, r);
        const d = Math.hypot(w.x - px, w.z - pz);
        if (d < 11 || d > 32) continue;
        cands.push(w);
      }
    }
    if (!cands.length) {
      // Small arenas: fall back to any walkable tile away from the player.
      for (let r = 1; r < pf.rows - 1; r += 2) {
        for (let c = 1; c < pf.cols - 1; c += 2) {
          if (!pf.isWalkableTile(c, r)) continue;
          const w = pf.tileToWorld(c, r);
          if (Math.hypot(w.x - px, w.z - pz) < 6) continue;
          cands.push(w);
        }
      }
    }
    if (!cands.length) return null;
    const pick = cands[(seed * 7 + this._tier * 13 + this.alerts * 5 + this.guards.length * 3) % cands.length];
    const pos = { x: pick.x, z: pick.z };
    this.arena.resolveCircle(pos, 0.55);
    return pos;
  }

  _maybeSpawnReinforcements(px, pz) {
    if (!this.level || !this.arena || !this.assassin) return;
    if (this.tutorial) return;
    if (this.level.maxAlerts === 0) return;
    if (this._reinforcementsSpawned >= this._maxReinforcements) return;
    const count = Math.min(
      this._maxReinforcements - this._reinforcementsSpawned,
      this._tier >= 7 ? 2 : 1,
    );
    let spawned = 0;
    for (let k = 0; k < count; k++) {
      const spawn = this._findReinforcementSpawn(px, pz, k + this._reinforcementsSpawned);
      if (!spawn) break;
      const type = this._tier >= 7 ? (k === 1 ? 'scout' : 'warden') : this._tier >= 4 ? 'sentry' : 'scout';
      const g = new Guard(this.scene, type, [spawn, spawn], {
        arena: this.arena,
        pathfinder: this.arena.pathfinder,
        audio: this.audio,
        effects: this.effects,
        hooks: this._hooks,
        combat: this._combat,
        index: this.guards.length,
        wait: 2,
        target: false,
        tier: this._tier,
        visionScale: applyAdaptiveVision(this.level.visionScale ?? 1, this.adaptiveView),
        reinforcement: true,
        hunt: { x: px, z: pz },
        startState: 'SEARCH',
        showEnemyMarkers: this.profile?.settings?.showEnemyMarkers !== false,
      });
      g.setShowCone?.(this.profile?.settings?.showVisionCones !== false);
      this.guards.push(g);
      this._reinforcementsSpawned++;
      spawned++;
      this.effects?.ring({ x: spawn.x, z: spawn.z }, { color: 0xff3b6b, maxRadius: 2.6, duration: 0.55, y: 0.12, startRadius: 0.3 });
    }
    if (spawned > 0) {
      this.audio.play('reinforce');
      this.ui.toast(
        spawned === 1 ? 'Reinforcements inbound — a Watch unit is sweeping for you!' : 'Reinforcements inbound — Watch squads are sweeping for you!',
        'warn',
        'enemy',
      );
    }
  }

  // ---------------------------------------------------------------- vehicles & air

  handleJump() {
    if (this.state !== 'playing' || !this.assassin || !this.assassin.alive) return;
    if (this.driving) return;
    const a = this.assassin;
    if (a.grounded) {
      const pad = this.city?.isLaunchPadAt?.(a.x, a.z);
      if (pad) {
        if (a.launchFromSky()) this._snapGameplayCamera();
        return;
      }
      a.jumpOrChute();
    } else if (a.y > 1.1 && !a.parachuteOpen) {
      a.deployParachute();
    } else if (a.parachuteOpen) {
      this.audio.play('deny');
    }
  }

  handleInteract() {
    if (this.state !== 'playing' || !this.assassin || !this.assassin.alive) return;
    const a = this.assassin;
    const active = this.vehicles?.active || null;
    if (active) {
      this._exitVehicle(active);
      return;
    }
    if (!a.grounded) return;
    const it = this._getInteraction();
    if (!it) {
      this.audio.play('deny');
      return;
    }
    if (it.type === 'sky_launch') {
      if (a.launchFromSky()) this._snapGameplayCamera();
      return;
    }
    if (it.type === 'safe' || it.type === 'garage') {
      this._useLandmark(it.landmark);
      return;
    }
    if (it.type === 'steal') {
      const car = it.vehicle;
      if (a.hidden) {
        a.hidden = false;
        a.hideSpot = null;
        a.hooks.onHideChange?.(false);
        a._updateRingStyle?.();
      }
      if (this.vehicles.enter(car, a)) {
        this.driving = true;
        this.audio.startEngine?.();
        if (this.tutorial && this.tutorial.step === 4) {
          this.tutorial.vehicleStolen = true;
          this.tutorial.driveTimer = 0;
        }
        this._snapGameplayCamera();
        this.ui.toast(`${car.spec.name} — W/S drive, A/D steer, Shift turbo, F exit`, 'info', 'car');
        if (this.state === 'playing') this.ui.updateHud(this._buildHudData());
      }
      return;
    }
    if (it.type === 'exit_area') {
      this._teleportThroughGate(it.gate, true);
      this.audio.play('spring');
      this.ui.toast('Vice Streets — explore the city, steal a ride or find a Sky Launch pad', 'info', 'play');
      if (this.state === 'playing') this.ui.updateHud(this._buildHudData());
      return;
    }
    if (it.type === 'enter_mission') {
      this._teleportThroughGate(it.gate, false);
      this.audio.play('select');
      this.ui.toast(`Mission gate — ${this.level.codename} · ${this.level.name}`, 'info', 'play');
      if (this.state === 'playing') this.ui.updateHud(this._buildHudData());
    }
  }

  _exitVehicle(active) {
    const a = this.assassin;
    if (!active) return false;
    const pos = this.vehicles.exit(active, a);
    this.driving = false;
    this.audio.stopEngine?.();
    this.input._resetTouchDrive?.();
    this._snapGameplayCamera();
    this.ui.toast(`Exited ${active.spec.name}`, 'info', 'car');
    if (this.state === 'playing') this.ui.updateHud(this._buildHudData());
    return pos;
  }

  _playerInsideArena() {
    const a = this.assassin;
    const arena = this.arena;
    if (!a || !arena) return false;
    return Math.abs(a.x) <= arena.width / 2 + 1.25 && Math.abs(a.z) <= arena.depth / 2 + 1.25;
  }

  _gateOutsidePoint(gate, offset = 1.9) {
    return { x: gate.x + gate.dirX * offset, z: gate.z + gate.dirZ * offset };
  }

  _nearestGate(maxDist = 2.2) {
    const a = this.assassin;
    const gates = this.arena?.gates;
    if (!a || !gates?.length) return null;
    let best = null;
    let bestD = maxDist;
    for (const g of gates) {
      const d = dist2D(a.x, a.z, g.x, g.z);
      if (d < bestD) {
        bestD = d;
        best = g;
      }
    }
    return best;
  }

  _nearestGateTo(x, z) {
    const gates = this.arena?.gates;
    if (!gates?.length) return null;
    let best = null;
    let bestD = Infinity;
    for (const g of gates) {
      const d = dist2D(x, z, g.x, g.z);
      if (d < bestD) {
        bestD = d;
        best = g;
      }
    }
    return best;
  }

  _teleportThroughGate(gate, outward) {
    const a = this.assassin;
    if (!a || !gate) return;
    const dir = outward ? 1 : -1;
    const offset = outward ? 3.0 : 2.5;
    const pos = { x: gate.x + gate.dirX * offset * dir, z: gate.z + gate.dirZ * offset * dir };
    this.arena.resolveCircle(pos, a.radius);
    a.x = pos.x;
    a.z = pos.z;
    a.root.position.set(pos.x, a.y || 0, pos.z);
    a.syncRoot?.();
    this._snapGameplayCamera();
    if (outward && this.tutorial && this.tutorial.step === 3) this._advanceTutorial(4);
  }

  _getInteraction() {
    const a = this.assassin;
    if (!a || !a.alive) return null;
    const active = this.vehicles?.active || null;
    if (active) return { type: 'exit_vehicle', vehicle: active, label: 'EXIT' };
    if (!a.grounded) return null;
    const city = this.city;
    const pad = city?.isLaunchPadAt?.(a.x, a.z);
    if (pad) return { type: 'sky_launch', pad, label: 'LAUNCH' };
    if (city?.landmarks) {
      for (const lm of city.landmarks) {
        if (dist2D(a.x, a.z, lm.x, lm.z) <= (lm.radius || 2) + 0.5) {
          const safe = lm.kind === 'safe';
          return { type: safe ? 'safe' : 'garage', landmark: lm, label: safe ? 'HEAL' : 'GARAGE' };
        }
      }
    }
    const car = this.vehicles?.nearest?.(a.x, a.z, 3.2);
    if (car) return { type: 'steal', vehicle: car, label: 'STEAL' };
    const gate = this._nearestGate(3.4);
    if (gate) {
      const inside = this._playerInsideArena();
      return { type: inside ? 'exit_area' : 'enter_mission', gate, label: inside ? 'EXIT' : 'ENTER' };
    }
    return null;
  }

  _useLandmark(lm) {
    const a = this.assassin;
    if (!a || !lm) return;
    if (lm.kind === 'safe') {
      if (a.hp >= a.maxHp) {
        this.audio.play('click');
        this.ui.toast(`${lm.name} — vitality already full`, 'info', 'heart');
        return;
      }
      a.hp = a.maxHp;
      this.effects?.ring({ x: a.x, z: a.z }, { color: 0x5fffa8, maxRadius: 2.6, duration: 0.55, y: 0.16, startRadius: 0.35 });
      this.audio.play('unlock');
      this.ui.toast(`${lm.name} — vitality restored to full`, 'success', 'heart');
      if (this.state === 'playing') this.ui.updateHud(this._buildHudData());
      return;
    }
    if (lm.kind === 'garage') {
      const car = this.vehicles?.nearest?.(a.x, a.z, 6.5);
      if (!car) {
        this.audio.play('deny');
        this.ui.toast(`${lm.name} — park a vehicle nearby to repair it`, 'info', 'car');
        return;
      }
      if (car.health >= car.maxHealth) {
        this.audio.play('click');
        this.ui.toast(`${lm.name} — ${car.spec.name} is already in top shape`, 'info', 'car');
        return;
      }
      car.repair?.();
      this.effects?.ring({ x: car.x, z: car.z }, { color: 0xffd36b, maxRadius: 2.8, duration: 0.55, y: 0.16, startRadius: 0.35 });
      this.audio.play('unlock');
      this.ui.toast(`${lm.name} — ${car.spec.name} repaired and tuned`, 'success', 'car');
      if (this.state === 'playing') this.ui.updateHud(this._buildHudData());
    }
  }

  // ---------------------------------------------------------------- beacons, tutorial, guide & minimap

  _initBeacons() {
    const scene = this.scene;
    const list = [];
    const city = this.city;
    this._padBeacons = [];
    if (city) {
      city.launchPads.forEach((pad, i) => {
        const pb = new WorldBeacon(scene, {
          x: pad.x, z: pad.z, kind: 'parachute', color: '#ff5fc8',
          label: 'SKY LAUNCH', sub: `${pad.name} · E TO JUMP`,
          height: 7.2, iconScale: 1.05, phase: i * 1.7,
        });
        list.push(pb);
        this._padBeacons.push({ pad, beacon: pb });
      });
      city.landmarks.forEach((lm, i) => {
        const safe = lm.kind === 'safe';
        list.push(new WorldBeacon(scene, {
          x: lm.x, z: lm.z, kind: lm.kind, color: safe ? '#5fffa8' : '#ffd36b',
          label: lm.name.toUpperCase(), sub: safe ? 'E — HEAL' : 'E — REPAIR / TUNE',
          height: 4.8, iconScale: 0.85, phase: 1.2 + i * 1.4,
        }));
      });
    }
    this.tutorialBeacon = new WorldBeacon(scene, {
      x: 0, z: 0, kind: 'arrow', color: '#ffd36b', label: 'MOVE HERE', sub: 'WASD / JOYSTICK',
      height: 4.6, iconScale: 0.92, phase: 0.7,
    });
    this.tutorialBeacon.setVisible(false);
    list.push(this.tutorialBeacon);
    this.guideBeacon = new WorldBeacon(scene, {
      x: 0, z: 0, kind: 'target', color: '#4cecff', label: 'OBJECTIVE', sub: '',
      height: 5.2, iconScale: 0.95, phase: 2.1,
    });
    this.guideBeacon.setVisible(false);
    list.push(this.guideBeacon);
    this.beacons = list;
    this._guide = null;
  }

  _initTutorial() {
    const t = this.tutorial;
    if (!t) return;
    t.step = 1;
    t.phase = 'move';
    t.moveTarget = this._pickMoveTarget();
    t.gateTarget = null;
    t.vehicleTarget = null;
    t.padTarget = null;
    t.takedownDone = false;
    t.vehicleStolen = false;
    t.driveTimer = 0;
    t.launched = false;
    t.chuteUsed = false;
    t.completed = false;
  }

  _pickMoveTarget() {
    const arena = this.arena;
    const start = arena.start;
    let best = null;
    let bestScore = -Infinity;
    const pf = arena.pathfinder;
    if (pf) {
      for (let r = 1; r < pf.rows - 1; r++) {
        for (let c = 1; c < pf.cols - 1; c++) {
          if (!pf.isWalkableTile(c, r)) continue;
          const w = arena.tileToWorld(c, r);
          const d = dist2D(start.x, start.z, w.x, w.z);
          if (d < 3.0 || d > 7.0) continue;
          if (arena.losBlocked(start.x, start.z, w.x, w.z)) continue;
          const score = -Math.abs(d - 4.8);
          if (score > bestScore) {
            bestScore = score;
            best = { x: w.x, z: w.z };
          }
        }
      }
    }
    return best || { x: start.x + 2.2, z: start.z };
  }

  _nearestAliveGuard() {
    const a = this.assassin;
    if (!a) return null;
    let best = null;
    let bestD = Infinity;
    for (const g of this.guards) {
      if (!g.alive || g.isReinforcement) continue;
      const d = dist2D(a.x, a.z, g.x, g.z);
      if (d < bestD) {
        bestD = d;
        best = g;
      }
    }
    return best;
  }

  _nearestPadTo(x, z) {
    const pads = this.city?.launchPads || [];
    let best = null;
    let bestD = Infinity;
    for (const p of pads) {
      const d = dist2D(x, z, p.x, p.z);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  _nearestVehicleTo(x, z) {
    const list = this.vehicles?.vehicles || [];
    let best = null;
    let bestD = Infinity;
    for (const v of list) {
      const d = dist2D(x, z, v.x, v.z);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  _advanceTutorial(step) {
    const t = this.tutorial;
    if (!t) return;
    t.step = step;
    if (step === 5) {
      t.phase = 'reach';
      t.launched = false;
      t.chuteUsed = false;
      t.padTarget = this._nearestPadTo(this.assassin.x, this.assassin.z);
    }
    this.audio.play('select');
    const msg = {
      2: 'Step 2 — Find a guard and land a stealth takedown',
      3: 'Step 3 — Follow the arrow and exit to Vice Streets',
      4: 'Step 4 — Find a parked car and steal it',
      5: 'Step 5 — Reach a Sky Launch pad and land with the parachute',
    }[step];
    if (msg) this.ui.toast(msg, 'info', step === 3 ? 'arrow' : step === 4 ? 'car' : step === 5 ? 'parachute' : 'target');
    if (this.state === 'playing') this.ui.updateHud(this._buildHudData());
  }

  _updateTutorial(dt) {
    const t = this.tutorial;
    if (!t || t.completed) return;
    const a = this.assassin;
    if (!a || !a.alive) return;
    if (t.step === 1) {
      if (t.moveTarget && dist2D(a.x, a.z, t.moveTarget.x, t.moveTarget.z) <= 1.7) {
        this._advanceTutorial(2);
      }
    } else if (t.step === 2) {
      if (t.takedownDone) this._advanceTutorial(3);
    } else if (t.step === 3) {
      if (!this._playerInsideArena()) this._advanceTutorial(4);
    } else if (t.step === 4) {
      if (t.vehicleStolen) {
        t.driveTimer = (t.driveTimer || 0) + dt;
        if (t.driveTimer >= 0.9) this._advanceTutorial(5);
      }
    } else if (t.step === 5) {
      const pad = this.city?.isLaunchPadAt?.(a.x, a.z);
      if (t.phase === 'reach') {
        if (!a.grounded && a.y > 1.0) {
          t.launched = true;
          t.phase = 'air';
        } else if (a.grounded && pad) {
          t.phase = 'ready';
        }
      } else if (t.phase === 'ready') {
        if (!a.grounded && a.y > 0.4) {
          t.launched = true;
          t.phase = 'air';
        } else if (a.grounded && !pad) {
          t.phase = 'reach';
        }
      } else if (t.phase === 'air') {
        if (a.parachuteOpen) {
          t.chuteUsed = true;
          t.phase = 'chute';
        } else if (a.grounded) {
          t.launched = false;
          t.phase = 'reach';
          this.audio.play('deny');
          this.ui.toast(this.input?.isTouchDevice
            ? 'Parachute not deployed — step back on the pad and tap CHUTE in mid-air'
            : 'Parachute not deployed — step back on the pad and press J in mid-air', 'warn', 'parachute');
        }
      } else if (t.phase === 'chute') {
        if (a.grounded) this._completeTutorial();
      }
    }
  }

  _completeTutorial() {
    const t = this.tutorial;
    if (!t || t.completed) return;
    t.completed = true;
    this.state = 'tutorialDone';
    this._tutorialActive = false;
    this.input.clear();
    this.audio.stopEngine?.();
    this.audio.play('victory');
    this.ui.showHud(false);
    this.changeSetting('tutorialCompleted', true);
    this._persistSettings();
    this.ui.showOverlay('tutorialDone');
    document.title = `Tutorial Complete — ${GAME.title}`;
  }

  _tutorialTarget() {
    const t = this.tutorial;
    const a = this.assassin;
    const touch = !!this.input?.isTouchDevice;
    if (!t || !a || t.completed) return null;
    if (t.step === 1) {
      if (!t.moveTarget) t.moveTarget = this._pickMoveTarget();
      return {
        x: t.moveTarget.x, z: t.moveTarget.z,
        kicker: 'TUTORIAL · STEP 1', text: 'MOVE TO THE GOLDEN MARKER',
        color: '#ffd36b', kind: 'arrow',
        beaconKind: 'arrow', beaconLabel: 'MOVE HERE', beaconSub: 'WASD / JOYSTICK', beaconColor: '#ffd36b',
      };
    }
    if (t.step === 2) {
      const g = this._nearestAliveGuard();
      if (!g) return null;
      return {
        x: g.x, z: g.z,
        kicker: 'TUTORIAL · STEP 2', text: touch ? 'STEALTH TAKEDOWN — SNEAK UP AND TAP TAKEDOWN' : 'STEALTH TAKEDOWN — SNEAK UP AND PRESS SPACE',
        color: '#ff9a48', kind: 'target',
        beaconKind: 'target', beaconLabel: 'TAKEDOWN TARGET', beaconSub: touch ? 'STAY OUT OF THE CONE · TAP TAKEDOWN' : 'STAY OUT OF THE CONE · SPACE / CLICK', beaconColor: '#ff9a48',
      };
    }
    if (t.step === 3) {
      const gate = this._nearestGateTo(a.x, a.z);
      if (!gate) return null;
      const out = this._gateOutsidePoint(gate, 3.0);
      t.gateTarget = out;
      return {
        x: out.x, z: out.z,
        kicker: 'TUTORIAL · STEP 3', text: 'FOLLOW THE ARROW — EXIT TO VICE STREETS',
        color: '#4cecff', kind: 'exit',
        beaconKind: 'exit', beaconLabel: 'EXIT TO VICE STREETS', beaconSub: touch ? 'WALK THROUGH OR TAP INTERACT AT THE GATE' : 'WALK THROUGH OR PRESS E AT THE GATE', beaconColor: '#4cecff',
      };
    }
    if (t.step === 4) {
      if (this.vehicles?.active) {
        const pad = this._nearestPadTo(a.x, a.z);
        if (!pad) return null;
        return {
          x: pad.x, z: pad.z,
          kicker: 'TUTORIAL · STEP 4', text: 'DRIVE A LITTLE — THEN HEAD FOR SKY LAUNCH',
          color: '#ff5fc8', kind: 'parachute',
          beaconKind: 'parachute', beaconLabel: 'SKY LAUNCH', beaconSub: `${pad.name} · NEXT`, beaconColor: '#ff5fc8',
        };
      }
      if (!t.vehicleTarget) {
        const nv = this._nearestVehicleTo(a.x, a.z);
        t.vehicleTarget = nv ? { x: nv.x, z: nv.z, name: nv.spec.name } : null;
      }
      const v = t.vehicleTarget;
      if (!v) return null;
      return {
        x: v.x, z: v.z,
        kicker: 'TUTORIAL · STEP 4', text: touch ? 'STEAL A VEHICLE — WALK CLOSE AND TAP INTERACT' : 'STEAL A VEHICLE — WALK CLOSE AND PRESS E',
        color: '#ffd36b', kind: 'car',
        beaconKind: 'car', beaconLabel: 'STEAL VEHICLE', beaconSub: touch ? 'WALK CLOSE · TAP INTERACT TO STEAL' : 'WALK CLOSE · E — STEAL VEHICLE', beaconColor: '#ffd36b',
      };
    }
    if (t.step === 5) {
      if (t.phase === 'air' || t.phase === 'chute') return null;
      if (!t.padTarget) t.padTarget = this._nearestPadTo(a.x, a.z);
      const pad = t.padTarget;
      if (!pad) return null;
      return {
        x: pad.x, z: pad.z,
        kicker: 'TUTORIAL · STEP 5', text: 'SKY LAUNCH — REACH THE PLATFORM',
        color: '#ff5fc8', kind: 'parachute',
        beaconKind: 'parachute', beaconLabel: 'SKY LAUNCH', beaconSub: `${pad.name} · ${touch ? 'STEP ON PAD · TAP JUMP' : 'STEP ON PAD · E OR J'}`, beaconColor: '#ff5fc8',
      };
    }
    return null;
  }

  _tutorialInfo() {
    const t = this.tutorial;
    if (!t || t.completed) return null;
    const touch = !!this.input?.isTouchDevice;
    let title = 'Move around';
    let detail = touch
      ? 'Drag the MOVE stick to reach the golden marker. Push it to the edge to run.'
      : 'Use WASD, arrow keys, or the touch joystick to reach the golden marker.';
    if (t.step === 2) {
      title = 'Find guards & stealth takedown';
      detail = touch
        ? 'Guards see in the glowing vision cone. Stay out of it, sneak behind a guard and tap TAKEDOWN for a silent takedown.'
        : 'Guards see in the glowing vision cone. Stay out of it, sneak behind a guard and press SPACE / CLICK (or TAKEDOWN) for a silent takedown.';
    } else if (t.step === 3) {
      title = 'Exit the mission area';
      detail = touch
        ? 'Follow the guide arrow and minimap to the glowing gate marked EXIT TO VICE STREETS. Walk through it or tap INTERACT — EXIT AREA.'
        : 'Follow the golden guide arrow and minimap to the glowing gate marked EXIT TO VICE STREETS. Walk through it or press E — EXIT AREA.';
    } else if (t.step === 4) {
      if (this.vehicles?.active) {
        title = 'Drive the stolen car';
        detail = touch
          ? 'Hold GAS to accelerate, BRAKE to slow/reverse, ◀ ▶ to steer, TURBO to boost, EXIT to get out. Drive for a moment, then follow the marker to Sky Launch.'
          : 'W / S accelerate & brake/reverse, A / D steer, Shift turbo, F exit. Drive for a moment, then follow the marker to Sky Launch.';
      } else {
        title = 'Steal a vehicle';
        detail = touch
          ? 'Walk to a parked car (floating car icon on the minimap) and tap INTERACT — STEAL VEHICLE.'
          : 'Walk to a parked car (floating car icon on the minimap) and press E — STEAL VEHICLE. On touch screens press INTERACT.';
      }
    } else if (t.step === 5) {
      title = 'Sky Launch & parachute';
      if (t.phase === 'ready') {
        detail = touch
          ? 'You are on the pad. Tap INTERACT or JUMP to launch into the sky, wait until airborne, then tap CHUTE to deploy the parachute.'
          : 'You are on the pad. Press E (or J / JUMP) to launch into the sky, wait until airborne, then press J to deploy the parachute.';
      } else if (t.phase === 'air') {
        detail = touch
          ? 'You are airborne! Tap CHUTE now to deploy the parachute.'
          : 'You are airborne! Press J (or CHUTE on mobile) now to deploy the parachute.';
      } else if (t.phase === 'chute') {
        detail = touch
          ? 'Parachute open — steer with the MOVE stick and touch down safely to finish the tutorial.'
          : 'Parachute open — steer with WASD / joystick and touch down safely to finish the tutorial.';
      } else {
        detail = touch
          ? 'Reach the pink SKY LAUNCH platform. Stand on it and tap JUMP, wait until you are high in the air, tap CHUTE to deploy the parachute, steer with the MOVE stick and land safely.'
          : 'Reach the pink SKY LAUNCH platform. Stand on it and press E (or J), wait until you are high in the air, press J to deploy the parachute, steer with WASD and land safely.';
      }
    }
    return { step: t.step, total: t.total || 5, title, detail };
  }

  _computeGuide() {
    const a = this.assassin;
    const arena = this.arena;
    if (!a || !a.alive || !this.level || !arena) return null;
    let desc = null;
    if (this.tutorial) {
      desc = this._tutorialTarget();
    } else if (this._playerInsideArena()) {
      if (this.exitUnlocked) {
        desc = {
          x: arena.exit.x, z: arena.exit.z,
          kicker: 'EXTRACTION OPEN', text: 'FOLLOW THE ARROW — EXIT THE MISSION',
          color: '#5fffa8', kind: 'exit',
        };
      } else {
        const obj = this._objectiveInfo();
        if (obj.type === 'collect') {
          const pick = (this.arena.pickups || [])
            .filter((p) => p.kind === 'intel' && !p.collected)
            .sort((p, q) => dist2D(a.x, a.z, p.x, p.z) - dist2D(a.x, a.z, q.x, q.z))[0];
          if (pick) desc = { x: pick.x, z: pick.z, kicker: 'OBJECTIVE · INTEL', text: 'RECOVER THE INTEL CACHE', color: '#ffd36b', kind: 'target' };
        } else if (obj.type === 'survive') {
          desc = { x: arena.exit.x, z: arena.exit.z, kicker: 'SURVIVE', text: 'HOLD OUT — STAY HIDDEN AND ALIVE', color: '#ffd36b', kind: 'target' };
        } else {
          let best = null;
          let bestD = Infinity;
          for (const g of this.guards) {
            if (!g.alive || g.isReinforcement) continue;
            if (obj.type === 'targets' && !g.isTarget) continue;
            const d = dist2D(a.x, a.z, g.x, g.z);
            if (d < bestD) {
              bestD = d;
              best = g;
            }
          }
          if (best) {
            desc = {
              x: best.x, z: best.z,
              kicker: obj.type === 'targets' ? 'OBJECTIVE · TARGET' : 'OBJECTIVE · ELIMINATE',
              text: obj.type === 'targets' ? 'ELIMINATE THE MARKED TARGET' : 'CLEAR THE POLICE ARENA',
              color: '#ffd36b', kind: 'target',
            };
          }
        }
      }
    } else if (this.exitUnlocked) {
      desc = {
        x: arena.exit.x, z: arena.exit.z,
        kicker: 'EXTRACTION OPEN', text: 'RETURN TO THE ARENA — EXTRACTION IS OPEN',
        color: '#5fffa8', kind: 'exit',
      };
    } else {
      const gate = this._nearestGateTo(a.x, a.z);
      if (gate) {
        const out = this._gateOutsidePoint(gate, 2.9);
        desc = {
          x: out.x, z: out.z,
          kicker: 'CITY EXPLORE', text: this.input?.isTouchDevice ? 'TAP INTERACT AT THE MISSION GATE TO RE-ENTER' : 'PRESS E AT THE MISSION GATE TO RE-ENTER',
          color: '#4cecff', kind: 'mission',
        };
      }
    }
    if (!desc) return null;
    const dx = desc.x - a.x;
    const dz = desc.z - a.z;
    return {
      ...desc,
      distance: Math.hypot(dx, dz),
      angle: (Math.atan2(dx, -dz) * 180) / Math.PI,
    };
  }

  _updateBeacons(dt, now) {
    for (const b of this.beacons) b.update(dt, now);
    const guide = this._computeGuide();
    this._guide = guide;
    const tb = this.tutorialBeacon;
    const tDesc = this.tutorial && !this.tutorial.completed ? this._tutorialTarget() : null;
    if (tb) {
      const desc = tDesc;
      if (desc && Number.isFinite(desc.x) && Number.isFinite(desc.z)) {
        tb.setVisible(true);
        tb.setPosition(desc.x, desc.z);
        tb.setKind(desc.beaconKind || desc.kind || 'arrow', desc.beaconColor || desc.color || '#ffd36b');
        tb.setText(desc.beaconLabel || 'TUTORIAL', desc.beaconSub || '');
      } else {
        tb.setVisible(false);
      }
    }
    for (const { pad, beacon } of this._padBeacons || []) {
      const dup = !!tDesc && !!tb && tb.group.visible && Math.hypot(tDesc.x - pad.x, tDesc.z - pad.z) < 1.6;
      beacon.setVisible(!dup);
    }
    const gb = this.guideBeacon;
    if (gb) {
      const show = !!guide && !this.tutorial;
      if (show) {
        gb.setVisible(true);
        gb.setPosition(guide.x, guide.z);
        const kind = guide.kind === 'exit' ? 'exit' : guide.kind === 'mission' ? 'mission' : guide.kind === 'car' ? 'car' : guide.kind === 'parachute' ? 'parachute' : 'target';
        gb.setKind(kind, guide.color || '#4cecff');
        const main = kind === 'exit' ? 'EXTRACTION' : kind === 'mission' ? 'MISSION GATE' : 'OBJECTIVE';
        const sub = `${Math.round(guide.distance)}m`;
        const key = `${main}|${sub}|${kind}|${guide.color}`;
        if (this._guideBeaconKey !== key) {
          this._guideBeaconKey = key;
          gb.setText(main, sub);
        }
      } else {
        gb.setVisible(false);
      }
    }
  }

  _buildMinimapData() {
    const a = this.assassin;
    const arena = this.arena;
    const city = this.city;
    if (!a || !arena || !city) return null;
    const guards = [];
    for (const g of this.guards) {
      if (!g.alive) continue;
      const d = dist2D(a.x, a.z, g.x, g.z);
      if (d > 38) continue;
      const hot = g.state === 'ALERT' || g.state === 'CHASE';
      const detect = g.state === 'DETECT';
      const los = !arena.losBlocked(a.x, a.z, g.x, g.z);
      if (!los && !hot) continue;
      if (a.hidden && !hot && !detect && los && d > 7) continue;
      guards.push({
        x: g.x, z: g.z, facing: g.facing,
        state: hot ? 'hunt' : detect ? 'alert' : 'patrol',
      });
    }
    const guide = this._guide || this._computeGuide();
    return {
      bx: city.BX,
      bz: city.BZn,
      arena: { x0: -arena.width / 2, x1: arena.width / 2, z0: -arena.depth / 2, z1: arena.depth / 2 },
      player: { x: a.x, z: a.z, facing: a.facing },
      guards,
      targets: this.guards.filter((g) => g.alive && g.isTarget && !g.isReinforcement).map((g) => ({ x: g.x, z: g.z })),
      exit: { x: arena.exit.x, z: arena.exit.z, unlocked: !!this.exitUnlocked },
      gates: (arena.gates || []).map((g) => ({ x: g.x, z: g.z, dirX: g.dirX, dirZ: g.dirZ })),
      vehicles: (this.vehicles?.vehicles || []).map((v) => ({ x: v.x, z: v.z, occupied: !!v.occupied })),
      launchPads: (city.launchPads || []).map((p) => ({ x: p.x, z: p.z })),
      landmarks: (city.landmarks || []).map((l) => ({ x: l.x, z: l.z, kind: l.kind })),
      guide: guide ? { x: guide.x, z: guide.z, color: guide.color } : null,
    };
  }

  _promptInfo() {
    const a = this.assassin;
    let promptHtml = null;
    let promptKind = 'takedown';
    let touchInteract = 'INTERACT';
    let touchJump = 'JUMP';
    const finish = (html, kind, ti, tj) => {
      if (html && this.input?.isTouchDevice) {
        html = html
          .replace('<span class="key">SPACE</span> or <span class="key">CLICK</span>', '<span class="key">TAKEDOWN</span>')
          .replace('<span class="key">E</span>', `<span class="key">${ti}</span>`)
          .replace('<span class="key">F</span>', '<span class="key">EXIT</span>')
          .replace('<span class="key">J</span>', `<span class="key">${tj}</span>`)
          .replace('press E or J to jump', 'tap INTERACT or JUMP')
          .replace('W/S drive · A/D steer · Shift turbo', 'GAS / BRAKE pedals · ◀ ▶ steer · TURBO')
          .replace('steer with WASD to land', 'steer with the MOVE stick to land')
          .replace('press J now!', 'tap CHUTE now!');
      }
      return { promptHtml: html, promptKind: kind, touchInteract: ti, touchJump: tj };
    };
    if (!a || !a.alive) return { promptHtml, promptKind, touchInteract, touchJump };
    const activeVehicle = this.vehicles?.active || null;
    if (activeVehicle) {
      return finish(
        `<span class="key">F</span> <b>EXIT VEHICLE</b><span class="prompt-target">${activeVehicle.spec.name} · W/S drive · A/D steer · Shift turbo</span>`,
        'vehicle', 'EXIT', touchJump,
      );
    }
    if (!a.grounded) {
      const chute = a.parachuteOpen;
      return finish(
        chute
          ? `<span class="key">J</span> <b>Parachute open</b><span class="prompt-target">${a.y.toFixed(1)}m · steer with WASD to land</span>`
          : `<span class="key">J</span> <b>DEPLOY PARACHUTE</b><span class="prompt-target">${a.y.toFixed(1)}m · press J now!</span>`,
        'air', touchInteract, chute ? 'JUMP' : 'CHUTE',
      );
    }
    const target = a.canTakedown() ? this._findTakedownTarget() : null;
    if (target) {
      const aware = !target.isStealthVulnerable();
      const name = target.displayName || target.cfg.name;
      promptHtml = aware
        ? `<span class="key">SPACE</span> or <span class="key">CLICK</span> <b>Strike</b><span class="prompt-target">${name} · ${target.hp}/${target.maxHp} HP</span>`
        : `<span class="key">SPACE</span> or <span class="key">CLICK</span> <b>Takedown</b><span class="prompt-target">${name}</span>`;
      promptKind = aware ? 'strike' : 'takedown';
    }
    const it = this._getInteraction();
    if (it) {
      touchInteract = it.label || 'INTERACT';
      if (!promptHtml) {
        if (it.type === 'sky_launch') {
          promptHtml = `<span class="key">E</span> <b>SKY LAUNCH</b><span class="prompt-target">${it.pad.name} · press E or J to jump</span>`;
          promptKind = 'pad';
        } else if (it.type === 'safe') {
          promptHtml = `<span class="key">E</span> <b>ENTER SAFE HOUSE</b><span class="prompt-target">${it.landmark.name} · heal to full</span>`;
          promptKind = 'interact';
        } else if (it.type === 'garage') {
          promptHtml = `<span class="key">E</span> <b>ENTER GARAGE</b><span class="prompt-target">${it.landmark.name} · repair nearby vehicle</span>`;
          promptKind = 'interact';
        } else if (it.type === 'steal') {
          promptHtml = `<span class="key">E</span> <b>STEAL VEHICLE</b><span class="prompt-target">${it.vehicle.spec.name} · ${it.vehicle.spec.blurb || ''}</span>`;
          promptKind = 'vehicle';
        } else if (it.type === 'exit_area') {
          promptHtml = `<span class="key">E</span> <b>EXIT AREA</b><span class="prompt-target">Leave mission · explore Vice Streets</span>`;
          promptKind = 'exit';
        } else if (it.type === 'enter_mission') {
          promptHtml = `<span class="key">E</span> <b>ENTER MISSION</b><span class="prompt-target">Return to ${this.level.codename} · ${this.level.name}</span>`;
          promptKind = 'exit';
        }
      }
    }
    if (!promptHtml && !this.exitUnlocked && this.arena && this._playerInsideArena()) {
      const dExit = dist2D(a.x, a.z, this.arena.exit.x, this.arena.exit.z);
      if (dExit <= EXIT_RADIUS) {
        promptHtml = `${iconInline('lock')} ${this._exitLockedHint()}`;
        promptKind = 'hint';
      }
    }
    return finish(promptHtml, promptKind, touchInteract, touchJump);
  }

  _findTakedownTarget() {
    if (!this.assassin || !this.assassin.alive || !this.arena) return null;
    if (this.driving || !this.assassin.grounded) return null;
    const a = this.assassin;
    let best = null;
    let bestDist = Infinity;
    for (const g of this.guards) {
      if (!g.alive) continue;
      const d = dist2D(a.x, a.z, g.x, g.z);
      if (d > TAKEDOWN_RANGE || d >= bestDist) continue;
      if (this.arena.losBlocked(a.x, a.z, g.x, g.z)) continue;
      best = g;
      bestDist = d;
    }
    return best;
  }

  _onGuardDown(target, angle) {
    this.takedownHits++;
    this.takedowns++;
    if (this.tutorial) this.tutorial.takedownDone = true;
    this.effects.takedown({ x: target.x, z: target.z }, angle, this.assassin.cfg.palette.glow);
    this.audio.play('takedown');
    this.shake(0.24, 0.22);
    const suffix = target.boss ? ' — boss down' : target.isReinforcement ? ' — reinforcement down' : '';
    const name = target.displayName || target.cfg.name;
    this.ui.toast(`Eliminated ${name}${suffix}`, 'success', 'target');
    this._refreshExitState();
    if (this.state === 'playing') this.ui.updateHud(this._buildHudData());
  }

  attemptTakedown() {
    if (this.state !== 'playing' || !this.assassin || !this.assassin.alive) return;
    if (this.driving) return;
    const a = this.assassin;
    if (!a.grounded) {
      // While airborne, the attack input doubles as the parachute pull.
      this.handleJump();
      return;
    }
    if (!a.canTakedown()) return;
    this.takedownAttempts++;
    const target = this._findTakedownTarget();
    if (!target) {
      // Whiff feedback only — no elimination and no animation lock.
      const fx = a.x + Math.sin(a.facing) * 0.7;
      const fz = a.z + Math.cos(a.facing) * 0.7;
      this.effects.slash({ x: fx, z: fz }, a.facing, {
        color: a.cfg.palette.glow,
        duration: 0.2,
        radius: 0.8,
      });
      this.audio.play('takedown_miss');
      return;
    }
    const angle = Math.atan2(target.x - a.x, target.z - a.z);
    if (!a.startTakedownAction(angle)) return;

    // Unaware guards (patrol / detect / search / return) fall to a silent takedown.
    if (target.isStealthVulnerable()) {
      const res = target.stealthStrike(angle, a, { allowBossKill: !!this.level?.ghost });
      if (res?.killed) {
        this._onGuardDown(target, angle);
      } else if (res) {
        this.takedownHits++;
        this.audio.play('stagger');
        this.shake(0.26, 0.26);
        const guardName = target.displayName || target.cfg.name;
        this.ui.toast(`${guardName} shrugs off the takedown — keep striking to break their guard!`, 'warn', 'target');
        if (this.state === 'playing') this.ui.updateHud(this._buildHudData());
      }
      return;
    }

    // Aware guards (alert / chase / attacking) fight back: land a staggering strike instead.
    const res = target.receiveStrike(36, angle, { attacker: a });
    if (res?.killed) {
      this._onGuardDown(target, angle);
      return;
    }
    if (res) {
      this.takedownHits++;
      this.effects.slash({ x: target.x, z: target.z }, angle, {
        color: 0xffd36b,
        duration: 0.22,
        radius: 0.95,
      });
      this.audio.play('strike');
      this.shake(0.2, 0.22);
      if (this.elapsed - this._lastStrikeToast > 2.4) {
        this._lastStrikeToast = this.elapsed;
        const guardName = target.displayName || target.cfg.name;
        this.ui.toast(`Strike landed on ${guardName} (${res.hp}/${res.maxHp}) — staggered!`, 'warn', 'target');
      }
      if (this.state === 'playing') this.ui.updateHud(this._buildHudData());
    }
  }

  _objectiveInfo() {
    return this.level?.objective || { type: 'eliminate' };
  }

  _remainingGuards() {
    let n = 0;
    for (const g of this.guards) if (g.alive && !g.isReinforcement) n++;
    return n;
  }

  _remainingTargets() {
    let n = 0;
    for (const g of this.guards) if (g.alive && g.isTarget && !g.isReinforcement) n++;
    return n;
  }

  _isExitObjectiveMet() {
    const obj = this._objectiveInfo();
    if (obj.type === 'extract') return true;
    if (obj.type === 'collect') return this.objectiveCollected >= obj.required;
    if (obj.type === 'survive') return this.elapsed >= obj.duration;
    if (obj.type === 'targets') return this._remainingTargets() <= 0;
    return this._remainingGuards() <= 0;
  }

  _exitLockedLabel() {
    const obj = this._objectiveInfo();
    if (obj.type === 'targets') return `TARGETS ${this._remainingTargets()} LEFT`;
    if (obj.type === 'collect') {
      return `INTEL ${Math.min(this.objectiveCollected, obj.required)}/${obj.required}`;
    }
    if (obj.type === 'survive') {
      return `HOLD ${formatTime(Math.max(0, obj.duration - this.elapsed))}`;
    }
    return `ELIMINATE ${this._remainingGuards()} MORE`;
  }

  _exitLockedHint() {
    const obj = this._objectiveInfo();
    const remaining = this._remainingGuards();
    if (obj.type === 'targets') {
      const left = this._remainingTargets();
      return `Extraction locked — ${left} target${left === 1 ? '' : 's'} still active`;
    }
    if (obj.type === 'collect') {
      const left = Math.max(0, obj.required - this.objectiveCollected);
      return `Extraction locked — recover ${left} more intel cache${left === 1 ? '' : 's'}`;
    }
    if (obj.type === 'survive') {
      const left = Math.max(0, Math.ceil(obj.duration - this.elapsed));
      return `Extraction locked — hold out ${left}s longer`;
    }
    return `Extraction locked — ${remaining} operative${remaining === 1 ? '' : 's'} still on watch`;
  }

  _objectiveText() {
    const obj = this._objectiveInfo();
    let text;
    if (obj.type === 'extract') {
      text = 'Reach the extraction point';
    } else if (obj.type === 'collect') {
      const left = Math.max(0, obj.required - this.objectiveCollected);
      text = left > 0 ? `Recover ${left} intel cache${left === 1 ? '' : 's'}` : 'Reach the extraction point';
    } else if (obj.type === 'survive') {
      const left = Math.max(0, Math.ceil(obj.duration - this.elapsed));
      text = left > 0 ? `Survive ${formatTime(left)}` : 'Reach the extraction point';
    } else if (obj.type === 'targets') {
      const left = this._remainingTargets();
      if (left > 0) {
        text = obj.boss
          ? `Eliminate ${left} high-value target${left === 1 ? '' : 's'}`
          : `Eliminate ${left} marked target${left === 1 ? '' : 's'}`;
      } else {
        text = 'Reach the extraction point';
      }
    } else {
      const remaining = this._remainingGuards();
      text = remaining > 0 ? `Eliminate ${remaining} operative${remaining === 1 ? '' : 's'}` : 'Reach the extraction point';
    }
    if (this.level?.timeLimit) {
      const left = Math.max(0, this.level.timeLimit - this.elapsed);
      text += ` · ${formatTime(left)} left`;
    }
    if (this.level?.maxAlerts === 0 && this.alerts === 0) text += ' · No alarms';
    return text;
  }

  _initExitState() {
    const met = this._isExitObjectiveMet();
    this.exitUnlocked = met;
    this.exitUnlockedAnnounced = met;
    this._exitVisualKey = null;
    this._refreshExitState(false);
  }

  _refreshExitState(announce = true) {
    if (!this.arena || !this.level) return 0;
    const remaining = this._remainingGuards();
    const met = this._isExitObjectiveMet();
    if (met) {
      const was = this.exitUnlocked;
      this.exitUnlocked = true;
      const key = '1|EXTRACTION OPEN';
      if (this._exitVisualKey !== key) {
        this._exitVisualKey = key;
        this.arena.setExitState(true, 0);
      }
      if (!was && !this.exitUnlockedAnnounced) {
        this.exitUnlockedAnnounced = true;
        if (announce) {
          this.audio.play('exit_unlock');
          if (this.effects && this.arena) {
            this.effects.ring({ x: this.arena.exit.x, z: this.arena.exit.z }, {
              color: this.arena.theme.exitOpen,
              maxRadius: 3.4,
              duration: 0.7,
              y: 0.2,
            });
          }
          const messages = {
            eliminate: 'All operatives down — extraction open!',
            targets: 'All targets eliminated — extraction open!',
            collect: 'Intel secured — extraction open!',
            survive: 'Extraction window open!',
          };
          this.ui.toast(messages[this._objectiveInfo().type] || 'Extraction open!', 'success', 'target');
        }
      }
    } else {
      this.exitUnlocked = false;
      this.exitUnlockedAnnounced = false;
      const label = this._exitLockedLabel();
      const key = `0|${label}`;
      if (this._exitVisualKey !== key) {
        this._exitVisualKey = key;
        this.arena.setExitState(false, remaining, label);
      }
    }
    return remaining;
  }

  useAbility() {
    if (this.state !== 'playing' || !this.assassin || !this.assassin.alive) return;
    if (this.assassin.abilityCooldown > 0 || this.assassin.dashTimer > 0) {
      this.audio.play('deny');
      return;
    }
    const ok = this.assassin.tryUseAbility();
    if (ok) {
      this.abilityUses++;
      const name = this.assassin.abilityName;
      const short = { dash: 'Phantom Dash', veil: 'Shadow Veil', gale: 'Gale Step' };
      this.ui.toast(short[this.assassin.abilityId] || name, 'info', this.assassin.abilityInfo.icon);
    }
  }

  _checkPickups() {
    const a = this.assassin;
    if (!a || !a.alive || !this.arena) return;
    for (const p of this.arena.pickups) {
      if (p.collected) continue;
      if (dist2D(a.x, a.z, p.x, p.z) > PICKUP_RADIUS) continue;
      p.collected = true;
      if (p.object) p.object.visible = false;
      if (p.kind === 'intel') {
        this.objectiveCollected++;
        const obj = this._objectiveInfo();
        this.effects.pickup({ x: p.x, z: p.z }, 'gem');
        this.audio.play('gem');
        this.ui.toast(
          `Intel secured ${Math.min(this.objectiveCollected, obj.required || this.objectiveCollected)}/${obj.required || '?'}`,
          'info',
          'target',
        );
        this._refreshExitState();
        continue;
      }
      const kind = p.kind === 'gem' ? 'gems' : 'coins';
      this.rewards[kind] += p.value;
      this.effects.pickup({ x: p.x, z: p.z }, p.kind);
      this.audio.play(p.kind === 'coin' ? 'coin' : 'gem');
      this.ui.toast(
        `+${p.value} ${p.kind === 'coin' ? 'Gold Coin' : 'Vice Gem'}`,
        p.kind,
        p.kind,
      );
    }
  }

  _checkExit() {
    const a = this.assassin;
    if (!a || !a.alive || !this.arena) return;
    const d = dist2D(a.x, a.z, this.arena.exit.x, this.arena.exit.z);
    if (d > EXIT_RADIUS) return;
    if (this.exitUnlocked) {
      this.completeLevel();
      return;
    }
    if (this.elapsed - this._lastExitHint > 2.4) {
      this._lastExitHint = this.elapsed;
      this.audio.play('exit_locked');
      this.ui.toast(this._exitLockedHint(), 'warn', 'lock');
    }
  }

  _computeRating(level, timeS, alerts) {
    const par = level?.parTime || 120;
    let score = 100;
    score -= alerts * 8;
    score -= Math.min(42, Math.max(0, timeS - par) * 0.55);
    if (alerts === 0 && timeS <= par) score = Math.max(score, 92);
    if (score >= 88) return 'S';
    if (score >= 68) return 'A';
    return 'B';
  }

  _nearestAliveGuardName() {
    if (!this.assassin) return 'The Watch';
    let best = null;
    let bestD = Infinity;
    for (const g of this.guards) {
      if (!g.alive) continue;
      const d = dist2D(this.assassin.x, this.assassin.z, g.x, g.z);
      if (d < bestD) {
        bestD = d;
        best = g;
      }
    }
    return best ? best.displayName || best.cfg.name : 'The Watch';
  }

  async completeLevel() {
    if (this.state !== 'playing' || this._runResolved) return;
    this._runResolved = true;
    this.state = 'victory';
    const seq = this._runSeq;
    this.input.clear();
    const level = this.level;
    const totalGuards = this.guards.filter((g) => !g.isReinforcement).length;
    const killsNeeded = totalGuards;
    const timeS = Math.round(this.elapsed * 100) / 100;
    const rating = this._computeRating(level, timeS, this.alerts);
    const rewards = { coins: this.rewards.coins, gems: this.rewards.gems };
    const unlockedBefore = new Set(this.profile.unlocked_levels || [1]);
    this.audio.play('victory');
    if (this.effects && this.arena) {
      this.effects.ring({ x: this.arena.exit.x, z: this.arena.exit.z }, {
        color: this.arena.theme.exitOpen,
        maxRadius: 4.2,
        duration: 0.8,
        y: 0.2,
      });
    }
    this.ui.showHud(false);

    let profile = this.profile;
    let offline = false;
    const payload = {
      level_id: level.id,
      character_id: this.characterId,
      completed: true,
      time_s: timeS,
      takedowns: this.takedowns,
      coins_collected: rewards.coins,
      gems_collected: rewards.gems,
      alerts: this.alerts,
      rating,
      survival_s: timeS,
      guard_encounters: this.guardEncounters,
      takedown_attempts: this.takedownAttempts,
      takedown_hits: this.takedownHits,
      ability_uses: this.abilityUses,
      damage_taken: this.damageTaken,
      deaths: this.deaths,
      objective_type: this.runObjectiveType,
      mission_timed: this.runMissionTimed,
      applied_difficulty: this.runDifficultyMode,
      difficulty_multiplier: this.runDifficultyMultiplier,
      adaptive_applied: this.runAdaptiveApplied,
      failure_cause: '',
      is_tutorial: !!this._tutorialActive,
      client_version: PRODUCT_VERSION,
    };
    try {
      const res = await this.persistence.submitRun(payload);
      profile = res.profile;
      offline = !!res.offline;
      if (res.adaptive) {
        this.adaptive = res.adaptive;
        this.adaptiveView = adaptiveView(res.adaptive);
        this.ui.setAdaptiveRecommendation?.(this.adaptiveView);
      }
    } catch (err) {
      try {
        profile = this.persistence._applyRunLocal(payload);
      } catch {
        /* keep previous profile */
      }
      this.ui.toast(err?.message || 'Could not save mission result', 'error', 'lock');
    }
    if (seq !== this._runSeq) {
      // Player already restarted or left while the run was saving.
      this.persistence.profile = profile;
      this.persistence.saveLocal();
      return;
    }
    this._applyProfile(profile, { skipSettingsRender: true });
    const levelState = profile.levels?.[String(level.id)];
    const nextLevel = getLevelConfig(level.id + 1);
    const nextUnlocked = !!(nextLevel && (profile.unlocked_levels || []).includes(nextLevel.id));
    const newlyUnlocked = nextUnlocked && !unlockedBefore.has(nextLevel.id);
    this._nextLevelId = nextUnlocked ? nextLevel.id : null;
    if (nextUnlocked) this.selectedLevelId = nextLevel.id;
    const cfg = CHARACTERS_BY_ID[this.characterId] || CHARACTERS[0];
    this.ui.showVictory({
      levelId: level.id,
      levelName: level.name,
      codename: level.codename,
      time: timeS,
      bestTime: levelState?.best_time_s ?? timeS,
      takedowns: this.takedowns,
      totalGuards,
      killsNeeded,
      coins: rewards.coins,
      gems: rewards.gems,
      alerts: this.alerts,
      rating,
      character: cfg.name,
      ability: cfg.ability.name,
      nextLevelId: nextUnlocked ? nextLevel.id : null,
      nextLevelName: nextLevel?.name || '',
      unlockedNextName: newlyUnlocked ? `${nextLevel.codename} · ${nextLevel.name}` : null,
    });
    if (offline) {
      this.ui.toast('Backend offline — progress saved locally in this browser', 'warn', 'shield');
    }
  }

  async gameOver(reasonOverride = null, opts = {}) {
    if (this.state !== 'playing' || this._runResolved) return;
    this._runResolved = true;
    this.state = 'gameover';
    this.deaths = opts.death ? 1 : 0;
    this.failureCause = opts.cause || (opts.death ? 'death' : 'other');
    const seq = this._runSeq;
    this.input.clear();
    const level = this.level;
    const totalGuards = this.guards.filter((g) => !g.isReinforcement).length;
    const killer = reasonOverride ? 'Contract rule' : this._nearestAliveGuardName();
    const timeS = Math.round(this.elapsed * 100) / 100;
    this.audio.play('gameover');
    this.ui.showHud(false);
    const payload = {
      level_id: level.id,
      character_id: this.characterId,
      completed: false,
      time_s: timeS,
      takedowns: this.takedowns,
      coins_collected: 0,
      gems_collected: 0,
      alerts: this.alerts,
      rating: 'B',
      survival_s: timeS,
      guard_encounters: this.guardEncounters,
      takedown_attempts: this.takedownAttempts,
      takedown_hits: this.takedownHits,
      ability_uses: this.abilityUses,
      damage_taken: this.damageTaken,
      deaths: this.deaths,
      objective_type: this.runObjectiveType,
      mission_timed: this.runMissionTimed,
      applied_difficulty: this.runDifficultyMode,
      difficulty_multiplier: this.runDifficultyMultiplier,
      adaptive_applied: this.runAdaptiveApplied,
      failure_cause: this.failureCause,
      is_tutorial: !!this._tutorialActive,
      client_version: PRODUCT_VERSION,
    };
    try {
      const res = await this.persistence.submitRun(payload);
      if (res?.profile) {
        this.persistence.profile = res.profile;
        this.persistence.saveLocal();
      }
      if (res?.adaptive) {
        this.adaptive = res.adaptive;
        this.adaptiveView = adaptiveView(res.adaptive);
      }
    } catch {
      /* failed runs are never rewarded; ignore logging errors */
    }
    if (seq !== this._runSeq) return;
    this.ui.showGameOver({
      reason:
        reasonOverride ||
        `Caught by the ${killer}. Break line of sight, use shadow cover and keep out of telegraphed strikes.`,
      killer,
      killerLabel: reasonOverride ? 'Failure cause' : 'Last hit by',
      takedowns: this.takedowns,
      totalGuards,
      time: timeS,
    });
  }

  _buildHudData() {
    const a = this.assassin;
    const level = this.level;
    const guards = this.guards;
    const missionGuards = guards.filter((g) => !g.isReinforcement);
    const remaining = missionGuards.filter((g) => g.alive).length;
    const total = missionGuards.length;
    const activeVehicle = this.vehicles?.active || null;

    let anyHunt = false;
    let anyDetect = false;
    let anySearch = false;
    let maxAwareness = 0;
    for (const g of guards) {
      if (!g.alive) continue;
      if (g.state === 'ALERT' || g.state === 'CHASE') anyHunt = true;
      else if (g.state === 'DETECT') anyDetect = true;
      else if (g.state === 'SEARCH') anySearch = true;
      if (g.awareness > maxAwareness) maxAwareness = g.awareness;
    }
    let alertState = 'undetected';
    let detectLabel = 'UNDETECTED';
    if (anyHunt) {
      alertState = 'hunted';
      detectLabel = 'HUNTED';
    } else if (anyDetect) {
      alertState = 'suspicious';
      detectLabel = 'SUSPICIOUS';
    } else if (anySearch) {
      alertState = 'suspicious';
      detectLabel = 'SEARCHING';
    } else if (activeVehicle) {
      alertState = 'hidden';
      detectLabel = 'CRUISING';
    } else if (a?.hidden) {
      alertState = 'hidden';
      detectLabel = 'HIDDEN';
    }

    const { promptHtml, promptKind, touchInteract, touchJump } = this._promptInfo();
    const tutInfo = this._tutorialInfo();
    const guide = this._guide || this._computeGuide();
    const tutorialObjective = tutInfo
      ? `Tutorial · Step ${tutInfo.step}/${tutInfo.total} — ${tutInfo.title}`
      : null;

    return {
      levelId: level.id,
      levelName: tutorialObjective ? 'VICE STREETS CRASH COURSE' : level.name,
      codename: tutorialObjective ? 'TUTORIAL' : level.codename,
      objective: tutorialObjective || this._objectiveText(),
      guardsTotal: total,
      guardsRemaining: remaining,
      guardTargets: missionGuards.map((g) => !!g.isTarget),
      guardStates: missionGuards.map((g) =>
        !g.alive ? 'dead' : g.state === 'ALERT' || g.state === 'CHASE' || g.state === 'DETECT' ? 'alerted' : 'alive',
      ),
      coins: this.rewards.coins,
      gems: this.rewards.gems,
      timer: this.elapsed,
      hp: a ? a.hp : 0,
      maxHp: a ? a.maxHp : 100,
      alertState,
      detectLabel,
      detectState: alertState,
      awarenessRounded: Math.round(maxAwareness * 40) / 40,
      ability: a
        ? a.abilityInfo
        : { id: 'dash', name: 'Ability', icon: 'dash', cooldown: 0, cooldownMax: 1, active: false, ready: true },
      promptHtml,
      promptKind,
      isHidden: !!a?.hidden && !activeVehicle,
      vehicle: activeVehicle
        ? {
            driving: true,
            name: activeVehicle.spec.name,
            speed: Math.round(Math.abs(activeVehicle.speed) * 3.6),
            health: activeVehicle.health ?? activeVehicle.maxHealth ?? 100,
            maxHealth: activeVehicle.maxHealth ?? 100,
            boosting: !!activeVehicle.boosting,
          }
        : null,
      altitude: a ? a.y : 0,
      airborne: !!(a && !a.grounded),
      parachute: !!a?.parachuteOpen,
      touchInteract,
      touchJump,
      tutorial: tutInfo,
      guide: guide ? { ...guide } : null,
      minimap: this._buildMinimapData(),
    };
  }

  _updatePlaying(dt, now) {
    if (!this.assassin || !this.arena) return;
    this.elapsed += dt;
    if (!this.tutorial && this.level?.timeLimit && this.elapsed > this.level.timeLimit) {
      this.gameOver('Extraction window closed - time limit exceeded.', { cause: 'time' });
      return;
    }
    this._refreshExitState();
    this.arena.update(dt, now);
    this.city?.update(dt, now);
    const move = this.input.getMoveVector();
    move.running = this.input.isRunning();
    const drive = this.input.getDriveInput?.() || { throttle: 0, steer: 0, turbo: false };
    const a = this.assassin;
    const activeVehicle = this.vehicles?.active || null;

    if (activeVehicle) {
      // Drive: the assassin hitches a ride inside the vehicle (root hidden).
      const throttle = clamp(-move.z + drive.throttle, -1, 1);
      const steer = clamp(move.x + drive.steer, -1, 1);
      const turbo = this.input.isTurbo() || !!drive.turbo;
      a.update(dt, now, { x: 0, z: 0, magnitude: 0, running: false }, false);
      this.audio.startEngine?.();
      this.vehicles.update(dt, now, throttle, steer, turbo);
      const spec = activeVehicle.spec;
      this.audio.updateEngine?.(
        clamp(Math.abs(activeVehicle.speed) / Math.max(1, spec?.maxSpeed || 20), 0, 1),
        !!activeVehicle.boosting,
      );
      a.x = activeVehicle.x;
      a.z = activeVehicle.z;
      a.facing = activeVehicle.heading;
      a.targetFacing = activeVehicle.heading;
      a.isMoving = Math.abs(activeVehicle.speed) > 0.4;
      a.isRunning = Math.abs(activeVehicle.speed) > 5;
      a.speedNorm = clamp(Math.abs(activeVehicle.speed) / 14, 0, 1);
    } else {
      this.driving = false;
      this.audio.stopEngine?.();
      a.update(dt, now, move, true);
      if (this.state !== 'playing') return;
      if (this.vehicles) {
        this.vehicles.pushPlayerOut(a, a.radius);
        this.vehicles.update(dt, now, 0, 0, false);
        a.syncRoot();
      }
    }

    for (const g of this.guards) {
      g.update(dt, now, a);
      if (this.state !== 'playing') return;
    }
    if (this.tutorial) {
      this._updateTutorial(dt);
      if (this.state !== 'playing') return;
    }
    this._checkPickups();
    if (this.state !== 'playing') return;
    if (!this.tutorial) {
      this._checkExit();
      if (this.state !== 'playing') return;
    }
    this._updateBeacons(dt, now);
    this.effects.update(dt);
    this.ui.updateHud(this._buildHudData());
  }

  // ---------------------------------------------------------------- camera

  _snapMenuCamera() {
    this.camPos.copy(MENU_CAM_POS);
    this.camLook.copy(MENU_CAM_LOOK);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  _gameplayCameraOffset() {
    const aspect = this.camera.aspect || 1.6;
    const zoom = clamp(1.65 / aspect, 1, 1.95);
    return { x: 0, y: 18.6 * zoom, z: 11.6 * zoom };
  }

  _cameraZoomMul(focus) {
    if (focus.driving) return 1.1;
    if (focus.airborne) return 1 + Math.min(0.32, (this.assassin?.y || 0) * 0.022);
    return 1;
  }

  _cameraFocus() {
    const a = this.assassin;
    const v = this.vehicles?.active || null;
    if (v) {
      const f = v.forward();
      const lead = Math.min(6.5, Math.abs(v.speed) * 0.3);
      return {
        x: v.x,
        z: v.z,
        lookX: v.x + f.x * lead,
        lookZ: v.z + f.z * lead,
        lookY: 0.85,
        camYBonus: 0,
        driving: true,
        airborne: false,
      };
    }
    const airborne = !a.grounded;
    const alt = airborne ? a.y || 0 : 0;
    return {
      x: a.x,
      z: a.z,
      lookX: a.x,
      lookZ: a.z,
      lookY: airborne ? 0.55 + alt * 0.75 : 0.55,
      camYBonus: alt * 0.8,
      driving: false,
      airborne,
    };
  }

  _snapGameplayCamera() {
    if (!this.assassin) return;
    const focus = this._cameraFocus();
    const off = this._gameplayCameraOffset();
    const zoomMul = this._cameraZoomMul(focus);
    this.camPos.set(focus.x + off.x, off.y * zoomMul + (focus.camYBonus || 0), focus.z + off.z);
    this.camLook.set(focus.lookX, focus.lookY, focus.lookZ);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  _updateCamera(dt, rawDt) {
    let desiredX;
    let desiredY;
    let desiredZ;
    let lookX;
    let lookY = 0.5;
    let lookZ;
    if (this.state === 'menu' || !this.assassin) {
      desiredX = MENU_CAM_POS.x;
      desiredY = MENU_CAM_POS.y;
      desiredZ = MENU_CAM_POS.z;
      lookX = MENU_CAM_LOOK.x;
      lookY = MENU_CAM_LOOK.y;
      lookZ = MENU_CAM_LOOK.z;
    } else {
      const focus = this._cameraFocus();
      const off = this._gameplayCameraOffset();
      const zoomMul = this._cameraZoomMul(focus);
      desiredX = focus.x + off.x;
      desiredY = off.y * zoomMul + (focus.camYBonus || 0);
      desiredZ = focus.z + off.z;
      lookX = focus.lookX;
      lookY = focus.lookY;
      lookZ = focus.lookZ;
    }
    const posLambda = this.state === 'menu' ? 4.5 : 7.5;
    this.camPos.x = damp(this.camPos.x, desiredX, posLambda, dt);
    this.camPos.y = damp(this.camPos.y, desiredY, posLambda, dt);
    this.camPos.z = damp(this.camPos.z, desiredZ, posLambda, dt);
    const lookLambda = this.state === 'menu' ? 5 : 9.5;
    this.camLook.x = damp(this.camLook.x, lookX, lookLambda, dt);
    this.camLook.y = damp(this.camLook.y, lookY, lookLambda, dt);
    this.camLook.z = damp(this.camLook.z, lookZ, lookLambda, dt);

    let sx = 0;
    let sy = 0;
    let sz = 0;
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - rawDt);
      if (this.profile?.settings?.screenShake !== false) {
        const k = this.shakeDuration > 0 ? this.shakeTime / this.shakeDuration : 0;
        const amp = this.shakeAmp * k * k;
        sx = (Math.random() * 2 - 1) * amp;
        sy = (Math.random() * 2 - 1) * amp * 0.6;
        sz = (Math.random() * 2 - 1) * amp * 0.5;
      }
    }
    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z + sz);
    this.camera.lookAt(this.camLook.x + sx * 0.4, this.camLook.y + sy * 0.4, this.camLook.z + sz * 0.4);
  }

  shake(duration = 0.3, amp = 0.25) {
    if (this.profile?.settings?.screenShake === false) return;
    this.shakeTime = Math.max(this.shakeTime, duration);
    this.shakeDuration = Math.max(duration, 0.001);
    this.shakeAmp = Math.max(this.shakeAmp, amp);
  }

  // ---------------------------------------------------------------- loop

  _loop() {
    this._raf = requestAnimationFrame(this._loop);
    const nowMs = performance.now();
    let rawDt = (nowMs - this._lastFrame) / 1000;
    this._lastFrame = nowMs;
    if (!Number.isFinite(rawDt) || rawDt < 0) rawDt = 0;
    const dt = Math.min(rawDt, 0.05);
    const now = nowMs / 1000;

    if (this.state === 'menu') {
      this._updateShowcase(dt, now);
    } else if (this.state === 'playing') {
      this._updatePlaying(dt, now);
    } else if (this.state === 'victory' || this.state === 'gameover') {
      if (this.effects) this.effects.update(dt);
    }

    this._updateCamera(dt, Math.min(rawDt, 0.1));
    this.renderer.render(this.scene, this.camera);
  }

  // ---------------------------------------------------------------- debug/QA

  debugTeleport(x, z) {
    if (!this.assassin || !this.arena) return;
    if (this.vehicles?.active) {
      this.vehicles.exit(this.vehicles.active, this.assassin);
      this.driving = false;
    }
    const pos = { x, z };
    this.arena.resolveCircle(pos, this.assassin.radius);
    this.assassin.x = pos.x;
    this.assassin.z = pos.z;
    this.assassin.root.position.set(pos.x, this.assassin.y || 0, pos.z);
    this._snapGameplayCamera();
  }

  debugTeleportTile(c, r) {
    if (!this.arena) return;
    const w = this.arena.tileToWorld(c, r);
    this.debugTeleport(w.x, w.z);
    return w;
  }

  debugSnapshot() {
    const a = this.assassin;
    return {
      state: this.state,
      levelId: this.levelId,
      elapsed: this.elapsed,
      alerts: this.alerts,
      takedowns: this.takedowns,
      rewards: { ...this.rewards },
      objective: this.level ? { ...this.level.objective } : null,
      objectiveCollected: this.objectiveCollected,
      timeLimit: this.level?.timeLimit ?? null,
      maxAlerts: this.level?.maxAlerts ?? null,
      exitUnlocked: this.exitUnlocked,
      player: a
        ? {
            x: a.x,
            z: a.z,
            facing: a.facing,
            hp: a.hp,
            maxHp: a.maxHp,
            alive: a.alive,
            hidden: a.hidden,
            characterId: a.characterId,
            abilityId: a.abilityId,
            abilityCooldown: a.abilityCooldown,
            isMoving: a.isMoving,
            isRunning: a.isRunning,
            actionT: a.actionT,
            altitude: a.y || 0,
            grounded: !!a.grounded,
            parachuteOpen: !!a.parachuteOpen,
          }
        : null,
      driving: !!this.vehicles?.active,
      vehicle: this.vehicles?.active
        ? {
            type: this.vehicles.active.typeId,
            name: this.vehicles.active.spec.name,
            x: this.vehicles.active.x,
            z: this.vehicles.active.z,
            heading: this.vehicles.active.heading,
            speed: this.vehicles.active.speed,
            health: this.vehicles.active.health,
            maxHealth: this.vehicles.active.maxHealth,
            boosting: !!this.vehicles.active.boosting,
          }
        : null,
      vehicleCount: this.vehicles?.vehicles.length || 0,
      vehicles: (this.vehicles?.vehicles || []).map((v) => ({
        type: v.typeId,
        name: v.spec.name,
        x: v.x,
        z: v.z,
        health: v.health,
        occupied: !!v.occupied,
      })),
      tutorial: this.tutorial ? { ...this.tutorial } : null,
      tutorialInfo: this._tutorialInfo(),
      guide: this._guide ? { ...this._guide } : null,
      prompt: this._promptInfo(),
      interaction: (() => {
        const it = this._getInteraction();
        if (!it) return null;
        return { type: it.type, label: it.label || null, name: it.vehicle?.spec?.name || it.landmark?.name || it.pad?.name || null };
      })(),
      touchLabels: {
        interact: this.ui?.cache?.touchInteractLabel || null,
        jump: this.ui?.cache?.touchJumpLabel || null,
      },
      beacons: this.beacons.map((b) => ({
        kind: b.kind,
        color: b.color,
        x: b.group.position.x,
        z: b.group.position.z,
        visible: b.group.visible,
      })),
      tutorialBeaconVisible: !!this.tutorialBeacon?.group.visible,
      guideBeaconVisible: !!this.guideBeacon?.group.visible,
      city: this.city
        ? {
            mood: this.city.mood,
            launchPads: this.city.launchPads,
            safeHouse: this.city.safeHouse,
            garage: this.city.garage,
            colliders: this.arena ? this.arena.colliders.length : 0,
            bounds: { x: this.city.BX, z: this.city.BZn },
          }
        : null,
      tier: this._tier,
      reinforcementsSpawned: this._reinforcementsSpawned,
      theme: this._theme,
      guards: this.guards.map((g) => ({
        index: g.index,
        type: g.typeId,
        name: g.cfg.name,
        displayName: g.displayName || g.cfg.name,
        state: g.state,
        x: g.x,
        z: g.z,
        alive: g.alive,
        target: !!g.isTarget,
        awareness: g.awareness,
        facing: g.facing,
        attacking: g.attacking,
        hp: g.hp,
        maxHp: g.maxHp,
        boss: !!g.boss,
        enraged: !!g.enraged,
        reinforcement: !!g.isReinforcement,
        tier: g.tier,
        staggered: g.staggerT > 0,
        showEnemyMarkers: g.showEnemyMarkers,
        showCone: g.showCone,
        losToPlayer: g._losToPlayer,
        rootVisible: !!g.root?.visible,
        rootChildren: g.root?.children?.length || 0,
        rootPos: g.root ? [g.root.position.x, g.root.position.y, g.root.position.z] : null,
        rootScale: g.root ? [g.root.scale.x, g.root.scale.y, g.root.scale.z] : null,
      })),
      pickups: this.arena
        ? this.arena.pickups.map((p) => ({ kind: p.kind, x: p.x, z: p.z, collected: p.collected, value: p.value }))
        : [],
      exit: this.arena ? { ...this.arena.exit } : null,
      start: this.arena ? { ...this.arena.start } : null,
      profile: this.profile
        ? {
            player_key: this.profile.player_key,
            coins: this.profile.coins,
            gems: this.profile.gems,
            selected_character: this.profile.selected_character,
            unlocked_characters: [...(this.profile.unlocked_characters || [])],
            unlocked_levels: [...(this.profile.unlocked_levels || [])],
            levels: JSON.parse(JSON.stringify(this.profile.levels || {})),
            settings: { ...this.profile.settings },
          }
        : null,
      online: this.persistence.online,
      camera: {
        x: this.camera.position.x,
        y: this.camera.position.y,
        z: this.camera.position.z,
        aspect: this.camera.aspect,
      },
    };
  }

  dispose() {
    cancelAnimationFrame(this._raf);
    clearTimeout(this._tutorialAutoTimer);
    clearTimeout(this._settingsSaveTimer);
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('orientationchange', this._onResize);
    window.removeEventListener('pointerdown', this._unlockAudio);
    window.removeEventListener('keydown', this._unlockAudio);
    this._clearLevel();
    this._clearShowcase();
    this.input?.dispose();
    this.audio?.dispose();
    this.renderer?.dispose();
  }
}

function iconInline(name) {
  const paths = {
    lock: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  };
  return paths[name] || '';
}

export { GAME };
