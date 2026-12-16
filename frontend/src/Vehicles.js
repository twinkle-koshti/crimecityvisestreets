// Drivable city vehicles: sports car, sedan, SUV and motorcycle.
// Arcade handling with collision against the city colliders, neon underglow,
// spinning/steering wheels, headlights, tail lights and a visible driver.

import * as THREE from 'three';
import { clamp, damp } from './geometry.js';
import { makeIconSprite } from './Markers.js';

export const VEHICLE_TYPES = {
  sports: {
    id: 'sports',
    name: 'Neon GT',
    blurb: 'Convertible sports coupe',
    color: 0xff4fa3,
    accent: 0x4cecff,
    maxSpeed: 25,
    reverseSpeed: 8,
    accel: 17,
    brake: 30,
    turnRate: 2.15,
    radius: 1.18,
    length: 4.2,
    wheelRadius: 0.42,
  },
  sedan: {
    id: 'sedan',
    name: 'Ocean Cruiser',
    blurb: 'Comfortable four-door sedan',
    color: 0x2fc7c0,
    accent: 0xffd36b,
    maxSpeed: 20,
    reverseSpeed: 7,
    accel: 12,
    brake: 25,
    turnRate: 1.8,
    radius: 1.2,
    length: 4.35,
    wheelRadius: 0.42,
  },
  suv: {
    id: 'suv',
    name: 'Dune Voyager',
    blurb: 'Rugged beach SUV',
    color: 0xffa24c,
    accent: 0x4cecff,
    maxSpeed: 17.5,
    reverseSpeed: 6.5,
    accel: 10,
    brake: 22,
    turnRate: 1.55,
    radius: 1.24,
    length: 4.4,
    wheelRadius: 0.5,
  },
  motorcycle: {
    id: 'motorcycle',
    name: 'Palm Runner',
    blurb: 'Agile neon street bike',
    color: 0xffd84d,
    accent: 0xff5fc8,
    maxSpeed: 27,
    reverseSpeed: 4.5,
    accel: 20,
    brake: 32,
    turnRate: 2.55,
    radius: 0.72,
    length: 2.3,
    wheelRadius: 0.36,
  },
};

const DRIVER_PALETTES = {
  kestrel: { skin: 0xd8b396, shirt: 0x1c8f86, hair: 0x1b1a22, accent: 0x21d4c4 },
  vesper: { skin: 0x9c6b4a, shirt: 0xa8203c, hair: 0x7a2a1e, accent: 0xff5fc8 },
  mistral: { skin: 0xf0d2bb, shirt: 0x3b3fb8, hair: 0xe8e4f2, accent: 0x4cecff },
};

function makeMeshSet(store) {
  return {
    geo: (g) => {
      store.geometries.push(g);
      return g;
    },
    mat: (m) => {
      store.materials.push(m);
      return m;
    },
  };
}

function makeBox(store, parent, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const geo = store.geo(new THREE.BoxGeometry(w, h, d));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function makeWheel(store, parent, x, y, z, radius, width, isFront) {
  const steerGroup = new THREE.Group();
  steerGroup.position.set(x, y, z);
  parent.add(steerGroup);
  const spin = new THREE.Group();
  steerGroup.add(spin);
  const tireMat = store.mat(new THREE.MeshStandardMaterial({ color: 0x14141c, roughness: 0.85 }));
  const hubMat = store.mat(new THREE.MeshStandardMaterial({ color: 0xdfe3ef, roughness: 0.3, metalness: 0.75 }));
  const tire = new THREE.Mesh(store.geo(new THREE.CylinderGeometry(radius, radius, width, 16)), tireMat);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  spin.add(tire);
  const hub = new THREE.Mesh(store.geo(new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.03, 12)), hubMat);
  hub.rotation.z = Math.PI / 2;
  spin.add(hub);
  // spokes make wheel spin visible
  const spokeMat = store.mat(new THREE.MeshStandardMaterial({ color: 0x2c3142, roughness: 0.5, metalness: 0.4 }));
  const spokeGeo = store.geo(new THREE.BoxGeometry(width + 0.05, radius * 1.55, radius * 0.16));
  const spoke = new THREE.Mesh(spokeGeo, spokeMat);
  spin.add(spoke);
  const spoke2 = new THREE.Mesh(spokeGeo, spokeMat);
  spoke2.rotation.x = Math.PI / 2;
  spin.add(spoke2);
  return { steerGroup, spin, radius, isFront };
}

