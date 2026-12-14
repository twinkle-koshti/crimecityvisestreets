import * as THREE from 'three';
import { rand } from './mathUtils.js';

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

// Builds the whole arena and owns simple AABB collision helpers.
export class Arena {
  constructor(scene, { lowQuality = false } = {}) {
    this.scene = scene;
    this.colliders = [];
    this.spawnPoints = [];
    this.disposables = [];
    this.orbData = [];

    scene.fog = new THREE.Fog(0x0a0d16, 50, 130);
    this.buildSky();
    this.buildLights(lowQuality);
    this.buildFloor();
    this.buildWalls();
    this.buildPlatforms();
    this.buildTowers();
    this.buildPylons();
    this.buildDecor();
    this.buildSpawnPoints();
  }

  // ---------- helpers ----------
  mat(color, opts = {}) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.2, ...opts });
    this.disposables.push(m);
    return m;
  }

  neon(color) {
    const m = new THREE.MeshBasicMaterial({ color });
    this.disposables.push(m);
    return m;
  }

  box(w, h, d, material, x, y, z, { shadow = true, collider = false } = {}) {
    const mesh = new THREE.Mesh(UNIT_BOX, material);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    if (collider) {
      this.colliders.push({
        minX: x - w / 2,
        maxX: x + w / 2,
        minZ: z - d / 2,
        maxZ: z + d / 2,
        top: y + h / 2,
      });
    }
    return mesh;
  }

  // ---------- sky ----------
  buildSky() {
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#04060d');
    grad.addColorStop(0.55, '#0d1426');
    grad.addColorStop(0.85, '#251c2e');
    grad.addColorStop(1, '#3a2418');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 2, 512);
    const tex = new THREE.CanvasTexture(canvas);
    this.disposables.push(tex);

    const skyGeo = new THREE.SphereGeometry(240, 24, 16);
    const skyMat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false });
    this.disposables.push(skyGeo, skyMat);
    this.scene.add(new THREE.Mesh(skyGeo, skyMat));

    // Star field (a single Points object, cheap on mobile).
    const count = 420;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = rand(0, Math.PI * 2);
      const phi = rand(0.05, Math.PI * 0.42);
      const r = 215;
      positions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      positions[i * 3 + 1] = Math.cos(phi) * r;
      positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xbfd4ff,
      size: 1.4,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.8,
      fog: false,
    });
    this.disposables.push(starGeo, starMat);
    this.scene.add(new THREE.Points(starGeo, starMat));
  }

  // ---------- lighting ----------
  buildLights(lowQuality) {
    const hemi = new THREE.HemisphereLight(0x8899ff, 0x1a1410, 0.65);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff2e0, 2.4);
    sun.position.set(26, 40, 16);
    sun.castShadow = true;
    const size = lowQuality ? 1024 : 2048;
    sun.shadow.mapSize.set(size, size);
    const cam = sun.shadow.camera;
    cam.left = -45;
    cam.right = 45;
    cam.top = 45;
    cam.bottom = -45;
    cam.near = 1;
    cam.far = 110;
    sun.shadow.bias = -0.0006;
    this.scene.add(sun);

    // Two colored accent lights tied to the pylons (no shadows = cheap).
    const orange = new THREE.PointLight(0xff7a1a, 55, 42, 2);
    orange.position.set(0, 7, -20);
    this.scene.add(orange);
    const blue = new THREE.PointLight(0x3fb6ff, 55, 42, 2);
    blue.position.set(0, 7, 20);
    this.scene.add(blue);
  }

  // ---------- floor ----------
  buildFloor() {
    const size = 70;
    const floorGeo = new THREE.PlaneGeometry(size, size);
    const floorMat = this.mat(0x23262e, { roughness: 0.85 });
    this.disposables.push(floorGeo);
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const grid = new THREE.GridHelper(size, 28, 0xff7a1a, 0x2c3140);
    grid.position.y = 0.02;
    this.scene.add(grid);
    this.disposables.push(grid.geometry, grid.material);

    // Diagonal neon lanes for a futuristic look.
    const laneMat = this.neon(0x243040);
    for (const angle of [Math.PI / 4, (3 * Math.PI) / 4]) {
      const lane = new THREE.Mesh(UNIT_BOX, laneMat);
      lane.scale.set(1.1, 0.04, 66);
      lane.position.set(0, 0.03, 0);
      lane.rotation.y = angle;
      this.scene.add(lane);
    }

    // Center emblem ring.
    const ringGeo = new THREE.TorusGeometry(5.2, 0.1, 8, 64);
    const ringMat = this.neon(0xff7a1a);
    this.disposables.push(ringGeo);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    this.scene.add(ring);

    const innerGeo = new THREE.TorusGeometry(2.4, 0.07, 8, 48);
    const inner = new THREE.Mesh(innerGeo, this.neon(0x3fb6ff));
    inner.rotation.x = -Math.PI / 2;
    inner.position.y = 0.05;
    this.scene.add(inner);
    this.disposables.push(innerGeo);
  }

  // ---------- walls & bounds ----------
  buildWalls() {
    const wallMat = this.mat(0x1d2027, { roughness: 0.6, metalness: 0.45 });
    const stripO = this.neon(0xff7a1a);
    const stripB = this.neon(0x3fb6ff);
    const H = 6;
    const T = 2;
    const S = 70;

    this.box(S, H, T, wallMat, 0, H / 2, -35.5, { collider: true });
    this.box(S, H, T, wallMat, 0, H / 2, 35.5, { collider: true });
    this.box(T, H, S, wallMat, -35.5, H / 2, 0, { collider: true });
    this.box(T, H, S, wallMat, 35.5, H / 2, 0, { collider: true });

    // Glowing strips along the inside faces of the walls.
    this.box(S - 4, 0.25, 0.1, stripO, 0, 4.2, -34.4, { shadow: false });
    this.box(S - 4, 0.25, 0.1, stripB, 0, 4.2, 34.4, { shadow: false });
    this.box(0.1, 0.25, S - 4, stripB, -34.4, 4.2, 0, { shadow: false });
    this.box(0.1, 0.25, S - 4, stripO, 34.4, 4.2, 0, { shadow: false });
  }

  // ---------- raised platforms ----------
  buildPlatforms() {
    const platMat = this.mat(0x2b2f39, { roughness: 0.65, metalness: 0.35 });
    const edgeO = this.neon(0xff7a1a);
    const edgeB = this.neon(0x3fb6ff);
    const spots = [
      [-14, -14, edgeO],
      [14, -14, edgeB],
      [-14, 14, edgeB],
      [14, 14, edgeO],
    ];
    for (const [x, z, edge] of spots) {
      this.box(7, 1.2, 7, platMat, x, 0.6, z, { collider: true });
      this.box(7.1, 0.08, 0.16, edge, x, 1.22, z - 3.4, { shadow: false });
      this.box(7.1, 0.08, 0.16, edge, x, 1.22, z + 3.4, { shadow: false });
      this.box(0.16, 0.08, 7.1, edge, x - 3.4, 1.22, z, { shadow: false });
      this.box(0.16, 0.08, 7.1, edge, x + 3.4, 1.22, z, { shadow: false });
    }
  }

  // ---------- futuristic towers ----------
  buildTowers() {
    const towerMat = this.mat(0x22252e, { roughness: 0.55, metalness: 0.5 });
    const topMat = this.mat(0x2c303c, { roughness: 0.5, metalness: 0.5 });
    const stripO = this.neon(0xff7a1a);
    const stripB = this.neon(0x3fb6ff);

    const towers = [
      [-26, -9, 4, 12, 6, stripO],
      [26, -9, 4, 12, 6, stripB],
      [-26, 9, 4, 12, 6, stripB],
      [26, 9, 4, 12, 6, stripO],
      [-26, -26, 7, 17, 7, stripB],
      [26, -26, 7, 17, 7, stripO],
      [-26, 26, 7, 17, 7, stripO],
      [26, 26, 7, 17, 7, stripB],
    ];

    for (const [x, z, w, h, d, strip] of towers) {
      this.box(w, h, d, towerMat, x, h / 2, z, { collider: true });
      // Cap and a vertical neon slit on the face pointing to the arena center.
      this.box(w + 0.6, 0.5, d + 0.6, topMat, x, h + 0.25, z);
      const faceZ = z > 0 ? z - d / 2 - 0.06 : z + d / 2 + 0.06;
      const faceX = x > 0 ? x - w / 2 - 0.06 : x + w / 2 + 0.06;
      if (Math.abs(z) > Math.abs(x)) {
        this.box(0.5, h * 0.55, 0.12, strip, x, h * 0.45, faceZ, { shadow: false });
      } else {
        this.box(0.12, h * 0.55, 0.5, strip, faceX, h * 0.45, z, { shadow: false });
      }
    }
  }

  // ---------- glowing energy pylons ----------
  buildPylons() {
    const poleMat = this.mat(0x2a2e38, { roughness: 0.4, metalness: 0.6 });
    const coreO = new THREE.MeshStandardMaterial({
      color: 0x552200,
      emissive: 0xff7a1a,
      emissiveIntensity: 2.2,
      roughness: 0.3,
    });
    const coreB = new THREE.MeshStandardMaterial({
      color: 0x06263d,
      emissive: 0x3fb6ff,
      emissiveIntensity: 2.2,
      roughness: 0.3,
    });
    this.disposables.push(coreO, coreB);

    const spots = [
      [-20, 0, coreO],
      [20, 0, coreB],
      [0, -20, coreB],
      [0, 20, coreO],
    ];
    for (const [x, z, coreMat] of spots) {
      this.box(1.1, 7, 1.1, poleMat, x, 3.5, z, { collider: true });
      const core = new THREE.Mesh(UNIT_BOX, coreMat);
      core.scale.set(0.35, 5.4, 0.35);
      core.position.set(x, 3.6, z);
      this.scene.add(core);
    }
  }

  // ---------- floating orbs + rotating holo rings ----------
  buildDecor() {
    const orbMatO = this.neon(0xffa040);
    const orbMatB = this.neon(0x63d2ff);
    const orbGeo = new THREE.SphereGeometry(0.32, 12, 8);
    this.disposables.push(orbGeo);

    const spots = [
      [-14, 3.4, -14, orbMatO],
      [14, 3.4, -14, orbMatB],
      [-14, 3.4, 14, orbMatB],
      [14, 3.4, 14, orbMatO],
      [-26, 8.4, 9, orbMatB],
      [26, 8.4, -9, orbMatO],
    ];
    for (const [x, y, z, mat] of spots) {
      const orb = new THREE.Mesh(orbGeo, mat);
      orb.position.set(x, y, z);
      this.scene.add(orb);
      this.orbData.push({ mesh: orb, baseY: y, phase: rand(0, Math.PI * 2) });
    }

    const haloGeo = new THREE.TorusGeometry(3.2, 0.06, 8, 40);
    const haloMat = this.neon(0x3fb6ff);
    this.disposables.push(haloGeo);
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.set(0, 9, 0);
    halo.rotation.x = Math.PI / 2;
    this.scene.add(halo);
    this.halo = halo;
  }

  // ---------- spawn pads ----------
  buildSpawnPoints() {
    // 8 pads on a ring, avoiding platforms and towers.
    for (let i = 0; i < 8; i++) {
      const angle = (Math.PI / 4) * i + Math.PI / 8;
      const x = Math.cos(angle) * 22;
      const z = Math.sin(angle) * 22;
      this.spawnPoints.push({ x, z });
    }
  }

  // ---------- collision API ----------
  // Pushes an actor circle out of any box it is standing beside.
  resolveActor(pos, radius) {
    for (const c of this.colliders) {
      if (pos.y >= c.top - 0.3) continue; // above the box, no horizontal push
      const cx = (c.minX + c.maxX) / 2;
      const cz = (c.minZ + c.maxZ) / 2;
      const halfW = (c.maxX - c.minX) / 2;
      const halfD = (c.maxZ - c.minZ) / 2;
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const overlapX = halfW + radius - Math.abs(dx);
      const overlapZ = halfD + radius - Math.abs(dz);
      if (overlapX > 0 && overlapZ > 0) {
        if (overlapX < overlapZ) {
          pos.x += Math.sign(dx || 1) * overlapX;
        } else {
          pos.z += Math.sign(dz || 1) * overlapZ;
        }
      }
    }
    const limit = 32.5;
    pos.x = Math.max(-limit, Math.min(limit, pos.x));
    pos.z = Math.max(-limit, Math.min(limit, pos.z));
  }

  // Highest surface below (or slightly above) the actor's feet.
  supportHeight(x, z, y) {
    let support = 0;
    for (const c of this.colliders) {
      if (x >= c.minX - 0.2 && x <= c.maxX + 0.2 && z >= c.minZ - 0.2 && z <= c.maxZ + 0.2) {
        if (c.top <= y + 0.45 && c.top > support) support = c.top;
      }
    }
    return support;
  }

  update(dt, elapsed) {
    for (const orb of this.orbData) {
      orb.mesh.position.y = orb.baseY + Math.sin(elapsed * 1.6 + orb.phase) * 0.35;
      orb.mesh.rotation.y += dt * 0.8;
    }
    if (this.halo) this.halo.rotation.z += dt * 0.25;
  }

  dispose() {
    for (const d of this.disposables) d.dispose?.();
    this.disposables.length = 0;
  }
}
