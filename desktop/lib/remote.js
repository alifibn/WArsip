/**
 * WArsip Desktop — validasi & pemeriksaan server WArsip remote.
 *
 * Tidak ada URL server yang di-hardcode: URL selalu berasal dari input user
 * dan disimpan di `userData/config.json`.
 */
const HEALTH_TIMEOUT_MS = 8000;

/** Normalisasi URL server (tanpa garis miring di akhir, tanpa query/hash). */
export function normalizeServerUrl(input) {
  const raw = String(input || '').trim();
  if (!raw) throw new Error('URL server wajib diisi.');
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('Format URL tidak valid. Contoh: https://your-server.com/warsip');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('URL harus memakai http:// atau https://');
  }
  url.hash = '';
  url.search = '';
  const pathname = url.pathname.replace(/\/+$/, '');
  return `${url.origin}${pathname}`;
}

/**
 * Cek koneksi ke server WArsip: `GET {serverUrl}/api/health`.
 * Mengembalikan `{ ok, url, message, service, version }`.
 */
export async function probeRemoteServer(serverUrl, { timeoutMs = HEALTH_TIMEOUT_MS } = {}) {
  let base;
  try {
    base = normalizeServerUrl(serverUrl);
  } catch (error) {
    return { ok: false, url: '', message: error.message };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${base}/api/health`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) {
      return {
        ok: false,
        url: base,
        message: `Server merespons dengan status ${response.status}. Pastikan URL mengarah ke aplikasi WArsip.`,
      };
    }
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (!data || data.status !== 'ok') {
      return {
        ok: false,
        url: base,
        message: 'Server tidak mengembalikan health check WArsip yang valid.',
      };
    }
    return {
      ok: true,
      url: base,
      service: data.service || 'warsip-backend',
      version: data.version || null,
      message: 'Terhubung ke server WArsip.',
    };
  } catch (error) {
    const aborted = error?.name === 'AbortError';
    return {
      ok: false,
      url: base,
      message: aborted
        ? 'Koneksi ke server melebihi batas waktu. Periksa jaringan lalu coba lagi.'
        : 'Tidak dapat terhubung ke server. Periksa URL dan koneksi internet.',
    };
  } finally {
    clearTimeout(timer);
  }
}
