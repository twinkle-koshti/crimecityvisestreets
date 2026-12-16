// Player-controlled assassin: movement, collision, hiding, abilities and
// procedural animation state.

import * as THREE from 'three';
import {
  CHARACTERS_BY_ID,
  CHARACTERS,
  PLAYER_RADIUS,
  TAKEDOWN_COOLDOWN,
  ATTACK_ANIM_TIME,
  PLAYER_INVULN_SECONDS,
  HIDE_EXPOSE_RADIUS,
} from './config.js';
import { clamp, damp, dampAngle, dist2D } from './geometry.js';
import { createAssassinModel, updateAssassinRig, disposeModel, createParachute } from './models.js';

const GRAVITY = 16;
const JUMP_VELOCITY = 8.4;
const LAUNCH_VELOCITY = 27;
const CHUTE_DESCENT = -3.0;
const CHUTE_MOVE_SPEED = 4.2;

export class Assassin {
  constructor(scene, characterId, x, z, arena, audio, effects, hooks = {}) {
    this.scene = scene;
    this.arena = arena;
    this.audio = audio;
    this.effects = effects;
    this.hooks = hooks;
    this.cfg = CHARACTERS_BY_ID[characterId] || CHARACTERS[0];
    this.characterId = this.cfg.id;
    this.radius = PLAYER_RADIUS;

    this.model = createAssassinModel(this.characterId);
    this.root = this.model.root;
    this.root.position.set(x, 0, z);
    this.root.rotation.y = Math.PI; // face "up" the map initially
    scene.add(this.root);

    // Ground shadow + selection ring to keep the player readable in top-down.
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.52, 20), shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.022;
    this.root.add(shadow);

    const ringMat = new THREE.MeshBasicMaterial({
      color: this.cfg.palette.glow,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.58, 0.68, 28), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.032;
    this.root.add(ring);
    this.shadowMesh = shadow;
    this.ringMesh = ring;
    this.ringMat = ringMat;
    this.shadowMat = shadowMat;

    // Vertical movement: jumping, falling and parachute.
    this.y = 0;
    this.vy = 0;
    this.grounded = true;
    this.airborne = false;
    this.parachuteOpen = false;
    this.maxAltitude = 0;
    const cpal = this.cfg.palette;
    this.parachute = createParachute({ main: cpal.trim, second: cpal.accent, third: 0xffd36b });
    this.parachute.group.visible = false;
    this.root.add(this.parachute.group);

    this.x = x;
    this.z = z;
    this.facing = Math.PI;
    this.targetFacing = Math.PI;
    this.moveDir = { x: 0, z: 0 };
    this.lastMoveDir = { x: 0, z: -1 };
    this.isMoving = false;
    this.isRunning = false;
    this.speedNorm = 0;

    this.maxHp = this.cfg.hp;
    this.hp = this.cfg.hp;
    this.alive = true;
    this.invuln = 0;

    this.hidden = false;
    this.hideSpot = null;
    this.hideBlend = 0;

    // Ability state.
    const ab = this.cfg.ability;
    this.abilityId = ab.id;
    this.abilityName = ab.name;
    this.abilityCooldownMax = ab.cooldown;
    this.abilityCooldown = 0;
    this.abilityWasReady = true;
    this.dashTimer = 0;
    this.dashDuration = ab.duration || 0.22;
    this.dashDistance = ab.distance || 5.2;
    this.dashDir = { x: 0, z: -1 };
    this.dashTrailTimer = 0;
    this.veilTime = 0;
    this.galeTime = 0;
    this.abilityActiveTime = 0;
    this.abilityDuration = ab.duration || 0;

    // Takedown animation.
    this.actionT = -1;
    this.takedownCooldown = 0;
    this.lungeSpeed = 3.4;

    // Footsteps.
    this.stepTimer = 0;
    this.walkPhase = 0;
    this._stepCycle = 0;

    this.time = 0;
    this._updateRingStyle();
    this.root.position.set(this.x, 0, this.z);
    this.root.rotation.y = this.facing;
  }

  get position() {
    return { x: this.x, z: this.z };
  }

  get abilityInfo() {
    const ab = this.cfg.ability;
    return {
      id: this.abilityId,
      name: ab.name,
      icon: ab.icon,
      cooldown: this.abilityCooldown,
      cooldownMax: this.abilityCooldownMax,
      active: this.abilityActiveTime > 0,
      ready: this.abilityCooldown <= 0,
    };
  }

