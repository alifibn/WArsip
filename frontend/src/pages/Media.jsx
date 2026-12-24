import { useEffect, useMemo, useState } from 'react';
import { ImageOff, RefreshCw, Search, UploadCloud } from 'lucide-react';
import { useFileDialogs } from '../components/files/useFileDialogs';
import { CompanySwitcher } from '../components/files/CompanySwitcher';
import { MediaLightbox } from '../components/media/MediaLightbox';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Input, Select } from '../components/ui/Field';
import { FileTypeBadge } from '../components/ui/FileIcon';
import { PageHeader } from '../components/ui/PageHeader';
import { Pagination } from '../components/ui/Pagination';
import { Skeleton } from '../components/ui/Skeleton';
import { useLiveRefresh } from '../context/RealtimeContext';
import { formatBytes, formatDate } from '../lib/format';
import { useApiQuery, useDebouncedValue } from '../lib/useApi';
import { useDirectory } from '../lib/useDirectory';

const PAGE_SIZE = 18;
const INITIAL_FILTERS = { search: '', companyId: '', categoryId: '', mediaType: 'media', sort: 'newest' };

export default function MediaPage() {
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [page, setPage] = useState(1);
  const [lightboxIndex, setLightboxIndex] = useState(null);
  const debouncedSearch = useDebouncedValue(filters.search, 350);
  const directory = useDirectory();

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, filters.companyId, filters.categoryId, filters.mediaType, filters.sort]);

  const queryString = useMemo(() => {
    const params = new URLSearchParams({
      kind: filters.mediaType,
      page: String(page),
      limit: String(PAGE_SIZE),
      sort: filters.sort,
    });
    if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim());
    if (filters.companyId) params.set('companyId', filters.companyId);
    if (filters.categoryId) params.set('categoryId', filters.categoryId);
    return `/files?${params.toString()}`;
  }, [filters, page, debouncedSearch]);

  const filesQuery = useApiQuery(queryString);
  useLiveRefresh(['archive:updated'], filesQuery.refresh);

  const files = filesQuery.data?.files ?? [];
  const pagination = filesQuery.data?.pagination;
  const initialLoading = filesQuery.loading && !filesQuery.data;
  const fileDialogs = useFileDialogs({ onChanged: () => filesQuery.refresh({ silent: true }) });
  const categoryOptions = useMemo(
    () =>
      directory.categories.filter(
        (category) => !filters.companyId || String(category.companyId) === String(filters.companyId),
      ),
    [directory.categories, filters.companyId],
  );

  const openLightbox = (file) => {
    const index = files.findIndex((item) => item.id === file.id);
    setLightboxIndex(index >= 0 ? index : null);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Pustaka"
        title="Gambar & media"
        description={
          pagination
            ? `${pagination.total} media · ${formatBytes(pagination.totalSize)}. Thumbnail dibuat otomatis oleh microservice Python.`
            : 'Galeri visual arsip: logo, foto produk, mockup, dan media lain dengan preview layar penuh.'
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
              Unggah media
            </Button>
          </>
        }
      />

      <section className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-soft sm:flex-row sm:items-center">
        <Input
          icon={Search}
          placeholder="Cari nama media…"
          value={filters.search}
          onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))}
          containerClassName="flex-1"
          aria-label="Cari media"
        />
        <div className="flex flex-wrap items-center gap-2">
          <CompanySwitcher
            companies={directory.companies}
            value={filters.companyId}
            onChange={(value) =>
              setFilters((current) => ({ ...current, companyId: value, categoryId: '' }))
            }
            label="Perusahaan"
            className="w-[190px]"
          />
          <Select
            value={filters.categoryId}
            onChange={(event) => setFilters((current) => ({ ...current, categoryId: event.target.value }))}
            className="w-[170px]"
            aria-label="Kategori"
          >
            <option value="">Semua kategori</option>
            {categoryOptions.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
          <Select
            value={filters.mediaType}
            onChange={(event) => setFilters((current) => ({ ...current, mediaType: event.target.value }))}
            className="w-[130px]"
            aria-label="Tipe media"
          >
            <option value="media">Semua media</option>
            <option value="image">Gambar</option>
            <option value="video">Video</option>
          </Select>
          <Select
            value={filters.sort}
            onChange={(event) => setFilters((current) => ({ ...current, sort: event.target.value }))}
            className="w-[140px]"
            aria-label="Urutkan"
          >
            <option value="newest">Terbaru</option>
            <option value="oldest">Terlama</option>
            <option value="name">Nama A–Z</option>
            <option value="size">Ukuran terbesar</option>
          </Select>
        </div>
      </section>

      {filesQuery.error ? (
        <div className="rounded-card border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
          {filesQuery.error}
        </div>
      ) : null}
      {/* GALLERY */}
      {initialLoading ? (
        <div className="columns-1 gap-4 sm:columns-2 lg:columns-3 xl:columns-4">
          {Array.from({ length: 8 }).map((_, index) => (
            <Skeleton key={index} className="mb-4 h-52 w-full break-inside-avoid rounded-card" />
          ))}
        </div>
      ) : files.length === 0 ? (
        <EmptyState
          icon={ImageOff}
          title="Belum ada media yang cocok"
          description="Unggah gambar atau video, atau ubah filter pencarian Anda."
          action={
            <Button to="/unggah" icon={UploadCloud} size="sm">
              Unggah media
            </Button>
          }
        />
      ) : (
        <div className="columns-1 gap-4 sm:columns-2 lg:columns-3 xl:columns-4">
          {files.map((file) => (
            <button
              key={file.id}
              type="button"
              onClick={() => openLightbox(file)}
              className="group mb-4 block w-full break-inside-avoid overflow-hidden rounded-card border border-line bg-surface text-left shadow-soft transition-shadow hover:shadow-lift"
            >
              <div
                className="relative w-full overflow-hidden bg-surface-muted"
                style={{
                  aspectRatio: file.width && file.height ? `${file.width} / ${file.height}` : '4 / 3',
                }}
              >
                {file.hasThumbnail ? (
                  <img
                    src={file.thumbnailUrl}
                    alt={file.name}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.035]"
                  />
                ) : (
                  <span className="flex h-full w-full items-center justify-center">
                    <FileTypeBadge extension={file.extension} kind={file.kind} size="lg" />
                  </span>
                )}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent p-3 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                  <p className="truncate text-[11px] font-medium text-white">{file.name}</p>
                  <p className="mt-0.5 font-mono text-[9px] text-white/65">
                    {formatBytes(file.sizeBytes)} · {file.extension?.toUpperCase() || 'FILE'}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-[12px] font-medium text-ink">{file.name}</p>
                  <p className="truncate font-mono text-[9px] text-faint">{file.folderPath}</p>
                </div>
                <span className="shrink-0 font-mono text-[9px] text-faint">{formatDate(file.createdAt)}</span>
              </div>
            </button>
          ))}
        </div>
      )}

      {pagination && files.length > 0 ? (
        <Pagination
          page={pagination.page}
          totalPages={pagination.totalPages}
          total={pagination.total}
          limit={pagination.limit}
          onChange={setPage}
        />
      ) : null}

      {lightboxIndex !== null ? (
        <MediaLightbox
          files={files}
          index={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onNavigate={setLightboxIndex}
          onRename={(file) => {
            setLightboxIndex(null);
            fileDialogs.openRename(file);
          }}
          onMove={(file) => {
            setLightboxIndex(null);
            fileDialogs.openMove(file);
          }}
          onDelete={(file) => {
            setLightboxIndex(null);
            fileDialogs.openDelete(file);
          }}
        />
      ) : null}

      {fileDialogs.dialogs}
    </div>
  );
}
