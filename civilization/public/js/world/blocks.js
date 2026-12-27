// Types de blocks du monde voxel + métadonnées.

export const B = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  SAND: 4,
  WATER: 5,
  WOOD: 6,
  LEAVES: 7,
  PLANK: 8,
  GLASS: 9,
  DOOR: 10,
  FARMLAND: 11,
  CROP: 12,
  COAL: 13,
  IRON: 14,
  GOLD: 15,
  SNOW: 16,
  TORCH: 17,
  LOG: 18, // rondin décoratif (construction)
  STONE_BRICK: 19,
};

// true = bloc opaque (cumule les faces, bloque la lumière et le raycast)
export const OPAQUE = new Uint8Array([
  0, // AIR
  1, // GRASS
  1, // DIRT
  1, // STONE
  1, // SAND
  0, // WATER
  1, // WOOD
  1, // LEAVES (opaque stylisé)
  1, // PLANK
  0, // GLASS
  1, // DOOR
  1, // FARMLAND
  1, // CROP
  1, // COAL
  1, // IRON
  1, // GOLD
  1, // SNOW
  0, // TORCH
  1, // LOG
  1, // STONE_BRICK
]);

export const BLOCK_INFO = {
  [B.AIR]: { name: 'vide', color: [0, 0, 0] },
  [B.GRASS]: { name: 'herbe', color: [92, 148, 66] },
  [B.DIRT]: { name: 'terre', color: [122, 86, 58] },
  [B.STONE]: { name: 'pierre', color: [128, 128, 132] },
  [B.SAND]: { name: 'sable', color: [222, 204, 150] },
  [B.WATER]: { name: 'eau', color: [46, 102, 168] },
  [B.WOOD]: { name: 'bois', color: [112, 78, 44] },
  [B.LEAVES]: { name: 'feuilles', color: [58, 112, 52] },
  [B.PLANK]: { name: 'planche', color: [168, 124, 76] },
  [B.GLASS]: { name: 'verre', color: [176, 224, 232] },
  [B.DOOR]: { name: 'porte', color: [120, 74, 38] },
  [B.FARMLAND]: { name: 'champ labouré', color: [104, 74, 46] },
  [B.CROP]: { name: 'culture', color: [120, 176, 72] },
  [B.COAL]: { name: 'charbon', color: [64, 64, 68] },
  [B.IRON]: { name: 'fer', color: [176, 160, 140] },
  [B.GOLD]: { name: 'or', color: [222, 190, 90] },
  [B.SNOW]: { name: 'neige', color: [240, 246, 252] },
  [B.TORCH]: { name: 'torche', color: [240, 190, 90] },
  [B.LOG]: { name: 'tronc', color: [130, 92, 56] },
  [B.STONE_BRICK]: { name: 'brique de pierre', color: [140, 140, 146] },
};

// Catégorie pour la récolte / l'inventaire
export const RESOURCE_OF = {
  [B.WOOD]: 'wood',
  [B.LEAVES]: 'wood',
  [B.STONE]: 'stone',
  [B.COAL]: 'coal',
  [B.IRON]: 'iron',
  [B.GOLD]: 'gold',
  [B.DIRT]: 'earth',
  [B.SAND]: 'earth',
  [B.GRASS]: 'plant',
  [B.CROP]: 'food',
};

export const BLOCK_NAME = Object.fromEntries(
  Object.entries(BLOCK_INFO).map(([k, v]) => [v.name, Number(k)])
);
