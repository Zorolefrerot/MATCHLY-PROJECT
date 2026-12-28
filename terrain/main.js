// ============================================================
//  Terrain 3D — sable & herbe
//  Un sol plat généré procéduralement, rien d'autre :
//  pas d'objets, pas d'arbres, pas de rochers.
//  On avance avec WASD / flèches, on regarde en glissant.
// ============================================================
import * as THREE from './vendor/three.module.js';

// Marqueur de démarrage : l'indicateur de chargement l'utilise pour
// détecter si le jeu s'est bien lancé (voir index.html).
window.__terrainBooted = true;

const PLAN_SIZE = 1000; // taille du terrain (unités)
const TILE_REPEAT = 25; // répétitions de la texture sur le terrain
const EYE_HEIGHT = 1.6; // hauteur des « yeux » au-dessus du sol

// Affiche un message explicite à l'écran (au lieu d'un écran vide)
function showError(message) {
  const loading = document.getElementById('loading');
  if (loading) loading.remove();
  const errorEl = document.getElementById('error');
  errorEl.hidden = false;
  errorEl.textContent = message;
  console.error(message);
}

// ---------- 1. Texture procédurale : sable + herbe ----------
// On construit une texture en canvas : un bruit multi-octaves
// déclenche des zones de sable, le reste est de l'herbe.
function makeTerrainTexture() {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  // Noise de valeurs (value noise) maillée, interpolable et parfaitement
  // tileable : la grille est de N×N cellules, donc le motif se répète
  // exactement sur les bords de la texture (répétition possible à l'infini).
  const seed = 1337;
  const hash = (x, y) => {
    let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
    h = (h ^ (h >>> 13)) * 1274126177;
    h = (h ^ (h >>> 16)) >>> 0;
    return h / 4294967295;
  };
  const smooth = (t) => t * t * (3 - 2 * t);

  // Bruit tileable de fréquence N (N cellules sur la texture)
  const noiseAt = (x, y, N) => {
    const cell = size / N;
    const gx = x / cell;
    const gy = y / cell;
    const xi = Math.floor(gx) % N;
    const yi = Math.floor(gy) % N;
    const fx = smooth(gx - Math.floor(gx));
    const fy = smooth(gy - Math.floor(gy));
    const v00 = hash(xi, yi), v10 = hash((xi + 1) % N, yi);
    const v01 = hash(xi, (yi + 1) % N), v11 = hash((xi + 1) % N, (yi + 1) % N);
    const top = v00 + (v10 - v00) * fx;
    const bottom = v01 + (v11 - v01) * fx;
    return top + (bottom - top) * fy;
  };

  // Couleurs de base
  const sand = [228, 208, 152];
  const grass = [86, 138, 62];

  // Octaves : gros grain → détails, toutes tileables (N puissances de 2)
  const octaves = [
    { n: 8, w: 0.6 },
    { n: 32, w: 0.28 },
    { n: 128, w: 0.12 },
  ];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let n = 0;
      for (const oct of octaves) n += noiseAt(x, y, oct.n) * oct.w;

      // Mélange sable / herbe : transition douce (smoothstep)
      // créant des plaques de sable organiques dans la prairie.
      const u = Math.min(1, Math.max(0, (n - 0.45) / (0.575 - 0.45)));
      const t = u * u * (3 - 2 * u);

      // Grain local (poussière de sable / brins d'herbe)
      const grain = noiseAt(x, y, 1024) * 0.16 - 0.08;

      let r = sand[0] + (grass[0] - sand[0]) * t;
      let g = sand[1] + (grass[1] - sand[1]) * t;
      let b = sand[2] + (grass[2] - sand[2]) * t;

      r += grain * 255 * (0.6 + t);
      g += grain * 255 * (0.6 + t);
      b += grain * 255 * (0.6 + t);

      const i = (y * size + x) * 4;
      data[i] = Math.min(255, Math.max(0, r));
      data[i + 1] = Math.min(255, Math.max(0, g));
      data[i + 2] = Math.min(255, Math.max(0, b));
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

// ---------- 2. Scène de base ----------
// Contexte WebGL1 forcé, avec les mêmes attributs que game/ et Civilization :
// antialias:false, alpha:false, depth:true. Three.js détecte WebGL2 par
// défaut, mais sur Android les shaders WebGL2 générés échouent (écran
// violet = shader invalide). WebGL1 est compatible avec tous les
// navigateurs/Android et supporte MeshStandardMaterial.
let renderer;
let glContext = null;
try {
  const canvas = document.getElementById('scene');
  const attrs = { antialias: false, alpha: false, depth: true };
  glContext = canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs);
  if (!glContext) throw new Error('no webgl1 context');
  renderer = new THREE.WebGLRenderer({ canvas, context: glContext, antialias: false });
} catch (err) {
  showError('WebGL indisponible : ce terrain 3D nécessite un navigateur compatible avec WebGL1.');
  throw err;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa8cde8); // ciel clair
