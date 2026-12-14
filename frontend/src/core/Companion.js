import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { dampAngle, dist2D } from './mathUtils.js';
import { HealthBar } from './HealthBar.js';

// AI companion "AEGIS": an original cute hovering helper bot with a glowing
// visor face, blinking eyes, antenna sprout, stubby hover wings and an orbit
// ring. Follows the player, darts at nearby enemies with bolts, heals when the
// player is in danger and reports short contextual lines.
export class Companion {
  constructor(scene) {
    this.scene = scene;
    this.cfg = CONFIG.companion;
    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.group.add(this.body);

    this.mats = {
      shell: new THREE.MeshStandardMaterial({ color: 0xeef4ff, roughness: 0.32, metalness: 0.22 }),
      plate: new THREE.MeshStandardMaterial({ color: 0x2c6ef0, roughness: 0.38, metalness: 0.35 }),
      accent: new THREE.MeshStandardMaterial({ color: 0x7fe8ff, roughness: 0.3, metalness: 0.2 }),
      visor: new THREE.MeshStandardMaterial({
        color: 0x0a1730,
        emissive: 0x082a44,
        emissiveIntensity: 0.6,
        roughness: 0.18,
        metalness: 0.45,
      }),
      core: new THREE.MeshStandardMaterial({
        color: 0x9ff6ff,
        emissive: 0x45e0ff,
        emissiveIntensity: 1.9,
        roughness: 0.25,
      }),
      ring: new THREE.MeshBasicMaterial({ color: 0x45e0ff, transparent: true, opacity: 0.75 }),
      blush: new THREE.MeshBasicMaterial({ color: 0xff8fc7 }),
      white: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    };
    const M = this.mats;
    const part = (geo, mat, sx, sy, sz, x = 0, y = 0, z = 0, cast = true) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.scale.set(sx, sy, sz);
      mesh.position.set(x, y, z);
      mesh.castShadow = cast;
      return mesh;
    };

