// Original stylized cartoon-human characters built entirely from smooth
// procedural Three.js shapes: expressive faces, hairstyles, layered outfits,
// human proportions and full limb rigs for idle / walk / run / combat / fall.
// Shared geometries keep draw state light across many guards.

import * as THREE from 'three';
import { CHARACTERS_BY_ID, CHARACTERS, GUARD_TYPES } from './config.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function latheGeo(profile, seg = 18) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);
}

function shared(geo) {
  geo.userData.shared = true;
  return geo;
}

const G = {
  sphere: shared(new THREE.SphereGeometry(1, 18, 14)),
  sphereLo: shared(new THREE.SphereGeometry(1, 10, 8)),
  capsule: shared(new THREE.CapsuleGeometry(1, 1, 4, 12)),
  box: shared(new THREE.BoxGeometry(1, 1, 1)),
  cyl: shared(new THREE.CylinderGeometry(1, 1, 1, 14)),
  cone: shared(new THREE.ConeGeometry(1, 1, 14)),
  torus: shared(new THREE.TorusGeometry(1, 0.085, 8, 22)),
  ring: shared(new THREE.TorusGeometry(1, 0.03, 6, 24)),
  disc: shared(new THREE.CircleGeometry(1, 24)),
  mouth: shared(new THREE.TorusGeometry(0.042, 0.011, 6, 12, Math.PI)),
  brow: shared(new THREE.BoxGeometry(1, 1, 1)),
  torsoAthletic: shared(latheGeo([
    [0.001, 0], [0.16, 0], [0.175, 0.08], [0.165, 0.2], [0.215, 0.34],
    [0.255, 0.44], [0.225, 0.5], [0.12, 0.53], [0.001, 0.54],
  ])),
  torsoSlim: shared(latheGeo([
    [0.001, 0], [0.14, 0], [0.15, 0.08], [0.135, 0.2], [0.175, 0.34],
    [0.205, 0.43], [0.185, 0.5], [0.1, 0.53], [0.001, 0.54],
  ])),
  torsoHourglass: shared(latheGeo([
    [0.001, 0], [0.16, 0], [0.17, 0.08], [0.132, 0.19], [0.165, 0.3],
    [0.2, 0.4], [0.185, 0.47], [0.105, 0.51], [0.001, 0.52],
  ])),
  torsoBulky: shared(latheGeo([
    [0.001, 0], [0.215, 0], [0.24, 0.1], [0.255, 0.24], [0.305, 0.38],
    [0.335, 0.48], [0.275, 0.55], [0.16, 0.58], [0.001, 0.59],
  ])),
  coatLong: shared(latheGeo([
    [0.34, 0], [0.33, 0.04], [0.27, 0.32], [0.205, 0.62], [0.175, 0.8], [0.001, 0.8],
  ])),
  coatShort: shared(latheGeo([
    [0.245, 0], [0.235, 0.05], [0.2, 0.24], [0.175, 0.42], [0.001, 0.42],
  ])),
  skirtFlare: shared(latheGeo([
    [0.3, 0], [0.29, 0.05], [0.235, 0.3], [0.17, 0.55], [0.001, 0.55],
  ])),
  pawnHair: shared(latheGeo([
    [0.001, 0.2], [0.14, 0.18], [0.195, 0.08], [0.198, -0.02], [0.165, -0.07], [0.001, -0.08],
  ], 14)),
  palmFrond: shared(new THREE.SphereGeometry(1, 8, 6)),
};

function makeMat(color, opts = {}) {
  const { rough = 0.62, metal = 0.05, emissive = 0x000000, ei = 0, opacity = 1, side, flat = false } = opts;
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness: rough,
    metalness: metal,
    emissive,
    emissiveIntensity: ei,
    transparent: opacity < 1,
    opacity,
    side: side ?? THREE.FrontSide,
    flatShading: flat,
  });
  return m;
}

function mesh(parent, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function limb(parent, mat, x, y, z, r, len) {
  return mesh(parent, G.capsule, mat, x, y, z, r, len / 3, r);
}

// ---------------------------------------------------------------- human parts

function buildLegs(rig, mats, opts) {
  const {
    hipY = 0.95,
    legX = 0.105,
    thighMat,
    shinMat = thighMat,
    shoeMat,
    soleMat,
    shoeScale = 1,
    trimMat = null,
    kneeMat = null,
  } = opts;
  const legs = [];
  const knees = [];
  const thighs = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * legX, hipY, 0);
    rig.add(leg);
    // rounded hip + thigh
    mesh(leg, G.sphere, thighMat, 0, 0, 0, 0.105, 0.105, 0.105);
    limb(leg, thighMat, 0, -0.21, 0, 0.086, 0.46);
    const knee = new THREE.Group();
    knee.position.set(0, -0.43, 0);
    leg.add(knee);
    mesh(knee, G.sphere, kneeMat || thighMat, 0, 0, 0.005, 0.082, 0.082, 0.085);
    limb(knee, shinMat, 0, -0.2, 0, 0.072, 0.44);
    if (trimMat) {
      // sock / cuff band
      mesh(knee, G.cyl, trimMat, 0, -0.33, 0, 0.078, 0.05, 0.078);
    }
    // sneaker / boot: sole + rounded upper + toe cap
    mesh(knee, G.box, soleMat, 0, -0.412, 0.045, 0.16 * shoeScale, 0.055 * shoeScale, 0.3 * shoeScale);
    mesh(knee, G.sphere, shoeMat, 0, -0.375, 0.04, 0.078 * shoeScale, 0.075 * shoeScale, 0.15 * shoeScale);
    mesh(knee, G.sphere, shoeMat, 0, -0.39, 0.135, 0.07 * shoeScale, 0.052 * shoeScale, 0.075 * shoeScale);
    legs.push(leg);
    knees.push(knee);
    thighs.push(side);
  }
  return { legs, knees };
}

function buildArm(side, rig, mats, opts) {
  const {
    shoulderX = 0.245,
    shoulderY = 1.4,
    sleeveMat,
    forearmMat = sleeveMat,
    handMat,
    cuffMat = null,
    gloveMat = null,
    muscle = 1,
  } = opts;
  const arm = new THREE.Group();
  arm.position.set(side * shoulderX, shoulderY, 0);
  rig.add(arm);
  mesh(arm, G.sphere, sleeveMat, 0, 0.01, 0, 0.095 * muscle, 0.095 * muscle, 0.095 * muscle);
  limb(arm, sleeveMat, 0, -0.15, 0, 0.07 * muscle, 0.36);
  const elbow = new THREE.Group();
  elbow.position.set(0, -0.31, 0);
  arm.add(elbow);
  mesh(elbow, G.sphere, cuffMat || forearmMat, 0, 0, 0, 0.068 * muscle, 0.068 * muscle, 0.068 * muscle);
  limb(elbow, forearmMat, 0, -0.13, 0, 0.06 * muscle, 0.31);
  if (cuffMat) mesh(elbow, G.cyl, cuffMat, 0, -0.255, 0, 0.068 * muscle, 0.055, 0.068 * muscle);
  const hand = mesh(elbow, G.sphere, gloveMat || handMat, 0, -0.315, 0.008, 0.068, 0.075, 0.06);
  // thumb
  mesh(elbow, G.sphere, gloveMat || handMat, side * -0.048, -0.3, 0.03, 0.026, 0.045, 0.028);
  return { arm, elbow, hand };
}

function buildHead(rig, mats, opts) {
  const {
    skinMat,
    hairMat,
    eyeColor = 0x2b1c12,
    lipMat,
    browMat,
    hairStyle = 'short',
    accentMat,
    hatBuilder = null,
    headset = false,
    stubble = false,
  } = opts;
  const group = new THREE.Group();
  group.position.set(0, 1.56, 0);
  rig.add(group);
  // neck
  mesh(group, G.cyl, skinMat, 0, -0.045, 0, 0.058, 0.13, 0.058);
  const hy = 0.145;
  // skull + jaw
  const head = mesh(group, G.sphere, skinMat, 0, hy, 0, 0.168, 0.185, 0.16);
  mesh(group, G.sphere, skinMat, 0, hy - 0.075, 0.03, 0.12, 0.1, 0.115);
  // ears
  for (const s of [-1, 1]) {
    mesh(group, G.sphere, skinMat, s * 0.163, hy - 0.005, 0.0, 0.032, 0.052, 0.03);
  }
  // eyes (sclera, iris, pupil, glint)
  const eyes = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(s * 0.064, hy + 0.02, 0.142);
    group.add(eye);
    mesh(eye, G.sphere, makeSharedWhite(), 0, 0, 0, 0.046, 0.05, 0.03);
    mesh(eye, G.sphere, makeMat(eyeColor, { rough: 0.25 }), -s * 0.004, 0, 0.022, 0.026, 0.03, 0.016);
    mesh(eye, G.sphere, makeMat(0x120b08, { rough: 0.2 }), -s * 0.004, 0, 0.033, 0.013, 0.016, 0.008);
    mesh(eye, G.sphere, makeMat(0xffffff, { rough: 0.15, emissive: 0xffffff, ei: 0.4 }), -s * 0.004 + 0.008, 0.01, 0.038, 0.007, 0.008, 0.004);
    eyes.push(eye);
  }
  // brows
  const brows = [];
  for (const s of [-1, 1]) {
    const brow = mesh(group, G.brow, browMat || hairMat, s * 0.066, hy + 0.088, 0.15, 0.078, 0.018, 0.02, 0, 0, s * 0.12);
    brows.push(brow);
  }
  // nose
  mesh(group, G.sphere, skinMat, 0, hy - 0.012, 0.162, 0.03, 0.042, 0.04);
  // mouth
  const mouth = mesh(group, G.mouth, lipMat || makeMat(0x9c3b3b, { rough: 0.5 }), 0, hy - 0.085, 0.148, 1, 0.85, 1, 0.1, 0, Math.PI);
  // subtle cheek blush
  for (const s of [-1, 1]) {
    mesh(group, G.sphere, makeMat(0xff8a78, { rough: 0.9, emissive: 0xff8a78, ei: 0.12, opacity: 0.26 }), s * 0.105, hy - 0.045, 0.11, 0.045, 0.028, 0.02);
  }
  if (stubble) {
    mesh(group, G.sphere, makeMat(0x3a2a20, { rough: 0.9, opacity: 0.32 }), 0, hy - 0.095, 0.025, 0.125, 0.08, 0.115);
  }
  // hair + hats
  const hair = buildHair(group, hy, hairStyle, hairMat, accentMat);
  let hat = null;
  if (hatBuilder) hat = hatBuilder(group, hy, mats);
  if (headset) {
    // glowing comm earpiece
    mesh(group, G.torus, accentMat, 0.168, hy, 0, 0.045, 0.06, 0.05, 0, Math.PI / 2, 0);
    mesh(group, G.sphere, accentMat, 0.178, hy, 0.01, 0.018, 0.018, 0.018);
  }
  group.userData.head = head;
  group.userData.mouth = mouth;
  group.userData.brows = brows;
  group.userData.eyes = eyes;
  return { headGroup: group, eyes, brows, mouth, hair, hat };
}

let _whiteMat = null;
function makeSharedWhite() {
  if (!_whiteMat) {
    _whiteMat = new THREE.MeshStandardMaterial({ color: 0xfbf7f0, roughness: 0.35 });
    _whiteMat.userData.shared = true;
  }
  return _whiteMat;
}

