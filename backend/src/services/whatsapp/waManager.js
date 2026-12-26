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

/* ============================================================================
 *  WArsip · WhatsApp Bot Manager (Baileys)
 *
 *  Prinsip stabilitas:
 *  1. Singleton + connection lock — tidak pernah ada dua socket aktif sekaligus.
 *  2. Semua event listener socket lama dilepas sebelum socket ditutup.
 *  3. DisconnectReason ditangani presisi: 401 / 440 / 500 / 515 tidak pernah
 *     masuk loop reconnect agresif; hanya error jaringan yang di-backoff.
 *  4. Exponential backoff 3s → 60s dengan batas percobaan (max 6).
 *  5. Process lock file mencegah dua proses Node memakai folder sesi yang sama.
 *  6. Status di-dedupe sebelum di-broadcast agar UI tidak berkedip.
 * ========================================================================== */

const logger = pino({ name: 'warsip:whatsapp', level: env.whatsappLogLevel || 'info' });
// Logger Baileys dibuat lebih tenang (default warn); naikkan lewat WHATSAPP_LOG_LEVEL=debug.
const waLogger = pino({ name: 'baileys', level: env.whatsappLogLevel === 'debug' ? 'debug' : 'warn' });

const STATUS = {
  DISCONNECTED: 'disconnected',
  CONNECTING: 'connecting',
  QR: 'qr',
  CONNECTED: 'connected',
  RECONNECTING: 'reconnecting',
  REPLACED: 'replaced',
  NEED_RESCAN: 'need_rescan',
  ERROR: 'error',
  CONFLICT: 'conflict',
};

// Exponential backoff: 3s → 6s → 12s → 24s → 48s → 60s (cap).
const BASE_RECONNECT_DELAY_MS = 3000;
const MAX_RECONNECT_DELAY_MS = 60_000;
const MAX_RECONNECT_ATTEMPTS = 6;
// `restartRequired` (515) normal terjadi sekali setelah pairing QR.
const MAX_RESTART_REQUIRED_STREAK = 2;
const RESTART_REQUIRED_DELAY_MS = 1000;
const LOCK_FILE_NAME = '.warsip-instance.lock';

const SOCKET_OPTIONS = {
  browser: Browsers.macOS('Desktop'),
  connectTimeoutMs: 30_000,
  keepAliveIntervalMs: 15_000,
  defaultQueryTimeoutMs: 30_000,
  retryRequestDelayMs: 250,
  maxMsgRetryCount: 2,
  syncFullHistory: false,
  markOnlineOnConnect: false,
  generateHighQualityLinkPreview: false,
  fireInitQueries: true,
};

const state = {
  status: STATUS.DISCONNECTED,
  qr: null,
  user: null,
  connectedAt: null,
  lastError: null,
  statusCode: null,
  reconnectAttempt: 0,
  updatedAt: new Date().toISOString(),
};

// --- Singleton & lifecycle state ---
let sock = null;
let connectLock = false; // mutex pembuatan socket
let manualStop = false; // user memutus sesi → auto-reconnect dilarang
let shuttingDown = false;
let initialized = false;
let reconnectTimer = null;
let reconnectAttempt = 0;
let restartRequiredStreak = 0;
let cachedVersion = null;
let lastEmittedSignature = '';
const socketHandlers = new WeakMap();

/* ============================================================================
 *  Status API & broadcast
 * ========================================================================== */

export function getWhatsAppStatus() {
  return {
    status: state.status,
    qr: state.status === STATUS.QR ? state.qr : null,
    user: state.user,
    connectedAt: state.connectedAt,
    lastError: state.lastError,
    statusCode: state.statusCode,
    reconnectAttempt: state.reconnectAttempt,
    maxReconnectAttempts: MAX_RECONNECT_ATTEMPTS,
    updatedAt: state.updatedAt,
  };
}

function statusSignature() {
  return JSON.stringify([
    state.status,
    state.qr,
    state.user,
    state.connectedAt,
    state.lastError,
    state.statusCode,
    state.reconnectAttempt,
  ]);
}

