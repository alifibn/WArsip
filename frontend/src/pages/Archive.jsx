import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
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
import { CompanySwitcher } from '../components/files/CompanySwitcher';
import { DirectoryPicker } from '../components/files/DirectoryPicker';
import { useFileDialogs } from '../components/files/useFileDialogs';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Input, Select, Textarea } from '../components/ui/Field';
import { FileTypeBadge } from '../components/ui/FileIcon';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { Skeleton } from '../components/ui/Skeleton';
import { useLiveRefresh } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { API_BASE, api, apiError } from '../lib/api';
import { formatBytes, formatDate, formatNumber } from '../lib/format';
import { useApiQuery } from '../lib/useApi';
import { useDirectory } from '../lib/useDirectory';
import {
  applyStoredOrder,
  readExpandedKeys,
  readTreeOrder,
  updateOrderPreference,
  writeExpandedKeys,
  writeTreeOrder,
} from '../lib/treePreferences';
import { moveFileBetweenNodes, reorderBranchSiblings } from '../lib/treeOps';

const TYPE_LABEL = { company: 'Perusahaan', category: 'Kategori', folder: 'Folder', file: 'File' };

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
  const { isAdmin } = useAuth();
  const directory = useDirectory();
  const [companyFilter, setCompanyFilter] = useState('');
  const treeQuery = useApiQuery(companyFilter ? `/tree?companyId=${companyFilter}` : '/tree');
  useLiveRefresh(['archive:updated'], treeQuery.refresh);

  // Urutan kustom (drag & drop) — di-overlay di atas data backend, fallback localStorage.
  const [orderPrefs, setOrderPrefs] = useState(() => readTreeOrder());
  const rawTree = treeQuery.data;
  const tree = useMemo(() => applyStoredOrder(rawTree, orderPrefs), [rawTree, orderPrefs]);
  const companies = tree?.companies ?? [];
  const totals = tree?.totals;

  const fileDialogs = useFileDialogs({ onChanged: () => treeQuery.refresh({ silent: true }) });

  const [search, setSearch] = useState('');
  // Status collapse/expand dipulihkan dari localStorage (`warsip_arsip_tree_expanded_v1`).
  const [expanded, setExpanded] = useState(() => readExpandedKeys() || new Set());
  const expandedRestoredRef = useRef(false);
  const [selectedKey, setSelectedKey] = useState(null);
  const [fileDetail, setFileDetail] = useState(null);

  const [companyDialogOpen, setCompanyDialogOpen] = useState(false);
  const [companyForm, setCompanyForm] = useState({ name: '', shortName: '', description: '' });
  const [companySaving, setCompanySaving] = useState(false);
  const [companyError, setCompanyError] = useState('');

  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false);
  const [categoryForm, setCategoryForm] = useState({ companyId: '', name: '', description: '' });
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
  const [moveCompanyId, setMoveCompanyId] = useState('');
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
    for (const company of companies) {
      map.set(company.key, company);
      for (const category of company.children || []) {
        map.set(category.key, category);
        walk(category.children || []);
        for (const file of category.files || []) map.set(file.key, file);
      }
    }
    return map;
  }, [companies]);

  // Pengguna baru (belum ada preferensi di localStorage): default buka semua perusahaan.
  // Pengguna lama: status collapse/expand persis seperti terakhir dipilih.
  useEffect(() => {
    if (expandedRestoredRef.current || !companies.length) return;
    expandedRestoredRef.current = true;
    if (!readExpandedKeys()) {
      const defaults = new Set(companies.map((company) => company.key));
      setExpanded(defaults);
      writeExpandedKeys(defaults);
    }
  }, [companies]);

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

  const branchKeys = useMemo(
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

  const filteredCompanies = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return companies;
    return companies.map((company) => filterNode(company, query)).filter(Boolean);
  }, [companies, search]);

  const refreshAll = () => {
    treeQuery.refresh({ silent: true });
    directory.refreshAll();
  };

  const toggleNode = (node) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(node.key)) next.delete(node.key);
      else next.add(node.key);
      writeExpandedKeys(next);
      return next;
    });
  };

  const commitExpanded = (nextSet) => {
    setExpanded(nextSet);
    writeExpandedKeys(nextSet);
  };

  const addExpandedKeys = (keys) => {
    setExpanded((current) => {
      const next = new Set(current);
      for (const key of keys) if (key) next.add(key);
      writeExpandedKeys(next);
      return next;
    });
  };

  /** Drag & drop urutan: optimistik di UI + localStorage, lalu sinkron ke MySQL. */
  const handleReorderSiblings = async ({ groupKey, draggedKey, targetKey, position }) => {
    if (!tree || search.trim()) return;
    const result = reorderBranchSiblings(tree, { groupKey, draggedKey, targetKey, position });
    if (!result) return;
    const previousPrefs = orderPrefs;
    const nextPrefs = updateOrderPreference(orderPrefs, groupKey, result.orderedIds);
    setOrderPrefs(nextPrefs);
    writeTreeOrder(nextPrefs);
    const endpoint =
      groupKey === 'companies'
        ? '/companies/reorder'
        : groupKey.startsWith('company:')
          ? '/categories/reorder'
          : '/folders/reorder';
    try {
      await api.put(endpoint, { orderedIds: result.orderedIds });
    } catch (error) {
      setOrderPrefs(previousPrefs);
      writeTreeOrder(previousPrefs);
      toast.error('Gagal menyimpan urutan', apiError(error));
    }
  };

  /** Drag & drop file ke folder/kategori: optimistic UI, rollback bila backend gagal. */
  const handleMoveFileTo = async ({ fileKey, targetKey }) => {
    const current = treeQuery.data;
    if (!current) return;
    const result = moveFileBetweenNodes(current, { fileKey, targetKey });
    if (!result) return;
    const snapshot = current;
    treeQuery.setData(result.data);
    try {
      await api.put(`/files/${result.file.id}/move`, {
        target_folder_id: result.targetNode.type === 'folder' ? result.targetNode.id : null,
        target_category_id: result.targetNode.type === 'category' ? result.targetNode.id : undefined,
      });
      toast.success('File dipindahkan', `File berhasil dipindahkan ke ${result.targetNode.name}`);
      treeQuery.refresh({ silent: true });
    } catch (error) {
      treeQuery.setData(snapshot);
      toast.error('Gagal memindahkan file', apiError(error));
    }
  };

  /** Klik 2x file di tree → buka modal preview tanpa meninggalkan halaman. */
  const handleOpenFile = async (node) => {
    setSelectedKey(node.key);
    try {
      const { data } = await api.get(`/files/${node.id}`);
      fileDialogs.openPreview(data.file);
    } catch (error) {
      toast.error('Gagal membuka pratinjau', apiError(error));
    }
  };

  const openCreateCompany = () => {
    setCompanyForm({ name: '', shortName: '', description: '' });
    setCompanyError('');
    setCompanyDialogOpen(true);
  };

  const openCreateCategory = (companyNode = null) => {
    const fallbackCompanyId = companyFilter || String(directory.companies[0]?.id || '');
    setCategoryForm({
      companyId: companyNode ? String(companyNode.id) : fallbackCompanyId,
      name: '',
      description: '',
    });
    setCategoryError('');
    setCategoryDialogOpen(true);
  };

  const openCreateFolder = (node) => {
    setFolderTarget({
      companyId: node.companyId ?? null,
      categoryId: node.type === 'category' ? node.id : node.categoryId,
      parentId: node.type === 'folder' ? node.id : null,
      parentPath: node.path,
      parentKey: node.key,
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
    const companyId = String(node.companyId ?? '');
    setMoveTarget(node);
    setMoveCompanyId(companyId);
    setMoveCategoryId(String(node.categoryId));
    setMoveParentId(node.parentId ? String(node.parentId) : '');
    setMoveError('');
  };

  const handleNodeAction = async (node, action) => {
    if (action === 'newCategory' && node.type === 'company') {
      openCreateCategory(node);
      return;
    }
    if (action === 'newFolder' && (node.type === 'category' || node.type === 'folder')) {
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

  const submitCompany = async () => {
    if (!companyForm.name.trim()) {
      setCompanyError('Nama perusahaan wajib diisi.');
      return;
    }
    setCompanySaving(true);
    setCompanyError('');
    try {
      const { data } = await api.post('/companies', {
        name: companyForm.name.trim(),
        shortName: companyForm.shortName.trim() || null,
        description: companyForm.description.trim() || null,
      });
      refreshAll();
      addExpandedKeys([`company:${data.company.id}`]);
      setSelectedKey(`company:${data.company.id}`);
      setCompanyDialogOpen(false);
      toast.success('Perusahaan dibuat', data.company.path);
    } catch (error) {
      setCompanyError(apiError(error));
    } finally {
      setCompanySaving(false);
    }
  };

  const submitCategory = async () => {
    if (!categoryForm.companyId) {
      setCategoryError('Pilih perusahaan terlebih dahulu.');
      return;
    }
    if (!categoryForm.name.trim()) {
      setCategoryError('Nama kategori wajib diisi.');
      return;
    }
    setCategorySaving(true);
    setCategoryError('');
    try {
      const { data } = await api.post('/categories', {
        companyId: Number(categoryForm.companyId),
        name: categoryForm.name.trim(),
        description: categoryForm.description.trim() || null,
      });
      refreshAll();
      addExpandedKeys([`company:${categoryForm.companyId}`]);
      setSelectedKey(`category:${data.category.id}`);
      setCategoryDialogOpen(false);
      toast.success('Kategori dibuat', data.category.path);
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
      addExpandedKeys([folderTarget.parentKey || `category:${folderTarget.categoryId}`]);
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
      const endpoints = { company: '/companies', category: '/categories', folder: '/folders' };
      const endpoint = `${endpoints[renameTarget.type]}/${renameTarget.id}`;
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
    if (!moveCategoryId) {
      setMoveError('Pilih kategori tujuan terlebih dahulu.');
      return;
    }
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
      const endpoints = { company: '/companies', category: '/categories', folder: '/folders' };
      const endpoint = `${endpoints[deleteTarget.type]}/${deleteTarget.id}`;
      const { data } = await api.delete(endpoint);
      toast.success(
        deleteTarget.type === 'company'
          ? 'Perusahaan dihapus'
          : deleteTarget.type === 'category'
            ? 'Kategori dihapus'
            : 'Folder dihapus',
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

  const moveExcluded = useMemo(() => (moveTarget ? collectFolderIds(moveTarget) : new Set()), [moveTarget]);
  const moveFolderOptions = directory.folders.filter((folder) => !moveExcluded.has(folder.id));
  const deleteScopeLabel =
    deleteTarget?.type === 'company' ? 'perusahaan' : deleteTarget?.type === 'category' ? 'kategori' : 'folder';

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Workspace"
        title="Arsip folder"
        description="Hierarki perusahaan → kategori → subfolder tanpa batas kedalaman dengan garis penghubung presisi ala perintah tree. Seret pegangan ⠿ untuk mengatur urutan, seret file ke folder untuk memindahkan, dan klik 2× file untuk pratinjau."
        actions={
          <>
            {isAdmin ? (
              <Button variant="secondary" size="sm" icon={Building2} onClick={openCreateCompany}>
                Perusahaan baru
              </Button>
            ) : null}
            <Button variant="secondary" size="sm" icon={FolderPlus} onClick={() => openCreateCategory()}>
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

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {[
          { label: 'Perusahaan', value: formatNumber(totals?.companies ?? 0) },
          { label: 'Kategori', value: formatNumber(totals?.categories ?? 0) },
          { label: 'Folder', value: formatNumber(totals?.folders ?? 0) },
          { label: 'File', value: formatNumber(totals?.files ?? 0) },
          { label: 'Total ukuran', value: formatBytes(totals?.sizeBytes ?? 0) },
        ].map((item) => (
          <div key={item.label} className="rounded-field border border-line bg-surface px-3 py-2.5 shadow-soft">
            <p className="text-[10px] uppercase tracking-[0.14em] text-faint">{item.label}</p>
            <p className="mt-0.5 text-sm font-medium text-ink">{item.value}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section className="overflow-hidden rounded-card border border-line bg-surface shadow-soft">
          <div className="flex flex-col gap-3 border-b border-line px-4 py-3.5 lg:flex-row lg:items-center">
            <CompanySwitcher
              companies={directory.companies}
              value={companyFilter}
              onChange={(value) => {
                setCompanyFilter(value);
                setSelectedKey(null);
              }}
              allLabel="Semua perusahaan"
              className="lg:w-[248px]"
            />
            <div className="relative flex-1">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Cari perusahaan, folder, atau file…"
                aria-label="Cari di arsip"
                className="h-9 w-full rounded-field border border-line bg-surface pl-9 pr-8 text-xs text-ink placeholder:text-faint focus:border-accent focus:outline-none"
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
              <Button variant="secondary" size="sm" icon={ChevronsDown} onClick={() => commitExpanded(new Set(branchKeys))}>
                Perluas
              </Button>
              <Button variant="secondary" size="sm" icon={ChevronsUp} onClick={() => commitExpanded(new Set())}>
                Ciutkan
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
            ) : filteredCompanies.length === 0 ? (
              <EmptyState
                icon={FolderTree}
                title={search ? 'Tidak ada hasil yang cocok' : 'Arsip masih kosong'}
                description={
                  search
                    ? 'Coba kata kunci lain, atau hapus pencarian untuk melihat seluruh struktur.'
                    : 'Buat perusahaan pertama, lalu kategori, folder, dan unggah file — atau kirim file lewat bot WhatsApp.'
                }
                action={
                  search ? (
                    <Button variant="secondary" size="sm" onClick={() => setSearch('')} icon={X}>
                      Hapus pencarian
                    </Button>
                  ) : isAdmin ? (
                    <Button size="sm" icon={Building2} onClick={openCreateCompany}>
                      Buat perusahaan
                    </Button>
                  ) : null
                }
              />
            ) : (
              <TreeView
                companies={filteredCompanies}
                expanded={expanded}
                onToggle={toggleNode}
                selectedKey={selectedKey}
                onSelect={(node) => setSelectedKey(node.key)}
                onAction={handleNodeAction}
                onOpenFile={handleOpenFile}
                onReorderSiblings={handleReorderSiblings}
                onMoveFile={handleMoveFileTo}
                searchActive={Boolean(search.trim())}
              />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5">
            <span className="font-tree text-[9px] text-faint">
              ├── cabang&nbsp;&nbsp;└── akhir&nbsp;&nbsp;│ garis&nbsp;&nbsp;⠿ seret untuk urutan&nbsp;&nbsp;·&nbsp;&nbsp;klik 2× file untuk pratinjau
            </span>
            <span className="text-[9px] text-faint">
              {search ? `${filteredCompanies.length} perusahaan cocok · ` : ''}
              {formatNumber(totals?.files ?? 0)} file · {formatBytes(totals?.sizeBytes ?? 0)}
            </span>
          </div>
        </section>

        <aside className="space-y-4 xl:sticky xl:top-20 xl:self-start">
          {selectedNode ? (
            <section className="rounded-card border border-line bg-surface shadow-soft">
              <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
                <p className="text-[9px] uppercase tracking-[0.16em] text-faint">{TYPE_LABEL[selectedNode.type]}</p>
                <button
                  type="button"
                  onClick={() => setSelectedKey(null)}
                  className="rounded-md p-1 text-faint transition-colors hover:bg-surface-muted hover:text-ink"
                  aria-label="Tutup detail"
                >
                  <X size={13} />
                </button>
              </div>
              <div className="p-4">
                <div className="flex items-start gap-3">
                  {selectedNode.type === 'file' ? (
                    <FileTypeBadge extension={selectedNode.extension} kind={selectedNode.kind} />
                  ) : (
                    <span
                      className={
                        selectedNode.type === 'company'
                          ? 'flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-accent-gradient text-accent-ink'
                          : 'flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-line bg-accent-soft text-accent'
                      }
                    >
                      {selectedNode.type === 'company' ? <Building2 size={16} /> : <FolderTree size={16} />}
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="break-words text-sm font-semibold text-ink">{selectedNode.name}</p>
                    <p className="mt-0.5 break-all text-[10px] leading-relaxed text-faint">
                      {selectedNode.path || `/${selectedNode.name}`}
                    </p>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2 text-[10px]">
                  {selectedNode.type === 'file' ? (
                    <>
                      <div className="rounded-field border border-line bg-surface-muted/40 px-2.5 py-2">
                        <p className="text-faint">Ukuran</p>
                        <p className="mt-0.5 text-ink">{formatBytes(fileDetail?.sizeBytes ?? selectedNode.sizeBytes)}</p>
                      </div>
                      <div className="rounded-field border border-line bg-surface-muted/40 px-2.5 py-2">
                        <p className="text-faint">Format</p>
                        <p className="mt-0.5 text-ink">{selectedNode.extension ? `.${selectedNode.extension}` : 'file'}</p>
                      </div>
                      <div className="rounded-field border border-line bg-surface-muted/40 px-2.5 py-2">
                        <p className="text-faint">Perusahaan</p>
                        <p className="mt-0.5 break-words text-ink">
                          {fileDetail?.companyName || selectedNode.companyName || '—'}
                        </p>
                      </div>
                      <div className="rounded-field border border-line bg-surface-muted/40 px-2.5 py-2">
                        <p className="text-faint">Diarsipkan</p>
                        <p className="mt-0.5 text-ink">{formatDate(fileDetail?.createdAt ?? selectedNode.createdAt)}</p>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="rounded-field border border-line bg-surface-muted/40 px-2.5 py-2">
                        <p className="text-faint">File</p>
                        <p className="mt-0.5 text-ink">{formatNumber(selectedNode.fileCount)}</p>
                      </div>
                      <div className="rounded-field border border-line bg-surface-muted/40 px-2.5 py-2">
                        <p className="text-faint">Ukuran</p>
                        <p className="mt-0.5 text-ink">{formatBytes(selectedNode.totalSize)}</p>
                      </div>
                      <div className="rounded-field border border-line bg-surface-muted/40 px-2.5 py-2">
                        <p className="text-faint">{selectedNode.type === 'company' ? 'Kategori' : 'Subfolder'}</p>
                        <p className="mt-0.5 text-ink">
                          {selectedNode.type === 'company'
                            ? selectedNode.categoryCount ?? selectedNode.children?.length ?? 0
                            : selectedNode.type === 'category'
                              ? countFolders(selectedNode)
                              : selectedNode.children?.length ?? 0}
                        </p>
                      </div>
                      <div className="rounded-field border border-line bg-surface-muted/40 px-2.5 py-2">
                        <p className="text-faint">Dibuat</p>
                        <p className="mt-0.5 text-ink">{formatDate(selectedNode.createdAt)}</p>
                      </div>
                    </>
                  )}
                </div>

                {selectedNode.type === 'category' && selectedNode.description ? (
                  <p className="mt-3 rounded-field border border-line bg-surface-muted/40 px-3 py-2 text-[11px] leading-relaxed text-muted">
                    {selectedNode.description}
                  </p>
                ) : null}

                {selectedNode.type === 'company' && selectedNode.description ? (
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
                  ) : selectedNode.type === 'company' ? (
                    <>
                      <Button size="sm" icon={FolderPlus} onClick={() => openCreateCategory(selectedNode)}>
                        Kategori baru
                      </Button>
                      <div className="grid grid-cols-2 gap-2">
                        {isAdmin ? (
                          <Button variant="secondary" size="sm" icon={Pencil} onClick={() => openRename(selectedNode)}>
                            Ganti nama
                          </Button>
                        ) : null}
                        <Button variant="secondary" size="sm" icon={UploadCloud} to="/unggah">
                          Unggah
                        </Button>
                      </div>
                      {isAdmin ? (
                        <Button
                          variant="danger-ghost"
                          size="sm"
                          icon={Trash2}
                          onClick={() => setDeleteTarget(selectedNode)}
                        >
                          Hapus perusahaan
                        </Button>
                      ) : null}
                    </>
                  ) : null}
                  {selectedNode.type === 'category' || selectedNode.type === 'folder' ? (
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
                  ) : null}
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
                  <p className="text-[9px] uppercase tracking-[0.16em] text-faint">Eksplorasi</p>
                  <h2 className="text-sm font-semibold text-ink">Panduan tree</h2>
                </div>
              </div>
              <div className="mt-4 rounded-field border border-line bg-surface-muted/40 p-3">
                <pre className="overflow-x-auto font-tree text-[10.5px] leading-relaxed text-muted">{`/PT. Ayalna Inovasi Group
├── Keuangan
│   ├── 2026
│   │   └── Laporan Bulanan
│   └── 2025
└── HR & Legal`}</pre>
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-muted">
                Perusahaan menjadi akar struktur. Klik node untuk membuka detail di panel ini; tombol panah membuka
                cabang dan ikon di kanan baris menyediakan aksi cepat.
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <div className="rounded-field border border-line bg-surface-muted/40 px-3 py-2">
                  <p className="text-[10px] text-faint">Perusahaan</p>
                  <p className="text-sm text-ink">{formatNumber(totals?.companies ?? 0)}</p>
                </div>
                <div className="rounded-field border border-line bg-surface-muted/40 px-3 py-2">
                  <p className="text-[10px] text-faint">Kategori</p>
                  <p className="text-sm text-ink">{formatNumber(totals?.categories ?? 0)}</p>
                </div>
              </div>
            </section>
          )}
        </aside>
      </div>

      <Modal
        open={companyDialogOpen}
        onClose={companySaving ? undefined : () => setCompanyDialogOpen(false)}
        title="Perusahaan baru"
        description="Perusahaan adalah akar hierarki arsip: Perusahaan → Kategori → Subfolder → File."
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCompanyDialogOpen(false)} disabled={companySaving}>
              Batal
            </Button>
            <Button onClick={submitCompany} loading={companySaving} icon={Building2}>
              Buat perusahaan
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            label="Nama perusahaan"
            value={companyForm.name}
            onChange={(event) => setCompanyForm((current) => ({ ...current, name: event.target.value }))}
            placeholder="mis. PT. Ayalna Inovasi Group"
            autoFocus
            error={companyError}
          />
          <Input
            label="Nama singkat"
            hint="Opsional"
            value={companyForm.shortName}
            onChange={(event) => setCompanyForm((current) => ({ ...current, shortName: event.target.value }))}
            placeholder="mis. AIG"
          />
          <Textarea
            label="Deskripsi"
            hint="Opsional"
            rows={3}
            value={companyForm.description}
            onChange={(event) => setCompanyForm((current) => ({ ...current, description: event.target.value }))}
            placeholder="Deskripsi singkat perusahaan"
          />
        </div>
      </Modal>

      <Modal
        open={categoryDialogOpen}
        onClose={categorySaving ? undefined : () => setCategoryDialogOpen(false)}
        title="Kategori baru"
        description="Kategori berada di bawah perusahaan yang dipilih."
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
          <Select
            label="Perusahaan"
            value={categoryForm.companyId}
            onChange={(event) => setCategoryForm((current) => ({ ...current, companyId: event.target.value }))}
          >
            <option value="" disabled>
              Pilih perusahaan…
            </option>
            {directory.companies.map((company) => (
              <option key={company.id} value={company.id}>
                {company.name}
              </option>
            ))}
          </Select>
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
          <p className="break-all rounded-field border border-line bg-surface-muted/60 px-3 py-2 text-[11px] text-muted">
            {folderTarget?.parentPath}/{folderName.trim() || '…'}
          </p>
        </div>
      </Modal>

      <Modal
        open={Boolean(renameTarget)}
        onClose={renameSaving ? undefined : () => setRenameTarget(null)}
        title={`Ganti nama ${renameTarget ? TYPE_LABEL[renameTarget.type].toLowerCase() : ''}`}
        description={
          renameTarget?.type === 'company'
            ? 'Nama perusahaan diperbarui di database. Folder fisik (slug) tetap dipertahankan agar path file tidak berubah.'
            : 'Nama folder fisik di storage ikut diperbarui, termasuk path seluruh isinya.'
        }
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
          <p className="break-all rounded-field border border-line bg-surface-muted/60 px-3 py-2 text-[11px] text-muted">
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
            companies={directory.companies}
            categories={directory.categories}
            folders={moveFolderOptions}
            showCompany
            companyId={moveCompanyId}
            categoryId={moveCategoryId}
            folderId={moveParentId}
            onCompanyChange={(value) => {
              setMoveCompanyId(value);
              setMoveCategoryId('');
              setMoveParentId('');
            }}
            onCategoryChange={(value) => {
              setMoveCategoryId(value);
              setMoveParentId('');
            }}
            onFolderChange={setMoveParentId}
            disabled={moveSaving || directory.loading}
            rootLabel="Root kategori (tanpa induk)"
          />
          <p className="text-[11px] leading-relaxed text-muted">
            Folder tidak dapat dipindahkan ke dalam dirinya sendiri atau turunannya. Pilih perusahaan atau kategori
            lain untuk memindahkan lintas perusahaan.
          </p>
          {moveError ? <p className="text-xs text-danger">{moveError}</p> : null}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={submitDelete}
        loading={deleting}
        title={
          deleteTarget?.type === 'company'
            ? 'Hapus perusahaan?'
            : deleteTarget?.type === 'category'
              ? 'Hapus kategori?'
              : 'Hapus folder?'
        }
        description="Seluruh isi di dalamnya akan dihapus permanen dari penyimpanan dan database."
        confirmLabel={`Hapus ${deleteScopeLabel}`}
      >
        {deleteTarget ? (
          <div className="space-y-1.5">
            <p className="font-medium text-ink">{deleteTarget.name}</p>
            <p className="break-all text-[11px] text-muted">{deleteTarget.path}</p>
            <p className="text-xs text-muted">
              {formatNumber(deleteTarget.fileCount)} file dan{' '}
              {deleteTarget.type === 'company'
                ? deleteTarget.categoryCount ?? deleteTarget.children?.length ?? 0
                : deleteTarget.type === 'category'
                  ? countFolders(deleteTarget)
                  : deleteTarget.children?.length ?? 0}{' '}
              {deleteTarget.type === 'company' ? 'kategori' : 'subfolder'} akan ikut terhapus (
              {formatBytes(deleteTarget.totalSize)}).
            </p>
            <p className="pt-1 text-xs font-medium text-danger">Tindakan ini tidak dapat dibatalkan.</p>
          </div>
        ) : null}
      </ConfirmDialog>

      {fileDialogs.dialogs}
    </div>
  );
}



