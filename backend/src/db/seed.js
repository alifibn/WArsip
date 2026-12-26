/**
 * WArsip Seeder — membuat data dummy realistis agar dashboard langsung "hidup"
 * setelah clone. Jalankan: npm run seed (di folder backend/).
 *
 * PERHATIAN: seeder mengosongkan tabel arsip & isi storage/. Jangan jalankan
 * pada database yang sudah berisi data penting.
 */
import fsp from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';
import { pool, execute, query } from './pool.js';
import { buildArtPng, buildDocx, buildPdf, buildPptx, buildXlsx, buildZip } from './seedContent.js';
import { DEV_CATEGORIES, DEV_FILES } from './seedDevData.js';
import { createCategory, createFolder } from '../services/folderService.js';
import { createCompany } from '../services/companyService.js';
import { ensureAdminBootstrap } from '../services/adminAuthService.js';
import {
  ensureAdminDefaultWhatsappNumber,
  ensurePrimaryWhitelistSeed,
} from '../services/accessControlService.js';
import { logActivity } from '../services/activityService.js';
import { checkPythonHealth, processWithPython } from '../services/pythonService.js';
import { buildFolderTreeMessage, formatBytes } from '../services/whatsapp/botText.js';
import { getArchiveTree } from '../services/treeService.js';
import { insertMessage, upsertChat } from '../services/whatsapp/waStore.js';
import { basicMetadata } from '../utils/fileKinds.js';
import {
  baseWithoutExtension,
  ensureStorageDirs,
  randomUuid,
  safeExtension,
  sanitizeFileName,
  sha256File,
  storagePath,
  uniqueFileName,
} from '../utils/paths.js';

// ------------------------------------------------------------------
// Helper tanggal & definisi data
// ------------------------------------------------------------------
function dateAtDaysAgo(days, minuteOffset = 0) {
  const now = new Date();
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days, 9, 30, 0);
  date.setMinutes(date.getMinutes() + minuteOffset);
  return date;
}

const WA_RINA = { src: 'whatsapp', by: 'Rina Kusuma', phone: '6281234567890' };
const WA_DIMAS = { src: 'whatsapp', by: 'Dimas Pratama', phone: '6281298765432' };

const CATEGORY_DEFS = [
  {
    name: 'Keuangan',
    description: 'Laporan keuangan, pajak, dan administrasi fiskal',
    days: 215,
    folders: [
      { path: ['2025'], days: 212 },
      { path: ['Template'], days: 205 },
      { path: ['2026'], days: 160 },
      { path: ['2026', 'Laporan Bulanan'], days: 158 },
      { path: ['2026', 'Pajak'], days: 150 },
    ],
  },
  {
    name: 'HR & Legal',
    description: 'Kontrak kerja, kebijakan internal, dan dokumen legal',
    days: 210,
    folders: [
      { path: ['Kontrak Kerja'], days: 206 },
      { path: ['Kontrak Kerja', '2026'], days: 150 },
      { path: ['Kebijakan'], days: 190 },
    ],
  },
  {
    name: 'Proyek',
    description: 'Dokumentasi proyek, spesifikasi teknis, dan laporan progres',
    days: 205,
    folders: [
      { path: ['WArsip'], days: 175 },
      { path: ['WArsip', 'Riset'], days: 168 },
      { path: ['Aplikasi Internal'], days: 140 },
    ],
  },
  {
    name: 'Desain & Media',
    description: 'Aset visual, logo, foto produk, dan mockup',
    days: 200,
    folders: [
      { path: ['Logo'], days: 190 },
      { path: ['Foto Produk'], days: 160 },
      { path: ['Mockup'], days: 120 },
    ],
  },
  {
    name: 'Dokumen Pribadi',
    description: 'Identitas, pendidikan, dan dokumen pribadi lainnya',
    days: 195,
    folders: [
      { path: ['Identitas'], days: 170 },
      { path: ['Pendidikan'], days: 160 },
    ],
  },
];

const F = (c, f, n, t, d, extra = {}) => ({ c, f, n, t, d, ...extra });

