// ============================================================
//  AI Civilization 3D — point d'entrée.
//  Assemblage : monde voxel, simulation, caméras, IA hybride,
//  interface, mode Dieu, inventaire, sauvegarde.
// ============================================================
import * as THREE from './vendor/three.module.js';
import { Sim, WEATHER_NAMES } from './js/sim/sim.js';
import { WorldMesh } from './js/world/mesh.js';
import { CameraRig } from './js/camera/camera.js';
import { UI } from './js/ui/ui.js';
import { GodPanel } from './js/ui/god.js';
import { InventoryPanel } from './js/ui/inventory.js';
import { SaveStore, serializeSim, deserializeSim } from './js/save/save.js';
import { WORLD_SIZE } from './js/world/world.js';
import { B } from './js/world/blocks.js';

// ---------- diagnostics : l'écran ne reste jamais vide ----------
window.__civBooted = true;
function showFatal(message) {
  const el = document.getElementById('loading');
  if (el) el.remove();
  const err = document.getElementById('error');
  err.hidden = false;
  err.textContent = message;
  console.error(message);
}
// Capture TOUS les console.error/warn : Three.js logue les erreurs de
// shader ici. C'est la source exacte du violet (shader qui ne compile pas).
const _origError = console.error.bind(console);
const _origWarn = console.warn.bind(console);
let _diagBuffer = [];
let _diagShader = [];
console.error = (...args) => {
  const s = args.map(String).join(' ');
  _diagBuffer.push(s);
  if (/shader|Shader|Program|ERROR:|GL_INVALID|link|compile/i.test(s)) _diagShader.push(s);
  _origError(...args);
};
console.warn = (...args) => {
  const s = args.map(String).join(' ');
  _diagBuffer.push('WARN: ' + s);
  _origWarn(...args);
};
window.addEventListener('error', (e) => {
  if (e.target && (e.target.tagName === 'SCRIPT' || e.target.tagName === 'LINK')) {
    showFatal('Le jeu n’a pas pu se charger : une ressource est introuvable. Vérifiez le déploiement Render (Root Directory : civilization).');
  } else if (e.error) {
    const stack = e.error.stack ? e.error.stack : String(e.error);
    showFatal('Erreur dans le jeu : ' + (e.error.message || e.error) + '\n\n' + stack);
  }
}, true);
window.addEventListener('unhandledrejection', (e) => {
  const reason = e.reason;
  const stack = (reason && reason.stack) ? reason.stack : String(reason);
  showFatal('Erreur pendant le chargement : ' + (reason && reason.message || reason) + '\n\n' + stack);
});
setTimeout(() => {
  if (!window.__civBooted) showFatal('Le jeu ne s’est pas lancé : vérifiez WebGL et que le service est déployé à la racine.');
}, 10000);

// ---------- scène ----------
// Contexte WebGL1 forcé, avec les mêmes attributs que le service game/
// (qui fonctionne sur Android) : antialias:false, alpha:false, depth:true.
// Three.js détecte WebGL2 automatiquement, mais sur Android les shaders
// WebGL2 générés échouent (écran violet = shader invalide). WebGL1 est
// compatible avec tous les navigateurs/Android et supporte nos matériaux.
let renderer;
let glContext = null;
try {
  const canvas = document.getElementById('scene');
  const attrs = { antialias: false, alpha: false, depth: true };
  glContext = canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs);
  if (!glContext) throw new Error('no webgl1 context');
  renderer = new THREE.WebGLRenderer({ canvas, context: glContext, antialias: false });
} catch (err) {
  showFatal('WebGL indisponible : ce jeu 3D nécessite un navigateur compatible avec WebGL1.');
  throw err;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

// ---------- diagnostic WebGL : capturer les erreurs de shader ----------
renderer.debug.checkShaderErrors = true;
renderer.debug.onShaderError = (gl, program, shaderLog) => {
  const msg = 'Erreur de shader WebGL :\n' + shaderLog;
  _diagBuffer.push(msg);
  _diagShader.push(msg);
  showFatal(msg);
};
renderer.domElement.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  showFatal('Contexte WebGL perdu. Rechargez la page (Ctrl/Cmd+Shift+R).');
}, false);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.5, 2000);
camera.position.set(WORLD_SIZE / 2, 90, WORLD_SIZE / 2);

const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x5a6b3a, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2d0, 1.3);
scene.add(sun);

// lumières des villages (s'allument la nuit)
const villageLights = [];
for (let i = 0; i < 4; i++) {
  const light = new THREE.PointLight(0xffb35c, 0, 40, 2);
  scene.add(light);
  villageLights.push(light);
}

// ---------- monde + simulation ----------
const seed = Number(new URLSearchParams(location.search).get('seed')) || 20261227;
let sim = new Sim(seed, scene);
const mesh = new WorldMesh(sim.world, scene);
sim.world.onChange = () => mesh._scheduleChunk(sim.world._lastChangeChunk);

