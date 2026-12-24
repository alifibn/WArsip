import { Link } from 'react-router-dom';
import { ArrowUpRight, FolderTree } from 'lucide-react';
import { formatBytes, formatNumber } from '../../lib/format';
import { EmptyState } from '../ui/EmptyState';
import { Skeleton } from '../ui/Skeleton';

export function CategoryBreakdown({ categories = [], loading }) {
  const totalFiles = categories.reduce((sum, category) => sum + category.fileCount, 0);
  const maxFiles = Math.max(1, ...categories.map((category) => category.fileCount));

  return (
    <section className="flex flex-col rounded-card border border-line bg-surface p-5 shadow-soft">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-faint">Komposisi</p>
          <h2 className="mt-1 text-sm font-semibold text-ink">Distribusi kategori</h2>
        </div>
        <Link
          to="/pengaturan"
          className="flex items-center gap-1 text-[11px] font-medium text-accent transition-opacity hover:opacity-75"
        >
          Kelola <ArrowUpRight size={12} />
        </Link>
      </div>

      <div className="mt-5 flex-1">
        {loading ? (
          <div className="space-y-4">
            {Array.from({ length: 5 }).map((_, index) => (
              <div key={index} className="space-y-2">
                <div className="flex justify-between">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-3 w-10" />
                </div>
                <Skeleton className="h-1.5 w-full" />
              </div>
            ))}
          </div>
        ) : categories.length === 0 ? (
          <EmptyState compact icon={FolderTree} title="Belum ada kategori" description="Tambahkan kategori dari halaman Pengaturan." />
        ) : (
          <ul className="space-y-4">
            {categories.map((category, index) => {
              const percent = totalFiles ? Math.round((category.fileCount / totalFiles) * 100) : 0;
              return (
                <li key={category.id}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-xs font-medium text-ink-soft">{category.name}</span>
                    <span className="shrink-0 font-mono text-[10px] text-faint">
                      {formatNumber(category.fileCount)} · {formatBytes(category.sizeBytes)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-muted">
                      <div
                        className="h-full rounded-full bg-accent-gradient transition-[width] duration-500"
                        style={{ width: `${Math.max(3, (category.fileCount / maxFiles) * 100)}%`, opacity: 1 - index * 0.1 }}
                      />
                    </div>
                    <span className="w-8 text-right font-mono text-[9px] text-faint">{percent}%</span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="mt-5 flex items-center justify-between border-t border-line pt-3">
        <span className="text-[10px] uppercase tracking-[0.16em] text-faint">Total</span>
        <span className="font-mono text-[11px] text-ink">
          {formatNumber(totalFiles)} file · {formatBytes(categories.reduce((sum, c) => sum + c.sizeBytes, 0))}
        </span>
      </div>
    </section>
  );
}
