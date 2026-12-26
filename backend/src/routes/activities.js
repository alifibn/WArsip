import { listActivities } from '../services/activityService.js';
import { getRequestScope } from '../services/accessControlService.js';
import { optionalString, toInt } from '../utils/validate.js';

export default async function activityRoutes(fastify) {
  fastify.addHook('preHandler', fastify.authenticate);

  fastify.get('/', async (request) => {
    const query = request.query || {};
    const scope = await getRequestScope(request);
    const limit = toInt(query.limit, { min: 1, max: 100, fallback: 20, label: 'Limit' });
    const type = optionalString(query.type, { maxLength: 40 });
    return {
      activities: await listActivities({ limit, type, allowedCompanyIds: scope.allowedCompanyIds }),
    };
  });
}
