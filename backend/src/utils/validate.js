import { badRequest } from './errors.js';

/** Parse integer dari query/body dengan batas aman. */
export function toInt(value, { min = -Infinity, max = Infinity, fallback = null, label = 'Nilai', required = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw badRequest(`${label} wajib diisi`);
    return fallback;
  }
  const num = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isInteger(num)) throw badRequest(`${label} harus berupa bilangan bulat`);
  if (num < min || num > max) throw badRequest(`${label} di luar rentang yang diizinkan`);
  return num;
}

/** String wajib dengan trim & batas panjang. */
export function requireString(value, { label = 'Field', minLength = 1, maxLength = 500 } = {}) {
  if (typeof value !== 'string') throw badRequest(`${label} wajib berupa teks`);
  const trimmed = value.trim();
  if (trimmed.length < minLength) throw badRequest(`${label} minimal ${minLength} karakter`);
  if (trimmed.length > maxLength) throw badRequest(`${label} maksimal ${maxLength} karakter`);
  return trimmed;
}

export function optionalString(value, { label = 'Field', maxLength = 500 } = {}) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw badRequest(`${label} harus berupa teks`);
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLength) throw badRequest(`${label} maksimal ${maxLength} karakter`);
  return trimmed;
}

/** Escape wildcard LIKE agar pencarian tidak dapat disalahgunakan. */
export function escapeLike(term) {
  return String(term).replace(/[\\%_]/g, '\\$&');
}

/** Parse filter tanggal 'YYYY-MM-DD' → Date (awal/akhir hari). */
export function parseDateFilter(value, endOfDay = false) {
  if (!value) return null;
  const raw = String(value).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!match) throw badRequest('Format tanggal harus YYYY-MM-DD');
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0);
  if (Number.isNaN(date.getTime())) throw badRequest('Tanggal tidak valid');
  return date;
}

export function serializeDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
