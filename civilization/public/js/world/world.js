// ============================================================
//  World — monde voxel procédural
//  Génération déterministe par seed : relief, biomes, rivières,
//  lacs/océans, caves, minerais, forêts, plantes.
//  Les modifications (constructions, récoltes, plantations)
//  sont persistées indépendamment de la génération de base.
// ============================================================
import { B, OPAQUE } from './blocks.js';
import { fbm2, fbm3, noise2, toRange } from '../core/noise.js';
import { makeRng, clamp, smoothstep } from '../core/util.js';

export const WORLD_SIZE = 256; // côté du monde (blocks)
export const WORLD_HEIGHT = 48; // hauteur maximale
export const WATER_LEVEL = 22; // niveau de l'eau
export const CHUNK = 16; // taille de chunk (xz)
export const CHUNK_COUNT = WORLD_SIZE / CHUNK;

export const BIOME = {
  OCEAN: 0,
  LAKE: 1,
  PLAINS: 2,
  FOREST: 3,
  HILLS: 4,
  MOUNTAIN: 5,
  DESERT: 6,
  ROCKY: 7,
  FERTILE: 8,
  SNOW: 9,
};

export const BIOME_NAMES = {
  [BIOME.OCEAN]: 'océan',
  [BIOME.LAKE]: 'lac',
  [BIOME.PLAINS]: 'plaines',
  [BIOME.FOREST]: 'forêt',
  [BIOME.HILLS]: 'collines',
  [BIOME.MOUNTAIN]: 'montagne',
  [BIOME.DESERT]: 'désert',
  [BIOME.ROCKY]: 'zone rocheuse',
  [BIOME.FERTILE]: 'terres fertiles',
  [BIOME.SNOW]: 'region enneigée',
};

const idx = (x, y, z) => (y * WORLD_SIZE + z) * WORLD_SIZE + x;
const inBoundsXZ = (x, z) => x >= 0 && z >= 0 && x < WORLD_SIZE && z < WORLD_SIZE;

export class World {
  constructor(seed = 20261227) {
    this.seed = seed;
    this.WORLD_SIZE_REF = WORLD_SIZE;
    this.chunks = new Map(); // "cx,cz" -> { data: Uint8Array, dirty: boolean }
    this.heightMap = new Float32Array(WORLD_SIZE * WORLD_SIZE);
    this.biomeMap = new Uint8Array(WORLD_SIZE * WORLD_SIZE);
    this.walkable = new Uint8Array(WORLD_SIZE * WORLD_SIZE);
    this.trees = []; // {x,y,z,height,stage}
    this.plants = []; // {x,y,z,stage}
    this.buildings = []; // métadonnées de construction
    this.onChange = null; // callback(x,y,z) pour rafraîchir le mesh
    this.onObjectChange = null;
    this._chunkStat = 0;
    this._dirtyCells = []; // modifications post-génération (sauvegarde)
  }

  // ---------- indexation / accès aux blocks ----------
  _chunk(cx, cz) {
    const key = `${cx},${cz}`;
    let c = this.chunks.get(key);
    if (!c) {
      c = { data: new Uint8Array(CHUNK * CHUNK * WORLD_HEIGHT), dirty: true };
      this.chunks.set(key, c);
    }
    return c;
  }

  getBlock(x, y, z) {
    if (!inBoundsXZ(x, z) || y < 0 || y >= WORLD_HEIGHT) return B.AIR;
    const c = this.chunks.get(`${x >> 4},${z >> 4}`);
    if (!c) return B.AIR;
    const lx = x & 15;
    const lz = z & 15;
    return c.data[(y * CHUNK + lz) * CHUNK + lx];
  }

