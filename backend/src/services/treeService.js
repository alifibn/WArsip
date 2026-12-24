import { query } from '../db/pool.js';
import { serializeDate } from '../utils/validate.js';
import { loadDirectoryIndex } from './folderService.js';

function serializeTreeFile(row, folderPath = null) {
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
    thumbnailUrl: hasThumbnail ? `/api/files/${row.id}/thumbnail` : null,
    categoryId: row.category_id,
    folderId: row.folder_id ?? null,
    path: folderPath ? `${folderPath}/${row.display_name}` : `/${row.display_name}`,
    folderPath,
    createdAt: serializeDate(row.created_at),
  };
}

/**
 * Bangun pohon arsip lengkap: Kategori → Folder → Subfolder → File.
 * Setiap node punya fileCount & totalSize (termasuk turunan) untuk ditampilkan di tree view.
 */
export async function getArchiveTree({ includeFiles = true } = {}) {
  const index = await loadDirectoryIndex();
  const fileRows = await query(
    `SELECT id, category_id, folder_id, display_name, extension, kind, size_bytes, thumbnail_file, created_at
     FROM files ORDER BY display_name ASC`,
  );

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
      categoryId: folder.categoryId,
      parentId: folder.parentId ?? null,
      name: folder.name,
      path: entry.path,
      depth: entry.depth,
      directFileCount: files.length,
      fileCount,
      totalSize,
      createdAt: serializeDate(entry.createdAt),
      children,
    };
    if (includeFiles) node.files = files;
    return node;
  };

  const categories = index.categories.map((category) => {
    const children = index.rootChildren(category.id).map(buildFolderNode);
    const files = (filesByCategoryRoot.get(category.id) || []).map((file) => ({
      ...file,
      folderPath: `/${category.name}`,
      path: `/${category.name}/${file.name}`,
    }));
    const directSize = files.reduce((sum, item) => sum + item.sizeBytes, 0);
    const fileCount = files.length + children.reduce((sum, child) => sum + child.fileCount, 0);
    const totalSize = directSize + children.reduce((sum, child) => sum + child.totalSize, 0);
    const node = {
      key: `category:${category.id}`,
      type: 'category',
      id: category.id,
      name: category.name,
      description: category.description ?? null,
      path: `/${category.name}`,
      directFileCount: files.length,
      fileCount,
      totalSize,
      createdAt: serializeDate(category.createdAt),
      children,
    };
    if (includeFiles) node.files = files;
    return node;
  });

  return {
    categories,
    totals: {
      categories: categories.length,
      folders: index.folders.length,
      files: categories.reduce((sum, category) => sum + category.fileCount, 0),
      sizeBytes: categories.reduce((sum, category) => sum + category.totalSize, 0),
    },
  };
}
