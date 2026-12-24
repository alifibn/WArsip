import { env } from '../config/env.js';
import { execute, query } from '../db/pool.js';
import { badRequest } from '../utils/errors.js';

export const SETTING_DEFAULTS = {
  bot_name: 'WArsip Assistant',
  welcome_message:
    'Halo! Ini WArsip. Kirim dokumen, gambar, atau file apa saja untuk diarsipkan. Ketik /help untuk melihat perintah yang tersedia.',
  session_timeout_seconds: String(env.botSessionTimeoutSeconds),
  max_file_size_mb: String(env.botMaxFileSizeMb),
};

const VALIDATORS = {
  bot_name: (value) => {
    const text = String(value ?? '').trim();
    if (!text || text.length > 60) throw badRequest('Nama bot wajib diisi (maksimal 60 karakter)');
    return text;
  },
  welcome_message: (value) => {
    const text = String(value ?? '').trim();
    if (!text || text.length > 800) throw badRequest('Pesan sambutan wajib diisi (maksimal 800 karakter)');
    return text;
  },
  session_timeout_seconds: (value) => {
    const num = Number(value);
    if (!Number.isInteger(num) || num < 10 || num > 600) throw badRequest('Timeout sesi harus antara 10 dan 600 detik');
    return String(num);
  },
  max_file_size_mb: (value) => {
    const num = Number(value);
    if (!Number.isInteger(num) || num < 1 || num > 500) throw badRequest('Batas ukuran file harus antara 1 dan 500 MB');
    return String(num);
  },
};

export async function getSettingsMap() {
  const rows = await query('SELECT setting_key, setting_value FROM settings');
  const map = { ...SETTING_DEFAULTS };
  for (const row of rows) map[row.setting_key] = row.setting_value;
  return map;
}

export async function getBotConfig() {
  const map = await getSettingsMap();
  return {
    botName: map.bot_name || SETTING_DEFAULTS.bot_name,
    welcomeMessage: map.welcome_message || SETTING_DEFAULTS.welcome_message,
    sessionTimeoutSeconds: Number(map.session_timeout_seconds) || env.botSessionTimeoutSeconds,
    maxFileSizeMb: Number(map.max_file_size_mb) || env.botMaxFileSizeMb,
  };
}

export async function updateSettings(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    throw badRequest('Payload pengaturan tidak valid');
  }
  const updates = [];
  for (const [key, validate] of Object.entries(VALIDATORS)) {
    if (patch[key] !== undefined) updates.push([key, validate(patch[key])]);
  }
  if (!updates.length) throw badRequest('Tidak ada pengaturan yang dapat diubah');

  for (const [key, value] of updates) {
    await execute(
      `INSERT INTO settings (setting_key, setting_value) VALUES (?, ?) AS new_row
       ON DUPLICATE KEY UPDATE setting_value = new_row.setting_value`,
      [key, value],
    );
  }
  return getSettingsMap();
}
