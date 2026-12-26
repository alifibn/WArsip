import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, LogOut, Settings2, UserRound } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { initials } from '../../lib/format';
import { cn } from '../../lib/cn';
import { Badge } from '../ui/Badge';

/**
 * Menu profil di pojok kanan atas (topbar).
 * - Menampilkan nama, username, dan badge role.
 * - "Pengaturan Akun" → /account (semua role: profil, password, nomor WhatsApp sendiri).
 * - "Keluar" → logout.
 */
export function ProfileMenu({ align = 'right' }) {
  const { admin, isAdmin, displayName, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handlePointer = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) setOpen(false);
    };
    const handleKey = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('touchstart', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('touchstart', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const name = displayName || admin?.username || 'Akun';
  const username = admin?.username || '';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          'flex h-9 items-center gap-2 rounded-full border bg-surface pl-1 pr-2 transition-colors',
          open ? 'border-line-strong bg-surface-muted' : 'border-line hover:border-line-strong',
        )}
        title={`${name}${username ? ` · @${username}` : ''}`}
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-gradient text-[10px] font-semibold text-accent-ink">
          {initials(name || 'A')}
        </span>
        <ChevronDown
          size={13}
          className={cn('text-faint transition-transform', open && 'rotate-180')}
        />
      </button>

      {open ? (
        <div
          role="menu"
          className={cn(
            'animate-scale-in absolute z-50 mt-2 w-64 overflow-hidden rounded-panel border border-line bg-elevated shadow-lift',
            align === 'right' ? 'right-0 origin-top-right' : 'left-0 origin-top-left',
          )}
        >
          <div className="flex items-start gap-2.5 border-b border-line px-3.5 py-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-[11px] font-semibold text-ink-soft">
              {initials(name || 'A')}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-ink">{name}</p>
              <p className="truncate font-mono text-[10px] text-faint">{username ? `@${username}` : '-'}</p>
              <div className="mt-1.5">
                <Badge tone={isAdmin ? 'accent' : 'neutral'}>
                  <UserRound size={10} className="mr-1" />
                  {isAdmin ? 'Admin' : 'User'}
                </Badge>
              </div>
            </div>
          </div>

          <div className="p-1.5">
            <Link
              to="/account"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 rounded-field px-2.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
            >
              <Settings2 size={14} className="text-faint" />
              Pengaturan Akun
            </Link>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                logout();
              }}
              className="flex w-full items-center gap-2 rounded-field px-2.5 py-2 text-xs font-medium text-danger transition-colors hover:bg-danger-soft"
            >
              <LogOut size={14} />
              Keluar
            </button>
          </div>

          <div className="border-t border-line px-3.5 py-2">
            <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">
              {isAdmin ? 'Akses penuh · semua perusahaan' : 'Akses terbatas · sesuai penugasan'}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
