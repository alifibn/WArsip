import { AUTH_COOKIE, env } from '../config/env.js';
import { verifyAdminCredentials } from '../plugins/auth.js';
import { badRequest, unauthorized } from '../utils/errors.js';

/** Login single admin (dibaca dari .env) — tanpa registrasi publik. */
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
      if (!verifyAdminCredentials(username, password)) {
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

  fastify.get('/me', { preHandler: [fastify.authenticate] }, async (request) => ({
    admin: { username: request.user.username },
  }));

  fastify.post('/logout', async (request, reply) => {
    reply.clearCookie(AUTH_COOKIE, { path: '/' });
    return { ok: true };
  });
}
