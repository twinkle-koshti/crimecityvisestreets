// Pure geometry helpers used by both gameplay and Node tests.
// World is an XZ plane; Y is up (handled by Three.js meshes).

export function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function damp(current, target, lambda, dt) {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function dampAngle(current, target, lambda, dt) {
  let delta = target - current;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return current + delta * (1 - Math.exp(-lambda * dt));
}

export function angleDiff(a, b) {
  let delta = a - b;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

export function dist2D(ax, az, bx, bz) {
  return Math.hypot(ax - bx, az - bz);
}

export function resolveCircle(pos, radius, colliders) {
  let collided = false;
  for (let iteration = 0; iteration < 3; iteration++) {
    let any = false;
    for (let i = 0; i < colliders.length; i++) {
      const b = colliders[i];
      const closestX = clamp(pos.x, b.minX, b.maxX);
      const closestZ = clamp(pos.z, b.minZ, b.maxZ);
      let dx = pos.x - closestX;
      let dz = pos.z - closestZ;
      const d2 = dx * dx + dz * dz;
      if (d2 >= radius * radius) continue;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        const push = radius - d;
        pos.x += (dx / d) * push;
        pos.z += (dz / d) * push;
      } else {
        // Center is inside the box: push out through the nearest face.
        const left = pos.x - b.minX;
        const right = b.maxX - pos.x;
        const top = pos.z - b.minZ;
        const bottom = b.maxZ - pos.z;
        const min = Math.min(left, right, top, bottom);
        if (min === left) pos.x = b.minX - radius;
        else if (min === right) pos.x = b.maxX + radius;
        else if (min === top) pos.z = b.minZ - radius;
        else pos.z = b.maxZ + radius;
      }
      any = true;
      collided = true;
    }
    if (!any) break;
  }
  return collided;
}

// Segment vs AABB intersection (Liang-Barsky slab test).
export function segmentHitsAabb(x1, z1, x2, z2, b) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  let tmin = 0;
  let tmax = 1;
  if (Math.abs(dx) < 1e-9) {
    if (x1 < b.minX || x1 > b.maxX) return false;
  } else {
    let t1 = (b.minX - x1) / dx;
    let t2 = (b.maxX - x1) / dx;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }
  if (Math.abs(dz) < 1e-9) {
    if (z1 < b.minZ || z1 > b.maxZ) return false;
  } else {
    let t1 = (b.minZ - z1) / dz;
    let t2 = (b.maxZ - z1) / dz;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }
  return tmin <= tmax;
}

export function losBlocked(x1, z1, x2, z2, colliders) {
  for (let i = 0; i < colliders.length; i++) {
    if (segmentHitsAabb(x1, z1, x2, z2, colliders[i])) return true;
  }
  return false;
}

// Distance until the ray hits the nearest AABB or maxDist.
export function raycast2D(ox, oz, dx, dz, maxDist, colliders) {
  const len = Math.hypot(dx, dz) || 1;
  const nx = dx / len;
  const nz = dz / len;
  let best = maxDist;
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    let tmin = 0;
    let tmax = best;
    if (Math.abs(nx) < 1e-9) {
      if (ox < b.minX || ox > b.maxX) continue;
    } else {
      let t1 = (b.minX - ox) / nx;
      let t2 = (b.maxX - ox) / nx;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) continue;
    }
    if (Math.abs(nz) < 1e-9) {
      if (oz < b.minZ || oz > b.maxZ) continue;
    } else {
      let t1 = (b.minZ - oz) / nz;
      let t2 = (b.maxZ - oz) / nz;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) continue;
    }
    if (tmin >= 0 && tmin < best) best = tmin;
  }
  return Math.max(0, best);
}