function buildHair(group, hy, style, hairMat, accentMat) {
  const hair = new THREE.Group();
  hair.position.set(0, hy, 0);
  group.add(hair);
  const cap = () => {
    mesh(hair, G.sphere, hairMat, 0, 0.035, -0.025, 0.188, 0.2, 0.18);
    // back of head hair
    mesh(hair, G.sphere, hairMat, 0, -0.02, -0.055, 0.178, 0.185, 0.155);
  };
  if (style === 'quiff') {
    cap();
    mesh(hair, G.sphere, hairMat, 0.02, 0.17, 0.055, 0.135, 0.095, 0.13, -0.35, 0, -0.15);
    mesh(hair, G.sphere, hairMat, -0.07, 0.16, 0.075, 0.09, 0.07, 0.1, -0.45, 0, 0.3);
    mesh(hair, G.capsule, hairMat, 0.1, 0.11, 0.105, 0.055, 0.042, 0.06, 0.55, 0, -0.5);
    // side fade
    mesh(hair, G.sphere, hairMat, 0.155, -0.01, -0.02, 0.035, 0.075, 0.09);
    mesh(hair, G.sphere, hairMat, -0.155, -0.01, -0.02, 0.035, 0.075, 0.09);
  } else if (style === 'wavy-bob') {
    cap();
    // side-parted fringe
    mesh(hair, G.sphere, hairMat, -0.06, 0.115, 0.09, 0.13, 0.085, 0.1, -0.3, 0, 0.35);
    mesh(hair, G.sphere, hairMat, 0.085, 0.1, 0.085, 0.095, 0.075, 0.085, -0.3, 0, -0.45);
    // shoulder-length waves
    for (const s of [-1, 1]) {
      mesh(hair, G.sphere, hairMat, s * 0.15, -0.1, -0.02, 0.075, 0.17, 0.11, 0, 0, s * 0.18);
      mesh(hair, G.sphere, hairMat, s * 0.155, -0.22, 0.02, 0.062, 0.12, 0.085, 0.12, 0, s * -0.12);
      mesh(hair, G.capsule, hairMat, s * 0.13, 0.03, -0.07, 0.06, 0.13, 0.07, 0.15, 0, s * 0.2);
    }
    // glossy highlight
    mesh(hair, G.sphere, makeMat(0xff8f7a, { rough: 0.4, opacity: 0.35 }), -0.09, 0.125, 0.12, 0.045, 0.03, 0.03);
  } else if (style === 'high-ponytail') {
    cap();
    // swept fringe
    mesh(hair, G.sphere, hairMat, -0.03, 0.13, 0.07, 0.15, 0.08, 0.12, -0.35, 0, 0.25);
    mesh(hair, G.sphere, hairMat, 0.08, 0.1, 0.09, 0.075, 0.07, 0.08, -0.3, 0, -0.3);
    // ponytail chain flowing back/up
    if (accentMat) mesh(hair, G.torus, accentMat, 0, 0.185, -0.14, 0.052, 0.052, 0.06, Math.PI / 2, 0, 0);
    else mesh(hair, G.torus, hairMat, 0, 0.185, -0.14, 0.052, 0.052, 0.06, Math.PI / 2, 0, 0);
    mesh(hair, G.sphere, hairMat, 0.015, 0.16, -0.24, 0.082, 0.1, 0.095, 0.5, 0, 0);
    mesh(hair, G.capsule, hairMat, 0.03, 0.03, -0.34, 0.065, 0.075, 0.07, -0.55, 0, -0.08);
    mesh(hair, G.capsule, hairMat, 0.045, -0.16, -0.37, 0.055, 0.07, 0.06, -0.2, 0, -0.15);
    mesh(hair, G.sphere, hairMat, 0.055, -0.31, -0.34, 0.045, 0.08, 0.05, 0.25, 0, -0.2);
  } else if (style === 'buzz') {
    cap();
    mesh(hair, G.sphere, hairMat, 0, 0.085, 0.035, 0.165, 0.09, 0.15);
  } else if (style === 'short-crop') {
    cap();
    mesh(hair, G.sphere, hairMat, 0.01, 0.13, 0.065, 0.145, 0.075, 0.11, -0.25, 0, -0.1);
    mesh(hair, G.sphere, hairMat, -0.07, 0.125, 0.085, 0.085, 0.055, 0.075, -0.3, 0, 0.35);
    mesh(hair, G.sphere, hairMat, 0.15, -0.02, -0.02, 0.035, 0.06, 0.08);
    mesh(hair, G.sphere, hairMat, -0.15, -0.02, -0.02, 0.035, 0.06, 0.08);
  } else if (style === 'messy') {
    cap();
    const tufts = [
      [0, 0.15, 0.075, 0.1, 0.08, 0.1, -0.4, 0, 0.1],
      [-0.085, 0.125, 0.09, 0.07, 0.065, 0.07, -0.35, 0, 0.55],
      [0.085, 0.125, 0.09, 0.075, 0.06, 0.07, -0.35, 0, -0.55],
      [0.03, 0.185, 0.02, 0.08, 0.06, 0.08, 0.1, 0, -0.25],
      [-0.06, 0.175, 0.01, 0.07, 0.055, 0.075, 0.15, 0, 0.3],
    ];
    for (const t of tufts) mesh(hair, G.sphere, hairMat, t[0], t[1], t[2], t[3], t[4], t[5], t[6], t[7], t[8]);
  } else if (style === 'bald-moustache') {
    // horseshoe hair ring + sideburns only
    mesh(hair, G.torus, hairMat, 0, 0.0, -0.05, 0.135, 0.135, 0.13, Math.PI / 2, 0, 0);
    mesh(hair, G.sphere, hairMat, 0.145, -0.03, -0.02, 0.035, 0.065, 0.08);
    mesh(hair, G.sphere, hairMat, -0.145, -0.03, -0.02, 0.035, 0.065, 0.08);
    // thick moustache
    mesh(hair, G.sphere, hairMat, 0, -0.055, 0.155, 0.08, 0.026, 0.032);
    mesh(hair, G.sphere, hairMat, 0.06, -0.068, 0.145, 0.045, 0.022, 0.028, 0, 0, -0.35);
    mesh(hair, G.sphere, hairMat, -0.06, -0.068, 0.145, 0.045, 0.022, 0.028, 0, 0, 0.35);
    // goatee
    mesh(hair, G.sphere, hairMat, 0, -0.135, 0.105, 0.045, 0.055, 0.045);
  } else {
    cap();
  }
  return hair;
}

function makeCapBuilder(matColor, badgeMat, trimColor) {
  return (group, hy, mats) => {
    const hat = new THREE.Group();
    hat.position.set(0, hy, 0);
    group.add(hat);
    const m = makeMat(matColor, { rough: 0.7 });
    mats.push(m);
    // crown
    mesh(hat, G.sphere, m, 0, 0.16, -0.015, 0.188, 0.115, 0.185);
    mesh(hat, G.cyl, m, 0, 0.095, 0, 0.19, 0.06, 0.185);
    // band
    const band = makeMat(trimColor, { rough: 0.45, metal: 0.25 });
    mats.push(band);
    mesh(hat, G.cyl, band, 0, 0.075, 0, 0.194, 0.035, 0.19);
    // visor
    mesh(hat, G.sphere, makeMat(0x10151c, { rough: 0.3 }), 0, 0.055, 0.16, 0.155, 0.022, 0.12);
    // badge
    mesh(hat, G.sphere, badgeMat, 0, 0.14, 0.15, 0.032, 0.042, 0.02);
    return hat;
  };
}

// ---------------------------------------------------------------- characters

function baseModel(root, rig, parts, mats, extra = {}) {
  rig.userData.parts = parts;
  // register materials for clean disposal
  root.traverse((o) => {
    if (o.isMesh && o.material) {
      if (Array.isArray(o.material)) o.material.forEach((m) => m && !mats.includes(m) && mats.push(m));
      else if (!mats.includes(o.material)) mats.push(o.material);
    }
  });
  root.userData.characterId = extra.characterId || null;
  root.userData.isGuard = !!extra.isGuard;
  return {
    root,
    rig,
    cfg: extra.cfg || null,
    mats,
    characterId: extra.characterId || null,
    typeId: extra.typeId || null,
    boss: !!extra.boss,
  };
}

const SKIN = {
  kestrel: 0xd7a074,
  vesper: 0xb87a55,
  mistral: 0xd9a47c,
  sentry: 0xd39a72,
  warden: 0xba7d5c,
  scout: 0xd9a37d,
  tactical: 0xd8a985,
  sniper: 0xcfa07f,
  elite: 0xe0b394,
};

function addWeaponBlade(elbow, side, mats, glowMat, metalMat) {
  const g = new THREE.Group();
  g.position.set(0, -0.33, 0.02);
  g.rotation.x = -0.3;
  elbow.add(g);
  // grip
  mesh(g, G.cyl, metalMat, 0, 0, 0.0, 0.022, 0.13, 0.022, Math.PI / 2, 0, 0);
  mesh(g, G.box, metalMat, 0, 0, 0.075, 0.1, 0.02, 0.03);
  // blade
  mesh(g, G.box, metalMat, 0, 0, 0.24, 0.05, 0.014, 0.32);
  mesh(g, G.cone, metalMat, 0, 0, 0.45, 0.035, 0.12, 0.02, Math.PI / 2, 0, 0);
  mesh(g, G.box, glowMat, 0, 0.012, 0.26, 0.016, 0.008, 0.3);
  return g;
}

