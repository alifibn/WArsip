import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { env, INBOX_DIR, THUMBNAIL_DIR } from '../config/env.js';
import { badRequest, conflict } from './errors.js';

const RESERVED_NAMES = new Set([
  'con', 'prn', 'aux', 'nul',
  'com1', 'com2', 'com3', 'com4', 'com5', 'com6', 'com7', 'com8', 'com9',
  'lpt1', 'lpt2', 'lpt3', 'lpt4', 'lpt5', 'lpt6', 'lpt7', 'lpt8', 'lpt9',
]);

/**
 * Membersihkan nama kategori / folder / file.
 * Menolak path traversal & karakter yang tidak valid di filesystem.
 */
export function sanitizeName(input, { label = 'Nama', maxLength = 120 } = {}) {
  if (typeof input !== 'string') throw badRequest(`${label} tidak valid`);
  let name = input.normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, ' ');
  name = name.replace(/[\\/:*?"<>|]/g, ' ');
  name = name.replace(/\s+/g, ' ').trim();
  name = name.replace(/^\.+/, '').replace(/[. ]+$/g, '').trim();
  if (!name || name === '.' || name === '..') throw badRequest(`${label} tidak boleh kosong`);
  if (RESERVED_NAMES.has(name.toLowerCase())) throw badRequest(`${label} "${name}" tidak diizinkan`);
  if (name.length > maxLength) throw badRequest(`${label} maksimal ${maxLength} karakter`);
  return name;
}

export function sanitizeFileName(input, label = 'Nama file') {
  return sanitizeName(input, { label, maxLength: 200 });
}

/** Ekstensi aman (lowercase, hanya .[a-z0-9]{1,10}); kosong jika tidak valid. */
export function safeExtension(fileName) {
  if (typeof fileName !== 'string') return '';
  const ext = path.extname(fileName.trim()).toLowerCase();
  return /^\.[a-z0-9]{1,10}$/.test(ext) ? ext : '';
}

/** Nama dasar file tanpa ekstensi (dot di tengah tetap dipertahankan). */
export function baseWithoutExtension(fileName) {
  const ext = safeExtension(fileName);
  return ext ? fileName.slice(0, -ext.length) : fileName;
}

/** Pastikan display name memiliki ekstensi asli file. */
export function ensureExtension(baseName, ext) {
  if (!ext) return baseName;
  return baseName.toLowerCase().endsWith(ext.toLowerCase()) ? baseName : `${baseName}${ext}`;
}

export function ensureStorageDirs() {
  for (const dir of [env.storageRoot, path.join(env.storageRoot, INBOX_DIR), path.join(env.storageRoot, THUMBNAIL_DIR)]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

/** Pastikan path absolut berada di dalam STORAGE_ROOT. */
export function ensureInsideStorage(targetPath) {
  const root = path.resolve(env.storageRoot);
  const resolved = path.resolve(targetPath);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) {
    throw badRequest('Path berada di luar folder penyimpanan');
  }
  return resolved;
}

/**
 * Bangun absolut path dari segmen nama (kategori, folder..., nama file).
 * Setiap segmen harus nama tunggal yang sudah disanitasi (tanpa '/', '\\', '..').
 */
export function storagePath(...segments) {
  const parts = segments.flat().filter((part) => part !== undefined && part !== null && part !== '');
  for (const part of parts) {
    if (typeof part !== 'string' || part === '.' || part === '..' || /[\\/\u0000]/.test(part)) {
      throw badRequest('Path tidak valid');
    }
  }
  return ensureInsideStorage(path.resolve(env.storageRoot, parts.join('/')));
}

/** Resolve relative_path yangtersimpan di database (boleh mengandung '/'). */
export function resolveStoredPath(relativePath) {
  if (typeof relativePath !== 'string' || !relativePath || relativePath.includes('\u0000')) {
    throw badRequest('Path tidak valid');
  }
  const normalized = relativePath.replace(/\\/g, '/');
  const segments = normalized.split('/');
  if (segments.some((segment) => segment === '..' || segment === '.' || segment === '')) {
    throw badRequest('Path tidak valid');
  }
  return ensureInsideStorage(path.resolve(env.storageRoot, normalized));
}

/** Path relatif (forward slash) terhadap STORAGE_ROOT. */
export function storageRelative(absPath) {
  const root = path.resolve(env.storageRoot);
  const resolved = ensureInsideStorage(absPath);
  return path.relative(root, resolved).split(path.sep).join('/');
}

export function thumbnailPath(fileName) {
  if (!/^[a-zA-Z0-9._-]+$/.test(fileName)) throw badRequest('Nama thumbnail tidak valid');
  return ensureInsideStorage(path.join(env.storageRoot, THUMBNAIL_DIR, fileName));
}

export function inboxPath(fileName) {
  if (typeof fileName !== 'string' || !fileName || /[\\/\u0000]/.test(fileName)) {
    throw badRequest('Nama file inbox tidak valid');
  }
  return ensureInsideStorage(path.join(env.storageRoot, INBOX_DIR, fileName));
}

/** Cari nama file unik di dalam direktori (menambahkan " (2)", " (3)", ...). */
export function uniqueFileName(directoryAbs, baseName, ext = '') {
  let candidate = `${baseName}${ext}`;
  let counter = 2;
  while (fs.existsSync(path.join(directoryAbs, candidate))) {
    candidate = `${baseName} (${counter})${ext}`;
    counter += 1;
    if (counter > 999) throw conflict('Terlalu banyak file dengan nama yang sama di folder ini');
  }
  return candidate;
}

export async function sha256File(absPath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(absPath);
    stream.on('error', reject);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

export async function pathExists(absPath) {
  try {
    await fsp.access(absPath);
    return true;
  } catch {
    return false;
  }
}

export async function safeUnlink(absPath) {
  if (!absPath) return;
  try {
    await fsp.rm(absPath, { force: true });
  } catch {
    /* abaikan error penghapusan file sementara */
  }
}

export function randomUuid() {
  return crypto.randomUUID();
}
