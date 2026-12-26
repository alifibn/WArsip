/**
 * WArsip Desktop — manajemen proses backend lokal.
 *
 * Backend Node.js (Fastify + Baileys) dijalankan memakai runtime Node bawaan
 * Electron (`ELECTRON_RUN_AS_NODE=1`) sehingga pengguna tidak perlu memasang
 * Node.js terpisah. Bila sudah ada backend WArsip yang berjalan di port lokal
 * (mis. `npm run dev` di folder backend), proses itu dipakai ulang.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const RESULT_PREFIX = 'WARSIP_DB_RESULT ';
const BACKEND_SERVICE = 'warsip-backend';

/** Cek apakah port TCP bebas di 127.0.0.1. */
export function isPortFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => server.close(() => resolve(true)));
    server.listen(port, '127.0.0.1');
  });
}

/** Cari port bebas mulai dari `start` (fallback: port acak dari OS). */
export async function findFreePort(start, attempts = 40) {
  for (let port = start; port < start + attempts; port += 1) {
    if (await isPortFree(port)) return port;
  }
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/** Health check backend lokal: `GET http://127.0.0.1:{port}/api/health`. */
export async function checkBackendHealth(port, { timeoutMs = 1500 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/health`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data?.service === BACKEND_SERVICE ? data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Jalankan skrip backend dengan Node bawaan Electron, tunggu hasil JSON-nya. */
export function runBackendScript({ script, env, timeoutMs = 45000 }) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [script], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (payload) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(payload);
    };
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        /* proses sudah berhenti */
      }
      finish({ ok: false, error: 'Proses melebihi batas waktu.' });
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', (error) => finish({ ok: false, error: error.message }));
    child.on('close', () => {
      const line = stdout
        .split('\n')
        .reverse()
        .find((item) => item.startsWith(RESULT_PREFIX));
      if (line) {
        try {
          finish(JSON.parse(line.slice(RESULT_PREFIX.length)));
          return;
        } catch {
          /* jatuh ke error di bawah */
        }
      }
      finish({ ok: false, error: stderr.trim().split('\n').pop() || 'Proses inisialisasi database gagal.' });
    });
  });
}

/** Siapkan database MySQL lokal (CREATE DATABASE + schema.sql idempoten). */
export function initLocalDatabase({ backendDir, schemaFile, db }) {
  const script = path.join(backendDir, 'src', 'scripts', 'desktopDbInit.js');
  return runBackendScript({
    script,
    env: {
      WARSIP_SCHEMA_FILE: schemaFile,
      DB_HOST: db.dbHost,
      DB_PORT: String(db.dbPort),
      DB_USER: db.dbUser,
      DB_PASSWORD: db.dbPassword || '',
      DB_NAME: db.dbName,
    },
  });
}

/** Jalankan backend lokal; log ditulis ke `userData/logs/backend.log`. */
export function spawnLocalBackend({ backendDir, backendEntry, env, logFile }) {
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const out = fs.openSync(logFile, 'a');
  const child = spawn(process.execPath, [backendEntry], {
    cwd: backendDir,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', ...env },
    stdio: ['ignore', out, out],
    windowsHide: true,
  });
  child.on('exit', () => {
    try {
      fs.closeSync(out);
    } catch {
      /* sudah tertutup */
    }
  });
  return child;
}

/** Tunggu backend siap menerima request (polling health check). */
export async function waitForBackend(port, { timeoutMs = 40000, child = null, intervalMs = 400 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child && child.exitCode !== null) {
      throw new Error(`Backend lokal berhenti saat start (kode ${child.exitCode}). Periksa log backend.`);
    }
    const health = await checkBackendHealth(port, { timeoutMs: 1200 });
    if (health) return health;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  throw new Error('Backend lokal tidak merespons dalam batas waktu.');
}

/** Hentikan backend lokal dengan rapi. */
export function stopLocalBackend(child) {
  if (!child || child.exitCode !== null) return;
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true });
    } else {
      child.kill('SIGTERM');
      setTimeout(() => {
        if (child.exitCode === null) {
          try {
            child.kill('SIGKILL');
          } catch {
            /* sudah berhenti */
          }
        }
      }, 4000).unref?.();
    }
  } catch {
    /* abaikan */
  }
}
