import { query, queryOne } from '../db/pool.js';
import { listActivities } from '../services/activityService.js';
import { serializeFile } from '../services/fileService.js';
import { loadDirectoryIndex } from '../services/folderService.js';
import { getWhatsAppStatus } from '../services/whatsapp/waManager.js';
import { toInt } from '../utils/validate.js';

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function buildGrowthSeries(rows) {
  const byMonth = new Map(rows.map((row) => [row.month, row]));
  const series = [];
  const now = new Date();
  for (let offset = 11; offset >= 0; offset -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    const found = byMonth.get(key);
    series.push({
      month: key,
      label: `${MONTH_SHORT[date.getMonth()]} ${String(date.getFullYear()).slice(-2)}`,
      count: Number(found?.count || 0),
      sizeBytes: Number(found?.size_bytes || 0),
    });
  }
  return series;
}

export default async function dashboardRoutes(fastify) {
  fastify.addHook('preHandler', fastify.authenticate);

  fastify.get('/', async (request) => {
    const companyId = request.query?.companyId
      ? toInt(request.query.companyId, { min: 1, label: 'Perusahaan' })
      : null;
    const companyWhere = companyId ? 'WHERE f.company_id = ?' : '';
    const companyParams = companyId ? [companyId] : [];

    const [totals, folderTotal, categoryAgg, growthRows, recentRows, activities, bySourceRows, index] =
      await Promise.all([
        queryOne(
          `SELECT COUNT(*) AS totalFiles, COALESCE(SUM(size_bytes), 0) AS totalSize FROM files f ${companyWhere}`,
          companyParams,
        ),
        queryOne(
          `SELECT COUNT(*) AS totalFolders FROM folders fo
           JOIN categories c ON c.id = fo.category_id
           ${companyId ? 'WHERE c.company_id = ?' : ''}`,
          companyParams,
        ),
        query(
          `SELECT c.id, c.name, co.name AS companyName, COUNT(f.id) AS fileCount,
                  COALESCE(SUM(f.size_bytes), 0) AS sizeBytes
           FROM categories c
           JOIN companies co ON co.id = c.company_id
           LEFT JOIN files f ON f.category_id = c.id
           ${companyId ? 'WHERE c.company_id = ?' : ''}
           GROUP BY c.id, c.name, co.name ORDER BY fileCount DESC, c.name ASC`,
          companyParams,
        ),
        query(
          `SELECT DATE_FORMAT(f.created_at, '%Y-%m') AS month, COUNT(*) AS count,
                  COALESCE(SUM(f.size_bytes), 0) AS size_bytes
           FROM files f
           WHERE f.created_at >= DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 11 MONTH), '%Y-%m-01')
           ${companyId ? 'AND f.company_id = ?' : ''}
           GROUP BY month ORDER BY month ASC`,
          companyParams,
        ),
        query(
          `SELECT f.*, c.name AS category_name, co.name AS company_name, co.slug AS company_slug
           FROM files f
           JOIN categories c ON c.id = f.category_id
           JOIN companies co ON co.id = f.company_id
           ${companyWhere}
           ORDER BY f.created_at DESC, f.id DESC LIMIT 6`,
          companyParams,
        ),
        listActivities({ limit: 8 }),
        query(
          `SELECT f.source, COUNT(*) AS count FROM files f ${companyWhere} GROUP BY f.source`,
          companyParams,
        ),
        loadDirectoryIndex(),
      ]);

    const whatsapp = getWhatsAppStatus();
    const categories = companyId
      ? index.categories.filter((category) => category.companyId === companyId)
      : index.categories;
    const folders = companyId
      ? index.folders.filter((folder) => index.categoryById.get(folder.categoryId)?.companyId === companyId)
      : index.folders;

    return {
      stats: {
        totalFiles: Number(totals?.totalFiles || 0),
        totalCompanies: companyId ? 1 : index.companies.length,
        totalCategories: categories.length,
        totalFolders: Number(folderTotal?.totalFolders || 0),
        storageUsedBytes: Number(totals?.totalSize || 0),
        whatsappStatus: whatsapp.status,
      },
      whatsapp,
      growth: buildGrowthSeries(growthRows),
      byCategory: categoryAgg.map((row) => ({
        id: row.id,
        name: companyId ? row.name : row.name,
        companyName: row.companyName,
        fileCount: Number(row.fileCount || 0),
        sizeBytes: Number(row.sizeBytes || 0),
      })),
      bySource: bySourceRows.map((row) => ({ source: row.source, count: Number(row.count || 0) })),
      recentFiles: recentRows.map((row) => serializeFile(row, index)),
      recentActivities: activities,
      scope: { companyId, folders: folders.length },
    };
  });
}
