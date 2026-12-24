import { cn } from '../../lib/cn';

export function LogoMark({ size = 38, className }) {
  return (
    <span
      className={cn(
        'relative flex shrink-0 items-center justify-center rounded-[11px] bg-accent-gradient text-accent-ink shadow-soft',
        className,
      )}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 32 32" width={size * 0.64} height={size * 0.64} fill="none">
        <path
          d="M5 9h4.1l2.4 10.7L14.3 9h3.4l2.8 10.7L22.9 9H27l-4.2 14h-4l-2.3-9.8-2.4 9.8h-4L5 9Z"
          fill="currentColor"
        />
        <rect x="7" y="25.2" width="18" height="1.8" rx="0.9" fill="currentColor" opacity="0.45" />
      </svg>
    </span>
  );
}

export function BrandWordmark({ compact = false }) {
  return (
    <div className={cn('min-w-0', compact && 'sr-only')}>
      <p className="text-[15px] font-semibold leading-none tracking-[-0.01em] text-ink">
        WArsip<span className="text-accent">.</span>
      </p>
      <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.2em] text-faint">Archive Workspace</p>
    </div>
  );
}
