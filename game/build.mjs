/* ============================================================
   MATCHLY — Assemblage des fichiers statiques pour l'hébergement
   ------------------------------------------------------------
   Copie l'interface dans game/public/ afin que le dossier
   publié ne contienne QUE ce qui est nécessaire au jeu.
   Utilisé par Render (build command) et par le prévisualiseur.

   Usage :  node build.mjs
   ============================================================ */
import { cp, mkdir, rm, writeFile, readdir, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const OUT = join(ROOT, 'public');

/* fichiers indispensables au fonctionnement du jeu */
const REQUIRED = [
  'index.html',
  'style.css',
  'fonts.css',
  'blocks.js',
  'game.js',
  'favicon.svg',
  'FONTS-LICENSE.txt',
];

/* en-têtes HTTP servis par l'hébergeur statique */
const HEADERS = `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: geolocation=(), microphone=(), camera=()

/*.js
  Cache-Control: public, max-age=3600

/*.css
  Cache-Control: public, max-age=3600

/favicon.svg
  Cache-Control: public, max-age=86400
`;

async function main() {
  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });

  const copied = [];
  for (const file of REQUIRED) {
    const src = join(ROOT, file);
    try {
      await stat(src);
    } catch {
      console.error(`[MATCHLY] Fichier manquant : ${file}`);
      process.exitCode = 1;
      continue;
    }
    await cp(src, join(OUT, file));
    copied.push(file);
  }

  await writeFile(join(OUT, '_headers'), HEADERS, 'utf8');
  copied.push('_headers');

  const entries = await readdir(OUT);
  console.log(`[MATCHLY] ${entries.length} fichiers prêts dans game/public/ :`);
  for (const f of copied.sort()) console.log(`  · ${f}`);
  console.log('[MATCHLY] Publication : dossier « game/public » (ou « public » avec rootDir = game)');
}

main().catch((error) => {
  console.error('[MATCHLY] Échec du build :', error);
  process.exit(1);
});