/** Perbarui status + broadcast Socket.IO hanya jika isinya benar-benar berubah. */
function updateStatus(patch) {
  Object.assign(state, patch, { updatedAt: new Date().toISOString() });
  const signature = statusSignature();
  if (signature === lastEmittedSignature) return;
  lastEmittedSignature = signature;
  emitEvent('whatsapp:status', getWhatsAppStatus());
}

setStatusProvider(() => getWhatsAppStatus());

/* ============================================================================
 *  Utilitas
 * ========================================================================== */

function clearReconnectTimer() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function hasAuthCreds() {
  try {
    const file = path.join(env.whatsappAuthDir, 'creds.json');
    return fs.existsSync(file) && fs.statSync(file).size > 2;
  } catch {
    return false;
  }
}

/** Hapus folder sesi — HANYA dipanggil untuk loggedOut (401) atau reset/logout manual. */
async function clearAuthDir() {
  await fsp.rm(env.whatsappAuthDir, { recursive: true, force: true }).catch(() => {});
}

async function recordActivitySafe(entry) {
  try {
    await logActivity(entry);
  } catch (error) {
    logger.warn({ err: error?.message }, 'Gagal mencatat aktivitas WhatsApp');
  }
}

function describeDisconnect(statusCode) {
  switch (statusCode) {
    case DisconnectReason.loggedOut:
      return 'loggedOut (401)';
    case DisconnectReason.connectionReplaced:
      return 'connectionReplaced (440)';
    case DisconnectReason.badSession:
      return 'badSession (500)';
    case DisconnectReason.restartRequired:
      return 'restartRequired (515)';
    case DisconnectReason.connectionClosed:
      return 'connectionClosed (428)';
    case DisconnectReason.connectionLost:
      return 'connectionLost/timedOut (408)';
    case DisconnectReason.unavailableService:
      return 'unavailableService (503)';
    case DisconnectReason.multideviceMismatch:
      return 'multideviceMismatch (411)';
    case DisconnectReason.forbidden:
      return 'forbidden (403)';
    default:
      return statusCode ? `kode ${statusCode}` : 'tanpa kode';
  }
}

/* ============================================================================
 *  Process lock — satu folder sesi hanya boleh dipegang satu proses Node
 * ========================================================================== */

function lockFilePath() {
  return path.join(env.whatsappAuthDir, LOCK_FILE_NAME);
}

function readLockPid() {
  try {
    const parsed = JSON.parse(fs.readFileSync(lockFilePath(), 'utf8'));
    const pid = Number(parsed?.pid);
    return Number.isInteger(pid) && pid > 0 ? pid : null;
  } catch {
    return null;
  }
}

function isPidAlive(pid) {
  if (!pid) return false;
  if (pid === process.pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

function acquireProcessLock() {
  fs.mkdirSync(env.whatsappAuthDir, { recursive: true });
  const holder = readLockPid();
  if (holder && holder !== process.pid && isPidAlive(holder)) {
    return { ok: false, pid: holder };
  }
  try {
    fs.writeFileSync(
      lockFilePath(),
      JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }),
      'utf8',
    );
  } catch (error) {
    logger.warn({ err: error?.message }, 'Gagal menulis lock sesi WhatsApp');
  }
  return { ok: true, pid: process.pid };
}

function releaseProcessLock() {
  try {
    const holder = readLockPid();
    if (holder && holder !== process.pid) return;
    fs.rmSync(lockFilePath(), { force: true });
  } catch {
    /* ignore */
  }
}

/* ============================================================================
 *  Manajemen socket (singleton + pembersihan listener)
 * ========================================================================== */

function detachSocketHandlers(target) {
  const entries = socketHandlers.get(target);
  if (!entries) return;
  socketHandlers.delete(target);
  for (const [event, handler] of entries) {
    try {
      target.ev.off(event, handler);
    } catch {
      /* ignore */
    }
  }
  // Sisa listener untuk event yang kita pakai (jaga-jaga dari kebocoran).
  try {
    for (const event of ['creds.update', 'connection.update', 'messages.upsert']) {
      target.ev.removeAllListeners(event);
    }
  } catch {
    /* ignore */
  }
}

