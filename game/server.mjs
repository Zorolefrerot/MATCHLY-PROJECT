/* ============================================================
   MATCHLY — Service web (interface + plateforme d'applications)
   ------------------------------------------------------------
   Sert l'interface statique depuis game/public/ et expose l'API :
     GET    /api/health              état du service
     POST   /api/ai/chat             relais IA (clé gardée côté serveur)
     GET    /api/apps                applications publiées
     POST   /api/apps                créer une application
     GET    /api/apps/:id            détail d'une application
     PUT    /api/apps/:id            modifier
     DELETE /api/apps/:id            supprimer
     POST   /api/apps/:id/publish    publier
     POST   /api/apps/:id/run        payload d'exécution (sandbox navigateur)

   Le code des joueurs n'est JAMAIS exécuté sur le serveur : il est
   distribué au client, qui l'exécute dans une iframe sandboxée.
   ============================================================ */
import { createReadStream } from 'node:fs';
import { stat, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { callGeminiProxy } from './lib/gemini-proxy.mjs';
import {
  createAppsStore,
  hashToken,
  ownerLabel,
  validateAppPayload,
  newAppRow,
  assertOwner,
  LIMITS,
} from './lib/apps-store.mjs';

const ROOT_DIR = fileURLToPath(new URL('.', import.meta.url));
const PUBLIC_DIR = join(ROOT_DIR, 'public');
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const MAX_BODY_BYTES = 512 * 1024;
const AI_REQUESTS_PER_MINUTE = 30;
const APP_REQUESTS_PER_MINUTE = 60;

const store = createAppsStore();
const rateBuckets = new Map();

const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

/* ---------------- helpers ---------------- */

function setSecurityHeaders(response) {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.setHeader('X-Frame-Options', 'SAMEORIGIN');
}

function sendJson(response, status, body) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(body));
}

function getClientIp(request) {
  const forwarded = request.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim().slice(0, 80);
  }
  return request.socket.remoteAddress || 'unknown';
}

function isRateLimited(ip, limit) {
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (!bucket || now - bucket.startedAt >= 60_000) {
    rateBuckets.set(ip, { startedAt: now, count: 1 });
  } else {
    bucket.count += 1;
    if (bucket.count > limit) return true;
  }
  if (rateBuckets.size > 2_000) {
    for (const [key, value] of rateBuckets) {
      if (now - value.startedAt >= 60_000) rateBuckets.delete(key);
    }
  }
  return false;
}

async function readJsonBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw Object.assign(new Error('body_too_large'), { status: 413 });
    }
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('invalid_json'), { status: 400 });
  }
}

function bearerToken(request) {
  const raw = String(request.headers.authorization || '');
  return raw.replace(/^Bearer\s+/i, '').trim();
}

function requireOwner(request) {
  const token = bearerToken(request);
  if (!token) {
    throw Object.assign(new Error('missing_token'), { status: 401 });
  }
  const ownerId = hashToken(token);
  return { ownerId, ownerLabel: ownerLabel(ownerId) };
}

/* ---------------- API ---------------- */

