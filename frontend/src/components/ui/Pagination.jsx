import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/cn';

export function Pagination({ page, totalPages, total, limit, onChange, className }) {
  if (!total) return null;
  const start = (page - 1) * limit + 1;
  const end = Math.min(page * limit, total);
  const pages = [];
  const windowStart = Math.max(1, Math.min(page - 1, totalPages - 2));
  for (let index = windowStart; index < windowStart + 3 && index <= totalPages; index += 1) pages.push(index);

  return (
    <div className={cn('flex flex-col items-center justify-between gap-3 sm:flex-row', className)}>
      <p className="text-xs text-muted">
        Menampilkan <span className="font-mono text-ink">{start}–{end}</span> dari{' '}
        <span className="font-mono text-ink">{total}</span> item
      </p>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onChange(page - 1)}
          disabled={page <= 1}
          className="flex h-8 w-8 items-center justify-center rounded-field border border-line text-muted transition-colors hover:bg-surface-muted hover:text-ink disabled:pointer-events-none disabled:opacity-40"
          aria-label="Halaman sebelumnya"
        >
          <ChevronLeft size={15} />
        </button>
        {pages.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => onChange(item)}
            className={cn(
              'h-8 min-w-8 rounded-field border px-2 font-mono text-xs transition-colors',
              item === page
                ? 'border-transparent bg-accent-gradient text-accent-ink'
                : 'border-line text-muted hover:bg-surface-muted hover:text-ink',
            )}
          >
            {item}
          </button>
        ))}
        <button
          type="button"
          onClick={() => onChange(page + 1)}
          disabled={page >= totalPages}
          className="flex h-8 w-8 items-center justify-center rounded-field border border-line text-muted transition-colors hover:bg-surface-muted hover:text-ink disabled:pointer-events-none disabled:opacity-40"
          aria-label="Halaman berikutnya"
        >
          <ChevronRight size={15} />
        </button>
      </div>
    </div>
  );
}
