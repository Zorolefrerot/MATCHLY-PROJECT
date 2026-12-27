// Tests du web service AI Civilization 3D
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from '../server.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

let server;
let base;

test.before(async () => {
  const infoPath = path.join(ROOT, 'build-info.json');
  if (!fs.existsSync(infoPath)) {
    fs.writeFileSync(infoPath, JSON.stringify({ name: 'ai-civilization-3d', commit: 'test', builtAt: 'test', files: [] }));
  }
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

test('/api/info renvoie les infos de build', async () => {
  const res = await fetch(`${base}/api/info`);
  assert.equal(res.status, 200);
  const info = await res.json();
  assert.equal(info.name, 'ai-civilization-3d');
  assert.ok(Array.isArray(info.files));
});

test('/api/ai/decide répond sans clé API (fallback local)', async () => {
  const res = await fetch(`${base}/api/ai/decide`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clan: 'Geminiens', population: 25, food: 10, wood: 5, stone: 5, threatened: false, level: 1 }),
  });
  assert.equal(res.status, 200);
  const decision = await res.json();
  assert.equal(decision.source, 'local');
  assert.ok(Array.isArray(decision.assignments));
  assert.ok(decision.development);
});

test('/api/ai/decide rejette un contexte invalide', async () => {
  const res = await fetch(`${base}/api/ai/decide`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{non json',
  });
  assert.equal(res.status, 400);
});

test('la racine sert le jeu (index.html)', async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  const html = await res.text();
  assert.match(html, /AI Civilization 3D/);
});

test('les assets du jeu sont servis', async () => {
  for (const f of ['main.js', 'css/styles.css', 'vendor/three.module.js', 'assets/characters/gemini-clan.png']) {
    const res = await fetch(`${base}/${f}`);
    assert.equal(res.status, 200, `${f} devrait être servi`);
  }
});

test('évasion de chemin bloquée', async () => {
  const res = await fetch(`${base}/..%2f..%2fserver.mjs`);
  assert.ok([403, 404].includes(res.status));
});

test('/api/saves accepte un POST puis liste', async () => {
  const save = await fetch(`${base}/api/saves`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hello: 'world' }),
  });
  assert.equal(save.status, 201);
  const { id } = await save.json();
  const list = await fetch(`${base}/api/saves`);
  assert.equal(list.status, 200);
  const data = await list.json();
  assert.ok(data.saves.some((s) => s.id === id));
});
