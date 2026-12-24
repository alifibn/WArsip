import { useCallback, useState } from 'react';
import { FolderTreeNode } from './FolderTreeNode';

/**
 * Pohon arsip interaktif:
 *  - render rekursif lewat `FolderTreeNode` (kedalaman tanpa batas)
 *  - drag & drop urutan sesama saudara (perusahaan / kategori / subfolder)
 *  - drag & drop file ke folder/subfolder untuk memindahkan file
 *
 * Aturan aman drag & drop:
 *  - node cabang hanya bisa ditukar posisinya dengan saudara satu level
 *    (`groupKey` sama + tipe node sama) — subfolder tidak bisa terlempar
 *    ke induk/level lain.
 *  - file hanya bisa dijatuhkan ke node cabang (folder/kategori) yang bukan
 *    lokasi asalnya saat ini.
 */
export function TreeView({
  companies = [],
  expanded,
  onToggle,
  selectedKey,
  onSelect,
  onAction,
  onOpenFile,
  onReorderSiblings,
  onMoveFile,
  searchActive = false,
}) {
  const [drag, setDrag] = useState(null);
  const [dropHint, setDropHint] = useState(null);

  const endDrag = useCallback(() => {
    setDrag(null);
    setDropHint(null);
  }, []);

  const startBranchDrag = useCallback(
    (event, node, groupKey) => {
      if (searchActive) {
        event.preventDefault();
        return;
      }
      event.stopPropagation();
      setDrag({ kind: 'branch', node, groupKey });
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        try {
          event.dataTransfer.setData('text/plain', node.key);
        } catch {
          /* beberapa browser menolak setData pada dragstart sintetis */
        }
        const row = event.currentTarget?.closest?.('[data-tree-row]');
        if (row && typeof event.dataTransfer.setDragImage === 'function') {
          try {
            event.dataTransfer.setDragImage(row, 16, 18);
          } catch {
            /* drag image opsional — abaikan bila browser menolak */
          }
        }
      }
    },
    [searchActive],
  );

  const startFileDrag = useCallback((event, node) => {
    if (event.target?.closest?.('button, a')) {
      event.preventDefault();
      return;
    }
    setDrag({ kind: 'file', node });
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      try {
        event.dataTransfer.setData('text/plain', node.key);
      } catch {
        /* abaikan */
      }
    }
  }, []);

  const canDropFileOn = useCallback((fileNode, targetNode) => {
    if (!targetNode || targetNode.type === 'file') return false;
    if (targetNode.type === 'folder') return Number(fileNode.folderId ?? 0) !== Number(targetNode.id);
    // Kategori = root kategori; abaikan bila file sudah berada di root kategori itu.
    return !(fileNode.folderId == null && Number(fileNode.categoryId) === Number(targetNode.id));
  }, []);

  const dragOverNode = useCallback(
    (event, node, groupKey) => {
      if (!drag || node.type === 'file' || drag.node.key === node.key) return;
      if (drag.kind === 'branch') {
        // Hanya sesama saudara di level yang sama (induk & tipe sama).
        if (drag.groupKey !== groupKey || drag.node.type !== node.type) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const position = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
        setDropHint((current) =>
          current && current.key === node.key && current.position === position ? current : { key: node.key, position },
        );
        return;
      }
      if (!canDropFileOn(drag.node, node)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
      setDropHint((current) =>
        current && current.key === node.key && current.position === 'inside'
          ? current
          : { key: node.key, position: 'inside' },
      );
    },
    [drag, canDropFileOn],
  );

  const dragLeaveNode = useCallback((event, node) => {
    const related = event.relatedTarget;
    if (related && event.currentTarget.contains(related)) return;
    setDropHint((current) => (current && current.key === node.key ? null : current));
  }, []);

  const dropOnNode = useCallback(
    (event, node, groupKey) => {
      if (!drag) return;
      const currentDrag = drag;
      const rect = event.currentTarget.getBoundingClientRect();
      const position = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
      event.preventDefault();
      setDrag(null);
      setDropHint(null);

      if (currentDrag.kind === 'branch') {
        if (currentDrag.groupKey !== groupKey || currentDrag.node.type !== node.type) return;
        onReorderSiblings?.({
          groupKey,
          draggedKey: currentDrag.node.key,
          targetKey: node.key,
          position,
        });
        return;
      }
      if (!canDropFileOn(currentDrag.node, node)) return;
      onMoveFile?.({ fileKey: currentDrag.node.key, targetKey: node.key });
    },
    [drag, canDropFileOn, onReorderSiblings, onMoveFile],
  );

  const dnd = { drag, dropHint, startBranchDrag, startFileDrag, endDrag, dragOverNode, dragLeaveNode, dropOnNode };

  return (
    <div className="min-w-max pb-2 pl-1">
      {companies.map((company, index) => (
        <FolderTreeNode
          key={company.key}
          node={company}
          guides={[]}
          isLast={index === companies.length - 1}
          groupKey="companies"
          expanded={expanded}
          onToggle={onToggle}
          selectedKey={selectedKey}
          onSelect={onSelect}
          onAction={onAction}
          onOpenFile={onOpenFile}
          searchActive={searchActive}
          dnd={dnd}
        />
      ))}
    </div>
  );
}
