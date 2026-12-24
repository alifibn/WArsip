import {
  createCompany,
  deleteCompany,
  getCompany,
  listCompanies,
  reorderCompanies,
  updateCompany,
} from '../services/companyService.js';
import { badRequest } from '../utils/errors.js';
import { optionalString, requireString, toInt } from '../utils/validate.js';

export default async function companyRoutes(fastify) {
  fastify.addHook('preHandler', fastify.authenticate);

  fastify.get('/', async () => ({ companies: await listCompanies() }));

  fastify.get('/:id', async (request) => {
    const id = toInt(request.params.id, { min: 1, required: true, label: 'ID perusahaan' });
    return { company: await getCompany(id) };
  });

  fastify.post('/', async (request, reply) => {
    const body = request.body || {};
    const name = requireString(body.name, { label: 'Nama perusahaan', maxLength: 160 });
    const shortName = optionalString(body.shortName, { label: 'Nama singkat', maxLength: 40 });
    const description = optionalString(body.description, { label: 'Deskripsi', maxLength: 500 });
    const company = await createCompany({ name, shortName, description, actor: 'admin' });
    return reply.code(201).send({ company });
  });

  // PUT /api/companies/reorder — simpan urutan kustom (drag & drop)
  fastify.put('/reorder', async (request) => {
    const body = request.body || {};
    const companies = await reorderCompanies({
      orderedIds: body.orderedIds,
      items: body.items,
      actor: 'admin',
    });
    return { ok: true, companies };
  });

  fastify.patch('/:id', async (request) => {
    const id = toInt(request.params.id, { min: 1, required: true, label: 'ID perusahaan' });
    const body = request.body || {};
    const payload = { id, actor: 'admin' };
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

  fastify.delete('/:id', async (request) => {
    const id = toInt(request.params.id, { min: 1, required: true, label: 'ID perusahaan' });
    const result = await deleteCompany({ id, actor: 'admin' });
    return { ok: true, ...result };
  });
}
