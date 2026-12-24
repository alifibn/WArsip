import { ChevronRight, Download, Eye, Folder, FolderInput, FolderOpen, FolderPlus, Pencil, Trash2 } from 'lucide-react';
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
  if (node.type === 'category') {
    return (
      <>
        <ActionButton icon={FolderPlus} label="Folder baru" onClick={() => onAction(node, 'newFolder')} />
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

function TreeRow({ node, guides, isLast, expanded, onToggle, selectedKey, onSelect, onAction, searchActive }) {
  const isFolder = node.type !== 'file';
  const open = isFolder && (expanded.has(node.key) || searchActive);
  const childFolders = node.children || [];
  const files = node.files || [];
  const hasChildren = childFolders.length > 0 || files.length > 0;

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect(node)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onSelect(node);
          }
        }}
        className={cn(
          'group flex h-[34px] cursor-pointer items-center rounded-md pr-2 transition-colors',
          selectedKey === node.key ? 'bg-accent-soft/80' : 'hover:bg-surface-muted/60',
        )}
      >
        {guides.map((guideLast, index) => (
          <span key={index} className="shrink-0 whitespace-pre font-mono text-[13px] leading-[34px] text-tree">
            {guideLast ? '   ' : '│  '}
          </span>
        ))}
        <span className="shrink-0 whitespace-pre font-mono text-[13px] leading-[34px] text-tree">
          {isLast ? '└── ' : '├── '}
        </span>

        {isFolder ? (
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
            aria-label={open ? 'Ciutkan folder' : 'Perluas folder'}
          >
            <ChevronRight size={13} className={cn('transition-transform duration-150', open && 'rotate-90')} />
          </button>
        ) : (
          <span className="w-6 shrink-0" />
        )}

        {isFolder ? (
          <span
            className={cn(
              'mr-2 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border',
              node.type === 'category'
                ? 'border-accent/20 bg-accent-soft text-accent'
                : 'border-line bg-surface-muted text-accent',
            )}
          >
            {open ? <FolderOpen size={13} /> : <Folder size={13} />}
          </span>
        ) : (
          <FileTypeBadge extension={node.extension} kind={node.kind} size="sm" className="mr-2 h-6 w-6 rounded-md" />
        )}

        <span
          className={cn(
            'truncate font-mono text-[12.5px]',
            node.type === 'category' ? 'font-semibold text-ink' : node.type === 'folder' ? 'text-ink-soft' : 'text-muted',
          )}
        >
          {node.name}
        </span>

        {isFolder ? (
          <span className="ml-2 shrink-0 rounded-full border border-line bg-surface px-1.5 py-0.5 font-mono text-[9px] text-faint">
            {node.fileCount}
          </span>
        ) : null}
        <span className="ml-2 shrink-0 font-mono text-[9px] text-faint">
          {formatBytes(isFolder ? node.totalSize : node.sizeBytes)}
        </span>

        <div
          className="ml-auto flex items-center gap-0.5 pl-2 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100"
          onClick={(event) => event.stopPropagation()}
        >
          <NodeActions node={node} onAction={onAction} />
        </div>
      </div>

      {isFolder && open ? (
        <>
          {childFolders.map((child, index) => (
            <TreeRow
              key={child.key}
              node={child}
              guides={[...guides, isLast]}
              isLast={index === childFolders.length - 1 && files.length === 0}
              expanded={expanded}
              onToggle={onToggle}
              selectedKey={selectedKey}
              onSelect={onSelect}
              onAction={onAction}
              searchActive={searchActive}
            />
          ))}
          {files.map((file, index) => (
            <TreeRow
              key={file.key}
              node={file}
              guides={[...guides, isLast]}
              isLast={index === files.length - 1}
              expanded={expanded}
              onToggle={onToggle}
              selectedKey={selectedKey}
              onSelect={onSelect}
              onAction={onAction}
              searchActive={searchActive}
            />
          ))}
        </>
      ) : null}
    </>
  );
}

export function TreeView({ categories = [], expanded, onToggle, selectedKey, onSelect, onAction, searchActive = false }) {
  return (
    <div className="min-w-max pb-2 pl-1">
      {categories.map((category, index) => (
        <TreeRow
          key={category.key}
          node={category}
          guides={[]}
          isLast={index === categories.length - 1}
          expanded={expanded}
          onToggle={onToggle}
          selectedKey={selectedKey}
          onSelect={onSelect}
          onAction={onAction}
          searchActive={searchActive}
        />
      ))}
    </div>
  );
}
