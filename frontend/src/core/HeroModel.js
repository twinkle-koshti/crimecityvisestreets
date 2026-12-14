import * as THREE from 'three';
import { dampAngle, clamp } from './mathUtils.js';
import { HealthBar } from './HealthBar.js';

// One box geometry is shared by every body part of every hero (scale is per-mesh).
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

const ONE_SHOT_DURATION = { attack: 0.32, shoot: 0.3, special: 0.5, hurt: 0.32 };

// Original superhero built only from Three.js primitives.
// Faces +Z. Origin at the feet.
export class HeroModel {
  constructor(palette, { healthBar = false } = {}) {
    this.palette = palette;
    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.group.add(this.body);

    // Materials are created once per hero and reused by every part.
    this.mats = {
      suit: new THREE.MeshStandardMaterial({ color: palette.suit, roughness: 0.55, metalness: 0.15 }),
      trim: new THREE.MeshStandardMaterial({ color: palette.trim, roughness: 0.7, metalness: 0.3 }),
      accent: new THREE.MeshStandardMaterial({ color: palette.accent, roughness: 0.4, metalness: 0.2 }),
      energy: new THREE.MeshStandardMaterial({
        color: palette.energy,
        emissive: palette.energy,
        emissiveIntensity: 1.1,
        roughness: 0.25,
      }),
      cape: new THREE.MeshStandardMaterial({ color: palette.accent, roughness: 0.8, side: THREE.DoubleSide }),
    };

    const box = (w, h, d, mat, x = 0, y = 0, z = 0) => {
      const mesh = new THREE.Mesh(UNIT_BOX, mat);
      mesh.scale.set(w, h, d);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      return mesh;
    };

    // --- Torso, belt, emblem, cape ---
    this.body.add(box(0.62, 0.62, 0.36, this.mats.suit, 0, 1.33, 0));
    this.body.add(box(0.56, 0.1, 0.34, this.mats.trim, 0, 1.0, 0));
    this.body.add(box(0.2, 0.18, 0.05, this.mats.energy, 0, 1.42, 0.2));
    this.cape = box(0.54, 0.72, 0.04, this.mats.cape, 0, 1.28, -0.21);
    this.cape.rotation.x = 0.14;
    this.body.add(this.cape);

    // --- Head with glowing visor ---
    this.head = new THREE.Group();
    this.head.position.set(0, 1.82, 0);
    this.head.add(box(0.34, 0.34, 0.34, this.mats.suit));
    this.head.add(box(0.3, 0.09, 0.06, this.mats.energy, 0, 0.02, 0.18));
    this.body.add(this.head);

    // --- Arms: shoulder group -> forearm -> fist ---
    const buildArm = (side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.43, 1.56, 0);
      const upper = box(0.16, 0.46, 0.16, this.mats.suit, 0, -0.23, 0);
      shoulder.add(upper);
      const elbow = new THREE.Group();
      elbow.position.set(0, -0.46, 0);
      elbow.add(box(0.14, 0.4, 0.14, this.mats.suit, 0, -0.2, 0));
      elbow.add(box(0.17, 0.15, 0.17, this.mats.trim, 0, -0.44, 0)); // fist
      shoulder.add(elbow);
      this.body.add(shoulder);
      return { shoulder, elbow };
    };
    this.armL = buildArm(-1);
    this.armR = buildArm(1);

    // --- Legs: hip group -> shin -> boot ---
    const buildLeg = (side) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.17, 0.98, 0);
      hip.add(box(0.2, 0.5, 0.22, this.mats.suit, 0, -0.25, 0));
      const knee = new THREE.Group();
      knee.position.set(0, -0.5, 0);
      knee.add(box(0.17, 0.38, 0.19, this.mats.trim, 0, -0.19, 0));
      knee.add(box(0.2, 0.12, 0.32, this.mats.trim, 0, -0.44, 0.05)); // boot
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

    if (healthBar) {
      this.healthBar = new HealthBar(1.1);
      this.healthBar.group.position.set(0, 2.35, 0);
      this.group.add(this.healthBar.group);
    }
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
    let armLZ = 0.09;
    let armRZ = -0.09;
    let elbowBend = this.locomotion === 'run' ? -0.9 : this.locomotion === 'walk' ? -0.35 : -0.12;
    let bodyLean = this.locomotion === 'run' ? 0.13 : this.locomotion === 'walk' ? 0.05 : 0;
    let bob = 0;

    if (this.locomotion === 'jump') {
      legLX = -0.55;
      legRX = 0.35;
      armLX = -0.7;
      armRX = -0.7;
      bodyLean = 0.06;
    } else if (this.locomotion === 'walk' || this.locomotion === 'run') {
      bob = Math.abs(Math.sin(this.phase)) * (this.locomotion === 'run' ? 0.09 : 0.04);
    } else if (!this.dead) {
      // Idle breathing.
      bob = Math.sin(this.time * 1.6) * 0.02;
      armLX = Math.sin(this.time * 1.6) * 0.05;
      armRX = -armLX;
    }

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
      } else if (this.oneShot.name === 'shoot') {
        armLX = -1.45 * pulse - 0.1;
        armRX = -1.45 * pulse - 0.1;
        elbowBend = -0.05;
      } else if (this.oneShot.name === 'special') {
        armLZ = 0.09 + 1.1 * pulse;
        armRZ = -0.09 - 1.1 * pulse;
        armLX = armRX = -0.35;
        this.mats.energy.emissiveIntensity = 1.1 + 2.2 * pulse;
      } else if (this.oneShot.name === 'hurt') {
        bodyLean = -0.4 * pulse;
      }
      if (this.oneShot.t >= this.oneShot.dur) {
        this.oneShot = null;
        this.body.rotation.y = 0;
      }
    }

    if (this.dead) {
      bodyLean = -Math.PI / 2;
      bob = -0.15;
    }

    const P = this.parts || (this.parts = {});
    P.legLX = dampAngle(P.legLX ?? 0, legLX, 18, dt);
    P.legRX = dampAngle(P.legRX ?? 0, legRX, 18, dt);
    P.armLX = dampAngle(P.armLX ?? 0, armLX, 16, dt);
    P.armRX = dampAngle(P.armRX ?? 0, armRX, 26, dt);
    P.armLZ = dampAngle(P.armLZ ?? 0.09, armLZ, 14, dt);
    P.armRZ = dampAngle(P.armRZ ?? -0.09, armRZ, 14, dt);
    P.elbow = dampAngle(P.elbow ?? -0.12, elbowBend, 16, dt);
    P.lean = dampAngle(P.lean ?? 0, bodyLean, 10, dt);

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

    // Constant gentle energy pulse + damage flash decay.
    this.mats.energy.emissiveIntensity = 1.05 + Math.sin(this.time * 4) * 0.15;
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
    this.group.traverse((o) => {
      if (o.isMesh && o.geometry !== UNIT_BOX) o.geometry.dispose();
    });
  }
}
