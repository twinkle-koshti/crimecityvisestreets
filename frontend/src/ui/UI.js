import { CONFIG, IS_TOUCH } from '../config.js';
import { levelProgress } from '../core/Progression.js';
import { STORY_LEVELS, MAX_STORY_LEVEL } from '../core/Campaign.js';
import { renderRulebook, renderAiGuide, renderProgress } from './Codex.js';

const hex = (n) => '#' + n.toString(16).padStart(6, '0');

const heroChipStyle = (hero) => {
  const suit = hex(hero.suit);
  const accent = hex(hero.accent);
  const trim = hex(hero.trim);
  return {
    background: `linear-gradient(160deg, ${suit} 0%, ${trim} 60%, ${trim} 100%)`,
    boxShadow: `inset 0 0 0 2px ${accent}, 0 0 12px ${accent}66`,
  };
};

const SETTINGS_KEY = 'arena.settings.v1';
const DEFAULT_SETTINGS = {
  lookSensitivity: 1,
  screenShake: true,
  autoFollowCamera: true,
};

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    return {
      lookSensitivity: Math.min(2, Math.max(0.4, Number(saved.lookSensitivity) || 1)),
      screenShake: saved.screenShake !== false,
      autoFollowCamera: saved.autoFollowCamera !== false,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

// All DOM/menu/HUD handling lives here so game logic stays clean.
export class UI {
  constructor() {
    const $ = (id) => document.getElementById(id);
    this.el = {
      hud: $('hud'),
      menu: $('menu'),
      pause: $('pause'),
      gameover: $('gameover'),
      touch: $('touch'),
      timer: $('timer'),
      score: $('score'),
      kills: $('kills'),
      netPill: $('net-pill'),
      hpFill: $('hp-fill'),
      hpText: $('hp-text'),
      playerName: $('player-name'),
      heroChip: $('hero-chip'),
      onlineCount: $('online-count'),
      respawn: $('respawn-msg'),
      nameInput: $('name-input'),
      heroCards: $('hero-cards'),
      modeCards: $('mode-cards'),
      companionToggle: $('companion-toggle'),
      profileStrip: $('profile-strip'),
      objective: $('objective'),
      objectiveLabel: $('objective-label'),
      objectiveTitle: $('objective-title'),
      objectiveText: $('objective-text'),
      objectiveFill: $('objective-fill'),
      objectiveOptional: $('objective-optional'),
      bossbar: $('bossbar'),
      bossName: $('boss-name'),
      bossPhases: $('boss-phases'),
      bossFill: $('boss-fill'),
      levelChip: $('level-chip'),
      xpFill: $('xp-fill'),
      xpText: $('xp-text'),
      companionPanel: $('companion-panel'),
      companionState: $('companion-state'),
      companionHpFill: $('companion-hp-fill'),
      companionMsg: $('companion-msg'),
      gameoverTitle: $('gameover-title'),
      finalScore: $('final-score'),
      finalKills: $('final-kills'),
      finalTime: $('final-time'),
      finalXp: $('final-xp'),
      finalExtra: $('final-extra'),
      finalAchievements: $('final-achievements'),
      pauseObjective: $('pause-objective'),
      leaderboard: $('leaderboard'),
      toast: $('toast'),
      flash: $('flash'),
      vignette: $('vignette'),
      cd: { melee: $('cd-melee'), projectile: $('cd-projectile'), special: $('cd-special') },

      // Story campaign / RPG additions
      levelSelect: $('level-select'),
      levelCards: $('level-cards'),
      levelHint: $('level-hint'),
      resourceRow: $('resource-row'),
      resourceLabel: $('resource-label'),
      resourceFill: $('resource-fill'),
      resourceText: $('resource-text'),
      coresRow: $('cores-row'),
      clueLog: $('clue-log'),
      clueEra: $('clue-era'),
      clueEntries: $('clue-entries'),
      eraTint: $('era-tint'),
      rulebook: $('rulebook'),
      rulebookBody: $('rulebook-body'),
      aiguide: $('aiguide'),
      aiguideBody: $('aiguide-body'),
      progressScreen: $('progress-screen'),
      progressBody: $('progress-body'),
      settings: $('settings'),
      settingsBody: $('settings-body'),
      briefing: $('briefing'),
      briefingKicker: $('briefing-kicker'),
      briefingTitle: $('briefing-title'),
      briefingStory: $('briefing-story'),
      briefingObjectives: $('briefing-objectives'),
      briefingOptional: $('briefing-optional'),
      briefingReward: $('briefing-reward'),
      decision: $('decision'),
      decisionKicker: $('decision-kicker'),
      decisionTitle: $('decision-title'),
      decisionQuestion: $('decision-question'),
      decisionDetail: $('decision-detail'),
      decisionOptions: $('decision-options'),
      decisionFeedback: $('decision-feedback'),
      btnNext: $('btn-next'),
    };

    this.cb = {};
    this.selectedHero = 0;
    const savedMode = localStorage.getItem('arena.mode');
    this.selectedMode = CONFIG.modes[savedMode] ? savedMode : 'story';
    const savedCompanion = localStorage.getItem('arena.companion');
    this.companionOn =
      savedCompanion === null
        ? CONFIG.modes[this.selectedMode].companionDefault
        : savedCompanion === '1';
    this.settings = loadSettings();

    this.unlockedLevel = 1;
    this.completedLevels = new Set();
    this.selectedLevel = 1;

    this.name = localStorage.getItem('arena.name') || 'Hero';
    this._cache = {
      hp: -1,
      maxHp: -1,
      score: -1,
      kills: -1,
      time: '',
      online: -1,
      conn: '',
      xp: -1,
      level: -1,
      objective: '',
      boss: '',
      companion: '',
      resource: '',
      cores: '',
      clues: '',
    };
    this._toastTimer = null;
    this._compMsgTimer = null;
    this._rulebookBuilt = false;
    this._aiGuideBuilt = false;
    this._decisionDisabled = new Set();
    this._decisionHandler = null;

    this._buildModeCards();
    this._buildHeroCards();
    this._buildLevelCards();
    this.refreshProfile({ level: 1, xp: 0, bossWins: 0 });
    this.el.nameInput.value = this.name;
    this._syncCompanionToggle();
    this._syncLevelSelect();
  }

  _buildModeCards() {
    this.el.modeCards.innerHTML = '';
    for (const mode of Object.values(CONFIG.modes)) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'mode-card' + (mode.id === this.selectedMode ? ' selected' : '');
      card.dataset.mode = mode.id;
      card.innerHTML = `<b>${mode.name.toUpperCase()}</b><span>${mode.desc}</span>`;
      card.addEventListener('click', () => {
        this.selectedMode = mode.id;
        [...this.el.modeCards.children].forEach((c) =>
          c.classList.toggle('selected', c.dataset.mode === mode.id)
        );
        this.companionOn = mode.companionDefault;
        localStorage.setItem('arena.mode', mode.id);
        localStorage.setItem('arena.companion', this.companionOn ? '1' : '0');
        this._syncCompanionToggle();
        this._syncLevelSelect();
      });
      this.el.modeCards.appendChild(card);
    }

    this.el.companionToggle.addEventListener('change', () => {
      this.companionOn = this.el.companionToggle.checked;
      localStorage.setItem('arena.companion', this.companionOn ? '1' : '0');
    });
  }

  _syncCompanionToggle() {
    this.el.companionToggle.checked = this.companionOn;
  }

  _buildHeroCards() {
    CONFIG.heroes.forEach((hero, i) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'hero-card' + (i === 0 ? ' selected' : '');
      card.dataset.index = String(i);
      card.innerHTML = `
        <div class="hero-avatar"></div>
        <b>${hero.name}</b>
        <span>${['SCOUT', 'GUARDIAN', 'STRIKER'][i] ?? 'HERO'}</span>
      `;
      const avatar = card.querySelector('.hero-avatar');
      const styles = heroChipStyle(hero);
      avatar.style.background = styles.background;
      avatar.style.boxShadow = styles.boxShadow;
      card.addEventListener('click', () => {
        this.selectedHero = i;
        [...this.el.heroCards.children].forEach((c, ci) => c.classList.toggle('selected', ci === i));
      });
      this.el.heroCards.appendChild(card);
    });
  }

  _buildLevelCards() {
    this.el.levelCards.innerHTML = '';
    for (const lvl of STORY_LEVELS) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'level-card';
      card.dataset.level = String(lvl.level);
      card.innerHTML = `<b>${lvl.level}</b><span>${lvl.title}</span><em></em>`;
      card.addEventListener('click', () => {
        if (lvl.level > this.unlockedLevel) {
          this.toast(`Clear Level ${this.unlockedLevel} to unlock this level`);
          return;
        }
        this.selectedLevel = lvl.level;
        this._renderLevelCards();
      });
      this.el.levelCards.appendChild(card);
    }
    this._renderLevelCards();
  }

  _renderLevelCards() {
    [...this.el.levelCards.children].forEach((card) => {
      const lvl = Number(card.dataset.level);
      const locked = lvl > this.unlockedLevel;
      const done = this.completedLevels.has(lvl);
      card.classList.toggle('locked', locked);
      card.classList.toggle('done', done && !locked);
      card.classList.toggle('selected', lvl === this.selectedLevel && !locked);
      card.querySelector('em').textContent = locked ? 'LOCKED' : done ? 'CLEARED' : 'OPEN';
    });
    this.el.levelHint.textContent = `${this.completedLevels.size}/${MAX_STORY_LEVEL} cleared`;
  }

  _syncLevelSelect() {
    const isStory = this.selectedMode === 'story';
    this.el.levelSelect.classList.toggle('hidden', !isStory);
    if (isStory) {
      if (this.selectedLevel > this.unlockedLevel) this.selectedLevel = this.unlockedLevel;
      if (this.selectedLevel < 1) this.selectedLevel = 1;
      this._renderLevelCards();
    }
  }

  // Wire menu buttons once; Game provides the handlers.
  install({ onStart, onResume, onRestart, onQuit, onAgain, onMenu, onNext, onDecision, onDeploy, getProgress, onSettingsChange }) {
    this.cb = { onDecision, getProgress, onDeploy, onSettingsChange };
    const start = () => {
      const name = this.el.nameInput.value.trim().slice(0, 16) || 'Hero';
      this.name = name;
      localStorage.setItem('arena.name', name);
      const level = this.selectedMode === 'story' ? this.selectedLevel : null;
      onStart(name, this.selectedHero, this.selectedMode, this.companionOn, level);
    };
    document.getElementById('btn-start').addEventListener('click', start);
    this.el.nameInput.addEventListener('keydown', (e) => {
      if (e.code === 'Enter') start();
    });
    document.getElementById('btn-resume').addEventListener('click', onResume);
    document.getElementById('btn-restart').addEventListener('click', onRestart);
    document.getElementById('btn-quit').addEventListener('click', onQuit);
    document.getElementById('btn-again').addEventListener('click', onAgain);
    document.getElementById('btn-menu').addEventListener('click', onMenu);
    this.el.btnNext.addEventListener('click', () => {
      if (onNext) onNext();
    });

    document.getElementById('btn-rules').addEventListener('click', () => this.openRulebook());
    document.getElementById('btn-ai-guide').addEventListener('click', () => this.openAiGuide());
    document.getElementById('btn-progress').addEventListener('click', () => this.openProgress());
    document.getElementById('btn-settings').addEventListener('click', () => this.openSettings());
    document.getElementById('btn-rules-back').addEventListener('click', () => this.closeCodex());
    document.getElementById('btn-ai-back').addEventListener('click', () => this.closeCodex());
    document.getElementById('btn-progress-back').addEventListener('click', () => this.closeCodex());
    document.getElementById('btn-settings-back').addEventListener('click', () => this.closeCodex());
    document.getElementById('btn-deploy').addEventListener('click', () => {
      if (this.cb.onDeploy) this.cb.onDeploy();
    });
    this.cb.onSettingsChange?.(this.settings);
  }

  _show(name, visible) {
    this.el[name].classList.toggle('hidden', !visible);
  }

  hideAllOverlays() {
    ['rulebook', 'aiguide', 'progressScreen', 'settings', 'briefing', 'decision', 'pause'].forEach((name) =>
      this._show(name, false)
    );
    this.setEraTint(null);
    this.setClues(null);
    this.setResource(null);
    this.setCores(null);
    this.setObjectiveOptional(null);
    this._show('clueLog', false);
  }

  openRulebook() {
    if (!this._rulebookBuilt) {
      renderRulebook(this.el.rulebookBody);
      this._rulebookBuilt = true;
    }
    this._openCodex('rulebook');
  }

  openAiGuide() {
    if (!this._aiGuideBuilt) {
      renderAiGuide(this.el.aiguideBody);
      this._aiGuideBuilt = true;
    }
    this._openCodex('aiguide');
  }

  async openProgress() {
    this._openCodex('progressScreen');
    let data = {};
    try {
      data = (await this.cb.getProgress?.()) || {};
    } catch {
      data = {};
    }
    renderProgress(this.el.progressBody, data);
  }

  openSettings() {
    this._openCodex('settings');
    this._renderSettings();
  }

  _renderSettings() {
    const s = this.settings;
    this.el.settingsBody.innerHTML = `
      <section class="codex-sec settings-sec">
        <h3><span>01</span>Camera &amp; Feedback</h3>
        <p>These preferences are stored only in this browser. They do not affect multiplayer fairness or server-side values.</p>
        <label class="setting-row" for="setting-sensitivity">
          <span>
            <b>Look sensitivity</b>
            <small>Mouse and touch camera speed. Default is 1.0×.</small>
          </span>
          <span class="setting-control">
            <input id="setting-sensitivity" type="range" min="0.4" max="2" step="0.1" value="${s.lookSensitivity}" />
            <output id="setting-sensitivity-value">${s.lookSensitivity.toFixed(1)}×</output>
          </span>
        </label>
        <label class="setting-row" for="setting-shake">
          <span>
            <b>Screen shake</b>
            <small>Camera impact on hits, boss slams and explosions.</small>
          </span>
          <span class="setting-control">
            <input id="setting-shake" class="setting-check" type="checkbox" ${s.screenShake ? 'checked' : ''} />
          </span>
        </label>
        <label class="setting-row" for="setting-autofollow">
          <span>
            <b>Auto-follow camera</b>
            <small>Eases the camera behind your hero when you are not looking around.</small>
          </span>
          <span class="setting-control">
            <input id="setting-autofollow" class="setting-check" type="checkbox" ${s.autoFollowCamera ? 'checked' : ''} />
          </span>
        </label>
        <div class="settings-note">
          <b>Local and free:</b> no account, no cloud sync and no paid service is used for settings.
        </div>
      </section>
    `;

    const sens = this.el.settingsBody.querySelector('#setting-sensitivity');
    const sensOut = this.el.settingsBody.querySelector('#setting-sensitivity-value');
    const shake = this.el.settingsBody.querySelector('#setting-shake');
    const autofollow = this.el.settingsBody.querySelector('#setting-autofollow');
    sens?.addEventListener('input', () => {
      sensOut.textContent = `${Number(sens.value).toFixed(1)}×`;
      this._updateSettings({ lookSensitivity: Number(sens.value) });
    });
    shake?.addEventListener('change', () => this._updateSettings({ screenShake: shake.checked }));
    autofollow?.addEventListener('change', () =>
      this._updateSettings({ autoFollowCamera: autofollow.checked })
    );
  }

  _updateSettings(patch) {
    this.settings = { ...this.settings, ...patch };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    this.cb.onSettingsChange?.(this.settings);
  }

  _openCodex(name) {
    this._show('menu', false);
    this._show('rulebook', name === 'rulebook');
    this._show('aiguide', name === 'aiguide');
    this._show('progressScreen', name === 'progressScreen');
    this._show('settings', name === 'settings');
    const panel = this.el[name].querySelector('.codex-panel');
    if (panel) panel.scrollTop = 0;
  }

  closeCodex() {
    this._show('rulebook', false);
    this._show('aiguide', false);
    this._show('progressScreen', false);
    this._show('settings', false);
    this._show('menu', true);
  }

  showMenu() {
    this.hideAllOverlays();
    this._show('menu', true);
    this._show('gameover', false);
    this._show('hud', false);
    this._show('touch', false);
    this._show('companionPanel', false);
    this.setObjective(null);
    this.setBoss(null);
    this._syncLevelSelect();
  }

  showGame() {
    this.hideAllOverlays();
    this._show('menu', false);
    this._show('gameover', false);
    this._show('hud', true);
    this.el.playerName.textContent = this.name.toUpperCase();
    this.setSelectedHeroChip(this.selectedHero);
    this.setTouchVisible(IS_TOUCH);
    this.setObjective(null);
    this.setBoss(null);
  }

  showPause(visible) {
    this._show('pause', visible);
    this.el.touch.classList.toggle('hidden', visible || !IS_TOUCH);
  }

  showGameOver({ title, win, score, kills, time, xp, extra = [], achievements = [], nextLevel = null }, leaders) {
    this._show('gameover', true);
    this._show('hud', false);
    this._show('touch', false);
    this._show('companionPanel', false);
    this.setEraTint(null);
    this.setClues(null);
    this._show('briefing', false);
    this._show('decision', false);
    this.el.gameoverTitle.textContent = title;
    this.el.gameoverTitle.classList.toggle('win', win === true);
    this.el.gameoverTitle.classList.toggle('lose', win === false);
    this.el.finalScore.textContent = String(score);
    this.el.finalKills.textContent = String(kills);
    this.el.finalTime.textContent = time;
    this.el.finalXp.textContent = `+${xp}`;

    this.el.finalExtra.innerHTML = '';
    for (const line of extra) {
      const span = document.createElement('span');
      span.textContent = line;
      if (
        line.startsWith('NEW LEVEL') ||
        line.startsWith('BOSS') ||
        line.startsWith('LEVEL ') ||
        line.startsWith('UPGRADE') ||
        line.startsWith('CAMPAIGN')
      ) {
        span.classList.add('gold');
      }
      this.el.finalExtra.appendChild(span);
    }

    this.el.finalAchievements.innerHTML = '';
    for (const title2 of achievements) {
      const li = document.createElement('li');
      li.textContent = title2;
      this.el.finalAchievements.appendChild(li);
    }

    if (nextLevel) {
      this.el.btnNext.textContent = `NEXT: LEVEL ${nextLevel.level} - ${nextLevel.title.toUpperCase()}`;
      this.el.btnNext.classList.remove('hidden');
    } else {
      this.el.btnNext.classList.add('hidden');
    }

    this.renderLeaderboard(leaders);
  }

  renderLeaderboard(rows) {
    this.el.leaderboard.innerHTML = '';
    if (!rows || !rows.length) {
      this.el.leaderboard.innerHTML = '<li class="empty">No matches recorded yet</li>';
      return;
    }
    rows.slice(0, 5).forEach((row, i) => {
      const li = document.createElement('li');
      li.innerHTML = `<span>${i + 1}</span><b>${escapeHtml(row.player_name)}</b><i>${row.total_score}</i>`;
      this.el.leaderboard.appendChild(li);
    });
  }

  setSelectedHeroChip(index) {
    const hero = CONFIG.heroes[index] ?? CONFIG.heroes[0];
    const styles = heroChipStyle(hero);
    this.el.heroChip.style.background = styles.background;
    this.el.heroChip.style.boxShadow = styles.boxShadow;
  }

  setTouchVisible(visible) {
    this.el.touch.classList.toggle('hidden', !visible);
  }

  refreshProfile({
    level,
    xp,
    bossWins = 0,
    unlockedLevel,
    completedLevels,
  }) {
    const info = levelProgress(Math.max(0, xp));
    const lvl = level ?? info.level;
    if (unlockedLevel !== undefined) {
      this.unlockedLevel = Math.max(1, Math.min(MAX_STORY_LEVEL, Number(unlockedLevel) || 1));
    }
    if (completedLevels) {
      this.completedLevels = new Set(completedLevels);
    }
    const boss = bossWins > 0 ? ` · ${bossWins} BOSS WIN${bossWins > 1 ? 'S' : ''}` : '';
    this.el.profileStrip.textContent = `LV ${lvl} · ${Math.round(info.xp)} XP${boss}`;
    if (this.selectedLevel > this.unlockedLevel) this.selectedLevel = this.unlockedLevel;
    this._renderLevelCards();
  }

  setPauseObjective(text) {
    this.el.pauseObjective.textContent = text || '';
  }

  updateHUD({ hp, maxHp = CONFIG.player.maxHp, score, kills, time, online, conn, xp, level }) {
    if (hp !== this._cache.hp || maxHp !== this._cache.maxHp) {
      this._cache.hp = hp;
      this._cache.maxHp = maxHp;
      const pct = Math.max(0, Math.min(100, (hp / Math.max(1, maxHp)) * 100));
      this.el.hpFill.style.width = `${pct}%`;
      this.el.hpText.textContent =
        maxHp !== CONFIG.player.maxHp ? `${Math.max(0, Math.round(hp))}/${Math.round(maxHp)}` : String(Math.max(0, Math.round(hp)));
      this.el.hpFill.classList.toggle('low', pct <= 30);
      this.el.vignette.classList.toggle('danger', pct <= 30 && hp > 0);
    }
    if (score !== this._cache.score) {
      this._cache.score = score;
      this.el.score.textContent = String(score);
    }
    if (kills !== this._cache.kills) {
      this._cache.kills = kills;
      this.el.kills.textContent = String(kills);
    }
    if (time !== this._cache.time) {
      this._cache.time = time;
      this.el.timer.textContent = time;
    }
    if (online !== this._cache.online) {
      this._cache.online = online;
      this.el.onlineCount.textContent = online > 1 ? `${online} PLAYERS` : '';
    }
    if (conn !== this._cache.conn) {
      this._cache.conn = conn;
      this.el.netPill.textContent = conn.toUpperCase();
      this.el.netPill.className = `net ${conn}`;
    }
    if (xp !== this._cache.xp || level !== this._cache.level) {
      this._cache.xp = xp;
      this._cache.level = level;
      const info = levelProgress(xp);
      this.el.levelChip.textContent = `LV ${info.level}`;
      this.el.xpFill.style.width = `${Math.round(info.frac * 100)}%`;
      this.el.xpText.textContent = `${Math.round(xp)} XP`;
    }
  }

  // objective: { label, title, text, frac } or null to hide.
  setObjective(objective) {
    if (!objective) {
      this.el.objective.classList.add('hidden');
      this._cache.objective = '';
      return;
    }
    this.el.objective.classList.remove('hidden');
    this.el.objectiveLabel.textContent = objective.label;
    this.el.objectiveTitle.textContent = objective.title;
    this.el.objectiveText.textContent = objective.text;
    this.el.objectiveFill.style.width = `${Math.round(Math.max(0, Math.min(1, objective.frac)) * 100)}%`;
  }

  setObjectiveOptional(text, done = false) {
    const el = this.el.objectiveOptional;
    if (!text) {
      el.classList.add('hidden');
      el.textContent = '';
      return;
    }
    el.classList.remove('hidden');
    el.classList.toggle('done', !!done);
    el.textContent = `OPTIONAL: ${text}${done ? ' [DONE]' : ''}`;
  }

  setResource(info) {
    const row = this.el.resourceRow;
    if (!info) {
      row.classList.add('hidden');
      this._cache.resource = '';
      return;
    }
    row.classList.remove('hidden');
    const pct = Math.round(Math.max(0, Math.min(1, info.ratio)) * 100);
    const key = `${info.label}:${pct}:${Math.round(info.value)}`;
    if (key === this._cache.resource) return;
    this._cache.resource = key;
    this.el.resourceLabel.textContent = info.label;
    this.el.resourceFill.style.width = `${pct}%`;
    this.el.resourceFill.style.background =
      pct <= 25 ? '#ff3f5f' : pct <= 50 ? '#ffb020' : '#45e0ff';
    this.el.resourceText.textContent = String(Math.max(0, Math.round(info.value)));
  }

  setCores(info) {
    const row = this.el.coresRow;
    if (!info) {
      row.classList.add('hidden');
      this._cache.cores = '';
      return;
    }
    row.classList.remove('hidden');
    const key = `${info.ember}|${info.arc}|${info.void}`;
    if (key === this._cache.cores) return;
    this._cache.cores = key;
    row.innerHTML = `
      <span class="core-chip ember">EM ${info.ember}</span>
      <span class="core-chip arc">AR ${info.arc}</span>
      <span class="core-chip void">VO ${info.void}</span>
    `;
  }

  setClues(info) {
    const box = this.el.clueLog;
    if (!info) {
      box.classList.add('hidden');
      this._cache.clues = '';
      return;
    }
    box.classList.remove('hidden');
    this.el.clueEra.textContent = `${info.eraName} · ${info.found}/${info.total}`;
    const key = info.entries.map((e) => e.title).join('|');
    if (key === this._cache.clues) return;
    this._cache.clues = key;
    const entries = this.el.clueEntries;
    entries.innerHTML = '';
    for (const entry of info.entries) {
      const div = document.createElement('div');
      div.className = 'clue-entry';
      div.innerHTML = `<b>${escapeHtml(entry.title)}</b><span>${escapeHtml(entry.text)}</span>`;
      entries.appendChild(div);
    }
  }

  setEraTint(tint) {
    const el = this.el.eraTint;
    if (!tint) {
      el.classList.add('hidden');
      el.classList.remove('active');
      el.style.background = '';
      return;
    }
    el.style.background = tint;
    el.classList.remove('hidden');
    el.classList.add('active');
  }

  showBriefing(cfg) {
    this.el.briefingKicker.textContent = `LEVEL ${cfg.level} · BRIEFING`;
    this.el.briefingTitle.textContent = cfg.title;
    this.el.briefingStory.textContent = cfg.intro;
    this.el.briefingObjectives.innerHTML = '';
    for (const line of cfg.objectives) {
      const li = document.createElement('li');
      li.textContent = line;
      this.el.briefingObjectives.appendChild(li);
    }
    this.el.briefingOptional.textContent = `OPTIONAL OBJECTIVE: ${cfg.optionalText} (+${cfg.optionalXp} XP)`;
    this.el.briefingReward.textContent = `FIRST-CLEAR BONUS: +${cfg.rewardXp} XP · ${cfg.steps.length} step${cfg.steps.length > 1 ? 's' : ''}${cfg.completed ? ' · REPLAY (50% XP, no unlock)' : ''}`;
    this._show('briefing', true);
  }

  hideBriefing() {
    this._show('briefing', false);
  }

  showDecision({ kicker, title, question, detail, options, feedback = '', disabledIds = [] }) {
    this.el.decisionKicker.textContent = kicker || 'DECISION';
    this.el.decisionTitle.textContent = title || 'Choose';
    this.el.decisionQuestion.textContent = question || '';
    this.el.decisionDetail.textContent = detail || '';
    this._decisionDisabled = new Set(disabledIds);
    this._renderDecisionOptions(options);
    this._setDecisionFeedback(feedback);
    this._show('decision', true);
    const panel = this.el.decision.querySelector('.decision-panel');
    if (panel) panel.scrollTop = 0;
  }

  _renderDecisionOptions(options) {
    this.el.decisionOptions.innerHTML = '';
    for (const opt of options || []) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'decision-option';
      btn.dataset.option = opt.id;
      btn.disabled = this._decisionDisabled.has(opt.id);
      btn.innerHTML = `<b>${escapeHtml(opt.label)}</b><span>${escapeHtml(opt.detail || '')}</span>`;
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        if (this.cb.onDecision) this.cb.onDecision(opt.id);
      });
      this.el.decisionOptions.appendChild(btn);
    }
  }

  _setDecisionFeedback(text) {
    const fb = this.el.decisionFeedback;
    if (!text) {
      fb.classList.add('hidden');
      fb.textContent = '';
      return;
    }
    fb.textContent = text;
    fb.classList.remove('hidden');
  }

  decisionFeedback(text, disabledIds = []) {
    for (const id of disabledIds) this._decisionDisabled.add(id);
    const buttons = [...this.el.decisionOptions.querySelectorAll('.decision-option')];
    for (const btn of buttons) {
      btn.disabled = this._decisionDisabled.has(btn.dataset.option);
    }
    this._setDecisionFeedback(text);
  }

  hideDecision() {
    this._show('decision', false);
    this._decisionDisabled = new Set();
  }

  // boss: { name, ratio, phase } or null to hide.
  setBoss(boss) {
    const active = !!boss;
    this.el.hud.classList.toggle('boss-active', active);
    if (!boss) {
      this.el.bossbar.classList.add('hidden');
      this._cache.boss = '';
      return;
    }
    this.el.bossbar.classList.remove('hidden');
    if (boss.name !== undefined) this.el.bossName.textContent = boss.name;
    this.el.bossFill.style.width = `${Math.round(Math.max(0, Math.min(1, boss.ratio)) * 100)}%`;
    const key = `${Math.round(boss.ratio * 100)}:${boss.phase}`;
    if (key !== this._cache.boss) {
      this._cache.boss = key;
      [...this.el.bossPhases.children].forEach((pip, i) => {
        pip.classList.toggle('on', i < boss.phase);
      });
    }
  }

  // info: { ratio, state, down }
  setCompanion(info) {
    if (!info) {
      this.el.companionPanel.classList.add('hidden');
      this._cache.companion = '';
      return;
    }
    this.el.companionPanel.classList.remove('hidden');
    this.el.companionPanel.classList.toggle('down', !!info.down);
    this.el.companionHpFill.style.width = `${Math.round(Math.max(0, Math.min(1, info.ratio)) * 100)}%`;
    const key = `${info.state}:${info.down ? 1 : 0}`;
    if (key !== this._cache.companion) {
      this._cache.companion = key;
      this.el.companionState.textContent = info.state;
    }
  }

  companionSay(text, ms = 4200) {
    if (!text) return;
    this.el.companionMsg.textContent = text;
    this.el.companionMsg.classList.remove('hidden');
    clearTimeout(this._compMsgTimer);
    this._compMsgTimer = setTimeout(() => this.el.companionMsg.classList.add('hidden'), ms);
  }

  setCooldowns(progress) {
    for (const kind of ['melee', 'projectile', 'special']) {
      const el = this.el.cd[kind];
      if (!el) continue;
      const p = progress[kind] ?? 1;
      const fill = el.querySelector('i');
      if (fill) fill.style.width = `${(1 - p) * 100}%`;
      el.classList.toggle('ready', p >= 1);
    }
  }

  setRespawn(visible) {
    this.el.respawn.classList.toggle('hidden', !visible);
  }

  hurt() {
    const flash = this.el.flash;
    flash.classList.remove('on');
    // Force a reflow so the animation restarts on every hit.
    void flash.offsetWidth;
    flash.classList.add('on');
  }

  toast(message, ms = 2200) {
    this.el.toast.textContent = message;
    this.el.toast.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this.el.toast.classList.add('hidden'), ms);
  }
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[ch]);
}
