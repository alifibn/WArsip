import { useEffect, useState } from 'react';
import { api, apiError } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { useDirectory } from '../../lib/useDirectory';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { DirectoryPicker } from './DirectoryPicker';

export function MoveFileDialog({ file, open, onClose, onSaved }) {
  const toast = useToast();
  const directory = useDirectory();
  const [companyId, setCompanyId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [folderId, setFolderId] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !file) return;
    setCompanyId(String(file.companyId || ''));
    setCategoryId(String(file.categoryId));
    setFolderId(file.folderId ? String(file.folderId) : '');
    setError('');
  }, [open, file?.id]);

  const submit = async () => {
    if (!file || !categoryId) {
      setError('Pilih kategori tujuan terlebih dahulu.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const response = await api.patch(`/files/${file.id}`, {
        categoryId: Number(categoryId),
        folderId: folderId ? Number(folderId) : null,
      });
      toast.success('File dipindahkan', response.data.file?.folderPath);
      onSaved?.(response.data.file);
      onClose?.();
    } catch (err) {
      setError(apiError(err, 'Gagal memindahkan file.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={saving ? undefined : onClose}
      title="Pindahkan file"
      description="File akan dipindahkan ke folder tujuan, termasuk file fisiknya di storage."
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button onClick={submit} loading={saving}>
            Pindahkan
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-lg border border-line bg-surface-muted/60 px-3 py-2.5">
          <p className="text-[10px] uppercase tracking-[0.16em] text-faint">Saat ini</p>
          <p className="mt-1 truncate text-sm text-ink">{file?.name}</p>
          <p className="font-mono text-[11px] text-muted">{file?.folderPath}</p>
        </div>
        {directory.error ? <p className="text-xs text-danger">{directory.error}</p> : null}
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
        {error ? <p className="text-xs text-danger">{error}</p> : null}
      </div>
    </Modal>
  );
}
