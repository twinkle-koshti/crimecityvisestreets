// Open-world coastal city built around the mission compound: streets, beach,
// marina pier, shops, hotels, industrial docks, palm-lined promenades, neon
// signs, sky-launch pads and day/night/sunset lighting moods.
// Everything is original procedural Three.js geometry + canvas textures.

import * as THREE from 'three';

const NEON = {
  pink: 0xff5fc8,
  cyan: 0x4cecff,
  yellow: 0xffd36b,
  coral: 0xff7a5c,
  purple: 0xb388ff,
  mint: 0x5ff0c8,
  red: 0xff4d6a,
};

function cssColor(c) {
  return `#${c.toString(16).padStart(6, '0')}`;
}

function canvasTexture(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function hash01(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// ------------------------------------------------------------- texture makers

const neonFont = '"Trebuchet MS", "Segoe UI", sans-serif';

function makeSignTexture(text, color = '#ff5fc8', opts = {}) {
  const { bg = 'rgba(10,8,28,0.9)', width = 512, height = 140, sub = '', italic = true } = opts;
  const hex = typeof color === 'number' ? cssColor(color) : color;
  return canvasTexture(width, height, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    // dark neon board
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(6, 6, w - 12, h - 12, 26);
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = hex;
    ctx.shadowColor = hex;
    ctx.shadowBlur = 18;
    ctx.stroke();
    ctx.shadowBlur = 26;
    ctx.fillStyle = hex;
    const fontSize = sub ? Math.round(h * 0.44) : Math.round(h * 0.5);
    ctx.font = `${italic ? 'italic ' : ''}800 ${fontSize}px ${neonFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, sub ? h * 0.42 : h / 2 + 3, w - 48);
    if (sub) {
      ctx.shadowBlur = 8;
      ctx.font = `700 ${Math.round(h * 0.18)}px ${neonFont}`;
      ctx.fillStyle = '#fff7e6';
      ctx.fillText(sub, w / 2, h * 0.78, w - 64);
    }
    ctx.shadowBlur = 8;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = `${italic ? 'italic ' : ''}800 ${fontSize}px ${neonFont}`;
    ctx.fillText(text, w / 2, sub ? h * 0.42 : h / 2 + 3, w - 48);
  });
}

function getFacadeTexture({ wall, trim, floors = 4, style = 'hotel', lit = 0.55, seed = 1 }, cache) {
  const key = `${wall}|${trim}|${floors}|${style}|${seed % 3}`;
  if (cache.has(key)) return cache.get(key);
  const tex = canvasTexture(256, 256, (ctx, w, h) => {
    const wc = typeof wall === 'number' ? cssColor(wall) : wall;
    const tc = typeof trim === 'number' ? cssColor(trim) : trim;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, wc);
    grad.addColorStop(1, '#b88a86');
    ctx.fillStyle = wc;
    ctx.fillRect(0, 0, w, h);
    // soft vertical light
    ctx.fillStyle = grad;
    ctx.globalAlpha = 0.25;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    if (style === 'warehouse') {
      // corrugated metal siding
      ctx.strokeStyle = 'rgba(0,0,0,0.18)';
      ctx.lineWidth = 2;
      for (let x = 0; x < w; x += 16) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      // high windows
      ctx.fillStyle = 'rgba(24,36,54,0.85)';
      ctx.fillRect(28, 34, w - 56, 40);
      ctx.fillStyle = 'rgba(255,214,130,0.75)';
      for (let i = 0; i < 4; i++) ctx.fillRect(38 + i * 50, 40, 34, 28);
      ctx.fillStyle = tc;
      ctx.fillRect(0, 0, w, 18);
      ctx.fillRect(0, h - 14, w, 14);
      return;
    }
    // cornice + trim bands
    ctx.fillStyle = tc;
    ctx.fillRect(0, 0, w, 16);
    ctx.fillRect(0, 14, w, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(0, 19, w, 3);
    // windows grid
    const rows = Math.max(1, floors);
    const cols = 5;
    const topPad = 34;
    const bottomPad = 58;
    const cellH = (h - topPad - bottomPad) / rows;
    const cellW = w / cols;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const litWin = hash01(seed * 7 + r * 13 + c * 5) < lit;
        const wx = c * cellW + cellW * 0.22;
        const wy = topPad + r * cellH + cellH * 0.18;
        const ww = cellW * 0.56;
        const wh = Math.max(10, cellH * 0.6);
        // frame
        ctx.fillStyle = tc;
        ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
        ctx.fillStyle = litWin ? '#ffdd8a' : '#1f3854';
        if (litWin) {
          ctx.shadowColor = '#ffd36b';
          ctx.shadowBlur = 12;
        }
        ctx.fillRect(wx, wy, ww, wh);
        ctx.shadowBlur = 0;
        // mullions
        ctx.fillStyle = 'rgba(20,30,48,0.55)';
        ctx.fillRect(wx + ww / 2 - 1.5, wy, 3, wh);
        ctx.fillRect(wx, wy + wh / 2 - 1.5, ww, 3);
        // balcony line for some styles
        if ((style === 'hotel' || style === 'apartment') && r < rows - 1) {
          ctx.fillStyle = 'rgba(255,255,255,0.35)';
          ctx.fillRect(wx - 6, wy + wh + 4, ww + 12, 4);
          ctx.fillStyle = tc;
          ctx.fillRect(wx - 8, wy + wh + 8, ww + 16, 3);
        }
      }
    }
    // ground floor storefront
    ctx.fillStyle = 'rgba(22,16,40,0.85)';
    ctx.fillRect(12, h - bottomPad + 10, w - 24, bottomPad - 14);
    ctx.fillStyle = 'rgba(120,235,255,0.35)';
    ctx.fillRect(20, h - bottomPad + 16, w - 40, bottomPad - 30);
    // awning
    ctx.fillStyle = tc;
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = i % 2 === 0 ? tc : '#fff5e6';
      ctx.fillRect(((w - 40) / 10) * i + 20, h - bottomPad + 12, (w - 40) / 10, 10);
    }
    // door
    ctx.fillStyle = '#1a1226';
    ctx.fillRect(w / 2 - 18, h - 34, 36, 34);
    ctx.fillStyle = 'rgba(255,220,140,0.5)';
    ctx.fillRect(w / 2 - 10, h - 30, 20, 22);
    // side pilasters
    ctx.fillStyle = tc;
    ctx.fillRect(0, 0, 9, h);
    ctx.fillRect(w - 9, 0, 9, h);
  });
  cache.set(key, tex);
  return tex;
}

function makeRoadTexture(lineColor = '#ffd36b', accent = '#ff5fc8') {
  return canvasTexture(128, 512, (ctx, w, h) => {
    ctx.fillStyle = '#282b3d';
    ctx.fillRect(0, 0, w, h);
    // asphalt speckle
    for (let i = 0; i < 500; i++) {
      const x = (i * 73) % w;
      const y = (i * 137) % h;
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(x, y, 2, 2);
    }
    // side edge lines
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillRect(8, 0, 4, h);
    ctx.fillRect(w - 12, 0, 4, h);
    // glowing neon sidewalk edge
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.8;
    ctx.fillRect(0, 0, 4, h);
    ctx.fillRect(w - 4, 0, 4, h);
    ctx.globalAlpha = 1;
    // dashed center line
    ctx.fillStyle = lineColor;
    for (let y = 0; y < h; y += 96) {
      ctx.fillRect(w / 2 - 4, y + 14, 8, 48);
    }
  });
}

function makeWindowsEmissiveTexture(seed = 1) {
  return canvasTexture(128, 256, (ctx, w, h) => {
    ctx.fillStyle = '#0b0d20';
    ctx.fillRect(0, 0, w, h);
    for (let r = 0; r < 12; r++) {
      for (let c = 0; c < 5; c++) {
        const lit = hash01(seed * 11 + r * 7 + c * 3) < 0.48;
        ctx.fillStyle = lit ? (hash01(r + c) > 0.5 ? '#ffd36b' : '#7fe9ff') : '#121a30';
        ctx.shadowColor = ctx.fillStyle;
        ctx.shadowBlur = lit ? 8 : 0;
        ctx.fillRect(12 + c * 22, 10 + r * 20, 12, 11);
      }
    }
  });
}

function makeBillboardTexture(text, color, sub = '') {
  return makeSignTexture(text, color, {
    width: 512, height: 256, sub: sub || 'CRIME CITY',
    bg: 'rgba(14,9,34,0.92)',
  });
}

// ------------------------------------------------------------- showcase

export function createShowcaseBackdrop(glow = 0x4cfff0) {
  const group = new THREE.Group();
  group.name = 'showcase-backdrop';
  const disposables = [];
  const track = (...items) => {
    for (const it of items) if (it) disposables.push(it);
    return items[0];
  };
  const texTrack = (tex) => {
    disposables.push(tex);
    return tex;
  };

  // Sunset sky gradient canvas
  const skyTex = texTrack(canvasTexture(512, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#1a0b45');
    g.addColorStop(0.28, '#5a1d73');
    g.addColorStop(0.52, '#d53d79');
    g.addColorStop(0.72, '#ff7a59');
    g.addColorStop(0.88, '#ffc46b');
    g.addColorStop(1, '#ffe7a3');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // stars in upper sky
    for (let i = 0; i < 70; i++) {
      const x = (i * 89) % w;
      const y = (i * 47) % (h * 0.35);
      ctx.fillStyle = `rgba(255,255,255,${0.3 + (i % 4) * 0.15})`;
      ctx.fillRect(x, y, 1.6, 1.6);
    }
    // stylised cloud bands
    for (let i = 0; i < 7; i++) {
      const y = h * (0.34 + i * 0.065);
      ctx.fillStyle = i % 2 ? 'rgba(255,170,140,0.22)' : 'rgba(255,220,170,0.18)';
      ctx.beginPath();
      ctx.ellipse(w * (0.2 + (i * 0.17) % 0.7), y, w * 0.34, 11 + i * 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }));
  const skyGeo = track(new THREE.PlaneGeometry(110, 60));
  const skyMat = track(new THREE.MeshBasicMaterial({ map: skyTex, depthWrite: false }));
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.position.set(0, 16, -34);
  group.add(sky);

  // Sun disc + glow
  const sunTex = texTrack(canvasTexture(256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 6, w / 2, h / 2, w / 2);
    g.addColorStop(0, '#fff7c8');
    g.addColorStop(0.42, '#ffd36b');
    g.addColorStop(0.62, '#ff8a5c');
    g.addColorStop(0.8, 'rgba(255,110,120,0.35)');
    g.addColorStop(1, 'rgba(255,90,130,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }));
  const sunGeo = track(new THREE.PlaneGeometry(22, 22));
  const sunMat = track(new THREE.MeshBasicMaterial({ map: sunTex, transparent: true, depthWrite: false }));
  const sun = new THREE.Mesh(sunGeo, sunMat);
  sun.position.set(3.8, 8.4, -30);
  group.add(sun);

  // Ocean plane behind promenade
  const oceanTex = texTrack(canvasTexture(256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#2a5fa8');
    g.addColorStop(0.45, '#3a7fc4');
    g.addColorStop(1, '#7a3f95');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // sun reflection column
    const r = ctx.createLinearGradient(0, 0, 0, h);
    r.addColorStop(0, 'rgba(255,200,120,0.75)');
    r.addColorStop(1, 'rgba(255,140,160,0.08)');
    ctx.fillStyle = r;
    ctx.fillRect(w * 0.58, 0, w * 0.1, h);
    // ripples
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = `rgba(255,235,225,${0.08 + (i % 3) * 0.06})`;
      ctx.fillRect((i * 53) % w, (i * 37) % h, 30 + (i % 4) * 14, 2);
    }
  }));
  const oceanGeo = track(new THREE.PlaneGeometry(130, 46));
  const oceanMat = track(new THREE.MeshBasicMaterial({ map: oceanTex }));
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.set(0, 0.02, -28);
  group.add(ocean);

  // Distant skyline silhouettes
  const skylineMat = track(new THREE.MeshBasicMaterial({ color: 0x2a1548 }));
  const skylineMat2 = track(new THREE.MeshBasicMaterial({ color: 0x3a1c5e }));
  const skylineGeo = track(new THREE.BoxGeometry(1, 1, 1));
  const towers = [
    [-17, 6.5, 4, 9, -30, 0], [-12.5, 4.5, 3, 9, -31, 1], [12.5, 5.5, 3.5, 9, -29.5, 0],
    [17, 8, 4.5, 9, -31, 1], [-22, 9.5, 4, 8, -33, 0], [22, 7, 4, 8, -33, 0],
    [-7, 3.4, 2.4, 8, -33, 1], [8, 4, 2.6, 8, -33, 1],
  ];
  towers.forEach(([x, h, w, d, z, alt], idx) => {
    const m = new THREE.Mesh(skylineGeo, alt ? skylineMat2 : skylineMat);
    m.position.set(x, h / 2, z);
    m.scale.set(w, h, d);
    group.add(m);
    // tiny neon window rows
    const winMat = track(new THREE.MeshBasicMaterial({ color: idx % 2 ? 0xffd36b : 0x7fe9ff, transparent: true, opacity: 0.75 }));
    const winGeo = track(new THREE.PlaneGeometry(w * 0.7, 0.16));
    for (let k = 0; k < 4; k++) {
      const wm = new THREE.Mesh(winGeo, winMat);
      wm.position.set(x, 1.2 + k * 1.15, z + d / 2 + 0.02);
      group.add(wm);
    }
  });

  // Promenade road strip behind the stage
  const roadTex = texTrack(makeRoadTexture('#ffe08a', '#ff5fc8'));
  roadTex.wrapS = roadTex.wrapT = THREE.RepeatWrapping;
  roadTex.repeat.set(1, 6);
  const roadGeo = track(new THREE.PlaneGeometry(5.5, 46));
  const roadMat = track(new THREE.MeshBasicMaterial({ map: roadTex }));
  const road = new THREE.Mesh(roadGeo, roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.05, -10);
  group.add(road);

  // Neon palm trees flanking the stage
  const trunkMat = track(new THREE.MeshStandardMaterial({ color: 0x2b1b3a, roughness: 0.8 }));
  const leafMats = [
    track(new THREE.MeshStandardMaterial({ color: 0x1c8f78, roughness: 0.6, emissive: 0x0b3a36, emissiveIntensity: 0.6 })),
    track(new THREE.MeshStandardMaterial({ color: 0x26b08f, roughness: 0.55, emissive: 0x0c4a40, emissiveIntensity: 0.55 })),
  ];
  const trunkGeo = track(new THREE.CylinderGeometry(0.12, 0.22, 1, 7));
  const frondGeo = track(new THREE.SphereGeometry(1, 10, 6));
  const palmAt = (x, z, h, lean, seed) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    for (let i = 0; i < 6; i++) {
      const seg = new THREE.Mesh(trunkGeo, trunkMat);
      seg.position.set(lean * (i / 6) ** 1.6 * 1.4, h * (i + 0.5) / 6, 0);
      seg.scale.set(1 - i * 0.08, h / 6 + 0.05, 1 - i * 0.08);
      seg.rotation.z = -lean * 0.12;
      g.add(seg);
    }
    const crown = new THREE.Group();
    crown.position.set(lean * 1.4, h, 0);
    g.add(crown);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + seed;
      const frond = new THREE.Mesh(frondGeo, leafMats[k % 2]);
      const len = 1.5 + (k % 3) * 0.22;
      frond.position.set(Math.cos(a) * len * 0.55, 0.15 - (k % 2) * 0.18, Math.sin(a) * len * 0.55);
      frond.scale.set(len, 0.07, 0.38);
      frond.rotation.y = -a;
      frond.rotation.z = 0.32 - (k % 2) * 0.15;
      crown.add(frond);
    }
    group.add(g);
    return g;
  };
  palmAt(-4.6, -7.2, 5.6, -1, 0.4);
  palmAt(-6.2, -11, 4.8, -0.7, 1.2);
  palmAt(4.9, -7.6, 6.2, 1, 2.1);
  palmAt(6.6, -12, 5.0, 0.7, 0.9);

  // Neon arch sign behind the character
  const signTex = texTrack(makeSignTexture('CRIME CITY', '#ff5fc8', { sub: 'VICE STREETS', width: 640, height: 220 }));
  const signGeo = track(new THREE.PlaneGeometry(5.4, 1.85));
  const signMat = track(new THREE.MeshBasicMaterial({ map: signTex, transparent: true }));
  const sign = new THREE.Mesh(signGeo, signMat);
  sign.position.set(0, 4.1, -10.5);
  group.add(sign);
  const postMat = track(new THREE.MeshStandardMaterial({ color: 0x1c1730, roughness: 0.5, metalness: 0.4 }));
  for (const px of [-1.4, 1.4]) {
    const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 3.3, 0.12)), postMat);
    post.position.set(px, 1.65, -10.6);
    group.add(post);
  }
  // neon glow strips on the road
  const stripMat = track(new THREE.MeshBasicMaterial({ color: 0xff5fc8 }));
  for (const z of [-5.4, -6.1]) {
    const strip = new THREE.Mesh(track(new THREE.BoxGeometry(11, 0.05, 0.08)), stripMat);
    strip.position.set(0, 0.08, z);
    group.add(strip);
  }

  // Stage: pool-deck dais with sunset ring
  const stageBaseGeo = track(new THREE.CylinderGeometry(2.35, 2.65, 0.42, 48));
  const stageBaseMat = track(new THREE.MeshStandardMaterial({ color: 0xffb38c, roughness: 0.6 }));
  const stageBase = new THREE.Mesh(stageBaseGeo, stageBaseMat);
  stageBase.position.y = 0.21;
  stageBase.receiveShadow = true;
  group.add(stageBase);
  const stageTopGeo = track(new THREE.CylinderGeometry(2.2, 2.2, 0.1, 48));
  const stageTopMat = track(new THREE.MeshStandardMaterial({ color: 0x191c38, roughness: 0.35, metalness: 0.3, emissive: 0x241033, emissiveIntensity: 0.5 }));
  const stageTop = new THREE.Mesh(stageTopGeo, stageTopMat);
  stageTop.position.y = 0.47;
  stageTop.receiveShadow = true;
  group.add(stageTop);
  const ringMat = track(new THREE.MeshBasicMaterial({ color: 0xff5fc8 }));
  const ring = new THREE.Mesh(track(new THREE.TorusGeometry(2.28, 0.045, 8, 64)), ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.46;
  group.add(ring);
  const ring2Mat = track(new THREE.MeshBasicMaterial({ color: glow }));
  const ring2 = new THREE.Mesh(track(new THREE.TorusGeometry(1.6, 0.025, 8, 56)), ring2Mat);
  ring2.rotation.x = Math.PI / 2;
  ring2.position.y = 0.56;
  group.add(ring2);
  // water pool ring around base
  const poolMat = track(new THREE.MeshBasicMaterial({ color: 0x27b8d8, transparent: true, opacity: 0.85 }));
  const pool = new THREE.Mesh(track(new THREE.TorusGeometry(3.2, 0.16, 8, 56)), poolMat);
  pool.rotation.x = Math.PI / 2;
  pool.position.y = 0.1;
  group.add(pool);

  // Warm key + cool rim lights for the character
  const key = new THREE.DirectionalLight(0xffd7b0, 2.0);
  key.position.set(4.5, 7.5, 6.5);
  group.add(key);
  const rim = new THREE.PointLight(0xff5fc8, 36, 26, 2);
  rim.position.set(-2.4, 2.7, -1.9);
  group.add(rim);
  const fill = new THREE.PointLight(glow, 18, 20, 2);
  fill.position.set(3.0, 1.7, 3.2);
  group.add(fill);
  const hemi = new THREE.HemisphereLight(0xffc4d8, 0x2a1240, 0.85);
  group.add(hemi);

  return {
    group,
    disposables,
    ring,
    ring2,
    ringMat,
    ring2Mat,
    signMat,
    poolMat,
    sun,
    rim,
    fill,
    key,
    hemi,
    update(dt, now) {
      ring.rotation.z += dt * 0.12;
      ring2.rotation.z -= dt * 0.2;
      rim.intensity = 32 + Math.sin(now * 2.2) * 6;
      fill.position.x = Math.cos(now * 0.45) * 3.0;
      fill.position.z = Math.sin(now * 0.45) * 3.0;
      const pulse = 1 + Math.sin(now * 1.6) * 0.035;
      sun.scale.setScalar(pulse);
      const flick = 0.88 + Math.sin(now * 13.7) * 0.05 + Math.sin(now * 5.3) * 0.06;
      signMat.color.setRGB(flick, flick, flick);
      poolMat.opacity = 0.75 + Math.sin(now * 2.1) * 0.12;
    },
  };
}

// ------------------------------------------------------------- city

export class City {
  constructor(scene, arena, opts = {}) {
    this.scene = scene;
    this.arena = arena;
    this.themeId = opts.themeId || 'downtown';
    this.tier = opts.tier || 1;
    this.ax = arena.width / 2;
    this.az = arena.depth / 2;
    this.BX = this.ax + 42;
    this.BZn = this.az + 44;
    this.waterZ = this.az + 36;
    this.promenadeZ = this.az + 21;
    this.pierX = this.ax + 10;
    this.group = new THREE.Group();
    this.group.name = 'city';
    scene.add(this.group);
    this.geometries = [];
    this.materials = [];
    this.textures = [];
    this._facadeCache = new Map();
    this.colliderSet = new Set();
    this.palms = [];
    this.signs = [];
    this.foams = [];
    this.pads = [];
    this.vehicleSpots = [];
    this.launchPads = [];
    this.nodes = [];
    this.roadClips = [];
    this.safeHouse = {
      x: -(this.ax + 14.2),
      z: -(this.az + 18.4),
      radius: 2.1,
      name: 'Solara Safe House',
    };
    this.garage = {
      x: -(this.ax + 21),
      z: -(this.az + 9.6),
      radius: 2.5,
      name: 'Sunset Garage',
    };
    this.landmarks = [
      { kind: 'safe', x: this.safeHouse.x, z: this.safeHouse.z, name: this.safeHouse.name, radius: this.safeHouse.radius },
      { kind: 'garage', x: this.garage.x, z: this.garage.z, name: this.garage.name, radius: this.garage.radius },
    ];

    this.gates = {};
    for (const g of arena.gates || []) if (!this.gates[g.side]) this.gates[g.side] = g;

    this._buildGround();
    this._buildRoads();
    this._buildParkingLots();
    this._buildBeachAndHarbour();
    this._buildBuildings();
    this._buildPalms();
    this._buildLaunchPads();
    this._buildBoundary();
    this._buildLights();
    this._applyMood();
  }

  _trackGeo(geo) {
    this.geometries.push(geo);
    return geo;
  }

  _trackMat(mat) {
    this.materials.push(mat);
    return mat;
  }

  _trackTex(tex) {
    this.textures.push(tex);
    return tex;
  }

  _addCollider(minX, maxX, minZ, maxZ, type = 'building') {
    const col = { minX, maxX, minZ, maxZ, type };
    this.arena.colliders.push(col);
    this.colliderSet.add(col);
    return col;
  }

  _box(w, h, d, mat, x, y, z, ry = 0, castShadow = true) {
    const geo = new THREE.BoxGeometry(w, h, d);
    this._trackGeo(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.castShadow = castShadow;
    m.receiveShadow = true;
    this.group.add(m);
    return m;
  }

  // ------------------------------------------------------------- ground

  _buildGround() {
    const baseGeo = new THREE.PlaneGeometry(this.BX * 2 + 160, this.BZn * 2 + 200);
    const baseMat = new THREE.MeshStandardMaterial({ color: 0xd2b392, roughness: 0.95, metalness: 0 });
    this._trackGeo(baseGeo);
    this._trackMat(baseMat);
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.rotation.x = -Math.PI / 2;
    base.position.y = -0.04;
    base.receiveShadow = true;
    this.group.add(base);
  }

  _roadPlane(length, width, x, z, angle, texColor = '#ffd36b', accent = '#ff5fc8', y = 0.016) {
    const tex = this._trackTex(makeRoadTexture(texColor, accent));
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, Math.max(1, Math.round(length / 9)));
    const geo = this._trackGeo(new THREE.PlaneGeometry(width, length));
    const mat = this._trackMat(new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.82,
      metalness: 0.08,
      emissive: new THREE.Color(accent),
      emissiveIntensity: 0.06,
    }));
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = -angle;
    m.position.set(x, y, z);
    m.receiveShadow = true;
    this.group.add(m);
    return m;
  }

  _roadH(x1, x2, z, width) {
    const len = Math.abs(x2 - x1);
    return this._roadPlane(len, width, (x1 + x2) / 2, z, Math.PI / 2);
  }

  _roadV(z1, z2, x, width) {
    const len = Math.abs(z2 - z1);
    return this._roadPlane(len, width, x, (z1 + z2) / 2, 0);
  }

  _buildRoads() {
    const ax = this.ax;
    const az = this.az;
    const w = 6.2;
    // inner ring road around the mission compound
    this._roadH(-(ax + 10.2), ax + 10.2, -(az + 7), w);
    this._roadH(-(ax + 10.2), ax + 10.2, az + 7, w);
    this._roadV(-(az + 10.2), az + 10.2, -(ax + 7), w);
    this._roadV(-(az + 10.2), az + 10.2, ax + 7, w);
    // outer boulevard ring
    this._roadH(-(ax + 38), ax + 38, -(az + 39), w);
    this._roadV(-(az + 39), this.promenadeZ, -(ax + 37), w);
    this._roadV(-(az + 39), this.promenadeZ, ax + 37, w);
    // southern beach promenade
    this._roadH(-(ax + 44), ax + 48, this.promenadeZ, w);
    // gate connectors + avenues
    const gn = this.gates.north || { x: 0 };
    const gs = this.gates.south || { x: 0 };
    const gw = this.gates.west || { z: 0 };
    const ge = this.gates.east || { z: 0 };
    // north connector / avenue
    this._roadV(-(az + 7), -az, gn.x || 0, 4.6);
    this._roadV(-(az + 39), -(az + 10), gn.x || 0, 5.2);
    // south connector / avenue to promenade
    this._roadV(az, az + 7, gs.x || 0, 4.6);
    this._roadV(az + 10, this.promenadeZ, gs.x || 0, 5.2);
    // west connector / avenue
    this._roadH(-(ax + 7), -ax, gw.z || 0, 4.6);
    this._roadH(-(ax + 37), -(ax + 10), gw.z || 0, 5.2);
    // east connector / avenue
    this._roadH(ax, ax + 7, ge.z || 0, 4.6);
    this._roadH(ax + 10, ax + 37, ge.z || 0, 5.2);
  }

  _buildParkingLots() {
    const ax = this.ax;
    const az = this.az;
    const lotMatTex = this._trackTex(canvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#2b2d3f';
      ctx.fillRect(0, 0, w, h);
      // parking bays
      ctx.strokeStyle = 'rgba(255,225,150,0.85)';
      ctx.lineWidth = 5;
      for (let i = 0; i <= 4; i++) {
        ctx.beginPath();
        ctx.moveTo((i / 4) * w, 26);
        ctx.lineTo((i / 4) * w, h - 26);
        ctx.stroke();
      }
      ctx.strokeRect(6, 26, w - 12, h - 52);
      ctx.fillStyle = 'rgba(255,95,200,0.8)';
      ctx.fillRect(0, 8, w, 5);
      ctx.fillRect(0, h - 13, w, 5);
    }));
    const addLot = (cx, cz, w, d, spots) => {
      const geo = this._trackGeo(new THREE.PlaneGeometry(w, d));
      const mat = this._trackMat(new THREE.MeshStandardMaterial({ map: lotMatTex, roughness: 0.85 }));
      const lot = new THREE.Mesh(geo, mat);
      lot.rotation.x = -Math.PI / 2;
      lot.position.set(cx, 0.03, cz);
      lot.receiveShadow = true;
      this.group.add(lot);
      // sign post
      const signTex = this._trackTex(makeSignTexture('SUNSET PARKING', '#4cecff', { width: 400, height: 110 }));
      const signMat = this._trackMat(new THREE.MeshBasicMaterial({ map: signTex, transparent: true, side: THREE.DoubleSide }));
      const sign = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(4.4, 1.2)), signMat);
      sign.position.set(cx, 3.0, cz + d / 2 + 0.4);
      this.group.add(sign);
      const postMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x232842, roughness: 0.5, metalness: 0.4 }));
      for (const s of [-1, 1]) {
        const post = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.07, 0.07, 3.0, 8)), postMat);
        post.position.set(cx + s * 1.8, 1.5, cz + d / 2 + 0.4);
        this.group.add(post);
      }
      for (const [sx, sz, heading] of spots) {
        this.vehicleSpots.push({ x: cx + sx, z: cz + sz, heading });
      }
    };
    // lot in front of the Solara Hotel (north-west plaza)
    addLot(-(ax + 21), -(az + 13.1), 11.6, 5.2, [
      [-3.9, 0, 0], [-1.3, 0, 0], [1.3, 0, 0],
    ]);
    // beachfront lot
    addLot(ax + 23.5, az + 29.6, 10.5, 4.8, [
      [-3.2, 0, 0], [-0.6, 0, 0], [2.0, 0, 0],
    ]);
    // extra street-side spots
    this.vehicleSpots.push(
      { x: -(ax + 12), z: -(az + 1.2), heading: Math.PI / 2 },
      { x: ax + 12.2, z: az + 20 + 4.6, heading: -Math.PI / 2 },
    );
  }

  _buildBeachAndHarbour() {
    const ax = this.ax;
    const az = this.az;
    const bx = this.BX;
    // sand
    const sandTex = this._trackTex(canvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#f2d7a0';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 260; i++) {
        ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.25)' : 'rgba(180,130,70,0.18)';
        ctx.beginPath();
        ctx.arc((i * 53) % w, (i * 97) % h, 1.2 + (i % 3), 0, Math.PI * 2);
        ctx.fill();
      }
      // wet sand gradient near water
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(255,235,190,0.0)');
      g.addColorStop(0.8, 'rgba(175,120,90,0.22)');
      g.addColorStop(1, 'rgba(120,90,110,0.4)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }));
    sandTex.wrapS = sandTex.wrapT = THREE.RepeatWrapping;
    sandTex.repeat.set(8, 2);
    const sandGeo = this._trackGeo(new THREE.PlaneGeometry(bx * 2 + 20, 12.4));
    const sandMat = this._trackMat(new THREE.MeshStandardMaterial({ map: sandTex, roughness: 0.95 }));
    const sand = new THREE.Mesh(sandGeo, sandMat);
    sand.rotation.x = -Math.PI / 2;
    sand.position.set(0, 0.035, az + 30.1);
    sand.receiveShadow = true;
    this.group.add(sand);

    // ocean
    const oceanTex = this._trackTex(canvasTexture(256, 256, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#48c6e0');
      g.addColorStop(0.35, '#2596c9');
      g.addColorStop(1, '#12548f');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 70; i++) {
        ctx.fillStyle = `rgba(255,255,255,${0.06 + (i % 4) * 0.04})`;
        ctx.fillRect((i * 71) % w, (i * 39) % h, 26 + (i % 5) * 10, 2);
      }
    }));
    oceanTex.wrapS = oceanTex.wrapT = THREE.RepeatWrapping;
    oceanTex.repeat.set(10, 5);
    const oceanGeo = this._trackGeo(new THREE.PlaneGeometry(bx * 2 + 140, 70));
    this.oceanMat = this._trackMat(new THREE.MeshStandardMaterial({
      map: oceanTex,
      color: 0xffffff,
      roughness: 0.25,
      metalness: 0.4,
      transparent: true,
      opacity: 0.94,
      emissive: 0x0c3a6e,
      emissiveIntensity: 0.35,
    }));
    const ocean = new THREE.Mesh(oceanGeo, this.oceanMat);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(0, 0.05, this.waterZ + 35);
    this.group.add(ocean);
    this.oceanTex = oceanTex;

    // foaming shoreline strips
    for (let i = 0; i < 3; i++) {
      const foamGeo = this._trackGeo(new THREE.PlaneGeometry(bx * 2 + 30, 0.5 + i * 0.18));
      const foamMat = this._trackMat(new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0.55 - i * 0.15, depthWrite: false,
      }));
      const foam = new THREE.Mesh(foamGeo, foamMat);
      foam.rotation.x = -Math.PI / 2;
      foam.position.set(0, 0.065 + i * 0.002, this.waterZ + 0.3);
      this.group.add(foam);
      this.foams.push({ mesh: foam, baseZ: this.waterZ + 0.3, phase: i * 1.7, amp: 0.45 + i * 0.2, mat: foamMat, baseOp: 0.55 - i * 0.15 });
    }
    this.shoreLine = this.waterZ;

    // --- marina pier (wooden deck extending into the ocean)
    const pierX = this.pierX;
    const plankTex = this._trackTex(canvasTexture(128, 256, (ctx, w, h) => {
      ctx.fillStyle = '#a9744a';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) {
        ctx.fillStyle = y % 32 ? 'rgba(60,34,18,0.45)' : 'rgba(255,220,170,0.16)';
        ctx.fillRect(0, y, w, 2);
      }
      ctx.strokeStyle = 'rgba(60,34,18,0.5)';
      ctx.lineWidth = 3;
      ctx.strokeRect(2, 0, w - 4, h);
    }));
    plankTex.wrapS = plankTex.wrapT = THREE.RepeatWrapping;
    plankTex.repeat.set(1, 6);
    const deckMat = this._trackMat(new THREE.MeshStandardMaterial({ map: plankTex, roughness: 0.82 }));
    const pierLen = 15;
    const deck = this._box(4.2, 0.22, pierLen, deckMat, pierX, 0.14, this.waterZ + pierLen / 2 - 0.5, 0, true);
    deck.receiveShadow = true;
    // pier posts + railings
    const postMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x6b4528, roughness: 0.8 }));
    const railMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xf3e2c2, roughness: 0.7 }));
    const postGeo = this._trackGeo(new THREE.CylinderGeometry(0.12, 0.12, 1.4, 8));
    for (let z = 0; z <= pierLen; z += 3) {
      for (const s of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.set(pierX + s * 2.05, 0.85, this.waterZ + z - 0.4);
        post.castShadow = true;
        this.group.add(post);
        if (z < pierLen) {
          const rail = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.1, 0.1, 3)), railMat);
          rail.position.set(pierX + s * 2.05, 1.5, this.waterZ + z - 0.4 + 1.5);
          this.group.add(rail);
        }
      }
    }
    // pier end gazebo roof
    const roofMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xff5fc8, roughness: 0.55, emissive: 0xff2aa8, emissiveIntensity: 0.25 }));
    const roof = new THREE.Mesh(this._trackGeo(new THREE.ConeGeometry(3.2, 1.6, 4)), roofMat);
    roof.position.set(pierX, 3.7, this.waterZ + pierLen - 1.6);
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    this.group.add(roof);
    for (const sx of [-1.5, 1.5]) {
      for (const sz of [-1.5, 1.5]) {
        const p = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 2.6, 8)), railMat);
        p.position.set(pierX + sx, 1.7, this.waterZ + pierLen - 1.6 + sz);
        this.group.add(p);
      }
    }
    const pierSignTex = this._trackTex(makeSignTexture('SUNSET PIER', '#4cecff', { width: 400, height: 110 }));
    const pierSignMat = this._trackMat(new THREE.MeshBasicMaterial({ map: pierSignTex, transparent: true, side: THREE.DoubleSide }));
    const pierSign = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(3.6, 1.0)), pierSignMat);
    pierSign.position.set(pierX, 4.0, this.waterZ + pierLen - 1.6);
    // billboard faces camera side
    pierSign.rotation.y = 0;
    this.group.add(pierSign);
    // pier is walkable: the water collider will leave a gap for it
    this.pier = { x: pierX, halfW: 2.0, zStart: this.waterZ - 0.2, zEnd: this.waterZ + pierLen - 0.4 };

    // boats moored beside the pier
    const boatColors = [0xff6b5e, 0x4cecff, 0xffd36b];
    for (let i = 0; i < 3; i++) {
      const bxOff = (i % 2 === 0 ? 1 : -1) * (4.6 + (i === 2 ? 1.4 : 0));
      const bz = this.waterZ + 5.5 + i * 4;
      this._addBoat(pierX + bxOff, bz, i % 2 === 0 ? 0.25 : -0.2, boatColors[i], i);
    }

    // lifeguard tower + umbrellas on the beach
    const lg = new THREE.Group();
    lg.position.set(-(this.ax + 12), 0, az + 29.5);
    const woodMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xfff1d6, roughness: 0.75 }));
    const accentMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xff6b7a, roughness: 0.6 }));
    const cabinGeo = this._trackGeo(new THREE.BoxGeometry(2.0, 1.5, 2.0));
    const cabin = new THREE.Mesh(cabinGeo, woodMat);
    cabin.position.set(0, 1.9, 0);
    cabin.castShadow = true;
    lg.add(cabin);
    const lgRoof = new THREE.Mesh(this._trackGeo(new THREE.ConeGeometry(2.0, 0.9, 4)), accentMat);
    lgRoof.position.set(0, 3.1, 0);
    lgRoof.rotation.y = Math.PI / 4;
    lg.add(lgRoof);
    for (const sx of [-0.8, 0.8]) for (const sz of [-0.8, 0.8]) {
      const leg = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.12, 1.5, 0.12)), woodMat);
      leg.position.set(sx, 0.75, sz);
      lg.add(leg);
    }
    this.group.add(lg);
    this._addCollider(-(this.ax + 13.3), -(this.ax + 10.7), az + 28.2, az + 30.8, 'prop');

    const umbColors = [0xff5fc8, 0xffd36b, 0x4cecff, 0xff7a5c, 0x7ff0c8];
    const umbPositions = [
      [-(ax + 24), az + 29.2], [-(ax + 19), az + 31.4], [-(ax + 4), az + 31.2],
      [ax + 4, az + 32.4], [ax + 14, az + 31.6], [ax + 31, az + 31.8],
    ];
    const poleMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xf6efe2, roughness: 0.5 }));
    const poleGeo = this._trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 2.3, 6));
    const umbGeo = this._trackGeo(new THREE.ConeGeometry(1.35, 0.55, 10));
    for (const [ux, uz] of umbPositions) {
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(ux, 1.15, uz);
      this.group.add(pole);
      const cMat = this._trackMat(new THREE.MeshStandardMaterial({
        color: umbColors[Math.floor(hash01(ux * 3.1 + uz) * umbColors.length)],
        roughness: 0.7, side: THREE.DoubleSide,
      }));
      const umb = new THREE.Mesh(umbGeo, cMat);
      umb.position.set(ux, 2.45, uz);
      umb.castShadow = true;
      this.group.add(umb);
    }
    // a couple of surfboards stuck in the sand
    for (const [sx, sz, col] of [[ax + 15.5, az + 32.4, 0xff5fc8], [ax + 16.4, az + 32.9, 0x4cecff], [-(ax + 6.5), az + 32.6, 0xffd36b]]) {
      const board = new THREE.Mesh(
        this._trackGeo(new THREE.CapsuleGeometry(0.25, 1.6, 4, 8)),
        this._trackMat(new THREE.MeshStandardMaterial({ color: col, roughness: 0.45 })),
      );
      board.position.set(sx, 0.75, sz);
      board.rotation.z = 0.18;
      board.rotation.x = 0.2;
      board.castShadow = true;
      this.group.add(board);
    }
  }

  _addBoat(x, z, ry, color, idx) {
    const g = new THREE.Group();
    g.position.set(x, 0.1, z);
    g.rotation.y = ry;
    const hullMat = this._trackMat(new THREE.MeshStandardMaterial({ color, roughness: 0.5 }));
    const whiteMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xfdf6ea, roughness: 0.55 }));
    const hullGeo = this._trackGeo(new THREE.CapsuleGeometry(0.8, 2.6, 4, 10));
    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.rotation.x = Math.PI / 2;
    hull.scale.set(1, 1, 0.55);
    hull.position.y = 0.35;
    hull.castShadow = true;
    g.add(hull);
    const deck = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.25, 0.12, 2.6)), whiteMat);
    deck.position.y = 0.72;
    g.add(deck);
    const cabin = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.0, 0.75, 0.9)), whiteMat);
    cabin.position.set(0, 1.1, -0.35);
    cabin.castShadow = true;
    g.add(cabin);
    const mast = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.035, 0.035, 2.4, 6)), whiteMat);
    mast.position.set(0, 1.9, 0.2);
    g.add(mast);
    const flagMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xffd36b, roughness: 0.6, side: THREE.DoubleSide, emissive: 0x6a4a10, emissiveIntensity: 0.4 }));
    const flag = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(0.75, 0.42)), flagMat);
    flag.position.set(0.36, 2.75, 0.2);
    g.add(flag);
    this.group.add(g);
    this.nodes.push({ type: 'boat', group: g, baseY: 0.1, phase: idx * 1.7 });
    return g;
  }

  // ------------------------------------------------------------- buildings

  _addNeonSign(text, color, opts = {}) {
    const { x, y, z, w = 5, h = 1.4, sub = '', rotY = 0, flicker = true, colorCss = null } = opts;
    const hex = colorCss || cssColor(color);
    const tex = this._trackTex(makeSignTexture(text, hex, { width: 512, height: 140, sub }));
    const mat = this._trackMat(new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    const geo = this._trackGeo(new THREE.PlaneGeometry(w, h));
    const sign = new THREE.Mesh(geo, mat);
    sign.position.set(x, y, z);
    sign.rotation.y = rotY;
    sign.renderOrder = 4;
    this.group.add(sign);
    // dark frame behind
    const frame = this._box(w + 0.16, h + 0.16, 0.08, this._trackMat(new THREE.MeshStandardMaterial({ color: 0x161428, roughness: 0.5, metalness: 0.35 })), x, y, z - 0.05, rotY, false);
    frame.castShadow = false;
    if (flicker) this.signs.push({ mat, base: 1, phase: hash01(x * 1.3 + z * 2.1) * 6.28, speed: 7 + (x % 5), baseOpacity: 1 });
    return { sign, frame, mat };
  }

  _addBuilding(def) {
    const {
      x, z, w, d, h, name, wall, trim, roof = 0x6d5a6a, style = 'hotel', floors = 4,
      signColor = NEON.pink, signSub = '', signW = null, seed = 1, lit = 0.55, signY = null,
      roofSign = false, landmark = null, doorColor = null, front = 'south',
    } = def;
    const tex = this._trackTex(getFacadeTexture({ wall, trim, floors, style, lit, seed }, this._facadeCache));
    const facadeMat = this._trackMat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.72, metalness: 0.05 }));
    const roofMat = this._trackMat(new THREE.MeshStandardMaterial({ color: roof, roughness: 0.82 }));
    const darkMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x33304a, roughness: 0.9 }));
    const bodyGeo = this._trackGeo(new THREE.BoxGeometry(w, h, d));
    const body = new THREE.Mesh(bodyGeo, [facadeMat, facadeMat, roofMat, darkMat, facadeMat, facadeMat]);
    body.position.set(x, h / 2, z);
    body.castShadow = true;
    body.receiveShadow = true;
    this.group.add(body);

    // sidewalk slab under building
    const slab = this._box(w + 2.2, 0.1, d + 2.2, this._trackMat(new THREE.MeshStandardMaterial({ color: 0xead9c4, roughness: 0.9 })), x, 0.02, z, 0, false);
    slab.receiveShadow = true;

    // parapet / roof trim
    const trimMat = this._trackMat(new THREE.MeshStandardMaterial({ color: trim, roughness: 0.6 }));
    const par = 0.28;
    this._box(w + 0.25, par, 0.3, trimMat, x, h + par / 2, z + d / 2, 0, false);
    this._box(w + 0.25, par, 0.3, trimMat, x, h + par / 2, z - d / 2, 0, false);
    this._box(0.3, par, d + 0.25, trimMat, x + w / 2, h + par / 2, z, 0, false);
    this._box(0.3, par, d + 0.25, trimMat, x - w / 2, h + par / 2, z, 0, false);

    // rooftop details
    const unitMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xc9c4d6, roughness: 0.6, metalness: 0.25 }));
    const acCount = Math.max(1, Math.round(w / 4));
    for (let i = 0; i < acCount; i++) {
      const axp = x - w * 0.3 + i * (w * 0.6 / Math.max(1, acCount - 1 || 1));
      const ac = this._box(1.2, 0.55, 0.9, unitMat, axp, h + 0.42, z - (style === 'warehouse' ? 0.5 : d * 0.18), 0, false);
      ac.castShadow = true;
    }
    if (style === 'warehouse') {
      // arched corrugated roof + roof vents
      const arcGeo = this._trackGeo(new THREE.CylinderGeometry(d * 0.52, d * 0.52, w * 0.98, 14, 1, false, 0, Math.PI));
      const arcMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x7b8ca3, roughness: 0.55, metalness: 0.35 }));
      const arc = new THREE.Mesh(arcGeo, arcMat);
      arc.rotation.z = Math.PI / 2;
      arc.rotation.y = Math.PI / 2;
      arc.position.set(x, h, z);
      arc.castShadow = true;
      this.group.add(arc);
      // big loading door on the front
      const doorMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x2d3444, roughness: 0.6, metalness: 0.3 }));
      this._box(w * 0.44, Math.min(4.4, h * 0.6), 0.16, doorMat, x - w * 0.14, Math.min(4.4, h * 0.6) / 2, z + d / 2 + 0.08, 0, false);
      const stripeMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xffc857, roughness: 0.5, emissive: 0x6a4a10, emissiveIntensity: 0.4 }));
      for (let k = 0; k < 4; k++) {
        this._box(w * 0.42, 0.08, 0.04, stripeMat, x - w * 0.14, 0.7 + k * 1.0, z + d / 2 + 0.17, 0, false);
      }
    } else if (landmark === 'hotel') {
      // stepped art-deco crown + spire
      const crownMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xffe8d0, roughness: 0.65 }));
      this._box(w * 0.6, 2.4, d * 0.6, crownMat, x, h + 1.2, z);
      this._box(w * 0.36, 2.2, d * 0.36, crownMat, x, h + 3.5, z);
      const spireMat = this._trackMat(new THREE.MeshStandardMaterial({ color: signColor, emissive: signColor, emissiveIntensity: 1.6, roughness: 0.35 }));
      const spire = new THREE.Mesh(this._trackGeo(new THREE.ConeGeometry(0.45, 3.4, 6)), spireMat);
      spire.position.set(x, h + 6.3, z);
      this.group.add(spire);
      // vertical neon blades on corners
      const bladeMat = this._trackMat(new THREE.MeshBasicMaterial({ color: signColor }));
      for (const s of [-1, 1]) {
        this._box(0.22, h * 0.72, 0.3, bladeMat, x + s * (w / 2 + 0.16), h * 0.55, z + d / 2 - 0.2, 0, false);
      }
      // rooftop sign facing camera
      this._addNeonSign(name, signColor, {
        x, y: h + 5.4, z: z + d * 0.31 + 0.2, w: Math.min(w * 0.95, w * 1.05), h: 2.3, sub: signSub,
        colorCss: cssColor(signColor),
      });
      // glowing pool strip
      const poolMat = this._trackMat(new THREE.MeshBasicMaterial({ color: 0x3fd8ff, transparent: true, opacity: 0.85 }));
      const pool = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(w * 0.5, 2.4)), poolMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(x, h + 0.14, z - d * 0.12);
      this.group.add(pool);
    } else if (style === 'tower') {
      // glass tower cap + antenna
      const capMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x2a3a6e, roughness: 0.3, metalness: 0.6, emissive: 0x1a2a7a, emissiveIntensity: 0.4 }));
      this._box(w * 0.55, 2.0, d * 0.55, capMat, x, h + 1.0, z);
      const antMat = this._trackMat(new THREE.MeshStandardMaterial({ color: signColor, emissive: signColor, emissiveIntensity: 1.8 }));
      const ant = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.07, 0.09, 4.6, 8)), antMat);
      ant.position.set(x, h + 4.3, z);
      this.group.add(ant);
    } else if (landmark === 'diner') {
      // retro curved roof + giant rooftop sign
      const topMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xdff7f2, roughness: 0.5 }));
      const fin = this._box(w * 0.86, 0.85, d * 0.72, topMat, x, h + 0.62, z);
      fin.castShadow = true;
      this._addNeonSign(name, signColor, {
        x, y: h + 2.0, z: z + d * 0.25 + 0.25, w: w * 0.95, h: 1.75, sub: signSub, colorCss: cssColor(signColor),
      });
    } else if (roofSign) {
      this._addNeonSign(name, signColor, {
        x, y: h + 1.75, z: z + d * 0.18, w: Math.min(w * 0.92, 7), h: 1.65, sub: signSub, colorCss: cssColor(signColor),
      });
    }

    // facade sign for street-level / medium buildings
    if (!landmark && style !== 'warehouse') {
      const sw = Math.min(w * 0.82, 6.4);
      this._addNeonSign(name, signColor, {
        x, y: Math.min(h - 1.0, signY ?? h * 0.66 + 0.2), z: z + d / 2 + 0.16, w: sw, h: Math.min(1.35, Math.max(0.85, sw * 0.22)),
        sub: signSub, colorCss: cssColor(signColor),
      });
    } else if (style === 'warehouse') {
      this._addNeonSign(name, signColor, {
        x, y: h + 2.15, z: z + d * 0.28 + 0.3, w: Math.min(w * 0.85, 8), h: 1.8, sub: signSub, colorCss: cssColor(signColor),
      });
    }

    // entrance awning + neon door frame
    if (style !== 'warehouse' && landmark !== 'diner') {
      const awnMat = this._trackMat(new THREE.MeshStandardMaterial({
        color: trim, roughness: 0.6, emissive: signColor, emissiveIntensity: 0.14,
      }));
      this._box(Math.min(w * 0.5, 4.2), 0.18, 1.15, awnMat, x, 2.65, z + d / 2 + 0.5, 0, false);
    }

    // collision footprint
    this._addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, 'building');
    return { x, z, w, d, h };
  }

  _buildBuildings() {
    const ax = this.ax;
    const az = this.az;
    const X1 = ax + 17;
    const X2 = ax + 29;
    const Z1 = az + 20;
    const Z2 = az + 31;
    const defs = [
      // ---- North row 1 (faces the compound & camera)
      {
        x: -(ax + 21), z: -(az + 20), w: 11, d: 8.2, h: 15.5, name: 'SOLARA HOTEL', wall: 0xffd9c2, trim: 0xff7a9c,
        roof: 0x7d5568, style: 'hotel', floors: 5, signColor: NEON.pink, signSub: 'OCEAN DRIVE · ROOMS', seed: 3, landmark: 'hotel', lit: 0.62,
      },
      {
        x: ax + 17, z: -(az + 20), w: 9, d: 8, h: 6.8, name: 'PELICAN DINER', wall: 0xffcf9c, trim: 0xff6f61,
        roof: 0x8a4a5a, style: 'diner', floors: 2, signColor: NEON.coral, signSub: 'SHAKES · BURGERS · 24H', seed: 4, landmark: 'diner',
      },
      {
        x: ax + 28.5, z: -(az + 20), w: 8, d: 8, h: 9.4, name: 'PALM BAY MOTEL', wall: 0x9fe3d8, trim: 0xfff1d6,
        roof: 0x3f6a72, style: 'hotel', floors: 3, signColor: NEON.cyan, signSub: 'VACANCY · POOL', seed: 5, roofSign: true,
      },
      {
        x: -(ax + 29.5), z: -(az + 20), w: 8, d: 8, h: 8.2, name: 'NEON TIDES ARCADE', wall: 0xbfa6ff, trim: 0x4cecff,
        roof: 0x4a3f7a, style: 'apartment', floors: 3, signColor: NEON.purple, signSub: 'GAMES · PRIZES', seed: 6,
      },
      // ---- North outer row (industrial + towers)
      {
        x: -(ax + 17), z: -(az + 31), w: 10, d: 7.6, h: 6.2, name: 'HARBOR 9 FREIGHT', wall: 0x6b7d99, trim: 0xffb347,
        roof: 0x4b5568, style: 'warehouse', floors: 1, signColor: NEON.yellow, signSub: 'CARGO · STORAGE', seed: 7,
      },
      {
        x: -(ax + 29), z: -(az + 31), w: 8, d: 7.6, h: 8.8, name: 'TIDES BREWERY', wall: 0xb06a52, trim: 0xffd9a0,
        roof: 0x5e3a34, style: 'apartment', floors: 3, signColor: NEON.yellow, seed: 8, roofSign: true,
      },
      {
        x: ax + 17.5, z: -(az + 31), w: 9, d: 7.8, h: 16, name: 'SKYLINE REALTY', wall: 0x7fc8e8, trim: 0xfff4e0,
        roof: 0x324a72, style: 'tower', floors: 6, signColor: NEON.cyan, signSub: 'LUXURY CONDOS', seed: 9, lit: 0.6,
      },
      {
        x: ax + 29.5, z: -(az + 31), w: 8, d: 7.6, h: 6.2, name: 'VINYL SURF RECORDS', wall: 0xffb3cf, trim: 0x6b3fa0,
        roof: 0x6a3f6e, style: 'apartment', floors: 2, signColor: NEON.pink, seed: 10,
      },
      // ---- South beachfront row (promenade side)
      {
        x: -(ax + 29), z: az + 14.2, w: 8.6, d: 6.4, h: 6.2, name: 'CORAL RECORDS', wall: 0xffc7a8, trim: 0x2fb9b0,
        roof: 0x7a5660, style: 'apartment', floors: 2, signColor: NEON.coral, seed: 11,
      },
      {
        x: ax + 17.5, z: az + 14.2, w: 8.4, d: 6.4, h: 6.6, name: 'AQUA BAR & GRILL', wall: 0x9fe8e0, trim: 0xff7a9c,
        roof: 0x3f6a72, style: 'apartment', floors: 2, signColor: NEON.mint, seed: 12,
      },
      {
        x: ax + 29.5, z: az + 14.2, w: 8.4, d: 6.4, h: 7.2, name: 'HARBOR 9 DOCKS', wall: 0x7d8fa8, trim: 0xffb347,
        roof: 0x4b5568, style: 'warehouse', floors: 1, signColor: NEON.yellow, signSub: 'FISH MARKET', seed: 13,
      },
    ];
    // note: south-west inner spot (-(ax+17), az+14.2) is left open as Sunset Plaza launch pad
    for (const def of defs) this._addBuilding(def);

    // --- industrial details around the NW freight depot
    const tankMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xd9d2c3, roughness: 0.5, metalness: 0.35 }));
    const bandMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xffb347, roughness: 0.5, emissive: 0x6a4010, emissiveIntensity: 0.3 }));
    for (const [tx, tz, r] of [[-(ax + 25.2), -(az + 29.2), 1.5], [-(ax + 25.0), -(az + 32.6), 1.3]]) {
      const tank = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(r, r, 4.4, 16)), tankMat);
      tank.position.set(tx, 2.2, tz);
      tank.castShadow = true;
      this.group.add(tank);
      const band = new THREE.Mesh(this._trackGeo(new THREE.TorusGeometry(r + 0.04, 0.08, 6, 20)), bandMat);
      band.rotation.x = Math.PI / 2;
      band.position.set(tx, 3.3, tz);
      this.group.add(band);
      this._addCollider(tx - r, tx + r, tz - r, tz + r, 'prop');
    }
    // smokestack
    const stack = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.55, 0.8, 10, 12)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0xc85a4a, roughness: 0.65 })));
    stack.position.set(-(ax + 23.3), 5, -(az + 26.2));
    stack.castShadow = true;
    this.group.add(stack);
    const stackTop = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.7, 0.58, 0.7, 12)), bandMat);
    stackTop.position.set(-(ax + 23.3), 9.6, -(az + 26.2));
    this.group.add(stackTop);
    this._addCollider(-(ax + 24.2), -(ax + 22.4), -(az + 27.1), -(az + 25.3), 'prop');

    // shipping containers near the depot
    const contCols = [0xff6b5e, 0x2fb9b0, 0xffc857, 0x4c8fe8];
    const contDefs = [
      [-(ax + 11.8), -(az + 30.6), 0.2, 0], [-(ax + 23), -(az + 26.2), 1.5, 0],
      [-(ax + 11.6), -(az + 27.4), -0.15, 1], [ax + 12.4, -(az + 34), 0.1, 2],
    ];
    for (const [cx, cz, ry, ci] of contDefs) {
      const cMat = this._trackMat(new THREE.MeshStandardMaterial({ color: contCols[ci % contCols.length], roughness: 0.62, metalness: 0.25 }));
      const c = this._box(3.6, 1.9, 1.9, cMat, cx, 0.97, cz, ry + Math.PI / 2);
      const ribMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x1f2430, roughness: 0.7 }));
      for (let k = -1; k <= 1; k++) {
        this._box(0.1, 1.8, 1.94, ribMat, cx + Math.cos(ry + Math.PI / 2) * k * 1.1, 0.97, cz - Math.sin(ry + Math.PI / 2) * k * 1.1, ry + Math.PI / 2, false);
      }
      if (ci === 1) this._box(3.4, 1.7, 1.8, this._trackMat(new THREE.MeshStandardMaterial({ color: contCols[3], roughness: 0.62, metalness: 0.25 })), cx + 0.3, 2.78, cz, ry + Math.PI / 2 + 0.12);
      this._addCollider(cx - 1.3, cx + 1.3, cz - 2.0, cz + 2.0, 'prop');
    }

    // --- Sunset Plaza vegetation / benches at SW inner plot (launch pad goes here)
    this.plaza = { x: -(ax + 17), z: az + 14.2 };
  }

  // ------------------------------------------------------------- palms & props

  _addPalm(x, z, height = 5.4, lean = 0.6, seed = 0) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const trunkMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x8a5a3a, roughness: 0.85 }));
    const leafMatA = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x2f9e5a, roughness: 0.7, side: THREE.DoubleSide }));
    const leafMatB = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x47bf6d, roughness: 0.65, side: THREE.DoubleSide }));
    // curved trunk from stacked cylinders
    const segs = 6;
    for (let i = 0; i < segs; i++) {
      const t = i / segs;
      const r = 0.24 - t * 0.1;
      const seg = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(r * 0.86, r, height / segs + 0.08, 8)), trunkMat);
      seg.position.set(lean * Math.pow(t, 1.6) * 1.5, height * (i + 0.5) / segs, 0);
      seg.castShadow = true;
      g.add(seg);
    }
    const crown = new THREE.Group();
    crown.position.set(lean * 1.5, height, 0);
    g.add(crown);
    const frondCount = 8;
    const frondGeo = this._trackGeo(new THREE.SphereGeometry(1, 10, 6));
    for (let k = 0; k < frondCount; k++) {
      const a = (k / frondCount) * Math.PI * 2 + seed;
      const len = 1.75 + (k % 3) * 0.28;
      const frond = new THREE.Mesh(frondGeo, k % 2 ? leafMatA : leafMatB);
      frond.position.set(Math.cos(a) * len * 0.56, 0.18 - (k % 3) * 0.12, Math.sin(a) * len * 0.56);
      frond.scale.set(len, 0.085, 0.42);
      frond.rotation.y = -a;
      frond.rotation.z = 0.3 + (k % 3) * 0.07;
      frond.castShadow = true;
      crown.add(frond);
    }
    // coconuts
    const nutMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.8 }));
    for (let k = 0; k < 3; k++) {
      const nut = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(0.16, 8, 6)), nutMat);
      const a = (k / 3) * Math.PI * 2 + seed;
      nut.position.set(Math.cos(a) * 0.22, -0.12, Math.sin(a) * 0.22);
      crown.add(nut);
    }
    crown.scale.setScalar(0.92 + (seed % 1) * 0.22);
    this.group.add(g);
    this.palms.push({ group: g, crown, phase: seed * 2.3, baseRotZ: crown.rotation.z });
    this._addCollider(x - 0.28, x + 0.28, z - 0.28, z + 0.28, 'prop');
    return g;
  }

  _buildPalms() {
    const ax = this.ax;
    const az = this.az;
    const gateN = this.gates.north?.x || 0;
    const gateS = this.gates.south?.x || 0;
    const gateW = this.gates.west?.z || 0;
    const gateE = this.gates.east?.z || 0;
    const spots = [
      // beachfront line
      [-(ax + 34), az + 26.2, 5.6, 0.5, 1.1], [-(ax + 26), az + 26.4, 6.1, -0.4, 2.2], [-(ax + 18), az + 26.6, 5.2, 0.6, 3.4],
      [-(ax + 8), az + 26.5, 6.0, -0.5, 4.6], [gateS + 4.2, az + 26.2, 5.4, 0.5, 5.2], [ax + 6, az + 27.6, 5.9, 0.4, 0.7],
      [ax + 15.2, az + 27.1, 5.2, -0.5, 1.9], [ax + 30, az + 26.8, 6.2, 0.5, 2.8], [ax + 34.5, az + 28.8, 5.4, -0.6, 3.9],
      // promenade near shops
      [-(ax + 23), az + 18.4, 5.8, 0.4, 0.3], [ax + 23, az + 18.5, 5.6, -0.5, 1.4],
      // ring road corners
      [-(ax + 11.6), -(az + 11.6), 5.2, 0.5, 2.6], [ax + 11.6, -(az + 11.6), 5.8, -0.4, 3.7],
      [-(ax + 11.6), az + 11.6, 5.4, 0.6, 4.8], [ax + 11.6, az + 11.6, 5.0, -0.5, 5.9],
      // avenues
      [-(ax + 14), -(az + 18), 5.2, 0.5, 0.9], [ax + 12.4, -(az + 25), 5.8, -0.5, 2.0],
      [-(ax + 34.5), -(az + 8), 5.6, 0.4, 3.1], [ax + 34.8, az - 2, 5.3, -0.4, 4.2],
      // plaza & parking accents
      [-(ax + 13.4), -(az + 15.8), 4.8, 0.5, 5.3], [-(ax + 28.6), -(az + 15.6), 5.0, -0.4, 0.5],
      // west side park
      [-(ax + 27), gateW + 5.2, 5.8, 0.5, 1.6], [-(ax + 30.5), gateW - 7.4, 5.5, -0.5, 2.7], [-(ax + 20), gateW - 10.2, 5.2, 0.4, 3.8],
      // near beach launch pad
      [ax + 0.6, az + 27.4, 5.6, 0.5, 4.9],
    ];
    for (const [x, z, h, lean, seed] of spots) this._addPalm(x, z, h, lean, seed);

    // a few park benches / planters along paths
    const benchMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xffd9a8, roughness: 0.75 }));
    const legMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x3a3550, roughness: 0.5, metalness: 0.4 }));
    const benchSpots = [
      [-(ax + 17), az + 11.9, 0], [-(ax + 15), az + 16.6, Math.PI], [ax + 22.5, az + 19.6, 0], [-(ax + 24), -(az + 11.2), 0],
      [ax + 4, az + 25.6, 0],
    ];
    for (const [bx, bz, ry] of benchSpots) {
      this._box(2.2, 0.12, 0.55, benchMat, bx, 0.45, bz, ry);
      this._box(2.2, 0.55, 0.12, benchMat, bx, 0.78, bz - 0.26 * Math.cos(ry), ry);
      for (const s of [-0.85, 0.85]) {
        this._box(0.1, 0.45, 0.5, legMat, bx + s * Math.cos(ry), 0.22, bz, ry, false);
      }
    }
  }

  _buildLaunchPads() {
    const ax = this.ax;
    const az = this.az;
    const padSpots = [
      { x: -(ax + 17), z: az + 14.2, name: 'SUNSET PLAZA' },
      { x: ax + 2.2, z: az + 29.6, name: 'BEACH LAUNCH' },
    ];
    for (let i = 0; i < padSpots.length; i++) {
      const { x, z, name } = padSpots[i];
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      const matA = this._trackMat(new THREE.MeshStandardMaterial({
        color: 0xff5fc8, emissive: 0xff3fb0, emissiveIntensity: 1.5, roughness: 0.3,
      }));
      const matB = this._trackMat(new THREE.MeshStandardMaterial({
        color: 0x4cecff, emissive: 0x2fd8ff, emissiveIntensity: 1.5, roughness: 0.3,
      }));
      // deck disc
      const deck = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(2.0, 2.15, 0.16, 32)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x1c1a3c, roughness: 0.4, metalness: 0.35 })));
      deck.position.y = 0.09;
      deck.receiveShadow = true;
      g.add(deck);
      const ring = new THREE.Mesh(this._trackGeo(new THREE.TorusGeometry(1.75, 0.09, 8, 40)), matA);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.2;
      g.add(ring);
      const ring2 = new THREE.Mesh(this._trackGeo(new THREE.TorusGeometry(1.1, 0.05, 8, 32)), matB);
      ring2.rotation.x = Math.PI / 2;
      ring2.position.y = 0.22;
      g.add(ring2);
      // up-arrow chevrons
      for (let k = 0; k < 3; k++) {
        const chev = new THREE.Mesh(this._trackGeo(new THREE.ConeGeometry(0.36, 0.5, 4)), matB);
        chev.position.set(0, 0.28 + k * 0.02, 0.45 - k * 0.42);
        chev.rotation.x = Math.PI;
        g.add(chev);
      }
      // updraft beam
      const beamMat = this._trackMat(new THREE.MeshBasicMaterial({
        color: 0xff9fe0, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide,
      }));
      const beam = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(1.25, 1.55, 9, 20, 1, true)), beamMat);
      beam.position.y = 4.7;
      g.add(beam);
      // sign
      const tex = this._trackTex(makeSignTexture('SKY LAUNCH', '#4cecff', { sub: 'REACH PLATFORM · E TO JUMP', width: 420, height: 128 }));
      const signMat = this._trackMat(new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide }));
      const sign = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(3.2, 1.0)), signMat);
      sign.position.set(0, 2.7, 0);
      g.add(sign);
      const postMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x1e1c3a, roughness: 0.5, metalness: 0.4 }));
      for (const s of [-1, 1]) {
        const post = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 6)), postMat);
        post.position.set(s * 1.3, 1.2, -0.05);
        g.add(post);
      }
      this.group.add(g);
      this.pads.push({ group: g, ring, ring2, beam, beamMat, phase: i * 1.8 });
      this.launchPads.push({ x, z, radius: 1.65, name });
    }
  }

  _buildBoundary() {
    const ax = this.ax;
    const az = this.az;
    const BX = this.BX;
    const BZn = this.BZn;
    // visual low seawall / promenade railing around north, west, east edges
    const wallMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xf1dfc6, roughness: 0.8 }));
    const capMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xff86b0, roughness: 0.6, emissive: 0x7a2448, emissiveIntensity: 0.25 }));
    const wallH = 1.15;
    const t = 0.5;
    // north wall
    this._box(BX * 2 + 2, wallH, t, wallMat, 0, wallH / 2, -BZn);
    this._box(BX * 2 + 2, 0.12, t + 0.14, capMat, 0, wallH + 0.06, -BZn, 0, false);
    // west & east walls down to the beach
    this._box(t, wallH, BZn + this.waterZ + 1, wallMat, -BX, wallH / 2, (-BZn + (this.waterZ + 1)) / 2);
    this._box(t, wallH, BZn + this.waterZ + 1, wallMat, BX, wallH / 2, (-BZn + (this.waterZ + 1)) / 2);
    this._box(t + 0.14, 0.12, BZn + this.waterZ + 1, capMat, -BX, wallH + 0.06, (-BZn + (this.waterZ + 1)) / 2, 0, false);
    this._box(t + 0.14, 0.12, BZn + this.waterZ + 1, capMat, BX, wallH + 0.06, (-BZn + (this.waterZ + 1)) / 2, 0, false);

    // physics boundary colliders
    this._addCollider(-BX - 12, BX + 12, -BZn - 6, -BZn, 'boundary');
    this._addCollider(-BX - 6, -BX, -BZn - 6, this.waterZ + 8, 'boundary');
    this._addCollider(BX, BX + 6, -BZn - 6, this.waterZ +8, 'boundary');
    // ocean collider with a gap/ramp for the pier (pier deck is raised but treated walkable via gap)
    const pierL = this.pier.x - this.pier.halfW;
    const pierR = this.pier.x + this.pier.halfW;
    const zW = this.waterZ;
    this._addCollider(-BX - 12, pierL, zW, zW + 120, 'water');
    this._addCollider(pierR, BX + 12, zW, zW + 120, 'water');
    this._addCollider(pierL, pierR, this.pier.zEnd + 1.0, zW + 120, 'water');
    // rails along pier sides so you can't fall off into the sea
    this._addCollider(pierL - 0.3, pierL, zW - 0.6, this.pier.zEnd, 'rail');
    this._addCollider(pierR, pierR + 0.3, zW - 0.6, this.pier.zEnd, 'rail');

    // subtle glowing edge line along the beach at the waterline
    const glowLineMat = this._trackMat(new THREE.MeshBasicMaterial({ color: 0xbff6ff, transparent: true, opacity: 0.55 }));
    for (let x = -BX; x <= BX; x += 8) {
      if (Math.abs(x - this.pier.x) < 3.5) continue;
      this._box(4.6, 0.06, 0.1, glowLineMat, x, 0.09, zW - 0.3, 0, false);
    }
  }

  _buildLights() {
    // Neon glow point lights (repositioned / boosted for night mood)
    this.neonLights = [];
    const spots = [
      [-(this.ax + 21), 7, -(this.az + 15), 0xff6fa8, 30],
      [this.ax + 17, 5.5, -(this.az + 15), 0xffb15c, 24],
      [-(this.ax + 17), 4, this.az + 14.2, 0xff5fc8, 26],
      [this.ax + 2.2, 4, this.az + 29.6, 0x4cecff, 26],
      [this.ax + 17.5, 6, this.az + 17.5, 0x5ff0c8, 22],
    ];
    for (const [x, y, z, color, inten] of spots) {
      const l = new THREE.PointLight(color, inten, 26, 2);
      l.position.set(x, y, z);
      this.group.add(l);
      this.neonLights.push({ light: l, base: inten });
    }
  }

  _applyMood() {
    const nightThemes = ['nightcity', 'fortress', 'government'];
    const duskThemes = ['warehouse', 'industrial', 'military', 'laboratory', 'facility'];
    let mood = 'sunset';
    if (nightThemes.includes(this.themeId)) mood = 'night';
    else if (duskThemes.includes(this.themeId)) mood = 'dusk';
    // 'training' / facility: bright golden hour; downtown/harbour/luxury/airport: sunset
    if (this.themeId === 'facility') mood = 'day';
    this.mood = mood;
    const presets = {
      day: {
        bg: 0xffd7a8, fog: 0xffd7a8, fogDensity: 0.0036,
        hemiSky: 0xffffff, hemiGround: 0x8a6a5a, hemiInt: 1.05,
        sun: 0xfff1d6, sunInt: 2.35, sunPos: [-38, 42, 26],
        water: 0x2aa6d8, waterEmissive: 0x1b4a66, waterEI: 0.25,
        neon: 1.25, ocean: 0xffffff, fogNear: 0,
      },
      sunset: {
        bg: 0xf2956c, fog: 0xf7a878, fogDensity: 0.0042,
        hemiSky: 0xffd9bc, hemiGround: 0x6a3f5c, hemiInt: 0.95,
        sun: 0xffc58a, sunInt: 2.15, sunPos: [-44, 26, 28],
        water: 0x2f8fc9, waterEmissive: 0x3a1e3a, waterEI: 0.32,
        neon: 1.6, ocean: 0xffffff,
      },
      dusk: {
        bg: 0x5a3a6e, fog: 0x6a447a, fogDensity: 0.005,
        hemiSky: 0xc0a0e0, hemiGround: 0x2a1a3a, hemiInt: 0.8,
        sun: 0xffb07a, sunInt: 1.55, sunPos: [-38, 28, 24],
        water: 0x2a6fa8, waterEmissive: 0x24104a, waterEI: 0.4,
        neon: 2.0, ocean: 0xd8c8f0,
      },
      night: {
        bg: 0x0b1030, fog: 0x101640, fogDensity: 0.0058,
        hemiSky: 0x4a5cc0, hemiGround: 0x140c2c, hemiInt: 0.62,
        sun: 0x9fb4ff, sunInt: 0.95, sunPos: [-30, 40, -22],
        water: 0x123c7a, waterEmissive: 0x1a2c7a, waterEI: 0.55,
        neon: 2.5, ocean: 0x8fa4e8,
      },
    };
    const p = presets[mood];
    const scene = this.scene;
    scene.background = new THREE.Color(p.bg);
    scene.fog = new THREE.FogExp2(p.fog, p.fogDensity);
    const arena = this.arena;
    if (arena.hemi) {
      arena.hemi.color.setHex(p.hemiSky);
      arena.hemi.groundColor.setHex(p.hemiGround);
      arena.hemi.intensity = p.hemiInt;
    }
    if (arena.sun) {
      arena.sun.color.setHex(p.sun);
      arena.sun.intensity = p.sunInt;
      const [sx, sy, sz] = p.sunPos;
      arena.sun.position.set(sx, sy, sz);
      arena.sun.target.position.set(0, 0, 0);
      // widen shadow frustum to cover the city skyline
      const span = Math.max(this.BX, this.BZn) + 14;
      arena.sun.shadow.camera.left = -span;
      arena.sun.shadow.camera.right = span;
      arena.sun.shadow.camera.top = span;
      arena.sun.shadow.camera.bottom = -span;
      arena.sun.shadow.camera.far = 200;
      arena.sun.shadow.camera.updateProjectionMatrix();
    }
    if (this.oceanMat) {
      this.oceanMat.color.setHex(p.ocean);
      this.oceanMat.emissive.setHex(p.waterEmissive);
      this.oceanMat.emissiveIntensity = p.waterEI;
    }
    for (const nl of this.neonLights) {
      nl.light.intensity = nl.base * (p.neon / 1.5);
    }
    for (const s of this.signs) s.baseOpacity = Math.min(1, 0.85 + p.neon * 0.08);
    this.neonPower = p.neon;
  }

  // ------------------------------------------------------------- update

  update(dt, now) {
    // ocean shimmer
    if (this.oceanTex) {
      this.oceanTex.offset.y = (this.oceanTex.offset.y + dt * 0.012) % 1;
      this.oceanTex.offset.x = Math.sin(now * 0.18) * 0.015;
    }
    for (const f of this.foams) {
      f.mesh.position.z = f.baseZ + Math.sin(now * 0.9 + f.phase) * f.amp;
      f.mat.opacity = Math.max(0.08, f.baseOp + Math.sin(now * 1.3 + f.phase) * 0.16);
    }
    for (const p of this.palms) {
      p.crown.rotation.z = Math.sin(now * 1.1 + p.phase) * 0.05;
      p.crown.rotation.x = Math.cos(now * 0.8 + p.phase * 1.3) * 0.035;
    }
    for (const n of this.nodes) {
      if (n.type === 'boat') {
        n.group.position.y = n.baseY + Math.sin(now * 1.35 + n.phase) * 0.09;
        n.group.rotation.z = Math.sin(now * 1.05 + n.phase) * 0.04;
        n.group.rotation.x = Math.cos(now * 0.85 + n.phase) * 0.025;
      }
    }
    for (const pad of this.pads) {
      pad.ring.rotation.z += dt * 0.65;
      pad.ring2.rotation.z -= dt * 0.95;
      const s = 1 + Math.sin(now * 2.4 + pad.phase) * 0.05;
      pad.ring.scale.set(s, s, 1);
      pad.beamMat.opacity = 0.12 + Math.sin(now * 2.1 + pad.phase) * 0.05;
      pad.beam.rotation.y += dt * 0.25;
    }
    for (const s of this.signs) {
      const flick = s.baseOpacity * (0.9 + Math.sin(now * s.speed + s.phase) * 0.045 + Math.sin(now * 17.3 + s.phase * 2) * 0.025);
      const v = Math.max(0.6, Math.min(1.15, flick));
      s.mat.color.setRGB(v, v, v);
    }
    for (const nl of this.neonLights) {
      nl.light.intensity = nl.base * (this.neonPower / 1.5) * (0.92 + Math.sin(now * 3.1 + nl.light.position.x) * 0.08);
    }
  }

  isLaunchPadAt(x, z, radius = 1.6) {
    for (const p of this.launchPads) {
      if (Math.hypot(x - p.x, z - p.z) <= p.radius + 0.35) return p;
    }
    return null;
  }

  dispose() {
    this.scene.remove(this.group);
    for (const col of this.colliderSet) {
      const idx = this.arena.colliders.indexOf(col);
      if (idx >= 0) this.arena.colliders.splice(idx, 1);
    }
    this.colliderSet.clear();
    this.group.traverse((obj) => {
      if (obj.isMesh) {
        const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
        for (const m of mats) {
          if (m && !this.materials.includes(m)) m.dispose?.();
          if (m?.map && !this.textures.includes(m.map)) m.map.dispose?.();
        }
        if (obj.geometry && !this.geometries.includes(obj.geometry)) obj.geometry.dispose?.();
      }
    });
    for (const m of this.materials) {
      if (m.map && !this.textures.includes(m.map)) m.map.dispose?.();
      m.dispose?.();
    }
    for (const tex of this.textures) tex.dispose?.();
    for (const geo of this.geometries) geo.dispose?.();
    this.materials = [];
    this.textures = [];
    this.geometries = [];
    this.palms = [];
    this.signs = [];
    this.pads = [];
    this.neonLights = [];
  }
}
