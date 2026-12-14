import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { clamp, dampAngle, dist2D } from './mathUtils.js';
import { HealthBar } from './HealthBar.js';

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

const CORE_COLORS = {
  soldier: 0xff5a2a,
  bruiser: 0xff2f12,
  striker: 0xffc22a,
  sniper: 0x3fb6ff,
  dummy: 0x9aa4b2,
  emberbot: 0xff8a2a,
  arcbot: 0x45d0ff,
  voidling: 0xb06bff,
};

const BODY_SCALE = {
  soldier: 1,
  bruiser: 1.16,
  striker: 0.92,
  sniper: 1,
  dummy: 1,
  emberbot: 0.96,
  arcbot: 1,
  voidling: 1.1,
};

// Voidbot minion with a lightweight behavior state machine.
// States: patrol -> chase / strafe -> windup -> (hit) ... plus retreat and dodge.
// Personalities (soldier / bruiser / striker / sniper / dummy) change stats and tactics.
export class Enemy {
  constructor(scene, index = 0) {
    this.scene = scene;
    this.index = index;
    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.group.add(this.body);

    this.mats = {
      dark: new THREE.MeshStandardMaterial({ color: 0x2a2e39, roughness: 0.6, metalness: 0.45 }),
      trim: new THREE.MeshStandardMaterial({ color: 0x171a21, roughness: 0.7, metalness: 0.3 }),
      core: new THREE.MeshStandardMaterial({
        color: 0x4a1408,
        emissive: 0xff5a2a,
        emissiveIntensity: 1.8,
        roughness: 0.35,
      }),
    };

    const box = (w, h, d, mat, x = 0, y = 0, z = 0) => {
      const mesh = new THREE.Mesh(UNIT_BOX, mat);
      mesh.scale.set(w, h, d);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      return mesh;
    };

    this.body.add(box(0.56, 0.62, 0.4, this.mats.dark, 0, 1.26, 0));
    this.body.add(box(0.2, 0.2, 0.06, this.mats.core, 0, 1.32, 0.21));
    this.head = new THREE.Group();
    this.head.position.set(0, 1.76, 0);
    this.head.add(box(0.3, 0.28, 0.3, this.mats.dark));
    this.head.add(box(0.26, 0.07, 0.05, this.mats.core, 0, 0.02, 0.16));
    this.body.add(this.head);

    this.armL = new THREE.Group();
    this.armL.position.set(-0.36, 1.42, 0);
    this.armL.add(box(0.14, 0.48, 0.14, this.mats.trim, 0, -0.24, 0));
    this.armR = new THREE.Group();
    this.armR.position.set(0.36, 1.42, 0);
    this.armR.add(box(0.14, 0.48, 0.14, this.mats.trim, 0, -0.24, 0));
    this.body.add(this.armL, this.armR);

    this.legL = new THREE.Group();
    this.legL.position.set(-0.16, 0.95, 0);
    this.legL.add(box(0.17, 0.62, 0.19, this.mats.trim, 0, -0.33, 0));
    this.legL.add(box(0.2, 0.1, 0.3, this.mats.dark, 0, -0.66, 0.05));
    this.legR = new THREE.Group();
    this.legR.position.set(0.16, 0.95, 0);
    this.legR.add(box(0.17, 0.62, 0.19, this.mats.trim, 0, -0.33, 0));
    this.legR.add(box(0.2, 0.1, 0.3, this.mats.dark, 0, -0.66, 0.05));
    this.body.add(this.legL, this.legR);

    this.healthBar = new HealthBar(1.0);
    this.healthBar.group.position.set(0, 2.25, 0);
    this.group.add(this.healthBar.group);

    this.group.visible = false;
    scene.add(this.group);

    this.active = false;
    this.dead = false;
    this.personality = 'soldier';
    this.conf = CONFIG.enemy.personalities.soldier;
    this.maxHp = CONFIG.enemy.hp;
    this.hp = this.maxHp;
    this.damageValue = CONFIG.enemy.damage;
    this.speedValue = CONFIG.enemy.speed;

    this.phase = 0;
    this.time = Math.random() * 10;
    this.attackCooldown = 0;
    this.rangedCooldown = 0;
    this.windup = 0;
    this.windupKind = '';
    this.flashTimer = 0;
    this.dodgeFlash = 0;
    this.deathTimer = 0;

    // AI state
    this.state = 'patrol';
    this.stateTime = 0;
    this.strafeDir = Math.random() < 0.5 ? 1 : -1;
    this.strafeFlipTimer = 2 + Math.random() * 2;
    this.moving = false;
    this.anchor = { x: 0, z: 0 };
    this.patrolPoint = { x: 0, z: 0 };
    this.patrolTimer = 0;
    this.dodgeTimer = 0;
    this.dodgeCooldown = 0;
    this.dodgeVel = new THREE.Vector3();
    this.enraged = false;
  }

