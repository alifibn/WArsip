import { badRequest } from './errors.js';
import { toInt } from './validate.js';

/**
 * Normalisasi payload pengurutan dari frontend / bot:
 *  - `{ orderedIds: [3, 1, 2] }`
 *  - `{ items: [{ id: 3, sort_order: 1 }, ...] }` (urutan array yang dipakai)
 * Mengembalikan array ID unik sesuai urutan yang diminta.
 */
export function normalizeOrderPayload(body = {}) {
  const raw = Array.isArray(body.orderedIds)
    ? body.orderedIds
    : Array.isArray(body.items)
      ? body.items.map((item) =>
          item && typeof item === 'object'
            ? item.id ?? item.folderId ?? item.categoryId ?? item.companyId
            : item,
        )
      : null;
  if (!raw) throw badRequest('Daftar urutan (orderedIds) wajib dikirim');
  const seen = new Set();
  const ids = [];
  for (const value of raw) {
    const id = toInt(value, { min: 1, required: true, label: 'ID urutan' });
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  if (!ids.length) throw badRequest('Daftar urutan tidak boleh kosong');
  return ids;
}