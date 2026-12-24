/**
 * WArsip — Import massal arsip hasil pemilahan folder lokal (sekali jalan).
 *
 * Script ini membaca `bulk-import-manifest.json` (daftar file hasil pemilahan
 * yang sudah ditransfer ke `storage/{company_slug}/{category_slug}/{file}`),
 * lalu:
 *   1. Memastikan perusahaan & kategori ada di MySQL (idempoten, tanpa duplikat).
 *   2. Mencatat setiap file ke tabel `files` lengkap dengan metadata + thumbnail
 *      (memakai microservice Python yang sama seperti alur upload dashboard).
 *   3. Melewati file yang sudah tercatat → aman dijalankan ulang.
 *
 * Pemakaian (dari folder backend/):
 *   node src/scripts/importBulkArchive.js --manifest=/path/bulk-import-manifest.json
 *   node src/scripts/importBulkArchive.js --manifest=... --dry-run
 *   node src/scripts/importBulkArchive.js --manifest=... --concurrency=3 --skip-thumbnails
 *
 * Catatan: script TIDAK pernah menghapus baris/data yang sudah ada.
 */
import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { env, PROJECT_ROOT } from '../config/env.js';
import { execute, pool, query, queryOne } from '../db/pool.js';
import { checkPythonHealth, processWithPython } from '../services/pythonService.js';
import { kindFromExtension, mimeFromExtension } from '../utils/fileKinds.js';
import { sha256File } from '../utils/paths.js';
import { logActivity } from '../services/activityService.js';

function parseArgs(argv) {
  const args = {
    manifest: null,
    concurrency: 3,
    skipThumbnails: false,
    dryRun: false,
    limit: 0,
    maxPythonBytes: 25 * 1024 * 1024,
    report: '/tmp/warsip-bulk-import-report.json',
  };
  for (const raw of argv.slice(2)) {
    const [key, value] = raw.replace(/^--/, '').split('=');
    if (key === 'manifest') args.manifest = value;
    else if (key === 'concurrency') args.concurrency = Math.max(1, Number.parseInt(value, 10) || 3);
    else if (key === 'skip-thumbnails') args.skipThumbnails = true;
    else if (key === 'dry-run') args.dryRun = true;
    else if (key === 'limit') args.limit = Number.parseInt(value, 10) || 0;
    else if (key === 'max-python-bytes') args.maxPythonBytes = Number.parseInt(value, 10) || args.maxPythonBytes;
    else if (key === 'report') args.report = value;
  }
  if (!args.manifest) args.manifest = path.join(PROJECT_ROOT, 'bulk-import-manifest.json');
  return args;
}

/** Metadata ringkas perusahaan (short name & deskripsi untuk Dashboard). */
const COMPANY_META = {
  'pt-ntn-dan-gas-group': {
    shortName: 'NTN & GAS',
    description: 'Arsip gabungan PT NTN & PT GAS — RAB/FOB tongkang, kalkulasi biaya, dan data pendukung operasional.',
  },
  'pt-akar-mas-internasional': {
    shortName: 'AMI',
    description: 'Arsip PT Akar Mas Internasional — dokumen RUPS, pernyataan pemegang saham, dan administrasi korporat.',
  },
  'pt-elshaddai-trading-nickel': {
    shortName: 'ETN',
    description: 'Arsip PT Elshaddai Trading Nickel — legalitas, kontrak cargo, invoice, pengapalan, PKWT, absensi & payroll.',
  },
  'pt-energate-tambang-nusantara': {
    shortName: 'ENERGATE',
    description: 'Arsip PT Energate Tambang Nusantara — kop surat dan pengajuan dana operasional.',
  },
  'pt-gembira-anggun-setia-gas': {
    shortName: 'GAS',
    description: 'Arsip PT Gembira Anggun Setia (GAS) — proposal, kontrak, invoice, rekomendasi hauling & dokumentasi foto dome.',
  },
  'pt-mahisa-trading-indonesia': {
    shortName: 'MTI',
    description: 'Arsip PT Mahisa Trading Indonesia — shipping instruction, invoice, kontrak FOB tongkang, dan legalitas.',
  },
  'pt-narima-tambang-nusantara-ntn': {
    shortName: 'NTN',
    description: 'Arsip PT Narima Tambang Nusantara (NTN) — legalitas, kontrak, keuangan, pengapalan, HR, dan dokumentasi.',
  },
};

