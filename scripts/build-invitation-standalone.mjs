#!/usr/bin/env node
/* ============================================================================
   CONSTRUIT UNE VERSION AUTONOME (UN SEUL FICHIER) DE L'INVITATION
   ----------------------------------------------------------------------------
   Tout est inliné : CSS, polices (woff2 en base64), emojis SVG, bruitage PNG,
   scripts et piste audio (base64). Résultat : dist/invitation-standalone.html
   → fonctionne même ouvert en local (file://), envoyé par WhatsApp, publié sur
   n'importe quel hébergeur, sans problème de type MIME ni de CORS.

   Usage : node scripts/build-invitation-standalone.mjs
   ========================================================================== */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';

const root = resolve(process.cwd());
const src = resolve(root, 'invitation');
const outDir = resolve(root, 'dist');
let outFile = resolve(outDir, 'invitation-standalone.html');

const MIME = {
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.css': 'text/css',
  '.js': 'text/javascript',
};

const toDataUri = (file, mime) =>
  `data:${mime};base64,${Buffer.from(file).toString('base64')}`;

const readBinary = async (rel) => {
  const abs = resolve(src, rel);
  if (!existsSync(abs)) throw new Error(`Asset introuvable : ${rel}`);
  return readFile(abs);
};

/* ------------------------------------------------------------------ POLICES */
const FONTS = [
  'assets/fonts/cormorant-garamond-var.woff2',
  'assets/fonts/manrope-var.woff2',
  'assets/fonts/great-vibes.woff2',
];
const fontUris = new Map();
for (const rel of FONTS) fontUris.set(rel.replace('assets/', '../assets/'), toDataUri(await readBinary(rel), MIME['.woff2']));

