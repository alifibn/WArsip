import { useState } from 'react';
import { Building2, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { api, apiError } from '../../lib/api';
import { formatBytes, formatDate, formatNumber } from '../../lib/format';
import { useDirectory } from '../../lib/useDirectory';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Input, Textarea } from '../ui/Field';
import { Modal } from '../ui/Modal';

const EMPTY_FORM = { name: '', shortName: '', description: '' };

/** Manajemen perusahaan (CRUD) untuk halaman Settings. */
export function CompanyManager() {
  const toast = useToast();
  const directory = useDirectory();
  const companies = directory.companies;

  const [form, setForm] = useState(EMPTY_FORM);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const submitCreate = async () => {
    if (!form.name.trim()) {
      setError('Nama perusahaan wajib diisi.');
      return;
    }
    setCreating(true);
    setError('');
    try {
      const { data } = await api.post('/companies', {
        name: form.name.trim(),
        shortName: form.shortName.trim() || null,
        description: form.description.trim() || null,
      });
      await directory.refreshAll();
      setForm(EMPTY_FORM);
      toast.success('Perusahaan dibuat', data.company.path);
    } catch (err) {
      setError(apiError(err));
    } finally {
      setCreating(false);
    }
  };

  const openEdit = (company) => {
    setEditTarget(company);
    setEditForm({
      name: company.name,
      shortName: company.shortName || '',
      description: company.description || '',
    });
    setEditError('');
  };

  const submitEdit = async () => {
    if (!editTarget || !editForm.name.trim()) {
      setEditError('Nama perusahaan wajib diisi.');
      return;
    }
    setSaving(true);
    setEditError('');
    try {
      await api.patch(`/companies/${editTarget.id}`, {
        name: editForm.name.trim(),
        shortName: editForm.shortName.trim() || null,
        description: editForm.description.trim() || null,
      });
      await directory.refreshAll();
      toast.success('Perusahaan diperbarui', editForm.name.trim());
      setEditTarget(null);
    } catch (err) {
      setEditError(apiError(err));
    } finally {
      setSaving(false);
    }
  };

  const submitDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { data } = await api.delete(`/companies/${deleteTarget.id}`);
      await directory.refreshAll();
      toast.success('Perusahaan dihapus', `${data.deletedFiles ?? 0} file ikut terhapus.`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error('Gagal menghapus perusahaan', apiError(err));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <section className="rounded-card border border-line bg-surface p-5 shadow-soft">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-faint">Hierarki</p>
            <h2 className="mt-0.5 text-sm font-semibold text-ink">Manajemen perusahaan</h2>
            <p className="mt-1 text-xs text-muted">
              Perusahaan adalah akar arsip: Perusahaan → Kategori → Subfolder → File. Setiap perusahaan memiliki folder
              fisik sendiri di server.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            icon={RefreshCw}
            onClick={() => directory.refreshAll()}
            loading={directory.loading}
          >
            Segarkan
          </Button>
        </div>

        {directory.error ? (
          <p className="mt-3 rounded-field border border-danger/25 bg-danger-soft px-3 py-2 text-xs text-danger">
            {directory.error}
          </p>
        ) : null}

        <ul className="mt-4 space-y-2">
          {companies.length === 0 ? (
            <li className="rounded-field border border-dashed border-line px-3 py-4 text-center text-xs text-muted">
              Belum ada perusahaan. Tambahkan perusahaan pertama di bawah.
            </li>
          ) : (
            companies.map((company) => (
              <li
                key={company.id}
                className="flex items-start gap-3 rounded-field border border-line bg-surface-muted/30 px-3 py-2.5"
              >
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-accent-gradient text-accent-ink">
                  <Building2 size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-xs font-semibold text-ink">{company.name}</p>
                    {company.shortName ? (
                      <span className="rounded-full border border-line bg-surface px-1.5 py-0.5 font-mono text-[9px] text-faint">
                        {company.shortName}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 truncate font-mono text-[9px] text-faint">
                    storage/{company.slug} · {formatNumber(company.categoryCount)} kategori ·{' '}
                    {formatNumber(company.folderCount)} folder · {formatNumber(company.fileCount)} file ·{' '}
                    {formatBytes(company.totalSize)} · sejak {formatDate(company.createdAt)}
                  </p>
                  {company.description ? (
                    <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-muted">{company.description}</p>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    title="Edit perusahaan"
                    onClick={() => openEdit(company)}
                    className="rounded p-1.5 text-faint transition-colors hover:bg-surface hover:text-ink"
                  >
                    <Pencil size={12} />
                  </button>
                  <button
                    type="button"
                    title="Hapus perusahaan"
                    onClick={() => setDeleteTarget(company)}
                    className="rounded p-1.5 text-faint transition-colors hover:bg-danger-soft hover:text-danger"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </li>
            ))
          )}
        </ul>

        <div className="mt-4 space-y-2 border-t border-line pt-4">
          <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-faint">Tambah perusahaan</p>
          <div className="grid gap-2 sm:grid-cols-[1.4fr_0.6fr]">
            <Input
              placeholder="Nama perusahaan (mis. PT. Ayalna Inovasi Group)"
              value={form.name}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            />
            <Input
              placeholder="Singkatan (opsional)"
              value={form.shortName}
              onChange={(event) => setForm((current) => ({ ...current, shortName: event.target.value }))}
            />
          </div>
          <Textarea
            rows={2}
            placeholder="Deskripsi (opsional)"
            value={form.description}
            onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
          />
          {error ? <p className="text-[11px] text-danger">{error}</p> : null}
          <Button size="sm" icon={Plus} onClick={submitCreate} loading={creating}>
            Tambah perusahaan
          </Button>
        </div>
      </section>

      <Modal
        open={Boolean(editTarget)}
        onClose={saving ? undefined : () => setEditTarget(null)}
        title="Edit perusahaan"
        description="Folder fisik (slug) tidak berubah saat nama perusahaan diedit, sehingga path file tetap valid."
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditTarget(null)} disabled={saving}>
              Batal
            </Button>
            <Button onClick={submitEdit} loading={saving}>
              Simpan perubahan
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            label="Nama perusahaan"
            value={editForm.name}
            onChange={(event) => setEditForm((current) => ({ ...current, name: event.target.value }))}
            autoFocus
            error={editError}
          />
          <Input
            label="Nama singkat"
            hint="Opsional"
            value={editForm.shortName}
            onChange={(event) => setEditForm((current) => ({ ...current, shortName: event.target.value }))}
          />
          <Textarea
            label="Deskripsi"
            hint="Opsional"
            rows={3}
            value={editForm.description}
            onChange={(event) => setEditForm((current) => ({ ...current, description: event.target.value }))}
          />
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={submitDelete}
        loading={deleting}
        title="Hapus perusahaan?"
        description="Seluruh kategori, folder, dan file di dalam perusahaan ini akan dihapus permanen."
        confirmLabel="Hapus perusahaan"
      >
        {deleteTarget ? (
          <div className="space-y-1.5">
            <p className="font-medium text-ink">{deleteTarget.name}</p>
            <p className="break-all font-mono text-[11px] text-muted">storage/{deleteTarget.slug}</p>
            <p className="text-xs text-muted">
              {formatNumber(deleteTarget.fileCount)} file dan {formatNumber(deleteTarget.categoryCount)} kategori ikut
              terhapus.
            </p>
            <p className="pt-1 text-xs font-medium text-danger">Tindakan ini tidak dapat dibatalkan.</p>
          </div>
        ) : null}
      </ConfirmDialog>
    </>
  );
}
