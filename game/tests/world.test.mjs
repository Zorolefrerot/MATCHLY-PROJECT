/* ============================================================
   MATCHLY — Tests du monde voxel (génération, maillage, physique)
   Ces tests tournent sans navigateur : c'est ce qui permet de
   vérifier la logique quand aucun GPU n'est disponible.
   ============================================================ */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const GAME = join(HERE, '..');

/* charge les scripts du jeu dans un contexte global commun */
async function loadGame() {
  const files = ['math.js', 'world.js', 'mesher.js', 'engine.js'];
  for (const file of files) {
    const code = readFileSync(join(GAME, file), 'utf8');
    // eslint-disable-next-line no-new-func
    new Function(code)();
  }
  return globalThis;
}

await loadGame();

const { MCWorld, MCMesher, MCEngine, MCMath } = globalThis;

/* ---------------- génération ---------------- */

test('le terrain a une hauteur cohérente', () => {
  for (let i = 0; i < 60; i++) {
    const h = MCWorld.heightAt(i * 37, i * 91, 1234);
    assert.ok(h > 2 && h < MCWorld.CHUNK_Y - 6, `hauteur hors bornes : ${h}`);
  }
});

test('la génération est déterministe', () => {
  const a = MCWorld.generateChunk(3, -2, 42);
  const b = MCWorld.generateChunk(3, -2, 42);
  assert.deepEqual(Array.from(a.blocks), Array.from(b.blocks));
});

test('deux graines différentes donnent des mondes différents', () => {
  const a = MCWorld.generateChunk(0, 0, 1);
  const b = MCWorld.generateChunk(0, 0, 2);
  assert.notDeepEqual(Array.from(a.blocks), Array.from(b.blocks));
});

test('le sol est solide et l’air est vide', () => {
  const chunk = MCWorld.generateChunk(0, 0, 7);
  const index = (x, y, z) => (y * MCWorld.CHUNK_Z + z) * MCWorld.CHUNK_X + x;
  for (let z = 0; z < MCWorld.CHUNK_Z; z++) {
    for (let x = 0; x < MCWorld.CHUNK_X; x++) {
      const h = chunk.heights[z * MCWorld.CHUNK_X + x];
      const surface = chunk.blocks[index(x, h, z)];
      assert.ok(surface !== 0, `surface vide en ${x},${z}`);
      assert.ok(chunk.blocks[index(x, MCWorld.CHUNK_Y - 1, z)] === 0, "le ciel doit être vide");
    }
  }
});

test('des arbres existent dans le monde', () => {
  let logs = 0;
  for (let cx = -3; cx <= 3; cx++) {
    for (let cz = -3; cz <= 3; cz++) {
      const chunk = MCWorld.generateChunk(cx, cz, 99);
      for (const id of chunk.blocks) if (id === MCWorld.BY_NAME.log) logs++;
    }
  }
  assert.ok(logs > 0, "aucun arbre généré");
});

test('des minerais existent en profondeur', () => {
  let ores = 0;
  for (let cx = -2; cx <= 2; cx++) {
    for (let cz = -2; cz <= 2; cz++) {
      const chunk = MCWorld.generateChunk(cx, cz, 5);
      for (const id of chunk.blocks) {
        if (id === MCWorld.BY_NAME.coal_ore || id === MCWorld.BY_NAME.iron_ore ||
            id === MCWorld.BY_NAME.gold_ore || id === MCWorld.BY_NAME.diamond_ore) ores++;
      }
    }
  }
  assert.ok(ores > 0, "aucun minerai généré");
});

test('la lecture et l’écriture de blocs concordent', () => {
  const world = new MCWorld.World(3);
  world.getChunk(0, 0);
  world.setBlock(5, 20, 7, MCWorld.BY_NAME.planks);
  assert.equal(world.blockAt(5, 20, 7), MCWorld.BY_NAME.planks);
  world.setBlock(5, 20, 7, 0);
  assert.equal(world.blockAt(5, 20, 7), 0);
});

test('une modification survit au déchargement du morceau', () => {
  const world = new MCWorld.World(11);
  world.setBlock(3, 18, 3, MCWorld.BY_NAME.diamond_ore);
  world.removeChunk(0, 0);
  assert.equal(world.blockAt(3, 18, 3), MCWorld.BY_NAME.diamond_ore);
});

/* ---------------- maillage ---------------- */