const FILE_DEFS = [
  // --- Keuangan ---
  F('Keuangan', ['2025'], 'Laporan Keuangan Tahunan 2025.pdf', 'pdf', 190, { ...WA_RINA, pages: 12 }),
  F('Keuangan', ['2025'], 'Rekap Anggaran 2025.xlsx', 'xlsx', 185),
  F('Keuangan', ['2025'], 'Catatan Audit Internal 2025.docx', 'docx', 178),
  F('Keuangan', ['2025'], 'Arsip Faktur Q4 2025.zip', 'zip', 170),
  F('Keuangan', ['Template'], 'Template Laporan Bulanan.xlsx', 'xlsx', 200),
  F('Keuangan', ['2026'], 'Anggaran Operasional 2026.xlsx', 'xlsx', 152),
  F('Keuangan', ['2026'], 'Memo Revisi Anggaran.docx', 'docx', 105),
  F('Keuangan', ['2026'], 'Laporan Keuangan Semester II 2026.pdf', 'pdf', 12, { pages: 16 }),
  F('Keuangan', ['2026', 'Laporan Bulanan'], 'Laporan Keuangan Juni 2026.pdf', 'pdf', 182, { pages: 6 }),
  F('Keuangan', ['2026', 'Laporan Bulanan'], 'Laporan Keuangan Juli 2026.pdf', 'pdf', 158, { pages: 7 }),
  F('Keuangan', ['2026', 'Laporan Bulanan'], 'Laporan Keuangan Agustus 2026.pdf', 'pdf', 127, { pages: 7 }),
  F('Keuangan', ['2026', 'Laporan Bulanan'], 'Laporan Keuangan September 2026.pdf', 'pdf', 96, { pages: 8 }),
  F('Keuangan', ['2026', 'Laporan Bulanan'], 'Laporan Keuangan Oktober 2026.pdf', 'pdf', 66, { pages: 8 }),
  F('Keuangan', ['2026', 'Laporan Bulanan'], 'Laporan Keuangan November 2026.pdf', 'pdf', 33, { ...WA_RINA, pages: 9 }),
  F('Keuangan', ['2026', 'Laporan Bulanan'], 'Checklist Tutup Buku Desember.csv', 'csv', 4),
  F('Keuangan', ['2026', 'Pajak'], 'SPT Tahunan 2025.pdf', 'pdf', 140, { pages: 4 }),
  F('Keuangan', ['2026', 'Pajak'], 'Rekap PPN Q3 2026.xlsx', 'xlsx', 80),
  F('Keuangan', ['2026', 'Pajak'], 'SPT Masa November 2026.pdf', 'pdf', 26, { ...WA_RINA, pages: 3 }),

  // --- HR & Legal ---
  F('HR & Legal', ['Kontrak Kerja'], 'Kontrak Kerja Karyawan Tetap.docx', 'docx', 188),
  F('HR & Legal', ['Kontrak Kerja'], 'Perjanjian Kerja Sama Vendor.pdf', 'pdf', 174, { pages: 9 }),
  F('HR & Legal', ['Kontrak Kerja'], 'Paket Kontrak Kerja 2025.zip', 'zip', 168),
  F('HR & Legal', ['Kontrak Kerja'], 'Kontrak Kerja Magang.docx', 'docx', 72),
  F('HR & Legal', ['Kontrak Kerja', '2026'], 'Kontrak Kerja Anisa Rahmawati.pdf', 'pdf', 118, { pages: 5 }),
  F('HR & Legal', ['Kontrak Kerja', '2026'], 'Kontrak Kerja Budi Santoso.pdf', 'pdf', 100, { pages: 5 }),
  F('HR & Legal', ['Kontrak Kerja', '2026'], 'Kontrak Kerja Dimas Pratama.pdf', 'pdf', 58, { pages: 5 }),
  F('HR & Legal', ['Kontrak Kerja', '2026'], 'Kontrak Kerja Rina Kusuma.pdf', 'pdf', 18, { pages: 5 }),
  F('HR & Legal', ['Kontrak Kerja', '2026'], 'Addendum Kontrak Vendor.pdf', 'pdf', 8, { pages: 3 }),
  F('HR & Legal', ['Kebijakan'], 'Kebijakan Cuti & Lembur 2026.pdf', 'pdf', 135, { pages: 6 }),
  F('HR & Legal', ['Kebijakan'], 'Kebijakan Keamanan Informasi.pdf', 'pdf', 92, { pages: 11 }),
  F('HR & Legal', ['Kebijakan'], 'SOP Pengarsipan Dokumen.docx', 'docx', 44),
  F('HR & Legal', ['Kebijakan'], 'Panduan Onboarding Karyawan.pdf', 'pdf', 21, { pages: 8 }),
  F('HR & Legal', ['Kebijakan'], 'Daftar Hadir Pelatihan.csv', 'csv', 30),
  F('HR & Legal', [], 'Struktur Organisasi 2026.pdf', 'pdf', 60, { pages: 2 }),

  // --- Proyek ---
  F('Proyek', ['WArsip'], 'PRD WArsip v1.pdf', 'pdf', 172, { pages: 14 }),
  F('Proyek', ['WArsip'], 'Spesifikasi Teknis WArsip.pdf', 'pdf', 160, { pages: 18 }),
  F('Proyek', ['WArsip'], 'Rencana Rilis WArsip Q4.xlsx', 'xlsx', 90),
  F('Proyek', ['WArsip'], 'Catatan Rilis WArsip.md', 'md', 22),
  F('Proyek', ['WArsip', 'Riset'], 'Hasil Wawancara Pengguna.pdf', 'pdf', 148, { pages: 10 }),
  F('Proyek', ['WArsip', 'Riset'], 'Benchmark Aplikasi Arsip.docx', 'docx', 130),
  F('Proyek', ['Aplikasi Internal'], 'Dokumentasi API Internal.pdf', 'pdf', 112, { pages: 13 }),
  F('Proyek', ['Aplikasi Internal'], 'Rencana Migrasi Database.docx', 'docx', 76),
  F('Proyek', ['Aplikasi Internal'], 'Laporan UAT Internal.pdf', 'pdf', 35, { pages: 7 }),
  F('Proyek', ['Aplikasi Internal'], 'Konfigurasi Contoh.json', 'json', 49),
  F('Proyek', [], 'Roadmap Proyek 2026.pptx', 'pptx', 164, { slides: 6 }),
  F('Proyek', [], 'Laporan Progres Desember 2026.pptx', 'pptx', 9, { slides: 8 }),

  // --- Desain & Media ---
  F('Desain & Media', ['Logo'], 'Logo WArsip - Primary.png', 'png', 176, { seed: 0 }),
  F('Desain & Media', ['Logo'], 'Logo WArsip - Monochrome.png', 'png', 167, { seed: 1 }),
  F('Desain & Media', ['Logo'], 'Logo WArsip - App Icon.png', 'png', 134, { seed: 2, w: 900, h: 900 }),
  F('Desain & Media', ['Logo'], 'Logo WArsip - Dark Variant.png', 'png', 74, { seed: 3 }),
  F('Desain & Media', ['Foto Produk'], 'Foto Produk - Meja Kerja.png', 'png', 138, { seed: 4 }),
  F('Desain & Media', ['Foto Produk'], 'Foto Produk - Rak Arsip.png', 'png', 121, { seed: 5 }),
  F('Desain & Media', ['Foto Produk'], 'Foto Produk - Notebook.png', 'png', 98, { seed: 6 }),
  F('Desain & Media', ['Foto Produk'], 'Foto Produk - Tumbler.png', 'png', 57, { seed: 7 }),
  F('Desain & Media', ['Foto Produk'], 'Foto Produk - Tas Kanvas.png', 'png', 17, { ...WA_DIMAS, seed: 8 }),
  F('Desain & Media', ['Mockup'], 'Mockup Dashboard WArsip.png', 'png', 88, { seed: 9 }),
  F('Desain & Media', ['Mockup'], 'Mockup Landing Page.png', 'png', 41, { ...WA_DIMAS, seed: 10 }),
  F('Desain & Media', ['Mockup'], 'Mockup Kartu Nama.png', 'png', 6, { seed: 11 }),
  F('Desain & Media', [], 'Panduan Brand WArsip.pdf', 'pdf', 186, { pages: 16 }),
  F('Desain & Media', [], 'Palet Warna & Tipografi.pdf', 'pdf', 184, { pages: 4 }),

  // --- Dokumen Pribadi ---
  F('Dokumen Pribadi', ['Identitas'], 'KTP - Alif.pdf', 'pdf', 162, { pages: 1 }),
  F('Dokumen Pribadi', ['Identitas'], 'Paspor - Alif.pdf', 'pdf', 156, { pages: 1 }),
  F('Dokumen Pribadi', ['Identitas'], 'Kartu Keluarga.pdf', 'pdf', 154, { pages: 1 }),
  F('Dokumen Pribadi', ['Pendidikan'], 'Ijazah S1 Teknik Informatika.pdf', 'pdf', 146, { pages: 1 }),
  F('Dokumen Pribadi', ['Pendidikan'], 'Transkrip Nilai S1.pdf', 'pdf', 144, { pages: 2 }),
  F('Dokumen Pribadi', ['Pendidikan'], 'Sertifikat Dicoding - Backend.pdf', 'pdf', 122, { pages: 1 }),
  F('Dokumen Pribadi', ['Pendidikan'], 'Sertifikat AWS Cloud Practitioner.pdf', 'pdf', 62, { pages: 1 }),
];