  setBlock(x, y, z, type) {
    if (!inBoundsXZ(x, z) || y < 0 || y >= WORLD_HEIGHT) return false;
    const c = this._chunk(x >> 4, z >> 4);
    const lx = x & 15;
    const lz = z & 15;
    const i = (y * CHUNK + lz) * CHUNK + lx;
    if (c.data[i] === type) return false;
    c.data[i] = type;
    c.dirty = true;
    this._lastChangeChunk = `${x >> 4},${z >> 4}`;
    // mémorise la modification pour la sauvegarde (différence par
    // rapport à la génération de base)
    this._dirtyCells.push([x, y, z, type]);
    if (this.onChange) this.onChange(x, y, z);
    return true;
  }

  isOpaque(x, y, z) {
    return OPAQUE[this.getBlock(x, y, z)] === 1;
  }

  getHeight(x, z) {
    if (!inBoundsXZ(x, z)) return -1;
    return this.heightMap[z * WORLD_SIZE + x];
  }

  getBiome(x, z) {
    if (!inBoundsXZ(x, z)) return BIOME.OCEAN;
    return this.biomeMap[z * WORLD_SIZE + x];
  }

  isWalkable(x, z) {
    if (!inBoundsXZ(x, z)) return false;
    return this.walkable[z * WORLD_SIZE + x] === 1;
  }

