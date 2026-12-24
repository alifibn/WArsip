import { useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatBytes, formatNumber } from '../../lib/format';
import { Badge } from '../ui/Badge';
import { Skeleton } from '../ui/Skeleton';
import { cn } from '../../lib/cn';

const MONO_TICK = {
  fontSize: 10,
  fill: 'var(--color-faint)',
  fontFamily: 'JetBrains Mono Variable, monospace',
};

function ChartTooltip({ active, payload, metric }) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className="rounded-field border border-line bg-surface px-3 py-2 shadow-lift">
      <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-faint">{point.label}</p>
      <p className="mt-0.5 text-sm font-semibold text-ink">
        {metric === 'size' ? formatBytes(point.sizeBytes) : `${formatNumber(point.count)} file`}
      </p>
      <p className="text-[10px] text-muted">{formatBytes(point.sizeBytes)} total</p>
    </div>
  );
}

export function ArchiveGrowthChart({ growth = [], loading }) {
  const [metric, setMetric] = useState('count');

  const totalCount = growth.reduce((sum, point) => sum + point.count, 0);
  const totalSize = growth.reduce((sum, point) => sum + point.sizeBytes, 0);
  const last = growth[growth.length - 1];
  const previous = growth[growth.length - 2];
  let delta = null;
  if (last && previous && previous.count > 0) {
    delta = Math.round(((last.count - previous.count) / previous.count) * 100);
  }

  return (
    <section className="rounded-card border border-line bg-surface p-5 shadow-soft sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-faint">Analitik</p>
          <h2 className="mt-1 text-sm font-semibold text-ink">Pertumbuhan arsip 12 bulan</h2>
          <p className="mt-1 text-xs text-muted">
            {formatNumber(totalCount)} file · {formatBytes(totalSize)} terarsip dalam setahun
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-field border border-line bg-surface-muted p-0.5">
            {[
              ['count', 'Jumlah file'],
              ['size', 'Ukuran'],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setMetric(key)}
                className={cn(
                  'rounded-[7px] px-2.5 py-1 text-[11px] font-medium transition-colors',
                  metric === key ? 'bg-surface text-ink shadow-[0_1px_2px_rgba(28,27,24,0.08)]' : 'text-muted hover:text-ink',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {delta !== null ? (
            <Badge tone={delta >= 0 ? 'success' : 'warning'}>
              {delta >= 0 ? '+' : ''}
              {delta}% bulan ini
            </Badge>
          ) : null}
        </div>
      </div>

      <div className="mt-5 h-[270px] w-full">
        {loading ? (
          <Skeleton className="h-full w-full" />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={growth} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
              <defs>
                <linearGradient id="warsipArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-accent)" stopOpacity={0.26} />
                  <stop offset="100%" stopColor="var(--color-accent)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="var(--color-line)" strokeDasharray="2 6" vertical={false} />
              <XAxis dataKey="label" tick={MONO_TICK} axisLine={false} tickLine={false} dy={8} interval="preserveStartEnd" />
              <YAxis
                tick={MONO_TICK}
                axisLine={false}
                tickLine={false}
                width={58}
                tickFormatter={(value) => (metric === 'size' ? formatBytes(value, 0) : formatNumber(value))}
              />
              <Tooltip
                content={<ChartTooltip metric={metric} />}
                cursor={{ stroke: 'var(--color-line-strong)', strokeDasharray: '3 4' }}
              />
              <Area
                type="monotone"
                dataKey={metric === 'size' ? 'sizeBytes' : 'count'}
                stroke="var(--color-accent)"
                strokeWidth={2}
                fill="url(#warsipArea)"
                activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--color-surface)', fill: 'var(--color-accent)' }}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}
