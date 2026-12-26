/** Template pesan bot WhatsApp — ringkas, jelas, tanpa emoji berlebihan. */

export function formatBytes(bytes) {
  const num = Number(bytes || 0);
  if (num < 1024) return `${num} B`;
  if (num < 1024 ** 2) return `${(num / 1024).toFixed(1)} KB`;
  if (num < 1024 ** 3) return `${(num / 1024 ** 2).toFixed(1)} MB`;
  return `${(num / 1024 ** 3).toFixed(2)} GB`;
}

/** Render garis pohon ala perintah `tree` (├──, └──, │) untuk daftar folder. */
export function renderTreeLines(nodes, prefix = '') {
  const lines = [];
  (nodes || []).forEach((node, index) => {
    const isLast = index === nodes.length - 1;
    const connector = isLast ? '└── ' : '├── ';
    const suffix = node.fileCount ? ` (${node.fileCount})` : '';
    lines.push(`${prefix}${connector}${node.name}${suffix}`);
    if (node.children?.length) {
      lines.push(...renderTreeLines(node.children, `${prefix}${isLast ? '    ' : '│   '}`));
    }
  });
  return lines;
}

/** Nomor urut + daftar perusahaan untuk langkah pertama alur interaktif. */
export function buildCompanyListMessage(tree) {
  const lines = ['Pilih perusahaan tujuan dengan membalas nomor atau namanya.', 'Contoh: 1', ''];
  const companies = tree.companies || [];
  if (!companies.length) {
    lines.push('Belum ada perusahaan.');
    lines.push('Buat perusahaan dulu dengan perintah: /newcompany Nama Perusahaan');
    lines.push('');
  } else {
    companies.forEach((company, index) => {
      const suffix = company.fileCount ? `  (${company.fileCount} file)` : '';
      lines.push(`${index + 1}. ${company.name}${suffix}`);
    });
    lines.push('');
  }
  lines.push('Ketik /cancel untuk membatalkan.');
  return lines.join('\n').slice(0, 3800);
}

/** Langkah 1: file diterima → tanya perusahaan. */
export function buildCompanyPrompt({ originalName, sizeBytes, tree }) {
  return [
    'File diterima.',
    `Nama  : ${originalName}`,
    `Ukuran: ${formatBytes(sizeBytes)}`,
    '',
    buildCompanyListMessage(tree),
  ]
    .join('\n')
    .slice(0, 4000);
}

export function buildInvalidCompanyMessage(reason, tree) {
  return [reason, '', buildCompanyListMessage(tree)].join('\n').slice(0, 4000);
}

/** Daftar kategori & subfolder di bawah satu perusahaan (langkah 2). */
export function buildFolderListMessage(tree, { companyName = '' } = {}) {
  const lines = [companyName ? `Perusahaan : ${companyName}` : null, 'Pilih folder tujuan dengan membalas nomor kategori atau jalurnya.', 'Contoh: 1            → folder utama kategori 1', '        1/2026       → subfolder "2026" di kategori 1', ''].filter(
    (line) => line !== null,
  );
  if (!tree.categories?.length) {
    lines.push('Belum ada kategori di perusahaan ini.');
    lines.push('Buat kategori dulu dengan perintah: /newcategory Perusahaan/Kategori');
    lines.push('');
  } else {
    tree.categories.forEach((category, index) => {
      const suffix = category.fileCount ? `  (${category.fileCount} file)` : '';
      lines.push(`${index + 1}. ${category.name}${suffix}`);
      lines.push(...renderTreeLines(category.children, ''));
    });
    lines.push('');
  }
  lines.push('Ketik /cancel untuk membatalkan.');
  return lines.join('\n').slice(0, 3800);
}

/** Langkah 2: perusahaan dipilih → tanya kategori/folder. */
export function buildCategoryPrompt({ companyName, tree }) {
  return ['Perusahaan dipilih.', '', buildFolderListMessage(tree, { companyName })].join('\n').slice(0, 4000);
}

export function buildInvalidSelectionMessage(reason, tree, { companyName = '' } = {}) {
  return [reason, '', buildFolderListMessage(tree, { companyName })].join('\n').slice(0, 4000);
}