function buildDriver(store, parent, pal) {
  const g = new THREE.Group();
  const skinMat = store.mat(new THREE.MeshStandardMaterial({ color: pal.skin, roughness: 0.6 }));
  const shirtMat = store.mat(new THREE.MeshStandardMaterial({ color: pal.shirt, roughness: 0.65 }));
  const hairMat = store.mat(new THREE.MeshStandardMaterial({ color: pal.hair, roughness: 0.7 }));
  const darkMat = store.mat(new THREE.MeshStandardMaterial({ color: 0x1c2233, roughness: 0.7 }));
  // torso
  const torso = new THREE.Mesh(store.geo(new THREE.CapsuleGeometry(0.24, 0.36, 4, 10)), shirtMat);
  torso.position.set(0, 0.42, 0);
  torso.castShadow = true;
  g.add(torso);
  // shoulders
  const shoulders = new THREE.Mesh(store.geo(new THREE.BoxGeometry(0.62, 0.16, 0.28)), shirtMat);
  shoulders.position.set(0, 0.6, 0);
  g.add(shoulders);
  // head
  const head = new THREE.Mesh(store.geo(new THREE.SphereGeometry(0.2, 14, 12)), skinMat);
  head.position.set(0, 0.92, 0.02);
  head.castShadow = true;
  g.add(head);
  // nose + eyes
  const noseGeo = store.geo(new THREE.SphereGeometry(0.045, 8, 6));
  const nose = new THREE.Mesh(noseGeo, skinMat);
  nose.position.set(0, 0.9, 0.21);
  g.add(nose);
  const eyeMat = store.mat(new THREE.MeshStandardMaterial({ color: 0x14141c, roughness: 0.4 }));
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(store.geo(new THREE.SphereGeometry(0.032, 8, 6)), eyeMat);
    eye.position.set(s * 0.075, 0.96, 0.185);
    g.add(eye);
  }
  // hair
  const hair = new THREE.Mesh(store.geo(new THREE.SphereGeometry(0.215, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56)), hairMat);
  hair.position.set(0, 0.97, -0.01);
  hair.rotation.x = -0.14;
  g.add(hair);
  // arms reaching forward to the wheel / handlebars
  const armGeo = store.geo(new THREE.CapsuleGeometry(0.07, 0.36, 4, 8));
  const armL = new THREE.Mesh(armGeo, shirtMat);
  armL.position.set(-0.3, 0.52, 0.24);
  armL.rotation.x = 1.05;
  armL.rotation.z = 0.18;
  g.add(armL);
  const armR = new THREE.Mesh(armGeo, shirtMat);
  armR.position.set(0.3, 0.52, 0.24);
  armR.rotation.x = 1.05;
  armR.rotation.z = -0.18;
  g.add(armR);
  // lap belt
  makeBox(store, g, 0.56, 0.12, 0.34, darkMat, 0, 0.12, 0.04);
  parent.add(g);
  return { group: g, skinMat, shirtMat, hairMat, eyeMat, darkMat };
}

export class Vehicle {
  constructor(scene, typeId, spot) {
    this.scene = scene;
    this.typeId = typeId;
    this.spec = VEHICLE_TYPES[typeId] || VEHICLE_TYPES.sedan;
    this.store = { geometries: [], materials: [], textures: [] };
    const S = makeMeshSet(this.store);
    this.group = new THREE.Group();
    this.group.name = `vehicle-${typeId}`;
    scene.add(this.group);

    this.x = spot.x;
    this.z = spot.z;
    this.heading = spot.heading || 0;
    this.home = { x: spot.x, z: spot.z, heading: spot.heading || 0 };
    this.speed = 0;
    this.steer = 0;
    this.occupied = false;
    this.wheels = [];
    this.bumpT = 0;
    this.bodyRoll = 0;
    this.roll = 0;
    this.brakeT = 0;
    this.health = 100;
    this.maxHealth = 100;
    this.boosting = false;
    this._build(S);
    const hex = `#${(this.spec.accent || 0x4cecff).toString(16).padStart(6, '0')}`;
    this.marker = makeIconSprite('car', hex, 0.95);
    this.marker.position.y = 2.95;
    this.marker.material.opacity = 0.92;
    this.group.add(this.marker);
    this._syncTransform();
  }

