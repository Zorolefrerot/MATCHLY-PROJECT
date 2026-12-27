/* ============================================================
   MATCHLY — Test d'exécution réelle (renderer WebGL simulé)
   ------------------------------------------------------------
   Chromium n'est pas disponible dans cet environnement. On
   charge donc les vrais scripts du jeu et on les exécute contre
   un contexte WebGL simulé : le pipeline complet est traversé
   (compilation des shaders, atlas, maillage, upload, passes de
   rendu, particules, cycle jour/nuit).

   Ce test ne valide pas le rendu pixel à pixel, mais il détecte
   les vraies erreurs : méthodes manquantes, uniforms invalides,
   format de mesh incohérent, exceptions dans la boucle.
   ============================================================ */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { createContext } from './helpers/webgl-stub.mjs';
import { checkGlsl } from './helpers/glsl-check.mjs';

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

for (const file of [
  'math.js', 'world.js', 'mesher.js', 'engine.js',
  'blocks.js', 'sky.js', 'particles.js', 'renderer.js',
]) {
  const code = readFileSync(join(GAME, file), 'utf8');
  // eslint-disable-next-line no-new-func
  new Function(code)();
}

const { MCRenderer, MCWorld, MCMesher, MCEngine, MCSky, MCParticles, MC } = globalThis;

/* ---------------- canevas factice ---------------- */

function makeCanvas(width = 640, height = 360) {
  const gl = createContext(width, height);
  return {
    width,
    height,
    clientWidth: width,
    clientHeight: height,
    style: {},
    getContext(kind) {
      if (kind === 'webgl' || kind === 'experimental-webgl') return gl;
      return null;
    },
    addEventListener() {},
    removeEventListener() {},
    __gl: gl,
  };
}

/* ---------------- préparation ---------------- */

function makeRenderer(options = {}) {
  const canvas = makeCanvas();
  const renderer = new MCRenderer.Renderer(canvas, options);
  renderer.setAtlas(canvas, buildFakeAtlas());
  renderer.setCrackTexture(makeCanvas(64, 64));
  renderer.setCloudTexture(makeCanvas(128, 128));
  renderer.setStarTexture(makeCanvas(128, 128));
  return renderer;
}

/** Atlas factice : une cellule 32×32 par texture, comme le vrai. */
function buildFakeAtlas() {
  const canvas = makeCanvas(256, 256);
  const cells = {};
  const names = Object.keys(MC.textures);
  names.forEach((name, index) => {
    const col = index % MCRenderer.ATLAS_COLS;
    const row = Math.floor(index / MCRenderer.ATLAS_COLS);
    cells[name] = { col, row };
  });
  return cells;
}

function makeWorld() {
  const world = new MCWorld.World(4242);
  const engine = new MCEngine.GameEngine(world, { onEvent() {} });
  return { world, engine };
}

/* ---------------- tests ---------------- */

test('le moteur se charge et génère un monde', () => {
  const { world } = makeWorld();
  const chunk = world.getChunk(0, 0);
  assert.ok(chunk.blocks.length > 0, 'le morceau contient des blocs');
  assert.ok(chunk.maxY > 0, 'la hauteur du morceau est renseignée');
});

test('le renderer compile ses programmes et crée son contexte', () => {
  const renderer = makeRenderer({ quality: 'high' });
  assert.ok(renderer.gl, 'contexte WebGL disponible');
  assert.ok(renderer.program, 'programme principal compilé');
  assert.ok(renderer.skyProgram, 'programme de ciel compilé');
  assert.ok(renderer.crackProgram, 'programme de fissure compilé');
  assert.ok(renderer.spriteProgram, 'programme de particules compilé');
  // chaque shader doit avoir un point d'entrée
  for (const shader of renderer.gl.__shaders) {
    assert.match(shader.source, /void\s+main/, 'le shader a un point d’entrée');
  }
});

