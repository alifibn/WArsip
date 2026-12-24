import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { execute, query, queryOne, withTransaction } from '../db/pool.js';
import { emitEvent } from '../realtime/socket.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { normalizeOrderPayload } from '../utils/order.js';
import { sanitizeName, storagePath, thumbnailPath } from '../utils/paths.js';
import { toSlug, uniqueSlug } from '../utils/slug.js';
import { serializeDate } from '../utils/validate.js';
import { logActivity } from './activityService.js';

/**
 * Perusahaan adalah simpul tertinggi arsip: Perusahaan → Kategori → Subfolder → File.
 * `slug` menjadi nama folder fisik di storage dan tidak berubah saat nama perusahaan diedit
 * agar seluruh relative_path di database tetap valid.
 */

function serializeCompany(row) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    shortName: row.short_name ?? null,
    description: row.description ?? null,
    isActive: Boolean(row.is_active),
    sortOrder: Number(row.sort_order ?? 0),
    createdAt: serializeDate(row.created_at),
  };
}

export async function listCompanies() {
  const [rows, categoryAgg, folderAgg, fileAgg] = await Promise.all([
    query('SELECT * FROM companies ORDER BY sort_order ASC, id ASC'),
    query('SELECT company_id, COUNT(*) AS count FROM categories GROUP BY company_id'),
    query(
      `SELECT c.company_id, COUNT(*) AS count
       FROM folders f JOIN categories c ON c.id = f.category_id
       GROUP BY c.company_id`,
    ),
    query(
      `SELECT company_id, COUNT(*) AS files, COALESCE(SUM(size_bytes), 0) AS total_size
       FROM files GROUP BY company_id`,
    ),
  ]);

  const categoryCount = new Map(categoryAgg.map((row) => [row.company_id, Number(row.count)]));
  const folderCount = new Map(folderAgg.map((row) => [row.company_id, Number(row.count)]));
  const fileCount = new Map(fileAgg.map((row) => [row.company_id, row]));

  return rows.map((row) => ({
    ...serializeCompany(row),
    categoryCount: categoryCount.get(row.id) || 0,
    folderCount: folderCount.get(row.id) || 0,
    fileCount: Number(fileCount.get(row.id)?.files || 0),
    totalSize: Number(fileCount.get(row.id)?.total_size || 0),
  }));
}

export async function getCompany(id) {
  const row = await queryOne('SELECT * FROM companies WHERE id = ?', [Number(id)]);
  if (!row) throw notFound('Perusahaan tidak ditemukan');
  return serializeCompany(row);
}

export async function findCompanyByNameOrSlug(companies, input) {
  const needle = String(input || '').trim().toLowerCase();
  if (!needle) return null;
  return (
    companies.find((company) => String(company.name).toLowerCase() === needle) ||
    companies.find((company) => String(company.slug).toLowerCase() === needle) ||
    companies.find((company) => String(company.shortName || '').toLowerCase() === needle) ||
    null
  );
}

export function requireCompanyId(value, label = 'Perusahaan') {
  if (value === null || value === undefined || value === '') throw badRequest(`${label} wajib dipilih`);
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw badRequest(`${label} tidak valid`);
  return id;
}

