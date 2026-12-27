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

const HERE = dirname(fileURLToPath(import.meta.url));
const GAME = join(HERE, '..');

for (const file of ['math.js', 'world.js', 'mesher.js', 'engine.js', 'renderer.js']) {
  const code = readFileSync(join(GAME, file), 'utf8');
  // eslint-disable-next-line no-new-func
  new Function(code)();
}

const { MCRenderer, MCWorld, MCMesher, MCMath } = globalThis;

/* ---------------- contexte WebGL simulé ---------------- */

function createMockGL() {
  const calls = [];
  const record = (name, ...args) => calls.push({ name, args });

  const gl = {
    calls,
    VERTEX_SHADER: 0x8B31, FRAGMENT_SHADER: 0x8B30,
    COMPILE_STATUS: 0x8B81, LINK_STATUS: 0x8B82,
    ARRAY_BUFFER: 0x8892, ELEMENT_ARRAY_BUFFER: 0x8893,
    STATIC_DRAW: 0x88E4, FLOAT: 0x1406, UNSIGNED_SHORT: 0x1403,
    TRIANGLES: 0x0004, DEPTH_TEST: 0x0B71, CULL_FACE: 0x0B44,
    BACK: 0x0405, CCW: 0x0901, BLEND: 0x0BE2,
    SRC_ALPHA: 0x0302, ONE_MINUS_SRC_ALPHA: 0x0303,
    TEXTURE_2D: 0x0DE1, TEXTURE0: 0x84C0, RGBA: 0x1908, UNSIGNED_BYTE: 0x1401,
    TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802, TEXTURE_WRAP_T: 0x2803,
    NEAREST: 0x2600, CLAMP_TO_EDGE: 0x812F,
    COLOR_BUFFER_BIT: 0x4000, DEPTH_BUFFER_BIT: 0x0100,

    createShader: (type) => { record('createShader', type); return { type }; },
    shaderSource: (s, src) => { s.source = src; record('shaderSource'); },
    compileShader: (s) => { record('compileShader'); s.compiled = true; },
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    deleteShader: () => record('deleteShader'),
    createProgram: () => { record('createProgram'); return { shaders: [] }; },
    attachShader: (p, s) => { p.shaders.push(s); record('attachShader'); },
    linkProgram: (p) => { record('linkProgram'); p.linked = true; },
    getProgramParameter: () => true,
    getProgramInfoLog: () => '',
    deleteProgram: () => record('deleteProgram'),
    useProgram: () => record('useProgram'),
    getAttribLocation: (p, name) => {
      const index = p.shaders[0].source.includes('attribute ' + name) ? p.attribs = (p.attribs || 0) + 1 : -1;
      return index - 1;
    },
    getUniformLocation: (p, name) => ({ name }),
    createTexture: () => { record('createTexture'); return {}; },
    bindTexture: () => record('bindTexture'),
    texParameteri: () => record('texParameteri'),
    texImage2D: () => record('texImage2D'),
    activeTexture: () => record('activeTexture'),
    uniform1i: () => record('uniform1i'),
    uniform1f: () => record('uniform1f'),
    uniform2f: () => record('uniform2f'),
    uniform3f: () => record('uniform3f'),
    uniformMatrix4fv: () => record('uniformMatrix4fv'),
    createBuffer: () => { record('createBuffer'); return {}; },
    bindBuffer: (target, buffer) => { record('bindBuffer', target); gl._bound = buffer; },
    bufferData: (target, data) => { record('bufferData', target, data && data.length); },
    enableVertexAttribArray: (i) => record('enableVertexAttribArray', i),
    vertexAttribPointer: (...args) => record('vertexAttribPointer', ...args),
    drawElements: (mode, count, type, offset) => record('drawElements', mode, count, type, offset),
    enable: (c) => record('enable', c),
    disable: (c) => record('disable', c),
    blendFunc: () => record('blendFunc'),
    depthMask: (v) => record('depthMask', v),
    clearColor: () => record('clearColor'),
    clear: () => record('clear'),
    viewport: () => record('viewport'),
    cullFace: () => record('cullFace'),
    frontFace: () => record('frontFace'),
    deleteBuffer: () => record('deleteBuffer'),
  };
  return gl;
}

