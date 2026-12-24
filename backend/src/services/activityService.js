import { execute, query } from '../db/pool.js';
import { emitEvent } from '../realtime/socket.js';
import { parseJsonColumn } from '../utils/json.js';
import { serializeDate } from '../utils/validate.js';

/**
 * Catat aktivitas untuk feed "Aktivitas Terbaru".
 * Kegagalan pencatatan tidak boleh menggagalkan operasi utama.
 */
export async function logActivity({
  type,
  title,
  description = null,
  actor = 'admin',
  fileId = null,
  meta = null,
  createdAt = null,
}) {
  try {
    const created = createdAt || new Date();
    const result = await execute(
      `INSERT INTO activities (type, title, description, actor, file_id, meta, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [type, title, description, actor, fileId, meta ? JSON.stringify(meta) : null, created],
    );
    const activity = {
      id: result.insertId,
      type,
      title,
      description,
      actor,
      fileId,
      meta,
      createdAt: serializeDate(created),
    };
    emitEvent('activity:new', activity);
    return activity;
  } catch {
    return null;
  }
}

export async function listActivities({ limit = 20, type = null } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const params = [];
  let where = '';
  if (type) {
    where = 'WHERE type = ?';
    params.push(type);
  }
  params.push(safeLimit);
  const rows = await query(
    `SELECT id, type, title, description, actor, file_id AS fileId, meta, created_at AS createdAt
     FROM activities ${where}
     ORDER BY created_at DESC, id DESC
     LIMIT ?`,
    params,
  );
  return rows.map((row) => ({
    ...row,
    meta: parseJsonColumn(row.meta, null),
    createdAt: serializeDate(row.createdAt),
  }));
}