/** Langkah 3: folder dipilih → tanya nama file. */
export function buildAskNameMessage({ folderPath, originalName, timeoutSeconds }) {
  return [
    `Folder tujuan: ${folderPath}`,
    '',
    'Mau disimpan dengan nama apa?',
    '- Balas nama baru (contoh: Laporan Desember 2026), atau',
    `- Balas "skip" / "-" untuk memakai nama asli: ${originalName}`,
    '',
    `Jika tidak ada balasan dalam ${timeoutSeconds} detik, file otomatis disimpan dengan nama asli.`,
    'Ketik /cancel untuk membatalkan.',
  ].join('\n');
}

export function buildArchiveSuccessMessage({ file, autoNamed = false }) {
  const fullPath = file.displayPath || `/${file.relativePath}`;
  const lines = [
    'File berhasil diarsipkan.',
    '',
    `Path       : ${fullPath}`,
    `Perusahaan : ${file.companyName || '-'}`,
    `Nama       : ${file.name}`,
    `Ukuran     : ${formatBytes(file.sizeBytes)}`,
  ];
  if (autoNamed) lines.push('Catatan: disimpan dengan nama asli file.');
  lines.push('', 'File sudah muncul di dashboard WArsip.');
  return lines.join('\n');
}

export function buildFolderTreeMessage(tree) {
  const lines = ['Struktur arsip WArsip:', ''];
  const companies = tree.companies || [];
  if (!companies.length) {
    lines.push('(Belum ada perusahaan)');
    return lines.join('\n');
  }
  companies.forEach((company, index) => {
    const isLast = index === companies.length - 1;
    const connector = isLast ? '└── ' : '├── ';
    const indent = isLast ? '    ' : '│   ';
    const suffix = company.fileCount ? ` (${company.fileCount} file)` : '';
    lines.push(`${connector}${company.name}${suffix}`);
    const categories = company.children || [];
    categories.forEach((category, categoryIndex) => {
      const categoryLast = categoryIndex === categories.length - 1;
      const categoryConnector = categoryLast ? '└── ' : '├── ';
      const categoryIndent = categoryLast ? '    ' : '│   ';
      const categorySuffix = category.fileCount ? ` (${category.fileCount} file)` : '';
      lines.push(`${indent}${categoryConnector}${category.name}${categorySuffix}`);
      lines.push(...renderTreeLines(category.children, `${indent}${categoryIndent}`));
    });
  });
  const totals = tree.totals || {};
  lines.push(
    '',
    `Total: ${totals.companies || companies.length} perusahaan, ${totals.categories || 0} kategori, ${totals.folders || 0} folder, ${totals.files || 0} file`,
  );
  return lines.join('\n').slice(0, 3900);
}

export function buildCompaniesMessage(tree) {
  return buildCompanyListMessage(tree);
}

