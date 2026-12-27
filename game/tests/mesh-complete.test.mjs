/* ============================================================
   MATCHLY — Contrôle de complétude du maillage
   Pour chaque bloc opaque visible, il doit exister exactement une
   face dans le maillage. Sans navigateur, c'est la façon la plus
   sûre de détecter les trous causés par le calcul du terrain.
   ============================================================ */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const GAME = join(HERE, '..');
for (const file of ['math.js', 'world.js', 'mesher.js']) {
  // eslint-disable-next-line no-new-func
  new Function(readFileSync(join(GAME, file), 'utf8'))();
}
const { MCWorld, MCMesher } = globalThis;

/** Compte les faces attendues et produites pour un morceau. */
function countFaces(world, cx, cz) {
  const chunk = world.getChunk(cx, cz);
  const mesh = MCMesher.buildChunkMesh(chunk, (x, y, z) => world.blockAt(x, y, z));
  const baseX = cx * MCWorld.CHUNK_X, baseZ = cz * MCWorld.CHUNK_Z;
  const limit = Math.min(MCWorld.CHUNK_Y, chunk.maxY || MCWorld.CHUNK_Y);
  let expected = 0;
  const missing = [];
  for (let y = 0; y < MCWorld.CHUNK_Y; y++) {
    for (let z = 0; z < MCWorld.CHUNK_Z; z++) {
      for (let x = 0; x < MCWorld.CHUNK_X; x++) {
        const id = chunk.blocks[(y * MCWorld.CHUNK_Z + z) * MCWorld.CHUNK_X + x];
        if (!id || !MCMesher.isOpaque(id)) continue;
        const wx = baseX + x, wz = baseZ + z;
        for (const face of MCMesher.FACES) {
          const nid = world.blockAt(wx + face.dir[0], y + face.dir[1], wz + face.dir[2]);
          if (MCMesher.isOpaque(nid)) continue;
          expected++;
          if (y >= limit) missing.push([wx, y, wz, face.dir.join(',')]);
        }
      }
    }
  }
  // faces produites : quads de tous les groupes dont le bloc est opaque
  let produced = 0;
  for (const group of mesh.groupRanges) {
    for (let i = 0; i < group.count; i += 6) {
      const v = mesh.indices[group.offset + i];
      if (MCMesher.isOpaque(mesh.blockIds[v])) produced++;
    }
  }
  return { expected, produced, missing };
}

test('chaque face opaque visible est maillée (aucun trou de calcul)', () => {
  const failures = [];
  for (const seed of [1, 7, 4242]) {
    const world = new MCWorld.World(seed);
    for (let cx = -1; cx <= 1; cx++) {
      for (let cz = -1; cz <= 1; cz++) {
        const { expected, produced, missing } = countFaces(world, cx, cz);
        if (expected !== produced || missing.length) {
          failures.push(`seed ${seed} morceau (${cx},${cz}) : attendu ${expected}, produit ${produced}, hors maxY ${missing.length}`);
        }
      }
    }
  }
  assert.deepEqual(failures, [], failures.join('\n'));
});

test('un morceau ne dépasse jamais 65 535 sommets (index 16 bits)', () => {
  // Au-delà, les index 16 bits reviennent à zéro : des triangles pointent
  // vers de mauvais sommets et des trous apparaissent.
  let max = 0;
  for (const seed of [1, 7, 4242, 99, 2026]) {
    const world = new MCWorld.World(seed);
    for (let cx = -3; cx <= 3; cx++) {
      for (let cz = -3; cz <= 3; cz++) {
        const chunk = world.getChunk(cx, cz);
        const mesh = MCMesher.buildChunkMesh(chunk, (x, y, z) => world.blockAt(x, y, z));
        max = Math.max(max, mesh.vertexCount);
      }
    }
  }
  assert.ok(max <= 65535, `trop de sommets dans un morceau : ${max}`);
});

test('le sens des triangles correspond à la normale (aucune face cachée par erreur)', () => {
  // Régression : les faces ouest et est étaient retournées ; vues de
  // l'extérieur, elles disparaissaient et on voyait le sous-sol.
  // Les plantes sont dessinées des deux côtés : elles sont exclues.
  const bad = [];
  const world = new MCWorld.World(7);
  for (const [cx, cz] of [[0, 0], [-1, 1], [1, -1], [2, 2]]) {
    const mesh = MCMesher.buildChunkMesh(world.getChunk(cx, cz), (x, y, z) => world.blockAt(x, y, z));
    for (const group of mesh.groupRanges) {
      for (let i = 0; i < group.count; i += 3) {
        const a = mesh.indices[group.offset + i];
        const b = mesh.indices[group.offset + i + 1];
        const c = mesh.indices[group.offset + i + 2];
        const id = mesh.blockIds[a];
        if (MCWorld.BLOCKS[id] && MCWorld.BLOCKS[id].model === 'cross') continue;
        const p = (v) => [mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2]];
        const A = p(a), B = p(b), C = p(c);
        const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
        const w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
        const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        if (!n[0] && !n[1] && !n[2]) continue;
        const N = [mesh.normals[a * 3], mesh.normals[a * 3 + 1], mesh.normals[a * 3 + 2]];
        if (n[0] * N[0] + n[1] * N[1] + n[2] * N[2] <= 0) bad.push(`face ${mesh.faceIds[a]} bloc ${id}`);
      }
    }
  }
  assert.deepEqual(bad.slice(0, 5), [], `${bad.length} triangles retournés`);
});