/** Tutup socket lama dengan bersih: lepas semua listener lalu end(). */
async function teardownSocket(target, { logout = false, logoutMessage = '' } = {}) {
  const current = target || sock;
  if (!current) return;
  detachSocketHandlers(current);
  if (sock === current) {
    sock = null;
    setActiveSocket(null);
  }
  if (logout) {
    try {
      await Promise.race([current.logout(logoutMessage || 'Logout dari dashboard WArsip'), delay(4000)]);
    } catch {
      /* logout best-effort */
    }
  }
  try {
    await current.end(undefined);
  } catch {
    /* socket sudah tertutup */
  }
}

let versionPromise = null;

async function resolveWaVersion() {
  if (cachedVersion) return cachedVersion;
  if (!versionPromise) {
    versionPromise = fetchLatestBaileysVersion()
      .then(({ version, isLatest }) => {
        if (Array.isArray(version) && version.length === 3) cachedVersion = version;
        logger.info({ version: cachedVersion, isLatest }, 'Versi WhatsApp Web yang dipakai');
        return cachedVersion;
      })
      .catch((error) => {
        logger.warn(
          { err: error?.message },
          'Gagal mengambil versi WhatsApp Web terbaru; memakai versi bawaan Baileys',
        );
        return null;
      })
      .finally(() => {
        versionPromise = null;
      });
  }
  return versionPromise;
}

async function startSocket({ source = 'manual' } = {}) {
  // Singleton + connection lock: jangan pernah membuat socket kedua.
  if (shuttingDown) return getWhatsAppStatus();
  if (connectLock) {
    logger.debug({ source }, 'startSocket dipanggil saat koneksi berjalan — diabaikan');
    return getWhatsAppStatus();
  }
  if (sock) {
    logger.debug({ source, status: state.status }, 'Socket WhatsApp masih aktif — tidak membuat instance baru');
    return getWhatsAppStatus();
  }

  connectLock = true;
  clearReconnectTimer();
  let socket = null;

  try {
    const lock = acquireProcessLock();
    if (!lock.ok) {
      logger.warn({ holderPid: lock.pid }, 'Folder sesi WhatsApp sedang dipakai proses lain');
      updateStatus({
        status: STATUS.CONFLICT,
        qr: null,
        user: null,
        connectedAt: null,
        statusCode: null,
        reconnectAttempt: 0,
        lastError: `Sesi WhatsApp sedang dipakai proses Node lain (PID ${lock.pid}). Hentikan proses tersebut (mis. instance dev server lama) lalu klik "Coba Sambungkan Lagi".`,
      });
      return getWhatsAppStatus();
    }

    fs.mkdirSync(env.whatsappAuthDir, { recursive: true });
    const { state: authState, saveCreds } = await useMultiFileAuthState(env.whatsappAuthDir);
    const version = await resolveWaVersion();

    if (shuttingDown || manualStop) return getWhatsAppStatus();

    updateStatus({ status: STATUS.CONNECTING, qr: null, statusCode: null });

    socket = makeWASocket({
      ...(version ? { version } : {}),
      auth: authState,
      logger: waLogger,
      ...SOCKET_OPTIONS,
      getMessage: async () => undefined,
    });
    sock = socket;

    const handlers = [
      [
        'creds.update',
        () => {
          saveCreds().catch((error) => waLogger.warn({ err: error?.message }, 'Gagal menyimpan creds WhatsApp'));
          // Detail akun (socket.user / creds.me) kadang baru tersedia setelah creds tersimpan.
          refreshConnectedUser(socket);
        },
      ],
      [
        'connection.update',
        (update) => {
          handleConnectionUpdate(socket, update).catch((error) =>
            logger.error({ err: error?.message }, 'Gagal memproses connection.update'),
          );
        },
      ],
      [
        'messages.upsert',
        (event) => {
          if (sock !== socket) return;
          handleIncomingMessages(socket, event).catch((error) =>
            logger.error({ err: error?.message }, 'Gagal memproses pesan WhatsApp masuk'),
          );
        },
      ],
    ];
    socketHandlers.set(socket, handlers);
    for (const [event, handler] of handlers) socket.ev.on(event, handler);

    logger.info({ source, hasCreds: hasAuthCreds() }, 'Socket WhatsApp dibuat');
    return getWhatsAppStatus();
  } catch (error) {
    logger.error({ err: error?.message }, 'Gagal membuat socket WhatsApp');
    if (socket) await teardownSocket(socket);
    sock = null;
    setActiveSocket(null);
    scheduleReconnect({ reason: error?.message || 'Gagal memulai koneksi' });
    return getWhatsAppStatus();
  } finally {
    connectLock = false;
  }
}

