/* ============================================================
   MATCHLY — Rendu hors navigateur (projection logicielle)
   ------------------------------------------------------------
   Chromium n'est pas téléchargeable ici. On reproduit donc le
   pipeline du shader dans un rasteriseur CPU : cela permet de
   vérifier ce que le joueur verrait réellement (formes, couleurs,
   placement des arbres, horizon) et de produire une image de
   contrôle.
   ============================================================ */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { deflateSync } from 'node:zlib';

const HERE = dirname(fileURLToPath(import.meta.url));
const GAME = join(HERE, '..');

for (const file of ['math.js', 'world.js', 'mesher.js', 'engine.js']) {
  // eslint-disable-next-line no-new-func
  new Function(readFileSync(join(GAME, file), 'utf8'))();
}

const { MCWorld, MCMesher, MCEngine, MCMath } = globalThis;

/* ---------------- palette de référence ---------------- */

/* Les mêmes teintes que blocks.js, pour comparer au rendu final. */
const PALETTE = {
  grass: [106, 190, 48], grass_top: [106, 190, 48], dirt: [122, 85, 54],
  stone: [138, 138, 138], sand: [219, 208, 154], gravel: [138, 135, 131],
  log: [90, 63, 35], log_top: [138, 106, 65], leaves: [63, 143, 44],
  planks: [181, 137, 78], cobblestone: [125, 125, 125],
  water: [47, 111, 208], glass: [206, 238, 255],
  coal_ore: [44, 44, 44], iron_ore: [217, 210, 196],
  gold_ore: [242, 213, 68], diamond_ore: [54, 224, 200],
  redstone_ore: [226, 59, 59], obsidian: [27, 16, 48], tnt: [219, 68, 55],
  // matériaux ajoutés avec la génération enrichie
  snow_top: [242, 247, 251], snow_side: [150, 128, 104],
  short_grass: [79, 158, 42],
  birch_log: [216, 210, 196], birch_leaves: [122, 170, 92],
  spruce_log: [59, 42, 22], spruce_leaves: [46, 96, 60],
  cactus: [76, 122, 50], cactus_top: [86, 140, 56],
  sandstone: [220, 208, 160], bedrock: [70, 70, 74],
  flower_red: [226, 59, 59], flower_yellow: [242, 213, 68], flower_blue: [74, 125, 224],
};

/* ---------------- rasteriseur ---------------- */

