import { Link } from 'react-router-dom';
import { ArrowRight, FolderOpen } from 'lucide-react';
import { formatBytes, formatDate, SOURCE_LABEL } from '../../lib/format';
import { Badge } from '../ui/Badge';
import { EmptyState } from '../ui/EmptyState';
import { FileTypeBadge } from '../ui/FileIcon';
import { SkeletonList } from '../ui/Skeleton';

export function RecentFilesPanel({ files = [], loading }) {
  return (
    <section className="flex flex-col rounded-card border border-line bg-surface shadow-soft">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-faint">Pustaka</p>
          <h2 className="mt-0.5 text-sm font-semibold text-ink">File terbaru</h2>
        </div>
        <Link
          to="/dokumen"
          className="flex items-center gap-1 text-[11px] font-medium text-accent transition-opacity hover:opacity-75"
        >
          Lihat semua <ArrowRight size={12} />
        </Link>
      </div>

      <div className="flex-1 px-3 py-2">
        {loading ? (
          <SkeletonList rows={5} className="px-2 py-3" />
        ) : files.length === 0 ? (
          <EmptyState
            compact
            icon={FolderOpen}
            title="Belum ada file"
            description="Unggah file pertama atau kirim dokumen lewat WhatsApp."
            className="my-4"
          />
        ) : (
          <ul className="divide-y divide-line/70">
            {files.map((file) => (
              <li key={file.id}>
                <Link
                  to="/dokumen"
                  className="flex items-center gap-3 rounded-field px-2 py-2.5 transition-colors hover:bg-surface-muted/70"
                >
                  <FileTypeBadge extension={file.extension} kind={file.kind} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-ink">{file.name}</p>
                    <p className="mt-0.5 truncate font-mono text-[10px] text-faint">{file.folderPath}</p>
                  </div>
                  <div className="hidden shrink-0 text-right sm:block">
                    <p className="font-mono text-[10px] text-ink-soft">{formatBytes(file.sizeBytes)}</p>
                    <p className="mt-0.5 font-mono text-[9px] text-faint">{formatDate(file.createdAt)}</p>
                  </div>
                  <Badge tone={file.source === 'whatsapp' ? 'success' : 'neutral'} className="hidden md:inline-flex">
                    {SOURCE_LABEL[file.source] || file.source}
                  </Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