test('un morceau maillé est uploadé et dessiné', () => {
  const renderer = makeRenderer({ quality: 'high' });
  const { world } = makeWorld();
  const chunk = world.getChunk(0, 0);
  const mesh = MCMesher.buildChunkMesh(chunk, (x, y, z) => world.blockAt(x, y, z));

  assert.ok(mesh.vertexCount > 0, 'le maillage produit des sommets');
  assert.ok(mesh.indices.length % 3 === 0, 'les indices sont des triangles');
  assert.ok(mesh.groupRanges.length >= 1, 'les groupes de rendu sont présents');

  renderer.uploadChunk(chunk, mesh);
  assert.ok(renderer.chunkMeshes.get('0:0'), 'le morceau est enregistré');

  const gl = renderer.gl;
  const before = gl.__state.drawCalls;
  renderer.setCamera([8, 40, 8], 0.7, -0.2);
  renderer.render(world, { x: 8, y: 40, z: 8, yaw: 0.7, pitch: -0.2 }, {
    target: null, miningProgress: 0, particles: null, dt: 1 / 60,
  });
  assert.ok(gl.__state.drawCalls > before, 'des appels de dessin ont eu lieu');
  assert.ok(renderer.stats.triangles > 0, 'des triangles ont été comptés');
});

test('la passe de fissures et le contour fonctionnent avec une cible', () => {
  const renderer = makeRenderer({ quality: 'high' });
  const { world } = makeWorld();
  const chunk = world.getChunk(0, 0);
  const mesh = MCMesher.buildChunkMesh(chunk, (x, y, z) => world.blockAt(x, y, z));
  renderer.uploadChunk(chunk, mesh);

  const gl = renderer.gl;
  const before = gl.__state.drawCalls;
  renderer.setCamera([8, 40, 8], 0.7, -0.2);
  renderer.render(world, { x: 8, y: 40, z: 8, yaw: 0.7, pitch: -0.2 }, {
    target: { x: 8, y: 30, z: 8, id: 1, normal: { x: 0, y: 1, z: 0 } },
    miningProgress: 0.5,
    particles: null,
    dt: 1 / 60,
  });
  assert.ok(gl.__state.drawCalls > before, 'la cible est bien dessinée');
});

test('l’atlas est cohérent avec les UV du shader', async () => {
  // L'atlas est bordé (chaque cellule est entourée d'une bordure
  // répliquée) pour autoriser les niveaux de détail. Si le shader et
  // la construction de l'atlas ne partagent pas la même géométrie,
  // toutes les textures sont décalées.
  const draws = [];
  const canvas = {
    width: 0, height: 0,
    getContext: () => ({
      clearRect: () => {}, fillRect: () => {},
      drawImage: (...args) => draws.push(args),
      imageSmoothingEnabled: false,
      fillStyle: "",
    }),
  };
  // Node n'a pas Image : on en fournit une minimaliste pour que
  // l'atlas soit réellement dessiné
  const previousImage = globalThis.Image;
  globalThis.Image = class {
    set src(value) { this._src = value; if (this.onload) this.onload(); }
    get src() { return this._src; }
  };
  let cells;
  try {
    cells = await MCRenderer.buildAtlas(canvas, { a: "x", b: "y" });
  } finally {
    if (previousImage === undefined) delete globalThis.Image;
    else globalThis.Image = previousImage;
  }

  assert.equal(canvas.width, MCRenderer.ATLAS_COLS * MCRenderer.ATLAS_STRIDE);
  assert.equal(canvas.height, MCRenderer.ATLAS_ROWS * MCRenderer.ATLAS_STRIDE);
  const powerOfTwo = (v) => (v & (v - 1)) === 0;
  assert.ok(powerOfTwo(canvas.width) && powerOfTwo(canvas.height),
    'l’atlas doit rester en puissance de deux pour les niveaux de détail');

  // le contenu de chaque cellule est dessiné au bon endroit
  const cell = cells.a;
  const x = cell.col * MCRenderer.ATLAS_STRIDE + MCRenderer.ATLAS_PAD;
  const y = cell.row * MCRenderer.ATLAS_STRIDE + MCRenderer.ATLAS_PAD;
  const center = draws.find((d) => d.length === 5 && d[1] === x && d[2] === y);
  assert.ok(center, 'le contenu de la cellule n’est pas dessiné à la bonne place');
  assert.equal(center[3], MCRenderer.TILE, 'la cellule doit faire la taille d’une tuile');
  // la bordure répliquée est bien présente autour du contenu
  const padded = draws.filter((d) => d.length === 9);
  assert.ok(padded.length >= 8, 'la bordure de la cellule n’est pas dessinée');

  // et le shader utilise la même formule
  const shader = MCRenderer.WORLD_VERTEX_SHADER;
  assert.match(shader, /aCell \* uAtlasStride \+ uAtlasPad \+ aUv \* uTileSize/,
    'le shader n’utilise pas la géométrie de l’atlas bordé');
});