const COMPANY_DEFS = [
  {
    name: 'PT. Ayalna Inovasi Group',
    shortName: 'AIG',
    description: 'Holding company grup Ayalna — arsip korporat, keuangan, legal, dan proyek strategis.',
    days: 520,
    categories: CATEGORY_DEFS,
    files: FILE_DEFS,
  },
  {
    name: 'PT. Ayalna Inovasi Development',
    shortName: 'AID',
    description: 'Unit pengembangan produk digital Ayalna — arsip proyek, kontrak klien, dan SDM.',
    days: 430,
    categories: DEV_CATEGORIES,
    files: DEV_FILES,
  },
];

const categoryByName = new Map();
const folderByKey = new Map();
const companyByName = new Map();

function filePathKey(companyName, categoryName, folderNames) {
  return `${companyName}|${categoryName}|${folderNames.join('/')}`;
}

function buildFileBuffer(def, ctx) {
  const title = def.n.replace(/\.[^.]+$/, '');
  const companyLabel = ctx.companyName ? `/${ctx.companyName}` : '';
  const folderLabel = `${companyLabel}/${ctx.categoryName}${ctx.folderNames.length ? `/${ctx.folderNames.join('/')}` : ''}`;

  switch (def.t) {
    case 'pdf': {
      const lines = def.lines || [
        `Dokumen  : ${title}`,
        `Kategori : ${ctx.categoryName}`,
        `Lokasi   : ${folderLabel}`,
        `Tanggal  : ${ctx.dateLabel}`,
        '',
        'Ringkasan dokumen (contoh data dummy):',
        'Dokumen ini dibuat otomatis oleh seeder WArsip untuk demonstrasi',
        'dashboard, visualisasi tree folder, serta preview dan thumbnail PDF.',
        'Metadata, jumlah halaman, dan thumbnail diproses oleh microservice Python.',
      ];
      return buildPdf({
        title,
        subtitle: `Arsip ${ctx.categoryName} — ${ctx.dateLabel}`,
        lines,
        pageCount: def.pages || 3,
        footerNote: `WArsip · ${folderLabel}`,
      });
    }
    case 'png':
      return buildArtPng({ width: def.w || 1200, height: def.h || 800, seed: def.seed || 0 });
    case 'docx':
      return buildDocx({
        title,
        author: 'WArsip',
        paragraphs: def.lines || [
          title,
          `Kategori: ${ctx.categoryName} · Folder: ${folderLabel}`,
          `Tanggal arsip: ${ctx.dateLabel}`,
          'Dokumen ini merupakan contoh arsip dummy yang dibuat otomatis oleh seeder WArsip.',
          'Anda dapat mengganti nama, memindahkan, mengunduh, atau menghapus file ini dari dashboard.',
          'Integrasi WhatsApp Bot memungkinkan pengarsipan file serupa langsung dari chat.',
        ],
      });
    case 'xlsx':
      return buildXlsx({
        title,
        author: 'WArsip',
        sheets: [
          {
            name: 'Ringkasan',
            rows: [
              ['Pos', 'Keterangan', 'Nilai (IDR)'],
              ['Pendapatan', 'Penjualan bersih', '185000000'],
              ['Beban', 'Biaya operasional', '96500000'],
              ['Laba', 'Laba bersih', '88500000'],
            ],
          },
          {
            name: 'Detail',
            rows: [
              ['Tanggal', 'Deskripsi', 'Nominal'],
              ['2026-01-05', 'Saldo awal', '25000000'],
              ['2026-03-18', 'Penerimaan klien', '64000000'],
              ['2026-06-30', 'Pembayaran vendor', '31250000'],
            ],
          },
        ],
      });
    case 'pptx': {
      const totalSlides = def.slides || 5;
      const topics = ['Latar Belakang', 'Tujuan', 'Rencana Kerja', 'Indikator Keberhasilan', 'Langkah Selanjutnya', 'Risiko & Mitigasi', 'Timeline'];
      const slides = [
        { title, lines: ['Disusun oleh tim WArsip', `Kategori: ${ctx.categoryName}`, `Tanggal: ${ctx.dateLabel}`] },
      ];
      for (let i = 1; i < totalSlides; i += 1) {
        slides.push({
          title: `Bagian ${i} — ${topics[(i - 1) % topics.length]}`,
          lines: ['Poin diskusi utama', 'Data pendukung dan metrik', `Lokasi arsip: ${folderLabel}`],
        });
      }
      return buildPptx({ title, author: 'WArsip', slides });
    }
    case 'zip':
      return buildZip({
        'README.txt': `Paket arsip: ${title}\nKategori: ${ctx.categoryName}\nLokasi: ${folderLabel}\nTanggal: ${ctx.dateLabel}\n\nIni adalah arsip ZIP dummy untuk demonstrasi WArsip.\n`,
        'Daftar_Berkas.csv':
          'Nama,Ukuran,Tanggal\nDokumen_1.pdf,245760,2026-01-12\nDokumen_2.xlsx,81920,2026-02-03\n',
        'Ringkasan.pdf': buildPdf({
          title: `${title} — Ringkasan`,
          subtitle: `Arsip ${ctx.categoryName}`,
          lines: ['Ringkasan isi paket arsip.'],
          pageCount: 1,
        }),
      });
    case 'md':
      return Buffer.from(
        def.content ||
          `# ${title}\n\n> Bagian dari arsip **${ctx.categoryName}** — \`${folderLabel}\`\n\n## Catatan Rilis\n\n- Integrasi WhatsApp Bot dengan alur pemilihan folder interaktif.\n- Visualisasi tree folder bergaya \`tree\` / \`pwd\`.\n- Thumbnail otomatis via microservice Python.\n\n_Dibuat: ${ctx.dateLabel}_\n`,
        'utf8',
      );
    case 'csv':
      return Buffer.from(
        def.content ||
          'No,Item,Status,Catatan\n1,Tutup buku November 2026,Selesai,Arsip lengkap\n2,Rekonsiliasi bank,Selesai,Disetujui\n3,Laporan pajak,Proses,Menunggu konfirmasi\n4,Arsip faktur,Selesai,Zip tersimpan\n',
        'utf8',
      );
    case 'json':
      return Buffer.from(
        JSON.stringify(
          {
            name: 'warsip-sample-config',
            version: 1,
            archive: { category: ctx.categoryName, folder: folderLabel, seededAt: ctx.dateLabel },
            features: ['whatsapp-bot', 'folder-tree', 'python-thumbnails'],
          },
          null,
          2,
        ),
        'utf8',
      );
    default:
      return Buffer.from(`WArsip dummy: ${title}\n`, 'utf8');
  }
}

