// Guard AI: finite state machine (PATROL → DETECT → ALERT → CHASE → SEARCH →
// RETURN), FOV + line-of-sight + shadow/veil concealment, A* pathfinding,
// dynamic vision-cone mesh clipped by walls, and telegraphed melee attacks.

import * as THREE from 'three';
import {
  GUARD_TYPES,
  MAX_ATTACKERS,
  RUN_DETECTION_MULT,
  HIDE_EXPOSE_RADIUS,
} from './config.js';
import {
  clamp,
  dampAngle,
  angleDiff,
  dist2D,
} from './geometry.js';
import { createGuardModel, updateGuardRig, disposeModel } from './models.js';

let markerCache = null;

function makeMarkerTexture(symbol, color) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  ctx.beginPath();
  ctx.arc(64, 64, 50, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(7,11,20,0.9)';
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.font = '800 78px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(symbol, 64, 68);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function getMarkerTextures() {
  if (!markerCache) {
    markerCache = {
      question: makeMarkerTexture('?', '#ffc857'),
      alert: makeMarkerTexture('!', '#ff4d5e'),
      search: makeMarkerTexture('?', '#ffd166'),
    };
  }
  return markerCache;
}

const STATE_COLORS = {
  PATROL: { hex: 0x49e0c0, fill: 0.15, line: 0.5 },
  RETURN: { hex: 0x49e0c0, fill: 0.13, line: 0.45 },
  DETECT: { hex: 0xffc857, fill: 0.2, line: 0.78 },
  ALERT: { hex: 0xff4d5e, fill: 0.23, line: 0.88 },
  CHASE: { hex: 0xff4d5e, fill: 0.22, line: 0.9 },
  SEARCH: { hex: 0xffd166, fill: 0.16, line: 0.6 },
};

const BASE_HP = { sentry: 58, warden: 105, scout: 44, tactical: 72, sniper: 52, elite: 92 };

const CLASS_BADGE = {
  sentry: { color: '#4c9bff', label: 'P' },
  warden: { color: '#ff9a48', label: 'H' },
  scout: { color: '#ff5f7a', label: 'S' },
  tactical: { color: '#5ff0e0', label: 'T' },
  sniper: { color: '#ffe066', label: '3' },
  elite: { color: '#ffd166', label: 'E' },
};

let badgeCache = null;

function getBadgeTexture(typeId, boss) {
  if (!badgeCache) badgeCache = {};
  const key = `${typeId}:${boss ? 1 : 0}`;
  if (badgeCache[key]) return badgeCache[key];
  const badge = boss ? { color: '#ffcf5a', label: 'B' } : CLASS_BADGE[typeId] || CLASS_BADGE.sentry;
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 96, 96);
  // diamond badge
  ctx.beginPath();
  ctx.moveTo(48, 6);
  ctx.lineTo(88, 48);
  ctx.lineTo(48, 90);
  ctx.lineTo(8, 48);
  ctx.closePath();
  ctx.fillStyle = boss ? 'rgba(48,24,4,0.94)' : 'rgba(8,14,26,0.92)';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = badge.color;
  ctx.stroke();
  ctx.font = '800 46px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = badge.color;
  ctx.fillText(badge.label, 48, 52);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  badgeCache[key] = tex;
  return tex;
}