export function createAssassinModel(characterId) {
  const cfg = CHARACTERS_BY_ID[characterId] || CHARACTERS[0];
  const id = cfg.id;
  const root = new THREE.Group();
  root.name = `assassin-${id}`;
  const rig = new THREE.Group();
  root.add(rig);
  const mats = [];

  const M = (color, opts) => {
    const m = makeMat(color, opts);
    mats.push(m);
    return m;
  };

  const skin = M(SKIN[id], { rough: 0.52 });
  const glowColor = cfg.palette.glow;

  let style = {
    id,
    skin,
    hairMat: M(0x2a1b14, { rough: 0.58 }),
    accentMat: M(glowColor, { emissive: glowColor, ei: 1.3, rough: 0.35 }),
    eyeColor: 0x24160e,
    lipMat: M(0xb35a52, { rough: 0.5 }),
    browMat: null,
    hairStyle: 'quiff',
    headset: true,
    buildOutfit: null,
    weapon: null,
  };

  if (id === 'kestrel') {
    const teal = M(0x0e8f95, { rough: 0.62 });
    const tealDark = M(0x0a5c66, { rough: 0.7 });
    const cream = M(0xf3ead8, { rough: 0.75 });
    const pants = M(0x223047, { rough: 0.78 });
    const coral = M(0xff6b5c, { rough: 0.65 });
    const sneaker = M(0xf7f4ee, { rough: 0.5 });
    const metal = M(0xdfe7ee, { rough: 0.25, metal: 0.85 });
    const hairMat = M(0x2b1c15, { rough: 0.58 });
    style.hairMat = hairMat;
    style.hairStyle = 'quiff';
    style.accentMat = M(0x4cfff0, { emissive: 0x4cfff0, ei: 1.2, rough: 0.3 });

    const legParts = buildLegs(rig, mats, {
      thighMat: pants, shinMat: pants, shoeMat: sneaker, soleMat: M(0x1c2533, { rough: 0.7 }), trimMat: null, kneeMat: pants,
    });
    // side cargo pocket + sneaker accent
    mesh(legParts.legs[1], G.box, tealDark, -0.092, -0.24, 0.02, 0.028, 0.13, 0.1);
    mesh(legParts.knees[0], G.box, coral, 0, -0.4, 0.19, 0.1, 0.03, 0.05);
    mesh(legParts.knees[1], G.box, coral, 0, -0.4, 0.19, 0.1, 0.03, 0.05);

    const torso = new THREE.Group();
    torso.position.set(0, 0.95, 0);
    rig.add(torso);
    // cream tee under an open bomber jacket
    mesh(torso, G.torsoAthletic, cream, 0, 0, 0, 0.96, 1, 0.94);
    // jacket shell (slightly larger, splits at front via two side panels)
    mesh(torso, G.torsoAthletic, teal, 0, 0.01, -0.012, 1.04, 1.015, 0.98);
    // front opening showing tee
    mesh(torso, G.box, cream, 0, 0.3, 0.155, 0.16, 0.42, 0.04);
    // lapels
    mesh(torso, G.box, tealDark, -0.095, 0.39, 0.16, 0.07, 0.26, 0.035, 0.06, 0, -0.22);
    mesh(torso, G.box, tealDark, 0.095, 0.39, 0.16, 0.07, 0.26, 0.035, 0.06, 0, 0.22);
    // zipper glow trim
    mesh(torso, G.box, style.accentMat, -0.145, 0.3, 0.17, 0.014, 0.36, 0.02);
    mesh(torso, G.box, style.accentMat, 0.145, 0.3, 0.17, 0.014, 0.36, 0.02);
    // ribbed hem + belt
    mesh(torso, G.cyl, tealDark, 0, 0.03, 0, 0.178, 0.055, 0.15);
    mesh(torso, G.cyl, M(0x33261c, { rough: 0.6 }), 0, 0.085, 0, 0.172, 0.045, 0.145);
    mesh(torso, G.box, metal, 0.02, 0.085, 0.15, 0.055, 0.045, 0.025);
    // chest pocket + patch
    mesh(torso, G.box, tealDark, -0.13, 0.3, 0.135, 0.09, 0.08, 0.03, 0, -0.35, 0);
    mesh(torso, G.box, coral, 0.125, 0.34, 0.135, 0.07, 0.035, 0.03, 0, 0.35, 0);
    // collar
    mesh(torso, G.torus, tealDark, 0, 0.51, 0, 0.105, 0.105, 0.13, Math.PI / 2, 0, 0);

    // scarf around neck with flowing tail
    mesh(torso, G.torus, coral, 0, 0.54, 0.01, 0.095, 0.095, 0.16, Math.PI / 2, 0, 0);
    const scarfTail = new THREE.Group();
    scarfTail.position.set(-0.14, 0.48, -0.1);
    torso.add(scarfTail);
    mesh(scarfTail, G.capsule, coral, -0.04, -0.2, -0.05, 0.055, 0.15, 0.035, 0.15, 0.2, 0.22);
    mesh(scarfTail, G.capsule, coral, -0.1, -0.46, -0.1, 0.045, 0.13, 0.03, 0.2, 0.25, 0.38);

    const armL = buildArm(-1, rig, mats, {
      sleeveMat: teal, forearmMat: teal, cuffMat: cream, handMat: skin,
    });
    const armR = buildArm(1, rig, mats, {
      sleeveMat: teal, forearmMat: teal, cuffMat: cream, handMat: skin,
    });
    // shoulder tab + forearm bracer on right arm
    mesh(armR.arm, G.sphere, tealDark, 0.02, 0.035, 0, 0.1, 0.07, 0.1);
    mesh(armR.elbow, G.cyl, tealDark, 0, -0.1, 0, 0.071, 0.13, 0.071);
    mesh(armR.elbow, G.box, style.accentMat, 0.066, -0.1, 0, 0.018, 0.1, 0.04);
    mesh(armL.elbow, G.box, coral, -0.06, -0.2, 0, 0.02, 0.012, 0.11);

    // twin daggers
    const bladeL = addWeaponBlade(armL.elbow, -1, mats, style.accentMat, metal);
    const bladeR = addWeaponBlade(armR.elbow, 1, mats, style.accentMat, metal);

    const headParts = buildHead(rig, mats, {
      skinMat: skin,
      hairMat,
      eyeColor: 0x2f2318,
      browMat: hairMat,
      lipMat: style.lipMat,
      hairStyle: 'quiff',
      accentMat: style.accentMat,
      headset: true,
    });

    root.userData.parts = {
      body: rig, rig, torso, legs: legParts.legs, knees: legParts.knees,
      arms: [armL.arm, armR.arm], elbows: [armL.elbow, armR.elbow],
      head: headParts.headGroup, eyes: headParts.eyes, brows: headParts.brows, mouth: headParts.mouth,
      scarfTail, weapons: [bladeL, bladeR],
      hair: headParts.hair, phase: 0, amp: 0, crouch: 0, lean: 0, blink: 0,
    };
    return baseModel(root, rig, root.userData.parts, mats, { cfg, characterId: id });
  }

  if (id === 'vesper') {
    const crimson = M(0xb01e3c, { rough: 0.6 });
    const crimsonDark = M(0x6c1228, { rough: 0.68 });
    const gold = M(0xffc85a, { rough: 0.32, metal: 0.75 });
    const inner = M(0x221018, { rough: 0.78 });
    const boot = M(0x1c1118, { rough: 0.5 });
    const hairMat = M(0x3a1816, { rough: 0.45 });
    const hatMat = M(0x8e1730, { rough: 0.58 });
    style.hairMat = hairMat;
    style.hairStyle = 'wavy-bob';
    style.eyeColor = 0x4a2a14;
    style.accentMat = M(0xffcf6a, { emissive: 0xffb347, ei: 0.9, rough: 0.3 });
    style.lipMat = M(0xc9304b, { rough: 0.35 });

    // heeled boots + dark leggings
    const legParts = buildLegs(rig, mats, {
      thighMat: inner, shinMat: boot, shoeMat: boot, soleMat: M(0x11090c, { rough: 0.5 }),
      trimMat: M(0xffc85a, { rough: 0.35, metal: 0.7 }), kneeMat: inner, shoeScale: 0.95,
    });
    // coat tails (long split trench coat) behind & sides
    const coatTailL = new THREE.Group();
    coatTailL.position.set(-0.14, 0.5, -0.02);
    rig.add(coatTailL);
    const tailMat = crimsonDark;
    mesh(coatTailL, G.capsule, tailMat, -0.03, -0.34, -0.03, 0.11, 0.16, 0.07, 0.12, 0, 0.08);
    mesh(coatTailL, G.capsule, tailMat, -0.07, -0.68, -0.08, 0.09, 0.15, 0.055, 0.2, 0, 0.18);
    const coatTailR = coatTailL.clone();
    coatTailR.position.x = 0.14;
    rig.add(coatTailR);
    // gold hem trim
    mesh(coatTailL, G.torus, gold, -0.08, -0.9, -0.08, 0.07, 0.07, 0.08, Math.PI / 2, 0, 0);
    mesh(coatTailR, G.torus, gold, 0.08, -0.9, -0.08, 0.07, 0.07, 0.08, Math.PI / 2, 0, 0);

    const torso = new THREE.Group();
    torso.position.set(0, 0.95, 0);
    rig.add(torso);
    mesh(torso, G.torsoHourglass, crimson, 0, 0, 0, 1.03, 1.01, 0.97);
    // inner blouse V
    mesh(torso, G.box, inner, 0, 0.4, 0.13, 0.1, 0.22, 0.035);
    // lapels (deep V)
    mesh(torso, G.box, crimsonDark, -0.085, 0.39, 0.15, 0.075, 0.3, 0.04, 0.05, 0, -0.28);
    mesh(torso, G.box, crimsonDark, 0.085, 0.39, 0.15, 0.075, 0.3, 0.04, 0.05, 0, 0.28);
    mesh(torso, G.box, gold, -0.13, 0.32, 0.155, 0.016, 0.28, 0.022);
    mesh(torso, G.box, gold, 0.13, 0.32, 0.155, 0.016, 0.28, 0.022);
    // double-breasted gold buttons
    for (const bx of [-0.055, 0.055]) {
      for (const by of [0.14, 0.24, 0.34]) {
        mesh(torso, G.sphere, gold, bx, by, 0.152, 0.022, 0.022, 0.014);
      }
    }
    // wide belt + buckle
    mesh(torso, G.cyl, M(0x1a0d12, { rough: 0.55 }), 0, 0.075, 0, 0.175, 0.06, 0.148);
    mesh(torso, G.box, gold, 0, 0.075, 0.15, 0.085, 0.06, 0.03);
    mesh(torso, G.box, crimsonDark, 0, 0.075, 0.163, 0.04, 0.028, 0.016);
    // gold brooch + necklace
    mesh(torso, G.sphere, gold, 0, 0.44, 0.15, 0.032, 0.038, 0.02);
    mesh(torso, G.torus, gold, 0, 0.49, 0.06, 0.065, 0.065, 0.05, Math.PI / 2, 0, 0);
    // popped collar
    mesh(torso, G.torus, crimsonDark, 0, 0.51, -0.015, 0.11, 0.11, 0.18, Math.PI / 2, 0, 0);
    // waist flare of coat
    mesh(torso, G.coatShort, crimson, 0, -0.02, -0.01, 1.05, 0.82, 1.0);

    const armL = buildArm(-1, rig, mats, {
      sleeveMat: crimson, forearmMat: crimsonDark, cuffMat: gold, handMat: M(0x231017, { rough: 0.45 }),
      shoulderX: 0.232, muscle: 0.93,
    });
    const armR = buildArm(1, rig, mats, {
      sleeveMat: crimson, forearmMat: crimsonDark, cuffMat: gold, handMat: M(0x231017, { rough: 0.45 }),
      shoulderX: 0.232, muscle: 0.93,
    });
    // structured shoulders
    mesh(armL.arm, G.sphere, crimson, -0.01, 0.04, 0, 0.105, 0.075, 0.1);
    mesh(armR.arm, G.sphere, crimson, 0.01, 0.04, 0, 0.105, 0.075, 0.1);

    // gold fan blades / twin stilettos
    const bladeL = addWeaponBlade(armL.elbow, -1, mats, style.accentMat, gold);
    const bladeR = addWeaponBlade(armR.elbow, 1, mats, style.accentMat, gold);

    const headParts = buildHead(rig, mats, {
      skinMat: skin,
      hairMat,
      eyeColor: 0x3d2a1a,
      browMat: hairMat,
      lipMat: style.lipMat,
      hairStyle: 'wavy-bob',
      accentMat: style.accentMat,
      headset: false,
      hatBuilder: (group, hy) => {
        const hat = new THREE.Group();
        hat.position.set(0, hy, 0);
        group.add(hat);
        const m = hatMat;
        // wide-brim crimson hat
        mesh(hat, G.cyl, m, 0, 0.135, 0, 0.34, 0.028, 0.31);
        mesh(hat, G.sphere, m, 0, 0.185, 0, 0.195, 0.125, 0.185);
        mesh(hat, G.cyl, m, 0, 0.13, 0, 0.2, 0.06, 0.19);
        mesh(hat, G.torus, gold, 0, 0.145, 0, 0.2, 0.2, 0.16, Math.PI / 2, 0, 0);
        // feather accent
        mesh(hat, G.capsule, M(0xffcf6a, { rough: 0.5 }), 0.17, 0.2, -0.02, 0.025, 0.09, 0.02, 0.4, 0, -0.75);
        mesh(hat, G.sphere, gold, 0.19, 0.14, 0.01, 0.03, 0.03, 0.03);
        return hat;
      },
    });

    root.userData.parts = {
      body: rig, rig, torso, legs: legParts.legs, knees: legParts.knees,
      arms: [armL.arm, armR.arm], elbows: [armL.elbow, armR.elbow],
      head: headParts.headGroup, eyes: headParts.eyes, brows: headParts.brows, mouth: headParts.mouth,
      coatTailL, coatTailR, weapons: [bladeL, bladeR],
      hair: headParts.hair, phase: 0, amp: 0, crouch: 0, lean: 0, blink: 0,
    };
    return baseModel(root, rig, root.userData.parts, mats, { cfg, characterId: id });
  }

  // Mistral
  const indigo = M(0x3d4ad8, { rough: 0.6 });
  const indigoDark = M(0x232c8c, { rough: 0.68 });
  const ivory = M(0xf2f3fb, { rough: 0.72 });
  const cyan = M(0x4ce6ff, { rough: 0.3, emissive: 0x30cfff, ei: 1.1 });
  const gold = M(0xffd36b, { rough: 0.35, metal: 0.65 });
  const hairMat = M(0xe8ecff, { rough: 0.42 });
  const sneaker = M(0xf5f6fc, { rough: 0.5 });
  style.hairMat = hairMat;
  style.hairStyle = 'high-ponytail';
  style.eyeColor = 0x2c6c8c;
  style.accentMat = cyan;
  style.lipMat = M(0xc46a72, { rough: 0.45 });

  const legParts = buildLegs(rig, mats, {
    thighMat: ivory, shinMat: ivory, shoeMat: sneaker, soleMat: indigoDark, trimMat: cyan, kneeMat: ivory, shoeScale: 0.92,
  });
  // thigh straps / side stripe
  mesh(legParts.legs[0], G.cyl, indigo, 0, -0.16, 0, 0.09, 0.04, 0.09);
  mesh(legParts.legs[1], G.box, indigo, 0.088, -0.22, 0.01, 0.026, 0.18, 0.1);

  const torso = new THREE.Group();
  torso.position.set(0, 0.95, 0);
  rig.add(torso);
  mesh(torso, G.torsoHourglass, ivory, 0, 0, 0, 1.0, 0.98, 0.95);
  // cropped indigo windbreaker
  mesh(torso, G.torsoHourglass, indigo, 0, 0.13, -0.008, 1.04, 0.74, 0.99);
  // high collar & zip
  mesh(torso, G.torus, indigoDark, 0, 0.51, 0, 0.11, 0.11, 0.16, Math.PI / 2, 0, 0);
  mesh(torso, G.box, cyan, 0, 0.34, 0.148, 0.018, 0.3, 0.025);
  // asymmetric white panel + gold band
  mesh(torso, G.box, ivory, 0.09, 0.32, 0.135, 0.11, 0.26, 0.03, 0, 0.25, 0);
  mesh(torso, G.box, gold, 0, 0.155, 0.145, 0.3, 0.035, 0.03);
  // hem + belt
  mesh(torso, G.cyl, indigoDark, 0, 0.155, 0, 0.155, 0.05, 0.135);
  mesh(torso, G.cyl, M(0x1c2446, { rough: 0.55 }), 0, 0.06, 0, 0.156, 0.055, 0.13);
  mesh(torso, G.box, cyan, 0, 0.06, 0.13, 0.06, 0.045, 0.025);
  // energy emblem on back? small front badge
  mesh(torso, G.sphere, gold, -0.1, 0.36, 0.135, 0.028, 0.034, 0.02);

  const armL = buildArm(-1, rig, mats, {
    sleeveMat: indigo, forearmMat: indigoDark, cuffMat: cyan, handMat: skin, shoulderX: 0.232, muscle: 0.92,
  });
  const armR = buildArm(1, rig, mats, {
    sleeveMat: indigo, forearmMat: indigoDark, cuffMat: cyan, handMat: skin, shoulderX: 0.232, muscle: 0.92,
  });
  mesh(armR.arm, G.box, ivory, 0.01, 0.02, 0.02, 0.11, 0.05, 0.13);
  // flowing scarf tails (teal-white gradient)
  const scarfTail = new THREE.Group();
  scarfTail.position.set(0.13, 0.5, -0.08);
  rig.add(scarfTail);
  mesh(scarfTail, G.capsule, M(0xbfefff, { rough: 0.6 }), 0.06, -0.2, -0.06, 0.05, 0.15, 0.035, 0.2, -0.2, -0.28);
  mesh(scarfTail, G.capsule, cyan, 0.11, -0.48, -0.12, 0.042, 0.13, 0.03, 0.25, -0.25, -0.4);

  const bladeL = addWeaponBlade(armL.elbow, -1, mats, style.accentMat, M(0xcdd7e6, { rough: 0.25, metal: 0.85 }));
  const bladeR = addWeaponBlade(armR.elbow, 1, mats, style.accentMat, M(0xcdd7e6, { rough: 0.25, metal: 0.85 }));

  const headParts = buildHead(rig, mats, {
    skinMat: skin,
    hairMat,
    eyeColor: style.eyeColor,
    browMat: hairMat,
    lipMat: style.lipMat,
    hairStyle: 'high-ponytail',
    accentMat: cyan,
    headset: true,
  });
  // glowing wind visor / goggles resting on forehead
  const visor = new THREE.Group();
  visor.position.set(0, 0.24, 0.115);
  headParts.headGroup.add(visor);
  mesh(visor, G.torus, indigoDark, 0, 0, 0, 0.15, 0.11, 0.17, 0, 0, 0);
  mesh(visor, G.sphere, cyan, -0.062, 0, 0.045, 0.06, 0.042, 0.03);
  mesh(visor, G.sphere, cyan, 0.062, 0, 0.045, 0.06, 0.042, 0.03);

  root.userData.parts = {
    body: rig, rig, torso, legs: legParts.legs, knees: legParts.knees,
    arms: [armL.arm, armR.arm], elbows: [armL.elbow, armR.elbow],
    head: headParts.headGroup, eyes: headParts.eyes, brows: headParts.brows, mouth: headParts.mouth,
    scarfTail, weapons: [bladeL, bladeR], visor,
    hair: headParts.hair, phase: 0, amp: 0, crouch: 0, lean: 0, blink: 0,
  };
  return baseModel(root, rig, root.userData.parts, mats, { cfg, characterId: id });
}

