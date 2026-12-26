import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { execute, query, queryOne } from '../db/pool.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import { normalizePhoneNumber } from '../utils/phone.js';
import { serializeDate } from '../utils/validate.js';
import { logActivity } from './activityService.js';

/**
 * WArsip — Access Control (RBAC) & Whitelist WhatsApp per perusahaan.
 *
 * Model izin:
 *  - `role = 'admin'` → akses ke SEMUA perusahaan (getAllowedCompanyIds → null).
 *  - `role = 'user'`  → hanya perusahaan pada tabel `user_company_access`.
 *  - Bot WhatsApp     → nomor pada `company_whatsapp_whitelist` (per perusahaan)
 *                       digabung dengan `user_company_access` milik user aktif
 *                       yang nomornya terdaftar di `user_whatsapp_numbers`.
 *  - Nomor utama Admin (Super Admin bot) bersifat OPSIONAL dan dibaca dari
 *    `.env` (`PRIMARY_WHATSAPP_NUMBER`) — tidak ada nomor pribadi di kode.
 */

/** Nomor utama Admin/Super Admin bot dari `.env` (`null` bila tidak diset). */
export const PRIMARY_WHATSAPP_NUMBER = env.primaryWhatsappNumber || null;
export const PRIMARY_COMPANY_NAME = 'PT. Ayalna Inovasi Group';
export const PRIMARY_WHITELIST_LABEL = 'Authorized Primary';

/** Pesan seragam untuk penolakan akses perusahaan (HTTP 403). */
export const ACCESS_DENIED_MESSAGE = 'Anda tidak memiliki akses ke perusahaan ini.';

export const ALLOWED_ROLES = ['admin', 'user'];

/* ------------------------------------------------------------------ */
/* Scope akses (dipakai seluruh route data)                            */
/* ------------------------------------------------------------------ */

export function isAdminUser(user) {
  return user?.role === 'admin';
}

/**
 * Daftar company_id yang boleh diakses user.
 *  - admin → `null` (tanpa batas / semua perusahaan).
 *  - user  → array company_id (bisa kosong → tidak ada akses).
 */
export async function getAllowedCompanyIds(user) {
  if (!user) return [];
  if (isAdminUser(user)) return null;
  if (!user.id) return [];
  const rows = await query('SELECT company_id FROM user_company_access WHERE user_id = ?', [user.id]);
  return rows.map((row) => Number(row.company_id)).filter((id) => Number.isInteger(id) && id > 0);
}

/** Scope akses per-request (di-cache agar tidak query berulang). */
export async function getRequestScope(request) {
  if (request?.accessScope) return request.accessScope;
  const allowedCompanyIds = await getAllowedCompanyIds(request?.user);
  const scope = {
    user: request?.user || null,
    allowedCompanyIds,
    unrestricted: allowedCompanyIds === null,
  };
  if (request) request.accessScope = scope;
  return scope;
}

/** Lempar 403 bila perusahaan tidak termasuk dalam scope. */
export function assertCompanyAccess(scope, companyId, message = ACCESS_DENIED_MESSAGE) {
  const allowed = scope?.allowedCompanyIds ?? null;
  if (allowed === null) return true; // admin → semua perusahaan
  const id = Number(companyId);
  if (!Number.isInteger(id) || id < 1 || !allowed.map(Number).includes(id)) throw forbidden(message);
  return true;
}

/** Apakah scope tidak punya perusahaan sama sekali (user tanpa assign)? */
export function isEmptyScope(scope) {
  return Array.isArray(scope?.allowedCompanyIds) && scope.allowedCompanyIds.length === 0;
}

/** Saring array baris berdasarkan company_id miliknya. */
export function filterByAllowed(rows, scope, keyFn = (row) => row.companyId ?? row.company_id) {
  const allowed = scope?.allowedCompanyIds ?? null;
  if (!Array.isArray(rows)) return [];
  if (allowed === null) return rows;
  const set = new Set(allowed.map(Number));
  return rows.filter((row) => set.has(Number(keyFn(row))));
}

/** Klausa SQL aman untuk memfilter kolom company (null bila admin = tanpa batas). */
export function companyScopeClause(scope, column = 'f.company_id') {
  const allowed = scope?.allowedCompanyIds ?? null;
  if (allowed === null) return null;
  const ids = allowed.map(Number).filter((id) => Number.isInteger(id) && id > 0);
  if (!ids.length) return { sql: '1 = 0', params: [] };
  return { sql: `${column} IN (${ids.map(() => '?').join(', ')})`, params: ids };
}

/* ------------------------------------------------------------------ */
/* Whitelist WhatsApp per perusahaan                                   */
/* ------------------------------------------------------------------ */

/**
 * Nomor Super Admin bot untuk penanda UI.
 * Sumber: `.env` (`PRIMARY_WHATSAPP_NUMBER`) bila diisi, atau nomor default
 * milik akun admin aktif di `user_whatsapp_numbers`.
 */
