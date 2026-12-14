import * as THREE from 'three';
import { dampAngle, clamp } from './mathUtils.js';
import { HealthBar } from './HealthBar.js';

// Shared primitive geometries (unit-ish sizes scaled per part) so every hero
// stays cheap to render. They live for the whole page and are never disposed.
const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.SphereGeometry(1, 16, 12),
  sphereLow: new THREE.SphereGeometry(1, 10, 8),
  // radius 0.5, length 1 => total height 2 before scaling
  capsule: new THREE.CapsuleGeometry(0.5, 1, 4, 10),
  cone: new THREE.ConeGeometry(1, 1, 10),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
  torus: new THREE.TorusGeometry(1, 0.28, 8, 20),
  smile: new THREE.TorusGeometry(1, 0.2, 6, 12, Math.PI),
  crescent: new THREE.TorusGeometry(1, 0.24, 6, 14, Math.PI * 1.3),
};

const ONE_SHOT_DURATION = { attack: 0.32, shoot: 0.3, special: 0.5, hurt: 0.32 };

// Original cartoon superhero built from Three.js primitives.
// Faces +Z. Origin at the feet. Each CONFIG.heroes entry (blaze / volt / nova)
// gets its own palette, hair/headgear, chest emblem and silhouette details.
export class HeroModel {
  constructor(palette, { healthBar = false } = {}) {
    const p = palette || {};
    const id = p.id || 'blaze';
    this.id = id;
    this.palette = p;
    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.group.add(this.body);

    const c = {
      suit: p.suit ?? 0xff6a1a,
      accent: p.accent ?? 0xffb347,
      trim: p.trim ?? 0x2b2f36,
      energy: p.energy ?? p.accent ?? 0xffa040,
      secondary: p.secondary ?? p.accent ?? 0xc9300f,
      skin: p.skin ?? 0xf1c6a0,
      hair: p.hair ?? 0x3a1b12,
      eye: p.eye ?? 0x2a1608,
    };
    const skinShade = new THREE.Color(c.skin).multiplyScalar(0.86).getHex();

    this.mats = {
      suit: new THREE.MeshStandardMaterial({ color: c.suit, roughness: 0.5, metalness: 0.12 }),
      trim: new THREE.MeshStandardMaterial({ color: c.trim, roughness: 0.62, metalness: 0.28 }),
      accent: new THREE.MeshStandardMaterial({ color: c.accent, roughness: 0.38, metalness: 0.18 }),
      secondary: new THREE.MeshStandardMaterial({ color: c.secondary, roughness: 0.5, metalness: 0.15 }),
      energy: new THREE.MeshStandardMaterial({
        color: c.energy,
        emissive: c.energy,
        emissiveIntensity: 1.1,
        roughness: 0.25,
      }),
      cape: new THREE.MeshStandardMaterial({
        color: c.secondary,
        roughness: 0.8,
        metalness: 0.05,
        side: THREE.DoubleSide,
      }),
      skin: new THREE.MeshStandardMaterial({ color: c.skin, roughness: 0.68, metalness: 0.02 }),
      skinShade: new THREE.MeshStandardMaterial({ color: skinShade, roughness: 0.7 }),
      hair: new THREE.MeshStandardMaterial({ color: c.hair, roughness: 0.62, metalness: 0.05 }),
      white: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x1a141f, roughness: 0.6 }),
      iris: new THREE.MeshStandardMaterial({
        color: c.eye,
        emissive: c.eye,
        emissiveIntensity: 0.25,
        roughness: 0.35,
      }),
      highlight: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    };

    const part = (geo, mat, sx, sy, sz, x = 0, y = 0, z = 0, cast = true) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.scale.set(sx, sy, sz);
      mesh.position.set(x, y, z);
      mesh.castShadow = cast;
      return mesh;
    };
    const M = this.mats;

    // --- Torso: athletic capsule chest, shoulder caps, belt ---
    this.body.add(part(GEO.capsule, M.suit, 0.6, 0.31, 0.4, 0, 1.32, 0));
    this.body.add(part(GEO.sphere, M.suit, 0.31, 0.2, 0.21, 0, 1.46, 0.03));
    this.body.add(part(GEO.cyl, M.trim, 0.25, 0.075, 0.2, 0, 1.04, 0));
    this.body.add(part(GEO.box, M.accent, 0.12, 0.085, 0.05, 0, 1.04, 0.185, false));
    if (id === 'blaze') {
      this.body.add(part(GEO.sphere, M.energy, 0.036, 0.036, 0.03, 0, 1.04, 0.212, false));
    } else if (id === 'volt') {
      this.body.add(part(GEO.box, M.secondary, 0.075, 0.022, 0.028, 0.008, 1.04, 0.212, false));
      const bolt2 = part(GEO.box, M.secondary, 0.05, 0.02, 0.028, -0.012, 1.04, 0.212, false);
      bolt2.rotation.z = -0.7;
      this.body.add(bolt2);
    } else {
      this.body.add(part(GEO.sphere, M.energy, 0.032, 0.032, 0.028, 0, 1.04, 0.212, false));
    }
    // Hip shorts
    this.body.add(part(GEO.capsule, M.trim, 0.5, 0.13, 0.34, 0, 0.99, 0));
    // Shoulder pads
    this.body.add(part(GEO.sphere, M.accent, 0.15, 0.135, 0.155, -0.35, 1.53, 0));
    this.body.add(part(GEO.sphere, M.accent, 0.15, 0.135, 0.155, 0.35, 1.53, 0));

    // --- Chest emblem ---
    const emblem = new THREE.Group();
    emblem.position.set(0, 1.38, 0.238);
    this.body.add(emblem);
    if (id === 'blaze') {
      const f1 = part(GEO.cone, M.secondary, 0.105, 0.17, 0.04, 0, 0.0, 0, false);
      emblem.add(f1);
      emblem.add(part(GEO.sphere, M.secondary, 0.085, 0.075, 0.035, 0, -0.065, 0, false));
      const f2 = part(GEO.cone, M.energy, 0.06, 0.13, 0.045, 0, 0.015, 0.012, false);
      emblem.add(f2);
      emblem.add(part(GEO.sphere, M.energy, 0.045, 0.042, 0.03, 0, -0.05, 0.02, false));
      const f3 = part(GEO.cone, M.accent, 0.045, 0.09, 0.03, -0.075, -0.02, 0, false);
      f3.rotation.z = 0.45;
      emblem.add(f3);
      const f4 = part(GEO.cone, M.accent, 0.045, 0.09, 0.03, 0.075, -0.02, 0, false);
      f4.rotation.z = -0.45;
      emblem.add(f4);
    } else if (id === 'volt') {
      const b1 = part(GEO.box, M.energy, 0.075, 0.028, 0.035, 0.012, 0.06, 0, false);
      b1.rotation.z = -0.6;
      const b2 = part(GEO.box, M.energy, 0.105, 0.03, 0.035, -0.012, 0.0, 0.012, false);
      b2.rotation.z = 0.65;
      const b3 = part(GEO.box, M.secondary, 0.068, 0.026, 0.035, 0.014, -0.062, 0, false);
      b3.rotation.z = -0.6;
      emblem.add(b1, b2, b3);
    } else {
      const arc = part(GEO.crescent, M.energy, 0.088, 0.088, 0.035, -0.01, 0, 0, false);
      arc.rotation.z = 1.05;
      emblem.add(arc);
      emblem.add(part(GEO.sphere, M.accent, 0.032, 0.032, 0.028, 0.035, 0.015, 0.03, false));
      emblem.add(part(GEO.sphere, M.highlight, 0.012, 0.012, 0.012, -0.055, 0.065, 0.035, false));
    }

    // --- Back silhouette pieces ---
    this.capeGroup = null;
    this.scarf = null;
    if (id === 'nova') {
      const cape = new THREE.Group();
      cape.position.set(0, 1.57, -0.16);
      const top = part(GEO.box, M.cape, 0.52, 0.62, 0.035, 0, -0.31, -0.02);
      top.rotation.x = 0.1;
      const low = part(GEO.box, M.cape, 0.63, 0.58, 0.035, 0, -0.79, -0.075);
      low.rotation.x = 0.18;
      const hem = part(GEO.box, M.accent, 0.65, 0.06, 0.04, 0, -1.08, -0.135);
      hem.rotation.x = 0.18;
      cape.add(top, low, hem);
      // Cosmic specks on the back of the cape (the usual third-person view).
      cape.add(part(GEO.sphere, M.energy, 0.028, 0.028, 0.02, 0.14, -0.46, -0.06, false));
      cape.add(part(GEO.sphere, M.accent, 0.022, 0.022, 0.018, -0.14, -0.68, -0.115, false));
      cape.add(part(GEO.sphere, M.energy, 0.032, 0.032, 0.02, 0.09, -0.9, -0.145, false));
      cape.add(part(GEO.sphere, M.highlight, 0.012, 0.012, 0.012, -0.18, -0.52, -0.065, false));
      this.capeGroup = cape;
      this.body.add(cape);
    }
    if (id === 'blaze') {
      const scarfRing = part(GEO.torus, M.secondary, 0.24, 0.24, 0.5, 0, 1.66, 0.01);
      scarfRing.rotation.x = Math.PI / 2;
      this.body.add(scarfRing);
      const scarfRing2 = part(GEO.torus, M.accent, 0.205, 0.205, 0.42, 0, 1.69, 0.01);
      scarfRing2.rotation.x = Math.PI / 2;
      this.body.add(scarfRing2);
      const scarf = new THREE.Group();
      scarf.position.set(0.1, 1.66, -0.19);
      const tail = part(GEO.box, M.secondary, 0.16, 0.44, 0.05, 0, -0.2, -0.03);
      tail.rotation.x = 0.16;
      const tail2 = part(GEO.box, M.accent, 0.115, 0.3, 0.045, -0.11, -0.14, -0.02);
      tail2.rotation.x = 0.12;
      tail2.rotation.z = -0.15;
      scarf.add(tail, tail2);
      scarf.add(part(GEO.sphere, M.energy, 0.045, 0.05, 0.03, -0.02, -0.42, -0.09, false));
      this.scarf = scarf;
      this.body.add(scarf);
    }

    // --- Head, expressive face and hair/headgear ---
    this.head = new THREE.Group();
    this.head.position.set(0, 1.84, 0);
    this.body.add(this.head);
    // Neck
    this.head.add(part(GEO.cyl, M.skin, 0.095, 0.14, 0.095, 0, -0.13, 0));
    // Skull
    this.head.add(part(GEO.sphere, M.skin, 0.24, 0.255, 0.235, 0, 0.02, 0));
    // Ears
    const earL = part(GEO.sphereLow, M.skin, 0.045, 0.065, 0.04, -0.24, 0.0, 0);
    const earR = earL.clone();
    earR.position.x = 0.24;
    this.head.add(earL, earR);

    // Eyes (groups so blinking can squash them vertically)
    const makeEye = (side) => {
      const eye = new THREE.Group();
      eye.position.set(side * 0.095, 0.055, 0.198);
      eye.add(part(GEO.sphere, M.white, 0.062, 0.075, 0.038, 0, 0, 0.012, false));
      eye.add(part(GEO.sphere, M.iris, 0.034, 0.043, 0.02, 0, 0, 0.043, false));
      eye.add(part(GEO.sphere, M.dark, 0.017, 0.022, 0.012, 0, 0, 0.056, false));
      eye.add(part(GEO.sphereLow, M.highlight, 0.009, 0.01, 0.007, 0.014, 0.02, 0.063, false));
      this.head.add(eye);
      return eye;
    };
    this.eyeL = makeEye(-1);
    this.eyeR = makeEye(1);

    // Brows (rotate for expressions)
    this._browBase = 0.14;
    this.browL = part(GEO.box, M.dark, 0.088, 0.022, 0.028, -0.095, 0.143, 0.214, false);
    this.browL.rotation.z = -this._browBase;
    this.browR = part(GEO.box, M.dark, 0.088, 0.022, 0.028, 0.095, 0.143, 0.214, false);
    this.browR.rotation.z = this._browBase;
    this.head.add(this.browL, this.browR);

    // Nose + smile
    this.head.add(part(GEO.sphereLow, M.skinShade, 0.032, 0.028, 0.036, 0, -0.008, 0.236, false));
    this.mouth = part(GEO.smile, M.dark, 0.062, 0.05, 0.035, 0, -0.088, 0.218, false);
    this.mouth.rotation.z = Math.PI;
    this.head.add(this.mouth);

    if (id === 'blaze') this._buildBlazeHead(part);
    else if (id === 'volt') this._buildVoltHead(part);
    else this._buildNovaHead(part);

    // --- Arms: shoulder group -> forearm -> glove ---
    const buildArm = (side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.37, 1.5, 0);
      shoulder.add(part(GEO.capsule, M.suit, 0.26, 0.2, 0.26, 0, -0.18, 0));
      const elbow = new THREE.Group();
      elbow.position.set(0, -0.36, 0);
      elbow.add(part(GEO.capsule, M.suit, 0.24, 0.19, 0.24, 0, -0.16, 0));
      // Bracer / cuff
      const cuffMat = id === 'volt' ? M.accent : M.accent;
      elbow.add(part(GEO.cyl, cuffMat, 0.135, 0.11, 0.135, 0, -0.2, 0));
      // Glove
      elbow.add(part(GEO.sphere, M.accent, 0.13, 0.125, 0.14, 0, -0.39, 0));
      if (id === 'nova') {
        elbow.add(part(GEO.sphere, M.energy, 0.026, 0.026, 0.02, 0, -0.36, 0.11, false));
      }
      shoulder.add(elbow);
      this.body.add(shoulder);
      return { shoulder, elbow };
    };
    this.armL = buildArm(-1);
    this.armR = buildArm(1);

    // --- Legs: hip group -> knee -> boot ---
    const buildLeg = (side) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.16, 0.98, 0);
      hip.add(part(GEO.capsule, M.suit, 0.3, 0.24, 0.32, 0, -0.22, 0));
      const knee = new THREE.Group();
      knee.position.set(0, -0.45, 0);
      knee.add(part(GEO.capsule, M.suit, 0.26, 0.22, 0.28, 0, -0.21, 0));
      // Knee pad
      knee.add(part(GEO.sphere, M.accent, 0.105, 0.095, 0.105, 0, 0.0, 0.05));
      // Boot cuff + rounded boot
      knee.add(part(GEO.cyl, M.accent, 0.138, 0.07, 0.145, 0, -0.3, 0));
      knee.add(part(GEO.sphere, M.trim, 0.18, 0.115, 0.275, 0, -0.42, 0.065));
      hip.add(knee);
      this.body.add(hip);
      return { hip, knee };
    };
    this.legL = buildLeg(-1);
    this.legR = buildLeg(1);

    // --- Animation state ---
    this.locomotion = 'idle';
    this.oneShot = null;
    this.phase = 0;
    this.time = Math.random() * 10;
    this.flashTimer = 0;
    this.dead = false;
    this.blinkTimer = 1.5 + Math.random() * 3;
    this.blinkT = 0;

    if (id === 'volt') {
      // Slightly longer legs / nimble scout stance.
      this.group.scale.setScalar(1.0);
    }

    if (healthBar) {
      this.healthBar = new HealthBar(1.1);
      this.healthBar.group.position.set(0, 2.6, 0);
      this.group.add(this.healthBar.group);
    }
  }

  _buildBlazeHead(part) {
    const M = this.mats;
    // Swept-up flame quiff: dark auburn base with glowing ember tips.
    const cap = part(GEO.sphere, M.hair, 0.245, 0.135, 0.23, 0, 0.2, -0.03);
    this.head.add(cap);
    const quiff = [
      [M.hair, 0.15, 0.32, 0.16, 0.0, 0.36, -0.02, -0.35, -0.05],
      [M.hair, 0.11, 0.26, 0.13, -0.11, 0.32, 0.0, -0.15, 0.35],
      [M.accent, 0.1, 0.28, 0.12, 0.105, 0.34, 0.04, -0.45, -0.35],
      [M.hair, 0.09, 0.22, 0.11, 0.03, 0.3, -0.13, 0.35, -0.1],
      [M.hair, 0.075, 0.17, 0.09, -0.06, 0.28, 0.09, -0.55, 0.15],
      [M.energy, 0.055, 0.19, 0.065, 0.05, 0.47, 0.06, -0.4, -0.25],
      [M.accent, 0.05, 0.15, 0.06, -0.05, 0.42, 0.08, -0.5, 0.22],
    ];
    for (const [mat, sx, sy, sz, x, y, z, rx, rz] of quiff) {
      const cone = part(GEO.cone, mat, sx, sy, sz, x, y, z);
      cone.rotation.x = rx;
      cone.rotation.z = rz;
      this.head.add(cone);
    }
    // Sideburns
    this.head.add(part(GEO.box, M.hair, 0.036, 0.13, 0.09, -0.236, 0.02, 0.03));
    this.head.add(part(GEO.box, M.hair, 0.036, 0.13, 0.09, 0.236, 0.02, 0.03));
  }

  _buildVoltHead(part) {
    const M = this.mats;
    // Swept-back storm spikes
    const cap = part(GEO.sphere, M.hair, 0.24, 0.14, 0.23, 0, 0.205, -0.025);
    this.head.add(cap);
    const spikes = [
      [M.hair, 0.085, 0.3, 0.1, 0.0, 0.36, -0.07, 0.45, 0.0],
      [M.hair, 0.075, 0.25, 0.09, -0.12, 0.32, -0.05, 0.4, 0.42],
      [M.hair, 0.075, 0.25, 0.09, 0.12, 0.32, -0.05, 0.4, -0.42],
      [M.accent, 0.05, 0.24, 0.06, -0.05, 0.35, 0.02, 0.1, 0.14],
      [M.accent, 0.05, 0.22, 0.06, 0.07, 0.34, 0.03, 0.15, -0.2],
      [M.hair, 0.06, 0.2, 0.08, 0.03, 0.3, -0.16, 0.85, 0.0],
    ];
    for (const [mat, sx, sy, sz, x, y, z, rx, rz] of spikes) {
      const cone = part(GEO.cone, mat, sx, sy, sz, x, y, z);
      cone.rotation.x = rx;
      cone.rotation.z = rz;
      this.head.add(cone);
    }
    // Storm goggles pushed up on the forehead
    const strap = part(GEO.torus, M.trim, 0.21, 0.21, 0.34, 0, 0.205, 0);
    strap.rotation.x = Math.PI / 2;
    this.head.add(strap);
    for (const side of [-1, 1]) {
      const rim = part(GEO.cyl, M.trim, 0.08, 0.05, 0.08, side * 0.088, 0.205, 0.158);
      rim.rotation.x = Math.PI / 2;
      const lens = part(GEO.cyl, M.energy, 0.06, 0.062, 0.06, side * 0.088, 0.205, 0.176);
      lens.rotation.x = Math.PI / 2;
      this.head.add(rim, lens);
    }
    // Small lightning-bolt ear clips
    for (const side of [-1, 1]) {
      const clip = part(GEO.box, M.secondary, 0.03, 0.075, 0.025, side * 0.25, 0.02, 0.02);
      clip.rotation.z = side * 0.35;
      this.head.add(clip);
    }
  }

  _buildNovaHead(part) {
    const M = this.mats;
    // Cosmic hood behind the face + rim framing it
    this.head.add(part(GEO.sphere, M.secondary, 0.31, 0.33, 0.26, 0, 0.06, -0.09));
    const rim = part(GEO.torus, M.secondary, 0.255, 0.275, 0.3, 0, 0.03, 0.1);
    this.head.add(rim);
    // Soft lavender fringe under the hood
    this.head.add(part(GEO.sphere, M.hair, 0.105, 0.07, 0.075, -0.085, 0.19, 0.12));
    this.head.add(part(GEO.sphere, M.hair, 0.1, 0.075, 0.08, 0.015, 0.2, 0.135));
    this.head.add(part(GEO.sphere, M.hair, 0.095, 0.07, 0.075, 0.11, 0.185, 0.11));
    this.head.add(part(GEO.sphere, M.hair, 0.06, 0.16, 0.085, -0.2, 0.05, 0.06));
    this.head.add(part(GEO.sphere, M.hair, 0.06, 0.16, 0.085, 0.2, 0.05, 0.06));
    // Crescent crest + tiny star on the hood
    const crest = part(GEO.crescent, M.energy, 0.088, 0.088, 0.05, -0.01, 0.3, 0.145);
    crest.rotation.z = 1.05;
    this.head.add(crest);
    this.head.add(part(GEO.sphereLow, M.accent, 0.026, 0.026, 0.022, 0.065, 0.32, 0.16, false));
    // Star specks on the hood sides
    this.head.add(part(GEO.sphereLow, M.energy, 0.02, 0.02, 0.018, -0.2, 0.2, 0.09, false));
    this.head.add(part(GEO.sphereLow, M.accent, 0.017, 0.017, 0.016, 0.22, 0.14, 0.05, false));
  }

  setLocomotion(name) {
    this.locomotion = name;
  }

  // One-shot actions: 'attack' | 'shoot' | 'special' | 'hurt'
  play(name) {
    if (!ONE_SHOT_DURATION[name] || this.dead) return;
    this.oneShot = { name, t: 0, dur: ONE_SHOT_DURATION[name] };
    if (name === 'hurt') this.flashTimer = 0.3;
  }

  // Triggered by network animation strings from remote players.
  applyNetworkAnim(anim) {
    if (anim === 'idle' || anim === 'walk' || anim === 'run' || anim === 'jump') {
      this.setLocomotion(anim);
    } else if (anim === 'attack' || anim === 'shoot' || anim === 'special' || anim === 'hurt') {
      if (!this.oneShot || this.oneShot.name !== anim) this.play(anim);
    } else if (anim === 'dead') {
      this.setDead(true);
    }
  }

  setDead(dead) {
    this.dead = dead;
    if (!dead) this.body.rotation.x = 0;
  }

  update(dt) {
    this.time += dt;

    const speed = this.locomotion === 'run' ? 11 : this.locomotion === 'walk' ? 7 : 0;
    this.phase += dt * (speed > 0 ? speed : 2.2);

    // Base pose targets (set fresh each frame, then damped toward).
    const swing = this.locomotion === 'run' ? 0.85 : this.locomotion === 'walk' ? 0.5 : 0;
    let legLX = Math.sin(this.phase) * swing;
    let legRX = -Math.sin(this.phase) * swing;
    let armLX = -Math.sin(this.phase) * swing * 0.8;
    let armRX = Math.sin(this.phase) * swing * 0.8;
    let armLZ = 0.11;
    let armRZ = -0.11;
    let elbowBend = this.locomotion === 'run' ? -0.9 : this.locomotion === 'walk' ? -0.35 : -0.12;
    let bodyLean = this.locomotion === 'run' ? 0.13 : this.locomotion === 'walk' ? 0.05 : 0;
    let bob = 0;
    let headX = 0;
    let headY = 0;
    let headZ = 0;
    let browExpr = 0; // + determined, - worried
    let mouthSquash = 1;
    let capeLift = 0;

    if (this.locomotion === 'jump') {
      legLX = -0.55;
      legRX = 0.35;
      armLX = -0.7;
      armRX = -0.7;
      bodyLean = 0.06;
      headX = -0.08;
      capeLift = 0.25;
    } else if (this.locomotion === 'walk' || this.locomotion === 'run') {
      bob = Math.abs(Math.sin(this.phase)) * (this.locomotion === 'run' ? 0.09 : 0.04);
      headX = -0.05;
      headZ = Math.sin(this.phase) * 0.03;
      capeLift = this.locomotion === 'run' ? 0.4 : 0.16;
    } else if (!this.dead) {
      // Idle breathing + curious look around.
      bob = Math.sin(this.time * 1.6) * 0.02;
      armLX = Math.sin(this.time * 1.6) * 0.05;
      armRX = -armLX;
      headY = Math.sin(this.time * 0.7) * 0.14;
      headZ = Math.sin(this.time * 0.9) * 0.025;
    }

    let specialGlow = 0;
    // One-shot overrides with a sine pulse so the motion eases in and out.
    if (this.oneShot) {
      this.oneShot.t += dt;
      const p = clamp(this.oneShot.t / this.oneShot.dur, 0, 1);
      const pulse = Math.sin(p * Math.PI);
      if (this.oneShot.name === 'attack') {
        armRX = -0.2 - 1.5 * pulse;
        armRZ = -0.05;
        elbowBend = -0.1;
        this.body.rotation.y = -0.28 * pulse;
        headX = 0.12 * pulse;
        headY = 0.18 * pulse;
        browExpr = 0.5 * pulse;
        mouthSquash = 1 + 0.35 * pulse;
        capeLift += 0.18 * pulse;
      } else if (this.oneShot.name === 'shoot') {
        armLX = -1.45 * pulse - 0.1;
        armRX = -1.45 * pulse - 0.1;
        elbowBend = -0.05;
        headX = -0.05;
        browExpr = 0.45 * pulse;
        mouthSquash = 1 + 0.25 * pulse;
      } else if (this.oneShot.name === 'special') {
        armLZ = 0.11 + 1.1 * pulse;
        armRZ = -0.11 - 1.1 * pulse;
        armLX = armRX = -0.35;
        bob = Math.sin(pulse * Math.PI) * 0.12;
        headX = -0.18 * pulse;
        browExpr = 0.55 * pulse;
        mouthSquash = 1 + 0.5 * pulse;
        capeLift += 0.35 * pulse;
        specialGlow = pulse;
      } else if (this.oneShot.name === 'hurt') {
        bodyLean = -0.4 * pulse;
        armLX = -0.3 * pulse;
        armRX = -0.3 * pulse;
        headX = -0.22 * pulse;
        browExpr = -0.65 * pulse;
        mouthSquash = 1 - 0.45 * pulse;
      }
      if (this.oneShot.t >= this.oneShot.dur) {
        this.oneShot = null;
        this.body.rotation.y = 0;
      }
    }

    if (this.dead) {
      bodyLean = -Math.PI / 2;
      bob = -0.15;
      headX = 0;
      browExpr = -0.4;
      mouthSquash = 0.7;
    }

    const P = this.parts || (this.parts = {});
    P.legLX = dampAngle(P.legLX ?? 0, legLX, 18, dt);
    P.legRX = dampAngle(P.legRX ?? 0, legRX, 18, dt);
    P.armLX = dampAngle(P.armLX ?? 0, armLX, 16, dt);
    P.armRX = dampAngle(P.armRX ?? 0, armRX, 26, dt);
    P.armLZ = dampAngle(P.armLZ ?? 0.11, armLZ, 14, dt);
    P.armRZ = dampAngle(P.armRZ ?? -0.11, armRZ, 14, dt);
    P.elbow = dampAngle(P.elbow ?? -0.12, elbowBend, 16, dt);
    P.lean = dampAngle(P.lean ?? 0, bodyLean, 10, dt);
    P.headX = dampAngle(P.headX ?? 0, headX, 14, dt);
    P.headY = dampAngle(P.headY ?? 0, headY, 10, dt);
    P.headZ = dampAngle(P.headZ ?? 0, headZ, 12, dt);
    P.brow = dampAngle(P.brow ?? 0, browExpr, 18, dt);
    P.mouth = dampAngle(P.mouth ?? 1, mouthSquash, 20, dt);
    P.cape = dampAngle(P.cape ?? 0.1, 0.12 + capeLift + Math.sin(this.time * 2.3) * 0.05, 7, dt);

    this.legL.hip.rotation.x = P.legLX;
    this.legR.hip.rotation.x = P.legRX;
    this.legL.knee.rotation.x = Math.min(0, P.legLX) * 0.6;
    this.legR.knee.rotation.x = Math.min(0, P.legRX) * 0.6;
    this.armL.shoulder.rotation.x = P.armLX;
    this.armR.shoulder.rotation.x = P.armRX;
    this.armL.shoulder.rotation.z = P.armLZ;
    this.armR.shoulder.rotation.z = P.armRZ;
    this.armL.elbow.rotation.x = P.elbow;
    this.armR.elbow.rotation.x = P.elbow;
    this.body.rotation.x = P.lean;
    this.body.position.y = bob;

    this.head.rotation.x = P.headX;
    this.head.rotation.y = P.headY;
    this.head.rotation.z = P.headZ;

    // Expressive brows and mouth.
    this.browL.rotation.z = -this._browBase - P.brow * 0.42;
    this.browR.rotation.z = this._browBase + P.brow * 0.42;
    this.mouth.scale.y = 0.05 * P.mouth;
    this.mouth.scale.x = 0.062 * (1 + (P.mouth - 1) * 0.25);

    // Blink.
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkT = 0.15;
      this.blinkTimer = 2 + Math.random() * 3.5;
    }
    let eyeScale = 1;
    if (this.blinkT > 0) {
      this.blinkT = Math.max(0, this.blinkT - dt);
      eyeScale = 1 - 0.88 * Math.sin((this.blinkT / 0.15) * Math.PI);
    }
    if (this.dead) eyeScale = 0.12;
    else if (this.oneShot?.name === 'hurt') eyeScale = Math.min(eyeScale, 0.55);
    this.eyeL.scale.y = eyeScale;
    this.eyeR.scale.y = eyeScale;

    if (this.capeGroup) this.capeGroup.rotation.x = (P.cape - 0.12) * 0.9;
    if (this.scarf) this.scarf.rotation.x = (P.cape - 0.12) * 0.8;

    // Constant gentle energy pulse (plus special boost) and damage flash decay.
    const pulseGlow = 1.05 + Math.sin(this.time * 4) * 0.15;
    this.mats.energy.emissiveIntensity = specialGlow > 0 ? 1.1 + 2.4 * specialGlow : pulseGlow;
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      this.mats.suit.emissive.setHex(0xff2a2a);
      this.mats.suit.emissiveIntensity = this.flashTimer * 4;
    } else if (this.mats.suit.emissiveIntensity !== 0) {
      this.mats.suit.emissive.setHex(0x000000);
      this.mats.suit.emissiveIntensity = 0;
    }

    if (this.healthBar) this.healthBar.group.rotation.set(0, 0, 0);
  }

  billboard(camera) {
    if (this.healthBar) {
      this.healthBar.group.quaternion.copy(camera.quaternion);
    }
  }

  setHealthRatio(ratio) {
    if (this.healthBar) this.healthBar.setRatio(ratio);
  }

  dispose() {
    for (const mat of Object.values(this.mats)) mat.dispose();
    if (this.healthBar) this.healthBar.dispose();
    // Geometries are shared module-level primitives, so only materials are freed.
  }
}
