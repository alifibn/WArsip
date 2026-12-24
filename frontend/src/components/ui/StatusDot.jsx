import { cn } from '../../lib/cn';

const DOT_COLORS = {
  connected: 'bg-success',
  success: 'bg-success',
  qr: 'bg-warning',
  warning: 'bg-warning',
  connecting: 'bg-warning',
  disconnected: 'bg-faint',
  neutral: 'bg-faint',
  accent: 'bg-accent',
  danger: 'bg-danger',
};

export function StatusDot({ tone = 'neutral', pulse = false, className }) {
  const color = DOT_COLORS[tone] || DOT_COLORS.neutral;
  return (
    <span className={cn('relative inline-flex h-2 w-2 shrink-0', className)}>
      {pulse ? <span className={cn('absolute inline-flex h-full w-full rounded-full opacity-50 animate-ping', color)} /> : null}
      <span className={cn('relative inline-flex h-full w-full rounded-full', color)} />
    </span>
  );
}
