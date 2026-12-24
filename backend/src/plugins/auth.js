import bcrypt from 'bcryptjs';
import { AUTH_COOKIE, env } from '../config/env.js';

let adminPasswordHash = env.adminPasswordHash || null;
if (!adminPasswordHash) {
  if (!env.adminPassword) {
    console.warn('[auth] ADMIN_PASSWORD / ADMIN_PASSWORD_HASH belum diatur — login admin tidak akan berhasil.');
  } else {
    adminPasswordHash = bcrypt.hashSync(env.adminPassword, 10);
  }
}

export function verifyAdminCredentials(username, password) {
  const usernameOk = String(username || '').trim() === env.adminUsername;
  let passwordOk = false;
  if (adminPasswordHash) {
    try {
      passwordOk = bcrypt.compareSync(String(password || ''), adminPasswordHash);
    } catch {
      passwordOk = false;
    }
  }
  return usernameOk && passwordOk;
}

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