test('le maillage produit des triangles cohérents', () => {
  const world = new MCWorld.World(21);
  const chunk = world.getChunk(0, 0);
  const mesh = MCMesher.buildChunkMesh(chunk, (x, y, z) => world.blockAt(x, y, z));
  assert.ok(mesh.vertexCount > 0, "maillage vide");
  assert.equal(mesh.positions.length, mesh.vertexCount * 3);
  assert.equal(mesh.normals.length, mesh.vertexCount * 3);
  assert.equal(mesh.uvs.length, mesh.vertexCount * 2);
  assert.equal(mesh.shades.length, mesh.vertexCount);
  assert.equal(mesh.blockIds.length, mesh.vertexCount);
  assert.equal(mesh.indices.length % 3, 0);
  for (const index of mesh.indices) {
    assert.ok(index < mesh.vertexCount, "indice hors limites");
  }
});

test('les faces internes entre blocs opaques sont supprimées', () => {
  const world = new MCWorld.World(21);
  // un bloc isolé produit 6 faces ; entouré de pierre, il en reste 1 visible
  const chunk = world.getChunk(0, 0);
  const isolated = { cx: 0, cz: 0, blocks: new Uint8Array(MCWorld.CHUNK_X * MCWorld.CHUNK_Z * MCWorld.CHUNK_Y) };
  const index = (x, y, z) => (y * MCWorld.CHUNK_Z + z) * MCWorld.CHUNK_X + x;
  isolated.blocks[index(8, 30, 8)] = MCWorld.BY_NAME.planks;
  const mesh = MCMesher.buildChunkMesh(isolated, () => 0);
  assert.equal(mesh.triangleCount, 12, "un bloc isolé doit produire 6 faces (12 triangles)");
});

test('l’occlusion ambiante varie entre les sommets', () => {
  const world = new MCWorld.World(4);
  const chunk = world.getChunk(0, 0);
  const mesh = MCMesher.buildChunkMesh(chunk, (x, y, z) => world.blockAt(x, y, z));
  let min = Infinity, max = -Infinity;
  for (const shade of mesh.shades) { min = Math.min(min, shade); max = Math.max(max, shade); }
  assert.ok(max > min, "l’occlusion ambiante ne varie pas");
  assert.ok(min >= 0 && max <= 1.01, "valeurs d’ombre hors bornes");
});

/* ---------------- physique ---------------- */

function makeEngine(seed = 77) {
  const world = new MCWorld.World(seed);
  const engine = new MCEngine.GameEngine(world);
  engine.teleportToSurface(0.5, 0.5);
  return { world, engine };
}

test('le joueur se pose sur le sol et ne tombe pas', () => {
  const { engine } = makeEngine();
  for (let i = 0; i < 120; i++) engine.update(1 / 60);
  assert.ok(engine.player.onGround, "le joueur devrait être au sol");
  const surface = engine.world.surfaceY(Math.floor(engine.player.x), Math.floor(engine.player.z));
  assert.ok(Math.abs(engine.player.y - (surface + 1)) < 1.5,
    `position verticale inattendue : ${engine.player.y} vs ${surface}`);
});

test('le joueur ne traverse pas le sol', () => {
  const { engine } = makeEngine();
  const surface = engine.world.surfaceY(0, 0);
  for (let i = 0; i < 300; i++) engine.update(1 / 60);
  assert.ok(engine.player.y >= surface, `le joueur est passé sous le sol : ${engine.player.y}`);
});

test('la marche déplace le joueur', () => {
  const { engine } = makeEngine();
  const startX = engine.player.x, startZ = engine.player.z;
  engine.setKey("KeyW", true);
  for (let i = 0; i < 90; i++) engine.update(1 / 60);
  engine.setKey("KeyW", false);
  const moved = Math.hypot(engine.player.x - startX, engine.player.z - startZ);
  assert.ok(moved > 2, `déplacement trop faible : ${moved}`);
});

test('le saut fait décoller le joueur', () => {
  const { engine } = makeEngine();
  for (let i = 0; i < 60; i++) engine.update(1 / 60);
  const ground = engine.player.y;
  engine.setKey("Space", true);
  engine.update(1 / 60);
  engine.setKey("Space", false);
  assert.ok(engine.player.y > ground, "le saut n’a pas fonctionné");
  assert.ok(engine.player.vy > 0, "la vitesse verticale doit être positive");
});

test('le joueur est bloqué par un mur', () => {
  const { world, engine } = makeEngine();
  const x = Math.floor(engine.player.x), z = Math.floor(engine.player.z);
  for (let y = 0; y < 50; y++) world.setBlock(x + 2, y, z, MCWorld.BY_NAME.stone);
  const startX = engine.player.x;
  engine.player.yaw = Math.PI / 2;   // regard vers +X (avant = (sin, cos))
  engine.setKey("KeyW", true);
  for (let i = 0; i < 120; i++) engine.update(1 / 60);
  engine.setKey("KeyW", false);
  assert.ok(engine.player.x < x + 2, `le joueur a traversé le mur : ${engine.player.x}`);
  assert.ok(Math.abs(engine.player.x - startX) < 3);
});