/** Pastikan perusahaan ada; kembalikan id. Idempoten. */
async function ensureCompany({ name, slug, shortName = null, description = null }) {
  const existing = await queryOne('SELECT id FROM companies WHERE name = ? OR slug = ? LIMIT 1', [name, slug]);
  if (existing) {
    // Lengkapi metadata yang masih kosong tanpa menimpa nilai yang sudah diisi admin.
    await execute(
      `UPDATE companies
          SET short_name = COALESCE(short_name, ?), description = COALESCE(description, ?)
        WHERE id = ?`,
      [shortName, description, existing.id],
    );
    return existing.id;
  }
  const result = await execute(
    'INSERT INTO companies (name, slug, short_name, description) VALUES (?, ?, ?, ?)',
    [name, slug, shortName, description],
  );
  return result.insertId;
}

/** Pastikan kategori ada di perusahaan; kembalikan id. Idempoten. */
async function ensureCategory({ companyId, name, slug, description = null }) {
  const existing = await queryOne(
    'SELECT id FROM categories WHERE company_id = ? AND (name = ? OR slug = ?) LIMIT 1',
    [companyId, name, slug],
  );
  if (existing) return existing.id;
  const result = await execute(
    'INSERT INTO categories (company_id, name, slug, description) VALUES (?, ?, ?, ?)',
    [companyId, name, slug, description],
  );
  return result.insertId;
}

const CATEGORY_DESCRIPTIONS = {
  'legalitas-perizinan': 'Akta, NIB, NPWP, SIUP/TDP, SK Kemenkumham, IUP/OP/IPP/IUJP, SPPKP, SKT, surat kuasa, domisili',
  'kontrak-perjanjian': 'Kontrak jual beli nikel (FOB/CIF), MOU, SPK, PKS, PJBBN, addendum, sewa alat/tongkang/lahan',
  'keuangan-invoice-pajak': 'Invoice, kwitansi, bukti bayar/transfer, rekening koran, faktur pajak, laporan keuangan, petty cash',
  'rab-perencanaan': 'RAB, estimasi biaya, kalkulasi HPM/HMA/FOB, proyeksi operasional',
  'operasional-pengapalan-logistik': 'Shipping instruction, BL, manifest, tongkang/barging, hauling, jetty, stockpile, inventory',
  'kualitas-lab-survey': 'COA, COW, hasil uji kadar, laporan surveyor, draft survey',
  'surat-menyurat-administrasi': 'Surat resmi masuk/keluar, undangan, notulen, berita acara, proposal, company profile',
  'hr-identitas-karyawan': 'KTP/SIM/KK/paspor, PKWT, slip gaji/payroll, absensi, data karyawan',
  'media-foto-dokumentasi': 'Foto dome/cargo/lapangan, dokumentasi kegiatan, video, logo, kop surat, ttd/stempel',
  etc: 'File dengan nama tidak jelas/acak/terlalu singkat — perlu ditinjau manual',
};

function buildPaths(entry) {
  const segments = [entry.companySlug, entry.categorySlug, entry.fileName];
  return {
    segments,
    relativePath: segments.join('/'),
    absPath: path.join(env.storageRoot, ...segments),
  };
}