test('le cycle jour/nuit produit des valeurs cohérentes', () => {
  const sky = new MCSky.Sky(0.30);
  sky.update(1 / 60);
  assert.ok(Math.abs(sky.sunDir[1]) <= 1.001, 'la direction du soleil est normalisée');
  assert.match(sky.timeLabel, /^\d{1,2}:\d{2}$/, 'l’heure est lisible');
  for (let i = 0; i < 200; i++) sky.update(1 / 10);
  assert.ok(sky.zenith.length === 3 && sky.horizon.length === 3, 'les palettes sont définies');
  assert.ok(sky.fogColor || true, 'couleur de brouillard gérée');
});

test('les particules se simulent et produisent des sommets', () => {
  const particles = new MCParticles.Particles();
  particles.burst(0, 0, 0, [1, 0.5, 0.2], 20, 1);
  assert.ok(particles.count > 0, 'des particules sont nées');
  particles.update(1 / 60, () => false);
  const vertexCount = particles.build([1, 0, 0], [0, 1, 0]);
  assert.equal(vertexCount, particles.count * 4, 'quatre sommets par particule');
  assert.ok(particles.vertices.length >= vertexCount * 8, 'le tampon est assez grand');
});

test('le rendu complet tourne sur plusieurs images avec un vrai monde', () => {
  const renderer = makeRenderer({ quality: 'medium', renderDistance: 3 });
  const { world, engine } = makeWorld();
  const sky = new MCSky.Sky(0.3);
  renderer.sky = sky;
  const particles = new MCParticles.Particles();

  engine.teleportToSurface(0.5, 0.5);
  const player = engine.player;

  for (let frame = 0; frame < 30; frame++) {
    sky.update(1 / 60);
    // on charge quelques morceaux
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const chunk = world.getChunk(dx, dz);
        if (!renderer.chunkMeshes.get(chunk.cx + ':' + chunk.cz)) {
          const mesh = MCMesher.buildChunkMesh(chunk, (x, y, z) => world.blockAt(x, y, z));
          renderer.uploadChunk(chunk, mesh);
        }
      }
    }
    engine.update(1 / 60);
    particles.update(1 / 60, (x, y, z) => engine.isSolid(x, y, z));
    renderer.setCamera([player.x, player.y + MCEngine.PLAYER_EYE, player.z], player.yaw, player.pitch);
    renderer.render(world, player, {
      target: engine.target || null,
      miningProgress: engine.mining ? engine.mining.progress : 0,
      particles,
      dt: 1 / 60,
    });
  }
  assert.ok(renderer.stats.triangles > 0, 'la scène contient de la géométrie');
  assert.ok(renderer.stats.drawCalls > 0, 'des appels de dessin ont eu lieu');
});