async function resolveSuperAdminNumber() {
  if (PRIMARY_WHATSAPP_NUMBER) return PRIMARY_WHATSAPP_NUMBER;
  const row = await queryOne(
    `SELECT n.phone_number
       FROM user_whatsapp_numbers n
       JOIN users u ON u.id = n.user_id
      WHERE u.role = 'admin' AND u.is_active = 1 AND n.is_default = 1
      ORDER BY u.id ASC, n.id ASC
      LIMIT 1`,
  );
  return row?.phone_number || null;
}

function serializeWhitelistRow(row, superAdminNumber = PRIMARY_WHATSAPP_NUMBER) {
  return {
    id: row.id,
    companyId: row.company_id,
    companyName: row.company_name ?? null,
    companyShortName: row.company_short_name ?? null,
    phoneNumber: row.phone_number,
    label: row.label ?? null,
    isPrimaryNumber: Boolean(superAdminNumber) && row.phone_number === superAdminNumber,
    createdAt: serializeDate(row.created_at),
  };
}

export async function listWhatsappWhitelist({ companyId = null } = {}) {
  const params = [];
  let where = '';
  if (companyId) {
    where = 'WHERE w.company_id = ?';
    params.push(Number(companyId));
  }
  const [rows, superAdminNumber] = await Promise.all([
    query(
      `SELECT w.id, w.company_id, w.phone_number, w.label, w.created_at,
              c.name AS company_name, c.short_name AS company_short_name
         FROM company_whatsapp_whitelist w
         JOIN companies c ON c.id = w.company_id
         ${where}
        ORDER BY c.sort_order ASC, c.id ASC, w.phone_number ASC`,
      params,
    ),
    resolveSuperAdminNumber(),
  ]);
  return rows.map((row) => serializeWhitelistRow(row, superAdminNumber));
}

export async function addWhatsappWhitelist({ companyId, phoneNumber, label = null, actor = 'admin' }) {
  const id = Number(companyId);
  if (!Number.isInteger(id) || id < 1) throw badRequest('Perusahaan wajib dipilih');
  const company = await queryOne('SELECT id, name FROM companies WHERE id = ?', [id]);
  if (!company) throw notFound('Perusahaan tidak ditemukan');

  const phone = normalizePhoneNumber(phoneNumber);
  if (!phone) throw badRequest('Nomor WhatsApp tidak valid. Contoh format: 08123456789 atau 628123456789');

  const cleanLabel = label ? String(label).trim().slice(0, 100) || null : null;
  const existing = await queryOne(
    'SELECT id FROM company_whatsapp_whitelist WHERE company_id = ? AND phone_number = ?',
    [company.id, phone],
  );
  if (existing) throw conflict(`Nomor ${phone} sudah ada di whitelist ${company.name}`);

  const result = await execute(
    'INSERT INTO company_whatsapp_whitelist (company_id, phone_number, label) VALUES (?, ?, ?)',
    [company.id, phone, cleanLabel],
  );

  await logActivity({
    type: 'whatsapp_whitelist_added',
    title: `Whitelist WhatsApp ditambah: ${phone}`,
    description: `Perusahaan: ${company.name}${cleanLabel ? ` · ${cleanLabel}` : ''}`,
    actor,
    meta: { companyId: company.id, phoneNumber: phone },
  });

  return serializeWhitelistRow(
    {
      id: result.insertId,
      company_id: company.id,
      company_name: company.name,
      phone_number: phone,
      label: cleanLabel,
      created_at: new Date(),
    },
    await resolveSuperAdminNumber(),
  );
}

export async function removeWhatsappWhitelist({ id, actor = 'admin' }) {
  const row = await queryOne(
    `SELECT w.id, w.company_id, w.phone_number, w.label, c.name AS company_name
       FROM company_whatsapp_whitelist w
       JOIN companies c ON c.id = w.company_id
      WHERE w.id = ?`,
    [Number(id)],
  );
  if (!row) throw notFound('Entri whitelist tidak ditemukan');

  await execute('DELETE FROM company_whatsapp_whitelist WHERE id = ?', [row.id]);

  await logActivity({
    type: 'whatsapp_whitelist_removed',
    title: `Whitelist WhatsApp dihapus: ${row.phone_number}`,
    description: `Perusahaan: ${row.company_name}`,
    actor,
    meta: { companyId: row.company_id, phoneNumber: row.phone_number },
  });

  return { id: row.id, phoneNumber: row.phone_number, companyId: row.company_id, companyName: row.company_name };
}

/**
 * Seed idempoten whitelist default (PT. Ayalna Inovasi Group → nomor utama Admin).
 * Hanya berjalan bila `PRIMARY_WHATSAPP_NUMBER` diisi di `.env`; tidak pernah
 * menimpa data lain dan tidak menambah nomor apa pun saat fitur ini nonaktif.
 */
