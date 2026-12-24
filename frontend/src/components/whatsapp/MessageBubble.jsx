import { Download, FileText, Image as ImageIcon, Mic, Plus, Video } from 'lucide-react';
import { API_BASE } from '../../lib/api';
import { formatBytes, formatDate } from '../../lib/format';
import { cn } from '../../lib/cn';

const TYPE_ICON = {
  image: ImageIcon,
  video: Video,
  audio: Mic,
  document: FileText,
  sticker: ImageIcon,
};

function MiniAction({ children, href, onClick, download, variant = 'light' }) {
  const className = cn(
    'inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[9px] transition-colors',
    variant === 'dark'
      ? 'border-white/15 bg-white/[0.06] text-accent-ink/80 hover:bg-white/[0.12] hover:text-accent-ink'
      : 'border-line bg-surface text-muted hover:text-ink',
  );
  if (href) {
    return (
      <a href={href} onClick={onClick} className={className} target="_blank" rel="noreferrer" download={download || undefined}>
        {children}
      </a>
    );
  }
  return (
    <button type="button" onClick={onClick} className={className}>
      {children}
    </button>
  );
}

export function MessageBubble({ message, onArchive }) {
  const outgoing = message.direction === 'out';
  const mediaUrl = `${API_BASE}/whatsapp/messages/${message.id}/media`;
  const Icon = TYPE_ICON[message.type] || FileText;

  return (
    <div className={cn('flex', outgoing ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'max-w-[86%] rounded-2xl border px-3.5 py-2.5 text-[12.5px] leading-relaxed shadow-[0_1px_2px_rgba(28,27,24,0.06)] sm:max-w-[76%]',
          outgoing
            ? 'rounded-tr-md border-black/5 bg-accent-gradient text-accent-ink'
            : 'rounded-tl-md border-line bg-surface-muted text-ink',
        )}
      >
        {message.mediaName ? (
          <div
            className={cn(
              'mb-2 rounded-lg border px-2.5 py-2',
              outgoing ? 'border-white/10 bg-white/[0.07]' : 'border-line bg-surface',
            )}
          >
            <div className="flex items-center gap-2">
              <Icon size={15} className={outgoing ? 'text-accent-ink/75' : 'text-accent'} />
              <div className="min-w-0 flex-1">
                <p className={cn('truncate text-[11px] font-medium', outgoing ? 'text-accent-ink' : 'text-ink')}>
                  {message.mediaName}
                </p>
                <p className={cn('font-mono text-[9px]', outgoing ? 'text-accent-ink/50' : 'text-faint')}>
                  {message.mediaSize ? formatBytes(message.mediaSize) : 'media'}
                  {message.fileId ? ' · diarsipkan' : ''}
                </p>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <MiniAction href={mediaUrl} variant={outgoing ? 'dark' : 'light'}>
                Buka
              </MiniAction>
              <MiniAction href={mediaUrl} download={message.mediaName} variant={outgoing ? 'dark' : 'light'}>
                <Download size={10} /> Unduh
              </MiniAction>
              {!outgoing ? (
                <MiniAction onClick={() => onArchive?.(message)} variant="light">
                  <Plus size={10} /> Arsipkan
                </MiniAction>
              ) : null}
            </div>
          </div>
        ) : null}

        {message.body ? (
          <p className={cn('whitespace-pre-wrap break-words', outgoing ? 'text-accent-ink' : 'text-ink')}>{message.body}</p>
        ) : null}

        <p
          className={cn(
            'mt-1 text-right font-mono text-[9px]',
            outgoing ? 'text-accent-ink/45' : 'text-faint',
          )}
        >
          {formatDate(message.createdAt, { timeOnly: true })}
        </p>
      </div>
    </div>
  );
}