async function handleApi(request, response, pathname, url) {
  const method = request.method.toUpperCase();
  const ip = getClientIp(request);

  /* --- santé --- */
  if (pathname === '/api/health' && method === 'GET') {
    sendJson(response, 200, {
      ok: true,
      service: 'matchly-game',
      storage: store.kind,
      version: '0.2.0',
      limits: {
        maxCodeBytes: LIMITS.MAX_CODE_BYTES,
        maxAppsPerOwner: LIMITS.MAX_APPS_PER_OWNER,
      },
      uptimeSeconds: Math.round(process.uptime()),
    });
    return;
  }

  /* --- relais IA --- */
  if (pathname === '/api/ai/chat' && method === 'POST') {
    if (isRateLimited(ip, AI_REQUESTS_PER_MINUTE)) {
      sendJson(response, 429, { error: { message: 'Trop de requêtes IA. Réessayez dans une minute.' } });
      return;
    }
    const payload = await readJsonBody(request);
    const result = await callGeminiProxy(payload);
    sendJson(response, result.status, result.body);
    return;
  }

  /* --- collection d'applications --- */
  if (pathname === '/api/apps') {
    if (method === 'GET') {
      let status = url.searchParams.get('status');
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 30));
      const mine = url.searchParams.get('mine') === '1';
      let owner = null;
      if (mine) {
        owner = requireOwner(request).ownerId;
      } else if (status !== 'published') {
        // sans jeton, on ne liste que les applications publiées
        status = 'published';
      }
      const apps = await store.list({ status, owner, limit });
      sendJson(response, 200, { apps, storage: store.kind });
      return;
    }
    if (method === 'POST') {
      if (isRateLimited(ip, APP_REQUESTS_PER_MINUTE)) {
        sendJson(response, 429, { error: { message: 'Trop de créations. Réessayez dans une minute.' } });
        return;
      }
      const { ownerId, ownerLabel: label } = requireOwner(request);
      const owned = await store.getByOwner(ownerId);
      if (owned >= LIMITS.MAX_APPS_PER_OWNER) {
        sendJson(response, 409, { error: { message: `Limite de ${LIMITS.MAX_APPS_PER_OWNER} applications atteinte.` } });
        return;
      }
      const body = await readJsonBody(request);
      const payload = validateAppPayload(body);
      const row = newAppRow({ ownerId, ownerLabel: label, payload });
      const app = await store.create(row);
      sendJson(response, 201, { app });
      return;
    }
  }

  /* --- une application --- */
  if (pathname.startsWith('/api/apps/')) {
    const rest = pathname.slice('/api/apps/'.length);
    const [rawId, action] = rest.split('/');
    const id = decodeURIComponent(rawId || '');
    if (!id) {
      sendJson(response, 400, { error: { message: 'Identifiant manquant.' } });
      return;
    }

    if (action === 'publish' && method === 'POST') {
      const { ownerId } = requireOwner(request);
      const ownerOfRow = await store.getOwnerId(id);
      if (!ownerOfRow) { sendJson(response, 404, { error: { message: 'Application introuvable.' } }); return; }
      assertOwner(ownerOfRow, ownerId);
      const app = await store.touchPublish(id);
      sendJson(response, 200, { app });
      return;
    }

    if (action === 'run' && method === 'POST') {
      const app = await store.get(id);
      if (!app) {
        sendJson(response, 404, { error: { message: 'Application introuvable.' } });
        return;
      }
      if (app.status !== 'published' && app.visibility !== 'public') {
        const { ownerId } = requireOwner(request);
        assertOwner(await store.getOwnerId(id), ownerId);
      }
      // Le code est renvoyé au client : il sera exécuté dans une iframe sandboxée.
      sendJson(response, 200, {
        app: { id: app.id, title: app.title, icon: app.icon, version: app.version },
        code: app.code,
        sandbox: 'iframe',
      });
      return;
    }

    const row = await store.get(id);
    if (!row) {
      sendJson(response, 404, { error: { message: 'Application introuvable.' } });
      return;
    }

    if (method === 'GET') {
      const wantsCode = url.searchParams.get('code') === '1';
      if (!wantsCode) {
        const { id: _id, code: _code, ...rest } = row;
        sendJson(response, 200, { app: rest });
        return;
      }
      const { ownerId } = requireOwner(request);
      assertOwner(await store.getOwnerId(id), ownerId);
      sendJson(response, 200, { app: row });
      return;
    }

    if (method === 'PUT') {
      const { ownerId } = requireOwner(request);
      assertOwner(await store.getOwnerId(id), ownerId);
      const body = await readJsonBody(request);
      const payload = validateAppPayload({ ...row, ...body });
      const app = await store.update(id, {
        title: payload.title,
        description: payload.description,
        code: payload.code,
        icon: payload.icon,
        slug: payload.slug,
        visibility: payload.visibility,
        updated_at: new Date().toISOString(),
      });
      sendJson(response, 200, { app });
      return;
    }

    if (method === 'DELETE') {
      const { ownerId } = requireOwner(request);
      assertOwner(await store.getOwnerId(id), ownerId);
      await store.remove(id);
      sendJson(response, 200, { ok: true });
      return;
    }
  }

  sendJson(response, 404, { error: { message: 'Route inconnue.' } });
}

/* ---------------- fichiers statiques ---------------- */

async function serveStatic(request, response, pathname) {
  let relative = decodeURIComponent(pathname);
  if (relative.endsWith('/')) relative += 'index.html';
  const safe = normalize(relative).replace(/^(\.\.[/\\])+/, '');
  const filePath = join(PUBLIC_DIR, safe);
  if (!filePath.startsWith(PUBLIC_DIR + sep) && filePath !== PUBLIC_DIR) {
    response.writeHead(403);
    response.end('Forbidden');
    return;
  }
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error('not_file');
    const type = mimeTypes[extname(filePath).toLowerCase()] || 'application/octet-stream';
    // Le code (HTML, JS, CSS) n'est jamais gardé en cache : sinon un
    // téléphone peut garder un ancien renderer.js après un déploiement.
    // Les autres fichiers (polices, images) restent mis en cache.
    const ext = extname(filePath).toLowerCase();
    const codeFile = ext === '.html' || ext === '.js' || ext === '.mjs' || ext === '.css';
    response.writeHead(200, {
      'Content-Type': type,
      'Cache-Control': codeFile ? 'no-cache' : 'public, max-age=3600',
    });
    createReadStream(filePath).pipe(response);
  } catch {
    // SPA : toute route inconnue retombe sur l'interface
    try {
      const html = await readFile(join(PUBLIC_DIR, 'index.html'));
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      response.end(html);
    } catch {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('404 — interface non construite (lancez « npm run build »)');
    }
  }
}

/* ---------------- serveur ---------------- */

const server = createServer(async (request, response) => {
  setSecurityHeaders(response);
  const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  if (request.method === 'OPTIONS') {
    response.writeHead(204, {
      'Access-Control-Allow-Origin': response.getHeader('Access-Control-Allow-Origin') || '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '86400',
    });
    response.end();
    return;
  }

  try {
    if (pathname.startsWith('/api/')) {
      await handleApi(request, response, pathname, url);
      return;
    }
    await serveStatic(request, response, pathname);
  } catch (error) {
    const status = Number(error?.status) || 500;
    if (status >= 500) {
      console.error('[matchly-game]', error?.message || error);
    }
    sendJson(response, status, {
      error: {
        message:
          status === 400 ? 'Requête invalide.'
          : status === 401 ? 'Jeton manquant.'
          : status === 403 ? 'Accès refusé.'
          : status === 404 ? 'Introuvable.'
          : status === 413 ? 'Contenu trop volumineux.'
          : status === 429 ? 'Trop de requêtes.'
          : status === 503 ? 'Stockage momentanément indisponible. Réessaie dans un instant.'
          : 'Erreur interne du service.',
      },
    });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[Matchly Game] Service actif sur http://${HOST}:${PORT} (stockage : ${store.kind})`);
});

export { server };
