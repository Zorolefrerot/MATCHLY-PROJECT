// Build du web service : vérifie que tous les assets du jeu sont présents.
// Aucune compilation nécessaire — le jeu est servi tel quel, Three.js est
// vendored. Ce script sert de gate pour Render (buildCommand).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const required = [
  'index.html',
  'main.js',
  'style.css',
  'server.mjs',
  'vendor/three.module.js',
  'vendor/three.core.js',
];

const missing = required.filter((f) => !fs.existsSync(path.join(ROOT, f)));

if (missing.length > 0) {
  console.error(`Build terrain-3d échoué, fichiers manquants : ${missing.join(', ')}`);
  process.exit(1);
}

console.log(`Build terrain-3d OK — ${required.length} assets vérifiés.`);
