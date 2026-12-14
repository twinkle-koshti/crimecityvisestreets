import * as THREE from 'three';
import { rand } from './mathUtils.js';

const MAX_PROJECTILES = 12;
const MAX_SHARDS = 96;
const MAX_RINGS = 8;

// Pooled visual effects: projectiles, impact shards, shockwave rings.
// Everything is pre-created once, so combat never allocates new objects.
export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.projectileGeo = new THREE.SphereGeometry(0.22, 10, 8);
    this.shellGeo = new THREE.SphereGeometry(0.4, 10, 8);
    this.shardGeo = new THREE.BoxGeometry(0.09, 0.09, 0.09);
    this.ringGeo = new THREE.RingGeometry(0.9, 1, 32);

    this.projectiles = [];
    this.shards = [];
    this.rings = [];
    this._buildPools();
  }

  _buildPools() {
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const group = new THREE.Group();
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xffa040 });
      const shellMat = new THREE.MeshBasicMaterial({
        color: 0xffa040,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      group.add(new THREE.Mesh(this.projectileGeo, coreMat));
      group.add(new THREE.Mesh(this.shellGeo, shellMat));
      group.visible = false;
      this.scene.add(group);
      this.projectiles.push({ group, coreMat, shellMat, active: false, vel: new THREE.Vector3(), life: 0 });
    }

    for (let i = 0; i < MAX_SHARDS; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true });
      const mesh = new THREE.Mesh(this.shardGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.shards.push({ mesh, mat, active: false, vel: new THREE.Vector3(), life: 0, maxLife: 0.5 });
    }

    for (let i = 0; i < MAX_RINGS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xff7a1a,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.scene.add(mesh);
      this.rings.push({ mesh, mat, active: false, life: 0, maxLife: 0.5, radius: 5 });
    }
  }

  spawnProjectile(position, dir, color, damage, owner = 'player') {
    const p = this.projectiles.find((item) => !item.active) || this.projectiles[0];
    p.active = true;
    p.group.visible = true;
    p.group.position.copy(position);
    p.dir = dir.clone().normalize();
    p.vel.copy(p.dir).multiplyScalar(26);
    p.life = 1.5;
    p.damage = damage;
    p.owner = owner;
    p.coreMat.color.setHex(color);
    p.shellMat.color.setHex(color);
    return p;
  }

  // hitTest(pos, projectile) returns a victim when the projectile touches one.
  updateProjectiles(dt, hitTest, onHit) {
    for (const p of this.projectiles) {
      if (!p.active) continue;
      p.group.position.addScaledVector(p.vel, dt);
      p.life -= dt;
      const pos = p.group.position;
      const outOfBounds = pos.y < 0.1 || Math.abs(pos.x) > 34 || Math.abs(pos.z) > 34;
      const victim = hitTest ? hitTest(pos, p) : null;
      if (victim) {
        this.burst(pos, p.coreMat.color.getHex(), 12, 5);
        onHit?.(victim, p.damage, pos, p);
        p.active = false;
        p.group.visible = false;
      } else if (p.life <= 0 || outOfBounds) {
        this.burst(pos, p.coreMat.color.getHex(), 5, 3);
        p.active = false;
        p.group.visible = false;
      }
    }
  }

  burst(position, color, count = 10, speed = 6) {
    let spawned = 0;
    for (const s of this.shards) {
      if (s.active) continue;
      s.active = true;
      s.mesh.visible = true;
      s.mesh.position.copy(position);
      s.mat.color.setHex(color);
      s.mat.opacity = 1;
      s.vel.set(rand(-1, 1), rand(0.2, 1.2), rand(-1, 1)).normalize().multiplyScalar(rand(speed * 0.4, speed));
      s.life = 0.45;
      s.maxLife = 0.45;
      if (++spawned >= count) break;
    }
  }

  shockwave(position, color, radius) {
    const r = this.rings.find((item) => !item.active) || this.rings[0];
    r.active = true;
    r.mesh.visible = true;
    r.mesh.position.set(position.x, 0.08, position.z);
    r.mesh.scale.set(0.4, 0.4, 1);
    r.mat.color.setHex(color);
    r.mat.opacity = 0.9;
    r.life = 0.5;
    r.maxLife = 0.5;
    r.radius = radius;
    this.burst(new THREE.Vector3(position.x, 1, position.z), color, 18, 9);
  }

  update(dt) {
    for (const s of this.shards) {
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      s.vel.y -= 14 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mat.opacity = s.life / s.maxLife;
    }
    for (const r of this.rings) {
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const t = 1 - r.life / r.maxLife;
      const scale = 0.4 + (r.radius - 0.4) * Math.min(1, t * 1.4);
      r.mesh.scale.set(scale, scale, 1);
      r.mat.opacity = Math.max(0, 0.9 * (1 - t));
    }
  }

  clear() {
    for (const p of this.projectiles) {
      p.active = false;
      p.group.visible = false;
    }
    for (const s of this.shards) {
      s.active = false;
      s.mesh.visible = false;
    }
    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
    }
  }

  dispose() {
    for (const p of this.projectiles) {
      p.coreMat.dispose();
      p.shellMat.dispose();
    }
    for (const s of this.shards) s.mat.dispose();
    for (const r of this.rings) r.mat.dispose();
    this.projectileGeo.dispose();
    this.shellGeo.dispose();
    this.shardGeo.dispose();
    this.ringGeo.dispose();
  }
}
