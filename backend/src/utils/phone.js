/**
 * WArsip — Helper nomor telepon / JID WhatsApp.
 *
 * Seluruh nomor di database (users.whatsapp_number &
 * company_whatsapp_whitelist.phone_number) WAJIB dalam format standar
 * `628xxxxxxxxxx` (tanpa `+`, tanpa spasi, tanpa `@s.whatsapp.net`).
 * Fungsi `normalizePhoneNumber()` menjadi satu-satunya pintu masuk
 * untuk menormalkan input pengguna maupun JID dari Baileys.
 *
 * Contoh:
 *   08123456789                    → 628123456789
 *   +62 812-3456-7890               → 628123456789
 *   628123456789@s.whatsapp.net    → 628123456789
 *   628123456789:12@s.whatsapp.net  → 628123456789
 */

/** Buang suffix JID (`@s.whatsapp.net`, `@c.us`, device `:12`) lalu ambil digit. */
function toDigits(input) {
  if (input === null || input === undefined) return '';
  let raw = String(input).trim();
  if (!raw) return '';
  const atIndex = raw.indexOf('@');
  if (atIndex !== -1) raw = raw.slice(0, atIndex);
  raw = raw.replace(/:\d+$/, '');
  return raw.replace(/\D/g, '');
}

/**
 * Normalisasi nomor telepon ke format standar `628xxxxxxxxxx`.
 * Mengembalikan `null` bila input kosong atau bukan nomor Indonesia yang valid.
 */
export function normalizePhoneNumber(input) {
  let digits = toDigits(input);
  if (!digits) return null;

  if (digits.startsWith('00')) digits = digits.slice(2); // 0062… → 62…
  if (digits.startsWith('620')) digits = `62${digits.slice(3)}`; // 62 0xx → 62xx
  else if (digits.startsWith('0')) digits = `62${digits.slice(1)}`; // 08xx → 628xx
  else if (digits.startsWith('8')) digits = `62${digits}`; // 8xx → 628xx

  // Format final: 62 + 8–15 digit (total 10–17 digit, panjang wajar nomor seluler).
  if (!/^62\d{8,15}$/.test(digits)) return null;
  return digits;
}

/** Apakah input dapat dinormalkan menjadi nomor WhatsApp Indonesia yang valid? */
export function isValidPhoneNumber(input) {
  return normalizePhoneNumber(input) !== null;
}

/** Tampilan ramah untuk UI: 628123456789 → 0812-3456-7890. */
export function formatPhoneForDisplay(input) {
  const normalized = normalizePhoneNumber(input);
  if (!normalized) return String(input ?? '');
  const local = normalized.replace(/^62/, '0');
  const groups = local.match(/.{1,4}/g) || [local];
  return groups.join('-');
}
