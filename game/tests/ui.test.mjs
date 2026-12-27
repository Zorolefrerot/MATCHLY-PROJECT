/* ============================================================
   MATCHLY — Test d'intégration de l'interface (jsdom)
   ------------------------------------------------------------
   L'interface est chargée dans un DOM simulé, avec un canvas
   WebGL simulé : on vérifie que le monde démarre réellement, que
   la boucle de rendu tourne et que les commandes tactiles
   (joystick, regard, saut, vol, minage) répondent au multitouch.
   ============================================================ */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';

import { createContext } from './helpers/webgl-stub.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const GAME = join(HERE, '..');
const INDEX = join(GAME, 'index.html');

/* ---------------- contexte WebGL simulé ---------------- */

function make2D() {
  return {
    clearRect: () => {}, drawImage: () => {}, fillRect: () => {},
    fillText: () => {}, measureText: () => ({ width: 10 }),
    save: () => {}, restore: () => {}, scale: () => {}, translate: () => {},
    fillStyle: "", strokeStyle: "", font: "", imageSmoothingEnabled: false,
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: () => {}, getImageData: (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    beginPath: () => {}, arc: () => {}, fill: () => {},
  };
}

async function launch(options = {}) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => errors.push("jsdomError: " + (e.stack || e.message)));
  vc.on("error", (...a) => errors.push("console.error: " + a.join(" ")));

  const gl = createContext(320, 180);
  if (options.invalidShader) {
    const originalShaderSource = gl.shaderSource;
    let altered = false;
    gl.shaderSource = (shader, source) => {
      if (!altered) {
        altered = true;
        source = 'void main(){ float x = ; }';
      }
      originalShaderSource(shader, source);
    };
  }
  const dom = await JSDOM.fromFile(INDEX, {
    runScripts: "dangerously",
    resources: "usable",
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(window) {
      // graine fixe : le monde est identique à chaque exécution
      window.MATCHLY_SEED = 4242;
      window.HTMLCanvasElement.prototype.getContext = function (kind) {
        if (options.noWebGL && (kind === "webgl" || kind === "experimental-webgl")) return null;
        if (kind === "webgl" || kind === "experimental-webgl") return gl;
        if (kind === "2d") return make2D();
        return null;
      };
      // Image simulée : l'atlas se remplit immédiatement
      window.Image = class {
        constructor() { this._src = ""; }
        set src(value) { this._src = value; setTimeout(() => this.onload && this.onload(), 0); }
        get src() { return this._src; }
      };
      // matchMedia doit exister pour la détection du tactile
      if (!window.matchMedia) {
        window.matchMedia = (query) => ({
          media: query, matches: false,
          addEventListener() {}, removeEventListener() {},
          addListener() {}, removeListener() {}, dispatchEvent() { return false; },
        });
      }
    },
  });

  const { window } = dom;
  await new Promise((r) => window.addEventListener("load", r));
  await new Promise((r) => setTimeout(r, 700));
  return { window, errors, doc: window.document, gl };
}

const click = (window, el) =>
  el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));

/** Simule un événement tactile (jsdom n'a pas TouchEvent). */
function touch(window, target, type, points) {
  const event = new window.Event(type, { bubbles: true, cancelable: true });
  const list = points.map((p) => ({
    identifier: p.id ?? 1,
    clientX: p.x,
    clientY: p.y,
    target,
  }));
  event.changedTouches = list;
  event.touches = list;
  target.dispatchEvent(event);
  return event;
}

/** Ferme la fenêtre et arrête la boucle de rendu (requestAnimationFrame). */
function close(window) {
  try {
    if (window.MATCHLY_PLAY) window.MATCHLY_PLAY.stop();
  } catch (e) { /* le jeu n'a jamais démarré */ }
  try {
    window.requestAnimationFrame = () => 0;
    window.cancelAnimationFrame = () => {};
    window.close();
  } catch (e) { /* la fenêtre est déjà fermée */ }
}

async function startGame(window, doc) {
  click(window, doc.querySelector('[data-action="singleplayer"]'));
  await waitForWorld(window);
  return window.MATCHLY_GAME;
}

/**
 * Attend que les premiers morceaux du monde soient prêts. On ne peut
 * pas fixer de délai : la génération dépend de la machine.
 */
