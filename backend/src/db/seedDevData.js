/**
 * Data dummy PT. Ayalna Inovasi Development (unit pengembangan produk digital).
 * Dipisah dari seed.js agar mudah dikelola dan tidak mengubah dataset grup.
 */
const F = (c, f, n, t, d, extra = {}) => ({ c, f, n, t, d, ...extra });

const WA_RINA = { src: 'whatsapp', by: 'Rina Kusuma', phone: '6281234567890' };
const WA_DIMAS = { src: 'whatsapp', by: 'Dimas Pratama', phone: '6281298765432' };

export const DEV_CATEGORIES = [
  {
    name: 'Keuangan',
    description: 'Anggaran proyek, invoice klien, dan laporan keuangan entitas pengembangan',
    days: 190,
    folders: [
      { path: ['2025'], days: 186 },
      { path: ['2026'], days: 150 },
      { path: ['2026', 'Invoice'], days: 120 },
      { path: ['Template'], days: 180 },
    ],
  },
  {
    name: 'Legal & Kontrak',
    description: 'Kontrak klien, NDA, dan SOP penyerahan pekerjaan',
    days: 184,
    folders: [
      { path: ['Kontrak Klien'], days: 180 },
      { path: ['Kontrak Klien', '2026'], days: 140 },
      { path: ['NDA'], days: 165 },
      { path: ['SOP'], days: 150 },
    ],
  },
  {
    name: 'Produk & Teknologi',
    description: 'Dokumen produk, riset, catatan rilis, dan dokumentasi arsitektur',
    days: 178,
    folders: [
      { path: ['WArsip'], days: 170 },
      { path: ['WArsip', 'Riset'], days: 160 },
      { path: ['Ayalna App'], days: 130 },
      { path: ['Ayalna App', 'Rilis'], days: 40 },
    ],
  },
  {
    name: 'Desain & Media',
    description: 'Logo, UI kit, dan mockup produk pengembangan',
    days: 172,
    folders: [
      { path: ['Logo'], days: 168 },
      { path: ['UI Kit'], days: 140 },
      { path: ['Mockup'], days: 95 },
    ],
  },
  {
    name: 'SDM',
    description: 'Rekrutmen, kebijakan tim, dan struktur organisasi pengembangan',
    days: 168,
    folders: [
      { path: ['Rekrutmen'], days: 150 },
      { path: ['Rekrutmen', '2026'], days: 90 },
      { path: ['Kebijakan'], days: 160 },
    ],
  },
];

