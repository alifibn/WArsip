import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import pino from 'pino';
import QRCode from 'qrcode';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  jidNormalizedUser,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import { env } from '../../config/env.js';
import { emitEvent, setStatusProvider } from '../../realtime/socket.js';
import { logActivity } from '../activityService.js';
import { handleIncomingMessages, setActiveSocket } from './botHandler.js';

const silentLogger = pino({ level: 'silent' });

const STATUS = {
  DISCONNECTED: 'disconnected',
  QR: 'qr',
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
};

const state = {
  status: STATUS.DISCONNECTED,
  qr: null,
  user: null,
  connectedAt: null,
  lastError: null,
};

let sock = null;
let connecting = false;
let logoutRequested = false;
let reconnectTimer = null;
let reconnectAttempt = 0;

export function getWhatsAppStatus() {
  return {
    status: state.status,
    qr: state.status === STATUS.QR ? state.qr : null,
    user: state.user,
    connectedAt: state.connectedAt,
    lastError: state.lastError,
  };
}

function emitStatus() {
  emitEvent('whatsapp:status', getWhatsAppStatus());
}

function updateStatus(patch) {
  Object.assign(state, patch);
  emitStatus();
}

setStatusProvider(() => getWhatsAppStatus());

function hasAuthCreds() {
  try {
    const file = path.join(env.whatsappAuthDir, 'creds.json');
    return fs.existsSync(file) && fs.statSync(file).size > 2;
  } catch {
    return false;
  }
}

function clearReconnectTimer() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

async function clearAuthDir() {
  await fsp.rm(env.whatsappAuthDir, { recursive: true, force: true }).catch(() => {});
}

function scheduleReconnect(reason) {
  if (logoutRequested) return;
  clearReconnectTimer();
  reconnectAttempt += 1;
  const delay = Math.min(30000, 2000 * reconnectAttempt);
  updateStatus({
    status: STATUS.DISCONNECTED,
    qr: null,
    lastError: reason
      ? `Koneksi terputus: ${reason}. Menyambung ulang otomatis...`
      : 'Menyambung ulang otomatis...',
  });
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    startSocket().catch(() => {});
  }, delay);
}

async function startSocket() {
  if (connecting) return getWhatsAppStatus();
  if (state.status === STATUS.CONNECTED && sock) return getWhatsAppStatus();
  connecting = true;
  clearReconnectTimer();

  try {
    fs.mkdirSync(env.whatsappAuthDir, { recursive: true });
    const { state: authState, saveCreds } = await useMultiFileAuthState(env.whatsappAuthDir);

    let version;
    try {
      ({ version } = await fetchLatestBaileysVersion());
    } catch {
      version = undefined;
    }

    const socket = makeWASocket({
      ...(version ? { version } : {}),
      auth: authState,
      logger: silentLogger,
      browser: Browsers.macOS('Desktop'),
      printQRInTerminal: false,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      generateHighQualityLinkPreview: false,
      getMessage: async () => undefined,
    });
    sock = socket;
    updateStatus({ status: STATUS.CONNECTING, qr: null, lastError: null });

    socket.ev.on('creds.update', () => {
      saveCreds().catch(() => {});
    });

    socket.ev.on('connection.update', async (update) => {
      if (sock !== socket) return;
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        try {
          const dataUrl = await QRCode.toDataURL(qr, {
            margin: 1,
            width: 320,
            color: { dark: '#1C1B18', light: '#FFFFFF' },
          });
          if (sock !== socket) return;
          updateStatus({ status: STATUS.QR, qr: dataUrl, lastError: null });
        } catch {
          if (sock !== socket) return;
          updateStatus({ status: STATUS.QR, qr: null, lastError: 'Gagal membuat gambar QR' });
        }
      }

      if (connection === 'open') {
        reconnectAttempt = 0;
        const rawId = socket.user?.id || '';
        const normalized = rawId ? jidNormalizedUser(rawId) : '';
        const number = normalized ? normalized.split('@')[0].split(':')[0].replace(/\D/g, '') : null;
        const user = {
          id: rawId,
          number,
          name: socket.user?.name || socket.user?.verifiedName || (number ? `+${number}` : 'WhatsApp'),
        };
        setActiveSocket(socket);
        updateStatus({
          status: STATUS.CONNECTED,
          qr: null,
          user,
          connectedAt: new Date().toISOString(),
          lastError: null,
        });
        await logActivity({
          type: 'whatsapp_connected',
          title: 'WhatsApp terhubung',
          description: `${user.name}${number ? ` (+${number})` : ''}`,
          actor: user.name,
        });
      }

      if (connection === 'close') {
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const reason = lastDisconnect?.error?.message || 'Koneksi terputus';
        const loggedOut = statusCode === DisconnectReason.loggedOut || statusCode === 401;
        const replaced = statusCode === DisconnectReason.connectionReplaced;
        const wasConnected = state.status === STATUS.CONNECTED;
        sock = null;
        setActiveSocket(null);
        try {
          await socket.end(undefined);
        } catch {
          /* socket sudah tertutup */
        }

        if (logoutRequested) {
          logoutRequested = false;
          updateStatus({ status: STATUS.DISCONNECTED, qr: null, user: null, connectedAt: null, lastError: null });
          return;
        }
        if (loggedOut) {
          await clearAuthDir();
          updateStatus({
            status: STATUS.DISCONNECTED,
            qr: null,
            user: null,
            connectedAt: null,
            lastError: 'Sesi WhatsApp berakhir. Klik "Hubungkan" untuk scan QR ulang.',
          });
          await logActivity({
            type: 'whatsapp_disconnected',
            title: 'Sesi WhatsApp berakhir',
            description: reason,
            actor: 'system',
          });
          return;
        }
        if (replaced) {
          updateStatus({
            status: STATUS.DISCONNECTED,
            qr: null,
            user: null,
            connectedAt: null,
            lastError: 'Sesi digantikan oleh perangkat lain.',
          });
          return;
        }
        if (wasConnected) {
          await logActivity({
            type: 'whatsapp_disconnected',
            title: 'Koneksi WhatsApp terputus',
            description: reason,
            actor: 'system',
          });
        }
        scheduleReconnect(reason);
      }
    });

    socket.ev.on('messages.upsert', async (event) => {
      try {
        await handleIncomingMessages(socket, event);
      } catch (error) {
        console.error('[whatsapp] handler error:', error.message);
      }
    });

    return getWhatsAppStatus();
  } catch (error) {
    console.error('[whatsapp] gagal memulai koneksi:', error.message);
    scheduleReconnect(error.message);
    return getWhatsAppStatus();
  } finally {
    connecting = false;
  }
}