async function waitForWorld(window, minimum = 25, timeout = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const game = window.MATCHLY_GAME;
    if (game && game.world && game.world.chunks.size >= minimum) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
}

async function waitForFallback(doc, timeout = 5000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const fallback = doc.querySelector("#glFallback");
    if (fallback && fallback.style.display === "flex") return fallback;
    await new Promise((r) => setTimeout(r, 50));
  }
  return null;
}

/* ---------------- tests ---------------- */

test('l’interface se charge sans erreur JavaScript', async (t) => {
  const { window, errors } = await launch();
  t.after(() => close(window));
  assert.equal(errors.length, 0, errors.slice(0, 3).join("\n"));
  assert.ok(window.MC, "MC n’est pas exposé");
  assert.ok(window.MCWorld, "le monde n’est pas exposé");
  assert.ok(window.MCRenderer, "le rendu n’est pas exposé");
  assert.ok(window.MCMesher, "le maillage n’est pas exposé");
  assert.ok(window.MCEngine, "le moteur n’est pas exposé");
  assert.ok(window.MCSky, "le ciel n’est pas exposé");
  assert.ok(window.MCParticles, "les particules ne sont pas exposées");
  close(window);
});

test('les textures embarquées couvrent tous les blocs du monde', async (t) => {
  const { window } = await launch();
  t.after(() => close(window));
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

test('l’écran de jeu démarre le monde 3D', async (t) => {
  const { window, doc } = await launch();
  t.after(() => close(window));
  const game = await startGame(window, doc);
  assert.ok(doc.querySelector("#screen-game").classList.contains("active"));
  assert.ok(game, "l’état du jeu est absent");
  assert.ok(game.renderer, "le rendu n’a pas été créé");
  assert.ok(game.world, "le monde n’a pas été créé");
  assert.ok(game.engine, "le moteur n’a pas été créé");
  assert.ok(game.sky, "le ciel n’a pas été créé");
  assert.ok(game.particles, "les particules n’ont pas été créées");
  assert.ok(game.engine.player.y > 0, "le joueur n’est pas placé");
  assert.ok(Object.keys(game.atlasCells).length > 20, "l’atlas est vide");
  close(window);
});

test('le joueur se tient sur le sol au démarrage', async (t) => {
  const { window, doc } = await launch();
  t.after(() => close(window));
  const game = await startGame(window, doc);
  const engine = game.engine;
  const surface = game.world.surfaceY(
    Math.floor(engine.player.x), Math.floor(engine.player.z));
  // le joueur démarre juste au-dessus du sol, sans passer sous l’eau
  assert.ok(engine.player.y >= surface,
    `le joueur est sous le sol : ${engine.player.y} vs ${surface}`);
  assert.ok(engine.player.y - surface < 4,
    `le joueur flotte trop haut : ${engine.player.y} vs ${surface}`);
  close(window);
});

test('la boucle de rendu produit de la géométrie', async (t) => {
  const { window, doc } = await launch();
  t.after(() => close(window));
  const game = await startGame(window, doc);
  await new Promise((r) => setTimeout(r, 900));
  assert.ok(game.renderer.stats.triangles > 0, "aucun triangle rendu");
  assert.ok(game.renderer.stats.drawCalls > 0, "aucun appel de dessin");
  assert.ok(game.renderer.stats.chunks > 0, "aucun morceau chargé");
  assert.ok(game.sky.timeLabel, "le cycle jour/nuit ne tourne pas");
  close(window);
});

test('le canvas 3D et l’overlay paysage sont dans la page', async (t) => {
  const { window, doc } = await launch();
  t.after(() => close(window));
  assert.ok(doc.querySelector("#gameCanvas"), "canvas 3D absent");
  assert.ok(doc.querySelector("#rotateOverlay"), "overlay paysage absent");
  assert.ok(doc.querySelector("#targetHint"), "indicateur de cible absent");
  assert.ok(doc.querySelector("#miningBar"), "barre de minage absente");
  assert.ok(doc.querySelector("#debugInfo"), "informations de débogage absentes");
  assert.ok(doc.querySelector("#exploreInfo"), "panneau d’exploration absent");
  assert.ok(doc.querySelector("#exploreStats"), "panneau de statistiques absent");
  assert.ok(doc.querySelector("#btnHideUi"), "bouton de masquage absent");
  // commandes tactiles : il n'y a plus de bouton de pose (hors phase)
  for (const id of ["#touchMoveZone", "#touchLookZone", "#touchStick", "#touchKnob",
                    "#touchJump", "#touchMine", "#touchSprint", "#touchFly", "#touchFlyDown"]) {
    assert.ok(doc.querySelector(id), `commande tactile absente : ${id}`);
  }
  assert.ok(!doc.querySelector("#touchPlace"), "le bouton de pose doit être retiré");
  assert.ok(!doc.querySelector("#hotbar"), "la barre d’actions doit être retirée");
  assert.ok(!doc.querySelector("#screen-inventory"), "l’inventaire doit être retiré");
  close(window);
});

test('le clavier pilote le moteur', async (t) => {
  const { window, doc } = await launch();
  t.after(() => close(window));
  await startGame(window, doc);
  const engine = window.MATCHLY_GAME.engine;
  const before = { x: engine.player.x, z: engine.player.z };

  window.dispatchEvent(new window.KeyboardEvent("keydown", { code: "KeyW", bubbles: true }));
  assert.ok(engine.keys.has("KeyW"), "la touche n’a pas été enregistrée");
  for (let i = 0; i < 30; i++) engine.update(1 / 60);
  window.dispatchEvent(new window.KeyboardEvent("keyup", { code: "KeyW", bubbles: true }));
  assert.ok(!engine.keys.has("KeyW"), "la touche n’a pas été relâchée");

  const moved = Math.hypot(engine.player.x - before.x, engine.player.z - before.z);
  assert.ok(moved > 0.5, `le joueur n’a pas bougé (${moved})`);
  close(window);
});

test('le vol se bascule au clavier et se pilote verticalement', async (t) => {
  const { window, doc } = await launch();
  t.after(() => close(window));
  await startGame(window, doc);
  const engine = window.MATCHLY_GAME.engine;

  assert.equal(engine.player.flying, false, "le vol devrait être désactivé");
  window.dispatchEvent(new window.KeyboardEvent("keydown", { code: "KeyF", bubbles: true }));
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(engine.player.flying, true, "le vol n’a pas été activé");

  // en vol, espace monte et contrôle descend
  engine.setKey("Space", true);
  const y0 = engine.player.y;
  for (let i = 0; i < 20; i++) engine.update(1 / 60);
  assert.ok(engine.player.y > y0, `le joueur ne monte pas (${engine.player.y} vs ${y0})`);

  engine.setKey("Space", false);
  engine.setKey("ControlLeft", true);
  const y1 = engine.player.y;
  for (let i = 0; i < 20; i++) engine.update(1 / 60);
  assert.ok(engine.player.y < y1, `le joueur ne descend pas (${engine.player.y} vs ${y1})`);
  engine.setKey("ControlLeft", false);
  close(window);
});

test('le joystick tactile déplace le joueur', async (t) => {
  const { window, doc } = await launch();
  t.after(() => close(window));
  await startGame(window, doc);
  const engine = window.MATCHLY_GAME.engine;
  const zone = doc.querySelector("#touchMoveZone");

  touch(window, zone, "touchstart", [{ id: 1, x: 120, y: 400 }]);
  touch(window, zone, "touchmove", [{ id: 1, x: 120, y: 340 }]);
  assert.ok(Math.abs(engine.move.forward) > 0.2, "le joystick ne pousse pas vers l’avant");
  assert.ok(Math.abs(engine.move.strafe) < 0.05, "le joystick dévie latéralement");

  const before = { x: engine.player.x, z: engine.player.z };
  for (let i = 0; i < 30; i++) engine.update(1 / 60);
  const moved = Math.hypot(engine.player.x - before.x, engine.player.z - before.z);
  assert.ok(moved > 0.3, `le joueur n’a pas bougé avec le joystick (${moved})`);

  touch(window, zone, "touchend", [{ id: 1, x: 120, y: 340 }]);
  assert.equal(engine.move.forward, 0, "le joystick ne se relâche pas");
  close(window);
});

test('la zone de regard tourne la caméra', async (t) => {
  const { window, doc } = await launch();
  t.after(() => close(window));
  await startGame(window, doc);
  const engine = window.MATCHLY_GAME.engine;
  const zone = doc.querySelector("#touchLookZone");
  const yaw0 = engine.player.yaw;
  const pitch0 = engine.player.pitch;

  touch(window, zone, "touchstart", [{ id: 2, x: 400, y: 300 }]);
  touch(window, zone, "touchmove", [{ id: 2, x: 460, y: 330 }]);
  assert.notEqual(engine.player.yaw, yaw0, "la caméra ne tourne pas horizontalement");
  assert.notEqual(engine.player.pitch, pitch0, "la caméra ne tourne pas verticalement");
  close(window);
});

test('les boutons tactiles commandent saut, vol, descente et minage', async (t) => {
  const { window, doc } = await launch();
  t.after(() => close(window));
  await startGame(window, doc);
  const engine = window.MATCHLY_GAME.engine;

  // saut
  const jump = doc.querySelector("#touchJump");
  touch(window, jump, "touchstart", [{ id: 3, x: 0, y: 0 }]);
  assert.ok(engine.keys.has("Space"), "le saut n’est pas transmis");
  touch(window, jump, "touchend", [{ id: 3, x: 0, y: 0 }]);
  assert.ok(!engine.keys.has("Space"), "le saut reste bloqué");

  // vol
  const fly = doc.querySelector("#touchFly");
  touch(window, fly, "touchstart", [{ id: 4, x: 0, y: 0 }]);
  assert.equal(engine.player.flying, true, "le vol n’est pas activé au toucher");
  touch(window, fly, "touchstart", [{ id: 4, x: 0, y: 0 }]);
  assert.equal(engine.player.flying, false, "le vol ne se désactive pas");

  // descente
  const down = doc.querySelector("#touchFlyDown");
  touch(window, down, "touchstart", [{ id: 5, x: 0, y: 0 }]);
  assert.ok(engine.keys.has("ControlLeft"), "la descente n’est pas transmise");
  touch(window, down, "touchend", [{ id: 5, x: 0, y: 0 }]);
  assert.ok(!engine.keys.has("ControlLeft"), "la descente reste bloquée");

  // minage
  const mine = doc.querySelector("#touchMine");
  touch(window, mine, "touchstart", [{ id: 6, x: 0, y: 0 }]);
  assert.equal(engine.mouse.left, true, "le minage n’est pas transmis");
  touch(window, mine, "touchend", [{ id: 6, x: 0, y: 0 }]);
  assert.equal(engine.mouse.left, false, "le minage reste bloqué");

  // course
  const sprint = doc.querySelector("#touchSprint");
  touch(window, sprint, "touchstart", [{ id: 7, x: 0, y: 0 }]);
  assert.equal(engine.player.sprinting, true, "la course n’est pas activée");
  touch(window, sprint, "touchend", [{ id: 7, x: 0, y: 0 }]);
  assert.equal(engine.player.sprinting, false, "la course reste active");
  close(window);
});

test('le multitouch combine joystick et regard en même temps', async (t) => {
  const { window, doc } = await launch();
  t.after(() => close(window));
  await startGame(window, doc);
  const engine = window.MATCHLY_GAME.engine;
  const moveZone = doc.querySelector("#touchMoveZone");
  const lookZone = doc.querySelector("#touchLookZone");

  const yaw0 = engine.player.yaw;
  touch(window, moveZone, "touchstart", [{ id: 11, x: 100, y: 400 }]);
  touch(window, lookZone, "touchstart", [{ id: 12, x: 500, y: 300 }]);
  touch(window, moveZone, "touchmove", [{ id: 11, x: 100, y: 345 }]);
  touch(window, lookZone, "touchmove", [{ id: 12, x: 545, y: 300 }]);

  assert.ok(Math.abs(engine.move.forward) > 0.2, "le joystick est perturbé par le regard");
  assert.notEqual(engine.player.yaw, yaw0, "le regard est perturbé par le joystick");

  touch(window, moveZone, "touchend", [{ id: 11, x: 100, y: 345 }]);
  touch(window, lookZone, "touchend", [{ id: 12, x: 545, y: 300 }]);
  assert.equal(engine.move.forward, 0, "le joystick reste bloqué après le relâchement");
  close(window);
});

test('miner un bloc le fait disparaître', async (t) => {
  const { window, doc } = await launch();
  t.after(() => close(window));
  const game = await startGame(window, doc);
  const engine = game.engine;
  const world = game.world;

  const x = Math.floor(engine.player.x), z = Math.floor(engine.player.z);
  const y = world.surfaceY(x, z);
  world.setBlock(x, y, z, window.MCWorld.BY_NAME.dirt);
  engine.player.pitch = -Math.PI / 2;
  engine.player.x = x + 0.5;
  engine.player.z = z + 0.5;
  engine.mouse.left = true;
  let mined = false;
  for (let i = 0; i < 400 && world.blockAt(x, y, z) !== 0; i++) {
    engine.update(1 / 60);
    if (engine.mining) mined = true;
  }
  engine.mouse.left = false;
  assert.ok(mined, "la progression de minage n’a jamais démarré");
  assert.equal(world.blockAt(x, y, z), 0, "le bloc n’a pas été cassé");
  close(window);
});

test('on ne peut pas poser de bloc dans cette phase', async (t) => {
  const { window, doc } = await launch();
  t.after(() => close(window));
  const game = await startGame(window, doc);
  const engine = game.engine;
  const world = game.world;

  const x = Math.floor(engine.player.x) + 2, z = Math.floor(engine.player.z);
  const y = Math.floor(engine.player.y);
  engine.mouse.right = true;
  for (let i = 0; i < 30; i++) engine.update(1 / 60);
  engine.mouse.right = false;
  assert.equal(world.blockAt(x, y, z), 0, "un bloc a été posé alors que c’est interdit");
  close(window);
});

test('le masquage de l’interface bascule la classe', async (t) => {
  const { window, doc } = await launch();
  t.after(() => close(window));
  await startGame(window, doc);
  const button = doc.querySelector("#btnHideUi");
  const screen = doc.querySelector("#screen-game");
  click(window, button);
  assert.ok(screen.classList.contains("ui-hidden"), "l’interface ne se masque pas");
  click(window, button);
  assert.ok(!screen.classList.contains("ui-hidden"), "l’interface ne revient pas");
  close(window);
});

test('l’écran de chargement disparaît une fois le monde prêt', async (t) => {
  const { window, doc } = await launch();
  t.after(() => close(window));
  const overlay = doc.querySelector("#loadingOverlay");
  assert.ok(overlay, "écran de chargement absent");
  await startGame(window, doc);
  await new Promise((r) => setTimeout(r, 1500));
  assert.ok(!overlay.classList.contains("active"), "l’écran de chargement reste affiché");
  assert.equal(doc.querySelector("#loadingFill").style.width, "100%");
  close(window);
});

test('le cycle jour/nuit avance et les particules se déclenchent', async (t) => {
  const { window, doc } = await launch();
  t.after(() => close(window));
  const game = await startGame(window, doc);
  const before = game.sky.timeLabel;
  game.sky.update(0.5);
  assert.notEqual(game.sky.timeLabel, before, "l’heure du ciel ne change pas");

  // un bloc cassé doit produire des particules
  const engine = game.engine;
  const world = game.world;
  const x = Math.floor(engine.player.x), z = Math.floor(engine.player.z);
  const y = world.surfaceY(x, z);
  world.setBlock(x, y, z, window.MCWorld.BY_NAME.dirt);
  engine.player.pitch = -Math.PI / 2;
  engine.player.x = x + 0.5;
  engine.player.z = z + 0.5;
  engine.mouse.left = true;
  for (let i = 0; i < 300 && world.blockAt(x, y, z) !== 0; i++) engine.update(1 / 60);
  engine.mouse.left = false;
  assert.ok(game.particles.count > 0, "aucune particule n’a été produite");
  close(window);
});

test('les options graphiques s’appliquent au rendu', async (t) => {
  const { window, doc } = await launch();
  t.after(() => close(window));
  const game = await startGame(window, doc);
  click(window, doc.querySelector('[data-action="options"]'));
  await new Promise((r) => setTimeout(r, 80));
  assert.ok(doc.querySelector("#screen-options").classList.contains("active"));

  // qualité basse : le renderer doit suivre
  const choices = doc.querySelectorAll("#optionsList .opt-choice");
  assert.ok(choices.length >= 4, "les choix de qualité sont absents");
  const low = [...choices].find((b) => b.textContent === "Basse");
  assert.ok(low, "le choix « Basse » est absent");
  click(window, low);
  assert.equal(game.renderer.quality, "low", "la qualité ne change pas");

  // distance d'affichage
  const range = doc.querySelector("#optionsList .opt-range");
  assert.ok(range, "le réglage de distance est absent");
  range.value = "8";
  range.dispatchEvent(new window.Event("input", { bubbles: true }));
  assert.equal(game.renderer.renderDistance, 8, "la distance d’affichage ne change pas");

  // champ de vision
  const ranges = doc.querySelectorAll("#optionsList .opt-range");
  const fov = ranges[1];
  fov.value = "95";
  fov.dispatchEvent(new window.Event("input", { bubbles: true }));
  assert.ok(Math.abs(game.renderer.fov - 95 * Math.PI / 180) < 0.001, "le champ de vision ne change pas");
  close(window);
});

test('les panneaux d’exploration sont renseignés', async (t) => {
  const { window, doc } = await launch();
  t.after(() => close(window));
  await startGame(window, doc);
  await new Promise((r) => setTimeout(r, 500));
  const info = doc.querySelector("#exploreInfo");
  const stats = doc.querySelector("#exploreStats");
  assert.match(info.textContent, /x -?\d+/, "la position n’est pas affichée");
  assert.match(stats.textContent, /fps/, "les statistiques ne sont pas affichées");
  assert.match(info.textContent, /plaines|forêt|désert|montagnes|neige|plage|océan/i,
    "le biome n’est pas nommé");
  close(window);
});

test('la pause et l’Atelier ne perturbent pas le jeu', async (t) => {
  const { window, doc } = await launch();
  t.after(() => close(window));
  await startGame(window, doc);
  doc.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await new Promise((r) => setTimeout(r, 80));
  assert.ok(doc.querySelector("#screen-pause").classList.contains("active"));
  click(window, doc.querySelector('[data-action="resume"]'));
  await new Promise((r) => setTimeout(r, 80));
  assert.ok(!doc.querySelector("#screen-pause").classList.contains("active"));
  const atelierLink = doc.querySelector('[data-action="creator"]');
  if (atelierLink) {
    click(window, atelierLink);
    await new Promise((r) => setTimeout(r, 120));
    assert.ok(doc.querySelector("#screen-atelier").classList.contains("active"));
  }
  close(window);
});

test('une absence de WebGL affiche la cause exacte au lieu d’un message générique', async (t) => {
  const { window, doc } = await launch({ noWebGL: true });
  t.after(() => close(window));
  click(window, doc.querySelector('[data-action="singleplayer"]'));
  const fallback = await waitForFallback(doc);
  assert.ok(fallback, 'l’écran d’erreur WebGL ne s’est pas affiché');
  assert.match(doc.querySelector('#glFallbackTitle').textContent, /WebGL/);
  assert.match(doc.querySelector('#glFallbackMessage').textContent, /Aucun contexte WebGL/);
  assert.match(doc.querySelector('#glFallbackDetail').textContent, /Aucun contexte WebGL/);
  assert.ok(!doc.querySelector('#loadingOverlay').classList.contains('active'));
  close(window);
});

test('une erreur de shader affiche son journal technique', async (t) => {
  const { window, doc } = await launch({ invalidShader: true });
  t.after(() => close(window));
  click(window, doc.querySelector('[data-action="singleplayer"]'));
  const fallback = await waitForFallback(doc);
  assert.ok(fallback, "l’écran d’erreur de shader ne s’est pas affiché");
  assert.match(doc.querySelector('#glFallbackTitle').textContent, /shader/i);
  assert.match(doc.querySelector('#glFallbackMessage').textContent, /shader/i);
  assert.match(doc.querySelector('#glFallbackDetail').textContent, /Compilation du shader/);
  assert.doesNotMatch(doc.querySelector('#glFallbackMessage').textContent, /WebGL n'est pas disponible/);
  close(window);
});
