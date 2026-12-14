import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { clamp, dampAngle, dist2D, rand } from './mathUtils.js';
import { HealthBar } from './HealthBar.js';

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

const PHASE_COLORS = [0xff5a2a, 0xffa020, 0xff2f88];

// Original boss "NEXUS-9": three combat phases, multiple telegraphed attacks
// and light adaptation to the player's style (local statistics only).
export class Boss {
  constructor(scene, { hpScale = 1, damageScale = 1 } = {}) {
    this.scene = scene;
    this.name = CONFIG.boss.name;
    this.hpScale = hpScale;
    this.damageScale = damageScale;
    this.maxHp = Math.round(CONFIG.boss.hp * hpScale);
    this.hp = this.maxHp;
    this.phase = 1;
    this.active = false;
    this.dead = false;
    this.defeatTimer = 0;

    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.group.add(this.body);

    this.mats = {
      dark: new THREE.MeshStandardMaterial({ color: 0x232833, roughness: 0.5, metalness: 0.6 }),
      trim: new THREE.MeshStandardMaterial({ color: 0x12141c, roughness: 0.65, metalness: 0.4 }),
      glow: new THREE.MeshStandardMaterial({
        color: 0x2a0d05,
        emissive: PHASE_COLORS[0],
        emissiveIntensity: 2.0,
        roughness: 0.3,
      }),
    };

    const box = (w, h, d, mat, x = 0, y = 0, z = 0) => {
      const mesh = new THREE.Mesh(UNIT_BOX, mat);
      mesh.scale.set(w, h, d);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      return mesh;
    };

    // Torso, chest core, head, crown ring.
    this.body.add(box(1.5, 1.5, 0.95, this.mats.dark, 0, 2.5, 0));
    this.body.add(box(1.1, 0.24, 0.6, this.mats.trim, 0, 1.82, 0));
    this.core = box(0.62, 0.62, 0.16, this.mats.glow, 0, 2.62, 0.5);
    this.body.add(this.core);
    this.head = new THREE.Group();
    this.head.position.set(0, 3.55, 0);
    this.head.add(box(0.74, 0.6, 0.7, this.mats.dark));
    this.head.add(box(0.6, 0.14, 0.08, this.mats.glow, 0, 0.04, 0.36));
    this.body.add(this.head);
    this.crown = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.055, 8, 28), this.mats.glow);
    this.crown.rotation.x = -Math.PI / 2;
    this.crown.position.set(0, 4.1, 0);
    this.body.add(this.crown);

    // Shoulder pods.
    this.body.add(box(0.55, 0.5, 0.55, this.mats.trim, -1.0, 3.15, 0));
    this.body.add(box(0.55, 0.5, 0.55, this.mats.trim, 1.0, 3.15, 0));
    this.body.add(box(0.2, 0.2, 0.2, this.mats.glow, -1.0, 3.2, 0.28));
    this.body.add(box(0.2, 0.2, 0.2, this.mats.glow, 1.0, 3.2, 0.28));

    // Arms.
    const buildArm = (side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 1.05, 3.0, 0);
      shoulder.add(box(0.34, 0.95, 0.34, this.mats.dark, 0, -0.5, 0));
      const fist = box(0.52, 0.5, 0.52, this.mats.trim, 0, -1.1, 0);
      shoulder.add(fist);
      this.body.add(shoulder);
      return shoulder;
    };
    this.armL = buildArm(-1);
    this.armR = buildArm(1);

    // Legs.
    const buildLeg = (side) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.42, 1.75, 0);
      hip.add(box(0.42, 1.25, 0.5, this.mats.trim, 0, -0.62, 0));
      hip.add(box(0.5, 0.28, 0.72, this.mats.dark, 0, -1.35, 0.1));
      this.body.add(hip);
      return hip;
    };
    this.legL = buildLeg(-1);
    this.legR = buildLeg(1);

    this.healthBar = new HealthBar(2.6);
    this.healthBar.group.position.set(0, 4.9, 0);
    this.group.add(this.healthBar.group);
    this.group.visible = false;
    scene.add(this.group);

    this.resetState(0, -12);
  }

  resetState(x, z) {
    this.hp = this.maxHp;
    this.phase = 1;
    this.dead = false;
    this.defeatTimer = 0;
    this.group.position.set(x, 0, z);
    this.group.rotation.y = 0;
    this.body.rotation.set(0, 0, 0);
    this.body.position.y = 0;
    this.group.scale.setScalar(1);
    this.mats.glow.emissive.setHex(PHASE_COLORS[0]);
    this.mats.glow.emissiveIntensity = 2.0;
    this.healthBar.setRatio(1);
    this.healthBar.setVisible(true);

    this.state = 'approach';
    this.stateTime = 0;
    this.attackCooldown = 1.4;
    this.cd = { slam: 0, volley: 1.5, charge: 3.5, nova: 6.5, summon: 8 };
    this.windupTotal = 1;
    this.windup = 0;
    this.movePhase = 0;
    this.time = 0;
    this.flashTimer = 0;
    this.staggerTimer = 0;
    this.dodgeTimer = 0;
    this.dodgeCooldown = 0;
    this.dodgeVel = new THREE.Vector3();
    this.counterTimer = 0;
    this.chargeTimer = 0;
    this.chargeDir = new THREE.Vector3(0, 0, 1);
    this.chargeHit = false;
    this.defeatNotified = false;
    this.pendingPhase = 0;

    // Local statistics about the player's style (no network / no LLM).
    this.style = { melee: 0, ranged: 0, attacks: 0, closeTime: 0, samples: 0 };
  }

  spawn(x = 0, z = -12) {
    this.active = true;
    this.resetState(x, z);
    this.group.visible = true;
  }

  updateUI() {
    this.healthBar.setRatio(this.hp / this.maxHp);
  }

  get hpRatio() {
    return Math.max(0, this.hp / this.maxHp);
  }

  // Player attack events let the boss dodge and counter.
  recordPlayerAttack(kind, distance) {
    if (kind === 'melee' || kind === 'special') this.style.melee += 1;
    else this.style.ranged += 1;
    this.style.attacks += 1;
    this.style.closeTime += distance < 6 ? 1 : 0;
    this.style.samples += 1;
  }

  get meleeRatio() {
    const total = this.style.melee + this.style.ranged;
    return total > 0 ? this.style.melee / total : 0.5;
  }

  get rangedRatio() {
    return 1 - this.meleeRatio;
  }

  reactToAttack(attackPos) {
    if (!this.active || this.dead || this.staggerTimer > 0 || this.dodgeCooldown > 0) return false;
    const d = dist2D(this.group.position.x, this.group.position.z, attackPos.x, attackPos.z);
    if (d > 7) return false;
    const chance = CONFIG.boss.dodgeChance + this.meleeRatio * 0.18 + (this.phase - 1) * 0.06;
    if (Math.random() > chance) {
      this.dodgeCooldown = 0.7;
      return false;
    }
    const ax = this.group.position.x - attackPos.x;
    const az = this.group.position.z - attackPos.z;
    const len = Math.hypot(ax, az) || 1;
    const side = Math.random() < 0.5 ? 1 : -1;
    this.dodgeVel.set((az / len) * side, 0, (-ax / len) * side).multiplyScalar(9);
    this.dodgeTimer = 0.28;
    this.dodgeCooldown = 1.8;
    // Counterattack intent: a fast slam after the sidestep.
    this.counterTimer = 0.5;
    return true;
  }

  takeDamage(amount) {
    if (!this.active || this.dead || this.staggerTimer > 0) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.flashTimer = 0.2;
    this.updateUI();
    if (this.hp <= 0) {
      this.dead = true;
      this.state = 'dead';
      this.defeatTimer = 0;
      this.healthBar.setVisible(false);
      return true;
    }
    const ratio = this.hp / this.maxHp;
    const thresholds = CONFIG.boss.phaseThresholds;
    if (this.phase === 1 && ratio <= thresholds[0]) this.enterPhase(2);
    else if (this.phase === 2 && ratio <= thresholds[1]) this.enterPhase(3);
    return false;
  }

  enterPhase(phase) {
    this.phase = phase;
    this.staggerTimer = CONFIG.boss.staggerSeconds;
    this.state = 'stagger';
    this.stateTime = 0;
    this.mats.glow.emissive.setHex(PHASE_COLORS[phase - 1]);
    this.cd.nova = Math.min(this.cd.nova, 1.5);
    this.cd.summon = Math.min(this.cd.summon, 2.5);
    this.pendingPhase = phase;
  }

  startWindup(kind, duration) {
    this.state = 'windup';
    this.stateTime = 0;
    this.windupKind = kind;
    this.windup = duration;
    this.windupTotal = duration;
    this.mats.glow.emissiveIntensity = 3.4;
  }

  chooseAttack(dist) {
    const cd = this.cd;
    const styleRanged = this.rangedRatio;
    const styleMelee = this.meleeRatio;

    if (this.phase >= 2 && cd.summon <= 0 && this.style.attacks > 6) return 'summon';
    if (this.phase >= 2 && cd.nova <= 0 && dist <= 8.5) return 'nova';
    // Ranged-heavy players get pressured with charges; melee-heavy players
    // get more slams/novas while the boss tries to keep its distance.
    if (dist > 7.5 && cd.charge <= 0) return 'charge';
    if (dist > 9 && styleMelee > 0.55 && cd.volley <= 0) return 'volley';
    if (dist <= 4.6 && cd.slam <= 0) return 'slam';
    if (cd.volley <= 0 && dist > 4) return 'volley';
    if (dist <= 6.5 && cd.slam <= 0) return 'slam';
    if (styleRanged > 0.6 && dist > 8 && cd.charge <= 0) return 'charge';
    return null;
  }

  update(dt, world) {
    if (!this.active) return;
    this.time += dt;

    if (this.pendingPhase) {
      world.onPhase?.(this.pendingPhase);
      this.pendingPhase = 0;
    }

    if (this.dead) {
      this.defeatTimer += dt;
      this.body.rotation.z = Math.min(1, this.defeatTimer / 0.7) * 0.55;
      this.body.rotation.x = Math.min(1, this.defeatTimer / 0.7) * 0.85;
      if (this.defeatTimer > 0.8) {
        this.group.position.y = -(this.defeatTimer - 0.8) * 0.55;
        this.group.scale.setScalar(Math.max(0.4, 1 - (this.defeatTimer - 0.8) * 0.35));
      }
      if (Math.random() < dt * 6) {
        world.onBurst?.(
          new THREE.Vector3(
            this.group.position.x + rand(-1.2, 1.2),
            1 + Math.random() * 2.5,
            this.group.position.z + rand(-1.2, 1.2)
          ),
          PHASE_COLORS[this.phase - 1],
          12,
          8
        );
      }
      if (this.defeatTimer > 2.0 && !this.defeatNotified) {
        this.defeatNotified = true;
        world.onDefeat?.();
      }
      return;
    }

    this.stateTime += dt;
    for (const key of Object.keys(this.cd)) {
      if (this.cd[key] > 0) this.cd[key] -= dt;
    }
    if (this.dodgeCooldown > 0) this.dodgeCooldown -= dt;
    if (this.staggerTimer > 0) this.staggerTimer -= dt;

    if (this.dodgeTimer > 0) {
      this.dodgeTimer -= dt;
      this.group.position.x += this.dodgeVel.x * dt;
      this.group.position.z += this.dodgeVel.z * dt;
    }

    const target = world.target;
    const dist = target && target.alive !== false
      ? dist2D(this.group.position.x, this.group.position.z, target.x, target.z)
      : Infinity;

    const speedMul = [1, 1, 1.15, 1.3][this.phase];
    const attackSpeedMul = [1, 1, 0.88, 0.74][this.phase];

    if (this.staggerTimer > 0 || this.state === 'stagger') {
      this.body.rotation.z = Math.sin(this.time * 40) * 0.04;
      if (this.staggerTimer <= 0) {
        this.state = 'approach';
        this.body.rotation.z = 0;
      }
    } else if (this.counterTimer > 0) {
      this.counterTimer -= dt;
      if (this.counterTimer <= 0 && this.cd.slam <= 0) {
        this.startWindup('slam', CONFIG.boss.slam.windup * 0.55);
      }
    } else if (this.state === 'windup') {
      this.windup -= dt;
      const p = clamp(1 - this.windup / Math.max(0.01, this.windupTotal), 0, 1);
      this.armL.rotation.x = -2.2 * p;
      this.armR.rotation.x = -2.2 * p;
      this.mats.glow.emissiveIntensity = 2.4 + p * 1.6;
      if (this.windup <= 0) this.resolveAttack(world);
    } else if (this.state === 'charge') {
      this.chargeTimer -= dt;
      this.group.position.x += this.chargeDir.x * CONFIG.boss.charge.speed * dt;
      this.group.position.z += this.chargeDir.z * CONFIG.boss.charge.speed * dt;
      this.mats.glow.emissiveIntensity = 3.6;
      if (!this.chargeHit && dist <= 2.7) {
        this.chargeHit = true;
        world.onAreaHit?.(2.8, CONFIG.boss.charge.damage * this.damageScale);
        world.onShockwave?.(this.group.position, PHASE_COLORS[this.phase - 1], 3);
      }
      if (this.chargeTimer <= 0) {
        this.cd.charge = CONFIG.boss.charge.cooldown * attackSpeedMul;
        this.state = 'approach';
        this.stateTime = 0;
      }
    } else if (target && target.alive) {
      this.chaseAndDecide(dt, world, target, dist, speedMul);
    }

    if (world.resolve) world.resolve(this.group.position);
    this.updateVisuals(dt, world);
  }

  chaseAndDecide(dt, world, target, dist, speedMul) {
    const desired = this.meleeRatio > 0.55 ? 5.6 : 3.6;
    this.group.rotation.y = dampAngle(
      this.group.rotation.y,
      Math.atan2(target.x - this.group.position.x, target.z - this.group.position.z),
      6,
      dt
    );

    const attack = this.chooseAttack(dist);
    if (attack) {
      this.launchAttack(attack, target, dist);
      return;
    }

    if (dist > desired + 1.2) {
      const step = CONFIG.boss.speed * speedMul * (dist > 14 ? 1.5 : 1) * dt;
      this.group.position.x += Math.sin(this.group.rotation.y) * step;
      this.group.position.z += Math.cos(this.group.rotation.y) * step;
      this.state = 'approach';
    } else {
      // Circle at a comfortable range.
      const tangent = this.group.rotation.y + Math.PI / 2;
      const radial = clamp((dist - desired) * 0.4, -1, 1);
      let vx = Math.sin(tangent) * 0.85 + Math.sin(this.group.rotation.y) * radial;
      let vz = Math.cos(tangent) * 0.85 + Math.cos(this.group.rotation.y) * radial;
      const len = Math.hypot(vx, vz) || 1;
      vx /= len;
      vz /= len;
      const step = CONFIG.boss.speed * speedMul * 0.55 * dt;
      this.group.position.x += vx * step;
      this.group.position.z += vz * step;
      this.state = 'strafe';
    }
  }

  launchAttack(kind, target, dist) {
    if (kind === 'slam') {
      this.startWindup('slam', CONFIG.boss.slam.windup);
    } else if (kind === 'volley') {
      this.startWindup('volley', CONFIG.boss.volley.windup);
    } else if (kind === 'charge') {
      this.startWindup('charge', CONFIG.boss.charge.windup);
      this.chargeDir.set(
        Math.sin(this.group.rotation.y),
        0,
        Math.cos(this.group.rotation.y)
      ).normalize();
    } else if (kind === 'nova') {
      this.startWindup('nova', CONFIG.boss.nova.windup);
    } else if (kind === 'summon') {
      this.startWindup('summon', 0.5);
    }
  }

  resolveAttack(world) {
    const kind = this.windupKind;
    const atkSpeedMul = [1, 1, 0.88, 0.74][this.phase];
    this.state = 'approach';
    this.stateTime = 0;
    this.armL.rotation.x = 0;
    this.armR.rotation.x = 0;

    if (kind === 'slam') {
      this.cd.slam = CONFIG.boss.slam.cooldown * atkSpeedMul;
      world.onAreaHit?.(CONFIG.boss.slam.radius, CONFIG.boss.slam.damage * this.damageScale);
      world.onShockwave?.(this.group.position, PHASE_COLORS[this.phase - 1], CONFIG.boss.slam.radius);
    } else if (kind === 'volley') {
      this.cd.volley = CONFIG.boss.volley.cooldown * atkSpeedMul;
      const target = world.target;
      if (target && target.alive) {
        const origin = new THREE.Vector3(
          this.group.position.x,
          2.9,
          this.group.position.z
        );
        const base = Math.atan2(target.x - origin.x, target.z - origin.z);
        const shots = CONFIG.boss.volley.shots;
        for (let i = 0; i < shots; i++) {
          const spread = (i - (shots - 1) / 2) * CONFIG.boss.volley.spread;
          const angle = base + spread;
          const dir = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
          dir.y = (1.3 - origin.y) * 0.08;
          world.onProjectile?.(origin.clone(), dir.normalize(), CONFIG.boss.volley.damage * this.damageScale);
        }
        world.onBurst?.(origin, PHASE_COLORS[this.phase - 1], 10, 6);
      }
    } else if (kind === 'charge') {
      this.state = 'charge';
      this.chargeTimer = CONFIG.boss.charge.maxTime;
      this.chargeHit = false;
    } else if (kind === 'nova') {
      this.cd.nova = CONFIG.boss.nova.cooldown * atkSpeedMul;
      this.cd.summon = Math.min(this.cd.summon, 4);
      world.onAreaHit?.(CONFIG.boss.nova.radius, CONFIG.boss.nova.damage * this.damageScale);
      world.onShockwave?.(this.group.position, PHASE_COLORS[this.phase - 1], CONFIG.boss.nova.radius);
    } else if (kind === 'summon') {
      this.cd.summon = CONFIG.boss.summon.cooldown * atkSpeedMul;
      world.onSummon?.(CONFIG.boss.summon.count);
    }
  }

  updateVisuals(dt, world) {
    this.movePhase += dt * 4;
    const moving = this.state === 'approach' || this.state === 'strafe';
    const swing = moving ? 0.35 : 0;
    this.legL.rotation.x = Math.sin(this.movePhase) * swing;
    this.legR.rotation.x = -Math.sin(this.movePhase) * swing;
    if (this.state !== 'windup') {
      this.armL.rotation.x *= 0.88;
      this.armR.rotation.x *= 0.88;
    }
    this.crown.rotation.z += dt * 1.4;
    if (!this.dead) {
      this.mats.glow.emissiveIntensity =
        (this.state === 'windup' ? 3.2 : 1.9) + Math.sin(this.time * 4) * 0.25 + (this.phase - 1) * 0.35;
      this.core.rotation.z = Math.sin(this.time * 2) * 0.05;
    }

    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      this.mats.dark.emissive.setHex(0xffffff);
      this.mats.dark.emissiveIntensity = this.flashTimer * 3;
    } else if (this.mats.dark.emissiveIntensity !== 0) {
      this.mats.dark.emissive.setHex(0x000000);
      this.mats.dark.emissiveIntensity = 0;
    }

    if (world.camera) this.healthBar.billboard(world.camera);
  }

  dispose() {
    for (const mat of Object.values(this.mats)) mat.dispose();
    this.crown.geometry.dispose();
    this.healthBar.dispose();
    this.scene.remove(this.group);
  }
}