const rig = new CameraRig(camera, renderer.domElement, sim);
rig.teleport(sim.clans.values().next().value.village.x, sim.clans.values().next().value.village.z, 60);

const ui = new UI(sim);
const godPanel = new GodPanel(sim, rig);
const inventoryPanel = new InventoryPanel(sim);
sim.godPanel = godPanel;
sim.inventoryPanel = inventoryPanel;
sim.rig = rig;

// ---------- sauvegarde ----------
const saveStore = new SaveStore();
sim.doSave = async () => {
  try {
    const id = await saveStore.save(`Monde ${new Date().toLocaleString('fr-FR')}`, serializeSim(sim));
    sim.log('Monde sauvegardé.', 'save');
    return id;
  } catch (err) {
    sim.log('Sauvegarde échouée : ' + err.message, 'save');
  }
};
sim.doLoad = async () => {
  const saves = await saveStore.list();
  if (!saves.length) {
    sim.log('Aucune sauvegarde disponible.', 'save');
    return;
  }
  const choice = await askSaveChoice(saves);
  if (!choice) return;
  const record = await saveStore.load(choice);
  if (!record) return;
  // recréation propre du monde chargé
  for (const [, brain] of sim.brains) brain.character.dispose();
  scene.remove(mesh.group);
  mesh.dispose();
  deserializeSim(sim, record.data);
  sim.world.onChange = () => mesh._scheduleChunk(sim.world._lastChangeChunk);
  // reconstruction des cerveaux si nécessaire
  sim.log(`Monde chargé : « ${record.name} ».`, 'save');
  ui.refresh();
};
sim.newWorld = () => {
  if (!confirm("Commencer un nouveau monde ? La simulation actuelle sera perdue (sauvegardez d'abord si besoin).")) return;
  const newSim = new Sim(Math.floor(Math.random() * 1e9), scene);
  for (const [, brain] of sim.brains) brain.character.dispose();
  scene.remove(mesh.group);
  mesh.dispose();
  sim = newSim;
  const newMesh = new WorldMesh(sim.world, scene);
  sim.world.onChange = () => newMesh._scheduleChunk(sim.world._lastChangeChunk);
  // rebind des panneaux
  ui.sim = sim;
  godPanel.sim = sim;
  inventoryPanel.sim = sim;
  sim.godPanel = godPanel;
  sim.inventoryPanel = inventoryPanel;
  sim.rig = rig;
  sim.doSave = saveStore && sim.doSave;
  rig.sim = sim;
  meshRef = newMesh;
  const v = sim.clans.values().next().value.village;
  rig.teleport(v.x, v.z, 60);
  ui.refresh();
};
let meshRef = mesh;

// autosave
setInterval(() => {
  if (sim.timeScale > 0) sim.doSave?.();
}, 60_000);

// ---------- sélection par clic ----------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
renderer.domElement.addEventListener('pointerup', (e) => {
  if (e.button !== 0 || rig._drag) return;
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  // personnages
  const charMeshes = [];
  for (const [, ch] of sim.characters) if (ch.group.visible) charMeshes.push(ch.group);
  const hits = raycaster.intersectObjects(charMeshes, true);
  if (hits.length) {
    let obj = hits[0].object;
    while (obj && !charMeshes.includes(obj)) obj = obj.parent;
    for (const [id, ch] of sim.characters) {
      if (ch.group === obj) {
        const brain = sim.brains.get(id);
        rig.follow(brain);
        ui.showCharacter(id);
        return;
      }
    }
  }
});

// ---------- météo visuelle ----------
const WEATHER_VISUAL = {
  sunny: { sky: 0x9ed4f0, fog: 0x9ed4f0, fogNear: 300, fogFar: 900, sun: 1.4 },
  cloudy: { sky: 0xb9c6d2, fog: 0xb9c6d2, fogNear: 260, fogFar: 800, sun: 0.8 },
  rain: { sky: 0x7d8a98, fog: 0x7d8a98, fogNear: 160, fogFar: 600, sun: 0.5 },
  storm: { sky: 0x5a6572, fog: 0x5a6572, fogNear: 120, fogFar: 450, sun: 0.3 },
  thunder: { sky: 0x4a5260, fog: 0x4a5260, fogNear: 120, fogNear2: 120, fogFar: 450, sun: 0.2 },
  fog: { sky: 0xcfd6dc, fog: 0xcfd6dc, fogNear: 60, fogFar: 220, sun: 0.5 },
  snow: { sky: 0xdfe7ef, fog: 0xdfe7ef, fogNear: 200, fogFar: 700, sun: 0.7 },
  heat: { sky: 0xf0d9a8, fog: 0xf0d9a8, fogNear: 280, fogFar: 850, sun: 1.6 },
  normal: { sky: 0x9ed4f0, fog: 0x9ed4f0, fogNear: 300, fogFar: 900, sun: 1.3 },
};
let lightningFlash = 0;
function updateEnvironment() {
  const w = sim.weather;
  const v = WEATHER_VISUAL[w] ?? WEATHER_VISUAL.sunny;
  scene.background = new THREE.Color(v.sky);
  scene.fog = new THREE.Fog(v.fog, v.fogNear, v.fogFar);
  sun.intensity = v.sun;

  // position du soleil selon le cycle
  const t = sim.dayTime;
  const ang = t * Math.PI * 2 - Math.PI / 2;
  sun.position.set(Math.cos(ang) * 200, Math.max(20, Math.sin(ang) * 250), 120);
  const dayFactor = Math.max(0, Math.sin(ang));
  hemi.intensity = 0.35 + dayFactor * 0.7;

  // éclairs pendant les orages
  if (w === 'thunder' || w === 'storm') {
    lightningFlash = Math.max(0, lightningFlash - 0.05);
    if (Math.random() < 0.01) lightningFlash = 1;
    if (lightningFlash > 0) {
      sun.intensity += lightningFlash * 1.2;
      hemi.intensity += lightningFlash * 0.8;
    }
  }

  // lumières des villages la nuit
  const night = sim.isNight;
  let idx = 0;
  for (const state of sim.clans.values()) {
    const light = villageLights[idx++];
    light.position.set(state.village.x, 8, state.village.z);
    light.intensity = night ? 1.2 : 0.1;
  }
}

