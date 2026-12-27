import assert from 'node:assert/strict';
import test, { before, after } from 'node:test';
import { createHash } from 'node:crypto';

process.env.PORT = '0';
process.env.SUPABASE_URL = '';
process.env.SUPABASE_SECRET_KEY = '';

const { server } = await import('../server.mjs');

let base = '';
const TOKEN = 'jeton-de-test-1234';
const OWNER = createHash('sha256').update(TOKEN).digest('hex');

before(async () => {
  await new Promise((resolve) => {
    if (server.listening) resolve();
    else server.once('listening', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

async function api(path, options = {}) {
  const response = await fetch(`${base}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.headers || {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { json = null; }
  return { status: response.status, json, text, headers: response.headers };
}

test('GET /api/health renvoie le statut du service', async () => {
  const { status, json } = await api('/api/health');
  assert.equal(status, 200);
  assert.equal(json.ok, true);
  assert.equal(json.service, 'matchly-game');
  assert.ok(json.limits.maxCodeBytes > 0);
});

test('l’interface statique est servie à la racine', async () => {
  const response = await fetch(`${base}/`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  const html = await response.text();
  assert.match(html, /MATCHLY/);
});

test('une route inconnue retombe sur l’interface', async () => {
  const response = await fetch(`${base}/xyz`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
});

test('créer une application exige un jeton', async () => {
  const { status } = await api('/api/apps', { method: 'POST', body: { title: 'Test', code: 'x' } });
  assert.equal(status, 401);
});

test('créer puis lire sa propre application', async () => {
  const created = await api('/api/apps', {
    method: 'POST', token: TOKEN,
    body: { title: 'Ma première app', description: 'Test', code: 'export default () => {}' },
  });
  assert.equal(created.status, 201);
  assert.ok(created.json.app.id);
  assert.equal(created.json.app.title, 'Ma première app');
  assert.equal(created.json.app.status, 'draft');
  assert.equal(created.json.app.owner, `Joueur-${OWNER.slice(0, 6)}`);

  const fetched = await api(`/api/apps/${created.json.app.id}?code=1`, { token: TOKEN });
  assert.equal(fetched.status, 200);
  assert.equal(fetched.json.app.code, 'export default () => {}');
});

test('le code n’est pas accessible publiquement', async () => {
  const created = await api('/api/apps', {
    method: 'POST', token: TOKEN, body: { title: 'Privée', code: 'secret=1' },
  });
  const id = created.json.app.id;

  const publicView = await api(`/api/apps/${id}`);
  assert.equal(publicView.status, 200);
  assert.equal(publicView.json.app.code, undefined);

  const otherOwner = await api(`/api/apps/${id}?code=1`, { token: 'autre-jeton' });
  assert.equal(otherOwner.status, 403);
});

test('modifier et supprimer sa propre application', async () => {
  const created = await api('/api/apps', {
    method: 'POST', token: TOKEN, body: { title: 'À modifier', code: 'v1' },
  });
  const id = created.json.app.id;

  const updated = await api(`/api/apps/${id}`, {
    method: 'PUT', token: TOKEN, body: { title: 'Modifiée', code: 'v2' },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.json.app.title, 'Modifiée');

  const removed = await api(`/api/apps/${id}`, { method: 'DELETE', token: TOKEN });
  assert.equal(removed.status, 200);

  const gone = await api(`/api/apps/${id}`, { token: TOKEN });
  assert.equal(gone.status, 404);
});

test('lister les applications sans paramètre ne plante pas', async () => {
  const { status, json } = await api('/api/apps');
  assert.equal(status, 200);
  assert.ok(Array.isArray(json.apps));
});

test('lister mes applications exige un jeton', async () => {
  const { status } = await api('/api/apps?mine=1');
  assert.equal(status, 401);
});

test('publier une application puis la lister', async () => {
  const created = await api('/api/apps', {
    method: 'POST', token: TOKEN, body: { title: 'Publiée', code: 'ok' },
  });
  const id = created.json.app.id;

  const published = await api(`/api/apps/${id}/publish`, { method: 'POST', token: TOKEN });
  assert.equal(published.status, 200);
  assert.equal(published.json.app.status, 'published');
  assert.equal(published.json.app.version, 2);

  const list = await api('/api/apps?status=published');
  assert.equal(list.status, 200);
  assert.ok(list.json.apps.some((a) => a.id === id));
});

test('l’exécution renvoie le code pour une iframe sandboxée', async () => {
  const created = await api('/api/apps', {
    method: 'POST', token: TOKEN, body: { title: 'Exécutable', code: 'console.log(1)' },
  });
  const id = created.json.app.id;
  await api(`/api/apps/${id}/publish`, { method: 'POST', token: TOKEN });

  const run = await api(`/api/apps/${id}/run`, { method: 'POST' });
  assert.equal(run.status, 200);
  assert.equal(run.json.code, 'console.log(1)');
  assert.equal(run.json.sandbox, 'iframe');
});

test('un payload invalide est refusé', async () => {
  const empty = await api('/api/apps', { method: 'POST', token: TOKEN, body: { title: '', code: '' } });
  assert.equal(empty.status, 400);

  const huge = await api('/api/apps', {
    method: 'POST', token: TOKEN, body: { title: 'Gros', code: 'x'.repeat(70 * 1024) },
  });
  assert.equal(huge.status, 400);
});

test('le relais IA répond proprement sans clé configurée', async () => {
  const { status, json } = await api('/api/ai/chat', {
    method: 'POST', body: { messages: [{ role: 'user', content: 'Bonjour' }] },
  });
  assert.equal(status, 503);
  assert.match(json.error.message, /indisponible/i);
});

test('les en-têtes de sécurité sont posés', async () => {
  const response = await fetch(`${base}/`);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
});
