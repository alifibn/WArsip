import {
  addWhatsappWhitelist,
  createUser,
  deleteUser,
  getUserById,
  listUsers,
  listWhatsappWhitelist,
  removeWhatsappWhitelist,
  updateUser,
} from '../services/accessControlService.js';
import { toInt } from '../utils/validate.js';

/**
 * Endpoint manajemen khusus admin (wajib `requireAdmin`):
 *  - Manajemen user dashboard + checklist perusahaan yang boleh diakses.
 *  - Manajemen whitelist nomor WhatsApp per perusahaan.
 *
 * Semua endpoint di bawah prefix /api/admin.
 */
export default async function adminRoutes(fastify) {
  fastify.addHook('preHandler', fastify.requireAdmin);

  /* -------------------------- Manajemen user -------------------------- */

  fastify.get('/users', async () => ({ users: await listUsers() }));

  fastify.get('/users/:id', async (request) => {
    const id = toInt(request.params.id, { min: 1, required: true, label: 'ID user' });
    return { user: await getUserById(id) };
  });

  fastify.post('/users', async (request, reply) => {
    const body = request.body || {};
    const user = await createUser({
      username: body.username,
      password: body.password,
      fullName: body.fullName,
      role: body.role,
      whatsappNumber: body.whatsappNumber,
      companyIds: body.companyIds,
      isActive: body.isActive === undefined ? true : Boolean(body.isActive),
      actor: request.user?.username || 'admin',
    });
    return reply.code(201).send({ user });
  });

  fastify.put('/users/:id', async (request) => {
    const id = toInt(request.params.id, { min: 1, required: true, label: 'ID user' });
    const body = request.body || {};
    const user = await updateUser({
      id,
      username: body.username,
      password: body.password,
      fullName: body.fullName,
      role: body.role,
      whatsappNumber: body.whatsappNumber,
      companyIds: body.companyIds,
      isActive: body.isActive === undefined ? undefined : Boolean(body.isActive),
      actorId: request.user?.id ?? null,
      actor: request.user?.username || 'admin',
    });
    return { user };
  });

  fastify.delete('/users/:id', async (request) => {
    const id = toInt(request.params.id, { min: 1, required: true, label: 'ID user' });
    const result = await deleteUser({
      id,
      actorId: request.user?.id ?? null,
      actor: request.user?.username || 'admin',
    });
    return { ok: true, ...result };
  });

  /* --------------------- Whitelist WhatsApp per PT -------------------- */

  fastify.get('/whatsapp-whitelist', async (request) => {
    const companyId = request.query?.companyId
      ? toInt(request.query.companyId, { min: 1, label: 'Perusahaan' })
      : null;
    return { whitelist: await listWhatsappWhitelist({ companyId }) };
  });

  fastify.post('/whatsapp-whitelist', async (request, reply) => {
    const body = request.body || {};
    const entry = await addWhatsappWhitelist({
      companyId: body.companyId,
      phoneNumber: body.phoneNumber,
      label: body.label,
      actor: request.user?.username || 'admin',
    });
    return reply.code(201).send({ whitelist: entry });
  });

  fastify.delete('/whatsapp-whitelist/:id', async (request) => {
    const id = toInt(request.params.id, { min: 1, required: true, label: 'ID whitelist' });
    const result = await removeWhatsappWhitelist({ id, actor: request.user?.username || 'admin' });
    return { ok: true, ...result };
  });
}
