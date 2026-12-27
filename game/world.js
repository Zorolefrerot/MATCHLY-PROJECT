/* ============================================================
   MATCHLY — Monde voxel (génération + chunks)
   ------------------------------------------------------------
   Un monde ouvert infini : le terrain est généré à la demande
   autour du joueur, par morceaux de 16x16 colonnes sur 64 de haut.

   Blocs (identifiants stables, utilisés par le rendu et la physique) :
     0 air · 1 herbe · 2 terre · 3 pierre · 4 sable · 5 eau
     6 bûche · 7 feuilles · 8 planches · 9 pierre taillée
    10 charbon · 11 fer · 12 or · 13 diamant · 14 redstone
    15 terre cuite · 16 gravier · 17 obsidienne · 18 TNT · 19 verre
   ============================================================ */
(function (global) {
  "use strict";

  const CHUNK_X = 16;
  const CHUNK_Z = 16;
  const CHUNK_Y = 64;
  const WATER_LEVEL = 30;
  const CAVE_BOTTOM = 3;   // profondeur des grottes
  const CAVE_TOP = 26;

  const BLOCKS = [
    { id: 0, name: "air", solid: false, opaque: false },
    { id: 1, name: "grass", texture: "grass", top: "grass_top", bottom: "dirt", solid: true, opaque: true , hardness: 0.6 },
    { id: 2, name: "dirt", texture: "dirt", solid: true, opaque: true , hardness: 0.5 },
    { id: 3, name: "stone", texture: "stone", solid: true, opaque: true , hardness: 1.5 },
    { id: 4, name: "sand", texture: "sand", solid: true, opaque: true , hardness: 0.5 },
    { id: 5, name: "water", texture: "water", solid: false, opaque: false, liquid: true, translucent: true , hardness: 100 },
    { id: 6, name: "log", texture: "log", top: "log_top", bottom: "log_top", solid: true, opaque: true , hardness: 2 },
    { id: 7, name: "leaves", texture: "leaves", solid: true, opaque: false, alphaTest: true , hardness: 0.2 },
    { id: 8, name: "planks", texture: "planks", solid: true, opaque: true , hardness: 2 },
    { id: 9, name: "cobblestone", texture: "cobblestone", solid: true, opaque: true , hardness: 2 },
    { id: 10, name: "coal_ore", texture: "coal_ore", solid: true, opaque: true , hardness: 3 },
    { id: 11, name: "iron_ore", texture: "iron_ore", solid: true, opaque: true , hardness: 3 },
    { id: 12, name: "gold_ore", texture: "gold_ore", solid: true, opaque: true , hardness: 3 },
    { id: 13, name: "diamond_ore", texture: "diamond_ore", solid: true, opaque: true , hardness: 3 },
    { id: 14, name: "redstone_ore", texture: "redstone_ore", solid: true, opaque: true , hardness: 3 },
    { id: 15, name: "bricks", texture: "planks", solid: true, opaque: true , hardness: 2 },
    { id: 16, name: "gravel", texture: "gravel", solid: true, opaque: true , hardness: 0.6 },
    { id: 17, name: "obsidian", texture: "obsidian", solid: true, opaque: true , hardness: 12 },
    { id: 18, name: "tnt", texture: "tnt", solid: true, opaque: true , hardness: 0.5 },
    { id: 19, name: "glass", texture: "glass", solid: true, opaque: false, translucent: true , hardness: 0.3 },
    { id: 20, name: "crafting_table", texture: "crafting_table", solid: true, opaque: true, hardness: 2 },
    { id: 21, name: "furnace", texture: "furnace", solid: true, opaque: true, hardness: 3 },
    { id: 22, name: "chest", texture: "chest", solid: true, opaque: true, hardness: 2 },
    { id: 23, name: "bookshelf", texture: "bookshelf", solid: true, opaque: true, hardness: 1.5 },
  ];

  const BY_NAME = {};
  BLOCKS.forEach((b) => { BY_NAME[b.name] = b.id; });

  /* ---------------- bruit déterministe ---------------- */

  function hash2(x, z, seed) {
    let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(z | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b9);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function hash3(x, y, z, seed) {
    let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x9e3779b1) ^
      Math.imul(z | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b9);
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
    return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
  }

  function smooth(t) { return t * t * (3 - 2 * t); }

  /** Bruit de valeur 2D lissé, [-1 ; 1] */
  function valueNoise2(x, z, seed) {
    const xi = Math.floor(x), zi = Math.floor(z);
    const xf = x - xi, zf = z - zi;
    const u = smooth(xf), v = smooth(zf);
    const a = hash2(xi, zi, seed);
    const b = hash2(xi + 1, zi, seed);
    const c = hash2(xi, zi + 1, seed);
    const d = hash2(xi + 1, zi + 1, seed);
    const top = a + (b - a) * u;
    const bottom = c + (d - c) * u;
    return (top + (bottom - top) * v) * 2 - 1;
  }

  /** Bruit de valeur 3D lissé, [-1 ; 1] */
  function valueNoise3(x, y, z, seed) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = x - xi, yf = y - yi, zf = z - zi;
    const u = smooth(xf), v = smooth(yf), w = smooth(zf);
    const lerp = (a, b, t) => a + (b - a) * t;
    const c000 = hash3(xi, yi, zi, seed);
    const c100 = hash3(xi + 1, yi, zi, seed);
    const c010 = hash3(xi, yi + 1, zi, seed);
    const c110 = hash3(xi + 1, yi + 1, zi, seed);
    const c001 = hash3(xi, yi, zi + 1, seed);
    const c101 = hash3(xi + 1, yi, zi + 1, seed);
    const c011 = hash3(xi, yi + 1, zi + 1, seed);
    const c111 = hash3(xi + 1, yi + 1, zi + 1, seed);
    const x00 = lerp(c000, c100, u);
    const x10 = lerp(c010, c110, u);
    const x01 = lerp(c001, c101, u);
    const x11 = lerp(c011, c111, u);
    return (lerp(lerp(x00, x10, v), lerp(x01, x11, v), w)) * 2 - 1;
  }

  function fbm2(x, z, seed, octaves, persistence, scale) {
    let amplitude = 1, frequency = 1, total = 0, norm = 0;
    for (let i = 0; i < octaves; i++) {
      total += valueNoise2(x * frequency * scale, z * frequency * scale, seed + i * 1013) * amplitude;
      norm += amplitude;
      amplitude *= persistence;
      frequency *= 2;
    }
    return total / norm;
  }

  function fbm3(x, y, z, seed, octaves, persistence, scale) {
    let amplitude = 1, frequency = 1, total = 0, norm = 0;
    for (let i = 0; i < octaves; i++) {
      total += valueNoise3(x * frequency * scale, y * frequency * scale, z * frequency * scale, seed + i * 7919) * amplitude;
      norm += amplitude;
      amplitude *= persistence;
      frequency *= 2;
    }
    return total / norm;
  }

  /* ---------------- biomes ---------------- */

  const BIOMES = {
    plains: { key: "plains", name: "plaines", treeChance: 0.012, grass: 1, tint: 0x6abe30 },
    forest: { key: "forest", name: "forêt", treeChance: 0.075, grass: 1, tint: 0x4f9e2a },
    desert: { key: "desert", name: "désert", treeChance: 0.004, grass: 0, tint: 0xd9c98c },
    mountains: { key: "mountains", name: "montagnes", treeChance: 0.02, grass: 0, tint: 0x8a8f96 },
    snowy: { key: "snowy", name: "neige", treeChance: 0.02, grass: 0, tint: 0xe8f0f5 },
  };
  const BIOME_KEYS = Object.keys(BIOMES);

  function biomeAt(worldX, worldZ, seed) {
    const temperature = fbm2(worldX, worldZ, seed + 77, 3, 0.5, 1 / 320);
    const humidity = fbm2(worldX, worldZ, seed + 991, 3, 0.5, 1 / 260);
    if (temperature > 0.32 && humidity < -0.1) return BIOMES.desert;
    if (temperature < -0.38) return BIOMES.snowy;
    if (temperature > 0.42) return BIOMES.mountains;
    if (humidity > 0.12) return BIOMES.forest;
    return BIOMES.plains;
  }

  function heightAt(worldX, worldZ, seed) {
    const base = fbm2(worldX, worldZ, seed, 5, 0.5, 1 / 180);
    const ridge = Math.abs(fbm2(worldX, worldZ, seed + 313, 4, 0.55, 1 / 90));
    const biome = biomeAt(worldX, worldZ, seed);
    let height = WATER_LEVEL + 4 + base * 16 + ridge * ridge * 26;
    if (biome === BIOMES.desert) height = WATER_LEVEL + 3 + base * 7 + ridge * 6;
    if (biome === BIOMES.snowy) height = WATER_LEVEL + 6 + base * 18 + ridge * ridge * 30;
    if (biome === BIOMES.mountains) height = WATER_LEVEL + 8 + base * 26 + ridge * ridge * 38;
    return Math.max(2, Math.min(CHUNK_Y - 6, Math.round(height)));
  }


  /**
   * Détermine si un arbre pousse en (wx, wz) et renvoie sa forme.
   * Le calcul ne dépend que des coordonnées monde : les arbres sont
   * donc identiques d'un morceau à l'autre et restent continus.
   */
  function treeAt(wx, wz, seed) {
    const biome = biomeAt(wx, wz, seed);
    if (!biome.treeChance) return null;
    const chunkSeed = hash2(Math.floor(wx / CHUNK_X), Math.floor(wz / CHUNK_Z), seed + 555);
    const density = biome.treeChance * (0.6 + chunkSeed * 0.8);
    if (hash2(wx, wz, seed + 999) >= density) return null;
    const h = heightAt(wx, wz, seed);
    if (h <= WATER_LEVEL) return null;
    const trunk = 4 + Math.floor(hash2(wx, wz, seed + 31) * 3);
    const base = h + 1;
    if (base + trunk + 2 >= CHUNK_Y) return null;
    return { trunk, base, leafTop: base + trunk };
  }

  /* ---------------- génération d'un morceau ---------------- */

  function generateChunk(chunkX, chunkZ, seed) {
    const blocks = new Uint8Array(CHUNK_X * CHUNK_Z * CHUNK_Y);
    const heights = new Int16Array(CHUNK_X * CHUNK_Z);
    const biomes = new Uint8Array(CHUNK_X * CHUNK_Z);
    const biomeKeys = BIOME_KEYS;

    const index = (x, y, z) => (y * CHUNK_Z + z) * CHUNK_X + x;
    const worldX = chunkX * CHUNK_X;
    const worldZ = chunkZ * CHUNK_Z;

    for (let z = 0; z < CHUNK_Z; z++) {
      for (let x = 0; x < CHUNK_X; x++) {
        const wx = worldX + x, wz = worldZ + z;
        const h = heightAt(wx, wz, seed);
        const biome = biomeAt(wx, wz, seed);
        const biomeIndex = Math.max(0, biomeKeys.indexOf(biome.key));
        heights[z * CHUNK_X + x] = h;
        biomes[z * CHUNK_X + x] = biomeIndex;

        const top = biome === BIOMES.desert ? BY_NAME.sand
          : biome === BIOMES.snowy ? BY_NAME.stone
          : BY_NAME.grass;
        const filler = biome === BIOMES.desert ? BY_NAME.sand : BY_NAME.dirt;

        for (let y = 0; y <= h; y++) {
          let block = BY_NAME.stone;
          if (y === h) block = top;
          else if (y > h - 4) block = filler;
          else if (y < 6 && hash3(wx, y, wz, seed + 13) > 0.86) block = BY_NAME.gravel;
          blocks[index(x, y, z)] = block;
        }
        // eau jusqu'au niveau de la mer
        for (let y = h + 1; y <= WATER_LEVEL; y++) blocks[index(x, y, z)] = BY_NAME.water;
      }
    }

    // Grottes : bruit 3D sous la surface. Le bruit est évalué sur une
    // grille grossière (tous les 2 blocs) puis interpolé : c'est ~8 fois
    // moins coûteux qu'une évaluation par bloc, pour un rendu identique.
    {
      const STEP = 2;
      const GX = Math.ceil(CHUNK_X / STEP) + 1;
      const GZ = Math.ceil(CHUNK_Z / STEP) + 1;
      const GY = Math.ceil((CAVE_TOP - CAVE_BOTTOM) / STEP) + 1;
      const field = new Float32Array(GX * GY * GZ);
      const caveSeed = seed + 4441;
      for (let gy = 0; gy < GY; gy++) {
        const wy = CAVE_BOTTOM + gy * STEP;
        for (let gz = 0; gz < GZ; gz++) {
          const wz = worldZ + gz * STEP;
          for (let gx = 0; gx < GX; gx++) {
            const wx = worldX + gx * STEP;
            field[(gy * GZ + gz) * GX + gx] = fbm3(wx, wy, wz, caveSeed, 3, 0.55, 1 / 34);
          }
        }
      }
      const lerp = (a, b, t) => a + (b - a) * t;
      for (let y = CAVE_BOTTOM; y < CAVE_TOP; y++) {
        const gy = (y - CAVE_BOTTOM) / STEP;
        const gy0 = Math.floor(gy), gy1 = Math.min(GY - 1, gy0 + 1);
        const ty = smooth(gy - gy0);
        for (let z = 0; z < CHUNK_Z; z++) {
          const gz = z / STEP;
          const gz0 = Math.floor(gz), gz1 = Math.min(GZ - 1, gz0 + 1);
          const tz = smooth(gz - gz0);
          const h = heights[z * CHUNK_X];
          for (let x = 0; x < CHUNK_X; x++) {
            const columnHeight = heights[z * CHUNK_X + x];
            if (y > columnHeight - 2) continue;
            const gx = x / STEP;
            const gx0 = Math.floor(gx), gx1 = Math.min(GX - 1, gx0 + 1);
            const tx = smooth(gx - gx0);
            const i000 = (gy0 * GZ + gz0) * GX + gx0;
            const i100 = (gy0 * GZ + gz0) * GX + gx1;
            const i010 = (gy0 * GZ + gz1) * GX + gx0;
            const i110 = (gy0 * GZ + gz1) * GX + gx1;
            const i001 = (gy1 * GZ + gz0) * GX + gx0;
            const i101 = (gy1 * GZ + gz0) * GX + gx1;
            const i011 = (gy1 * GZ + gz1) * GX + gx0;
            const i111 = (gy1 * GZ + gz1) * GX + gx1;
            const x00 = lerp(field[i000], field[i100], tx);
            const x10 = lerp(field[i010], field[i110], tx);
            const x01 = lerp(field[i001], field[i101], tx);
            const x11 = lerp(field[i011], field[i111], tx);
            const y0v = lerp(x00, x10, tz);
            const y1v = lerp(x01, x11, tz);
            if (lerp(y0v, y1v, ty) > 0.46) blocks[index(x, y, z)] = 0;
          }
        }
      }
    }

    // minerais
    const oreTable = [
      { block: BY_NAME.coal_ore, min: 6, max: 46, chance: 0.012 },
      { block: BY_NAME.iron_ore, min: 4, max: 30, chance: 0.009 },
      { block: BY_NAME.gold_ore, min: 3, max: 18, chance: 0.005 },
      { block: BY_NAME.redstone_ore, min: 2, max: 14, chance: 0.006 },
      { block: BY_NAME.diamond_ore, min: 1, max: 9, chance: 0.004 },
    ];
    for (const ore of oreTable) {
      for (let y = ore.min; y <= ore.max; y++) {
        for (let z = 0; z < CHUNK_Z; z++) {
          for (let x = 0; x < CHUNK_X; x++) {
            if (blocks[index(x, y, z)] !== BY_NAME.stone) continue;
            const wx = worldX + x, wz = worldZ + z;
            if (hash3(wx, y, wz, seed + ore.block * 7919 + y) < ore.chance) {
              blocks[index(x, y, z)] = ore.block;
            }
          }
        }
      }
    }

    // Arbres : le placement est calculé en coordonnées MONDE, puis on
    // ne peint que la partie qui tombe dans ce morceau. Un arbre peut
    // donc déborder sur le morceau voisin sans laisser de trou en bord.
    const MARGIN = 3;
    for (let z = -MARGIN; z < CHUNK_Z + MARGIN; z++) {
      for (let x = -MARGIN; x < CHUNK_X + MARGIN; x++) {
        const wx = worldX + x, wz = worldZ + z;
        const tree = treeAt(wx, wz, seed);
        if (!tree) continue;
        // le tronc
        for (let i = 0; i < tree.trunk; i++) {
          const ty = tree.base + i;
          if (x < 0 || x >= CHUNK_X || z < 0 || z >= CHUNK_Z) continue;
          if (ty < 0 || ty >= CHUNK_Y) continue;
          blocks[index(x, ty, z)] = BY_NAME.log;
        }
        // le feuillage
        for (let ly = tree.leafTop - 2; ly <= tree.leafTop + 1; ly++) {
          const radius = ly >= tree.leafTop ? 1 : 2;
          for (let lz = -radius; lz <= radius; lz++) {
            for (let lx = -radius; lx <= radius; lx++) {
              if (lx === 0 && lz === 0 && ly <= tree.leafTop) continue;
              if (Math.abs(lx) === radius && Math.abs(lz) === radius && radius > 1) continue;
              const tx = x + lx, tz = z + lz, ty = ly;
              if (tx < 0 || tx >= CHUNK_X || tz < 0 || tz >= CHUNK_Z) continue;
              if (ty < 0 || ty >= CHUNK_Y) continue;
              if (blocks[index(tx, ty, tz)] === 0) blocks[index(tx, ty, tz)] = BY_NAME.leaves;
            }
          }
        }
      }
    }

    return { blocks, heights, biomes };
  }

  /* ---------------- monde ---------------- */

  function World(seed) {
    this.seed = seed >>> 0;
    this.chunks = new Map();
    this.edits = new Map();   // modifications jouées, conservées hors génération
  }

  World.prototype.chunkKey = function (cx, cz) { return cx + ":" + cz; };

  World.prototype.getChunk = function (cx, cz) {
    const key = this.chunkKey(cx, cz);
    let chunk = this.chunks.get(key);
    if (chunk) return chunk;
    const generated = generateChunk(cx, cz, this.seed);
    chunk = {
      cx, cz,
      blocks: generated.blocks,
      heights: generated.heights,
      dirty: true,
      mesh: null,
    };
    // on rejoue les modifications déjà effectuées dans ce morceau
    const edits = this.edits.get(key);
    if (edits) {
      for (const [offset, id] of edits) chunk.blocks[offset] = id;
    }
    this.chunks.set(key, chunk);
    return chunk;
  };

  World.prototype.hasChunk = function (cx, cz) {
    return this.chunks.has(this.chunkKey(cx, cz));
  };

  World.prototype.removeChunk = function (cx, cz) {
    this.chunks.delete(this.chunkKey(cx, cz));
  };

  World.prototype.blockAt = function (x, y, z) {
    if (y < 0 || y >= CHUNK_Y) return 0;
    const cx = Math.floor(x / CHUNK_X), cz = Math.floor(z / CHUNK_Z);
    const chunk = this.getChunk(cx, cz);
    const lx = x - cx * CHUNK_X, lz = z - cz * CHUNK_Z;
    return chunk.blocks[(y * CHUNK_Z + lz) * CHUNK_X + lx];
  };

  /**
   * Lecture rapide d'un bloc : le dernier morceau consulté est mis en
   * cache (le maillage interroge surtout les colonnes voisines).
   */
  World.prototype.blockAtFast = function (x, y, z) {
    if (y < 0 || y >= CHUNK_Y) return 0;
    const cx = Math.floor(x / CHUNK_X), cz = Math.floor(z / CHUNK_Z);
    let chunk = this._lastChunk;
    if (chunk === undefined || chunk.cx !== cx || chunk.cz !== cz) {
      chunk = this.getChunk(cx, cz);
      this._lastChunk = chunk;
    }
    const lx = x - cx * CHUNK_X, lz = z - cz * CHUNK_Z;
    return chunk.blocks[(y * CHUNK_Z + lz) * CHUNK_X + lx];
  };

  World.prototype.setBlock = function (x, y, z, id) {
    if (y < 0 || y >= CHUNK_Y) return false;
    const cx = Math.floor(x / CHUNK_X), cz = Math.floor(z / CHUNK_Z);
    const chunk = this.getChunk(cx, cz);
    const lx = x - cx * CHUNK_X, lz = z - cz * CHUNK_Z;
    const offset = (y * CHUNK_Z + lz) * CHUNK_X + lx;
    if (chunk.blocks[offset] === id) return false;
    chunk.blocks[offset] = id;
    chunk.dirty = true;
    // les morceaux voisins doivent être remaillés si le bloc touche une frontière
    if (lx === 0) this.markDirty(cx - 1, cz);
    if (lx === CHUNK_X - 1) this.markDirty(cx + 1, cz);
    if (lz === 0) this.markDirty(cx, cz - 1);
    if (lz === CHUNK_Z - 1) this.markDirty(cx, cz + 1);
    // la modification est mémorisée pour survivre au déchargement du morceau
    const key = this.chunkKey(cx, cz);
    if (!this.edits.has(key)) this.edits.set(key, new Map());
    this.edits.get(key).set(offset, id);
    return true;
  };

  World.prototype.markDirty = function (cx, cz) {
    const chunk = this.chunks.get(this.chunkKey(cx, cz));
    if (chunk) chunk.dirty = true;
  };

  /** Hauteur du terrain (y du premier bloc solide) à une position x/z. */
  World.prototype.surfaceY = function (x, z) {
    const cx = Math.floor(x / CHUNK_X), cz = Math.floor(z / CHUNK_Z);
    const chunk = this.getChunk(cx, cz);
    const lx = x - cx * CHUNK_X, lz = z - cz * CHUNK_Z;
    for (let y = CHUNK_Y - 1; y >= 0; y--) {
      const id = chunk.blocks[(y * CHUNK_Z + lz) * CHUNK_X + lx];
      if (id !== 0 && id !== BY_NAME.water) return y;
    }
    return 0;
  };

  /** Parcours de chunks autour d'un point, du plus proche au plus lointain. */
  World.prototype.forEachChunkInRadius = function (centerX, centerZ, radius, callback) {
    const cx = Math.floor(centerX / CHUNK_X), cz = Math.floor(centerZ / CHUNK_Z);
    const list = [];
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        list.push({ cx: cx + dx, cz: cz + dz, distance: dx * dx + dz * dz });
      }
    }
    list.sort((a, b) => a.distance - b.distance);
    for (const item of list) callback(item.cx, item.cz, item);
  };

  global.MCWorld = {
    World, BLOCKS, BY_NAME, BIOMES,
    CHUNK_X, CHUNK_Z, CHUNK_Y, WATER_LEVEL,
    generateChunk, heightAt, biomeAt, valueNoise2, valueNoise3, fbm2, fbm3,
  };
})(typeof window !== "undefined" ? window : globalThis);
