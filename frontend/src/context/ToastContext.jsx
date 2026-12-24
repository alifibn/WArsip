import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

const ToastContext = createContext(null);
let nextToastId = 1;

const VARIANT = {
  success: { icon: CheckCircle2, className: 'text-success', ring: 'bg-success-soft' },
  error: { icon: AlertTriangle, className: 'text-danger', ring: 'bg-danger-soft' },
  info: { icon: Info, className: 'text-accent', ring: 'bg-accent-soft' },
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timers = useRef(new Map());

  const dismiss = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const push = useCallback(
    (toast) => {
      const id = nextToastId++;
      const item = { id, variant: 'info', duration: 4200, ...toast };
      setToasts((current) => [...current.slice(-3), item]);
      timers.current.set(id, setTimeout(() => dismiss(id), item.duration));
      return id;
    },
    [dismiss],
  );

  const api = useMemo(
    () => ({
      push,
      success: (title, description) => push({ title, description, variant: 'success' }),
      error: (title, description) => push({ title, description, variant: 'error', duration: 5600 }),
      info: (title, description) => push({ title, description, variant: 'info' }),
    }),
    [push],
  );

  useEffect(
    () => () => {
      for (const timer of timers.current.values()) clearTimeout(timer);
      timers.current.clear();
    },
    [],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[80] flex flex-col items-center gap-2 px-4 sm:items-end sm:px-6">
        {toasts.map((toast) => {
          const meta = VARIANT[toast.variant] || VARIANT.info;
          const Icon = meta.icon;
          return (
            <div
              key={toast.id}
              className="animate-rise pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-card border border-line bg-surface px-4 py-3 shadow-lift"
              role="status"
            >
              <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${meta.ring}`}>
                <Icon size={15} className={meta.className} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">{toast.title}</p>
                {toast.description ? (
                  <p className="mt-0.5 break-words text-xs leading-relaxed text-muted">{toast.description}</p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                className="rounded-md p-1 text-faint transition-colors hover:bg-surface-muted hover:text-ink"
                aria-label="Tutup notifikasi"
              >
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast harus dipakai di dalam ToastProvider');
  return context;
}
