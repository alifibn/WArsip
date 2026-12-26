import { AUTH_COOKIE, env } from '../config/env.js';
import { authenticateUser, changePasswordForUser, serializeSessionUser } from '../services/adminAuthService.js';
import { resolveSessionUser } from '../plugins/auth.js';
import { badRequest, unauthorized } from '../utils/errors.js';

/** Login multi-user (admin & user biasa) — tanpa registrasi publik. */
export default async function authRoutes(fastify) {
  fastify.post(
    '/login',
    { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const body = request.body || {};
      const { username, password } = body;
      if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
        throw badRequest('Username dan password wajib diisi');
      }

      const user = await authenticateUser(username, password);
      if (!user) {
        await new Promise((resolve) => setTimeout(resolve, 350));
        throw unauthorized('Username atau password salah');
      }

      // Payload JWT memuat id, username, role & nama lengkap. Data izin perusahaan
      // tetap dibaca ulang dari MySQL pada setiap request (lihat plugins/auth.js).
      const session = serializeSessionUser(user);
      const token = fastify.jwt.sign({
        id: session.id,
        username: session.username,
        role: session.role,
        full_name: session.fullName,
      });
      const decoded = fastify.jwt.decode(token) || {};
      const maxAge = decoded.exp ? Math.max(60, decoded.exp - Math.floor(Date.now() / 1000)) : 7 * 24 * 60 * 60;
      reply.setCookie(AUTH_COOKIE, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.cookieSecure,
        path: '/',
        maxAge,
      });
      return { admin: session };
    },
  );

  // Cek sesi bersifat opsional: 200 { admin: null } bila belum login (menghindari noise 401 di console).
  fastify.get('/me', async (request) => {
    try {
      const payload = await request.jwtVerify();
      const user = await resolveSessionUser(payload);
      return { admin: user ? serializeSessionUser(user) : null };
    } catch {
      return { admin: null };
    }
  });

  // Ubah password milik akun yang sedang login (admin maupun user biasa).
  fastify.patch(
    '/password',
    { preHandler: [fastify.authenticate], config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (request) => {
      const body = request.body || {};
      return changePasswordForUser({
        userId: request.user?.id ?? null,
        username: request.user?.username || 'admin',
        currentPassword: body.currentPassword,
        newPassword: body.newPassword,
        actor: request.user?.username || 'admin',
      });
    },
  );

  fastify.post('/logout', async (request, reply) => {
    reply.clearCookie(AUTH_COOKIE, { path: '/' });
    return { ok: true };
  });
}

