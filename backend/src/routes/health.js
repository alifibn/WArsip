import { SERVICE_NAME, SERVICE_VERSION } from '../config/env.js';

/** Health check publik (tanpa detail sensitif). */
export default async function healthRoutes(fastify) {
  fastify.get('/health', async () => ({
    status: 'ok',
    service: SERVICE_NAME,
    version: SERVICE_VERSION,
    uptimeSeconds: Math.round(process.uptime()),
    time: new Date().toISOString(),
  }));
}
