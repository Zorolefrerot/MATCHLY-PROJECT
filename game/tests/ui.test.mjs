/* ============================================================
   MATCHLY — Test d'intégration de l'interface (jsdom)
   ------------------------------------------------------------
   L'interface est chargée dans un DOM simulé, avec un canvas
   WebGL simulé : on vérifie que le monde démarre réellement, que
   les commandes sont branchées et que l'interface existante
   (barre d'actions, inventaire, Atelier) reste intacte.
   ============================================================ */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';

const HERE = dirname(fileURLToPath(import.meta.url));
const GAME = join(HERE, '..');
const INDEX = join(GAME, 'index.html');

/* ---------------- contexte WebGL simulé ---------------- */

function makeGL() {
  const noop = () => {};
  return {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4,
    ARRAY_BUFFER: 5, ELEMENT_ARRAY_BUFFER: 6, STATIC_DRAW: 7, FLOAT: 8,
    UNSIGNED_SHORT: 9, TRIANGLES: 10, DEPTH_TEST: 11, CULL_FACE: 12,
    BACK: 13, CCW: 14, BLEND: 15, SRC_ALPHA: 16, ONE_MINUS_SRC_ALPHA: 17,
    TEXTURE_2D: 18, TEXTURE0: 19, RGBA: 20, UNSIGNED_BYTE: 21,
    TEXTURE_MIN_FILTER: 22, TEXTURE_MAG_FILTER: 23, TEXTURE_WRAP_S: 24,
    TEXTURE_WRAP_T: 25, NEAREST: 26, CLAMP_TO_EDGE: 27,
    COLOR_BUFFER_BIT: 28, DEPTH_BUFFER_BIT: 29,
    createShader: () => ({}), shaderSource: noop, compileShader: noop,
    getShaderParameter: () => true, getShaderInfoLog: () => '',
    deleteShader: noop, createProgram: () => ({ shaders: [] }),
    attachShader: noop, linkProgram: noop, getProgramParameter: () => true,
    getProgramInfoLog: () => '', deleteProgram: noop, useProgram: noop,
    getAttribLocation: () => 0, getUniformLocation: () => ({}),
    createTexture: () => ({}), bindTexture: noop, texParameteri: noop,
    texImage2D: noop, activeTexture: noop, uniform1i: noop, uniform1f: noop,
    uniform2f: noop, uniform3f: noop, uniformMatrix4fv: noop,
    createBuffer: () => ({}), bindBuffer: noop, bufferData: noop,
    enableVertexAttribArray: noop, vertexAttribPointer: noop,
    drawElements: noop, enable: noop, disable: noop, blendFunc: noop,
    depthMask: noop, clearColor: noop, clear: noop, viewport: noop,
    cullFace: noop, frontFace: noop, deleteBuffer: noop,
  };
}

async function launch() {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => errors.push("jsdomError: " + (e.stack || e.message)));
  vc.on("error", (...a) => errors.push("console.error: " + a.join(" ")));

  const dom = await JSDOM.fromFile(INDEX, {
    runScripts: "dangerously",
    resources: "usable",
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(window) {
      // canvas 2D minimal pour l'interface
      const gl = makeGL();
      window.HTMLCanvasElement.prototype.getContext = function (kind) {
        if (kind === "webgl" || kind === "experimental-webgl") return gl;
        if (kind === "2d") {
          return {
            clearRect: () => {}, drawImage: () => {}, fillRect: () => {},
            fillText: () => {}, getImageData: () => ({ data: new Uint8ClampedArray(4) }),
            putImageData: () => {}, measureText: () => ({ width: 10 }),
            save: () => {}, restore: () => {}, scale: () => {}, translate: () => {},
            fillStyle: "", strokeStyle: "", font: "", imageSmoothingEnabled: false,
          };
        }
        return null;
      };
      // Image simulée : l'atlas se remplit immédiatement
      window.Image = class {
        constructor() { this._src = ""; }
        set src(value) {
          this._src = value;
          setTimeout(() => this.onload && this.onload(), 0);
        }
        get src() { return this._src; }
      };
    },
  });

  const { window } = dom;
  await new Promise((r) => window.addEventListener("load", r));
  await new Promise((r) => setTimeout(r, 700));
  return { window, errors, doc: window.document };
}