/* ============================================================================
 *  Event handler koneksi
 * ========================================================================== */

async function handleConnectionUpdate(socket, update) {
  if (sock !== socket) return; // event dari socket lama → abaikan
  const { connection, lastDisconnect, qr } = update;

  if (qr) {
    try {
      const dataUrl = await QRCode.toDataURL(qr, {
        margin: 1,
        width: 320,
        color: { dark: '#1C1B18', light: '#FFFFFF' },
      });
      if (sock !== socket) return;
      updateStatus({
        status: STATUS.QR,
        qr: dataUrl,
        lastError: null,
        statusCode: null,
        reconnectAttempt: 0,
      });
      logger.info('QR WhatsApp baru tersedia untuk dipindai');
    } catch (error) {
      if (sock !== socket) return;
      logger.warn({ err: error?.message }, 'Gagal membuat gambar QR');
      updateStatus({ status: STATUS.QR, qr: null, lastError: 'Gagal membuat gambar QR' });
    }
  }

  if (connection === 'open') {
    await handleConnectionOpen(socket);
    return;
  }

  if (connection === 'close') {
    await handleConnectionClose(socket, lastDisconnect);
  }
}

/**
 * Bentuk info akun bot dari socket Baileys.
 * `socket.user` bisa belum terisi tepat saat event `connection.update: open`;
 * `authState.creds.me` dipakai sebagai cadangan agar UI tidak pernah berhenti
 * di "Terhubung, memuat detail akun…".
 */
function resolveSocketUser(socket) {
  const me = socket?.user || socket?.authState?.creds?.me || null;
  const rawId = me?.id || '';
  const normalized = rawId ? jidNormalizedUser(rawId) : '';
  // Hanya JID berformat nomor telepon yang ditampilkan sebagai nomor akun.
  const isPhoneJid = /@(s\.whatsapp\.net|c\.us|hosted)$/.test(normalized);
  const number = isPhoneJid ? normalized.split('@')[0].split(':')[0].replace(/\D/g, '') || null : null;
  const name = me?.name || me?.verifiedName || (number ? `+${number}` : 'WhatsApp');
  return { id: rawId, number, name };
}

/** Segarkan detail akun bot begitu creds/user tersedia (status tetap `connected`). */
function refreshConnectedUser(socket) {
  if (sock !== socket || state.status !== STATUS.CONNECTED) return;
  const user = resolveSocketUser(socket);
  if (!user.id) return;
  if (state.user?.id === user.id && state.user?.number === user.number && state.user?.name === user.name) return;
  updateStatus({ user });
}

async function handleConnectionOpen(socket) {
  if (sock !== socket) return;
  reconnectAttempt = 0;
  restartRequiredStreak = 0;

  const user = resolveSocketUser(socket);

  setActiveSocket(socket);
  updateStatus({
    status: STATUS.CONNECTED,
    qr: null,
    user,
    connectedAt: new Date().toISOString(),
    lastError: null,
    statusCode: null,
    reconnectAttempt: 0,
  });
  logger.info({ name: user.name, number: user.number ? `+${user.number}` : null }, 'WhatsApp terhubung');

  await recordActivitySafe({
    type: 'whatsapp_connected',
    title: 'WhatsApp terhubung',
    description: `${user.name}${user.number ? ` (+${user.number})` : ''}`,
    actor: user.name,
  });
}

