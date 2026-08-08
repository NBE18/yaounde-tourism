/* ════════════════════════════════════════════════════════════════
   Yaoundé Explorer — local development server
   ▸ Serves the static webapp (index.html, data/*.json, …)
   ▸ Delegates /api/* to the shared api-core (same code used by the
     Vercel serverless functions in api/)

   Run:  node server.js        (then open http://localhost:3000)
   ════════════════════════════════════════════════════════════════ */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { route } = require('./api-core');

const ROOT = __dirname;
const PORT = process.env.PORT || 3000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
};

function json(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

/* ── static files ────────────────────────────────────────────── */
function serveStatic(req, res, pathname) {
  let filePath = pathname === '/' ? '/index.html' : pathname;
  // prevent path traversal
  const resolved = path.normalize(path.join(ROOT, filePath));
  if (!resolved.startsWith(ROOT)) return json(res, 403, { error: 'forbidden' });

  fs.stat(resolved, (err, stat) => {
    if (err || !stat.isFile()) return json(res, 404, { error: 'not_found' });
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300',
    });
    fs.createReadStream(resolved).pipe(res);
  });
}

/* ── server ──────────────────────────────────────────────────── */
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const { pathname } = url;

  if (pathname.startsWith('/api/')) return route(req.method, req.url, req, res);

  return serveStatic(req, res, pathname);
});

server.listen(PORT, () => {
  console.log(`Yaoundé Explorer running at  http://localhost:${PORT}`);
});