export async function ensurePrimaryWhitelistSeed({ actor = 'system' } = {}) {
  if (!PRIMARY_WHATSAPP_NUMBER) return { seeded: false, skipped: true };
  const company = await queryOne('SELECT id, name FROM companies WHERE LOWER(name) = LOWER(?) LIMIT 1', [
    PRIMARY_COMPANY_NAME,
  ]);
  if (!company) return { seeded: false };
  const existing = await queryOne(
    'SELECT id FROM company_whatsapp_whitelist WHERE company_id = ? AND phone_number = ?',
    [company.id, PRIMARY_WHATSAPP_NUMBER],
  );
  if (existing) return { seeded: false, companyId: company.id };
  await execute(
    'INSERT IGNORE INTO company_whatsapp_whitelist (company_id, phone_number, label) VALUES (?, ?, ?)',
    [company.id, PRIMARY_WHATSAPP_NUMBER, PRIMARY_WHITELIST_LABEL],
  );
  await logActivity({
    type: 'whatsapp_whitelist_added',
    title: `Whitelist default ditambahkan: ${PRIMARY_WHATSAPP_NUMBER}`,
    description: `Perusahaan: ${company.name} (Authorized Primary)`,
    actor,
    meta: { companyId: company.id, phoneNumber: PRIMARY_WHATSAPP_NUMBER, seeded: true },
  });
  return { seeded: true, companyId: company.id };
}

/* ------------------------------------------------------------------ */
/* Akses bot WhatsApp berdasarkan nomor pengirim                       */
/* ------------------------------------------------------------------ */

/** Batas maksimal nomor WhatsApp per akun (dashboard: /account). */
export const MAX_WHATSAPP_NUMBERS_PER_USER = 5;

/**
 * Log pengecekan akses bot WhatsApp.
 *
 * - **Penolakan akses** dicatat dalam satu baris ringkas (JID, nomor, sumber,
 *   jumlah perusahaan) agar operator bisa menelusuri insiden whitelist tanpa
 *   membanjiri log.
 * - **Detail penuh** (baris nomor yang cocok, whitelist, daftar user) hanya
 *   dicetak saat `WA_ACCESS_DEBUG=1|true|yes|on` — default produksi tetap bersih.
 */
function logWhatsappAccessCheck(detail, { force = false, reason = null } = {}) {
  const flag = String(process.env.WA_ACCESS_DEBUG ?? '').trim().toLowerCase();
  const debug = ['1', 'true', 'yes', 'on'].includes(flag);

  if (!debug) {
    if (!force) return;
    const allowed = detail.allowedCompanyIds;
    const compact = {
      at: new Date().toISOString(),
      remoteJid: detail.remoteJid ?? null,
      phone: detail.phone ?? null,
      phoneSource: detail.phoneSource ?? null,
      isAdmin: detail.isAdmin ?? false,
      allowed: Array.isArray(allowed) ? allowed.length : allowed ?? null,
      ...(reason ? { reason } : {}),
    };
    console.log(`[WA-ACCESS-CHECK] ${JSON.stringify(compact)}`);
    return;
  }

  const payload = { at: new Date().toISOString(), ...detail, ...(reason ? { reason } : {}) };
  console.log(`[WA-ACCESS-CHECK] ${JSON.stringify(payload)}`);
}

/**
 * Tentukan perusahaan yang boleh diakses sebuah nomor WhatsApp.
 *
 * Sumber izin (semua dibaca REAL-TIME dari MySQL — tanpa cache RAM):
 *  1. `user_whatsapp_numbers` → user AKTIF pemilik nomor:
 *     - role `admin` → semua perusahaan (`allowedCompanyIds = null`, `isAdmin = true`)
 *     - role `user`  → union `user_company_access` miliknya
 *  2. `users.whatsapp_number` (kolom lama, tetap dihormati sebagai cadangan)
 *  3. `company_whatsapp_whitelist.phone_number = <nomor>` (nomor eksternal per PT)
 *
 * Nomor utama Admin selalu Super Admin bot (semua perusahaan).
 * Nomor yang tidak terdaftar di mana pun → `allowedCompanyIds = []`.
 *
 * @param {string|null} phoneInput Nomor / JID / hasil `resolveSenderPhone()`.
 * @param {{ remoteJid?: string|null, lid?: string|null, phoneSource?: string|null }} [meta]
 *        Konteks tambahan untuk log `[WA-ACCESS-CHECK]`.
 * @returns {Promise<{ phone: string|null, isPrimaryAdmin: boolean, isAdmin: boolean, allowedCompanyIds: number[]|null }>}
 */