  spawn(x, z, personality = 'soldier', scaling = { hp: 1, damage: 1, speed: 1 }) {
    const conf = CONFIG.enemy.personalities[personality] ?? CONFIG.enemy.personalities.soldier;
    this.personality = personality;
    this.conf = conf;
    this.maxHp = Math.round(CONFIG.enemy.hp * conf.hp * scaling.hp);
    this.hp = this.maxHp;
    this.damageValue = CONFIG.enemy.damage * conf.damage * scaling.damage;
    this.speedValue = CONFIG.enemy.speed * conf.speed * scaling.speed;

    this.active = true;
    this.dead = false;
    this.group.visible = true;
    this.group.position.set(x, 0, z);
    this.group.scale.setScalar(BODY_SCALE[personality] ?? 1);
    this.body.rotation.set(0, 0, 0);
    this.body.position.y = 0;
    this.group.rotation.y = Math.random() * Math.PI * 2;
    this.healthBar.setVisible(true);
    this.healthBar.setRatio(1);

    this.attackCooldown = 0.8;
    this.rangedCooldown = 1 + Math.random() * 1.5;
    this.windup = 0;
    this.windupKind = '';
    this.flashTimer = 0;
    this.dodgeFlash = 0;
    this.deathTimer = 0;
    this.state = conf.role === 'dummy' ? 'dummy' : 'patrol';
    this.stateTime = 0;
    this.moving = false;
    this.dodgeTimer = 0;
    this.dodgeCooldown = 0;
    this.enraged = false;
    this.anchor.x = x;
    this.anchor.z = z;
    this.pickPatrolPoint();

    this.mats.core.color.setHex(0x1a1a22);
    this.mats.core.emissive.setHex(CORE_COLORS[personality] ?? 0xff5a2a);
    this.mats.core.emissiveIntensity = 1.8;
  }

  pickPatrolPoint() {
    const angle = Math.random() * Math.PI * 2;
    const radius = 2 + Math.random() * 5;
    this.patrolPoint.x = this.anchor.x + Math.sin(angle) * radius;
    this.patrolPoint.z = this.anchor.z + Math.cos(angle) * radius;
  }

  takeDamage(amount) {
    if (!this.active || this.dead) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.healthBar.setRatio(this.hp / this.maxHp);
    this.flashTimer = 0.22;
    if (this.hp <= 0) {
      this.dead = true;
      this.state = 'dead';
      this.deathTimer = 0;
      this.healthBar.setVisible(false);
      return true; // caller awards score exactly once
    }
    return false;
  }

  // Called by the Game when the player attacks nearby: personality-based sidestep.
  reactToAttack(attackPos) {
    if (!this.active || this.dead || this.personality === 'dummy') return false;
    if (this.dodgeCooldown > 0) return false;
    const d = dist2D(this.group.position.x, this.group.position.z, attackPos.x, attackPos.z);
    if (d > 6.5) return false;
    if (Math.random() > this.conf.dodgeChance) {
      this.dodgeCooldown = 0.5;
      return false;
    }
    let ax = this.group.position.x - attackPos.x;
    let az = this.group.position.z - attackPos.z;
    const len = Math.hypot(ax, az);
    if (len < 0.01) {
      ax = 0;
      az = 1;
    } else {
      ax /= len;
      az /= len;
    }
    const side = Math.random() < 0.5 ? 1 : -1;
    this.dodgeVel.set(az * side, 0, -ax * side).multiplyScalar(CONFIG.enemy.dodgeSpeed);
    this.dodgeTimer = 0.22;
    this.dodgeCooldown = CONFIG.enemy.dodgeCooldown;
    this.dodgeFlash = 0.25;
    return true;
  }

  faceTarget(tx, tz, dt, rate = 9) {
    const yaw = Math.atan2(tx - this.group.position.x, tz - this.group.position.z);
    this.group.rotation.y = dampAngle(this.group.rotation.y, yaw, rate, dt);
  }

  moveForward(speed, dt) {
    this.group.position.x += Math.sin(this.group.rotation.y) * speed * dt;
    this.group.position.z += Math.cos(this.group.rotation.y) * speed * dt;
    this.moving = true;
  }

  // Move sideways around the target, gently correcting toward `desiredRadius`.
  strafeAround(tx, tz, desiredRadius, speed, dt) {
    const dx = tx - this.group.position.x;
    const dz = tz - this.group.position.z;
    const d = Math.hypot(dx, dz) || 0.001;
    const toTarget = Math.atan2(dx, dz);
    const tangent = toTarget + this.strafeDir * (Math.PI / 2);
    const radial = clamp((d - desiredRadius) * 0.45, -1, 1);
    let vx = Math.sin(tangent) + Math.sin(toTarget) * radial;
    let vz = Math.cos(tangent) + Math.cos(toTarget) * radial;
    const len = Math.hypot(vx, vz) || 1;
    vx /= len;
    vz /= len;
    this.group.position.x += vx * speed * dt;
    this.group.position.z += vz * speed * dt;
    this.group.rotation.y = dampAngle(this.group.rotation.y, Math.atan2(vx, vz), 7, dt);
    this.moving = true;
  }