export class Guard {
  constructor(scene, typeId, waypoints, opts = {}) {
    this.scene = scene;
    this.typeId = GUARD_TYPES[typeId] ? typeId : 'sentry';
    this.cfg = GUARD_TYPES[this.typeId];
    this.arena = opts.arena;
    this.pathfinder = opts.pathfinder || opts.arena.pathfinder;
    this.audio = opts.audio;
    this.effects = opts.effects;
    this.hooks = opts.hooks || {};
    this.combat = opts.combat || { attackers: new Set(), maxAttackers: MAX_ATTACKERS };
    this.index = opts.index ?? 0;
    this.seed = this.index * 1.73 + 0.4;
    this.isTarget = !!opts.target;
    this.isReinforcement = !!opts.reinforcement;
    this.boss = !!opts.boss;
    this.displayName = this.boss ? 'Boss Guard' : this.cfg.name;
    this.showEnemyMarkers = opts.showEnemyMarkers !== false;
    this.tier = clamp(opts.tier ?? 1, 1, 10);
    this.enraged = false;
    this.staggerT = 0;
    this.hitFlash = 0;
    this.coverSpot = null;
    this.searchCover = null;
    this.flankSide = this.index % 2 === 0 ? 1 : -1;

    // Health & damage scale with region tier; bosses are dramatically tougher.
    const tierHp = 1 + (this.tier - 1) * 0.085;
    const tierDmg = 1 + (this.tier - 1) * 0.06;
    const tierSpeed = 1 + Math.min(0.22, (this.tier - 1) * 0.022);
    const bossHp = this.boss ? 3.0 : 1;
    const bossDmg = this.boss ? 1.35 : 1;
    this.maxHp = Math.round((BASE_HP[this.typeId] || 55) * tierHp * bossHp);
    this.hp = this.maxHp;
    this.strikeVulnerability = this.cfg.id === 'warden' ? 0.85 : 1;
    if (this.boss) this.hp = this.maxHp;

    this.waypoints = waypoints.map((w) => ({ x: w.x, z: w.z }));
    if (this.waypoints.length === 0) this.waypoints.push({ x: 0, z: 0 });
    this.wpIndex = 0;
    this.waitSeconds = opts.wait ?? this.cfg.waitTime;
    this.waitScale = opts.waitScale ?? 1;

    this.radius = this.cfg.radius * (this.boss ? 1.2 : 1);
    this.visionRange = this.cfg.visionRange * (opts.visionScale ?? 1) * (this.boss ? 1.16 : 1);
    this.fov = (this.cfg.fovDeg * Math.PI) / 180;
    this.detectTime = this.cfg.detectTime * (opts.detectScale ?? 1) * (this.boss ? 0.85 : 1);
    this.alertTime = this.cfg.alertTime * (this.boss ? 1.15 : 1);
    this.loseSightTime = this.cfg.loseSightTime;
    this.searchTime = this.cfg.searchTime;
    this.patrolSpeed = this.cfg.speed * tierSpeed;
    this.chaseSpeed = this.cfg.chaseSpeed * tierSpeed * (this.boss ? 1.08 : 1);
    this.searchSpeed = this.cfg.searchSpeed * tierSpeed;
    this.attackRange = this.cfg.attackRange + (this.boss ? 0.25 : 0);
    this.attackDamage = Math.round(this.cfg.attackDamage * tierDmg * bossDmg);
    this.attackWindup = this.cfg.attackWindup * (this.boss ? 0.9 : 1);
    this.attackCooldownTime = this.cfg.attackCooldown * Math.max(0.78, 1 - (this.tier - 1) * 0.025) * (this.boss ? 0.82 : 1);

    this.model = createGuardModel(this.typeId, { boss: this.boss });
    this.root = this.model.root;
    this.rig = this.model.rig;
    scene.add(this.root);

    const start = this.waypoints[0];
    this.x = start.x;
    this.z = start.z;
    const next = this.waypoints[1] || this.waypoints[0];
    let faceAngle = Math.atan2(next.x - start.x, next.z - start.z);
    if (!Number.isFinite(faceAngle) || (next.x === start.x && next.z === start.z)) faceAngle = 0;
    this.facing = faceAngle;
    this.targetFacing = faceAngle;
    this.waitBaseFacing = faceAngle;
    this.lastSeenAngle = faceAngle;

    this.state = 'PATROL';
    this.stateTime = 0;
    this.alive = true;
    this.fallT = 0;
    this.awareness = 0;
    this.timeSinceSeen = 99;
    this.lastKnown = { x: this.x, z: this.z };
    this.lastKnownAngle = faceAngle;
    this.alertFacing = faceAngle;

    this.waiting = true;
    this.waitTimer = this.waitSeconds * 0.35;
    this.path = [];
    this.pathIndex = 0;
    this.pathTarget = { x: this.x, z: this.z };
    this.needRepath = true;
    this.repathTimer = 0;
    this.moveDir = { x: 0, z: 0 };
    this.isMoving = false;
    this.speedNorm = 0;

    this.searchTimer = 0;
    this.searchArrived = false;
    this.searchBaseFacing = faceAngle;
    this.loseSightTimer = 0;
    this.hadSight = false;

    this.attacking = false;
    this.attackPhase = null;
    this.attackTimer = 0;
    this.attackWindupRatio = 0;
    this.attackStrikeRatio = 0;
    this.attackAim = { x: 0, z: 0 };
    this.attackCooldownTimer = 0;
    this.attackTotal = 0;

    const heights = {
      sentry: [1.55, 2.5], warden: [1.8, 2.95], scout: [1.44, 2.2],
      tactical: [1.62, 2.62], sniper: [1.58, 2.55], elite: [1.66, 2.72],
    };
    const [eyeBase, markerBase] = heights[this.typeId] || [1.55, 2.5];
    this.eyeHeight = eyeBase * (this.boss ? 1.12 : 1);
    this.markerY = markerBase * (this.boss ? 1.14 : 1);

    this._buildVisionCone();
    this._buildBodyRing();
    this._buildMarker();
    this._buildTargetMarker();
    this._buildHealthBar();

    // Optional hunt state for reinforcements / scripted spawns.
    if (opts.hunt) {
      this.awareness = 1;
      this.lastKnown = { x: opts.hunt.x, z: opts.hunt.z };
      this.alertFacing = Math.atan2(opts.hunt.x - this.x, opts.hunt.z - this.z);
      this.facing = this.alertFacing;
      this.targetFacing = this.alertFacing;
      this.waiting = false;
      if (opts.startState === 'CHASE') {
        this.state = 'CHASE';
        this.stateTime = 0;
      } else if (opts.startState === 'SEARCH') {
        this.state = 'SEARCH';
        this.searchTimer = opts.searchTimer ?? this.searchTime;
        this.searchArrived = false;
        this.path = [];
        this.needRepath = true;
        this.repathTimer = 0;
        this.searchCover = this._findCoverSpot(opts.hunt.x, opts.hunt.z);
      }
    } else if (opts.startState === 'SEARCH') {
      this.state = 'SEARCH';
      this.searchTimer = this.searchTime;
      this.searchArrived = false;
      this.waiting = false;
    }

    this.root.position.set(this.x, 0, this.z);
    this.root.rotation.y = this.facing;
    this._applyConeStyle();
    this._updateMarker();
    this._updateHealthBar();
    this._updateConeGeometry();
  }

  _buildHealthBar() {
    const w = this.boss ? 1.45 : 0.95;
    const mk = (color) => new THREE.Sprite(new THREE.SpriteMaterial({
      color, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false,
    }));
    this.hpBarBack = mk(0x140c1e);
    this.hpBarBack.scale.set(w, 0.14, 1);
    this.hpBarBack.position.set(0, this.markerY + 0.46, 0);
    this.hpBarBack.renderOrder = 18;
    this.hpBarBack.visible = false;
    this.root.add(this.hpBarBack);
    this.hpBarFill = mk(this.boss ? 0xff3b6b : 0x63f2c4);
    this.hpBarFill.center.set(0, 0.5);
    this.hpBarFill.position.set(-(w - 0.06) / 2, this.markerY + 0.46, 0.001);
    this.hpBarFill.scale.set(w - 0.06, 0.09, 1);
    this.hpBarFill.renderOrder = 19;
    this.hpBarFill.visible = false;
    this.root.add(this.hpBarFill);
    this._hpBarW = w - 0.06;
  }

