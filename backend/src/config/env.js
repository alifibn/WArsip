import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { normalizePhoneNumber } from '../utils/phone.js';

const currentDir = path.dirname(fileURLToPath(import.meta.url));

/** Root folder backend/ dan root proyek WArsip/ */
export const BACKEND_ROOT = path.resolve(currentDir, '../..');
export const PROJECT_ROOT = path.resolve(BACKEND_ROOT, '..');

dotenv.config({ path: path.join(BACKEND_ROOT, '.env'), quiet: true });

function int(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function bool(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(raw).toLowerCase());
}

function list(name, fallback = []) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const items = String(raw)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return items.length ? items : fallback;
}

const isProd = (process.env.NODE_ENV || 'development') === 'production';
const jwtSecret = process.env.JWT_SECRET || '';

if (isProd && jwtSecret.length < 32) {
  throw new Error('JWT_SECRET wajib diisi minimal 32 karakter saat NODE_ENV=production');
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd,
  host: process.env.HOST || '127.0.0.1',
  port: int('PORT', 3333),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:8888',
  // CLIENT_ORIGIN boleh berisi beberapa origin dipisah koma (produksi: apex + www).
  clientOrigins: list('CLIENT_ORIGIN', ['http://localhost:8888']),
  // Di belakang Nginx/Cloudflare — wajib agar IP asli & protokol HTTPS terbaca.
  trustProxy: bool('TRUST_PROXY', isProd),
  // Base path publik API untuk URL aset yang dikirim ke frontend (mis. '/app/warsip/api').
  apiBasePath: (process.env.API_BASE_PATH || '/api').replace(/\/+$/, '') || '/api',

  // Single admin (tanpa registrasi publik)
  adminUsername: (process.env.ADMIN_USERNAME || 'admin').trim(),
  adminPassword: process.env.ADMIN_PASSWORD || '',
  adminPasswordHash: process.env.ADMIN_PASSWORD_HASH || '',

  // Nomor WhatsApp utama Admin / Super Admin bot (OPSIONAL).
  // Sengaja dibaca dari `.env` agar tidak ada nomor pribadi yang di-hardcode
  // di repositori. Bila kosong → fitur khusus "nomor utama" dinonaktifkan;
  // akses penuh Admin tetap berjalan lewat tabel `user_whatsapp_numbers`.
  primaryWhatsappNumber: normalizePhoneNumber(process.env.PRIMARY_WHATSAPP_NUMBER || ''),

  // JWT & cookie
  jwtSecret: jwtSecret || 'warsip-development-only-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  cookieSecure: bool('COOKIE_SECURE', false),

  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: int('DB_PORT', 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'warsip',
    connectionLimit: int('DB_CONNECTION_LIMIT', 10),
  },

  python: {
    url: (process.env.PYTHON_SERVICE_URL || 'http://127.0.0.1:4444').replace(/\/+$/, ''),
    key: process.env.PYTHON_SERVICE_KEY || '',
  },

  storageRoot: path.resolve(BACKEND_ROOT, process.env.STORAGE_ROOT || '../storage'),
  whatsappAuthDir: path.resolve(BACKEND_ROOT, process.env.WHATSAPP_AUTH_DIR || './auth_info'),

  botMaxFileSizeMb: int('BOT_MAX_FILE_SIZE_MB', 50),
  botSessionTimeoutSeconds: int('BOT_SESSION_TIMEOUT_SECONDS', 60),

  // Log khusus WhatsApp Bot: `info` (default) atau `debug` untuk diagnosis Baileys.
  whatsappLogLevel: process.env.WHATSAPP_LOG_LEVEL || 'info',

  logLevel: process.env.LOG_LEVEL || 'info',
};

export const AUTH_COOKIE = 'warsip_token';
export const SERVICE_NAME = 'warsip-backend';
export const SERVICE_VERSION = '1.0.0';
// Origin yang diizinkan untuk CORS + handshake Socket.IO (produksi maupun dev lokal).
export const corsOrigins = [...new Set([...env.clientOrigins, 'http://localhost:8888', 'http://127.0.0.1:8888'])];
export const THUMBNAIL_DIR = '.thumbnails';
export const INBOX_DIR = '.inbox';
// Kedalaman subfolder rekursif praktis tanpa batas (dibatasi hanya sebagai pengaman).
export const MAX_FOLDER_DEPTH = 32;
