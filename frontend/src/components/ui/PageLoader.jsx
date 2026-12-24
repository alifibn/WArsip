import { LogoMark } from '../layout/LogoMark';

export function PageLoader({ label = 'Memuat WArsip…' }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4">
      <LogoMark size={46} className="animate-pulse-soft" />
      <div className="flex items-center gap-2 text-xs text-muted">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
        {label}
      </div>
    </div>
  );
}

export function FullScreenLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-bg">
      <div className="flex flex-col items-center gap-4">
        <LogoMark size={52} />
        <div className="h-1 w-40 overflow-hidden rounded-full bg-surface-muted">
          <div className="h-full w-1/2 animate-pulse rounded-full bg-accent" />
        </div>
        <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-faint">Menyiapkan workspace</p>
      </div>
    </div>
  );
}