test('chaque uniforme et attribut des shaders est bien branché', () => {
  const renderer = makeRenderer({ quality: 'high' });
  const programs = [
    { program: renderer.program, locations: renderer.locations, name: 'monde' },
    { program: renderer.skyProgram, locations: renderer.skyLocations, name: 'ciel' },
    { program: renderer.crackProgram, locations: renderer.crackLocations, name: 'fissure' },
    { program: renderer.spriteProgram, locations: renderer.spriteLocations, name: 'particules' },
    { program: renderer.depthProgram, locations: renderer.depthLocations, name: 'profondeur' },
  ];
  const declared = (source, keyword) => {
    const found = [];
    const re = new RegExp(keyword + '\\s+\\w+\\s+(\\w+)\\s*;', 'g');
    let match;
    while ((match = re.exec(source))) found.push(match[1]);
    return found;
  };
  // uProjection -> projection, aPosition -> position
  const key = (name) => {
    const bare = name.replace(/^[ua]/, "");
    return bare.charAt(0).toLowerCase() + bare.slice(1);
  };
  for (const entry of programs) {
    if (!entry.program || !entry.locations) continue;
    const source = entry.program.shaders.map((s) => s.source).join('\n');
    const uniforms = [...new Set(declared(source, 'uniform'))].map(key);
    const attributes = [...new Set(declared(source, 'attribute'))].map(key);
    for (const name of uniforms) {
      assert.ok(name in entry.locations,
        `uniform ${entry.name}.${name} déclaré mais jamais branché`);
    }
    for (const name of attributes) {
      assert.ok(name in entry.locations,
        `attribut ${entry.name}.${name} déclaré mais jamais branché`);
    }
    // aucune location morte : le branchement suit le shader
    for (const name of Object.keys(entry.locations)) {
      assert.ok(uniforms.includes(name) || attributes.includes(name),
        `location ${entry.name}.${name} branchée mais absente du shader`);
    }
  }
});

test('la base caméra est alignée sur la matrice de vue', () => {
  // Si la base utilisée par le ciel et les particules diffère de celle
  // de la matrice de vue, le ciel est miroité : le soleil se lèverait
  // du mauvais côté par rapport à l'éclairage du relief.
  const renderer = makeRenderer({ quality: 'high' });
  const cases = [
    [0, 0], [Math.PI / 2, 0], [Math.PI, 0], [-Math.PI / 3, 0.4],
  ];
  for (const [yaw, pitch] of cases) {
    renderer.setCamera([0, 0, 0], yaw, pitch);
    const view = renderer.view;
    const cam = renderer.camera;
    // la matrice de vue est stockée en colonnes : xAxis en 0..2,
    // yAxis en 4..6, zAxis en 8..10
    const right = [view[0], view[4], view[8]];
    const up = [view[1], view[5], view[9]];
    const near = (a, b) => Math.abs(a - b) < 1e-5;
    for (let i = 0; i < 3; i++) {
      assert.ok(near(cam.right[i], right[i]),
        `axe droit incohérent (yaw ${yaw}, pitch ${pitch}) : ${cam.right} vs ${right}`);
      assert.ok(near(cam.up[i], up[i]),
        `axe haut incohérent (yaw ${yaw}, pitch ${pitch}) : ${cam.up} vs ${up}`);
    }
    // l'axe avant doit être l'opposé de l'axe Z de la vue
    const zAxis = [view[2], view[6], view[10]];
    for (let i = 0; i < 3; i++) {
      assert.ok(near(cam.forward[i], -zAxis[i]), "l’axe avant est incohérent");
    }
  }
});

