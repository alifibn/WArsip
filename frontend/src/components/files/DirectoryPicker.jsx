import { useEffect, useMemo } from 'react';
import { Select } from '../ui/Field';
import { cn } from '../../lib/cn';

export function DirectoryPicker({
  categories = [],
  folders = [],
  categoryId,
  folderId,
  onCategoryChange,
  onFolderChange,
  disabled = false,
  rootLabel = 'Root kategori',
  className,
}) {
  const foldersInCategory = useMemo(() => {
    return folders
      .filter((folder) => String(folder.categoryId) === String(categoryId))
      .sort((a, b) => a.path.localeCompare(b.path, 'id'));
  }, [folders, categoryId]);

  useEffect(() => {
    if (!categoryId && categories.length) onCategoryChange?.(String(categories[0].id));
  }, [categories, categoryId, onCategoryChange]);

  useEffect(() => {
    if (!folderId) return;
    const valid = foldersInCategory.some((folder) => String(folder.id) === String(folderId));
    if (!valid) onFolderChange?.('');
  }, [folderId, foldersInCategory, onFolderChange]);

  const relative = (folder) => folder.path.replace(`/${folder.categoryName}`, '') || '/';

  return (
    <div className={cn('grid gap-3 sm:grid-cols-2', className)}>
      <Select
        label="Kategori"
        value={categoryId ?? ''}
        onChange={(event) => {
          onCategoryChange?.(event.target.value);
          onFolderChange?.('');
        }}
        disabled={disabled}
      >
        <option value="" disabled>
          Pilih kategori…
        </option>
        {categories.map((category) => (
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
