import mysql from 'mysql2/promise';
import { env } from '../config/env.js';

/**
 * Connection pool MySQL dengan prepared statement-friendly API.
 * Semua query di aplikasi memakai placeholder `?` — tidak ada interpolasi input user.
 */
export const pool = mysql.createPool({
  host: env.db.host,
  port: env.db.port,
  user: env.db.user,
  password: env.db.password,
  database: env.db.database,
  charset: 'utf8mb4_unicode_ci',
  waitForConnections: true,
  connectionLimit: env.db.connectionLimit,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
  timezone: 'local',
  supportBigNumbers: true,
});

/** SELECT → array of rows (escape + placeholder) */
export async function query(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

/** SELECT → satu row atau null */
export async function queryOne(sql, params = []) {
  const rows = await query(sql, params);
  return rows[0] ?? null;
}

/** INSERT/UPDATE/DELETE → ResultSetHeader (prepared statement) */
export async function execute(sql, params = []) {
  const [result] = await pool.execute(sql, params);
  return result;
}

/** Jalankan beberapa operasi dalam satu transaksi */
export async function withTransaction(handler) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await handler(connection);
    await connection.commit();
    return result;
  } catch (error) {
    try {
      await connection.rollback();
    } catch {
      /* rollback gagal tidak menutupi error asli */
    }
    throw error;
  } finally {
    connection.release();
  }
}

export async function pingDatabase() {
  const startedAt = Date.now();
  try {
    await pool.query('SELECT 1');
    return { ok: true, latencyMs: Date.now() - startedAt };
  } catch (error) {
    return { ok: false, latencyMs: Date.now() - startedAt, error: error.message };
  }
}

export async function closePool() {
  try {
    await pool.end();
  } catch {
    /* pool mungkin sudah tertutup */
  }
}
