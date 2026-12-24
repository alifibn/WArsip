import zlib from 'node:zlib';
import JSZip from 'jszip';

// ------------------------------------------------------------------
// PNG encoder minimal (truecolor 8-bit) — tanpa dependensi native
// ------------------------------------------------------------------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([length, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgb) {
  const stride = width * 3 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * stride] = 0;
    rgb.copy(raw, y * stride + 1, y * width * 3, (y + 1) * width * 3);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const mix = (a, b, t) => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];
const lighten = (color, amount) => mix(color, [255, 255, 255], amount);
const darken = (color, amount) => mix(color, [0, 0, 0], amount);

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createCanvas(width, height) {
  const rgb = Buffer.alloc(width * height * 3);
  const blendPixel = (x, y, color, alpha = 1) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const idx = (y * width + x) * 3;
    rgb[idx] = Math.round(rgb[idx] * (1 - alpha) + color[0] * alpha);
    rgb[idx + 1] = Math.round(rgb[idx + 1] * (1 - alpha) + color[1] * alpha);
    rgb[idx + 2] = Math.round(rgb[idx + 2] * (1 - alpha) + color[2] * alpha);
  };
  return {
    rgb,
    fill(color) {
      for (let i = 0; i < width * height; i += 1) {
        rgb[i * 3] = color[0];
        rgb[i * 3 + 1] = color[1];
        rgb[i * 3 + 2] = color[2];
      }
      return this;
    },
    gradient(topLeft, bottomRight) {
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const t = (x / width) * 0.55 + (y / height) * 0.45;
          const idx = (y * width + x) * 3;
          rgb[idx] = Math.round(topLeft[0] + (bottomRight[0] - topLeft[0]) * t);
          rgb[idx + 1] = Math.round(topLeft[1] + (bottomRight[1] - topLeft[1]) * t);
          rgb[idx + 2] = Math.round(topLeft[2] + (bottomRight[2] - topLeft[2]) * t);
        }
      }
      return this;
    },
    rect(x, y, w, h, color, alpha = 1) {
      const x0 = Math.max(0, Math.round(x));
      const y0 = Math.max(0, Math.round(y));
      const x1 = Math.min(width, Math.round(x + w));
      const y1 = Math.min(height, Math.round(y + h));
      for (let py = y0; py < y1; py += 1) {
        for (let px = x0; px < x1; px += 1) blendPixel(px, py, color, alpha);
      }
      return this;
    },
    circle(cx, cy, r, color, alpha = 1) {
      const x0 = Math.max(0, Math.floor(cx - r));
      const x1 = Math.min(width - 1, Math.ceil(cx + r));
      const y0 = Math.max(0, Math.floor(cy - r));
      const y1 = Math.min(height - 1, Math.ceil(cy + r));
      for (let py = y0; py <= y1; py += 1) {
        for (let px = x0; px <= x1; px += 1) {
          const dx = px - cx;
          const dy = py - cy;
          if (dx * dx + dy * dy <= r * r) blendPixel(px, py, color, alpha);
        }
      }
      return this;
    },
    ring(cx, cy, r, thickness, color, alpha = 1) {
      const inner = Math.max(0, r - thickness);
      const x0 = Math.max(0, Math.floor(cx - r));
      const x1 = Math.min(width - 1, Math.ceil(cx + r));
      const y0 = Math.max(0, Math.floor(cy - r));
      const y1 = Math.min(height - 1, Math.ceil(cy + r));
      for (let py = y0; py <= y1; py += 1) {
        for (let px = x0; px <= x1; px += 1) {
          const dx = px - cx;
          const dy = py - cy;
          const d2 = dx * dx + dy * dy;
          if (d2 <= r * r && d2 >= inner * inner) blendPixel(px, py, color, alpha);
        }
      }
      return this;
    },
  };
}

