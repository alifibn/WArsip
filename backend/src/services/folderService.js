import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { MAX_FOLDER_DEPTH } from '../config/env.js';
import { execute, query, queryOne, withTransaction } from '../db/pool.js';
import { emitEvent } from '../realtime/socket.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import { normalizeOrderPayload } from '../utils/order.js';
import { sanitizeName, storagePath, thumbnailPath } from '../utils/paths.js';
import { toSlug, uniqueSlug } from '../utils/slug.js';
import { logActivity } from './activityService.js';
import { findCompanyByNameOrSlug } from './companyService.js';

/**
 * Indeks direktori di memori: Perusahaan → Kategori → Folder (bertingkat).
 * Path tampilan memakai nama asli, sedangkan path fisik di storage memakai slug:
 *   storage/{company_slug}/{category_slug}/{subfolder...}/{filename}
 */
export async function loadDirectoryIndex() {
  const [companies, categories, folders] = await Promise.all([
    query(
      `SELECT id, name, slug, short_name AS shortName, description, is_active AS isActive,
              sort_order AS sortOrder, created_at AS createdAt
       FROM companies ORDER BY sort_order ASC, id ASC`,
    ),
    query(
      `SELECT id, company_id AS companyId, parent_id AS parentId, name, slug, description,
              sort_order AS sortOrder, created_at AS createdAt
       FROM categories ORDER BY sort_order ASC, id ASC`,
    ),
    query(
      `SELECT id, company_id AS companyId, category_id AS categoryId, parent_id AS parentId, name,
              sort_order AS sortOrder, created_at AS createdAt
       FROM folders ORDER BY sort_order ASC, id ASC`,
    ),
  ]);

  const companyById = new Map(companies.map((company) => [company.id, company]));
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const folderById = new Map(folders.map((folder) => [folder.id, folder]));
  const childrenByParent = new Map();
  const childrenByFolder = new Map();

  for (const folder of folders) {
    const parentKey = `${folder.categoryId}:${folder.parentId ?? 'root'}`;
    if (!childrenByParent.has(parentKey)) childrenByParent.set(parentKey, []);
    childrenByParent.get(parentKey).push(folder);
    if (folder.parentId) {
      if (!childrenByFolder.has(folder.parentId)) childrenByFolder.set(folder.parentId, []);
      childrenByFolder.get(folder.parentId).push(folder);
    }
  }

  const entries = new Map();
  const resolveEntry = (folderId, guard = new Set()) => {
    const cached = entries.get(folderId);
    if (cached) return cached;
    const folder = folderById.get(folderId);
    if (!folder) throw notFound('Folder tidak ditemukan');
    if (guard.has(folderId)) throw badRequest('Struktur folder tidak valid (siklus terdeteksi)');
    guard.add(folderId);
    const category = categoryById.get(folder.categoryId);
    if (!category) throw notFound('Kategori folder tidak ditemukan');
    const company = companyById.get(category.companyId);
    if (!company) throw notFound('Perusahaan kategori tidak ditemukan');
    const parentEntry = folder.parentId ? resolveEntry(folder.parentId, guard) : null;
    const names = parentEntry ? [...parentEntry.names, folder.name] : [folder.name];
    const entry = {
      ...folder,
      names,
      depth: names.length,
      path: `/${company.name}/${category.name}/${names.join('/')}`,
      companyId: company.id,
      companyName: company.name,
      companySlug: company.slug,
      categoryName: category.name,
      categorySlug: category.slug,
      physicalSegments: [company.slug, category.slug, ...names],
      physicalPath: `${company.slug}/${category.slug}/${names.join('/')}`,
    };
    entries.set(folderId, entry);
    return entry;
  };
  for (const folder of folders) resolveEntry(folder.id);

  function getCompany(companyId) {
    const company = companyById.get(Number(companyId));
    if (!company) throw notFound('Perusahaan tidak ditemukan');
    return company;
  }
  function getCategory(categoryId) {
    const category = categoryById.get(Number(categoryId));
    if (!category) throw notFound('Kategori tidak ditemukan');
    return { ...category, company: getCompany(category.companyId) };
  }
  function getFolder(folderId) {
    const entry = entries.get(Number(folderId));
    if (!entry) throw notFound('Folder tidak ditemukan');
    return entry;
  }
  function categoriesByCompany(companyId) {
    return categories.filter((category) => category.companyId === Number(companyId));
  }
  /** Anak folder langsung dari sebuah kategori (parent_id = NULL), urut sort_order. */
  function rootChildren(categoryId) {
    return childrenByParent.get(`${Number(categoryId)}:root`) || [];
  }
  function childFolders(folderId) {
    return childrenByFolder.get(Number(folderId)) || [];
  }
  function descendantFolderIds(folderId) {
    const result = [];
    const stack = [Number(folderId)];
    while (stack.length) {
      const current = stack.pop();
      result.push(current);
      for (const child of childFolders(current)) stack.push(child.id);
    }
    return result;
  }
  function directorySegments({ companyId = null, categoryId, folderId = null }) {
    const category = getCategory(categoryId);
    const company = category.company;
    if (companyId !== null && companyId !== undefined && Number(companyId) !== company.id) {
      throw badRequest('Kategori tidak berada di perusahaan yang dipilih');
    }
    if (folderId === null || folderId === undefined) {
      return {
        company,
        category,
        folder: null,
        segments: [company.slug, category.slug],
        path: `/${company.name}/${category.name}`,
      };
    }
    const folder = getFolder(folderId);
    if (folder.categoryId !== category.id) {
      throw badRequest('Folder tidak berada dalam kategori yang dipilih');
    }
    return {
      company,
      category,
      folder,
      segments: [company.slug, category.slug, ...folder.names],
      path: folder.path,
    };
  }

  return {
    companies,
    categories,
    folders,
    companyById,
    categoryById,
    folderById,
    entries,
    getCompany,
    getCategory,
    getFolder,
    categoriesByCompany,
    rootChildren,
    childFolders,
    descendantFolderIds,
    directorySegments,
  };
}