async function handleConnectionClose(socket, lastDisconnect) {
  if (sock !== socket) return; // close dari socket lama → abaikan
  const error = lastDisconnect?.error;
  const statusCode = error?.output?.statusCode ?? error?.statusCode ?? null;
  const reason = error?.message || 'Koneksi terputus';
  const wasConnected = state.status === STATUS.CONNECTED;

  logger.warn(
    { statusCode, reasonCode: describeDisconnect(statusCode), reason, wasConnected, manualStop },
    'Koneksi WhatsApp tertutup',
  );

  // Lepas socket ini lebih dulu agar tidak ada event ganda / reconnect ganda.
  await teardownSocket(socket);

  if (manualStop || shuttingDown) return; // status akhir diatur oleh disconnect/logout/reset/shutdown

  // 401 — perangkat di-logout / sesi berakhir. Reconnect dengan creds yang sama mustahil.
  if (statusCode === DisconnectReason.loggedOut) {
    await clearAuthDir();
    releaseProcessLock();
    updateStatus({
      status: STATUS.NEED_RESCAN,
      qr: null,
      user: null,
      connectedAt: null,
      statusCode,
      reconnectAttempt: 0,
      lastError: 'Sesi WhatsApp berakhir (logout dari perangkat). Klik "Reset Sesi" lalu scan QR ulang.',
    });
    await recordActivitySafe({
      type: 'whatsapp_disconnected',
      title: 'Sesi WhatsApp berakhir',
      description: reason,
      actor: 'system',
    });
    return;
  }

  // 440 — sesi yang sama dipakai koneksi/perangkat/instance lain. Jangan auto-reconnect.
  if (statusCode === DisconnectReason.connectionReplaced) {
    releaseProcessLock();
    updateStatus({
      status: STATUS.REPLACED,
      qr: null,
      user: null,
      connectedAt: null,
      statusCode,
      reconnectAttempt: 0,
      lastError:
        'Sesi WhatsApp digantikan oleh perangkat atau proses lain (kode 440). Auto-reconnect dihentikan agar tidak terjadi perebutan sesi. Pastikan hanya satu WArsip berjalan, lalu klik "Hubungkan Lagi".',
    });
    await recordActivitySafe({
      type: 'whatsapp_disconnected',
      title: 'Sesi WhatsApp digantikan',
      description: reason,
      actor: 'system',
    });
    return;
  }

  // 500 — sesi dilaporkan bermasalah; hentikan loop, user perlu reset sesi.
  if (statusCode === DisconnectReason.badSession) {
    updateStatus({
      status: STATUS.NEED_RESCAN,
      qr: null,
      user: null,
      connectedAt: null,
      statusCode,
      reconnectAttempt: 0,
      lastError:
        'Sesi WhatsApp bermasalah (kode 500). Klik "Reset Sesi" untuk menghapus sesi lama dan scan QR ulang.',
    });
    await recordActivitySafe({
      type: 'whatsapp_disconnected',
      title: 'Sesi WhatsApp bermasalah',
      description: reason,
      actor: 'system',
    });
    return;
  }

  // 411 / 403 — ditolak server; reconnect biasa tidak akan berhasil.
  if (statusCode === DisconnectReason.multideviceMismatch || statusCode === DisconnectReason.forbidden) {
    updateStatus({
      status: STATUS.ERROR,
      qr: null,
      user: null,
      connectedAt: null,
      statusCode,
      reconnectAttempt: 0,
      lastError: `Koneksi ditolak server (${describeDisconnect(statusCode)}): ${reason}. Coba "Reset Sesi" lalu scan QR ulang.`,
    });
    await recordActivitySafe({
      type: 'whatsapp_disconnected',
      title: 'Koneksi WhatsApp ditolak',
      description: reason,
      actor: 'system',
    });
    return;
  }

  // 515 — normal setelah scan QR pertama: satu kali restart bersih, bukan loop.
  if (statusCode === DisconnectReason.restartRequired) {
    restartRequiredStreak += 1;
    if (restartRequiredStreak > MAX_RESTART_REQUIRED_STREAK) {
      releaseProcessLock();
      updateStatus({
        status: STATUS.ERROR,
        qr: null,
        user: null,
        connectedAt: null,
        statusCode,
        reconnectAttempt: 0,
        lastError: `Server meminta restart berulang kali (515 ×${restartRequiredStreak}). Klik "Reset Sesi" untuk memulai ulang sesi.`,
      });
      return;
    }
    logger.info({ streak: restartRequiredStreak }, 'restartRequired (515) — restart bersih sekali');
    updateStatus({ status: STATUS.CONNECTING, qr: null, statusCode, reconnectAttempt: 0, lastError: null });
    scheduleReconnect({ delayMs: RESTART_REQUIRED_DELAY_MS, silent: true, countAttempt: false });
    return;
  }

  // Error jaringan sementara (408/428/503/tanpa kode) → exponential backoff + batas percobaan.
  if (wasConnected) {
    await recordActivitySafe({
      type: 'whatsapp_disconnected',
      title: 'Koneksi WhatsApp terputus',
      description: reason,
      actor: 'system',
    });
  }
  scheduleReconnect({ reason, statusCode });
}