  repair() {
    this.health = this.maxHealth;
    this.speed = 0;
    this.boosting = false;
  }

  placeAt(x, z, heading = this.heading) {
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.speed = 0;
    this.steer = 0;
    this.boosting = false;
    this._syncTransform();
  }

  _build(S) {
    const spec = this.spec;
    const bodyMat = S.mat(new THREE.MeshStandardMaterial({ color: spec.color, roughness: 0.32, metalness: 0.52 }));
    const darkMat = S.mat(new THREE.MeshStandardMaterial({ color: 0x1d2030, roughness: 0.55, metalness: 0.35 }));
    const chromeMat = S.mat(new THREE.MeshStandardMaterial({ color: 0xe9edf8, roughness: 0.2, metalness: 0.85 }));
    const glassMat = S.mat(new THREE.MeshStandardMaterial({
      color: 0x8fd8ff, roughness: 0.12, metalness: 0.35, transparent: true, opacity: 0.55,
      emissive: 0x1c4a6a, emissiveIntensity: 0.35,
    }));
    const headMat = S.mat(new THREE.MeshStandardMaterial({ color: 0xfff3bd, emissive: 0xffe9a0, emissiveIntensity: 2.4, roughness: 0.3 }));
    const tailMat = S.mat(new THREE.MeshStandardMaterial({ color: 0xff2a5a, emissive: 0xff2050, emissiveIntensity: 2.0, roughness: 0.3 }));
    this.headMat = headMat;
    this.tailMat = tailMat;
    this.accentMat = S.mat(new THREE.MeshStandardMaterial({
      color: spec.accent, emissive: spec.accent, emissiveIntensity: 1.7, roughness: 0.3,
    }));

    this.chassis = new THREE.Group();
    this.group.add(this.chassis);
    const C = this.chassis;

    const accentStrips = (w, zLen, y) => {
      makeBox(S, C, 0.05, 0.1, zLen, this.accentMat, w / 2 + 0.02, y, 0);
      makeBox(S, C, 0.05, 0.1, zLen, this.accentMat, -(w / 2 + 0.02), y, 0);
    };

    if (this.typeId === 'motorcycle') {
      const r = spec.wheelRadius;
      // frame + engine
      makeBox(S, C, 0.3, 0.34, 1.7, darkMat, 0, 0.56, 0);
      const tank = new THREE.Mesh(S.geo(new THREE.SphereGeometry(0.32, 12, 10)), bodyMat);
      tank.scale.set(0.95, 0.85, 1.5);
      tank.position.set(0, 0.82, 0.18);
      tank.castShadow = true;
      C.add(tank);
      makeBox(S, C, 0.3, 0.12, 0.78, darkMat, 0, 0.86, -0.5);
      // fenders
      makeBox(S, C, 0.26, 0.08, 0.72, bodyMat, 0, 0.5, 0.86);
      makeBox(S, C, 0.28, 0.08, 0.66, bodyMat, 0, 0.52, -0.86);
      // forks + handlebars
      makeBox(S, C, 0.08, 0.72, 0.08, chromeMat, 0.12, 0.68, 0.72, 0.28, 0, 0);
      makeBox(S, C, 0.08, 0.72, 0.08, chromeMat, -0.12, 0.68, 0.72, 0.28, 0, 0);
      makeBox(S, C, 0.74, 0.06, 0.06, chromeMat, 0, 1.03, 0.6);
      makeBox(S, C, 0.08, 0.08, 0.08, darkMat, 0.34, 1.03, 0.6);
      makeBox(S, C, 0.08, 0.08, 0.08, darkMat, -0.34, 1.03, 0.6);
      // exhaust
      const exhaust = new THREE.Mesh(S.geo(new THREE.CylinderGeometry(0.07, 0.09, 1.25, 8)), chromeMat);
      exhaust.rotation.x = Math.PI / 2 - 0.1;
      exhaust.position.set(0.28, 0.42, -0.5);
      C.add(exhaust);
      // headlight + tail light
      const hl = new THREE.Mesh(S.geo(new THREE.SphereGeometry(0.17, 12, 10)), headMat);
      hl.position.set(0, 0.92, 0.9);
      C.add(hl);
      makeBox(S, C, 0.24, 0.1, 0.08, tailMat, 0, 0.78, -1.06);
      // neon underglow
      this.underglow = new THREE.Mesh(S.geo(new THREE.PlaneGeometry(1.25, 2.9)), new THREE.MeshBasicMaterial({
        color: spec.accent, transparent: true, opacity: 0.33, depthWrite: false,
      }));
      this.store.materials.push(this.underglow.material);
      this.underglow.rotation.x = -Math.PI / 2;
      this.underglow.position.y = 0.035;
      this.group.add(this.underglow);

      this.wheels.push(makeWheel(S, C, 0, r, 0.86, r, 0.16, true));
      this.wheels.push(makeWheel(S, C, 0, r, -0.86, r, 0.2, false));
      const pal = DRIVER_PALETTES.kestrel;
      const driver = buildDriver(S, C, pal);
      driver.group.position.set(0, 0.28, -0.12);
      driver.group.rotation.x = -0.18;
      this.driver = driver;
      // leg hint for rider
      this.riderLegMat = S.mat(new THREE.MeshStandardMaterial({ color: 0x232a3d, roughness: 0.7 }));
      for (const s of [-1, 1]) {
        const leg = new THREE.Mesh(S.geo(new THREE.CapsuleGeometry(0.085, 0.44, 4, 8)), this.riderLegMat);
        leg.position.set(s * 0.26, 0.52, -0.08);
        leg.rotation.x = 0.5;
        leg.rotation.z = s * -0.28;
        driver.group.add(leg);
      }
      driver.group.scale.setScalar(0.92);
      driver.group.visible = false;
    } else {
      const isSports = this.typeId === 'sports';
      const isSuv = this.typeId === 'suv';
      const w = isSuv ? 2.05 : 1.95;
      const bodyH = isSuv ? 0.72 : isSports ? 0.44 : 0.54;
      const bodyY = isSuv ? 0.86 : isSports ? 0.66 : 0.72;
      const len = spec.length;
      // main body
      makeBox(S, C, w, bodyH, len, bodyMat, 0, bodyY, 0);
      // lower dark skirt
      makeBox(S, C, w + 0.06, 0.24, len - 0.2, darkMat, 0, bodyY - bodyH / 2 - 0.02, 0);
      // hood + trunk wedge
      if (isSports) {
        makeBox(S, C, w - 0.2, 0.14, 1.35, bodyMat, 0, bodyY + bodyH / 2 + 0.04, 1.28, 0.1, 0, 0);
        makeBox(S, C, w - 0.14, 0.2, 0.9, bodyMat, 0, bodyY + bodyH / 2 + 0.06, -1.5, -0.06, 0, 0);
        // windshield + roll hoops (convertible)
        const ws = new THREE.Mesh(S.geo(new THREE.BoxGeometry(w - 0.34, 0.42, 0.08)), glassMat);
        ws.position.set(0, bodyY + bodyH / 2 + 0.24, 0.42);
        ws.rotation.x = -0.42;
        C.add(ws);
        makeBox(S, C, w - 0.42, 0.05, 0.06, chromeMat, 0, bodyY + bodyH / 2 + 0.4, 0.26);
        for (const sx of [-0.58, 0.58]) {
          makeBox(S, C, 0.08, 0.42, 0.08, chromeMat, sx, bodyY + bodyH / 2 + 0.2, -0.95);
        }
        // spoiler
        makeBox(S, C, w + 0.04, 0.07, 0.4, bodyMat, 0, bodyY + bodyH / 2 + 0.38, -2.02);
        for (const sx of [-0.62, 0.62]) {
          makeBox(S, C, 0.07, 0.32, 0.08, darkMat, sx, bodyY + bodyH / 2 + 0.2, -2.0);
        }
        // racing stripes
        makeBox(S, C, 0.24, 0.025, len - 0.2, chromeMat, 0, bodyY + bodyH / 2 + 0.012, 0);
      } else {
        // cabin glass + roof
        const cabLen = isSuv ? 2.7 : 2.15;
        const cabH = isSuv ? 0.78 : 0.58;
        const cabZ = isSuv ? -0.32 : -0.18;
        const cabW = w - (isSuv ? 0.16 : 0.24);
        const glass = new THREE.Mesh(S.geo(new THREE.BoxGeometry(cabW, cabH, cabLen)), glassMat);
        glass.position.set(0, bodyY + bodyH / 2 + cabH / 2, cabZ);
        glass.castShadow = true;
        C.add(glass);
        makeBox(S, C, cabW + 0.04, 0.12, cabLen - 0.5, bodyMat, 0, bodyY + bodyH / 2 + cabH + 0.03, cabZ);
        if (isSuv) {
          // roof rails + rack
          for (const sx of [-0.72, 0.72]) {
            makeBox(S, C, 0.07, 0.08, cabLen - 0.4, chromeMat, sx, bodyY + bodyH / 2 + cabH + 0.14, cabZ);
          }
          for (const sz of [-0.75, 0.25]) {
            makeBox(S, C, cabW - 0.3, 0.07, 0.1, darkMat, 0, bodyY + bodyH / 2 + cabH + 0.2, cabZ + sz);
          }
          // bull bar
          makeBox(S, C, w - 0.4, 0.1, 0.12, chromeMat, 0, bodyY - 0.05, len / 2 + 0.1);
          for (const sx of [-0.55, 0.55]) {
            makeBox(S, C, 0.1, 0.44, 0.12, chromeMat, sx, bodyY + 0.1, len / 2 + 0.1);
          }
        }
        // side mirrors
        for (const sx of [-1, 1]) {
          makeBox(S, C, 0.18, 0.1, 0.14, bodyMat, sx * (w / 2 + 0.1), bodyY + bodyH / 2 + 0.22, 0.72);
        }
        // wheel arches
        for (const sz of [len / 2 - 0.95, -(len / 2 - 0.95)]) {
          for (const sx of [-1, 1]) {
            makeBox(S, C, 0.08, 0.2, 1.0, darkMat, sx * (w / 2 + 0.02), bodyY - 0.08, sz);
          }
        }
      }
      // bumpers
      makeBox(S, C, w - 0.08, 0.2, 0.16, darkMat, 0, bodyY - bodyH / 2 + 0.02, len / 2 + 0.02);
      makeBox(S, C, w - 0.08, 0.2, 0.16, darkMat, 0, bodyY - bodyH / 2 + 0.02, -(len / 2 + 0.02));
      // headlights
      const hLightZ = len / 2 + 0.06;
      const lightY = bodyY + (isSports ? 0.02 : 0.06);
      for (const sx of [-1, 1]) {
        makeBox(S, C, 0.42, 0.13, 0.07, headMat, sx * (w / 2 - 0.36), lightY, hLightZ);
      }
      // tail light bar
      makeBox(S, C, w - 0.36, 0.12, 0.06, tailMat, 0, lightY + 0.04, -(len / 2 + 0.06));
      // license / badge
      makeBox(S, C, 0.44, 0.12, 0.03, this.accentMat, 0, bodyY - 0.1, -(len / 2 + 0.1));
      // side neon strips
      accentStrips(w, len - 1.1, bodyY - bodyH / 2 - 0.12);

      // neon underglow
      this.underglow = new THREE.Mesh(S.geo(new THREE.PlaneGeometry(w + 0.8, len + 0.9)), new THREE.MeshBasicMaterial({
        color: spec.accent, transparent: true, opacity: 0.3, depthWrite: false,
      }));
      this.store.materials.push(this.underglow.material);
      this.underglow.rotation.x = -Math.PI / 2;
      this.underglow.position.y = 0.035;
      this.group.add(this.underglow);

      // headlight cones (soft, cheap)
      const beamMat = S.mat(new THREE.MeshBasicMaterial({
        color: 0xfff0b0, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide,
      }));
      this.beamMat = beamMat;
      for (const sx of [-1, 1]) {
        const beam = new THREE.Mesh(S.geo(new THREE.ConeGeometry(0.55, 3.2, 10, 1, true)), beamMat);
        beam.rotation.x = -Math.PI / 2;
        beam.position.set(sx * (w / 2 - 0.36), lightY, len / 2 + 1.7);
        C.add(beam);
      }

      // wheels
      const wr = spec.wheelRadius;
      const halfTrack = w / 2 - 0.08;
      const axle = len / 2 - 0.92;
      for (const sz of [axle, -axle]) {
        for (const sx of [-halfTrack, halfTrack]) {
          this.wheels.push(makeWheel(S, C, sx, wr, sz, wr, 0.3, sz > 0));
        }
      }
      // driver
      const pal = DRIVER_PALETTES.kestrel;
      const driver = buildDriver(S, C, pal);
      driver.group.position.set(-0.42, bodyY + bodyH / 2 - 0.14, isSports ? -0.22 : -0.15);
      driver.group.scale.setScalar(isSuv ? 1.02 : 0.95);
      driver.group.visible = false;
      this.driver = driver;
    }
  }

