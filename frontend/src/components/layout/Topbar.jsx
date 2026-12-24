import { Link, useLocation } from 'react-router-dom';
import { Menu, Moon, Sun, UploadCloud } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useRealtime } from '../../context/RealtimeContext';
import { useTheme } from '../../context/ThemeContext';
import { PAGE_META } from '../../lib/navigation';
import { initials, WHATSAPP_STATUS_META } from '../../lib/format';
import { cn } from '../../lib/cn';
import { Button } from '../ui/Button';
import { StatusDot } from '../ui/StatusDot';

export function Topbar({ onOpenMobile }) {
  const location = useLocation();
  const meta = PAGE_META[location.pathname] || { title: 'WArsip', section: 'Workspace' };
  const { theme, toggleTheme } = useTheme();
  const { whatsapp, connected } = useRealtime();
  const { admin } = useAuth();

  const whatsappMeta = WHATSAPP_STATUS_META[whatsapp.status] || WHATSAPP_STATUS_META.disconnected;
  const tone =
    whatsapp.status === 'connected' ? 'success' : ['qr', 'connecting'].includes(whatsapp.status) ? 'warning' : 'neutral';

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur-md">
      <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={onOpenMobile}
          className="rounded-field p-2 text-muted transition-colors hover:bg-surface-muted hover:text-ink lg:hidden"
          aria-label="Buka navigasi"
        >
          <Menu size={18} />
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-faint">
            <span>WArsip</span>
            <span className="text-line-strong">/</span>
            <span className="truncate">{meta.section}</span>
          </div>
          <h2 className="truncate text-[13px] font-semibold text-ink">{meta.title}</h2>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/whatsapp"
            className="hidden items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-[11px] text-muted transition-colors hover:border-line-strong hover:text-ink sm:flex"
            title={whatsapp.lastError || whatsappMeta.label}
          >
            <StatusDot tone={tone} pulse={['qr', 'connecting'].includes(whatsapp.status)} />
            <span className="max-w-[170px] truncate">
              {whatsapp.status === 'connected' && whatsapp.user ? whatsapp.user.name : whatsappMeta.label}
            </span>
          </Link>

          <span
            className="hidden items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-faint md:flex"
            title={connected ? 'Koneksi realtime aktif' : 'Koneksi realtime terputus'}
          >
            <span className={cn('h-1.5 w-1.5 rounded-full', connected ? 'bg-success' : 'bg-faint')} />
            {connected ? 'live' : 'offline'}
          </span>

          <button
            type="button"
            onClick={toggleTheme}
            className="flex h-9 w-9 items-center justify-center rounded-field border border-line bg-surface text-muted transition-colors hover:border-line-strong hover:text-ink"
            aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            title={theme === 'dark' ? 'Mode terang' : 'Mode gelap'}
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>

          <Button to="/unggah" size="sm" icon={UploadCloud} className="hidden sm:inline-flex">
            Unggah
          </Button>

          <span
            className="hidden h-9 w-9 items-center justify-center rounded-full border border-line bg-surface text-[11px] font-semibold text-ink-soft sm:flex"
            title={admin?.username || 'admin'}
          >
            {initials(admin?.username || 'A')}
          </span>
        </div>
      </div>
    </header>
  );
}
