/* ============================================================
   MATCHLY — Contrôles réutilisables
   ------------------------------------------------------------
   Liste des ressources publiées et fonctions de sondage HTTP,
   partagées par `verify-deploy.mjs` (instance publique) et
   `preflight.mjs` (simulation locale du build Render).
   ============================================================ */

/* Ressources attendues à la racine (mêmes fichiers que build.mjs). */
export const ASSETS = [
  'index.html',
  'style.css',
  'fonts.css',
  'blocks.js',
  'math.js',
  'world.js',
  'mesher.js',
  'engine.js',
  'renderer.js',
  'sky.js',
  'particles.js',
  'play.js',
  'game.js',
  'creator.js',
  'favicon.svg',
  'robots.txt',
  'FONTS-LICENSE.txt',
];

export async function probe(url) {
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

/* Sonde une instance : endpoint de santé + toutes les ressources. */
export async function checkInstance(base) {
  const root = base.endsWith('/') ? base.slice(0, -1) : base;

  const health = await probe(`${root}/api/health`);
  let healthJson = null;
  let healthError = null;
  try {
    healthJson = JSON.parse(health.body);
  } catch {
    healthError = 'réponse non JSON';
  }

  const results = [
    {
      label: '/api/health',
      status: health.status,
      ok: health.ok && healthJson !== null,
      ms: health.ms,
      detail: healthJson
        ? `ok=${healthJson.ok} version=${healthJson.version || 'n/a'}`
        : healthError || health.error || 'injoignable',
    },
  ];

  for (const asset of ASSETS) {
    const result = await probe(`${root}/${asset}`);
    results.push({
      label: `/${asset}`,
      status: result.status,
      ok: result.ok,
      ms: result.ms,
      detail: `${result.bytes} o`,
    });
  }

  return { base: root, health: healthJson, results, failures: results.filter((r) => !r.ok) };
}

export function printReport(report) {
  console.log(`\n  Déploiement MATCHLY — ${report.base}\n`);
  for (const r of report.results) {
    const mark = r.ok ? '✓' : '✗';
    console.log(
      `  ${mark} ${r.label.padEnd(26)} HTTP ${String(r.status).padEnd(4)} ${String(r.ms).padStart(5)} ms  ${r.detail}`,
    );
  }
  console.log('');
  if (report.failures.length === 0) {
    console.log(`  ${report.results.length}/${report.results.length} contrôles réussis — le jeu est servi correctement.\n`);
  } else {
    console.log(`  ${report.failures.length} échec(s) sur ${report.results.length} contrôles :\n`);
    for (const f of report.failures) console.log(`    · ${f.label} → HTTP ${f.status} ${f.detail}`);
    console.log('');
  }
}
