/* ============================================================
   MATCHLY — Préflight de déploiement
   ------------------------------------------------------------
   Simule exactement ce que fait Render avant d'envoyer :
     1. build (`npm run build`)
     2. démarrage du serveur (`npm start`)
     3. health check + contrôle des 15 ressources
   Si tout passe, le service peut être déployé sur Render.

   Usage :
     node scripts/preflight.mjs            # build + démarrage + contrôles
     node scripts/preflight.mjs --ci       # + `npm ci` (install reproductible)
   ============================================================ */
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkInstance, printReport } from './checks.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const WITH_CI = process.argv.includes('--ci');

function run(command, args, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: ROOT, stdio: 'inherit', ...options });
    child.on('close', (code) => resolve(code ?? 1));
    child.on('error', () => resolve(1));
  });
}

/* Attend que l'endpoint de santé réponde (comme le health check Render). */
async function waitForHealth(base, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(3000) });
      if (response.ok) return true;
    } catch {
      /* le serveur n'écoute pas encore */
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

async function main() {
  console.log('\n  ▶ Préflight MATCHLY — simulation du build Render\n');

  if (WITH_CI) {
    console.log('  ▶ npm ci (installation reproductible)');
    const ci = await run('npm', ['ci']);
    if (ci !== 0) {
      console.error('  ✗ `npm ci` a échoué — le build Render échouerait aussi.');
      process.exit(1);
    }
  }

  console.log('\n  ▶ npm run build');
  const build = await run('npm', ['run', 'build']);
  if (build !== 0) {
    console.error('  ✗ Le build a échoué — ne déploie pas sur Render.');
    process.exit(1);
  }

  const port = 8000 + Math.floor(Math.random() * 1000);
  const base = `http://127.0.0.1:${port}`;
  console.log(`\n  ▶ npm start (port ${port})`);
  const server = spawn('node', ['server.mjs'], {
    cwd: ROOT,
    stdio: 'ignore',
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1' },
  });

  try {
    const healthy = await waitForHealth(base);
    if (!healthy) {
      console.error('  ✗ Le serveur n’a pas répondu sur /api/health.');
      process.exit(1);
    }

    const report = await checkInstance(base);
    printReport(report);

    if (report.failures.length > 0) {
      console.error('  ✗ Préflight en échec — corrige avant de déployer sur Render.\n');
      process.exit(1);
    }
    console.log('  ✓ Préflight réussi : le service est prêt pour Render.\n');
  } finally {
    server.kill('SIGTERM');
  }
}

main().catch((error) => {
  console.error('[matchly] préflight interrompu :', error?.message || error);
  process.exit(1);
});
