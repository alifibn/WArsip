import { AUTH_COOKIE, env } from '../config/env.js';
import { verifyAdminCredentials } from '../plugins/auth.js';
import { badRequest, unauthorized } from '../utils/errors.js';
import { changeAdminPassword } from '../services/adminAuthService.js';

/** Login single admin (kredensial di MySQL, bootstrap dari .env) — tanpa registrasi publik. */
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
      const valid = await verifyAdminCredentials(username, password);
      if (!valid) {
        await new Promise((resolve) => setTimeout(resolve, 350));
        throw unauthorized('Username atau password salah');
      }

      const token = fastify.jwt.sign({ username: env.adminUsername, role: 'admin' });
      const decoded = fastify.jwt.decode(token) || {};
      const maxAge = decoded.exp ? Math.max(60, decoded.exp - Math.floor(Date.now() / 1000)) : 7 * 24 * 60 * 60;
      reply.setCookie(AUTH_COOKIE, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.cookieSecure,
        path: '/',
        maxAge,
      });
      return { admin: { username: env.adminUsername } };
    },
  );

  // Cek sesi bersifat opsional: 200 { admin: null } bila belum login (menghindari noise 401 di console).
  fastify.get('/me', async (request) => {
    try {
      await request.jwtVerify();
      return { admin: { username: request.user.username } };
    } catch {
      return { admin: null };
    }
  });

  // Ubah password admin (butuh sesi login). Hash baru disimpan di MySQL.
  fastify.patch(
    '/password',
    { preHandler: [fastify.authenticate], config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (request) => {
      const body = request.body || {};
      return changeAdminPassword({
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
