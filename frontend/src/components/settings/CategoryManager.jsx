import { useEffect, useMemo, useState } from 'react';
import { FolderPlus, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { api, apiError } from '../../lib/api';
import { formatBytes, formatNumber } from '../../lib/format';
import { useDirectory } from '../../lib/useDirectory';
import { cn } from '../../lib/cn';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { EmptyState } from '../ui/EmptyState';
import { Input, Select, Textarea } from '../ui/Field';
import { Modal } from '../ui/Modal';

export function CategoryManager() {
  const toast = useToast();
  const directory = useDirectory();
  const companies = directory.companies;
  const categories = directory.categories;
  const folders = directory.folders;

  const [selectedCompanyId, setSelectedCompanyId] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [newCategory, setNewCategory] = useState({ name: '', description: '' });
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [categoryError, setCategoryError] = useState('');

  const [folderForm, setFolderForm] = useState({ name: '', parentId: '' });
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [folderError, setFolderError] = useState('');

  const [renameTarget, setRenameTarget] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameSaving, setRenameSaving] = useState(false);
  const [renameError, setRenameError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!companies.length) {
      setSelectedCompanyId('');
      return;
    }
    if (!selectedCompanyId || !companies.some((company) => String(company.id) === String(selectedCompanyId))) {
      setSelectedCompanyId(String(companies[0].id));
    }
  }, [companies, selectedCompanyId]);

  const companyCategories = useMemo(
    () => categories.filter((category) => String(category.companyId) === String(selectedCompanyId)),
    [categories, selectedCompanyId],
  );
  const selectedCompany = companies.find((company) => String(company.id) === String(selectedCompanyId)) || null;

  useEffect(() => {
    if (!companyCategories.length) {
      setSelectedCategoryId('');
      return;
    }
    if (
      !selectedCategoryId ||
      !companyCategories.some((category) => String(category.id) === String(selectedCategoryId))
    ) {
      setSelectedCategoryId(String(companyCategories[0].id));
    }
  }, [companyCategories, selectedCategoryId]);

  const selectedCategory =
    companyCategories.find((category) => String(category.id) === String(selectedCategoryId)) || null;
  const categoryFolders = useMemo(
    () =>
      folders
        .filter((folder) => String(folder.categoryId) === String(selectedCategoryId))
        .sort((a, b) => a.path.localeCompare(b.path, 'id')),
    [folders, selectedCategoryId],
  );

  const submitCategory = async () => {
    if (!selectedCompanyId) {
      setCategoryError('Pilih perusahaan terlebih dahulu.');
      return;
    }
    if (!newCategory.name.trim()) {
      setCategoryError('Nama kategori wajib diisi.');
      return;
    }
    setCreatingCategory(true);
    setCategoryError('');
    try {
      const { data } = await api.post('/categories', {
        companyId: Number(selectedCompanyId),
        name: newCategory.name.trim(),
        description: newCategory.description.trim() || null,
      });
      await directory.refreshAll();
      setSelectedCategoryId(String(data.category.id));
      setNewCategory({ name: '', description: '' });
      toast.success('Kategori dibuat', data.category.name);
    } catch (error) {
      setCategoryError(apiError(error));
    } finally {
      setCreatingCategory(false);
    }
  };

  const submitFolder = async () => {
    if (!selectedCategory) return;
    if (!folderForm.name.trim()) {
      setFolderError('Nama folder wajib diisi.');
      return;
    }
    setCreatingFolder(true);
    setFolderError('');
    try {
      const { data } = await api.post('/folders', {
        categoryId: selectedCategory.id,
        parentId: folderForm.parentId ? Number(folderForm.parentId) : null,
        name: folderForm.name.trim(),
      });
      await directory.refreshAll();
      setFolderForm({ name: '', parentId: '' });
      toast.success('Folder dibuat', data.folder.path);
    } catch (error) {
      setFolderError(apiError(error));
    } finally {
      setCreatingFolder(false);
    }
  };

  const openRename = (target) => {
    setRenameTarget(target);
    setRenameValue(target.name);
    setRenameError('');
  };

  const submitRename = async () => {
    if (!renameTarget || !renameValue.trim()) {
      setRenameError('Nama wajib diisi.');
      return;
    }
    setRenameSaving(true);
    setRenameError('');
    try {
      const endpoint =
        renameTarget.type === 'category' ? `/categories/${renameTarget.id}` : `/folders/${renameTarget.id}`;
      await api.patch(endpoint, { name: renameValue.trim() });
      await directory.refreshAll();
      toast.success('Nama diperbarui', renameValue.trim());
      setRenameTarget(null);
    } catch (error) {
      setRenameError(apiError(error));
    } finally {
      setRenameSaving(false);
    }
  };

  const submitDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const endpoint = deleteTarget.type === 'category' ? `/categories/${deleteTarget.id}` : `/folders/${deleteTarget.id}`;
      const { data } = await api.delete(endpoint);
      await directory.refreshAll();
      toast.success('Berhasil dihapus', `${data.deletedFiles ?? 0} file ikut terhapus.`);
      setDeleteTarget(null);
    } catch (error) {
      toast.error('Gagal menghapus', apiError(error));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <section className="rounded-card border border-line bg-surface p-5 shadow-soft">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-faint">Struktur</p>
            <h2 className="mt-0.5 text-sm font-semibold text-ink">Kategori &amp; folder</h2>
            <p className="mt-1 text-xs text-muted">
              Kelola kategori dan folder di bawah perusahaan yang dipilih.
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

        <div className="mt-4 flex flex-col gap-2 rounded-field border border-line bg-surface-muted/30 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-faint">Perusahaan</span>
            <Select
              value={selectedCompanyId}
              onChange={(event) => {
                setSelectedCompanyId(event.target.value);
                setSelectedCategoryId('');
              }}
              className="h-9 min-w-[240px] text-xs"
            >
              <option value="" disabled>
                Pilih perusahaan…
              </option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </Select>
          </div>
          {selectedCompany ? (
            <p className="text-[11px] text-muted">
              {formatNumber(selectedCompany.categoryCount)} kategori · {formatNumber(selectedCompany.folderCount)}{' '}
              folder · {formatNumber(selectedCompany.fileCount)} file
            </p>
          ) : null}
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-[290px_1fr]">
          <div className="rounded-field border border-line bg-surface-muted/30 p-3">
            <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.16em] text-faint">
              Kategori ({companyCategories.length})
            </p>
            <ul className="max-h-[320px] space-y-1 overflow-y-auto pr-1">
              {companyCategories.map((category) => {
                const active = String(category.id) === String(selectedCategoryId);
                return (
                  <li
                    key={category.id}
                    className={cn(
                      'group flex items-center gap-1 rounded-field pr-1 transition-colors',
                      active ? 'bg-accent-soft' : 'hover:bg-surface-muted',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedCategoryId(String(category.id))}
                      className="min-w-0 flex-1 px-2.5 py-2 text-left"
                    >
                      <span className={cn('block truncate text-xs font-medium', active ? 'text-ink' : 'text-ink-soft')}>
                        {category.name}
                      </span>
                      <span className="mt-0.5 block font-mono text-[9px] text-faint">
                        {formatNumber(category.fileCount)} file · {formatNumber(category.folderCount)} folder ·{' '}
                        {formatBytes(category.totalSize)}
                      </span>
                    </button>
                    <button
                      type="button"
                      title="Ganti nama kategori"
                      onClick={() => openRename({ type: 'category', id: category.id, name: category.name })}
                      className="rounded p-1.5 text-faint transition-colors hover:bg-surface hover:text-ink"
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      type="button"
                      title="Hapus kategori"
                      onClick={() => setDeleteTarget({ ...category, type: 'category' })}
                      className="rounded p-1.5 text-faint transition-colors hover:bg-surface hover:text-danger"
                    >
                      <Trash2 size={12} />
                    </button>
                  </li>
                );
              })}
            </ul>

            <div className="mt-3 space-y-2 border-t border-line pt-3">
              <Input
                placeholder="Nama kategori baru"
                value={newCategory.name}
                onChange={(event) => setNewCategory((current) => ({ ...current, name: event.target.value }))}
              />
              <Textarea
                rows={2}
                placeholder="Deskripsi (opsional)"
                value={newCategory.description}
                onChange={(event) => setNewCategory((current) => ({ ...current, description: event.target.value }))}
              />
              {categoryError ? <p className="text-[11px] text-danger">{categoryError}</p> : null}
              <Button size="sm" icon={Plus} onClick={submitCategory} loading={creatingCategory} className="w-full">
                Tambah kategori
              </Button>
            </div>
          </div>

          {selectedCategory ? (
            <div className="min-w-0">
              <div className="flex flex-wrap items-start justify-between gap-3 rounded-field border border-line bg-surface-muted/30 px-3.5 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">{selectedCategory.name}</p>
                  <p className="mt-0.5 truncate font-mono text-[10px] text-faint">{selectedCategory.path}</p>
                  {selectedCategory.description ? (
                    <p className="mt-1 text-[11px] leading-relaxed text-muted">{selectedCategory.description}</p>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full border border-line bg-surface px-2 py-0.5 font-mono text-[9px] text-faint">
                    {selectedCategory.folderCount} folder
                  </span>
                  <span className="rounded-full border border-line bg-surface px-2 py-0.5 font-mono text-[9px] text-faint">
                    {selectedCategory.fileCount} file
                  </span>
                  <span className="rounded-full border border-line bg-surface px-2 py-0.5 font-mono text-[9px] text-faint">
                    {formatBytes(selectedCategory.totalSize)}
                  </span>
                </div>
              </div>

              <div className="mt-3 rounded-field border border-line p-3">
                <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.16em] text-faint">
                  Buat folder / subfolder
                </p>
                <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  <Input
                    placeholder="Nama folder"
                    value={folderForm.name}
                    onChange={(event) => setFolderForm((current) => ({ ...current, name: event.target.value }))}
                  />
                  <Select
                    value={folderForm.parentId}
                    onChange={(event) => setFolderForm((current) => ({ ...current, parentId: event.target.value }))}
                  >
                    <option value="">Root kategori</option>
                    {categoryFolders.map((folder) => (
                      <option key={folder.id} value={folder.id}>
                        {folder.path}
                      </option>
                    ))}
                  </Select>
                  <Button icon={FolderPlus} onClick={submitFolder} loading={creatingFolder}>
                    Tambah
                  </Button>
                </div>
                {folderError ? <p className="mt-1 text-[11px] text-danger">{folderError}</p> : null}
              </div>

              <div className="mt-3">
                <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.16em] text-faint">
                  Folder ({categoryFolders.length})
                </p>
                {categoryFolders.length === 0 ? (
                  <EmptyState
                    compact
                    icon={FolderPlus}
                    title="Belum ada folder"
                    description="Buat folder pertama di kategori ini untuk mulai menyusun arsip."
                  />
                ) : (
                  <ul className="divide-y divide-line/70 rounded-field border border-line">
                    {categoryFolders.map((folder) => (
                      <li
                        key={folder.id}
                        className="flex items-center gap-2 px-3 py-2"
                        style={{ paddingLeft: 12 + Math.max(0, folder.depth - 1) * 16 }}
                      >
                        <span className="font-tree text-[11px] text-tree">└──</span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-mono text-[11.5px] text-ink-soft">{folder.name}</p>
                          <p className="truncate font-mono text-[9px] text-faint">{folder.path}</p>
                        </div>
                        <button
                          type="button"
                          title="Ganti nama folder"
                          onClick={() => openRename({ type: 'folder', id: folder.id, name: folder.name })}
                          className="rounded p-1.5 text-faint transition-colors hover:bg-surface-muted hover:text-ink"
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          type="button"
                          title="Hapus folder"
                          onClick={() => setDeleteTarget({ ...folder, type: 'folder' })}
                          className="rounded p-1.5 text-faint transition-colors hover:bg-danger-soft hover:text-danger"
                        >
                          <Trash2 size={12} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : (
            <EmptyState
              icon={FolderPlus}
              title="Pilih kategori"
              description="Pilih kategori di kiri untuk mengelola folder dan subfoldernya."
              className="self-start"
            />
          )}
        </div>
      </section>

      <Modal
        open={Boolean(renameTarget)}
        onClose={renameSaving ? undefined : () => setRenameTarget(null)}
        title={`Ganti nama ${renameTarget?.type === 'category' ? 'kategori' : 'folder'}`}
        description="Nama folder fisik di penyimpanan ikut diperbarui."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRenameTarget(null)} disabled={renameSaving}>
              Batal
            </Button>
            <Button onClick={submitRename} loading={renameSaving}>
              Simpan nama
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            label="Nama baru"
            value={renameValue}
            onChange={(event) => setRenameValue(event.target.value)}
            autoFocus
            error={renameError}
          />
          <p className="rounded-field border border-line bg-surface-muted/60 px-3 py-2 font-mono text-[11px] text-muted">
            {renameTarget?.name}
          </p>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={submitDelete}
        loading={deleting}
        title={deleteTarget?.type === 'category' ? 'Hapus kategori?' : 'Hapus folder?'}
        description="Seluruh isi akan dihapus permanen dari penyimpanan dan database."
        confirmLabel="Hapus permanen"
      >
        {deleteTarget ? (
          <div className="space-y-1.5">
            <p className="font-medium text-ink">{deleteTarget.name}</p>
            <p className="break-all font-mono text-[11px] text-muted">
              {deleteTarget.type === 'category' ? deleteTarget.path || `/${deleteTarget.name}` : deleteTarget.path}
            </p>
            {deleteTarget.type === 'category' ? (
              <p className="text-xs text-muted">
                {formatNumber(deleteTarget.fileCount)} file dan {formatNumber(deleteTarget.folderCount)} folder ikut
                terhapus.
              </p>
            ) : (
              <p className="text-xs text-muted">Folder beserta seluruh file di dalamnya ikut terhapus.</p>
            )}
            <p className="pt-1 text-xs font-medium text-danger">Tindakan ini tidak dapat dibatalkan.</p>
          </div>
        ) : null}
      </ConfirmDialog>
    </>
  );
}