  _updateHealthBar() {
    if (!this.hpBarBack) return;
    const show = this.alive && (this.boss || this.hp < this.maxHp);
    this.hpBarBack.visible = show;
    this.hpBarFill.visible = show;
    if (!show) return;
    const ratio = clamp(this.hp / this.maxHp, 0, 1);
    this.hpBarFill.scale.x = Math.max(0.001, this._hpBarW * ratio);
    this.hpBarFill.material.color.setHex(ratio > 0.5 ? (this.boss ? 0xff3b6b : 0x63f2c4) : 0xffa63c);
  }

  _buildVisionCone() {
    this.coneSegments = 22;
    const vertexCount = this.coneSegments + 2;
    const positions = new Float32Array(vertexCount * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const indices = [];
    for (let i = 0; i < this.coneSegments; i++) {
      indices.push(0, i + 1, i + 2);
    }
    geo.setIndex(indices);
    this.visionGeo = geo;
    this.visionMat = new THREE.MeshBasicMaterial({
      color: STATE_COLORS.PATROL.hex,
      transparent: true,
      opacity: STATE_COLORS.PATROL.fill,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.visionMesh = new THREE.Mesh(geo, this.visionMat);
    this.visionMesh.frustumCulled = false;
    this.visionMesh.renderOrder = 2;
    this.scene.add(this.visionMesh);

    const outlinePositions = new Float32Array((this.coneSegments + 3) * 3);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(outlinePositions, 3));
    this.outlineGeo = lineGeo;
    this.outlineMat = new THREE.LineBasicMaterial({
      color: STATE_COLORS.PATROL.hex,
      transparent: true,
      opacity: STATE_COLORS.PATROL.line,
      depthWrite: false,
    });
    this.outline = new THREE.Line(lineGeo, this.outlineMat);
    this.outline.frustumCulled = false;
    this.outline.renderOrder = 3;
    this.scene.add(this.outline);
    this.showCone = true;
  }

  _buildBodyRing() {
    // Soft glowing class ring at the guard's feet so every human silhouette
    // is anchored and easy to read against busy neon pavement.
    const badge = this.boss ? { color: 0xffcf5a } : { color: new THREE.Color(CLASS_BADGE[this.typeId]?.color || '#4c9bff').getHex() };
    const r = this.radius * (this.boss ? 1.5 : 1.35);
    const geo = new THREE.RingGeometry(r * 0.76, r, 28);
    const mat = new THREE.MeshBasicMaterial({
      color: badge.color,
      transparent: true,
      opacity: this.boss ? 0.55 : 0.4,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.bodyRing = new THREE.Mesh(geo, mat);
    this.bodyRing.rotation.x = -Math.PI / 2;
    this.bodyRing.renderOrder = 4;
    this.root.add(this.bodyRing);
    this.bodyRing.position.y = 0.03;
  }

  _buildMarker() {
    const textures = getMarkerTextures();
    const mat = new THREE.SpriteMaterial({
      map: textures.question,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });
    this.marker = new THREE.Sprite(mat);
    this.marker.position.set(0, this.markerY, 0);
    this.marker.scale.set(0.74, 0.74, 1);
    this.marker.visible = false;
    this.marker.renderOrder = 20;
    this.root.add(this.marker);
    this._markerSymbol = 'question';

    // Persistent class badge above the guard (optional, LOS-checked so it never
    // reveals hidden enemies through walls).
    const badgeMat = new THREE.SpriteMaterial({
      map: getBadgeTexture(this.typeId, this.boss),
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.idleMarker = new THREE.Sprite(badgeMat);
    this.idleMarker.position.set(0, this.markerY - 0.06, 0);
    this.idleMarker.scale.set(this.boss ? 0.62 : 0.46, this.boss ? 0.62 : 0.46, 1);
    this.idleMarker.renderOrder = 17;
    this.idleMarker.visible = false;
    this.root.add(this.idleMarker);
    this._losToPlayer = true;
  }

  setShowEnemyMarkers(flag) {
    this.showEnemyMarkers = !!flag;
  }

  _buildTargetMarker() {
    this.targetMarker = null;
    if (!this.isTarget) return;
    const geo = new THREE.OctahedronGeometry(0.17, 0);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffc857,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
      depthWrite: false,
    });
    this.targetMarker = new THREE.Mesh(geo, mat);
    this.targetMarker.position.set(0, this.markerY + 0.64, 0);
    this.targetMarker.renderOrder = 19;
    this.targetMarker.frustumCulled = false;
    this.root.add(this.targetMarker);
  }

  setShowCone(flag) {
    this.showCone = !!flag;
  }

  _setState(next) {
    if (this.state === next) return;
    const prev = this.state;
    this.state = next;
    this.stateTime = 0;
    this.hooks.onStateChange?.(this, prev, next);
  }

  _canSeePlayer(player, dist, angleToPlayer) {
    if (!player.alive) return false;
    if (player.isConcealedFrom(dist, this)) return false;
    if (dist > this.visionRange) return false;
    const half = this.fov / 2 + (dist < 1.35 ? 0.32 : 0);
    if (Math.abs(angleDiff(angleToPlayer, this.facing)) > half) return false;
    if (this.arena.losBlocked(this.x, this.z, player.x, player.z)) return false;
    return true;
  }

  _detectionRate(player, dist) {
    const distFactor = clamp(1.3 - (dist / this.visionRange) * 0.55, 0.62, 1.3);
    const runMult = player.isRunning ? RUN_DETECTION_MULT : 1;
    const gale = player.galeTime > 0 ? 1.15 : 1;
    return (runMult * gale * distFactor) / this.detectTime;
  }

  _stepMove(dx, dz) {
    if (dx === 0 && dz === 0) return 0;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.3));
    const sx = dx / steps;
    const sz = dz / steps;
    const ox = this.x;
    const oz = this.z;
    for (let i = 0; i < steps; i++) {
      const pos = { x: this.x + sx, z: this.z + sz };
      this.arena.resolveCircle(pos, this.radius);
      this.x = pos.x;
      this.z = pos.z;
    }
    return Math.hypot(this.x - ox, this.z - oz);
  }

  // A* navigation with direct steering fallback for the final approach.
  _navigate(dt, speed, dest, dynamic = false) {
    const destMoved = Math.hypot(dest.x - this.pathTarget.x, dest.z - this.pathTarget.z);
    if (this.repathTimer <= 0 || this.needRepath || destMoved > (dynamic ? 0.55 : 1.1)) {
      this.path = this.pathfinder.findPath(this.x, this.z, dest.x, dest.z);
      this.pathIndex = 0;
      this.pathTarget.x = dest.x;
      this.pathTarget.z = dest.z;
      this.needRepath = false;
      this.repathTimer = dynamic ? 0.38 : 1.6;
    }

    let moved = 0;
    let dirX = 0;
    let dirZ = 0;
    let advanced = false;

    while (this.pathIndex < this.path.length) {
      const target = this.path[this.pathIndex];
      const dx = target.x - this.x;
      const dz = target.z - this.z;
      const d = Math.hypot(dx, dz);
      const isLast = this.pathIndex === this.path.length - 1;
      if (d < (isLast ? 0.24 : 0.34)) {
        this.pathIndex++;
        advanced = true;
        if (!isLast) continue;
        break;
      }
      dirX = dx / d;
      dirZ = dz / d;
      break;
    }

    if (dirX === 0 && dirZ === 0) {
      const dx = dest.x - this.x;
      const dz = dest.z - this.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.12) {
        dirX = dx / d;
        dirZ = dz / d;
      }
    }

    if (dirX !== 0 || dirZ !== 0) {
      moved = this._stepMove(dirX * speed * dt, dirZ * speed * dt);
      this.targetFacing = Math.atan2(dirX, dirZ);
    }

    const distToDest = Math.hypot(dest.x - this.x, dest.z - this.z);
    const arrived = distToDest <= 0.34 && moved < speed * dt * 0.75;
    const stillTrying = distToDest > 0.28 && (dirX !== 0 || dirZ !== 0);
    this.moveDir.x = dirX;
    this.moveDir.z = dirZ;
    return {
      arrived: arrived || (!stillTrying && !advanced) || (distToDest <= 0.24),
      moving: moved > 0.0005,
      moved,
    };
  }

  _startSearch(lastKnown, initialTimer) {
    this.lastKnown = { x: lastKnown.x, z: lastKnown.z };
    this._setState('SEARCH');
    this.searchTimer = initialTimer ?? this.searchTime;
    this.searchArrived = false;
    this.searchBaseFacing = this.facing;
    this.path = [];
    this.pathIndex = 0;
    this.needRepath = true;
    this.repathTimer = 0;
    this.waiting = false;
    this.searchCover = this._findCoverSpot(lastKnown.x, lastKnown.z);
    this.coverSpot = null;
  }

  _pointBlocked(x, z) {
    const r = Math.min(0.5, this.radius * 0.55);
    const cols = this.arena.colliders;
    for (let i = 0; i < cols.length; i++) {
      const b = cols[i];
      if (x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r) return true;
    }
    return false;
  }

  // Pick a reachable-ish spot tucked behind an obstacle relative to a threat.
  _findCoverSpot(tx, tz) {
    const cols = this.arena.colliders || [];
    const pad = this.radius + 0.34;
    let best = null;
    let bestScore = Infinity;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (!c || c.type === 'water' || c.type === 'boundary' || c.type === 'rail') continue;
      const w = c.maxX - c.minX;
      const d = c.maxZ - c.minZ;
      if (w > 14 || d > 14) continue;
      const cx = (c.minX + c.maxX) / 2;
      const cz = (c.minZ + c.maxZ) / 2;
      const dg = Math.hypot(cx - this.x, cz - this.z);
      if (dg < 0.7 || dg > 12) continue;
      const dt = Math.hypot(cx - tx, cz - tz);
      if (dt < 1.2 || dt > this.visionRange * 1.45) continue;
      const cands = [
        { x: c.minX - pad, z: cz },
        { x: c.maxX + pad, z: cz },
        { x: cx, z: c.minZ - pad },
        { x: cx, z: c.maxZ + pad },
      ];
      for (const p of cands) {
        if (this._pointBlocked(p.x, p.z)) continue;
        // must actually be hidden from the threat and close enough to matter
        if (!this.arena.losBlocked(p.x, p.z, tx, tz)) continue;
        const dThreat = Math.hypot(p.x - tx, p.z - tz);
        if (dThreat > this.visionRange * 1.05) continue;
        const dc = Math.hypot(p.x - this.x, p.z - this.z);
        const score = dc * 0.85 + Math.abs(dThreat - 4.4) * 0.55;
        if (score < bestScore) {
          bestScore = score;
          best = { x: p.x, z: p.z };
        }
      }
    }
    return best;
  }