export const DEV_FILES = [
  // --- Keuangan ---
  F('Keuangan', ['2025'], 'Laporan Keuangan AID 2025.pdf', 'pdf', 180, { ...WA_RINA, pages: 10 }),
  F('Keuangan', ['2025'], 'Rekap Biaya Pengembangan 2025.xlsx', 'xlsx', 176),
  F('Keuangan', ['2026'], 'Anggaran Pengembangan 2026.xlsx', 'xlsx', 144),
  F('Keuangan', ['2026'], 'Laporan Keuangan Oktober 2026.pdf', 'pdf', 74, { ...WA_RINA, pages: 7 }),
  F('Keuangan', ['2026'], 'Rekap Pajak AID 2026.xlsx', 'xlsx', 60),
  F('Keuangan', ['2026', 'Invoice'], 'Invoice PT Nusantara Digital.pdf', 'pdf', 115, { pages: 2 }),
  F('Keuangan', ['2026', 'Invoice'], 'Invoice Koperasi Mitra Prima.pdf', 'pdf', 88, { pages: 2 }),
  F('Keuangan', ['2026', 'Invoice'], 'Invoice Yayasan Cendekia.pdf', 'pdf', 52, { ...WA_DIMAS, pages: 2 }),
  F('Keuangan', ['Template'], 'Template Invoice AID.xlsx', 'xlsx', 168),
  F('Keuangan', [], 'Checklist Penagihan Kuartal.csv', 'csv', 35),

  // --- Legal & Kontrak ---
  F('Legal & Kontrak', ['Kontrak Klien'], 'Perjanjian Layanan Pengembangan Aplikasi.pdf', 'pdf', 172, { pages: 12 }),
  F('Legal & Kontrak', ['Kontrak Klien'], 'Kontrak Pemeliharaan Sistem.pdf', 'pdf', 150, { pages: 8 }),
  F('Legal & Kontrak', ['Kontrak Klien', '2026'], 'Kontrak Kerja Sama Klien 2026.pdf', 'pdf', 132, { pages: 8 }),
  F('Legal & Kontrak', ['Kontrak Klien', '2026'], 'Addendum Kontrak Klien.pdf', 'pdf', 70, { pages: 3 }),
  F('Legal & Kontrak', ['Kontrak Klien', '2026'], 'Kontrak Proyek WArsip.pdf', 'pdf', 44, { pages: 9 }),
  F('Legal & Kontrak', ['NDA'], 'NDA Kandidat Vendor.pdf', 'pdf', 160, { pages: 2 }),
  F('Legal & Kontrak', ['NDA'], 'NDA Mitra Teknologi.pdf', 'pdf', 118, { pages: 2 }),
  F('Legal & Kontrak', ['NDA'], 'NDA Kandidat Engineer.docx', 'docx', 82),
  F('Legal & Kontrak', ['SOP'], 'SOP Penyerahan Kode.docx', 'docx', 146),
  F('Legal & Kontrak', ['SOP'], 'SOP Keamanan Rilis.docx', 'docx', 100),
  F('Legal & Kontrak', [], 'Daftar Perjanjian Aktif 2026.xlsx', 'xlsx', 58),

  // --- Produk & Teknologi ---
  F('Produk & Teknologi', ['WArsip'], 'PRD WArsip v1.pdf', 'pdf', 166, { pages: 14 }),
  F('Produk & Teknologi', ['WArsip'], 'Spesifikasi API WArsip.pdf', 'pdf', 154, { pages: 18 }),
  F('Produk & Teknologi', ['WArsip'], 'Roadmap Produk 2026.xlsx', 'xlsx', 104),
  F('Produk & Teknologi', ['WArsip', 'Riset'], 'Hasil Riset Pengguna 2026.pdf', 'pdf', 142, { pages: 9 }),
  F('Produk & Teknologi', ['WArsip', 'Riset'], 'Benchmark Kompetitor.xlsx', 'xlsx', 126),
  F('Produk & Teknologi', ['Ayalna App'], 'Dokumentasi Arsitektur Ayalna App.pdf', 'pdf', 120, { pages: 15 }),
  F('Produk & Teknologi', ['Ayalna App'], 'Rencana Sprint Q4 2026.xlsx', 'xlsx', 84),
  F('Produk & Teknologi', ['Ayalna App'], 'Konfigurasi Deployment.json', 'json', 62),
  F('Produk & Teknologi', ['Ayalna App', 'Rilis'], 'Catatan Rilis WArsip 1.0.md', 'md', 30),
  F('Produk & Teknologi', ['Ayalna App', 'Rilis'], 'Checklist QA Rilis 1.0.csv', 'csv', 22),
  F('Produk & Teknologi', [], 'Laporan Progres Desember 2026.pptx', 'pptx', 16, { slides: 7 }),

  // --- Desain & Media ---
  F('Desain & Media', ['Logo'], 'Logo AID - Primary.png', 'png', 164, { seed: 12 }),
  F('Desain & Media', ['Logo'], 'Logo AID - Monochrome.png', 'png', 158, { seed: 13 }),
  F('Desain & Media', ['Logo'], 'Logo AID - App Icon.png', 'png', 132, { seed: 14, w: 900, h: 900 }),
  F('Desain & Media', ['UI Kit'], 'UI Kit - Komponen Dasar.png', 'png', 136, { seed: 15 }),
  F('Desain & Media', ['UI Kit'], 'UI Kit - Dark Mode.png', 'png', 110, { seed: 16 }),
  F('Desain & Media', ['Mockup'], 'Mockup Aplikasi Mobile.png', 'png', 92, { seed: 17 }),
  F('Desain & Media', ['Mockup'], 'Mockup Halaman Login.png', 'png', 48, { ...WA_DIMAS, seed: 18 }),
  F('Desain & Media', [], 'Panduan Brand AID.pdf', 'pdf', 170, { pages: 12 }),

  // --- SDM ---
  F('SDM', ['Rekrutmen'], 'Lowongan Backend Engineer.pdf', 'pdf', 148, { pages: 3 }),
  F('SDM', ['Rekrutmen'], 'Lowongan Frontend Engineer.pdf', 'pdf', 118, { pages: 3 }),
  F('SDM', ['Rekrutmen', '2026'], 'Daftar Kandidat Backend 2026.csv', 'csv', 86),
  F('SDM', ['Rekrutmen', '2026'], 'Daftar Kandidat Frontend 2026.csv', 'csv', 72),
  F('SDM', ['Kebijakan'], 'Kebijakan Kerja Hybrid 2026.pdf', 'pdf', 152, { pages: 5 }),
  F('SDM', ['Kebijakan'], 'Panduan Review Kode.docx', 'docx', 96),
  F('SDM', [], 'Struktur Tim Pengembangan 2026.pdf', 'pdf', 56, { pages: 2 }),
];