  configureDriver(characterId) {
    if (!this.driver) return;
    const pal = DRIVER_PALETTES[characterId] || DRIVER_PALETTES.kestrel;
    this.driver.skinMat.color.setHex(pal.skin);
    this.driver.shirtMat.color.setHex(pal.shirt);
    this.driver.hairMat.color.setHex(pal.hair);
    this.driver.group.visible = true;
  }

  hideDriver() {
    if (this.driver) this.driver.group.visible = false;
  }

  forward() {
    return { x: Math.sin(this.heading), z: Math.cos(this.heading) };
  }

  updateDriven(dt, throttle, steer, arena, others = [], turbo = false) {
    const spec = this.spec;
    throttle = clamp(throttle, -1, 1);
    steer = clamp(steer, -1, 1);
    const wrecked = this.health <= 0;
    this.boosting = !!turbo && !wrecked && throttle > 0.1 && this.health > 0;
    this.steer = damp(this.steer, steer, 9, dt);
    let accel = 0;
    if (throttle > 0.02) {
      const boost = this.boosting ? 1.55 : 1;
      accel = this.speed < -0.4 ? spec.brake : spec.accel * boost * throttle * (1 - 0.52 * clamp(this.speed / spec.maxSpeed, 0, 1));
    } else if (throttle < -0.02) {
      accel = this.speed > 0.4 ? spec.brake : spec.accel * 0.55 * throttle;
    } else {
      const drag = 2.6 + Math.abs(this.speed) * 0.16;
      if (this.speed > 0) this.speed = Math.max(0, this.speed - drag * dt);
      else if (this.speed < 0) this.speed = Math.min(0, this.speed + drag * dt);
    }
    this.brakeT = throttle < -0.02 && this.speed > 1.5 ? 0.25 : 0;
    this.speed += accel * dt;
    const maxCap = wrecked ? 5 : this.boosting ? spec.maxSpeed * 1.32 : spec.maxSpeed;
    this.speed = clamp(this.speed, -spec.reverseSpeed, maxCap);
    if (!this.boosting && this.speed > spec.maxSpeed) {
      this.speed = Math.max(spec.maxSpeed, this.speed - 18 * dt);
    }
    const spRatio = clamp(Math.abs(this.speed) / spec.maxSpeed, 0, 1);
    const grip = clamp(Math.abs(this.speed) / 3.0, 0, 1) * (1 - 0.4 * spRatio);
    const dir = this.speed >= 0 ? 1 : -1;
    this.heading += this.steer * spec.turnRate * grip * dir * dt;
    // wrap heading
    if (this.heading > Math.PI) this.heading -= Math.PI * 2;
    else if (this.heading < -Math.PI) this.heading += Math.PI * 2;

    const f = this.forward();
    const step = this.speed * dt;
    const pos = { x: this.x + f.x * step, z: this.z + f.z * step };
    const hit = arena.resolveCircle(pos, spec.radius);
    if (hit) {
      // also push away from other vehicles
      const moved = (pos.x - this.x) * f.x + (pos.z - this.z) * f.z;
      if (Math.abs(step) > 1e-4 && Math.abs(moved) < Math.abs(step) * 0.5) {
        const impact = Math.abs(this.speed);
        if (impact > 11) this.health = Math.max(0, this.health - Math.round((impact - 9) * 1.3));
        this.speed = Math.abs(this.speed) > 7 ? -this.speed * 0.24 : 0;
        this.bumpT = 0.28;
      } else {
        this.speed *= 0.9;
      }
    }
    // collision against other vehicles (circle approximation, two circles for long cars)
    for (const o of others) {
      if (o === this) continue;
      const circles = this._collisionCircles(pos.x, pos.z, f);
      const oc = o._collisionCircles(o.x, o.z, o.forward());
      for (const c of circles) {
        for (const d of oc) {
          const dx = c.x - d.x;
          const dz = c.z - d.z;
          const dist = Math.hypot(dx, dz);
          const min = c.r + d.r;
          if (dist < min && dist > 1e-4) {
            const push = min - dist;
            pos.x += (dx / dist) * push;
            pos.z += (dz / dist) * push;
            this.speed *= 0.86;
            this.bumpT = Math.max(this.bumpT, 0.16);
          }
        }
      }
    }
    this.x = pos.x;
    this.z = pos.z;
    this.wheelSpin = (this.wheelSpin || 0) + (this.speed / spec.wheelRadius) * dt;
    this._syncTransform();
  }

