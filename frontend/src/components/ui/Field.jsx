import { useId } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../lib/cn';

const FIELD_BASE =
  'w-full rounded-field border bg-surface text-sm text-ink placeholder:text-faint transition-colors focus:border-accent focus:outline-none disabled:cursor-not-allowed disabled:opacity-60';

function FieldShell({ id, label, hint, error, children, className }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {label ? (
        <label htmlFor={id} className="flex items-baseline justify-between gap-3 text-xs font-medium text-ink-soft">
          <span>{label}</span>
          {hint ? <span className="text-[11px] font-normal text-faint">{hint}</span> : null}
        </label>
      ) : null}
      {children}
      {error ? <p className="text-[11px] leading-snug text-danger">{error}</p> : null}
    </div>
  );
}

export function Input({ label, hint, error, icon: Icon, className, containerClassName, id, ...props }) {
  const generatedId = useId();
  const inputId = id || generatedId;
  return (
    <FieldShell id={inputId} label={label} hint={hint} error={error} className={containerClassName}>
      <div className="relative">
        {Icon ? (
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint">
            <Icon size={15} />
          </span>
        ) : null}
        <input
          id={inputId}
          className={cn(FIELD_BASE, 'h-10 px-3', Icon && 'pl-9', error ? 'border-danger' : 'border-line', className)}
          {...props}
        />
      </div>
    </FieldShell>
  );
}

export function Textarea({ label, hint, error, className, containerClassName, id, rows = 4, ...props }) {
  const generatedId = useId();
  const inputId = id || generatedId;
  return (
    <FieldShell id={inputId} label={label} hint={hint} error={error} className={containerClassName}>
      <textarea
        id={inputId}
        rows={rows}
        className={cn(FIELD_BASE, 'resize-y px-3 py-2.5 leading-relaxed', error ? 'border-danger' : 'border-line', className)}
        {...props}
      />
    </FieldShell>
  );
}

export function Select({ label, hint, error, className, containerClassName, id, children, ...props }) {
  const generatedId = useId();
  const inputId = id || generatedId;
  return (
    <FieldShell id={inputId} label={label} hint={hint} error={error} className={containerClassName}>
      <div className="relative">
        <select
          id={inputId}
          className={cn(FIELD_BASE, 'h-10 appearance-none pl-3 pr-9', error ? 'border-danger' : 'border-line', className)}
          {...props}
        >
          {children}
        </select>
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-faint">
          <ChevronDown size={15} />
        </span>
      </div>
    </FieldShell>
  );
}