/* ============================================================================
 *  Reconnect dengan exponential backoff + batas percobaan
 * ========================================================================== */

function scheduleReconnect({ reason = null, statusCode = null, delayMs = null, silent = false, countAttempt = true } = {}) {
  if (manualStop || shuttingDown) return;
  clearReconnectTimer();

  if (countAttempt) {
    reconnectAttempt += 1;
    if (reconnectAttempt > MAX_RECONNECT_ATTEMPTS) {
      logger.error({ attempts: MAX_RECONNECT_ATTEMPTS, statusCode, reason }, 'Batas percobaan reconnect tercapai');
      reconnectAttempt = 0;
      releaseProcessLock();
      updateStatus({
        status: STATUS.ERROR,
        qr: null,
        user: null,
        connectedAt: null,
        statusCode,
        reconnectAttempt: 0,
        lastError: `Gagal menyambung ulang setelah ${MAX_RECONNECT_ATTEMPTS} percobaan (${describeDisconnect(statusCode)}${reason ? `: ${reason}` : ''}). Periksa koneksi internet lalu klik "Coba Sambungkan Lagi".`,
      });
      return;
    }
  }

  const delayMsResolved =
    delayMs ?? Math.min(MAX_RECONNECT_DELAY_MS, BASE_RECONNECT_DELAY_MS * 2 ** Math.max(0, reconnectAttempt - 1));
  const seconds = Math.max(1, Math.round(delayMsResolved / 1000));

  if (!silent) {
    updateStatus({
      status: STATUS.RECONNECTING,
      qr: null,
      statusCode,
      reconnectAttempt,
      lastError: reason
        ? `Koneksi terputus (${describeDisconnect(statusCode)}): ${reason}. Menyambung ulang dalam ${seconds} detik (percobaan ${reconnectAttempt}/${MAX_RECONNECT_ATTEMPTS}).`
        : `Menyambung ulang dalam ${seconds} detik (percobaan ${reconnectAttempt}/${MAX_RECONNECT_ATTEMPTS}).`,
    });
  }

  logger.info({ attempt: reconnectAttempt, delayMs: delayMsResolved, statusCode }, 'Reconnect WhatsApp dijadwalkan');

  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (manualStop || shuttingDown) return;
    startSocket({ source: 'reconnect' }).catch((error) =>
      logger.error({ err: error?.message }, 'Reconnect WhatsApp gagal'),
    );
  }, delayMsResolved);
}

/* ============================================================================
 *  API publik (dipakai route & server.js)
 * ========================================================================== */

/**
 * Tombol "Hubungkan WhatsApp".
 * Idempoten: bila socket masih hidup (connecting / QR / connected) TIDAK pernah
 * menendang atau membuat instance baru — hanya mengembalikan status saat ini.
 */
export async function connectWhatsApp() {
  if (shuttingDown) return getWhatsAppStatus();
  manualStop = false;

  if (sock || connectLock) {
    logger.debug({ status: state.status }, 'connectWhatsApp diabaikan: socket sudah aktif');
    return getWhatsAppStatus();
  }

  clearReconnectTimer();
  reconnectAttempt = 0;
  restartRequiredStreak = 0;
  updateStatus({
    status: STATUS.CONNECTING,
    qr: null,
    lastError: null,
    statusCode: null,
    reconnectAttempt: 0,
  });
  return startSocket({ source: 'manual' });
}

