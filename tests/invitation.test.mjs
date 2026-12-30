/**
 * Tests de l'expérience d'invitation (sans dépendance : node:test uniquement).
 *
 *   node --test tests/invitation.test.mjs
 *
 * Ils vérifient la structure HTML, les réglages de config, les scripts et les
 * feuilles de style. Les vérifications purement visuelles (animations, canvas)
 * se font dans un navigateur : voir invitation/README.md.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..', 'invitation');
const read = (file) => readFileSync(resolve(root, file), 'utf8');

const html = read('index.html');
const css = read('css/styles.css');
const config = read('config.js');
const app = read('js/app.js');
const runaway = read('js/runaway.js');
const music = read('js/music.js');
const effects = read('js/effects.js');

/* ----------------------------- Contenu de la lettre ----------------------------- */
test("la lettre contient le message d'origine, mot pour mot", () => {
  const expected = [
    "Coucou toi",
    "J'espère que tu passes une belle journée.",
    "J'avais envie de te proposer quelque chose d'un peu spécial.",
    "créer un beau souvenir ensemble",
    "Alors, j'ai une petite question à te poser…",
    "Est-ce que tu accepterais de m'accompagner pour un rendez-vous&nbsp;?",
    "J'attends ta réponse avec impatience…",
  ];
  for (const phrase of expected) {
    const normalized = phrase.replace("'", "&#39;").replace("'", "&#39;");
    assert.ok(
      html.includes(phrase) || html.includes(normalized) || html.replace(/\s+/g, ' ').includes(phrase),
      `phrase manquante : ${phrase}`
    );
  }
});

test("les deux boutons de réponse existent", () => {
  assert.match(html, /id="yes-btn"/);
  assert.match(html, /id="no-btn"/);
  assert.match(html, /OUI/);
  assert.match(html, /NON/);
});

test("l'écran de célébration reprend le message et la carte du rendez-vous", () => {
  for (const phrase of [
    "YEEEES",
    "Tu viens de rendre cette journée encore plus spéciale",
    "J'ai vraiment hâte de partager ce moment avec toi",
    "Prépare-toi à passer un joli moment",
  ]) {
    assert.ok(html.includes(phrase), `phrase manquante : ${phrase}`);
  }
  assert.match(html, /id="date-value"/);
  assert.match(html, /id="place-value"/);
  assert.match(html, /id="time-value"/);
  assert.match(html, /11 janvier/);
  assert.match(html, /Premier Mall/);
  assert.match(html, /13h00/);
});

