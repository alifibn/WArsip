import { useState } from 'react';
import { Clock, LogOut, MessageCircle, QrCode, RefreshCw, ShieldCheck, Smartphone } from 'lucide-react';
import { useRealtime } from '../../context/RealtimeContext';
import { useToast } from '../../context/ToastContext';
import { api, apiError } from '../../lib/api';
import { WHATSAPP_STATUS_META, formatDate, initials } from '../../lib/format';
import { useApiQuery } from '../../lib/useApi';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { StatusDot } from '../ui/StatusDot';

export function ConnectionPanel() {
  const { whatsapp } = useRealtime();
  const toast = useToast();
  const settingsQuery = useApiQuery('/settings');
  const [busy, setBusy] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);

  const status = whatsapp.status || 'disconnected';
  const meta = WHATSAPP_STATUS_META[status] || WHATSAPP_STATUS_META.disconnected;
  const tone = status === 'connected' ? 'success' : ['qr', 'connecting'].includes(status) ? 'warning' : 'neutral';
  const bot = settingsQuery.data?.bot;

  const connect = async () => {
    setBusy(true);
    try {
      await api.post('/whatsapp/connect');
      toast.info('Memulai sesi WhatsApp', 'QR akan muncul di panel ini begitu tersedia.');
    } catch (error) {
      toast.error('Gagal memulai sesi', apiError(error));
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    setBusy(true);
    try {
      await api.post('/whatsapp/logout');
      toast.success('Sesi WhatsApp diputus', 'Scan QR kembali untuk menghubungkan akun lain.');
      setConfirmLogout(false);
    } catch (error) {
      toast.error('Gagal logout', apiError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-card border border-line bg-surface shadow-soft">
      <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-faint">Koneksi</p>
          <h2 className="mt-0.5 text-sm font-semibold text-ink">WhatsApp Web</h2>
        </div>
        <Badge tone={tone} dot>
          {meta.label}
        </Badge>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-5">
        {status === 'connected' && whatsapp.user ? (
          <div className="rounded-field border border-success/20 bg-success-soft/60 p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-accent-gradient text-sm font-semibold text-accent-ink">
                {initials(whatsapp.user.name)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink">{whatsapp.user.name}</p>
                <p className="font-mono text-[11px] text-muted">
                  {whatsapp.user.number ? `+${whatsapp.user.number}` : 'Nomor tersembunyi'}
                </p>
              </div>
            </div>
            <p className="mt-3 flex items-center gap-1.5 text-[11px] text-muted">
              <Clock size={12} />
              Terhubung sejak {formatDate(whatsapp.connectedAt, { withTime: true })}
            </p>
            <Button
              variant="danger-ghost"
              size="sm"
              icon={LogOut}
              className="mt-3 w-full"
              onClick={() => setConfirmLogout(true)}
            >
              Putuskan sesi
            </Button>
          </div>
        ) : status === 'qr' ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <QrCode size={15} className="text-warning" />
              <p className="text-xs font-medium text-ink">Scan QR dengan WhatsApp</p>
              <StatusDot tone="warning" pulse />
            </div>
            <div className="flex justify-center rounded-field border border-line bg-white p-3">
              {whatsapp.qr ? (
                <img src={whatsapp.qr} alt="QR WhatsApp" className="h-56 w-56" />
              ) : (
                <div className="flex h-56 w-56 items-center justify-center text-xs text-[#6b6760]">Menyiapkan QR…</div>
              )}
            </div>
            <p className="text-center text-[11px] leading-relaxed text-muted">
              Buka WhatsApp → Perangkat tertaut → Tautkan perangkat, lalu arahkan kamera ke QR ini. QR diperbarui
              otomatis.
            </p>
            <Button variant="secondary" size="sm" icon={RefreshCw} className="w-full" onClick={connect} loading={busy}>
              Muat ulang QR
            </Button>
          </div>
        ) : status === 'connecting' ? (
          <div className="flex flex-col items-center gap-3 rounded-field border border-line bg-surface-muted/50 px-4 py-10 text-center">
            <span className="flex h-12 w-12 animate-pulse-soft items-center justify-center rounded-full bg-warning-soft text-warning">
              <MessageCircle size={20} />
            </span>
            <p className="text-sm font-medium text-ink">Menghubungkan ke WhatsApp…</p>
            <p className="max-w-[240px] text-[11px] leading-relaxed text-muted">
              Tunggu beberapa detik. QR akan tampil di sini jika sesi baru diperlukan.
            </p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 rounded-field border border-line bg-surface-muted/50 px-4 py-8 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full border border-line bg-surface text-accent">
              <Smartphone size={20} />
            </span>
            <p className="text-sm font-semibold text-ink">Belum ada perangkat tertaut</p>
            <p className="max-w-[260px] text-[11px] leading-relaxed text-muted">
              Hubungkan akun WhatsApp untuk mulai menerima file dan mengarsipkannya langsung dari chat.
            </p>
            <Button icon={QrCode} onClick={connect} loading={busy} className="mt-1">
              Hubungkan WhatsApp
            </Button>
          </div>
        )}

        {whatsapp.lastError ? (
          <div className="rounded-field border border-warning/25 bg-warning-soft px-3 py-2 text-[11px] leading-relaxed text-warning">
            {whatsapp.lastError}
          </div>
        ) : null}

        <div className="rounded-field border border-line bg-surface-muted/40 p-3">
          <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.16em] text-faint">Cara kerja</p>
          <ol className="space-y-1.5 text-[11px] leading-relaxed text-muted">
            <li>
              <span className="mr-1 font-mono text-faint">01</span> Pindai QR untuk menautkan perangkat.
            </li>
            <li>
              <span className="mr-1 font-mono text-faint">02</span> Kirim file apa pun ke nomor bot.
            </li>
            <li>
              <span className="mr-1 font-mono text-faint">03</span> Pilih perusahaan → kategori/subfolder → nama file
              (atau <span className="font-mono">skip</span>).
            </li>
          </ol>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[10px]">
          <div className="rounded-field border border-line bg-surface px-2.5 py-2">
            <p className="text-faint">Bot</p>
            <p className="mt-0.5 truncate font-medium text-ink-soft">{bot?.botName || 'WArsip Assistant'}</p>
          </div>
          <div className="rounded-field border border-line bg-surface px-2.5 py-2">
            <p className="text-faint">Batas file</p>
            <p className="mt-0.5 font-mono font-medium text-ink-soft">{bot?.maxFileSizeMb ?? 50} MB</p>
          </div>
          <div className="rounded-field border border-line bg-surface px-2.5 py-2">
            <p className="text-faint">Timeout sesi</p>
            <p className="mt-0.5 font-mono font-medium text-ink-soft">{bot?.sessionTimeoutSeconds ?? 60} detik</p>
          </div>
          <div className="flex items-center gap-1.5 rounded-field border border-line bg-surface px-2.5 py-2 text-faint">
            <ShieldCheck size={12} className="text-success" />
            <span>Aman lokal</span>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmLogout}
        onClose={() => setConfirmLogout(false)}
        onConfirm={logout}
        loading={busy}
        title="Putuskan sesi WhatsApp?"
        description="Folder sesi autentikasi akan dihapus. Anda perlu scan QR ulang untuk menyambung."
        confirmLabel="Ya, putuskan"
      >
        <p className="text-xs leading-relaxed text-muted">
          Chat dan file yang sudah diarsipkan tetap tersimpan. Hanya koneksi WhatsApp yang diputus.
        </p>
      </ConfirmDialog>
    </section>
  );
}