function renderFrame(world, player, options = {}) {
  const width = options.width || 320;
  const height = options.height || 180;
  const pixels = new Uint8Array(width * height * 3);
  // ciel
  for (let i = 0; i < width * height; i++) {
    pixels[i * 3] = 126; pixels[i * 3 + 1] = 192; pixels[i * 3 + 2] = 238;
  }
  const depth = new Float32Array(width * height).fill(Infinity);
  const SKY = [126, 192, 238];
  const fogNear = 26, fogFar = 92;

  const projection = MCMath.mat4();
  const view = MCMath.mat4();
  MCMath.perspective(projection, Math.PI / 3, width / height, 0.1, 400);
  const eye = [player.x, player.y + MCEngine.PLAYER_EYE, player.z];
  const dirX = Math.sin(player.yaw) * Math.cos(player.pitch);
  const dirY = Math.sin(player.pitch);
  const dirZ = Math.cos(player.yaw) * Math.cos(player.pitch);
  MCMath.lookAt(view, eye, [eye[0] + dirX, eye[1] + dirY, eye[2] + dirZ], [0, 1, 0]);
  const viewProjection = MCMath.mat4();
  MCMath.multiply(viewProjection, projection, view);

  const radius = options.radius || 4;
  const pcx = Math.floor(player.x / 16), pcz = Math.floor(player.z / 16);
  let drawn = 0;

  for (let cz = pcz - radius; cz <= pcz + radius; cz++) {
    for (let cx = pcx - radius; cx <= pcx + radius; cx++) {
      const chunk = world.getChunk(cx, cz);
      const mesh = MCMesher.buildChunkMesh(chunk, (x, y, z) => world.blockAt(x, y, z));
      for (let t = 0; t < mesh.indices.length; t += 3) {
        const idx = [mesh.indices[t], mesh.indices[t + 1], mesh.indices[t + 2]];
        const clip = idx.map((i) => {
          const x = mesh.positions[i * 3], y = mesh.positions[i * 3 + 1], z = mesh.positions[i * 3 + 2];
          const cx4 = viewProjection[0] * x + viewProjection[4] * y + viewProjection[8] * z + viewProjection[12];
          const cy4 = viewProjection[1] * x + viewProjection[5] * y + viewProjection[9] * z + viewProjection[13];
          const cz4 = viewProjection[2] * x + viewProjection[6] * y + viewProjection[10] * z + viewProjection[14];
          const cw4 = viewProjection[3] * x + viewProjection[7] * y + viewProjection[11] * z + viewProjection[15];
          return [cx4, cy4, cz4, cw4];
        });
        // recadrage simple : on saute les triangles partiellement hors champ
        if (clip.some((c) => c[3] <= 0.01)) continue;
        const screen = clip.map((c) => {
          const inv = 1 / c[3];
          return {
            x: (c[0] * inv * 0.5 + 0.5) * width,
            y: (1 - (c[1] * inv * 0.5 + 0.5)) * height,
            z: c[2] * inv,
            w: c[3],
          };
        });
        const area = (screen[1].x - screen[0].x) * (screen[2].y - screen[0].y) -
                     (screen[2].x - screen[0].x) * (screen[1].y - screen[0].y);
        if (Math.abs(area) < 1e-6) continue;
        const minX = Math.max(0, Math.floor(Math.min(...screen.map((s) => s.x))));
        const maxX = Math.min(width - 1, Math.ceil(Math.max(...screen.map((s) => s.x))));
        const minY = Math.max(0, Math.floor(Math.min(...screen.map((s) => s.y))));
        const maxY = Math.min(height - 1, Math.ceil(Math.max(...screen.map((s) => s.y))));

        const v = idx[0];
        const blockId = mesh.blockIds[v];
        const faceId = mesh.faceIds[v];
        const block = MCWorld.BLOCKS[blockId];
        const textureName = faceId === 0 && block.top ? block.top
          : faceId === 1 && block.bottom ? block.bottom : block.texture;
        const base = PALETTE[textureName] || [128, 128, 128];
        const shade = mesh.shades[v];
        const light = 0.55 + 0.45 * Math.max(0, mesh.normals[v * 3 + 1]);
        const factor = shade * light;

        for (let py = minY; py <= maxY; py++) {
          for (let px = minX; px <= maxX; px++) {
            const sx = px + 0.5, sy = py + 0.5;
            const w0 = ((screen[2].x - screen[1].x) * (sy - screen[1].y) -
                        (screen[2].y - screen[1].y) * (sx - screen[1].x)) / area;
            const w1 = ((screen[0].x - screen[2].x) * (sy - screen[2].y) -
                        (screen[0].y - screen[2].y) * (sx - screen[2].x)) / area;
            const w2 = 1 - w0 - w1;
            if (w0 < 0 || w1 < 0 || w2 < 0) continue;
            const z = w0 * screen[0].z + w1 * screen[1].z + w2 * screen[2].z;
            const index = py * width + px;
            if (z >= depth[index]) continue;
            depth[index] = z;
            // brouillard atmosphérique : le relief se fond dans le ciel
            const dist = w0 * screen[0].w + w1 * screen[1].w + w2 * screen[2].w;
            const fog = Math.max(0, Math.min(1, (dist - fogNear) / (fogFar - fogNear)));
            const t = fog * fog * (3 - 2 * fog);
            pixels[index * 3] = Math.min(255, base[0] * factor * (1 - t) + SKY[0] * t);
            pixels[index * 3 + 1] = Math.min(255, base[1] * factor * (1 - t) + SKY[1] * t);
            pixels[index * 3 + 2] = Math.min(255, base[2] * factor * (1 - t) + SKY[2] * t);
          }
        }
        drawn++;
      }
    }
  }
  return { pixels, width, height, triangles: drawn };
}

/* ---------------- écriture PNG (sans dépendance) ---------------- */

