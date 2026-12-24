/**
 * WArsip — Pencarian arsip file (dipakai bot WhatsApp `/cari`).
 *
 * Modul ini berdiri sendiri (bukan bagian dari bot) agar dapat dipakai ulang
 * oleh route/API lain. Isinya:
 *   1. `parseSearchQuery()`    — mengubah argumen chat menjadi kriteria terstruktur:
 *                                nama file, jenis/ekstensi, dan (opsional) perusahaan.
 *   2. `searchArchivedFiles()` — query MySQL (prepared statement `?`) ke tabel
 *                                `files` JOIN `companies` + `categories`; path folder
 *                                diturunkan dari indeks direktori (ADR-03).
 *   3. `findCompanyMatches()`  — resolusi filter `company:<nama>`.
 *
 * Aturan keamanan: TIDAK ADA interpolasi input user ke SQL — semua nilai masuk
 * sebagai parameter `?`, wildcard LIKE di-escape lewat `escapeLike()`.
 */
import { query, queryOne } from '../db/pool.js';
import { escapeLike } from '../utils/validate.js';
import { mimeFromExtension } from '../utils/fileKinds.js';
import { serializeFile } from './fileService.js';
import { loadDirectoryIndex } from './folderService.js';

/** Maksimal hasil per balasan chat (menjaga pesan WhatsApp tetap rapi). */
export const SEARCH_RESULT_LIMIT = 10;

/* ------------------------------------------------------------------ */
/* Pemetaan jenis file                                                 */
/* ------------------------------------------------------------------ */

const EXT_GROUPS = {
  image: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'svg', 'avif', 'heic', 'tif', 'tiff'],
  document: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'rtf', 'odt', 'ods', 'odp', 'md'],
  excel: ['xls', 'xlsx', 'csv'],
  word: ['doc', 'docx'],
  presentation: ['ppt', 'pptx'],
  video: ['mp4', 'mov', 'mkv', 'avi', 'webm', 'm4v', '3gp'],
  audio: ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'opus'],
  archive: ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2'],
  text: ['txt', 'md', 'log', 'csv', 'json', 'xml', 'yml', 'yaml'],
};

/** Ekstensi tunggal yang langsung dikenali sebagai "jenis file". */
const SINGLE_EXTENSIONS = [
  'pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg', 'heic', 'avif', 'tif', 'tiff',
  'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'md', 'csv', 'json', 'xml', 'yml', 'yaml', 'log',
  'zip', 'rar', '7z', 'tar', 'gz', 'mp4', 'mov', 'mkv', 'avi', 'webm', 'm4v', '3gp',
  'mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'rtf', 'odt', 'ods', 'odp',
];

/**
 * Alias → definisi filter.
 * `extensions` dipakai untuk `LOWER(f.extension) IN (...)` (+ fallback mime_type),
 * `kinds` dipakai untuk `f.kind IN (...)` (mis. semua gambar apa pun ekstensinya).
 */
const TYPE_ALIASES = {};
for (const ext of SINGLE_EXTENSIONS) {
  TYPE_ALIASES[ext] = { label: ext.toUpperCase(), extensions: [ext], kinds: [] };
}
const GROUP_ALIASES = {
  gambar: { label: 'Gambar', extensions: EXT_GROUPS.image, kinds: ['image'] },
  image: { label: 'Gambar', extensions: EXT_GROUPS.image, kinds: ['image'] },
  img: { label: 'Gambar', extensions: EXT_GROUPS.image, kinds: ['image'] },
  foto: { label: 'Gambar', extensions: EXT_GROUPS.image, kinds: ['image'] },
  photo: { label: 'Gambar', extensions: EXT_GROUPS.image, kinds: ['image'] },
  dokumen: { label: 'Dokumen', extensions: EXT_GROUPS.document, kinds: ['document'] },
  document: { label: 'Dokumen', extensions: EXT_GROUPS.document, kinds: ['document'] },
  docs: { label: 'Dokumen', extensions: EXT_GROUPS.document, kinds: ['document'] },
  excel: { label: 'Excel', extensions: EXT_GROUPS.excel, kinds: [] },
  spreadsheet: { label: 'Excel', extensions: EXT_GROUPS.excel, kinds: [] },
  word: { label: 'Word', extensions: EXT_GROUPS.word, kinds: [] },
  presentasi: { label: 'Presentasi', extensions: EXT_GROUPS.presentation, kinds: [] },
  slide: { label: 'Presentasi', extensions: EXT_GROUPS.presentation, kinds: [] },
  video: { label: 'Video', extensions: EXT_GROUPS.video, kinds: ['video'] },
  audio: { label: 'Audio', extensions: EXT_GROUPS.audio, kinds: ['audio'] },
  arsip: { label: 'Arsip', extensions: EXT_GROUPS.archive, kinds: ['archive'] },
  archive: { label: 'Arsip', extensions: EXT_GROUPS.archive, kinds: ['archive'] },
  kompres: { label: 'Arsip', extensions: EXT_GROUPS.archive, kinds: ['archive'] },
  teks: { label: 'Teks', extensions: EXT_GROUPS.text, kinds: [] },
  text: { label: 'Teks', extensions: EXT_GROUPS.text, kinds: [] },
};
for (const [alias, definition] of Object.entries(GROUP_ALIASES)) {
  // Alias grup tidak menimpa ekstensi tunggal (mis. `zip` tetap khusus .zip).
  if (!TYPE_ALIASES[alias]) TYPE_ALIASES[alias] = definition;
}