const ART_PALETTES = [
  { bg: [245, 241, 234], ink: [28, 27, 24], accent: [46, 86, 75], soft: [214, 206, 192], highlight: [176, 137, 104] },
  { bg: [27, 38, 35], ink: [240, 237, 230], accent: [74, 122, 108], soft: [48, 61, 56], highlight: [198, 178, 148] },
  { bg: [233, 227, 216], ink: [40, 38, 34], accent: [31, 58, 52], soft: [201, 192, 178], highlight: [137, 113, 88] },
];

/** Komposisi abstrak bertema "Neutral Elegance" untuk gambar dummy galeri. */
export function buildArtPng({ width = 1200, height = 800, seed = 0 } = {}) {
  const palette = ART_PALETTES[seed % ART_PALETTES.length];
  const rand = mulberry32(seed * 7919 + 17);
  const canvas = createCanvas(width, height).gradient(lighten(palette.bg, 0.02), darken(palette.bg, 0.05));
  const variant = seed % 4;

  if (variant === 0) {
    canvas.circle(width * 0.74, height * 0.36, height * 0.28, palette.accent);
    canvas.ring(width * 0.74, height * 0.36, height * 0.37, 2, palette.ink, 0.25);
    canvas.rect(width * 0.08, height * 0.14, 10, height * 0.62, palette.ink);
    for (let i = 0; i < 4; i += 1) {
      canvas.rect(width * 0.11, height * (0.2 + i * 0.08), width * 0.22, 2, palette.soft, 0.9);
    }
    canvas.rect(width * 0.08, height * 0.84, width * 0.14, 8, palette.highlight);
    canvas.circle(width * 0.88, height * 0.82, 26 + rand() * 10, palette.soft, 0.9);
  } else if (variant === 1) {
    for (let x = 0; x <= width; x += 80) canvas.rect(x, 0, 1, height, palette.soft, 0.35);
    for (let y = 0; y <= height; y += 80) canvas.rect(0, y, width, 1, palette.soft, 0.35);
    canvas.rect(width * 0.52, height * 0.22, width * 0.34, height * 0.5, palette.accent);
    canvas.rect(width * 0.46, height * 0.16, width * 0.34, height * 0.5, palette.ink, 0.07);
    canvas.circle(width * 0.28, height * 0.62, height * 0.2, palette.highlight, 0.95);
    canvas.rect(width * 0.1, height * 0.14, width * 0.1, 6, palette.ink);
  } else if (variant === 2) {
    const bands = 7;
    const colors = [palette.soft, palette.bg, lighten(palette.accent, 0.55), palette.bg];
    for (let i = 0; i < bands; i += 1) {
      canvas.rect(0, (height / bands) * i, width, height / bands, colors[i % colors.length], 0.9);
    }
    canvas.circle(width * 0.68, height * 0.5, height * 0.24, palette.accent);
    canvas.ring(width * 0.3, height * 0.5, height * 0.3, 2, palette.ink, 0.4);
    canvas.rect(width * 0.08, height * 0.44, width * 0.16, 10, palette.ink);
  } else {
    canvas.fill(palette.accent);
    canvas.rect(width * 0.14, height * 0.16, width * 0.72, height * 0.68, palette.bg);
    for (let i = 0; i < 5; i += 1) {
      canvas.rect(width * 0.2, height * (0.3 + i * 0.09), width * (0.4 - i * 0.04), 3, palette.ink, 0.55);
    }
    canvas.circle(width * 0.72, height * 0.34, height * 0.11, palette.highlight);
    canvas.rect(width * 0.2, height * 0.24, width * 0.14, 8, palette.ink);
  }
  return encodePng(width, height, canvas.rgb);
}