  isStealthVulnerable() {
    if (!this.alive || this.attacking) return false;
    return this.state === 'PATROL' || this.state === 'DETECT' || this.state === 'SEARCH' || this.state === 'RETURN';
  }

  _checkEnrage() {
    if (this.boss && !this.enraged && this.alive && this.hp <= this.maxHp * 0.5) {
      this.enraged = true;
      this.chaseSpeed *= 1.24;
      this.patrolSpeed *= 1.12;
      this.attackWindup *= 0.78;
      this.alertTime = Math.min(this.alertTime, 0.35);
      this.effects?.ring({ x: this.x, z: this.z }, { color: 0xff3b6b, maxRadius: 5.2, duration: 0.7, y: 0.14, startRadius: 0.4 });
      this.effects?.burst({ x: this.x, y: 1.4, z: this.z }, { color: 0xff3b6b, count: 22, speed: 4.2, up: 2.6, size: 0.3, life: 0.6, gravity: 5, spread: 0.7 });
      this.audio?.play('alert');
      this.hooks.onBossEnrage?.(this);
    }
  }

  // Applied when the player strikes an aware guard (or a boss shrugs off an execution).
  receiveStrike(amount, fromAngle = null, opts = {}) {
    if (!this.alive) return { killed: false, hp: 0, maxHp: this.maxHp, damage: 0 };
    const dmg = Math.max(1, Math.round(amount * (opts.ignoreVulnerability ? 1 : this.strikeVulnerability)));
    this.hp = Math.max(0, this.hp - dmg);
    this.hitFlash = 0.28;
    this.awareness = 1;
    this.attacking = false;
    this.attackPhase = null;
    this.combat.attackers.delete(this);
    this.attackCooldownTimer = Math.max(this.attackCooldownTimer, 0.45);
    this._updateHealthBar();
    if (this.hp <= 0) {
      this.eliminate();
      return { killed: true, hp: 0, maxHp: this.maxHp, damage: dmg };
    }
    // Recoil + stagger so the player has a window to follow up or disengage.
    this.staggerT = this.boss ? 0.3 : 0.52;
    if (fromAngle !== null) {
      const kx = Math.sin(fromAngle);
      const kz = Math.cos(fromAngle);
      this._stepMove(kx * 0.62, kz * 0.62);
      this.targetFacing = Math.atan2(-kx, -kz);
    }
    const att = opts.attacker;
    const tx = att?.x ?? (fromAngle !== null ? this.x - Math.sin(fromAngle) * 2 : this.x);
    const tz = att?.z ?? (fromAngle !== null ? this.z - Math.cos(fromAngle) * 2 : this.z);
    if (this.state === 'ALERT' || this.state === 'CHASE') {
      this.lastKnown = { x: tx, z: tz };
      this.loseSightTimer = 0;
      this.needRepath = true;
      this.repathTimer = 0;
      if (this.state === 'ALERT') {
        this.alertFacing = Math.atan2(tx - this.x, tz - this.z);
        this.alertTime = Math.min(this.alertTime, 0.22);
      }
    } else {
      this._enterAlert({ x: tx, z: tz });
      this.alertTime = Math.min(this.alertTime, 0.24);
      if (this.boss) this.enraged = this.enraged || false;
    }
    this._checkEnrage();
    return { killed: false, hp: this.hp, maxHp: this.maxHp, damage: dmg };
  }

