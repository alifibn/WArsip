import {
  Activity,
  FolderInput,
  FolderPlus,
  MessageCircle,
  Pencil,
  Settings,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { ACTIVITY_META, formatRelative } from '../../lib/format';
import { EmptyState } from '../ui/EmptyState';
import { SkeletonList } from '../ui/Skeleton';

const ICONS = {
  upload: UploadCloud,
  whatsapp_upload: MessageCircle,
  file_renamed: Pencil,
  file_moved: FolderInput,
  file_deleted: Trash2,
  folder_created: FolderPlus,
  folder_renamed: Pencil,
  folder_moved: FolderInput,
  folder_deleted: Trash2,
  category_created: FolderPlus,
  category_renamed: Pencil,
  category_updated: Pencil,
  category_deleted: Trash2,
  settings_updated: Settings,
  whatsapp_connected: MessageCircle,
  whatsapp_disconnected: MessageCircle,
  whatsapp_logout: MessageCircle,
};

const TONES = {
  accent: 'bg-accent-soft text-accent',
  success: 'bg-success-soft text-success',
  danger: 'bg-danger-soft text-danger',
  warning: 'bg-warning-soft text-warning',
  neutral: 'bg-surface-muted text-muted',
};

export function ActivityFeed({ activities = [], loading }) {
  return (
    <section className="flex flex-col rounded-card border border-line bg-surface shadow-soft">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-faint">Jejak</p>
          <h2 className="mt-0.5 text-sm font-semibold text-ink">Aktivitas terbaru</h2>
        </div>
        <span className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-faint">
          <Activity size={12} />
          realtime
        </span>
      </div>

      <div className="flex-1 px-5 py-1">
        {loading ? (
          <SkeletonList rows={6} className="py-3" />
        ) : activities.length === 0 ? (
          <EmptyState
            compact
            icon={Activity}
            title="Belum ada aktivitas"
            description="Pengarsipan dari dashboard maupun WhatsApp akan tercatat di sini."
            className="my-4"
          />
        ) : (
          <ul className="divide-y divide-line/70">
            {activities.map((activity) => {
              const meta = ACTIVITY_META[activity.type] || ACTIVITY_META.upload;
              const Icon = ICONS[activity.type] || Activity;
              return (
                <li key={activity.id} className="flex items-start gap-3 py-3">
                  <span
                    className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                      TONES[meta.tone] || TONES.neutral
                    }`}
                  >
                    <Icon size={13} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-ink">{activity.title}</p>
                    {activity.description ? (
                      <p className="mt-0.5 truncate font-mono text-[10px] text-faint">{activity.description}</p>
                    ) : null}
                    <p className="mt-1 text-[10px] text-muted">
                      {activity.actor} · {formatRelative(activity.createdAt)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
