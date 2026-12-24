import fs from 'node:fs';
import path from 'node:path';

/** Fallback klasifikasi file bila microservice Python tidak dapat dihubungi. */
const KIND_BY_EXT = {
  jpg: 'image', jpeg: 'image', png: 'image', gif: 'image', webp: 'image', bmp: 'image',
  tif: 'image', tiff: 'image', svg: 'image', avif: 'image', heic: 'image',
  mp4: 'video', mov: 'video', mkv: 'video', avi: 'video', webm: 'video', m4v: 'video', '3gp': 'video',
  mp3: 'audio', wav: 'audio', ogg: 'audio', m4a: 'audio', aac: 'audio', flac: 'audio', opus: 'audio',
  zip: 'archive', rar: 'archive', '7z': 'archive', tar: 'archive', gz: 'archive', tgz: 'archive', bz2: 'archive',
  pdf: 'document', doc: 'document', docx: 'document', xls: 'document', xlsx: 'document',
  ppt: 'document', pptx: 'document', txt: 'document', md: 'document', csv: 'document',
  json: 'document', rtf: 'document', odt: 'document', ods: 'document', odp: 'document',
  xml: 'document', log: 'document', yml: 'document', yaml: 'document',
};

const MIME_BY_EXT = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', json: 'application/json',
  xml: 'application/xml', yml: 'text/yaml', yaml: 'text/yaml', log: 'text/plain',
  zip: 'application/zip', rar: 'application/vnd.rar', '7z': 'application/x-7z-compressed',
  tar: 'application/x-tar', gz: 'application/gzip',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
  webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp',
  mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', ogg: 'audio/ogg',
};

export function kindFromExtension(ext = '') {
  return KIND_BY_EXT[String(ext).replace(/^\./, '').toLowerCase()] || 'other';
}

export function mimeFromExtension(ext = '') {
  return MIME_BY_EXT[String(ext).replace(/^\./, '').toLowerCase()] || 'application/octet-stream';
}

/** Metadata minimal saat Python service sedang tidak tersedia. */
export function basicMetadata(absPath, originalName) {
  const extWithDot = path.extname(originalName || '').toLowerCase();
  const extension = extWithDot.replace(/^\./, '');
  let sizeBytes = 0;
  try {
    sizeBytes = fs.statSync(absPath).size;
  } catch {
    sizeBytes = 0;
  }
  return {
    kind: kindFromExtension(extension),
    extension,
    mime_type: mimeFromExtension(extension),
    size_bytes: sizeBytes,
    width: null,
    height: null,
    page_count: null,
    title: null,
    author: null,
    excerpt: null,
    thumbnail_created: false,
    details: { note: 'Metadata dasar (microservice Python tidak tersedia)' },
  };
}

/** Ekstensi & tipe MIME untuk file teks yang bisa dipreview di dashboard. */
export const TEXT_PREVIEW_EXT = new Set(['txt', 'md', 'csv', 'json', 'log', 'xml', 'yml', 'yaml', 'ini', 'conf']);