/** Putuskan bot tanpa menghapus sesi (bisa disambung lagi tanpa scan QR). */
export async function disconnectWhatsApp({ actor = 'admin' } = {}) {
  manualStop = true;
  clearReconnectTimer();
  reconnectAttempt = 0;
  restartRequiredStreak = 0;
  await teardownSocket(sock);
  releaseProcessLock();
  updateStatus({
    status: STATUS.DISCONNECTED,
    qr: null,
    user: null,
    connectedAt: null,
    statusCode: null,
    reconnectAttempt: 0,
    lastError:
      'Bot diputuskan manual. Sesi tersimpan di perangkat ini; klik "Hubungkan WhatsApp" untuk menyambung kembali tanpa scan QR.',
  });
  logger.info({ actor }, 'Bot WhatsApp diputuskan manual (sesi tetap disimpan)');
  await recordActivitySafe({
    type: 'whatsapp_disconnected',
    title: 'Bot WhatsApp diputuskan',
    description: 'Disconnect manual dari dashboard WArsip (sesi disimpan)',
    actor,
  });
  return getWhatsAppStatus();
}

/** Logout total: hentikan socket dan hapus folder sesi (wajib scan QR ulang). */
export async function logoutWhatsApp({ actor = 'admin' } = {}) {
  manualStop = true;
  clearReconnectTimer();
  reconnectAttempt = 0;
  restartRequiredStreak = 0;
  await teardownSocket(sock, { logout: true, logoutMessage: 'Logout dari dashboard WArsip' });
  await clearAuthDir();
  releaseProcessLock();
  updateStatus({
    status: STATUS.DISCONNECTED,
    qr: null,
    user: null,
    connectedAt: null,
    statusCode: null,
    reconnectAttempt: 0,
    lastError: null,
  });
  logger.info({ actor }, 'Sesi WhatsApp di-logout & folder auth dibersihkan');
  await recordActivitySafe({
    type: 'whatsapp_logout',
    title: 'Sesi WhatsApp diputus',
    description: 'Logout dari dashboard WArsip',
    actor,
  });
  return getWhatsAppStatus();
}

/** Reset Sesi: hapus sesi lama lalu langsung siapkan QR baru. */
export async function resetWhatsApp({ actor = 'admin' } = {}) {
  manualStop = true;
  clearReconnectTimer();
  reconnectAttempt = 0;
  restartRequiredStreak = 0;
  await teardownSocket(sock, { logout: true, logoutMessage: 'Reset sesi dari dashboard WArsip' });
  await clearAuthDir();
  releaseProcessLock();
  logger.info({ actor }, 'Sesi WhatsApp direset; menyiapkan QR baru');
  await recordActivitySafe({
    type: 'whatsapp_logout',
    title: 'Sesi WhatsApp direset',
    description: 'Hapus sesi lama & siapkan QR baru',
    actor,
  });
  manualStop = false;
  updateStatus({
    status: STATUS.CONNECTING,
    qr: null,
    user: null,
    connectedAt: null,
    statusCode: null,
    reconnectAttempt: 0,
    lastError: null,
  });
  return startSocket({ source: 'reset' });
}

/** Lanjutkan sesi tersimpan saat server start (idempoten). */
export function initWhatsApp() {
  setStatusProvider(() => getWhatsAppStatus());
  if (initialized) return;
  initialized = true;
  if (manualStop || shuttingDown) return;
  if (hasAuthCreds()) {
    startSocket({ source: 'startup' }).catch((error) =>
      logger.error({ err: error?.message }, 'Gagal memulai sesi WhatsApp tersimpan'),
    );
  } else {
    logger.info('Belum ada sesi WhatsApp tersimpan; menunggu scan QR dari dashboard');
  }
}

/** Hentikan koneksi saat server shutdown (sesi tidak dihapus). */
export async function shutdownWhatsApp() {
  shuttingDown = true;
  manualStop = true;
  clearReconnectTimer();
  await teardownSocket(sock);
  releaseProcessLock();
  setActiveSocket(null);
  logger.info('Koneksi WhatsApp dihentikan (server shutdown)');
  shuttingDown = false;
}






