/**
 * Helper nomor WhatsApp di frontend (sama dengan aturan backend).
 * Semua nomor disimpan/ditampilkan dalam format standar `628xxxxxxxxxx`.
 */

export function normalizePhoneNumber(input) {
  if (input === null || input === undefined) return null;
  let raw = String(input).trim();
  if (!raw) return null;
  const atIndex = raw.indexOf('@');
  if (atIndex !== -1) raw = raw.slice(0, atIndex);
  raw = raw.replace(/:\d+$/, '');
  let digits = raw.replace(/\D/g, '');
  if (!digits) return null;

  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('620')) digits = `62${digits.slice(3)}`;
  else if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
  else if (digits.startsWith('8')) digits = `62${digits}`;

  if (!/^62\d{8,15}$/.test(digits)) return null;
  return digits;
}

/** Tampilan ramah: 628123456789 → 0812-3456-7890. */
export function formatPhoneDisplay(input) {
  const normalized = normalizePhoneNumber(input);
  if (!normalized) return String(input ?? '');
  const local = normalized.replace(/^62/, '0');
  const groups = local.match(/.{1,4}/g) || [local];
  return groups.join('-');
}
