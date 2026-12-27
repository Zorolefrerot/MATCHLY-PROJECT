/* ============================================================
   MATCHLY — Tests du rendu WebGL (contexte simulé)
   ------------------------------------------------------------
   Chromium n'est pas disponible dans cet environnement : on
   simule donc un contexte WebGL qui enregistre les appels. Cela
   permet de vérifier le pipeline réel : compilation du shader,
   buffers, attributs, ordre des passes de rendu, atlas.
   ============================================================ */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { createContext } from './helpers/webgl-stub.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const GAME = join(HERE, '..');

globalThis.window = globalThis;
if (!globalThis.navigator) {
  Object.defineProperty(globalThis, 'navigator', {
    value: { hardwareConcurrency: 8, maxTouchPoints: 0, userAgent: 'node' },
    configurable: true,
  });
}
globalThis.devicePixelRatio = 1;

for (const file of ['math.js', 'world.js', 'mesher.js', 'engine.js', 'renderer.js']) {
  const code = readFileSync(join(GAME, file), 'utf8');
  // eslint-disable-next-line no-new-func
  new Function(code)();
}

const { MCRenderer, MCWorld, MCMesher, MCMath } = globalThis;

/* ---------------- contexte WebGL simulé ---------------- */

function createMockGL() {
  return createContext(800, 450);
}

function createMockCanvas(gl) {
  return {
    width: 800, height: 450,
    clientWidth: 800, clientHeight: 450,
    style: {},
    getContext: (kind) => (kind === 'webgl' || kind === 'experimental-webgl' ? gl : null),
    addEventListener() {},
    removeEventListener() {},
  };
}

/* ---------------- tests ---------------- */

test('le shader déclare les attributs attendus', () => {
  const source = MCRenderer.WORLD_VERTEX_SHADER;
  for (const attribute of ['aPosition', 'aNormal', 'aUv', 'aCell', 'aMode', 'aShade']) {
    const pattern = new RegExp('attribute\\s+\\w+\\s+' + attribute + '\\s*;');
    assert.ok(pattern.test(source), `attribut manquant : ${attribute}`);
  }
  // l'UV ne doit plus être reconstruit avec floor/fract : c'est le bug historique
  assert.ok(!source.includes('fract(aUv)'), 'le shader ne doit plus reconstruire l’UV dans le GPU');
});

test('le renderer se construit et compile son programme', () => {
  const gl = createMockGL();
  const canvas = createMockCanvas(gl);
  const renderer = new MCRenderer.Renderer(canvas, { renderDistance: 4 });
  assert.ok(renderer.program.linked, 'le programme n’est pas lié');
  assert.ok(gl.__calls.some((c) => c.name === 'shaderSource'));
  assert.ok(renderer.skyProgram && renderer.skyProgram.linked, 'le programme de ciel est lié');
  assert.ok(renderer.spriteProgram && renderer.spriteProgram.linked, 'le programme de particules est lié');
});

test('le renderer lève une erreur claire sans WebGL', () => {
  const canvas = { getContext: () => null, clientWidth: 800, clientHeight: 450 };
  assert.throws(
    () => new MCRenderer.Renderer(canvas, {}),
    /WebGL/,
  );
});

test('une erreur de compilation shader est bloquante et conserve son journal', () => {
  const gl = createMockGL();
  const originalShaderSource = gl.shaderSource;
  let altered = false;
  gl.shaderSource = (shader, source) => {
    if (!altered) {
      altered = true;
      source = 'void main(){ float x = ; }';
    }
    originalShaderSource(shader, source);
  };
  assert.throws(
    () => new MCRenderer.Renderer(createMockCanvas(gl), {}),
    (error) => {
      assert.equal(error.code, 'SHADER_COMPILATION_FAILED');
      assert.match(error.message, /Compilation du shader/);
      assert.match(error.message, /Expected|expression/i);
      return true;
    },
  );
});

