import { cn } from '../../lib/cn';
import { StatusDot } from './StatusDot';

const TONES = {
  neutral: 'border-line bg-surface-muted text-muted',
  accent: 'border-transparent bg-accent-soft text-accent',
  success: 'border-transparent bg-success-soft text-success',
  warning: 'border-transparent bg-warning-soft text-warning',
  danger: 'border-transparent bg-danger-soft text-danger',
};

export function Badge({ tone = 'neutral', dot = false, children, className }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium leading-none',
        TONES[tone] || TONES.neutral,
        className,
      )}
    >
      {dot ? <StatusDot tone={tone} className="h-1.5 w-1.5" /> : null}
      {children}
    </span>
  );
}