scene.fog = new THREE.Fog(0xa8cde8, 220, 700); // loin, le terrain s'efface

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 2000);
camera.rotation.order = 'YXZ';

// Lumières : une lumière douce du ciel + une lumière solaire
scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x6b7a40, 1.1));
const sun = new THREE.DirectionalLight(0xfff4d8, 1.4);
sun.position.set(300, 500, 150);
scene.add(sun);

// ---------- 3. Le terrain (sol plat : sable + herbe) ----------
const terrainTexture = makeTerrainTexture();
terrainTexture.repeat.set(TILE_REPEAT, TILE_REPEAT);

const terrain = new THREE.Mesh(
  new THREE.PlaneGeometry(PLAN_SIZE, PLAN_SIZE),
  new THREE.MeshStandardMaterial({ map: terrainTexture, roughness: 1 })
);
terrain.rotation.x = -Math.PI / 2;
scene.add(terrain);

// ---------- 4. Joueur : position + regard ----------
const player = {
  pos: new THREE.Vector3(0, EYE_HEIGHT, 0),
  vel: new THREE.Vector3(),
  yaw: 0,
  pitch: -0.25, // regard légèrement vers le bas : le terrain remplit l'écran
};

const keys = new Set();
window.addEventListener('keydown', (e) => {
  keys.add(e.key.toLowerCase());
  if (e.key.toLowerCase() === 'h') toggleHint();
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

// Regard par glisser (clic ou tactile)
let dragging = false;
let lastX = 0;
let lastY = 0;
const canvas = renderer.domElement;
canvas.addEventListener('pointerdown', (e) => {
  dragging = true;
  lastX = e.clientX;
  lastY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  player.yaw -= dx * 0.004;
  player.pitch = Math.min(1.3, Math.max(-0.8, player.pitch + dy * 0.004));
});
canvas.addEventListener('pointerup', () => (dragging = false));
canvas.addEventListener('pointercancel', () => (dragging = false));

// ---------- 5. Boucle de jeu ----------
const clock = new THREE.Clock();
const tmpForward = new THREE.Vector3();
const tmpRight = new THREE.Vector3();
let firstRender = false;

function update(dt) {
  // Direction devant / à droite selon le yaw
  tmpForward.set(Math.sin(player.yaw), 0, Math.cos(player.yaw)).normalize();
  tmpRight.set(Math.cos(player.yaw), 0, -Math.sin(player.yaw)).normalize();

  let inputZ = 0; // avant (+) / arrière (-)
  let inputX = 0; // droite (+) / gauche (-)
  if (keys.has('w') || keys.has('arrowup')) inputZ += 1;
  if (keys.has('s') || keys.has('arrowdown')) inputZ -= 1;
  if (keys.has('d') || keys.has('arrowright')) inputX += 1;
  if (keys.has('a') || keys.has('arrowleft')) inputX -= 1;

  if (inputX !== 0 || inputZ !== 0) {
    const dir = new THREE.Vector3()
      .addScaledVector(tmpForward, inputZ)
      .addScaledVector(tmpRight, inputX)
      .normalize();
    // Vitesse directe : direction × vitesse (déplacement nette et fluide)
    const speed = keys.has('shift') ? 15 : 7.5;
    player.vel.x = dir.x * speed;
    player.vel.z = dir.z * speed;
  } else {
    // On s'arrête quand on lâche les touches
    player.vel.x = 0;
    player.vel.z = 0;
  }

  player.pos.x += player.vel.x * dt;
  player.pos.z += player.vel.z * dt;

  // Terrain infini par répétition : on revient de l'autre côté
  player.pos.x = ((player.pos.x % PLAN_SIZE) + PLAN_SIZE) % PLAN_SIZE - PLAN_SIZE / 2;
  player.pos.z = ((player.pos.z % PLAN_SIZE) + PLAN_SIZE) % PLAN_SIZE - PLAN_SIZE / 2;

  // Caméra collée au joueur
  camera.position.copy(player.pos);
  camera.rotation.y = player.yaw;
  camera.rotation.x = player.pitch;
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  update(dt);
  renderer.render(scene, camera);
  // Premier rendu OK : on retire l'écran de chargement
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

// ---------- 6. Aide à l'écran ----------
const hint = document.getElementById('hint');
function toggleHint() {
  hint.classList.toggle('show');
}
hint.classList.add('show');
setTimeout(() => hint.classList.remove('show'), 8000);
