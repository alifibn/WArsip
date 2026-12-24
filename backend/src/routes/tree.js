import { getArchiveTree } from '../services/treeService.js';

export default async function treeRoutes(fastify) {
  fastify.addHook('preHandler', fastify.authenticate);

  fastify.get('/', async (request) => {
    const includeFiles = String(request.query?.includeFiles ?? 'true') !== 'false';
    return getArchiveTree({ includeFiles });
  });
}
