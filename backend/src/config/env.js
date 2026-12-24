import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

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

  // Single admin (tanpa registrasi publik)
  adminUsername: (process.env.ADMIN_USERNAME || 'admin').trim(),
  adminPassword: process.env.ADMIN_PASSWORD || '',
  adminPasswordHash: process.env.ADMIN_PASSWORD_HASH || '',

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
export const THUMBNAIL_DIR = '.thumbnails';
export const INBOX_DIR = '.inbox';
export const MAX_FOLDER_DEPTH = 12;