  update(dt, world) {
    if (!this.active) return;
    this.time += dt;

    if (this.dead) {
      this.deathTimer += dt;
      this.body.rotation.x = -Math.min(1, this.deathTimer / 0.5) * (Math.PI / 2);
      if (this.deathTimer > 0.7) {
        this.body.position.y = -(this.deathTimer - 0.7) * 0.8;
        this.group.scale.setScalar(Math.max(0.35, (BODY_SCALE[this.personality] ?? 1) * (1 - (this.deathTimer - 0.7) * 0.6)));
      }
      if (this.deathTimer > 1.5) {
        this.active = false;
        this.group.visible = false;
      }
      return;
    }

    this.moving = false;
    this.stateTime += dt;
    if (this.attackCooldown > 0) this.attackCooldown -= dt;
    if (this.rangedCooldown > 0) this.rangedCooldown -= dt;
    if (this.dodgeCooldown > 0) this.dodgeCooldown -= dt;
    if (this.strafeFlipTimer > 0) {
      this.strafeFlipTimer -= dt;
      if (this.strafeFlipTimer <= 0) {
        this.strafeDir *= -1;
        this.strafeFlipTimer = 2 + Math.random() * 2.5;
      }
    }

    // Sidestep impulse from reactToAttack().
    if (this.dodgeTimer > 0) {
      this.dodgeTimer -= dt;
      this.group.position.x += this.dodgeVel.x * dt;
      this.group.position.z += this.dodgeVel.z * dt;
      this.moving = true;
    }

    const target = world.target;
    const alive = !!(target && target.alive !== false);
    const dist = alive ? dist2D(this.group.position.x, this.group.position.z, target.x, target.z) : Infinity;
    const conf = this.conf;

    if (this.personality === 'dummy') {
      this.state = 'dummy';
      this.mats.core.emissiveIntensity = 1.4 + Math.sin(this.time * 2) * 0.2;
      if (world.resolve) world.resolve(this.group.position);
      this.updateVisuals(dt, world, false);
      return;
    }

    const detected = alive && dist <= CONFIG.enemy.detectRange;

    if (!detected) {
      this.state = 'patrol';
      this.patrolTimer -= dt;
      const pd = dist2D(this.group.position.x, this.group.position.z, this.patrolPoint.x, this.patrolPoint.z);
      if (pd < 0.7 || this.patrolTimer <= 0) {
        this.pickPatrolPoint();
        this.patrolTimer = 3 + Math.random() * 3;
      }
      const anchorDist = dist2D(this.group.position.x, this.group.position.z, this.anchor.x, this.anchor.z);
      if (anchorDist > 9) {
        this.patrolPoint.x = this.anchor.x;
        this.patrolPoint.z = this.anchor.z;
      }
      this.faceTarget(this.patrolPoint.x, this.patrolPoint.z, dt, 4);
      this.moveForward(this.speedValue * 0.45, dt);
      this.armR.rotation.x *= 0.9;
    } else if (this.state === 'windup') {
      this.windup -= dt;
      this.faceTarget(target.x, target.z, dt, 12);
      const p = clamp(1 - this.windup / Math.max(0.01, this.windupTotal), 0, 1);
      this.armR.rotation.x = -1.7 * p;
      this.mats.core.emissiveIntensity = 1.8 + p * 1.8;
      if (this.windup <= 0) {
        this.armR.rotation.x = 0;
        if (this.windupKind === 'melee') {
          if (dist <= CONFIG.enemy.attackRange + 1.1) world.onMeleeHit?.(this);
          this.attackCooldown = CONFIG.enemy.attackCooldown * (conf.role === 'melee' ? 1 : 1.2);
        } else {
          world.onRangedAttack?.(this);
          this.rangedCooldown = conf.rangedCooldown ?? 2.6;
        }
        this.state = 'strafe';
        this.stateTime = 0;
      }
    } else if (this.state === 'retreat') {
      const hpRatio = this.hp / this.maxHp;
      const yaw = Math.atan2(
        this.group.position.x - target.x,
        this.group.position.z - target.z
      );
      this.group.rotation.y = dampAngle(this.group.rotation.y, yaw, 8, dt);
      this.moveForward(this.speedValue * 1.05, dt);
      if (this.stateTime > 3.5 && dist > 9) {
        this.state = 'strafe';
        this.stateTime = 0;
      } else if (conf.role !== 'ranged' && hpRatio <= conf.retreatHp * 0.75 && !this.enraged) {
        // Cornered bruiser/striker enrages instead of fleeing forever.
        this.enraged = true;
        this.speedValue *= 1.3;
        this.damageValue *= 1.15;
        this.state = 'strafe';
        this.stateTime = 0;
      }
    } else {
      const hpRatio = this.hp / this.maxHp;
      if (hpRatio <= conf.retreatHp && this.state !== 'retreat' && conf.retreatHp > 0) {
        this.state = 'retreat';
        this.stateTime = 0;
      } else if (conf.role === 'ranged') {
        this.updateRangedEngage(dt, world, target, dist, conf);
      } else {
        this.updateMeleeEngage(dt, world, target, dist);
      }
    }

    if (world.resolve) world.resolve(this.group.position);
    this.updateVisuals(dt, world, this.state !== 'patrol');
  }