async function processEntry(entry, ctx) {
  const { absPath, relativePath } = buildPaths(entry);

  if (ctx.seenPaths.has(relativePath)) return { status: 'skipped', reason: 'duplikat manifest' };

  let stat;
  try {
    stat = await fsp.stat(absPath);
  } catch {
    return { status: 'error', reason: `file tidak ada di storage: ${relativePath}` };
  }
  if (!stat.isFile()) return { status: 'error', reason: `bukan file: ${relativePath}` };

  const existingPath = await queryOne('SELECT id FROM files WHERE relative_path = ? LIMIT 1', [relativePath]);
  if (existingPath) return { status: 'skipped', reason: 'sudah tercatat (relative_path)' };

  const companyId = ctx.companyIdBySlug.get(entry.companySlug);
  const categoryId = ctx.categoryIdByKey.get(`${entry.companySlug}|${entry.categorySlug}`);
  if (!companyId || !categoryId) return { status: 'error', reason: 'perusahaan/kategori belum terdaftar' };

  const ext = entry.extension ? `.${entry.extension}` : '';
  const baseName =
    ext && entry.fileName.toLowerCase().endsWith(ext.toLowerCase())
      ? entry.fileName.slice(0, -ext.length)
      : entry.fileName;
  let displayName = entry.fileName;
  let counter = 2;
  while (ctx.takenDisplay.has(`${categoryId}|${displayName.toLowerCase()}`)) {
    displayName = `${baseName} (${counter})${ext}`;
    counter += 1;
    if (counter > 999) return { status: 'error', reason: 'terlalu banyak nama kembar' };
  }

  const uuid = randomUUID();
  let meta = null;
  const usePython = ctx.pythonOk && !ctx.args.skipThumbnails && stat.size <= ctx.args.maxPythonBytes;
  if (usePython) {
    meta = await processWithPython({ absoluteFilePath: absPath, thumbnailFileName: `${uuid}.jpg` });
  }

  const extension = String(meta?.extension || entry.extension || '').toLowerCase();
  const kind = meta?.kind || entry.kind || kindFromExtension(extension);
  const mimeType = meta?.mime_type || mimeFromExtension(extension);
  const sizeBytes = Number(meta?.size_bytes ?? stat.size);
  const checksum = await sha256File(absPath).catch(() => null);
  const thumbnailFile = meta?.thumbnail_created ? `${uuid}.jpg` : null;
  const metaJson = JSON.stringify({
    title: meta?.title ?? null,
    author: meta?.author ?? null,
    details: {
      ...(meta?.details || {}),
      importedFrom: entry.sourcePath || null,
      importReason: entry.reason || null,
    },
  });
  const createdAt = entry.mtime ? new Date(entry.mtime * 1000) : new Date();

  if (ctx.args.dryRun) {
    return { status: 'dry-run', reason: `${relativePath} (${kind}, ${sizeBytes} B)` };
  }

  const result = await execute(
    `INSERT INTO files
       (uuid, company_id, category_id, folder_id, display_name, original_name, stored_name, relative_path, extension,
        mime_type, kind, size_bytes, checksum, width, height, page_count, thumbnail_file, excerpt, meta,
        source, sender_name, sender_number, created_at, updated_at)
     VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'dashboard', NULL, NULL, ?, ?)`,
    [
      uuid,
      companyId,
      categoryId,
      displayName,
      String(entry.originalName || entry.fileName).slice(0, 255),
      entry.fileName,
      relativePath,
      extension,
      mimeType,
      kind,
      sizeBytes,
      checksum,
      meta?.width ?? null,
      meta?.height ?? null,
      meta?.page_count ?? null,
      thumbnailFile,
      meta?.excerpt ?? null,
      metaJson,
      createdAt,
      createdAt,
    ],
  );

  ctx.seenPaths.add(relativePath);
  ctx.takenDisplay.add(`${categoryId}|${displayName.toLowerCase()}`);
  return { status: 'inserted', id: result.insertId, kind, sizeBytes, thumbnail: Boolean(thumbnailFile) };
}