  // ---------- génération ----------
  generate() {
    const seed = this.seed;
    const rng = makeRng(seed ^ 0x9e3779b9);
    const hmap = this.heightMap;
    const bmap = this.biomeMap;

    // 1. Relief
    for (let z = 0; z < WORLD_SIZE; z++) {
      for (let x = 0; x < WORLD_SIZE; x++) {
        const cont = fbm2(x / 64, z / 64, seed + 1, 4); // relief vallonné
        const ridge = 1 - Math.abs(2 * fbm2(x / 48, z / 48, seed + 2, 4) - 1);
        const ridgeAmp = fbm2(x / 160, z / 160, seed + 3, 2);
        // aplatissement vers les bords → océan sur le pourtour
        const dx = x - WORLD_SIZE / 2;
        const dz = z - WORLD_SIZE / 2;
        const edge = clamp((Math.max(Math.abs(dx), Math.abs(dz)) / (WORLD_SIZE / 2)) - 0.55, 0, 1);
        let h =
          19 +
          cont * 9 +
          ridge * ridgeAmp * 26 -
          smoothstep(edge) * 16;
        h = clamp(h, 2, WORLD_HEIGHT - 4);
        hmap[z * WORLD_SIZE + x] = h;
      }
    }

    // 2. Biomes
    for (let z = 0; z < WORLD_SIZE; z++) {
      for (let x = 0; x < WORLD_SIZE; x++) {
        const h = hmap[z * WORLD_SIZE + x];
        const temp = fbm2((x + 200) / 90, (z - 120) / 90, seed + 5, 3);
        const humid = fbm2((x - 140) / 90, (z + 90) / 90, seed + 7, 3);
        let biome;
        if (h < WATER_LEVEL - 1) {
          biome = (Math.abs(x - WORLD_SIZE / 2) < 40 && Math.abs(z - WORLD_SIZE / 2) < 40) ? BIOME.LAKE : BIOME.OCEAN;
        } else if (h > 34) {
          biome = BIOME.MOUNTAIN;
        } else if (temp < 0.32) {
          biome = BIOME.SNOW;
        } else if (temp > 0.72 && humid < 0.44) {
          biome = BIOME.DESERT;
        } else if (humid > 0.66 && temp > 0.38 && temp < 0.72) {
          biome = BIOME.FERTILE;
        } else if (humid > 0.56 && temp > 0.38 && temp < 0.72) {
          biome = BIOME.FOREST;
        } else if (contSlope(x, z, hmap) > 0.35) {
          biome = BIOME.HILLS;
        } else if (fbm2(x / 40 + 3, z / 40 - 3, seed + 11, 2) > 0.66) {
          biome = BIOME.ROCKY;
        } else {
          biome = BIOME.PLAINS;
        }
        bmap[z * WORLD_SIZE + x] = biome;
      }
    }

    // 3. Remplissage des colonnes
    for (let z = 0; z < WORLD_SIZE; z++) {
      for (let x = 0; x < WORLD_SIZE; x++) {
        const h = hmap[z * WORLD_SIZE + x];
        const biome = bmap[z * WORLD_SIZE + x];
        const nearWater = Math.abs(h - WATER_LEVEL) <= 1.5;
        const surface =
          biome === BIOME.DESERT ? B.SAND :
          biome === BIOME.SNOW ? B.GRASS :
          biome === BIOME.MOUNTAIN || biome === BIOME.ROCKY ? B.STONE :
          nearWater ? B.SAND : B.GRASS;

        for (let y = 0; y <= Math.max(h, WATER_LEVEL); y++) {
          let type;
          if (y < h) {
            if (y < 7) type = B.STONE;
            else if (y === h - 1 && biome === BIOME.DESERT) type = B.SAND;
            else if (y < h - 1) type = B.DIRT;
            else type = surface;
            if (biome === BIOME.SNOW && y === h) type = B.SNOW;
          } else if (y <= WATER_LEVEL) {
            type = B.WATER;
          } else {
            type = B.AIR;
          }
          this.setBlockSilent(x, y, z, type);
        }
        // neige sur les surfaces hautes en region enneigée
        if (biome === BIOME.SNOW) this.setBlockSilent(x, h + 1, z, B.SNOW);
      }
    }

    // 4. Cavernes (dans la pierre)
    for (let z = 0; z < WORLD_SIZE; z++) {
      for (let x = 0; x < WORLD_SIZE; x++) {
        const h = hmap[z * WORLD_SIZE + x];
        for (let y = 6; y <= h - 2; y++) {
          if (this.getBlock(x, y, z) !== B.STONE) continue;
          const c1 = fbm3(x / 13, y / 13, z / 13, seed + 21, 3);
          const c2 = fbm3(x / 26 + 50, y / 26, z / 26 + 50, seed + 22, 2);
          if (c1 > 0.66 || (c1 > 0.58 && c2 > 0.7)) this.setBlockSilent(x, y, z, B.AIR);
        }
      }
    }

    // 5. Minerais
    const oreTypes = [
      { type: B.COAL, thresh: 0.74, seedOff: 0 },
      { type: B.IRON, thresh: 0.77, seedOff: 7 },
      { type: B.GOLD, thresh: 0.80, seedOff: 14 },
    ];
    for (let z = 0; z < WORLD_SIZE; z++) {
      for (let x = 0; x < WORLD_SIZE; x++) {
        const h = hmap[z * WORLD_SIZE + x];
        const biome = bmap[z * WORLD_SIZE + x];
        for (let y = 5; y <= h - 3; y++) {
          if (this.getBlock(x, y, z) !== B.STONE) continue;
          for (const ore of oreTypes) {
            if (biome === BIOME.DESERT && ore.type !== B.GOLD) continue;
            if (fbm3(x / 9, y / 9, z / 9, seed + 31 + ore.seedOff, 2) > ore.thresh) {
              this.setBlockSilent(x, y, z, ore.type);
              break;
            }
          }
        }
      }
    }

    // 6. Arbres
    for (let z = 0; z < WORLD_SIZE; z++) {
      for (let x = 0; x < WORLD_SIZE; x++) {
        const biome = bmap[z * WORLD_SIZE + x];
        if (biome !== BIOME.FOREST && biome !== BIOME.FERTILE && biome !== BIOME.PLAINS) continue;
        const d = noise2(x / 22, z / 22, seed + 41);
        if (d < 0.58) continue;
        const h = hmap[z * WORLD_SIZE + x];
        if (h <= WATER_LEVEL + 3) continue;
        const base = this._surfaceY(x, z);
        if (this.getBlock(x, base, z) !== B.GRASS) continue;
        this.placeTree(x, base, z, 4 + Math.floor(d * 4), rng);
      }
    }

    // 7. Plantes sauvages (ressources alimentaires / graines)
    for (let z = 0; z < WORLD_SIZE; z++) {
      for (let x = 0; x < WORLD_SIZE; x++) {
        const biome = bmap[z * WORLD_SIZE + x];
        if (biome !== BIOME.FERTILE && biome !== BIOME.FOREST) continue;
        if (noise2(x / 12 + 40, z / 12 - 40, seed + 51) < 0.8) continue;
        const h = hmap[z * WORLD_SIZE + x];
        if (h <= WATER_LEVEL) continue;
        const base = this._surfaceY(x, z);
        if (this.getBlock(x, base, z) !== B.GRASS) continue;
        this.plants.push({ x, y: base + 1, z, stage: 2, kind: 'wild' });
        this.setBlockSilent(x, base + 1, z, B.CROP);
      }
    }

    // 8. Marcheabilité (pas d'eau, pentes raisonnables)
    for (let z = 0; z < WORLD_SIZE; z++) {
      for (let x = 0; x < WORLD_SIZE; x++) {
        const h = hmap[z * WORLD_SIZE + x];
        const ok =
          h > WATER_LEVEL &&
          Math.abs(this.getHeight(x + 1, z) - h) <= 2.5 &&
          Math.abs(this.getHeight(x - 1, z) - h) <= 2.5 &&
          Math.abs(this.getHeight(x, z + 1) - h) <= 2.5 &&
          Math.abs(this.getHeight(x, z - 1) - h) <= 2.5;
        this.walkable[z * WORLD_SIZE + x] = ok ? 1 : 0;
      }
    }

    // 9. Points de départ des clans (4 coins éloignés, zones viables)
    this.spawnPoints = this._findSpawns(rng);

    // 10. Fin du remplissage : marquer tous les chunks dirty pour le mesh
    for (const c of this.chunks.values()) c.dirty = true;
    this._chunkStat = this.chunks.size;
    return this.spawnPoints;
  }

