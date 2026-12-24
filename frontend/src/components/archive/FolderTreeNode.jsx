import {
  Building2,
  ChevronRight,
  Download,
  Eye,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  GripVertical,
  Pencil,
  Trash2,
} from 'lucide-react';
import { API_BASE } from '../../lib/api';
import { formatBytes } from '../../lib/format';
import { cn } from '../../lib/cn';
import { FileTypeBadge } from '../ui/FileIcon';

function ActionButton({ icon: Icon, label, onClick, href, danger = false }) {
  const className = cn(
    'flex h-6 w-6 items-center justify-center rounded text-faint transition-colors hover:bg-surface hover:text-ink',
    danger && 'hover:text-danger',
  );
  if (href) {
    return (
      <a href={href} title={label} aria-label={label} className={className} onClick={(event) => event.stopPropagation()}>
        <Icon size={12} />
      </a>
    );
  }
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={(event) => {
        event.stopPropagation();
        onClick?.();
      }}
      className={className}
    >
      <Icon size={12} />
    </button>
  );
}

function NodeActions({ node, onAction }) {
  if (node.type === 'company') {
    return (
      <>
        <ActionButton icon={FolderPlus} label="Kategori baru" onClick={() => onAction(node, 'newCategory')} />
        <ActionButton icon={Pencil} label="Ganti nama perusahaan" onClick={() => onAction(node, 'rename')} />
        <ActionButton icon={Trash2} label="Hapus perusahaan" danger onClick={() => onAction(node, 'delete')} />
      </>
    );
  }
  if (node.type === 'category') {
    return (
      <>
        <ActionButton icon={FolderPlus} label="Subfolder baru" onClick={() => onAction(node, 'newFolder')} />
        <ActionButton icon={Pencil} label="Ganti nama kategori" onClick={() => onAction(node, 'rename')} />
        <ActionButton icon={Trash2} label="Hapus kategori" danger onClick={() => onAction(node, 'delete')} />
      </>
    );
  }
  if (node.type === 'folder') {
    return (
      <>
        <ActionButton icon={FolderPlus} label="Subfolder baru" onClick={() => onAction(node, 'newFolder')} />
        <ActionButton icon={Pencil} label="Ganti nama folder" onClick={() => onAction(node, 'rename')} />
        <ActionButton icon={FolderInput} label="Pindahkan folder" onClick={() => onAction(node, 'move')} />
        <ActionButton icon={Trash2} label="Hapus folder" danger onClick={() => onAction(node, 'delete')} />
      </>
    );
  }
  return (
    <>
      <ActionButton icon={Eye} label="Preview" onClick={() => onAction(node, 'preview')} />
      <ActionButton icon={Download} label="Unduh" href={`${API_BASE}/files/${node.id}/download`} />
      <ActionButton icon={Pencil} label="Ganti nama file" onClick={() => onAction(node, 'rename')} />
      <ActionButton icon={FolderInput} label="Pindahkan file" onClick={() => onAction(node, 'move')} />
      <ActionButton icon={Trash2} label="Hapus file" danger onClick={() => onAction(node, 'delete')} />
    </>
  );
}

/**
 * Node pohon arsip REKURSIF: merender Perusahaan → Kategori → Subfolder → …
 * tanpa batas kedalaman (memanggil dirinya sendiri untuk setiap `node.children`).
 *
 * Garis penghubung `├──`, `└──`, `│` dihitung dari `guides` (array flag isLast
 * milik tiap leluhur) sehingga tetap presisi sejajar di kedalaman berapa pun.
 *
 * Dua mode drag & drop:
 *  - `branch` : pegangan GripVertical mengurutkan sesama saudara (sibling) satu level.
 *  - `file`   : file diseret ke atas baris folder/kategori untuk dipindahkan.
 */
