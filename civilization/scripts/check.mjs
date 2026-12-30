// Build du web service : vérifie que tous les assets du jeu sont présents
// et écrit build-info.json (servi via /api/info).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const required = [
  'public/index.html',
  'server.mjs',
  'public/main.js',
  'public/css/styles.css',
  'public/vendor/three.module.js',
  'public/vendor/three.core.js',
  'public/assets/characters/gemini-clan.png',
  'public/assets/characters/gpt-clan.png',
  'public/assets/characters/grok-clan.png',
  'public/assets/characters/claude-clan.png',
];

const missing = required.filter((f) => !fs.existsSync(path.join(ROOT, f)));
if (missing.length > 0) {
  console.error(`Build échoué, fichiers manquants : ${missing.join(', ')}`);
  process.exit(1);
}

const { execSync } = await import('node:child_process');
let commit = 'inconnu';
try {
  commit = execSync('git rev-parse --short HEAD', { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] })
    .toString()
    .trim();
} catch {
  // pas un dépôt git
}

fs.writeFileSync(
  path.join(ROOT, 'build-info.json'),
  JSON.stringify({ name: 'ai-civilization-3d', commit, builtAt: new Date().toISOString(), files: required }, null, 2) + '\n'
);

console.log(`Build AI Civilization 3D OK — ${required.length} assets vérifiés (commit ${commit}).`);
