/* ============================================================
   MATCHLY — Monde voxel (génération + chunks)
   ------------------------------------------------------------
   Un monde ouvert infini : le terrain est généré à la demande
   autour du joueur, par morceaux de 16x16 colonnes sur 64 de haut.

   Le relief combine quatre couches de bruit :
     · continentalité (groses masses terre / océan)
     · relief        (plaines vallonnées)
     · crêtes        (montagnes,|style abrupt)
     · détail        (irrégularités fines)

   Blocs (identifiants stables, utilisés par le rendu et la physique) :
     0 air · 1 herbe · 2 terre · 3 pierre · 4 sable · 5 eau
     6 bûche · 7 feuilles · 8 planches · 9 pierre taillée
    10 charbon · 11 fer · 12 or · 13 diamant · 14 redstone
    15 terre cuite · 16 gravier · 17 obsidienne · 18 TNT · 19 verre
    20 établi · 21 fourneau · 22 coffre · 23 bibliothèque
    24 socle · 25 neige · 26 herbe sauvage · 27-29 fleurs
    30 cactus · 31 bûche de bouleau · 32 feuilles de bouleau
    33 bûche d'épicéa · 34 feuilles d'épicéa · 35 grès
   ============================================================ */
(function (global) {
  "use strict";

  const CHUNK_X = 16;
  const CHUNK_Z = 16;
  const CHUNK_Y = 64;
  const WATER_LEVEL = 30;
  const CAVE_BOTTOM = 2;   // profondeur des grottes
  const CAVE_TOP = 28;

  const BLOCKS = [
    { id: 0, name: "air", solid: false, opaque: false },
    { id: 1, name: "grass", texture: "grass", top: "grass_top", bottom: "dirt", solid: true, opaque: true, hardness: 0.6 },
    { id: 2, name: "dirt", texture: "dirt", solid: true, opaque: true, hardness: 0.5 },
    { id: 3, name: "stone", texture: "stone", solid: true, opaque: true, hardness: 1.5 },
    { id: 4, name: "sand", texture: "sand", solid: true, opaque: true, hardness: 0.5 },
    { id: 5, name: "water", texture: "water", solid: false, opaque: false, liquid: true, translucent: true, hardness: 100 },
    { id: 6, name: "log", texture: "log", top: "log_top", bottom: "log_top", solid: true, opaque: true, hardness: 2 },
    { id: 7, name: "leaves", texture: "leaves", solid: true, opaque: false, alphaTest: true, hardness: 0.2 },
    { id: 8, name: "planks", texture: "planks", solid: true, opaque: true, hardness: 2 },
    { id: 9, name: "cobblestone", texture: "cobblestone", solid: true, opaque: true, hardness: 2 },
    { id: 10, name: "coal_ore", texture: "coal_ore", solid: true, opaque: true, hardness: 3 },
    { id: 11, name: "iron_ore", texture: "iron_ore", solid: true, opaque: true, hardness: 3 },
    { id: 12, name: "gold_ore", texture: "gold_ore", solid: true, opaque: true, hardness: 3 },
    { id: 13, name: "diamond_ore", texture: "diamond_ore", solid: true, opaque: true, hardness: 3 },
    { id: 14, name: "redstone_ore", texture: "redstone_ore", solid: true, opaque: true, hardness: 3 },
    { id: 15, name: "bricks", texture: "planks", solid: true, opaque: true, hardness: 2 },
    { id: 16, name: "gravel", texture: "gravel", solid: true, opaque: true, hardness: 0.6 },
    { id: 17, name: "obsidian", texture: "obsidian", solid: true, opaque: true, hardness: 12 },
    { id: 18, name: "tnt", texture: "tnt", solid: true, opaque: true, hardness: 0.5 },
    { id: 19, name: "glass", texture: "glass", solid: true, opaque: false, translucent: true, hardness: 0.3 },
    { id: 20, name: "crafting_table", texture: "crafting_table", solid: true, opaque: true, hardness: 2 },
    { id: 21, name: "furnace", texture: "furnace", solid: true, opaque: true, hardness: 3 },
    { id: 22, name: "chest", texture: "chest", solid: true, opaque: true, hardness: 2 },
    { id: 23, name: "bookshelf", texture: "bookshelf", solid: true, opaque: true, hardness: 1.5 },
    { id: 24, name: "bedrock", texture: "bedrock", solid: true, opaque: true, hardness: Infinity },
    { id: 25, name: "snow", texture: "snow_side", top: "snow_top", bottom: "dirt", solid: true, opaque: true, hardness: 0.4 },
    { id: 26, name: "short_grass", texture: "short_grass", solid: false, opaque: false, alphaTest: true, model: "cross", hardness: 0.05 },
    { id: 27, name: "flower_red", texture: "flower_red", solid: false, opaque: false, alphaTest: true, model: "cross", hardness: 0.05 },
    { id: 28, name: "flower_yellow", texture: "flower_yellow", solid: false, opaque: false, alphaTest: true, model: "cross", hardness: 0.05 },
    { id: 29, name: "flower_blue", texture: "flower_blue", solid: false, opaque: false, alphaTest: true, model: "cross", hardness: 0.05 },
    { id: 30, name: "cactus", texture: "cactus", top: "cactus_top", bottom: "cactus_top", solid: true, opaque: true, hardness: 0.4 },
    { id: 31, name: "birch_log", texture: "birch_log", top: "birch_log", bottom: "birch_log", solid: true, opaque: true, hardness: 2 },
    { id: 32, name: "birch_leaves", texture: "birch_leaves", solid: true, opaque: false, alphaTest: true, hardness: 0.2 },
    { id: 33, name: "spruce_log", texture: "spruce_log", top: "spruce_log", bottom: "spruce_log", solid: true, opaque: true, hardness: 2 },
    { id: 34, name: "spruce_leaves", texture: "spruce_leaves", solid: true, opaque: false, alphaTest: true, hardness: 0.2 },
    { id: 35, name: "sandstone", texture: "sandstone", solid: true, opaque: true, hardness: 0.8 },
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
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function smooth(t) { return t * t * (3 - 2 * t); }

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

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

  /* ---------------- climat et biomes ---------------- */

  const BIOMES = {
    ocean: { key: "ocean", name: "océan", treeChance: 0, plantChance: 0, tint: 0x2f6fd0, sky: 0x7ec0ee },
    beach: { key: "beach", name: "plage", treeChance: 0, plantChance: 0, tint: 0xdbd09a, sky: 0x8ec8ee },
    plains: { key: "plains", name: "plaines", treeChance: 0.010, plantChance: 0.30, tint: 0x6abe30, sky: 0x7ec0ee },
    forest: { key: "forest", name: "forêt", treeChance: 0.070, plantChance: 0.42, tint: 0x4f9e2a, sky: 0x74b4e4 },
    desert: { key: "desert", name: "désert", treeChance: 0, plantChance: 0, tint: 0xd9c98c, sky: 0x9ed2f0 },
    mountains: { key: "mountains", name: "montagnes", treeChance: 0.016, plantChance: 0.05, tint: 0x8a8f96, sky: 0x86b8e8 },
    snowy: { key: "snowy", name: "neige", treeChance: 0.018, plantChance: 0.02, tint: 0xe8f0f5, sky: 0xb8d4ea },
  };
  const BIOME_KEYS = Object.keys(BIOMES);

  /** Climat d'une colonne : température et humidité, sans dépendre du relief. */
  function climateAt(worldX, worldZ, seed) {
    return {
      temperature: fbm2(worldX, worldZ, seed + 77, 3, 0.5, 1 / 520),
      humidity: fbm2(worldX, worldZ, seed + 991, 3, 0.5, 1 / 340),
    };
  }

  /**
   * Altitude du terrain. Le relief est piloté par la continentalité :
   * une valeur très basse donne un océan profond, une valeur moyenne des
   * plaines, une valeur haute des montagnes.
   */
  const terrainCache = new Map();
  const TERRAIN_CACHE_LIMIT = 8192;

  function terrainAt(worldX, worldZ, seed) {
    const key = worldX + "," + worldZ + "," + seed;
    const cached = terrainCache.get(key);
    if (cached) return cached;
    const result = computeTerrain(worldX, worldZ, seed);
    if (terrainCache.size >= TERRAIN_CACHE_LIMIT) terrainCache.clear();
    terrainCache.set(key, result);
    return result;
  }

  function computeTerrain(worldX, worldZ, seed) {
    const continent = fbm2(worldX, worldZ, seed + 11, 4, 0.5, 1 / 620);
    const relief = fbm2(worldX, worldZ, seed + 29, 4, 0.55, 1 / 170);
    const ridge = Math.abs(fbm2(worldX, worldZ, seed + 313, 4, 0.5, 1 / 95));
    const detail = fbm2(worldX, worldZ, seed + 53, 3, 0.5, 1 / 46);
    const climate = climateAt(worldX, worldZ, seed);

    // 0 = pleine mer, 1 = terre émergée
    const land = smooth(clamp01((continent + 0.18) / 0.32));
    const oceanDepth = (1 - land) * 18;

    let height = WATER_LEVEL - oceanDepth + land * 7;
    height += land * (relief * 11 + ridge * ridge * 34 + detail * 2.6);

    // le désert est plat et légèrement plus bas
    if (climate.temperature > 0.26 && climate.humidity < 0.02) {
      const desert = smooth(clamp01((climate.temperature - 0.26) / 0.22));
      height = height * (1 - desert * 0.55) + (WATER_LEVEL + 4) * desert * 0.55;
    }

    height = Math.max(2, Math.min(CHUNK_Y - 8, Math.round(height)));

    // biome final : la position dans l'eau décide avant le climat
    let biome;
    if (height < WATER_LEVEL - 2) biome = BIOMES.ocean;
    else if (height <= WATER_LEVEL + 1) biome = BIOMES.beach;
    else if (height > WATER_LEVEL + 14) biome = BIOMES.mountains;
    else if (climate.temperature < -0.30) biome = BIOMES.snowy;
    else if (climate.temperature > 0.26 && climate.humidity < 0.05) biome = BIOMES.desert;
    else if (climate.humidity > 0.10) biome = BIOMES.forest;
    else biome = BIOMES.plains;

    return { height, biome, climate, land };
  }

  function heightAt(worldX, worldZ, seed) {
    return terrainAt(worldX, worldZ, seed).height;
  }

  function biomeAt(worldX, worldZ, seed) {
    return terrainAt(worldX, worldZ, seed).biome;
  }

  /* ---------------- végétation ---------------- */

  /**
   * Décide si une colonne porte de l'herbe sauvage ou une fleur.
   * Déterministe en coordonnées monde : la plante ne dépend jamais du
   * morceau dans lequel elle est calculée.
   */
  function plantAt(wx, wz, height, biome, seed) {
    if (!biome.plantChance) return null;
    if (height <= WATER_LEVEL) return null;
    const roll = hash2(wx, wz, seed + 8801);
    if (roll > biome.plantChance) return null;
    // les fleurs sont rares
    if (hash2(wx, wz, seed + 4409) < 0.12) {
      const pick = hash2(wx, wz, seed + 5507);
      if (pick < 0.34) return BY_NAME.flower_red;
      if (pick < 0.67) return BY_NAME.flower_yellow;
      return BY_NAME.flower_blue;
    }
    return BY_NAME.short_grass;
  }

  /* ---------------- arbres ---------------- */

  const TREE_TYPES = {
    oak: { log: "log", leaves: "leaves", trunkMin: 4, trunkMax: 6 },
    birch: { log: "birch_log", leaves: "birch_leaves", trunkMin: 5, trunkMax: 7 },
    spruce: { log: "spruce_log", leaves: "spruce_leaves", trunkMin: 6, trunkMax: 9 },
  };

  /** Choisit le type d'arbre selon le biome et la position. */
  function treeSpeciesAt(biome, wx, wz, seed) {
    if (!biome.treeChance) return null;
    const pick = hash2(wx, wz, seed + 1201);
    switch (biome.key) {
      case "forest":
        if (pick < 0.26) return "birch";
        if (pick < 0.34) return "spruce";
        return "oak";
      case "plains":
        return pick < 0.16 ? "birch" : "oak";
      case "snowy":
      case "mountains":
        return pick < 0.78 ? "spruce" : "oak";
      default:
        return null;
    }
  }

  /**
   * Décide si un arbre pousse en (wx, wz) et renvoie sa forme.
   * Le calcul ne dépend que des coordonnées monde : les arbres sont
   * donc identiques d'un morceau à l'autre et restent continus.
   */
  function treeAt(wx, wz, seed, terrain) {
    const info = terrain || terrainAt(wx, wz, seed);
    const biome = info.biome;
    const species = treeSpeciesAt(biome, wx, wz, seed);
    if (!species) return null;
    const chunkSeed = hash2(Math.floor(wx / CHUNK_X), Math.floor(wz / CHUNK_Z), seed + 555);
    const density = biome.treeChance * (0.6 + chunkSeed * 0.8);
    if (hash2(wx, wz, seed + 999) >= density) return null;
    const h = info.height;
    if (h <= WATER_LEVEL) return null;
    const type = TREE_TYPES[species];
    const trunk = type.trunkMin + Math.floor(hash2(wx, wz, seed + 31) * (type.trunkMax - type.trunkMin + 1));
    const base = h + 1;
    if (base + trunk + 3 >= CHUNK_Y) return null;
    return { species, trunk, base, leafTop: base + trunk, type };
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

    let maxY = 1;

    for (let z = 0; z < CHUNK_Z; z++) {
      for (let x = 0; x < CHUNK_X; x++) {
        const wx = worldX + x, wz = worldZ + z;
        const terrain = terrainAt(wx, wz, seed);
        const h = terrain.height;
        const biome = terrain.biome;
        const biomeIndex = Math.max(0, biomeKeys.indexOf(biome.key));
        heights[z * CHUNK_X + x] = h;
        biomes[z * CHUNK_X + x] = biomeIndex;

        let top, filler;
        if (biome === BIOMES.desert) { top = BY_NAME.sand; filler = BY_NAME.sand; }
        else if (biome === BIOMES.beach) { top = BY_NAME.sand; filler = BY_NAME.sand; }
        else if (biome === BIOMES.snowy) { top = BY_NAME.snow; filler = BY_NAME.dirt; }
        else if (biome === BIOMES.mountains && h > WATER_LEVEL + 24) { top = BY_NAME.snow; filler = BY_NAME.stone; }
        else if (biome === BIOMES.mountains) { top = BY_NAME.stone; filler = BY_NAME.dirt; }
        else if (biome === BIOMES.ocean) { top = BY_NAME.sand; filler = BY_NAME.sand; }
        else { top = BY_NAME.grass; filler = BY_NAME.dirt; }

        for (let y = 0; y <= h; y++) {
          let block = BY_NAME.stone;
          if (y === h) block = top;
          else if (y > h - 4) block = filler;
          else if (y < 8 && hash3(wx, y, wz, seed + 13) > 0.88) block = BY_NAME.gravel;
          blocks[index(x, y, z)] = block;
        }
        // le socle rend le monde incassable par le bas
        blocks[index(x, 0, z)] = BY_NAME.bedrock;
        if (h > 1 && hash3(wx, 1, wz, seed + 17) > 0.72) blocks[index(x, 1, z)] = BY_NAME.bedrock;

        // eau jusqu'au niveau de la mer
        for (let y = h + 1; y <= WATER_LEVEL; y++) {
          blocks[index(x, y, z)] = BY_NAME.water;
          if (y + 1 > maxY) maxY = y + 1;
        }
        if (h + 1 > maxY) maxY = h + 1;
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

    // Filons de minerais : des grappes orientées, comme dans Minecraft.
    const veins = [
      { block: BY_NAME.coal_ore, count: 14, min: 6, max: 48, sizeMin: 4, sizeMax: 12 },
      { block: BY_NAME.iron_ore, count: 11, min: 4, max: 34, sizeMin: 3, sizeMax: 8 },
      { block: BY_NAME.gold_ore, count: 4, min: 2, max: 22, sizeMin: 2, sizeMax: 6 },
      { block: BY_NAME.redstone_ore, count: 6, min: 1, max: 16, sizeMin: 4, sizeMax: 9 },
      { block: BY_NAME.diamond_ore, count: 2, min: 1, max: 12, sizeMin: 2, sizeMax: 5 },
    ];
    for (const vein of veins) {
      for (let n = 0; n < vein.count; n++) {
        const key = hash2(chunkX * 131 + n, chunkZ * 977 + vein.block, seed + vein.block * 7919);
        const key2 = hash2(chunkX * 131 + n * 7, chunkZ * 977 + vein.block * 13, seed + vein.block * 31);
        const key3 = hash2(chunkX * 131 + n * 17, chunkZ * 977 + vein.block * 29, seed + vein.block * 53);
        let vx = Math.floor(key * CHUNK_X);
        let vy = vein.min + Math.floor(key2 * (vein.max - vein.min + 1));
        let vz = Math.floor(key3 * CHUNK_Z);
        const size = vein.sizeMin + Math.floor(hash2(vx + n, vz, seed + 991) * (vein.sizeMax - vein.sizeMin + 1));
        let dx = key3 * 2 - 1, dy = key * 2 - 1, dz = key2 * 2 - 1;
        const len = Math.hypot(dx, dy, dz) || 1;
        dx /= len; dy /= len; dz /= len;
        for (let s = 0; s < size; s++) {
          const bx = Math.round(vx), by = Math.round(vy), bz = Math.round(vz);
          if (bx >= 0 && bx < CHUNK_X && bz >= 0 && bz < CHUNK_Z && by > 1 && by < CHUNK_Y) {
            if (blocks[index(bx, by, bz)] === BY_NAME.stone) blocks[index(bx, by, bz)] = vein.block;
          }
          vx += dx + (key - 0.5) * 0.6;
          vy += dy * 0.7;
          vz += dz + (key2 - 0.5) * 0.6;
        }
      }
    }

    // Végétation : herbe sauvage et fleurs sur les colonnes d'herbe.
    for (let z = 0; z < CHUNK_Z; z++) {
      for (let x = 0; x < CHUNK_X; x++) {
        const wx = worldX + x, wz = worldZ + z;
        const h = heights[z * CHUNK_X + x];
        const biome = BIOMES[biomeKeys[biomes[z * CHUNK_X + x]]];
        if (biome !== BIOMES.plains && biome !== BIOMES.forest) continue;
        const plant = plantAt(wx, wz, h, biome, seed);
        if (!plant) continue;
        if (blocks[index(x, h, z)] !== BY_NAME.grass) continue;
        if (blocks[index(x, h + 1, z)] !== 0) continue;
        blocks[index(x, h + 1, z)] = plant;
        if (h + 2 > maxY) maxY = h + 2;
      }
    }

    // Arbres : le placement est calculé en coordonnées MONDE, puis on
    // ne peint que la partie qui tombe dans ce morceau. Un arbre peut
    // donc déborder sur le morceau voisin sans laisser de trou en bord.
    const MARGIN = 3;
    for (let z = -MARGIN; z < CHUNK_Z + MARGIN; z++) {
      for (let x = -MARGIN; x < CHUNK_X + MARGIN; x++) {
        const wx = worldX + x, wz = worldZ + z;
        const terrain = terrainAt(wx, wz, seed);
        const tree = treeAt(wx, wz, seed, terrain);
        if (!tree) continue;
        const logId = BY_NAME[tree.type.log];
        const leafId = BY_NAME[tree.type.leaves];

        // le tronc
        for (let i = 0; i < tree.trunk; i++) {
          const ty = tree.base + i;
          if (x < 0 || x >= CHUNK_X || z < 0 || z >= CHUNK_Z) continue;
          if (ty < 0 || ty >= CHUNK_Y) continue;
          blocks[index(x, ty, z)] = logId;
          if (ty + 1 > maxY) maxY = ty + 1;
        }

        if (tree.species === "spruce") {
          // silhouette conique : du sommet vers le bas, les étages s'élargissent
          const layers = [
            { y: tree.leafTop + 1, radius: 0 },
            { y: tree.leafTop, radius: 1 },
            { y: tree.leafTop - 1, radius: 1 },
            { y: tree.leafTop - 2, radius: 2 },
            { y: tree.leafTop - 3, radius: 2 },
          ];
          for (const layer of layers) {
            const radius = layer.radius;
            for (let lz = -radius; lz <= radius; lz++) {
              for (let lx = -radius; lx <= radius; lx++) {
                if (radius > 1 && Math.abs(lx) === radius && Math.abs(lz) === radius) continue;
                const tx = x + lx, tz = z + lz, ty = layer.y;
                if (tx < 0 || tx >= CHUNK_X || tz < 0 || tz >= CHUNK_Z) continue;
                if (ty < 0 || ty >= CHUNK_Y) continue;
                if (blocks[index(tx, ty, tz)] === 0) blocks[index(tx, ty, tz)] = leafId;
                if (ty + 1 > maxY) maxY = ty + 1;
              }
            }
          }
        } else {
          // houppier arrondi
          const layers = tree.species === "birch"
            ? [[tree.leafTop - 1, 2], [tree.leafTop, 2], [tree.leafTop + 1, 1]]
            : [[tree.leafTop - 2, 2], [tree.leafTop - 1, 2], [tree.leafTop, 1], [tree.leafTop + 1, 1]];
          for (const [ly, radius] of layers) {
            for (let lz = -radius; lz <= radius; lz++) {
              for (let lx = -radius; lx <= radius; lx++) {
                if (radius > 1 && Math.abs(lx) === radius && Math.abs(lz) === radius) continue;
                if (lx === 0 && lz === 0 && ly <= tree.leafTop) continue;
                const tx = x + lx, tz = z + lz, ty = ly;
                if (tx < 0 || tx >= CHUNK_X || tz < 0 || tz >= CHUNK_Z) continue;
                if (ty < 0 || ty >= CHUNK_Y) continue;
                if (blocks[index(tx, ty, tz)] === 0) blocks[index(tx, ty, tz)] = leafId;
                if (ty + 1 > maxY) maxY = ty + 1;
              }
            }
          }
        }
      }
    }

    // cactus du désert
    for (let z = 0; z < CHUNK_Z; z++) {
      for (let x = 0; x < CHUNK_X; x++) {
        const wx = worldX + x, wz = worldZ + z;
        const biome = BIOMES[biomeKeys[biomes[z * CHUNK_X + x]]];
        if (biome !== BIOMES.desert) continue;
        if (hash2(wx, wz, seed + 7717) > 0.006) continue;
        const h = heights[z * CHUNK_X + x];
        if (blocks[index(x, h, z)] !== BY_NAME.sand) continue;
        const height = 2 + Math.floor(hash2(wx, wz, seed + 3313) * 3);
        for (let i = 1; i <= height; i++) {
          if (h + i >= CHUNK_Y) break;
          blocks[index(x, h + i, z)] = BY_NAME.cactus;
          if (h + i + 1 > maxY) maxY = h + i + 1;
        }
      }
    }

    return { blocks, heights, biomes, maxY };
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
      maxY: generated.maxY,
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
    if (id !== 0 && id + 1 > chunk.maxY) chunk.maxY = id + 1;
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
      const block = global.MCWorld.BLOCKS[id];
      if (block && block.solid) return y;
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
    World, BLOCKS, BY_NAME, BIOMES, BIOME_KEYS,
    CHUNK_X, CHUNK_Z, CHUNK_Y, WATER_LEVEL,
    generateChunk, heightAt, biomeAt, terrainAt, climateAt,
    valueNoise2, valueNoise3, fbm2, fbm3,
    plantAt, treeAt, TREE_TYPES,
  };
})(typeof window !== "undefined" ? window : globalThis);
