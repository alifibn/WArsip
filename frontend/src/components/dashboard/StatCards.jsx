import { Link } from 'react-router-dom';
import { ArrowUpRight, Files, FolderTree, HardDrive, MessageCircle } from 'lucide-react';
import { formatBytes, formatNumber, WHATSAPP_STATUS_META } from '../../lib/format';
import { StatusDot } from '../ui/StatusDot';
import { Skeleton } from '../ui/Skeleton';
import { cn } from '../../lib/cn';

function CardShell({ children, to, accent = false, className }) {
  const content = (
    <div
      className={cn(
        'group relative overflow-hidden rounded-card border p-5 shadow-soft transition-transform duration-200 hover:-translate-y-0.5',
        accent
          ? 'border-white/5 bg-accent-gradient text-accent-ink'
          : 'border-line bg-surface text-ink',
        className,
      )}
    >
      {accent ? (
        <div className="pointer-events-none absolute -right-10 -top-14 h-36 w-36 rounded-full border border-white/10 bg-white/[0.04]" />
      ) : null}
      {children}
    </div>
  );
  if (to) {
    return (
      <Link to={to} className="block focus:outline-none">
        {content}
      </Link>
    );
  }
  return content;
}

function StatBody({ icon: Icon, label, value, suffix, meta, accent }) {
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className={cn('text-xs font-medium', accent ? 'text-accent-ink/70' : 'text-muted')}>{label}</p>
        <span
          className={cn(
            'flex h-8 w-8 items-center justify-center rounded-[10px] border',
            accent ? 'border-white/10 bg-white/10 text-accent-ink' : 'border-line bg-surface-muted text-accent',
          )}
        >
          <Icon size={15} strokeWidth={1.8} />
        </span>
      </div>
      <div className="mt-3 flex items-baseline gap-1.5">
        <span className="text-[26px] font-semibold leading-none tracking-[-0.02em]">{value}</span>
        {suffix ? <span className={cn('text-xs', accent ? 'text-accent-ink/60' : 'text-faint')}>{suffix}</span> : null}
      </div>
      <p className={cn('mt-2 truncate text-[11px]', accent ? 'text-accent-ink/60' : 'text-muted')}>{meta}</p>
      {accent ? null : (
        <ArrowUpRight
          size={13}
          className="absolute right-5 top-[52px] text-line-strong opacity-0 transition-opacity group-hover:opacity-100"
        />
      )}
    </>
  );
}

export function StatCards({ stats, whatsapp, loading }) {
  if (loading || !stats) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="rounded-card border border-line bg-surface p-5 shadow-soft">
            <div className="flex items-start justify-between">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-8 w-8 rounded-[10px]" />
            </div>
            <Skeleton className="mt-4 h-7 w-24" />
            <Skeleton className="mt-3 h-2.5 w-32" />
          </div>
        ))}
      </div>
    );
  }

  const statusMeta = WHATSAPP_STATUS_META[whatsapp?.status] || WHATSAPP_STATUS_META.disconnected;
  const statusTone =
    whatsapp?.status === 'connected' ? 'success' : ['qr', 'connecting'].includes(whatsapp?.status) ? 'warning' : 'neutral';

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <CardShell accent>
        <StatBody
          icon={Files}
          label="Total file terarsip"
          value={formatNumber(stats.totalFiles)}
          suffix="file"
          meta={`${formatBytes(stats.storageUsedBytes)} ruang penyimpanan terpakai`}
          accent
        />
      </CardShell>
      <CardShell to="/arsip">
        <StatBody
          icon={FolderTree}
          label="Kategori & folder"
          value={formatNumber(stats.totalCategories)}
          suffix="kategori"
          meta={`${formatNumber(stats.totalFolders)} folder dalam struktur tree`}
        />
      </CardShell>
      <CardShell to="/pengaturan">
        <StatBody
          icon={HardDrive}
          label="Ruang penyimpanan"
          value={formatBytes(stats.storageUsedBytes)}
          meta="File fisik tersimpan di server lokal"
        />
      </CardShell>
      <CardShell to="/whatsapp">
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs font-medium text-muted">Status WhatsApp Bot</p>
          <span className="flex h-8 w-8 items-center justify-center rounded-[10px] border border-line bg-surface-muted text-accent">
            <MessageCircle size={15} strokeWidth={1.8} />
          </span>
        </div>
        <div className="mt-3 flex items-center gap-2">
          <StatusDot tone={statusTone} pulse={['qr', 'connecting'].includes(whatsapp?.status)} />
          <span className="text-[17px] font-semibold tracking-tight">{statusMeta.label}</span>
        </div>
        <p className="mt-2 truncate text-[11px] text-muted">
          {whatsapp?.status === 'connected' && whatsapp.user
            ? `${whatsapp.user.name}${whatsapp.user.number ? ` · +${whatsapp.user.number}` : ''}`
            : whatsapp?.lastError || 'Hubungkan akun untuk mulai mengarsipkan via chat'}
        </p>
      </CardShell>
    </div>
  );
}
