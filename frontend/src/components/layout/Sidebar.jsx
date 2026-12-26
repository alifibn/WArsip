import { NavLink } from 'react-router-dom';
import { LogOut, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useRealtime } from '../../context/RealtimeContext';
import { NAV_SECTIONS } from '../../lib/navigation';
import { initials, isWhatsAppBusy, whatsappTone } from '../../lib/format';
import { cn } from '../../lib/cn';
import { LogoMark } from './LogoMark';
import { StatusDot } from '../ui/StatusDot';

export function Sidebar({ collapsed, onToggleCollapse, mobileOpen, onCloseMobile }) {
  const { admin, isAdmin, displayName, logout } = useAuth();
  const { whatsapp } = useRealtime();

  const statusTone = whatsappTone(whatsapp.status);
  // Menu khusus admin disembunyikan untuk user biasa (backend tetap menolak 403).
  const sections = NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => !item.adminOnly || isAdmin),
  })).filter((section) => section.items.length > 0);

  return (
    <>
      <div
        className={cn(
          'fixed inset-0 z-40 bg-[#0c0c0b]/35 backdrop-blur-[2px] transition-opacity lg:hidden',
          mobileOpen ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
        onClick={onCloseMobile}
        aria-hidden="true"
      />
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-[268px] flex-col border-r border-line bg-surface transition-[width,transform] duration-200',
          collapsed ? 'lg:w-[78px]' : 'lg:w-[262px]',
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
        )}
      >
        <div
          className={cn(
            'flex h-16 shrink-0 items-center gap-2.5 border-b border-line px-4',
            collapsed && 'lg:justify-center lg:px-2',
          )}
        >
          <LogoMark size={36} />
          <div className={cn('min-w-0 flex-1', collapsed && 'lg:hidden')}>
            <p className="text-[15px] font-semibold leading-none tracking-tight text-ink">
              WArsip<span className="text-accent">.</span>
            </p>
            <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.18em] text-faint">Archive Workspace</p>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-field p-1.5 text-faint transition-colors hover:bg-surface-muted hover:text-ink lg:hidden"
            aria-label="Tutup navigasi"
          >
            <X size={16} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4">
          {sections.map((section) => (
            <div key={section.label} className="mb-5 last:mb-0">
              <p
                className={cn(
                  'mb-2 px-2 font-mono text-[9px] uppercase tracking-[0.2em] text-faint',
                  collapsed && 'lg:sr-only',
                )}
              >
                {section.label}
              </p>
              <ul className="space-y-1">
                {section.items.map((item) => (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.end}
                      title={item.label}
                      className={({ isActive }) =>
                        cn(
                          'group relative flex h-10 items-center gap-2.5 rounded-field px-2.5 text-[13px] font-medium transition-colors',
                          isActive
                            ? 'bg-accent-gradient text-accent-ink shadow-soft'
                            : 'text-muted hover:bg-surface-muted hover:text-ink',
                          collapsed && 'lg:justify-center lg:px-0',
                        )
                      }
                    >
                      <item.icon size={17} strokeWidth={1.8} className="shrink-0" />
                      <span className={cn('truncate', collapsed && 'lg:sr-only')}>{item.label}</span>
                      {item.showWhatsAppStatus ? (
                        <span className={cn('ml-auto', collapsed && 'lg:absolute lg:right-2 lg:top-2 lg:ml-0')}>
                          <StatusDot tone={statusTone} pulse={isWhatsAppBusy(whatsapp.status)} />
                        </span>
                      ) : null}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="shrink-0 border-t border-line p-3">
          <div
            className={cn(
              'mb-2 flex items-center gap-2 rounded-field border border-line/70 bg-surface-muted/60 px-2.5 py-2',
              collapsed && 'lg:justify-center lg:border-0 lg:bg-transparent lg:px-0',
            )}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-[11px] font-semibold text-ink-soft">
              {initials(displayName || admin?.username || 'A')}
            </span>
            <div className={cn('min-w-0', collapsed && 'lg:sr-only')}>
              <p className="truncate text-xs font-medium text-ink">{displayName || admin?.username || 'admin'}</p>
              <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">
                {isAdmin ? 'Administrator' : 'Pengguna'}
              </p>
            </div>
            <button
              type="button"
              onClick={logout}
              title="Keluar"
              className={cn(
                'ml-auto rounded-md p-1.5 text-faint transition-colors hover:bg-surface hover:text-danger',
                collapsed && 'lg:hidden',
              )}
            >
              <LogOut size={14} />
            </button>
          </div>
          <button
            type="button"
            onClick={onToggleCollapse}
            className={cn(
              'hidden h-9 w-full items-center gap-2 rounded-field px-2.5 text-xs text-muted transition-colors hover:bg-surface-muted hover:text-ink lg:flex',
              collapsed && 'justify-center px-0',
            )}
          >
            {collapsed ? (
              <PanelLeftOpen size={16} />
            ) : (
              <>
                <PanelLeftClose size={16} />
                <span>Ciutkan sidebar</span>
              </>
            )}
          </button>
        </div>
      </aside>
    </>
  );
}
