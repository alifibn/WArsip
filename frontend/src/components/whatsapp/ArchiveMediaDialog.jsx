import { useEffect, useState } from 'react';
import { api, apiError } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { useDirectory } from '../../lib/useDirectory';
import { Button } from '../ui/Button';
import { Input } from '../ui/Field';
import { FileTypeBadge } from '../ui/FileIcon';
import { Modal } from '../ui/Modal';
import { DirectoryPicker } from '../files/DirectoryPicker';
import { formatBytes } from '../../lib/format';

export function ArchiveMediaDialog({ message, open, onClose, onSaved }) {
  const toast = useToast();
  const directory = useDirectory();
  const [companyId, setCompanyId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [folderId, setFolderId] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCompanyId('');
    setCategoryId('');
    setFolderId('');
    setName('');
    setError('');
  }, [open, message?.id]);

  const submit = async () => {
    if (!message || !companyId || !categoryId) {
      setError('Pilih perusahaan dan kategori tujuan terlebih dahulu.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await api.post(`/whatsapp/messages/${message.id}/archive`, {
        companyId: Number(companyId),
        categoryId: Number(categoryId),
        folderId: folderId ? Number(folderId) : null,
        name: name.trim() || undefined,
      });
      toast.success('Media diarsipkan', 'File tersimpan ke folder tujuan.');
      onSaved?.();
      onClose?.();
    } catch (err) {
      setError(apiError(err, 'Gagal mengarsipkan media.'));
    } finally {
      setSaving(false);
    }
  };

  const extension = message?.mediaName?.includes('.') ? message.mediaName.split('.').pop() : '';

  return (
    <Modal
      open={open}
      onClose={saving ? undefined : onClose}
      title="Arsipkan media dari chat"
      description="Salin media dari riwayat chat ke folder arsip WArsip."
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button onClick={submit} loading={saving}>
            Arsipkan media
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-field border border-line bg-surface-muted/60 px-3 py-2.5">
          <FileTypeBadge extension={extension} size="sm" />
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-ink">{message?.mediaName || 'Media WhatsApp'}</p>
            <p className="font-mono text-[10px] text-faint">
              {message?.mediaSize ? formatBytes(message.mediaSize) : 'ukuran tidak diketahui'}
            </p>
          </div>
        </div>

        <DirectoryPicker
          companies={directory.companies}
          categories={directory.categories}
          folders={directory.folders}
          showCompany
          companyId={companyId}
          categoryId={categoryId}
          folderId={folderId}
          onCompanyChange={(value) => {
            setCompanyId(value);
            setCategoryId('');
            setFolderId('');
          }}
          onCategoryChange={(value) => {
            setCategoryId(value);
            setFolderId('');
          }}
          onFolderChange={setFolderId}
          disabled={saving || directory.loading}
        />
        <Input
          label="Nama file kustom"
          hint="Opsional"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Kosongkan untuk memakai nama media asli"
        />
        {error ? <p className="text-xs text-danger">{error}</p> : null}
      </div>
    </Modal>
  );
}
