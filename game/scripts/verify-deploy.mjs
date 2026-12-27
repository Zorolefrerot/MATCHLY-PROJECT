/* ============================================================
   MATCHLY — Vérification du déploiement public
   ------------------------------------------------------------
   Contrôle qu'une instance publique sert bien le jeu complet :
   endpoint de santé, page d'accueil et les 15 ressources 3D.

   Usage :
     node scripts/verify-deploy.mjs
     node scripts/verify-deploy.mjs https://matchly-game.onrender.com
     node scripts/verify-deploy.mjs --json   # sortie lisible par une machine

   Sortie : code 0 si tout est servi, 1 sinon.
   ============================================================ */
import process from 'node:process';
import { checkInstance, printReport } from './checks.mjs';

const DEFAULT_URL = 'https://matchly-game.onrender.com';
const AS_JSON = process.argv.includes('--json');

function targetUrl() {
  const positional = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
  const raw = positional || DEFAULT_URL;
  return raw.endsWith('/') ? raw.slice(0, -1) : raw;
}

async function main() {
  const report = await checkInstance(targetUrl());

  if (AS_JSON) {
    console.log(
      JSON.stringify(
        { base: report.base, health: report.health, results: report.results, failures: report.failures.length },
        null,
        2,
      ),
    );
  } else {
    printReport(report);
  }

  process.exit(report.failures.length === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error('[matchly] vérification interrompue :', error?.message || error);
  process.exit(1);
});
