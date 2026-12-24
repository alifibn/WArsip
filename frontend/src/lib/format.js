const numberFormatter = new Intl.NumberFormat('id-ID');
const dateFormatter = new Intl.DateTimeFormat('id-ID', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});
const dateTimeFormatter = new Intl.DateTimeFormat('id-ID', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const timeFormatter = new Intl.DateTimeFormat('id-ID', {
  hour: '2-digit',
  minute: '2-digit',
});

export function formatBytes(bytes, decimals = 1) {
  const value = Number(bytes || 0);
  if (!Number.isFinite(value) || value <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
  const result = value / 1024 ** index;
  const digits = index === 0 ? 0 : result >= 100 ? 0 : decimals;
  return `${result.toFixed(digits).replace('.', ',')} ${units[index]}`;
}

export function formatNumber(value) {
  return numberFormatter.format(Number(value || 0));
}

export function formatDate(value, { withTime = false, timeOnly = false } = {}) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  if (timeOnly) return timeFormatter.format(date);
  return (withTime ? dateTimeFormatter : dateFormatter).format(date);
}

export function formatRelative(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const diff = Date.now() - date.getTime();
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (diff < 45_000) return 'baru saja';
  if (diff < hour) return `${Math.floor(diff / minute)} menit lalu`;
  if (diff < day) return `${Math.floor(diff / hour)} jam lalu`;
  if (diff < 2 * day) return 'kemarin';
  if (diff < 7 * day) return `${Math.floor(diff / day)} hari lalu`;
  return formatDate(date);
}

export function initials(name) {
  const clean = String(name || '?').trim();
  if (!clean) return '?';
  const parts = clean.split(/\s+/).slice(0, 2);
  return parts.map((part) => part.charAt(0).toUpperCase()).join('');
}

export function truncateMiddle(text, max = 42) {
  const value = String(text || '');
  if (value.length <= max) return value;
  const half = Math.floor((max - 1) / 2);
  return `${value.slice(0, half)}…${value.slice(-half)}`;
}

export function decimals(value, digits = 1) {
  if (value === null || value === undefined) return '—';
  return Number(value).toLocaleString('id-ID', { maximumFractionDigits: digits });
}

export const WHATSAPP_STATUS_META = {
  disconnected: { label: 'Belum terhubung', tone: 'neutral' },
  connecting: { label: 'Menghubungkan…', tone: 'warning' },
  qr: { label: 'Menunggu scan QR', tone: 'warning' },
  connected: { label: 'Terhubung', tone: 'success' },
  reconnecting: { label: 'Menghubungkan ulang…', tone: 'warning' },
  replaced: { label: 'Sesi digantikan', tone: 'danger' },
  need_rescan: { label: 'Perlu scan ulang', tone: 'danger' },
  error: { label: 'Gagal menyambung', tone: 'danger' },
  conflict: { label: 'Sesi dipakai proses lain', tone: 'danger' },
};

/** Tone badge/status dot untuk status WhatsApp Bot. */
export function whatsappTone(status) {
  return (WHATSAPP_STATUS_META[status] || WHATSAPP_STATUS_META.disconnected).tone;
}

/** Status transisi: dot diberi animasi pulse. */
export function isWhatsAppBusy(status) {
  return ['qr', 'connecting', 'reconnecting'].includes(status);
}

export const SOURCE_LABEL = {
  dashboard: 'Dashboard',
  whatsapp: 'WhatsApp',
  seed: 'Seed',
};

export const ACTIVITY_META = {
  upload: { label: 'Unggahan', tone: 'accent' },
  whatsapp_upload: { label: 'WhatsApp', tone: 'success' },
  file_renamed: { label: 'Ganti nama', tone: 'neutral' },
  file_moved: { label: 'Dipindahkan', tone: 'neutral' },
  file_deleted: { label: 'Dihapus', tone: 'danger' },
  folder_created: { label: 'Folder baru', tone: 'accent' },
  folder_renamed: { label: 'Folder diubah', tone: 'neutral' },
  folder_moved: { label: 'Folder dipindah', tone: 'neutral' },
  folder_deleted: { label: 'Folder dihapus', tone: 'danger' },
  company_created: { label: 'Perusahaan baru', tone: 'accent' },
  company_renamed: { label: 'Perusahaan diubah', tone: 'neutral' },
  company_updated: { label: 'Perusahaan diubah', tone: 'neutral' },
  company_deleted: { label: 'Perusahaan dihapus', tone: 'danger' },
  category_created: { label: 'Kategori baru', tone: 'accent' },
  category_renamed: { label: 'Kategori diubah', tone: 'neutral' },
  category_updated: { label: 'Kategori diubah', tone: 'neutral' },
  category_deleted: { label: 'Kategori dihapus', tone: 'danger' },
  settings_updated: { label: 'Pengaturan', tone: 'neutral' },
  password_changed: { label: 'Keamanan', tone: 'accent' },
  whatsapp_connected: { label: 'WhatsApp', tone: 'success' },
  whatsapp_disconnected: { label: 'WhatsApp', tone: 'warning' },
  whatsapp_logout: { label: 'WhatsApp', tone: 'neutral' },
};