export async function resolveWhatsappAccess(phoneInput, meta = {}) {
  const phone = normalizePhoneNumber(phoneInput);
  const debugBase = {
    remoteJid: meta.remoteJid ?? null,
    lid: meta.lid ?? null,
    phoneSource: meta.phoneSource ?? null,
    phoneInput: phoneInput === null || phoneInput === undefined ? null : String(phoneInput),
    phone: phone || null,
  };

  if (!phone) {
    logWhatsappAccessCheck(
      {
        ...debugBase,
        matchedNumbers: [],
        matchedLegacyUsers: [],
        whitelistCompanyIds: [],
        userIds: [],
        isAdmin: false,
        isPrimaryAdmin: false,
        allowedCompanyIds: [],
      },
      { force: true, reason: 'nomor pengirim tidak dapat dinormalkan (JID LID belum terpetakan ke PN?)' },
    );
    return { phone: null, isPrimaryAdmin: false, isAdmin: false, allowedCompanyIds: [] };
  }

  if (PRIMARY_WHATSAPP_NUMBER && phone === PRIMARY_WHATSAPP_NUMBER) {
    logWhatsappAccessCheck({ ...debugBase, isPrimaryAdmin: true, isAdmin: true, allowedCompanyIds: 'ALL (nomor utama Admin)' });
    return { phone, isPrimaryAdmin: true, isAdmin: true, allowedCompanyIds: null };
  }

  // Ketiga sumber izin dibaca langsung dari MySQL pada setiap pesan masuk.
  // `TRIM()` menjaga pencocokan tetap benar bila ada spasi tersembunyi.
  const [numberRows, legacyRows, whitelistRows] = await Promise.all([
    query(
      `SELECT n.id, n.user_id, n.phone_number, n.label, n.is_default,
              u.username, u.role, u.is_active
         FROM user_whatsapp_numbers n
         JOIN users u ON u.id = n.user_id
        WHERE TRIM(n.phone_number) = ?`,
      [phone],
    ),
    query(
      `SELECT id AS user_id, username, role, is_active, whatsapp_number
         FROM users
        WHERE TRIM(whatsapp_number) = ?`,
      [phone],
    ),
    query('SELECT company_id FROM company_whatsapp_whitelist WHERE TRIM(phone_number) = ?', [phone]),
  ]);

  const matchedNumbers = numberRows.map((row) => ({
    id: Number(row.id),
    userId: Number(row.user_id),
    phoneNumber: row.phone_number,
    label: row.label ?? null,
    isDefault: Boolean(row.is_default),
    username: row.username,
    role: row.role,
    isActive: Boolean(Number(row.is_active)),
  }));
  const matchedLegacyUsers = legacyRows.map((row) => ({
    userId: Number(row.user_id),
    username: row.username,
    role: row.role,
    isActive: Boolean(Number(row.is_active)),
  }));

  const whitelistCompanyIds = whitelistRows
    .map((row) => Number(row.company_id))
    .filter((id) => Number.isInteger(id) && id > 0);

  // Akun NONAKTIF tidak pernah memberi akses (is_active = 0 → diabaikan).
  const activeOwners = [
    ...matchedNumbers.filter((row) => row.isActive),
    ...matchedLegacyUsers.filter((row) => row.isActive),
  ];

  // Nomor milik akun admin → akses penuh ke semua perusahaan (termasuk /newcompany).
  if (activeOwners.some((row) => row.role === 'admin')) {
    logWhatsappAccessCheck({
      ...debugBase,
      matchedNumbers,
      matchedLegacyUsers,
      whitelistCompanyIds,
      userIds: [...new Set(activeOwners.map((row) => row.userId))],
      isAdmin: true,
      isPrimaryAdmin: false,
      allowedCompanyIds: 'ALL (pemilik nomor ber-role admin)',
    });
    return { phone, isPrimaryAdmin: false, isAdmin: true, allowedCompanyIds: null };
  }

  const ids = new Set(whitelistCompanyIds);
  const userIds = [...new Set(activeOwners.map((row) => row.userId).filter((id) => Number.isInteger(id) && id > 0))];

  if (userIds.length) {
    const accessRows = await query(
      `SELECT company_id FROM user_company_access
        WHERE user_id IN (${userIds.map(() => '?').join(', ')})`,
      userIds,
    );
    for (const row of accessRows) {
      const id = Number(row.company_id);
      if (Number.isInteger(id) && id > 0) ids.add(id);
    }
  }

  const allowedCompanyIds = [...ids];
  logWhatsappAccessCheck(
    {
      ...debugBase,
      matchedNumbers,
      matchedLegacyUsers,
      whitelistCompanyIds,
      userIds,
      isAdmin: false,
      isPrimaryAdmin: false,
      allowedCompanyIds,
    },
    {
      force: allowedCompanyIds.length === 0,
      reason:
        allowedCompanyIds.length === 0
          ? 'nomor tidak ditemukan di user_whatsapp_numbers / users.whatsapp_number / company_whatsapp_whitelist'
          : null,
    },
  );

  return { phone, isPrimaryAdmin: false, isAdmin: false, allowedCompanyIds };
}


/**
 * Helper bot: apakah nomor ini punya akses ke perusahaan tertentu?
 *
 * PENTING: `allowedCompanyIds === null` berarti **tanpa batas** (admin/super
 * admin). Jangan pakai `?? []` di sini — operator nullish akan mengubah `null`
 * menjadi `[]` sehingga admin justru dianggap tidak punya akses apa pun.
 */
export function canWhatsappAccessCompany(access, companyId) {
  if (!access) return false;
  const allowed = access.allowedCompanyIds;
  if (allowed === null) return true;
  if (!Array.isArray(allowed)) return false;
  return allowed.map((id) => Number(id)).includes(Number(companyId));
}

