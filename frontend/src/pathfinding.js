// Tile-grid A* pathfinding for guards. Pure JS so it can be unit-tested in Node.

const DIRS = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

export class GridPathfinder {
  constructor(level) {
    this.cols = level.map[0].length;
    this.rows = level.map.length;
    this.tile = level.tileSize || 2.0;
    this.blocked = new Uint8Array(this.cols * this.rows);
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const ch = level.map[r][c];
        if (ch === '#' || ch === 'C') this.blocked[r * this.cols + c] = 1;
      }
    }
  }

  idx(c, r) {
    return r * this.cols + c;
  }

  inBounds(c, r) {
    return c >= 0 && r >= 0 && c < this.cols && r < this.rows;
  }

  isWalkableTile(c, r) {
    return this.inBounds(c, r) && this.blocked[this.idx(c, r)] === 0;
  }

  worldToTile(wx, wz) {
    const c = Math.round(wx / this.tile + (this.cols - 1) / 2);
    const r = Math.round(wz / this.tile + (this.rows - 1) / 2);
    return { c, r };
  }

  tileToWorld(c, r) {
    return {
      x: (c - (this.cols - 1) / 2) * this.tile,
      z: (r - (this.rows - 1) / 2) * this.tile,
    };
  }

  nearestWalkable(c, r, maxRadius = 6) {
    if (this.isWalkableTile(c, r)) return { c, r };
    for (let radius = 1; radius <= maxRadius; radius++) {
      let best = null;
      let bestDist = Infinity;
      for (let dr = -radius; dr <= radius; dr++) {
        for (let dc = -radius; dc <= radius; dc++) {
          if (Math.max(Math.abs(dc), Math.abs(dr)) !== radius) continue;
          const nc = c + dc;
          const nr = r + dr;
          if (!this.isWalkableTile(nc, nr)) continue;
          const d = dc * dc + dr * dr;
          if (d < bestDist) {
            bestDist = d;
            best = { c: nc, r: nr };
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  nearestWalkableWorld(wx, wz) {
    const t = this.worldToTile(wx, wz);
    const n = this.nearestWalkable(t.c, t.r);
    return n ? this.tileToWorld(n.c, n.r) : null;
  }

  // Returns a simplified world-space path (excluding the starting tile).
  findPath(startX, startZ, endX, endZ, maxExpansions = 2500) {
    const s = this.worldToTile(startX, startZ);
    let target = this.worldToTile(endX, endZ);
    if (!this.isWalkableTile(s.c, s.r) || !this.isWalkableTile(target.c, target.r)) {
      const ns = this.nearestWalkable(s.c, s.r);
      const nt = this.nearestWalkable(target.c, target.r);
      if (!ns || !nt) return [];
      s.c = ns.c;
      s.r = ns.r;
      target = nt;
    }
    if (s.c === target.c && s.r === target.r) return [];

    const total = this.cols * this.rows;
    const gScore = new Float32Array(total).fill(Infinity);
    const fScore = new Float32Array(total).fill(Infinity);
    const cameFrom = new Int32Array(total).fill(-1);
    const closed = new Uint8Array(total);
    const startIdx = this.idx(s.c, s.r);
    const goalIdx = this.idx(target.c, target.r);
    gScore[startIdx] = 0;
    fScore[startIdx] = this._heuristic(s.c, s.r, target.c, target.r);

    // Small binary heap storing [f, idx].
    const heap = [];
    const push = (f, idx) => {
      heap.push([f, idx]);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1;
          const r = l + 1;
          let smallest = i;
          if (l < heap.length && heap[l][0] < heap[smallest][0]) smallest = l;
          if (r < heap.length && heap[r][0] < heap[smallest][0]) smallest = r;
          if (smallest === i) break;
          [heap[smallest], heap[i]] = [heap[i], heap[smallest]];
          i = smallest;
        }
      }
      return top;
    };

    push(fScore[startIdx], startIdx);
    let expansions = 0;
    let found = false;
    while (heap.length && expansions < maxExpansions) {
      const [, current] = pop();
      if (closed[current]) continue;
      closed[current] = 1;
      if (current === goalIdx) {
        found = true;
        break;
      }
      expansions++;
      const cc = current % this.cols;
      const cr = Math.floor(current / this.cols);
      for (let d = 0; d < DIRS.length; d++) {
        const [dc, dr, cost] = DIRS[d];
        const nc = cc + dc;
        const nr = cr + dr;
        if (!this.isWalkableTile(nc, nr)) continue;
        if (dc !== 0 && dr !== 0) {
          // Prevent cutting through blocked corners.
          if (!this.isWalkableTile(cc + dc, cr) || !this.isWalkableTile(cc, cr + dr)) continue;
        }
        const ni = this.idx(nc, nr);
        if (closed[ni]) continue;
        const tentative = gScore[current] + cost;
        if (tentative < gScore[ni]) {
          cameFrom[ni] = current;
          gScore[ni] = tentative;
          fScore[ni] = tentative + this._heuristic(nc, nr, target.c, target.r);
          push(fScore[ni], ni);
        }
      }
    }
    if (!found) return [];

    const cells = [];
    let cur = goalIdx;
    while (cur !== startIdx && cur !== -1) {
      cells.push(cur);
      cur = cameFrom[cur];
    }
    cells.reverse();

    // String-pull: greedily skip waypoints when direct walking is possible.
    const points = cells.map((cell) => this.tileToWorld(cell % this.cols, Math.floor(cell / this.cols)));
    const smoothed = [];
    let anchorC = s.c;
    let anchorR = s.r;
    let i = 0;
    while (i < cells.length) {
      let furthest = i;
      for (let j = cells.length - 1; j > i; j--) {
        if (this._clearWalk(anchorC, anchorR, cells[j])) {
          furthest = j;
          break;
        }
      }
      const cell = cells[furthest];
      smoothed.push(points[furthest]);
      anchorC = cell % this.cols;
      anchorR = Math.floor(cell / this.cols);
      i = furthest + 1;
    }
    return smoothed;
  }

  _heuristic(c, r, tc, tr) {
    const dx = Math.abs(c - tc);
    const dy = Math.abs(r - tr);
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
  }

  // True if every tile touched by the straight line between two cell centers is walkable.
  _clearWalk(c1, r1, c2, r2) {
    const steps = Math.ceil(Math.max(Math.abs(c2 - c1), Math.abs(r2 - r1)) * 4);
    if (steps === 0) return true;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const c = c1 + (c2 - c1) * t;
      const r = r1 + (r2 - r1) * t;
      const tc = Math.round(c);
      const tr = Math.round(r);
      if (!this.isWalkableTile(tc, tr)) return false;
      // Check the tile we are crossing near corners too.
      if (Math.abs(c - tc) > 0.2 && Math.abs(r - tr) > 0.2) {
        if (
          !this.isWalkableTile(Math.round(c), Math.round(r - (r - tr))) ||
          !this.isWalkableTile(Math.round(c - (c - tc)), Math.round(r))
        ) {
          return false;
        }
      }
    }
    return true;
  }
}
