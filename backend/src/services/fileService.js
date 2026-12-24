import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execute, query, queryOne } from '../db/pool.js';
import { env } from '../config/env.js';
import { emitEvent } from '../realtime/socket.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { basicMetadata } from '../utils/fileKinds.js';
import { parseJsonColumn } from '../utils/json.js';
import {
  baseWithoutExtension,
  ensureExtension,
  randomUuid,
  resolveStoredPath,
  safeExtension,
  safeUnlink,
  sanitizeFileName,
  sha256File,
  storagePath,
  storageRelative,
  thumbnailPath,
  uniqueFileName,
} from '../utils/paths.js';
import { serializeDate } from '../utils/validate.js';
import { logActivity } from './activityService.js';
import { loadDirectoryIndex } from './folderService.js';
import { processWithPython } from './pythonService.js';

/** Bentuk file yang aman & konsisten untuk dikirim ke frontend. */
export function serializeFile(row, index = null) {
  const companyRow = index?.companyById.get(row.company_id);
  const companyName = row.company_name ?? companyRow?.name ?? '';
  const companySlug = row.company_slug ?? companyRow?.slug ?? '';
  const category = index?.categoryById.get(row.category_id);
  const categoryName = row.category_name ?? category?.name ?? '';
  const categorySlug = category?.slug ?? '';
  const folderEntry = row.folder_id ? index?.entries.get(row.folder_id) : null;
  const folderPath = folderEntry ? folderEntry.path : `/${companyName}/${categoryName}`;
  const meta = parseJsonColumn(row.meta, null);
  const hasThumbnail = Boolean(row.thumbnail_file);
  return {
    id: row.id,
    uuid: row.uuid,
    name: row.display_name,
    originalName: row.original_name,
    extension: row.extension,
    mimeType: row.mime_type,
    kind: row.kind,
    sizeBytes: Number(row.size_bytes || 0),
    width: row.width ?? null,
    height: row.height ?? null,
    pageCount: row.page_count ?? null,
    excerpt: row.excerpt ?? null,
    title: meta?.title ?? null,
    author: meta?.author ?? null,
    details: meta?.details ?? null,
    source: row.source,
    senderName: row.sender_name ?? null,
    senderNumber: row.sender_number ?? null,
    companyId: row.company_id ?? category?.companyId ?? null,
    companyName,
    companySlug,
    categoryId: row.category_id,
    categoryName,
    categorySlug,
    folderId: row.folder_id ?? null,
    folderPath,
    displayPath: `${folderPath}/${row.display_name}`,
    relativePath: row.relative_path,
    hasThumbnail,
    thumbnailUrl: hasThumbnail ? `${env.apiBasePath}/files/${row.id}/thumbnail` : null,
    previewUrl: `${env.apiBasePath}/files/${row.id}/preview`,
    downloadUrl: `${env.apiBasePath}/files/${row.id}/download`,
    createdAt: serializeDate(row.created_at),
    updatedAt: serializeDate(row.updated_at),
  };
}

export async function getFileRow(id) {
  const row = await queryOne(
    `SELECT f.*, c.name AS category_name, co.name AS company_name, co.slug AS company_slug
     FROM files f
     JOIN categories c ON c.id = f.category_id
     JOIN companies co ON co.id = f.company_id
     WHERE f.id = ?`,
    [id],
  );
  if (!row) throw notFound('File tidak ditemukan');
  return row;
}

export async function getSerializedFile(id) {
  const [row, index] = await Promise.all([getFileRow(id), loadDirectoryIndex()]);
  return serializeFile(row, index);
}

/** Pilih nama fisik unik; `ignoreName` mengizinkan rename yang hanya mengubah kapitalisasi. */
function pickStoredName(directoryAbs, base, ext, ignoreName = null) {
  let counter = 1;
  while (counter <= 999) {
    const candidate = counter === 1 ? `${base}${ext}` : `${base} (${counter})${ext}`;
    if (ignoreName && candidate.toLowerCase() === String(ignoreName).toLowerCase()) return candidate;
    if (!fs.existsSync(path.join(directoryAbs, candidate))) return candidate;
    counter += 1;
  }
  throw conflict('Terlalu banyak file dengan nama yang sama di folder ini');
}

/** Pindahkan file di dalam storage (fallback copy+unlink untuk beda device). */
async function moveIntoPlace(sourceAbs, destAbs) {
  await fsp.mkdir(path.dirname(destAbs), { recursive: true });
  try {
    await fsp.rename(sourceAbs, destAbs);
  } catch (error) {
    if (error.code !== 'EXDEV') throw error;
    await fsp.copyFile(sourceAbs, destAbs);
    await safeUnlink(sourceAbs);
  }
}

/**
 * Inti alur pengarsipan: pindahkan file ke folder tujuan, proses metadata
 * via Python (fallback metadata dasar), simpan ke MySQL, catat aktivitas,
 * dan broadcast perubahan real-time.
 */
