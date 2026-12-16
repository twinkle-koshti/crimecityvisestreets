// Floating world markers (beacons, icon sprites, labels) shared by the city
// landmarks, vehicle pickup markers, tutorial targets and mission guidance.

import * as THREE from 'three';

const ICON_CACHE = new Map();

function drawGlyph(ctx, kind) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (kind === 'car') {
    ctx.beginPath();
    ctx.roundRect(30, 48, 68, 26, 8);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(40, 48);
    ctx.lineTo(50, 32);
    ctx.lineTo(78, 32);
    ctx.lineTo(88, 48);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(43, 78, 8, 0, Math.PI * 2);
    ctx.arc(85, 78, 8, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'parachute') {
    ctx.beginPath();
    ctx.arc(64, 54, 36, Math.PI, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(28, 54);
    ctx.quadraticCurveTo(42, 38, 54, 54);
    ctx.quadraticCurveTo(64, 38, 74, 54);
    ctx.quadraticCurveTo(86, 38, 100, 54);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(34, 60);
    ctx.lineTo(58, 94);
    ctx.moveTo(94, 60);
    ctx.lineTo(70, 94);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(64, 98, 6, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'exit') {
    ctx.beginPath();
    ctx.moveTo(38, 28);
    ctx.lineTo(38, 100);
    ctx.moveTo(38, 28);
    ctx.lineTo(74, 28);
    ctx.lineTo(74, 48);
    ctx.moveTo(38, 100);
    ctx.lineTo(74, 100);
    ctx.lineTo(74, 80);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(58, 64);
    ctx.lineTo(98, 64);
    ctx.moveTo(84, 50);
    ctx.lineTo(98, 64);
    ctx.lineTo(84, 78);
    ctx.stroke();
  } else if (kind === 'target') {
    ctx.beginPath();
    ctx.arc(64, 64, 32, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(64, 20);
    ctx.lineTo(64, 42);
    ctx.moveTo(64, 86);
    ctx.lineTo(64, 108);
    ctx.moveTo(20, 64);
    ctx.lineTo(42, 64);
    ctx.moveTo(86, 64);
    ctx.lineTo(108, 64);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(64, 64, 8, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'safe') {
    ctx.beginPath();
    ctx.moveTo(28, 62);
    ctx.lineTo(64, 30);
    ctx.lineTo(100, 62);
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(38, 60, 52, 40, 4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(64, 70);
    ctx.lineTo(64, 90);
    ctx.moveTo(54, 80);
    ctx.lineTo(74, 80);
    ctx.stroke();
  } else if (kind === 'garage') {
    ctx.beginPath();
    ctx.moveTo(26, 58);
    ctx.lineTo(64, 30);
    ctx.lineTo(102, 58);
    ctx.stroke();
    ctx.strokeRect(36, 58, 56, 42);
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(38, 68 + i * 11);
      ctx.lineTo(90, 68 + i * 11);
      ctx.stroke();
    }
  } else if (kind === 'mission') {
    ctx.beginPath();
    ctx.moveTo(64, 24);
    ctx.lineTo(80, 48);
    ctx.lineTo(106, 56);
    ctx.lineTo(88, 76);
    ctx.lineTo(92, 102);
    ctx.lineTo(64, 88);
    ctx.lineTo(36, 102);
    ctx.lineTo(40, 76);
    ctx.lineTo(22, 56);
    ctx.lineTo(48, 48);
    ctx.closePath();
    ctx.stroke();
  } else if (kind === 'arrow') {
    ctx.beginPath();
    ctx.moveTo(36, 38);
    ctx.lineTo(64, 70);
    ctx.lineTo(92, 38);
    ctx.moveTo(36, 64);
    ctx.lineTo(64, 96);
    ctx.lineTo(92, 64);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(64, 64, 30, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(64, 44);
    ctx.lineTo(64, 84);
    ctx.moveTo(44, 64);
    ctx.lineTo(84, 64);
    ctx.stroke();
  }
}

export function makeIconTexture(kind, color = '#4cecff') {
  const key = `${kind}|${color}`;
  if (ICON_CACHE.has(key)) return ICON_CACHE.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  ctx.beginPath();
  ctx.arc(64, 64, 54, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(12, 10, 34, 0.9)';
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#fff8ee';
  ctx.fillStyle = '#fff8ee';
  drawGlyph(ctx, kind);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  ICON_CACHE.set(key, tex);
  return tex;
}

export function makeIconSprite(kind, color = '#4cecff', scale = 1.0) {
  const mat = new THREE.SpriteMaterial({
    map: makeIconTexture(kind, color),
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.15 * scale, 1.15 * scale, 1);
  sprite.renderOrder = 16;
  return sprite;
}

export function makeMarkerLabel(text, sub = '', color = '#4cecff') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 176;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const draw = (main, subText, hex) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(10, 8, 32, 0.88)';
    ctx.strokeStyle = hex;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.roundRect(12, 14, 488, 148, 30);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff8ee';
    let mainSize = 52;
    ctx.font = `900 ${mainSize}px "Trebuchet MS", "Segoe UI", sans-serif`;
    while (mainSize > 22 && ctx.measureText(main).width > 464) {
      mainSize -= 2;
      ctx.font = `900 ${mainSize}px "Trebuchet MS", "Segoe UI", sans-serif`;
    }
    ctx.fillText(main, 256, subText ? 66 : 88);
    if (subText) {
      ctx.fillStyle = hex;
      let subSize = 30;
      ctx.font = `800 ${subSize}px "Trebuchet MS", "Segoe UI", sans-serif`;
      while (subSize > 14 && ctx.measureText(subText).width > 464) {
        subSize -= 1;
        ctx.font = `800 ${subSize}px "Trebuchet MS", "Segoe UI", sans-serif`;
      }
      ctx.fillText(subText, 256, 122);
    }
    tex.needsUpdate = true;
  };
  draw(text, sub, color);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(4.6, 1.58, 1);
  sprite.renderOrder = 18;
  sprite.userData.texture = tex;
  sprite.userData.redraw = (main, subText) => draw(main, subText ?? '', color);
  return sprite;
}

export class WorldBeacon {
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.kind = opts.kind || 'arrow';
    this.color = opts.color || '#4cecff';
    this.labelText = opts.label || '';
    this.subText = opts.sub || '';
    this.showLabel = opts.showLabel !== false;
    this.group = new THREE.Group();
    this.group.position.set(opts.x || 0, 0, opts.z || 0);
    this.group.name = `beacon-${this.kind}`;

    const hex = parseInt(this.color.replace('#', ''), 16);
    this.hex = hex;
    this.ringMat = new THREE.MeshBasicMaterial({
      color: hex, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.22, 36), this.ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.09;
    ring.renderOrder = 5;
    this.group.add(ring);
    this.ring = ring;

    this.beamMat = new THREE.MeshBasicMaterial({
      color: hex, transparent: true, opacity: 0.15, depthWrite: false, side: THREE.DoubleSide,
    });
    const height = opts.height || 7;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.75, height, 18, 1, true), this.beamMat);
    beam.position.y = height / 2 + 0.1;
    beam.renderOrder = 4;
    this.group.add(beam);
    this.beam = beam;

    this.icon = makeIconSprite(this.kind, this.color, opts.iconScale || 1.05);
    this.icon.position.y = Math.max(3.4, height - 1.6);
    this.group.add(this.icon);

    this.label = null;
    if (this.showLabel && this.labelText) {
      this.label = makeMarkerLabel(this.labelText, this.subText, this.color);
      this.label.position.y = this.icon.position.y + 1.45;
      this.group.add(this.label);
    }
    this.baseY = this.icon.position.y;
    this.phase = opts.phase ?? Math.random() * 6.28;
    scene.add(this.group);
  }

  setPosition(x, z) {
    this.group.position.x = x;
    this.group.position.z = z;
  }

  setText(text, sub) {
    if (!this.label) return;
    this.labelText = text;
    this.subText = sub || '';
    this.label.userData.redraw?.(text, sub || '');
  }

  setKind(kind, color) {
    if (this.kind === kind && this.color === color) return;
    this.kind = kind;
    if (color && color !== this.color) {
      this.color = color;
      this.hex = parseInt(color.replace('#', ''), 16);
      this.ringMat.color.setHex(this.hex);
      this.beamMat.color.setHex(this.hex);
    }
    this.group.remove(this.icon);
    this.icon.material.dispose();
    this.icon = makeIconSprite(kind, this.color, 1.05);
    this.icon.position.y = this.baseY;
    this.group.add(this.icon);
  }

  setVisible(v) {
    this.group.visible = !!v;
  }

  update(dt, now) {
    const pulse = 1 + Math.sin(now * 3.2 + this.phase) * 0.08;
    this.ring.scale.setScalar(pulse);
    this.ring.rotation.z += dt * 0.8;
    this.beamMat.opacity = 0.12 + (Math.sin(now * 2.8 + this.phase) + 1) * 0.05;
    this.icon.position.y = this.baseY + Math.sin(now * 2.4 + this.phase) * 0.18;
    if (this.label) this.label.position.y = this.icon.position.y + 1.45;
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (o.material.map && o.material.map !== ICON_CACHE.get(`${this.kind}|${this.color}`)) {
          // Only label textures are owned per beacon; icon textures are cached.
          if (o === this.label) o.material.map.dispose();
        }
        o.material.dispose();
      }
    });
  }
}
