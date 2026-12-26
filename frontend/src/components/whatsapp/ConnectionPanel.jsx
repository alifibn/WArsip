import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  LogOut,
  MessageCircle,
  PlugZap,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  WifiOff,
} from 'lucide-react';
import { useRealtime } from '../../context/RealtimeContext';
import { useToast } from '../../context/ToastContext';
import { api, apiError } from '../../lib/api';
import { WHATSAPP_STATUS_META, formatDate, initials, whatsappTone } from '../../lib/format';
import { useApiQuery } from '../../lib/useApi';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { StatusDot } from '../ui/StatusDot';

// Socket backend masih hidup pada status ini → tombol "Hubungkan" tidak boleh
// meminta backend membuat socket baru (backend juga idempoten).
const LIVE_STATUSES = ['connecting', 'qr', 'connected'];

export function ConnectionPanel() {
  const { whatsapp, setWhatsapp, refreshWhatsAppStatus } = useRealtime();
  const toast = useToast();
  const settingsQuery = useApiQuery('/settings');
  const [busy, setBusy] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null); // 'disconnect' | 'reset' | null

  const status = whatsapp.status || 'disconnected';
  const meta = WHATSAPP_STATUS_META[status] || WHATSAPP_STATUS_META.disconnected;
  const tone = whatsappTone(status);
  const bot = settingsQuery.data?.bot;
  const attempt = whatsapp.reconnectAttempt || 1;
  const maxAttempts = whatsapp.maxReconnectAttempts || 6;

  const connect = async () => {
    if (LIVE_STATUSES.includes(status)) {
      // Sesi sudah berjalan / menunggu scan — cukup sinkronkan status, jangan trigger connect baru.
      await refreshWhatsAppStatus();
      return;
    }
    setBusy('connect');
    try {
      const response = await api.post('/whatsapp/connect');
      if (response.data) setWhatsapp(response.data);
      toast.info('Memulai sesi WhatsApp', 'QR akan muncul di panel ini begitu tersedia.');
    } catch (error) {
      toast.error('Gagal memulai sesi', apiError(error));
    } finally {
      setBusy(null);
    }
  };

  const refresh = async () => {
    setBusy('refresh');
    try {
      await refreshWhatsAppStatus();
    } finally {
      setBusy(null);
    }
  };

  // Status `connected` tanpa detail akun (mis. socket baru pulih) → sinkronkan
  // ulang beberapa kali agar kartu akun muncul sendiri, tanpa refresh halaman.
  useEffect(() => {
    if (status !== 'connected' || whatsapp.user) return undefined;
    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;
      refreshWhatsAppStatus();
      if (attempts >= 4) clearInterval(timer);
    }, 1500);
    return () => clearInterval(timer);
  }, [status, whatsapp.user, refreshWhatsAppStatus]);

  const disconnect = async () => {
    setBusy('disconnect');
    try {
      const response = await api.post('/whatsapp/disconnect');
      if (response.data) setWhatsapp(response.data);
      toast.success('Bot diputuskan', 'Sesi tersimpan. Klik "Hubungkan WhatsApp" untuk menyambung lagi.');
      setConfirmAction(null);
    } catch (error) {
      toast.error('Gagal memutuskan bot', apiError(error));
    } finally {
      setBusy(null);
    }
  };

  const resetSession = async () => {
    setBusy('reset');
    try {
      const response = await api.post('/whatsapp/reset');
      if (response.data) setWhatsapp(response.data);
      toast.success('Sesi direset', 'Sesi lama dihapus. QR baru sedang disiapkan.');
      setConfirmAction(null);
    } catch (error) {
      toast.error('Gagal mereset sesi', apiError(error));
    } finally {
      setBusy(null);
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
            <div className="mt-3 grid gap-2">
              <Button
                variant="danger-ghost"
                size="sm"
                icon={LogOut}
                className="w-full"
                onClick={() => setConfirmAction('disconnect')}
              >
                Putuskan
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={RotateCcw}
                className="w-full"
                onClick={() => setConfirmAction('reset')}
              >
                Reset Sesi
              </Button>
            </div>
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
            <div className="grid gap-2">
              <Button
                variant="secondary"
                size="sm"
                icon={RefreshCw}
                className="w-full"
                onClick={refresh}
                loading={busy === 'refresh'}
              >
                Segarkan QR
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={LogOut}
                className="w-full"
                onClick={() => setConfirmAction('disconnect')}
              >
                Batalkan
              </Button>
            </div>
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
            <Button variant="ghost" size="sm" icon={LogOut} onClick={() => setConfirmAction('disconnect')}>
              Batalkan
            </Button>
          </div>
        ) : null}

        {status === 'reconnecting' ? (
          <div className="space-y-3 rounded-field border border-warning/30 bg-warning-soft/60 p-4">
            <div className="flex items-center gap-2">
              <WifiOff size={15} className="text-warning" />
              <p className="text-xs font-semibold text-ink">Menyambung ulang otomatis</p>
              <StatusDot tone="warning" pulse />
            </div>
            <p className="text-[11px] leading-relaxed text-muted">
              Percobaan {attempt} dari {maxAttempts}. Jeda antar-percobaan bertambah otomatis (exponential backoff, maks
              60 detik).
            </p>
            <Button
              variant="secondary"
              size="sm"
              icon={PlugZap}
              className="w-full"
              onClick={connect}
              loading={busy === 'connect'}
            >
              Sambungkan sekarang
            </Button>
          </div>
        ) : status === 'replaced' ? (
          <div className="space-y-3 rounded-field border border-danger/25 bg-danger-soft/60 p-4">
            <div className="flex items-center gap-2">
              <AlertTriangle size={15} className="text-danger" />
              <p className="text-xs font-semibold text-ink">Sesi digantikan</p>
            </div>
            <p className="text-[11px] leading-relaxed text-muted">
              Perangkat atau proses lain memakai sesi WhatsApp yang sama. Auto-reconnect dihentikan agar tidak saling
              menendang.
            </p>
            <div className="grid gap-2">
              <Button
                variant="secondary"
                size="sm"
                icon={PlugZap}
                className="w-full"
                onClick={connect}
                loading={busy === 'connect'}
              >
                Hubungkan Lagi
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={RotateCcw}
                className="w-full"
                onClick={() => setConfirmAction('reset')}
              >
                Reset Sesi
              </Button>
            </div>
          </div>
        ) : status === 'need_rescan' ? (
          <div className="space-y-3 rounded-field border border-danger/25 bg-danger-soft/60 p-4">
            <div className="flex items-center gap-2">
              <AlertTriangle size={15} className="text-danger" />
              <p className="text-xs font-semibold text-ink">Perlu scan ulang</p>
            </div>
            <p className="text-[11px] leading-relaxed text-muted">
              Sesi WhatsApp lama sudah tidak berlaku. Hapus sesi lama lalu pindai QR baru.
            </p>
            <Button
              size="sm"
              icon={QrCode}
              className="w-full"
              onClick={() => setConfirmAction('reset')}
              loading={busy === 'reset'}
            >
              Reset Sesi &amp; Scan QR
            </Button>
          </div>
        ) : null}

        {status === 'error' ? (
          <div className="space-y-3 rounded-field border border-danger/25 bg-danger-soft/60 p-4">
            <div className="flex items-center gap-2">
              <AlertTriangle size={15} className="text-danger" />
              <p className="text-xs font-semibold text-ink">Gagal menyambung</p>
            </div>
            <p className="text-[11px] leading-relaxed text-muted">
              Auto-reconnect sudah mencapai batas percobaan dan dihentikan. Periksa koneksi lalu coba lagi.
            </p>
            <div className="grid gap-2">
              <Button
                variant="secondary"
                size="sm"
                icon={RefreshCw}
                className="w-full"
                onClick={connect}
                loading={busy === 'connect'}
              >
                Coba Sambungkan Lagi
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={RotateCcw}
                className="w-full"
                onClick={() => setConfirmAction('reset')}
              >
                Reset Sesi
              </Button>
            </div>
          </div>
        ) : status === 'conflict' ? (
          <div className="space-y-3 rounded-field border border-danger/25 bg-danger-soft/60 p-4">
            <div className="flex items-center gap-2">
              <AlertTriangle size={15} className="text-danger" />
              <p className="text-xs font-semibold text-ink">Sesi dipakai proses lain</p>
            </div>
            <p className="text-[11px] leading-relaxed text-muted">
              Hentikan proses Node/WArsip lain yang masih berjalan, lalu sambungkan ulang.
            </p>
            <Button
              variant="secondary"
              size="sm"
              icon={RefreshCw}
              className="w-full"
              onClick={connect}
              loading={busy === 'connect'}
            >
              Coba Sambungkan Lagi
            </Button>
          </div>
        ) : status === 'connected' ? (
          <div className="rounded-field border border-success/20 bg-success-soft/60 p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent-gradient text-accent-ink">
                <ShieldCheck size={18} />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink">WhatsApp siap dipakai</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
                  Bot terhubung dan siap menerima file. Detail akun belum terbaca dari perangkat — muat ulang untuk
                  menampilkannya.
                </p>
              </div>
            </div>
            <div className="mt-3 grid gap-2">
              <Button
                variant="secondary"
                size="sm"
                icon={RefreshCw}
                className="w-full"
                onClick={refresh}
                loading={busy === 'refresh'}
              >
                Muat ulang detail akun
              </Button>
              <Button
                variant="danger-ghost"
                size="sm"
                icon={LogOut}
                className="w-full"
                onClick={() => setConfirmAction('disconnect')}
              >
                Putuskan
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={RotateCcw}
                className="w-full"
                onClick={() => setConfirmAction('reset')}
              >
                Reset Sesi
              </Button>
            </div>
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
            <Button icon={QrCode} onClick={connect} loading={busy === 'connect'} className="mt-1">
              Hubungkan WhatsApp
            </Button>
            <Button variant="ghost" size="sm" icon={RotateCcw} onClick={() => setConfirmAction('reset')}>
              Reset Sesi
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
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={confirmAction === 'reset' ? resetSession : disconnect}
        loading={busy === 'disconnect' || busy === 'reset'}
        title={confirmAction === 'reset' ? 'Reset sesi WhatsApp?' : 'Putuskan bot WhatsApp?'}
        description={
          confirmAction === 'reset'
            ? 'Folder sesi autentikasi akan dihapus dan QR baru akan dibuat. Anda perlu scan QR ulang.'
            : 'Koneksi bot dihentikan sementara. Sesi tetap tersimpan sehingga bisa disambung lagi tanpa scan QR.'
        }
        confirmLabel={confirmAction === 'reset' ? 'Ya, reset sesi' : 'Ya, putuskan'}
      >
        <p className="text-xs leading-relaxed text-muted">
          {confirmAction === 'reset'
            ? 'Chat dan file yang sudah diarsipkan tetap tersimpan. Hanya sesi WhatsApp lama yang dihapus.'
            : 'Chat dan file yang sudah diarsipkan tetap tersimpan. Bot tidak menerima pesan sampai disambungkan lagi.'}
        </p>
      </ConfirmDialog>
    </section>
  );
}