// ---------- boucle principale ----------
const clock = new THREE.Clock();
let uiTimer = 0;
let firstRender = false;
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);

  try {
    sim.tick(dt);
    meshRef.update(camera.position);
    rig.update(dt);
    updateEnvironment();

    uiTimer += dt;
    if (uiTimer > 0.5) {
      uiTimer = 0;
      ui.refresh();
      if (inventoryPanel.open) inventoryPanel._render();
    }

    renderer.render(scene, camera);

    // Diagnostic WebGL : si le rendu échoue (shader invalide), gl.getError()
    // retourne un code non nul. On affiche le message explicitement.
    const gl = renderer.getContext();
    let glErr = gl.getError();
    // Surface aussi les erreurs console capturées (Three.js logue les
    // erreurs de shader ici — c'est la source exacte du violet).
    const diagAll = _diagBuffer.length ? '\n\n--- diagnostic console ---\n' + _diagBuffer.join('\n') : '';
    const diagShader = _diagShader.length ? '\n\n--- diagnostic shader ---\n' + _diagShader.join('\n') : '';
    if (glErr !== 0) {
      const msg = 'Erreur WebGL détectée après rendu (code ' + glErr + ').\n' +
        '0x' + glErr.toString(16) + diagAll;
      showFatal(msg);
      throw new Error('WebGL error ' + glErr);
    }
    // Si une vraie erreur de shader a été logguée, affiche-la en détail.
    if (_diagShader.length) {
      showFatal('Erreur de rendu WebGL détectée (shader invalide).' + diagShader + diagAll);
      throw new Error('shader error logged');
    }
    if (diagAll) {
      // Autres messages console (warn, infos) : on ne bloque pas le rendu.
      _origError(diagAll);
    }
  } catch (err) {
    // Capture exacte de la stack pour identifier le site qui jette.
    const stack = (err && err.stack) ? err.stack : String(err);
    const diagAll = _diagBuffer.length ? '\n\n--- diagnostic console ---\n' + _diagBuffer.join('\n') : '';
    const diagShader = _diagShader.length ? '\n\n--- diagnostic shader ---\n' + _diagShader.join('\n') : '';
    showFatal('Erreur dans la boucle de rendu : ' + (err.message || err) + '\n\n' + stack + diagShader + diagAll);
    throw err;
  }

  if (!firstRender) {
    firstRender = true;
    const loading = document.getElementById('loading');
    if (loading) loading.classList.remove('show');
  }
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- commandes ----------
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'f') {
    const mode = rig.cycleMode();
    sim.log(`Caméra : ${MODE_LABEL[mode]}.`, 'ui');
  }
  if (k === 'g') godPanel.toggle();
  if (k === 'i') inventoryPanel.toggle();
  if (k === 'h') document.getElementById('help').classList.toggle('show');
});
const MODE_LABEL = {
  orbit: 'vue aérienne (orbite)',
  free: 'vue libre (vol)',
  fps: 'vue à la première personne',
  follow: 'vue troisième personne (suivi)',
  underground: 'vue souterraine',
};

// aide
document.getElementById('help').classList.add('show');
setTimeout(() => document.getElementById('help').classList.remove('show'), 12000);

// fenêtre de choix des sauvegardes (simple prompt liste)
async function askSaveChoice(saves) {
  const names = saves.map((s, i) => `${i + 1}. ${s.name} (${new Date(s.at).toLocaleString('fr-FR')})`).join('\n');
  const ans = prompt('Sauvegardes disponibles :\n' + names + '\nNuméro :');
  const n = Number(ans);
  return saves[n - 1]?.id ?? null;
}

console.log('AI Civilization 3D démarré —', sim.people.length, 'personnages,', sim.clans.size, 'civilisations.');
