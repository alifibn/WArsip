import {
  createFolder,
  deleteFolder,
  loadDirectoryIndex,
  moveFolder,
  reorderFolders,
  updateFolder,
} from '../services/folderService.js';
import { badRequest } from '../utils/errors.js';
import { requireString, toInt } from '../utils/validate.js';

function optionalId(value, label) {
  if (value === null || value === undefined || value === '') return null;
  return toInt(value, { min: 1, label });
}

export default async function folderRoutes(fastify) {
  fastify.addHook('preHandler', fastify.authenticate);

  // Daftar folder datar (untuk dropdown & modal pindah)
  fastify.get('/', async (request) => {
    const companyId = request.query?.companyId
      ? toInt(request.query.companyId, { min: 1, label: 'Perusahaan' })
      : null;
    const index = await loadDirectoryIndex();
    const folders = [...index.entries.values()]
      .filter((entry) => !companyId || entry.companyId === companyId)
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
    const categoryId = toInt(body.categoryId, { min: 1, required: true, label: 'Kategori' });
    const parentId = optionalId(body.parentId, 'Folder induk');
    const name = requireString(body.name, { label: 'Nama folder', maxLength: 80 });
    const folder = await createFolder({ categoryId, parentId, name, actor: 'admin' });
    return reply.code(201).send({ folder });
  });

  // PUT /api/folders/reorder — urutkan saudara (siblings) pada level mana pun
  fastify.put('/reorder', async (request) => {
    const body = request.body || {};
    const categoryId = body.categoryId ? toInt(body.categoryId, { min: 1, label: 'Kategori' }) : null;
    const parentId = body.parentId ? toInt(body.parentId, { min: 1, label: 'Folder induk' }) : null;
    return reorderFolders({
      orderedIds: body.orderedIds,
      items: body.items,
      categoryId,
      parentId,
      actor: 'admin',
    });
  });

  fastify.patch('/:id', async (request) => {
    const id = toInt(request.params.id, { min: 1, required: true, label: 'ID folder' });
    const body = request.body || {};
    let folder = null;

    if (body.name !== undefined) {
      folder = await updateFolder({
        id,
        name: requireString(body.name, { label: 'Nama folder', maxLength: 80 }),
        actor: 'admin',
      });
    }
    if (body.targetCategoryId !== undefined || body.targetParentId !== undefined) {
      const current = (await loadDirectoryIndex()).getFolder(id);
      const targetCategoryId =
        body.targetCategoryId !== undefined
          ? toInt(body.targetCategoryId, { min: 1, required: true, label: 'Kategori tujuan' })
          : current.categoryId;
      const targetParentId = optionalId(body.targetParentId, 'Folder tujuan');
      folder = await moveFolder({ id, targetCategoryId, targetParentId, actor: 'admin' });
    }
    if (!folder) throw badRequest('Tidak ada perubahan yang diminta');
    return { folder };
  });

  fastify.delete('/:id', async (request) => {
    const id = toInt(request.params.id, { min: 1, required: true, label: 'ID folder' });
    const result = await deleteFolder({ id, actor: 'admin' });
    return { ok: true, ...result };
  });
}