// ---------------------------------------------------------------- guards

export function createGuardModel(typeId, opts = {}) {
  const id = GUARD_TYPES[typeId] ? typeId : 'sentry';
  const cfg = GUARD_TYPES[id];
  const boss = !!opts.boss;
  const root = new THREE.Group();
  root.name = `guard-${id}`;
  const rig = new THREE.Group();
  root.add(rig);
  const mats = [];
  const M = (color, o) => {
    const m = makeMat(color, o);
    mats.push(m);
    return m;
  };
  const skin = M(SKIN[id] || 0xd39a72, { rough: 0.55 });
  let scale = 1;
  let parts = null;

  if (id === 'sentry') {
    const navy = M(0x3f6fb5, { rough: 0.62 });
    const navyDark = M(0x274a7c, { rough: 0.68 });
    const vest = M(0x1d2836, { rough: 0.56 });
    const khaki = M(0x3a4658, { rough: 0.76 });
    const boot = M(0x1b1f27, { rough: 0.5 });
    const gold = M(0xffd166, { rough: 0.3, metal: 0.8 });
    const hairMat = M(0x3a2618, { rough: 0.58 });
    const accent = boss ? M(0xffb347, { emissive: 0xff9a1f, ei: 1.5, rough: 0.3 }) : M(0xffd166, { emissive: 0xffb02e, ei: 1.1, rough: 0.3 });
    const batonMat = M(0x1a1f28, { rough: 0.45 });

    const legs = buildLegs(rig, mats, { thighMat: khaki, shinMat: khaki, shoeMat: boot, soleMat: M(0x0c0f14, { rough: 0.6 }), kneeMat: khaki });
    // duty belt
    const torso = new THREE.Group();
    torso.position.set(0, 0.95, 0);
    rig.add(torso);
    mesh(torso, G.torsoAthletic, navy, 0, 0, 0, 1.04, 1.03, 0.99);
    // tactical vest
    mesh(torso, G.torsoAthletic, vest, 0, 0.16, 0.0, 1.07, 0.78, 1.03);
    mesh(torso, G.box, vest, 0, 0.3, 0.142, 0.26, 0.24, 0.05);
    mesh(torso, G.box, navyDark, 0, 0.3, 0.17, 0.18, 0.14, 0.025);
    // radio + shoulder
    mesh(torso, G.box, navyDark, -0.13, 0.39, 0.06, 0.055, 0.11, 0.06);
    mesh(torso, G.box, accent, -0.13, 0.455, 0.06, 0.03, 0.035, 0.04);
    // badge & name bar
    mesh(torso, G.sphere, gold, 0.11, 0.4, 0.147, 0.038, 0.048, 0.022);
    mesh(torso, G.box, gold, 0.11, 0.315, 0.16, 0.085, 0.024, 0.015);
    // belt + pouches
    mesh(torso, G.cyl, M(0x1a1410, { rough: 0.55 }), 0, 0.09, 0, 0.178, 0.055, 0.15);
    mesh(torso, G.box, gold, 0, 0.09, 0.152, 0.06, 0.05, 0.025);
    mesh(torso, G.box, vest, -0.13, 0.06, 0.04, 0.07, 0.09, 0.09);
    mesh(torso, G.box, vest, 0.13, 0.06, 0.04, 0.07, 0.09, 0.09);
    // collar + tie
    mesh(torso, G.torus, navyDark, 0, 0.51, 0.0, 0.095, 0.095, 0.13, Math.PI / 2, 0, 0);
    mesh(torso, G.box, M(0x0f1a2c, { rough: 0.6 }), 0, 0.45, 0.128, 0.045, 0.11, 0.02);
    if (boss) {
      for (const s of [-1, 1]) mesh(torso, G.sphere, gold, s * 0.245, 0.49, 0, 0.085, 0.035, 0.075);
      mesh(torso, G.torus, accent, 0, 0.22, 0, 0.24, 0.34, 0.12, Math.PI / 2, 0, 0);
    }

    const armL = buildArm(-1, rig, mats, { sleeveMat: navy, forearmMat: skin, cuffMat: navyDark, handMat: skin });
    const armR = buildArm(1, rig, mats, { sleeveMat: navy, forearmMat: skin, cuffMat: navyDark, handMat: skin });
    // short-sleeve + shoulder patches
    mesh(armL.arm, G.box, navyDark, 0, 0.02, 0.0, 0.13, 0.08, 0.13);
    mesh(armR.arm, G.box, navyDark, 0, 0.02, 0.0, 0.13, 0.08, 0.13);
    if (boss) {
      mesh(armL.arm, G.sphere, gold, -0.02, 0.045, 0, 0.105, 0.075, 0.105);
      mesh(armR.arm, G.sphere, gold, 0.02, 0.045, 0, 0.105, 0.075, 0.105);
    }

    // baton in right hand
    const baton = new THREE.Group();
    baton.position.set(0, -0.34, 0.02);
    armR.elbow.add(baton);
    mesh(baton, G.cyl, batonMat, 0, 0, 0.16, 0.024, 0.52, 0.024, Math.PI / 2, 0, 0);
    mesh(baton, G.cyl, batonMat, 0, 0, -0.08, 0.03, 0.12, 0.03, Math.PI / 2, 0, 0);
    mesh(baton, G.sphere, accent, 0, 0, 0.46, 0.048, 0.048, 0.048);
    // left hand holds a small flashlight
    mesh(armL.elbow, G.cyl, batonMat, 0, -0.34, 0.05, 0.03, 0.13, 0.03, Math.PI / 2, 0, 0);

    const glasses = M(0x0c1118, { rough: 0.2, metal: 0.3 });
    const headParts = buildHead(rig, mats, {
      skinMat: skin, hairMat, hairStyle: 'short-crop', eyeColor: 0x3a2a1c,
      browMat: hairMat, lipMat: M(0x9a4a45, { rough: 0.5 }), accentMat: accent,
      stubble: true,
      hatBuilder: makeCapBuilder(0x162f5a, gold, 0x0e2144),
    });
    // aviator sunglasses
    const sun = new THREE.Group();
    sun.position.set(0, 0.165, 0.148);
    headParts.headGroup.add(sun);
    for (const s of [-1, 1]) {
      mesh(sun, G.sphere, glasses, s * 0.062, 0, 0, 0.05, 0.035, 0.02);
      mesh(sun, G.box, glasses, s * 0.125, 0, -0.02, 0.02, 0.018, 0.16);
    }
    mesh(sun, G.box, glasses, 0, 0.005, 0, 0.055, 0.012, 0.015);

    scale = boss ? 1.14 : 1.1;
    parts = {
      body: rig, rig, torso, legs: legs.legs, knees: legs.knees,
      arms: [armL.arm, armR.arm], elbows: [armL.elbow, armR.elbow],
      head: headParts.headGroup, eyes: headParts.eyes, brows: headParts.brows, mouth: headParts.mouth,
      weapon: baton, hair: headParts.hair, hat: headParts.hat,
      phase: 0, amp: 0, fall: 0, stagger: 0, seed: 0, crouch: 0, lean: 0,
    };
  } else if (id === 'tactical') {
    // Tactical Guard — teal riot vest, balaclava, headset, shock tonfa.
    const teal = M(0x1f8a8a, { rough: 0.62 });
    const tealDark = M(0x0f4f57, { rough: 0.68 });
    const vest = M(0x14262c, { rough: 0.56 });
    const pants = M(0x212d3a, { rough: 0.76 });
    const boot = M(0x11171c, { rough: 0.5 });
    const gold = M(0xffe066, { rough: 0.3, metal: 0.75 });
    const cyan = M(0x6ff5ff, { rough: 0.3, emissive: 0x3fe6ff, ei: 1.2 });
    const hairMat = M(0x241a14, { rough: 0.58 });
    const accent = boss ? M(0xffb347, { emissive: 0xff8a2a, ei: 1.4 }) : cyan;

    const legs = buildLegs(rig, mats, { thighMat: pants, shinMat: pants, shoeMat: boot, soleMat: M(0x0b1014, { rough: 0.6 }), kneeMat: tealDark, trimMat: teal });
    for (const knee of legs.knees) mesh(knee, G.sphere, vest, 0, -0.02, 0.075, 0.08, 0.075, 0.05);
    const torso = new THREE.Group();
    torso.position.set(0, 0.95, 0);
    rig.add(torso);
    mesh(torso, G.torsoAthletic, teal, 0, 0, 0, 1.03, 1.02, 0.98);
    mesh(torso, G.torsoAthletic, vest, 0, 0.14, 0.005, 1.08, 0.82, 1.04);
    mesh(torso, G.box, teal, 0, 0.3, 0.16, 0.3, 0.12, 0.045);
    mesh(torso, G.box, vest, 0, 0.17, 0.165, 0.24, 0.14, 0.045);
    mesh(torso, G.box, accent, 0.08, 0.33, 0.19, 0.07, 0.05, 0.02);
    mesh(torso, G.box, gold, -0.09, 0.33, 0.19, 0.045, 0.05, 0.02);
    // shoulder radio + pouches
    mesh(torso, G.box, vest, -0.14, 0.43, 0.04, 0.06, 0.12, 0.07);
    mesh(torso, G.box, accent, -0.14, 0.5, 0.04, 0.035, 0.035, 0.045);
    mesh(torso, G.cyl, M(0x1b1f24, { rough: 0.55 }), 0, 0.09, 0, 0.182, 0.06, 0.155);
    mesh(torso, G.box, gold, 0, 0.09, 0.155, 0.065, 0.055, 0.025);
    for (const s of [-1, 1]) mesh(torso, G.box, vest, s * 0.14, 0.055, 0.05, 0.07, 0.1, 0.1);
    mesh(torso, G.torus, tealDark, 0, 0.51, 0, 0.1, 0.1, 0.13, Math.PI / 2, 0, 0);
    if (boss) {
      for (const s of [-1, 1]) mesh(torso, G.sphere, gold, s * 0.25, 0.49, 0, 0.085, 0.04, 0.08);
      mesh(torso, G.torus, accent, 0, 0.22, 0, 0.24, 0.34, 0.12, Math.PI / 2, 0, 0);
    }

    const armL = buildArm(-1, rig, mats, { sleeveMat: teal, forearmMat: tealDark, cuffMat: gold, handMat: vest, shoulderX: 0.235, muscle: 1.02 });
    const armR = buildArm(1, rig, mats, { sleeveMat: teal, forearmMat: tealDark, cuffMat: gold, handMat: vest, shoulderX: 0.235, muscle: 1.02 });
    for (const arm of [armL, armR]) {
      mesh(arm.arm, G.box, vest, 0, 0.02, 0, 0.135, 0.09, 0.135);
      mesh(arm.elbow, G.cyl, vest, 0, -0.1, 0, 0.078, 0.14, 0.078);
    }
    // riot shield on left forearm
    const shield = new THREE.Group();
    shield.position.set(-0.08, -0.08, 0.19);
    shield.rotation.y = 0.22;
    armL.elbow.add(shield);
    mesh(shield, G.box, vest, 0, 0, 0, 0.34, 0.46, 0.04);
    mesh(shield, G.box, accent, 0, 0.1, 0.026, 0.26, 0.05, 0.02);
    mesh(shield, G.box, teal, 0, -0.08, 0.026, 0.2, 0.08, 0.02);
    // shock tonfa right hand
    const tonfa = new THREE.Group();
    tonfa.position.set(0, -0.35, 0.03);
    armR.elbow.add(tonfa);
    mesh(tonfa, G.cyl, M(0x1b2228, { rough: 0.4 }), 0, 0, 0.2, 0.027, 0.56, 0.027, Math.PI / 2, 0, 0);
    mesh(tonfa, G.box, M(0x1b2228, { rough: 0.4 }), 0.06, 0, 0.05, 0.11, 0.05, 0.05);
    mesh(tonfa, G.sphere, accent, 0, 0, 0.5, 0.06, 0.06, 0.08);
    mesh(tonfa, G.torus, accent, 0, 0, 0.44, 0.064, 0.064, 0.08, 0, 0, 0);

    const headParts = buildHead(rig, mats, {
      skinMat: skin, hairMat, hairStyle: 'short-crop', eyeColor: 0x2f3d2c,
      browMat: hairMat, lipMat: M(0x9a4a45, { rough: 0.5 }), accentMat: accent,
      stubble: true,
    });
    // tactical helmet + visor + headset
    const helmet = new THREE.Group();
    helmet.position.set(0, 0.2, -0.01);
    headParts.headGroup.add(helmet);
    mesh(helmet, G.sphere, vest, 0, 0.03, 0, 0.205, 0.15, 0.2);
    mesh(helmet, G.torus, tealDark, 0, -0.03, 0, 0.2, 0.2, 0.09, Math.PI / 2, 0, 0);
    mesh(helmet, G.box, accent, 0, 0.04, 0.185, 0.22, 0.055, 0.04);
    mesh(helmet, G.box, gold, 0.13, 0.09, 0.1, 0.06, 0.03, 0.06);
    mesh(headParts.headGroup, G.torus, tealDark, 0.145, 0.12, 0, 0.085, 0.095, 0.065, 0, Math.PI / 2, 0);
    mesh(headParts.headGroup, G.box, accent, 0.175, 0.12, 0.035, 0.025, 0.05, 0.05);

    scale = boss ? 1.2 : 1.14;
    parts = {
      body: rig, rig, torso, legs: legs.legs, knees: legs.knees,
      arms: [armL.arm, armR.arm], elbows: [armL.elbow, armR.elbow],
      head: headParts.headGroup, eyes: headParts.eyes, brows: headParts.brows, mouth: headParts.mouth,
      weapon: tonfa, shield, hair: headParts.hair, hat: helmet,
      phase: 0, amp: 0, fall: 0, stagger: 0, seed: 0, crouch: 0, lean: 0,
    };
  } else if (id === 'sniper') {
    // Sniper — olive long coat, yellow scarf, beret, long rifle.
    const olive = M(0x7d8c45, { rough: 0.64 });
    const oliveDark = M(0x46522a, { rough: 0.7 });
    const scarf = M(0xffd36b, { rough: 0.7 });
    const leather = M(0x2e261e, { rough: 0.55 });
    const boot = M(0x1f1a15, { rough: 0.5 });
    const metal = M(0x6f7780, { rough: 0.32, metal: 0.6 });
    const hairMat = M(0x2c1f16, { rough: 0.58 });
    const lens = M(0x8ff7ff, { rough: 0.15, metal: 0.3, emissive: 0x4cdfff, ei: 1.0 });

    const legs = buildLegs(rig, mats, { thighMat: oliveDark, shinMat: oliveDark, shoeMat: boot, soleMat: M(0x100e0b, { rough: 0.6 }), kneeMat: olive, shoeScale: 0.98 });
    // long coat tails behind
    const coatTailL = new THREE.Group();
    coatTailL.position.set(-0.13, 0.5, -0.02);
    rig.add(coatTailL);
    mesh(coatTailL, G.capsule, olive, -0.03, -0.34, -0.03, 0.105, 0.16, 0.07, 0.12, 0, 0.08);
    mesh(coatTailL, G.capsule, olive, -0.06, -0.66, -0.08, 0.085, 0.15, 0.055, 0.2, 0, 0.16);
    const coatTailR = coatTailL.clone();
    coatTailR.position.x = 0.13;
    rig.add(coatTailR);
    mesh(coatTailL, G.torus, scarf, -0.07, -0.88, -0.08, 0.066, 0.066, 0.075, Math.PI / 2, 0, 0);
    mesh(coatTailR, G.torus, scarf, 0.07, -0.88, -0.08, 0.066, 0.066, 0.075, Math.PI / 2, 0, 0);

    const torso = new THREE.Group();
    torso.position.set(0, 0.95, 0);
    rig.add(torso);
    mesh(torso, G.torsoAthletic, olive, 0, 0, 0, 1.02, 1.03, 0.98);
    mesh(torso, G.torsoAthletic, leather, 0, 0.14, 0.005, 1.06, 0.6, 1.03);
    mesh(torso, G.box, oliveDark, 0, 0.28, 0.155, 0.2, 0.2, 0.04);
    mesh(torso, G.box, scarf, 0, 0.42, 0.15, 0.26, 0.05, 0.03);
    mesh(torso, G.cyl, leather, 0, 0.09, 0, 0.178, 0.06, 0.15);
    mesh(torso, G.box, scarf, 0, 0.09, 0.152, 0.07, 0.055, 0.025);
    // ammo pouches
    mesh(torso, G.box, leather, -0.14, 0.12, 0.06, 0.07, 0.11, 0.09);
    mesh(torso, G.box, leather, 0.14, 0.12, 0.06, 0.07, 0.11, 0.09);
    // big yellow scarf + collar
    mesh(torso, G.torus, scarf, 0, 0.53, 0.005, 0.105, 0.105, 0.15, Math.PI / 2, 0, 0);
    const scarfEnd = new THREE.Group();
    scarfEnd.position.set(0.13, 0.5, 0.1);
    torso.add(scarfEnd);
    mesh(scarfEnd, G.capsule, scarf, 0.02, -0.18, 0.02, 0.055, 0.13, 0.035, 0.15, 0, -0.16);
    mesh(scarfEnd, G.capsule, scarf, 0.05, -0.42, 0.03, 0.045, 0.12, 0.03, 0.2, 0, -0.22);
    if (boss) {
      for (const s of [-1, 1]) mesh(torso, G.sphere, M(0xffd166, { rough: 0.3, metal: 0.8 }), s * 0.235, 0.48, 0, 0.082, 0.045, 0.08);
    }

    const armL = buildArm(-1, rig, mats, { sleeveMat: olive, forearmMat: oliveDark, cuffMat: scarf, handMat: leather, shoulderX: 0.228, muscle: 0.94 });
    const armR = buildArm(1, rig, mats, { sleeveMat: olive, forearmMat: oliveDark, cuffMat: scarf, handMat: leather, shoulderX: 0.228, muscle: 0.94 });
    for (const arm of [armL, armR]) mesh(arm.arm, G.sphere, oliveDark, 0, 0.035, 0, 0.105, 0.075, 0.1);

    // long sniper rifle held across right hand
    const rifle = new THREE.Group();
    rifle.position.set(0, -0.34, 0.05);
    rifle.rotation.y = 0.2;
    armR.elbow.add(rifle);
    mesh(rifle, G.cyl, metal, 0, 0, 0.34, 0.028, 0.72, 0.028, Math.PI / 2, 0, 0);
    mesh(rifle, G.box, leather, 0, -0.02, 0.04, 0.07, 0.1, 0.28);
    mesh(rifle, G.box, leather, 0, -0.05, 0.36, 0.09, 0.13, 0.2);
    mesh(rifle, G.cyl, metal, 0, 0.075, 0.3, 0.036, 0.24, 0.036, Math.PI / 2, 0, 0);
    mesh(rifle, G.sphere, lens, 0, 0.075, 0.42, 0.04, 0.04, 0.025);
    mesh(rifle, G.box, scarf, 0, -0.01, 0.66, 0.03, 0.05, 0.12);

    const headParts = buildHead(rig, mats, {
      skinMat: skin, hairMat, hairStyle: 'messy', eyeColor: 0x3a5a3c,
      browMat: hairMat, lipMat: M(0xa85a52, { rough: 0.5 }), accentMat: scarf,
      stubble: true,
      hatBuilder: (group, hy) => {
        const hat = new THREE.Group();
        hat.position.set(0, hy, 0);
        group.add(hat);
        mesh(hat, G.sphere, oliveDark, 0.02, 0.14, -0.01, 0.2, 0.1, 0.19);
        mesh(hat, G.cyl, oliveDark, 0.02, 0.1, 0, 0.205, 0.045, 0.195);
        mesh(hat, G.box, scarf, 0.13, 0.17, 0.08, 0.05, 0.025, 0.05);
        return hat;
      },
    });
    const scope = new THREE.Group();
    scope.position.set(0, 0.2, 0.12);
    headParts.headGroup.add(scope);
    mesh(scope, G.box, leather, 0, 0, 0, 0.28, 0.035, 0.05);
    mesh(scope, G.sphere, lens, -0.07, 0, 0.03, 0.045, 0.042, 0.025);
    mesh(scope, G.sphere, lens, 0.07, 0, 0.03, 0.045, 0.042, 0.025);

    scale = boss ? 1.16 : 1.1;
    parts = {
      body: rig, rig, torso, legs: legs.legs, knees: legs.knees,
      arms: [armL.arm, armR.arm], elbows: [armL.elbow, armR.elbow],
      head: headParts.headGroup, eyes: headParts.eyes, brows: headParts.brows, mouth: headParts.mouth,
      weapon: rifle, coatTailL, coatTailR, scarfEnd, hair: headParts.hair, hat: headParts.hat,
      phase: 0, amp: 0, fall: 0, stagger: 0, seed: 0, crouch: 0, lean: 0,
    };
  } else if (id === 'elite') {
    // Elite Guard — black-and-gold coat, crimson sash, peaked cap, energy glaive.
    const black = M(0x2b2440, { rough: 0.58 });
    const blackDark = M(0x161228, { rough: 0.65 });
    const gold = M(0xffd166, { rough: 0.28, metal: 0.85 });
    const crimson = M(0xd62a4c, { rough: 0.62 });
    const ivory = M(0xf1ecdf, { rough: 0.6 });
    const boot = M(0x14111f, { rough: 0.45 });
    const hairMat = M(0x2a1a14, { rough: 0.55 });
    const glow = M(0xffcf5a, { rough: 0.3, emissive: 0xffb02e, ei: 1.5 });

    const legs = buildLegs(rig, mats, { thighMat: blackDark, shinMat: boot, shoeMat: boot, soleMat: M(0x0c0a14, { rough: 0.55 }), kneeMat: black, trimMat: gold, shoeScale: 1.04 });
    for (const leg of legs.legs) mesh(leg, G.box, gold, 0, -0.2, 0.01, 0.022, 0.2, 0.06);
    // long coat tails
    const coatTailL = new THREE.Group();
    coatTailL.position.set(-0.14, 0.5, -0.02);
    rig.add(coatTailL);
    mesh(coatTailL, G.capsule, black, -0.03, -0.36, -0.03, 0.11, 0.17, 0.07, 0.12, 0, 0.08);
    mesh(coatTailL, G.capsule, blackDark, -0.07, -0.7, -0.08, 0.09, 0.15, 0.055, 0.2, 0, 0.18);
    const coatTailR = coatTailL.clone();
    coatTailR.position.x = 0.14;
    rig.add(coatTailR);
    mesh(coatTailL, G.torus, gold, -0.08, -0.9, -0.08, 0.07, 0.07, 0.08, Math.PI / 2, 0, 0);
    mesh(coatTailR, G.torus, gold, 0.08, -0.9, -0.08, 0.07, 0.07, 0.08, Math.PI / 2, 0, 0);
    // glowing crimson lining
    mesh(coatTailL, G.capsule, crimson, 0.04, -0.5, -0.05, 0.03, 0.14, 0.03);
    mesh(coatTailR, G.capsule, crimson, -0.04, -0.5, -0.05, 0.03, 0.14, 0.03);

    const torso = new THREE.Group();
    torso.position.set(0, 0.95, 0);
    rig.add(torso);
    mesh(torso, G.torsoAthletic, black, 0, 0, 0, 1.04, 1.03, 0.99);
    // ivory lapel panel + gold buttons + crimson sash
    mesh(torso, G.box, ivory, 0, 0.34, 0.148, 0.2, 0.24, 0.03);
    mesh(torso, G.box, blackDark, 0, 0.34, 0.165, 0.09, 0.2, 0.02);
    for (const s of [-1, 1]) mesh(torso, G.box, blackDark, s * 0.1, 0.39, 0.155, 0.07, 0.27, 0.035, 0.05, 0, s * -0.22);
    for (const by of [0.16, 0.26, 0.36]) for (const bx of [-0.05, 0.05]) mesh(torso, G.sphere, gold, bx, by, 0.156, 0.022, 0.024, 0.014);
    // diagonal crimson sash
    mesh(torso, G.box, crimson, -0.06, 0.3, 0.16, 0.09, 0.46, 0.03, 0, 0, 0.62);
    mesh(torso, G.sphere, gold, -0.01, 0.47, 0.174, 0.036, 0.04, 0.02);
    mesh(torso, G.cyl, M(0x120f1a, { rough: 0.55 }), 0, 0.08, 0, 0.18, 0.06, 0.152);
    mesh(torso, G.box, gold, 0, 0.08, 0.156, 0.085, 0.06, 0.03);
    // epaulettes with gold fringe + medals
    for (const s of [-1, 1]) {
      mesh(torso, G.sphere, gold, s * 0.235, 0.49, 0, 0.105, 0.045, 0.09);
      mesh(torso, G.box, crimson, s * 0.24, 0.44, 0.04, 0.06, 0.09, 0.06);
    }
    mesh(torso, G.torus, gold, 0.11, 0.37, 0.145, 0.034, 0.034, 0.02, 0, 0, 0);
    mesh(torso, G.torus, crimson, 0, 0.52, 0, 0.105, 0.105, 0.155, Math.PI / 2, 0, 0);
    if (boss) {
      mesh(torso, G.torus, glow, 0, 0.22, 0, 0.25, 0.34, 0.12, Math.PI / 2, 0, 0);
      // cape collar
      mesh(torso, G.capsule, crimson, 0, 0.42, -0.14, 0.16, 0.1, 0.05, 0.2, 0, 0);
    }

    const armL = buildArm(-1, rig, mats, { sleeveMat: black, forearmMat: blackDark, cuffMat: gold, handMat: ivory, shoulderX: 0.235, muscle: 1.0 });
    const armR = buildArm(1, rig, mats, { sleeveMat: black, forearmMat: blackDark, cuffMat: gold, handMat: ivory, shoulderX: 0.235, muscle: 1.0 });
    mesh(armL.arm, G.sphere, gold, -0.02, 0.04, 0, 0.1, 0.07, 0.1);
    mesh(armR.arm, G.sphere, gold, 0.02, 0.04, 0, 0.1, 0.07, 0.1);
    mesh(armL.elbow, G.box, crimson, 0, -0.08, 0.06, 0.1, 0.08, 0.03);

    // energy glaive right hand
    const glaive = new THREE.Group();
    glaive.position.set(0, -0.35, 0.03);
    glaive.rotation.x = -0.25;
    armR.elbow.add(glaive);
    mesh(glaive, G.cyl, M(0x1a1626, { rough: 0.4 }), 0, 0, 0.34, 0.03, 0.8, 0.03, Math.PI / 2, 0, 0);
    mesh(glaive, G.box, gold, 0, 0, 0.76, 0.1, 0.07, 0.16);
    mesh(glaive, G.box, glow, 0, 0, 1.02, 0.045, 0.12, 0.42);
    mesh(glaive, G.cone, glow, 0, 0, 1.28, 0.05, 0.16, 0.05, Math.PI / 2, 0, 0);
    mesh(glaive, G.sphere, crimson, 0, 0, 0.7, 0.07, 0.07, 0.07);
    mesh(glaive, G.cyl, gold, 0, 0, 0.02, 0.042, 0.1, 0.042, Math.PI / 2, 0, 0);

    const headParts = buildHead(rig, mats, {
      skinMat: skin, hairMat, hairStyle: 'quiff', eyeColor: 0x3a2620,
      browMat: hairMat, lipMat: M(0xa6504a, { rough: 0.5 }), accentMat: glow,
      stubble: true,
      hatBuilder: (group, hy) => {
        const hat = new THREE.Group();
        hat.position.set(0, hy, 0);
        group.add(hat);
        mesh(hat, G.cyl, blackDark, 0, 0.12, 0, 0.21, 0.11, 0.2);
        mesh(hat, G.cyl, black, 0, 0.18, 0, 0.235, 0.045, 0.22);
        mesh(hat, G.sphere, black, 0, 0.07, 0.16, 0.16, 0.025, 0.11);
        mesh(hat, G.box, gold, 0, 0.13, 0.185, 0.08, 0.055, 0.025);
        mesh(hat, G.sphere, crimson, 0, 0.13, 0.2, 0.022, 0.026, 0.018);
        mesh(hat, G.torus, gold, 0, 0.1, 0, 0.2, 0.2, 0.07, Math.PI / 2, 0, 0);
        return hat;
      },
    });
    // gold half-mask across the eyes
    const mask = new THREE.Group();
    mask.position.set(0, 0.16, 0.145);
    headParts.headGroup.add(mask);
    mesh(mask, G.sphere, gold, -0.062, 0.01, 0, 0.062, 0.042, 0.022);
    mesh(mask, G.sphere, gold, 0.062, 0.01, 0, 0.062, 0.042, 0.022);
    mesh(mask, G.box, gold, 0, 0.01, 0, 0.055, 0.018, 0.02);

    scale = boss ? 1.26 : 1.19;
    parts = {
      body: rig, rig, torso, legs: legs.legs, knees: legs.knees,
      arms: [armL.arm, armR.arm], elbows: [armL.elbow, armR.elbow],
      head: headParts.headGroup, eyes: headParts.eyes, brows: headParts.brows, mouth: headParts.mouth,
      weapon: glaive, coatTailL, coatTailR, hair: headParts.hair, hat: headParts.hat,
      phase: 0, amp: 0, fall: 0, stagger: 0, seed: 0, crouch: 0, lean: 0,
    };
  } else if (id === 'warden') {
    const orange = M(0xff9a48, { rough: 0.58 });
    const charcoal = M(0x2a2f3a, { rough: 0.66 });
    const armor = M(0x3d4654, { rough: 0.45, metal: 0.4 });
    const dark = M(0x171b22, { rough: 0.6 });
    const gold = M(0xffc85a, { rough: 0.32, metal: 0.75 });
    const hairMat = M(0x3d2a1c, { rough: 0.6 });

    const legs = buildLegs(rig, mats, {
      thighMat: charcoal, shinMat: charcoal, shoeMat: dark, soleMat: M(0x0d1015, { rough: 0.6 }),
      kneeMat: orange, shoeScale: 1.12,
    });
    // armored knee pads
    for (const knee of legs.knees) {
      mesh(knee, G.sphere, armor, 0, -0.02, 0.07, 0.088, 0.09, 0.055);
    }
    const torso = new THREE.Group();
    torso.position.set(0, 0.95, 0);
    rig.add(torso);
    mesh(torso, G.torsoBulky, charcoal, 0, 0, 0, 1.0, 1.0, 0.98);
    // heavy chest armor plates
    mesh(torso, G.torsoBulky, armor, 0, 0.13, 0.015, 1.03, 0.8, 1.03);
    mesh(torso, G.box, orange, 0, 0.35, 0.2, 0.34, 0.12, 0.05);
    mesh(torso, G.box, armor, 0, 0.18, 0.2, 0.38, 0.1, 0.05);
    mesh(torso, G.box, gold, 0, 0.35, 0.228, 0.1, 0.06, 0.02);
    // huge shoulder pauldrons
    for (const s of [-1, 1]) {
      mesh(torso, G.sphere, orange, s * 0.31, 0.49, 0, 0.145, 0.11, 0.15);
      mesh(torso, G.sphere, armor, s * 0.32, 0.43, 0, 0.12, 0.09, 0.13);
      if (boss) mesh(torso, G.box, gold, s * 0.32, 0.55, 0, 0.16, 0.04, 0.14, 0, 0, s * -0.2);
    }
    // utility belt + armor tassets
    mesh(torso, G.cyl, dark, 0, 0.07, 0, 0.25, 0.075, 0.21);
    mesh(torso, G.box, gold, 0, 0.07, 0.21, 0.1, 0.07, 0.03);
    mesh(torso, G.box, armor, 0, -0.02, 0.16, 0.34, 0.16, 0.07);
    mesh(torso, G.torus, orange, 0, 0.52, 0, 0.145, 0.145, 0.18, Math.PI / 2, 0, 0);
    if (boss) {
      mesh(torso, G.torus, M(0xff5a3d, { emissive: 0xff4a2a, ei: 1.4, rough: 0.3 }), 0, 0.26, 0, 0.34, 0.36, 0.12, Math.PI / 2, 0, 0);
    }

    const armL = buildArm(-1, rig, mats, {
      sleeveMat: charcoal, forearmMat: armor, cuffMat: orange, handMat: dark, shoulderX: 0.285, muscle: 1.25,
    });
    const armR = buildArm(1, rig, mats, {
      sleeveMat: charcoal, forearmMat: armor, cuffMat: orange, handMat: dark, shoulderX: 0.285, muscle: 1.25,
    });
    // armored gauntlets
    for (const arm of [armL, armR]) {
      mesh(arm.elbow, G.cyl, armor, 0, -0.1, 0, 0.088, 0.16, 0.088);
      mesh(arm.elbow, G.sphere, arm === armR ? orange : armor, 0.075, -0.1, 0, 0.03, 0.08, 0.065);
    }

    // tower sledgehammer in right hand
    const hammer = new THREE.Group();
    hammer.position.set(0, -0.36, 0.03);
    hammer.rotation.x = -0.35;
    armR.elbow.add(hammer);
    mesh(hammer, G.cyl, M(0x4a3324, { rough: 0.62 }), 0, 0, 0.36, 0.034, 0.8, 0.034, Math.PI / 2, 0, 0);
    mesh(hammer, G.box, armor, 0, 0, 0.78, 0.48, 0.2, 0.24);
    mesh(hammer, G.box, orange, 0, 0, 0.9, 0.5, 0.12, 0.08);
    mesh(hammer, G.box, gold, 0, 0, 0.66, 0.5, 0.1, 0.06);

    const headParts = buildHead(rig, mats, {
      skinMat: skin, hairMat, hairStyle: 'bald-moustache', eyeColor: 0x33231a,
      browMat: hairMat, lipMat: M(0x8d4338, { rough: 0.55 }), accentMat: orange, stubble: true,
    });
    // scar over right eyebrow + comm headset
    mesh(headParts.headGroup, G.box, M(0xb56a6a, { rough: 0.6 }), 0.095, 0.22, 0.142, 0.07, 0.012, 0.012, 0, 0, -0.5);
    mesh(headParts.headGroup, G.torus, dark, 0.14, 0.15, 0, 0.09, 0.1, 0.07, 0, Math.PI / 2, 0);
    mesh(headParts.headGroup, G.box, orange, 0.17, 0.14, 0.03, 0.025, 0.05, 0.045);

    scale = boss ? 1.3 : 1.24;
    parts = {
      body: rig, rig, torso, legs: legs.legs, knees: legs.knees,
      arms: [armL.arm, armR.arm], elbows: [armL.elbow, armR.elbow],
      head: headParts.headGroup, eyes: headParts.eyes, brows: headParts.brows, mouth: headParts.mouth,
      weapon: hammer, hair: headParts.hair, hat: null,
      phase: 0, amp: 0, fall: 0, stagger: 0, seed: 0, crouch: 0, lean: 0,
    };
  } else if (id === 'scout') {
    // scout — nimble Sunset Runner
    const crimson = M(0xd23a52, { rough: 0.62 });
    const crimsonDark = M(0x7c1e30, { rough: 0.7 });
    const jogger = M(0x1b2030, { rough: 0.78 });
    const mint = M(0x5ff0d6, { rough: 0.4, emissive: 0x2fd8c0, ei: 0.6 });
    const gold = M(0xffd36b, { rough: 0.35, metal: 0.5 });
    const shoe = M(0xf3f1ea, { rough: 0.5 });
    const hairMat = M(0x241812, { rough: 0.55 });

    const legs = buildLegs(rig, mats, {
      thighMat: jogger, shinMat: jogger, shoeMat: shoe, soleMat: crimsonDark, trimMat: mint, kneeMat: jogger, shoeScale: 0.9,
      legX: 0.098,
    });
    mesh(legs.legs[0], G.box, gold, -0.075, -0.2, 0.01, 0.02, 0.16, 0.08);
    mesh(legs.legs[1], G.box, gold, 0.075, -0.2, 0.01, 0.02, 0.16, 0.08);
    const torso = new THREE.Group();
    torso.position.set(0, 0.95, 0);
    rig.add(torso);
    mesh(torso, G.torsoSlim, crimson, 0, 0, 0, 1.02, 1.01, 0.97);
    // hoodie pocket + drawstrings + emblem
    mesh(torso, G.box, crimsonDark, 0, 0.18, 0.145, 0.22, 0.12, 0.04);
    mesh(torso, G.box, gold, -0.04, 0.42, 0.14, 0.014, 0.14, 0.02, 0.1, 0, 0.08);
    mesh(torso, G.box, gold, 0.04, 0.42, 0.14, 0.014, 0.14, 0.02, 0.1, 0, -0.08);
    mesh(torso, G.box, gold, 0, 0.28, 0.155, 0.12, 0.04, 0.025);
    mesh(torso, G.box, mint, 0, 0.36, 0.15, 0.16, 0.035, 0.03);
    // hood bunched behind neck
    mesh(torso, G.torus, crimsonDark, 0, 0.5, -0.05, 0.13, 0.12, 0.2, Math.PI / 2, 0, 0);
    mesh(torso, G.cyl, crimsonDark, 0, 0.03, 0, 0.152, 0.055, 0.135);
    if (boss) {
      for (const s of [-1, 1]) mesh(torso, G.sphere, gold, s * 0.22, 0.46, 0, 0.08, 0.055, 0.085);
      mesh(torso, G.torus, M(0xff5a7a, { emissive: 0xff3a6a, ei: 1.2 }), 0, 0.2, 0, 0.21, 0.3, 0.12, Math.PI / 2, 0, 0);
    }

    const armL = buildArm(-1, rig, mats, {
      sleeveMat: crimson, forearmMat: crimson, cuffMat: crimsonDark, handMat: skin, shoulderX: 0.225, muscle: 0.88,
    });
    const armR = buildArm(1, rig, mats, {
      sleeveMat: crimson, forearmMat: crimson, cuffMat: crimsonDark, handMat: skin, shoulderX: 0.225, muscle: 0.88,
    });
    // running armband
    mesh(armL.elbow, G.box, mint, 0, -0.16, 0.05, 0.1, 0.05, 0.03);

    // shock rod in right hand
    const rod = new THREE.Group();
    rod.position.set(0, -0.34, 0.02);
    armR.elbow.add(rod);
    mesh(rod, G.cyl, M(0x20262f, { rough: 0.4 }), 0, 0, 0.2, 0.026, 0.5, 0.026, Math.PI / 2, 0, 0);
    mesh(rod, G.cyl, gold, 0, 0, 0.06, 0.036, 0.09, 0.036, Math.PI / 2, 0, 0);
    mesh(rod, G.sphere, M(0x7ff8ff, { emissive: 0x5ff0ff, ei: 2.2 }), 0, 0, 0.48, 0.058, 0.058, 0.07);
    mesh(rod, G.torus, M(0x7ff8ff, { emissive: 0x5ff0ff, ei: 1.6 }), 0, 0, 0.43, 0.062, 0.062, 0.08, 0, 0, 0);

    const headParts = buildHead(rig, mats, {
      skinMat: skin, hairMat, hairStyle: 'messy', eyeColor: 0x3a5a3c,
      browMat: hairMat, lipMat: M(0xb55a5e, { rough: 0.5 }), accentMat: mint,
      hatBuilder: (group, hy) => {
        const hat = new THREE.Group();
        hat.position.set(0, hy, 0);
        group.add(hat);
        const capMat = M(0xc22d47, { rough: 0.7 });
        mesh(hat, G.sphere, capMat, 0, 0.155, -0.005, 0.18, 0.105, 0.175);
        mesh(hat, G.cyl, capMat, 0, 0.085, 0, 0.183, 0.05, 0.178);
        // backwards brim
        mesh(hat, G.sphere, capMat, 0, 0.06, -0.18, 0.13, 0.02, 0.11);
        mesh(hat, G.box, gold, 0, 0.11, 0.17, 0.09, 0.025, 0.02);
        // ponytail pokes out the back
        mesh(hat, G.sphere, hairMat, 0, 0.1, -0.19, 0.075, 0.07, 0.08);
        mesh(hat, G.capsule, hairMat, 0, 0.0, -0.27, 0.052, 0.09, 0.055, -0.5, 0, 0);
        mesh(hat, G.capsule, hairMat, 0.02, -0.16, -0.29, 0.042, 0.075, 0.045, -0.15, 0, -0.12);
        return hat;
      },
    });
    // sporty goggles around forehead
    const gog = new THREE.Group();
    gog.position.set(0, 0.235, 0.1);
    headParts.headGroup.add(gog);
    mesh(gog, G.torus, crimsonDark, 0, 0, 0, 0.148, 0.105, 0.17, 0, 0, 0);
    mesh(gog, G.sphere, M(0x8ff7ff, { rough: 0.15, metal: 0.3, emissive: 0x4cdfff, ei: 0.7 }), -0.06, 0, 0.045, 0.058, 0.04, 0.03);
    mesh(gog, G.sphere, M(0x8ff7ff, { rough: 0.15, metal: 0.3, emissive: 0x4cdfff, ei: 0.7 }), 0.06, 0, 0.045, 0.058, 0.04, 0.03);

    scale = boss ? 1.14 : 1.03;
    parts = {
      body: rig, rig, torso, legs: legs.legs, knees: legs.knees,
      arms: [armL.arm, armR.arm], elbows: [armL.elbow, armR.elbow],
      head: headParts.headGroup, eyes: headParts.eyes, brows: headParts.brows, mouth: headParts.mouth,
      weapon: rod, hair: headParts.hair, hat: headParts.hat,
      phase: 0, amp: 0, fall: 0, stagger: 0, seed: 0, crouch: 0, lean: 0,
    };
  }

  rig.scale.setScalar(scale);
  root.userData.parts = parts;
  rig.userData.parts = parts;
  if (cfg) root.userData.typeId = id;
  return baseModel(root, rig, parts, mats, { cfg, typeId: id, isGuard: true, boss });
}

