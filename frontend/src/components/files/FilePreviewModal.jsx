import { useEffect, useState } from 'react';
import { Download, ExternalLink, FolderInput, Pencil, Trash2 } from 'lucide-react';
import { api, apiError } from '../../lib/api';
import { formatBytes, formatDate, SOURCE_LABEL } from '../../lib/format';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { FileTypeBadge } from '../ui/FileIcon';
import { Modal } from '../ui/Modal';

const TEXT_EXT = new Set(['txt', 'md', 'csv', 'json', 'log', 'xml', 'yml', 'yaml', 'ini', 'conf']);

function DetailRow({ label, children, mono = false }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line/70 py-2 last:border-0">
      <span className="shrink-0 text-xs text-muted">{label}</span>
      <span className={`min-w-0 break-words text-right text-xs text-ink ${mono ? 'font-mono' : ''}`}>{children}</span>
    </div>
  );
}

export function FilePreviewModal({ file, open, onClose, onRename, onMove, onDelete }) {
  const [textPreview, setTextPreview] = useState(null);
  const [textLoading, setTextLoading] = useState(false);
  const [textError, setTextError] = useState(null);

  const extension = String(file?.extension || '').toLowerCase();
  const isImage = file?.kind === 'image';
  const isPdf = extension === 'pdf';
  const isVideo = file?.kind === 'video';
  const isAudio = file?.kind === 'audio';
  const isText = TEXT_EXT.has(extension);

  useEffect(() => {
    if (!open || !file) return undefined;
    setTextPreview(null);
    setTextError(null);
    if (!TEXT_EXT.has(String(file.extension || '').toLowerCase())) return undefined;

    let alive = true;
    setTextLoading(true);
    api
      .get(`/files/${file.id}/text`)
      .then((response) => {
        if (alive) setTextPreview(response.data);
      })
      .catch((error) => {
        if (alive) setTextError(apiError(error));
      })
      .finally(() => {
        if (alive) setTextLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, file?.id, file?.extension]);

  if (!file) return null;

  const renderPreview = () => {
    if (isImage) {
      return (
        <img
          src={file.previewUrl}
          alt={file.name}
          className="mx-auto max-h-[58vh] w-auto max-w-full rounded-lg object-contain"
        />
      );
    }
    if (isPdf) {
      return (
        <iframe
          title={file.name}
          src={file.previewUrl}
          className="h-[58vh] min-h-[380px] w-full rounded-lg border border-line bg-white"
        />
      );
    }
    if (isVideo) {
      return <video controls src={file.previewUrl} className="mx-auto max-h-[58vh] w-full rounded-lg bg-black" />;
    }
    if (isAudio) {
      return <audio controls src={file.previewUrl} className="w-full" />;
    }
    if (isText) {
      if (textLoading) return <div className="h-40 w-full skeleton rounded-lg" />;
      if (textError) {
        return <p className="rounded-lg border border-line bg-danger-soft px-4 py-3 text-xs text-danger">{textError}</p>;
      }
      return (
        <pre className="max-h-[52vh] overflow-auto rounded-lg border border-line bg-surface-muted p-4 font-mono text-[12px] leading-relaxed text-ink-soft">
          {textPreview?.content || 'File kosong.'}
          {textPreview?.truncated ? '\n\n… (preview dipotong, unduh untuk melihat seluruh isi)' : ''}
        </pre>
      );
    }
    return (
      <div className="flex w-full flex-col items-center gap-2.5 px-6 py-8 text-center">
        <FileTypeBadge extension={file.extension} kind={file.kind} size="lg" />
        <p className="break-all text-sm font-medium text-ink">{file.name}</p>
        <p className="break-all text-[11px] leading-relaxed text-muted">{file.folderPath}</p>
        <p className="text-[11px] text-faint">
          {formatBytes(file.sizeBytes)} · {file.extension ? `.${file.extension}` : 'tanpa ekstensi'}
          {file.createdAt ? ` · ${formatDate(file.createdAt)}` : ''}
        </p>
        <p className="max-w-sm text-xs text-muted">
          Pratinjau langsung tidak tersedia untuk format ini. Unduh file untuk membukanya dengan aplikasi yang sesuai.
        </p>
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
          <Button href={file.downloadUrl} variant="primary" size="sm" icon={Download}>
            Unduh File
          </Button>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Tutup
          </Button>
        </div>
      </div>
    );
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={file.name}
      description={file.folderPath}
      footer={
        <>
          <Button variant="danger-ghost" size="sm" icon={Trash2} onClick={() => onDelete?.(file)}>
            Hapus
          </Button>
          <span className="mr-auto" />
          <Button variant="ghost" size="sm" icon={FolderInput} onClick={() => onMove?.(file)}>
            Pindahkan
          </Button>
          <Button variant="ghost" size="sm" icon={Pencil} onClick={() => onRename?.(file)}>
            Ganti nama
          </Button>
          <Button href={file.previewUrl} target="_blank" rel="noreferrer" variant="secondary" size="sm" icon={ExternalLink}>
            Tab baru
          </Button>
          <Button href={file.downloadUrl} variant="primary" size="sm" icon={Download}>
            Unduh
          </Button>
        </>
      }
    >
      <div className="grid gap-5 lg:grid-cols-[1.35fr_0.65fr]">
        <div className="flex min-h-[240px] items-center justify-center rounded-xl border border-line bg-surface-muted/60 p-3">
          {renderPreview()}
        </div>
        <div className="min-w-0">
          <div className="mb-3 flex items-center gap-3">
            <FileTypeBadge extension={file.extension} kind={file.kind} />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-ink">{file.name}</p>
              <p className="text-[11px] text-faint">{file.mimeType}</p>
            </div>
          </div>
          <div className="rounded-lg border border-line bg-surface px-3 py-1">
            <DetailRow label="Ukuran" mono>
              {formatBytes(file.sizeBytes)}
            </DetailRow>
            <DetailRow label="Format" mono>
              {file.extension ? `.${file.extension}` : '—'}
            </DetailRow>
            {file.width && file.height ? (
              <DetailRow label="Dimensi" mono>
                {file.width} × {file.height} px
              </DetailRow>
            ) : null}
            {file.pageCount ? (
              <DetailRow label="Halaman" mono>
                {file.pageCount}
              </DetailRow>
            ) : null}
            <DetailRow label="Lokasi" mono>
              /{file.relativePath}
            </DetailRow>
            <DetailRow label="Sumber">
              <Badge tone={file.source === 'whatsapp' ? 'success' : 'neutral'}>
                {SOURCE_LABEL[file.source] || file.source}
              </Badge>
            </DetailRow>
            {file.senderName ? <DetailRow label="Pengirim">{file.senderName}</DetailRow> : null}
            {file.title ? <DetailRow label="Judul">{file.title}</DetailRow> : null}
            {file.author ? <DetailRow label="Penulis">{file.author}</DetailRow> : null}
            <DetailRow label="Diarsipkan" mono>
              {formatDate(file.createdAt, { withTime: true })}
            </DetailRow>
          </div>
          {file.excerpt ? (
            <div className="mt-3 rounded-lg border border-line bg-surface-muted/60 p-3">
              <p className="mb-1 text-[10px] font-medium uppercase tracking-[0.14em] text-faint">Cuplikan</p>
              <p className="text-xs leading-relaxed text-muted">{file.excerpt}</p>
            </div>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
