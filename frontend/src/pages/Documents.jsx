import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, RotateCcw, Search, SlidersHorizontal, UploadCloud } from 'lucide-react';
import { useFileDialogs } from '../components/files/useFileDialogs';
import { CompanySwitcher } from '../components/files/CompanySwitcher';
import { DocumentRow } from '../components/documents/DocumentRow';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Input, Select } from '../components/ui/Field';
import { PageHeader } from '../components/ui/PageHeader';
import { Pagination } from '../components/ui/Pagination';
import { Skeleton } from '../components/ui/Skeleton';
import { useLiveRefresh } from '../context/RealtimeContext';
import { formatBytes } from '../lib/format';
import { useApiQuery, useDebouncedValue } from '../lib/useApi';
import { useDirectory } from '../lib/useDirectory';

const PAGE_SIZE = 12;
const INITIAL_FILTERS = { search: '', companyId: '', categoryId: '', extension: '', from: '', to: '', sort: 'newest' };


export default function DocumentsPage() {
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [page, setPage] = useState(1);
  const [showFilters, setShowFilters] = useState(true);

  const debouncedSearch = useDebouncedValue(filters.search, 350);
  const directory = useDirectory();
  const extensionsUrl = filters.companyId
    ? `/files/extensions?kind=document&companyId=${filters.companyId}`
    : '/files/extensions?kind=document';
  const extensionsQuery = useApiQuery(extensionsUrl);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, filters.companyId, filters.categoryId, filters.extension, filters.from, filters.to, filters.sort]);

  const queryString = useMemo(() => {
    const params = new URLSearchParams({
      kind: 'document',
      page: String(page),
      limit: String(PAGE_SIZE),
      sort: filters.sort,
    });
    if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim());
    if (filters.companyId) params.set('companyId', filters.companyId);
    if (filters.categoryId) params.set('categoryId', filters.categoryId);
    if (filters.extension) params.set('extension', filters.extension);
    if (filters.from) params.set('from', filters.from);
    if (filters.to) params.set('to', filters.to);
    return `/files?${params.toString()}`;
  }, [page, debouncedSearch, filters]);

  const filesQuery = useApiQuery(queryString);
  useLiveRefresh(['archive:updated'], filesQuery.refresh);

  const fileDialogs = useFileDialogs({ onChanged: () => filesQuery.refresh({ silent: true }) });
  const files = filesQuery.data?.files ?? [];
  const pagination = filesQuery.data?.pagination;
  const initialLoading = filesQuery.loading && !filesQuery.data;
  const activeFilters = [filters.companyId, filters.categoryId, filters.extension, filters.from, filters.to].filter(
    Boolean,
  ).length;
  const categoryOptions = useMemo(
    () =>
      directory.categories.filter(
        (category) => !filters.companyId || String(category.companyId) === String(filters.companyId),
      ),
    [directory.categories, filters.companyId],
  );

  const updateFilter = (key, value) => setFilters((current) => ({ ...current, [key]: value }));
  const resetFilters = () => {
    setFilters(INITIAL_FILTERS);
    setPage(1);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Pustaka"
        title="Daftar dokumen"
        description={
          pagination
            ? `${pagination.total} dokumen · ${formatBytes(pagination.totalSize)} terarsip di seluruh kategori.`
            : 'Semua dokumen PDF, Office, teks, dan arsip ZIP dalam satu tabel yang mudah dipindai.'
        }
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              icon={RefreshCw}
              onClick={() => filesQuery.refresh({ silent: true })}
              loading={filesQuery.loading && Boolean(filesQuery.data)}
            >
              Segarkan
            </Button>
            <Button to="/unggah" icon={UploadCloud}>
              Unggah dokumen
            </Button>
          </>
        }
      />
      {/* FILTERS */}
      <section className="rounded-card border border-line bg-surface p-4 shadow-soft sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <Input
            icon={Search}
            placeholder="Cari nama file atau path…"
            value={filters.search}
            onChange={(event) => updateFilter('search', event.target.value)}
            containerClassName="flex-1"
            aria-label="Cari dokumen"
          />
          <div className="flex items-center gap-2">
            <Select
              value={filters.sort}
              onChange={(event) => updateFilter('sort', event.target.value)}
              className="w-[160px]"
              aria-label="Urutkan"
            >
              <option value="newest">Terbaru</option>
              <option value="oldest">Terlama</option>
              <option value="name">Nama A–Z</option>
              <option value="name_desc">Nama Z–A</option>
              <option value="size">Ukuran terbesar</option>
              <option value="size_asc">Ukuran terkecil</option>
            </Select>
            <Button
              variant={showFilters ? 'subtle' : 'secondary'}
              size="sm"
              icon={SlidersHorizontal}
              onClick={() => setShowFilters((value) => !value)}
            >
              Filter{activeFilters ? ` (${activeFilters})` : ''}
            </Button>
            {activeFilters || filters.search ? (
              <Button variant="ghost" size="sm" icon={RotateCcw} onClick={resetFilters}>
                Reset
              </Button>
            ) : null}
          </div>
        </div>

        {showFilters ? (
          <div className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-2 xl:grid-cols-5">
            <CompanySwitcher
              companies={directory.companies}
              value={filters.companyId}
              onChange={(value) =>
                setFilters((current) => ({ ...current, companyId: value, categoryId: '' }))
              }
              label="Perusahaan"
              showLabel
            />
            <Select
              label="Kategori"
              value={filters.categoryId}
              onChange={(event) => updateFilter('categoryId', event.target.value)}
            >
              <option value="">Semua kategori</option>
              {categoryOptions.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name} ({category.fileCount})
                </option>
              ))}
            </Select>
            <Select
              label="Ekstensi"
              value={filters.extension}
              onChange={(event) => updateFilter('extension', event.target.value)}
            >
              <option value="">Semua ekstensi</option>
              {(extensionsQuery.data?.extensions ?? []).map((item) => (
                <option key={item.extension} value={item.extension}>
                  .{item.extension} ({item.count})
                </option>
              ))}
            </Select>
            <Input
              label="Dari tanggal"
              type="date"
              value={filters.from}
              onChange={(event) => updateFilter('from', event.target.value)}
            />
            <Input
              label="Sampai tanggal"
              type="date"
              value={filters.to}
              onChange={(event) => updateFilter('to', event.target.value)}
            />
          </div>
        ) : null}
      </section>
      <section className="overflow-hidden rounded-card border border-line bg-surface shadow-soft">
        {filesQuery.error ? (
          <div className="border-b border-danger/20 bg-danger-soft px-4 py-2.5 text-xs text-danger">
            {filesQuery.error}
          </div>
        ) : null}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left">
            <thead>
              <tr className="border-b border-line bg-surface-muted/50 font-mono text-[9px] uppercase tracking-[0.16em] text-faint">
                <th className="px-4 py-2.5 font-medium">Nama &amp; folder</th>
                <th className="hidden px-3 py-2.5 font-medium lg:table-cell">Kategori</th>
                <th className="px-3 py-2.5 font-medium">Ukuran</th>
                <th className="hidden px-3 py-2.5 font-medium xl:table-cell">Sumber</th>
                <th className="hidden px-3 py-2.5 font-medium sm:table-cell">Diarsipkan</th>
                <th className="px-4 py-2.5 text-right font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {initialLoading
                ? Array.from({ length: 8 }).map((_, index) => (
                    <tr key={index} className="border-b border-line/60 last:border-0">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <Skeleton className="h-7 w-7 rounded-lg" />
                          <div className="space-y-1.5">
                            <Skeleton className="h-3 w-52" />
                            <Skeleton className="h-2.5 w-32" />
                          </div>
                        </div>
                      </td>
                      <td className="hidden px-3 py-3 lg:table-cell"><Skeleton className="h-3 w-20" /></td>
                      <td className="px-3 py-3"><Skeleton className="h-3 w-12" /></td>
                      <td className="hidden px-3 py-3 xl:table-cell"><Skeleton className="h-5 w-20 rounded-full" /></td>
                      <td className="hidden px-3 py-3 sm:table-cell"><Skeleton className="h-3 w-20" /></td>
                      <td className="px-4 py-3"><Skeleton className="ml-auto h-7 w-28" /></td>
                    </tr>
                  ))
                : files.map((file) => (
                    <DocumentRow
                      key={file.id}
                      file={file}
                      onPreview={fileDialogs.openPreview}
                      onRename={fileDialogs.openRename}
                      onMove={fileDialogs.openMove}
                      onDelete={fileDialogs.openDelete}
                    />
                  ))}
            </tbody>
          </table>
        </div>

        {!initialLoading && files.length === 0 && !filesQuery.error ? (
          <EmptyState
            icon={Search}
            title="Tidak ada dokumen yang cocok"
            description="Coba ubah kata kunci atau filter, atau unggah dokumen baru ke arsip."
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button variant="secondary" size="sm" onClick={resetFilters} icon={RotateCcw}>
                  Reset filter
                </Button>
                <Button to="/unggah" size="sm" icon={UploadCloud}>
                  Unggah dokumen
                </Button>
              </div>
            }
            className="rounded-none border-0 border-t border-dashed border-line"
          />
        ) : null}

        {pagination && files.length > 0 ? (
          <div className="border-t border-line px-4 py-3">
            <Pagination
              page={pagination.page}
              totalPages={pagination.totalPages}
              total={pagination.total}
              limit={pagination.limit}
              onChange={setPage}
            />
          </div>
        ) : null}
      </section>
      {fileDialogs.dialogs}
    </div>
  );
}