// ------------------------------------------------------------------
// PDF generator minimal (1+ halaman, teks Helvetica) — valid untuk PyMuPDF
// ------------------------------------------------------------------
function pdfEscape(text) {
  return String(text)
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function buildPageContent({ title, subtitle, lines, pageIndex, pageCount, accent, footerNote }) {
  const ops = [];
  if (pageIndex === 0) {
    ops.push('1 1 1 rg 0 0 595 842 re f');
    ops.push(`${accent} rg 0 722 595 120 re f`);
    ops.push('0.95 0.94 0.91 rg BT /F3 9 Tf 48 806 Td (WARSIP / ARSIP DIGITAL) Tj ET');
    ops.push(`0.11 0.106 0.094 rg BT /F1 25 Tf 48 648 Td (${pdfEscape(title)}) Tj ET`);
    let y = 614;
    if (subtitle) {
      ops.push(`0.42 0.404 0.376 rg BT /F2 12 Tf 48 ${y} Td (${pdfEscape(subtitle)}) Tj ET`);
      y -= 30;
    }
    ops.push(`0.898 0.886 0.863 RG 1 w 48 ${y + 14} m 547 ${y + 14} l S`);
    y -= 20;
    ops.push('0.11 0.106 0.094 rg');
    for (const line of lines) {
      if (y < 130) break;
      ops.push(`BT /F2 11 Tf 48 ${y} Td (${pdfEscape(line)}) Tj ET`);
      y -= 25;
    }
    ops.push(`${accent} rg 48 92 60 3 re f`);
    ops.push(`0.45 0.43 0.40 rg BT /F3 8.5 Tf 48 68 Td (${pdfEscape(footerNote)}) Tj ET`);
    ops.push(`0.45 0.43 0.40 rg BT /F3 8.5 Tf 452 68 Td (Halaman 1 / ${pageCount}) Tj ET`);
  } else {
    ops.push('1 1 1 rg 0 0 595 842 re f');
    ops.push(`${accent} rg 0 812 595 30 re f`);
    ops.push(`0.95 0.94 0.91 rg BT /F3 8 Tf 48 823 Td (WARSIP / ${pdfEscape(title.slice(0, 46))}) Tj ET`);
    ops.push(`0.11 0.106 0.094 rg BT /F1 15 Tf 48 764 Td (${pdfEscape(title)} - Lampiran ${pageIndex + 1}) Tj ET`);
    let y = 724;
    const paragraphs = lines.length ? lines : ['Lampiran dokumen arsip.'];
    for (let i = 0; i < 12; i += 1) {
      const line = paragraphs[(i + pageIndex) % paragraphs.length].slice(0, 112);
      ops.push(`BT /F2 10.5 Tf 48 ${y} Td (${pdfEscape(line)}) Tj ET`);
      y -= 26;
    }
    ops.push(`0.45 0.43 0.40 rg BT /F3 8.5 Tf 452 44 Td (Halaman ${pageIndex + 1} / ${pageCount}) Tj ET`);
  }
  return ops.join('\n');
}

export function buildPdf({
  title,
  subtitle = '',
  lines = [],
  pageCount = 1,
  accent = '0.122 0.227 0.204',
  footerNote = 'Dokumen arsip WArsip',
}) {
  const objects = [];
  const push = (body) => {
    objects.push(body);
    return objects.length;
  };
  const catalogId = push('');
  const pagesId = push('');
  const fontBoldId = push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  const fontRegId = push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const fontMonoId = push('<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>');
  const pageIds = [];
  for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
    const content = buildPageContent({ title, subtitle, lines, pageIndex, pageCount, accent, footerNote });
    const contentId = push(`<< /Length ${Buffer.byteLength(content, 'utf8')} >>\nstream\n${content}\nendstream`);
    const pageId = push(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontBoldId} 0 R /F2 ${fontRegId} 0 R /F3 ${fontMonoId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;

  const chunks = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'binary')];
  let offset = chunks[0].length;
  const offsets = [0];
  objects.forEach((body, index) => {
    offsets.push(offset);
    const part = Buffer.from(`${index + 1} 0 obj\n${body}\nendobj\n`, 'utf8');
    chunks.push(part);
    offset += part.length;
  });
  const xrefOffset = offset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  xref += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(Buffer.from(xref, 'utf8'));
  return Buffer.concat(chunks);
}

// ------------------------------------------------------------------
// OOXML & ZIP dummy (memakai JSZip) — metadata diekstrak oleh Python
// ------------------------------------------------------------------
const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

