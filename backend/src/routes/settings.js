import { logActivity } from '../services/activityService.js';
import { changePasswordForUser } from '../services/adminAuthService.js';
import { getSettingsMap, updateSettings } from '../services/settingsService.js';

function toBotPayload(map) {
  return {
    botName: map.bot_name,
    welcomeMessage: map.welcome_message,
    sessionTimeoutSeconds: Number(map.session_timeout_seconds),
    maxFileSizeMb: Number(map.max_file_size_mb),
  };
}

export default async function settingsRoutes(fastify) {
  fastify.addHook('preHandler', fastify.authenticate);

  // Konfigurasi bot bersifat baca-saja untuk semua user (dipakai halaman Unggah).
  fastify.get('/', async () => {
    const map = await getSettingsMap();
    return { bot: toBotPayload(map) };
  });

  // Mengubah pengaturan GLOBAL bot WhatsApp hanya untuk admin.
  fastify.put('/', { preHandler: [fastify.requireAdmin] }, async (request) => {
    const body = request.body || {};
    const patch = {};
    if (body.botName !== undefined) patch.bot_name = body.botName;
    if (body.welcomeMessage !== undefined) patch.welcome_message = body.welcomeMessage;
    if (body.sessionTimeoutSeconds !== undefined) patch.session_timeout_seconds = body.sessionTimeoutSeconds;
    if (body.maxFileSizeMb !== undefined) patch.max_file_size_mb = body.maxFileSizeMb;

    const map = await updateSettings(patch);
    await logActivity({
      type: 'settings_updated',
      title: 'Pengaturan bot & sistem diperbarui',
      description: `Bot: ${map.bot_name} · Timeout: ${map.session_timeout_seconds}s · Maks: ${map.max_file_size_mb} MB`,
      actor: request.user?.username || 'admin',
    });
    return { bot: toBotPayload(map) };
  });

  // Ubah password akun sendiri (admin maupun user biasa).
  fastify.put('/password', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request) => {
    const body = request.body || {};
    const result = await changePasswordForUser({
      userId: request.user?.id ?? null,
      username: request.user?.username || 'admin',
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
      actor: request.user?.username || 'admin',
    });
    return result;
  });
}

