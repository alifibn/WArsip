import { query } from '../db/pool.js';
import { env } from '../config/env.js';
import { serializeDate } from '../utils/validate.js';
import { loadDirectoryIndex } from './folderService.js';

function serializeTreeFile(row) {
  const hasThumbnail = Boolean(row.thumbnail_file);
  return {
    key: `file:${row.id}`,
    type: 'file',
    id: row.id,
    name: row.display_name,
    extension: row.extension,
    kind: row.kind,
    sizeBytes: Number(row.size_bytes || 0),
    hasThumbnail,
    thumbnailUrl: hasThumbnail ? `${env.apiBasePath}/files/${row.id}/thumbnail` : null,
    companyId: row.company_id,
    categoryId: row.category_id,
    folderId: row.folder_id ?? null,
    path: `/${row.display_name}`,
    folderPath: null,
    createdAt: serializeDate(row.created_at),
  };
}

/**
 * Bangun pohon arsip lengkap: Perusahaan → Kategori → Folder → Subfolder → File.
 * Setiap node punya fileCount & totalSize (termasuk turunan) untuk ditampilkan di tree view.
 *
 * `allowedCompanyIds` (opsional): `null`/undefined = tanpa batas (admin),
 * array = hanya perusahaan tersebut yang dibangun (RBAC user & bot WhatsApp).
 */
export async function getArchiveTree({ includeFiles = true, companyId = null, allowedCompanyIds = null } = {}) {
  const index = await loadDirectoryIndex();
  const fileRows = await query(
    `SELECT id, company_id, category_id, folder_id, display_name, extension, kind, size_bytes, thumbnail_file, created_at
     FROM files ORDER BY display_name ASC`,
  );

  const allowedSet =
    Array.isArray(allowedCompanyIds) ? new Set(allowedCompanyIds.map((id) => Number(id))) : null;
  const isCompanyVisible = (id) => {
    if (companyId && Number(companyId) !== Number(id)) return false;
    if (!allowedSet) return true;
    return allowedSet.has(Number(id));
  };

  const filesByFolder = new Map();
  const filesByCategoryRoot = new Map();
  for (const row of fileRows) {
    const item = serializeTreeFile(row);
    if (row.folder_id) {
      if (!filesByFolder.has(row.folder_id)) filesByFolder.set(row.folder_id, []);
      filesByFolder.get(row.folder_id).push(item);
    } else {
      if (!filesByCategoryRoot.has(row.category_id)) filesByCategoryRoot.set(row.category_id, []);
      filesByCategoryRoot.get(row.category_id).push(item);
    }
  }

  const buildFolderNode = (folder) => {
    const entry = index.getFolder(folder.id);
    const children = index.childFolders(folder.id).map(buildFolderNode);
    const files = (filesByFolder.get(folder.id) || []).map((file) => ({
      ...file,
      companyId: entry.companyId,
      folderPath: entry.path,
      path: `${entry.path}/${file.name}`,
    }));
    const directSize = files.reduce((sum, item) => sum + item.sizeBytes, 0);
    const fileCount = files.length + children.reduce((sum, child) => sum + child.fileCount, 0);
    const totalSize = directSize + children.reduce((sum, child) => sum + child.totalSize, 0);
    const node = {
      key: `folder:${folder.id}`,
      type: 'folder',
      id: folder.id,
      companyId: entry.companyId,
      companyName: entry.companyName,
      companySlug: entry.companySlug,
      categoryId: folder.categoryId,
      categoryName: entry.categoryName,
      parentId: folder.parentId ?? null,
      sortOrder: Number(folder.sortOrder ?? 0),
      name: folder.name,
      path: entry.path,
      depth: entry.depth,
      childFolderCount: children.length,
      directFileCount: files.length,
      fileCount,
      totalSize,
      createdAt: serializeDate(entry.createdAt),
      children,
    };
    if (includeFiles) node.files = files;
    return node;
  };

  const buildCategoryNode = (category, company) => {
    const children = index.rootChildren(category.id).map(buildFolderNode);
    const rootPath = `/${company.name}/${category.name}`;
    const files = (filesByCategoryRoot.get(category.id) || []).map((file) => ({
      ...file,
      folderPath: rootPath,
      path: `${rootPath}/${file.name}`,
    }));
    const directSize = files.reduce((sum, item) => sum + item.sizeBytes, 0);
    const fileCount = files.length + children.reduce((sum, child) => sum + child.fileCount, 0);
    const totalSize = directSize + children.reduce((sum, child) => sum + child.totalSize, 0);
    const node = {
      key: `category:${category.id}`,
      type: 'category',
      id: category.id,
      companyId: company.id,
      companyName: company.name,
      companySlug: company.slug,
      parentId: category.parentId ?? null,
      sortOrder: Number(category.sortOrder ?? 0),
      name: category.name,
      slug: category.slug,
      description: category.description ?? null,
      path: rootPath,
      childFolderCount: children.length,
      directFileCount: files.length,
      fileCount,
      totalSize,
      createdAt: serializeDate(category.createdAt),
      children,
    };
    if (includeFiles) node.files = files;
    return node;
  };

  const companyNodes = index.companies
    .filter((company) => isCompanyVisible(company.id))
    .map((company) => {
      const categories = index
        .categoriesByCompany(company.id)
        .map((category) => buildCategoryNode(category, company));
      const fileCount = categories.reduce((sum, category) => sum + category.fileCount, 0);
      const totalSize = categories.reduce((sum, category) => sum + category.totalSize, 0);
      return {
        key: `company:${company.id}`,
        type: 'company',
        id: company.id,
        name: company.name,
        slug: company.slug,
        shortName: company.shortName ?? null,
        description: company.description ?? null,
        isActive: Boolean(company.isActive),
        sortOrder: Number(company.sortOrder ?? 0),
        path: `/${company.name}`,
        categoryCount: categories.length,
        fileCount,
        totalSize,
        createdAt: serializeDate(company.createdAt),
        children: categories,
      };
    });

  const scopeCategories = index.categories.filter((category) => isCompanyVisible(category.companyId));
  const scopeFolders = index.folders.filter((folder) => {
    const category = index.categoryById.get(folder.categoryId);
    return category ? isCompanyVisible(category.companyId) : false;
  });

  return {
    companies: companyNodes,
    totals: {
      companies: companyNodes.length,
      categories: scopeCategories.length,
      folders: scopeFolders.length,
      files: companyNodes.reduce((sum, company) => sum + company.fileCount, 0),
      sizeBytes: companyNodes.reduce((sum, company) => sum + company.totalSize, 0),
    },
  };
}
