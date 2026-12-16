// Lightweight visual effects: additive particle bursts, shockwave rings and
// takedown slash arcs. Everything is created procedurally and disposed cleanly.

import * as THREE from 'three';

function makeSparkTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.75)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    this.sparkTex = makeSparkTexture();
    this.ringGeo = new THREE.TorusGeometry(1, 0.055, 6, 28);
    this.slashGeo = new THREE.RingGeometry(0.62, 1.85, 24, 1, -1.05, 2.1);
  }

  burst(position, opts = {}) {
    const {
      color = 0xffffff,
      count = 12,
      speed = 4.2,
      up = 2.0,
      size = 0.24,
      life = 0.55,
      gravity = 7.5,
      spread = 0.3,
    } = opts;
    const positions = new Float32Array(count * 3);
    const velocities = [];
    for (let i = 0; i < count; i++) {
      positions[i * 3] = position.x + (Math.random() - 0.5) * spread;
      positions[i * 3 + 1] = (position.y ?? 1.1) + (Math.random() - 0.5) * 0.3;
      positions[i * 3 + 2] = position.z + (Math.random() - 0.5) * spread;
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.75);
      velocities.push({
        x: Math.cos(a) * s,
        y: up * (0.35 + Math.random() * 0.9),
        z: Math.sin(a) * s,
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color,
      size,
      map: this.sparkTex,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    this.scene.add(points);
    this.items.push({
      type: 'burst',
      object: points,
      velocities,
      age: 0,
      life,
      gravity,
    });
  }

  ring(position, opts = {}) {
    const { color = 0xffffff, maxRadius = 3.2, duration = 0.5, y = 0.12, startRadius = 0.3 } = opts;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(position.x, y, position.z);
    mesh.rotation.x = Math.PI / 2;
    mesh.scale.setScalar(startRadius);
    this.scene.add(mesh);
    this.items.push({
      type: 'ring',
      object: mesh,
      age: 0,
      duration,
      startRadius,
      maxRadius,
    });
  }

  slash(position, angle = 0, opts = {}) {
    const { color = 0x9df7ff, duration = 0.3, radius = 1 } = opts;
    const group = new THREE.Group();
    group.position.set(position.x, 1.05, position.z);
    group.rotation.y = angle - Math.PI / 2;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(this.slashGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    group.add(mesh);
    group.scale.setScalar(radius * 0.55);
    this.scene.add(group);
    this.items.push({
      type: 'slash',
      object: group,
      material: mat,
      age: 0,
      duration,
      radius,
    });
  }

  takedown(position, angle = 0, color = 0x9ff7ff) {
    this.slash(position, angle, { color, duration: 0.32 });
    this.burst({ x: position.x, y: 1.15, z: position.z }, {
      color,
      count: 14,
      speed: 4.6,
      up: 2.4,
      size: 0.26,
      life: 0.5,
    });
    this.ring(position, { color, maxRadius: 2.6, duration: 0.42, y: 0.14 });
  }

  pickup(position, kind = 'coin') {
    const color = kind === 'gem' ? 0x53e6ff : 0xffc857;
    this.burst({ x: position.x, y: 0.85, z: position.z }, {
      color,
      count: kind === 'gem' ? 16 : 10,
      speed: 2.6,
      up: 3.4,
      size: kind === 'gem' ? 0.26 : 0.2,
      life: 0.6,
      gravity: 5,
      spread: 0.2,
    });
    this.ring(position, { color, maxRadius: 1.9, duration: 0.4, y: 0.16, startRadius: 0.25 });
  }

  hit(position, color = 0xff5a6e) {
    this.burst({ x: position.x, y: 1.15, z: position.z }, {
      color,
      count: 12,
      speed: 3.6,
      up: 2.2,
      size: 0.24,
      life: 0.45,
    });
    this.ring(position, { color, maxRadius: 2.2, duration: 0.36, y: 0.14, startRadius: 0.3 });
  }

  ability(position, color = 0x8de9ff) {
    this.ring(position, { color, maxRadius: 4.4, duration: 0.55, y: 0.12, startRadius: 0.4 });
    this.ring(position, { color, maxRadius: 2.8, duration: 0.38, y: 0.2, startRadius: 0.2 });
    this.burst({ x: position.x, y: 0.9, z: position.z }, {
      color,
      count: 18,
      speed: 5.4,
      up: 1.4,
      size: 0.24,
      life: 0.55,
      gravity: 2.5,
      spread: 0.5,
    });
  }

  dash(position, color = 0x8de9ff) {
    this.burst({ x: position.x, y: 0.7, z: position.z }, {
      color,
      count: 16,
      speed: 3.0,
      up: 0.9,
      size: 0.3,
      life: 0.42,
      gravity: 1.2,
      spread: 0.2,
    });
    this.ring(position, { color, maxRadius: 2.2, duration: 0.32, y: 0.1, startRadius: 0.3 });
  }

  hide(position, color = 0x8f83ff) {
    this.ring(position, { color, maxRadius: 1.7, duration: 0.45, y: 0.1, startRadius: 0.2 });
    this.burst({ x: position.x, y: 0.4, z: position.z }, {
      color,
      count: 8,
      speed: 1.2,
      up: 1.6,
      size: 0.18,
      life: 0.7,
      gravity: -0.4,
      spread: 0.7,
    });
  }

  alert(position, color = 0xffb14a) {
    this.ring(position, { color, maxRadius: 1.7, duration: 0.34, y: 0.15, startRadius: 0.3 });
    this.burst({ x: position.x, y: 1.9, z: position.z }, {
      color,
      count: 6,
      speed: 1.8,
      up: 1.6,
      size: 0.16,
      life: 0.45,
      gravity: 2,
      spread: 0.15,
    });
  }

  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.age += dt;
      if (it.type === 'burst') {
        const pos = it.object.geometry.attributes.position;
        const arr = pos.array;
        for (let k = 0; k < it.velocities.length; k++) {
          const v = it.velocities[k];
          v.y -= it.gravity * dt;
          arr[k * 3] += v.x * dt;
          arr[k * 3 + 1] += v.y * dt;
          arr[k * 3 + 2] += v.z * dt;
        }
        pos.needsUpdate = true;
        const t = it.age / it.life;
        it.object.material.opacity = Math.max(0, 1 - t * t);
        it.object.material.size = Math.max(0.02, it.object.material.size * (1 - dt * 0.55));
        if (it.age >= it.life) {
          this._remove(i);
        }
      } else if (it.type === 'ring') {
        const t = Math.min(1, it.age / it.duration);
        const eased = 1 - Math.pow(1 - t, 3);
        const r = it.startRadius + (it.maxRadius - it.startRadius) * eased;
        it.object.scale.setScalar(r);
        it.object.material.opacity = Math.max(0, 0.85 * (1 - t));
        if (it.age >= it.duration) this._remove(i);
      } else if (it.type === 'slash') {
        const t = Math.min(1, it.age / it.duration);
        const eased = 1 - Math.pow(1 - t, 2);
        const s = it.radius * (0.55 + eased * 0.8);
        it.object.scale.setScalar(s);
        it.material.opacity = Math.max(0, 0.95 * (1 - t * t));
        it.object.rotation.z = -0.35 * eased * 0.3;
        if (it.age >= it.duration) this._remove(i);
      }
    }
  }

  _remove(index) {
    const it = this.items[index];
    this.scene.remove(it.object);
    if (it.object.geometry && it.object.geometry !== this.ringGeo && it.object.geometry !== this.slashGeo) {
      it.object.geometry.dispose();
    }
    const materials = [];
    it.object.traverse?.((o) => {
      if (o.material) materials.push(o.material);
    });
    if (it.material) materials.push(it.material);
    if (it.object.material && !materials.includes(it.object.material)) materials.push(it.object.material);
    for (const m of materials) m.dispose?.();
    this.items.splice(index, 1);
  }

  dispose() {
    while (this.items.length) this._remove(this.items.length - 1);
    this.ringGeo.dispose();
    this.slashGeo.dispose();
    this.sparkTex.dispose();
  }
}
