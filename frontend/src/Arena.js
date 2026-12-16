// Builds the playable Three.js environment for a level: procedural floor
// textures, instanced walls, detailed cover crates, shadow pools, pickups and
// extraction pad. All art is generated at runtime from original shapes.

import * as THREE from 'three';
import { TILE_SIZE, HIDE_RING_RADIUS } from './config.js';
import {
  resolveCircle as resolveCircleAgainst,
  losBlocked as losBlockedAgainst,
  raycast2D as raycastAgainst,
  clamp,
} from './geometry.js';
import { GridPathfinder } from './pathfinding.js';

const WALL_HEIGHT = 1.95;

function css(color) {
  return `#${color.toString(16).padStart(6, '0')}`;
}

function makeFloorTexture(theme, level, cols, rows) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, css(theme.floorA));
  grad.addColorStop(1, css(theme.floorB));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  const grid = css(theme.grid);
  const accent = css(theme.trim);
  ctx.lineGlobalAlpha = '1';

  // Base tile grid (each cell = one tile; texture spans 4x4 tiles).
  ctx.strokeStyle = grid;
  ctx.globalAlpha = 0.22;
  ctx.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    const p = i * 128;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(512, p);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const deco = theme.deco;
  if (deco === 'facility') {
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.2;
    ctx.lineWidth = 3;
    ctx.strokeRect(14, 14, 484, 484);
    ctx.strokeRect(70, 70, 372, 372);
    for (const [x, y] of [[70, 70], [442, 70], [70, 442], [442, 442]]) {
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 0.08;
    ctx.beginPath();
    ctx.arc(256, 256, 130, 0, Math.PI * 2);
    ctx.stroke();
  } else if (deco === 'warehouse') {
    ctx.strokeStyle = '#f5b04a';
    ctx.globalAlpha = 0.14;
    ctx.lineWidth = 10;
    for (let i = -512; i < 1024; i += 96) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 512, 512);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.32;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 512; i += 128) {
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
    const blotch = ctx.createRadialGradient(150, 360, 10, 150, 360, 110);
    blotch.addColorStop(0, 'rgba(0,0,0,0.22)');
    blotch.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = blotch;
    ctx.fillRect(0, 200, 300, 312);
  } else if (deco === 'laboratory') {
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = 2;
    for (let i = 0; i <= 4; i++) {
      const p = i * 128;
      ctx.beginPath();
      ctx.moveTo(p + 20, 0);
      ctx.lineTo(p + 20, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p + 20);
      ctx.lineTo(512, p + 20);
      ctx.stroke();
    }
    ctx.fillStyle = '#b58cff';
    ctx.globalAlpha = 0.22;
    for (const [x, y] of [[148, 148], [404, 296], [276, 468], [84, 300]]) {
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#58e6ff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 44, y - 28);
      ctx.lineTo(x + 80, y - 28);
      ctx.stroke();
    }
  } else if (deco === 'military') {
    for (let i = 0; i < 26; i++) {
      const x = (i * 197) % 512;
      const y = (i * 311) % 512;
      const r = 26 + ((i * 53) % 38);
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, i % 2 ? 'rgba(90,92,58,0.35)' : 'rgba(60,62,44,0.42)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.strokeStyle = '#e0d67a';
    ctx.globalAlpha = 0.14;
    ctx.lineWidth = 4;
    ctx.setLineDash([18, 14]);
    ctx.strokeRect(34, 34, 444, 444);
    ctx.setLineDash([]);
  } else {
    // Fortress: stone slabs and moonlit rune rings.
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 4;
    for (let row = 0; row < 4; row++) {
      const y = row * 128;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
      const off = row % 2 ? 64 : 0;
      for (let x = off; x < 512; x += 128) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 128);
        ctx.stroke();
      }
    }
    ctx.strokeStyle = '#a9b8ff';
    ctx.globalAlpha = 0.14;
    ctx.lineWidth = 2.5;
    for (const r of [70, 96]) {
      ctx.beginPath();
      ctx.arc(256, 256, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(256 + Math.cos(a) * 70, 256 + Math.sin(a) * 70);
      ctx.lineTo(256 + Math.cos(a + 0.85) * 96, 256 + Math.sin(a + 0.85) * 96);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(Math.max(1, cols / 4), Math.max(1, rows / 4));
  return tex;
}

function makeLabelSprite(text, color = '#7ff7e4') {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(3.2, 1.07, 1);
  const draw = (label, hex) => {
    ctx.clearRect(0, 0, 384, 128);
    ctx.fillStyle = 'rgba(6,10,18,0.82)';
    ctx.strokeStyle = hex;
    ctx.lineWidth = 5;
    const w = 340;
    const h = 82;
    const x = (384 - w) / 2;
    const y = (128 - h) / 2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 18);
    ctx.fill();
    ctx.stroke();
    let fontSize = 40;
    ctx.font = `700 ${fontSize}px "Trebuchet MS", "Segoe UI", sans-serif`;
    while (fontSize > 16 && ctx.measureText(label).width > w - 20) {
      fontSize -= 2;
      ctx.font = `700 ${fontSize}px "Trebuchet MS", "Segoe UI", sans-serif`;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = hex;
    ctx.fillText(label, 192, 66);
    tex.needsUpdate = true;
  };
  draw(text, color);
  sprite.userData.redraw = draw;
  return sprite;
}

export class Arena {
  constructor(scene, level) {
    this.scene = scene;
    this.level = level;
    this.theme = level.theme;
    this.tileSize = TILE_SIZE;
    this.rows = level.map.length;
    this.cols = level.map[0].length;
    this.halfCols = (this.cols - 1) / 2;
    this.halfRows = (this.rows - 1) / 2;
    this.width = this.cols * this.tileSize;
    this.depth = this.rows * this.tileSize;
    this.colliders = [];
    this.wallTiles = [];
    this.crateTiles = [];
    this.pickups = [];
    this.hides = [];
    this.start = { x: 0, z: 0 };
    this.exit = { x: 0, z: 0 };
    this.exitUnlocked = false;
    this.group = new THREE.Group();
    this.group.name = 'arena';
    this.scene.add(this.group);
    this.pulseItems = [];
    this.geometries = [];
    this.materials = [];
    this.textures = [];
    this.pathfinder = new GridPathfinder(level);
    this.gates = [];

    this._setupSceneMood();
    this._parseMap();
    this._carveCityGates();
    this._buildGround();
    this._buildWallsAndCrates();
    this._buildGates();
    this._buildHides();
    this._buildPickups();
    this._buildStart();
    this._buildExit();
    this._buildDecor();
    this._buildLights();

    this.pathfinder = this.pathfinder;
  }

  tileToWorld(c, r) {
    return {
      x: (c - this.halfCols) * this.tileSize,
      z: (r - this.halfRows) * this.tileSize,
    };
  }

  worldToTile(x, z) {
    return {
      c: Math.round(x / this.tileSize + this.halfCols),
      r: Math.round(z / this.tileSize + this.halfRows),
    };
  }

  _track(geo, mat, tex) {
    if (geo) this.geometries.push(geo);
    if (mat) this.materials.push(mat);
    if (tex) this.textures.push(tex);
  }

  _setupSceneMood() {
    const t = this.theme;
    this.scene.background = new THREE.Color(t.bg);
    this.scene.fog = new THREE.FogExp2(t.fog, t.fogDensity);
  }

  _parseMap() {
    const half = this.tileSize / 2;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const ch = this.level.map[r][c];
        const w = this.tileToWorld(c, r);
        if (ch === '#' || ch === 'C') {
          const collider = {
            minX: w.x - half,
            maxX: w.x + half,
            minZ: w.z - half,
            maxZ: w.z + half,
            type: ch === '#' ? 'wall' : 'crate',
            c,
            r,
          };
          this.colliders.push(collider);
          if (ch === '#') this.wallTiles.push({ c, r, x: w.x, z: w.z });
          else this.crateTiles.push({ c, r, x: w.x, z: w.z, collider });
        } else if (ch === 'S') {
          this.start = { x: w.x, z: w.z };
        } else if (ch === 'E') {
          this.exit = { x: w.x, z: w.z };
        } else if (ch === 'H') {
          this.hides.push({ x: w.x, z: w.z, c, r, tile: [c, r] });
        } else if (ch === 'c' || ch === 'g' || ch === 'I') {
          this.pickups.push({
            kind: ch === 'c' ? 'coin' : ch === 'g' ? 'gem' : 'intel',
            x: w.x,
            z: w.z,
            c,
            r,
            collected: false,
            value: ch === 'c' ? 10 : ch === 'g' ? 25 : 0,
          });
        }
      }
    }
  }

  // Opens one neon-lit street gate per side so the player can step out into
  // the surrounding open-world city. Grid pathfinding still treats the border
  // as walls (guards keep patrolling inside), only the physics wall opens up.
  _carveCityGates() {
    const midR = Math.floor(this.rows / 2);
    const midC = Math.floor(this.cols / 2);
    const isWalkable = (c, r) => {
      if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return false;
      const ch = this.level.map[r][c];
      return ch !== '#' && ch !== 'C';
    };
    const reachable = (c, r) => {
      if (!isWalkable(c, r)) return false;
      const start = this.worldToTile(this.start.x, this.start.z);
      const sc = Math.max(0, Math.min(this.cols - 1, start.c));
      const sr = Math.max(0, Math.min(this.rows - 1, start.r));
      if (sc === c && sr === r) return true;
      const from = this.tileToWorld(sc, sr);
      const to = this.tileToWorld(c, r);
      const path = this.pathfinder.findPath(from.x, from.z, to.x, to.z);
      return Array.isArray(path) && path.length > 0;
    };
    const sides = [
      { side: 'north', cells: (o) => [midC + o, 0], inward: (c, r) => [c, 1], dirX: 0, dirZ: -1, tangent: [1, 0] },
      { side: 'south', cells: (o) => [midC + o, this.rows - 1], inward: (c, r) => [c, this.rows - 2], dirX: 0, dirZ: 1, tangent: [1, 0] },
      { side: 'west', cells: (o) => [0, midR + o], inward: (c, r) => [1, r], dirX: -1, dirZ: 0, tangent: [0, 1] },
      { side: 'east', cells: (o) => [this.cols - 1, midR + o], inward: (c, r) => [this.cols - 2, r], dirX: 1, dirZ: 0, tangent: [0, 1] },
    ];
    const removed = new Set();
    for (const s of sides) {
      const tried = new Set();
      let opened = false;
      for (let ring = 0; ring < 14 && !opened; ring++) {
        const offsets = ring === 0 ? [0] : [ring, -ring];
        for (const o of offsets) {
          if (opened) break;
          const [bc, br] = s.cells(o);
          if (bc < 0 || br < 0 || bc >= this.cols || br >= this.rows) continue;
          if (tried.has(`${bc},${br}`)) continue;
          tried.add(`${bc},${br}`);
          if (this.level.map[br][bc] !== '#') continue;
          // opening spans the border tile plus one neighbour along the border
          const pair = [[bc, br]];
          const [nc, nr] = s.cells(o + 1);
          if (nc >= 0 && nr >= 0 && nc < this.cols && nr < this.rows && this.level.map[nr][nc] === '#') {
            pair.push([nc, nr]);
          } else {
            const [pc, pr] = s.cells(o - 1);
            if (pc >= 0 && pr >= 0 && pc < this.cols && pr < this.rows && this.level.map[pr][pc] === '#') pair.push([pc, pr]);
          }
          if (pair.length < 2) continue;
          let ok = true;
          for (const [tc, tr] of pair) {
            const [ic, ir] = s.inward(tc, tr);
            if (!isWalkable(ic, ir) || !reachable(ic, ir)) { ok = false; break; }
          }
          if (!ok) continue;
          let cx = 0;
          let cz = 0;
          for (const [tc, tr] of pair) {
            removed.add(`${tc},${tr}`);
            const w = this.tileToWorld(tc, tr);
            cx += w.x;
            cz += w.z;
          }
          cx /= pair.length;
          cz /= pair.length;
          this.gates.push({ side: s.side, x: cx, z: cz, dirX: s.dirX, dirZ: s.dirZ, tx: s.tangent[0], tz: s.tangent[1], width: pair.length * this.tileSize });
          opened = true;
        }
      }
    }
    if (removed.size > 0) {
      this.wallTiles = this.wallTiles.filter((t) => !removed.has(`${t.c},${t.r}`));
      this.colliders = this.colliders.filter((b) => !(b.type === 'wall' && removed.has(`${b.c},${b.r}`)));
    }
  }

  _buildGates() {
    if (!this.gates.length) return;
    const accentPink = 0xff5fc8;
    const pylonMat = new THREE.MeshStandardMaterial({ color: 0x1a2030, roughness: 0.5, metalness: 0.45 });
    const neonMat = new THREE.MeshStandardMaterial({ color: accentPink, emissive: accentPink, emissiveIntensity: 2.0, roughness: 0.3 });
    const trimMat = new THREE.MeshStandardMaterial({ color: this.theme.trim, emissive: this.theme.trim, emissiveIntensity: 1.5, roughness: 0.3 });
    const pylonGeo = new THREE.BoxGeometry(0.36, 3.0, 0.36);
    const capGeo = new THREE.BoxGeometry(0.5, 0.22, 0.5);
    const beamGeo = new THREE.BoxGeometry(4.5, 0.16, 0.18);
    const stripGeo = new THREE.PlaneGeometry(1.0, 1.8);
    const stripMat = new THREE.MeshBasicMaterial({ color: accentPink, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
    this._track(pylonGeo);
    this._track(capGeo);
    this._track(beamGeo);
    this._track(stripGeo);
    for (const m of [pylonMat, neonMat, trimMat, stripMat]) this._track(null, m);
    for (const gate of this.gates) {
      const g = new THREE.Group();
      g.position.set(gate.x, 0, gate.z);
      g.rotation.y = Math.atan2(gate.dirX, gate.dirZ);
      // local +z points outward through the gate, local x runs along the wall
      const half = gate.width / 2 + 0.12;
      for (const s of [-1, 1]) {
        const p = new THREE.Mesh(pylonGeo, pylonMat);
        p.position.set(s * half, 1.5, 0);
        p.castShadow = true;
        g.add(p);
        const cap = new THREE.Mesh(capGeo, neonMat);
        cap.position.set(s * half, 3.1, 0);
        g.add(cap);
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.3, 0.05), trimMat);
        stripe.position.set(s * half, 1.5, 0.2);
        g.add(stripe);
      }
      const arch = new THREE.Mesh(beamGeo, pylonMat);
      arch.position.set(0, 3.0, 0);
      arch.castShadow = true;
      g.add(arch);
      const archNeon = new THREE.Mesh(new THREE.BoxGeometry(gate.width + 0.2, 0.08, 0.08), neonMat);
      archNeon.position.set(0, 2.86, 0.12);
      g.add(archNeon);
      // ground guide strip leading out of the compound
      const strip = new THREE.Mesh(stripGeo, stripMat);
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(0, 0.03, 1.1);
      g.add(strip);
      const gateLabel = makeLabelSprite('EXIT TO VICE STREETS', '#4cecff');
      gateLabel.position.set(0, 3.85, 0);
      gateLabel.scale.set(4.6, 1.54, 1);
      g.add(gateLabel);
      this.group.add(g);
    }
  }

  _buildGround() {
    const t = this.theme;
    const outerGeo = new THREE.PlaneGeometry(this.width + 90, this.depth + 90);
    const outerMat = new THREE.MeshStandardMaterial({ color: t.fog, roughness: 1, metalness: 0 });
    this._track(outerGeo, outerMat);
    const outer = new THREE.Mesh(outerGeo, outerMat);
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = -0.08;
    outer.receiveShadow = true;
    this.group.add(outer);

    const floorTex = makeFloorTexture(t, this.level, this.cols, this.rows);
    this.textures.push(floorTex);
    const floorGeo = new THREE.PlaneGeometry(this.width, this.depth);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.86,
      metalness: 0.08,
    });
    this._track(floorGeo, floorMat);
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    floor.receiveShadow = true;
    this.group.add(floor);

    // Subtle luminous perimeter line just inside the walls.
    const edgePts = [
      new THREE.Vector3(-this.width / 2 + 1.1, 0.035, -this.depth / 2 + 1.1),
      new THREE.Vector3(this.width / 2 - 1.1, 0.035, -this.depth / 2 + 1.1),
      new THREE.Vector3(this.width / 2 - 1.1, 0.035, this.depth / 2 - 1.1),
      new THREE.Vector3(-this.width / 2 + 1.1, 0.035, this.depth / 2 - 1.1),
      new THREE.Vector3(-this.width / 2 + 1.1, 0.035, -this.depth / 2 + 1.1),
    ];
    const edgeGeo = new THREE.BufferGeometry().setFromPoints(edgePts);
    const edgeMat = new THREE.LineBasicMaterial({ color: t.trim, transparent: true, opacity: 0.35 });
    this._track(edgeGeo, edgeMat);
    this.group.add(new THREE.Line(edgeGeo, edgeMat));
  }

  _buildWallsAndCrates() {
    const t = this.theme;
    const size = this.tileSize * 0.985;

    // Instanced wall bodies + caps + glowing trim strips for good frame rate.
    const wallGeo = new THREE.BoxGeometry(size, WALL_HEIGHT, size);
    const wallMat = new THREE.MeshStandardMaterial({
      color: t.wall,
      roughness: 0.82,
      metalness: 0.12,
      flatShading: true,
    });
    const capGeo = new THREE.BoxGeometry(size * 1.03, 0.16, size * 1.03);
    const capMat = new THREE.MeshStandardMaterial({
      color: t.wallTop,
      roughness: 0.68,
      metalness: 0.2,
      flatShading: true,
    });
    const trimGeo = new THREE.BoxGeometry(size * 0.62, 0.05, 0.12);
    const trimMat = new THREE.MeshStandardMaterial({
      color: t.trim,
      emissive: t.trim,
      emissiveIntensity: 1.15,
      roughness: 0.4,
    });
    this._track(wallGeo, wallMat);
    this._track(capGeo, capMat);
    this._track(trimGeo, trimMat);

    const n = this.wallTiles.length;
    const walls = new THREE.InstancedMesh(wallGeo, wallMat, n);
    const caps = new THREE.InstancedMesh(capGeo, capMat, n);
    const trims = new THREE.InstancedMesh(trimGeo, trimMat, n);
    walls.castShadow = true;
    walls.receiveShadow = true;
    caps.castShadow = true;
    caps.receiveShadow = true;
    trims.castShadow = false;
    const dummy = new THREE.Object3D();
    this.wallTiles.forEach((tile, i) => {
      dummy.position.set(tile.x, WALL_HEIGHT / 2, tile.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      walls.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tile.x, WALL_HEIGHT + 0.07, tile.z);
      dummy.updateMatrix();
      caps.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tile.x, WALL_HEIGHT + 0.185, tile.z);
      dummy.updateMatrix();
      trims.setMatrixAt(i, dummy.matrix);
    });
    walls.instanceMatrix.needsUpdate = true;
    caps.instanceMatrix.needsUpdate = true;
    trims.instanceMatrix.needsUpdate = true;
    this.group.add(walls, caps, trims);

    // Detailed freight crates with braces, straps and glowing labels.
    const crateBodyMat = new THREE.MeshStandardMaterial({
      color: t.crate,
      roughness: 0.72,
      metalness: 0.14,
      flatShading: true,
    });
    const crateTrimMat = new THREE.MeshStandardMaterial({
      color: t.crateTrim,
      metalness: 0.55,
      roughness: 0.35,
      emissive: t.crateTrim,
      emissiveIntensity: 0.25,
    });
    const crateDarkMat = new THREE.MeshStandardMaterial({
      color: 0x11151d,
      roughness: 0.75,
      metalness: 0.25,
    });
    this._track(null, crateBodyMat);
    this._track(null, crateTrimMat);
    this._track(null, crateDarkMat);

    const mainGeo = new THREE.BoxGeometry(1.64, 1.34, 1.64);
    const lidGeo = new THREE.BoxGeometry(1.72, 0.16, 1.72);
    const braceGeo = new THREE.BoxGeometry(0.14, 1.38, 0.18);
    const strapGeo = new THREE.BoxGeometry(1.7, 0.09, 0.16);
    const tagGeo = new THREE.BoxGeometry(0.5, 0.22, 0.04);
    this._track(mainGeo);
    this._track(lidGeo);
    this._track(braceGeo);
    this._track(strapGeo);
    this._track(tagGeo);

    for (const tile of this.crateTiles) {
      const g = new THREE.Group();
      g.position.set(tile.x, 0, tile.z);
      const seed = (tile.c * 37 + tile.r * 91) % 10;
      g.rotation.y = (seed - 5) * 0.012;

      const main = new THREE.Mesh(mainGeo, crateBodyMat);
      main.position.y = 0.67;
      main.castShadow = true;
      main.receiveShadow = true;
      g.add(main);

      const lid = new THREE.Mesh(lidGeo, crateDarkMat);
      lid.position.y = 1.41;
      lid.castShadow = true;
      g.add(lid);

      for (const [bx, bz] of [[-0.82, -0.82], [0.82, -0.82], [-0.82, 0.82], [0.82, 0.82]]) {
        const brace = new THREE.Mesh(braceGeo, crateDarkMat);
        brace.position.set(bx, 0.69, bz);
        brace.castShadow = true;
        g.add(brace);
      }
      for (const [sx, sz, ry] of [[0, 0.84, 0], [0, -0.84, 0], [0.84, 0, Math.PI / 2], [-0.84, 0, Math.PI / 2]]) {
        const strap = new THREE.Mesh(strapGeo, crateTrimMat);
        strap.position.set(sx, 1.3, sz);
        strap.rotation.y = ry;
        g.add(strap);
      }
      const tag = new THREE.Mesh(tagGeo, crateTrimMat);
      tag.position.set(0, 1.02, 0.84);
      g.add(tag);
      this.group.add(g);
    }
  }

  _buildHides() {
    const t = this.theme;
    const poolMat = new THREE.MeshBasicMaterial({
      color: t.hide,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const glowMat = new THREE.MeshBasicMaterial({
      color: t.hideGlow,
      transparent: true,
      opacity: 0.85,
    });
    this._track(null, poolMat);
    this._track(null, glowMat);

    const poolGeo = new THREE.CircleGeometry(1.24, 26);
    const ringGeo = new THREE.TorusGeometry(1.06, 0.055, 6, 28);
    const wispGeo = new THREE.OctahedronGeometry(0.09, 0);
    this._track(poolGeo);
    this._track(ringGeo);
    this._track(wispGeo);

    this.hides.forEach((hide, i) => {
      const g = new THREE.Group();
      g.position.set(hide.x, 0, hide.z);
      const pool = new THREE.Mesh(poolGeo, poolMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.y = 0.028;
      g.add(pool);
      const ring = new THREE.Mesh(ringGeo, glowMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.045;
      g.add(ring);
      const wisps = [];
      for (let k = 0; k < 4; k++) {
        const wisp = new THREE.Mesh(wispGeo, glowMat);
        const a = (k / 4) * Math.PI * 2 + i;
        wisp.position.set(Math.cos(a) * 0.68, 0.35, Math.sin(a) * 0.68);
        g.add(wisp);
        wisps.push(wisp);
      }
      this.group.add(g);
      hide.object = g;
      hide.pool = pool;
      hide.ring = ring;
      hide.wisps = wisps;
      hide.index = i;
    });
  }

  _buildPickups() {
    const coinMat = new THREE.MeshStandardMaterial({
      color: 0xffc857,
      metalness: 0.85,
      roughness: 0.24,
      emissive: 0xffa41a,
      emissiveIntensity: 0.55,
    });
    const gemMat = new THREE.MeshStandardMaterial({
      color: 0x53e6ff,
      metalness: 0.55,
      roughness: 0.18,
      emissive: 0x1eb6e8,
      emissiveIntensity: 0.85,
      flatShading: true,
    });
    const intelMat = new THREE.MeshStandardMaterial({
      color: 0xc77dff,
      metalness: 0.5,
      roughness: 0.2,
      emissive: 0x8a3dff,
      emissiveIntensity: 1.05,
      flatShading: true,
    });
    const glowCoin = new THREE.MeshBasicMaterial({
      color: 0xffc857,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    });
    const glowGem = new THREE.MeshBasicMaterial({
      color: 0x53e6ff,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    const glowIntel = new THREE.MeshBasicMaterial({
      color: 0xc77dff,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    this._track(null, coinMat);
    this._track(null, gemMat);
    this._track(null, intelMat);
    this._track(null, glowCoin);
    this._track(null, glowGem);
    this._track(null, glowIntel);

    const coinGeo = new THREE.TorusGeometry(0.25, 0.085, 7, 18);
    const coinCore = new THREE.CylinderGeometry(0.16, 0.16, 0.06, 12);
    const gemGeo = new THREE.OctahedronGeometry(0.32, 0);
    const gemBase = new THREE.ConeGeometry(0.35, 0.22, 6);
    const haloGeo = new THREE.CircleGeometry(0.62, 20);
    this._track(coinGeo);
    this._track(coinCore);
    this._track(gemGeo);
    this._track(gemBase);
    this._track(haloGeo);

    this.pickups.forEach((pickup, i) => {
      const g = new THREE.Group();
      g.position.set(pickup.x, 0, pickup.z);
      const spin = new THREE.Group();
      if (pickup.kind === 'coin') {
        const coin = new THREE.Mesh(coinGeo, coinMat);
        coin.castShadow = true;
        spin.add(coin);
        const core = new THREE.Mesh(coinCore, coinMat);
        core.rotation.x = Math.PI / 2;
        core.castShadow = true;
        spin.add(core);
      } else if (pickup.kind === 'intel') {
        const chip = new THREE.Mesh(gemGeo, intelMat);
        chip.scale.set(0.82, 1.42, 0.82);
        chip.castShadow = true;
        spin.add(chip);
        const base = new THREE.Mesh(gemBase, intelMat);
        base.position.y = -0.42;
        base.rotation.x = Math.PI;
        spin.add(base);
      } else {
        const gem = new THREE.Mesh(gemGeo, gemMat);
        gem.scale.set(1, 1.35, 1);
        gem.castShadow = true;
        spin.add(gem);
        const base = new THREE.Mesh(gemBase, gemMat);
        base.position.y = -0.42;
        base.rotation.x = Math.PI;
        spin.add(base);
      }
      spin.position.y = 0.78;
      g.add(spin);
      const halo = new THREE.Mesh(
        haloGeo,
        pickup.kind === 'coin' ? glowCoin : pickup.kind === 'intel' ? glowIntel : glowGem,
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 0.03;
      g.add(halo);
      this.group.add(g);
      pickup.object = g;
      pickup.spin = spin;
      pickup.halo = halo;
      pickup.phase = i * 1.37;
    });
  }

  _buildStart() {
    const t = this.theme;
    const g = new THREE.Group();
    g.position.set(this.start.x, 0, this.start.z);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x49f5d8, transparent: true, opacity: 0.8 });
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0x49f5d8,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
    });
    const ringGeo = new THREE.TorusGeometry(0.82, 0.045, 6, 26);
    const innerGeo = new THREE.CircleGeometry(0.8, 24);
    this._track(ringGeo, ringMat);
    this._track(innerGeo, innerMat);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.05;
    g.add(ring);
    const inner = new THREE.Mesh(innerGeo, innerMat);
    inner.rotation.x = -Math.PI / 2;
    inner.position.y = 0.04;
    g.add(inner);
    const label = makeLabelSprite('INSERTION', '#6ff7e4');
    label.position.set(0, 2.05, 0);
    label.scale.set(2.35, 0.78, 1);
    g.add(label);
    this.group.add(g);
    this.startObject = g;
  }

  _buildExit() {
    const t = this.theme;
    const g = new THREE.Group();
    g.position.set(this.exit.x, 0, this.exit.z);
    this.exitObject = g;

    this.exitRingMat = new THREE.MeshStandardMaterial({
      color: t.exitLocked,
      emissive: t.exitLocked,
      emissiveIntensity: 1.1,
      roughness: 0.35,
      metalness: 0.3,
    });
    this.exitPadMat = new THREE.MeshStandardMaterial({
      color: 0x1a2230,
      roughness: 0.6,
      metalness: 0.4,
    });
    this.exitBeamMat = new THREE.MeshBasicMaterial({
      color: t.exitLocked,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this._track(null, this.exitRingMat);
    this._track(null, this.exitPadMat);
    this._track(null, this.exitBeamMat);

    const padGeo = new THREE.CylinderGeometry(1.12, 1.2, 0.1, 20);
    const ringGeo = new THREE.TorusGeometry(0.98, 0.075, 8, 30);
    const pylonGeo = new THREE.BoxGeometry(0.22, 1.85, 0.22);
    const stripGeo = new THREE.BoxGeometry(0.06, 1.4, 0.06);
    const beamGeo = new THREE.CylinderGeometry(0.78, 0.88, 4.6, 20, 1, true);
    this._track(padGeo);
    this._track(ringGeo);
    this._track(pylonGeo);
    this._track(stripGeo);
    this._track(beamGeo);

    const pad = new THREE.Mesh(padGeo, this.exitPadMat);
    pad.position.y = 0.05;
    pad.receiveShadow = true;
    g.add(pad);
    const ring = new THREE.Mesh(ringGeo, this.exitRingMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.13;
    g.add(ring);
    this.exitRing = ring;

    for (const side of [-1, 1]) {
      const pylon = new THREE.Mesh(pylonGeo, this.exitPadMat);
      pylon.position.set(side * 1.02, 0.93, 0);
      pylon.castShadow = true;
      g.add(pylon);
      const strip = new THREE.Mesh(stripGeo, this.exitRingMat);
      strip.position.set(side * 1.02, 0.98, 0.13);
      g.add(strip);
      const strip2 = strip.clone();
      strip2.position.z = -0.13;
      g.add(strip2);
    }
    const beam = new THREE.Mesh(beamGeo, this.exitBeamMat);
    beam.position.y = 2.35;
    g.add(beam);
    this.exitBeam = beam;

    const label = makeLabelSprite('EXTRACTION LOCKED', '#ff7a7a');
    label.position.set(0, 2.45, 0);
    g.add(label);
    this.exitLabel = label;
    this.group.add(g);
  }

  _buildDecor() {
    const t = this.theme;
    const deco = t.deco;
    const g = new THREE.Group();
    this.group.add(g);
    const px = this.width / 2 + 2.4;
    const pz = this.depth / 2 + 2.4;

    if (deco === 'warehouse') {
      const barrelGeo = new THREE.CylinderGeometry(0.55, 0.55, 1.15, 10);
      const barrelMat = new THREE.MeshStandardMaterial({
        color: 0x6d4a2c,
        roughness: 0.6,
        metalness: 0.35,
        flatShading: true,
      });
      const bandMat = new THREE.MeshStandardMaterial({
        color: t.crateTrim,
        roughness: 0.4,
        metalness: 0.6,
        emissive: t.crateTrim,
        emissiveIntensity: 0.35,
      });
      this._track(barrelGeo, barrelMat);
      this._track(null, bandMat);
      const bandGeo = new THREE.TorusGeometry(0.57, 0.05, 5, 12);
      this._track(bandGeo);
      const spots = [
        [-px, -pz + 3], [-px, pz - 3], [px, -pz + 4], [px, pz - 4],
        [-this.width * 0.22, -pz], [this.width * 0.28, pz],
      ];
      spots.forEach(([x, z], i) => {
        const b = new THREE.Mesh(barrelGeo, barrelMat);
        b.position.set(x, 0.58, z);
        b.castShadow = true;
        g.add(b);
        for (const y of [0.3, 0.86]) {
          const band = new THREE.Mesh(bandGeo, bandMat);
          band.rotation.x = Math.PI / 2;
          band.position.set(x, y, z);
          g.add(band);
        }
        if (i < 3) {
          const lamp = new THREE.Mesh(
            new THREE.SphereGeometry(0.2, 8, 6),
            new THREE.MeshStandardMaterial({
              color: 0xffb84d,
              emissive: 0xff9a2e,
              emissiveIntensity: 2.4,
            }),
          );
          lamp.position.set(x, 2.9 + (i % 2) * 0.4, z);
          g.add(lamp);
          this.pulseItems.push({ mesh: lamp, base: 2.4, speed: 2 + i * 0.4, phase: i });
        }
      });
    } else if (deco === 'laboratory') {
      const glassMat = new THREE.MeshStandardMaterial({
        color: 0x59d8ff,
        transparent: true,
        opacity: 0.34,
        roughness: 0.15,
        metalness: 0.2,
      });
      const fluidMat = new THREE.MeshStandardMaterial({
        color: 0x8a5cff,
        emissive: 0x7a4dff,
        emissiveIntensity: 1.8,
        roughness: 0.3,
      });
      const capMat = new THREE.MeshStandardMaterial({
        color: 0x334055,
        roughness: 0.4,
        metalness: 0.7,
      });
      this._track(null, glassMat);
      this._track(null, fluidMat);
      this._track(null, capMat);
      const vatGeo = new THREE.CylinderGeometry(0.85, 0.85, 2.4, 14, 1, true);
      const fluidGeo = new THREE.CylinderGeometry(0.7, 0.7, 1.55, 12);
      const capGeo = new THREE.CylinderGeometry(0.95, 0.95, 0.22, 14);
      this._track(vatGeo);
      this._track(fluidGeo);
      this._track(capGeo);
      const spots = [
        [-px, -pz + 2.5], [-px, pz - 2.5], [px, -pz + 2.5], [px, pz - 2.5],
        [-this.width * 0.25, -pz], [this.width * 0.25, -pz],
      ];
      spots.forEach(([x, z], i) => {
        const vat = new THREE.Mesh(vatGeo, glassMat);
        vat.position.set(x, 1.35, z);
        g.add(vat);
        const fluid = new THREE.Mesh(fluidGeo, fluidMat);
        fluid.position.set(x, 1.05, z);
        g.add(fluid);
        const cap = new THREE.Mesh(capGeo, capMat);
        cap.position.set(x, 2.6, z);
        g.add(cap);
        const cap2 = cap.clone();
        cap2.position.y = 0.12;
        g.add(cap2);
        this.pulseItems.push({ mesh: fluid, base: 1.8, speed: 1.5 + i * 0.25, phase: i * 0.8 });
      });
    } else if (deco === 'military') {
      const postGeo = new THREE.BoxGeometry(0.26, 2.7, 0.26);
      const postMat = new THREE.MeshStandardMaterial({
        color: 0x3a3d30,
        roughness: 0.7,
        metalness: 0.3,
      });
      const lampMat = new THREE.MeshStandardMaterial({
        color: 0xffc98c,
        emissive: 0xffb15c,
        emissiveIntensity: 2.3,
      });
      const sandGeo = new THREE.SphereGeometry(0.46, 7, 5);
      const sandMat = new THREE.MeshStandardMaterial({
        color: 0x8e8461,
        roughness: 0.95,
        flatShading: true,
      });
      this._track(postGeo, postMat);
      this._track(null, lampMat);
      this._track(sandGeo, sandMat);
      const spots = [
        [-px, -pz + 3], [-px, pz - 3], [px, -pz + 3], [px, pz - 3],
        [-this.width * 0.3, -pz], [this.width * 0.3, -pz],
      ];
      spots.forEach(([x, z], i) => {
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.set(x, 1.35, z);
        post.castShadow = true;
        g.add(post);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), lampMat.clone());
        lamp.position.set(x, 2.82, z);
        g.add(lamp);
        this.pulseItems.push({ mesh: lamp, base: 2.3, speed: 1.7 + i * 0.2, phase: i });
        for (let k = 0; k < 3; k++) {
          const sand = new THREE.Mesh(sandGeo, sandMat);
          sand.scale.set(1.1, 0.6, 0.8);
          sand.position.set(x + (i % 2 ? -1 : 1) * (0.65 + k * 0.55), 0.28, z + (k % 2 ? 0.5 : -0.4));
          sand.castShadow = true;
          g.add(sand);
        }
      });
    } else if (deco === 'fortress') {
      const stoneMat = new THREE.MeshStandardMaterial({
        color: 0x2a2f55,
        roughness: 0.85,
        flatShading: true,
      });
      const runeMat = new THREE.MeshStandardMaterial({
        color: 0xa9b8ff,
        emissive: 0x8fa8ff,
        emissiveIntensity: 1.9,
        roughness: 0.35,
      });
      this._track(null, stoneMat);
      this._track(null, runeMat);
      const obeliskGeo = new THREE.CylinderGeometry(0.32, 0.55, 2.9, 4);
      const tipGeo = new THREE.ConeGeometry(0.34, 0.62, 4);
      const runeGeo = new THREE.BoxGeometry(0.2, 0.7, 0.06);
      this._track(obeliskGeo);
      this._track(tipGeo);
      this._track(runeGeo);
      const spots = [
        [-px, -pz + 2.8], [-px, pz - 2.8], [px, -pz + 2.8], [px, pz - 2.8],
        [-this.width * 0.24, -pz], [this.width * 0.24, pz],
      ];
      spots.forEach(([x, z], i) => {
        const ob = new THREE.Mesh(obeliskGeo, stoneMat);
        ob.position.set(x, 1.45, z);
        ob.castShadow = true;
        g.add(ob);
        const tip = new THREE.Mesh(tipGeo, runeMat);
        tip.position.set(x, 3.2, z);
        g.add(tip);
        const rune = new THREE.Mesh(runeGeo, runeMat);
        rune.position.set(x, 1.55, z + 0.48);
        g.add(rune);
        this.pulseItems.push({ mesh: tip, base: 1.9, speed: 2 + i * 0.3, phase: i * 0.7 });
      });
    } else {
      // facility: trainee pylons and strip lighting
      const pylonGeo = new THREE.CylinderGeometry(0.24, 0.34, 1.5, 6);
      const pylonMat = new THREE.MeshStandardMaterial({
        color: 0x2b4356,
        roughness: 0.55,
        metalness: 0.3,
      });
      const lightMat = new THREE.MeshStandardMaterial({
        color: 0x53f2df,
        emissive: 0x37e0c8,
        emissiveIntensity: 2.0,
      });
      this._track(pylonGeo, pylonMat);
      this._track(null, lightMat);
      const bandGeo = new THREE.TorusGeometry(0.3, 0.045, 5, 12);
      this._track(bandGeo);
      const spots = [
        [-px, -pz + 3], [-px, pz - 3], [px, -pz + 3], [px, pz - 3],
        [-this.width * 0.28, -pz], [this.width * 0.28, -pz],
      ];
      spots.forEach(([x, z], i) => {
        const p = new THREE.Mesh(pylonGeo, pylonMat);
        p.position.set(x, 0.75, z);
        p.castShadow = true;
        g.add(p);
        const band = new THREE.Mesh(bandGeo, lightMat);
        band.rotation.x = Math.PI / 2;
        band.position.set(x, 1.38, z);
        g.add(band);
        const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), lightMat.clone());
        cap.position.set(x, 1.66, z);
        g.add(cap);
        this.pulseItems.push({ mesh: cap, base: 2.0, speed: 1.8 + i * 0.3, phase: i });
      });
    }

    // A soft colored glow near the extraction area so it reads from afar.
    const glowGeo = new THREE.CircleGeometry(2.4, 26);
    const glowMat = new THREE.MeshBasicMaterial({
      color: t.trim,
      transparent: true,
      opacity: 0.07,
      depthWrite: false,
    });
    this._track(glowGeo, glowMat);
    const glow = new THREE.Mesh(glowGeo, glowMat);
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(this.exit.x, 0.02, this.exit.z);
    this.group.add(glow);
  }

  _buildLights() {
    const t = this.theme;
    const hemi = new THREE.HemisphereLight(t.ambient, 0x060810, t.ambientIntensity);
    this.group.add(hemi);
    const sun = new THREE.DirectionalLight(t.sun, t.sunIntensity);
    const [sx, sy, sz] = t.sunPos;
    sun.position.set(clamp(sx, -this.width * 0.45, this.width * 0.45), sy, clamp(sz, -this.depth * 0.45, this.depth * 0.45));
    sun.target.position.set(0, 0, 0);
    sun.castShadow = true;
    const span = Math.max(this.width, this.depth) * 0.62;
    sun.shadow.camera.left = -span;
    sun.shadow.camera.right = span;
    sun.shadow.camera.top = span;
    sun.shadow.camera.bottom = -span;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 80;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.035;
    this.group.add(sun);
    this.group.add(sun.target);

    // Two soft theme-colored accent lights for atmosphere (no shadows).
    const rgb = new THREE.Color(t.trim);
    for (const [lx, lz, mult] of [
      [-this.width * 0.28, -this.depth * 0.26, 16],
      [this.width * 0.28, this.depth * 0.22, 14],
    ]) {
      const pl = new THREE.PointLight(rgb, mult, 26, 2);
      pl.position.set(lx, 6.2, lz);
      this.group.add(pl);
    }
    this.sun = sun;
    this.hemi = hemi;
  }

  setExitState(unlocked, remaining = 0, lockedLabel = null) {
    const t = this.theme;
    this.exitUnlocked = !!unlocked;
    const color = unlocked ? t.exitOpen : t.exitLocked;
    this.exitRingMat.color.setHex(color);
    this.exitRingMat.emissive.setHex(color);
    this.exitRingMat.emissiveIntensity = unlocked ? 1.8 : 1.0;
    this.exitBeamMat.color.setHex(color);
    this.exitBeamMat.opacity = unlocked ? 0.2 : 0.07;
    const lockedText = lockedLabel || `ELIMINATE ${remaining} MORE`;
    this.exitLabel.userData.redraw(
      unlocked ? 'EXTRACTION OPEN' : lockedText,
      unlocked ? css(t.exitOpen) : css(t.exitLocked),
    );
  }

  update(dt, now) {
    for (const p of this.pickups) {
      if (p.collected) continue;
      p.spin.rotation.y += dt * (p.kind === 'coin' ? 2.3 : p.kind === 'intel' ? 2.05 : 1.7);
      p.spin.position.y = 0.78 + Math.sin(now * 2.4 + p.phase) * 0.12;
      const s = 1 + Math.sin(now * 2.8 + p.phase) * 0.06;
      p.halo.scale.set(s, s, s);
    }
    for (const h of this.hides) {
      h.ring.rotation.z += dt * 0.55;
      h.pool.material.opacity = 0.62 + Math.sin(now * 1.8 + h.index) * 0.08;
      h.wisps.forEach((w, k) => {
        const a = now * 0.7 + (k / h.wisps.length) * Math.PI * 2 + h.index;
        const r = 0.66 + Math.sin(now * 1.3 + k * 1.7 + h.index) * 0.12;
        w.position.set(Math.cos(a) * r, 0.35 + Math.sin(now * 2.1 + k + h.index) * 0.16, Math.sin(a) * r);
        w.rotation.y += dt * 1.4;
      });
    }
    if (this.exitRing) {
      const pulse = this.exitUnlocked ? 1.6 + Math.sin(now * 4.2) * 0.5 : 1.0 + Math.sin(now * 2.2) * 0.2;
      this.exitRingMat.emissiveIntensity = pulse;
      this.exitRing.scale.setScalar(1 + Math.sin(now * (this.exitUnlocked ? 4 : 2)) * 0.035);
      if (this.exitUnlocked) this.exitRing.rotation.z += dt * 0.9;
    }
    for (const item of this.pulseItems) {
      if (item.mesh.material) {
        item.mesh.material.emissiveIntensity =
          item.base + Math.sin(now * item.speed + item.phase) * 0.55;
      }
      if (item.mesh.geometry && item.mesh.geometry.type === 'OctahedronGeometry') {
        item.mesh.rotation.y += dt * 0.9;
      }
    }
  }

  resolveCircle(pos, radius) {
    return resolveCircleAgainst(pos, radius, this.colliders);
  }

  losBlocked(x1, z1, x2, z2) {
    return losBlockedAgainst(x1, z1, x2, z2, this.colliders);
  }

  raycast2D(ox, oz, dx, dz, maxDist) {
    return raycastAgainst(ox, oz, dx, dz, maxDist, this.colliders);
  }

  hideAt(x, z) {
    for (const h of this.hides) {
      const dx = x - h.x;
      const dz = z - h.z;
      if (dx * dx + dz * dz <= HIDE_RING_RADIUS * HIDE_RING_RADIUS) return h;
    }
    return null;
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((obj) => {
      if (obj.isMesh || obj.isLine || obj.isSprite) {
        if (obj.geometry && !this.geometries.includes(obj.geometry)) obj.geometry.dispose?.();
        const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
        for (const m of mats) {
          if (!this.materials.includes(m)) m.dispose?.();
          if (m.map && !this.textures.includes(m.map)) m.map.dispose?.();
        }
      }
    });
    for (const mat of this.materials) {
      if (mat.map) mat.map.dispose?.();
      mat.dispose?.();
    }
    for (const tex of this.textures) tex.dispose?.();
    for (const geo of this.geometries) geo.dispose?.();
    if (this.scene.background && this.scene.background.isColor) this.scene.background = null;
    this.scene.fog = null;
  }
}