  isConcealedFrom(distance, guard) {
    if (!this.grounded) return false;
    if (this.hidden && distance > HIDE_EXPOSE_RADIUS) return true;
    if (this.veilTime > 0 && distance > 1.15) return true;
    if (guard && guard.state === 'SEARCH' && distance > 4.2 && this.hidden) return true;
    return false;
  }

  _updateRingStyle() {
    if (!this.ringMat) return;
    if (!this.alive) {
      this.ringMat.opacity = 0.15;
      return;
    }
    if (this.hidden) {
      this.ringMat.color.setHex(0x9d8cff);
      this.ringMat.opacity = 0.55;
    } else if (this.veilTime > 0) {
      this.ringMat.color.setHex(0xff6b82);
      this.ringMat.opacity = 0.9;
    } else if (this.galeTime > 0) {
      this.ringMat.color.setHex(0xb8d4ff);
      this.ringMat.opacity = 0.9;
    } else {
      this.ringMat.color.setHex(this.cfg.palette.glow);
      this.ringMat.opacity = 0.72;
    }
  }

  startTakedownAction(angle) {
    if (!this.alive) return false;
    if (this.actionT >= 0) return false;
    this.facing = angle;
    this.targetFacing = angle;
    this.root.rotation.y = angle;
    this.actionT = 0;
    this.takedownCooldown = TAKEDOWN_COOLDOWN;
    return true;
  }

  canTakedown() {
    return this.alive && this.grounded && this.actionT < 0 && this.takedownCooldown <= 0 && this.dashTimer <= 0;
  }

  jumpOrChute() {
    if (!this.alive) return false;
    if (this.grounded) {
      if (this.hidden) {
        this.hidden = false;
        this.hideSpot = null;
        this.hooks.onHideChange?.(false);
        this._updateRingStyle();
      }
      this.grounded = false;
      this.airborne = true;
      this.vy = JUMP_VELOCITY;
      this.y = Math.max(this.y, 0.02);
      this.audio.play('jump');
      this.effects.ring({ x: this.x, z: this.z }, { color: this.cfg.palette.glow, maxRadius: 1.6, duration: 0.32, y: 0.1, startRadius: 0.3 });
      this.hooks.onJump?.();
      return true;
    }
    if (!this.parachuteOpen && this.y > 1.1) {
      return this.deployParachute();
    }
    return false;
  }

  deployParachute() {
    if (this.parachuteOpen || !this.alive) return false;
    this.parachuteOpen = true;
    this.vy = Math.min(this.vy, CHUTE_DESCENT);
    this.parachute.group.visible = true;
    this.parachute.canopy.scale.setScalar(0.25);
    this.audio.play('parachute');
    this.effects.ring({ x: this.x, y: this.y + 0.4, z: this.z }, { color: this.cfg.palette.accent, maxRadius: 3.2, duration: 0.45, y: this.y + 0.4, startRadius: 0.4 });
    this.effects.burst(
      { x: this.x, y: this.y + 2.4, z: this.z },
      { color: 0xffffff, count: 12, speed: 1.8, up: 0.5, size: 0.22, life: 0.5, gravity: 1.2, spread: 0.8 },
    );
    this.hooks.onParachute?.();
    return true;
  }

  launchFromSky(power = LAUNCH_VELOCITY) {
    if (!this.alive) return false;
    this.grounded = false;
    this.airborne = true;
    this.parachuteOpen = false;
    this.parachute.group.visible = false;
    this.y = Math.max(this.y, 0.02);
    this.vy = power;
    this.audio.play('launch');
    this.effects.ring({ x: this.x, z: this.z }, { color: 0x4cecff, maxRadius: 4.0, duration: 0.55, y: 0.12, startRadius: 0.5 });
    this.effects.burst(
      { x: this.x, y: 0.5, z: this.z },
      { color: 0x4cecff, count: 16, speed: 2.6, up: 3.8, size: 0.26, life: 0.6, gravity: 0.3, spread: 0.7 },
    );
    this.hooks.onLaunch?.();
    return true;
  }

  syncRoot() {
    this.root.position.set(this.x, this.y || 0, this.z);
    this.root.rotation.y = this.facing;
  }