/* ---------------------------------------------------------------------- CSS */
let css = await readFile(resolve(src, 'css/styles.css'), 'utf8');
for (const [rel, uri] of fontUris) css = css.split(`url("${rel}")`).join(`url("${uri}")`);
css = css.split('url("../assets/noise.png")').join(`url("${toDataUri(await readBinary('assets/noise.png'), MIME['.png'])}")`);
if (/url\(\s*["']?\.\.?\/assets\//.test(css)) {
  throw new Error('Une référence CSS vers assets/ n’a pas été inlinée.');
}

/* -------------------------------------------------------------------- EMOJIS */
/* Tous les SVG d'emoji du dossier sont inlinés dans une Map JS, puis les
   références `assets/emoji/xxxx.svg` (HTML + JS) sont remplacées à l'exécution. */
const { readdir } = await import('node:fs/promises');
const emojiFiles = (await readdir(resolve(src, 'assets/emoji'))).filter((f) => f.endsWith('.svg'));
const emojiMap = {};
for (const f of emojiFiles) {
  const raw = (await readFile(resolve(src, 'assets', 'emoji', f), 'utf8')).trim();
  emojiMap[f.replace(/\.svg$/, '')] = `data:image/svg+xml;base64,${Buffer.from(raw).toString('base64')}`;
}

/* ------------------------------------------------------------------ SCRIPTS */
const SCRIPT_FILES = ['config.js', 'js/effects.js', 'js/music.js', 'js/runaway.js', 'js/app.js'];
/* Les chemins d'emojis sont réécrits DANS le code, pas seulement dans le DOM :
   ainsi aucune requête réseau n'est émise (piège : innerHTML démarre les fetch
   avant que le MutationObserver ne puisse corriger l'attribut). */
const EMOJI_LITERAL = /assets\/emoji\/([0-9a-z]+)\.svg/g;
const EMOJI_TEMPLATE = /assets\/emoji\/\$\{([^}]+)\}\.svg/g;
let scripts = '';
for (const rel of SCRIPT_FILES) {
  let code = await readFile(resolve(src, rel), 'utf8');
  /* les templates d'abord : sinon la regex littérale avalerait `${code}` */
  code = code.replace(EMOJI_TEMPLATE, (m, expr) => '${__INV_EMOJI__(' + expr + ')}');
  code = code.replace(EMOJI_LITERAL, (m, c) => emojiMap[c] || m);
  code = code.replace(/<\/script/gi, '<\\/script');
  scripts += `\n/* ===== ${rel} ===== */\n${code}\n`;
}

/* --------------------------------------------------------------------- AUDIO */
/* Par défaut l'audio est inliné (fichier 100 % autonome). `--no-audio` produit
   une variante légère (~350 Ko) qui pointe vers l'asset relatif : pratique pour
   un CDN qui limite le poids des pages HTML. */
const withAudio = !process.argv.includes('--no-audio');
const outName = withAudio ? 'invitation-standalone.html' : 'invitation-light.html';
const audioBuffer = withAudio && existsSync(resolve(src, 'assets/audio/love-theme.mp3'))
  ? await readBinary('assets/audio/love-theme.mp3')
  : null;
const audioUri = audioBuffer ? toDataUri(audioBuffer, MIME['.mp3']) : null;

/* ---------------------------------------------------------------------- HTML */
let html = await readFile(resolve(src, 'index.html'), 'utf8');

/* 1. Styles : remplace la feuille externe */
html = html.replace(
  /<link rel="stylesheet" href="css\/styles\.css"\s*\/?>/,
  () => `<style>\n${css}\n</style>`
);

/* 2. Préchargements de polices devenus inutiles (ils pointent vers des fichiers absents) */
html = html.replace(/[ \t]*<link\s+rel="preload"[^>]*as="font"[^>]*\/?>\n?/g, '');

/* 3. Scripts : remplace les 5 balises par un seul bloc inline */
html = html.replace(
  /[ \t]*<script src="config\.js"[^>]*><\/script>\n?[\s\S]*?<script src="js\/app\.js"[^>]*><\/script>/,
  () => `<script>\n${scripts}\n</script>`
);

/* 4. Emojis & audio : le shim ci-dessous réécrit les chemins à l'exécution */
const shim = `
<script>
(function () {
  var MAP = ${JSON.stringify(emojiMap)};
  var AUDIO = ${JSON.stringify(audioUri)};
  window.__INVITATION_STANDALONE__ = { emoji: MAP, audio: AUDIO };
  window.__INV_EMOJI__ = function (code) {
    return MAP[String(code)] || ('assets/emoji/' + code + '.svg');
  };
  var PREFIX = 'assets/emoji/';
  function fix(value) {
    if (typeof value !== 'string') return value;
    if (value.indexOf(PREFIX) === 0) return MAP[value.slice(PREFIX.length, -4)] || value;
    if (value.indexOf('assets/audio/') === 0) return AUDIO || value;
    return value;
  }
  var desc = Object.getOwnPropertyDescriptor(Element.prototype, 'src');
  if (desc && desc.set) {
    Object.defineProperty(Element.prototype, 'src', {
      configurable: true,
      enumerable: desc.enumerable,
      get: desc.get,
      set: function (v) { desc.set.call(this, fix(v)); }
    });
  }
  var setAttr = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name, value) {
    if (name === 'src' || name === 'href' || name === 'content') value = fix(value);
    return setAttr.call(this, name, value);
  };

  /* Le HTML injecté via innerHTML n'est pas intercepté par les setters :
     un MutationObserver rattrape les <img> ajoutés dynamiquement. */
  var ATTRS = { src: 'src', href: 'href', content: 'content' };
  function sweep(node) {
    if (!node || node.nodeType !== 1) return;
    Object.keys(ATTRS).forEach(function (a) {
      var v = node.getAttribute && node.getAttribute(a);
      var f = fix(v);
      if (f !== v) setAttr.call(node, a, f);
    });
    if (node.querySelectorAll) {
      var kids = node.querySelectorAll('img[src],link[href],meta[content]');
      for (var i = 0; i < kids.length; i++) sweep(kids[i]);
    }
  }
  var observer = new MutationObserver(function (records) {
    for (var i = 0; i < records.length; i++) {
      var added = records[i].addedNodes;
      for (var j = 0; j < added.length; j++) sweep(added[j]);
    }
  });
  function startObserver() {
    sweep(document.documentElement);
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObserver);
  } else {
    startObserver();
  }
})();
</script>
`;

/* Le shim doit précéder tout script qui manipule des emojis. */
const anchor = '<script>\n\n/* ===== config.js';
if (!html.includes(anchor)) throw new Error('Ancre du script principale introuvable : shim non inséré.');
html = html.replace(anchor, `${shim}${anchor}`);

/* 5. Emojis déjà présents dans le HTML statique */
html = html.replace(/src="assets\/emoji\/([a-z0-9]+)\.svg"/g, (m, code) =>
  emojiMap[code] ? `src="${emojiMap[code]}"` : m
);
html = html.replace(/content="assets\/og-preview\.jpg"/g, () => {
  return 'content=""'; /* aperçu social : non pertinent en fichier autonome */
});

/* 6. Piste audio configurée par défaut */
if (audioUri) html = html.replace('"assets/audio/love-theme.mp3"', JSON.stringify(audioUri));

/* ---------------------------------------------------------------- VALIDATION */
const leftovers = [...html.matchAll(/["'(](\.\.?\/)?(css\/|js\/|assets\/)[^"')\s]+["')]/g)]
  .map((m) => m[0])
  .filter((s) => !s.startsWith('data:'));
if (leftovers.length) {
  console.warn('⚠️  Références externes restantes :', [...new Set(leftovers)].slice(0, 10));
}

outFile = resolve(outDir, outName);
await mkdir(outDir, { recursive: true });
await writeFile(outFile, html, 'utf8');

const sizeMb = (Buffer.byteLength(html) / 1024 / 1024).toFixed(2);
console.log(`✅ ${outName} (${sizeMb} Mo, ${emojiFiles.length} emojis inlinés, audio ${audioUri ? 'inclus' : 'externe (assets/audio/)'})`);
