import { AUTH_COOKIE, env } from '../config/env.js';
import { verifyAdminCredentials } from '../services/adminAuthService.js';

export { verifyAdminCredentials };

export async function registerAuth(fastify, jwtPlugin) {
  await fastify.register(jwtPlugin, {
    secret: env.jwtSecret,
    sign: { expiresIn: env.jwtExpiresIn },
    cookie: { cookieName: AUTH_COOKIE, signed: false },
  });

  fastify.decorate('authenticate', async function authenticate(request, reply) {
    try {
      await request.jwtVerify();
    } catch {
      return reply.code(401).send({ error: 'Sesi tidak valid atau sudah berakhir', code: 'UNAUTHORIZED' });
    }
  });
}
