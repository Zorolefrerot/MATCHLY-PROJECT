// Tests du web service Terrain 3D
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../server.mjs';

let server;
let base;

test.before(async () => {
  server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  base = `http://127.0.0.1:${port}`;
});

test.after(() => new Promise((resolve) => server.close(resolve)));

test('health check répond ok', async () => {
  const res = await fetch(`${base}/api/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'ok' });
});

test('la racine sert le jeu (index.html)', async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  const html = await res.text();
  assert.match(html, /Terrain — sable &amp; herbe/);
});

test('les assets du jeu sont servis', async () => {
  for (const f of ['main.js', 'style.css', 'vendor/three.module.js', 'vendor/three.core.js']) {
    const res = await fetch(`${base}/${f}`);
    assert.equal(res.status, 200, `${f} devrait être servi`);
  }
});

test('évasion de chemin bloquée', async () => {
  // %2f : les barreaux encodés ne sont pas normalisés côté client,
  // le serveur doit les refuser.
  const res = await fetch(`${base}/..%2f..%2fserver.mjs`);
  assert.ok([403, 404].includes(res.status));
});

test('fichier inconnu → 404', async () => {
  const res = await fetch(`${base}/nope.js`);
  assert.equal(res.status, 404);
});