function resolveParent(index, categoryId, parentId) {
  const category = index.getCategory(categoryId);
  if (parentId === null || parentId === undefined) return { category, parent: null };
  const parent = index.getFolder(parentId);
  if (parent.categoryId !== category.id) {
    throw badRequest('Folder induk tidak berada dalam kategori yang dipilih');
  }
  return { category, parent };
}

function sqlPlaceholders(count) {
  return Array.from({ length: count }, () => '?').join(', ');
}

async function cleanupThumbnails(fileNames = []) {
  for (const name of fileNames) {
    if (!name) continue;
    try {
      await fsp.rm(thumbnailPath(name), { force: true });
    } catch {
      /* thumbnail mungkin sudah tidak ada */
    }
  }
}

// ------------------------------------------------------------------
// KATEGORI
// ------------------------------------------------------------------

export async function createCategory({
  companyId,
  name,
  description = null,
  actor = 'admin',
  createdAt = null,
  emit = true,
}) {
  const index = await loadDirectoryIndex();
  const company = index.getCompany(companyId);
  const cleanName = sanitizeName(name, { label: 'Nama kategori', maxLength: 80 });

  const existing = await queryOne('SELECT id FROM categories WHERE company_id = ? AND LOWER(name) = LOWER(?)', [
    company.id,
    cleanName,
  ]);
  if (existing) throw conflict(`Kategori "${cleanName}" sudah ada di ${company.name}`);

  const takenSlugs = new Set(index.categoriesByCompany(company.id).map((category) => category.slug));
  const slug = uniqueSlug(toSlug(cleanName, { fallback: 'kategori', maxLength: 80 }), takenSlugs);

  const cleanDescription =
    description === null || description === undefined ? null : String(description).trim().slice(0, 255) || null;

  const orderRow = await queryOne(
    'SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM categories WHERE company_id = ?',
    [company.id],
  );
  const columns = ['company_id', 'name', 'slug', 'description', 'sort_order'];
  const values = [company.id, cleanName, slug, cleanDescription, Number(orderRow?.next || 1)];
  if (createdAt) {
    columns.push('created_at', 'updated_at');
    values.push(createdAt, createdAt);
  }
  const result = await execute(
    `INSERT INTO categories (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    values,
  );

  fs.mkdirSync(storagePath(company.slug, slug), { recursive: true });

  const category = {
    id: result.insertId,
    companyId: company.id,
    companyName: company.name,
    name: cleanName,
    slug,
    description: cleanDescription,
    path: `/${company.name}/${cleanName}`,
    physicalPath: `${company.slug}/${slug}`,
  };
  if (!createdAt) {
    await logActivity({
      type: 'category_created',
      title: `Kategori dibuat: ${category.path}`,
      description: cleanDescription,
      actor,
      meta: { companyId: company.id, categoryId: category.id },
    });
  }
  if (emit) emitEvent('archive:updated', { action: 'category:created', categoryId: category.id });
  return category;
}

export async function updateCategory({ id, name, description, actor = 'admin' }) {
  const index = await loadDirectoryIndex();
  const category = index.getCategory(id);
  const company = category.company;

  const newName = name !== undefined ? sanitizeName(name, { label: 'Nama kategori', maxLength: 80 }) : category.name;
  let newDescription = category.description ?? null;
  if (description !== undefined) {
    newDescription = description === null ? null : String(description).trim().slice(0, 255) || null;
  }

  if (newName !== category.name) {
    const duplicate = await queryOne(
      'SELECT id FROM categories WHERE company_id = ? AND LOWER(name) = LOWER(?) AND id <> ?',
      [company.id, newName, category.id],
    );
    if (duplicate) throw conflict(`Kategori "${newName}" sudah ada di ${company.name}`);
  }

  const takenSlugs = new Set(
    index
      .categoriesByCompany(company.id)
      .filter((item) => item.id !== category.id)
      .map((item) => item.slug),
  );
  const newSlug =
    newName === category.name
      ? category.slug
      : uniqueSlug(toSlug(newName, { fallback: 'kategori', maxLength: 80 }), takenSlugs);
  const slugChanged = newSlug !== category.slug;

  const oldDir = storagePath(company.slug, category.slug);
  const newDir = storagePath(company.slug, newSlug);
  let dirRenamed = false;
  if (slugChanged && fs.existsSync(oldDir)) {
    if (fs.existsSync(newDir)) throw conflict('Folder kategori dengan nama baru sudah ada di penyimpanan');
    await fsp.rename(oldDir, newDir);
    dirRenamed = true;
  }

  try {
    await execute('UPDATE categories SET name = ?, slug = ?, description = ? WHERE id = ?', [
      newName,
      newSlug,
      newDescription,
      category.id,
    ]);
    if (slugChanged) {
      await execute(
        `UPDATE files SET relative_path = CONCAT(?, SUBSTRING(relative_path, CHAR_LENGTH(?) + 1))
         WHERE category_id = ?`,
        [`${company.slug}/${newSlug}/`, `${company.slug}/${category.slug}/`, category.id],
      );
    }
  } catch (error) {
    if (slugChanged) {
      try {
        await execute('UPDATE categories SET name = ?, slug = ?, description = ? WHERE id = ?', [
          category.name,
          category.slug,
          category.description ?? null,
          category.id,
        ]);
      } catch {
        /* upaya rollback terbaik */
      }
      if (dirRenamed) {
        try {
          await fsp.rename(newDir, oldDir);
        } catch {
          /* upaya rollback terbaik */
        }
      }
    }
    throw error;
  }

  const renamed = newName !== category.name;
  const changed = renamed || slugChanged || newDescription !== (category.description ?? null);
  if (changed) {
    await logActivity({
      type: renamed ? 'category_renamed' : 'category_updated',
      title: renamed
        ? `Kategori diganti nama: /${company.name}/${category.name} → /${company.name}/${newName}`
        : `Kategori diperbarui: /${company.name}/${newName}`,
      actor,
      meta: { companyId: company.id, categoryId: category.id },
    });
    emitEvent('archive:updated', { action: 'category:updated', categoryId: category.id });
  }
  return {
    id: category.id,
    companyId: company.id,
    companyName: company.name,
    name: newName,
    slug: newSlug,
    description: newDescription,
    path: `/${company.name}/${newName}`,
  };
}

export async function deleteCategory({ id, actor = 'admin' }) {
  const index = await loadDirectoryIndex();
  const category = index.getCategory(id);
  const company = category.company;
  const files = await query('SELECT id, thumbnail_file FROM files WHERE category_id = ?', [category.id]);
  const folderCount = index.folders.filter((folder) => folder.categoryId === category.id).length;

  await fsp.rm(storagePath(company.slug, category.slug), { recursive: true, force: true });
  await execute('DELETE FROM categories WHERE id = ?', [category.id]);
  await cleanupThumbnails(files.map((file) => file.thumbnail_file));

  await logActivity({
    type: 'category_deleted',
    title: `Kategori dihapus: /${company.name}/${category.name}`,
    description: `${files.length} file dan ${folderCount} folder ikut dihapus`,
    actor,
    meta: { companyId: company.id, categoryId: category.id, files: files.length, folders: folderCount },
  });
  emitEvent('archive:updated', { action: 'category:deleted', categoryId: category.id });
  return {
    id: category.id,
    name: category.name,
    path: `/${company.name}/${category.name}`,
    deletedFiles: files.length,
    deletedFolders: folderCount,
  };
}

// ------------------------------------------------------------------
// FOLDER
// ------------------------------------------------------------------

export async function createFolder({
  categoryId,
  parentId = null,
  name,
  actor = 'admin',
  createdAt = null,
  emit = true,
}) {
  const index = await loadDirectoryIndex();
  const { category, parent } = resolveParent(index, categoryId, parentId);
  const company = category.company;
  const cleanName = sanitizeName(name, { label: 'Nama folder', maxLength: 80 });
  const depth = (parent ? parent.depth : 0) + 1;
  if (depth > MAX_FOLDER_DEPTH) throw badRequest(`Kedalaman folder maksimal ${MAX_FOLDER_DEPTH} tingkat`);

  const duplicate = await queryOne(
    'SELECT id FROM folders WHERE category_id = ? AND parent_id <=> ? AND LOWER(name) = LOWER(?)',
    [category.id, parentId ?? null, cleanName],
  );
  if (duplicate) throw conflict(`Folder "${cleanName}" sudah ada di lokasi ini`);

  const names = [...(parent ? parent.names : []), cleanName];
  fs.mkdirSync(storagePath(company.slug, category.slug, ...names), { recursive: true });

  const orderRow = await queryOne(
    'SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM folders WHERE category_id = ? AND parent_id <=> ?',
    [category.id, parentId ?? null],
  );
  const columns = ['company_id', 'category_id', 'parent_id', 'name', 'sort_order'];
  const values = [company.id, category.id, parentId ?? null, cleanName, Number(orderRow?.next || 1)];
  if (createdAt) {
    columns.push('created_at', 'updated_at');
    values.push(createdAt, createdAt);
  }
  const result = await execute(
    `INSERT INTO folders (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    values,
  );

  const folder = {
    id: result.insertId,
    companyId: company.id,
    companyName: company.name,
    categoryId: category.id,
    categoryName: category.name,
    parentId: parentId ?? null,
    name: cleanName,
    depth,
    path: `/${company.name}/${category.name}/${names.join('/')}`,
    physicalPath: `${company.slug}/${category.slug}/${names.join('/')}`,
  };
  if (!createdAt) {
    await logActivity({
      type: 'folder_created',
      title: `Folder dibuat: ${folder.path}`,
      actor,
      meta: { companyId: company.id, folderId: folder.id, categoryId: category.id },
    });
  }
  if (emit) emitEvent('archive:updated', { action: 'folder:created', folderId: folder.id, categoryId: category.id });
  return folder;
}

/**
 * Buat folder bertingkat dari path (dipakai bot `/newfolder`). Folder yang sudah ada dipakai ulang.
 * `allowedCompanyIds` (array) membatasi perusahaan/kategori yang boleh dipakai nomor WhatsApp.
 */
export async function createFolderByPath({
  companyName,
  categoryName,
  segments,
  actor = 'admin',
  allowedCompanyIds = null,
}) {
  const cleanSegments = segments.map((segment) => sanitizeName(segment, { label: 'Nama folder', maxLength: 80 }));
  if (!cleanSegments.length) throw badRequest('Nama folder wajib diisi');

  const index = await loadDirectoryIndex();
  const allowedSet = Array.isArray(allowedCompanyIds)
    ? new Set(allowedCompanyIds.map((id) => Number(id)))
    : null;
  const visibleCompanies = allowedSet
    ? index.companies.filter((company) => allowedSet.has(Number(company.id)))
    : index.companies;

  const company = companyName ? findCompanyByNameOrSlug(visibleCompanies, companyName) : null;
  if (companyName && !company) {
    // Bedakan "tidak ada" vs "ada tapi nomor ini tidak punya akses".
    if (allowedSet && findCompanyByNameOrSlug(index.companies, companyName)) {
      throw forbidden('Anda tidak memiliki akses ke perusahaan ini.');
    }
    throw notFound(`Perusahaan "${companyName}" tidak ditemukan`);
  }

  const matchesCategory = (category) =>
    category.name.toLowerCase() === String(categoryName || '').trim().toLowerCase();
  const candidates = index.categories.filter(
    (category) => matchesCategory(category) && (!allowedSet || allowedSet.has(Number(category.companyId))),
  );
  const category = company
    ? candidates.find((item) => item.companyId === company.id) || null
    : candidates.length === 1
      ? candidates[0]
      : candidates.find((item) => item.companyId === visibleCompanies[0]?.id) || candidates[0] || null;
  if (!category) {
    if (!companyName && allowedSet && index.categories.some(matchesCategory)) {
      throw forbidden('Anda tidak memiliki akses ke kategori perusahaan tersebut.');
    }
    throw notFound(`Kategori "${categoryName}" tidak ditemukan`);
  }

  let parentId = null;
  let lastId = null;
  for (const name of cleanSegments) {
    const existing = await queryOne(
      'SELECT id FROM folders WHERE category_id = ? AND parent_id <=> ? AND LOWER(name) = LOWER(?)',
      [category.id, parentId, name],
    );
    if (existing) {
      parentId = existing.id;
      lastId = existing.id;
      continue;
    }
    const created = await createFolder({ categoryId: category.id, parentId, name, actor });
    parentId = created.id;
    lastId = created.id;
  }

  const finalIndex = await loadDirectoryIndex();
  const entry = finalIndex.getFolder(lastId);
  return {
    id: entry.id,
    name: entry.name,
    path: entry.path,
    companyId: entry.companyId,
    companyName: entry.companyName,
    categoryId: entry.categoryId,
    categoryName: entry.categoryName,
  };
}

export async function updateFolder({ id, name, actor = 'admin' }) {
  const index = await loadDirectoryIndex();
  const folder = index.getFolder(id);
  const cleanName = sanitizeName(name, { label: 'Nama folder', maxLength: 80 });
  if (cleanName === folder.name) return { ...folder };

  const duplicate = await queryOne(
    'SELECT id FROM folders WHERE category_id = ? AND parent_id <=> ? AND LOWER(name) = LOWER(?) AND id <> ?',
    [folder.categoryId, folder.parentId ?? null, cleanName, folder.id],
  );
  if (duplicate) throw conflict(`Folder "${cleanName}" sudah ada di lokasi ini`);

  const oldNames = folder.names;
  const newNames = [...oldNames.slice(0, -1), cleanName];
  const oldAbs = storagePath(folder.companySlug, folder.categorySlug, ...oldNames);
  const newAbs = storagePath(folder.companySlug, folder.categorySlug, ...newNames);
  const oldPrefix = `${folder.companySlug}/${folder.categorySlug}/${oldNames.join('/')}/`;
  const newPrefix = `${folder.companySlug}/${folder.categorySlug}/${newNames.join('/')}/`;
  const subtreeIds = index.descendantFolderIds(folder.id);

  let dirRenamed = false;
  if (fs.existsSync(oldAbs)) {
    if (fs.existsSync(newAbs)) throw conflict('Folder dengan nama baru sudah ada di penyimpanan');
    await fsp.rename(oldAbs, newAbs);
    dirRenamed = true;
  }

  try {
    await execute('UPDATE folders SET name = ? WHERE id = ?', [cleanName, folder.id]);
    await execute(
      `UPDATE files SET relative_path = CONCAT(?, SUBSTRING(relative_path, CHAR_LENGTH(?) + 1))
       WHERE folder_id IN (${sqlPlaceholders(subtreeIds.length)})`,
      [newPrefix, oldPrefix, ...subtreeIds],
    );
  } catch (error) {
    try {
      await execute('UPDATE folders SET name = ? WHERE id = ?', [folder.name, folder.id]);
    } catch {
      /* upaya rollback terbaik */
    }
    if (dirRenamed) {
      try {
        await fsp.rename(newAbs, oldAbs);
      } catch {
        /* upaya rollback terbaik */
      }
    }
    throw error;
  }

  const newPath = `/${folder.companyName}/${folder.categoryName}/${newNames.join('/')}`;
  await logActivity({
    type: 'folder_renamed',
    title: `Folder diganti nama: ${folder.path} → ${newPath}`,
    actor,
    meta: { companyId: folder.companyId, folderId: folder.id, categoryId: folder.categoryId },
  });
  emitEvent('archive:updated', {
    action: 'folder:updated',
    folderId: folder.id,
    categoryId: folder.categoryId,
  });
  return {
    id: folder.id,
    companyId: folder.companyId,
    categoryId: folder.categoryId,
    parentId: folder.parentId,
    name: cleanName,
    path: newPath,
  };
}

export async function moveFolder({ id, targetCategoryId, targetParentId = null, actor = 'admin' }) {
  const index = await loadDirectoryIndex();
  const folder = index.getFolder(id);
  const { category: targetCategory, parent: targetParent } = resolveParent(index, targetCategoryId, targetParentId);
  const targetCompany = targetCategory.company;
  const sameCompany = targetCompany.id === folder.companyId;

  if (folder.categoryId === targetCategory.id && (folder.parentId ?? null) === (targetParentId ?? null)) {
    return {
      id: folder.id,
      companyId: folder.companyId,
      categoryId: folder.categoryId,
      parentId: folder.parentId,
      name: folder.name,
      path: folder.path,
    };
  }
  if (targetParent && targetParent.id === folder.id) {
    throw badRequest('Folder tidak dapat dipindahkan ke dalam dirinya sendiri');
  }
  const subtreeIds = index.descendantFolderIds(folder.id);
  if (targetParent && subtreeIds.includes(targetParent.id)) {
    throw badRequest('Folder tidak dapat dipindahkan ke dalam subfoldernya sendiri');
  }

  const duplicate = await queryOne(
    'SELECT id FROM folders WHERE category_id = ? AND parent_id <=> ? AND LOWER(name) = LOWER(?) AND id <> ?',
    [targetCategory.id, targetParentId ?? null, folder.name, folder.id],
  );
  if (duplicate) throw conflict(`Folder "${folder.name}" sudah ada di lokasi tujuan`);

  const newDepth = (targetParent ? targetParent.depth : 0) + 1;
  const maxSubtreeDepth = Math.max(...subtreeIds.map((folderId) => index.getFolder(folderId).depth));
  if (maxSubtreeDepth + (newDepth - folder.depth) > MAX_FOLDER_DEPTH) {
    throw badRequest(`Kedalaman folder maksimal ${MAX_FOLDER_DEPTH} tingkat`);
  }

  const oldNames = folder.names;
  const newNames = [...(targetParent ? targetParent.names : []), folder.name];
  const oldAbs = storagePath(folder.companySlug, folder.categorySlug, ...oldNames);
  const newAbs = storagePath(targetCompany.slug, targetCategory.slug, ...newNames);
  const oldPrefix = `${folder.companySlug}/${folder.categorySlug}/${oldNames.join('/')}/`;
  const newPrefix = `${targetCompany.slug}/${targetCategory.slug}/${newNames.join('/')}/`;
  const inClause = sqlPlaceholders(subtreeIds.length);

  let dirMoved = false;
  if (fs.existsSync(oldAbs)) {
    if (fs.existsSync(newAbs)) throw conflict('Folder dengan nama sama sudah ada di penyimpanan tujuan');
    await fsp.mkdir(path.dirname(newAbs), { recursive: true });
    await fsp.rename(oldAbs, newAbs);
    dirMoved = true;
  }

  const orderRow = await queryOne(
    'SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM folders WHERE category_id = ? AND parent_id <=> ? AND id <> ?',
    [targetCategory.id, targetParentId ?? null, folder.id],
  );
  const targetSortOrder = Number(orderRow?.next || 1);

  try {
    await execute('UPDATE folders SET company_id = ?, category_id = ?, parent_id = ?, sort_order = ? WHERE id = ?', [
      targetCompany.id,
      targetCategory.id,
      targetParentId ?? null,
      targetSortOrder,
      folder.id,
    ]);
    if (targetCategory.id !== folder.categoryId) {
      await execute(`UPDATE folders SET company_id = ?, category_id = ? WHERE id IN (${inClause})`, [
        targetCompany.id,
        targetCategory.id,
        ...subtreeIds,
      ]);
    }
    if (sameCompany) {
      await execute(
        `UPDATE files SET category_id = ?, relative_path = CONCAT(?, SUBSTRING(relative_path, CHAR_LENGTH(?) + 1))
         WHERE folder_id IN (${inClause})`,
        [targetCategory.id, newPrefix, oldPrefix, ...subtreeIds],
      );
    } else {
      await execute(
        `UPDATE files SET company_id = ?, category_id = ?,
                relative_path = CONCAT(?, SUBSTRING(relative_path, CHAR_LENGTH(?) + 1))
         WHERE folder_id IN (${inClause})`,
        [targetCompany.id, targetCategory.id, newPrefix, oldPrefix, ...subtreeIds],
      );
    }
  } catch (error) {
    try {
      await execute('UPDATE folders SET company_id = ?, category_id = ?, parent_id = ?, sort_order = ? WHERE id = ?', [
        folder.companyId,
        folder.categoryId,
        folder.parentId ?? null,
        folder.sortOrder ?? 0,
        folder.id,
      ]);
      if (targetCategory.id !== folder.categoryId) {
        await execute(`UPDATE folders SET company_id = ?, category_id = ? WHERE id IN (${inClause})`, [
          folder.companyId,
          folder.categoryId,
          ...subtreeIds,
        ]);
      }
      await execute(
        `UPDATE files SET company_id = ?, category_id = ?,
                relative_path = CONCAT(?, SUBSTRING(relative_path, CHAR_LENGTH(?) + 1))
         WHERE folder_id IN (${inClause})`,
        [folder.companyId, folder.categoryId, oldPrefix, newPrefix, ...subtreeIds],
      );
    } catch {
      /* upaya rollback terbaik */
    }
    if (dirMoved) {
      try {
        await fsp.rename(newAbs, oldAbs);
      } catch {
        /* upaya rollback terbaik */
      }
    }
    throw error;
  }

  const newPath = `/${targetCompany.name}/${targetCategory.name}/${newNames.join('/')}`;
  await logActivity({
    type: 'folder_moved',
    title: `Folder dipindahkan: ${folder.path} → ${newPath}`,
    actor,
    meta: { companyId: targetCompany.id, folderId: folder.id, categoryId: targetCategory.id },
  });
  emitEvent('archive:updated', {
    action: 'folder:moved',
    folderId: folder.id,
    categoryId: targetCategory.id,
  });
  return {
    id: folder.id,
    companyId: targetCompany.id,
    categoryId: targetCategory.id,
    parentId: targetParentId ?? null,
    name: folder.name,
    path: newPath,
  };
}

export async function deleteFolder({ id, actor = 'admin' }) {
  const index = await loadDirectoryIndex();
  const folder = index.getFolder(id);
  const subtreeIds = index.descendantFolderIds(folder.id);
  const files = await query(
    `SELECT id, thumbnail_file FROM files WHERE folder_id IN (${sqlPlaceholders(subtreeIds.length)})`,
    subtreeIds,
  );

  await fsp.rm(storagePath(folder.companySlug, folder.categorySlug, ...folder.names), {
    recursive: true,
    force: true,
  });
  await execute('DELETE FROM folders WHERE id = ?', [folder.id]);
  await cleanupThumbnails(files.map((file) => file.thumbnail_file));

  await logActivity({
    type: 'folder_deleted',
    title: `Folder dihapus: ${folder.path}`,
    description: `${files.length} file dan ${subtreeIds.length} folder ikut dihapus`,
    actor,
    meta: { companyId: folder.companyId, folderId: folder.id, categoryId: folder.categoryId },
  });
  emitEvent('archive:updated', {
    action: 'folder:deleted',
    folderId: folder.id,
    categoryId: folder.categoryId,
  });
  return {
    id: folder.id,
    name: folder.name,
    path: folder.path,
    deletedFiles: files.length,
    deletedFolders: subtreeIds.length,
  };
}

// ------------------------------------------------------------------
// PENGURUTAN KUSTOM (drag & drop di halaman /arsip)
// ------------------------------------------------------------------

/**
 * Simpan urutan kustom kategori di dalam satu perusahaan.
 * Menerima `{ orderedIds: [...] }` atau `{ items: [{ id, sort_order }] }`.
 */
export async function reorderCategories({ companyId = null, orderedIds, items, actor = 'admin' }) {
  const ids = normalizeOrderPayload({ orderedIds, items });
  const placeholders = ids.map(() => '?').join(', ');
  const rows = await query(
    `SELECT id, company_id AS companyId, name FROM categories WHERE id IN (${placeholders})`,
    ids,
  );
  if (rows.length !== ids.length) throw badRequest('Sebagian kategori tidak ditemukan');

  const companyIds = new Set(rows.map((row) => Number(row.companyId)));
  if (companyIds.size > 1) throw badRequest('Kategori yang diurutkan harus berasal dari perusahaan yang sama');
  const scopeCompanyId = companyId ? Number(companyId) : [...companyIds][0];
  if (companyId && !companyIds.has(Number(companyId))) {
    throw badRequest('Kategori tidak berada di perusahaan yang dipilih');
  }

  await withTransaction(async (connection) => {
    for (let index = 0; index < ids.length; index += 1) {
      await connection.execute('UPDATE categories SET sort_order = ? WHERE id = ?', [index + 1, ids[index]]);
    }
  });

  const byId = new Map(rows.map((row) => [row.id, row.name]));
  await logActivity({
    type: 'categories_reordered',
    title: 'Urutan kategori diperbarui',
    description: ids.map((id) => byId.get(id)).filter(Boolean).join(' → ').slice(0, 480),
    actor,
    meta: { companyId: scopeCompanyId, orderedIds: ids },
  });
  emitEvent('archive:updated', { action: 'categories:reordered', companyId: scopeCompanyId });
  return { ok: true, companyId: scopeCompanyId, orderedIds: ids };
}

/**
 * Simpan urutan saudara (siblings) pada pohon folder di level mana pun.
 * Semua ID wajib punya `category_id` dan `parent_id` yang sama sehingga
 * subfolder tidak mungkin terlempar ke induk/level lain.
 */
export async function reorderFolders({ orderedIds, items, categoryId = null, parentId = null, actor = 'admin' }) {
  const ids = normalizeOrderPayload({ orderedIds, items });
  const placeholders = ids.map(() => '?').join(', ');
  const rows = await query(
    `SELECT id, company_id AS companyId, category_id AS categoryId, parent_id AS parentId, name
       FROM folders WHERE id IN (${placeholders})`,
    ids,
  );
  if (rows.length !== ids.length) throw badRequest('Sebagian folder tidak ditemukan');

  const first = rows[0];
  const sameScope = rows.every(
    (row) =>
      Number(row.categoryId) === Number(first.categoryId) &&
      Number(row.parentId ?? 0) === Number(first.parentId ?? 0),
  );
  if (!sameScope) throw badRequest('Folder yang diurutkan harus memiliki induk dan kategori yang sama');
  if (categoryId !== null && categoryId !== undefined && Number(categoryId) !== Number(first.categoryId)) {
    throw badRequest('Folder tidak berada dalam kategori yang dipilih');
  }
  if (parentId !== null && parentId !== undefined && Number(parentId) !== Number(first.parentId ?? 0)) {
    throw badRequest('Folder tidak berada dalam induk yang dipilih');
  }

  await withTransaction(async (connection) => {
    for (let index = 0; index < ids.length; index += 1) {
      await connection.execute('UPDATE folders SET sort_order = ? WHERE id = ?', [index + 1, ids[index]]);
    }
  });

  const byId = new Map(rows.map((row) => [row.id, row.name]));
  await logActivity({
    type: 'folders_reordered',
    title: 'Urutan subfolder diperbarui',
    description: ids.map((id) => byId.get(id)).filter(Boolean).join(' → ').slice(0, 480),
    actor,
    meta: {
      companyId: first.companyId,
      categoryId: first.categoryId,
      parentId: first.parentId ?? null,
      orderedIds: ids,
    },
  });
  emitEvent('archive:updated', {
    action: 'folders:reordered',
    categoryId: first.categoryId,
    folderId: first.parentId ?? null,
  });
  return {
    ok: true,
    categoryId: first.categoryId,
    parentId: first.parentId ?? null,
    orderedIds: ids,
  };
}