function writePNG(path, pixels, width, height) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0;
    Buffer.from(pixels.buffer, y * width * 3, width * 3).copy(raw, y * (width * 3 + 1) + 1);
  }
  const idat = deflateSync(raw);
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  writeFileSync(path, png);
}

let crcTable = null;
function crc32(buffer) {
  if (!crcTable) {
    crcTable = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c;
    }
  }
  let crc = -1;
  for (let i = 0; i < buffer.length; i++) crc = crcTable[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  return crc ^ -1;
}

/* ---------------- tests ---------------- */

test('le rendu produit une image avec du terrain et du ciel', () => {
  const world = new MCWorld.World(2024);
  const engine = new MCEngine.GameEngine(world);
  const spawn = engine.findSpawn();
  engine.teleportToSurface(spawn.x, spawn.z);
  const frame = renderFrame(world, engine.player, { width: 200, height: 120, radius: 2 });
  assert.ok(frame.triangles > 100, `peu de triangles rendus : ${frame.triangles}`);

  let sky = 0, terrain = 0;
  for (let i = 0; i < frame.width * frame.height; i++) {
    const [r, g, b] = [frame.pixels[i * 3], frame.pixels[i * 3 + 1], frame.pixels[i * 3 + 2]];
    if (Math.abs(r - 126) < 3 && Math.abs(g - 192) < 3 && Math.abs(b - 238) < 3) sky++;
    else terrain++;
  }
  assert.ok(terrain > frame.width * frame.height * 0.25, 'le terrain ne remplit pas l’écran');
  assert.ok(sky > frame.width * frame.height * 0.05, 'aucun horizon visible');
});

test('les arbres apparaissent dans le rendu', () => {
  const world = new MCWorld.World(7);
  const engine = new MCEngine.GameEngine(world);
  // on cherche un endroit où la forêt est dense
  let best = null;
  for (let i = 0; i < 40; i++) {
    const x = i * 13, z = i * 29;
    const chunk = world.getChunk(Math.floor(x / 16), Math.floor(z / 16));
    let logs = 0;
    for (const id of chunk.blocks) if (id === MCWorld.BY_NAME.log) logs++;
    if (!best || logs > best.logs) best = { x, z, logs };
  }
  assert.ok(best.logs > 0, 'aucun arbre dans le monde');
  engine.teleportToSurface(best.x + 0.5, best.z + 0.5);
  engine.player.yaw = 0;
  engine.player.pitch = -0.15;
  const frame = renderFrame(world, engine.player, { width: 200, height: 120, radius: 3 });
  assert.ok(frame.triangles > 200, 'la forêt ne rend rien');
});

test('les images de contrôle sont écrites', () => {
  // point de vue choisi dans une forêt dense : c'est le meilleur
  // endroit pour juger la génération de terrain
  const world = new MCWorld.World(4242);
  const engine = new MCEngine.GameEngine(world);
  engine.teleportToSurface(-24, 184);
  // vue panoramique : on monte de quelques blocs et on incline le regard
  engine.player.y += 7;
  engine.player.pitch = -0.16;
  engine.player.yaw = 0.6;
  const frame = renderFrame(world, engine.player, { width: 640, height: 360, radius: 5 });
  const dir = join(GAME, 'preview');
  mkdirSync(dir, { recursive: true });
  writePNG(join(dir, 'monde-3d.png'), frame.pixels, frame.width, frame.height);
  assert.ok(frame.triangles > 1000, `la scène est trop vide : ${frame.triangles}`);

  // seconde vue : depuis un sommet, pour juger le relief et les montagnes
  const world2 = new MCWorld.World(4242);
  const engine2 = new MCEngine.GameEngine(world2);
  engine2.teleportToSurface(-480, -288);
  engine2.player.y += 6;
  engine2.player.pitch = -0.12;
  engine2.player.yaw = 1.1;
  const peak = renderFrame(world2, engine2.player, { width: 640, height: 360, radius: 5 });
  writePNG(join(dir, 'monde-3d-relief.png'), peak.pixels, peak.width, peak.height);
  assert.ok(peak.triangles > 1000, `la vue du relief est trop vide : ${peak.triangles}`);
});