function createMockCanvas(gl) {
  return {
    width: 800, height: 450,
    clientWidth: 800, clientHeight: 450,
    getContext: (kind) => (kind === 'webgl' ? gl : null),
  };
}

/* ---------------- tests ---------------- */

test('le shader déclare les attributs attendus', () => {
  const source = MCRenderer.VERTEX_SHADER;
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
  assert.ok(gl.calls.some((c) => c.name === 'compileShader'));
  assert.ok(gl.calls.some((c) => c.name === 'linkProgram'));
});

test('le renderer lève une erreur claire sans WebGL', () => {
  const canvas = { getContext: () => null, clientWidth: 800, clientHeight: 450 };
  assert.throws(
    () => new MCRenderer.Renderer(canvas, {}),
    /WebGL/,
  );
});

test('un morceau est téléversé avec ses buffers', () => {
  const gl = createMockGL();
  const canvas = createMockCanvas(gl);
  const renderer = new MCRenderer.Renderer(canvas, {});
  const world = new MCWorld.World(5);
  const chunk = world.getChunk(0, 0);
  const mesh = MCMesher.buildChunkMesh(chunk, (x, y, z) => world.blockAt(x, y, z));
  const record = renderer.uploadChunk(chunk, mesh, world);
  assert.ok(record, "aucun maillage téléversé");
  assert.ok(record.count > 0);
  assert.equal(record.groupRanges.length, 3, 'les trois groupes de rendu doivent exister');
  // les trois groupes doivent couvrir tous les indices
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
  renderer.uploadChunk(chunk, mesh, world);
  assert.ok(mesh.groupRanges[2].count > 0, 'le groupe translucide devrait contenir de l’eau');

  const player = { x: 0, y: 40, z: 0, yaw: 0, pitch: 0 };
  renderer.setCamera([player.x, player.y, player.z], player.yaw, player.pitch);
  renderer.render(world, player);

  const draws = gl.calls.filter((c) => c.name === 'drawElements');
  assert.ok(draws.length >= 1, 'aucun drawElements émis');
  for (const draw of draws) {
    assert.equal(draw.args[0], gl.TRIANGLES);
    assert.equal(draw.args[2], gl.UNSIGNED_SHORT);
    assert.ok(draw.args[1] > 0);
    assert.ok(draw.args[1] % 3 === 0, 'le nombre d’indices doit être un multiple de 3');
  }
  // la passe translucide doit activer puis désactiver le mélange
  const blend = gl.calls.filter((c) => c.name === 'enable' && c.args[0] === gl.BLEND);
  assert.ok(blend.length > 0, 'le mode mélange n’est jamais activé');
});

test('la caméra est cohérence avec le regard du joueur', () => {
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
  const grass = MCWorld.BLOCKS[MCWorld.BY_NAME.grass];
  const top = MCRenderer.textureForFace(MCWorld.BY_NAME.grass, 0);
  const side = MCRenderer.textureForFace(MCWorld.BY_NAME.grass, 2);
  assert.equal(top, 'grass_top', 'le dessus doit utiliser grass_top');
  assert.equal(side, 'grass', 'les côtés doivent utiliser l’herbe à frange');
  assert.notEqual(top, side);
});

test('les blocs translucides sont séparés des blocs opaques', () => {
  assert.equal(MCMesher.renderGroup(MCWorld.BLOCKS[MCWorld.BY_NAME.water]), 2);
  assert.equal(MCMesher.renderGroup(MCWorld.BLOCKS[MCWorld.BY_NAME.glass]), 2);
  assert.equal(MCMesher.renderGroup(MCWorld.BLOCKS[MCWorld.BY_NAME.leaves]), 1);
  assert.equal(MCMesher.renderGroup(MCWorld.BLOCKS[MCWorld.BY_NAME.stone]), 0);
});

test('le maillage répartit les faces dans les bons groupes', () => {
  const world = new MCWorld.World(5);
  const chunk = world.getChunk(0, 0);
  const mesh = MCMesher.buildChunkMesh(chunk, (x, y, z) => world.blockAt(x, y, z));
  const [opaque, cutout, translucent] = mesh.groupRanges;
  assert.ok(opaque.count > 0, 'le groupe opaque est vide');
  assert.equal(cutout.count % 3, 0);
  assert.equal(translucent.count % 3, 0);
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
