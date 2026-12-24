import axios from 'axios';

export const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

export const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  timeout: 60000,
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const isLoginCall = String(error?.config?.url || '').includes('/auth/login');
    if (status === 401 && !isLoginCall && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('warsip:unauthorized'));
    }
    return Promise.reject(error);
  },
);

/** Ambil pesan error yang ramah dari respons API. */
export function apiError(error, fallback = 'Terjadi kesalahan. Coba lagi.') {
  if (!error) return fallback;
  if (error.response?.data?.error) return error.response.data.error;
  if (error.code === 'ECONNABORTED') return 'Permintaan melebihi batas waktu.';
  if (error.message === 'Network Error') return 'Tidak dapat terhubung ke server WArsip.';
  return error.message || fallback;
}
