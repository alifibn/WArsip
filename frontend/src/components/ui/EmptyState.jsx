import { FolderOpen } from 'lucide-react';
import { cn } from '../../lib/cn';

export function EmptyState({ icon: Icon = FolderOpen, title, description, action, className, compact = false }) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-card border border-dashed border-line bg-surface-muted/40 text-center',
        compact ? 'gap-2 px-6 py-8' : 'gap-3 px-6 py-14',
        className,
      )}
    >
      <span className={cn('flex items-center justify-center rounded-full border border-line bg-surface text-faint', compact ? 'h-10 w-10' : 'h-12 w-12')}>
        <Icon size={compact ? 17 : 20} strokeWidth={1.6} />
      </span>
      <div className="space-y-1">
        <p className="text-sm font-semibold text-ink">{title}</p>
        {description ? <p className="mx-auto max-w-sm text-xs leading-relaxed text-muted">{description}</p> : null}
      </div>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