const click = (window, el) =>
  el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));

/** Ferme la fenêtre et arrête la boucle de rendu (requestAnimationFrame). */
function close(window) {
  try {
    if (window.MATCHLY_PLAY) window.MATCHLY_PLAY.stop();
  } catch (e) { /* le jeu n'a jamais démarré */ }
  // on neutralise les animations résiduelles pour que Node puisse terminer
  try {
    window.requestAnimationFrame = () => 0;
    window.cancelAnimationFrame = () => {};
    window.close();
  } catch (e) { /* la fenêtre est déjà fermée */ }
}

/* ---------------- tests ---------------- */

test('l’interface se charge sans erreur JavaScript', async () => {
  const { window, errors } = await launch();
  assert.equal(errors.length, 0, errors.slice(0, 3).join("\n"));
  assert.ok(window.MC, "MC n’est pas exposé");
  assert.ok(window.MCWorld, "le monde n’est pas exposé");
  assert.ok(window.MCRenderer, "le rendu n’est pas exposé");
  assert.ok(window.MCMesher, "le maillage n’est pas exposé");
  assert.ok(window.MCEngine, "le moteur n’est pas exposé");
  close(window);
});

test('les textures embarquées couvrent tous les blocs du monde', async () => {
  const { window } = await launch();
  const textures = window.MC.textures;
  const missing = [];
  for (const block of window.MCWorld.BLOCKS) {
    if (!block.texture) continue;
    for (const key of [block.texture, block.top, block.bottom]) {
      if (key && !textures[key]) missing.push(key);
    }
  }
  assert.equal(missing.length, 0, `textures manquantes : ${missing.join(", ")}`);
  close(window);
});

test('l’écran de jeu démarre le monde 3D', async () => {
  const { window, doc } = await launch();
  click(window, doc.querySelector('[data-action="singleplayer"]'));
  await new Promise((r) => setTimeout(r, 500));
  assert.ok(doc.querySelector("#screen-game").classList.contains("active"));
  const game = window.MATCHLY_GAME;
  assert.ok(game, "l’état du jeu est absent");
  assert.ok(game.renderer, "le rendu n’a pas été créé");
  assert.ok(game.world, "le monde n’a pas été créé");
  assert.ok(game.engine, "le moteur n’a pas été créé");
  assert.ok(game.engine.player.y > 0, "le joueur n’est pas placé");
  assert.ok(Object.keys(game.atlasCells).length > 20, "l’atlas est vide");
  close(window);
});

test('le joueur se tient sur le sol au démarrage', async () => {
  const { window, doc } = await launch();
  click(window, doc.querySelector('[data-action="singleplayer"]'));
  await new Promise((r) => setTimeout(r, 900));
  const game = window.MATCHLY_GAME;
  const surface = game.world.surfaceY(
    Math.floor(game.engine.player.x), Math.floor(game.engine.player.z));
  assert.ok(Math.abs(game.engine.player.y - (surface + 1)) < 3,
    `position inattendue : ${game.engine.player.y} vs ${surface}`);
  close(window);
});

test('le canvas 3D et l’overlay paysage sont dans la page', async () => {
  const { window, doc } = await launch();
  assert.ok(doc.querySelector("#gameCanvas"), "canvas 3D absent");
  assert.ok(doc.querySelector("#rotateOverlay"), "overlay paysage absent");
  assert.ok(doc.querySelector("#targetHint"), "indicateur de cible absent");
  assert.ok(doc.querySelector("#miningBar"), "barre de minage absente");
  assert.ok(doc.querySelector("#debugInfo"), "informations de débogage absentes");
  // commandes tactiles
  for (const id of ["#touchMoveZone", "#touchLookZone", "#touchStick", "#touchKnob",
                    "#touchJump", "#touchMine", "#touchPlace", "#touchSprint", "#touchFly"]) {
    assert.ok(doc.querySelector(id), `commande tactile absente : ${id}`);
  }
  close(window);
});