function cleanTypeToken(raw) {
  return String(raw || '').trim().toLowerCase().replace(/^\./, '');
}

/** Jenis file yang DIKENALI (dipakai untuk deteksi otomatis argumen terakhir). */
export function resolveKnownType(raw) {
  const key = cleanTypeToken(raw);
  if (!key || !TYPE_ALIASES[key]) return null;
  const definition = TYPE_ALIASES[key];
  return { key, label: definition.label, extensions: [...definition.extensions], kinds: [...definition.kinds] };
}

/** Jenis file dari parameter eksplisit `type:` / `ext:` — ekstensi asing tetap diterima. */
export function resolveExplicitType(raw) {
  const known = resolveKnownType(raw);
  if (known) return known;
  const key = cleanTypeToken(raw);
  if (/^[a-z0-9]{1,10}$/.test(key)) {
    return { key, label: key.toUpperCase(), extensions: [key], kinds: [] };
  }
  return null;
}

export function isKnownFileType(raw) {
  return Boolean(resolveKnownType(raw));
}

/* ------------------------------------------------------------------ */
/* Parsing argumen /cari                                               */
/* ------------------------------------------------------------------ */

const PARAM_PATTERN = /^(type|ext|tipe|ekstensi|company|perusahaan|pt):(.+)$/i;

/**
 * Uraikan argumen perintah /cari menjadi kriteria pencarian.
 *
 * Format yang didukung:
 *   /cari laporan                      → nama "laporan"
 *   /cari laporan pdf                  → nama "laporan" + jenis PDF
 *   /cari laporan | pdf                → sama dengan di atas (pemisah `|`)
 *   /cari invoice type:pdf             → nama "invoice" + jenis PDF
 *   /cari desain ext:png               → nama "desain" + ekstensi PNG
 *   /cari pdf                          → jenis PDF saja
 *   /cari gambar                       → jenis Gambar saja
 *   /cari laporan pdf company:ayalna   → nama + jenis + filter perusahaan
 */
export function parseSearchQuery(rawArgs) {
  const raw = String(rawArgs ?? '').trim();
  const parsed = { raw, name: null, type: null, company: null, empty: true };
  if (!raw) return parsed;

  // `|` berfungsi sebagai pemisah nama ↔ jenis (mis. "kontrak | docx").
  const tokens = raw
    .replace(/\|/g, ' ')
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean);

  const nameTokens = [];
  for (const token of tokens) {
    const param = PARAM_PATTERN.exec(token);
    if (param) {
      const key = param[1].toLowerCase();
      const value = param[2].trim();
      if (!value) continue;
      if (key === 'company' || key === 'perusahaan' || key === 'pt') {
        parsed.company = parsed.company ? `${parsed.company} ${value}` : value;
      } else {
        const type = resolveExplicitType(value);
        if (type) parsed.type = type;
      }
      continue;
    }
    nameTokens.push(token);
  }

  // Deteksi cerdas: argumen TERAKHIR adalah jenis file yang dikenal.
  if (nameTokens.length && !parsed.type) {
    const detected = resolveKnownType(nameTokens[nameTokens.length - 1]);
    if (detected) {
      parsed.type = detected;
      nameTokens.pop();
    }
  }

  const name = nameTokens.join(' ').trim();
  parsed.name = name || null;
  parsed.empty = !parsed.name && !parsed.type && !parsed.company;
  return parsed;
}


