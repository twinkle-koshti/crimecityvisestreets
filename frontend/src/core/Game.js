import * as THREE from 'three';
import { CONFIG, IS_TOUCH, API_BASE } from '../config.js';
import { Arena } from './Arena.js';
import { HeroModel } from './HeroModel.js';
import { Enemy } from './Enemy.js';
import { Boss } from './Boss.js';
import { Companion } from './Companion.js';
import { Director } from './Director.js';
import { MissionManager } from './Missions.js';
import { Effects } from './Effects.js';
import { CameraRig } from './CameraRig.js';
import { Controls } from './Controls.js';
import { Network } from '../net/Network.js';
import { UI } from '../ui/UI.js';
import { Progression, levelProgress } from './Progression.js';
import {
  MAX_STORY_LEVEL,
  CORE_TYPES,
  CORE_FOR_VARIANT,
  CLUE_ERAS,
  UPGRADES,
  craftableRecipes,
  spendCores,
  storyLevelConfig,
  upgradeById,
} from './Campaign.js';
import { clamp, damp, dampAngle, dist2D } from './mathUtils.js';

const PLAYER_KEY_STORAGE = 'arena.playerKey.v1';

// Master game controller: owns the scene, all actors, match flow and networking.
export class Game {
  constructor(mount) {
    this.state = 'menu'; // menu | briefing | playing | decision | paused | gameover
    this.clock = new THREE.Clock();
    this.elapsed = 0;
    this.menuTime = 0;
    this.lookHoldTimer = 0;
    // Debug handle used by the local test harness and browser console.
    window.__arena = this;

    // --- Renderer ---
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, IS_TOUCH ? 1.5 : 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mount.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a0d16);
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 300);

    // --- World systems ---
    this.arena = new Arena(this.scene, { lowQuality: IS_TOUCH });
    this.effects = new Effects(this.scene);
    this.cameraRig = new CameraRig(this.camera);
    this.settings = { lookSensitivity: 1, screenShake: true, autoFollowCamera: true };
    this.progression = new Progression();
    this.ui = new UI();

    // --- Player state ---
    this.hero = null;
    this.player = {
      pos: new THREE.Vector3(0, 0, 0),
      vel: new THREE.Vector3(),
      yaw: 0,
      hp: CONFIG.player.maxHp,
      maxHp: CONFIG.player.maxHp,
      alive: true,
      grounded: true,
      invuln: 0,
      respawnTimer: 0,
      cooldowns: { melee: 0, projectile: 0, special: 0 },
      anim: 'idle',
      actionAnim: 0,
      actionKind: '',
    };
    this.playerName = 'Hero';
    this.selectedHeroIndex = 0;

    // --- Match state ---
    this.mode = 'story';
    this.modeCfg = CONFIG.modes.story;
    this.companionEnabled = true;
    this.score = 0;
    this.kills = 0;
    this.matchTimeLeft = 0;
    this.matchDuration = 0;
    this.matchElapsed = 0;
    this.spawnTimer = 0;
    this.wave = 1;
    this.waveTimer = 0;
    this.missions = null;
    this.director = new Director(false);
    this.boss = null;
    this.bossDefeated = false;

    // --- Story campaign state ---
    this.storyLevel = 1;
    this.upgrades = new Set(this.progression.upgrades);
    this.resource = null;
    this.cores = { ember: 0, arc: 0, void: 0 };
    this.fusionsDone = 0;
    this.clueState = null;
    this._cluesDone = false;
    this._pendingDecision = null;
    this._beaconBonus = 0;
    this._extraNextSpawns = 0;
    this._beaconMinRatio = 1;
    this._theoryAttempts = 0;
    this._optionalCache = '';
    this._lastPendingLevel = 1;
    this._runContext = null;

    // --- Enemies (fixed pool, never more than poolSize) ---
    this.enemies = [];
    for (let i = 0; i < CONFIG.enemy.poolSize; i++) {
      this.enemies.push(new Enemy(this.scene, i));
    }

    // --- Companion + beacon ---
    this.companion = new Companion(this.scene);
    this._companionTargets = [];
    this._buildBeacon();
    this._buildCorePickups();
    this._buildClueMarkers();

    // --- Run statistics (feeds missions, director, achievements) ---
    this.runStats = this._emptyRunStats();
    this._dirKills = 0;
    this._dirDamage = 0;
    this._lastNewAchievements = [];

    // --- Multiplayer ---
    this.remote = new Map(); // id -> { model, target, yaw, hp, name, lastAnim }
    this.connStatus = 'offline';
    this._spawnPoint = [0, 0, 0];
    this._roomMatchActive = false;
    this._gameoverSeq = 0;

    this.net = new Network({
      onStatus: (status) => {
        const prev = this.connStatus;
        this.connStatus = status;
        if (prev === 'online' && status === 'offline' && this.state === 'playing') {
          this.ui.toast('Connection lost - reconnecting...');
        }
      },
      onWelcome: (msg) => this.handleWelcome(msg),
      onJoin: (msg) => this.addRemote(msg.id, msg),
      onLeave: (msg) => this.removeRemote(msg.id),
      onState: (msg) => this.handleRemoteState(msg),
      onName: (msg) => {
        const r = this.remote.get(msg.id);
        if (r) r.name = msg.n;
      },
      onAttack: (msg) => {
        const r = this.remote.get(msg.id);
        if (!r) return;
        const kind = msg.kind === 'melee' ? 'attack' : msg.kind === 'projectile' ? 'shoot' : 'special';
        r.model.play(kind);
      },
      onPvpHit: (msg) => this.handlePvpHit(msg),
      onRoomJoined: (msg) => this.handleRoomJoined(msg),
      onRoomRejoined: (msg) => this.handleRoomRejoined(msg),
      onRoomUpdate: (msg) => this.handleRoomUpdate(msg),
      onRoomLeft: (msg) => this.handleRoomLeft(msg),
      onRoomKicked: (msg) => this.handleRoomKicked(msg),
      onRoomClosed: (msg) => this.handleRoomClosed(msg),
      onRoomError: (msg) => this.handleRoomError(msg),
      onMatchStart: (msg) => this.handleMatchStart(msg),
      onSessionReplaced: (msg) => this.handleSessionReplaced(msg),
    });

    // Shared world objects (no per-frame allocation).
    this._enemyWorld = {
      target: null,
      resolve: (pos) => this.arena.resolveActor(pos, 0.45),
      onMeleeHit: (enemy) => this.enemyMeleeHit(enemy),
      onRangedAttack: (enemy) => this.enemyRangedAttack(enemy),
      camera: this.camera,
      attackToken: false,
      rangedToken: false,
    };
    this.companionWorld = {
      player: this.player,
      enemies: this._companionTargets,
      resolve: (pos) => this.arena.resolveActor(pos, 0.35),
      support: (x, z) => this.arena.supportHeight(x, z, 2),
      billboard: (healthBar) => healthBar.billboard(this.camera),
      onShoot: (target) => this.companionShoot(target),
      onHeal: (amount) => this.companionHeal(amount),
      onHealEffect: (pos) => this.effects.burst(pos, 0x54ff9a, 10, 4),
      say: (text) => this.ui.companionSay(text),
      onDown: () => this.ui.toast('Aegis is down - rebooting...', 2000),
    };
    this.bossWorld = {
      target: { x: 0, z: 0, alive: true },
      resolve: (pos) => this.arena.resolveActor(pos, CONFIG.boss.radius),
      camera: this.camera,
      onAreaHit: (radius, damage) => this.bossAreaHit(radius, damage),
      onProjectile: (origin, dir, damage) =>
        this.effects.spawnProjectile(origin, dir, 0xff2f88, damage, 'boss'),
      onShockwave: (pos, color, radius) => this.effects.shockwave(pos, color, radius),
      onSummon: (count) => this.bossSummon(count),
      onPhase: (phase) => this.onBossPhase(phase),
      onBurst: (pos, color, count, speed) => this.effects.burst(pos, color, count, speed),
      onDefeat: () => this.onBossDefeated(),
    };

    // --- Controls ---
    this.controls = new Controls(this.renderer.domElement, {
      onLook: (dx, dy) => {
        this.cameraRig.onLook(dx, dy);
        this.lookHoldTimer = 1.5;
      },
      onPause: () => this.togglePause(),
      onLockRequest: () => this.controls.requestLock(),
    });
    this.controls.setEnabled(false);

    this.ui.install({
      onStart: (name, heroIndex, mode, companionOn, level) => {
        this._roomMatchActive = false;
        this.startMatch(name, heroIndex, mode, companionOn, level);
      },
      onResume: () => this.togglePause(),
      onRestart: () => {
        if (this.mode === 'multiplayer' && (this._roomMatchActive || this.net.roomSession)) {
          this._returnRoomToLobby();
          return;
        }
        this.startMatch(
          this.playerName,
          this.ui.selectedHero,
          this.mode,
          this.companionEnabled,
          this.mode === 'story' ? this.storyLevel : null
        );
      },
      onQuit: () => {
        const leaveRoom = this.mode === 'multiplayer' && this._roomMatchActive && this.net.roomSession;
        this.quitToMenu();
        if (leaveRoom) this.net.leaveRoom();
      },
      onAgain: () => {
        if (this.mode === 'multiplayer' && (this._roomMatchActive || this.net.roomSession)) {
          this._returnRoomToLobby();
          return;
        }
        this.startMatch(
          this.playerName,
          this.ui.selectedHero,
          this.mode,
          this.companionEnabled,
          this.mode === 'story' ? this.storyLevel : null
        );
      },
      onMenu: () => this.quitToMenu(),
      onNext: () => this.startNextStoryLevel(),
      onDecision: (choiceId) => this.handleDecisionChoice(choiceId),
      onDeploy: () => this.deployStoryLevel(),
      onSettingsChange: (settings) => {
        this.settings = { ...this.settings, ...settings };
        this.cameraRig.lookSensitivity = this.settings.lookSensitivity;
        this.cameraRig.shakeScale = this.settings.screenShake ? 1 : 0;
      },
      getProgress: async () => {
        const serverProfile = await this.progression.fetchServerProfile();
        return { progression: this.progression, serverProfile };
      },
      getPlayerKey: () => this.ensurePlayerKey(),
      onRoomCreate: (name) => {
        this.ui.setRoomError('');
        this.net.createRoom(name || this.name);
      },
      onRoomJoin: (code, name) => {
        this.ui.setRoomError('');
        this.net.joinRoom(code, name || this.name);
      },
      onRoomLeave: () => this.net.leaveRoom(),
      onRoomReady: (ready) => this.net.setReady(ready),
      onRoomStart: () => this.net.startRoomMatch(),
      onRoomReset: () => this.net.resetRoom(),
      onRoomKick: (playerId) => this.net.kickPlayer(playerId),
    });

    window.addEventListener('resize', () => this.onResize());

    // Browsers exit pointer lock when Esc is pressed; treat that as a pause.
    document.addEventListener('pointerlockchange', () => {
      if (this.state === 'playing' && !document.pointerLockElement) {
        this.togglePause();
      }
    });

    this.ui.showMenu();
    this.net.connect(localStorage.getItem('arena.name') || 'Hero');
    this.renderer.setAnimationLoop(() => this.loop());
  }

  _emptyRunStats() {
    return {
      kills: 0,
      deaths: 0,
      damageTaken: 0,
      damageDealt: 0,
      shotsFired: 0,
      shotsHit: 0,
      abilityUses: 0,
      missionsTotal: 0,
      companionHeals: 0,
      bossWin: false,
      xpEarned: 0,
      missions: [],
      noDeathMission: false,
      protectSuccess: false,
      survivalComplete: false,
      storyComplete: false,
      trainingKills: 0,
      optionalDone: false,
      cores: 0,
      upgrades: [],
      decisions: [],
    };
  }

  // ================= match lifecycle =================

  startMatch(name, heroIndex, mode = 'story', companionOn = true, level = null, opts = {}) {
    if (!CONFIG.modes[mode]) mode = 'story';
    this.playerName = name;
    this.selectedHeroIndex = heroIndex;
    this.ui.selectedHero = heroIndex;
    this.mode = mode;
    this.modeCfg = CONFIG.modes[mode];
    this.companionEnabled = !!companionOn && mode !== 'multiplayer';
    const spawn = Array.isArray(opts.spawn) ? opts.spawn : [0, 0, 0];
    this._spawnPoint = [Number(spawn[0]) || 0, Number(spawn[1]) || 0, Number(spawn[2]) || 0];

    this.upgrades = new Set(this.progression.upgrades);
    if (mode === 'story') {
      const requested = Math.max(
        1,
        Math.min(MAX_STORY_LEVEL, Number(level ?? this.progression.storyChapter) || 1)
      );
      this.storyLevel = Math.min(requested, this.progression.storyChapter);
    } else {
      this.storyLevel = 1;
    }
    this._resetCampaignState();

    if (this.hero) {
      this.scene.remove(this.hero.group);
      this.hero.dispose();
    }
    this.hero = new HeroModel(CONFIG.heroes[heroIndex] ?? CONFIG.heroes[0]);
    this.scene.add(this.hero.group);

    // Reset player.
    const p = this.player;
    p.pos.set(this._spawnPoint[0], this._spawnPoint[1], this._spawnPoint[2]);
    p.vel.set(0, 0, 0);
    p.yaw = Number(opts.yaw) || 0;
    p.maxHp = CONFIG.player.maxHp + (this.upgrades.has('nano_plating') ? 15 : 0);
    p.hp = p.maxHp;
    p.alive = true;
    p.grounded = true;
    p.invuln = CONFIG.player.invulnSeconds;
    p.respawnTimer = 0;
    p.cooldowns = { melee: 0, projectile: 0, special: 0 };
    p.actionAnim = 0;
    p.actionKind = '';
    p.anim = 'idle';
    this.hero.setDead(false);
    this.hero.setLocomotion('idle');
    this.hero.group.position.copy(p.pos);
    this.hero.group.rotation.y = p.yaw;
    this.hero.group.visible = true;

    // Reset match.
    this.score = 0;
    this.kills = 0;
    this.matchDuration = this.modeCfg.seconds;
    this.matchTimeLeft = this.modeCfg.seconds;
    this.matchElapsed = 0;
    this.spawnTimer = CONFIG.enemy.spawnInterval;
    this.wave = 1;
    this.waveTimer = 30;
    this.bossDefeated = false;
    this.runStats = this._emptyRunStats();
    this._dirKills = 0;
    this._dirDamage = 0;
    this._lastNewAchievements = [];
    this.effects.clear();
    this.deactivateBeacon();
    if (this.boss) {
      this.boss.active = false;
      this.boss.group.visible = false;
      this.boss.dead = false;
    }
    this.ui.setBoss(null);

    for (const enemy of this.enemies) {
      enemy.active = false;
      enemy.dead = false;
      enemy.group.visible = false;
    }

    this.director = new Director(this.modeCfg.adaptive);
    this.director.setWave(this.wave);

    // Companion setup.
    if (this.companionEnabled) {
      this.companion.spawn(p.pos.x - 1.8, p.pos.z + 1.8);
    } else {
      this.companion.active = false;
      this.companion.group.visible = false;
      this.ui.setCompanion(null);
    }

    // Missions per mode.
    this.missions =
      mode === 'multiplayer'
        ? null
        : new MissionManager(
            mode,
            mode === 'story' ? this.storyLevel : this.progression.storyChapter
          );
    if (mode === 'multiplayer') {
      for (let i = 0; i < 3; i++) this.spawnEnemy(true);
    } else if (mode !== 'story') {
      const mission = this.missions.startNext();
      this.startMission(mission);
    }

    this.state = mode === 'story' ? 'briefing' : 'playing';
    this.lookHoldTimer = 0;
    this.cameraRig.setTarget(p.pos);
    this.cameraRig.snap(0);

    this.progression.bindPlayer(this.ensurePlayerKey());
    this.ui.refreshProfile({
      level: this.progression.level,
      xp: this.progression.xp,
      bossWins: this.progression.bossWins,
      unlockedLevel: this.progression.storyChapter,
      completedLevels: this.progression.completedLevels,
    });
    this.ui.showGame();
    if (mode === 'story') {
      const levelCfg = storyLevelConfig(this.storyLevel);
      if (levelCfg.resource) {
        const cfg = levelCfg.resource;
        this.resource = { cfg, active: true, value: cfg.max };
        this.ui.setResource({ label: cfg.label, ratio: 1, value: cfg.max });
      }
    }
    this.ui.setRespawn(false);
    this.ui.setCooldowns({ melee: 1, projectile: 1, special: 1 });
    this.ui.setCompanion(
      this.companionEnabled
        ? { ratio: 1, state: 'ONLINE', down: false }
        : null
    );
    this._lastPendingLevel = this.progression.level;
    this.net.connect(name);

    if (mode === 'story') {
      this.controls.setEnabled(false);
      this.controls.releaseLock();
      this._showLevelBriefing();
      return;
    }

    this.controls.setEnabled(true);
    if (!IS_TOUCH) this.controls.requestLock();
    if (mode === 'multiplayer') {
      this.ui.toast(
        IS_TOUCH
          ? 'Free brawl! Joystick to move'
          : this.net.connected
            ? 'Click the arena to lock the mouse - WASD to move'
            : 'Offline mode - backend not connected'
      );
    } else {
      this.ui.toast(`${this.modeCfg.name.toUpperCase()} - ${this.ui.el.objectiveTitle.textContent}`, 2600);
    }
  }

  _resetCampaignState() {
    this.resource = null;
    this.cores = { ember: 0, arc: 0, void: 0 };
    this.fusionsDone = 0;
    this.clueState = null;
    this._cluesDone = false;
    this._pendingDecision = null;
    this._beaconBonus = 0;
    this._extraNextSpawns = 0;
    this._beaconMinRatio = 1;
    this._theoryAttempts = 0;
    this._optionalCache = '';
    this._clearCorePickups();
    this._clearClueMarkers();
    this.ui.setEraTint(null);
    this.ui.setClues(null);
    this.ui.setCores(null);
    this.ui.setResource(null);
    this.ui.setObjectiveOptional(null);
  }

  _showLevelBriefing() {
    const cfg = storyLevelConfig(this.storyLevel);
    this.ui.showBriefing({
      level: cfg.level,
      title: cfg.title,
      intro: cfg.intro,
      objectives: cfg.objectives,
      optionalText: cfg.optional.text,
      optionalXp: cfg.optional.xp,
      rewardXp: cfg.rewardXp,
      steps: cfg.steps,
      completed: this.progression.isLevelCompleted(cfg.level),
    });
  }

  deployStoryLevel() {
    if (this.state !== 'briefing') return;
    this.ui.hideBriefing();
    this.state = 'playing';
    this.ui.setRespawn(false);
    this.controls.setEnabled(true);
    if (!IS_TOUCH) this.controls.requestLock();
    const mission = this.missions.startNext();
    this.startMission(mission);
  }

  startNextStoryLevel() {
    if (this.mode !== 'story') return;
    const next = Math.min(MAX_STORY_LEVEL, this.storyLevel + 1);
    if (next <= this.storyLevel || next > this.progression.storyChapter) return;
    this.startMatch(this.playerName, this.ui.selectedHero, 'story', this.companionEnabled, next);
  }

  pickEnemyPersonality() {
    if (this.mode === 'story' && this.storyLevel === 5) {
      const variants = ['emberbot', 'arcbot', 'voidling'];
      return variants[Math.floor(Math.random() * variants.length)];
    }
    return this.pickPersonality();
  }

  _spawnWave(count) {
    for (let i = 0; i < count; i++) this.spawnEnemy(this.pickEnemyPersonality());
  }

  _takeExtraSpawns() {
    const n = this._extraNextSpawns;
    this._extraNextSpawns = 0;
    return n;
  }

  hasUpgrade(id) {
    return this.upgrades.has(id);
  }

  _upgradeMods() {
    return {
      meleeDmg: this.hasUpgrade('overcharge_punch') ? 1.2 : 1,
      boltCd: this.hasUpgrade('rapid_bolt') ? 0.8 : 1,
      novaRadius: this.hasUpgrade('plasma_nova') ? 1.2 : 1,
    };
  }

  startMission(mission) {
    if (!mission) return;
    this.runStats.missionsTotal += 1;
    this.ui.setObjective({
      label: this.missions.labelFor(),
      title: mission.title,
      text: mission.desc,
      frac: 0,
    });
    this.ui.toast(`MISSION: ${mission.title}`, 2600);
    this.effects.shockwave(this.player.pos, 0x3fb6ff, 5);

    if (this.mode === 'story') {
      this._updateOptionalHud();
    } else {
      this.ui.setObjectiveOptional(null);
    }

    if (mission.type === 'protect') {
      this.spawnBeacon();
      this._spawnWave(2 + this._takeExtraSpawns());
    } else if (mission.type === 'boss') {
      this.spawnBoss();
    } else if (mission.type === 'training') {
      this._dummyTimer = 0;
      for (let i = 0; i < 4; i++) this.spawnTrainingDummy();
    } else if (mission.type === 'eliminate') {
      this._spawnWave(3 + this._takeExtraSpawns());
    } else if (mission.type === 'survive') {
      this._spawnWave(2 + this._takeExtraSpawns());
    } else if (mission.type === 'decision') {
      this._openDecision(mission);
    } else if (mission.type === 'clues') {
      this._beginClues();
    } else if (mission.type === 'collectCores') {
      this._spawnWave(4);
      this.ui.setCores(this.cores);
    } else if (mission.type === 'fuse') {
      this._openFusionDecision(mission);
    } else {
      this._spawnWave(2);
    }
  }

  quitToMenu() {
    this.state = 'menu';
    this._roomMatchActive = false;
    this.controls.setEnabled(false);
    this.controls.releaseLock();
    if (this.hero) this.hero.group.visible = false;
    for (const enemy of this.enemies) {
      enemy.active = false;
      enemy.group.visible = false;
    }
    if (this.boss) {
      this.boss.active = false;
      this.boss.group.visible = false;
    }
    this.companion.active = false;
    this.companion.group.visible = false;
    this.deactivateBeacon();
    this.effects.clear();
    this._pendingDecision = null;
    this._clearCorePickups();
    this._clearClueMarkers();
    this.ui.hideBriefing();
    this.ui.hideDecision();
    this.ui.setEraTint(null);
    this.ui.setClues(null);
    this.ui.setResource(null);
    this.ui.setCores(null);
    this.ui.setObjectiveOptional(null);
    this.ui.setRespawn(false);
    this.ui.refreshProfile({
      level: this.progression.level,
      xp: this.progression.xp,
      bossWins: this.progression.bossWins,
      unlockedLevel: this.progression.storyChapter,
      completedLevels: this.progression.completedLevels,
    });
    this.ui.showMenu();
  }

  togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.controls.setEnabled(false);
      this.controls.releaseLock();
      const m = this.missions?.current;
      this.ui.setPauseObjective(
        m ? `${this.missions.labelFor()} - ${m.title}: ${m.desc}` : this.modeCfg.name
      );
      this.ui.showPause(true);
    } else if (this.state === 'paused') {
      this.state = 'playing';
      this.controls.setEnabled(true);
      this.ui.showPause(false);
      if (!IS_TOUCH) this.controls.requestLock();
    }
  }

  endMatch(win, reason = '') {
    if (this.state !== 'playing') return;
    this.state = 'gameover';
    this.controls.setEnabled(false);
    this.controls.releaseLock();
    this.ui.setRespawn(false);
    this._pendingDecision = null;
    this._clearCorePickups();
    this._clearClueMarkers();

    const multiplayer = this.mode === 'multiplayer';
    const story = this.mode === 'story';
    const levelCfg = story ? storyLevelConfig(this.storyLevel) : null;
    const played = this.modeCfg.seconds > 0
      ? Math.max(1, this.modeCfg.seconds - this.matchTimeLeft)
      : Math.max(1, this.matchElapsed);

    let xp = 0;
    let extra = [];
    let achievements = [];
    let leveledUp = false;
    let nextLevel = null;
    let replay = false;

    if (!multiplayer) {
      if (this.mode === 'training' && played >= 15) {
        this.runStats.xpEarned += CONFIG.progression.xpTrainingSession;
      }
      if (this.mode === 'survival' && win === true) {
        this.runStats.survivalComplete = true;
        this.runStats.xpEarned += CONFIG.progression.xpSurvivalComplete;
      }
      if (story) {
        replay = this.progression.isLevelCompleted(this.storyLevel);
        this.runStats.optionalDone = win === true ? this._evalOptional() : false;
        if (win === true) {
          this.runStats.storyComplete = true;
          if (replay) {
            this.runStats.xpEarned = Math.round(this.runStats.xpEarned * 0.5);
            extra.push('REPLAY: 50% RUN XP');
          } else {
            this.runStats.xpEarned += levelCfg.rewardXp;
          }
          if (this.runStats.optionalDone) {
            this.runStats.xpEarned += levelCfg.optional.xp;
            extra.push(`OPTIONAL OBJECTIVE +${levelCfg.optional.xp} XP`);
          }
        }
      }
      xp = Math.round(this.runStats.xpEarned);
      const level = this.progression.addXp(xp);
      leveledUp = level.leveledUp;

      if (story && win === true) {
        const res = this.progression.completeLevel(this.storyLevel);
        if (res.firstClear) extra.push(`LEVEL ${this.storyLevel} CLEARED`);
        if (res.unlockedLevel) {
          const nextCfg = storyLevelConfig(res.unlockedLevel);
          extra.push(`LEVEL ${res.unlockedLevel} UNLOCKED: ${nextCfg.title.toUpperCase()}`);
          nextLevel = { level: res.unlockedLevel, title: nextCfg.title };
        }
        if (res.campaignComplete) extra.push('CAMPAIGN COMPLETE');
      }

      for (const upId of this.runStats.upgrades) {
        const up = upgradeById(upId);
        if (up) extra.push(`UPGRADE UNLOCKED: ${up.name.toUpperCase()}`);
      }

      const newIds = this.progression.evaluateRun({
        kills: this.runStats.kills,
        deaths: this.runStats.deaths,
        bossWin: this.runStats.bossWin,
        survivalComplete: this.runStats.survivalComplete,
        noDeathMission: this.runStats.noDeathMission,
        protectSuccess: this.runStats.protectSuccess,
        companionHeals: this.runStats.companionHeals,
        storyComplete: this.runStats.storyComplete,
        levelCleared: story && win === true ? this.storyLevel : 0,
        fused: this.fusionsDone > 0,
      });
      this._lastNewAchievements = newIds;
      achievements = this.progression.achievementTitles(newIds);
    }

    const completed = this.runStats.missions.filter((m) => m.completed).length;
    extra.push(`MODE ${this.modeCfg.name.toUpperCase()}`);
    if (!multiplayer) {
      if (story) extra.push(`LEVEL ${this.storyLevel} · ${levelCfg.title.toUpperCase()}`);
      extra.push(`MISSIONS ${completed}`);
      extra.push(`DEATHS ${this.runStats.deaths}`);
      if (this.runStats.companionHeals > 0) extra.push(`AEGIS HEALS ${this.runStats.companionHeals}`);
      if (this.runStats.bossWin) extra.push('BOSS DEFEATED');
      if (leveledUp) extra.push(`NEW LEVEL ${this.progression.level}`);
    } else {
      extra.push(`ONLINE ${1 + this.remote.size}`);
    }
    if (reason === 'beacon') extra.push('BEACON DESTROYED');
    if (reason === 'no-death') extra.push('NO-DEATH RUN FAILED');
    if (reason === 'oxygen') extra.push('OXYGEN DEPLETED');

    let title;
    if (multiplayer) title = 'MATCH COMPLETE';
    else if (this.mode === 'training') title = 'TRAINING COMPLETE';
    else if (story && win === true) {
      title = this.storyLevel === MAX_STORY_LEVEL ? 'CAMPAIGN COMPLETE' : 'LEVEL CLEAR';
    } else if (win === true) title = 'VICTORY';
    else title = 'MISSION FAILED';

    if (!multiplayer) {
      this.progression.addHistory({
        mode: this.mode,
        level: story ? this.storyLevel : null,
        title: story ? levelCfg.title : this.modeCfg.name,
        win: win === true,
        xp,
        score: this.score,
        kills: this.kills,
        reason: reason || '',
      });
    }
    this._runContext = { win: win === true, replay: !!replay };
    const seq = ++this._gameoverSeq;

    this.ui.showGameOver(
      {
        title,
        win: multiplayer ? null : win,
        score: this.score,
        kills: this.kills,
        time: formatTime(played),
        xp,
        extra,
        achievements,
        nextLevel: story && win === true ? nextLevel : null,
        mode: this.mode,
      },
      null
    );

    this._submitRun(played, xp, seq);
  }

  async _submitRun(playedSeconds, xp, seq) {
    const playerKey = this.ensurePlayerKey();
    const multiplayer = this.mode === 'multiplayer';

    try {
      const res = await fetch(`${API_BASE}/api/matches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          player_id: this.net.id || `local-${Date.now()}`,
          player_name: this.playerName,
          score: this.score,
          kills: this.kills,
          duration_s: Math.round(playedSeconds),
        }),
      });
      if (!res.ok) throw new Error(`status ${res.status}`);
    } catch {
      this.ui.toast('Offline: score could not be saved');
    }

    if (!multiplayer) {
      this.progression.bindPlayer(playerKey);
      const synced = await this.progression.syncRun({
        player_name: this.playerName,
        mode: this.mode,
        score: this.score,
        kills: this.runStats.kills,
        deaths: this.runStats.deaths,
        duration_s: Math.round(playedSeconds),
        damage_taken: Math.round(this.runStats.damageTaken),
        damage_dealt: Math.round(this.runStats.damageDealt),
        accuracy:
          this.runStats.shotsFired > 0
            ? Math.round((this.runStats.shotsHit / this.runStats.shotsFired) * 100) / 100
            : 0,
        difficulty: Math.round(this.director.difficulty * 100) / 100,
        xp: Math.round(xp),
        boss_victory: this.runStats.bossWin,
        story_complete: this.runStats.storyComplete,
        missions: this.runStats.missions,
        achievements: this._lastNewAchievements,
        story_level: this.mode === 'story' ? this.storyLevel : 1,
        level_cleared: this.mode === 'story' && this._runContext?.win === true,
        optional_done: !!this.runStats.optionalDone,
        replay: !!this._runContext?.replay,
        upgrades: [...this.runStats.upgrades],
        decisions: this.runStats.decisions,
        ability_uses: this.runStats.abilityUses,
        missions_total: this.runStats.missionsTotal,
        win: this._runContext?.win === true,
      });
      const advice = synced?.ml_recommendation;
      if (advice && this.state === 'gameover' && seq === this._gameoverSeq) {
        this.ui.showMlAdvice(advice);
      }
    }

    try {
      const res = await fetch(`${API_BASE}/api/leaderboard`);
      if (res.ok) {
        const data = await res.json();
        if (this.state === 'gameover') this.ui.renderLeaderboard(data.leaders);
      }
    } catch {
      /* leaderboard is optional */
    }
  }

  // ================= main loop =================

  loop() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += dt;
    this.lookHoldTimer = Math.max(0, this.lookHoldTimer - dt);

    if (this.state === 'menu' || this.state === 'gameover') {
      this.menuTime += dt;
      this.updateMenuCamera();
      this.arena.update(dt, this.elapsed);
      this.effects.update(dt);
      this.updateRemotes(dt);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.state === 'paused' || this.state === 'briefing' || this.state === 'decision') {
      this.renderer.render(this.scene, this.camera);
      return;
    }

    // --- playing ---
    this.updatePlayer(dt);
    this.updateCompanion(dt);
    this.updateBoss(dt);
    this.updateEnemies(dt);
    this.effects.updateProjectiles(
      dt,
      (pos, projectile) => this.findProjectileTarget(pos, projectile),
      (victim, damage, pos, projectile) => this.applyProjectileHit(victim, damage, pos, projectile)
    );
    this.effects.update(dt);
    this.arena.update(dt, this.elapsed);
    this.updateBeacon(dt);
    this.updateRemotes(dt);
    this.updateDirector(dt);
    this.updateResource(dt);
    this.updateCorePickups(dt);
    this.updateClues(dt);
    this.updateMissions(dt);

    if (this.state !== 'playing') {
      this.renderer.render(this.scene, this.camera);
      return;
    }

    this.updateSpawner(dt);

    this.cameraRig.autoFollow =
      this.settings.autoFollowCamera !== false &&
      document.pointerLockElement !== this.renderer.domElement &&
      this.lookHoldTimer <= 0;
    this.cameraRig.update(dt, this.player.yaw, this.arena);

    this.updateMatchTimer(dt);
    this.syncNetwork();
    this.updateHUD();
    this.renderer.render(this.scene, this.camera);
  }

  updateMenuCamera() {
    const a = this.menuTime * 0.1;
    this.camera.position.set(Math.sin(a) * 27, 13 + Math.sin(a * 0.7) * 2, Math.cos(a) * 27);
    this.camera.lookAt(0, 2.5, 0);
  }

  // ================= player =================

  updatePlayer(dt) {
    const p = this.player;
    const hero = this.hero;
    if (!hero) return;

    for (const key of ['melee', 'projectile', 'special']) {
      if (p.cooldowns[key] > 0) p.cooldowns[key] = Math.max(0, p.cooldowns[key] - dt);
    }
    if (p.actionAnim > 0) p.actionAnim = Math.max(0, p.actionAnim - dt);

    if (!p.alive) {
      p.respawnTimer -= dt;
      if (p.respawnTimer <= 0) this.respawnPlayer();
      hero.group.position.copy(p.pos);
      hero.update(dt);
      return;
    }

    if (p.invuln > 0) p.invuln -= dt;

    const move = this.controls.getMove();
    const camYaw = this.cameraRig.yaw;
    const dirX = Math.sin(camYaw) * move.z + Math.cos(camYaw) * move.x;
    const dirZ = Math.cos(camYaw) * move.z - Math.sin(camYaw) * move.x;
    const speed = move.run ? CONFIG.player.runSpeed : CONFIG.player.walkSpeed;

    const targetVX = move.moving ? dirX * speed : 0;
    const targetVZ = move.moving ? dirZ * speed : 0;
    p.vel.x = damp(p.vel.x, targetVX, 14, dt);
    p.vel.z = damp(p.vel.z, targetVZ, 14, dt);

    if (move.moving) {
      const targetYaw = Math.atan2(dirX, dirZ);
      p.yaw = dampAngle(p.yaw, targetYaw, 14, dt);
    }

    if (this.controls.consumeJump() && p.grounded) {
      p.vel.y = CONFIG.player.jumpSpeed;
      p.grounded = false;
    }

    p.pos.x += p.vel.x * dt;
    p.pos.z += p.vel.z * dt;
    this.arena.resolveActor(p.pos, CONFIG.player.radius);

    p.vel.y -= CONFIG.player.gravity * dt;
    p.pos.y += p.vel.y * dt;

    const support = this.arena.supportHeight(p.pos.x, p.pos.z, p.pos.y);
    if (p.pos.y <= support + 0.001 && p.vel.y <= 0) {
      p.pos.y = support;
      p.vel.y = 0;
      p.grounded = true;
    } else if (p.pos.y > support + 0.05) {
      p.grounded = false;
    }

    // Animation state for this frame.
    p.anim = p.grounded ? (move.moving ? (move.run ? 'run' : 'walk') : 'idle') : 'jump';
    hero.setLocomotion(p.anim);

    const attack = this.controls.consumeAttack();
    if (attack) this.tryAttack(attack);

    hero.group.position.copy(p.pos);
    hero.group.rotation.y = p.yaw;
    hero.update(dt);
  }

  tryAttack(kind) {
    const p = this.player;
    if (!p.alive || p.cooldowns[kind] > 0) return;

    const cfg = CONFIG.combat[kind];
    const mods = this._upgradeMods();
    const resource = this.resource && this.resource.active && this.mode === 'story' ? this.resource : null;
    if (resource) {
      const cost =
        kind === 'projectile'
          ? resource.cfg.boltCost
          : kind === 'special'
            ? resource.cfg.novaCost
            : resource.cfg.meleeCost;
      if (cost > 0 && resource.value <= 0) {
        this.ui.toast(`${resource.cfg.label} depleted`, 1200);
        return;
      }
      if (cost > 0) resource.value = Math.max(0, resource.value - cost);
    }
    p.cooldowns[kind] = cfg.cooldown * (kind === 'projectile' ? mods.boltCd : 1);
    this.runStats.abilityUses += 1;
    p.actionAnim = kind === 'melee' ? 0.32 : kind === 'projectile' ? 0.3 : 0.5;
    p.actionKind = kind === 'melee' ? 'attack' : kind === 'projectile' ? 'shoot' : 'special';

    const forward = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw));

    // Enemies and the boss notice the attack and may sidestep.
    for (const enemy of this.enemies) {
      if (!enemy.active || enemy.dead) continue;
      enemy.reactToAttack(p.pos);
    }
    let bossDodged = false;
    if (this.boss && this.boss.active && !this.boss.dead) {
      const bossDist = dist2D(
        p.pos.x,
        p.pos.z,
        this.boss.group.position.x,
        this.boss.group.position.z
      );
      this.boss.recordPlayerAttack(kind, bossDist);
      bossDodged = this.boss.reactToAttack(p.pos);
    }

    if (kind === 'melee') {
      const meleeDamage = cfg.damage * mods.meleeDmg;
      this.hero.play('attack');
      this.net.sendAttack('melee');
      this.cameraRig.addShake(0.07);
      const halfArc = cfg.arc / 2;
      for (const enemy of this.enemies) {
        if (!enemy.active || enemy.dead) continue;
        const dx = enemy.group.position.x - p.pos.x;
        const dz = enemy.group.position.z - p.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > cfg.range) continue;
        const dot = (dx / dist) * forward.x + (dz / dist) * forward.z;
        if (dot < Math.cos(halfArc)) continue;
        this.effects.burst(
          new THREE.Vector3(enemy.group.position.x, 1.3, enemy.group.position.z),
          0xffb347,
          6,
          4
        );
        this.damageEnemy(enemy, meleeDamage, enemy.group.position.clone().setY(1.3));
        break; // one punch hits one enemy
      }
      const boss = this.boss;
      if (boss && boss.active && !boss.dead && !bossDodged) {
        const dx = boss.group.position.x - p.pos.x;
        const dz = boss.group.position.z - p.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= cfg.range + CONFIG.boss.radius) {
          const dot = (dx / dist) * forward.x + (dz / dist) * forward.z;
          if (dot >= Math.cos(halfArc)) {
            this.damageBoss(meleeDamage, boss.group.position.clone().setY(2.6));
          }
        }
      }
    } else if (kind === 'projectile') {
      this.hero.play('shoot');
      this.net.sendAttack('projectile');
      this.runStats.shotsFired += 1;
      // Soft auto-aim: snap to a nearby enemy or the boss in front of the hero.
      let aim = forward.clone();
      let bestDist = 20;
      for (const enemy of this.enemies) {
        if (!enemy.active || enemy.dead) continue;
        const dx = enemy.group.position.x - p.pos.x;
        const dz = enemy.group.position.z - p.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < bestDist && (dx / dist) * forward.x + (dz / dist) * forward.z > 0.8) {
          bestDist = dist;
          aim = new THREE.Vector3(
            enemy.group.position.x - p.pos.x,
            1.25 - (p.pos.y + 1.25),
            enemy.group.position.z - p.pos.z
          ).normalize();
        }
      }
      const boss = this.boss;
      if (boss && boss.active && !boss.dead) {
        const dx = boss.group.position.x - p.pos.x;
        const dz = boss.group.position.z - p.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < bestDist && (dx / dist) * forward.x + (dz / dist) * forward.z > 0.8) {
          aim = new THREE.Vector3(
            boss.group.position.x - p.pos.x,
            2.6 - (p.pos.y + 1.25),
            boss.group.position.z - p.pos.z
          ).normalize();
        }
      }
      const origin = new THREE.Vector3(p.pos.x, p.pos.y + 1.25, p.pos.z).addScaledVector(forward, 0.7);
      this.effects.spawnProjectile(origin, aim, this.hero.palette.energy, cfg.damage, 'player');
      this.effects.burst(origin, this.hero.palette.energy, 4, 3);
      this.cameraRig.addShake(0.03);
    } else {
      const novaRadius = cfg.radius * mods.novaRadius;
      this.hero.play('special');
      this.net.sendAttack('special');
      this.cameraRig.addShake(0.25);
      this.effects.shockwave(p.pos, this.hero.palette.energy, novaRadius);
      for (const enemy of this.enemies) {
        if (!enemy.active || enemy.dead) continue;
        const dist = dist2D(enemy.group.position.x, enemy.group.position.z, p.pos.x, p.pos.z);
        if (dist <= novaRadius) {
          this.damageEnemy(
            enemy,
            cfg.damage,
            new THREE.Vector3(enemy.group.position.x, 1.2, enemy.group.position.z)
          );
        }
      }
      const boss = this.boss;
      if (boss && boss.active && !boss.dead && !bossDodged) {
        const dist = dist2D(boss.group.position.x, boss.group.position.z, p.pos.x, p.pos.z);
        if (dist <= novaRadius + CONFIG.boss.radius) {
          this.damageBoss(cfg.damage, boss.group.position.clone().setY(2.6));
        }
      }
    }
  }

  damageEnemy(enemy, amount, hitPos) {
    const died = enemy.takeDamage(amount);
    this.effects.burst(hitPos, died ? 0xff7a1a : 0xffb347, died ? 16 : 5, died ? 7 : 4);
    this.runStats.damageDealt += amount;
    if (died) {
      if (enemy.personality === 'dummy') {
        this.score += 10;
        this.runStats.trainingKills += 1;
        this.missions?.onKill();
        return;
      }
      this.score += CONFIG.enemy.scoreValue;
      this.kills += 1;
      this.runStats.kills += 1;
      this.runStats.xpEarned += CONFIG.progression.xpPerKill;
      this._dirKills += 1;
      this.missions?.onKill();
      this.cameraRig.addShake(0.08);
      if (this.kills % 10 === 0) this.ui.toast(`Kill streak ${this.kills}`, 1400);

      if (this.resource && this.resource.active && this.mode === 'story') {
        this.resource.value = Math.min(
          this.resource.cfg.max,
          this.resource.value + this.resource.cfg.killGain
        );
      }
      if (this.mode === 'story' && this.storyLevel === 5) {
        const mission = this.missions?.current;
        if (mission && (mission.type === 'collectCores' || mission.type === 'fuse')) {
          const coreType = CORE_FOR_VARIANT[enemy.personality];
          if (coreType) this._spawnCorePickup(coreType, enemy.group.position.x, enemy.group.position.z);
        }
      }
    }
  }

  damagePlayer(amount) {
    const p = this.player;
    if (!p.alive || p.invuln > 0 || this.state !== 'playing') return;

    const applied = Math.min(p.hp, amount);
    p.hp = Math.max(0, p.hp - amount);
    this.runStats.damageTaken += applied;
    this._dirDamage += applied;
    this.hero.play('hurt');
    this.ui.hurt();
    this.cameraRig.addShake(0.16);

    if (p.hp <= 0) {
      p.alive = false;
      p.respawnTimer = CONFIG.player.respawnSeconds;
      p.actionAnim = 0;
      p.actionKind = '';
      this.hero.setDead(true);
      this.hero.setLocomotion('idle');
      this.ui.setRespawn(true);
      this.ui.toast('You were defeated - respawning...');
      this.runStats.deaths += 1;
      this.missions?.onDeath();
    }
  }

  respawnPlayer() {
    const p = this.player;
    p.pos.set(this._spawnPoint[0], this._spawnPoint[1], this._spawnPoint[2]);
    p.vel.set(0, 0, 0);
    p.yaw = 0;
    p.hp = p.maxHp;
    p.alive = true;
    p.grounded = true;
    p.invuln = CONFIG.player.invulnSeconds;
    p.respawnTimer = 0;
    this.hero.setDead(false);
    this.hero.setLocomotion('idle');
    this.hero.group.position.copy(p.pos);
    this.hero.group.rotation.y = 0;
    this.cameraRig.setTarget(p.pos);
    this.cameraRig.snap(0);
    this.ui.setRespawn(false);
    this.ui.toast('Back in the fight!');
  }

  // ================= enemies =================

  pickPersonality() {
    const table = [
      ['soldier', 4],
      ['bruiser', 2 + this.wave * 0.2],
      ['striker', 2.4 + this.wave * 0.35],
      ['sniper', 1.2 + this.wave * 0.25],
    ];
    let total = 0;
    for (const [, w] of table) total += w;
    let roll = Math.random() * total;
    for (const [name, w] of table) {
      roll -= w;
      if (roll <= 0) return name;
    }
    return 'soldier';
  }

  spawnEnemy(initialOrPersonality = false, near = null) {
    if (!this.player.alive && !initialOrPersonality) return null;
    let personality = 'soldier';
    if (typeof initialOrPersonality === 'string') personality = initialOrPersonality;
    else if (initialOrPersonality !== true) personality = this.pickPersonality();

    const enemy = this.enemies.find((e) => !e.active);
    if (!enemy) return null;

    let point = null;
    if (near) {
      const angle = Math.random() * Math.PI * 2;
      point = { x: near.x + Math.sin(angle) * 3.5, z: near.z + Math.cos(angle) * 3.5 };
    } else {
      const points = this.arena.spawnPoints;
      for (let attempt = 0; attempt < 6; attempt++) {
        const candidate = points[Math.floor(Math.random() * points.length)];
        if (dist2D(candidate.x, candidate.z, this.player.pos.x, this.player.pos.z) < 8) continue;
        const crowded = this.enemies.some(
          (e) =>
            e.active &&
            !e.dead &&
            dist2D(e.group.position.x, e.group.position.z, candidate.x, candidate.z) < 1.6
        );
        if (crowded) continue;
        point = candidate;
        break;
      }
    }
    if (!point) point = this.arena.spawnPoints[0];

    enemy.spawn(point.x, point.z, personality, this.director.scaling);
    return enemy;
  }

  spawnTrainingDummy() {
    const spots = [
      { x: 5, z: 5 },
      { x: -5, z: 5 },
      { x: 5, z: -5 },
      { x: -5, z: -5 },
    ];
    const count = this.enemies.filter((e) => e.active && !e.dead && e.personality === 'dummy').length;
    if (count >= 4) return;
    const point = spots[count % spots.length];
    const enemy = this.enemies.find((e) => !e.active);
    if (enemy) enemy.spawn(point.x, point.z, 'dummy', { hp: 1, damage: 1, speed: 1 });
  }

  updateEnemies(dt) {
    const p = this.player;
    const world = this._enemyWorld;
    const mission = this.missions?.current;
    const beaconTargeting = mission?.type === 'protect' && this.beacon.active;

    // Group coordination: one melee and one ranged windup at a time.
    world.attackToken = false;
    world.rangedToken = false;
    let meleeBusy = false;
    let rangedBusy = false;
    for (const enemy of this.enemies) {
      if (!enemy.active || enemy.dead) continue;
      if (enemy.state === 'windup') {
        if (enemy.windupKind === 'melee') meleeBusy = true;
        else rangedBusy = true;
      }
    }
    if (!meleeBusy) {
      for (const enemy of this.enemies) {
        if (
          enemy.active &&
          !enemy.dead &&
          enemy.conf.role === 'melee' &&
          enemy.attackCooldown <= 0
        ) {
          world.attackToken = true;
          break;
        }
      }
    }
    if (!rangedBusy) {
      for (const enemy of this.enemies) {
        if (
          enemy.active &&
          !enemy.dead &&
          enemy.conf.role === 'ranged' &&
          enemy.rangedCooldown <= 0
        ) {
          world.rangedToken = true;
          break;
        }
      }
    }

    for (const enemy of this.enemies) {
      if (!enemy.active) continue;
      let target;
      if (beaconTargeting && (!p.alive || enemy.index % 2 === 0)) {
        target = { x: this.beacon.pos.x, z: this.beacon.pos.z, alive: true };
        enemy._targetKind = 'beacon';
      } else {
        target = { x: p.pos.x, z: p.pos.z, alive: p.alive };
        enemy._targetKind = 'player';
      }
      enemy._tx = target.x;
      enemy._tz = target.z;
      world.target = target;
      enemy.update(dt, world);
    }

    // Pairwise separation so robots do not stack on one spot.
    for (let i = 0; i < this.enemies.length; i++) {
      const a = this.enemies[i];
      if (!a.active || a.dead) continue;
      for (let j = i + 1; j < this.enemies.length; j++) {
        const b = this.enemies[j];
        if (!b.active || b.dead) continue;
        const pa = a.group.position;
        const pb = b.group.position;
        const dx = pb.x - pa.x;
        const dz = pb.z - pa.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.001 && d < 0.9) {
          const push = (0.9 - d) * 0.5;
          pa.x -= (dx / d) * push;
          pa.z -= (dz / d) * push;
          pb.x += (dx / d) * push;
          pb.z += (dz / d) * push;
        }
      }
    }
  }

  enemyMeleeHit(enemy) {
    if (enemy._targetKind === 'beacon' && this.beacon.active) {
      const dist = dist2D(
        enemy.group.position.x,
        enemy.group.position.z,
        this.beacon.pos.x,
        this.beacon.pos.z
      );
      if (dist <= CONFIG.enemy.attackRange + 1.6) {
        this.damageBeacon(enemy.damageValue);
        return;
      }
    }
    const dist = dist2D(
      this.player.pos.x,
      this.player.pos.z,
      enemy.group.position.x,
      enemy.group.position.z
    );
    if (dist <= CONFIG.enemy.attackRange + 1.6) this.damagePlayer(enemy.damageValue);
  }

  enemyRangedAttack(enemy) {
    const origin = new THREE.Vector3(enemy.group.position.x, 1.6, enemy.group.position.z);
    let dx = enemy._tx - origin.x;
    let dz = enemy._tz - origin.z;
    const d = Math.hypot(dx, dz) || 1;
    dx /= d;
    dz /= d;
    const spread = (Math.random() * 2 - 1) * (enemy.conf.aimError ?? 0.12);
    const cos = Math.cos(spread);
    const sin = Math.sin(spread);
    const dir = new THREE.Vector3(dx * cos - dz * sin, -0.03, dx * sin + dz * cos).normalize();
    this.effects.spawnProjectile(origin, dir, 0x3fb6ff, enemy.damageValue, 'enemy');
    this.effects.burst(origin, 0x3fb6ff, 3, 2);
  }

  updateSpawner(dt) {
    if (this.mode === 'multiplayer') {
      this.spawnTimer -= dt;
      if (this.spawnTimer > 0) return;
      this.spawnTimer = CONFIG.enemy.spawnInterval;
      const alive = this.enemies.filter((e) => e.active && !e.dead).length;
      if (alive < CONFIG.enemy.maxAlive && this.player.alive) {
        this.spawnEnemy(this.pickPersonality());
      }
      return;
    }

    if (this.mode === 'training') {
      this._dummyTimer = (this._dummyTimer ?? 0) - dt;
      if (this._dummyTimer <= 0) {
        this._dummyTimer = 2.5;
        this.spawnTrainingDummy();
      }
      return;
    }

    const mission = this.missions?.current;
    if (mission?.type === 'training') {
      this._dummyTimer = (this._dummyTimer ?? 0) - dt;
      if (this._dummyTimer <= 0 && this.missions.kills < (mission.target || 0)) {
        this._dummyTimer = 1.2;
        this.spawnTrainingDummy();
      }
      return;
    }
    if (mission && ['decision', 'clues', 'fuse'].includes(mission.type)) return;

    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    this.spawnTimer = this.director.enabled
      ? this.director.spawnInterval
      : CONFIG.enemy.spawnInterval;

    let alive = 0;
    for (const enemy of this.enemies) {
      if (enemy.active && !enemy.dead) alive += 1;
    }

    let cap = 8;
    if (mission?.type === 'eliminate') {
      const remaining = Math.max(0, mission.target - this.missions.kills);
      cap = Math.min(7, 1 + remaining);
    } else if (mission?.type === 'collectCores') {
      cap = 5;
    } else if (mission?.type === 'protect') {
      cap = 6;
    } else if (mission?.type === 'boss') {
      cap = 4;
    } else if (this.mode === 'survival') {
      cap = Math.min(9, 3 + this.wave);
    }

    if (alive < cap && this.player.alive) {
      this.spawnEnemy(this.pickEnemyPersonality());
    }
  }

  // ================= boss =================

  spawnBoss() {
    if (!this.boss) this.boss = new Boss(this.scene);
    this.boss.spawn(0, -12);
    this.bossDefeated = false;
    this.ui.setBoss({ name: this.boss.name, ratio: 1, phase: 1 });
    this.ui.toast('NEXUS-9 ONLINE - three phases incoming', 3000);
    this.cameraRig.addShake(0.2);
    this.effects.shockwave(new THREE.Vector3(0, 0, -12), 0xff2f88, 10);
    for (let i = 0; i < 2; i++) this.spawnEnemy(this.pickPersonality());
  }

  updateBoss(dt) {
    const boss = this.boss;
    if (!boss || !boss.active) return;
    this.bossWorld.target.x = this.player.pos.x;
    this.bossWorld.target.z = this.player.pos.z;
    this.bossWorld.target.alive = this.player.alive;
    boss.update(dt, this.bossWorld);
    if (boss.dead && boss.defeatTimer > 3.2) {
      boss.active = false;
      boss.group.visible = false;
      this.ui.setBoss(null);
    }
  }

  bossAreaHit(radius, damage) {
    const boss = this.boss;
    if (!boss) return;
    const bx = boss.group.position.x;
    const bz = boss.group.position.z;
    if (dist2D(this.player.pos.x, this.player.pos.z, bx, bz) <= radius) {
      this.damagePlayer(damage);
    }
    if (this.beacon.active && dist2D(this.beacon.pos.x, this.beacon.pos.z, bx, bz) <= radius + 1) {
      this.damageBeacon(damage * 1.5);
    }
    if (
      this.companionEnabled &&
      this.companion.alive &&
      dist2D(this.companion.group.position.x, this.companion.group.position.z, bx, bz) <= radius
    ) {
      this.companion.takeDamage(damage, this.companionWorld);
    }
  }

  bossSummon(count) {
    const boss = this.boss;
    if (!boss) return;
    for (let i = 0; i < count; i++) {
      this.spawnEnemy(this.pickPersonality(), { x: boss.group.position.x, z: boss.group.position.z });
    }
    this.ui.toast('NEXUS-9 deployed reinforcements', 2200);
  }

  onBossPhase(phase) {
    this.ui.toast(`NEXUS-9 - PHASE ${phase}`, 2400);
    this.cameraRig.addShake(0.3);
    this.effects.shockwave(this.boss.group.position, 0xffa020, 8);
    this.effects.burst(this.boss.group.position.clone().setY(2.6), 0xffa020, 20, 9);
  }

  onBossDefeated() {
    if (this.bossDefeated) return;
    this.bossDefeated = true;
    this.score += CONFIG.boss.scoreValue;
    this.runStats.bossWin = true;
    this.runStats.xpEarned += CONFIG.progression.xpBossWin;
    this.progression.recordBossWin();
    this.cameraRig.addShake(0.5);
    this.effects.shockwave(this.boss.group.position, 0xffffff, 12);
    for (let i = 0; i < 5; i++) {
      this.effects.burst(
        this.boss.group.position.clone().setY(1 + Math.random() * 2.5),
        0xffce54,
        18,
        10
      );
    }
    this.ui.toast('NEXUS-9 DESTROYED', 3200);
  }

  damageBoss(amount, hitPos) {
    const boss = this.boss;
    if (!boss || !boss.active || boss.dead) return;
    const died = boss.takeDamage(amount);
    this.runStats.damageDealt += amount;
    this.effects.burst(hitPos, died ? 0xffffff : 0xffc22a, died ? 26 : 6, died ? 9 : 4);
    this.cameraRig.addShake(died ? 0.3 : 0.04);
  }

  // ================= companion =================

  updateCompanion(dt) {
    if (!this.companionEnabled || !this.companion.active) return;
    this._companionTargets.length = 0;
    if (this.boss && this.boss.active && !this.boss.dead) this._companionTargets.push(this.boss);
    for (const enemy of this.enemies) this._companionTargets.push(enemy);
    this.companion.update(dt, this.companionWorld);
    const down = this.companion.downTimer > 0;
    this.ui.setCompanion({
      ratio: this.companion.hp / CONFIG.companion.hp,
      state: down ? 'REBOOTING' : 'ONLINE',
      down,
    });
  }

  companionShoot(target) {
    const origin = new THREE.Vector3(
      this.companion.group.position.x,
      this.companion.group.position.y,
      this.companion.group.position.z
    );
    const isBoss = target === this.boss;
    const targetY = isBoss ? 2.6 : 1.2;
    const dir = new THREE.Vector3(
      target.group.position.x - origin.x,
      targetY - origin.y,
      target.group.position.z - origin.z
    ).normalize();
    this.effects.spawnProjectile(origin, dir, 0x45e0ff, CONFIG.companion.damage, 'companion');
    this.effects.burst(origin, 0x45e0ff, 3, 2);
  }

  companionHeal(amount) {
    const p = this.player;
    if (!p.alive) return;
    p.hp = Math.min(p.maxHp, p.hp + amount);
    this.runStats.companionHeals += 1;
    this.effects.burst(new THREE.Vector3(p.pos.x, p.pos.y + 1.2, p.pos.z), 0x54ff9a, 12, 5);
  }

  // ================= beacon (protect missions) =================

  _buildBeacon() {
    const group = new THREE.Group();
    const mats = {
      base: new THREE.MeshStandardMaterial({ color: 0x2b2f39, roughness: 0.6, metalness: 0.4 }),
      core: new THREE.MeshStandardMaterial({
        color: 0x082431,
        emissive: 0x45e0ff,
        emissiveIntensity: 1.8,
        roughness: 0.3,
      }),
      ring: new THREE.MeshBasicMaterial({ color: 0x45e0ff, transparent: true, opacity: 0.8 }),
    };
    const box = (w, h, d, mat, y) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.y = y;
      mesh.castShadow = true;
      group.add(mesh);
      return mesh;
    };
    box(2, 0.5, 2, mats.base, 0.25);
    box(0.7, 2.2, 0.7, mats.base, 1.5);
    box(0.28, 1.7, 0.28, mats.core, 1.6);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.06, 8, 32), mats.ring);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 2.9;
    group.add(ring);

    group.position.set(0, 0, 6);
    group.visible = false;
    this.scene.add(group);

    this.beacon = {
      group,
      mats,
      ring,
      hp: 260,
      maxHp: 260,
      active: false,
      pos: group.position,
      flashTimer: 0,
    };
  }

  spawnBeacon() {
    this.beacon.maxHp = 260 + this._beaconBonus;
    this.beacon.hp = this.beacon.maxHp;
    this.beacon.active = true;
    this.beacon.flashTimer = 0;
    this.beacon.group.visible = true;
    this.beacon.group.position.set(0, 0, 6);
    this._beaconMinRatio = 1;
    this.ui.toast(
      this._beaconBonus > 0
        ? `Protect the reinforced beacon (+${this._beaconBonus} HP)!`
        : 'Protect the power beacon!',
      2600
    );
    this.effects.shockwave(this.beacon.pos, 0x45e0ff, 6);
  }

  deactivateBeacon() {
    if (!this.beacon) return;
    this.beacon.active = false;
    this.beacon.group.visible = false;
  }

  damageBeacon(amount) {
    const b = this.beacon;
    if (!b.active) return;
    b.hp = Math.max(0, b.hp - amount);
    b.flashTimer = 0.25;
    if (b.maxHp > 0) this._beaconMinRatio = Math.min(this._beaconMinRatio, b.hp / b.maxHp);
    this.effects.burst(new THREE.Vector3(b.pos.x, 2.2, b.pos.z), 0xff4d4d, 6, 4);
    this.cameraRig.addShake(0.04);
    if (b.hp <= 0) this.ui.toast('Beacon destroyed!', 2500);
  }

  updateBeacon(dt) {
    const b = this.beacon;
    if (!b.active) return;
    b.ring.rotation.z += dt * 1.6;
    b.mats.core.emissiveIntensity = 1.6 + Math.sin(this.elapsed * 4) * 0.3;
    if (b.flashTimer > 0) {
      b.flashTimer = Math.max(0, b.flashTimer - dt);
      b.mats.base.emissive.setHex(0xff3333);
      b.mats.base.emissiveIntensity = b.flashTimer * 4;
    } else if (b.mats.base.emissiveIntensity !== 0) {
      b.mats.base.emissive.setHex(0x000000);
      b.mats.base.emissiveIntensity = 0;
    }
  }

  // ================= adaptive difficulty =================

  updateDirector(dt) {
    if (this.mode === 'survival') {
      this.waveTimer -= dt;
      if (this.waveTimer <= 0) {
        this.waveTimer = 30;
        this.wave += 1;
        this.director.setWave(this.wave);
        this.ui.toast(`WAVE ${this.wave}`, 2000);
      }
    }
    const beforeSample = this.director.sampleTimer;
    this.director.update(dt, {
      hpRatio: this.player.hp / this.player.maxHp,
      killsDelta: this._dirKills,
      deaths: this.runStats.deaths,
      damageTakenDelta: this._dirDamage,
      time: this.matchElapsed,
    });
    if (this.director.sampleTimer < beforeSample) {
      this._dirKills = 0;
      this._dirDamage = 0;
    }
    this.director.tick(dt);
  }

  // ================= story campaign systems =================

  _buildCorePickups() {
    this._corePickupList = [];
    this._coreMaterials = {};
    const geo = new THREE.OctahedronGeometry(0.34, 0);
    for (const [type, info] of Object.entries(CORE_TYPES)) {
      this._coreMaterials[type] = new THREE.MeshStandardMaterial({
        color: info.color,
        emissive: info.color,
        emissiveIntensity: 1.3,
        roughness: 0.3,
        metalness: 0.2,
      });
    }
    for (let i = 0; i < 8; i++) {
      const mesh = new THREE.Mesh(geo, this._coreMaterials.ember);
      mesh.visible = false;
      mesh.position.y = 0.9;
      this.scene.add(mesh);
      this._corePickupList.push({ mesh, active: false, type: 'ember', phase: i * 0.7 });
    }
  }

  _spawnCorePickup(type, x, z) {
    if (!CORE_TYPES[type] || !this._corePickupList) return;
    const slot = this._corePickupList.find((p) => !p.active);
    if (!slot) return;
    slot.active = true;
    slot.type = type;
    slot.mesh.material = this._coreMaterials[type];
    slot.mesh.position.set(x, 0.9, z);
    slot.mesh.rotation.set(0, 0, 0);
    slot.mesh.visible = true;
  }

  _clearCorePickups() {
    if (!this._corePickupList) return;
    for (const slot of this._corePickupList) {
      slot.active = false;
      slot.mesh.visible = false;
    }
  }

  updateCorePickups(dt) {
    if (!this._corePickupList) return;
    const p = this.player;
    for (const slot of this._corePickupList) {
      if (!slot.active) continue;
      slot.phase += dt * 3;
      slot.mesh.rotation.y += dt * 2.4;
      slot.mesh.position.y = 0.9 + Math.sin(slot.phase) * 0.15;
      if (!p.alive) continue;
      if (dist2D(slot.mesh.position.x, slot.mesh.position.z, p.pos.x, p.pos.z) <= 1.6) {
        const info = CORE_TYPES[slot.type];
        slot.active = false;
        slot.mesh.visible = false;
        this.cores[slot.type] = (this.cores[slot.type] || 0) + 1;
        this.runStats.cores += 1;
        this.ui.setCores(this.cores);
        this.effects.burst(
          new THREE.Vector3(slot.mesh.position.x, 1.2, slot.mesh.position.z),
          info.color,
          10,
          5
        );
        this.ui.toast(`${info.name} collected (${this.cores[slot.type]} ${slot.type.toUpperCase()})`, 1800);
      }
    }
  }

  _buildClueMarkers() {
    this._clueMarkerList = [];
    const ringGeo = new THREE.TorusGeometry(1.0, 0.09, 8, 28);
    const coreGeo = new THREE.OctahedronGeometry(0.32, 0);
    for (let i = 0; i < 2; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x45e0ff, transparent: true, opacity: 0.85 });
      const ring = new THREE.Mesh(ringGeo, mat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.12;
      const core = new THREE.Mesh(coreGeo, mat);
      core.position.y = 1.5;
      const group = new THREE.Group();
      group.add(ring);
      group.add(core);
      group.visible = false;
      this.scene.add(group);
      this._clueMarkerList.push({ group, ring, core, mat, active: false, x: 0, z: 0 });
    }
  }

  _clearClueMarkers() {
    if (!this._clueMarkerList) return;
    for (const marker of this._clueMarkerList) {
      marker.active = false;
      marker.group.visible = false;
    }
  }

  _beginClues() {
    this._cluesDone = false;
    this.clueState = { eraIndex: 0, foundInEra: 0, collected: 0, entries: [] };
    this._spawnClueEra(0);
    this.ui.toast(CLUE_ERAS[0].name, 2600);
    this.ui.companionSay('Four time periods, two clues each. Step into the glowing echoes.', 4800);
  }

  _spawnClueEra(eraIndex) {
    const era = CLUE_ERAS[eraIndex];
    if (!era || !this.clueState) return;
    this.clueState.eraIndex = eraIndex;
    this.clueState.foundInEra = 0;
    this.ui.setEraTint(era.tint);
    this.ui.setClues({
      eraName: era.name,
      found: 0,
      total: era.clues.length,
      entries: this.clueState.entries,
    });
    for (let i = 0; i < this._clueMarkerList.length; i++) {
      const marker = this._clueMarkerList[i];
      const clue = era.clues[i];
      if (!clue || i >= 2) {
        marker.active = false;
        marker.group.visible = false;
        continue;
      }
      marker.active = true;
      marker.x = clue.x;
      marker.z = clue.z;
      marker.group.position.set(clue.x, 0, clue.z);
      marker.group.visible = true;
      marker.mat.color.setHex(i === 0 ? 0x45e0ff : 0xffc94a);
    }
  }

  updateClues(dt) {
    if (!this._clueMarkerList || !this.clueState || this._cluesDone) return;
    const mission = this.missions?.current;
    if (!mission || mission.type !== 'clues') return;
    const era = CLUE_ERAS[this.clueState.eraIndex];
    if (!era) return;
    const p = this.player;
    for (let i = 0; i < this._clueMarkerList.length; i++) {
      const marker = this._clueMarkerList[i];
      if (!marker.active) continue;
      marker.ring.rotation.z += dt * 1.5;
      marker.core.rotation.y += dt * 2.2;
      marker.core.position.y = 1.5 + Math.sin(this.elapsed * 3 + i) * 0.18;
      if (!p.alive) continue;
      if (dist2D(p.pos.x, p.pos.z, marker.x, marker.z) > 1.7) continue;

      const clue = era.clues[i];
      marker.active = false;
      marker.group.visible = false;
      if (clue) {
        this.clueState.entries.push({
          eraId: era.id,
          eraName: era.name,
          title: clue.title,
          text: clue.text,
        });
        this.clueState.collected += 1;
      }
      this.clueState.foundInEra += 1;
      this.effects.burst(new THREE.Vector3(marker.x, 1.4, marker.z), 0x45e0ff, 12, 5);
      if (clue) {
        this.ui.toast(`CLUE: ${clue.title}`, 2400);
        this.ui.companionSay(`Clue logged: ${clue.title}. ${clue.text}`, 5400);
      }

      if (this.clueState.foundInEra >= era.clues.length) {
        const nextEra = this.clueState.eraIndex + 1;
        if (nextEra >= CLUE_ERAS.length) {
          this._cluesDone = true;
          this._clearClueMarkers();
          this.ui.toast('All 8 clues collected - connect the evidence', 2800);
        } else {
          this._spawnClueEra(nextEra);
          this.ui.toast(CLUE_ERAS[nextEra].name, 2600);
          this.effects.shockwave(this.player.pos, 0x45e0ff, 7);
        }
      } else {
        this.ui.setClues({
          eraName: era.name,
          found: this.clueState.foundInEra,
          total: era.clues.length,
          entries: this.clueState.entries,
        });
      }
      break;
    }
  }

  _clueInfo() {
    if (!this.clueState) return undefined;
    const era = CLUE_ERAS[this.clueState.eraIndex] || CLUE_ERAS[CLUE_ERAS.length - 1];
    return {
      eraName: era.name,
      found: this.clueState.foundInEra,
      total: 2,
      collected: this.clueState.collected,
      grandTotal: 8,
    };
  }

  updateResource(dt) {
    const res = this.resource;
    if (!res || !res.active || this.mode !== 'story') return;
    const move = this.controls.getMove();
    const drain = res.cfg.drain + (move.moving && move.run ? res.cfg.runDrain : 0);
    res.value = Math.max(0, res.value - drain * dt);
    this.ui.setResource({
      label: res.cfg.label,
      ratio: res.value / res.cfg.max,
      value: res.value,
    });
  }

  _evalOptional() {
    if (this.mode !== 'story') return false;
    const cfg = storyLevelConfig(this.storyLevel);
    const id = cfg.optional?.id;
    const rs = this.runStats;
    if (id === 'no_damage') return rs.damageTaken === 0;
    if (id === 'beacon_half') {
      if (rs.missions.some((m) => m.completed && m.type === 'protect')) {
        return this._beaconMinRatio > 0.5;
      }
      return (
        this.missions?.current?.type === 'protect' &&
        this.beacon.active &&
        this.beacon.hp > 0 &&
        this._beaconMinRatio > 0.5
      );
    }
    if (id === 'theory_first_try') {
      return this._theoryAttempts === 0 && rs.decisions.some((d) => d.decision === 'lab_theory');
    }
    if (id === 'oxygen_left') return !!this.resource && this.resource.value >= 40;
    if (id === 'no_deaths') return rs.deaths === 0;
    return false;
  }

  _updateOptionalHud() {
    if (this.mode !== 'story') return;
    const cfg = storyLevelConfig(this.storyLevel);
    const done = this._evalOptional();
    this.runStats.optionalDone = done;
    const key = `${cfg.optional.id}:${done ? 1 : 0}`;
    if (key === this._optionalCache) return;
    this._optionalCache = key;
    this.ui.setObjectiveOptional(cfg.optional.text, done);
  }

  _openDecision(mission) {
    const d = mission.decision;
    if (!d) return;
    this._pendingDecision = { ...d, missionTitle: mission.title, level: this.storyLevel };
    this.state = 'decision';
    this.controls.setEnabled(false);
    this.controls.releaseLock();
    this.ui.showDecision({
      kicker: `LEVEL ${this.storyLevel} · DECISION`,
      title: d.title || mission.title,
      question: d.question,
      detail: d.detail || '',
      options: d.options.map((o) => ({ id: o.id, label: o.label, detail: o.detail || '' })),
      feedback: '',
      disabledIds: [],
    });
  }

  _openFusionDecision(mission) {
    const recipes = craftableRecipes(this.cores);
    const options = recipes.map((recipe) => {
      const owned = this.progression.hasUpgrade(recipe.id);
      const cost = recipe.cores.map((c) => c.toUpperCase()).join(' + ');
      return {
        id: recipe.id,
        label: `${recipe.name}${owned ? ' (owned)' : ''}`,
        detail: `${recipe.desc} Cost: ${cost}.${owned ? ' Owned: fuse again for +40 XP.' : ' Unlocks permanently.'}`,
      };
    });
    this._pendingDecision = {
      id: 'fusion',
      kind: 'fusion',
      missionTitle: mission.title,
      level: this.storyLevel,
    };
    this.state = 'decision';
    this.controls.setEnabled(false);
    this.controls.releaseLock();
    this.ui.showDecision({
      kicker: `LEVEL ${this.storyLevel} · FUSION LAB`,
      title: mission.title,
      question: 'Pick a compatible core pair to fuse:',
      detail: `Cores held: EM ${this.cores.ember} · AR ${this.cores.arc} · VO ${this.cores.void}`,
      options,
      feedback: '',
      disabledIds: [],
    });
  }

  _closeDecision() {
    this._pendingDecision = null;
    this.ui.hideDecision();
    this.state = 'playing';
    this.controls.setEnabled(true);
    if (!IS_TOUCH) this.controls.requestLock();
  }

  handleDecisionChoice(choiceId) {
    const pending = this._pendingDecision;
    if (!pending || this.state !== 'decision') return;

    if (pending.kind === 'theory') {
      const opt = (pending.options || []).find((o) => o.id === choiceId);
      if (!opt) return;
      if (choiceId === pending.correct) {
        const attempts = this._theoryAttempts;
        this.runStats.decisions.push({
          level: this.storyLevel,
          decision: pending.id,
          choice: choiceId,
          outcome:
            attempts === 0
              ? 'solved first try'
              : `solved after ${attempts} retry${attempts > 1 ? 's' : ''}`,
        });
        this._closeDecision();
        this.missions.resolveDecision();
        this.ui.toast('THEORY CONFIRMED', 2400);
        this.effects.shockwave(this.player.pos, 0x54ff9a, 6);
      } else {
        this._theoryAttempts += 1;
        this.ui.decisionFeedback(
          opt.hint || 'That does not match the evidence. Re-read the clues and try again.',
          [choiceId]
        );
      }
      return;
    }

    if (pending.kind === 'fusion') {
      const recipe = UPGRADES.find((u) => u.id === choiceId);
      if (!recipe) return;
      const canCraft = craftableRecipes(this.cores).some((r) => r.id === recipe.id);
      if (!canCraft) return;
      spendCores(this.cores, recipe.cores);
      const owned = this.progression.hasUpgrade(recipe.id);
      if (owned) {
        this.runStats.xpEarned += 40;
        this.ui.toast(`${recipe.name} refined (+40 XP)`, 2400);
      } else {
        this.progression.unlockUpgrade(recipe.id);
        this.upgrades.add(recipe.id);
        this.runStats.upgrades.push(recipe.id);
        if (recipe.id === 'nano_plating') {
          this.player.maxHp += 15;
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + 15);
        }
        this.ui.toast(`UPGRADE UNLOCKED: ${recipe.name}`, 2800);
      }
      this.runStats.decisions.push({
        level: this.storyLevel,
        decision: 'fusion',
        choice: recipe.id,
        outcome: `${recipe.name}${owned ? ' (refined)' : ' unlocked'}`,
      });
      this.fusionsDone += 1;
      this.ui.setCores(this.cores);
      this.effects.shockwave(this.player.pos, 0xffc94a, 7);
      this._closeDecision();
      this.missions.resolveDecision();
      return;
    }

    // Branch decision (effects change later steps of the level).
    const opt = (pending.options || []).find((o) => o.id === choiceId);
    if (!opt) return;
    const effects = opt.effects || {};
    if (effects.beaconBonusHp) this._beaconBonus += effects.beaconBonusHp;
    if (effects.oxygen && this.resource) {
      this.resource.value = Math.min(
        this.resource.cfg.max,
        this.resource.value + effects.oxygen
      );
      this.ui.setResource({
        label: this.resource.cfg.label,
        ratio: this.resource.value / this.resource.cfg.max,
        value: this.resource.value,
      });
    }
    if (effects.extraEnemies) this._extraNextSpawns += effects.extraEnemies;
    if (opt.xp) this.runStats.xpEarned += opt.xp;
    this.runStats.decisions.push({
      level: this.storyLevel,
      decision: pending.id,
      choice: choiceId,
      outcome: opt.outcome || opt.label,
    });
    this.ui.toast(opt.outcome || opt.label, 2800);
    this._closeDecision();
    this.missions.resolveDecision();
  }

  // ================= missions =================

  updateMissions(dt) {
    if (this.mode === 'story' && this.resource?.active && this.resource.value <= 0) {
      this.ui.setResource({ label: this.resource.cfg.label, ratio: 0, value: 0 });
      this.endMatch(false, 'oxygen');
      return;
    }
    const mm = this.missions;
    if (!mm) return;
    const mission = mm.current;
    if (!mission) return;

    const ctx = {
      beaconHp: this.beacon.active ? this.beacon.hp : undefined,
      beaconMax: this.beacon.maxHp,
      bossDefeated: this.bossDefeated,
      bossRatio: this.boss ? this.boss.hpRatio : 0,
      cluesDone: this._cluesDone,
      clueInfo: this._clueInfo(),
      coresCollected: this.runStats.cores,
      fusions: this.fusionsDone,
    };
    const result = mm.update(dt, ctx);

    if (result?.complete) {
      this.finishMission(result.complete);
      return;
    }
    if (result?.failed) {
      this.endMatch(false, result.reason || 'failed');
      return;
    }
    if (mm.failed && !mm.completed) {
      this.endMatch(false, mission.noDeath ? 'no-death' : 'failed');
      return;
    }

    if (this.mode === 'story') this._updateOptionalHud();

    if (mission.type === 'boss' && this.boss && this.boss.active) {
      this.ui.setBoss({
        name: this.boss.name,
        ratio: this.boss.hpRatio,
        phase: this.boss.phase,
      });
    } else if (mission.type !== 'boss') {
      this.ui.setBoss(null);
    }

    const progress = mm.progress(ctx);
    if (progress) {
      this.ui.setObjective({
        label: mm.labelFor(),
        title: mission.title,
        text: progress.text,
        frac: progress.frac,
      });
    }
  }

  finishMission(mission) {
    this.runStats.xpEarned += mission.xp || 0;
    this.progression.completeMission(1);
    this.runStats.missions.push({
      type: mission.type,
      title: mission.title,
      xp: mission.xp || 0,
      completed: true,
    });
    if (mission.noDeath && this.runStats.deaths === 0) this.runStats.noDeathMission = true;
    if (mission.type === 'protect') this.runStats.protectSuccess = true;
    if (mission.type === 'protect') this.deactivateBeacon();
    if (mission.type === 'clues') {
      this._cluesDone = true;
      this._clearClueMarkers();
      this.ui.setClues(null);
      this.ui.setEraTint(null);
    }
    if (mission.type === 'collectCores' || mission.type === 'fuse') {
      this._clearCorePickups();
    }

    this.effects.shockwave(this.player.pos, 0x54ff9a, 6);
    this.cameraRig.addShake(0.12);

    const next = this.missions.startNext();
    if (next) {
      this.ui.toast(`Mission clear: ${mission.title}`, 2400);
      this.startMission(next);
    } else {
      this.endMatch(true, 'complete');
    }
  }

  // ================= hit dispatch =================

  findProjectileTarget(pos, projectile) {
    const friendly = projectile.owner === 'player' || projectile.owner === 'companion';

    if (friendly) {
      const boss = this.boss;
      if (boss && boss.active && !boss.dead) {
        const d = dist2D(pos.x, pos.z, boss.group.position.x, boss.group.position.z);
        if (d < CONFIG.boss.radius + 0.3 && pos.y < 5.5) return { type: 'boss' };
      }
      for (const enemy of this.enemies) {
        if (!enemy.active || enemy.dead) continue;
        if (dist2D(pos.x, pos.z, enemy.group.position.x, enemy.group.position.z) < 0.95) {
          return { type: 'enemy', enemy };
        }
      }
      return null;
    }

    if (this.player.alive) {
      const d = dist2D(pos.x, pos.z, this.player.pos.x, this.player.pos.z);
      if (d < 0.75 && pos.y < 2.3 && pos.y > 0.05) return { type: 'player' };
    }
    if (
      this.companionEnabled &&
      this.companion.alive &&
      dist2D(pos.x, pos.z, this.companion.group.position.x, this.companion.group.position.z) < 0.7
    ) {
      return { type: 'companion' };
    }
    if (this.beacon.active) {
      const d = dist2D(pos.x, pos.z, this.beacon.pos.x, this.beacon.pos.z);
      if (d < 1.3 && pos.y < 4) return { type: 'beacon' };
    }
    return null;
  }

  applyProjectileHit(victim, damage, pos, projectile) {
    if (victim.type === 'enemy') {
      if (projectile.owner === 'player') this.runStats.shotsHit += 1;
      this.damageEnemy(victim.enemy, damage, pos);
    } else if (victim.type === 'boss') {
      if (projectile.owner === 'player') this.runStats.shotsHit += 1;
      this.damageBoss(damage, pos);
    } else if (victim.type === 'player') {
      this.damagePlayer(damage);
    } else if (victim.type === 'companion') {
      if (this.companionEnabled) this.companion.takeDamage(damage, this.companionWorld);
    } else if (victim.type === 'beacon') {
      this.damageBeacon(damage);
    }
  }

  // ================= match timer & HUD =================

  updateMatchTimer(dt) {
    this.matchElapsed += dt;
    if (this.modeCfg.seconds <= 0) return;

    this.matchTimeLeft -= dt;
    if (this.matchTimeLeft <= 0) {
      this.matchTimeLeft = 0;
      if (this.mode === 'multiplayer') this.endMatch(null, 'time');
      else this.endMatch(true, 'time');
    }
  }

  updateHUD() {
    const p = this.player;
    const pendingXp = this.progression.xp + this.runStats.xpEarned;
    const info = levelProgress(pendingXp);
    const time = this.modeCfg.seconds > 0
      ? formatTime(this.matchTimeLeft)
      : formatTime(this.matchElapsed);
    this.ui.updateHUD({
      hp: p.hp,
      maxHp: p.maxHp,
      score: this.score,
      kills: this.kills,
      time,
      online: 1 + this.remote.size,
      conn: this.connStatus,
      xp: pendingXp,
      level: info.level,
    });
    if (info.level > this._lastPendingLevel) {
      this.ui.toast(`LEVEL UP! Level ${info.level}`, 2200);
    }
    this._lastPendingLevel = info.level;

    const progress = {};
    for (const kind of ['melee', 'projectile', 'special']) {
      const total = CONFIG.combat[kind].cooldown;
      progress[kind] = 1 - clamp(p.cooldowns[kind] / total, 0, 1);
    }
    this.ui.setCooldowns(progress);
  }

  syncNetwork() {
    const p = this.player;
    const anim = !p.alive ? 'dead' : p.actionAnim > 0 ? p.actionKind : p.anim;
    this.net.sendState(p.pos, p.yaw, p.hp, anim);
  }

  // ================= multiplayer remotes =================

  handleWelcome(msg) {
    for (const id of [...this.remote.keys()]) this.removeRemote(id);
    for (const [id, data] of Object.entries(msg.players || {})) {
      if (id === msg.id) continue;
      this.addRemote(id, data);
    }
    if (msg.id) {
      this.progression.bindPlayer(this.ensurePlayerKey());
      this.progression.fetchServerProfile().then(() => {
        this.ui.refreshProfile({
          level: this.progression.level,
          xp: this.progression.xp,
          bossWins: this.progression.bossWins,
          unlockedLevel: this.progression.storyChapter,
          completedLevels: this.progression.completedLevels,
        });
      });
    }
  }

  remotePalette(id) {
    let sum = 0;
    for (const ch of id) sum += ch.charCodeAt(0);
    return CONFIG.heroes[sum % CONFIG.heroes.length];
  }

  addRemote(id, data) {
    if (this.remote.has(id) || id === this.net.id) return;
    const model = new HeroModel(this.remotePalette(id), { healthBar: true });
    this.scene.add(model.group);
    const pos = data?.p ?? [0, 0, 0];
    model.group.position.set(pos[0], pos[1], pos[2]);
    model.group.rotation.y = data?.r ?? 0;
    model.setHealthRatio((data?.hp ?? 100) / 100);
    this.remote.set(id, {
      model,
      target: new THREE.Vector3(pos[0], pos[1], pos[2]),
      yaw: data?.r ?? 0,
      hp: data?.hp ?? 100,
      name: data?.n ?? 'Hero',
      lastAnim: 'idle',
    });
  }

  removeRemote(id) {
    const r = this.remote.get(id);
    if (!r) return;
    this.scene.remove(r.model.group);
    r.model.dispose();
    this.remote.delete(id);
  }

  handleRemoteState(msg) {
    let r = this.remote.get(msg.id);
    if (!r) {
      if (msg.id === this.net.id) return;
      if (this.mode !== 'multiplayer' || this.state !== 'playing') return;
      this.addRemote(msg.id, { p: msg.p, r: msg.r, hp: msg.hp, a: msg.a });
      r = this.remote.get(msg.id);
      if (!r) return;
    }
    r.target.set(msg.p[0], msg.p[1], msg.p[2]);
    r.yaw = msg.r;
    r.hp = msg.hp;
    r.model.setHealthRatio(msg.hp / 100);
    if (msg.a !== r.lastAnim) {
      if (msg.a !== 'dead') r.model.setDead(false);
      r.model.applyNetworkAnim(msg.a);
      r.lastAnim = msg.a;
    }
  }

  handlePvpHit(msg) {
    const victim = this.remote.get(msg.victim);
    if (victim) {
      this.effects.burst(
        new THREE.Vector3(victim.target.x, 1.3, victim.target.z),
        0x3fb6ff,
        10,
        5
      );
      victim.model.play('hurt');
    }
    if (msg.victim === this.net.id) {
      // Server-validated hit on us: apply damage locally (invulnerability respected).
      this.damagePlayer(msg.damage);
    } else if (msg.attacker === this.net.id) {
      const gain = Math.max(0, Number(msg.score_gain) || 0);
      if (gain > 0) this.score += gain;
      this.ui.toast(
        `Hit ${victim?.name ?? 'player'} for ${msg.damage}${gain > 0 ? ` (+${gain})` : ''}`,
        1200
      );
    }
  }

  updateRemotes(dt) {
    for (const r of this.remote.values()) {
      const g = r.model.group;
      g.position.x = damp(g.position.x, r.target.x, CONFIG.net.interpolateLambda, dt);
      g.position.y = damp(g.position.y, r.target.y, CONFIG.net.interpolateLambda, dt);
      g.position.z = damp(g.position.z, r.target.z, CONFIG.net.interpolateLambda, dt);
      g.rotation.y = dampAngle(g.rotation.y, r.yaw, CONFIG.net.interpolateLambda, dt);
      r.model.update(dt);
      r.model.billboard(this.camera);
    }
  }

  // ================= friends rooms =================

  _clearRemotes() {
    for (const id of [...this.remote.keys()]) this.removeRemote(id);
  }

  _returnRoomToLobby() {
    if (!this.net.roomSession) {
      this.startMatch(
        this.playerName,
        this.ui.selectedHero,
        this.mode,
        this.companionEnabled,
        this.mode === 'story' ? this.storyLevel : null
      );
      return;
    }
    const room = this.ui.room;
    const youId = this._roomYouId || this.net.id;
    if (room?.host_id && room.host_id === youId) {
      this.net.resetRoom();
      this.quitToMenu();
    } else {
      this.ui.toast('Waiting for the host to return the room to the lobby', 2400);
    }
  }

  handleRoomJoined(msg) {
    this._roomYouId = msg.you_id;
    this._clearRemotes();
    this.ui.setRoom(msg.room, msg.you_id);
    this.ui.setRoomError('');
    if (this.state !== 'menu') this.quitToMenu();
    this.ui.toast(`Room ${msg.code} - share this code with friends`, 2800);
  }

  handleRoomRejoined(msg) {
    this._roomYouId = msg.you_id;
    this._clearRemotes();
    this.ui.setRoom(msg.room, msg.you_id);
    this.ui.setRoomError('');
    if (msg.room && msg.room.phase === 'playing') {
      this.startRoomMatch(msg.room);
    } else {
      if (this.state !== 'menu') this.quitToMenu();
      this.ui.toast(`Reconnected to room ${msg.code}`, 2200);
    }
  }

  handleRoomUpdate(msg) {
    const room = msg.room;
    if (!room) return;
    this.ui.setRoom(room, this._roomYouId || this.net.id);
    if (
      this.mode === 'multiplayer' &&
      this._roomMatchActive &&
      room.phase === 'lobby' &&
      this.state !== 'menu'
    ) {
      this.quitToMenu();
      this.ui.toast('Room returned to lobby', 2000);
    }
    if (this.state === 'menu' && this.ui.selectedMode !== 'multiplayer') {
      this.ui.selectMode('multiplayer');
    }
  }

  handleRoomLeft() {
    this.ui.setRoom(null);
    this.ui.setRoomError('');
    if (this._roomMatchActive || this.state !== 'menu') this.quitToMenu();
    this.ui.toast('Left the room', 1800);
  }

  handleRoomKicked() {
    this.ui.setRoom(null);
    this.ui.setRoomError('');
    if (this._roomMatchActive || this.state !== 'menu') this.quitToMenu();
    this.ui.toast('Removed from the room by the host', 2600);
  }

  handleRoomClosed() {
    this.ui.setRoom(null);
    this._roomYouId = null;
    if (this._roomMatchActive || this.state !== 'menu') this.quitToMenu();
    this.ui.toast('Room closed', 2200);
  }

  handleRoomError(msg) {
    const text = msg?.message || 'Room request failed';
    this.ui.setRoomError(text);
    if (msg?.action === 'reconnect_room' || msg?.code === 'reconnect_failed') {
      this.ui.setRoom(null);
      if (this._roomMatchActive && (msg?.code === 'room_not_found' || msg?.code === 'reconnect_failed')) {
        this.quitToMenu();
      }
    }
    this.ui.toast(text, 2600);
  }

  handleSessionReplaced() {
    this.ui.setRoom(null);
    if (this._roomMatchActive || this.state !== 'menu') this.quitToMenu();
    this.ui.toast('This room session was opened in another tab', 2800);
  }

  handleMatchStart(msg) {
    this.startRoomMatch(msg);
  }

  startRoomMatch(payload) {
    const youId = this.net.id || this._roomYouId;
    this._roomYouId = youId;
    const players = payload.players || [];
    const spawnPoints = payload.spawn_points || [];
    const me = players.find((p) => p.id === youId);
    const spawn = me ? spawnPoints[me.spawn] || [0, 0, 0] : [0, 0, 0];
    const displayName = me?.name || this.playerName || 'Hero';
    this._roomMatchActive = true;
    this.startMatch(displayName, this.ui.selectedHero, 'multiplayer', false, null, { spawn });
    for (const p of players) {
      if (p.id === youId) continue;
      const sp = spawnPoints[p.spawn] || [0, 0, 0];
      const existing = this.remote.get(p.id);
      if (existing) {
        existing.target.set(sp[0], sp[1], sp[2]);
        existing.model.group.position.set(sp[0], sp[1], sp[2]);
        existing.name = p.name;
        existing.hp = 100;
        existing.lastAnim = 'idle';
        existing.model.setHealthRatio(1);
      } else {
        this.addRemote(p.id, { p: sp, n: p.name, hp: 100, r: 0 });
      }
    }
  }

  // ================= misc =================

  // Stable per-browser key so progress saved in SQLite survives reconnects.
  ensurePlayerKey() {
    let key = localStorage.getItem(PLAYER_KEY_STORAGE);
    if (!key) {
      key = `local-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(PLAYER_KEY_STORAGE, key);
    }
    return key;
  }

  onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }
}

function formatTime(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const rest = String(s % 60).padStart(2, '0');
  return `${m}:${rest}`;
}
