import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('public site exposes support and both legal pages', async () => {
  const [site, assembly, privacy, terms] = await Promise.all([
    read('index.html'),
    read('scripts/assemble-vercel.mjs'),
    read('confidentialite/index.html'),
    read('conditions/index.html'),
  ]);
  assert.match(site, /mailto:shopflowrdc@gmail\.com/);
  assert.match(site, /href="\/confidentialite\/"/);
  assert.match(site, /href="\/conditions\/"/);
  assert.match(assembly, /resolve\(root, 'confidentialite'\)/);
  assert.match(assembly, /resolve\(root, 'conditions'\)/);
  assert.match(privacy, /Google Gemini/);
  assert.match(privacy, /suppression/);
  assert.match(terms, /ne réalise pas de paiement/);
});

test('app provides direct support and legal links', async () => {
  const app = await read('shopflow/src/App.tsx');
  assert.match(app, /mailto:shopflowrdc@gmail\.com/);
  assert.match(app, /https:\/\/shopflow-drc\.onrender\.com\/confidentialite\//);
  assert.match(app, /https:\/\/shopflow-drc\.onrender\.com\/conditions\//);
});

test('production Android artifacts cannot be assembled unsigned', async () => {
  const gradle = await read('shopflow/android/app/build.gradle');
  assert.match(gradle, /SHOPFLOW_ANDROID_KEYSTORE_PATH/);
  assert.match(gradle, /signingConfig signingConfigs\.release/);
  assert.match(gradle, /Refusing to build an unsigned production artifact/);
});

test('production preflight checks health without printing secret values', async () => {
  const check = await read('scripts/check-production-health.mjs');
  assert.match(check, /catalogConfigured/);
  assert.match(check, /catalogDatabaseReady/);
  assert.match(check, /catalogImagesReady/);
  assert.doesNotMatch(check, /SUPABASE_SECRET_KEY|SUPABASE_SERVICE_ROLE_KEY/);
});