/** Dipanggil tombol "Hubungkan" di dashboard: mulai sesi & tampilkan QR. */
export async function connectWhatsApp() {
  logoutRequested = false;
  reconnectAttempt = 0;
  clearReconnectTimer();
  if (connecting) return getWhatsAppStatus();
  if (state.status === STATUS.CONNECTED && sock) return getWhatsAppStatus();
  if (sock) {
    const previous = sock;
    sock = null;
    setActiveSocket(null);
    try {
      await previous.end(undefined);
    } catch {
      /* socket lama sudah tertutup */
    }
  }
  updateStatus({ status: STATUS.CONNECTING, qr: null, lastError: null });
  return startSocket();
}

/** Putuskan sesi & hapus folder autentikasi (wajib scan QR ulang untuk menyambung). */
export async function logoutWhatsApp({ actor = 'admin' } = {}) {
  logoutRequested = true;
  clearReconnectTimer();
  reconnectAttempt = 0;
  const current = sock;
  sock = null;
  setActiveSocket(null);
  if (current) {
    try {
      await Promise.race([
        current.logout('Logout dari dashboard WArsip'),
        new Promise((resolve) => setTimeout(resolve, 4000)),
      ]);
    } catch {
      /* logout best-effort */
    }
    try {
      await current.end(undefined);
    } catch {
      /* ignore */
    }
  }
  await clearAuthDir();
  logoutRequested = false;
  updateStatus({ status: STATUS.DISCONNECTED, qr: null, user: null, connectedAt: null, lastError: null });
  await logActivity({
    type: 'whatsapp_logout',
    title: 'Sesi WhatsApp diputus',
    description: 'Logout dari dashboard WArsip',
    actor,
  });
  return getWhatsAppStatus();
}

/** Lanjutkan sesi tersimpan saat server start (jika creds.json tersedia). */
export function initWhatsApp() {
  setStatusProvider(() => getWhatsAppStatus());
  if (hasAuthCreds()) {
    startSocket().catch(() => {});
  }
}

export async function shutdownWhatsApp() {
  clearReconnectTimer();
  logoutRequested = true;
  const current = sock;
  sock = null;
  setActiveSocket(null);
  if (current) {
    try {
      await current.end(undefined);
    } catch {
      /* ignore */
    }
  }
  logoutRequested = false;
}
