import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { execute, queryOne } from '../db/pool.js';
import { badRequest } from '../utils/errors.js';
import { logActivity } from './activityService.js';

/**
 * Autentikasi admin tunggal.
 * - Kredensial disimpan di tabel `users` (MySQL) dengan hash bcrypt.
 * - `.env` (ADMIN_USERNAME / ADMIN_PASSWORD / ADMIN_PASSWORD_HASH) hanya dipakai sebagai
 *   nilai awal (bootstrap) saat tabel `users` masih kosong.
 * - Perubahan password dari halaman Settings langsung disimpan ke MySQL tanpa restart server.
 */

let envHashCache = null;

function envPasswordHash() {
  if (envHashCache) return envHashCache;
  if (env.adminPasswordHash) envHashCache = env.adminPasswordHash;
  else if (env.adminPassword) envHashCache = bcrypt.hashSync(env.adminPassword, 10);
  return envHashCache;
}

export async function ensureAdminBootstrap() {
  try {
    const existing = await queryOne('SELECT id FROM users LIMIT 1');
    if (existing) return { seeded: false };

    const hash = envPasswordHash();
    if (!hash) {
      console.warn('[auth] ADMIN_PASSWORD / ADMIN_PASSWORD_HASH belum diatur — login admin tidak akan berhasil.');
      return { seeded: false };
    }
    await execute('INSERT IGNORE INTO users (username, password_hash, role) VALUES (?, ?, ?)', [
      env.adminUsername,
      hash,
      'admin',
    ]);
    return { seeded: true };
  } catch (error) {
    console.warn(`[auth] Gagal menyiapkan akun admin di database: ${error.message}`);
    return { seeded: false };
  }
}

function verifyAgainstEnv(username, password) {
  const hash = envPasswordHash();
  if (!hash) return false;
  const usernameOk = String(username || '').trim() === env.adminUsername;
  if (!usernameOk) return false;
  try {
    return bcrypt.compareSync(String(password || ''), hash);
  } catch {
    return false;
  }
}

/** Verifikasi kredensial admin: utamakan database MySQL, fallback ke .env bila DB belum siap. */
export async function verifyAdminCredentials(username, password) {
  const cleanUsername = String(username || '').trim();
  if (!cleanUsername || !password) return false;

  let row = null;
  let anyUser = null;
  try {
    row = await queryOne('SELECT username, password_hash FROM users WHERE username = ?', [cleanUsername]);
    if (!row) anyUser = await queryOne('SELECT id FROM users LIMIT 1');
  } catch {
    return verifyAgainstEnv(cleanUsername, password);
  }

  if (row?.password_hash) {
    try {
      return bcrypt.compareSync(String(password), row.password_hash);
    } catch {
      return false;
    }
  }
  if (anyUser) return false;
  return verifyAgainstEnv(cleanUsername, password);
}

export async function changeAdminPassword({ currentPassword, newPassword, actor = 'admin' }) {
  if (typeof currentPassword !== 'string' || !currentPassword) {
    throw badRequest('Password saat ini wajib diisi');
  }
  if (typeof newPassword !== 'string' || newPassword.length < 8) {
    throw badRequest('Password baru minimal 8 karakter');
  }
  if (newPassword.length > 200) throw badRequest('Password baru terlalu panjang');

  let row = null;
  try {
    row = await queryOne('SELECT id, username, password_hash FROM users WHERE username = ?', [env.adminUsername]);
  } catch {
    row = null;
  }

  if (row) {
    const matches = bcrypt.compareSync(String(currentPassword), row.password_hash);
    if (!matches) throw badRequest('Password saat ini tidak sesuai');
    const hash = await bcrypt.hash(newPassword, 10);
    await execute('UPDATE users SET password_hash = ? WHERE id = ?', [hash, row.id]);
  } else {
    if (!verifyAgainstEnv(env.adminUsername, currentPassword)) {
      throw badRequest('Password saat ini tidak sesuai');
    }
    const hash = await bcrypt.hash(newPassword, 10);
    await execute(
      `INSERT INTO users (username, password_hash, role) VALUES (?, ?, 'admin')
       ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash)`,
      [env.adminUsername, hash],
    );
  }

  await logActivity({
    type: 'password_changed',
    title: 'Password admin diperbarui',
    description: 'Perubahan disimpan terenkripsi (bcrypt) di database MySQL dan langsung aktif.',
    actor,
  });

  return { ok: true, username: env.adminUsername, updatedAt: new Date().toISOString() };
}
