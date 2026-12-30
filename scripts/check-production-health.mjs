const configuredOrigin = process.env.SHOPFLOW_PRODUCTION_ORIGIN;
if (!configuredOrigin) {
  console.error('Set SHOPFLOW_PRODUCTION_ORIGIN to the HTTPS origin of the deployed service.');
  process.exit(2);
}

let origin;
try {
  origin = new URL(configuredOrigin);
} catch {
  console.error('SHOPFLOW_PRODUCTION_ORIGIN must be a valid HTTPS origin.');
  process.exit(2);
}
if (origin.protocol !== 'https:' && origin.hostname !== 'localhost' && origin.hostname !== '127.0.0.1') {
  console.error('Production health checks require HTTPS.');
  process.exit(2);
}

const healthUrl = new URL('/api/health', origin);
const controller = new AbortController();
const timeout = setTimeout(() => controller.abort(), 10_000);
try {
  const response = await fetch(healthUrl, { headers: { Accept: 'application/json' }, signal: controller.signal });
  if (!response.ok) throw new Error(`Health endpoint returned HTTP ${response.status}.`);
  const payload = await response.json();
  if (payload?.ok !== true) throw new Error('Health endpoint did not return ok=true.');
  const missing = ['catalogConfigured', 'catalogDatabaseReady', 'catalogImagesReady']
    .filter((key) => payload[key] !== true);
  if (missing.length) throw new Error(`Required public catalog checks are not ready: ${missing.join(', ')}.`);
  console.log(`Production health OK: ${healthUrl.origin}; catalog API, database and images are ready.`);
  if (typeof payload.releaseCommit === 'string' && payload.releaseCommit) {
    console.log(`Deployed commit: ${payload.releaseCommit}`);
  }
} catch (error) {
  console.error(`Production health check failed: ${error instanceof Error ? error.message : 'unknown error'}`);
  process.exitCode = 1;
} finally {
  clearTimeout(timeout);
}
