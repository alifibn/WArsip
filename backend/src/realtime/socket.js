import { Server } from 'socket.io';
import { AUTH_COOKIE, corsOrigins } from '../config/env.js';

let io = null;
let statusProvider = null;

/** Parse header cookie sederhana (untuk handshake Socket.IO). */
function parseCookieHeader(header = '') {
  const result = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    try {
      result[key] = decodeURIComponent(value);
    } catch {
      result[key] = value;
    }
  }
  return result;
}

/**
 * Inisialisasi Socket.IO di atas HTTP server Fastify.
 * Koneksi wajib membawa JWT (HttpOnly cookie atau auth.token).
 */
export function initSocket(fastify) {
  io = new Server(fastify.server, {
    path: '/socket.io',
    cors: { origin: corsOrigins, credentials: true },
    serveClient: false,
  });

  io.use((socket, next) => {
    try {
      const cookies = parseCookieHeader(socket.handshake.headers.cookie || '');
      const token = cookies[AUTH_COOKIE] || socket.handshake.auth?.token;
      if (!token) return next(new Error('unauthorized'));
      const payload = fastify.jwt.verify(token);
      // Admin & user biasa boleh menerima event realtime (payload hanya id/aksi,
      // data arsip tetap difilter per-endpoint sesuai RBAC).
      if (!['admin', 'user'].includes(payload?.role)) return next(new Error('unauthorized'));
      socket.data.user = { username: payload.username, role: payload.role };
      return next();
    } catch {
      return next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    if (typeof statusProvider === 'function') {
      try {
        socket.emit('whatsapp:status', statusProvider());
      } catch {
        /* status provider belum siap */
      }
    }
    socket.on('disconnect', () => {});
  });

  return io;
}

/** Daftarkan fungsi yang mengembalikan status WhatsApp terkini untuk client baru. */
export function setStatusProvider(provider) {
  statusProvider = provider;
}

/** Broadcast event real-time ke seluruh dashboard yang terautentikasi. */
export function emitEvent(event, payload) {
  if (!io) return;
  try {
    io.emit(event, payload);
  } catch {
    /* emit gagal tidak boleh menghentikan alur bisnis */
  }
}

export function getIO() {
  return io;
}

export async function closeSocket() {
  if (!io) return;
  try {
    await io.close();
  } catch {
    /* ignore */
  }
  io = null;
}