/** Helper bot: apakah nomor ini punya akses ke minimal satu perusahaan? */
export function hasWhatsappAccess(access) {
  if (!access) return false;
  const allowed = access.allowedCompanyIds;
  if (allowed === null) return true; // admin / super admin → semua perusahaan
  return Array.isArray(allowed) && allowed.length > 0;
}

/* ------------------------------------------------------------------ */
/* Nomor WhatsApp per akun (maks 5, dikelola sendiri di /account)      */
/* ------------------------------------------------------------------ */

export function serializeWhatsappNumberRow(row) {
  return {
    id: row.id,
    phoneNumber: row.phone_number,
    label: row.label ?? null,
    isDefault: Boolean(row.is_default),
    createdAt: serializeDate(row.created_at),
  };
}

/** Daftar nomor WhatsApp milik user + sisa kuota (used/limit). */
export async function listUserWhatsappNumbers(userId) {
  const uid = Number(userId);
  const rows = await query(
    `SELECT id, phone_number, label, is_default, created_at
       FROM user_whatsapp_numbers
      WHERE user_id = ?
      ORDER BY is_default DESC, id ASC`,
    [uid],
  );
  const numbers = rows.map(serializeWhatsappNumberRow);
  return { numbers, used: numbers.length, limit: MAX_WHATSAPP_NUMBERS_PER_USER };
}

/**
 * Tambah nomor WhatsApp milik user yang sedang login.
 * Validasi: normalisasi, maksimal 5 nomor, tidak duplikat (akun sendiri / akun lain).
 */
export async function addUserWhatsappNumber({ userId, phoneNumber, label = null, actor = 'user' }) {
  const uid = Number(userId);
  if (!Number.isInteger(uid) || uid < 1) throw badRequest('User tidak valid');

  const phone = normalizePhoneNumber(phoneNumber);
  if (!phone) throw badRequest('Nomor WhatsApp tidak valid. Contoh format: 08123456789 atau 628123456789');

  // Duplikat diperiksa LEBIH DULU agar selalu 409 (tidak tertutup pesan kuota).
  const duplicate = await queryOne(
    'SELECT id FROM user_whatsapp_numbers WHERE user_id = ? AND phone_number = ?',
    [uid, phone],
  );
  if (duplicate) throw conflict(`Nomor ${phone} sudah terdaftar pada akun ini`);

  const usedByOther = await queryOne(
    `SELECT n.id, u.username
       FROM user_whatsapp_numbers n
       JOIN users u ON u.id = n.user_id
      WHERE n.phone_number = ? AND n.user_id <> ?
      LIMIT 1`,
    [phone, uid],
  );
  if (usedByOther) throw conflict(`Nomor ${phone} sudah dipakai akun lain (${usedByOther.username})`);

  const countRow = await queryOne('SELECT COUNT(*) AS total FROM user_whatsapp_numbers WHERE user_id = ?', [uid]);
  const total = Number(countRow?.total || 0);
  if (total >= MAX_WHATSAPP_NUMBERS_PER_USER) {
    throw badRequest(`Maksimal ${MAX_WHATSAPP_NUMBERS_PER_USER} nomor WhatsApp per akun.`);
  }

  const cleanLabel = label ? String(label).trim().slice(0, 80) || null : null;
  const isDefault = total === 0 ? 1 : 0;
  const result = await execute(
    'INSERT INTO user_whatsapp_numbers (user_id, phone_number, label, is_default) VALUES (?, ?, ?, ?)',
    [uid, phone, cleanLabel, isDefault],
  );

  await logActivity({
    type: 'user_whatsapp_added',
    title: `Nomor WhatsApp ditambah: ${phone}`,
    description: cleanLabel ? `Label: ${cleanLabel}` : 'Ditambahkan sendiri lewat Pengaturan Akun',
    actor,
    meta: { userId: uid, phoneNumber: phone },
  });

  const summary = await listUserWhatsappNumbers(uid);
  const number = summary.numbers.find((item) => item.id === result.insertId) || null;
  return { number, ...summary };
}

/** Hapus nomor milik user sendiri (validasi kepemilikan `user_id`). */
export async function deleteUserWhatsappNumber({ userId, id, actor = 'user' }) {
  const uid = Number(userId);
  const numberId = Number(id);
  if (!Number.isInteger(numberId) || numberId < 1) throw badRequest('ID nomor tidak valid');

  const row = await queryOne(
    'SELECT id, phone_number, is_default FROM user_whatsapp_numbers WHERE id = ? AND user_id = ?',
    [numberId, uid],
  );
  if (!row) throw notFound('Nomor WhatsApp tidak ditemukan pada akun Anda');

  await execute('DELETE FROM user_whatsapp_numbers WHERE id = ?', [row.id]);

  // Bila nomor default dihapus, promosikan nomor lain menjadi default.
  if (row.is_default) {
    const next = await queryOne(
      'SELECT id FROM user_whatsapp_numbers WHERE user_id = ? ORDER BY id ASC LIMIT 1',
      [uid],
    );
    if (next) await execute('UPDATE user_whatsapp_numbers SET is_default = 1 WHERE id = ?', [next.id]);
  }

  await logActivity({
    type: 'user_whatsapp_removed',
    title: `Nomor WhatsApp dihapus: ${row.phone_number}`,
    actor,
    meta: { userId: uid, phoneNumber: row.phone_number },
  });

  return { deleted: { id: row.id, phoneNumber: row.phone_number }, ...(await listUserWhatsappNumbers(uid)) };
}

