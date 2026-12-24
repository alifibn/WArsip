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

export function buildFolderListMessage(tree) {
  const lines = [
    'Pilih folder tujuan dengan membalas nomor kategori atau jalurnya.',
    'Contoh: 1            → folder utama kategori 1',
    '        1/2026       → subfolder "2026" di kategori 1',
    '',
  ];
  if (!tree.categories.length) {
    lines.push('Belum ada kategori.');
    lines.push('Buat kategori dulu dengan perintah: /newcategory NamaKategori');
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

export function buildMediaPrompt({ originalName, sizeBytes, tree }) {
  return [
    'File diterima.',
    `Nama  : ${originalName}`,
    `Ukuran: ${formatBytes(sizeBytes)}`,
    '',
    buildFolderListMessage(tree),
  ]
    .join('\n')
    .slice(0, 4000);
}

export function buildInvalidSelectionMessage(reason, tree) {
  return [reason, '', buildFolderListMessage(tree)].join('\n').slice(0, 4000);
}

export function buildAskNameMessage({ folderPath, originalName, timeoutSeconds }) {
  return [
    `Folder tujuan: ${folderPath}`,
    '',
    'Mau disimpan dengan nama apa?',
    `- Balas nama baru (contoh: Laporan Desember 2026), atau`,
    `- Balas "skip" / "-" untuk memakai nama asli: ${originalName}`,
    '',
    `Jika tidak ada balasan dalam ${timeoutSeconds} detik, file otomatis disimpan dengan nama asli.`,
    'Ketik /cancel untuk membatalkan.',
  ].join('\n');
}

export function buildArchiveSuccessMessage({ file, autoNamed = false }) {
  const lines = [
    'File berhasil diarsipkan.',
    '',
    `Path   : /${file.relativePath}`,
    `Nama   : ${file.name}`,
    `Ukuran : ${formatBytes(file.sizeBytes)}`,
  ];
  if (autoNamed) lines.push('Catatan: disimpan dengan nama asli file.');
  lines.push('', 'File sudah muncul di dashboard WArsip.');
  return lines.join('\n');
}

export function buildFolderTreeMessage(tree) {
  const lines = ['Struktur arsip WArsip:', ''];
  if (!tree.categories.length) {
    lines.push('(Belum ada kategori)');
    return lines.join('\n');
  }
  tree.categories.forEach((category, index) => {
    const isLast = index === tree.categories.length - 1;
    const connector = isLast ? '└── ' : '├── ';
    const indent = isLast ? '    ' : '│   ';
    const suffix = category.fileCount ? ` (${category.fileCount} file)` : '';
    lines.push(`${connector}${category.name}${suffix}`);
    lines.push(...renderTreeLines(category.children, indent));
  });
  lines.push('', `Total: ${tree.totals.categories} kategori, ${tree.totals.folders} folder, ${tree.totals.files} file`);
  return lines.join('\n').slice(0, 3900);
}

export function buildHelpMessage() {
  return [
    '*WArsip — Panduan Perintah*',
    '',
    'Kirim file apa saja (PDF, dokumen, gambar, video, audio, ZIP) ke chat ini untuk diarsipkan.',
    '',
    'Perintah yang tersedia:',
    '/newcategory <NamaKategori>',
    '   Membuat kategori utama baru.',
    '   Contoh: /newcategory Keuangan',
    '',
    '/newfolder <Kategori>/<Subfolder>',
    '   Membuat subfolder (boleh bertingkat).',
    '   Contoh: /newfolder Keuangan/2026/Pajak',
    '',
    '/folders',
    '   Menampilkan struktur kategori dan folder.',
    '',
    '/help',
    '   Menampilkan panduan ini.',
    '',
    'Saat memilih folder, balas nomor kategori (mis. 1) atau jalurnya (mis. 1/2026).',
  ].join('\n');
}

/** Cocokkan balasan user (nomor kategori atau jalur `1/2026/Pajak`) dengan pohon folder. */
export function resolveFolderSelection(tree, rawInput) {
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
    if (!found) return { error: `Folder "${token}" tidak ditemukan di /${pathNames.join('/')}.` };
    current = found;
    children = found.children || [];
    pathNames.push(found.name);
  }

  return {
    category,
    folder: current,
    categoryId: category.id,
    folderId: current ? current.id : null,
    path: `/${pathNames.join('/')}`,
  };
}
