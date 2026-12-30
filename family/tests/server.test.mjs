import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import net from 'node:net';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let server;
let origin;
let serverOutput = '';

async function availablePort() {
  const listener = net.createServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const { port } = listener.address();
  await new Promise((resolve) => listener.close(resolve));
  return port;
}

before(async () => {
  const port = await availablePort();
  origin = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['server.mjs'], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(port),
      ALLOWED_ORIGINS: 'https://family.example',
      SUPABASE_URL: '',
      SUPABASE_SECRET_KEY: '',
      SUPABASE_PUBLISHABLE_KEY: '',
      SUPABASE_ANON_KEY: '',
      VITE_SUPABASE_URL: '',
      VITE_SUPABASE_PUBLISHABLE_KEY: '',
      TURN_URL: '',
      VAPID_PUBLIC_KEY: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (chunk) => { serverOutput += chunk.toString(); });
  server.stderr.on('data', (chunk) => { serverOutput += chunk.toString(); });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Serveur de test non démarré: ${serverOutput}`)), 10_000);
    const check = (chunk) => {
      if (!chunk.toString().includes('listening')) return;
      clearTimeout(timeout);
      server.stdout.off('data', check);
      resolve();
    };
    server.stdout.on('data', check);
    server.once('error', (error) => { clearTimeout(timeout); reject(error); });
    server.once('exit', (code) => {
      clearTimeout(timeout);
      reject(new Error(`Serveur de test arrêté (${code}): ${serverOutput}`));
    });
  });
});

after(async () => {
  if (!server || server.exitCode !== null) return;
  await new Promise((resolve) => {
    server.once('exit', resolve);
    server.kill('SIGTERM');
  });
});

test('health check exposes configuration state without secrets', async () => {
  const response = await fetch(`${origin}/api/health`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.service, 'madimba-family');
  assert.equal(body.supabaseConfigured, false);
  assert.equal(body.turnConfigured, false);
  assert.equal(body.realtime, 'websocket');
  assert.equal('secret' in body, false);
});

test('CORS allows only the configured origin', async () => {
  const allowed = await fetch(`${origin}/api/health`, { headers: { Origin: 'https://family.example' } });
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://family.example');
  const denied = await fetch(`${origin}/api/health`, { headers: { Origin: 'https://attacker.example' } });
  assert.equal(denied.headers.get('access-control-allow-origin'), null);
});

test('protected APIs reject requests without a user token', async () => {
  for (const [route, method] of [
    ['/api/rtc-config', 'GET'],
    ['/api/push/subscribe', 'POST'],
    ['/api/push/unsubscribe', 'POST'],
    ['/api/account/delete', 'POST'],
  ]) {
    const response = await fetch(`${origin}${route}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: method === 'POST' ? '{}' : undefined,
    });
    assert.equal(response.status, 401, route);
    assert.match((await response.json()).error, /Authentification requise/);
  }
});

test('push config is public but empty when VAPID is not configured', async () => {
  const response = await fetch(`${origin}/api/push/config`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { publicKey: '' });
});

test('unknown API routes return JSON 404', async () => {
  const response = await fetch(`${origin}/api/not-a-route`);
  assert.equal(response.status, 404);
  assert.match((await response.json()).error, /Route introuvable/);
});

test('WebSocket rejects an unauthenticated call session', async () => {
  const socket = new WebSocket(`ws://127.0.0.1:${new URL(origin).port}/ws`);
  const message = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('WebSocket response timeout')), 5_000);
    socket.once('open', () => socket.send(JSON.stringify({ type: 'auth', callId: randomUUID(), token: 'invalid' })));
    socket.once('message', (data) => { clearTimeout(timeout); resolve(JSON.parse(data.toString())); });
    socket.once('error', (error) => { clearTimeout(timeout); reject(error); });
  });
  assert.deepEqual(await message, { type: 'error', error: 'Session expirée.' });
  socket.close();
});