test("l'écran d'accueil invite à cliquer sur l'enveloppe", () => {
  assert.match(html, /Tu as reçu une petite surprise/);
  assert.match(html, /Clique sur l'enveloppe pour découvrir ton message/);
  assert.match(html, /Une lettre pour toi/);
  assert.match(html, /id="seal"/);
});

/* ----------------------------- Musique ----------------------------- */
test("le lecteur audio propose lecture, pause, muet et volume", () => {
  assert.match(html, /id="music-audio"/);
  assert.match(html, /id="music-toggle"/);
  assert.match(html, /id="music-mute"/);
  assert.match(html, /id="music-volume"[^>]*type="range"/);
  assert.match(music, /autoStart/);
  assert.match(music, /prefers/ === undefined ? /x/ : /duck/);
});

test("le fichier audio et les polices sont bien présents", () => {
  const heavy = [
    'assets/audio/love-theme.mp3',
    'assets/fonts/cormorant-garamond-var.woff2',
    'assets/fonts/manrope-var.woff2',
    'assets/fonts/great-vibes.woff2',
    'assets/og-preview.jpg',
  ];
  for (const asset of [...heavy, 'assets/emoji/2764.svg']) {
    const path = resolve(root, asset);
    assert.ok(existsSync(path), `asset manquant : ${asset}`);
    assert.ok(statSync(path).size > 200, `asset trop léger : ${asset}`);
  }
});

/* ----------------------------- Bouton NON ----------------------------- */
test("le bouton NON gère pointer, touch et clavier", () => {
  assert.match(runaway, /pointermove/);
  assert.match(runaway, /pointerdown/);
  assert.match(runaway, /touchstart/);
  assert.match(runaway, /touchmove/);
  assert.match(runaway, /keydown/);
  assert.match(runaway, /chooseTarget/);
});

test("le bouton NON ne recouvre jamais le OUI et reste dans l'écran", () => {
  assert.match(runaway, /isFree/);
  assert.match(runaway, /overlapsYes|x1 - S\.w|S\.box/);
  assert.match(runaway, /clamp\(/);
  assert.match(runaway, /visualViewport/);
});

/* ----------------------------- Animations / responsive ----------------------------- */
test("l'enveloppe s'ouvre en 3D avec un sceau animé", () => {
  assert.match(css, /\.envelope__flap\s*{[^}]*rotateX/s);
  assert.match(css, /\.seal__wax/);
  assert.match(css, /is-opening/);
  assert.match(css, /translateX|translate3d/);
  assert.match(app, /is-opening/);
});

test("le responsive couvre téléphone, tablette et paysage", () => {
  assert.match(css, /@media \(max-width: 560px\)/);
  assert.match(css, /@media \(max-width: 380px\)/);
  assert.match(css, /orientation: landscape/);
  assert.match(css, /safe-area-inset/);
  assert.match(css, /100svh|svh/);
});

test("le mouvement réduit est respecté", () => {
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(effects, /prefers-reduced-motion/);
  assert.match(app, /prefers-reduced-motion/);
});

/* ----------------------------- Config ----------------------------- */
test("la configuration est facilement modifiable", () => {
  for (const key of ['to:', 'date:', 'place:', 'placeQuery:', 'time:', 'music:', 'noMessages:', 'allowReplay:']) {
    assert.ok(config.includes(key), `réglage manquant : ${key}`);
  }
  assert.match(config, /day: 11/);
  assert.match(config, /month: 1/);
  assert.match(config, /Premier Mall/);
  assert.match(config, /13h00/);
});

test("la date s'adapte au calendrier et l'agenda est exportable", () => {
  assert.match(app, /resolveDate/);
  assert.match(app, /BEGIN:VCALENDAR/);
  assert.match(app, /DTSTART/);
  assert.match(app, /google\.com\/maps/);
});

/* ----------------------------- Structure ----------------------------- */
test("les trois scènes et les scripts sont ordonnés correctement", () => {
  const order = ['config.js', 'js/effects.js', 'js/music.js', 'js/runaway.js', 'js/app.js'].map((src) =>
    html.indexOf(`src="${src}"`)
  );
  assert.ok(order.every((index) => index > 0), 'un script est absent du HTML');
  for (let i = 1; i < order.length; i++) {
    assert.ok(order[i] > order[i - 1], 'les scripts doivent être chargés dans l\'ordre');
  }
  assert.match(html, /id="scene-intro"/);
  assert.match(html, /id="scene-letter"/);
  assert.match(html, /id="scene-celebrate"/);
});

test("aucune ressource externe n'est chargée à l'exécution", () => {
  assert.ok(!/https?:\/\/(?!www\.google\.com\/maps)[^"' ]+\.(css|js|woff2?|mp3)/.test(html), 'ressource distante détectée');
  assert.ok(!html.includes('fonts.googleapis.com'), 'les polices doivent être locales');
  assert.ok(!html.includes('cdn.jsdelivr.net'), 'aucun CDN ne doit être requis');
});

/* ----------------------------- Taquinerie ----------------------------- */
test("la lettre garde une touche de taquinerie, bien présentée", () => {
  // Une confidence mise en avant dans son propre bloc
  assert.match(html, /class="[^"]*letter__aside[^"]*"/, 'bloc « confidence » manquant');
  assert.match(html, /letter__aside-tag/, 'étiquette du bloc confidence manquante');
  assert.match(html, /aucun talent caché/, 'la confidence taquine doit rester dans le message');

  // Une taquinerie explicite sur le bouton NON, juste avant la question
  assert.match(html, /class="[^"]*letter__tease[^"]*"/, 'taquinerie sur le bouton NON manquante');
  assert.match(html, /a déjà commencé à reculer/i, 'formule de taquinerie absente');

  // Le clin d'œil final sur la célébration
  assert.match(html, /celebrate__lede--tease/, 'clin d’œil de célébration manquant');
  assert.match(html, /a abandonné bien avant toi/, 'formule finale absente');

  // Un filet décoratif sépare la confidence de la question
  assert.match(html, /letter__rule/, 'filet de séparation manquant');
  assert.match(css, /\.letter__rule\s*\{/, 'style du filet manquant');

  // Les deux blocs sont stylés et la version compacte existe
  assert.match(css, /\.letter__aside\s*\{/);
  assert.match(css, /\.letter__aside-tag\s*\{/);
  assert.match(css, /\.letter__tease\s*\{/);
  assert.match(css, /\.celebrate__lede--tease\s*\{/);
});

test("chaque bloc de lettre apparaît dans un ordre de délais croissant", () => {
  const delays = [...html.matchAll(/--d:\s*([0-9.]+)s/g)].map((m) => Number(m[1]));
  assert.ok(delays.length >= 8, 'les lignes de la lettre doivent être séquencées');
  for (let i = 1; i < delays.length; i++) {
    assert.ok(delays[i] > delays[i - 1], `délai ${delays[i]}s doit suivre ${delays[i - 1]}s`);
  }
});
