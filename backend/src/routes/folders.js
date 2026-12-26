import {
  createFolder,
  deleteFolder,
  loadDirectoryIndex,
  moveFolder,
  reorderFolders,
  updateFolder,
} from '../services/folderService.js';
import { assertCompanyAccess, filterByAllowed, getRequestScope } from '../services/accessControlService.js';
import { badRequest } from '../utils/errors.js';
import { requireString, toInt } from '../utils/validate.js';

function optionalId(value, label) {
  if (value === null || value === undefined || value === '') return null;
  return toInt(value, { min: 1, label });
}

/** Ambil ID folder dari payload reorder ({ orderedIds } atau { items }). */
function collectFolderIds(body = {}) {
  const fromList = Array.isArray(body.orderedIds) ? body.orderedIds : [];
  const fromItems = Array.isArray(body.items) ? body.items.map((item) => item?.id) : [];
  return [...fromList, ...fromItems]
    .map((value) => Number(value))
    .filter((value) => Number.isInteger(value) && value > 0);
}

export default async function folderRoutes(fastify) {
  fastify.addHook('preHandler', fastify.authenticate);

  // Daftar folder datar (untuk dropdown & modal pindah) — difilter per akses user.
  fastify.get('/', async (request) => {
    const scope = await getRequestScope(request);
    const companyId = request.query?.companyId
      ? toInt(request.query.companyId, { min: 1, label: 'Perusahaan' })
      : null;
    if (companyId) assertCompanyAccess(scope, companyId);
    const index = await loadDirectoryIndex();
    const folders = filterByAllowed(
      [...index.entries.values()].filter((entry) => !companyId || entry.companyId === companyId),
      scope,
      (entry) => entry.companyId,
    )
      .map((entry) => ({
        id: entry.id,
        name: entry.name,
        companyId: entry.companyId,
        companyName: entry.companyName,
        categoryId: entry.categoryId,
        categoryName: entry.categoryName,
        parentId: entry.parentId ?? null,
        path: entry.path,
        depth: entry.depth,
      }))
      .sort((a, b) => a.path.localeCompare(b.path, 'id'));
    return { folders };
  });

  fastify.post('/', async (request, reply) => {
    const body = request.body || {};
    const scope = await getRequestScope(request);
    const categoryId = toInt(body.categoryId, { min: 1, required: true, label: 'Kategori' });
    const parentId = optionalId(body.parentId, 'Folder induk');
    const name = requireString(body.name, { label: 'Nama folder', maxLength: 80 });

    const index = await loadDirectoryIndex();
    assertCompanyAccess(scope, index.getCategory(categoryId).company.id);
    if (parentId) assertCompanyAccess(scope, index.getFolder(parentId).companyId);

    const folder = await createFolder({
      categoryId,
      parentId,
      name,
      actor: request.user?.username || 'admin',
    });
    return reply.code(201).send({ folder });
  });

  // PUT /api/folders/reorder — urutkan saudara (siblings) pada level mana pun
  fastify.put('/reorder', async (request) => {
    const body = request.body || {};
    const scope = await getRequestScope(request);
    const categoryId = body.categoryId ? toInt(body.categoryId, { min: 1, label: 'Kategori' }) : null;
    const parentId = body.parentId ? toInt(body.parentId, { min: 1, label: 'Folder induk' }) : null;

    const ids = collectFolderIds(body);
    if (ids.length) {
      const index = await loadDirectoryIndex();
      for (const folderId of ids) assertCompanyAccess(scope, index.getFolder(folderId).companyId);
    }

    return reorderFolders({
      orderedIds: body.orderedIds,
      items: body.items,
      categoryId,
      parentId,
      actor: request.user?.username || 'admin',
    });
  });

  fastify.patch('/:id', async (request) => {
    const id = toInt(request.params.id, { min: 1, required: true, label: 'ID folder' });
    const body = request.body || {};
    const scope = await getRequestScope(request);
    const index = await loadDirectoryIndex();
    assertCompanyAccess(scope, index.getFolder(id).companyId);

    let folder = null;

    if (body.name !== undefined) {
      folder = await updateFolder({
        id,
        name: requireString(body.name, { label: 'Nama folder', maxLength: 80 }),
        actor: request.user?.username || 'admin',
      });
    }
    if (body.targetCategoryId !== undefined || body.targetParentId !== undefined) {
      const current = index.getFolder(id);
      const targetCategoryId =
        body.targetCategoryId !== undefined
          ? toInt(body.targetCategoryId, { min: 1, required: true, label: 'Kategori tujuan' })
          : current.categoryId;
      const targetParentId = optionalId(body.targetParentId, 'Folder tujuan');

      // Validasi perusahaan ASAL & TUJUAN sama-sama milik user (admin bebas).
      assertCompanyAccess(scope, index.getCategory(targetCategoryId).company.id);
      if (targetParentId) assertCompanyAccess(scope, index.getFolder(targetParentId).companyId);

      folder = await moveFolder({
        id,
        targetCategoryId,
        targetParentId,
        actor: request.user?.username || 'admin',
      });
    }
    if (!folder) throw badRequest('Tidak ada perubahan yang diminta');
    return { folder };
  });

  fastify.delete('/:id', async (request) => {
    const id = toInt(request.params.id, { min: 1, required: true, label: 'ID folder' });
    const scope = await getRequestScope(request);
    const index = await loadDirectoryIndex();
    assertCompanyAccess(scope, index.getFolder(id).companyId);

    const result = await deleteFolder({ id, actor: request.user?.username || 'admin' });
    return { ok: true, ...result };
  });
}

