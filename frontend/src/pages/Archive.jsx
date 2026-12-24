import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronsDown,
  ChevronsUp,
  Download,
  Eye,
  FolderInput,
  FolderPlus,
  FolderTree,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { TreeView } from '../components/archive/TreeView';
import { DirectoryPicker } from '../components/files/DirectoryPicker';
import { useFileDialogs } from '../components/files/useFileDialogs';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Input, Textarea } from '../components/ui/Field';
import { FileTypeBadge } from '../components/ui/FileIcon';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { Skeleton } from '../components/ui/Skeleton';
import { useLiveRefresh } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { API_BASE, api, apiError } from '../lib/api';
import { formatBytes, formatDate, formatNumber } from '../lib/format';
import { useApiQuery } from '../lib/useApi';
import { useDirectory } from '../lib/useDirectory';

const TYPE_LABEL = { category: 'Kategori', folder: 'Folder', file: 'File' };

function countFolders(node) {
  if (!node?.children) return 0;
  return node.children.reduce((sum, child) => sum + 1 + countFolders(child), 0);
}

function collectFolderIds(node) {
  const ids = new Set();
  if (!node) return ids;
  ids.add(node.id);
  for (const child of node.children || []) {
    ids.add(child.id);
    collectFolderIds(child).forEach((id) => ids.add(id));
  }
  return ids;
}

