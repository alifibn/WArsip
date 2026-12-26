import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { query, queryOne } from '../db/pool.js';
import { HttpError, badRequest, notFound, payloadTooLarge } from '../utils/errors.js';
import { TEXT_PREVIEW_EXT } from '../utils/fileKinds.js';
import {
  inboxPath,
  randomUuid,
  resolveStoredPath,
  safeUnlink,
  sanitizeFileName,
  thumbnailPath,
} from '../utils/paths.js';
import { escapeLike, optionalString, parseDateFilter, toInt } from '../utils/validate.js';
import {
  deleteFile,
  getFileRow,
  ingestFile,
  moveFile,
  renameFile,
  serializeFile,
} from '../services/fileService.js';
import { loadDirectoryIndex } from '../services/folderService.js';
import {
  assertCompanyAccess,
  companyScopeClause,
  getRequestScope,
} from '../services/accessControlService.js';
import { getBotConfig } from '../services/settingsService.js';

const SORT_MAP = {
  newest: 'f.created_at DESC, f.id DESC',
  oldest: 'f.created_at ASC, f.id ASC',
  name: 'f.display_name ASC',
  name_desc: 'f.display_name DESC',
  size: 'f.size_bytes DESC',
  size_asc: 'f.size_bytes ASC',
};

function parseId(value, label = 'ID file') {
  return toInt(value, { min: 1, required: true, label });
}

/** Kirim file dari storage dengan dukungan HTTP Range (untuk preview PDF/gambar). */
function sendFileStream(request, reply, { absPath, mimeType, downloadName = null, inline = false }) {
  let stat;
  try {
    stat = fs.statSync(absPath);
  } catch {
    throw notFound('File fisik tidak ditemukan di penyimpanan');
  }
  if (!stat.isFile()) throw notFound('File fisik tidak ditemukan di penyimpanan');

  const size = stat.size;
  let type = mimeType || 'application/octet-stream';
  if (type.startsWith('text/') && !type.includes('charset')) type = `${type}; charset=utf-8`;

  reply.header('Content-Type', type);
  reply.header('Accept-Ranges', 'bytes');
  reply.header('X-Content-Type-Options', 'nosniff');
  reply.header('Cache-Control', inline ? 'private, max-age=300' : 'no-store');
  if (downloadName) {
    const ascii = downloadName.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');
    reply.header(
      'Content-Disposition',
      `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(downloadName)}`,
    );
  }

  const range = request.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(String(range));
    if (match) {
      let start = match[1] ? Number(match[1]) : 0;
      let end = match[2] ? Number(match[2]) : size - 1;
      if (!match[1] && match[2]) {
        start = Math.max(0, size - Number(match[2]));
        end = size - 1;
      }
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= size) {
        reply.code(416).header('Content-Range', `bytes */${size}`);
        return reply.send();
      }
      end = Math.min(end, size - 1);
      reply.code(206);
      reply.header('Content-Range', `bytes ${start}-${end}/${size}`);
      reply.header('Content-Length', end - start + 1);
      return reply.send(fs.createReadStream(absPath, { start, end }));
    }
  }
  reply.header('Content-Length', size);
  return reply.send(fs.createReadStream(absPath));
}

