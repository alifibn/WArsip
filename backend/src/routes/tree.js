import { assertCompanyAccess, getRequestScope } from '../services/accessControlService.js';
import { getArchiveTree } from '../services/treeService.js';
import { toInt } from '../utils/validate.js';

export default async function treeRoutes(fastify) {
  fastify.addHook('preHandler', fastify.authenticate);

  fastify.get('/', async (request) => {
    const scope = await getRequestScope(request);
    const includeFiles = String(request.query?.includeFiles ?? 'true') !== 'false';
    const companyId = request.query?.companyId
      ? toInt(request.query.companyId, { min: 1, label: 'Perusahaan' })
      : null;
    if (companyId) assertCompanyAccess(scope, companyId);
    return getArchiveTree({ includeFiles, companyId, allowedCompanyIds: scope.allowedCompanyIds });
  });
}