test('le clavier pilote le moteur', async () => {
  const { window, doc } = await launch();
  click(window, doc.querySelector('[data-action="singleplayer"]'));
  await new Promise((r) => setTimeout(r, 500));
  const engine = window.MATCHLY_GAME.engine;
  const before = { x: engine.player.x, z: engine.player.z };

  window.dispatchEvent(new window.KeyboardEvent("keydown", { code: "KeyW", bubbles: true }));
  assert.ok(engine.keys.has("KeyW"), "la touche n’a pas été enregistrée");
  // on avance le moteur de quelques images (jsdom anime lentement)
  for (let i = 0; i < 30; i++) engine.update(1 / 60);
  window.dispatchEvent(new window.KeyboardEvent("keyup", { code: "KeyW", bubbles: true }));
  assert.ok(!engine.keys.has("KeyW"), "la touche n’a pas été relâchée");

  const moved = Math.hypot(engine.player.x - before.x, engine.player.z - before.z);
  assert.ok(moved > 0.5, `le joueur n’a pas bougé (${moved})`);
  close(window);
});

test('la barre d’actions reste intacte et alimente le moteur', async () => {
  const { window, doc } = await launch();
  click(window, doc.querySelector('[data-action="singleplayer"]'));
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(doc.querySelectorAll("#hotbar .slot").length, 9);
  const engine = window.MATCHLY_GAME.engine;
  doc.dispatchEvent(new window.KeyboardEvent("keydown", { key: "3", bubbles: true }));
  assert.equal(engine.selectedSlot, 2, "la sélection n’a pas été transmise");
  close(window);
});

test('l’inventaire existant reste fonctionnel', async () => {
  const { window, doc } = await launch();
  click(window, doc.querySelector('[data-action="singleplayer"]'));
  await new Promise((r) => setTimeout(r, 400));
  doc.dispatchEvent(new window.KeyboardEvent("keydown", { key: "e", bubbles: true }));
  await new Promise((r) => setTimeout(r, 80));
  assert.ok(doc.querySelector("#screen-inventory").classList.contains("active"));
  assert.equal(doc.querySelectorAll("#invStorage .slot").length, 27);
  assert.equal(doc.querySelectorAll("#invHotbar .slot").length, 9);
  doc.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await new Promise((r) => setTimeout(r, 80));
  assert.ok(!doc.querySelector("#screen-inventory").classList.contains("active"));
  close(window);
});

test('miner un bloc l’ajoute à l’inventaire', async () => {
  const { window, doc } = await launch();
  click(window, doc.querySelector('[data-action="singleplayer"]'));
  await new Promise((r) => setTimeout(r, 500));
  const game = window.MATCHLY_GAME;
  const engine = game.engine;
  const world = game.world;

  // on place un bloc de terre juste sous les pieds et on le mine
  const x = Math.floor(engine.player.x), z = Math.floor(engine.player.z);
  const y = Math.floor(engine.player.y) - 1;
  world.setBlock(x, y, z, window.MCWorld.BY_NAME.dirt);
  engine.player.pitch = -Math.PI / 2;
  engine.mouse.left = true;
  for (let i = 0; i < 200 && world.blockAt(x, y, z) !== 0; i++) {
    engine.update(1 / 60);
  }
  engine.mouse.left = false;
  assert.equal(world.blockAt(x, y, z), 0, "le bloc n’a pas été cassé");
  const hotbar = window.MATCHLY_APP_STATE.hotbar.filter(Boolean).map((s) => s.key);
  assert.ok(hotbar.includes("dirt"), "le bloc cassé n’a pas été ajouté");
  close(window);
});

test('la pause et l’Atelier ne perturbent pas le jeu', async () => {
  const { window, doc } = await launch();
  click(window, doc.querySelector('[data-action="singleplayer"]'));
  await new Promise((r) => setTimeout(r, 400));
  doc.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await new Promise((r) => setTimeout(r, 80));
  assert.ok(doc.querySelector("#screen-pause").classList.contains("active"));
  click(window, doc.querySelector('[data-action="resume"]'));
  await new Promise((r) => setTimeout(r, 80));
  assert.ok(!doc.querySelector("#screen-pause").classList.contains("active"));
  // l'Atelier reste accessible
  const atelierLink = doc.querySelector('[data-action="creator"]');
  if (atelierLink) {
    click(window, atelierLink);
    await new Promise((r) => setTimeout(r, 120));
    assert.ok(doc.querySelector("#screen-atelier").classList.contains("active"));
  }
  close(window);
});
