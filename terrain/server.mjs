// ============================================================
//  Terrain 3D — sable & herbe
//  Serveur web Node :
//  - sert les fichiers du jeu (index.html, main.js, vendor/…)
//  - expose /api/health pour le health check Render
//  Conçu pour évoluer : les routes /api/* sont prêtes à
//  accueillir de la logique backend pour la suite.
// ============================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Cache-Control': 'no-cache', ...headers });
  res.end(body);
}

function serveStatic(req, res, pathname) {
  // Remonter la cible dans ROOT et bloquer les évasions de chemin
  const filePath = path.resolve(ROOT, `.${decodeURIComponent(pathname)}`);
  if (!filePath.startsWith(ROOT + path.sep) && filePath !== ROOT) {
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
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
    });
    stream.pipe(res);
  });
}

export function createServer() {
  return http.createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');

    // Health check pour Render
    if (pathname === '/api/health') {
      return send(res, 200, JSON.stringify({ status: 'ok' }), {
        'Content-Type': 'application/json; charset=utf-8',
      });
    }

    // Info de build (commit, heure, fichiers) pour vérifier le déploiement
    if (pathname === '/api/info') {
      try {
        const info = fs.readFileSync(path.join(ROOT, 'build-info.json'), 'utf8');
        return send(res, 200, info, { 'Content-Type': 'application/json; charset=utf-8' });
      } catch {
        return send(res, 200, JSON.stringify({ status: 'ok', note: 'build-info.json absent' }), {
          'Content-Type': 'application/json; charset=utf-8',
        });
      }
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return send(res, 405, 'Method not allowed');
    }

    serveStatic(req, res, pathname === '/' ? '/index.html' : pathname);
  });
}

// Démarrage direct (`npm start`) : on écoute sur 0.0.0.0 et PORT.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 8000;
  createServer().listen(port, '0.0.0.0', () => {
    console.log(`Terrain 3D — sable & herbe: http://0.0.0.0:${port}`);
  });
}