test('un morceau est téléversé avec ses buffers', () => {
  const gl = createMockGL();
  const canvas = createMockCanvas(gl);
  const renderer = new MCRenderer.Renderer(canvas, {});
  const world = new MCWorld.World(5);
  const chunk = world.getChunk(0, 0);
  const mesh = MCMesher.buildChunkMesh(chunk, (x, y, z) => world.blockAt(x, y, z));
  const record = renderer.uploadChunk(chunk, mesh);
  assert.ok(record, 'aucun maillage téléversé');
  assert.ok(record.count > 0);
  assert.equal(record.groupRanges.length, 4, 'les quatre groupes de rendu doivent exister');
  // les quatre groupes doivent couvrir tous les indices
  const total = record.groupRanges.reduce((sum, r) => sum + r.count, 0);
  assert.equal(total, mesh.indices.length);
});

test('le rendu émet une passe de dessin par groupe non vide', () => {
  const gl = createMockGL();
  const canvas = createMockCanvas(gl);
  const renderer = new MCRenderer.Renderer(canvas, {});
  const world = new MCWorld.World(5);
  const chunk = world.getChunk(0, 0);
  // on place de l'eau pour garantir un groupe translucide non vide
  for (let x = 0; x < 16; x++) {
    for (let z = 0; z < 16; z++) {
      world.setBlock(x, 40, z, MCWorld.BY_NAME.water);
    }
  }
  const mesh = MCMesher.buildChunkMesh(chunk, (x, y, z) => world.blockAt(x, y, z));
  renderer.uploadChunk(chunk, mesh);
  assert.ok(mesh.groupRanges[3].count > 0, 'le groupe eau devrait contenir de l’eau');

  const player = { x: 0, y: 40, z: 0, yaw: 0, pitch: 0 };
  renderer.setCamera([player.x, player.y, player.z], player.yaw, player.pitch);
  renderer.render(world, player, { dt: 1 / 60 });

  const draws = gl.__calls.filter((c) => c.name === 'drawElements');
  assert.ok(draws.length >= 1, 'aucun drawElements émis');
  for (const draw of draws) {
    assert.equal(draw.args[0], gl.TRIANGLES);
    assert.equal(draw.args[2], gl.UNSIGNED_SHORT);
    assert.ok(draw.args[1] > 0);
    assert.ok(draw.args[1] % 3 === 0, 'le nombre d’indices doit être un multiple de 3');
  }
  // la passe translucide doit activer puis désactiver le mélange
  const blend = gl.__calls.filter((c) => c.name === 'enable' && c.args[0] === gl.BLEND);
  assert.ok(blend.length > 0, 'le mode mélange n’est jamais activé');
});

test('la caméra est cohérente avec le regard du joueur', () => {
  const gl = createMockGL();
  const canvas = createMockCanvas(gl);
  const renderer = new MCRenderer.Renderer(canvas, {});
  // regard vers +X (yaw = PI/2)
  renderer.setCamera([0, 0, 0], Math.PI / 2, 0);
  const view = renderer.view;
  // la ligne 2 de la matrice doit viser +X
  const dirX = -view[2], dirZ = -view[10];
  const length = Math.hypot(dirX, dirZ);
  assert.ok(Math.abs(dirX / length - 1) < 1e-5, `direction inattendue : ${dirX}, ${dirZ}`);
});

test('la texture par face distingue le dessus de l’herbe', () => {
  const top = MCRenderer.textureForFace(MCWorld.BY_NAME.grass, 0);
  const side = MCRenderer.textureForFace(MCWorld.BY_NAME.grass, 2);
  assert.equal(top, 'grass_top', 'le dessus doit utiliser grass_top');
  assert.equal(side, 'grass', 'les côtés doivent utiliser l’herbe à frange');
  assert.notEqual(top, side);
});

test('les blocs translucides sont séparés des blocs opaques', () => {
  assert.equal(MCMesher.renderGroup(MCWorld.BLOCKS[MCWorld.BY_NAME.water]), 3);
  assert.equal(MCMesher.renderGroup(MCWorld.BLOCKS[MCWorld.BY_NAME.glass]), 2);
  assert.equal(MCMesher.renderGroup(MCWorld.BLOCKS[MCWorld.BY_NAME.leaves]), 1);
  assert.equal(MCMesher.renderGroup(MCWorld.BLOCKS[MCWorld.BY_NAME.stone]), 0);
});

