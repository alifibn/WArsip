import { logActivity } from '../services/activityService.js';
import { changeAdminPassword } from '../services/adminAuthService.js';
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

  fastify.get('/', async () => {
    const map = await getSettingsMap();
    return { bot: toBotPayload(map) };
  });

  fastify.put('/', async (request) => {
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

  // Ubah password admin — verifikasi bcrypt terhadap hash di MySQL, lalu simpan hash baru.
  fastify.put('/password', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request) => {
    const body = request.body || {};
    const result = await changeAdminPassword({
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
      actor: request.user?.username || 'admin',
    });
    return result;
  });
}
