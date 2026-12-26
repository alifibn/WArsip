import activitiesRoutes from './activities.js';
import accountRoutes from './account.js';
import adminRoutes from './admin.js';
import authRoutes from './auth.js';
import categoriesRoutes from './categories.js';
import companiesRoutes from './companies.js';
import dashboardRoutes from './dashboard.js';
import filesRoutes from './files.js';
import foldersRoutes from './folders.js';
import healthRoutes from './health.js';
import settingsRoutes from './settings.js';
import systemRoutes from './system.js';
import treeRoutes from './tree.js';
import whatsappRoutes from './whatsapp.js';

/** Daftarkan seluruh route di bawah prefix /api. */
export default async function registerRoutes(fastify) {
  await fastify.register(healthRoutes);
  await fastify.register(systemRoutes, { prefix: '/system' });
  await fastify.register(authRoutes, { prefix: '/auth' });
  await fastify.register(accountRoutes, { prefix: '/account' });
  await fastify.register(adminRoutes, { prefix: '/admin' });
  await fastify.register(companiesRoutes, { prefix: '/companies' });
  await fastify.register(dashboardRoutes, { prefix: '/dashboard' });
  await fastify.register(categoriesRoutes, { prefix: '/categories' });
  await fastify.register(foldersRoutes, { prefix: '/folders' });
  await fastify.register(treeRoutes, { prefix: '/tree' });
  await fastify.register(filesRoutes, { prefix: '/files' });
  await fastify.register(activitiesRoutes, { prefix: '/activities' });
  await fastify.register(whatsappRoutes, { prefix: '/whatsapp' });
  await fastify.register(settingsRoutes, { prefix: '/settings' });
}