export function FolderTreeNode({
  node,
  guides = [],
  isLast = true,
  groupKey,
  expanded,
  onToggle,
  selectedKey,
  onSelect,
  onAction,
  onOpenFile,
  searchActive = false,
  dnd,
}) {
  const isFile = node.type === 'file';
  const isCompany = node.type === 'company';
  const isCategory = node.type === 'category';
  const isFolder = node.type === 'folder';
  const open = !isFile && (expanded?.has(node.key) || searchActive);
  const childFolders = node.children || [];
  const files = node.files || [];
  const hasChildren = childFolders.length > 0 || files.length > 0;

  const isDragging = dnd?.drag?.node?.key === node.key;
  const siblingHint =
    !isFile && dnd?.drag?.kind === 'branch' && dnd?.dropHint?.key === node.key && dnd.dropHint.position !== 'inside';
  const fileDropActive =
    !isFile && dnd?.drag?.kind === 'file' && dnd?.dropHint?.key === node.key && dnd.dropHint.position === 'inside';

  return (
    <>
      <div
        data-tree-row
        role="button"
        tabIndex={0}
        draggable={isFile}
        onDragStart={isFile ? (event) => dnd?.startFileDrag?.(event, node) : undefined}
        onDragEnd={isFile ? dnd?.endDrag : undefined}
        onClick={() => onSelect(node)}
        onDoubleClick={
          isFile
            ? (event) => {
                if (event.target.closest?.('button, a')) return;
                onOpenFile?.(node);
              }
            : undefined
        }
        onDragOver={!isFile ? (event) => dnd?.dragOverNode?.(event, node, groupKey) : undefined}
        onDragLeave={!isFile ? (event) => dnd?.dragLeaveNode?.(event, node) : undefined}
        onDrop={!isFile ? (event) => dnd?.dropOnNode?.(event, node, groupKey) : undefined}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onSelect(node);
          }
        }}
        className={cn(
          'group relative flex h-[36px] cursor-pointer items-center rounded-md pr-2 transition-[background-color,opacity,box-shadow] duration-150',
          selectedKey === node.key ? 'bg-accent-soft/80' : 'hover:bg-surface-muted/60',
          isFile && 'cursor-pointer select-none active:cursor-grabbing',
          isDragging && 'opacity-45',
          fileDropActive && 'bg-accent-soft/80 outline-1 outline-dashed -outline-offset-1 outline-accent/60',
        )}
      >
        {siblingHint ? (
          <span
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute inset-x-1 z-10 h-[2px] rounded-full bg-accent',
              dnd.dropHint.position === 'before' ? '-top-[1px]' : '-bottom-[1px]',
            )}
          />
        ) : null}


        {/* Slot pegangan drag — lebar tetap agar garis pohon sejajar untuk semua baris */}
        <span className="flex w-4 shrink-0 items-center justify-center">
          {!isFile ? (
            <span
              draggable={!searchActive}
              role="button"
              tabIndex={-1}
              title="Seret untuk mengubah urutan"
              aria-label={`Seret ${node.name} untuk mengubah urutan`}
              onClick={(event) => event.stopPropagation()}
              onDragStart={(event) => dnd?.startBranchDrag?.(event, node, groupKey)}
              onDragEnd={dnd?.endDrag}
              className={cn(
                'flex h-6 w-4 items-center justify-center text-faint/70 transition-colors hover:text-ink active:cursor-grabbing',
                searchActive ? 'cursor-default opacity-30' : 'cursor-grab',
              )}
            >
              <GripVertical size={12} />
            </span>
          ) : (
            <span className="flex h-6 w-4 cursor-grab items-center justify-center text-faint/60 opacity-0 transition-opacity group-hover:opacity-100">
              <GripVertical size={11} />
            </span>
          )}
        </span>

        {guides.map((guideLast, index) => (
          <span key={index} className="font-tree shrink-0 whitespace-pre text-[13px] leading-[36px] text-tree">
            {guideLast ? '   ' : '│  '}
          </span>
        ))}
        <span className="font-tree shrink-0 whitespace-pre text-[13px] leading-[36px] text-tree">
          {isLast ? '└── ' : '├── '}
        </span>

        {!isFile ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onToggle(node);
            }}
            className={cn(
              'flex h-6 w-6 shrink-0 items-center justify-center rounded text-faint transition-colors hover:text-ink',
              !hasChildren && 'pointer-events-none opacity-0',
            )}
            aria-label={open ? 'Ciutkan cabang' : 'Perluas cabang'}
          >
            <ChevronRight size={13} className={cn('transition-transform duration-150', open && 'rotate-90')} />
          </button>
        ) : (
          <span className="w-6 shrink-0" />
        )}

        {!isFile ? (
          <span
            className={cn(
              'mr-2 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border',
              isCompany
                ? 'border-accent/25 bg-accent-gradient text-accent-ink'
                : isCategory
                  ? 'border-accent/20 bg-accent-soft text-accent'
                  : 'border-line bg-surface-muted text-accent',
            )}
          >
            {isCompany ? <Building2 size={13} /> : open ? <FolderOpen size={13} /> : <Folder size={13} />}
          </span>
        ) : (
          <FileTypeBadge extension={node.extension} kind={node.kind} size="sm" className="mr-2 h-6 w-6 rounded-md" />
        )}


        <span
          className={cn(
            'truncate text-[12.5px]',
            isCompany
              ? 'font-semibold uppercase tracking-[0.02em] text-ink'
              : isCategory
                ? 'font-semibold text-ink'
                : isFolder
                  ? 'text-ink-soft'
                  : 'text-muted',
          )}
        >
          {node.name}
        </span>

        {fileDropActive ? (
          <span className="ml-2 shrink-0 rounded-full border border-accent/30 bg-surface px-1.5 py-0.5 text-[9px] font-medium text-accent">
            Lepas untuk memindahkan
          </span>
        ) : null}

        {!isFile ? (
          <span className="ml-2 shrink-0 rounded-full border border-line bg-surface px-1.5 py-0.5 text-[9px] text-faint">
            {node.fileCount}
          </span>
        ) : null}
        <span className="ml-2 shrink-0 text-[9px] text-faint">
          {formatBytes(!isFile ? node.totalSize : node.sizeBytes)}
        </span>

        <div
          className="ml-auto flex items-center gap-0.5 pl-2 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100"
          onClick={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
        >
          <NodeActions node={node} onAction={onAction} />
        </div>
      </div>

      {!isFile && open ? (
        <>
          {childFolders.map((child, index) => (
            <FolderTreeNode
              key={child.key}
              node={child}
              guides={[...guides, isLast]}
              isLast={index === childFolders.length - 1 && files.length === 0}
              groupKey={node.key}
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
          {files.map((file, index) => (
            <FolderTreeNode
              key={file.key}
              node={file}
              guides={[...guides, isLast]}
              isLast={index === files.length - 1}
              groupKey={node.key}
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
        </>
      ) : null}
    </>
  );
}

