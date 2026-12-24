import { query, queryOne } from '../db/pool.js';
import { listActivities } from '../services/activityService.js';
import { serializeFile } from '../services/fileService.js';
import { loadDirectoryIndex } from '../services/folderService.js';
import { getWhatsAppStatus } from '../services/whatsapp/waManager.js';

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

  fastify.get('/', async () => {
    const [totals, folderTotal, categoryAgg, growthRows, recentRows, activities, bySourceRows, index] =
      await Promise.all([
        queryOne('SELECT COUNT(*) AS totalFiles, COALESCE(SUM(size_bytes), 0) AS totalSize FROM files'),
        queryOne('SELECT COUNT(*) AS totalFolders FROM folders'),
        query(
          `SELECT c.id, c.name, COUNT(f.id) AS fileCount, COALESCE(SUM(f.size_bytes), 0) AS sizeBytes
           FROM categories c LEFT JOIN files f ON f.category_id = c.id
           GROUP BY c.id, c.name ORDER BY fileCount DESC, c.name ASC`,
        ),
        query(
          `SELECT DATE_FORMAT(created_at, '%Y-%m') AS month, COUNT(*) AS count,
                  COALESCE(SUM(size_bytes), 0) AS size_bytes
           FROM files
           WHERE created_at >= DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 11 MONTH), '%Y-%m-01')
           GROUP BY month ORDER BY month ASC`,
        ),
        query(
          `SELECT f.*, c.name AS category_name FROM files f
           JOIN categories c ON c.id = f.category_id
           ORDER BY f.created_at DESC, f.id DESC LIMIT 6`,
        ),
        listActivities({ limit: 8 }),
        query('SELECT source, COUNT(*) AS count FROM files GROUP BY source'),
        loadDirectoryIndex(),
      ]);

    const whatsapp = getWhatsAppStatus();
    return {
      stats: {
        totalFiles: Number(totals?.totalFiles || 0),
        totalCategories: index.categories.length,
        totalFolders: Number(folderTotal?.totalFolders || 0),
        storageUsedBytes: Number(totals?.totalSize || 0),
        whatsappStatus: whatsapp.status,
      },
      whatsapp,
      growth: buildGrowthSeries(growthRows),
      byCategory: categoryAgg.map((row) => ({
        id: row.id,
        name: row.name,
        fileCount: Number(row.fileCount || 0),
        sizeBytes: Number(row.sizeBytes || 0),
      })),
      bySource: bySourceRows.map((row) => ({ source: row.source, count: Number(row.count || 0) })),
      recentFiles: recentRows.map((row) => serializeFile(row, index)),
      recentActivities: activities,
    };
  });
}