function xmlEscape(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function corePropsXml(title, author) {
  return `${XML_HEADER}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xmlEscape(title)}</dc:title><dc:creator>${xmlEscape(author)}</dc:creator></cp:coreProperties>`;
}

export async function buildDocx({ title = 'Dokumen', author = 'WArsip', paragraphs = [] }) {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `${XML_HEADER}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
  );
  zip.file(
    '_rels/.rels',
    `${XML_HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
  );
  zip.file('docProps/core.xml', corePropsXml(title, author));
  const body = paragraphs.map((text) => `<w:p><w:r><w:t xml:space="preserve">${xmlEscape(text)}</w:t></w:r></w:p>`).join('');
  zip.file(
    'word/document.xml',
    `${XML_HEADER}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`,
  );
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

function columnName(index) {
  let name = '';
  let n = index;
  do {
    name = String.fromCharCode(65 + (n % 26)) + name;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return name;
}

export async function buildXlsx({ title = 'Spreadsheet', author = 'WArsip', sheets = [] }) {
  const zip = new JSZip();
  const sheetList = sheets.length ? sheets : [{ name: 'Sheet1', rows: [['Data']] }];
  const sheetOverrides = sheetList
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join('');
  zip.file(
    '[Content_Types].xml',
    `${XML_HEADER}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheetOverrides}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
  );
  zip.file(
    '_rels/.rels',
    `${XML_HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
  );
  zip.file('docProps/core.xml', corePropsXml(title, author));
  const sheetsXml = sheetList
    .map((sheet, i) => `<sheet name="${xmlEscape(sheet.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join('');
  zip.file(
    'xl/workbook.xml',
    `${XML_HEADER}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheetsXml}</sheets></workbook>`,
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    `${XML_HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheetList
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
      )
      .join('')}</Relationships>`,
  );
  sheetList.forEach((sheet, i) => {
    const rowsXml = (sheet.rows || [])
      .map(
        (row, r) =>
          `<row r="${r + 1}">${row
            .map((value, c) => `<c r="${columnName(c)}${r + 1}" t="inlineStr"><is><t>${xmlEscape(value)}</t></is></c>`)
            .join('')}</row>`,
      )
      .join('');
    zip.file(
      `xl/worksheets/sheet${i + 1}.xml`,
      `${XML_HEADER}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowsXml}</sheetData></worksheet>`,
    );
  });
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

export async function buildPptx({ title = 'Presentasi', author = 'WArsip', slides = [] }) {
  const zip = new JSZip();
  const slideList = slides.length ? slides : [{ title: 'Slide 1', lines: ['Konten presentasi'] }];
  const slideOverrides = slideList
    .map(
      (_, i) =>
        `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
    )
    .join('');
  zip.file(
    '[Content_Types].xml',
    `${XML_HEADER}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>${slideOverrides}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
  );
  zip.file(
    '_rels/.rels',
    `${XML_HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
  );
  zip.file('docProps/core.xml', corePropsXml(title, author));
  zip.file(
    'ppt/presentation.xml',
    `${XML_HEADER}<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldSz cx="9144000" cy="6858000"/><p:sldIdLst>${slideList
      .map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`)
      .join('')}</p:sldIdLst></p:presentation>`,
  );
  zip.file(
    'ppt/_rels/presentation.xml.rels',
    `${XML_HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${slideList
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`,
      )
      .join('')}</Relationships>`,
  );
  slideList.forEach((slide, i) => {
    const paragraphs = [slide.title, ...(slide.lines || [])]
      .map((line) => `<a:p><a:r><a:t>${xmlEscape(line)}</a:t></a:r></a:p>`)
      .join('');
    zip.file(
      `ppt/slides/slide${i + 1}.xml`,
      `${XML_HEADER}<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Content"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${paragraphs}</p:txBody></p:sp></p:spTree></p:cSld></p:sld>`,
    );
  });
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

export async function buildZip(entries) {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(entries)) zip.file(name, content);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