  // Stealth execution; bosses resist the first attempt and turn the fight real.
  stealthStrike(angle, attacker, opts = {}) {
    if (!this.alive) return { killed: false, hp: 0, maxHp: this.maxHp, damage: 0 };
    if (this.boss && !opts.allowBossKill && this.hp > this.maxHp * 0.5) {
      const res = this.receiveStrike(this.maxHp * 0.5, angle, { attacker, ignoreVulnerability: true });
      res.bossResist = true;
      res.killed = false;
      if (!this.enraged) this._checkEnrage();
      return res;
    }
    this.eliminate();
    return { killed: true, hp: 0, maxHp: this.maxHp, damage: this.hp };
  }

  _enterAlert(player) {
    const dx = player.x - this.x;
    const dz = player.z - this.z;
    this.awareness = 1;
    this.lastKnown = { x: player.x, z: player.z };
    this.alertFacing = Math.atan2(dx, dz);
    this.targetFacing = this.alertFacing;
    this.coverSpot = null;
    this._coverChecked = false;
    this._setState('ALERT');
    this.audio?.play('alert');
    this.effects?.alert({ x: this.x, z: this.z }, 0xffb14a);
    this.hooks.onAlert?.(this, player);
  }

  _returnToRoute() {
    this.attacking = false;
    this.attackPhase = null;
    this.combat.attackers.delete(this);
    this.coverSpot = null;
    this.searchCover = null;
    this._setState('RETURN');
    this.waiting = false;
    this.path = [];
    this.pathIndex = 0;
    this.needRepath = true;
    this.repathTimer = 0;
  }

  _resumePatrolArrival() {
    this._setState('PATROL');
    this.waiting = true;
    this.waitTimer = this.waitSeconds * this.waitScale;
    this.waitBaseFacing = this.facing;
    this.path = [];
    this.pathIndex = 0;
    this.awareness = 0;
    this.loseSightTimer = 0;
    this.coverSpot = null;
    this.searchCover = null;
  }

  hearAlert(x, z, radius = 7.5) {
    if (!this.alive) return false;
    if (!['PATROL', 'DETECT', 'RETURN'].includes(this.state)) return false;
    if (dist2D(this.x, this.z, x, z) > radius) return false;
    this._startSearch({ x, z }, Math.min(this.searchTime, 3.6));
    return true;
  }

  _canAttack() {
    return (
      this.combat.attackers.has(this) ||
      this.combat.attackers.size < (this.combat.maxAttackers || MAX_ATTACKERS)
    );
  }

