import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { WebSocketServer } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Les fichiers locaux ont priorité sur .env ; les variables du processus restent prioritaires.
for (const envFile of ['.env.local', '.env']) {
  const envPath = path.resolve(__dirname, envFile);
  if (!fs.existsSync(envPath)) continue;
  const values = parseEnv(fs.readFileSync(envPath, 'utf8'));
  for (const [key, value] of Object.entries(values)) if (process.env[key] === undefined) process.env[key] = value;
}
const isDev = process.argv.includes('--dev');
const PORT = Number(process.env.PORT || (isDev ? 5173 : 10000));
const HOST = '0.0.0.0';
const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
const SUPABASE_API_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';
const callRooms = new Map();
const rateBuckets = new Map();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function json(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
}

function clientIp(req) {
  return req.headers['x-forwarded-for']?.toString().split(',')[0].trim() || req.socket.remoteAddress || 'unknown';
}

function allowRequest(req, key, limit = 30) {
  const now = Date.now();
  const bucket = rateBuckets.get(`${key}:${clientIp(req)}`) || [];
  const recent = bucket.filter((timestamp) => now - timestamp < 60_000);
  if (recent.length >= limit) return false;
  recent.push(now); rateBuckets.set(`${key}:${clientIp(req)}`, recent);
  return true;
}

async function readJson(req, maxBytes = 64_000) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > maxBytes) { reject(new Error('Payload too large')); req.destroy(); }
    });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(new Error('JSON invalide')); }
    });
    req.on('error', reject);
  });
}

async function authenticatedUser(req) {
  const authorization = req.headers.authorization || '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!token || !SUPABASE_URL || !SUPABASE_API_KEY) return null;
  try {
    const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SUPABASE_API_KEY, Authorization: `Bearer ${token}` } });
    if (!response.ok) return null;
    const user = await response.json();
    return user?.id ? { ...user, token } : null;
  } catch { return null; }
}