export async function createCompany({
  name,
  shortName = null,
  description = null,
  actor = 'admin',
  createdAt = null,
  emit = true,
}) {
  const cleanName = sanitizeName(name, { label: 'Nama perusahaan', maxLength: 160 });
  const duplicate = await queryOne('SELECT id FROM companies WHERE LOWER(name) = LOWER(?)', [cleanName]);
  if (duplicate) throw conflict(`Perusahaan "${cleanName}" sudah terdaftar`);

  const existingSlugs = new Set((await query('SELECT slug FROM companies')).map((row) => row.slug));
  const slug = uniqueSlug(toSlug(cleanName, { fallback: 'perusahaan', maxLength: 90 }), existingSlugs);

  const cleanShort = shortName ? String(shortName).trim().slice(0, 40) || null : null;
  const cleanDescription = description ? String(description).trim().slice(0, 500) || null : null;

  const orderRow = await queryOne('SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM companies');
  const columns = ['name', 'slug', 'short_name', 'description', 'sort_order'];
  const values = [cleanName, slug, cleanShort, cleanDescription, Number(orderRow?.next || 1)];
  if (createdAt) {
    columns.push('created_at', 'updated_at');
    values.push(createdAt, createdAt);
  }
  const result = await execute(
    `INSERT INTO companies (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    values,
  );

  fs.mkdirSync(storagePath(slug), { recursive: true });

  const company = {
    id: result.insertId,
    name: cleanName,
    slug,
    shortName: cleanShort,
    description: cleanDescription,
  };

  if (!createdAt) {
    await logActivity({
      type: 'company_created',
      title: `Perusahaan dibuat: ${cleanName}`,
      description: cleanDescription || `/${cleanName}`,
      actor,
      meta: { companyId: company.id, slug },
    });
  }
  if (emit) emitEvent('archive:updated', { action: 'company:created', companyId: company.id });
  return { ...company, path: `/${cleanName}` };
}

/**
 * Simpan urutan kustom perusahaan (drag & drop di halaman /arsip).
 * Menerima `{ orderedIds: [...] }` atau `{ items: [{ id, sort_order }] }`.
 * Hanya ID yang dikirim yang diubah; urutan lain tidak disentuh.
 */
export async function reorderCompanies({ orderedIds, items, actor = 'admin' }) {
  const ids = normalizeOrderPayload({ orderedIds, items });
  const placeholders = ids.map(() => '?').join(', ');
  const rows = await query(`SELECT id, name FROM companies WHERE id IN (${placeholders})`, ids);
  if (rows.length !== ids.length) throw badRequest('Sebagian perusahaan tidak ditemukan');

  await withTransaction(async (connection) => {
    for (let index = 0; index < ids.length; index += 1) {
      await connection.execute('UPDATE companies SET sort_order = ? WHERE id = ?', [index + 1, ids[index]]);
    }
  });

  const byId = new Map(rows.map((row) => [row.id, row.name]));
  await logActivity({
    type: 'companies_reordered',
    title: 'Urutan perusahaan diperbarui',
    description: ids.map((id) => byId.get(id)).filter(Boolean).join(' → ').slice(0, 480),
    actor,
    meta: { orderedIds: ids },
  });
  emitEvent('archive:updated', { action: 'companies:reordered' });
  return listCompanies();
}

export async function updateCompany({ id, name, shortName, description, isActive, actor = 'admin' }) {
  const current = await getCompany(id);
  const newName = name !== undefined ? sanitizeName(name, { label: 'Nama perusahaan', maxLength: 160 }) : current.name;

  if (newName !== current.name) {
    const duplicate = await queryOne('SELECT id FROM companies WHERE LOWER(name) = LOWER(?) AND id <> ?', [
      newName,
      current.id,
    ]);
    if (duplicate) throw conflict(`Perusahaan "${newName}" sudah terdaftar`);
  }

  let newShort = current.shortName;
  if (shortName !== undefined) {
    newShort = shortName === null ? null : String(shortName).trim().slice(0, 40) || null;
  }
  let newDescription = current.description;
  if (description !== undefined) {
    newDescription = description === null ? null : String(description).trim().slice(0, 500) || null;
  }
  const newActive = isActive === undefined ? current.isActive : Boolean(isActive);

  await execute(
    'UPDATE companies SET name = ?, short_name = ?, description = ?, is_active = ? WHERE id = ?',
    [newName, newShort, newDescription, newActive ? 1 : 0, current.id],
  );

  const changed =
    newName !== current.name ||
    newShort !== current.shortName ||
    newDescription !== current.description ||
    newActive !== current.isActive;

  if (changed) {
    await logActivity({
      type: newName !== current.name ? 'company_renamed' : 'company_updated',
      title:
        newName !== current.name
          ? `Perusahaan diganti nama: ${current.name} → ${newName}`
          : `Perusahaan diperbarui: ${newName}`,
      actor,
      meta: { companyId: current.id, slug: current.slug },
    });
    emitEvent('archive:updated', { action: 'company:updated', companyId: current.id });
  }

  return {
    id: current.id,
    name: newName,
    slug: current.slug,
    shortName: newShort,
    description: newDescription,
    isActive: newActive,
    path: `/${newName}`,
  };
}

export async function deleteCompany({ id, actor = 'admin' }) {
  const current = await getCompany(id);
  const [fileRows, categoryRow, folderRow] = await Promise.all([
    query('SELECT id, thumbnail_file FROM files WHERE company_id = ?', [current.id]),
    queryOne('SELECT COUNT(*) AS count FROM categories WHERE company_id = ?', [current.id]),
    queryOne(
      `SELECT COUNT(*) AS count FROM folders f
       JOIN categories c ON c.id = f.category_id
       WHERE c.company_id = ?`,
      [current.id],
    ),
  ]);

  await fsp.rm(storagePath(current.slug), { recursive: true, force: true });
  await execute('DELETE FROM companies WHERE id = ?', [current.id]);
  for (const file of fileRows) {
    if (!file.thumbnail_file) continue;
    try {
      await fsp.rm(thumbnailPath(file.thumbnail_file), { force: true });
    } catch {
      /* thumbnail mungkin sudah tidak ada */
    }
  }

  await logActivity({
    type: 'company_deleted',
    title: `Perusahaan dihapus: ${current.name}`,
    description: `${fileRows.length} file, ${Number(categoryRow?.count || 0)} kategori, ${Number(folderRow?.count || 0)} folder ikut dihapus`,
    actor,
    meta: { companyId: current.id, files: fileRows.length },
  });
  emitEvent('archive:updated', { action: 'company:deleted', companyId: current.id });
  return {
    id: current.id,
    name: current.name,
    deletedFiles: fileRows.length,
    deletedCategories: Number(categoryRow?.count || 0),
    deletedFolders: Number(folderRow?.count || 0),
  };
}