// ---------------------------------------------------------------- animation

function blinkEyes(parts, now, seed = 0) {
  const cycle = (now + seed) % 3.7;
  const blink = cycle < 0.12 ? 1 - Math.sin((cycle / 0.12) * Math.PI) * 0.85 : 1;
  for (const e of parts.eyes || []) e.scale.y = blink;
}

function animateHuman(parts, dt, now, cfg = {}) {
  const {
    moving = false,
    running = false,
    speedNorm = 0,
    movingBack = false,
    hidden = false,
    actionT,
    airborne = false,
    parachute = false,
    attackWindup = 0,
    attackStrike = 0,
    stagger = 0,
    fall = 0,
    state = null,
    waiting = false,
    lookYaw = 0,
    seed = 0,
    weaponHold = true,
    enraged = false,
  } = cfg;

  // Guard rigs are built without these counters; without defaults the first
  // += turns them into NaN and the whole model matrix vanishes.
  if (!Number.isFinite(parts.lean)) parts.lean = 0;
  if (!Number.isFinite(parts.crouch)) parts.crouch = 0;
  if (!Number.isFinite(parts.phase)) parts.phase = 0;
  if (!Number.isFinite(parts.amp)) parts.amp = 0;

  const walkSpeed = (running ? 12.5 : 6.8) * (enraged ? 1.22 : 1);
  const targetAmp = moving ? (running ? 1.0 : 0.62) * (movingBack ? -0.7 : 1) : 0;
  parts.phase = (parts.phase || 0) + dt * (moving ? walkSpeed * (0.55 + speedNorm * 0.55) : 0);
  parts.amp += (targetAmp - (parts.amp || 0)) * Math.min(1, dt * 10);
  const ph = parts.phase;
  const amp = parts.amp;
  const legs = parts.legs || [];
  const knees = parts.knees || [];
  const arms = parts.arms || [];
  const elbows = parts.elbows || [];

  // idle breathing / bob
  const aliveBob = moving ? Math.abs(Math.sin(ph)) * 0.045 * Math.abs(amp) : Math.sin(now * 1.6 + seed) * 0.012;
  let rigX = 0;
  let rigY = aliveBob;
  let rigZ = Math.sin(now * 0.9 + seed) * 0.01 + (enraged ? Math.sin(now * 19 + seed) * 0.018 : 0);
  let bodyYaw = 0;

  if (fall > 0) {
    // knocked-down / eliminated: topple backward onto the ground
    parts.rig.rotation.x = -(parts.rig.rotation.x || 0) + (-1.42 * fall - (parts.rig.rotation.x || 0)) * Math.min(1, dt * 10);
    parts.rig.rotation.x = -1.42 * fall;
    parts.rig.position.y = 0.16 * fall;
    parts.rig.rotation.z = 0.12 * fall;
    parts.rig.scale.setScalar(parts.rig.userData.baseScale || parts.rig.scale.x);
    // limbs relax
    legs.forEach((l) => { l.rotation.x += (0 - l.rotation.x) * Math.min(1, dt * 7); });
    knees.forEach((k) => { k.rotation.x += (0.25 * fall - k.rotation.x) * Math.min(1, dt * 7); });
    arms.forEach((a, i) => {
      a.rotation.x += ((i === 0 ? -0.5 : 0.4) * fall - a.rotation.x) * Math.min(1, dt * 7);
      a.rotation.z += ((i === 0 ? -0.5 : 0.6) * fall - a.rotation.z) * Math.min(1, dt * 7);
    });
    elbows.forEach((e) => { e.rotation.x += (-0.5 * fall - e.rotation.x) * Math.min(1, dt * 7); });
    return;
  }

  // Reset knock-down state.
  parts.rig.rotation.x = rigX;
  parts.rig.rotation.z = rigZ;
  parts.rig.position.y = rigY;

  if (!parts.rig.userData.baseScale) parts.rig.userData.baseScale = parts.rig.scale.x;

  // --- leg swing ---
  if (airborne) {
    for (const [i, leg] of legs.entries()) {
      const targetX = parachute ? -0.18 : (i === 0 ? -0.55 : -0.2);
      leg.rotation.x += (targetX - leg.rotation.x) * Math.min(1, dt * 7);
      leg.rotation.z = 0;
    }
    for (const [i, knee] of knees.entries()) {
      const targetK = parachute ? 0.3 : (i === 0 ? 0.9 : 0.45);
      knee.rotation.x += (targetK - knee.rotation.x) * Math.min(1, dt * 7);
    }
  } else {
    for (let i = 0; i < legs.length; i++) {
      const dir = i === 0 ? 1 : -1;
      const s = Math.sin(ph + (i === 0 ? 0 : Math.PI));
      const legSwing = -s * amp * 0.72;
      const crouchBend = hidden ? -0.5 : 0;
      const lunge = actionT !== undefined ? (i === 1 ? -0.5 * Math.sin(actionT * Math.PI) : 0.35 * Math.sin(actionT * Math.PI)) : 0;
      const targetLeg = legSwing + crouchBend + lunge;
      legs[i].rotation.x += (targetLeg - legs[i].rotation.x) * Math.min(1, dt * 18);
      legs[i].rotation.z = dir * (hidden ? 0.12 : 0.02);
      // knee bends as the leg travels backward / during crouch
      const bendSin = Math.max(0, -s * dir) * Math.abs(amp) * 1.05;
      const targetKnee = bendSin + (hidden ? 0.95 : 0.06) + (actionT !== undefined ? 0.3 * Math.sin(actionT * Math.PI) : 0);
      if (knees[i]) knees[i].rotation.x += (targetKnee - knees[i].rotation.x) * Math.min(1, dt * 16);
    }
  }

  // --- arm swing ---
  for (let i = 0; i < arms.length; i++) {
    const side = i === 0 ? -1 : 1;
    const s = Math.sin(ph + (i === 0 ? 0 : Math.PI));
    let targetArmX = s * amp * 0.62;
    let targetArmZ = side * (0.08 + (moving ? 0.02 : 0.04));
    let targetElbow = -(0.22 + Math.max(0, s * Math.sign(amp)) * 0.55 * Math.abs(amp));
    if (hidden) {
      targetArmX = -0.55 + side * 0.1;
      targetArmZ = side * 0.22;
      targetElbow = -0.95;
    }
    if (airborne) {
      if (parachute) {
        targetArmX = -2.55;
        targetArmZ = side * -0.55;
        targetElbow = -0.35;
      } else {
        targetArmX = -0.4;
        targetArmZ = side * 1.15;
        targetElbow = -0.65;
      }
    }
    if (attackWindup > 0) {
      // weapon arm (right) raised for telegraphed strike; left arm guards
      if (i === 1) {
        targetArmX = -2.5 * attackWindup;
        targetArmZ = 0.35 * attackWindup;
        targetElbow = -0.85 * attackWindup;
      } else {
        targetArmX = -0.8 * attackWindup;
        targetArmZ = -0.4 * attackWindup;
        targetElbow = -1.25 * attackWindup;
      }
    } else if (attackStrike > 0) {
      if (i === 1) {
        targetArmX = 0.55 - 1.15 * attackStrike;
        targetArmZ = 0.15;
        targetElbow = -0.2 + 0.1 * attackStrike;
      } else {
        targetArmX = -0.35;
        targetArmZ = -0.35;
        targetElbow = -0.9;
      }
    } else if (state) {
      // guard alert / search / waiting poses
      if (state === 'ALERT') {
        targetArmX = i === 1 ? -1.35 : -0.3;
        targetArmZ = side * 0.32;
        targetElbow = i === 1 ? -1.0 : -0.7;
      } else if (state === 'CHASE' && !moving) {
        targetArmX = -0.75;
        targetArmZ = side * 0.25;
        targetElbow = -1.15;
      } else if (state === 'DETECT') {
        targetArmX = i === 1 ? -0.95 : -0.25;
        targetElbow = -1.25;
      } else if (state === 'SEARCH') {
        targetArmX = -0.35 + Math.sin(now * 2 + seed + i) * 0.1;
        targetArmZ = side * 0.18;
        targetElbow = -0.75;
      } else if (state === 'PATROL' && waiting) {
        targetArmX = 0.08 + Math.sin(now * 1.2 + seed) * 0.06;
        targetArmZ = side * 0.1;
        targetElbow = -0.35;
      }
    }
    if (actionT !== undefined) {
      // dual-blade takedown slash with both arms
      const sw = Math.sin(actionT * Math.PI);
      targetArmX = -1.4 * sw + (i === 0 ? -0.4 : 0.9) * sw;
      targetArmZ = side * (0.15 + 0.55 * sw);
      targetElbow = -0.5 - 0.6 * sw;
    }
    if (stagger > 0) {
      targetArmX += 0.5 * stagger * side;
      targetArmZ += side * 0.6 * stagger;
    }
    arms[i].rotation.x += (targetArmX - arms[i].rotation.x) * Math.min(1, dt * 14);
    arms[i].rotation.z += (targetArmZ - arms[i].rotation.z) * Math.min(1, dt * 12);
    if (elbows[i]) elbows[i].rotation.x += (targetElbow - elbows[i].rotation.x) * Math.min(1, dt * 14);
  }

  // --- torso lean / twist ---
  let targetLean = moving ? (running ? 0.13 : 0.05) * Math.sign(amp || 1) : 0;
  if (hidden) targetLean = 0.22;
  if (actionT !== undefined) targetLean = 0.24 * Math.sin(actionT * Math.PI);
  if (attackWindup > 0) targetLean = -0.08 * attackWindup;
  if (attackStrike > 0) targetLean = 0.24 * attackStrike;
  if (stagger > 0) targetLean = -0.32 * stagger;
  parts.lean += (targetLean - (parts.lean || 0)) * Math.min(1, dt * 10);
  parts.rig.rotation.x = parts.lean;
  parts.rig.rotation.z = rigZ + Math.sin(now * 0.9 + seed) * 0.008;

  if (actionT !== undefined) bodyYaw = Math.sin(actionT * Math.PI) * 0.35 * (cfg.slashTwist ?? 1);
  parts.rig.rotation.y = bodyYaw;

  // crouch offset
  const targetCrouch = hidden ? -0.2 : 0;
  parts.crouch += (targetCrouch - parts.crouch) * Math.min(1, dt * 9);
  parts.rig.position.y = aliveBob + parts.crouch;

  // --- head look + expression ---
  if (parts.head) {
    const targetYaw = clamp((lookYaw || 0) * 0.65, -0.9, 0.9) + Math.sin(now * 0.55 + seed) * (state === 'PATROL' && waiting ? 0.42 : 0.08);
    const targetPitch = state === 'SEARCH' ? 0.08 : (state === 'DETECT' ? -0.05 : 0);
    parts.head.rotation.y += (targetYaw - parts.head.rotation.y) * Math.min(1, dt * 7);
    parts.head.rotation.x += (targetPitch - parts.head.rotation.x) * Math.min(1, dt * 7);
  }
  blinkEyes(parts, now, seed);

  // expressions: angry brows for alerted guards, worried for hidden player, etc.
  const brows = parts.brows || [];
  const angry = enraged || state === 'ALERT' || state === 'CHASE' || attackWindup > 0 || attackStrike > 0 || actionT !== undefined;
  const browTilt = enraged ? 0.46 : angry ? 0.36 : (state === 'DETECT' || state === 'SEARCH') ? 0.22 : 0.1;
  const browLift = angry ? -0.012 : 0;
  brows.forEach((b, i) => {
    const side = i === 0 ? -1 : 1;
    b.rotation.z += (side * browTilt - b.rotation.z) * Math.min(1, dt * 14);
    b.position.y += (0.088 + browLift - b.position.y) * 0; // keep
  });
  if (parts.mouth) {
    // scale mouth into smile / grit
    const width = angry ? 1.15 : 1.0;
    parts.mouth.scale.x += (width - parts.mouth.scale.x) * Math.min(1, dt * 10);
  }

  // coat tails, scarf, ponytail secondary motion
  const sway = Math.sin(now * 2.2 + seed) * 0.08 + (moving ? Math.sin(ph) * 0.12 * Math.abs(amp) : 0);
  const lift = airborne ? 0.5 : 0;
  if (parts.scarfTail) {
    parts.scarfTail.rotation.x = -0.25 - lift + sway;
    parts.scarfTail.rotation.z = Math.sin(now * 1.7 + seed) * 0.15;
  }
  if (parts.coatTailL && parts.coatTailR) {
    const cSway = Math.sin(now * 2.6 + seed) * 0.05 + (moving ? 0.18 * Math.abs(amp) : 0);
    parts.coatTailL.rotation.x = cSway + (running ? 0.25 : 0);
    parts.coatTailR.rotation.x = -cSway * 0.6 + (running ? 0.2 : 0);
    parts.coatTailL.rotation.z = 0.04 + Math.sin(now * 2.1) * 0.03;
    parts.coatTailR.rotation.z = -0.04 - Math.sin(now * 2.3) * 0.03;
  }
}

