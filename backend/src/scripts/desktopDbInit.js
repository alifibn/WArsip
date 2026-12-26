/**
 * WArsip — Inisialisasi database untuk aplikasi desktop (Mode Lokal).
 *
 * Membuat database MySQL (bila belum ada) lalu menjalankan `database/schema.sql`
 * secara idempoten (seluruh tabel memakai `CREATE TABLE IF NOT EXISTS`, tanpa
 * `DROP`/`TRUNCATE`) sehingga data arsip lama tidak pernah terhapus.
 *
 * Dipanggil oleh aplikasi Electron (desktop/lib/backend.js) dengan
 * ELECTRON_RUN_AS_NODE=1, atau manual:
 *   DB_HOST=127.0.0.1 DB_USER=root DB_PASSWORD= DB_NAME=warsip \
 *     node src/scripts/desktopDbInit.js
 *
 * Keluaran: satu baris JSON berawalan `WARSIP_DB_RESULT ` di stdout.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = path.resolve(currentDir, '../..');
const PROJECT_ROOT = path.resolve(BACKEND_ROOT, '..');

const RESULT_PREFIX = 'WARSIP_DB_RESULT ';
// Nama database dipakai sebagai identifier → hanya karakter aman.
const DB_NAME_PATTERN = /^[A-Za-z0-9_$]{1,64}$/;

function describeError(error) {
  const code = error?.code || '';
  if (code === 'ECONNREFUSED') {
    return 'MySQL tidak berjalan di host/port tersebut. Pastikan server MySQL aktif.';
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return 'Host MySQL tidak ditemukan. Periksa kembali alamat host.';
  }
  if (code === 'ER_ACCESS_DENIED_ERROR') {
    return 'Akses MySQL ditolak. Periksa kembali user dan password.';
  }
  if (code === 'ER_DBACCESS_DENIED_ERROR') {
    return 'User MySQL tidak memiliki izin membuat/mengakses database tersebut.';
  }
  if (code === 'ETIMEDOUT' || code === 'PROTOCOL_SEQUENCE_TIMEOUT') {
    return 'Koneksi ke MySQL melebihi batas waktu.';
  }
  return error?.sqlMessage || error?.message || 'Gagal menyiapkan database MySQL.';
}

async function main() {
  const host = process.env.DB_HOST || '127.0.0.1';
  const port = Number.parseInt(process.env.DB_PORT || '3306', 10) || 3306;
  const user = process.env.DB_USER || 'root';
  const password = process.env.DB_PASSWORD || '';
  const database = process.env.DB_NAME || 'warsip';
  const schemaFile = process.env.WARSIP_SCHEMA_FILE || path.join(PROJECT_ROOT, 'database', 'schema.sql');

  if (!DB_NAME_PATTERN.test(database)) {
    return { ok: false, error: 'Nama database hanya boleh berisi huruf, angka, garis bawah, atau $.' };
  }
  if (!fs.existsSync(schemaFile)) {
    return { ok: false, error: `File skema database tidak ditemukan: ${schemaFile}` };
  }

  // Buang `CREATE DATABASE ...;` dan `USE ...;` agar nama database mengikuti input user.
  const sql = fs
    .readFileSync(schemaFile, 'utf8')
    .replace(/CREATE\s+DATABASE[\s\S]*?;/i, '')
    .replace(/^\s*USE\s+[^;]+;\s*$/im, '');

  let connection = null;
  try {
    connection = await mysql.createConnection({
      host,
      port,
      user,
      password,
      connectTimeout: 8000,
      multipleStatements: true,
    });
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
    await connection.query(`USE \`${database}\``);
    await connection.query(sql);
    const [rows] = await connection.query(
      'SELECT COUNT(*) AS total FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?',
      [database],
    );
    return {
      ok: true,
      host,
      port,
      database,
      tables: Number(rows?.[0]?.total || 0),
    };
  } catch (error) {
    return { ok: false, error: describeError(error), code: error?.code || null };
  } finally {
    if (connection) {
      try {
        await connection.end();
      } catch {
        /* koneksi sudah tertutup */
      }
    }
  }
}

const result = await main();
process.stdout.write(`${RESULT_PREFIX}${JSON.stringify(result)}\n`);
process.exit(result.ok ? 0 : 1);
