import fsp from 'node:fs/promises';
import { env } from '../config/env.js';
import { pingDatabase, queryOne } from '../db/pool.js';
import { getWhatsAppStatus } from '../services/whatsapp/waManager.js';
import { checkPythonHealth } from '../services/pythonService.js';
import { getBotConfig } from '../services/settingsService.js';

async function getStorageInfo() {
  const [usage, disk] = await Promise.all([
    queryOne('SELECT COUNT(*) AS files, COALESCE(SUM(size_bytes), 0) AS archive_bytes FROM files'),
    fsp.statfs(env.storageRoot).catch(() => null),
  ]);
  let diskTotalBytes = null;
  let diskFreeBytes = null;
  if (disk) {
    diskTotalBytes = Number(disk.blocks) * Number(disk.bsize);
    diskFreeBytes = Number(disk.bavail) * Number(disk.bsize);
  }
  return {
    root: env.storageRoot,
    archiveFiles: Number(usage?.files || 0),
    archiveBytes: Number(usage?.archive_bytes || 0),
    diskTotalBytes,
    diskFreeBytes,
    diskUsedBytes: diskTotalBytes !== null ? diskTotalBytes - diskFreeBytes : null,
  };
}

/** Status detail sistem untuk halaman Settings (terlindungi auth). */
export default async function systemRoutes(fastify) {
  fastify.addHook('preHandler', fastify.authenticate);

  fastify.get('/status', async () => {
    const [db, python, storage] = await Promise.all([pingDatabase(), checkPythonHealth(), getStorageInfo()]);
    const botConfig = await getBotConfig().catch(() => null);
    const memory = process.memoryUsage();
    return {
      service: {
        name: 'warsip-backend',
        version: '1.0.0',
        node: process.version,
        env: env.nodeEnv,
        uptimeSeconds: Math.round(process.uptime()),
        memoryRssBytes: memory.rss,
      },
      database: {
        ok: db.ok,
        latencyMs: db.latencyMs,
        error: db.error || null,
        host: env.db.host,
        port: env.db.port,
        name: env.db.database,
      },
      pythonService: {
        ok: python.ok,
        latencyMs: python.latencyMs,
        url: env.python.url,
        version: python.version || null,
        error: python.error || null,
      },
      storage,
      whatsapp: getWhatsAppStatus(),
      bot: botConfig
        ? {
            botName: botConfig.botName,
            sessionTimeoutSeconds: botConfig.sessionTimeoutSeconds,
            maxFileSizeMb: botConfig.maxFileSizeMb,
          }
        : null,
      serverTime: new Date().toISOString(),
    };
  });
}
