import { Check, Moon, Sun } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { cn } from '../../lib/cn';

const OPTIONS = [
  {
    id: 'light',
    label: 'Terang',
    description: 'Off-white hangat',
    icon: Sun,
    preview: { shell: 'bg-[#FAF9F7] border-[#E5E2DC]', card: 'bg-white border-[#E5E2DC]', line: 'bg-[#E5E2DC]', ink: 'bg-[#1C1B18]', accent: 'bg-[#2E564B]' },
  },
  {
    id: 'dark',
    label: 'Gelap',
    description: 'Obsidian charcoal',
    icon: Moon,
    preview: { shell: 'bg-[#111110] border-[#2A2926]', card: 'bg-[#191917] border-[#2A2926]', line: 'bg-[#2A2926]', ink: 'bg-[#F2F0EB]', accent: 'bg-[#2A5448]' },
  },
];

export function AppearancePanel() {
  const { theme, setTheme } = useTheme();

  return (
    <section className="rounded-card border border-line bg-surface p-5 shadow-soft">
      <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-faint">Tampilan</p>
      <h2 className="mt-0.5 text-sm font-semibold text-ink">Tema antarmuka</h2>
      <p className="mt-1 text-xs text-muted">Preferensi tersimpan di browser dan diterapkan tanpa kedipan layar.</p>

      <div className="mt-4 grid grid-cols-2 gap-3">
        {OPTIONS.map((option) => {
          const active = theme === option.id;
          const Icon = option.icon;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => setTheme(option.id)}
              className={cn(
                'group relative overflow-hidden rounded-field border p-2 text-left transition-colors',
                active ? 'border-accent ring-2 ring-accent/15' : 'border-line hover:border-line-strong',
              )}
            >
              <div className={cn('rounded-[7px] border p-2', option.preview.shell)}>
                <div className={cn('flex items-center justify-between rounded border px-1.5 py-1', option.preview.card)}>
                  <span className={cn('h-1.5 w-8 rounded-full', option.preview.ink)} />
                  <span className={cn('h-2 w-2 rounded-full', option.preview.accent)} />
                </div>
                <div className="mt-1.5 grid grid-cols-[1fr_1.4fr] gap-1.5">
                  <div className={cn('rounded border p-1', option.preview.card)}>
                    <span className={cn('block h-1 w-3/4 rounded-full opacity-70', option.preview.ink)} />
                    <span className={cn('mt-1 block h-1 w-1/2 rounded-full', option.preview.line)} />
                    <span className={cn('mt-1 block h-1 w-2/3 rounded-full', option.preview.line)} />
                  </div>
                  <div className={cn('rounded border p-1', option.preview.card)}>
                    <span className={cn('block h-1 w-2/3 rounded-full', option.preview.line)} />
                    <span className={cn('mt-1 block h-4 w-full rounded', option.preview.accent)} />
                  </div>
                </div>
              </div>
              <div className="mt-2 flex items-center justify-between px-1">
                <div>
                  <p className="flex items-center gap-1.5 text-[11px] font-medium text-ink">
                    <Icon size={12} /> {option.label}
                  </p>
                  <p className="text-[9px] text-faint">{option.description}</p>
                </div>
                {active ? (
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-accent text-accent-ink">
                    <Check size={10} />
                  </span>
                ) : null}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
