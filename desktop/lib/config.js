/**
 * WArsip Desktop — penyimpanan konfigurasi lokal.
 *
 * Semua konfigurasi (mode koneksi, URL server remote, kredensial MySQL lokal)
 * disimpan di `app.getPath('userData')/config.json`. Password dienkripsi dengan
 * `safeStorage` (Keychain di macOS / DPAPI di Windows) bila tersedia.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { app, safeStorage } from 'electron';

const CONFIG_FILE = 'config.json';

export const DEFAULT_LOCAL = {
  dbHost: '127.0.0.1',
  dbPort: 3306,
  dbUser: 'root',
  dbName: 'warsip',
  adminUsername: 'admin',
};

export const DEFAULT_BACKEND_PORT = 3333;
export const DEFAULT_APP_PORT = 43100;

export function configPath() {
  return path.join(app.getPath('userData'), CONFIG_FILE);
}

/** Path data lokal (storage arsip, sesi WhatsApp, log) — semuanya di userData. */
export function localPaths() {
  const base = app.getPath('userData');
  return {
    userData: base,
    storage: path.join(base, 'storage'),
    whatsappAuth: path.join(base, 'whatsapp-auth'),
    logs: path.join(base, 'logs'),
  };
}

function hasAsyncSafeStorage() {
  return typeof safeStorage.isAsyncEncryptionAvailable === 'function';
}

async function encryptionAvailable() {
  try {
    if (hasAsyncSafeStorage()) return await safeStorage.isAsyncEncryptionAvailable();
    return safeStorage.isEncryptionAvailable();
  } catch {
    return false;
  }
}

async function encryptSecret(value) {
  if (!value) return '';
  try {
    if (await encryptionAvailable()) {
      const encrypted = hasAsyncSafeStorage()
        ? await safeStorage.encryptStringAsync(String(value))
        : safeStorage.encryptString(String(value));
      return `enc:${encrypted.toString('base64')}`;
    }
  } catch {
    /* fallback ke base64 di bawah */
  }
  return `b64:${Buffer.from(String(value), 'utf8').toString('base64')}`;
}

async function decryptSecret(value) {
  if (!value) return '';
  if (typeof value !== 'string') return '';
  try {
    if (value.startsWith('enc:')) {
      const buffer = Buffer.from(value.slice(4), 'base64');
      if (hasAsyncSafeStorage()) {
        const { result } = await safeStorage.decryptStringAsync(buffer);
        return result;
      }
      return safeStorage.decryptString(buffer);
    }
    if (value.startsWith('b64:')) {
      return Buffer.from(value.slice(4), 'base64').toString('utf8');
    }
  } catch {
    return '';
  }
  return value;
}

/** Baca konfigurasi (nilai rahasia sudah didekripsi untuk dipakai di memori). */
export async function loadConfig() {
  let raw = {};
  try {
    raw = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
  } catch {
    raw = {};
  }
  const rawLocal = raw && typeof raw.local === 'object' && raw.local ? raw.local : {};
  return {
    mode: raw.mode === 'local' || raw.mode === 'remote' ? raw.mode : null,
    remoteUrl: typeof raw.remoteUrl === 'string' ? raw.remoteUrl : '',
    local: {
      dbHost: rawLocal.dbHost || DEFAULT_LOCAL.dbHost,
      dbPort: Number(rawLocal.dbPort) || DEFAULT_LOCAL.dbPort,
      dbUser: rawLocal.dbUser || DEFAULT_LOCAL.dbUser,
      dbName: rawLocal.dbName || DEFAULT_LOCAL.dbName,
      dbPassword: await decryptSecret(rawLocal.dbPassword),
      adminUsername: rawLocal.adminUsername || DEFAULT_LOCAL.adminUsername,
      adminPassword: await decryptSecret(rawLocal.adminPassword),
    },
    jwtSecret: typeof raw.jwtSecret === 'string' ? raw.jwtSecret : '',
    appPort: Number(raw.appPort) || 0,
    backendPort: Number(raw.backendPort) || DEFAULT_BACKEND_PORT,
  };
}

/** Tulis konfigurasi (rahasia dienkripsi, file 0600, tulis atomik). */
export async function saveConfig(config) {
  const payload = {
    mode: config.mode || null,
    remoteUrl: config.remoteUrl || '',
    local: {
      dbHost: config.local.dbHost,
      dbPort: Number(config.local.dbPort) || DEFAULT_LOCAL.dbPort,
      dbUser: config.local.dbUser,
      dbName: config.local.dbName,
      dbPassword: await encryptSecret(config.local.dbPassword),
      adminUsername: config.local.adminUsername || DEFAULT_LOCAL.adminUsername,
      adminPassword: await encryptSecret(config.local.adminPassword),
    },
    jwtSecret: config.jwtSecret || '',
    appPort: Number(config.appPort) || 0,
    backendPort: Number(config.backendPort) || DEFAULT_BACKEND_PORT,
  };
  const target = configPath();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, target);
  return payload;
}

/** JWT secret lokal (dibuat sekali, dipakai backend desktop). */
export function ensureJwtSecret(config) {
  if (!config.jwtSecret || config.jwtSecret.length < 32) {
    config.jwtSecret = crypto.randomBytes(48).toString('hex');
  }
  return config.jwtSecret;
}