export default async function fileRoutes(fastify) {
  fastify.addHook('preHandler', fastify.authenticate);

  // GET /api/files — daftar dokumen / media dengan filter & paginasi
  fastify.get('/', async (request) => {
    const q = request.query || {};
    const scope = await getRequestScope(request);
    const page = toInt(q.page, { min: 1, max: 100000, fallback: 1, label: 'Halaman' });
    const limit = toInt(q.limit, { min: 1, max: 100, fallback: 24, label: 'Limit' });
    const kind = optionalString(q.kind, { maxLength: 20 });
    const companyId = q.companyId ? toInt(q.companyId, { min: 1, label: 'Perusahaan' }) : null;
    const categoryId = q.categoryId ? toInt(q.categoryId, { min: 1, label: 'Kategori' }) : null;
    if (companyId) assertCompanyAccess(scope, companyId);
    const folderFilter =
      q.folderId === 'root' ? 'root' : q.folderId ? toInt(q.folderId, { min: 1, label: 'Folder' }) : null;
    const extension = optionalString(q.extension, { maxLength: 12 });
    const search = optionalString(q.search, { maxLength: 120 });
    const from = parseDateFilter(q.from, false);
    const to = parseDateFilter(q.to, true);
    const orderBy = SORT_MAP[String(q.sort || 'newest')] || SORT_MAP.newest;

    const where = [];
    const params = [];
    if (kind === 'media') {
      where.push("f.kind IN ('image', 'video')");
    } else if (kind) {
      where.push('f.kind = ?');
      params.push(kind);
    }
    if (companyId) {
      where.push('f.company_id = ?');
      params.push(companyId);
    } else {
      // User biasa: batasi ke perusahaan yang di-assign (admin: tanpa batas).
      const clause = companyScopeClause(scope, 'f.company_id');
      if (clause) {
        where.push(clause.sql);
        params.push(...clause.params);
      }
    }
    if (categoryId) {
      where.push('f.category_id = ?');
      params.push(categoryId);
    }
    if (folderFilter === 'root') where.push('f.folder_id IS NULL');
    else if (folderFilter) {
      where.push('f.folder_id = ?');
      params.push(folderFilter);
    }
    if (extension) {
      where.push('f.extension = ?');
      params.push(extension.replace(/^\./, '').toLowerCase());
    }
    if (search) {
      const like = `%${escapeLike(search)}%`;
      where.push('(f.display_name LIKE ? OR f.original_name LIKE ? OR f.relative_path LIKE ?)');
      params.push(like, like, like);
    }
    if (from) {
      where.push('f.created_at >= ?');
      params.push(from);
    }
    if (to) {
      where.push('f.created_at <= ?');
      params.push(to);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const totalRow = await queryOne(
      `SELECT COUNT(*) AS total, COALESCE(SUM(f.size_bytes), 0) AS totalSize FROM files f ${whereSql}`,
      params,
    );
    const rows = await query(
      `SELECT f.*, c.name AS category_name, co.name AS company_name, co.slug AS company_slug
       FROM files f
       JOIN categories c ON c.id = f.category_id
       JOIN companies co ON co.id = f.company_id
       ${whereSql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
      [...params, limit, (page - 1) * limit],
    );
    const index = await loadDirectoryIndex();
    const total = Number(totalRow?.total || 0);
    return {
      files: rows.map((row) => serializeFile(row, index)),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        totalSize: Number(totalRow?.totalSize || 0),
      },
    };
  });

  // GET /api/files/extensions — facet ekstensi untuk filter
  fastify.get('/extensions', async (request) => {
    const scope = await getRequestScope(request);
    const kind = optionalString(request.query?.kind, { maxLength: 20 });
    const companyId = request.query?.companyId
      ? toInt(request.query.companyId, { min: 1, label: 'Perusahaan' })
      : null;
    if (companyId) assertCompanyAccess(scope, companyId);
    const where = [];
    const params = [];
    if (kind === 'media') where.push("kind IN ('image', 'video')");
    else if (kind) {
      where.push('kind = ?');
      params.push(kind);
    }
    if (companyId) {
      where.push('company_id = ?');
      params.push(companyId);
    } else {
      const clause = companyScopeClause(scope, 'company_id');
      if (clause) {
        where.push(clause.sql);
        params.push(...clause.params);
      }
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await query(
      `SELECT extension, COUNT(*) AS count FROM files ${whereSql} GROUP BY extension ORDER BY extension ASC`,
      params,
    );
    return { extensions: rows.map((row) => ({ extension: row.extension, count: Number(row.count) })) };
  });

  // POST /api/files/upload — upload langsung dari dashboard (multipart)
  fastify.post('/upload', async (request, reply) => {
    if (!request.isMultipart()) throw badRequest('Content-Type harus multipart/form-data');
    const botConfig = await getBotConfig();
    const maxBytes = botConfig.maxFileSizeMb * 1024 * 1024;
    const fields = {};
    let uploaded = null;

    try {
      const parts = request.parts({
        limits: { fileSize: maxBytes, files: 1, fields: 25, fieldSize: 2 * 1024 * 1024 },
        throwFileSizeLimit: false,
      });
      for await (const part of parts) {
        if (part.type === 'file') {
          if (uploaded || !part.filename) {
            part.file.resume();
            continue;
          }
          const tmpPath = inboxPath(`${randomUuid()}.upload`);
          await pipeline(part.file, fs.createWriteStream(tmpPath));
          if (part.file.truncated) {
            await safeUnlink(tmpPath);
            throw payloadTooLarge(`Ukuran file melebihi batas ${botConfig.maxFileSizeMb} MB`);
          }
          uploaded = { tmpPath, originalName: path.basename(part.filename) };
        } else {
          fields[part.fieldname] = part.value;
        }
      }
    } catch (error) {
      if (error instanceof HttpError) throw error;
      if (error?.code === 'FST_REQ_FILE_TOO_LARGE' || error?.statusCode === 413) {
        throw payloadTooLarge(`Ukuran file melebihi batas ${botConfig.maxFileSizeMb} MB`);
      }
      throw badRequest(`Gagal membaca file upload: ${error.message}`);
    }

    if (!uploaded) throw badRequest('Tidak ada file yang diunggah');

    try {
      const scope = await getRequestScope(request);
      const companyId = toInt(fields.companyId, { min: 1, required: true, label: 'Perusahaan' });
      // Upload hanya boleh ke perusahaan yang diizinkan (403 bila di luar scope).
      assertCompanyAccess(scope, companyId);
      const categoryId = toInt(fields.categoryId, { min: 1, required: true, label: 'Kategori' });
      const folderId =
        !fields.folderId || fields.folderId === 'null' ? null : toInt(fields.folderId, { min: 1, label: 'Folder' });
      const customName = fields.name ? sanitizeFileName(String(fields.name), 'Nama file') : null;
      const file = await ingestFile({
        sourcePath: uploaded.tmpPath,
        originalName: uploaded.originalName,
        customName,
        companyId,
        categoryId,
        folderId,
        source: 'dashboard',
        actor: request.user?.username || 'admin',
      });
      return reply.code(201).send({ file });
    } catch (error) {
      await safeUnlink(uploaded.tmpPath);
      throw error;
    }
  });

  // GET /api/files/:id — detail file
  fastify.get('/:id', async (request) => {
    const id = parseId(request.params.id);
    const scope = await getRequestScope(request);
    const row = await getFileRow(id);
    assertCompanyAccess(scope, row.company_id);
    const index = await loadDirectoryIndex();
    return { file: serializeFile(row, index) };
  });

  // GET /api/files/:id/download — unduh dengan nama tampilan asli
  fastify.get('/:id/download', async (request, reply) => {
    const id = parseId(request.params.id);
    const scope = await getRequestScope(request);
    const row = await getFileRow(id);
    assertCompanyAccess(scope, row.company_id);
    return sendFileStream(request, reply, {
      absPath: resolveStoredPath(row.relative_path),
      mimeType: row.mime_type,
      downloadName: row.display_name,
      inline: false,
    });
  });

  // GET /api/files/:id/preview — tampilkan inline (PDF/gambar/teks)
  fastify.get('/:id/preview', async (request, reply) => {
    const id = parseId(request.params.id);
    const scope = await getRequestScope(request);
    const row = await getFileRow(id);
    assertCompanyAccess(scope, row.company_id);
    return sendFileStream(request, reply, {
      absPath: resolveStoredPath(row.relative_path),
      mimeType: row.mime_type,
      downloadName: row.display_name,
      inline: true,
    });
  });

  // GET /api/files/:id/thumbnail — thumbnail JPEG hasil microservice Python
  fastify.get('/:id/thumbnail', async (request, reply) => {
    const id = parseId(request.params.id);
    const scope = await getRequestScope(request);
    const row = await queryOne('SELECT id, company_id, thumbnail_file FROM files WHERE id = ?', [id]);
    if (!row) throw notFound('File tidak ditemukan');
    assertCompanyAccess(scope, row.company_id);
    if (!row.thumbnail_file) throw notFound('Thumbnail belum tersedia');
    const abs = thumbnailPath(row.thumbnail_file);
    if (!fs.existsSync(abs)) throw notFound('Thumbnail tidak ditemukan');
    reply.header('Content-Type', 'image/jpeg');
    reply.header('Cache-Control', 'private, max-age=86400');
    return reply.send(fs.createReadStream(abs));
  });

  // GET /api/files/:id/text — isi file teks (maks 200 KB) untuk preview
  fastify.get('/:id/text', async (request) => {
    const id = parseId(request.params.id);
    const scope = await getRequestScope(request);
    const row = await getFileRow(id);
    assertCompanyAccess(scope, row.company_id);
    const ext = String(row.extension || '').toLowerCase();

    const previewable = TEXT_PREVIEW_EXT.has(ext) || String(row.mime_type || '').startsWith('text/');
    if (!previewable) throw badRequest('Preview teks tidak tersedia untuk tipe file ini');

    const abs = resolveStoredPath(row.relative_path);
    const stat = await fsp.stat(abs);
    const maxBytes = 200 * 1024;
    const length = Math.min(stat.size, maxBytes);
    const handle = await fsp.open(abs, 'r');
    try {
      const buffer = Buffer.alloc(length);
      const { bytesRead } = await handle.read(buffer, 0, length, 0);
      return {
        content: buffer.subarray(0, bytesRead).toString('utf8'),
        truncated: stat.size > bytesRead,
        name: row.display_name,
        sizeBytes: stat.size,
      };
    } finally {
      await handle.close();
    }
  });

  // PATCH /api/files/:id — ganti nama &/atau pindah folder
  fastify.patch('/:id', async (request) => {
    const id = parseId(request.params.id);
    const body = request.body || {};
    const scope = await getRequestScope(request);
    const current = await getFileRow(id);
    assertCompanyAccess(scope, current.company_id);
    let file = null;

    if (body.name !== undefined) {
      if (typeof body.name !== 'string') throw badRequest('Nama file harus berupa teks');
      file = await renameFile({ id, name: body.name, actor: request.user?.username || 'admin' });
    }
    if (body.categoryId !== undefined || body.folderId !== undefined) {
      const categoryId =
        body.categoryId !== undefined
          ? toInt(body.categoryId, { min: 1, required: true, label: 'Kategori' })
          : current.category_id;
      const folderId =
        body.folderId === undefined || body.folderId === null || body.folderId === ''
          ? null
          : toInt(body.folderId, { min: 1, label: 'Folder' });

      // Perusahaan tujuan juga wajib dalam scope user (mis. mencegah pindah ke PT lain).
      const index = await loadDirectoryIndex();
      assertCompanyAccess(scope, index.getCategory(categoryId).company.id);
      if (folderId) assertCompanyAccess(scope, index.getFolder(folderId).companyId);

      file = await moveFile({ id, categoryId, folderId, actor: request.user?.username || 'admin' });
    }
    if (!file) throw badRequest('Tidak ada perubahan yang diminta');
    return { file };
  });

  // PUT /api/files/:id/move — pindahkan file ke folder/subfolder tujuan (drag & drop /arsip)
  // Payload: { target_folder_id } (atau null + target_category_id untuk root kategori)
  fastify.put('/:id/move', async (request) => {
    const id = parseId(request.params.id);
    const body = request.body || {};
    const scope = await getRequestScope(request);
    const source = await getFileRow(id);
    assertCompanyAccess(scope, source.company_id);
    const index = await loadDirectoryIndex();

    let categoryId = null;
    let folderId = null;
    let targetCompanyId = null;

    if (
      body.target_folder_id !== undefined &&
      body.target_folder_id !== null &&
      body.target_folder_id !== ''
    ) {
      const folder = index.getFolder(toInt(body.target_folder_id, { min: 1, label: 'Folder tujuan' }));
      categoryId = folder.categoryId;
      folderId = folder.id;
      targetCompanyId = folder.companyId;
    } else if (
      body.target_category_id !== undefined &&
      body.target_category_id !== null &&
      body.target_category_id !== ''
    ) {
      const category = index.getCategory(toInt(body.target_category_id, { min: 1, label: 'Kategori tujuan' }));
      categoryId = category.id;
      targetCompanyId = category.companyId;
    } else {
      throw badRequest('Folder tujuan wajib dipilih');
    }

    // Validasi perusahaan TUJUAN (asal sudah divalidasi di atas).
    assertCompanyAccess(scope, targetCompanyId);

    if (
      body.target_company_id !== undefined &&
      body.target_company_id !== null &&
      body.target_company_id !== ''
    ) {
      const companyId = toInt(body.target_company_id, { min: 1, label: 'Perusahaan tujuan' });
      if (Number(companyId) !== Number(targetCompanyId)) {
        throw badRequest('Folder tujuan tidak berada di perusahaan yang dipilih');
      }
    }

    const file = await moveFile({ id, categoryId, folderId, actor: request.user?.username || 'admin' });
    return { file };
  });

  // DELETE /api/files/:id
  fastify.delete('/:id', async (request) => {
    const id = parseId(request.params.id);
    const scope = await getRequestScope(request);
    const row = await getFileRow(id);
    assertCompanyAccess(scope, row.company_id);
    const result = await deleteFile({ id, actor: request.user?.username || 'admin' });
    return { ok: true, ...result };
  });
}

