import { useEffect, useMemo } from 'react';
import { Select } from '../ui/Field';
import { cn } from '../../lib/cn';

/**
 * Pemilih tujuan arsip bertingkat: Perusahaan → Kategori → Folder.
 * Daftar kategori otomatis terfilter sesuai perusahaan yang dipilih.
 */
export function DirectoryPicker({
  companies = [],
  categories = [],
  folders = [],
  companyId,
  categoryId,
  folderId,
  onCompanyChange,
  onCategoryChange,
  onFolderChange,
  showCompany = false,
  disabled = false,
  rootLabel = 'Root kategori',
  className,
}) {
  const companyValue = companyId ?? '';

  const categoriesInCompany = useMemo(() => {
    return categories
      .filter((category) => !companyValue || String(category.companyId) === String(companyValue))
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  }, [categories, companyValue]);

  const foldersInCategory = useMemo(() => {
    return folders
      .filter((folder) => String(folder.categoryId) === String(categoryId))
      .sort((a, b) => a.path.localeCompare(b.path, 'id'));
  }, [folders, categoryId]);

  // Pilih kategori pertama yang tersedia setelah perusahaan dipilih.
  useEffect(() => {
    if (showCompany && !companyValue) return;
    if (categoryId) return;
    if (categoriesInCompany.length) onCategoryChange?.(String(categoriesInCompany[0].id));
  }, [showCompany, companyValue, categoriesInCompany, categoryId, onCategoryChange]);

  // Bersihkan pilihan yang tidak lagi valid setelah filter berubah.
  useEffect(() => {
    if (!categoryId) return;
    const valid = categoriesInCompany.some((category) => String(category.id) === String(categoryId));
    if (!valid) {
      onCategoryChange?.('');
      onFolderChange?.('');
    }
  }, [categoryId, categoriesInCompany, onCategoryChange, onFolderChange]);

  useEffect(() => {
    if (!folderId) return;
    const valid = foldersInCategory.some((folder) => String(folder.id) === String(folderId));
    if (!valid) onFolderChange?.('');
  }, [folderId, foldersInCategory, onFolderChange]);

  const relative = (folder) => {
    const prefix = `/${folder.categoryName}`;
    return folder.path.includes(prefix) ? folder.path.replace(prefix, '') || '/' : folder.path;
  };

  return (
    <div className={cn('grid gap-3', showCompany ? 'sm:grid-cols-3' : 'sm:grid-cols-2', className)}>
      {showCompany ? (
        <Select
          label="Perusahaan"
          value={companyValue}
          onChange={(event) => {
            onCompanyChange?.(event.target.value);
            onCategoryChange?.('');
            onFolderChange?.('');
          }}
          disabled={disabled}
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
      ) : null}

      <Select
        label="Kategori"
        value={categoryId ?? ''}
        onChange={(event) => {
          onCategoryChange?.(event.target.value);
          onFolderChange?.('');
        }}
        disabled={disabled || (showCompany && !companyValue)}
      >
        <option value="" disabled>
          {showCompany && !companyValue ? 'Pilih perusahaan dulu…' : 'Pilih kategori…'}
        </option>
        {categoriesInCompany.map((category) => (
          <option key={category.id} value={category.id}>
            {category.name}
          </option>
        ))}
      </Select>

      <Select
        label="Folder"
        value={folderId ?? ''}
        onChange={(event) => onFolderChange?.(event.target.value)}
        disabled={disabled || !categoryId}
      >
        <option value="">{rootLabel}</option>
        {foldersInCategory.map((folder) => (
          <option key={folder.id} value={folder.id}>
            {relative(folder)}
          </option>
        ))}
      </Select>
    </div>
  );
}