test('le maillage répartit les faces dans les bons groupes', () => {
  const world = new MCWorld.World(5);
  const chunk = world.getChunk(0, 0);
  const mesh = MCMesher.buildChunkMesh(chunk, (x, y, z) => world.blockAt(x, y, z));
  const [opaque, cutout, translucent, water] = mesh.groupRanges;
  assert.ok(opaque.count > 0, 'le groupe opaque est vide');
  assert.equal(cutout.count % 3, 0);
  assert.equal(translucent.count % 3, 0);
  assert.equal(water.count % 3, 0);
});

test('la construction de l’atlas gère l’absence d’image', async () => {
  // Node n'a pas Image : le repli doit produire une cellule par texture
  const drawn = [];
  const canvas = {
    width: 0, height: 0,
    getContext: () => ({
      clearRect: () => {},
      drawImage: () => {},
      fillRect: () => drawn.push(true),
      fillStyle: '',
      imageSmoothingEnabled: false,
    }),
  };
  const cells = await MCRenderer.buildAtlas(canvas, { pierre: 'data:image/svg+xml;utf8,x' });
  assert.ok(cells.pierre, 'aucune cellule produite');
  assert.equal(typeof cells.pierre.col, 'number');
  assert.equal(typeof cells.pierre.row, 'number');
  assert.equal(drawn.length, 1, 'le repli n’a pas été utilisé');
});

test('la matrice de vue-projection place la caméra devant la cible', () => {
  const gl = createMockGL();
  const canvas = createMockCanvas(gl);
  const renderer = new MCRenderer.Renderer(canvas, {});
  renderer.setCamera([5, 10, 5], 0, 0);
  const view = renderer.view;
  // le point (5,10,5) doit être à l'origine de l'espace vue
  const x = view[0] * 5 + view[4] * 10 + view[8] * 5 + view[12];
  const y = view[1] * 5 + view[5] * 10 + view[9] * 5 + view[13];
  const z = view[2] * 5 + view[6] * 10 + view[10] * 5 + view[14];
  assert.ok(Math.abs(x) < 1e-4 && Math.abs(y) < 1e-4 && Math.abs(z) < 1e-4,
    `la caméra n’est pas à l’origine : ${x}, ${y}, ${z}`);
});

test('les trois presets de qualité existent et sont ordonnés', () => {
  assert.ok(MCRenderer.QUALITY_PRESETS.low, 'preset bas manquant');
  assert.ok(MCRenderer.QUALITY_PRESETS.medium, 'preset moyen manquant');
  assert.ok(MCRenderer.QUALITY_PRESETS.high, 'preset élevé manquant');
  assert.ok(
    MCRenderer.QUALITY_PRESETS.low.renderDistance <= MCRenderer.QUALITY_PRESETS.medium.renderDistance
    && MCRenderer.QUALITY_PRESETS.medium.renderDistance <= MCRenderer.QUALITY_PRESETS.high.renderDistance,
    'la distance d’affichage doit croître avec la qualité',
  );
});

test('si le pilote refuse le shader avec ombres, le monde démarre sans ombres', () => {
  const gl = createMockGL();
  const originalShaderSource = gl.shaderSource;
  // Simule le refus réel : la variante avec ombres est invalide, la
  // variante de repli (sans uShadowMap) reste valide.
  let refused = false;
  gl.shaderSource = (shader, source) => {
    if (!refused && source.includes('uShadowMap')) {
      refused = true;
      source = 'void main(){ float x = ; }';
    }
    originalShaderSource(shader, source);
  };
  const renderer = new MCRenderer.Renderer(createMockCanvas(gl), { quality: 'medium' });
  assert.equal(renderer.shadowCodeFailed, true);
  assert.equal(renderer.shadowsAvailable, false);
  assert.ok(renderer.program && renderer.program.linked, 'le programme monde est lié sans ombres');
});
