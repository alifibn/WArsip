import { AUTH_COOKIE, env } from '../config/env.js';
import { queryOne } from '../db/pool.js';
import { verifyAdminCredentials } from '../services/adminAuthService.js';

export { verifyAdminCredentials };

/**
 * Muat ulang user dari MySQL berdasarkan payload JWT.
 * Penting: role, status aktif, dan keanggotaan perusahaan SELALU dibaca dari
 * database (bukan dari token) agar perubahan admin langsung berlaku.
 */
export async function resolveSessionUser(payload) {
  if (!payload) return null;
  try {
    const row = payload.id
      ? await queryOne(
          `SELECT id, username, full_name, role, whatsapp_number, is_active
             FROM users WHERE id = ?`,
          [Number(payload.id)],
        )
      : await queryOne(
          `SELECT id, username, full_name, role, whatsapp_number, is_active
             FROM users WHERE username = ?`,
          [payload.username],
        );

    if (row) {
      if (!Number(row.is_active)) return null;
      return {
        id: row.id,
        username: row.username,
        fullName: row.full_name ?? row.username,
        role: row.role === 'admin' ? 'admin' : 'user',
        whatsappNumber: row.whatsapp_number ?? null,
      };
    }

    // Akun bootstrap .env sebelum tercatat di MySQL (id null di token).
    if (!payload.id && payload.role === 'admin' && payload.username === env.adminUsername) {
      return {
        id: null,
        username: payload.username,
        fullName: 'Administrator',
        role: 'admin',
        whatsappNumber: null,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function registerAuth(fastify, jwtPlugin) {
  await fastify.register(jwtPlugin, {
    secret: env.jwtSecret,
    sign: { expiresIn: env.jwtExpiresIn },
    cookie: { cookieName: AUTH_COOKIE, signed: false },
  });

  /** Semua user yang sudah login (admin maupun user biasa). */
  fastify.decorate('authenticate', async function authenticate(request, reply) {
    let payload = null;
    try {
      payload = await request.jwtVerify();
    } catch {
      return reply.code(401).send({ error: 'Sesi tidak valid atau sudah berakhir', code: 'UNAUTHORIZED' });
    }

    const user = await resolveSessionUser(payload);
    if (!user) {
      reply.clearCookie?.(AUTH_COOKIE, { path: '/' });
      return reply
        .code(401)
        .send({ error: 'Sesi tidak valid atau akun dinonaktifkan. Silakan login kembali.', code: 'UNAUTHORIZED' });
    }

    request.user = user;
    request.accessScope = null;
    return undefined;
  });

  /** Hanya role 'admin' (manajemen user, whitelist WA, pengaturan sistem, QR WhatsApp). */
  fastify.decorate('requireAdmin', async function requireAdmin(request, reply) {
    if (!request.user) await fastify.authenticate(request, reply);
    if (reply.sent || !request.user) return reply;
    if (request.user.role !== 'admin') {
      return reply
        .code(403)
        .send({ error: 'Akses ditolak. Fitur ini hanya untuk admin WArsip.', code: 'FORBIDDEN' });
    }
    return undefined;
  });
}