/**
 * Seed nomor default Admin (dipakai seeder data dummy & startup).
 * Idempoten: hanya menambah bila belum ada; tidak menimpa nomor lain.
 * Memerlukan nomor target (default dari `.env` `PRIMARY_WHATSAPP_NUMBER`).
 */
export async function ensureAdminDefaultWhatsappNumber({ username, phoneNumber = PRIMARY_WHATSAPP_NUMBER } = {}) {
  const target = normalizePhoneNumber(phoneNumber);
  if (!target) return { seeded: false, skipped: true };
  const admin = await queryOne('SELECT id FROM users WHERE username = ? LIMIT 1', [username]);
  if (!admin) return { seeded: false };
  const existing = await queryOne(
    'SELECT id, is_default FROM user_whatsapp_numbers WHERE user_id = ? AND phone_number = ?',
    [admin.id, target],
  );
  if (existing) {
    if (!Number(existing.is_default)) {
      await execute('UPDATE user_whatsapp_numbers SET is_default = 1 WHERE id = ?', [existing.id]);
    }
    return { seeded: false, id: existing.id };
  }
  const countRow = await queryOne('SELECT COUNT(*) AS total FROM user_whatsapp_numbers WHERE user_id = ?', [admin.id]);
  if (Number(countRow?.total || 0) >= MAX_WHATSAPP_NUMBERS_PER_USER) return { seeded: false };
  const result = await execute(
    `INSERT INTO user_whatsapp_numbers (user_id, phone_number, label, is_default)
     VALUES (?, ?, 'Nomor Utama Admin', 1)`,
    [admin.id, target],
  );
  return { seeded: true, id: result.insertId };
}

/**
 * Sinkronisasi nomor (dipakai admin saat membuat/mengubah user).
 * Tidak pernah menimpa nomor lain & berhenti diam-diam bila kuota penuh.
 */
async function syncUserWhatsappNumber(userId, phoneInput, label = 'Nomor Utama') {
  const phone = normalizePhoneNumber(phoneInput);
  if (!phone) return false;
  const totalRow = await queryOne('SELECT COUNT(*) AS total FROM user_whatsapp_numbers WHERE user_id = ?', [userId]);
  const total = Number(totalRow?.total || 0);
  const existing = await queryOne(
    'SELECT id FROM user_whatsapp_numbers WHERE user_id = ? AND phone_number = ?',
    [userId, phone],
  );
  if (existing) return false;
  if (total >= MAX_WHATSAPP_NUMBERS_PER_USER) return false;
  await execute(
    'INSERT IGNORE INTO user_whatsapp_numbers (user_id, phone_number, label, is_default) VALUES (?, ?, ?, ?)',
    [userId, phone, label, total === 0 ? 1 : 0],
  );
  return true;
}

/* ------------------------------------------------------------------ */
/* Manajemen user dashboard (khusus admin)                             */
/* ------------------------------------------------------------------ */

export function serializeUserRow(row, companies = [], whatsappNumbers = []) {
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name ?? row.username,
    role: row.role === 'admin' ? 'admin' : 'user',
    whatsappNumber: row.whatsapp_number ?? null,
    whatsappNumbers,
    isActive: Boolean(row.is_active),
    companies,
    companyIds: companies.map((company) => company.id),
    createdAt: serializeDate(row.created_at),
    updatedAt: serializeDate(row.updated_at),
  };
}

function normalizeUsername(value) {
  const username = String(value ?? '').trim();
  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(username)) {
    throw badRequest('Username 3–40 karakter, hanya huruf, angka, titik, garis bawah, atau tanda hubung');
  }
  return username;
}

function normalizePassword(value, { optional = false } = {}) {
  if (optional && (value === undefined || value === null || value === '')) return null;
  const password = String(value ?? '');
  if (password.length < 8) throw badRequest('Password minimal 8 karakter');
  if (password.length > 200) throw badRequest('Password terlalu panjang');
  return password;
}

function normalizeRole(value) {
  const role = String(value ?? 'user').trim().toLowerCase();
  if (!ALLOWED_ROLES.includes(role)) throw badRequest('Role harus "admin" atau "user"');
  return role;
}

function normalizeFullName(value, fallback) {
  const name = String(value ?? '').trim();
  if (!name) return fallback;
  if (name.length > 160) throw badRequest('Nama lengkap maksimal 160 karakter');
  return name;
}

