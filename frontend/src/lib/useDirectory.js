import { useApiQuery } from './useApi';

/** Kategori & folder (flat) untuk picker, filter, dan form. */
export function useDirectory() {
  const categoriesQuery = useApiQuery('/categories');
  const foldersQuery = useApiQuery('/folders');

  const categories = categoriesQuery.data?.categories ?? [];
  const folders = foldersQuery.data?.folders ?? [];

  const refreshAll = async () => {
    await Promise.all([categoriesQuery.refresh({ silent: true }), foldersQuery.refresh({ silent: true })]);
  };

  return {
    categories,
    folders,
    loading: categoriesQuery.loading || foldersQuery.loading,
    error: categoriesQuery.error || foldersQuery.error,
    refreshAll,
    refreshCategories: categoriesQuery.refresh,
    refreshFolders: foldersQuery.refresh,
  };
}