  tryUseAbility() {
    if (!this.alive || !this.grounded || this.abilityCooldown > 0 || this.dashTimer > 0) return false;
    const ab = this.cfg.ability;
    this.abilityCooldown = ab.cooldown;
    this.abilityWasReady = false;
    this.abilityActiveTime = ab.duration || 0;
    this.abilityDuration = ab.duration || 0;
    if (ab.id === 'dash') {
      const dir =
        this.isMoving && (this.moveDir.x !== 0 || this.moveDir.z !== 0)
          ? this.moveDir
          : { x: Math.sin(this.facing), z: Math.cos(this.facing) };
      const len = Math.hypot(dir.x, dir.z) || 1;
      this.dashDir = { x: dir.x / len, z: dir.z / len };
      this.dashTimer = this.dashDuration;
      this.dashTrailTimer = 0;
      this.facing = Math.atan2(this.dashDir.x, this.dashDir.z);
      this.targetFacing = this.facing;
      this.invuln = Math.max(this.invuln, this.dashDuration + 0.12);
      this.effects.ability({ x: this.x, y: 0.2, z: this.z }, this.cfg.palette.glow);
      this.audio.play('ability');
    } else if (ab.id === 'veil') {
      this.veilTime = ab.duration;
      this.effects.ability({ x: this.x, y: 0.2, z: this.z }, 0xff6b82);
      this.effects.hide({ x: this.x, z: this.z }, 0xff6b82);
      this.audio.play('ability');
    } else {
      this.galeTime = ab.duration;
      this.effects.ability({ x: this.x, y: 0.2, z: this.z }, 0xb8d4ff);
      this.audio.play('ability');
    }
    this._updateRingStyle();
    return true;
  }

  takeDamage(amount) {
    if (!this.alive || this.invuln > 0) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.invuln = PLAYER_INVULN_SECONDS;
    this.effects.hit({ x: this.x, z: this.z }, 0xff5a6e);
    this.audio.play('hurt');
    this.hooks.onHurt?.(amount);
    if (this.hp <= 0) {
      this.alive = false;
      this.actionT = -1;
      this.dashTimer = 0;
      this.hidden = false;
      this._updateRingStyle();
      this.hooks.onDeath?.();
    }
    return true;
  }

  faceTowardsPoint(tx, tz) {
    this.targetFacing = Math.atan2(tx - this.x, tz - this.z);
  }

