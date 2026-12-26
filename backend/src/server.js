import Fastify from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import multipart from '@fastify/multipart';
import { corsOrigins, env } from './config/env.js';
import { ensureAccessControlSchema, ensureArchiveSchema, ensureWhatsAppSchema } from './db/migrate.js';
import { closePool, pingDatabase } from './db/pool.js';
import { registerAuth } from './plugins/auth.js';
import { closeSocket, initSocket } from './realtime/socket.js';
import registerRoutes from './routes/index.js';
import { ensureAdminBootstrap } from './services/adminAuthService.js';
import { initWhatsApp, shutdownWhatsApp } from './services/whatsapp/waManager.js';
import { HttpError } from './utils/errors.js';
import { ensureStorageDirs } from './utils/paths.js';

async function buildServer() {
  const fastify = Fastify({
    // Di belakang Nginx + Cloudflare: X-Forwarded-* dipakai untuk IP & protokol asli.
    trustProxy: env.trustProxy,
    logger: env.isProd
      ? { level: env.logLevel }
      : {
          level: env.logLevel,
          transport: {
            target: 'pino-pretty',
            options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
          },
        },
    bodyLimit: 2 * 1024 * 1024,
  });

  await fastify.register(cors, {
    origin: corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });
  await fastify.register(cookie);
  // Batas global longgar; batas riil diterapkan per-request dari pengaturan bot.
  await fastify.register(multipart, { limits: { fileSize: 500 * 1024 * 1024, files: 4 } });
  await fastify.register(rateLimit, { global: false });

  await registerAuth(fastify, jwt);

  fastify.setErrorHandler((error, request, reply) => {
    if (error instanceof HttpError) {
      return reply.code(error.statusCode).send({ error: error.message, code: error.code });
    }
    if (error.validation) {
      return reply.code(400).send({ error: 'Permintaan tidak valid', code: 'VALIDATION' });
    }
    if (error.statusCode === 429) {
      return reply.code(429).send({ error: 'Terlalu banyak percobaan. Coba lagi sebentar.', code: 'RATE_LIMITED' });
    }
    if (error.statusCode && error.statusCode >= 400 && error.statusCode < 500) {
      return reply
        .code(error.statusCode)
        .send({ error: error.message || 'Permintaan tidak valid', code: 'BAD_REQUEST' });
    }
    request.log.error(error);
    return reply.code(500).send({ error: 'Terjadi kesalahan di server', code: 'INTERNAL_ERROR' });
  });

  fastify.setNotFoundHandler((request, reply) => {
    reply.code(404).send({ error: 'Endpoint tidak ditemukan', code: 'NOT_FOUND' });
  });

  await fastify.register(registerRoutes, { prefix: '/api' });
  return fastify;
}

async function main() {
  ensureStorageDirs();
  const fastify = await buildServer();

  const dbPing = await pingDatabase();
  if (!dbPing.ok) {
    fastify.log.warn(
      `MySQL belum dapat dihubungi (${dbPing.error || 'unknown'}). Jalankan MySQL lalu impor database/schema.sql.`,
    );
  } else {
    await ensureAdminBootstrap();
    // Jamin tabel riwayat chat WhatsApp selalu tersedia sebelum bot jalan.
    // Operasi ini ADITIF & idempoten — tidak pernah DROP/TRUNCATE riwayat.
    try {
      const schema = await ensureWhatsAppSchema({ log: (message) => fastify.log.info(message) });
      if (schema.addedColumns.length || schema.addedIndexes.length) {
        fastify.log.info(
          `Skema WhatsApp diperbarui: kolom [${schema.addedColumns.join(', ') || '-'}], indeks [${schema.addedIndexes.join(', ') || '-'}]`,
        );
      }
      fastify.log.info(
        `Riwayat chat WhatsApp di MySQL: ${schema.totals.chats} chat, ${schema.totals.messages} pesan.`,
      );
    } catch (error) {
      fastify.log.error(`Gagal menyiapkan skema riwayat chat WhatsApp: ${error.message}`);
    }

    // Jamin kolom urutan kustom (sort_order) & hirarki folder rekursif tersedia.
    try {
      const archiveSchema = await ensureArchiveSchema({ log: (message) => fastify.log.info(message) });
      if (archiveSchema.addedColumns.length || archiveSchema.addedIndexes.length) {
        fastify.log.info(
          `Skema arsip diperbarui: kolom [${archiveSchema.addedColumns.join(', ') || '-'}], indeks [${archiveSchema.addedIndexes.join(', ') || '-'}]`,
        );
      }
    } catch (error) {
      fastify.log.error(`Gagal menyiapkan skema arsip: ${error.message}`);
    }

    // Jamin skema Access Control (RBAC multi-user + whitelist WhatsApp per PT).
    // Aditif & idempoten — tidak menghapus data users/perusahaan/file/chat.
    try {
      const accessSchema = await ensureAccessControlSchema({ log: (message) => fastify.log.info(message) });
      if (accessSchema.addedColumns.length || accessSchema.addedIndexes.length) {
        fastify.log.info(
          `Skema access control diperbarui: kolom [${accessSchema.addedColumns.join(', ') || '-'}], indeks [${accessSchema.addedIndexes.join(', ') || '-'}]`,
        );
      }
      for (const note of accessSchema.notes) fastify.log.info(`[access-control] ${note}`);
    } catch (error) {
      fastify.log.error(`Gagal menyiapkan skema access control: ${error.message}`);
    }
  }

  initSocket(fastify);
  await fastify.listen({ port: env.port, host: env.host });
  initWhatsApp();

  const base = `http://${env.host}:${env.port}`;
  console.log('\n  WArsip backend siap');
  console.log(`  API      : ${base}/api`);
  console.log(`  Health   : ${base}/api/health`);
  console.log(`  SocketIO : ${base}/socket.io`);
  console.log(`  Storage  : ${env.storageRoot}`);
  console.log(`  Admin    : ${env.adminUsername} (kredensial MySQL, bootstrap .env)\n`);

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    fastify.log.info(`Menerima ${signal}, mematikan server...`);
    try {
      await shutdownWhatsApp();
    } catch {
      /* ignore */
    }
    try {
      await closeSocket();
    } catch {
      /* ignore */
    }
    try {
      await fastify.close();
    } catch {
      /* ignore */
    }
    await closePool();
    process.exit(0);
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((error) => {
  console.error('Gagal menjalankan server:', error);
  process.exit(1);
});