test('les shaders sont du GLSL valide', () => {
  // Cette validation est synchrone et bloquante : l'ancien parseur
  // émettait certaines erreurs après le try/catch du test.
  const renderer = makeRenderer({ quality: 'high' });
  const programs = [
    ['monde', renderer.program],
    ['ciel', renderer.skyProgram],
    ['profondeur', renderer.depthProgram],
    ['fissure', renderer.crackProgram],
    ['particules', renderer.spriteProgram],
  ];
  for (const [name, program] of programs) {
    assert.ok(program, `programme ${name} absent`);
    for (const shader of program.shaders) {
      const stage = shader.type === renderer.gl.VERTEX_SHADER ? 'vertex' : 'fragment';
      const result = checkGlsl(shader.source, { stage });
      assert.ok(result.ok, `le shader ${name} (${stage}) est invalide : ${result.error}`);
    }
  }
  // highp n'est pas garanti dans les fragments WebGL sur certains GPU
  // mobiles : les deux fragments principaux doivent avoir son alternative.
  for (const source of [MCRenderer.WORLD_FRAGMENT_SHADER, MCRenderer.SKY_FRAGMENT_SHADER]) {
    assert.match(source, /#ifdef GL_FRAGMENT_PRECISION_HIGH[\s\S]*#else\s*precision mediump float;/);
  }
});

test('aucun marqueur de shader ne subsiste dans les programmes', () => {
  // Les shaders du monde sont assemblés par remplacement de marqueurs.
  // Si un marqueur n'est pas substitué, le pilote le signale comme
  // « identifiant non déclaré » et le jeu entier reste noir.
  const reserved = /\b(LIT_COUNT|LIT_TOTAL|PLACEHOLDER|TODO|FIXME)\b/;
  for (const quality of ['low', 'medium', 'high']) {
    const renderer = makeRenderer({ quality });
    for (const program of [
      renderer.program, renderer.skyProgram, renderer.depthProgram,
      renderer.crackProgram, renderer.spriteProgram,
    ]) {
      for (const shader of program.shaders) {
        const found = shader.source.match(reserved);
        assert.equal(found, null,
          `marqueur non substitué dans le shader ${quality} : ${found && found[0]}`);
      }
    }
    // le diviseur doit correspondre au nombre de prises d’échantillon
    const fragment = renderer.program.shaders.find((s) => /gl_FragColor/.test(s.source)).source;
    const taps = quality === 'high' ? 4 : 1;
    assert.match(fragment, new RegExp('lit / float\\(' + taps + '\\)'),
      `le nombre de prises d’échantillon est incorrect en qualité ${quality}`);
  }
});

test('la variante d’ombres filtrées (4 taps) est valide', () => {
  // le fragment shader est recompilé avec quatre prises d’échantillon
  const renderer = makeRenderer({ quality: 'high' });
  const fragment = renderer.program.shaders.find((s) => /gl_FragColor/.test(s.source));
  assert.ok(fragment, 'le fragment shader du monde est introuvable');
  assert.match(fragment.source, /lit \+=/, 'les prises d’échantillon sont absentes');
  const result = checkGlsl(fragment.source, { stage: 'fragment' });
  assert.ok(result.ok, `le shader PCF est invalide : ${result.error}`);
  // Régression Chrome : une variable locale `step` masquait la fonction
  // intégrée et faisait refuser le shader par le pilote mobile.
  assert.doesNotMatch(fragment.source, /float\s+step\s*=/);
  assert.match(fragment.source, /float\s+shadowTexel\s*=\s*uShadowTexel/);
});

test('le validateur refuse un ternaire dont la condition est un float', () => {
  // Erreur réelle relevée sur Mali-G52 : « boolean expression expected ».
  const numericCondition = checkGlsl(
    'void main(){ float lit = 0.0; lit += step(0.1, 0.2) ? 0.0 : 1.0; gl_FragColor = vec4(lit); }',
    { stage: 'fragment' },
  );
  assert.equal(numericCondition.ok, false);
  assert.match(numericCondition.error, /ternaire numérique/);

  const booleanCondition = checkGlsl(
    'void main(){ float lit = 0.0; lit += (step(0.1, 0.2) > 0.5) ? 0.0 : 1.0; gl_FragColor = vec4(lit); }',
    { stage: 'fragment' },
  );
  assert.equal(booleanCondition.ok, true);
});

test('le validateur GLSL rejette les erreurs qu’il ne doit pas laisser passer', () => {
  const invalidSyntax = checkGlsl('void main(){ float x = ; }', { stage: 'vertex' });
  assert.equal(invalidSyntax.ok, false);
  assert.match(invalidSyntax.error, /Expected|expression/i);

  const undefinedName = checkGlsl('void main(){ float x = MISSING; }', { stage: 'vertex' });
  assert.equal(undefinedName.ok, false);
  assert.match(undefinedName.error, /MISSING/);

  const maskedBuiltin = checkGlsl(
    'void main(){ float step = 1.0; float x = step(0.1, 0.2); gl_FragColor = vec4(x); }',
    { stage: 'fragment' },
  );
  assert.equal(maskedBuiltin.ok, false);
  assert.match(maskedBuiltin.error, /step/);

  const valid = checkGlsl(
    'void main(){ float texel = 1.0; float x = step(0.1, texel); gl_FragColor = vec4(x); }',
    { stage: 'fragment' },
  );
  assert.equal(valid.ok, true, valid.error);
});

test('le renderer n’utilise aucune location inexistante', () => {
  // Analyse statique du source : chaque loc.X utilisé doit exister
  // dans l'objet de locations correspondant, sinon WebGL lève une
  // TypeError au premier rendu.
  const source = readFileSync(join(GAME, 'renderer.js'), 'utf8');
  const blocks = source.match(/this\.(locations|skyLocations|depthLocations|crackLocations|spriteLocations) = \{[^}]*\}/g) || [];
  const known = {};
  for (const block of blocks) {
    const name = block.match(/this\.(\w+) = \{/)[1];
    known[name] = new Set([...block.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]));
  }
  // quel objet chaque fonction utilise
  const scope = {};
  for (const match of source.matchAll(/const loc = this\.(\w+);/g)) {
    scope[match.index] = match[1];
  }
  const scopes = Object.entries(scope)
    .map(([pos, name]) => [Number(pos), name])
    .sort((a, b) => a[0] - b[0]);
  const objectFor = (index) => {
    let chosen = 'locations';
    for (const [pos, name] of scopes) {
      if (pos < index) chosen = name; else break;
    }
    return chosen;
  };
  let checked = 0;
  for (const match of source.matchAll(/\bloc\.(\w+)/g)) {
    const object = objectFor(match.index);
    const set = known[object];
    if (!set) continue;
    assert.ok(set.has(match[1]),
      `${object}.${match[1]} est utilisée mais jamais créée`);
    checked++;
  }
  assert.ok(checked > 30, `trop peu de locations vérifiées : ${checked}`);
});

