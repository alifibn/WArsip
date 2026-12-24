import { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  FolderPlus,
  Loader2,
  Plus,
  Trash2,
  UploadCloud,
  X,
  XCircle,
} from 'lucide-react';
import { DirectoryPicker } from '../components/files/DirectoryPicker';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { FileTypeBadge } from '../components/ui/FileIcon';
import { Input, Select } from '../components/ui/Field';
import { PageHeader } from '../components/ui/PageHeader';
import { useToast } from '../context/ToastContext';
import { api, apiError } from '../lib/api';
import { formatBytes } from '../lib/format';
import { useApiQuery } from '../lib/useApi';
import { useDirectory } from '../lib/useDirectory';
import { cn } from '../lib/cn';

let queueCounter = 0;

export default function UploadPage() {
  const toast = useToast();
  const directory = useDirectory();
  const settingsQuery = useApiQuery('/settings');
  const maxFileSizeMb = settingsQuery.data?.bot?.maxFileSizeMb ?? 50;

  const [queue, setQueue] = useState([]);
  const [companyId, setCompanyId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [folderId, setFolderId] = useState('');
  const [customName, setCustomName] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderParentId, setNewFolderParentId] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const inputRef = useRef(null);

  const foldersInCategory = useMemo(
    () => directory.folders.filter((folder) => String(folder.categoryId) === String(categoryId)),
    [directory.folders, categoryId],
  );
  const selectedCompany = directory.companies.find((company) => String(company.id) === String(companyId));
  const selectedCategory = directory.categories.find((category) => String(category.id) === String(categoryId));
  const selectedFolder = foldersInCategory.find((folder) => String(folder.id) === String(folderId));
  const targetPath = selectedFolder?.path
    ? selectedFolder.path
    : selectedCategory
      ? `/${selectedCompany?.name || 'Perusahaan'}/${selectedCategory.name}`
      : 'Belum memilih perusahaan & kategori';
  const pendingCount = queue.filter((item) => item.status !== 'done').length;

  const updateQueueItem = (id, patch) =>
    setQueue((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));

  const addFiles = (fileList) => {
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return;
    const maxBytes = maxFileSizeMb * 1024 * 1024;
    const accepted = [];
    for (const file of incoming) {
      if (file.size > maxBytes) {
        toast.error('File terlalu besar', `${file.name} melebihi batas ${maxFileSizeMb} MB.`);
        continue;
      }
      accepted.push({
        id: ++queueCounter,
        file,
        name: file.name,
        size: file.size,
        progress: 0,
        status: 'ready',
        error: null,
        result: null,
      });
    }
    if (accepted.length) setQueue((current) => [...current, ...accepted]);
  };

  const removeItem = (id) => setQueue((current) => current.filter((item) => item.id !== id));
  const clearCompleted = () => setQueue((current) => current.filter((item) => item.status !== 'done'));
  const doneCount = queue.filter((item) => item.status === 'done').length;
  const overallProgress = queue.length
    ? Math.round(queue.reduce((sum, item) => sum + (item.status === 'done' ? 100 : item.progress), 0) / queue.length)
    : 0;

  const handleDrop = (event) => {
    event.preventDefault();
    setDragActive(false);
    addFiles(event.dataTransfer.files);
  };

  const createFolder = async () => {
    if (!companyId || !categoryId) {
      toast.error('Pilih perusahaan & kategori dulu', 'Folder baru membutuhkan kategori induk.');
      return;
    }
    const name = newFolderName.trim();
    if (!name) return;
    setCreatingFolder(true);
    try {
      const { data } = await api.post('/folders', {
        categoryId: Number(categoryId),
        parentId: newFolderParentId ? Number(newFolderParentId) : null,
        name,
      });
      await directory.refreshAll();
      setFolderId(String(data.folder.id));
      setNewFolderName('');
      setNewFolderParentId('');
      setShowNewFolder(false);
      toast.success('Folder dibuat', data.folder.path);
    } catch (error) {
      toast.error('Gagal membuat folder', apiError(error));
    } finally {
      setCreatingFolder(false);
    }
  };

  const startUpload = async () => {
    if (!companyId || !categoryId || !queue.length) return;
    setUploading(true);
    let success = 0;
    let failed = 0;

    for (const item of queue.filter((entry) => entry.status !== 'done')) {
      updateQueueItem(item.id, { status: 'uploading', progress: 0, error: null });
      try {
        const form = new FormData();
        form.append('file', item.file, item.file.name);
        form.append('companyId', companyId);
        form.append('categoryId', categoryId);
        if (folderId) form.append('folderId', folderId);
        if (queue.length === 1 && customName.trim()) form.append('name', customName.trim());

        const { data } = await api.post('/files/upload', form, {
          onUploadProgress: (event) => {
            const percent = event.total
              ? Math.round((event.loaded / event.total) * 100)
              : Math.min(95, item.progress + 5);
            updateQueueItem(item.id, { progress: percent });
          },
        });
        updateQueueItem(item.id, { status: 'done', progress: 100, result: data.file });
        success += 1;
      } catch (error) {
        updateQueueItem(item.id, { status: 'error', error: apiError(error), progress: 0 });
        failed += 1;
      }
    }

    setUploading(false);
    if (success) {
      toast.success(`${success} file diarsipkan`, 'File tersimpan ke folder tujuan dan muncul di dashboard.');
      setCustomName('');
      directory.refreshAll();
    }
    if (failed) toast.error(`${failed} file gagal diunggah`, 'Periksa pesan error pada daftar file.');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Sistem"
        title="Unggah file"
        description={`Tarik file ke area unggah, pilih perusahaan → kategori → subfolder tujuan, lalu arsipkan. Batas ukuran saat ini ${maxFileSizeMb} MB per file.`}
        actions={
          doneCount > 0 ? (
            <Button variant="secondary" size="sm" icon={Trash2} onClick={clearCompleted}>
              Bersihkan selesai ({doneCount})
            </Button>
          ) : null
        }
      />
      <div className="grid gap-4 lg:grid-cols-[1.55fr_1fr]">
        <div className="space-y-4">
          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={cn(
              'relative flex flex-col items-center justify-center rounded-card border-2 border-dashed px-6 py-12 text-center transition-colors',
              dragActive ? 'border-accent bg-accent-soft/50' : 'border-line bg-surface',
            )}
          >
            <input
              ref={inputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(event) => {
                addFiles(event.target.files);
                event.target.value = '';
              }}
            />
            <span
              className={cn(
                'flex h-14 w-14 items-center justify-center rounded-2xl border transition-colors',
                dragActive ? 'border-accent/30 bg-accent text-accent-ink' : 'border-line bg-surface-muted text-accent',
              )}
            >
              <CloudUpload size={24} strokeWidth={1.6} />
            </span>
            <p className="mt-4 text-sm font-semibold text-ink">Tarik &amp; lepas file di sini</p>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted">
              Mendukung PDF, Word, Excel, PowerPoint, gambar, video, audio, ZIP, dan format lain hingga{' '}
              {maxFileSizeMb} MB per file.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <Button onClick={() => inputRef.current?.click()} icon={Plus}>
                Pilih file
              </Button>
              {queue.length > 0 ? (
                <Button variant="secondary" onClick={() => setQueue([])} disabled={uploading}>
                  Kosongkan antrean
                </Button>
              ) : null}
            </div>
            <p className="mt-4 font-mono text-[9px] uppercase tracking-[0.16em] text-faint">
              drag &amp; drop · multiple files
            </p>
          </div>
          {/* QUEUE */}
          <section className="rounded-card border border-line bg-surface shadow-soft">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-faint">Antrean</p>
                <h2 className="mt-0.5 text-sm font-semibold text-ink">
                  {queue.length ? `${queue.length} file dipilih` : 'Belum ada file'}
                </h2>
              </div>
              {queue.length ? (
                <div className="flex items-center gap-3 font-mono text-[10px] text-faint">
                  <span>{formatBytes(queue.reduce((sum, item) => sum + item.size, 0))}</span>
                  <span>·</span>
                  <span className="text-success">{doneCount} selesai</span>
                </div>
              ) : null}
            </div>

            {queue.length === 0 ? (
              <EmptyState
                compact
                icon={CloudUpload}
                title="Antrean masih kosong"
                description="Pilih file dari perangkat atau tarik ke area unggah di atas."
                className="rounded-none border-0 py-10"
              />
            ) : (
              <ul className="divide-y divide-line/70">
                {queue.map((item) => {
                  const extension = String(item.name).includes('.') ? item.name.split('.').pop() : '';
                  return (
                    <li key={item.id} className="flex items-start gap-3 px-4 py-3">
                      <FileTypeBadge extension={extension} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-3">
                          <p className="truncate text-xs font-medium text-ink">{item.name}</p>
                          <span className="shrink-0 font-mono text-[10px] text-faint">{formatBytes(item.size)}</span>
                        </div>
                        {item.status === 'uploading' ? (
                          <div className="mt-1.5">
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                              <div
                                className="h-full rounded-full bg-accent-gradient transition-[width] duration-200"
                                style={{ width: `${item.progress}%` }}
                              />
                            </div>
                            <p className="mt-1 font-mono text-[9px] text-faint">Mengunggah… {item.progress}%</p>
                          </div>
                        ) : item.status === 'done' ? (
                          <p className="mt-0.5 truncate font-mono text-[9px] text-success">
                            Tersimpan · /{item.result?.relativePath}
                          </p>
                        ) : item.status === 'error' ? (
                          <p className="mt-0.5 text-[10px] leading-snug text-danger">{item.error}</p>
                        ) : (
                          <p className="mt-0.5 text-[10px] text-faint">Siap diarsipkan</p>
                        )}
                      </div>
                      {item.status === 'done' ? (
                        <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-success" />
                      ) : item.status === 'error' ? (
                        <span className="mt-0.5 flex shrink-0 items-center gap-1">
                          <XCircle size={16} className="text-danger" />
                          <button
                            type="button"
                            onClick={() => removeItem(item.id)}
                            className="rounded-md p-1 text-faint hover:text-ink"
                            aria-label="Hapus dari antrean"
                          >
                            <X size={13} />
                          </button>
                        </span>
                      ) : item.status === 'uploading' ? (
                        <Loader2 size={16} className="mt-0.5 shrink-0 animate-spin text-accent" />
                      ) : (
                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          className="mt-0.5 shrink-0 rounded-md p-1 text-faint transition-colors hover:bg-surface-muted hover:text-danger"
                          aria-label="Hapus dari antrean"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {queue.some((item) => item.progress > 0 || item.status === 'done') ? (
              <div className="border-t border-line px-4 py-3">
                <div className="flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.14em] text-faint">
                  <span>Progres total</span>
                  <span>{overallProgress}%</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                  <div
                    className="h-full rounded-full bg-accent-gradient transition-[width] duration-300"
                    style={{ width: `${overallProgress}%` }}
                  />
                </div>
              </div>
            ) : null}
          </section>
        </div>
        {/* RIGHT PANEL */}
        <aside className="space-y-4">
          <section className="rounded-card border border-line bg-surface p-5 shadow-soft">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-faint">Tujuan</p>
                <h2 className="mt-0.5 text-sm font-semibold text-ink">Folder penyimpanan</h2>
              </div>
              <span className="flex h-8 w-8 items-center justify-center rounded-[10px] border border-line bg-surface-muted text-accent">
                <FolderPlus size={15} />
              </span>
            </div>

            {directory.error ? <p className="mt-3 text-xs text-danger">{directory.error}</p> : null}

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
                setNewFolderParentId('');
              }}
              onCategoryChange={(value) => {
                setCategoryId(value);
                setFolderId('');
                setNewFolderParentId('');
              }}
              onFolderChange={setFolderId}
              disabled={uploading || directory.loading}
              className="mt-4"
            />

            <button
              type="button"
              onClick={() => setShowNewFolder((value) => !value)}
              disabled={!companyId || !categoryId}
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-accent transition-opacity hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <FolderPlus size={14} />
              {showNewFolder ? 'Tutup form folder baru' : 'Buat folder baru'}
            </button>

            {showNewFolder ? (
              <div className="mt-3 space-y-3 rounded-field border border-line bg-surface-muted/60 p-3">
                <Input
                  label="Nama folder baru"
                  value={newFolderName}
                  onChange={(event) => setNewFolderName(event.target.value)}
                  placeholder="mis. Laporan Bulanan"
                  autoFocus
                />
                <Select
                  label="Induk folder"
                  value={newFolderParentId}
                  onChange={(event) => setNewFolderParentId(event.target.value)}
                >
                  <option value="">Root kategori</option>
                  {foldersInCategory.map((folder) => (
                    <option key={folder.id} value={folder.id}>
                      {`${'\u00A0\u00A0\u00A0'.repeat(Math.max(0, (Number(folder.depth) || 1) - 1))}${folder.path}`}
                    </option>
                  ))}
                </Select>
                <div className="flex justify-end gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setShowNewFolder(false);
                      setNewFolderName('');
                    }}
                  >
                    Batal
                  </Button>
                  <Button size="sm" icon={Plus} onClick={createFolder} loading={creatingFolder}>
                    Buat folder
                  </Button>
                </div>
              </div>
            ) : null}

            <div className="mt-4 border-t border-line pt-4">
              <Input
                label="Nama file kustom"
                hint="Opsional"
                value={customName}
                onChange={(event) => setCustomName(event.target.value)}
                placeholder="Kosongkan untuk memakai nama asli"
                disabled={queue.length > 1}
              />
              {queue.length > 1 ? (
                <p className="mt-1 text-[10px] text-faint">Nama kustom hanya berlaku saat satu file di antrean.</p>
              ) : null}
            </div>

            <div className="mt-4 rounded-field border border-line bg-surface-muted/60 px-3 py-2.5">
              <p className="text-[9px] uppercase tracking-[0.16em] text-faint">Path tujuan</p>
              <p className="mt-1 break-all font-mono text-[11px] text-ink-soft">{targetPath}</p>
            </div>

            <Button
              className="mt-4 w-full"
              icon={UploadCloud}
              onClick={startUpload}
              loading={uploading}
              disabled={uploading || pendingCount === 0 || !companyId || !categoryId}
            >
              {uploading ? `Mengunggah ${overallProgress}%` : `Arsipkan ${pendingCount} file`}
            </Button>
            <p className="mt-2 text-center text-[10px] text-faint">
              File diproses metadata &amp; thumbnail secara otomatis setelah tersimpan.
            </p>
          </section>

          <section className="rounded-card border border-line bg-surface p-4 shadow-soft">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-faint">Catatan</p>
            <ul className="mt-2 space-y-2 text-[11px] leading-relaxed text-muted">
              <li>Nama file duplikat otomatis diberi akhiran (2), (3), dan seterusnya.</li>
              <li>Folder baru langsung tersedia tanpa meninggalkan halaman unggah.</li>
              <li>Untuk mengarsipkan dari ponsel, gunakan bot WhatsApp di halaman WhatsApp.</li>
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
