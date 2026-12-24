import { useApiQuery } from './useApi';

/** Perusahaan, kategori & folder (flat) untuk picker, filter, dan form. */
export function useDirectory() {
  const companiesQuery = useApiQuery('/companies');
  const categoriesQuery = useApiQuery('/categories');
  const foldersQuery = useApiQuery('/folders');

  const companies = companiesQuery.data?.companies ?? [];
  const categories = categoriesQuery.data?.categories ?? [];
  const folders = foldersQuery.data?.folders ?? [];

  const refreshAll = async () => {
    await Promise.all([
      companiesQuery.refresh({ silent: true }),
      categoriesQuery.refresh({ silent: true }),
      foldersQuery.refresh({ silent: true }),
    ]);
  };

  return {
    companies,
    categories,
    folders,
    loading: companiesQuery.loading || categoriesQuery.loading || foldersQuery.loading,
    error: companiesQuery.error || categoriesQuery.error || foldersQuery.error,
    refreshAll,
    refreshCompanies: companiesQuery.refresh,
    refreshCategories: categoriesQuery.refresh,
    refreshFolders: foldersQuery.refresh,
  };
}