function normalizeOptionalWhatsapp(value) {
  if (value === null || value === undefined || value === '') return null;
  const phone = normalizePhoneNumber(value);
  if (!phone) throw badRequest('Nomor WhatsApp tidak valid. Contoh format: 08123456789 atau 628123456789');
  return phone;
}

/** Validasi & bersihkan daftar company_id yang di-assign ke user. */
export async function normalizeCompanyIds(companyIds) {
  const raw = Array.isArray(companyIds) ? companyIds : [];
  const ids = [...new Set(raw.map((value) => Number(value)).filter((id) => Number.isInteger(id) && id > 0))];
  if (!ids.length) return [];
  const rows = await query(`SELECT id FROM companies WHERE id IN (${ids.map(() => '?').join(', ')})`, ids);
  const found = new Set(rows.map((row) => Number(row.id)));
  const missing = ids.filter((id) => !found.has(id));
  if (missing.length) throw badRequest('Sebagian perusahaan yang dipilih tidak ditemukan');
  return ids;
}

async function mapCompanyAccessByUser() {
  const rows = await query(
    `SELECT uca.user_id, c.id, c.name, c.slug, c.short_name
       FROM user_company_access uca
       JOIN companies c ON c.id = uca.company_id
      ORDER BY c.sort_order ASC, c.id ASC`,
  );
  const map = new Map();
  for (const row of rows) {
    const list = map.get(Number(row.user_id)) || [];
    list.push({ id: Number(row.id), name: row.name, slug: row.slug, shortName: row.short_name ?? null });
    map.set(Number(row.user_id), list);
  }
  return map;
}

async function mapWhatsappNumbersByUser() {
  const rows = await query(
    `SELECT id, user_id, phone_number, label, is_default, created_at
       FROM user_whatsapp_numbers
      ORDER BY is_default DESC, id ASC`,
  );
  const map = new Map();
  for (const row of rows) {
    const list = map.get(Number(row.user_id)) || [];
    list.push(serializeWhatsappNumberRow(row));
    map.set(Number(row.user_id), list);
  }
  return map;
}

export async function listUsers() {
  const [rows, accessMap, whatsappMap] = await Promise.all([
    query(
      `SELECT id, username, full_name, role, whatsapp_number, is_active, created_at, updated_at
         FROM users
        ORDER BY (role = 'admin') DESC, username ASC`,
    ),
    mapCompanyAccessByUser(),
    mapWhatsappNumbersByUser(),
  ]);
  return rows.map((row) =>
    serializeUserRow(row, accessMap.get(Number(row.id)) || [], whatsappMap.get(Number(row.id)) || []),
  );
}

export async function getUserById(id) {
  const row = await queryOne(
    `SELECT id, username, full_name, role, whatsapp_number, is_active, created_at, updated_at
       FROM users WHERE id = ?`,
    [Number(id)],
  );
  if (!row) throw notFound('User tidak ditemukan');
  const [companies, whatsapp] = await Promise.all([
    query(
      `SELECT c.id, c.name, c.slug, c.short_name
         FROM user_company_access uca
         JOIN companies c ON c.id = uca.company_id
        WHERE uca.user_id = ?
        ORDER BY c.sort_order ASC, c.id ASC`,
      [row.id],
    ),
    listUserWhatsappNumbers(row.id),
  ]);
  return serializeUserRow(
    row,
    companies.map((company) => ({
      id: Number(company.id),
      name: company.name,
      slug: company.slug,
      shortName: company.short_name ?? null,
    })),
    whatsapp.numbers,
  );
}

async function setUserCompanyAccess(userId, companyIds, connection = null) {
  const runner = connection || { execute };
  await runner.execute('DELETE FROM user_company_access WHERE user_id = ?', [userId]);
  for (const companyId of companyIds) {
    await runner.execute('INSERT INTO user_company_access (user_id, company_id) VALUES (?, ?)', [
      userId,
      companyId,
    ]);
  }
}