export async function ingestFile({
  sourcePath,
  originalName,
  customName = null,
  companyId = null,
  categoryId,
  folderId = null,
  source = 'dashboard',
  senderName = null,
  senderNumber = null,
  actor = 'admin',
  createdAt = null,
  uuid = null,
}) {
  const index = await loadDirectoryIndex();
  const { company, category, folder, segments } = index.directorySegments({ companyId, categoryId, folderId });

  const cleanOriginal = sanitizeFileName(originalName || 'file');
  const ext = safeExtension(cleanOriginal);
  const fallbackBase = baseWithoutExtension(cleanOriginal) || 'file';

  let displayBase = fallbackBase;
  if (customName) {
    const cleaned = sanitizeFileName(customName);
    displayBase = baseWithoutExtension(cleaned) || fallbackBase;
  }

  const directoryAbs = storagePath(...segments);
  await fsp.mkdir(directoryAbs, { recursive: true });

  // Hindari display_name duplikat dalam folder yang sama.
  const existing = await query(
    'SELECT display_name FROM files WHERE category_id = ? AND folder_id <=> ?',
    [category.id, folder?.id ?? null],
  );
  const taken = new Set(existing.map((row) => String(row.display_name).toLowerCase()));
  let displayName = ensureExtension(displayBase, ext);
  let counter = 2;
  while (taken.has(displayName.toLowerCase())) {
    displayName = `${displayBase} (${counter})${ext}`;
    counter += 1;
  }

  const storedName = uniqueFileName(directoryAbs, baseWithoutExtension(displayName), ext);
  const destAbs = path.join(directoryAbs, storedName);
  const sourceAbs = path.resolve(sourcePath);
  if (!fs.existsSync(sourceAbs)) throw badRequest('File sementara tidak ditemukan');

  await moveIntoPlace(sourceAbs, destAbs);
  try {
    const fileUuid = uuid || randomUuid();
    const thumbnailFileCandidate = `${fileUuid}.jpg`;
    const processed = await processWithPython({
      absoluteFilePath: destAbs,
      thumbnailFileName: thumbnailFileCandidate,
    });
    const meta = processed || basicMetadata(destAbs, cleanOriginal);
    const checksum = await sha256File(destAbs).catch(() => null);
    const thumbnailFile = processed?.thumbnail_created ? thumbnailFileCandidate : null;
    const relativePath = [...segments, storedName].join('/');
    const metaJson = JSON.stringify({
      title: meta.title || null,
      author: meta.author || null,
      details: meta.details || {},
    });
    const sizeBytes = Number(meta.size_bytes ?? fs.statSync(destAbs).size);
    const extension = meta.extension || ext.replace(/^\./, '') || '';

    const columns = [
      'uuid', 'company_id', 'category_id', 'folder_id', 'display_name', 'original_name', 'stored_name',
      'relative_path', 'extension', 'mime_type', 'kind', 'size_bytes', 'checksum',
      'width', 'height', 'page_count', 'thumbnail_file', 'excerpt', 'meta',
      'source', 'sender_name', 'sender_number',
    ];
    const values = [
      fileUuid, company.id, category.id, folder?.id ?? null, displayName, cleanOriginal, storedName,
      relativePath, extension, meta.mime_type || 'application/octet-stream', meta.kind || 'other',
      sizeBytes, checksum, meta.width ?? null, meta.height ?? null, meta.page_count ?? null,
      thumbnailFile, meta.excerpt || null, metaJson, source, senderName, senderNumber,
    ];
    if (createdAt) {
      columns.push('created_at', 'updated_at');
      values.push(createdAt, createdAt);
    }
    const result = await execute(
      `INSERT INTO files (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
      values,
    );

    if (!createdAt) {
      const fromWhatsApp = source === 'whatsapp';
      await logActivity({
        type: fromWhatsApp ? 'whatsapp_upload' : 'upload',
        title: fromWhatsApp
          ? `File dari WhatsApp diarsipkan: ${displayName}`
          : `File diunggah: ${displayName}`,
        description: `/${company.name}/${category.name}${folder ? `/${folder.names.join('/')}` : ''}/${displayName}`,
        actor: fromWhatsApp && senderName ? `${senderName} (WhatsApp)` : actor,
        fileId: result.insertId,
        meta: {
          companyId: company.id,
          categoryId: category.id,
          folderId: folder?.id ?? null,
          sizeBytes,
          source,
        },
      });
    }
    emitEvent('archive:updated', {
      action: 'file:created',
      fileId: result.insertId,
      companyId: company.id,
      categoryId: category.id,
      folderId: folder?.id ?? null,
    });

    const row = await getFileRow(result.insertId);
    const freshIndex = await loadDirectoryIndex();
    return serializeFile(row, freshIndex);
  } catch (error) {
    // Jangan tinggalkan file yatim di storage bila pencatatan DB gagal.
    await safeUnlink(destAbs);
    throw error;
  }
}

export async function renameFile({ id, name, actor = 'admin' }) {
  const row = await getFileRow(id);
  const cleanInput = sanitizeFileName(name);
  const ext =
    safeExtension(row.stored_name) || safeExtension(row.display_name) || (row.extension ? `.${row.extension}` : '');
  const newBase = baseWithoutExtension(cleanInput) || baseWithoutExtension(row.display_name) || 'file';
  const newDisplay = ensureExtension(newBase, ext);

  if (newDisplay === row.display_name) return getSerializedFile(id);

  const duplicate = await queryOne(
    'SELECT id FROM files WHERE category_id = ? AND folder_id <=> ? AND LOWER(display_name) = LOWER(?) AND id <> ?',
    [row.category_id, row.folder_id ?? null, newDisplay, row.id],
  );
  if (duplicate) throw conflict('Nama file sudah digunakan di folder ini');

  const oldAbs = resolveStoredPath(row.relative_path);
  const directoryAbs = path.dirname(oldAbs);
  const newStored = pickStoredName(directoryAbs, newBase, ext, row.stored_name);
  const newAbs = path.join(directoryAbs, newStored);

  let renamed = false;
  if (fs.existsSync(oldAbs) && oldAbs !== newAbs) {
    await fsp.rename(oldAbs, newAbs);
    renamed = true;
  }
  try {
    await execute('UPDATE files SET display_name = ?, stored_name = ?, relative_path = ? WHERE id = ?', [
      newDisplay,
      newStored,
      storageRelative(newAbs),
      row.id,
    ]);
  } catch (error) {
    if (renamed) {
      try {
        await fsp.rename(newAbs, oldAbs);
      } catch {
        /* upaya rollback terbaik */
      }
    }
    throw error;
  }

  await logActivity({
    type: 'file_renamed',
    title: `File diganti nama: ${row.display_name} → ${newDisplay}`,
    actor,
    fileId: row.id,
  });
  emitEvent('archive:updated', { action: 'file:updated', fileId: row.id });
  return getSerializedFile(id);
}

export async function moveFile({ id, categoryId, folderId = null, actor = 'admin' }) {
  const row = await getFileRow(id);
  const index = await loadDirectoryIndex();
  const target = index.directorySegments({ categoryId, folderId });

  if (row.category_id === target.category.id && (row.folder_id ?? null) === (target.folder?.id ?? null)) {
    return getSerializedFile(id);
  }

  const directoryAbs = storagePath(...target.segments);
  await fsp.mkdir(directoryAbs, { recursive: true });

  const existing = await query(
    'SELECT display_name FROM files WHERE category_id = ? AND folder_id <=> ? AND id <> ?',
    [target.category.id, target.folder?.id ?? null, row.id],
  );
  const taken = new Set(existing.map((item) => String(item.display_name).toLowerCase()));
  const ext = safeExtension(row.display_name) || (row.extension ? `.${row.extension}` : '');
  const base = baseWithoutExtension(row.display_name) || 'file';
  let newDisplay = row.display_name;
  let counter = 2;
  while (taken.has(newDisplay.toLowerCase())) {
    newDisplay = `${base} (${counter})${ext}`;
    counter += 1;
  }
  const newStored = uniqueFileName(directoryAbs, baseWithoutExtension(newDisplay), ext);

  const oldAbs = resolveStoredPath(row.relative_path);
  const newAbs = path.join(directoryAbs, newStored);
  let moved = false;
  if (fs.existsSync(oldAbs)) {
    await moveIntoPlace(oldAbs, newAbs);
    moved = true;
  }
  try {
    await execute(
      `UPDATE files SET company_id = ?, category_id = ?, folder_id = ?, display_name = ?, stored_name = ?, relative_path = ?
       WHERE id = ?`,
      [
        target.company.id,
        target.category.id,
        target.folder?.id ?? null,
        newDisplay,
        newStored,
        storageRelative(newAbs),
        row.id,
      ],
    );
  } catch (error) {
    if (moved) {
      try {
        await moveIntoPlace(newAbs, oldAbs);
      } catch {
        /* upaya rollback terbaik */
      }
    }
    throw error;
  }

  await logActivity({
    type: 'file_moved',
    title: `File dipindahkan: ${row.display_name}`,
    description: `${row.relative_path} → ${storageRelative(newAbs)}`,
    actor,
    fileId: row.id,
  });
  emitEvent('archive:updated', { action: 'file:updated', fileId: row.id });
  return getSerializedFile(id);
}

export async function deleteFile({ id, actor = 'admin' }) {
  const row = await getFileRow(id);
  const abs = resolveStoredPath(row.relative_path);
  await safeUnlink(abs);
  if (row.thumbnail_file) await safeUnlink(thumbnailPath(row.thumbnail_file));
  await execute('DELETE FROM files WHERE id = ?', [row.id]);

  await logActivity({
    type: 'file_deleted',
    title: `File dihapus: ${row.display_name}`,
    description: `/${row.relative_path}`,
    actor,
    meta: { categoryId: row.category_id, folderId: row.folder_id ?? null },
  });
  emitEvent('archive:updated', {
    action: 'file:deleted',
    fileId: row.id,
    categoryId: row.category_id,
    folderId: row.folder_id ?? null,
  });
  return { id: row.id, name: row.display_name, categoryName: row.category_name };
}