async function supabaseRest(user, resource, init = {}) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${resource}`, {
    ...init,
    headers: {
      apikey: SUPABASE_API_KEY,
      Authorization: `Bearer ${user.token}`,
      'Content-Type': 'application/json',
      ...init.headers,
    },
  });
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { ok: response.ok, status: response.status, body };
}

function cors(req, res) {
  const origin = req.headers.origin;
  const allowed = process.env.ALLOWED_ORIGINS?.split(',').map((item) => item.trim()).filter(Boolean) || [];
  if (origin && (allowed.includes(origin) || allowed.length === 0)) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};

async function start() {
  let vite = null;
  if (isDev) {
    const { createServer: createViteServer } = await import('vite');
    vite = await createViteServer({ root: __dirname, server: { middlewareMode: true, allowedHosts: true, hmr: { server: null, path: '/__vite_hmr' } }, appType: 'spa' });
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    cors(req, res);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(self), microphone=(self)');
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

    if (url.pathname === '/api/health' && req.method === 'GET') {
      json(res, 200, { ok: true, service: 'madimba-family', mode: isDev ? 'dev' : 'prod', supabaseConfigured: Boolean(SUPABASE_URL && SUPABASE_API_KEY), turnConfigured: Boolean(process.env.TURN_URL), realtime: 'websocket' });
      return;
    }

    if (url.pathname === '/api/rtc-config' && req.method === 'GET') {
      if (!allowRequest(req, 'rtc', 20)) { json(res, 429, { error: 'Trop de requêtes. Réessayez dans une minute.' }); return; }
      const user = await authenticatedUser(req);
      if (!user) { json(res, 401, { error: 'Authentification requise.' }); return; }
      const iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];
      if (process.env.TURN_URL) iceServers.push({ urls: process.env.TURN_URL, username: process.env.TURN_USERNAME || '', credential: process.env.TURN_CREDENTIAL || '' });
      json(res, 200, { iceServers });
      return;
    }

    if (url.pathname === '/api/push/config' && req.method === 'GET') {
      json(res, 200, { publicKey: process.env.VAPID_PUBLIC_KEY || '' });
      return;
    }

    if (url.pathname === '/api/push/subscribe' && req.method === 'POST') {
      if (!allowRequest(req, 'push', 20)) { json(res, 429, { error: 'Trop de requêtes.' }); return; }
      const user = await authenticatedUser(req);
      if (!user) { json(res, 401, { error: 'Authentification requise.' }); return; }
      try {
        const body = await readJson(req);
        const endpoint = String(body.endpoint || '');
        const keys = body.keys;
        if (!endpoint.startsWith('https://') || endpoint.length > 4096 || !keys?.p256dh || !keys?.auth) { json(res, 400, { error: 'Abonnement push invalide.' }); return; }
        const result = await supabaseRest(user, 'push_subscriptions', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: user.id, endpoint, keys: { p256dh: String(keys.p256dh), auth: String(keys.auth) } }) });
        json(res, result.ok ? 200 : result.status, result.ok ? { ok: true } : { error: 'Impossible d’enregistrer l’abonnement.' });
      } catch { json(res, 400, { error: 'Requête invalide.' }); }
      return;
    }

    if (url.pathname === '/api/push/unsubscribe' && req.method === 'POST') {
      const user = await authenticatedUser(req);
      if (!user) { json(res, 401, { error: 'Authentification requise.' }); return; }
      try {
        const body = await readJson(req);
        const endpoint = String(body.endpoint || '');
        if (!endpoint.startsWith('https://')) { json(res, 400, { error: 'Endpoint invalide.' }); return; }
        const result = await supabaseRest(user, `push_subscriptions?user_id=eq.${user.id}&endpoint=eq.${encodeURIComponent(endpoint)}`, { method: 'DELETE' });
        json(res, result.ok ? 200 : result.status, result.ok ? { ok: true } : { error: 'Impossible de supprimer l’abonnement.' });
      } catch { json(res, 400, { error: 'Requête invalide.' }); }
      return;
    }

    if (url.pathname === '/api/account/delete' && req.method === 'POST') {
      if (!allowRequest(req, 'delete-account', 5)) { json(res, 429, { error: 'Trop de tentatives.' }); return; }
      const user = await authenticatedUser(req);
      if (!user) { json(res, 401, { error: 'Authentification requise.' }); return; }
      try {
        const body = await readJson(req);
        if (body.confirmation !== 'SUPPRIMER') { json(res, 400, { error: 'Saisissez SUPPRIMER pour confirmer.' }); return; }
        if (!process.env.SUPABASE_SECRET_KEY) { json(res, 503, { error: 'La suppression nécessite une clé service_role côté serveur.' }); return; }
        const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${user.id}`, { method: 'DELETE', headers: { apikey: process.env.SUPABASE_SECRET_KEY, Authorization: `Bearer ${process.env.SUPABASE_SECRET_KEY}` } });
        json(res, response.ok ? 200 : response.status, response.ok ? { ok: true } : { error: 'La suppression a été refusée par Supabase Auth.' });
      } catch { json(res, 400, { error: 'Requête invalide.' }); }
      return;
    }

    if (url.pathname.startsWith('/api/')) { json(res, 404, { error: 'Route introuvable.' }); return; }

    if (vite) { vite.middlewares(req, res); return; }
    const distDir = path.resolve(__dirname, 'dist');
    let filePath = path.resolve(distDir, `.${url.pathname === '/' ? '/index.html' : url.pathname}`);
    if (!filePath.startsWith(`${distDir}${path.sep}`) && filePath !== path.join(distDir, 'index.html')) { res.writeHead(403); res.end('Forbidden'); return; }
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) filePath = path.join(distDir, 'index.html');
    if (!fs.existsSync(filePath)) { res.writeHead(404); res.end('Build dist/ introuvable'); return; }
    const extension = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[extension] || 'application/octet-stream', 'Cache-Control': extension === '.html' || filePath.endsWith('sw.js') ? 'no-cache' : 'public, max-age=3600' });
    fs.createReadStream(filePath).pipe(res);
  });

  // Vite a besoin de son propre serveur HTTP pour HMR en développement.
  if (vite) {
    const originalCreate = vite.config.server.hmr;
    vite.config.server.hmr = { ...originalCreate, server };
  }

  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (url.pathname === '/ws') wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
    else socket.destroy();
  });

  wss.on('connection', (ws) => {
    let authenticated = false;
    let callId = null;
    let userId = null;
    const authenticate = async (message) => {
      if (authenticated || message.type !== 'auth' || !UUID.test(String(message.callId || '')) || typeof message.token !== 'string') {
        ws.send(JSON.stringify({ type: 'error', error: 'Authentification WebSocket invalide.' })); ws.close(1008); return;
      }
      callId = message.callId; userId = message.userId;
      const pseudoRequest = { headers: { authorization: `Bearer ${message.token}` } };
      const user = await authenticatedUser(pseudoRequest);
      if (!user) { ws.send(JSON.stringify({ type: 'error', error: 'Session expirée.' })); ws.close(1008); return; }
      userId = user.id;
      const result = await supabaseRest(user, `calls?id=eq.${callId}&select=id,caller_id,callee_id,status`);
      if (!result.ok || !Array.isArray(result.body) || result.body.length !== 1) { ws.send(JSON.stringify({ type: 'error', error: 'Appel introuvable ou non autorisé.' })); ws.close(1008); return; }
      authenticated = true;
      if (!callRooms.has(callId)) callRooms.set(callId, new Set());
      callRooms.get(callId).add(ws);
      ws.send(JSON.stringify({ type: 'ready', callId, userId }));
      for (const peer of callRooms.get(callId)) if (peer !== ws && peer.readyState === 1) peer.send(JSON.stringify({ type: 'peer-joined', userId }));
    };

    ws.on('message', async (raw) => {
      let message;
      try { message = JSON.parse(String(raw)); } catch { return; }
      if (!authenticated) { await authenticate(message); return; }
      if (message.callId !== callId || !['offer', 'answer', 'ice', 'accept', 'decline', 'cancel', 'end', 'busy'].includes(message.type)) return;
      const peers = callRooms.get(callId);
      if (!peers) return;
      const outgoing = JSON.stringify({ ...message, callId, from: userId });
      for (const peer of peers) if (peer !== ws && peer.readyState === 1) peer.send(outgoing);
    });
    ws.on('close', () => {
      if (!authenticated || !callId) return;
      const peers = callRooms.get(callId);
      peers?.delete(ws);
      if (!peers?.size) callRooms.delete(callId);
      else for (const peer of peers) if (peer.readyState === 1) peer.send(JSON.stringify({ type: 'peer-left', userId }));
    });
    ws.on('error', () => { /* la fermeture nettoie la room */ });
  });

  server.listen(PORT, HOST, () => console.log(`MADIMBA FAMILY listening on http://${HOST}:${PORT} (${isDev ? 'dev' : 'prod'})`));
}

await start();