  _moveWithCollision(dx, dz) {
    if (dx === 0 && dz === 0) return false;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.28));
    const sx = dx / steps;
    const sz = dz / steps;
    let collided = false;
    for (let i = 0; i < steps; i++) {
      const pos = { x: this.x + sx, z: this.z + sz };
      if (this.arena.resolveCircle(pos, this.radius)) collided = true;
      this.x = pos.x;
      this.z = pos.z;
    }
    return collided;
  }

  update(dt, now, input, gameplayActive = true) {
    this.time = now;
    if (!this.alive) {
      updateAssassinRig(this.model, dt, now, {
        moving: false,
        hidden: false,
        speedNorm: 0,
        actionT: undefined,
      });
      this.root.position.set(this.x, this.y, this.z);
      this.root.rotation.y = this.facing;
      return;
    }

    this.invuln = Math.max(0, this.invuln - dt);
    this.takedownCooldown = Math.max(0, this.takedownCooldown - dt);

    // Vertical physics: jump / fall / parachute descent / landing.
    let landedImpact = 0;
    if (!this.grounded) {
      if (this.parachuteOpen) {
        this.vy = damp(this.vy, CHUTE_DESCENT, 4.0, dt);
      } else {
        this.vy -= GRAVITY * dt;
        this.vy = Math.max(this.vy, -32);
      }
      this.y += this.vy * dt;
      if (this.y > this.maxAltitude) this.maxAltitude = this.y;
      if (this.y <= 0) {
        this.y = 0;
        landedImpact = this.vy;
        this.vy = 0;
        this.grounded = true;
        this.airborne = false;
        const hadChute = this.parachuteOpen;
        this.parachuteOpen = false;
        this.parachute.group.visible = false;
        this.audio.play('land');
        this.effects.ring({ x: this.x, z: this.z }, { color: hadChute ? 0xffffff : this.cfg.palette.glow, maxRadius: hadChute ? 2.6 : 1.8, duration: 0.35, y: 0.1, startRadius: 0.3 });
        this.hooks.onLand?.(landedImpact, hadChute);
        if (landedImpact < -14) {
          const dmg = Math.round((-landedImpact - 14) * 5);
          if (dmg > 0) this.takeDamage(dmg);
        }
        this._updateRingStyle();
      }
    } else {
      this.y = 0;
      this.vy = 0;
    }
    this.airborne = !this.grounded;

    // Ability timers.
    if (this.abilityCooldown > 0) {
      this.abilityCooldown = Math.max(0, this.abilityCooldown - dt);
      if (this.abilityCooldown <= 0 && !this.abilityWasReady) {
        this.abilityWasReady = true;
        this.audio.play('ability_ready');
      }
    }
    if (this.abilityActiveTime > 0) this.abilityActiveTime = Math.max(0, this.abilityActiveTime - dt);
    if (this.veilTime > 0) this.veilTime = Math.max(0, this.veilTime - dt);
    if (this.galeTime > 0) this.galeTime = Math.max(0, this.galeTime - dt);

    const moveX = gameplayActive ? input.x : 0;
    const moveZ = gameplayActive ? input.z : 0;
    const mag = gameplayActive ? input.magnitude : 0;
    const wantRun = gameplayActive && input.running && mag > 0.05;
    let moving = false;
    let running = false;
    let currentSpeed = 0;

    if (this.dashTimer > 0) {
      const step = Math.min(dt, this.dashTimer);
      const dist = (this.dashDistance / this.dashDuration) * step;
      this._moveWithCollision(this.dashDir.x * dist, this.dashDir.z * dist);
      this.dashTimer -= dt;
      this.dashTrailTimer -= dt;
      if (this.dashTrailTimer <= 0) {
        this.dashTrailTimer = 0.055;
        this.effects.burst(
          { x: this.x, y: 0.75, z: this.z },
          { color: this.cfg.palette.glow, count: 4, speed: 0.8, up: 0.4, size: 0.22, life: 0.32, gravity: 0.5, spread: 0.3 },
        );
      }
      if (this.dashTimer <= 0) {
        this.dashTimer = 0;
        this.effects.dash({ x: this.x, z: this.z }, this.cfg.palette.glow);
        this.dashTrailTimer = 0;
      }
      moving = true;
      currentSpeed = this.cfg.runSpeed;
      this.stepTimer = 0.12;
    } else if (mag > 0.05) {
      let dirX = moveX;
      let dirZ = moveZ;
      const len = Math.hypot(dirX, dirZ);
      if (len > 0.0001) {
        dirX /= len;
        dirZ /= len;
      }
      this.moveDir.x = dirX;
      this.moveDir.z = dirZ;
      this.lastMoveDir.x = dirX;
      this.lastMoveDir.z = dirZ;
      running = wantRun;
      let speed = running ? this.cfg.runSpeed : this.cfg.speed;
      if (this.galeTime > 0) speed *= this.cfg.ability.speedMult || 1.5;
      if (this.parachuteOpen) speed = CHUTE_MOVE_SPEED;
      else if (!this.grounded) speed = Math.min(speed, 4.6);
      if (mag < 0.65) speed *= 0.55 + (mag / 0.65) * 0.45;
      currentSpeed = speed;
      this._moveWithCollision(dirX * speed * dt, dirZ * speed * dt);
      this.targetFacing = Math.atan2(dirX, dirZ);
      moving = true;
    }

    // Takedown lunge and animation progress (ground only).
    if (this.actionT >= 0 && this.grounded) {
      if (this.actionT < 0.42) {
        const fx = Math.sin(this.facing);
        const fz = Math.cos(this.facing);
        this._moveWithCollision(fx * this.lungeSpeed * dt, fz * this.lungeSpeed * dt);
      }
      this.actionT += dt / ATTACK_ANIM_TIME;
      if (this.actionT >= 1) this.actionT = -1;
    }

    this.isMoving = moving;
    this.isRunning = running;
    this.speedNorm = clamp(currentSpeed / this.cfg.runSpeed, 0, 1);

    // Smooth facing.
    if (this.actionT >= 0) {
      // keep facing locked to target while slashing
    } else if (this.dashTimer > 0) {
      this.facing = dampAngle(this.facing, this.targetFacing, 22, dt);
    } else if (moving) {
      this.facing = dampAngle(this.facing, this.targetFacing, 16, dt);
    } else if (!gameplayActive) {
      this.facing = dampAngle(this.facing, this.targetFacing, 8, dt);
    }

    // Hiding detection from shadow pools (only while on foot on the ground).
    const spot = gameplayActive && this.grounded ? this.arena.hideAt(this.x, this.z) : this.hideSpot;
    const nowHidden = gameplayActive ? (this.grounded ? !!spot : false) : this.hidden;
    if (nowHidden !== this.hidden) {
      this.hidden = nowHidden;
      this.hideSpot = spot;
      if (nowHidden) {
        this.effects.hide({ x: this.x, z: this.z }, 0x9d8cff);
        this.audio.play('hide');
      } else {
        this.audio.play('unhide');
      }
      this.hooks.onHideChange?.(this.hidden);
      this._updateRingStyle();
    } else if (nowHidden) {
      this.hideSpot = spot;
    }

    if (this.veilTime > 0) this._updateRingStyle();

    // Footstep audio and animation cadence.
    if (moving && this.dashTimer <= 0) {
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        this.stepTimer = running ? 0.27 : 0.41;
        this._stepCycle = (this._stepCycle + 1) % 2;
        this.audio.play('footstep', { running, surface: this._stepCycle ? 1.05 : 0.96 });
        this.hooks.onFootstep?.({ running });
      }
    } else if (!moving) {
      this.stepTimer = Math.min(this.stepTimer, 0.08);
    }

    // Ring pulse when invulnerable after a hit.
    this.ringMat.opacity = this.hidden ? 0.55 : 0.72 + Math.sin(now * 3) * 0.08;
    if (this.invuln > 0 && Math.floor(now * 16) % 2 === 0) {
      this.ringMat.opacity = 0.35;
    }

    updateAssassinRig(this.model, dt, now, {
      moving,
      running,
      speedNorm: this.speedNorm,
      hidden: this.hidden,
      veil: this.veilTime > 0,
      gale: this.galeTime > 0,
      actionT: this.actionT >= 0 ? Math.min(1, this.actionT) : undefined,
      airborne: !this.grounded,
      parachute: this.parachuteOpen,
    });

    // Parachute sway + opening animation.
    if (this.parachuteOpen) {
      const p = this.parachute.canopy;
      if (p.scale.x < 0.99) p.scale.setScalar(Math.min(1, p.scale.x + dt * 4.5));
      p.rotation.z = Math.sin(now * 2.2) * 0.09;
      p.rotation.x = Math.cos(now * 1.6) * 0.06;
      this.parachute.group.rotation.y = Math.sin(now * 1.4) * 0.12;
    }

    // Root carries altitude; ground shadow + ring stay glued to the floor.
    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.y = this.facing;
    this.shadowMesh.position.y = 0.022 - this.y;
    this.ringMesh.position.y = 0.032 - this.y;
    const altShrink = this.y > 0.05 ? clamp(1 - this.y * 0.018, 0.55, 1) : 1;
    this.shadowMesh.scale.setScalar(altShrink);
    this.shadowMesh.material.opacity = (this.hidden ? 0.55 : 0.42) * clamp(1 - this.y * 0.02, 0.35, 1);
    this.ringMesh.rotation.z += dt * 0.8;
    const s = 1 + Math.sin(now * 3.4) * 0.05;
    this.ringMesh.scale.set(s, s, 1);

    // Airborne ring tint for readability.
    if (!this.grounded && this.alive) {
      this.ringMat.color.setHex(this.parachuteOpen ? 0xffd36b : 0x4cecff);
      this.ringMat.opacity = 0.9;
    }
  }

  distanceTo(x, z) {
    return dist2D(this.x, this.z, x, z);
  }

  dispose() {
    this.scene.remove(this.root);
    this.ringMesh.geometry.dispose();
    this.ringMat.dispose();
    this.shadowMesh.geometry.dispose();
    this.shadowMat.dispose();
    this.root.remove(this.parachute.group);
    for (const m of this.parachute.mats || []) m.dispose?.();
    for (const g of this.parachute.geos || []) g.dispose?.();
    disposeModel(this.model);
  }
}