  _beginAttack(player) {
    this.attacking = true;
    this.attackPhase = 'windup';
    this.attackTimer = 0;
    this.attackWindupRatio = 0;
    this.attackStrikeRatio = 0;
    this.attackAim = { x: player.x, z: player.z };
    this.combat.attackers.add(this);
    this.audio.play('spring');
  }

  _endAttack() {
    this.attacking = false;
    this.attackPhase = null;
    this.attackTimer = 0;
    this.attackWindupRatio = 0;
    this.attackStrikeRatio = 0;
    this.attackCooldownTimer = this.attackCooldownTime;
    this.combat.attackers.delete(this);
  }

  _updateAttack(dt, player, visible) {
    this.attackTimer += dt;
    const dist = dist2D(this.x, this.z, player.x, player.z);
    if (this.attackPhase === 'windup') {
      if (visible) {
        this.attackAim.x = player.x;
        this.attackAim.z = player.z;
      }
      const ax = this.attackAim.x - this.x;
      const az = this.attackAim.z - this.z;
      this.targetFacing = Math.atan2(ax, az);
      this.attackWindupRatio = clamp(this.attackTimer / this.attackWindup, 0, 1);
      if (this.attackTimer >= this.attackWindup) {
        this.attackPhase = 'strike';
        this.attackTimer = 0;
        this.attackStrikeRatio = 0;
        this.audio.play('player_attack');
        const inReach = dist <= this.attackRange + 0.62;
        const clear = !this.arena.losBlocked(this.x, this.z, player.x, player.z);
        // Jumping high enough above the swing dodges the hit.
        const heightOk = player.grounded || (player.y ?? 0) < 1.15;
        if (player.alive && inReach && clear && heightOk) {
          player.takeDamage(this.attackDamage);
        }
        this.effects?.slash?.(player, this.attackAim ? Math.atan2(this.attackAim.x - this.x, this.attackAim.z - this.z) : this.facing, {
          color: this.enraged ? 0xff3b6b : this.boss ? 0xffa64d : 0xffb07a,
          duration: 0.24,
          radius: this.boss ? 1.3 : 1.0,
        });
        this.hooks.onSwing?.(this, inReach && clear && heightOk);
      }
    } else if (this.attackPhase === 'strike') {
      this.attackStrikeRatio = clamp(this.attackTimer / 0.24, 0, 1);
      if (this.attackTimer >= 0.24) {
        this._endAttack();
      }
    }
  }

  eliminate() {
    if (!this.alive) return false;
    const prev = this.state;
    this.alive = false;
    this.state = 'ELIMINATED';
    this.fallT = 0;
    this.awareness = 0;
    this.attacking = false;
    this.attackPhase = null;
    this.staggerT = 0;
    this.combat.attackers.delete(this);
    this.path = [];
    this.visionMesh.visible = false;
    this.outline.visible = false;
    this.marker.visible = false;
    if (this.idleMarker) this.idleMarker.visible = false;
    if (this.bodyRing) this.bodyRing.visible = false;
    if (this.targetMarker) this.targetMarker.visible = false;
    if (this.hpBarBack) this.hpBarBack.visible = false;
    if (this.hpBarFill) this.hpBarFill.visible = false;
    this.hooks.onStateChange?.(this, prev, 'ELIMINATED');
    return true;
  }

  update(dt, now, player) {
    if (!this.alive) {
      this.fallT = Math.min(1, this.fallT + dt * 2.35);
      updateGuardRig(this.model, dt, now, {
        moving: false,
        state: 'ELIMINATED',
        speedNorm: 0,
        fall: this.fallT,
        seed: this.seed,
      });
      this.root.position.set(this.x, 0, this.z);
      this.root.rotation.y = this.facing;
      return;
    }

    this.stateTime += dt;
    this.repathTimer = Math.max(0, this.repathTimer - dt);
    this.attackCooldownTimer = Math.max(0, this.attackCooldownTimer - dt);
    if (this.staggerT > 0) this.staggerT = Math.max(0, this.staggerT - dt);
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt);
    const staggered = this.staggerT > 0;

    const dxp = player.x - this.x;
    const dzp = player.z - this.z;
    const dist = Math.hypot(dxp, dzp);
    const angleToPlayer = Math.atan2(dxp, dzp);
    const visible = this._canSeePlayer(player, dist, angleToPlayer);

    if (visible) {
      this.awareness = Math.min(1, this.awareness + dt * this._detectionRate(player, dist));
      this.lastKnown.x = player.x;
      this.lastKnown.z = player.z;
      this.lastKnownAngle = angleToPlayer;
      this.timeSinceSeen = 0;
    } else {
      this.timeSinceSeen += dt;
    }

    let moving = false;
    let speedNorm = 0;
    let turnRate = 10;

