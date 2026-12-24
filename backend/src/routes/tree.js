import { getArchiveTree } from '../services/treeService.js';
import { toInt } from '../utils/validate.js';

export default async function treeRoutes(fastify) {
  fastify.addHook('preHandler', fastify.authenticate);

  fastify.get('/', async (request) => {
    const includeFiles = String(request.query?.includeFiles ?? 'true') !== 'false';
    const companyId = request.query?.companyId
      ? toInt(request.query.companyId, { min: 1, label: 'Perusahaan' })
      : null;
    return getArchiveTree({ includeFiles, companyId });
  });
}
