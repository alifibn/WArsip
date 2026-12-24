/**
 * Preferensi pohon arsip (`/arsip`) yang dipersist di localStorage:
 *   - status collapse/expand per node  → `warsip_arsip_tree_expanded_v1`
 *   - urutan kustom (fallback optimistik) → `warsip_arsip_tree_order_v1`
 *
 * Semua akses dibungkus try/catch agar aman saat storage diblokir,
 * penuh, atau JSON-nya rusak (tidak pernah membuat halaman crash).
 */
export const EXPANDED_STORAGE_KEY = 'warsip_arsip_tree_expanded_v1';
export const ORDER_STORAGE_KEY = 'warsip_arsip_tree_order_v1';

function getStorage() {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage || null;
  } catch {
    return null;
  }
}

function readJson(key) {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeJson(key, value) {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    /* kuota penuh / storage diblokir — state React tetap berjalan */
  }
}

/** @returns {Set<string>|null} `null` = belum pernah menyimpan preferensi (pengguna baru). */
export function readExpandedKeys() {
  const data = readJson(EXPANDED_STORAGE_KEY);
  if (!data) return null;
  const list = Array.isArray(data) ? data : Array.isArray(data.keys) ? data.keys : null;
  if (!list) return null;
  return new Set(list.filter((key) => typeof key === 'string' && key));
}

export function writeExpandedKeys(keys) {
  const list = Array.from(keys || []).filter((key) => typeof key === 'string' && key);
  writeJson(EXPANDED_STORAGE_KEY, { version: 1, updatedAt: new Date().toISOString(), keys: list });
}

/** Bentuk: `{ companies: number[], branches: { [parentKey]: number[] } }`. */
export function readTreeOrder() {
  const data = readJson(ORDER_STORAGE_KEY);
  const empty = { companies: [], branches: {} };
  if (!data || typeof data !== 'object') return empty;
  const companies = Array.isArray(data.companies)
    ? data.companies.map(Number).filter((id) => Number.isInteger(id) && id > 0)
    : [];
  const branches = {};
  if (data.branches && typeof data.branches === 'object') {
    for (const [key, list] of Object.entries(data.branches)) {
      if (!Array.isArray(list)) continue;
      branches[key] = list.map(Number).filter((id) => Number.isInteger(id) && id > 0);
    }
  }
  return { companies, branches };
}

export function writeTreeOrder(order) {
  writeJson(ORDER_STORAGE_KEY, { version: 1, updatedAt: new Date().toISOString(), ...order });
}

/** Kembalikan preferensi urutan baru untuk satu grup saudara (tanpa mutasi). */
export function updateOrderPreference(order, groupKey, orderedIds) {
  if (groupKey === 'companies') return { ...order, companies: orderedIds };
  return { ...order, branches: { ...(order.branches || {}), [groupKey]: orderedIds } };
}

function sortByIdList(list, ids) {
  if (!Array.isArray(list) || !list.length || !Array.isArray(ids) || !ids.length) return list;
  const rank = new Map(ids.map((id, index) => [Number(id), index]));
  return [...list].sort((a, b) => {
    const ra = rank.has(Number(a.id)) ? rank.get(Number(a.id)) : Number.MAX_SAFE_INTEGER;
    const rb = rank.has(Number(b.id)) ? rank.get(Number(b.id)) : Number.MAX_SAFE_INTEGER;
    return ra - rb;
  });
}

/**
 * Terapkan urutan kustom (localStorage) ke pohon dari backend.
 * Node yang belum punya urutan tetap di posisi relatifnya (sort stabil).
 */
export function applyStoredOrder(tree, order) {
  if (!tree?.companies?.length) return tree;
  const prefs = order || { companies: [], branches: {} };
  const sortNode = (node) => {
    if (!node?.children?.length) return node;
    const ids = prefs.branches?.[node.key];
    return { ...node, children: sortByIdList(node.children, ids).map(sortNode) };
  };
  return { ...tree, companies: sortByIdList(tree.companies, prefs.companies).map(sortNode) };
}