async function seedStructure() {
  for (const companyDef of COMPANY_DEFS) {
    const company = await createCompany({
      name: companyDef.name,
      shortName: companyDef.shortName,
      description: companyDef.description,
      createdAt: dateAtDaysAgo(companyDef.days),
      emit: false,
    });
    companyByName.set(companyDef.name, company);

    for (const def of companyDef.categories) {
      const category = await createCategory({
        companyId: company.id,
        name: def.name,
        description: def.description,
        createdAt: dateAtDaysAgo(def.days),
        emit: false,
      });
      categoryByName.set(`${companyDef.name}|${def.name}`, category);

      for (const folderDef of def.folders) {
        let parentId = null;
        const accumulated = [];
        for (const segment of folderDef.path) {
          accumulated.push(segment);
          const key = `${companyDef.name}|${def.name}|${accumulated.join('/')}`;
          const existing = folderByKey.get(key);
          if (existing) {
            parentId = existing.id;
            continue;
          }
          const folder = await createFolder({
            categoryId: category.id,
            parentId,
            name: segment,
            createdAt: dateAtDaysAgo(folderDef.days),
            emit: false,
          });
          folderByKey.set(key, { id: folder.id, name: folder.name, path: folder.path });
          parentId = folder.id;
        }
      }
    }
  }
}