    const sphere = new THREE.SphereGeometry(1, 18, 14);
    const sphereLow = new THREE.SphereGeometry(1, 10, 8);
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 12);

    // Rounded cream orb body.
    this.body.add(part(sphere, M.shell, 0.36, 0.33, 0.32, 0, 0, 0));

    // Dark visor screen on the front.
    this.body.add(part(sphere, M.visor, 0.265, 0.205, 0.1, 0, 0.005, 0.255, false));

    // Big friendly eyes on the visor.
    const makeEye = (side) => {
      const eye = new THREE.Group();
      eye.position.set(side * 0.095, 0.04, 0.338);
      const ball = part(sphere, M.core, 0.052, 0.072, 0.028, 0, 0, 0, false);
      const shine = part(sphereLow, M.white, 0.018, 0.022, 0.01, 0.014, 0.024, 0.026, false);
      eye.add(ball, shine);
      this.body.add(eye);
      return eye;
    };
    this.eyeL = makeEye(-1);
    this.eyeR = makeEye(1);

    // Glowing smile arc.
    const smileGeo = new THREE.TorusGeometry(1, 0.22, 6, 12, Math.PI);
    this.mouth = part(smileGeo, M.core, 0.068, 0.052, 0.02, 0, -0.055, 0.352, false);
    this.mouth.rotation.z = Math.PI;
    this.body.add(this.mouth);

    // Rosy cheeks.
    this.body.add(part(sphereLow, M.blush, 0.042, 0.024, 0.012, -0.168, -0.045, 0.286, false));
    this.body.add(part(sphereLow, M.blush, 0.042, 0.024, 0.012, 0.168, -0.045, 0.286, false));

    // Forehead gem badge.
    const gem = part(sphere, M.core, 0.035, 0.045, 0.02, 0, 0.185, 0.272, false);
    gem.rotation.z = Math.PI / 4;
    this.body.add(gem);
    this.body.add(part(sphereLow, M.accent, 0.055, 0.06, 0.018, 0, 0.185, 0.258, false));

    // Antenna sprout with a glowing bulb.
    this.antenna = new THREE.Group();
    this.antenna.position.set(0, 0.33, -0.02);
    this.antenna.add(part(cyl, M.plate, 0.018, 0.19, 0.018, 0, 0.09, 0));
    this.bulb = part(sphere, M.core, 0.058, 0.058, 0.058, 0, 0.2, 0, false);
    this.antenna.add(this.bulb);
    this.body.add(this.antenna);

    // Stubby hover wings on side pods.
    const makeWing = (side) => {
      const wing = new THREE.Group();
      wing.position.set(side * 0.31, 0.06, -0.04);
      wing.add(part(sphere, M.plate, 0.095, 0.14, 0.115, side * 0.03, -0.03, 0));
      const fin = part(sphere, M.accent, 0.155, 0.075, 0.055, side * 0.16, 0.07, -0.01, false);
      fin.rotation.z = side * 0.42;
      wing.add(fin);
      this.body.add(wing);
      return wing;
    };
    this.wingL = makeWing(-1);
    this.wingR = makeWing(1);

    // Little hover thruster under the body.
    this.body.add(part(cyl, M.plate, 0.15, 0.1, 0.15, 0, -0.29, 0));
    this.thruster = part(sphereLow, M.core, 0.105, 0.06, 0.105, 0, -0.36, 0, false);
    this.body.add(this.thruster);

    // Orbit ring with two tiny trailing sparks.
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.035, 8, 24), M.ring);
    this.ring.rotation.x = Math.PI / 2;
    this.ring.position.y = -0.06;
    this.ring.add(part(sphereLow, M.core, 0.045, 0.045, 0.045, 0.46, 0, 0, false));
    this.ring.add(part(sphereLow, M.accent, 0.03, 0.03, 0.03, -0.46, 0, 0, false));
    this.body.add(this.ring);

    this.healthBar = new HealthBar(0.9);
    this.healthBar.group.position.set(0, 1.18, 0);
    this.group.add(this.healthBar.group);

    this.group.visible = false;
    scene.add(this.group);

    this.active = false;
    this.hp = this.cfg.hp;
    this.attackCooldown = 1.2;
    this.healCooldown = 4;
    this.speechCooldown = 0;
    this.downTimer = 0;
    this.flashTimer = 0;
    this.detourTimer = 0;
    this.detour = new THREE.Vector3();
    this.time = 0;
    this.blinkTimer = 1.2 + Math.random() * 2.4;
    this.blinkT = 0;
    this.happyTimer = 0;
    this.cheerTimer = 0;
    this.aimTimer = 0;
  }

  spawn(x, z) {
    this.active = true;
    this.hp = this.cfg.hp;
    this.group.visible = true;
    this.group.position.set(x, 1.3, z);
    this.healthBar.setVisible(true);
    this.healthBar.setRatio(1);
    this.downTimer = 0;
    this.attackCooldown = 1;
    this.healCooldown = 3;
    this.speechCooldown = 0;
    this.flashTimer = 0;
    this.happyTimer = 0;
    this.cheerTimer = 0;
    this.aimTimer = 0;
    this.body.rotation.set(0, 0, 0);
    this.body.scale.setScalar(1);
    this.mats.core.emissiveIntensity = 1.9;
    this.eyeL.scale.y = 1;
    this.eyeR.scale.y = 1;
  }

  get alive() {
    return this.active && this.downTimer <= 0;
  }

  say(world, text, force = false) {
    if (!force && this.speechCooldown > 0) return;
    this.speechCooldown = this.cfg.speechCooldown;
    world.say?.(text);
  }

  takeDamage(amount, world) {
    if (!this.alive) return;
    this.hp = Math.max(0, this.hp - amount);
    this.healthBar.setRatio(this.hp / this.cfg.hp);
    this.flashTimer = 0.25;
    if (this.hp <= 0) {
      this.downTimer = this.cfg.respawnSeconds;
      this.healthBar.setVisible(false);
      this.mats.core.emissiveIntensity = 0.15;
      world.say?.('Aegis is down! Rebooting...');
      world.onDown?.();
    }
  }

  update(dt, world) {
    if (!this.active) return;
    this.time += dt;
    if (this.attackCooldown > 0) this.attackCooldown -= dt;
    if (this.healCooldown > 0) this.healCooldown -= dt;
    if (this.speechCooldown > 0) this.speechCooldown -= dt;
    if (this.happyTimer > 0) this.happyTimer -= dt;
    if (this.cheerTimer > 0) this.cheerTimer -= dt;
    if (this.aimTimer > 0) this.aimTimer -= dt;

    const player = world.player;

    // Downed: sink, spin out, then reboot next to the player.
    if (this.downTimer > 0) {
      this.downTimer -= dt;
      this.body.rotation.z += dt * 2.5;
      this.group.position.y = Math.max(0.4, this.group.position.y - dt * 1.6);
      this.ring.visible = false;
      this.wingL.rotation.z = 0.55;
      this.wingR.rotation.z = -0.55;
      this.eyeL.scale.y = 0.18;
      this.eyeR.scale.y = 0.18;
      this.mouth.scale.y = 0.012;
      this.thruster.scale.set(0.05, 0.02, 0.05);
      if (this.downTimer <= 0 && player?.alive) {
        this.spawn(player.pos.x - 1.4, player.pos.z + 1.2);
        this.ring.visible = true;
        world.say?.('Aegis rebooted - back in formation.');
      }
      world.billboard?.(this.healthBar);
      return;
    }

    this.body.rotation.z = Math.sin(this.time * 1.9) * 0.045;
    this.ring.visible = true;

    // Heal pulse when the player is in danger.
    const maxHp = player.maxHp || CONFIG.player.maxHp;
    const hpRatio = player.alive ? player.hp / maxHp : 1;
    if (player.alive && hpRatio <= this.cfg.healAt && this.healCooldown <= 0) {
      this.healCooldown = this.cfg.healCooldown;
      this.happyTimer = 0.9;
      world.onHeal?.(this.cfg.healAmount);
      world.onHealEffect?.(this.group.position);
      this.say(world, 'Hull breach! Repair pulse incoming.', true);
    }

    // Choose a target: closest live enemy near the player.
    let target = null;
    let best = this.cfg.attackRange;
    for (const enemy of world.enemies) {
      if (!enemy.active || enemy.dead) continue;
      const d = dist2D(player.pos.x, player.pos.z, enemy.group.position.x, enemy.group.position.z);
      if (d < best) {
        best = d;
        target = enemy;
      }
    }

    // Positioning: stay near the player but drift toward the target.
    let desiredX = player.pos.x - 1.8;
    let desiredZ = player.pos.z + 1.8;
    if (target && best > 5.5) {
      const dx = target.group.position.x - player.pos.x;
      const dz = target.group.position.z - player.pos.z;
      const len = Math.hypot(dx, dz) || 1;
      desiredX = player.pos.x + (dx / len) * 4.2;
      desiredZ = player.pos.z + (dz / len) * 4.2;
    }

    // Very far behind: catch up quickly.
    const distToPlayer = dist2D(
      this.group.position.x,
      this.group.position.z,
      player.pos.x,
      player.pos.z
    );
    if (distToPlayer > 18 && player.alive) {
      this.group.position.set(player.pos.x - 1.8, 1.3, player.pos.z + 1.8);
    }
    let moving = false;
    if (distToPlayer > this.cfg.followDistance) {
      const dx = desiredX - this.group.position.x;
      const dz = desiredZ - this.group.position.z;
      const len = Math.hypot(dx, dz) || 1;
      let vx = dx / len;
      let vz = dz / len;
      if (this.detourTimer > 0) {
        this.detourTimer -= dt;
        vx += this.detour.x;
        vz += this.detour.z;
      }
      const beforeX = this.group.position.x;
      const beforeZ = this.group.position.z;
      this.group.position.x += vx * this.cfg.speed * dt;
      this.group.position.z += vz * this.cfg.speed * dt;
      if (world.resolve) world.resolve(this.group.position);
      const travelled = Math.hypot(
        this.group.position.x - beforeX,
        this.group.position.z - beforeZ
      );
      if (travelled < this.cfg.speed * dt * 0.35) {
        // Blocked by a wall/slow zone: pick a lateral detour for a moment.
        this.detourTimer = 0.6;
        this.detour.set(-vz * (Math.random() < 0.5 ? 1 : -1), 0, vx * (Math.random() < 0.5 ? 1 : -1));
      }
      this.body.rotation.y = dampAngle(this.body.rotation.y, Math.atan2(vx, vz), 6, dt);
      moving = true;
    }

    // Fire support bolts.
    if (target && this.attackCooldown <= 0 && player.alive) {
      this.attackCooldown = this.cfg.attackCooldown;
      this.cheerTimer = 0.45;
      world.onShoot?.(target);
      if (Math.random() < 0.12) this.say(world, 'Target marked. Suppressing.');
    }

    // Hover animation.
    const ground = world.support ? world.support(this.group.position.x, this.group.position.z) : 0;
    const hoverY = ground + 1.25 + Math.sin(this.time * 2.4) * 0.08;
    this.group.position.y += (hoverY - this.group.position.y) * Math.min(1, dt * 6);
    this.ring.rotation.z += dt * (moving ? 3.4 : 2.2);

    // Wings flap, faster when moving or cheering.
    const flapSpeed = moving ? 9 : this.happyTimer > 0 ? 12 : 5.2;
    const flap = 0.16 + Math.sin(this.time * flapSpeed) * (moving ? 0.24 : 0.15);
    this.wingL.rotation.z = -flap;
    this.wingR.rotation.z = flap;
    this.antenna.rotation.z = Math.sin(this.time * 3.1) * 0.14;
    this.bulb.scale.setScalar(0.058 + Math.sin(this.time * 5.2) * 0.008);

    // Thruster flicker + size responds to movement.
    const thrust = (moving ? 1.15 : 1) + Math.sin(this.time * 16) * 0.08;
    this.thruster.scale.set(0.105 * thrust, 0.06 * thrust, 0.105 * thrust);

    // Expressions: blink, happy heal pulse, cheerful shot, focused aim.
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkT = 0.16;
      this.blinkTimer = 1.8 + Math.random() * 3;
    }
    let eyeScale = 1;
    if (this.blinkT > 0) {
      this.blinkT = Math.max(0, this.blinkT - dt);
      eyeScale = 1 - 0.9 * Math.sin((this.blinkT / 0.16) * Math.PI);
    }
    if (this.happyTimer > 0) {
      // Happy crescent squint.
      eyeScale = Math.min(eyeScale, 0.55);
      this.mouth.scale.x = 0.078;
      this.mouth.scale.y = 0.062;
    } else if (this.cheerTimer > 0) {
      eyeScale = Math.min(eyeScale, 0.8);
      this.mouth.scale.x = 0.072;
      this.mouth.scale.y = 0.058;
    } else {
      this.mouth.scale.x = 0.068;
      this.mouth.scale.y = 0.052;
    }
    if (this.aimTimer > 0) {
      this.mouth.scale.y = 0.03;
    }
    this.eyeL.scale.y = eyeScale;
    this.eyeR.scale.y = eyeScale;

    const coreBase = 1.6 + Math.sin(this.time * 5) * 0.3 + (this.happyTimer > 0 ? 1.2 : 0);
    this.mats.core.emissiveIntensity = coreBase;

    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      this.mats.shell.emissive.setHex(0xff3333);
      this.mats.shell.emissiveIntensity = this.flashTimer * 4;
    } else if (this.mats.shell.emissiveIntensity !== 0) {
      this.mats.shell.emissive.setHex(0x000000);
      this.mats.shell.emissiveIntensity = 0;
    }

    world.billboard?.(this.healthBar);
  }

  dispose() {
    for (const mat of Object.values(this.mats)) mat.dispose();
    this.body.traverse((o) => {
      if (o.isMesh) o.geometry.dispose();
    });
    this.healthBar.dispose();
    this.scene.remove(this.group);
  }
}
