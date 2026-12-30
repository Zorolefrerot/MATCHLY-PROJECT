/**
 * Assemble le site d'invitation romantique dans dist/invitation/.
 *
 * Le dossier `invitation/` est déjà un site statique complet : ce script ne
 * fait que le copier à l'emplacement de déploiement, sans rien modifier.
 *
 *   npm run build:invitation   →  dist/invitation/
 *
 * Le résultat peut être publié tel quel (Render, Vercel, Netlify, GitHub Pages)
 * ou testé localement avec `npx serve dist/invitation` / `python3 -m http.server`.
 */
import { cp, mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = process.cwd();
const source = resolve(root, 'invitation');
const output = resolve(root, 'dist', 'invitation');

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await cp(source, output, { recursive: true });

// Vercel sert les URLs sans slash final : on garde index.html dans le dossier,
// les hébergeurs statiques le trouvent automatiquement.
console.log('Invitation prête : dist/invitation/ (ouvrir dist/invitation/index.html)');
