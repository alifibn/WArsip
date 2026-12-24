/** Utilitas slug: dipakai untuk nama folder fisik di storage (company/category). */
export function toSlug(input, { fallback = 'arsip', maxLength = 80 } = {}) {
  const base = String(input ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '');
  return base || fallback;
}

/** Cari slug unik di dalam daftar slug yang sudah terpakai (menambah -2, -3, ...). */
export function uniqueSlug(base, taken) {
  const used = taken instanceof Set ? taken : new Set(taken || []);
  if (!used.has(base)) return base;
  let counter = 2;
  while (counter < 1000) {
    const candidate = `${base}-${counter}`;
    if (!used.has(candidate)) return candidate;
    counter += 1;
  }
  return `${base}-${Date.now()}`;
}
