/**
 * WArsip Desktop — server lokal (Mode Lokal).
 *
 * Menyajikan frontend hasil build (`frontend/dist-desktop`) pada origin
 * `http://127.0.0.1:{port}` dan mem-proxy `/api/*` + `/socket.io/*` ke backend
 * lokal, sehingga cookie sesi HttpOnly & Socket.IO berjalan same-origin tanpa
 * perlu mengubah backend maupun build web.
 */
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';

const MIME_TYPES = {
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
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

function sendFile(res, filePath, stat, method) {
  const ext = path.extname(filePath).toLowerCase();
  const headers = {
    'content-type': MIME_TYPES[ext] || 'application/octet-stream',
    'content-length': stat.size,
    'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
  };
  res.writeHead(200, headers);
  if (method === 'HEAD') {
    res.end();
    return;
  }
  // Stream manual agar file besar tidak dibaca penuh ke memori.
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => res.end());
  stream.pipe(res);
}

async function serveStatic(req, res, staticDir) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Method not allowed');
    return;
  }

  let pathname = '/';
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
  } catch {
    pathname = '/';
  }
  if (pathname === '/') pathname = '/index.html';

  const resolved = path.resolve(staticDir, `.${pathname}`);
  if (resolved !== staticDir && !resolved.startsWith(`${staticDir}${path.sep}`)) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  try {
    const stat = await fsp.stat(resolved);
    if (stat.isFile()) {
      sendFile(res, resolved, stat, req.method);
      return;
    }
  } catch {
    /* file tidak ada → lanjut ke fallback SPA */
  }

  // Fallback SPA: rute tanpa ekstensi (mis. /login, /arsip, /dokumen) → index.html
  if (!path.extname(pathname)) {
    const indexFile = path.join(staticDir, 'index.html');
    try {
      const stat = await fsp.stat(indexFile);
      sendFile(res, indexFile, stat, req.method);
      return;
    } catch {
      /* index.html belum dibuild */
    }
  }

  res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('Not found');
}

function proxyHttp(req, res, backendPort) {
  const proxyReq = http.request(
    {
      host: '127.0.0.1',
      port: backendPort,
      method: req.method,
      path: req.url,
      headers: { ...req.headers, host: `127.0.0.1:${backendPort}` },
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    },
  );
  proxyReq.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(502, { 'content-type': 'application/json; charset=utf-8' });
    }
    res.end(JSON.stringify({ error: 'Backend lokal tidak dapat dihubungi.', code: 'BACKEND_OFFLINE' }));
  });
  req.on('aborted', () => proxyReq.destroy());
  req.pipe(proxyReq);
}

/** Proxy WebSocket untuk handshake Socket.IO (`/socket.io/...`). */
function proxyUpgrade(req, clientSocket, head, backendPort) {
  if (!req.url || !req.url.startsWith('/socket.io')) {
    clientSocket.destroy();
    return;
  }
  const upstream = net.connect(backendPort, '127.0.0.1', () => {
    const headers = { ...req.headers, host: `127.0.0.1:${backendPort}` };
    let raw = `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n`;
    for (const [key, value] of Object.entries(headers)) {
      if (Array.isArray(value)) {
        for (const item of value) raw += `${key}: ${item}\r\n`;
      } else if (value !== undefined) {
        raw += `${key}: ${value}\r\n`;
      }
    }
    raw += '\r\n';
    upstream.write(raw);
    if (head && head.length) upstream.write(head);
    upstream.pipe(clientSocket);
    clientSocket.pipe(upstream);
  });
  upstream.on('error', () => clientSocket.destroy());
  clientSocket.on('error', () => upstream.destroy());
}

/**
 * Jalankan server lokal (static + proxy).
 * @returns {Promise<{ server: import('node:http').Server, port: number, origin: string }>}
 */
export function startLocalServer({ staticDir, backendPort, port }) {
  const server = http.createServer((req, res) => {
    let pathname = '/';
    try {
      pathname = new URL(req.url, 'http://127.0.0.1').pathname;
    } catch {
      pathname = '/';
    }
    // API & Socket.IO (polling transport) → backend lokal.
    if (pathname === '/api' || pathname.startsWith('/api/') || pathname.startsWith('/socket.io')) {
      proxyHttp(req, res, backendPort);
      return;
    }
    serveStatic(req, res, staticDir).catch(() => {
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Internal error');
    });
  });
  server.on('upgrade', (req, socket, head) => proxyUpgrade(req, socket, head, backendPort));

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const actualPort = server.address().port;
      resolve({ server, port: actualPort, origin: `http://127.0.0.1:${actualPort}` });
    });
  });
}
