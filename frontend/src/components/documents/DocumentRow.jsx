import { Download, Eye, FolderInput, Pencil, Trash2 } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { FileTypeBadge } from '../ui/FileIcon';
import { formatBytes, formatDate, SOURCE_LABEL } from '../../lib/format';

function IconAction({ icon: Icon, label, onClick, href, danger = false }) {
  const className =
    'flex h-8 w-8 items-center justify-center rounded-field border border-transparent text-faint transition-colors hover:border-line hover:bg-surface hover:text-ink';
  if (href) {
    return (
      <a href={href} title={label} aria-label={label} className={className}>
        <Icon size={14} />
      </a>
    );
  }
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={`${className} ${danger ? 'hover:text-danger' : ''}`}
    >
      <Icon size={14} />
    </button>
  );
}

export function DocumentRow({ file, onPreview, onRename, onMove, onDelete }) {
  return (
    <tr className="group border-b border-line/60 transition-colors last:border-0 hover:bg-surface-muted/40">
      <td className="px-4 py-3">
        <button type="button" onClick={() => onPreview?.(file)} className="flex max-w-full items-center gap-3 text-left">
          <FileTypeBadge extension={file.extension} kind={file.kind} size="sm" />
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-medium text-ink group-hover:text-accent">{file.name}</span>
            <span className="mt-0.5 block truncate font-mono text-[10px] text-faint">{file.folderPath}</span>
          </span>
        </button>
      </td>
      <td className="hidden whitespace-nowrap px-3 py-3 text-xs text-muted lg:table-cell">{file.categoryName}</td>
      <td className="whitespace-nowrap px-3 py-3 font-mono text-[11px] text-ink-soft">{formatBytes(file.sizeBytes)}</td>
      <td className="hidden px-3 py-3 xl:table-cell">
        <Badge tone={file.source === 'whatsapp' ? 'success' : 'neutral'}>
          {SOURCE_LABEL[file.source] || file.source}
        </Badge>
      </td>
      <td className="hidden whitespace-nowrap px-3 py-3 font-mono text-[10px] text-muted sm:table-cell">
        {formatDate(file.createdAt)}
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center justify-end gap-0.5 opacity-100 transition-opacity sm:opacity-50 sm:group-hover:opacity-100">
          <IconAction icon={Eye} label="Preview" onClick={() => onPreview?.(file)} />
          <IconAction icon={Download} label="Unduh" href={file.downloadUrl} />
          <IconAction icon={Pencil} label="Ganti nama" onClick={() => onRename?.(file)} />
          <IconAction icon={FolderInput} label="Pindahkan" onClick={() => onMove?.(file)} />
          <IconAction icon={Trash2} label="Hapus" danger onClick={() => onDelete?.(file)} />
        </div>
      </td>
    </tr>
  );
}
