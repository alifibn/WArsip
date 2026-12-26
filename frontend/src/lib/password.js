/**
 * Generator password acak yang kuat (dipakai form Manajemen User).
 * Kombinasi huruf besar, huruf kecil, angka, dan simbol aman (@ # $ ! % * ?).
 * Menggunakan `crypto.getRandomValues` agar tidak lemah seperti Math.random().
 */

const LOWER = 'abcdefghijkmnopqrstuvwxyz'; // tanpa l/I/o agar mudah dibaca
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';
const SYMBOLS = '@#$!%*?';
const ALL = LOWER + UPPER + DIGITS + SYMBOLS;

function randomIndex(max) {
  const buffer = new Uint32Array(1);
  crypto.getRandomValues(buffer);
  return buffer[0] % max;
}

function pick(chars) {
  return chars[randomIndex(chars.length)];
}

function shuffle(items) {
  const array = [...items];
  for (let i = array.length - 1; i > 0; i -= 1) {
    const j = randomIndex(i + 1);
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

/**
 * Buat password acak kuat (default 14 karakter, minimal 8).
 * Dijamin memuat minimal 1 huruf besar, 1 huruf kecil, 1 angka, dan 1 simbol.
 */
export function generatePassword(length = 14) {
  const size = Math.min(Math.max(Number(length) || 14, 8), 40);
  const required = [pick(UPPER), pick(LOWER), pick(DIGITS), pick(SYMBOLS)];
  const rest = Array.from({ length: size - required.length }, () => pick(ALL));
  return shuffle([...required, ...rest]).join('');
}