export function updateAssassinRig(model, dt, now, state = {}) {
  if (!model || !model.rig) return;
  const parts = model.rig.userData.parts;
  if (!parts) return;
  animateHuman(parts, dt, now, {
    moving: !!state.moving,
    running: !!state.running,
    speedNorm: state.speedNorm || 0,
    hidden: !!state.hidden,
    actionT: state.actionT,
    airborne: !!state.airborne,
    parachute: !!state.parachute,
    lookYaw: state.lookYaw || 0,
    seed: model.characterId === 'vesper' ? 2.1 : model.characterId === 'mistral' ? 4.2 : 0.6,
    slashTwist: 1,
  });
  // ability glow pulse on eyes / accent
  const eyeGlow = state.veil ? 0.9 : state.gale ? 0.8 : 0;
  for (const e of parts.eyes || []) e.scale.z = 1 + eyeGlow * 0.25;
}

export function updateGuardRig(model, dt, now, state = {}) {
  if (!model || !model.rig) return;
  const parts = model.rig.userData.parts;
  if (!parts) return;
  animateHuman(parts, dt, now, {
    moving: !!state.moving,
    running: (state.speedNorm || 0) > 0.42 && state.moving,
    speedNorm: state.speedNorm || 0,
    state: state.state || 'PATROL',
    waiting: !!state.waiting,
    lookYaw: state.lookYaw || 0,
    attackWindup: state.attackWindup || 0,
    attackStrike: state.attackStrike || 0,
    stagger: state.stagger || 0,
    fall: state.fall || 0,
    seed: state.seed || 0,
    enraged: !!state.enraged,
  });
}

