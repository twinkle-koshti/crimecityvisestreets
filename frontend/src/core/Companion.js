import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { dampAngle, dist2D } from './mathUtils.js';
import { HealthBar } from './HealthBar.js';

// AI companion "AEGIS": a small hovering support drone.
// Follows the player, darts at nearby enemies with bolts, heals when the
// player is in danger and reports short contextual lines.
export class Companion {
  constructor(scene) {
    this.scene = scene;
    this.cfg = CONFIG.companion;
    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.group.add(this.body);

    this.mats = {
      shell: new THREE.MeshStandardMaterial({ color: 0x1c2530, roughness: 0.4, metalness: 0.6 }),
      core: new THREE.MeshStandardMaterial({
        color: 0x0a2a33,
        emissive: 0x45e0ff,
        emissiveIntensity: 1.9,
        roughness: 0.25,
      }),
      ring: new THREE.MeshBasicMaterial({ color: 0x45e0ff, transparent: true, opacity: 0.75 }),
    };

    const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), this.mats.shell);
    sphere.castShadow = true;
    this.body.add(sphere);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), this.mats.core);
    eye.position.set(0, 0.02, 0.24);
    this.body.add(eye);
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.035, 8, 24), this.mats.ring);
    this.ring.rotation.x = Math.PI / 2;
    this.body.add(this.ring);
    // Small thruster fins.
    for (const side of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.26, 0.16), this.mats.shell);
      fin.position.set(side * 0.3, -0.12, -0.06);
      this.body.add(fin);
    }

    this.healthBar = new HealthBar(0.9);
    this.healthBar.group.position.set(0, 1.05, 0);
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
    this.body.rotation.set(0, 0, 0);
    this.body.scale.setScalar(1);
    this.mats.core.emissiveIntensity = 1.9;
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

    const player = world.player;

    // Downed: sink, spin out, then reboot next to the player.
    if (this.downTimer > 0) {
      this.downTimer -= dt;
      this.body.rotation.z += dt * 2.5;
      this.group.position.y = Math.max(0.4, this.group.position.y - dt * 1.6);
      this.ring.visible = false;
      if (this.downTimer <= 0 && player?.alive) {
        this.spawn(player.pos.x - 1.4, player.pos.z + 1.2);
        this.ring.visible = true;
        world.say?.('Aegis rebooted - back in formation.');
      }
      world.billboard?.(this.healthBar);
      return;
    }

    this.body.rotation.z = 0;
    this.ring.visible = true;

    // Heal pulse when the player is in danger.
    const maxHp = player.maxHp || CONFIG.player.maxHp;
    const hpRatio = player.alive ? player.hp / maxHp : 1;
    if (player.alive && hpRatio <= this.cfg.healAt && this.healCooldown <= 0) {
      this.healCooldown = this.cfg.healCooldown;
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
    }

    // Fire support bolts.
    if (target && this.attackCooldown <= 0 && player.alive) {
      this.attackCooldown = this.cfg.attackCooldown;
      world.onShoot?.(target);
      if (Math.random() < 0.12) this.say(world, 'Target marked. Suppressing.');
    }

    // Hover animation.
    const ground = world.support ? world.support(this.group.position.x, this.group.position.z) : 0;
    const hoverY = ground + 1.25 + Math.sin(this.time * 2.4) * 0.08;
    this.group.position.y += (hoverY - this.group.position.y) * Math.min(1, dt * 6);
    this.ring.rotation.z += dt * 2.2;
    this.mats.core.emissiveIntensity = 1.6 + Math.sin(this.time * 5) * 0.3;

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