  _collisionCircles(x, z, f) {
    if (this.typeId === 'motorcycle') return [{ x, z, r: this.spec.radius }];
    const half = 0.92;
    return [
      { x: x + f.x * half, z: z + f.z * half, r: 0.92 },
      { x: x - f.x * half, z: z - f.z * half, r: 0.92 },
    ];
  }

  updateIdle(dt, now) {
    // gentle underglow pulse & wheel settle
    if (this.underglow) {
      this.underglow.material.opacity = 0.26 + Math.sin(now * 2.6 + this.x * 0.7) * 0.06;
    }
    if (this.bumpT > 0) this.bumpT = Math.max(0, this.bumpT - dt);
    if (this.beamMat) {
      this.beamMat.opacity = this.occupied ? 0.19 : 0.08;
    }
    if (this.marker) {
      this.marker.visible = !this.occupied;
      this.marker.position.y = 2.95 + Math.sin(now * 2.2 + this.x) * 0.12;
    }
  }

  updateVisual(dt, now) {
    // wheel steering + spin
    for (const w of this.wheels) {
      if (w.isFront) w.steerGroup.rotation.y = this.steer * 0.48;
      w.spin.rotation.x = -(this.wheelSpin || 0);
    }
    // body roll in turns & lean for bike
    const targetRoll = -this.steer * clamp(Math.abs(this.speed) / this.spec.maxSpeed, 0, 1) * (this.typeId === 'motorcycle' ? 0.42 : 0.06);
    this.roll = damp(this.roll, targetRoll, 8, dt);
    this.chassis.rotation.z = this.roll;
    // tiny engine idle / bump shake
    const shake = this.bumpT > 0 ? Math.sin(now * 55) * this.bumpT * 0.25 : 0;
    this.chassis.position.y = shake + (this.occupied && Math.abs(this.speed) > 0.5 ? Math.sin(now * 24 + this.x) * 0.006 : 0);
    if (this.typeId === 'motorcycle' && this.driver) {
      this.driver.group.rotation.z = this.roll * 0.5;
    }
    // tail lights brighter when braking / reversing
    if (this.tailMat) {
      const braking = this.brakeT > 0 || (this.occupied && this.speed < -0.4);
      this.tailMat.emissiveIntensity = braking ? 3.4 : 1.6;
    }
    if (this.underglow) {
      this.underglow.material.opacity = (this.occupied ? 0.34 : 0.24) + Math.sin(now * 2.8 + this.x * 0.7) * 0.06;
    }
    if (this.beamMat) {
      this.beamMat.opacity = this.occupied ? 0.2 : 0.07;
    }
    if (this.underglow && this.boosting) {
      this.underglow.material.opacity = 0.55;
    }
  }

