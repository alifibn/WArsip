import {
  MAX_WHATSAPP_NUMBERS_PER_USER,
  addUserWhatsappNumber,
  deleteUserWhatsappNumber,
  listUserWhatsappNumbers,
} from '../services/accessControlService.js';
import { badRequest } from '../utils/errors.js';
import { toInt } from '../utils/validate.js';

/**
 * Endpoint "Pengaturan Akun" milik user yang sedang login (semua role).
 * Hanya menyentuh data milik `request.user.id` — tidak ada akses lintas user.
 */
export default async function accountRoutes(fastify) {
  fastify.addHook('preHandler', fastify.authenticate);

  const requirePersistedUser = (request) => {
    if (!request.user?.id) {
      throw badRequest('Akun ini belum tercatat di database. Login ulang setelah backend menyiapkan akun admin.');
    }
    return Number(request.user.id);
  };

  // GET /api/account/whatsapp-numbers — daftar nomor sendiri + kuota used/limit.
  fastify.get('/whatsapp-numbers', async (request) => {
    if (!request.user?.id) {
      return { numbers: [], used: 0, limit: MAX_WHATSAPP_NUMBERS_PER_USER };
    }
    return listUserWhatsappNumbers(request.user.id);
  });

  // POST /api/account/whatsapp-numbers — tambah nomor (maks 5, unik antar akun).
  fastify.post('/whatsapp-numbers', async (request, reply) => {
    const userId = requirePersistedUser(request);
    const body = request.body || {};
    const result = await addUserWhatsappNumber({
      userId,
      phoneNumber: body.phoneNumber,
      label: body.label,
      actor: request.user?.username || 'user',
    });
    return reply.code(201).send(result);
  });

  // DELETE /api/account/whatsapp-numbers/:id — hapus nomor milik sendiri.
  fastify.delete('/whatsapp-numbers/:id', async (request) => {
    const userId = requirePersistedUser(request);
    const id = toInt(request.params.id, { min: 1, required: true, label: 'ID nomor WhatsApp' });
    return deleteUserWhatsappNumber({
      userId,
      id,
      actor: request.user?.username || 'user',
    });
  });
}
