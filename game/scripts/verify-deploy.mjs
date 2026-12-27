/* ============================================================
   MATCHLY — Vérification du déploiement public
   ------------------------------------------------------------
   Contrôle qu'une instance publique sert bien le jeu complet :
   endpoint de santé, page d'accueil et les 15 ressources 3D.

   Usage :
     node scripts/verify-deploy.mjs
     node scripts/verify-deploy.mjs https://matchly-game.onrender.com
     node scripts/verify-deploy.mjs https://... --json

   Sortie : code 0 si tout est servi, 1 sinon.
   ============================================================ */
import process from 'node:process';

const DEFAULT_URL = 'https://matchly-game.onrender.com';
const AS_JSON = process.argv.includes('--json');

/* Ressources attendues à la racine (mêmes fichiers que build.mjs). */
const ASSETS = [
  'index.html',
  'style.css',
  'fonts.css',
  'blocks.js',
  'math.js',
  'world.js',
  'mesher.js',
  'engine.js',
  'renderer.js',
  'play.js',
  'game.js',
  'creator.js',
  'favicon.svg',
  'robots.txt',
  'FONTS-LICENSE.txt',
];

function targetUrl() {
  const positional = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
  const raw = positional || DEFAULT_URL;
  return raw.endsWith('/') ? raw.slice(0, -1) : raw;
}

async function probe(url) {
  const started = Date.now();
  try {
    const response = await fetch(url, {
      redirect: 'follow',
      headers: { 'user-agent': 'matchly-deploy-check/1.0' },
      signal: AbortSignal.timeout(20000),
    });
    const body = await response.text();
    return {
      url,
      status: response.status,
      ok: response.ok,
      ms: Date.now() - started,
      bytes: Buffer.byteLength(body),
      body,
    };
  } catch (error) {
    return {
      url,
      status: 0,
      ok: false,
      ms: Date.now() - started,
      bytes: 0,
      body: '',
      error: error?.message || String(error),
    };
  }
}

async function main() {
  const base = targetUrl();
  const health = await probe(`${base}/api/health`);

  let healthJson = null;
  let healthError = null;
  try {
    healthJson = JSON.parse(health.body);
  } catch {
    healthError = 'réponse non JSON';
  }

  const results = [];
  results.push({
    label: '/api/health',
    status: health.status,
    ok: health.ok && healthJson !== null,
    ms: health.ms,
    detail: healthJson
      ? `ok=${healthJson.ok} version=${healthJson.version || 'n/a'}`
      : healthError || health.error || 'injoignable',
  });

  for (const asset of ASSETS) {
    const probeResult = await probe(`${base}/${asset}`);
    results.push({
      label: `/${asset}`,
      status: probeResult.status,
      ok: probeResult.ok,
      ms: probeResult.ms,
      detail: `${probeResult.bytes} o`,
    });
  }

  const failures = results.filter((r) => !r.ok);

  if (AS_JSON) {
    console.log(JSON.stringify({ base, health: healthJson, results, failures: failures.length }, null, 2));
  } else {
    console.log(`\n  Déploiement MATCHLY — ${base}\n`);
    for (const r of results) {
      const mark = r.ok ? '✓' : '✗';
      console.log(`  ${mark} ${r.label.padEnd(26)} HTTP ${String(r.status).padEnd(4)} ${String(r.ms).padStart(5)} ms  ${r.detail}`);
    }
    console.log('');
    if (failures.length === 0) {
      console.log(`  ${results.length}/${results.length} contrôles réussis — le jeu est servi correctement.\n`);
    } else {
      console.log(`  ${failures.length} échec(s) sur ${results.length} contrôles :\n`);
      for (const f of failures) console.log(`    · ${f.label} → HTTP ${f.status} ${f.detail}`);
      console.log('');
    }
  }

  process.exit(failures.length === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error('[matchly] vérification interrompue :', error?.message || error);
  process.exit(1);
});