/* ------------------------------------------------------------------ */
/* Query database                                                      */
/* ------------------------------------------------------------------ */

/** Cari perusahaan untuk filter `company:<nama>` (nama / slug / short name). */
export async function findCompanyMatches(companyQuery) {
  const term = String(companyQuery || '').trim();
  if (!term) return [];
  const like = `%${escapeLike(term)}%`;
  const compact = term.replace(/\./g, '');
  const rows = await query(
    `SELECT id, name, slug
       FROM companies
      WHERE name LIKE ?
         OR slug LIKE ?
         OR COALESCE(short_name, '') LIKE ?
         OR REPLACE(name, '.', '') LIKE ?
      ORDER BY name ASC`,
    [like, like, like, `%${escapeLike(compact)}%`],
  );
  return rows.map((row) => ({ id: Number(row.id), name: row.name, slug: row.slug }));
}

/**
 * Pencarian file arsip di MySQL (prepared statement).
 *
 * @param {object} criteria
 * @param {string|null} [criteria.name]          potongan nama file (display/original)
 * @param {string[]} [criteria.extensions]       ekstensi tanpa titik (mis. ['pdf'])
 * @param {string[]} [criteria.kinds]            kind file (mis. ['image'])
 * @param {number[]|null} [criteria.companyIds]  batasi ke perusahaan tertentu
 * @param {number} [criteria.limit]              maksimal baris yang dikembalikan
 * @returns {Promise<{total: number, files: object[]}>}
 */
export async function searchArchivedFiles({
  name = null,
  extensions = [],
  kinds = [],
  companyIds = null,
  limit = SEARCH_RESULT_LIMIT,
} = {}) {
  const where = [];
  const params = [];

  const nameTerm = String(name || '').trim();
  if (nameTerm) {
    const like = `%${escapeLike(nameTerm)}%`;
    where.push('(f.display_name LIKE ? OR f.original_name LIKE ?)');
    params.push(like, like);
  }

  const extList = [
    ...new Set((extensions || []).map((ext) => cleanTypeToken(ext)).filter((ext) => /^[a-z0-9]{1,10}$/.test(ext))),
  ];
  const kindList = [...new Set((kinds || []).map((kind) => String(kind).toLowerCase()).filter(Boolean))];
  if (extList.length || kindList.length) {
    const ors = [];
    if (extList.length) {
      ors.push(`LOWER(f.extension) IN (${extList.map(() => '?').join(', ')})`);
      params.push(...extList);
      const mimes = [...new Set(extList.map((ext) => mimeFromExtension(ext)))].filter(
        (mime) => mime && mime !== 'application/octet-stream',
      );
      if (mimes.length) {
        ors.push(`LOWER(f.mime_type) IN (${mimes.map(() => '?').join(', ')})`);
        params.push(...mimes);
      }
    }
    if (kindList.length) {
      ors.push(`f.kind IN (${kindList.map(() => '?').join(', ')})`);
      params.push(...kindList);
    }
    where.push(`(${ors.join(' OR ')})`);
  }

  if (Array.isArray(companyIds) && companyIds.length) {
    const ids = companyIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0);
    if (ids.length) {
      where.push(`f.company_id IN (${ids.map(() => '?').join(', ')})`);
      params.push(...ids);
    }
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const safeLimit = Math.min(Math.max(Number(limit) || SEARCH_RESULT_LIMIT, 1), 50);

  const totalRow = await queryOne(`SELECT COUNT(*) AS total FROM files f ${whereSql}`, params);
  const rows = await query(
    `SELECT f.*, c.name AS category_name, co.name AS company_name, co.slug AS company_slug
       FROM files f
       JOIN categories c ON c.id = f.category_id
       JOIN companies co ON co.id = f.company_id
       ${whereSql}
      ORDER BY f.created_at DESC, f.id DESC
      LIMIT ?`,
    [...params, safeLimit],
  );
  const index = await loadDirectoryIndex();
  return {
    total: Number(totalRow?.total || 0),
    files: rows.map((row) => serializeFile(row, index)),
  };
}