export async function createUser({
  username,
  password,
  fullName = null,
  role = 'user',
  whatsappNumber = null,
  companyIds = [],
  isActive = true,
  actor = 'admin',
}) {
  const cleanUsername = normalizeUsername(username);
  const cleanPassword = normalizePassword(password);
  const cleanRole = normalizeRole(role);
  const cleanFullName = normalizeFullName(fullName, cleanUsername);
  const cleanWhatsapp = normalizeOptionalWhatsapp(whatsappNumber);
  const cleanCompanyIds = await normalizeCompanyIds(companyIds);

  const existing = await queryOne('SELECT id FROM users WHERE LOWER(username) = LOWER(?)', [cleanUsername]);
  if (existing) throw conflict(`Username "${cleanUsername}" sudah digunakan`);

  const passwordHash = await bcrypt.hash(cleanPassword, 10);
  const result = await execute(
    `INSERT INTO users (username, password_hash, full_name, role, whatsapp_number, is_active)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [cleanUsername, passwordHash, cleanFullName, cleanRole, cleanWhatsapp, isActive ? 1 : 0],
  );
  await setUserCompanyAccess(result.insertId, cleanCompanyIds);
  if (cleanWhatsapp) await syncUserWhatsappNumber(result.insertId, cleanWhatsapp);

  await logActivity({
    type: 'user_created',
    title: `User dibuat: ${cleanUsername}`,
    description: `Role: ${cleanRole}${cleanWhatsapp ? ` · WA: ${cleanWhatsapp}` : ''} · ${cleanCompanyIds.length} perusahaan`,
    actor,
    meta: { userId: result.insertId, role: cleanRole },
  });

  return getUserById(result.insertId);
}

/**
 * Perbarui user. Semua field opsional; password hanya diubah bila diisi.
 * Pengaman: admin tidak dapat menonaktifkan/menurunkan role dirinya sendiri
 * dan sistem selalu menyisakan minimal satu admin aktif.
 */
export async function updateUser({
  id,
  username,
  password,
  fullName,
  role,
  whatsappNumber,
  companyIds,
  isActive,
  actorId = null,
  actor = 'admin',
}) {
  const userId = Number(id);
  const current = await queryOne('SELECT * FROM users WHERE id = ?', [userId]);
  if (!current) throw notFound('User tidak ditemukan');

  const isSelf = actorId !== null && Number(actorId) === Number(current.id);
  const nextRole = role !== undefined ? normalizeRole(role) : current.role;
  const nextActive = isActive !== undefined ? Boolean(isActive) : Boolean(current.is_active);

  if (isSelf && nextRole !== 'admin') throw forbidden('Anda tidak dapat menurunkan role akun sendiri.');
  if (isSelf && !nextActive) throw forbidden('Anda tidak dapat menonaktifkan akun sendiri.');

  if (current.role === 'admin' && (nextRole !== 'admin' || !nextActive)) {
    const otherAdmins = await queryOne(
      "SELECT COUNT(*) AS total FROM users WHERE role = 'admin' AND is_active = 1 AND id <> ?",
      [current.id],
    );
    if (Number(otherAdmins?.total || 0) === 0) {
      throw conflict('Minimal harus ada satu admin aktif. Tambahkan admin lain sebelum mengubah akun ini.');
    }
  }

  let nextUsername = current.username;
  if (username !== undefined) {
    nextUsername = normalizeUsername(username);
    const duplicate = await queryOne('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id <> ?', [
      nextUsername,
      current.id,
    ]);
    if (duplicate) throw conflict(`Username "${nextUsername}" sudah digunakan`);
  }

  const nextFullName = fullName !== undefined ? normalizeFullName(fullName, nextUsername) : current.full_name;
  const nextWhatsapp = whatsappNumber !== undefined ? normalizeOptionalWhatsapp(whatsappNumber) : current.whatsapp_number;
  const passwordHash = password !== undefined ? normalizePassword(password, { optional: true }) : null;

  if (passwordHash) {
    const hash = await bcrypt.hash(passwordHash, 10);
    await execute('UPDATE users SET password_hash = ? WHERE id = ?', [hash, current.id]);
  }
  await execute(
    `UPDATE users SET username = ?, full_name = ?, role = ?, whatsapp_number = ?, is_active = ? WHERE id = ?`,
    [nextUsername, nextFullName, nextRole, nextWhatsapp, nextActive ? 1 : 0, current.id],
  );

  if (companyIds !== undefined) {
    const cleanCompanyIds = await normalizeCompanyIds(companyIds);
    await setUserCompanyAccess(current.id, cleanCompanyIds);
  }
  if (nextWhatsapp) await syncUserWhatsappNumber(current.id, nextWhatsapp);

  await logActivity({
    type: 'user_updated',
    title: `User diperbarui: ${nextUsername}`,
    description: `Role: ${nextRole} · ${nextActive ? 'aktif' : 'nonaktif'}${passwordHash ? ' · password direset' : ''}`,
    actor,
    meta: { userId: current.id, role: nextRole },
  });

  return getUserById(current.id);
}

export async function deleteUser({ id, actorId = null, actor = 'admin' }) {
  const userId = Number(id);
  const current = await queryOne('SELECT id, username, role FROM users WHERE id = ?', [userId]);
  if (!current) throw notFound('User tidak ditemukan');
  if (actorId !== null && Number(actorId) === Number(current.id)) {
    throw forbidden('Anda tidak dapat menghapus akun sendiri.');
  }
  if (current.role === 'admin') {
    const otherAdmins = await queryOne(
      "SELECT COUNT(*) AS total FROM users WHERE role = 'admin' AND is_active = 1 AND id <> ?",
      [current.id],
    );
    if (Number(otherAdmins?.total || 0) === 0) {
      throw conflict('Minimal harus ada satu admin aktif. Akun admin terakhir tidak dapat dihapus.');
    }
  }

  await execute('DELETE FROM users WHERE id = ?', [current.id]);

  await logActivity({
    type: 'user_deleted',
    title: `User dihapus: ${current.username}`,
    actor,
    meta: { userId: current.id },
  });

  return { id: current.id, username: current.username };
}




