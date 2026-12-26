import { query } from '../db/pool.js';
import {
  createCategory,
  deleteCategory,
  loadDirectoryIndex,
  reorderCategories,
  updateCategory,
} from '../services/folderService.js';
import { assertCompanyAccess, filterByAllowed, getRequestScope } from '../services/accessControlService.js';
import { badRequest } from '../utils/errors.js';
import { optionalString, requireString, serializeDate, toInt } from '../utils/validate.js';

/** Ambil ID kategori dari payload reorder ({ orderedIds } atau { items }). */
function collectCategoryIds(body = {}) {
  const fromList = Array.isArray(body.orderedIds) ? body.orderedIds : [];
  const fromItems = Array.isArray(body.items) ? body.items.map((item) => item?.id) : [];
  return [...fromList, ...fromItems]
    .map((value) => Number(value))
    .filter((value) => Number.isInteger(value) && value > 0);
}

export default async function categoryRoutes(fastify) {
  fastify.addHook('preHandler', fastify.authenticate);

  fastify.get('/', async (request) => {
    const scope = await getRequestScope(request);
    const companyId = request.query?.companyId
      ? toInt(request.query.companyId, { min: 1, label: 'Perusahaan' })
      : null;
    if (companyId) assertCompanyAccess(scope, companyId);

    const [index, fileAgg] = await Promise.all([
      loadDirectoryIndex(),
      query(
        `SELECT category_id, COUNT(*) AS files, COALESCE(SUM(size_bytes), 0) AS total_size
         FROM files GROUP BY category_id`,
      ),
    ]);
    const fileByCategory = new Map(fileAgg.map((row) => [row.category_id, row]));
    const folderCount = new Map();
    for (const folder of index.folders) {
      folderCount.set(folder.categoryId, (folderCount.get(folder.categoryId) || 0) + 1);
    }

    const categories = filterByAllowed(
      index.categories.filter((category) => !companyId || category.companyId === companyId),
      scope,
      (category) => category.companyId,
    ).map((category) => {
      const company = index.companyById.get(category.companyId);
      return {
        id: category.id,
        companyId: category.companyId,
        companyName: company?.name ?? '',
        companySlug: company?.slug ?? '',
        name: category.name,
        slug: category.slug,
        description: category.description ?? null,
        path: `/${company?.name ?? ''}/${category.name}`,
        folderCount: folderCount.get(category.id) || 0,
        fileCount: Number(fileByCategory.get(category.id)?.files || 0),
        totalSize: Number(fileByCategory.get(category.id)?.total_size || 0),
        createdAt: serializeDate(category.createdAt),
      };
    });

    return { categories };
  });

  fastify.post('/', async (request, reply) => {
    const body = request.body || {};
    const scope = await getRequestScope(request);
    const companyId = toInt(body.companyId, { min: 1, required: true, label: 'Perusahaan' });
    assertCompanyAccess(scope, companyId);
    const name = requireString(body.name, { label: 'Nama kategori', maxLength: 80 });
    const description = optionalString(body.description, { label: 'Deskripsi', maxLength: 255 });
    const category = await createCategory({
      companyId,
      name,
      description,
      actor: request.user?.username || 'admin',
    });
    return reply.code(201).send({ category });
  });

  // PUT /api/categories/reorder — urutkan kategori dalam satu perusahaan
  fastify.put('/reorder', async (request) => {
    const body = request.body || {};
    const scope = await getRequestScope(request);
    const companyId = body.companyId ? toInt(body.companyId, { min: 1, label: 'Perusahaan' }) : null;
    if (companyId) assertCompanyAccess(scope, companyId);

    const ids = collectCategoryIds(body);
    if (ids.length) {
      const index = await loadDirectoryIndex();
      for (const categoryId of ids) assertCompanyAccess(scope, index.getCategory(categoryId).company.id);
    }

    const result = await reorderCategories({
      companyId,
      orderedIds: body.orderedIds,
      items: body.items,
      actor: request.user?.username || 'admin',
    });
    return result;
  });

  fastify.patch('/:id', async (request) => {
    const id = toInt(request.params.id, { min: 1, required: true, label: 'ID kategori' });
    const body = request.body || {};
    const scope = await getRequestScope(request);
    const index = await loadDirectoryIndex();
    assertCompanyAccess(scope, index.getCategory(id).company.id);

    const payload = { id, actor: request.user?.username || 'admin' };
    if (body.name !== undefined) payload.name = requireString(body.name, { label: 'Nama kategori', maxLength: 80 });
    if (body.description !== undefined) payload.description = optionalString(body.description, { maxLength: 255 });
    if (payload.name === undefined && payload.description === undefined) {
      throw badRequest('Tidak ada perubahan yang diminta');
    }
    const category = await updateCategory(payload);
    return { category };
  });

  fastify.delete('/:id', async (request) => {
    const id = toInt(request.params.id, { min: 1, required: true, label: 'ID kategori' });
    const scope = await getRequestScope(request);
    const index = await loadDirectoryIndex();
    assertCompanyAccess(scope, index.getCategory(id).company.id);

    const result = await deleteCategory({ id, actor: request.user?.username || 'admin' });
    return { ok: true, ...result };
  });
}