/* ------------------------------------------------------------------ */
/* Pencarian file `/cari`                                              */
/* ------------------------------------------------------------------ */

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** Tanggal ringkas gaya chat: `24 Des 2026`. */
export function formatShortDate(value) {
  if (!value) return '-';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()}`;
}

/** Label jenis file untuk daftar hasil: `PDF`, `XLSX`, atau nama kind. */
export function buildFileTypeLabel(file = {}) {
  const ext = String(file.extension || '').trim().toLowerCase();
  if (ext) return ext.toUpperCase();
  const kind = String(file.kind || '').trim().toLowerCase();
  return kind ? kind.charAt(0).toUpperCase() + kind.slice(1) : 'FILE';
}

/** Ringkasan kriteria pencarian untuk header balasan. */
export function describeSearchQuery({ name = null, type = null, company = null } = {}) {
  let text = '';
  if (name && type?.label) text = `"${name}" (${type.label})`;
  else if (name) text = `"${name}"`;
  else if (type?.label) text = `jenis ${type.label}`;
  if (company) text = text ? `${text} • perusahaan: ${company}` : `perusahaan: ${company}`;
  return text || '-';
}

export function buildSearchUsageMessage() {
  return [
    '*Pencarian file arsip*',
    '',
    'Format:',
    '/cari <nama file>',
    '   Contoh: /cari laporan',
    '',
    '/cari <nama file> <jenis>',
    '   Contoh: /cari laporan pdf',
    '   Contoh: /cari kontrak | docx',
    '   Contoh: /cari invoice type:pdf',
    '',
    '/cari <jenis>',
    '   Contoh: /cari pdf  ·  /cari gambar',
    '',
    'Filter opsional:',
    '   company:<nama perusahaan>   Contoh: company:ayalna',
    '   type:<ekstensi> / ext:<ekstensi>',
    '',
    'Jenis yang dikenali: pdf, doc, docx, xls, xlsx, ppt, pptx, txt, zip, rar, jpg, jpeg, png, webp, mp4, mov, gambar, dokumen, excel, word, video.',
    'Alias perintah: /search, /find',
  ].join('\n');
}

export function buildSearchNotFoundMessage({ query = {} } = {}) {
  return [
    `Hasil pencarian: ${describeSearchQuery(query)}`,
    'Tidak ada file yang cocok.',
    '',
    'Coba kata kunci yang lebih singkat (potongan nama file), periksa ejaan, atau lihat struktur folder dengan /folders.',
  ].join('\n');
}

export function buildSearchCompanyNotFoundMessage(companyQuery) {
  return [
    `Perusahaan "${companyQuery}" tidak ditemukan.`,
    'Ketik /companies untuk melihat daftar perusahaan, atau hapus filter company: dari pencarian.',
  ].join('\n');
}

/** Daftar hasil pencarian bernomor + ajakan membalas nomor untuk kirim ulang file. */
export function buildSearchResultsMessage({ query = {}, total = 0, files = [] } = {}) {
  if (!files.length) return buildSearchNotFoundMessage({ query });
  const truncated = Number(total) > files.length;
  const lines = [
    `Hasil pencarian: ${describeSearchQuery(query)}`,
    truncated
      ? `Ditemukan ${Number(total)} file (menampilkan ${files.length} terbaru):`
      : `Ditemukan ${files.length} file:`,
    '',
  ];
  files.forEach((file, index) => {
    const location = file.folderPath || `/${file.companyName || '-'}/${file.categoryName || '-'}`;
    lines.push(`${index + 1}. ${file.name}`);
    lines.push(`   Lokasi: ${location}`);
    lines.push(
      `   Info: ${buildFileTypeLabel(file)} • ${formatBytes(file.sizeBytes)} • ${formatShortDate(file.createdAt)}`,
    );
    lines.push('');
  });
  lines.push(
    'Balas nomor file (contoh: 1) untuk mengirim ulang file tersebut ke chat ini, atau ketik /batal untuk menutup.',
  );
  return lines.join('\n').slice(0, 3900);
}

export function buildSearchClosedMessage() {
  return 'Pencarian ditutup. Ketik /cari untuk mencari lagi.';
}

export function buildSearchExpiredMessage() {
  return 'Sesi pencarian berakhir. Ketik /cari untuk mencari lagi.';
}

/** Caption file yang dikirim ulang dari hasil pencarian. */
export function buildResendCaption(file = {}) {
  return [
    `File arsip: ${file.name}`,
    `Lokasi: ${file.folderPath || `/${file.companyName || '-'}/${file.categoryName || '-'}`}`,
    `Info: ${buildFileTypeLabel(file)} • ${formatBytes(file.sizeBytes)} • ${formatShortDate(file.createdAt)}`,
  ].join('\n');
}


/* ------------------------------------------------------------------ */
/* Access control bot WhatsApp (whitelist nomor per perusahaan)        */
/* ------------------------------------------------------------------ */

/**
 * Penolakan sopan untuk nomor yang belum terdaftar di whitelist.
 * Pesan ini WAJIB tetap tercatat di `whatsapp_messages` (dikirim via sendBotReply).
 */
export function buildWhatsappAccessDeniedMessage({ isMedia = false } = {}) {
  const lines = [
    'Maaf, nomor WhatsApp Anda belum terdaftar dalam whitelist akses arsip WArsip.',
    'Hubungi Admin untuk mendapatkan akses.',
  ];
  if (isMedia) lines.push('', 'File yang Anda kirim tidak disimpan.');
  return lines.join('\n');
}

/** Penolakan untuk perintah yang hanya boleh dijalankan nomor Admin/Super Admin. */
export function buildWhatsappAdminOnlyMessage(command) {
  return [
    `Perintah /${command} hanya dapat dijalankan oleh Admin WArsip.`,
    'Hubungi Admin jika Anda memerlukan perusahaan atau folder baru.',
  ].join('\n');
}

/** Penolakan ketika nomor punya akses tetapi perusahaan target berada di luar aksesnya. */
export function buildWhatsappCompanyAccessDeniedMessage() {
  return [
    'Anda tidak memiliki akses ke perusahaan ini.',
    'Ketik /folders atau /companies untuk melihat perusahaan yang tersedia untuk nomor Anda.',
  ].join('\n');
}

export function buildHelpMessage() {
  return [
    '*WArsip — Panduan Perintah*',
    '',
    'Kirim file apa saja (PDF, dokumen, gambar, video, audio, ZIP) ke chat ini untuk diarsipkan.',
    'Alurnya 3 langkah: pilih *Perusahaan* → pilih *Kategori/Subfolder* → tentukan *Nama File*.',
    '',
    'Perintah yang tersedia:',
    '/newcompany <Nama Perusahaan>',
    '   Membuat perusahaan baru (langsung tersimpan di database & folder server).',
    '   Contoh: /newcompany PT. Ayalna Inovasi Group',
    '',
    '/newcategory <Perusahaan>/<NamaKategori>',
    '   Membuat kategori utama baru di bawah perusahaan.',
    '   Contoh: /newcategory PT. Ayalna Inovasi Group/Keuangan',
    '',
    '/newfolder <Kategori>/<Subfolder>[/<Subfolder>…]',
    '   Membuat subfolder bertingkat tanpa batas (rantai induk dibuat otomatis).',
    '   Contoh: /newfolder Keuangan/2026/Q4/Desember',
    '           /newfolder PT. Ayalna Inovasi Group/Keuangan/2026/Pajak',
    '',
    '/cari <kata kunci> [jenis]',
    '   Mencari file yang sudah diarsipkan berdasarkan nama file dan/atau jenis file.',
    '   Contoh: /cari laporan',
    '           /cari laporan pdf   ·   /cari kontrak | docx',
    '           /cari invoice type:pdf   ·   /cari desain ext:png',
    '           /cari pdf   ·   /cari gambar',
    '           /cari laporan pdf company:ayalna',
    '   Balas nomor hasil (mis. 1) untuk dikirim ulang ke chat ini, /batal untuk menutup.',
    '   Alias perintah: /search, /find',
    '',
    '/folders',
    '   Menampilkan struktur perusahaan → kategori → folder.',
    '',
    '/companies',
    '   Menampilkan daftar perusahaan.',
    '',
    '/help',
    '   Menampilkan panduan ini.',
    '',
    'Saat memilih folder, balas nomor kategori (mis. 1) atau jalurnya (mis. 1/2026).',
  ].join('\n');
}

/** Cocokkan balasan user (nomor atau nama) dengan daftar perusahaan. */
export function resolveCompanySelection(tree, rawInput) {
  const input = String(rawInput || '').trim();
  if (!input) return { error: 'Pilihan perusahaan kosong.' };
  const companies = tree.companies || [];
  let company = null;
  if (/^\d+$/.test(input)) company = companies[Number(input) - 1] || null;
  if (!company) {
    const needle = input.toLowerCase();
    company =
      companies.find((item) => item.name.toLowerCase() === needle) ||
      companies.find((item) => String(item.slug || '').toLowerCase() === needle) ||
      companies.find((item) => String(item.shortName || '').toLowerCase() === needle) ||
      companies.find((item) => item.name.toLowerCase().includes(needle)) ||
      null;
  }
  if (!company) return { error: `Perusahaan "${input}" tidak ditemukan.` };
  return { company, companyId: company.id, companyName: company.name, companySlug: company.slug };
}

/** Cocokkan balasan user (nomor kategori atau jalur `1/2026/Pajak`) dengan pohon folder. */
export function resolveFolderSelection(tree, rawInput, { prefix = '' } = {}) {
  const parts = String(rawInput || '')
    .trim()
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean);
  if (!parts.length) return { error: 'Pilihan folder kosong.' };

  const [first, ...rest] = parts;
  let category = null;
  if (/^\d+$/.test(first)) category = tree.categories[Number(first) - 1] || null;
  if (!category) {
    category = tree.categories.find((item) => item.name.toLowerCase() === first.toLowerCase()) || null;
  }
  if (!category) return { error: `Kategori "${first}" tidak ditemukan.` };

  let current = null;
  let children = category.children || [];
  const pathNames = [category.name];
  for (const token of rest) {
    let found = children.find((child) => child.name.toLowerCase() === token.toLowerCase());
    if (!found && /^\d+$/.test(token)) found = children[Number(token) - 1] || null;
    if (!found) {
      return {
        error: `Folder "${token}" tidak ditemukan di /${[prefix, ...pathNames].filter(Boolean).join('/')}.`,
      };
    }
    current = found;
    children = found.children || [];
    pathNames.push(found.name);
  }

  return {
    category,
    folder: current,
    categoryId: category.id,
    folderId: current ? current.id : null,
    path: `/${[prefix, ...pathNames].filter(Boolean).join('/')}`,
  };
}