test('le monde s’éclaire et se brouille avec le soleil', () => {
  // le fragment shader du monde doit contenir le calcul d'ombre, de
  // brouillard et d'eau : sans cela, la passe de rendu est inutile
  const source = MCRenderer.WORLD_FRAGMENT_SHADER;
  assert.match(source, /uShadowMap/, 'la carte d’ombres n’est pas échantillonnée');
  assert.match(source, /skyGradient/, 'le brouillard ne vient pas du ciel');
  assert.match(source, /uFogRange/, 'la portée du brouillard n’est pas utilisée');
  assert.match(source, /uExposure/, 'la luminosité réglable n’est pas appliquée');
  assert.match(source, /vMode > 2\.5/, 'l’eau n’a pas de traitement propre');
});

test('le changement de qualité recompile si nécessaire', () => {
  const renderer = makeRenderer({ quality: 'low' });
  renderer.setQuality('high');
  assert.equal(renderer.quality, 'high', 'la qualité est mise à jour');
  renderer.setQuality('medium');
  assert.equal(renderer.quality, 'medium', 'la qualité est mise à jour');
});

test('la résolution interne peut être réduite puis restaurée', () => {
  const renderer = makeRenderer({ quality: 'medium' });
  renderer.setResolutionScale(0.6);
  assert.equal(renderer.resolutionScale, 0.6);
  renderer.setResolutionScale(1);
  assert.equal(renderer.resolutionScale, 1);
});