export function disposeModel(model) {
  if (!model) return;
  const mats = model.mats || [];
  for (const m of mats) {
    if (m && !m.userData?.shared) m.dispose?.();
  }
  // Fallback traverse for any materials added later (e.g. target/reinforcement extras).
  model.root?.traverse?.((o) => {
    if (o.isMesh && o.material) {
      const list = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of list) {
        if (m && !m.userData?.shared && !mats.includes(m)) m.dispose?.();
      }
    }
  });
}

// ---------------------------------------------------------------- parachute

export function createParachute(colors = {}) {
  const main = colors.main ?? 0xff5f7a;
  const second = colors.second ?? 0xffd36b;
  const third = colors.third ?? 0x4cfff0;
  const group = new THREE.Group();
  group.name = 'parachute';
  group.visible = false;
  const mats = [];
  const M = (c, o) => {
    const m = makeMat(c, o);
    mats.push(m);
    return m;
  };
  const canopy = new THREE.Group();
  canopy.position.set(0, 3.25, 0);
  group.add(canopy);
  const geos = [];
  const domeGeo = new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 0.6, 0, Math.PI * 0.5);
  geos.push(domeGeo);
  const domeMat = M(main, { rough: 0.7, side: THREE.DoubleSide, opacity: 0.96 });
  const stripeMatA = M(second, { rough: 0.65, side: THREE.DoubleSide, opacity: 0.96 });
  const stripeMatB = M(third, { rough: 0.65, side: THREE.DoubleSide, opacity: 0.96 });
  const dome = mesh(canopy, domeGeo, domeMat, 0, 0, 0, 1.75, 0.9, 1.35);
  dome.castShadow = true;
  // colored gores over the canopy
  const goreAGeo = new THREE.SphereGeometry(1.01, 8, 10, Math.PI * 0.42, Math.PI * 0.22, 0, Math.PI * 0.5);
  const goreBGeo = new THREE.SphereGeometry(1.01, 8, 10, Math.PI * 0.86, Math.PI * 0.22, 0, Math.PI * 0.5);
  geos.push(goreAGeo, goreBGeo);
  const goreA = mesh(canopy, goreAGeo, stripeMatA, 0, 0, 0, 1.75, 0.9, 1.35);
  const goreB = mesh(canopy, goreBGeo, stripeMatB, 0, 0, 0, 1.75, 0.9, 1.35);
  goreA.castShadow = false;
  goreB.castShadow = false;
  // rim
  const rimMat = M(0xffffff, { rough: 0.5, emissive: 0xffffff, ei: 0.15 });
  const rimGeo = new THREE.TorusGeometry(1.75, 0.025, 6, 32);
  geos.push(rimGeo);
  mesh(canopy, rimGeo, rimMat, 0, 0.02, 0, 1, 1, 0.78, Math.PI / 2, 0, 0);
  // suspension lines (thin cylinders from canopy rim to harness)
  const lineMat = M(0xf3f7ff, { rough: 0.5, opacity: 0.85 });
  const anchors = [[-1.45, 0.05, -0.8], [1.45, 0.05, -0.8], [-1.45, 0.05, 0.85], [1.45, 0.05, 0.85], [0, 0.05, -1.2], [0, 0.05, 1.2]];
  for (const [ax, ay, az] of anchors) {
    const from = new THREE.Vector3(ax, 3.25 + ay, az);
    const to = new THREE.Vector3(ax * 0.12, 1.35, az * 0.1);
    const dir = to.clone().sub(from);
    const len = dir.length();
    const line = mesh(group, G.cyl, lineMat, (from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2, 0.012, len, 0.012);
    line.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    line.castShadow = false;
  }
  // harness straps
  for (const s of [-1, 1]) {
    mesh(group, G.box, lineMat, s * 0.13, 1.36, 0.02, 0.055, 0.42, 0.045, 0.1, 0, s * 0.12);
  }
  group.userData.mats = mats;
  group.userData.geos = geos;
  return { group, canopy, mats, geos };
}

// keep palette config referenced so tree-shaking keeps it available for future theming
export { CHARACTERS_BY_ID, GUARD_TYPES };
