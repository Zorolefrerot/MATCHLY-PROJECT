// ============================================================
//  AI Civilization 3D — web service Node
//  - sert le jeu (public/) à la racine du lien
//  - /api/health  : health check Render
//  - /api/info    : infos de build (commit, fichiers)
//  - /api/ai/decide : pont IA hybride — appelle l'API gratuite
//                     quand GEMINI_API_KEY est configurée, sinon
//                     délibération locale côté serveur (fallback).
//  - /api/saves   : sauvegardes session (disque Render non
//                   persistant : la persistance durable se fait
//                   côté navigateur via IndexedDB).
// ============================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Cache-Control': 'no-cache', ...headers });
  res.end(body);
}

function sendJson(res, status, obj) {
  send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8' });
}

function serveStatic(res, pathname) {
  const filePath = path.resolve(PUBLIC, `.${decodeURIComponent(pathname)}`);
  if (!filePath.startsWith(PUBLIC + path.sep) && filePath !== PUBLIC) {
    return send(res, 403, 'Forbidden');
  }
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) return send(res, 404, 'Not found');
    const ext = path.extname(filePath).toLowerCase();
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => send(res, 500, 'Internal error'));
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      // Pas de cache prolongé : le jeu évolue souvent, et une version
      // stale côté navigateur génère des erreurs de fonction introuvables.
      'Cache-Control': 'no-cache, must-revalidate',
    });
    stream.pipe(res);
  });
}

// ---------- Pont IA hybride ----------
// Si GEMINI_API_KEY est configurée, on appelle Gemini (OpenAI-compatible,
// gratuit selon les quotas). Sinon — ou en cas d'erreur — on délibère
// localement. La clé reste côté serveur, jamais côté navigateur.
const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const GEMINI_MODEL = 'gemini-3.8-flash';

async function llmDeliberate(context) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch(GEMINI_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: GEMINI_MODEL,
        messages: [
          {
            role: 'system',
            content:
              'Tu es le chef d intelligence d une civilisation dans un monde de simulation 3D. ' +
              'En fonction du contexte fourni, rends une décision structurée JSON avec les clés : ' +
              'priorities (tableau de priorités en français), assignments (tableau d objets ' +
              '{role, count, task}), development (stratégie de développement courte), ' +
              'diplomacy (approche envers les autres clans : peace|trade|allied|cautious|hostile). ' +
              'Réponds uniquement le JSON, rien d autre.',
          },
          { role: 'user', content: JSON.stringify(context) },
        ],
        temperature: 0.5,
        max_tokens: 700,
      }),
    });
    if (!response.ok) return null;
    const raw = await response.text();
    const body = JSON.parse(raw);
    const text = body?.choices?.[0]?.message?.content || '';
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return null;
    return JSON.parse(match[0]);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

// Délibération locale (fallback) : règles heuristics sur le contexte.
function localDeliberate(context) {
  const c = context || {};
  const population = c.population ?? 25;
  const food = c.food ?? 0;
  const wood = c.wood ?? 0;
  const stone = c.stone ?? 0;
  const threatened = c.threatened ?? false;
  const level = c.level ?? 1;

  const assignments = [];
  if (food < population * 4) assignments.push({ role: 'forager', count: Math.min(5, population), task: 'récolter de la nourriture' });
  if (wood < 120) assignments.push({ role: 'logger', count: Math.min(4, population), task: 'couper du bois' });
  if (stone < 80) assignments.push({ role: 'quarier', count: Math.min(3, population), task: 'extraire de la pierre' });
  if (threatened) assignments.push({ role: 'guard', count: Math.max(3, Math.floor(population / 6)), task: 'surveiller les frontières' });
  if (level >= 2 && assignments.length < Math.max(6, Math.floor(population / 3))) {
    assignments.push({ role: 'builder', count: Math.min(5, population), task: 'agrandir le village' });
    assignments.push({ role: 'explorer', count: Math.min(2, population), task: 'explorer les environs' });
  }
  const remaining = Math.max(0, population - assignments.reduce((s, a) => s + a.count, 0));
  if (remaining > 0) assignments.push({ role: 'worker', count: remaining, task: 'développer le village' });

  let development = 'assurer les besoins de base de la civilisation';
  if (threatened) development = 'renforcer immédiatement les défenses et organiser la protection du territoire';
  else if (level >= 2) development = 'passer au niveau village : agriculture, entrepôts et métiers';
  else if (level >= 3) development = 'développer l architecture, les défenses et l expansion territoriale';
  else if (level >= 4) development = 'préparer la puissance militaire et protéger les frontières';
  else if (level >= 5) development = 'développer l architecture et l organisation sociale avancées';

  let diplomacy = 'cautious';
  if (threatened) diplomacy = 'hostile';
  else if (level >= 3 && c.contacts > 0) diplomacy = 'trade';

  return {
    priorities: threatened
      ? ['sécurité', 'nourriture', 'défenses']
      : ['nourriture', 'ressources', 'construction', 'exploration'],
    assignments,
    development,
    diplomacy,
    source: 'local',
  };
}

// ---------- Sauvegardes session (disque Render non persistant) ----------
const sessionSaves = new Map();
const MAX_SAVES = 20;

function handleSaves(req, res, body) {
  if (req.method === 'GET') {
    const list = [...sessionSaves.entries()].map(([id, s]) => ({ id, at: s.at, size: s.size }));
    return sendJson(res, 200, { saves: list });
  }
  if (req.method === 'POST') {
    try {
      const data = JSON.parse(body);
      const id = `save-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
      sessionSaves.set(id, { at: new Date().toISOString(), size: body.length, data });
      while (sessionSaves.size > MAX_SAVES) sessionSaves.delete(sessionSaves.keys().next().value);
      return sendJson(res, 201, { id, note: 'session snapshot (persistance durable côté navigateur)' });
    } catch {
      return sendJson(res, 400, { error: 'Corps de sauvegarde invalide.' });
    }
  }
  sendJson(res, 405, { error: 'Méthode non autorisée.' });
}

// ---------- Routes API ----------
async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

async function handleApi(req, res, pathname) {
  if (pathname === '/api/health') {
    return sendJson(res, 200, { status: 'ok' });
  }

  if (pathname === '/api/info') {
    try {
      return send(res, 200, fs.readFileSync(path.join(ROOT, 'build-info.json'), 'utf8'), {
        'Content-Type': 'application/json; charset=utf-8',
      });
    } catch {
      return sendJson(res, 200, { status: 'ok', note: 'build-info.json absent' });
    }
  }

  if (pathname === '/api/ai/decide') {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'POST attendu.' });
    const raw = await readBody(req);
    try {
      const context = JSON.parse(raw);
      const llm = await llmDeliberate(context);
      const decision = llm && typeof llm === 'object' && llm.assignments
        ? { ...llm, source: 'llm' }
        : localDeliberate(context);
      return sendJson(res, 200, decision);
    } catch {
      return sendJson(res, 400, { error: 'Contexte invalide.' });
    }
  }

  if (pathname === '/api/saves') {
    return handleSaves(req, res, await readBody(req));
  }

  return sendJson(res, 404, { error: 'Inconnu.' });
}

export function createServer() {
  return http.createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');

    if (pathname.startsWith('/api/')) {
      return handleApi(req, res, pathname).catch(() => sendJson(res, 500, { error: 'Erreur serveur.' }));
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    serveStatic(res, pathname === '/' ? '/index.html' : pathname);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 8001;
  createServer().listen(port, '0.0.0.0', () => {
    console.log(`AI Civilization 3D : http://0.0.0.0:${port}`);
  });
}
