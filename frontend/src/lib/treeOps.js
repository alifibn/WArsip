/**
 * Operasi pohon arsip murni (immutable) untuk optimistic UI halaman `/arsip`.
 * Semua fungsi mengembalikan struktur pohon BARU tanpa memutasi data asli,
 * sehingga rollback cukup dengan mengembalikan snapshot sebelumnya.
 */

function cloneData(data) {
  if (typeof structuredClone === 'function') return structuredClone(data);
  return JSON.parse(JSON.stringify(data));
}

/** Peta `nodeKey → array children` untuk semua node bercabang. */
function collectGroups(nodes, groups = new Map()) {
  for (const node of nodes) {
    if (!node.children?.length) continue;
    groups.set(node.key, node.children);
    collectGroups(node.children, groups);
  }
  return groups;
}

/**
 * Pindahkan satu node cabang (perusahaan/kategori/folder) di antara saudara
 * satu level. `position`: `'before'` | `'after'` relatif terhadap node target.
 *
 * @returns {{ data: object, groupKey: string, orderedIds: number[] } | null}
 *          `null` bila tidak ada perubahan valid (level beda / urutan sama).
 */
export function reorderBranchSiblings(tree, { groupKey, draggedKey, targetKey, position }) {
  if (!tree?.companies?.length || !groupKey || !draggedKey || !targetKey || draggedKey === targetKey) return null;
  const next = cloneData(tree);
  const groups = collectGroups(next.companies);
  const list = groupKey === 'companies' ? next.companies : groups.get(groupKey);
  if (!Array.isArray(list)) return null;

  const fromIndex = list.findIndex((node) => node.key === draggedKey);
  const targetIndex = list.findIndex((node) => node.key === targetKey);
  if (fromIndex < 0 || targetIndex < 0) return null;
  // Perusahaan hanya boleh bertukar dengan perusahaan, folder dengan folder, dst.
  if (list[fromIndex].type !== list[targetIndex].type) return null;

  const beforeIds = list.map((node) => node.id);
  const [moved] = list.splice(fromIndex, 1);
  let insertAt = list.findIndex((node) => node.key === targetKey);
  if (insertAt < 0) return null;
  if (position === 'after') insertAt += 1;
  list.splice(insertAt, 0, moved);

  const orderedIds = list.map((node) => node.id);
  if (orderedIds.join(',') === beforeIds.join(',')) return null;
  return { data: next, groupKey, orderedIds };
}

/** Hitung ulang `fileCount`, `totalSize`, `directFileCount` dari bawah ke atas. */
function recomputeStats(nodes) {
  let files = 0;
  let size = 0;
  for (const node of nodes) {
    let childFiles = 0;
    let childSize = 0;
    if (node.children?.length) {
      const childStats = recomputeStats(node.children);
      childFiles = childStats.files;
      childSize = childStats.size;
    }
    const list = node.files || [];
    const directSize = list.reduce((sum, file) => sum + Number(file.sizeBytes || 0), 0);
    node.directFileCount = list.length;
    node.fileCount = list.length + childFiles;
    node.totalSize = directSize + childSize;
    if (node.type === 'folder' || node.type === 'category') node.childFolderCount = (node.children || []).length;
    if (node.type === 'company') node.categoryCount = (node.children || []).length;
    files += node.fileCount;
    size += node.totalSize;
  }
  return { files, size };
}

/**
 * Pindahkan satu file ke folder/subfolder (atau root kategori) lain.
 * Metadata file (folderId, categoryId, companyId, folderPath, path) ikut
 * diperbarui agar tree langsung konsisten tanpa menunggu server.
 *
 * @returns {{ data: object, file: object, sourceNode: object, targetNode: object } | null}
 */
export function moveFileBetweenNodes(tree, { fileKey, targetKey }) {
  if (!tree?.companies?.length || !fileKey || !targetKey) return null;
  const next = cloneData(tree);

  let movedFile = null;
  let sourceNode = null;
  const detach = (nodes) => {
    for (const node of nodes) {
      if (movedFile) return;
      const index = (node.files || []).findIndex((file) => file.key === fileKey);
      if (index >= 0) {
        movedFile = node.files.splice(index, 1)[0];
        sourceNode = node;
        return;
      }
      if (node.children?.length) detach(node.children);
    }
  };
  detach(next.companies);
  if (!movedFile || !sourceNode) return null;

  let targetNode = null;
  const locate = (nodes) => {
    for (const node of nodes) {
      if (targetNode) return;
      if (node.key === targetKey) {
        targetNode = node;
        return;
      }
      if (node.children?.length) locate(node.children);
    }
  };
  locate(next.companies);
  if (!targetNode || targetNode.type === 'file') return null;

  const targetFolderId = targetNode.type === 'folder' ? targetNode.id : null;
  const targetCategoryId = targetNode.type === 'folder' ? targetNode.categoryId : targetNode.id;
  const alreadyThere =
    Number(movedFile.folderId ?? 0) === Number(targetFolderId ?? 0) &&
    Number(movedFile.categoryId) === Number(targetCategoryId);
  if (alreadyThere) return null;

  movedFile.folderId = targetFolderId;
  movedFile.categoryId = targetCategoryId;
  movedFile.companyId = targetNode.companyId;
  movedFile.folderPath = targetNode.path;
  movedFile.path = `${targetNode.path}/${movedFile.name}`;

  targetNode.files = targetNode.files || [];
  targetNode.files.push(movedFile);
  targetNode.files.sort((a, b) => String(a.name).localeCompare(String(b.name), 'id'));
  recomputeStats(next.companies);

  return { data: next, file: movedFile, sourceNode, targetNode };
}
