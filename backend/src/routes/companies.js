import {
  createCompany,
  deleteCompany,
  getCompany,
  listCompanies,
  reorderCompanies,
  updateCompany,
} from '../services/companyService.js';
import { assertCompanyAccess, filterByAllowed, getRequestScope } from '../services/accessControlService.js';
import { badRequest } from '../utils/errors.js';
import { optionalString, requireString, toInt } from '../utils/validate.js';

export default async function companyRoutes(fastify) {
  fastify.addHook('preHandler', fastify.authenticate);

  // User biasa hanya menerima perusahaan yang di-assign (admin: semua).
  fastify.get('/', async (request) => {
    const scope = await getRequestScope(request);
    const companies = filterByAllowed(await listCompanies(), scope, (company) => company.id);
    return { companies };
  });

  fastify.get('/:id', async (request) => {
    const id = toInt(request.params.id, { min: 1, required: true, label: 'ID perusahaan' });
    const scope = await getRequestScope(request);
    assertCompanyAccess(scope, id);
    return { company: await getCompany(id) };
  });

  // Membuat perusahaan baru HANYA untuk admin.
  fastify.post('/', { preHandler: [fastify.requireAdmin] }, async (request, reply) => {
    const body = request.body || {};
    const name = requireString(body.name, { label: 'Nama perusahaan', maxLength: 160 });
    const shortName = optionalString(body.shortName, { label: 'Nama singkat', maxLength: 40 });
    const description = optionalString(body.description, { label: 'Deskripsi', maxLength: 500 });
    const company = await createCompany({
      name,
      shortName,
      description,
      actor: request.user?.username || 'admin',
    });
    return reply.code(201).send({ company });
  });

  // PUT /api/companies/reorder — simpan urutan kustom (drag & drop) — admin only.
  fastify.put('/reorder', { preHandler: [fastify.requireAdmin] }, async (request) => {
    const body = request.body || {};
    const companies = await reorderCompanies({
      orderedIds: body.orderedIds,
      items: body.items,
      actor: request.user?.username || 'admin',
    });
    return { ok: true, companies };
  });

  fastify.patch('/:id', { preHandler: [fastify.requireAdmin] }, async (request) => {
    const id = toInt(request.params.id, { min: 1, required: true, label: 'ID perusahaan' });
    const body = request.body || {};
    const payload = { id, actor: request.user?.username || 'admin' };
    if (body.name !== undefined) payload.name = requireString(body.name, { label: 'Nama perusahaan', maxLength: 160 });
    if (body.shortName !== undefined) {
      payload.shortName = optionalString(body.shortName, { label: 'Nama singkat', maxLength: 40 });
    }
    if (body.description !== undefined) {
      payload.description = optionalString(body.description, { label: 'Deskripsi', maxLength: 500 });
    }
    if (body.isActive !== undefined) payload.isActive = Boolean(body.isActive);
    if (
      payload.name === undefined &&
      payload.shortName === undefined &&
      payload.description === undefined &&
      payload.isActive === undefined
    ) {
      throw badRequest('Tidak ada perubahan yang diminta');
    }
    const company = await updateCompany(payload);
    return { company };
  });

  fastify.delete('/:id', { preHandler: [fastify.requireAdmin] }, async (request) => {
    const id = toInt(request.params.id, { min: 1, required: true, label: 'ID perusahaan' });
    const result = await deleteCompany({ id, actor: request.user?.username || 'admin' });
    return { ok: true, ...result };
  });
}

