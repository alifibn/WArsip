import { Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn } from '../../lib/cn';

const VARIANTS = {
  primary:
    'border border-black/10 bg-accent-gradient text-accent-ink shadow-soft hover:brightness-110 active:brightness-95 dark:border-white/10',
  secondary:
    'border border-line bg-surface text-ink shadow-[0_1px_0_rgba(28,27,24,0.03)] hover:bg-surface-muted active:bg-surface-muted',
  ghost: 'border border-transparent text-muted hover:bg-surface-muted hover:text-ink',
  subtle: 'border border-line bg-surface-muted text-ink-soft hover:bg-line/50',
  danger: 'border border-black/10 bg-danger text-white hover:brightness-110 dark:border-white/10',
  'danger-ghost': 'border border-transparent text-danger hover:bg-danger-soft',
};

const SIZES = {
  sm: 'h-8 gap-1.5 rounded-field px-3 text-xs',
  md: 'h-10 gap-2 rounded-field px-4 text-sm',
  lg: 'h-11 gap-2 rounded-field px-5 text-sm',
  icon: 'h-9 w-9 justify-center rounded-field p-0 text-sm',
};

export function Button({
  as,
  to,
  href,
  variant = 'primary',
  size = 'md',
  loading = false,
  icon: Icon,
  children,
  className,
  disabled,
  type = 'button',
  ...props
}) {
  const classes = cn(
    'inline-flex select-none items-center justify-center font-medium transition-all duration-150 disabled:pointer-events-none disabled:opacity-45',
    VARIANTS[variant] || VARIANTS.primary,
    SIZES[size] || SIZES.md,
    loading && 'pointer-events-none opacity-80',
    className,
  );

  const content = (
    <>
      {loading ? <Loader2 size={size === 'sm' ? 14 : 16} className="animate-spin" /> : Icon ? <Icon size={size === 'sm' ? 14 : 16} /> : null}
      {children ? <span className="truncate">{children}</span> : null}
    </>
  );

  if (to) {
    return (
      <Link to={to} className={classes} {...props}>
        {content}
      </Link>
    );
  }
  if (href) {
    return (
      <a href={href} className={classes} {...props}>
        {content}
      </a>
    );
  }
  return (
    <button type={type} className={classes} disabled={disabled || loading} {...props}>
      {content}
    </button>
  );
}