  _surfaceY(x, z) {
    const h = this.getHeight(x, z);
    return h > WATER_LEVEL ? h : WATER_LEVEL + 1;
  }

  setBlockSilent(x, y, z, type) {
    if (!inBoundsXZ(x, z) || y < 0 || y >= WORLD_HEIGHT) return;
    const c = this._chunk(x >> 4, z >> 4);
    const lx = x & 15;
    const lz = z & 15;
    c.data[(y * CHUNK + lz) * CHUNK + lx] = type;
  }

  placeTree(x, baseY, z, height, rng) {
    // tronc
    for (let y = baseY; y < baseY + height; y++) this.setBlockSilent(x, y, z, B.WOOD);
    // canopée (sphere tronquée)
    const top = baseY + height;
    const r = 2.4;
    for (let dy = -2; dy <= 1; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        for (let dz = -3; dz <= 3; dz++) {
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (d > r) continue;
          const lx = x + dx;
          const lz = z + dz;
          const ly = top + dy;
          if (!inBoundsXZ(lx, lz) || ly >= WORLD_HEIGHT) continue;
          if (this.getBlock(lx, ly, lz) !== B.AIR) continue;
          this.setBlockSilent(lx, ly, lz, B.LEAVES);
        }
      }
    }
    // découpe du tronc dans la canopée centrale
    this.setBlockSilent(x, top, z, B.WOOD);
    this.trees.push({ x, y: baseY, z, height, stage: 3 });
  }

  // Cherche 4 points de départ viables, un par coin, suffisamment éloignés
  _findSpawns(rng) {
    const corners = [
      [40, 40],
      [WORLD_SIZE - 40, 40],
      [40, WORLD_SIZE - 40],
      [WORLD_SIZE - 40, WORLD_SIZE - 40],
    ];
    const spawns = [];
    for (const [cx, cz] of corners) {
      let found = null;
      for (let r = 0; r < 40 && !found; r++) {
        for (let a = 0; a < 24 && !found; a++) {
          const ang = (a / 24) * Math.PI * 2;
          const x = Math.round(cx + Math.cos(ang) * r);
          const z = Math.round(cz + Math.sin(ang) * r);
          if (!inBoundsXZ(x, z)) continue;
          const h = this.getHeight(x, z);
          const biome = this.getBiome(x, z);
          if (h <= WATER_LEVEL + 2 || h > 30) continue;
          if (![BIOME.FOREST, BIOME.PLAINS, BIOME.FERTILE, BIOME.HILLS].includes(biome)) continue;
          if (!this.isWalkable(x, z)) continue;
          // de l'eau à proximité (pour l'eau potable)
          let waterNear = false;
          for (let dx = -40; dx <= 40 && !waterNear; dx += 10) {
            for (let dz = -40; dz <= 40 && !waterNear; dz += 10) {
              const wx = x + dx;
              const wz = z + dz;
              if (!inBoundsXZ(wx, wz)) continue;
              if (this.getHeight(wx, wz) <= WATER_LEVEL) waterNear = true;
            }
          }
          if (!waterNear) continue;
          found = { x, z, y: h + 1 };
        }
      }
      if (found) spawns.push(found);
      else spawns.push({ x: cx, z: cz, y: this.getHeight(cx, cz) + 1 });
    }
    return spawns;
  }

  // ---------- objets utiles au simulation ----------
  addBuilding(b) {
    this.buildings.push(b);
    if (this.onObjectChange) this.onObjectChange();
    return b;
  }

  removeBuilding(id) {
    this.buildings = this.buildings.filter((b) => b.id !== id);
    if (this.onObjectChange) this.onObjectChange();
  }

  buildingAt(x, z) {
    for (const b of this.buildings) {
      if (x >= b.x && x < b.x + b.w && z >= b.z && z < b.z + b.d) return b;
    }
    return null;
  }

  nearestBuilding(x, z, ofType = null) {
    let best = null;
    let bestD = Infinity;
    for (const b of this.buildings) {
      if (ofType && b.type !== ofType) continue;
      const cx = b.x + b.w / 2;
      const cz = b.z + b.d / 2;
      const d = (cx - x) ** 2 + (cz - z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  // ---------- persistence ----------
  // Seules les modifications par rapport à la génération de base sont sauvées.
  serialize() {
    return {
      seed: this.seed,
      heightMap: Array.from(this.heightMap),
      biomeMap: Array.from(this.biomeMap),
      walkable: Array.from(this.walkable),
      changes: this._dirtyCells,
      trees: this.trees,
      plants: this.plants,
      buildings: this.buildings,
      spawnPoints: this.spawnPoints,
    };
  }

  // Recharge : on génère la base puis on applique les modifications.
  load(data) {
    this.seed = data.seed ?? this.seed;
    this.generate();
    if (data.heightMap) this.heightMap.set(Float32Array.from(data.heightMap));
    if (data.biomeMap) this.biomeMap.set(Uint8Array.from(data.biomeMap));
    if (data.walkable) this.walkable.set(Uint8Array.from(data.walkable));
    if (data.changes) {
      for (const [x, y, z, t] of data.changes) this.setBlockSilent(x, y, z, t);
    }
    this.trees = data.trees ?? this.trees;
    this.plants = data.plants ?? this.plants;
    this.buildings = data.buildings ?? [];
    this.spawnPoints = data.spawnPoints ?? this.spawnPoints;
    this._dirtyCells = [];
    for (const c of this.chunks.values()) c.dirty = true;
  }
}

function contSlope(x, z, hmap) {
  return Math.abs(hmap[z * WORLD_SIZE + x + 1] - hmap[z * WORLD_SIZE + x]) +
    Math.abs(hmap[(z + 1) * WORLD_SIZE + x] - hmap[z * WORLD_SIZE + x]);
}