  _syncTransform() {
    this.group.position.set(this.x, 0, this.z);
    this.group.rotation.y = this.heading;
  }

  dispose() {
    this.scene.remove(this.group);
    const uniqGeo = new Set(this.store.geometries);
    const uniqMat = new Set(this.store.materials);
    this.group.traverse((o) => {
      if (o.isMesh) {
        if (o.geometry) uniqGeo.add(o.geometry);
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        for (const m of mats) if (m) uniqMat.add(m);
      }
    });
    for (const g of uniqGeo) g.dispose?.();
    for (const m of uniqMat) {
      if (m.map) m.map.dispose?.();
      m.dispose?.();
    }
    this.store.geometries = [];
    this.store.materials = [];
  }
}

export class VehicleManager {
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.arena = opts.arena;
    this.city = opts.city;
    this.audio = opts.audio;
    this.vehicles = [];
    this.active = null;
    this.enterCooldown = 0;
    const spots = opts.spots || (this.city && this.city.vehicleSpots) || [
      { x: 4, z: 2, heading: 0 }, { x: 6, z: 2, heading: 0 },
    ];
    const typeCycle = ['sports', 'sedan', 'suv', 'motorcycle', 'suv', 'sports', 'sedan', 'motorcycle'];
    spots.forEach((spot, i) => {
      const type = spot.type || typeCycle[i % typeCycle.length];
      const v = new Vehicle(scene, type, spot);
      if (spot.parkedColor) v.group.traverse(() => {});
      this.vehicles.push(v);
    });
  }

  nearest(x, z, maxDist = 2.9) {
    let best = null;
    let bestD = maxDist;
    for (const v of this.vehicles) {
      const cy = v.typeId === 'motorcycle' ? 0.7 : 1.1;
      const d = Math.hypot(v.x - x, v.z - z) - cy;
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  enter(vehicle, assassin) {
    if (!vehicle || this.active) return false;
    this.active = vehicle;
    vehicle.occupied = true;
    vehicle.speed = 0;
    vehicle.steer = 0;
    vehicle.configureDriver(assassin.characterId || 'kestrel');
    assassin.root.visible = false;
    assassin.x = vehicle.x;
    assassin.z = vehicle.z;
    if (this.audio) this.audio.play('vehicle_enter');
    return true;
  }

  exitLocation(vehicle, assassin) {
    const f = vehicle.forward();
    const rx = Math.cos(vehicle.heading);
    const rz = -Math.sin(vehicle.heading);
    const tries = [
      [rx * 2.1, rz * 2.1],
      [-rx * 2.1, -rz * 2.1],
      [-f.x * 2.9, -f.z * 2.9],
      [f.x * 2.9, f.z * 2.9],
    ];
    for (const [ox, oz] of tries) {
      const pos = { x: vehicle.x + ox, z: vehicle.z + oz };
      this.arena.resolveCircle(pos, 0.46);
      // check not stuck inside another vehicle
      let blocked = false;
      for (const v of this.vehicles) {
        if (v === vehicle) continue;
        if (Math.hypot(v.x - pos.x, v.z - pos.z) < (v.typeId === 'motorcycle' ? 1.1 : 1.9)) {
          blocked = true;
          break;
        }
      }
      if (!blocked) return pos;
    }
    return { x: vehicle.x, z: vehicle.z + 2.2 };
  }

  exit(vehicle, assassin) {
    if (!vehicle) return null;
    const pos = this.exitLocation(vehicle, assassin);
    vehicle.occupied = false;
    vehicle.speed = 0;
    vehicle.steer = 0;
    vehicle.hideDriver();
    this.active = null;
    assassin.root.visible = true;
    assassin.x = pos.x;
    assassin.z = pos.z;
    assassin.syncRoot?.();
    if (this.audio) this.audio.play('vehicle_exit');
    return pos;
  }

  // Resolve the player circle against parked vehicles (called when on foot).
  pushPlayerOut(assassin, radius = 0.42) {
    if (!assassin || this.active) return false;
    let any = false;
    for (const v of this.vehicles) {
      const f = v.forward();
      const circles = v._collisionCircles(v.x, v.z, f);
      for (const c of circles) {
        const dx = assassin.x - c.x;
        const dz = assassin.z - c.z;
        const dist = Math.hypot(dx, dz);
        const min = c.r + radius - (v.typeId === 'motorcycle' ? 0.15 : 0.32);
        if (dist < min && dist > 1e-4) {
          const push = min - dist;
          assassin.x += (dx / dist) * push;
          assassin.z += (dz / dist) * push;
          any = true;
        }
      }
    }
    return any;
  }

  update(dt, now, throttle = 0, steer = 0, turbo = false) {
    if (this.active) {
      this.active.updateDriven(dt, throttle, steer, this.arena, this.vehicles, turbo);
    }
    for (const v of this.vehicles) {
      if (v !== this.active) {
        // settle speed if any
        v.speed = 0;
        v.boosting = false;
        v.health = Math.min(v.maxHealth, v.health + dt * 2);
      }
      v.updateIdle(dt, now);
      v.updateVisual(dt, now);
    }
  }

  activeSpec() {
    return this.active ? this.active.spec : null;
  }

  dispose() {
    for (const v of this.vehicles) v.dispose();
    this.vehicles = [];
    this.active = null;
  }
}