    if (!staggered) {
    switch (this.state) {
      case 'PATROL': {
        if (visible) {
          this._setState('DETECT');
          this.targetFacing = angleToPlayer;
          this.audio.play('suspicious');
          break;
        }
        this.awareness = Math.max(0, this.awareness - dt * 0.5);
        const wp = this.waypoints[this.wpIndex];
        if (this.waiting) {
          this.waitTimer -= dt;
          this.targetFacing = this.waitBaseFacing + Math.sin(now * 1.15 + this.seed) * 0.55;
          if (this.waitTimer <= 0) {
            this.waiting = false;
            this.wpIndex = (this.wpIndex + 1) % this.waypoints.length;
            this.needRepath = true;
            this.repathTimer = 0;
          }
        } else {
          const res = this._navigate(dt, this.patrolSpeed, wp, false);
          moving = res.moving;
          speedNorm = this.patrolSpeed / this.chaseSpeed;
          if (res.arrived) {
            this.waiting = true;
            this.waitTimer = this.waitSeconds * this.waitScale;
            this.waitBaseFacing = this.facing;
            this.path = [];
            this.pathIndex = 0;
          }
        }
        break;
      }
      case 'DETECT': {
        turnRate = 13;
        if (visible) {
          this.targetFacing = angleToPlayer;
          if (this.awareness >= 1) {
            this._enterAlert(player);
            break;
          }
        } else {
          this.awareness = Math.max(0, this.awareness - dt / (this.detectTime * 1.7));
          if (this.awareness <= 0.001) {
            this._returnToRoute();
            this.audio.play('back');
          }
        }
        break;
      }
      case 'ALERT': {
        turnRate = 15;
        if (visible) {
          this.lastKnown.x = player.x;
          this.lastKnown.z = player.z;
          this.alertFacing = angleToPlayer;
        }
        this.targetFacing = this.alertFacing;
        if (this.stateTime >= this.alertTime) {
          this._setState('CHASE');
          this.loseSightTimer = 0;
          this.needRepath = true;
          this.repathTimer = 0;
          this.coverSpot = null;
          this._coverChecked = false;
        }
        break;
      }
      case 'CHASE': {
        turnRate = 12;
        if (visible) {
          this.loseSightTimer = 0;
          this.lastKnown.x = player.x;
          this.lastKnown.z = player.z;
          this.coverSpot = null;
          this._coverChecked = false;
        } else {
          this.loseSightTimer += dt;
          if (!this.coverSpot && !this._coverChecked && this.loseSightTimer > 0.28) {
            this._coverChecked = true;
            this.coverSpot = this._findCoverSpot(this.lastKnown.x, this.lastKnown.z);
          }
        }

        if (this.attacking) {
          this._updateAttack(dt, player, visible);
          break;
        }

        if (visible && dist <= this.attackRange && this.attackCooldownTimer <= 0 && this._canAttack()) {
          this._beginAttack(player);
          this.targetFacing = angleToPlayer;
          break;
        }

        if (!visible && (this.loseSightTimer >= this.loseSightTime)) {
          this._startSearch(this.lastKnown, this.searchTime);
          break;
        }

        // Destination: direct chase when an attack slot is free, otherwise a
        // flanking arc around the target; cover spots when sight is lost.
        let dest = this.lastKnown;
        if (visible) {
          if (this._canAttack()) {
            dest = { x: player.x, z: player.z };
          } else {
            const flankAngle = angleToPlayer + this.flankSide * (0.82 + (this.index % 3) * 0.24);
            const flankR = this.attackRange + 0.95;
            const fx = player.x + Math.sin(flankAngle) * flankR;
            const fz = player.z + Math.cos(flankAngle) * flankR;
            dest = this.arena.losBlocked(fx, fz, player.x, player.z) ? { x: player.x, z: player.z } : { x: fx, z: fz };
          }
        } else if (this.coverSpot) {
          dest = this.coverSpot;
        }
        const res = this._navigate(dt, this.chaseSpeed, dest, true);
        moving = res.moving;
        speedNorm = this.chaseSpeed / this.chaseSpeed;
        if (!visible && this.coverSpot && res.arrived) {
          // Hold cover and scan from there instead of charging blindly.
          const lk = { ...this.lastKnown };
          this._startSearch(lk, this.searchTime);
          this.searchCover = { x: this.x, z: this.z };
          this.searchArrived = true;
          this.searchBaseFacing = Math.atan2(lk.x - this.x, lk.z - this.z);
          this.coverSpot = null;
        } else if (!visible && !this.coverSpot && res.arrived) {
          this._startSearch(this.lastKnown, this.searchTime);
          this.searchArrived = true;
          this.searchBaseFacing = this.facing;
        }
        break;
      }
      case 'SEARCH': {
        turnRate = 7;
        if (visible) {
          this.awareness = 1;
          this._enterAlert(player);
          break;
        }
        if (this.stateTime >= this.searchTimer) {
          this._returnToRoute();
          break;
        }
        if (!this.searchArrived) {
          const dest = this.searchCover || this.lastKnown;
          const res = this._navigate(dt, this.searchSpeed, dest, false);
          moving = res.moving;
          speedNorm = this.searchSpeed / this.chaseSpeed;
          if (res.arrived) {
            this.searchArrived = true;
            this.searchBaseFacing = this.facing;
            this.path = [];
            this.pathIndex = 0;
          }
        } else {
          this.targetFacing = this.searchBaseFacing + Math.sin(this.stateTime * 2.5 + this.seed) * 1.15;
          speedNorm = 0;
        }
        break;
      }
      case 'RETURN': {
        if (visible) {
          this._setState('DETECT');
          this.targetFacing = angleToPlayer;
          break;
        }
        const wp = this.waypoints[this.wpIndex];
        const res = this._navigate(dt, this.patrolSpeed * 1.12, wp, false);
        moving = res.moving;
        speedNorm = (this.patrolSpeed * 1.12) / this.chaseSpeed;
        if (res.arrived) {
          this._resumePatrolArrival();
        }
        break;
      }
      default:
        break;
    }
    } else {
      moving = false;
      speedNorm = 0;
      if (this.attacking) {
        this.attacking = false;
        this.attackPhase = null;
        this.attackTimer = 0;
        this.attackWindupRatio = 0;
        this.attackStrikeRatio = 0;
        this.combat.attackers.delete(this);
        this.attackCooldownTimer = Math.max(this.attackCooldownTimer, 0.4);
      }
    }

    // Facing update (skipped while attacking — _updateAttack sets it directly).
    this.facing = dampAngle(this.facing, this.targetFacing, turnRate, dt);

    this.isMoving = moving;
    this.speedNorm = speedNorm;
    this.root.position.set(this.x, 0, this.z);
    this.root.rotation.y = this.facing;