export default function ArchivePage() {
  const toast = useToast();
  const directory = useDirectory();
  const treeQuery = useApiQuery('/tree');
  useLiveRefresh(['archive:updated'], treeQuery.refresh);

  const tree = treeQuery.data;
  const categories = tree?.categories ?? [];
  const totals = tree?.totals;

  const fileDialogs = useFileDialogs({ onChanged: () => treeQuery.refresh({ silent: true }) });

  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState(new Set());
  const [selectedKey, setSelectedKey] = useState(null);
  const [fileDetail, setFileDetail] = useState(null);
  const initializedRef = useRef(false);

  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false);
  const [categoryForm, setCategoryForm] = useState({ name: '', description: '' });
  const [categorySaving, setCategorySaving] = useState(false);
  const [categoryError, setCategoryError] = useState('');

  const [folderTarget, setFolderTarget] = useState(null);
  const [folderName, setFolderName] = useState('');
  const [folderSaving, setFolderSaving] = useState(false);
  const [folderError, setFolderError] = useState('');

  const [renameTarget, setRenameTarget] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameSaving, setRenameSaving] = useState(false);
  const [renameError, setRenameError] = useState('');

  const [moveTarget, setMoveTarget] = useState(null);
  const [moveCategoryId, setMoveCategoryId] = useState('');
  const [moveParentId, setMoveParentId] = useState('');
  const [moveSaving, setMoveSaving] = useState(false);
  const [moveError, setMoveError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const nodeMap = useMemo(() => {
    const map = new Map();
    const walk = (nodes) => {
      for (const node of nodes) {
        map.set(node.key, node);
        if (node.children?.length) walk(node.children);
        for (const file of node.files || []) map.set(file.key, file);
      }
    };
    for (const category of categories) {
      map.set(category.key, category);
      walk(category.children || []);
      for (const file of category.files || []) map.set(file.key, file);
    }
    return map;
  }, [categories]);

  useEffect(() => {
    if (initializedRef.current || !categories.length) return;
    initializedRef.current = true;
    setExpanded(new Set(categories.map((category) => category.key)));
  }, [categories]);

  const selectedNode = selectedKey ? nodeMap.get(selectedKey) : null;

  useEffect(() => {
    setFileDetail(null);
    if (!selectedNode || selectedNode.type !== 'file') return undefined;
    let alive = true;
    api
      .get(`/files/${selectedNode.id}`)
      .then((response) => {
        if (alive) setFileDetail(response.data.file);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [selectedNode?.key]);

  const folderKeys = useMemo(
    () => [...nodeMap.values()].filter((node) => node.type !== 'file').map((node) => node.key),
    [nodeMap],
  );

  const filterNode = (node, query) => {
    const match = String(node.name).toLowerCase().includes(query);
    if (node.type === 'file') return match ? node : null;
    if (match) return node;
    const children = (node.children || []).map((child) => filterNode(child, query)).filter(Boolean);
    const files = (node.files || []).map((file) => filterNode(file, query)).filter(Boolean);
    if (!children.length && !files.length) return null;
    return { ...node, children, files };
  };

  const filteredCategories = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return categories;
    return categories.map((category) => filterNode(category, query)).filter(Boolean);
  }, [categories, search]);

  const refreshAll = () => {
    treeQuery.refresh({ silent: true });
    directory.refreshAll();
  };

  const toggleNode = (node) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(node.key)) next.delete(node.key);
      else next.add(node.key);
      return next;
    });
  };

  const openCreateFolder = (node) => {
    setFolderTarget({
      categoryId: node.type === 'category' ? node.id : node.categoryId,
      parentId: node.type === 'folder' ? node.id : null,
      parentPath: node.path,
    });
    setFolderName('');
    setFolderError('');
  };

  const openRename = (node) => {
    setRenameTarget(node);
    setRenameValue(node.name);
    setRenameError('');
  };

  const openMove = (node) => {
    setMoveTarget(node);
    setMoveCategoryId(String(node.categoryId));
    setMoveParentId(node.parentId ? String(node.parentId) : '');
    setMoveError('');
  };

  const handleNodeAction = async (node, action) => {
    if (action === 'newFolder' && node.type !== 'file') {
      openCreateFolder(node);
      return;
    }
    if (action === 'rename' && node.type !== 'file') {
      openRename(node);
      return;
    }
    if (action === 'move' && node.type === 'folder') {
      openMove(node);
      return;
    }
    if (action === 'delete' && node.type !== 'file') {
      setDeleteTarget(node);
      return;
    }
    if (node.type === 'file' && ['preview', 'rename', 'move', 'delete'].includes(action)) {
      try {
        const { data } = await api.get(`/files/${node.id}`);
        if (action === 'preview') fileDialogs.openPreview(data.file);
        if (action === 'rename') fileDialogs.openRename(data.file);
        if (action === 'move') fileDialogs.openMove(data.file);
        if (action === 'delete') fileDialogs.openDelete(data.file);
      } catch (error) {
        toast.error('Gagal memuat detail file', apiError(error));
      }
    }
  };

  const submitCategory = async () => {
    if (!categoryForm.name.trim()) {
      setCategoryError('Nama kategori wajib diisi.');
      return;
    }
    setCategorySaving(true);
    setCategoryError('');
    try {
      const { data } = await api.post('/categories', {
        name: categoryForm.name.trim(),
        description: categoryForm.description.trim() || null,
      });
      refreshAll();
      setExpanded((current) => new Set(current).add(`category:${data.category.id}`));
      setSelectedKey(`category:${data.category.id}`);
      setCategoryDialogOpen(false);
      toast.success('Kategori dibuat', data.category.name);
    } catch (error) {
      setCategoryError(apiError(error));
    } finally {
      setCategorySaving(false);
    }
  };

  const submitFolder = async () => {
    if (!folderTarget || !folderName.trim()) {
      setFolderError('Nama folder wajib diisi.');
      return;
    }
    setFolderSaving(true);
    setFolderError('');
    try {
      const { data } = await api.post('/folders', {
        categoryId: folderTarget.categoryId,
        parentId: folderTarget.parentId,
        name: folderName.trim(),
      });
      refreshAll();
      setExpanded((current) => {
        const next = new Set(current);
        if (folderTarget.parentId) next.add(`folder:${folderTarget.parentId}`);
        else next.add(`category:${folderTarget.categoryId}`);
        return next;
      });
      setSelectedKey(`folder:${data.folder.id}`);
      setFolderTarget(null);
      toast.success('Folder dibuat', data.folder.path);
    } catch (error) {
      setFolderError(apiError(error));
    } finally {
      setFolderSaving(false);
    }
  };

  const submitRename = async () => {
    if (!renameTarget || !renameValue.trim()) {
      setRenameError('Nama wajib diisi.');
      return;
    }
    setRenameSaving(true);
    setRenameError('');
    try {
      const endpoint = renameTarget.type === 'category' ? `/categories/${renameTarget.id}` : `/folders/${renameTarget.id}`;
      await api.patch(endpoint, { name: renameValue.trim() });
      refreshAll();
      toast.success('Nama diperbarui', renameValue.trim());
      setRenameTarget(null);
    } catch (error) {
      setRenameError(apiError(error));
    } finally {
      setRenameSaving(false);
    }
  };

  const submitMove = async () => {
    if (!moveTarget) return;
    setMoveSaving(true);
    setMoveError('');
    try {
      await api.patch(`/folders/${moveTarget.id}`, {
        targetCategoryId: Number(moveCategoryId),
        targetParentId: moveParentId ? Number(moveParentId) : null,
      });
      refreshAll();
      toast.success('Folder dipindahkan');
      setMoveTarget(null);
    } catch (error) {
      setMoveError(apiError(error));
    } finally {
      setMoveSaving(false);
    }
  };

  const submitDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const endpoint = deleteTarget.type === 'category' ? `/categories/${deleteTarget.id}` : `/folders/${deleteTarget.id}`;
      const { data } = await api.delete(endpoint);
      toast.success(
        deleteTarget.type === 'category' ? 'Kategori dihapus' : 'Folder dihapus',
        `${data.deletedFiles ?? 0} file ikut terhapus.`,
      );
      setSelectedKey(null);
      setDeleteTarget(null);
      refreshAll();
    } catch (error) {
      toast.error('Gagal menghapus', apiError(error));
    } finally {
      setDeleting(false);
    }
  };

  const moveExcludedIds = useMemo(() => (moveTarget ? collectFolderIds(moveTarget) : new Set()), [moveTarget]);
  const moveFolderOptions = directory.folders.filter((folder) => !moveExcludedIds.has(folder.id));

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Workspace"
        title="Arsip folder"
        description="Struktur kategori → folder → subfolder → file dengan garis penghubung presisi ala perintah tree. Klik node untuk detail dan aksi cepat."
        actions={
          <>
            <Button variant="secondary" size="sm" icon={FolderPlus} onClick={() => setCategoryDialogOpen(true)}>
              Kategori baru
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={RefreshCw}
              onClick={() => treeQuery.refresh({ silent: true })}
              loading={treeQuery.loading && Boolean(tree)}
            >
              Segarkan
            </Button>
            <Button to="/unggah" icon={UploadCloud}>
              Unggah file
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: 'Kategori', value: formatNumber(totals?.categories ?? 0) },
          { label: 'Folder', value: formatNumber(totals?.folders ?? 0) },
          { label: 'File', value: formatNumber(totals?.files ?? 0) },
          { label: 'Total ukuran', value: formatBytes(totals?.sizeBytes ?? 0) },
        ].map((item) => (
          <div key={item.label} className="rounded-field border border-line bg-surface px-3 py-2.5 shadow-soft">
            <p className="text-[10px] uppercase tracking-[0.14em] text-faint">{item.label}</p>
            <p className="mt-0.5 font-mono text-sm font-medium text-ink">{item.value}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section className="overflow-hidden rounded-card border border-line bg-surface shadow-soft">
          <div className="flex flex-col gap-3 border-b border-line px-4 py-3.5 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Cari folder atau file…"
                aria-label="Cari di arsip"
                className="h-9 w-full rounded-field border border-line bg-surface pl-9 pr-8 font-mono text-xs text-ink placeholder:text-faint focus:border-accent focus:outline-none"
              />
              {search ? (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-faint transition-colors hover:text-ink"
                  aria-label="Hapus pencarian"
                >
                  <X size={13} />
                </button>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button variant="secondary" size="sm" icon={ChevronsDown} onClick={() => setExpanded(new Set(folderKeys))}>
                Perluas
              </Button>
              <Button variant="secondary" size="sm" icon={ChevronsUp} onClick={() => setExpanded(new Set())}>
                Ciutkan
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={RefreshCw}
                onClick={() => treeQuery.refresh({ silent: true })}
                loading={treeQuery.loading && Boolean(tree)}
              >
                Segarkan
              </Button>
            </div>
          </div>

          <div className="max-h-[70vh] overflow-auto px-3 py-3">
            {treeQuery.error ? (
              <div className="rounded-field border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger">
                {treeQuery.error}
              </div>
            ) : treeQuery.loading && !tree ? (
              <div className="space-y-2 p-1">
                {Array.from({ length: 12 }).map((_, index) => (
                  <div key={index} style={{ marginLeft: (index % 4) * 18 }}>
                    <Skeleton className="h-5 w-[55%]" />
                  </div>
                ))}
              </div>
            ) : filteredCategories.length === 0 ? (
              <EmptyState
                icon={FolderTree}
                title={search ? 'Tidak ada hasil yang cocok' : 'Arsip masih kosong'}
                description={
                  search
                    ? 'Coba kata kunci lain, atau hapus pencarian untuk melihat seluruh struktur.'
                    : 'Buat kategori pertama, lalu folder, lalu unggah file — atau kirim file lewat bot WhatsApp.'
                }
                action={
                  search ? (
                    <Button variant="secondary" size="sm" onClick={() => setSearch('')} icon={X}>
                      Hapus pencarian
                    </Button>
                  ) : (
                    <Button size="sm" icon={FolderPlus} onClick={() => setCategoryDialogOpen(true)}>
                      Buat kategori
                    </Button>
                  )
                }
              />
            ) : (
              <TreeView
                categories={filteredCategories}
                expanded={expanded}
                onToggle={toggleNode}
                selectedKey={selectedKey}
                onSelect={(node) => setSelectedKey(node.key)}
                onAction={handleNodeAction}
                searchActive={Boolean(search.trim())}
              />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5">
            <span className="font-mono text-[9px] text-faint">├── folder&nbsp;&nbsp;└── file&nbsp;&nbsp;│ cabang</span>
            <span className="font-mono text-[9px] text-faint">
              {search ? `${filteredCategories.length} kategori cocok · ` : ''}
              {formatNumber(totals?.files ?? 0)} file · {formatBytes(totals?.sizeBytes ?? 0)}
            </span>
          </div>
        </section>

        <aside className="space-y-4 xl:sticky xl:top-20 xl:self-start">
          {selectedNode ? (
            <section className="rounded-card border border-line bg-surface shadow-soft">
              <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
                <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-faint">
                  {TYPE_LABEL[selectedNode.type]}
                </p>
                <button
                  type="button"
                  onClick={() => setSelectedKey(null)}
                  className="rounded-md p-1 text-faint transition-colors hover:bg-surface-muted hover:text-ink"
                >
                  <X size={13} />
                </button>
              </div>
              <div className="p-4">
                <div className="flex items-start gap-3">
                  {selectedNode.type === 'file' ? (
                    <FileTypeBadge extension={selectedNode.extension} kind={selectedNode.kind} />
                  ) : (
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-line bg-accent-soft text-accent">
                      <FolderTree size={16} />
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="break-words text-sm font-semibold text-ink">{selectedNode.name}</p>
                    <p className="mt-0.5 break-all font-mono text-[10px] leading-relaxed text-faint">
                      {selectedNode.path || `/${selectedNode.name}`}
                    </p>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2 text-[10px]">
                  {selectedNode.type === 'file' ? (
                    <>
                      <div className="rounded-field border border-line bg-surface-muted/40 px-2.5 py-2">
                        <p className="text-faint">Ukuran</p>
                        <p className="mt-0.5 font-mono text-ink">
                          {formatBytes(fileDetail?.sizeBytes ?? selectedNode.sizeBytes)}
                        </p>
                      </div>
                      <div className="rounded-field border border-line bg-surface-muted/40 px-2.5 py-2">
                        <p className="text-faint">Format</p>
                        <p className="mt-0.5 font-mono text-ink">
                          {selectedNode.extension ? `.${selectedNode.extension}` : 'file'}
                        </p>
                      </div>
                      {fileDetail?.pageCount ? (
                        <div className="rounded-field border border-line bg-surface-muted/40 px-2.5 py-2">
                          <p className="text-faint">Halaman</p>
                          <p className="mt-0.5 font-mono text-ink">{fileDetail.pageCount}</p>
                        </div>
                      ) : null}
                      {fileDetail?.width && fileDetail?.height ? (
                        <div className="rounded-field border border-line bg-surface-muted/40 px-2.5 py-2">
                          <p className="text-faint">Dimensi</p>
                          <p className="mt-0.5 font-mono text-ink">
                            {fileDetail.width}×{fileDetail.height}
                          </p>
                        </div>
                      ) : null}
                      <div className="rounded-field border border-line bg-surface-muted/40 px-2.5 py-2">
                        <p className="text-faint">Diarsipkan</p>
                        <p className="mt-0.5 font-mono text-ink">
                          {formatDate(fileDetail?.createdAt ?? selectedNode.createdAt)}
                        </p>
                      </div>
                      {fileDetail?.source ? (
                        <div className="rounded-field border border-line bg-surface-muted/40 px-2.5 py-2">
                          <p className="text-faint">Sumber</p>
                          <p className="mt-0.5 font-mono text-ink">
                            {fileDetail.source === 'whatsapp' ? 'WhatsApp' : 'Dashboard'}
                          </p>
                        </div>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <div className="rounded-field border border-line bg-surface-muted/40 px-2.5 py-2">
                        <p className="text-faint">File</p>
                        <p className="mt-0.5 font-mono text-ink">{formatNumber(selectedNode.fileCount)}</p>
                      </div>
                      <div className="rounded-field border border-line bg-surface-muted/40 px-2.5 py-2">
                        <p className="text-faint">Ukuran</p>
                        <p className="mt-0.5 font-mono text-ink">{formatBytes(selectedNode.totalSize)}</p>
                      </div>
                      <div className="rounded-field border border-line bg-surface-muted/40 px-2.5 py-2">
                        <p className="text-faint">Subfolder</p>
                        <p className="mt-0.5 font-mono text-ink">
                          {selectedNode.type === 'category'
                            ? countFolders(selectedNode)
                            : selectedNode.children?.length ?? 0}
                        </p>
                      </div>
                      <div className="rounded-field border border-line bg-surface-muted/40 px-2.5 py-2">
                        <p className="text-faint">Dibuat</p>
                        <p className="mt-0.5 font-mono text-ink">{formatDate(selectedNode.createdAt)}</p>
                      </div>
                    </>
                  )}
                </div>
                {selectedNode.type === 'category' && selectedNode.description ? (
                  <p className="mt-3 rounded-field border border-line bg-surface-muted/40 px-3 py-2 text-[11px] leading-relaxed text-muted">
                    {selectedNode.description}
                  </p>
                ) : null}

                {selectedNode.type === 'file' && fileDetail?.excerpt ? (
                  <p className="mt-3 line-clamp-4 rounded-field border border-line bg-surface-muted/40 px-3 py-2 text-[11px] leading-relaxed text-muted">
                    {fileDetail.excerpt}
                  </p>
                ) : null}

                <div className="mt-4 flex flex-col gap-2">
                  {selectedNode.type === 'file' ? (
                    <>
                      <Button
                        size="sm"
                        icon={Eye}
                        onClick={() =>
                          fileDetail ? fileDialogs.openPreview(fileDetail) : handleNodeAction(selectedNode, 'preview')
                        }
                      >
                        Preview file
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={Download}
                        href={fileDetail?.downloadUrl || `${API_BASE}/files/${selectedNode.id}/download`}
                      >
                        Unduh file
                      </Button>
                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={Pencil}
                          onClick={() =>
                            fileDetail ? fileDialogs.openRename(fileDetail) : handleNodeAction(selectedNode, 'rename')
                          }
                        >
                          Rename
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={FolderInput}
                          onClick={() =>
                            fileDetail ? fileDialogs.openMove(fileDetail) : handleNodeAction(selectedNode, 'move')
                          }
                        >
                          Pindah
                        </Button>
                      </div>
                      <Button
                        variant="danger-ghost"
                        size="sm"
                        icon={Trash2}
                        onClick={() =>
                          fileDetail ? fileDialogs.openDelete(fileDetail) : handleNodeAction(selectedNode, 'delete')
                        }
                      >
                        Hapus file
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button size="sm" icon={FolderPlus} onClick={() => openCreateFolder(selectedNode)}>
                        Folder baru
                      </Button>
                      <div className="grid grid-cols-2 gap-2">
                        <Button variant="secondary" size="sm" icon={Pencil} onClick={() => openRename(selectedNode)}>
                          Ganti nama
                        </Button>
                        {selectedNode.type === 'folder' ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={FolderInput}
                            onClick={() => openMove(selectedNode)}
                          >
                            Pindah
                          </Button>
                        ) : (
                          <Button variant="secondary" size="sm" icon={UploadCloud} to="/unggah">
                            Unggah
                          </Button>
                        )}
                      </div>
                      <Button
                        variant="danger-ghost"
                        size="sm"
                        icon={Trash2}
                        onClick={() => setDeleteTarget(selectedNode)}
                      >
                        Hapus {selectedNode.type === 'category' ? 'kategori' : 'folder'}
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </section>
          ) : (
            <section className="rounded-card border border-line bg-surface p-5 shadow-soft">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-line bg-accent-soft text-accent">
                  <FolderTree size={16} />
                </span>
                <div>
                  <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-faint">Eksplorasi</p>
                  <h2 className="text-sm font-semibold text-ink">Panduan tree</h2>
                </div>
              </div>
              <div className="mt-4 rounded-field border border-line bg-surface-muted/40 p-3">
                <pre className="overflow-x-auto font-mono text-[10.5px] leading-relaxed text-muted">{`/Keuangan
├── 2025
└── 2026
    ├── Laporan Bulanan
    └── Pajak`}</pre>
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-muted">
                Klik node untuk membuka detail di panel ini. Tombol panah membuka cabang; ikon di kanan baris
                menyediakan aksi cepat.
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <div className="rounded-field border border-line bg-surface-muted/40 px-3 py-2">
                  <p className="text-[10px] text-faint">Kategori</p>
                  <p className="font-mono text-sm text-ink">{formatNumber(totals?.categories ?? 0)}</p>
                </div>
                <div className="rounded-field border border-line bg-surface-muted/40 px-3 py-2">
                  <p className="text-[10px] text-faint">Folder</p>
                  <p className="font-mono text-sm text-ink">{formatNumber(totals?.folders ?? 0)}</p>
                </div>
              </div>
            </section>
          )}
        </aside>
      </div>

      <Modal
        open={categoryDialogOpen}
        onClose={categorySaving ? undefined : () => setCategoryDialogOpen(false)}
        title="Kategori baru"
        description="Kategori adalah cabang utama pada struktur arsip."
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCategoryDialogOpen(false)} disabled={categorySaving}>
              Batal
            </Button>
            <Button onClick={submitCategory} loading={categorySaving} icon={FolderPlus}>
              Buat kategori
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            label="Nama kategori"
            value={categoryForm.name}
            onChange={(event) => setCategoryForm((current) => ({ ...current, name: event.target.value }))}
            placeholder="mis. Keuangan"
            autoFocus
            error={categoryError}
          />
          <Textarea
            label="Deskripsi"
            hint="Opsional"
            rows={3}
            value={categoryForm.description}
            onChange={(event) => setCategoryForm((current) => ({ ...current, description: event.target.value }))}
            placeholder="Deskripsi singkat kategori ini"
          />
        </div>
      </Modal>

      <Modal
        open={Boolean(folderTarget)}
        onClose={folderSaving ? undefined : () => setFolderTarget(null)}
        title="Folder baru"
        description={folderTarget ? `Dibuat di dalam ${folderTarget.parentPath}` : undefined}
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setFolderTarget(null)} disabled={folderSaving}>
              Batal
            </Button>
            <Button onClick={submitFolder} loading={folderSaving} icon={FolderPlus}>
              Buat folder
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            label="Nama folder"
            value={folderName}
            onChange={(event) => setFolderName(event.target.value)}
            placeholder="mis. Laporan Bulanan"
            autoFocus
            error={folderError}
          />
          <p className="break-all rounded-field border border-line bg-surface-muted/60 px-3 py-2 font-mono text-[11px] text-muted">
            {folderTarget?.parentPath}/{folderName.trim() || '…'}
          </p>
        </div>
      </Modal>

      <Modal
        open={Boolean(renameTarget)}
        onClose={renameSaving ? undefined : () => setRenameTarget(null)}
        title={`Ganti nama ${renameTarget ? TYPE_LABEL[renameTarget.type].toLowerCase() : ''}`}
        description="Nama folder fisik di storage ikut diperbarui, termasuk path seluruh isinya."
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
          <p className="break-all rounded-field border border-line bg-surface-muted/60 px-3 py-2 font-mono text-[11px] text-muted">
            {renameTarget?.path}
          </p>
        </div>
      </Modal>

      <Modal
        open={Boolean(moveTarget)}
        onClose={moveSaving ? undefined : () => setMoveTarget(null)}
        title="Pindahkan folder"
        description={moveTarget?.path}
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setMoveTarget(null)} disabled={moveSaving}>
              Batal
            </Button>
            <Button onClick={submitMove} loading={moveSaving} icon={FolderInput}>
              Pindahkan folder
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <DirectoryPicker
            categories={directory.categories}
            folders={moveFolderOptions}
            categoryId={moveCategoryId}
            folderId={moveParentId}
            onCategoryChange={setMoveCategoryId}
            onFolderChange={setMoveParentId}
            disabled={moveSaving || directory.loading}
            rootLabel="Root kategori (tanpa induk)"
          />
          <p className="text-[11px] leading-relaxed text-muted">
            Folder tidak dapat dipindahkan ke dalam dirinya sendiri atau turunannya. Pilih kategori lain untuk
            memindahkan lintas kategori.
          </p>
          {moveError ? <p className="text-xs text-danger">{moveError}</p> : null}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={submitDelete}
        loading={deleting}
        title={deleteTarget?.type === 'category' ? 'Hapus kategori?' : 'Hapus folder?'}
        description="Seluruh isi di dalamnya akan dihapus permanen dari penyimpanan dan database."
        confirmLabel={deleteTarget?.type === 'category' ? 'Hapus kategori' : 'Hapus folder'}
      >
        {deleteTarget ? (
          <div className="space-y-1.5">
            <p className="font-medium text-ink">{deleteTarget.name}</p>
            <p className="break-all font-mono text-[11px] text-muted">{deleteTarget.path}</p>
            <p className="text-xs text-muted">
              {formatNumber(deleteTarget.fileCount)} file dan{' '}
              {deleteTarget.type === 'category' ? countFolders(deleteTarget) : (deleteTarget.children?.length ?? 0)}{' '}
              subfolder akan ikut terhapus ({formatBytes(deleteTarget.totalSize)}).
            </p>
            <p className="pt-1 text-xs font-medium text-danger">Tindakan ini tidak dapat dibatalkan.</p>
          </div>
        ) : null}
      </ConfirmDialog>

      {fileDialogs.dialogs}
    </div>
  );
}
