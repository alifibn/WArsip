import { Link } from 'react-router-dom';
import { Database, HardDrive, MessageCircle, RefreshCw, Server, SquareActivity } from 'lucide-react';
import { useApiQuery } from '../../lib/useApi';
import { formatBytes, formatDate, formatNumber, WHATSAPP_STATUS_META } from '../../lib/format';
import { cn } from '../../lib/cn';
import { Button } from '../ui/Button';
import { Skeleton } from '../ui/Skeleton';
import { StatusDot } from '../ui/StatusDot';

function StatusRow({ icon: Icon, title, ok, latency, detail, tone, action }) {
  return (
    <div className="flex items-start gap-3 border-b border-line/70 py-3 last:border-0">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] border border-line bg-surface-muted text-muted">
        <Icon size={14} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="text-xs font-medium text-ink">{title}</p>
          <StatusDot tone={tone || (ok ? 'success' : 'danger')} />
          {latency !== undefined && latency !== null ? (
            <span className="font-mono text-[9px] text-faint">{latency} ms</span>
          ) : null}
        </div>
        <p className="mt-0.5 break-all font-mono text-[9.5px] leading-relaxed text-faint">{detail}</p>
      </div>
      {action}
    </div>
  );
}

export function SystemStatus() {
  const { data, loading, error, refresh } = useApiQuery('/system/status');
  const initialLoading = loading && !data;
  const storage = data?.storage;
  const diskPercent =
    storage?.diskTotalBytes && storage?.diskUsedBytes
      ? Math.round((storage.diskUsedBytes / storage.diskTotalBytes) * 100)
      : null;
  const whatsapp = data?.whatsapp || { status: 'disconnected' };
  const waMeta = WHATSAPP_STATUS_META[whatsapp.status] || WHATSAPP_STATUS_META.disconnected;

  return (
    <section className="rounded-card border border-line bg-surface p-5 shadow-soft">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-faint">Diagnostik</p>
          <h2 className="mt-0.5 text-sm font-semibold text-ink">Status sistem</h2>
        </div>
        <Button
          variant="ghost"
          size="sm"
          icon={RefreshCw}
          onClick={() => refresh({ silent: true })}
          loading={loading && Boolean(data)}
        >
          Cek
        </Button>
      </div>

      {error ? <p className="mt-3 text-xs text-danger">{error}</p> : null}

      {initialLoading ? (
        <div className="mt-3 space-y-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-12 w-full" />
          ))}
        </div>
      ) : data ? (
        <>
          <div className="mt-2">
            <StatusRow
              icon={Database}
              title="MySQL"
              ok={data.database.ok}
              latency={data.database.latencyMs}
              detail={`${data.database.host}:${data.database.port} / ${data.database.name}${
                data.database.error ? ` · ${data.database.error}` : ''
              }`}
            />
            <StatusRow
              icon={Server}
              title="Python microservice"
              ok={data.pythonService.ok}
              latency={data.pythonService.latencyMs}
              detail={
                data.pythonService.ok
                  ? `${data.pythonService.url} · v${data.pythonService.version || '1.0'}`
                  : data.pythonService.error || data.pythonService.url
              }
            />
            <StatusRow
              icon={MessageCircle}
              title="WhatsApp"
              ok={whatsapp.status === 'connected'}
              tone={
                whatsapp.status === 'connected'
                  ? 'success'
                  : ['qr', 'connecting'].includes(whatsapp.status)
                    ? 'warning'
                    : 'neutral'
              }
              detail={
                whatsapp.status === 'connected' && whatsapp.user
                  ? `${whatsapp.user.name}${whatsapp.user.number ? ` · +${whatsapp.user.number}` : ''}`
                  : waMeta.label
              }
              action={
                <Link to="/whatsapp" className="text-[10px] font-medium text-accent hover:opacity-75">
                  Buka
                </Link>
              }
            />
            <StatusRow
              icon={HardDrive}
              title="Penyimpanan"
              ok
              tone="success"
              detail={`${formatNumber(storage?.archiveFiles ?? 0)} file · ${formatBytes(storage?.archiveBytes ?? 0)} di ${
                storage?.root || 'storage/'
              }`}
            />
          </div>
          {diskPercent !== null ? (
            <div className="mt-3 rounded-field border border-line bg-surface-muted/40 p-3">
              <div className="flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.14em] text-faint">
                <span>Disk server</span>
                <span>{diskPercent}%</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface">
                <div
                  className={cn('h-full rounded-full', diskPercent > 85 ? 'bg-danger' : 'bg-accent-gradient')}
                  style={{ width: `${Math.min(100, diskPercent)}%` }}
                />
              </div>
              <p className="mt-1 font-mono text-[9px] text-faint">
                {formatBytes(storage?.diskUsedBytes ?? 0)} terpakai · {formatBytes(storage?.diskFreeBytes ?? 0)} tersedia
              </p>
            </div>
          ) : null}

          <div className="mt-3 rounded-field border border-line bg-surface-muted/40 p-3">
            <p className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-faint">
              <SquareActivity size={11} /> Runtime
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2 text-[10px]">
              <div>
                <p className="text-faint">Node.js</p>
                <p className="font-mono text-ink-soft">{data.service.node}</p>
              </div>
              <div>
                <p className="text-faint">Uptime</p>
                <p className="font-mono text-ink-soft">{Math.round((data.service.uptimeSeconds || 0) / 60)} menit</p>
              </div>
              <div>
                <p className="text-faint">Memory</p>
                <p className="font-mono text-ink-soft">{formatBytes(data.service.memoryRssBytes)}</p>
              </div>
              <div>
                <p className="text-faint">Diperiksa</p>
                <p className="font-mono text-ink-soft">{formatDate(data.serverTime, { timeOnly: true })}</p>
              </div>
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}
