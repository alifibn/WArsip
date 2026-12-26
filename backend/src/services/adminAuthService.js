import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { execute, queryOne } from '../db/pool.js';
import { badRequest, forbidden } from '../utils/errors.js';
import { logActivity } from './activityService.js';

/**
 * Autentikasi multi-user (admin & user biasa).
 * - Kredensial disimpan di tabel `users` (MySQL) dengan hash bcrypt.
 * - `.env` (ADMIN_USERNAME / ADMIN_PASSWORD / ADMIN_PASSWORD_HASH) hanya dipakai
 *   sebagai nilai awal (bootstrap) saat tabel `users` masih kosong.
 * - Role: `admin` (akses semua perusahaan & fitur admin) dan `user`
 *   (hanya perusahaan yang di-assign di `user_company_access`).
 * - Perubahan password dari halaman Settings langsung disimpan ke MySQL tanpa restart.
 */

let envHashCache = null;

function envPasswordHash() {
  if (envHashCache) return envHashCache;
  if (env.adminPasswordHash) envHashCache = env.adminPasswordHash;
  else if (env.adminPassword) envHashCache = bcrypt.hashSync(env.adminPassword, 10);
  return envHashCache;
}

/** Bentuk user yang aman dikirim ke client (tanpa password_hash). */
export function serializeSessionUser(row) {
  if (!row) return null;
  return {
    id: row.id ?? null,
    username: row.username,
    fullName: row.full_name ?? row.fullName ?? row.username,
    role: row.role === 'admin' ? 'admin' : 'user',
    whatsappNumber: row.whatsapp_number ?? row.whatsappNumber ?? null,
  };
}

/**
 * Pastikan akun admin awal tersedia & ber-role 'admin'.
 * Idempoten: bila sudah ada, hanya role/nama yang dilengkapi (password tidak disentuh).
 */
export async function ensureAdminBootstrap() {
  try {
    const existing = await queryOne('SELECT id, username, role, full_name FROM users WHERE username = ?', [
      env.adminUsername,
    ]);

    if (existing) {
      const patch = [];
      const params = [];
      if (existing.role !== 'admin') {
        patch.push('role = ?');
        params.push('admin');
      }
      if (!existing.full_name) {
        patch.push('full_name = ?');
        params.push('Administrator');
      }
      if (patch.length) {
        params.push(existing.id);
        await execute(`UPDATE users SET ${patch.join(', ')} WHERE id = ?`, params);
        console.info('[auth] Akun admin awal dinormalisasi (role = admin).');
      }
      return { seeded: false, normalized: patch.length > 0 };
    }

    const anyUser = await queryOne('SELECT id FROM users LIMIT 1');
    if (anyUser) return { seeded: false };

    const hash = envPasswordHash();
    if (!hash) {
      console.warn('[auth] ADMIN_PASSWORD / ADMIN_PASSWORD_HASH belum diatur — login admin tidak akan berhasil.');
      return { seeded: false };
    }
    await execute(
      'INSERT IGNORE INTO users (username, password_hash, full_name, role, is_active) VALUES (?, ?, ?, ?, 1)',
      [env.adminUsername, hash, 'Administrator', 'admin'],
    );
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

/**
 * Verifikasi kredensial user (admin maupun user biasa).
 * Mengembalikan objek user (tanpa password_hash) bila valid, atau `null`.
 */
export async function authenticateUser(username, password) {
  const cleanUsername = String(username || '').trim();
  if (!cleanUsername || !password) return null;

  let row = null;
  let anyUser = null;
  try {
    row = await queryOne(
      `SELECT id, username, password_hash, full_name, role, whatsapp_number, is_active
         FROM users WHERE username = ?`,
      [cleanUsername],
    );
    if (!row) anyUser = await queryOne('SELECT id FROM users LIMIT 1');
  } catch {
    // DB belum siap → fallback ke kredensial bootstrap .env (admin saja).
    if (!verifyAgainstEnv(cleanUsername, password)) return null;
    return {
      id: null,
      username: env.adminUsername,
      full_name: 'Administrator',
      role: 'admin',
      whatsapp_number: null,
      is_active: 1,
    };
  }

  if (row?.password_hash) {
    let matches = false;
    try {
      matches = bcrypt.compareSync(String(password), row.password_hash);
    } catch {
      matches = false;
    }
    if (!matches) return null;
    if (!Number(row.is_active)) throw forbidden('Akun Anda dinonaktifkan. Hubungi admin WArsip.');
    return row;
  }
  if (anyUser) return null;

  if (!verifyAgainstEnv(cleanUsername, password)) return null;
  return {
    id: null,
    username: env.adminUsername,
    full_name: 'Administrator',
    role: 'admin',
    whatsapp_number: null,
    is_active: 1,
  };
}


/** Backward-compatible: verifikasi kredensial admin (dipakai skrip/legacy). */
export async function verifyAdminCredentials(username, password) {
  try {
    return Boolean(await authenticateUser(username, password));
  } catch {
    return false;
  }
}

/**
 * Ubah password milik user yang sedang login (admin maupun user biasa).
 * `userId` boleh null untuk akun bootstrap .env (belum tercatat di MySQL).
 */
export async function changePasswordForUser({ userId, username, currentPassword, newPassword, actor = 'user' }) {
  if (typeof currentPassword !== 'string' || !currentPassword) {
    throw badRequest('Password saat ini wajib diisi');
  }
  if (typeof newPassword !== 'string' || newPassword.length < 8) {
    throw badRequest('Password baru minimal 8 karakter');
  }
  if (newPassword.length > 200) throw badRequest('Password baru terlalu panjang');
  if (newPassword === currentPassword) throw badRequest('Password baru harus berbeda dari password saat ini');

  let row = null;
  try {
    row = userId
      ? await queryOne('SELECT id, username, password_hash FROM users WHERE id = ?', [Number(userId)])
      : await queryOne('SELECT id, username, password_hash FROM users WHERE username = ?', [
          username || env.adminUsername,
        ]);
  } catch {
    row = null;
  }

  if (row) {
    const matches = bcrypt.compareSync(String(currentPassword), row.password_hash);
    if (!matches) throw badRequest('Password saat ini tidak sesuai');
    const hash = await bcrypt.hash(newPassword, 10);
    await execute('UPDATE users SET password_hash = ? WHERE id = ?', [hash, row.id]);
  } else {
    if (!verifyAgainstEnv(username || env.adminUsername, currentPassword)) {
      throw badRequest('Password saat ini tidak sesuai');
    }
    const hash = await bcrypt.hash(newPassword, 10);
    await execute(
      `INSERT INTO users (username, password_hash, full_name, role, is_active)
       VALUES (?, ?, 'Administrator', 'admin', 1)
       ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash)`,
      [username || env.adminUsername, hash],
    );
  }

  await logActivity({
    type: 'password_changed',
    title: 'Password akun diperbarui',
    description: 'Perubahan disimpan terenkripsi (bcrypt) di database MySQL dan langsung aktif.',
    actor,
  });

  return { ok: true, username: row?.username || username || env.adminUsername, updatedAt: new Date().toISOString() };
}

/** Backward-compatible: ubah password admin bootstrap (.env ADMIN_USERNAME). */
export async function changeAdminPassword({ currentPassword, newPassword, actor = 'admin' }) {
  return changePasswordForUser({
    userId: null,
    username: env.adminUsername,
    currentPassword,
    newPassword,
    actor,
  });
}

