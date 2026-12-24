import { Building2, ChevronDown } from 'lucide-react';
import { cn } from '../../lib/cn';

/** Pemilih perusahaan untuk filter arsip (opsi "Semua Perusahaan" + daftar perusahaan). */
export function CompanySwitcher({
  companies = [],
  value = '',
  onChange,
  includeAll = true,
  allLabel = 'Semua perusahaan',
  placeholder = 'Pilih perusahaan…',
  label,
  showLabel = false,
  className,
  disabled = false,
}) {
  const field = (
    <div className="relative flex items-center">
      <Building2 size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
      <select
        value={value}
        onChange={(event) => onChange?.(event.target.value)}
        disabled={disabled}
        aria-label={label || 'Perusahaan'}
        className="h-9 w-full appearance-none rounded-field border border-line bg-surface pl-8 pr-8 text-xs font-medium text-ink transition-colors focus:border-accent focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
      >
        {includeAll ? (
          <option value="">{allLabel}</option>
        ) : (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {companies.map((company) => (
          <option key={company.id} value={company.id}>
            {company.name}
          </option>
        ))}
      </select>
      <ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-faint" />
    </div>
  );

  if (showLabel && label) {
    return (
      <div className={cn('space-y-1.5', className)}>
        <span className="block text-xs font-medium text-ink-soft">{label}</span>
        {field}
      </div>
    );
  }

  return <div className={cn('w-full', className)}>{field}</div>;
}