  updateMeleeEngage(dt, world, target, dist) {
    const attackRange = CONFIG.enemy.attackRange;
    if (dist > attackRange + 0.35) {
      this.state = 'chase';
      this.faceTarget(target.x, target.z, dt, 8);
      this.moveForward(this.speedValue, dt);
      this.armR.rotation.x *= 0.9;
    } else if (!world.attackToken) {
      // No attack token this frame: circle the player instead of crowding.
      this.state = 'strafe';
      this.strafeAround(target.x, target.z, attackRange + 1.2, this.speedValue * 0.8, dt);
    } else if (this.attackCooldown <= 0) {
      this.startWindup('melee', CONFIG.enemy.windup);
    } else {
      this.state = 'strafe';
      this.strafeAround(target.x, target.z, attackRange + 0.9, this.speedValue * 0.7, dt);
    }
  }

  updateRangedEngage(dt, world, target, dist, conf) {
    const keepMin = 6;
    const keepMax = 13;
    if (dist > keepMax) {
      this.state = 'chase';
      this.faceTarget(target.x, target.z, dt, 7);
      this.moveForward(this.speedValue, dt);
    } else if (dist < keepMin) {
      this.state = 'backoff';
      const yaw = Math.atan2(
        this.group.position.x - target.x,
        this.group.position.z - target.z
      );
      this.group.rotation.y = dampAngle(this.group.rotation.y, yaw, 7, dt);
      this.moveForward(this.speedValue * 0.95, dt);
    } else if (this.rangedCooldown <= 0 && world.rangedToken) {
      this.startWindup('ranged', 0.45);
    } else {
      this.state = 'strafe';
      this.strafeAround(target.x, target.z, (keepMin + keepMax) / 2, this.speedValue * 0.7, dt);
    }
  }

  startWindup(kind, duration) {
    this.state = 'windup';
    this.stateTime = 0;
    this.windupKind = kind;
    this.windup = duration;
    this.windupTotal = duration;
    this.mats.core.emissiveIntensity = 3.2;
  }

  updateVisuals(dt, world, engaged) {
    const speedAnim = this.moving ? (this.state === 'chase' ? 9 : 6) : 2;
    this.phase += dt * speedAnim;
    const swing = this.moving ? (this.state === 'chase' ? 0.6 : 0.42) : 0;
    const idleAnim = engaged ? 0 : Math.sin(this.time * 1.4) * 0.05;

    this.legL.rotation.x = Math.sin(this.phase) * swing + idleAnim;
    this.legR.rotation.x = -Math.sin(this.phase) * swing + idleAnim;
    if (this.state !== 'windup') this.armR.rotation.x *= 0.85;
    this.armL.rotation.x = -Math.sin(this.phase) * (this.moving ? 0.35 : 0.12);
    this.body.position.y = this.moving ? Math.abs(Math.sin(this.phase)) * 0.05 : Math.sin(this.time * 1.4) * 0.02;

    // Damage flash (bright red) then personality core pulse.
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      this.mats.dark.emissive.setHex(0xff3333);
      this.mats.dark.emissiveIntensity = this.flashTimer * 5;
    } else if (this.mats.dark.emissiveIntensity !== 0) {
      this.mats.dark.emissive.setHex(0x000000);
      this.mats.dark.emissiveIntensity = 0;
    }
    if (this.dodgeFlash > 0) {
      this.dodgeFlash = Math.max(0, this.dodgeFlash - dt);
      this.mats.core.emissiveIntensity = 4.2;
    } else if (this.state !== 'windup') {
      this.mats.core.emissiveIntensity = 1.6 + Math.sin(this.time * 5) * 0.3;
    }

    if (world.camera) this.healthBar.billboard(world.camera);
  }

  dispose() {
    for (const mat of Object.values(this.mats)) mat.dispose();
    this.healthBar.dispose();
    this.scene.remove(this.group);
  }
}
