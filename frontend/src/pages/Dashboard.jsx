import { CalendarDays, MessageCircle, RefreshCw, UploadCloud } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ActivityFeed } from '../components/dashboard/ActivityFeed';
import { ArchiveGrowthChart } from '../components/dashboard/ArchiveGrowthChart';
import { CategoryBreakdown } from '../components/dashboard/CategoryBreakdown';
import { RecentFilesPanel } from '../components/dashboard/RecentFilesPanel';
import { StatCards } from '../components/dashboard/StatCards';
import { useRealtime, useLiveRefresh } from '../context/RealtimeContext';
import { WHATSAPP_STATUS_META } from '../lib/format';
import { useApiQuery } from '../lib/useApi';
import { Button } from '../components/ui/Button';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusDot } from '../components/ui/StatusDot';

export default function DashboardPage() {
  const { data, loading, error, refresh } = useApiQuery('/dashboard');
  const { whatsapp } = useRealtime();
  useLiveRefresh(['archive:updated', 'activity:new', 'whatsapp:status'], refresh);

  const initialLoading = loading && !data;
  const dateLabel = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const statusMeta = WHATSAPP_STATUS_META[whatsapp.status] || WHATSAPP_STATUS_META.disconnected;
  const statusTone =
    whatsapp.status === 'connected' ? 'success' : ['qr', 'connecting'].includes(whatsapp.status) ? 'warning' : 'neutral';

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Overview"
        title="Ringkasan arsip"
        description="Pantau pertumbuhan arsip, komposisi kategori, dan status bot WhatsApp dalam satu tampilan yang tenang."
        actions={
          <>
            <span className="hidden items-center gap-1.5 rounded-field border border-line bg-surface px-3 py-2 font-mono text-[10px] uppercase tracking-[0.12em] text-faint sm:flex">
              <CalendarDays size={12} />
              {dateLabel}
            </span>
            <Button
              variant="secondary"
              size="sm"
              icon={RefreshCw}
              onClick={() => refresh({ silent: true })}
              loading={loading && Boolean(data)}
            >
              Segarkan
            </Button>
            <Button to="/unggah" icon={UploadCloud}>
              Unggah file
            </Button>
          </>
        }
      />

      {error ? (
        <div className="rounded-card border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">{error}</div>
      ) : null}

      <StatCards stats={data?.stats} whatsapp={whatsapp} loading={initialLoading} />

      <div className="grid gap-4 xl:grid-cols-[1.62fr_1fr]">
        <ArchiveGrowthChart growth={data?.growth ?? []} loading={initialLoading} />
        <CategoryBreakdown categories={data?.byCategory ?? []} loading={initialLoading} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.62fr_1fr]">
        <RecentFilesPanel files={data?.recentFiles ?? []} loading={initialLoading} />
        <ActivityFeed activities={data?.recentActivities ?? []} loading={initialLoading} />
      </div>

      <section className="flex flex-col gap-4 rounded-card border border-line bg-accent-gradient-soft p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-line bg-surface text-accent">
            <MessageCircle size={17} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-ink">
                {whatsapp.status === 'connected' ? 'WhatsApp bot aktif' : 'Arsipkan langsung dari WhatsApp'}
              </p>
              <StatusDot tone={statusTone} pulse={['qr', 'connecting'].includes(whatsapp.status)} />
              <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">{statusMeta.label}</span>
            </div>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted">
              {whatsapp.status === 'connected'
                ? `Kirim dokumen atau gambar ke ${whatsapp.user?.name || 'nomor bot'}, balas nomor folder, lalu bot menyimpannya otomatis ke tree arsip.`
                : 'Hubungkan nomor WhatsApp Anda dengan scan QR, lalu kirim file apa pun ke bot. Bot akan menanyakan folder tujuan dan nama file secara interaktif.'}
            </p>
          </div>
        </div>
        <Link
          to="/whatsapp"
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-field border border-line bg-surface px-4 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
        >
          {whatsapp.status === 'connected' ? 'Lihat chat' : 'Hubungkan WhatsApp'}
        </Link>
      </section>
    </div>
  );
}
