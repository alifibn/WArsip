import { useEffect } from 'react';
import { ChevronLeft, ChevronRight, Download, FolderInput, Pencil, Trash2, X } from 'lucide-react';
import { formatBytes, formatDate, SOURCE_LABEL } from '../../lib/format';
import { Badge } from '../ui/Badge';
import { cn } from '../../lib/cn';

function LightButton({ icon: Icon, label, onClick, href, danger = false }) {
  const className = cn(
    'inline-flex h-9 items-center gap-1.5 rounded-field border border-white/15 bg-white/[0.06] px-3 text-[11px] font-medium text-white/75 transition-colors hover:bg-white/[0.12] hover:text-white',
    danger && 'hover:border-danger/40 hover:text-[#f0a79e]',
  );
  if (href) {
    return (
      <a href={href} className={className} title={label}>
        <Icon size={14} /> {label}
      </a>
    );
  }
  return (
    <button type="button" onClick={onClick} className={className} title={label}>
      <Icon size={14} /> {label}
    </button>
  );
}

export function MediaLightbox({ files, index, onClose, onNavigate, onRename, onMove, onDelete }) {
  const file = files[index];

  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === 'Escape') onClose?.();
      if (event.key === 'ArrowLeft' && index > 0) onNavigate(index - 1);
      if (event.key === 'ArrowRight' && index < files.length - 1) onNavigate(index + 1);
    };
    window.addEventListener('keydown', handleKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [index, files.length, onClose, onNavigate]);

  if (!file) return null;

  return (
    <div className="animate-fade-in fixed inset-0 z-[65] flex flex-col bg-[#0b0b0a]/95 text-white backdrop-blur-sm">
      <div className="flex items-center justify-between gap-4 border-b border-white/10 px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-white/95">{file.name}</p>
          <p className="truncate font-mono text-[10px] text-white/40">{file.folderPath}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden font-mono text-[10px] text-white/35 sm:block">
            {index + 1} / {files.length}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-field border border-white/15 bg-white/[0.06] text-white/70 transition-colors hover:bg-white/[0.12] hover:text-white"
            aria-label="Tutup lightbox"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center p-4 sm:p-8">
        {index > 0 ? (
          <button
            type="button"
            onClick={() => onNavigate(index - 1)}
            className="absolute left-3 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/40 text-white/75 backdrop-blur transition-colors hover:bg-black/60 hover:text-white sm:left-5"
            aria-label="Media sebelumnya"
          >
            <ChevronLeft size={20} />
          </button>
        ) : null}

        {String(file.extension).toLowerCase() === 'mp4' || file.kind === 'video' ? (
          <video controls autoPlay src={file.previewUrl} className="max-h-full max-w-full rounded-lg bg-black shadow-2xl" />
        ) : (
          <img
            src={file.previewUrl}
            alt={file.name}
            className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
          />
        )}

        {index < files.length - 1 ? (
          <button
            type="button"
            onClick={() => onNavigate(index + 1)}
            className="absolute right-3 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/40 text-white/75 backdrop-blur transition-colors hover:bg-black/60 hover:text-white sm:right-5"
            aria-label="Media berikutnya"
          >
            <ChevronRight size={20} />
          </button>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 border-t border-white/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[10px] text-white/45">
          <span>{formatBytes(file.sizeBytes)}</span>
          {file.width && file.height ? <span>{file.width} × {file.height} px</span> : null}
          <span>{file.extension ? `.${file.extension}` : 'file'}</span>
          <span>{formatDate(file.createdAt, { withTime: true })}</span>
          <Badge tone={file.source === 'whatsapp' ? 'success' : 'neutral'} className="border-0 bg-white/10 text-white/65">
            {SOURCE_LABEL[file.source] || file.source}
          </Badge>
          {file.senderName ? <span>{file.senderName}</span> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <LightButton icon={Pencil} label="Ganti nama" onClick={() => onRename?.(file)} />
          <LightButton icon={FolderInput} label="Pindahkan" onClick={() => onMove?.(file)} />
          <LightButton icon={Trash2} label="Hapus" danger onClick={() => onDelete?.(file)} />
          <LightButton icon={Download} label="Unduh" href={file.downloadUrl} />
        </div>
      </div>
    </div>
  );
}