async function main() {
  const args = parseArgs(process.argv);
  const manifest = JSON.parse(await fsp.readFile(args.manifest, 'utf8'));
  const entries = args.limit > 0 ? manifest.slice(0, args.limit) : manifest;
  console.log(`Manifest : ${args.manifest}`);
  console.log(`Entri    : ${manifest.length} (diproses: ${entries.length}) dry-run=${args.dryRun}`);
  console.log(`Storage  : ${env.storageRoot}`);

  // 1) Perusahaan & kategori (idempoten)
  const companyIdBySlug = new Map();
  const categoryIdByKey = new Map();
  const companiesToEnsure = new Map();
  const categoriesToEnsure = new Map();
  for (const entry of manifest) {
    if (!companiesToEnsure.has(entry.companySlug)) {
      companiesToEnsure.set(entry.companySlug, {
        name: entry.companyName,
        slug: entry.companySlug,
        ...(COMPANY_META[entry.companySlug] || {}),
      });
    }
    const key = `${entry.companySlug}|${entry.categorySlug}`;
    if (!categoriesToEnsure.has(key)) {
      categoriesToEnsure.set(key, {
        companySlug: entry.companySlug,
        name: entry.categoryName,
        slug: entry.categorySlug,
      });
    }
  }

  for (const company of companiesToEnsure.values()) {
    const id = await ensureCompany(company);
    companyIdBySlug.set(company.slug, id);
    console.log(`  perusahaan  ok ${company.name} (id=${id})`);
  }
  for (const category of categoriesToEnsure.values()) {
    const id = await ensureCategory({
      companyId: companyIdBySlug.get(category.companySlug),
      name: category.name,
      slug: category.slug,
      description: CATEGORY_DESCRIPTIONS[category.slug] || null,
    });
    categoryIdByKey.set(`${category.companySlug}|${category.slug}`, id);
    console.log(`  kategori    ok ${category.companySlug}/${category.slug} (id=${id})`);
  }


  // 2) Indeks data yang sudah ada (idempoten)
  const existingRows = await query('SELECT relative_path, category_id, LOWER(display_name) AS dn FROM files');
  const ctx = {
    args,
    companyIdBySlug,
    categoryIdByKey,
    seenPaths: new Set(existingRows.map((row) => row.relative_path)),
    takenDisplay: new Set(existingRows.map((row) => `${row.category_id}|${row.dn}`)),
    pythonOk: false,
  };

  const health = await checkPythonHealth(3000);
  ctx.pythonOk = Boolean(health.ok) && !args.skipThumbnails;
  console.log(`Microservice Python: ${ctx.pythonOk ? `ok (${health.latencyMs} ms)` : 'tidak dipakai'}`);

  // 3) Proses paralel terbatas (RAM server kecil → concurrency rendah)
  const stats = { inserted: 0, skipped: 0, error: 0, 'dry-run': 0, thumbnails: 0, bytes: 0 };
  const errors = [];
  let cursor = 0;
  let done = 0;
  const startedAt = Date.now();

  async function worker() {
    for (;;) {
      const index = cursor;
      cursor += 1;
      if (index >= entries.length) return;
      const entry = entries[index];
      try {
        const result = await processEntry(entry, ctx);
        stats[result.status] = (stats[result.status] || 0) + 1;
        if (result.status === 'inserted') {
          stats.bytes += result.sizeBytes || 0;
          if (result.thumbnail) stats.thumbnails += 1;
        }
        if (result.status === 'error') errors.push({ path: entry.sourcePath, reason: result.reason });
      } catch (error) {
        stats.error += 1;
        errors.push({ path: entry.sourcePath, reason: `${error.code || ''} ${error.message}`.trim() });
      }
      done += 1;
      if (done % 100 === 0) {
        const elapsed = ((Date.now() - startedAt) / 1000).toFixed(0);
        console.log(
          `  [${String(done).padStart(5)}/${entries.length}] inserted=${stats.inserted} skipped=${stats.skipped} error=${stats.error} (${elapsed}s)`,
        );
      }
    }
  }

  await Promise.all(Array.from({ length: args.concurrency }, () => worker()));

  const elapsedSeconds = Math.round((Date.now() - startedAt) / 1000);
  const report = {
    finishedAt: new Date().toISOString(),
    manifest: args.manifest,
    entries: entries.length,
    stats,
    elapsedSeconds,
    errors: errors.slice(0, 200),
  };
  await fsp.writeFile(args.report, JSON.stringify(report, null, 2));
  console.log(`\nSelesai dalam ${elapsedSeconds}s`);
  console.log(`  inserted=${stats.inserted} skipped=${stats.skipped} error=${stats.error} thumbnail=${stats.thumbnails}`);
  if (errors.length) console.log(`  error pertama: ${JSON.stringify(errors[0])}`);

  if (!args.dryRun && stats.inserted > 0) {
    await logActivity({
      type: 'import',
      title: `Import massal arsip: ${stats.inserted} file`,
      description: `${entries.length} file hasil pemilahan FLASHDRIVE (7 perusahaan) berhasil dicatat ke WArsip`,
      actor: 'admin (bulk import)',
      meta: { inserted: stats.inserted, skipped: stats.skipped, error: stats.error },
    });
  }

  await pool.end();
}

main().catch(async (error) => {
  console.error('Import gagal:', error);
  try {
    await pool.end();
  } catch {
    /* ignore */
  }
  process.exit(1);
});

