// Pathfinding A* sur la grille de navigation du monde.
// Grille de résolution STEP blocks ; un nœud est traversable
// si le monde est walkable sur ses 4 cellules environnantes.
import { dist } from '../core/util.js';

export const STEP = 2; // blocks par cellule de navigation

class MinHeap {
  constructor() {
    this.a = [];
  }
  get size() {
    return this.a.length;
  }
  push(node) {
    const a = this.a;
    a.push(node);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let s = i;
        if (l < a.length && a[l].f < a[s].f) s = l;
        if (r < a.length && a[r].f < a[s].f) s = r;
        if (s === i) break;
        [a[s], a[i]] = [a[i], a[s]];
        i = s;
      }
    }
    return top;
  }
}

export class Pathfinder {
  constructor(world) {
    this.world = world;
    this.gw = Math.ceil(world.WORLD_SIZE_REF / STEP);
    this.open = new MinHeap();
    this.gScore = new Map();
    this.came = new Map();
    this.visited = new Set();
  }

  nodeKey(gx, gz) {
    return gx * 100000 + gz;
  }

  walkableAt(gx, gz) {
    const x = gx * STEP;
    const z = gz * STEP;
    return this.world.isWalkable(x, z) && this.world.isWalkable(x + STEP - 1, z) &&
      this.world.isWalkable(x, z + STEP - 1) && this.world.isWalkable(x + STEP - 1, z + STEP - 1);
  }

  // Retourne une liste de cellules de navigation [gx, gz].
  findPath(sx, sz, tx, tz) {
    const gw = Math.ceil(this.world.WORLD_SIZE_REF / STEP);
    const sgx = clampInt(Math.floor(sx / STEP), 0, gw - 1);
    const sgz = clampInt(Math.floor(sz / STEP), 0, gw - 1);
    const tgx = clampInt(Math.floor(tx / STEP), 0, gw - 1);
    const tgz = clampInt(Math.floor(tz / STEP), 0, gw - 1);

    if (sgx === tgx && sgz === tgz) return [[sgx, sgz]];
    if (!this.walkableAt(tgx, tgz)) {
      // cherche la cellule walkable la plus proche de la cible
      const alt = this.nearestWalkable(tgx, tgz, 8);
      if (!alt) return null;
      [tgx, tgz] = alt;
    }

    this.gScore.clear();
    this.came.clear();
    this.visited.clear();
    this.open = new MinHeap();

    const startKey = this.nodeKey(sgx, sgz);
    this.gScore.set(startKey, 0);
    this.open.push({ gx: sgx, gz: sgz, f: dist(sgx * STEP, sgz * STEP, tgx * STEP, tgz * STEP) });

    const maxNodes = 6000;
    let nodes = 0;
    while (this.open.size && nodes++ < maxNodes) {
      const cur = this.open.pop();
      const key = this.nodeKey(cur.gx, cur.gz);
      if (this.visited.has(key)) continue;
      this.visited.add(key);
      if (cur.gx === tgx && cur.gz === tgz) return this._reconstruct(key);

      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const nx = cur.gx + dx;
        const nz = cur.gz + dy;
        if (nx < 0 || nz < 0 || nx >= gw || nz >= gw) continue;
        if (!this.walkableAt(nx, nz)) continue;
        const diagonal = dx !== 0 && dy !== 0 ? 1.42 : 1;
        const nKey = this.nodeKey(nx, nz);
        if (this.visited.has(nKey)) continue;
        const tent = this.gScore.get(key) + diagonal;
        if (tent < (this.gScore.get(nKey) ?? Infinity)) {
          this.gScore.set(nKey, tent);
          this.came.set(nKey, key);
          this.open.push({ gx: nx, gz: nz, f: tent + dist(nx * STEP, nz * STEP, tgx * STEP, tgz * STEP) });
        }
      }
    }
    return null;
  }

  nearestWalkable(gx, gz, maxR) {
    for (let r = 1; r <= maxR; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const nx = gx + dx;
          const nz = gz + dz;
          if (nx < 0 || nz < 0 || nx >= this.gw || nz >= this.gw) continue;
          if (this.walkableAt(nx, nz)) return [nx, nz];
        }
      }
    }
    return null;
  }

  _reconstruct(key) {
    const path = [];
    while (key != null) {
      const gx = Math.floor(key / 100000);
      const gz = key % 100000;
      path.unshift([gx, gz]);
      key = this.came.get(key);
    }
    return path;
  }
}

function clampInt(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