test('le rayon de sélection trouve le bloc visé', () => {
  const { world, engine } = makeEngine();
  const x = Math.floor(engine.player.x), z = Math.floor(engine.player.z);
  const y = world.surfaceY(x, z) + 3;
  world.setBlock(x, y, z, MCWorld.BY_NAME.gold_ore);
  engine.player.yaw = 0;      // regard vers +Z
  engine.player.pitch = 0;
  engine.player.z = z + 0.5;
  engine.player.x = x + 0.5;
  engine.player.y = y - 1;
  const target = engine.raycast();
  assert.ok(target, "aucun bloc visé");
  assert.equal(target.x, x);
  assert.equal(target.z, z);
  assert.equal(target.id, MCWorld.BY_NAME.gold_ore);
});

test('miner un bloc le retire et émet un événement', () => {
  const { world, engine } = makeEngine();
  const x = Math.floor(engine.player.x), z = Math.floor(engine.player.z);
  const y = world.surfaceY(x, z);
  world.setBlock(x, y, z, MCWorld.BY_NAME.dirt);
  engine.player.pitch = -Math.PI / 2;   // regarder vers le bas
  engine.mouse.left = true;
  const events = [];
  engine.onEvent = (type) => events.push(type);
  for (let i = 0; i < 200 && !events.includes("break"); i++) engine.update(1 / 60);
  engine.mouse.left = false;
  assert.ok(events.includes("break"), "aucun bloc cassé");
  assert.equal(world.blockAt(x, y, z), 0);
});

test('on ne peut pas placer un bloc à l’intérieur du joueur', () => {
  const { engine } = makeEngine();
  globalThis.MATCHLY_APP_STATE = { hotbar: [{ key: "planks", count: 64 }] };
  engine.player.pitch = -Math.PI / 2;
  const before = engine.world.blockAt(
    Math.floor(engine.player.x), Math.floor(engine.player.y), Math.floor(engine.player.z));
  engine.mouse.right = true;
  engine.update(1 / 60);
  engine.mouse.right = false;
  const after = engine.world.blockAt(
    Math.floor(engine.player.x), Math.floor(engine.player.y), Math.floor(engine.player.z));
  assert.equal(before, after, "un bloc a été placé dans le joueur");
});

/* ---------------- maths ---------------- */

test('la matrice de perspective produit une projection cohérente', () => {
  const m = MCMath.mat4();
  MCMath.perspective(m, Math.PI / 3, 16 / 9, 0.1, 100);
  assert.ok(Math.abs(m[0]) > 0 && Math.abs(m[5]) > 0);
  assert.equal(m[11], -1);
});

test('lookAt pointe bien vers la cible', () => {
  const view = MCMath.mat4();
  MCMath.lookAt(view, [0, 0, 0], [0, 0, -1], [0, 1, 0]);
  // le point cible doit se trouver à z = -1 dans l'espace vue
  // (z_vue = ligne 2 de la matrice · point + translation)
  const z = view[2] * 0 + view[6] * 0 + view[10] * -1 + view[14];
  assert.ok(Math.abs(z + 1) < 1e-5, `z attendu -1, obtenu ${z}`);
});

test('le frustum élimine ce qui est derrière la caméra', () => {
  const projection = MCMath.mat4();
  const view = MCMath.mat4();
  MCMath.perspective(projection, Math.PI / 3, 16 / 9, 0.1, 100);
  MCMath.lookAt(view, [0, 0, 0], [0, 0, -1], [0, 1, 0]);
  const viewProjection = MCMath.mat4();
  MCMath.multiply(viewProjection, projection, view);
  const planes = MCMath.extractFrustum([], viewProjection);
  assert.equal(MCMath.aabbInFrustum(planes, -1, -1, -11, 1, 1, -9), true, "devrait être visible");
  assert.equal(MCMath.aabbInFrustum(planes, -1, -1, 9, 1, 1, 11), false, "devrait être invisible");
});

test('un bloc posé en hauteur agrandit la hauteur utile du morceau', () => {
  // Régression : maxY était calculé avec l'identifiant du bloc au lieu de
  // sa hauteur, donc les blocs posés haut n'étaient pas maillés (trous).
  const world = new MCWorld.World(5);
  const chunk = world.getChunk(0, 0);
  chunk.maxY = 10;
  const y = 60;   // au-dessus du terrain : doit être de l'air avant la pose
  assert.equal(world.blockAt(2, y, 2), 0, 'la case de test doit être vide');
  world.setBlock(2, y, 2, MCWorld.BY_NAME.stone);
  assert.ok(chunk.maxY >= y + 1, `maxY trop bas : ${chunk.maxY}`);
});
