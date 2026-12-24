import { useEffect, useState } from 'react';
import { api, apiError } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { Button } from '../ui/Button';
import { Input } from '../ui/Field';
import { Modal } from '../ui/Modal';

function splitName(name = '') {
  const index = name.lastIndexOf('.');
  if (index <= 0) return { base: name, extension: '' };
  return { base: name.slice(0, index), extension: name.slice(index) };
}

export function RenameFileDialog({ file, open, onClose, onSaved }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const { extension } = splitName(file?.name || '');

  useEffect(() => {
    if (!open || !file) return;
    setName(splitName(file.name).base);
    setError('');
  }, [open, file?.id]);

  const submit = async (event) => {
    event.preventDefault();
    if (!file) return;
    const clean = name.trim();
    if (!clean) {
      setError('Nama file tidak boleh kosong.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const response = await api.patch(`/files/${file.id}`, { name: clean });
      toast.success('Nama file diperbarui', response.data.file?.name);
      onSaved?.(response.data.file);
      onClose?.();
    } catch (err) {
      setError(apiError(err, 'Gagal mengganti nama file.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={saving ? undefined : onClose}
      title="Ganti nama file"
      description="Ekstensi asli file dipertahankan otomatis."
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button onClick={submit} loading={saving}>
            Simpan nama
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-3">
        <div className="flex items-center gap-2">
          <Input
            label="Nama file"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Nama file baru"
            error={error}
            autoFocus
            containerClassName="flex-1"
          />
          {extension ? (
            <span className="mt-6 shrink-0 rounded-field border border-line bg-surface-muted px-2.5 py-2 font-mono text-xs text-muted">
              {extension}
            </span>
          ) : null}
        </div>
        <p className="rounded-lg border border-line bg-surface-muted/60 px-3 py-2 font-mono text-[11px] text-muted">
          {file?.folderPath} / {name.trim() || '…'}
          {extension}
        </p>
      </form>
    </Modal>
  );
}