    this._applyConeStyle();
    this._updateConeGeometry();
    this._losToPlayer = !this.arena.losBlocked(this.x, this.z, player.x, player.z);
    this._updateMarker();
    this._updateHealthBar();

    updateGuardRig(this.model, dt, now, {
      moving,
      speedNorm,
      state: this.state,
      lookYaw: this.targetFacing - this.facing,
      attackWindup: this.attackPhase === 'windup' ? this.attackWindupRatio : 0,
      attackStrike: this.attackPhase === 'strike' ? this.attackStrikeRatio : 0,
      fall: 0,
      waiting: this.waiting,
      seed: this.seed,
      stagger: staggered ? clamp(this.staggerT / 0.52, 0, 1) : 0,
      enraged: this.enraged,
    });
  }

  _applyConeStyle() {
    const style = STATE_COLORS[this.state] || STATE_COLORS.PATROL;
    const show = this.alive && this.showCone;
    this.visionMesh.visible = show;
    this.outline.visible = show;
    this.visionMat.color.setHex(style.hex);
    this.outlineMat.color.setHex(style.hex);
    if (this.state === 'DETECT') {
      this.visionMat.opacity = style.fill + this.awareness * 0.12;
      this.outlineMat.opacity = 0.55 + this.awareness * 0.35;
    } else {
      this.visionMat.opacity = style.fill;
      this.outlineMat.opacity = style.line;
    }
  }

  _updateConeGeometry() {
    if (!this.alive) return;
    const segs = this.coneSegments;
    const half = this.fov / 2;
    const positions = this.visionGeo.attributes.position.array;
    const outline = this.outlineGeo.attributes.position.array;
    const y = 0.075;
    positions[0] = this.x;
    positions[1] = y;
    positions[2] = this.z;
    outline[0] = this.x;
    outline[1] = y + 0.012;
    outline[2] = this.z;
    for (let i = 0; i <= segs; i++) {
      const a = this.facing - half + (i / segs) * this.fov;
      const dx = Math.sin(a);
      const dz = Math.cos(a);
      const hit = this.arena.raycast2D(this.x, this.z, dx, dz, this.visionRange);
      const r = Math.max(0.18, hit - 0.02);
      const px = this.x + dx * r;
      const pz = this.z + dz * r;
      const idx = (i + 1) * 3;
      positions[idx] = px;
      positions[idx + 1] = y;
      positions[idx + 2] = pz;
      outline[idx] = px;
      outline[idx + 1] = y + 0.012;
      outline[idx + 2] = pz;
    }
    const endIdx = (segs + 2) * 3;
    outline[endIdx] = this.x;
    outline[endIdx + 1] = y + 0.012;
    outline[endIdx + 2] = this.z;
    this.visionGeo.attributes.position.needsUpdate = true;
    this.outlineGeo.attributes.position.needsUpdate = true;
  }

  _updateMarker() {
    if (!this.alive) {
      this.marker.visible = false;
      if (this.idleMarker) this.idleMarker.visible = false;
      if (this.targetMarker) this.targetMarker.visible = false;
      return;
    }
    if (this.targetMarker) {
      this.targetMarker.visible = true;
      this.targetMarker.rotation.y = this.stateTime * 2.6 + this.seed;
      this.targetMarker.position.y = this.markerY + 0.64 + Math.sin(this.stateTime * 2.4 + this.seed) * 0.07;
    }
    let show = true;
    let symbol = 'question';
    let opacity = 1;
    let scale = 0.74;
    if (this.state === 'DETECT') {
      symbol = 'question';
      opacity = 0.28 + this.awareness * 0.72;
      scale = 0.56 + this.awareness * 0.24;
    } else if (this.state === 'ALERT') {
      symbol = 'alert';
      scale = 0.86 + Math.sin(this.stateTime * 22) * 0.05;
    } else if (this.state === 'CHASE') {
      symbol = 'alert';
      scale = 0.84;
    } else if (this.state === 'SEARCH') {
      symbol = 'search';
      opacity = 0.92;
      scale = 0.7;
    } else {
      show = false;
    }
    this.marker.visible = show;
    if (this.idleMarker) {
      const showIdle = this.showEnemyMarkers && this._losToPlayer && !show;
      this.idleMarker.visible = showIdle;
      if (showIdle) {
        this.idleMarker.position.y = this.markerY - 0.06 + Math.sin(this.stateTime * 2.1 + this.seed) * 0.04;
      }
    }
    if (!show) return;
    if (this._markerSymbol !== symbol) {
      const textures = getMarkerTextures();
      this.marker.material.map = textures[symbol];
      this.marker.material.needsUpdate = true;
      this._markerSymbol = symbol;
    }
    this.marker.material.opacity = opacity;
    this.marker.scale.set(scale, scale, 1);
    this.marker.position.y = this.markerY + Math.sin(this.stateTime * 3 + this.seed) * 0.04;
  }

  dispose() {
    this.combat.attackers.delete(this);
    this.scene.remove(this.root);
    this.scene.remove(this.visionMesh);
    this.scene.remove(this.outline);
    this.visionGeo.dispose();
    this.visionMat.dispose();
    this.outlineGeo.dispose();
    this.outlineMat.dispose();
    this.marker.material.dispose();
    if (this.idleMarker) this.idleMarker.material.dispose();
    if (this.bodyRing) {
      this.bodyRing.geometry.dispose();
      this.bodyRing.material.dispose();
    }
    if (this.hpBarBack) this.hpBarBack.material.dispose();
    if (this.hpBarFill) this.hpBarFill.material.dispose();
    if (this.targetMarker) {
      this.targetMarker.geometry.dispose();
      this.targetMarker.material.dispose();
    }
    disposeModel(this.model);
  }
}