async function seedFile(def, companyDef) {
  const company = companyByName.get(companyDef.name);
  if (!company) throw new Error(`Perusahaan seed tidak ditemukan: ${companyDef.name}`);
  const category = categoryByName.get(`${companyDef.name}|${def.c}`);
  if (!category) throw new Error(`Kategori seed tidak ditemukan: ${companyDef.name}/${def.c}`);
  const folderKey = `${companyDef.name}|${def.c}|${def.f.join('/')}`;
  const folderInfo = def.f.length ? folderByKey.get(folderKey) : null;
  if (def.f.length && !folderInfo) throw new Error(`Folder seed tidak ditemukan: ${folderKey}`);

  const folderId = folderInfo ? folderInfo.id : null;
  const pathSegments = [company.slug, category.slug, ...def.f];
  const dirAbs = storagePath(...pathSegments);
  await fsp.mkdir(dirAbs, { recursive: true });

  const cleanName = sanitizeFileName(def.n, 'Nama file');
  const ext = safeExtension(cleanName);
  const storedName = uniqueFileName(dirAbs, baseWithoutExtension(cleanName), ext);
  const absPath = path.join(dirAbs, storedName);
  const createdAt = dateAtDaysAgo(def.d, def.n.length);
  const buffer = await buildFileBuffer(def, {
    companyName: company.name,
    categoryName: category.name,
    folderNames: def.f,
    dateLabel: createdAt.toISOString().slice(0, 10),
  });
  await fsp.writeFile(absPath, buffer);

  const uuid = randomUuid();
  const thumbnailCandidate = `${uuid}.jpg`;
  const processed = await processWithPython({
    absoluteFilePath: absPath,
    thumbnailFileName: thumbnailCandidate,
  });
  const meta = processed || basicMetadata(absPath, cleanName);
  const checksum = await sha256File(absPath).catch(() => null);
  const relativePath = [...pathSegments, storedName].join('/');
  const source = def.src || 'dashboard';
  const senderName = def.by || null;
  const senderNumber = def.phone || null;
  const thumbnailFile = processed?.thumbnail_created ? thumbnailCandidate : null;
  const sizeBytes = Number(meta.size_bytes ?? buffer.length);
  const extension = meta.extension || ext.replace(/^\./, '');
  const metaJson = JSON.stringify({
    title: meta.title || null,
    author: meta.author || null,
    details: meta.details || {},
  });

  const result = await execute(
    `INSERT INTO files
      (uuid, company_id, category_id, folder_id, display_name, original_name, stored_name, relative_path, extension,
       mime_type, kind, size_bytes, checksum, width, height, page_count, thumbnail_file, excerpt, meta,
       source, sender_name, sender_number, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      uuid,
      company.id,
      category.id,
      folderId,
      cleanName,
      cleanName,
      storedName,
      relativePath,
      extension,
      meta.mime_type || 'application/octet-stream',
      meta.kind || 'other',
      sizeBytes,
      checksum,
      meta.width ?? null,
      meta.height ?? null,
      meta.page_count ?? null,
      thumbnailFile,
      meta.excerpt || null,
      metaJson,
      source,
      senderName,
      senderNumber,
      createdAt,
      createdAt,
    ],
  );

  const displayPath = `/${company.name}/${category.name}${def.f.length ? `/${def.f.join('/')}` : ''}/${cleanName}`;

  await logActivity({
    type: source === 'whatsapp' ? 'whatsapp_upload' : 'upload',
    title: source === 'whatsapp' ? `File dari WhatsApp diarsipkan: ${cleanName}` : `File diunggah: ${cleanName}`,
    description: displayPath,
    actor: source === 'whatsapp' && senderName ? `${senderName} (WhatsApp)` : 'admin',
    fileId: result.insertId,
    meta: { companyId: company.id, categoryId: category.id, folderId, sizeBytes, source },
    createdAt,
  });

  return {
    id: result.insertId,
    name: cleanName,
    companyId: company.id,
    companyName: company.name,
    categoryId: category.id,
    categoryName: category.name,
    folderId,
    relativePath,
    displayPath,
    sizeBytes,
    createdAt,
    mimeType: meta.mime_type,
    thumbnailFile,
    source,
    senderName,
    senderNumber,
  };
}

async function resetDatabase() {
  const connection = await pool.getConnection();
  try {
    await connection.query('SET FOREIGN_KEY_CHECKS = 0');
    // PERHATIAN: tabel riwayat chat (`whatsapp_chats` / `whatsapp_messages`)
    // SENGAJA TIDAK ada di daftar ini. Riwayat percakapan bot adalah arsip
    // permanen — seeder ulang tidak boleh menghapusnya.
    for (const table of [
      'activities',
      'files',
      'folders',
      'categories',
      'user_whatsapp_numbers',
      'user_company_access',
      'company_whatsapp_whitelist',
      'companies',
      'settings',
      'users',
    ]) {
      await connection.query(`TRUNCATE TABLE ${table}`);
    }
    // File arsip dibuat ulang oleh seeder → kosongkan tautan arsip pada riwayat
    // chat lama agar tidak menunjuk file yang sudah tidak ada. Riwayat pesan
    // itu sendiri TIDAK dihapus.
    try {
      await connection.query('UPDATE whatsapp_messages SET archived_file_id = NULL WHERE archived_file_id IS NOT NULL');
    } catch {
      /* tabel whatsapp_messages belum ada (database baru) */
    }
  } finally {
    try {
      await connection.query('SET FOREIGN_KEY_CHECKS = 1');
    } catch {
      /* ignore */
    }
    connection.release();
  }
}

async function resetStorage() {
  ensureStorageDirs();
  const entries = await fsp.readdir(env.storageRoot);
  for (const entry of entries) {
    if (entry === '.gitkeep') continue;
    await fsp.rm(path.join(env.storageRoot, entry), { recursive: true, force: true });
  }
  ensureStorageDirs();
}

async function seedSettings() {
  const defaults = {
    bot_name: 'WArsip Assistant',
    welcome_message:
      'Halo! Ini WArsip. Kirim dokumen, gambar, atau file apa saja untuk diarsipkan. Ketik /help untuk melihat perintah yang tersedia.',
    session_timeout_seconds: '60',
    max_file_size_mb: '50',
  };
  for (const [key, value] of Object.entries(defaults)) {
    await execute(
      `INSERT INTO settings (setting_key, setting_value) VALUES (?, ?) AS new_row
       ON DUPLICATE KEY UPDATE setting_value = new_row.setting_value`,
      [key, value],
    );
  }
}

async function seedWhatsAppDemo(seededFiles) {
  const rina = await upsertChat({
    jid: '6281234567890@s.whatsapp.net',
    name: 'Rina Kusuma',
    phone: '6281234567890',
    isGroup: false,
  });
  const dimas = await upsertChat({
    jid: '6281298765432@s.whatsapp.net',
    name: 'Dimas Pratama',
    phone: '6281298765432',
    isGroup: false,
  });
  const chatsByPhone = new Map([
    ['6281234567890', rina],
    ['6281298765432', dimas],
  ]);

  const linked = [...seededFiles]
    .filter((file) => file.source === 'whatsapp' && chatsByPhone.has(file.senderNumber))
    .sort((a, b) => a.createdAt - b.createdAt);

  for (const file of linked) {
    const chat = chatsByPhone.get(file.senderNumber);
    const mediaType = String(file.mimeType || '').startsWith('image/') ? 'image' : 'document';
    const at = new Date(file.createdAt.getTime());
    await insertMessage({
      chatId: chat.id,
      direction: 'in',
      type: mediaType,
      mediaName: file.name,
      mediaMime: file.mimeType,
      mediaPath: file.relativePath,
      mediaSize: file.sizeBytes,
      fileId: file.id,
      createdAt: at,
      emit: false,
    });
    await insertMessage({
      chatId: chat.id,
      direction: 'out',
      type: 'text',
      body: `File berhasil diarsipkan.\n\nPath       : ${file.displayPath}\nPerusahaan : ${file.companyName}\nNama       : ${file.name}\nUkuran     : ${formatBytes(file.sizeBytes)}\n\nFile sudah muncul di dashboard WArsip.`,
      createdAt: new Date(at.getTime() + 45000),
      emit: false,
    });
  }

  const rinaConversation = dateAtDaysAgo(2, 15);
  await insertMessage({
    chatId: rina.id,
    direction: 'in',
    type: 'text',
    body: 'Halo, laporan November sudah masuk arsip belum ya?',
    createdAt: rinaConversation,
    emit: false,
  });
  await insertMessage({
    chatId: rina.id,
    direction: 'out',
    type: 'text',
    body: 'Sudah masuk, Bu Rina. File tersimpan di /PT. Ayalna Inovasi Group/Keuangan/2026/Laporan Bulanan/Laporan Keuangan November 2026.pdf',
    createdAt: new Date(rinaConversation.getTime() + 40000),
    emit: false,
  });

  const dimasConversation = dateAtDaysAgo(1, 10);
  await insertMessage({
    chatId: dimas.id,
    direction: 'in',
    type: 'text',
    body: '/folders',
    createdAt: dimasConversation,
    emit: false,
  });
  let treeText = 'Struktur arsip WArsip belum tersedia.';
  try {
    const tree = await getArchiveTree({ includeFiles: false });
    treeText = buildFolderTreeMessage(tree);
  } catch {
    /* fallback text */
  }
  await insertMessage({
    chatId: dimas.id,
    direction: 'out',
    type: 'text',
    body: treeText,
    createdAt: new Date(dimasConversation.getTime() + 60000),
    emit: false,
  });

  await logActivity({
    type: 'whatsapp_connected',
    title: 'WhatsApp terhubung (data demo)',
    description: 'Contoh aktivitas — pindai QR di halaman WhatsApp untuk menghubungkan akun Anda.',
    actor: 'WArsip Assistant',
    createdAt: dateAtDaysAgo(20, 30),
  });
}

async function main() {
  console.log('\nWArsip seeder — menyiapkan data dummy...\n');
  ensureStorageDirs();

  const python = await checkPythonHealth(2500);
  if (!python.ok) {
    console.warn('  ! Microservice Python tidak terdeteksi. Thumbnail tidak akan dibuat.');
    console.warn(`    ${python.error || 'Periksa PYTHON_SERVICE_URL di backend/.env'}\n`);
  } else {
    console.log(`  Python service OK (${python.latencyMs} ms)\n`);
  }

  console.log('  Mengosongkan tabel & storage...');
  await resetDatabase();
  await resetStorage();

  console.log('  Menyiapkan pengaturan default & akun admin...');
  await seedSettings();
  await ensureAdminBootstrap();

  console.log('  Membuat perusahaan, kategori & struktur folder...');
  await seedStructure();

  // Seed whitelist & nomor bot default (butuh PRIMARY_WHATSAPP_NUMBER di .env).
  try {
    await ensurePrimaryWhitelistSeed({ actor: 'seeder' });
    await ensureAdminDefaultWhatsappNumber({ username: env.adminUsername });
  } catch (error) {
    console.warn(`  ! Whitelist WhatsApp default dilewati: ${error.message}`);
  }

  const totalFiles = COMPANY_DEFS.reduce((sum, company) => sum + company.files.length, 0);
  console.log(`  Membuat ${totalFiles} file dummy untuk ${COMPANY_DEFS.length} perusahaan...`);
  const seededFiles = [];
  let index = 0;
  for (const companyDef of COMPANY_DEFS) {
    for (const def of companyDef.files) {
      index += 1;
      const record = await seedFile(def, companyDef);
      seededFiles.push(record);
      process.stdout.write(
        `\r    ${String(index).padStart(2, '0')}/${totalFiles}  ${record.name.slice(0, 48).padEnd(48)}`,
      );
    }
  }
  process.stdout.write('\n');

  const [{ total: existingChats } = {}] = await query('SELECT COUNT(*) AS total FROM whatsapp_chats');
  if (Number(existingChats || 0) > 0) {
    console.log(`  Riwayat chat WhatsApp dipertahankan (${Number(existingChats)} chat — tidak disentuh seeder).`);
  } else {
    console.log('  Membuat contoh percakapan WhatsApp...');
    await seedWhatsAppDemo(seededFiles);
  }

  const [fileStats, chatStats, companyStats] = await Promise.all([
    query('SELECT COUNT(*) AS files, COALESCE(SUM(size_bytes), 0) AS bytes FROM files'),
    query('SELECT COUNT(*) AS chats FROM whatsapp_chats'),
    query('SELECT COUNT(*) AS companies FROM companies'),
  ]);

  console.log('\n  Seeder selesai.\n');
  console.log(`  Perusahaan: ${Number(companyStats[0]?.companies || 0)}`);
  console.log(`  Kategori  : ${categoryByName.size}`);
  console.log(`  Folder    : ${folderByKey.size}`);
  console.log(`  File      : ${Number(fileStats[0]?.files || 0)} (${formatBytes(Number(fileStats[0]?.bytes || 0))})`);
  console.log(`  Chat demo : ${Number(chatStats[0]?.chats || 0)}`);
  console.log('\n  Jalankan backend (npm run dev) lalu buka frontend http://localhost:8888\n');
}

main()
  .then(async () => {
    await pool.end();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error('\nSeeder gagal:', error);
    try {
      await pool.end();
    } catch {
      /* ignore */
    }
    process.exit(1);
  });
