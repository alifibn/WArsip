import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { queryOne } from '../db/pool.js';
import { emitEvent } from '../realtime/socket.js';
import { badRequest, notFound } from '../utils/errors.js';
import { inboxPath, randomUuid, resolveStoredPath, safeUnlink } from '../utils/paths.js';
import { toInt } from '../utils/validate.js';
import { ingestFile } from '../services/fileService.js';
import {
  connectWhatsApp,
  disconnectWhatsApp,
  getWhatsAppStatus,
  logoutWhatsApp,
  resetWhatsApp,
} from '../services/whatsapp/waManager.js';
import {
  attachArchivedFile,
  getChatById,
  getMessageRow,
  listChats,
  listMessages,
  markChatRead,
} from '../services/whatsapp/waStore.js';

export default async function whatsappRoutes(fastify) {
  fastify.addHook('preHandler', fastify.authenticate);

  // Status koneksi boleh dibaca semua user (badge di topbar), sisanya khusus admin.
  fastify.get('/status', async () => getWhatsAppStatus());
  // Idempoten: bila socket sudah aktif (connecting/QR/connected) tidak membuat socket baru.
  fastify.post('/connect', { preHandler: [fastify.requireAdmin] }, async () => connectWhatsApp());
  // Putuskan bot tanpa menghapus sesi (bisa disambung lagi tanpa scan QR).
  fastify.post('/disconnect', { preHandler: [fastify.requireAdmin] }, async (request) =>
    disconnectWhatsApp({ actor: request.user?.username || 'admin' }),
  );
  // Logout total: hapus folder sesi (wajib scan QR ulang).
  fastify.post('/logout', { preHandler: [fastify.requireAdmin] }, async (request) =>
    logoutWhatsApp({ actor: request.user?.username || 'admin' }),
  );
  // Reset Sesi: hapus sesi lama lalu langsung siapkan QR baru.
  fastify.post('/reset', { preHandler: [fastify.requireAdmin] }, async (request) =>
    resetWhatsApp({ actor: request.user?.username || 'admin' }),
  );

  // Riwayat chat dibaca 100% dari MySQL (tidak ada cache memori) sehingga
  // tetap lengkap setelah backend restart maupun halaman di-refresh.
  fastify.get('/chats', { preHandler: [fastify.requireAdmin] }, async () => ({ chats: await listChats() }));

  fastify.get('/chats/:chatId/messages', { preHandler: [fastify.requireAdmin] }, async (request) => {
    const chatId = toInt(request.params.chatId, { min: 1, required: true, label: 'ID chat' });
    const limit = toInt(request.query?.limit, { min: 1, max: 500, fallback: 200, label: 'Limit' });
    const beforeId = toInt(request.query?.beforeId, { min: 1, fallback: null, label: 'beforeId' });
    const chat = await getChatById(chatId);
    if (!chat) throw notFound('Chat tidak ditemukan');
    const { messages, hasMore } = await listMessages(chatId, { limit, beforeId });
    // Room sudah dibuka admin → tandai terbaca (unread_count = 0).
    if (!beforeId) await markChatRead(chatId);
    return { chat: beforeId ? chat : { ...chat, unreadCount: 0 }, messages, hasMore };
  });

  // Ambil media dari sebuah pesan (inline) — metadata dibaca dari MySQL
  // sehingga tombol "Buka"/"Unduh" tetap berfungsi setelah server restart.
  fastify.get('/messages/:messageId/media', { preHandler: [fastify.requireAdmin] }, async (request, reply) => {
    const messageId = toInt(request.params.messageId, { min: 1, required: true, label: 'ID pesan' });
    const message = await getMessageRow(messageId);
    if (!message) throw notFound('Pesan tidak ditemukan');
    if (!message.media_path) throw notFound('Media pesan ini sudah tidak tersedia');
    const abs = resolveStoredPath(message.media_path);
    if (!fs.existsSync(abs)) throw notFound('File media tidak ditemukan di penyimpanan');
    const name = message.file_name || 'media';
    const ascii = name.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');
    reply.header('Content-Type', message.mime_type || 'application/octet-stream');
    reply.header(
      'Content-Disposition',
      `inline; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    );
    reply.header('X-Content-Type-Options', 'nosniff');
    return reply.send(fs.createReadStream(abs));
  });

  // Arsipkan (ulang) media dari riwayat chat ke folder pilihan (khusus admin)
  fastify.post('/messages/:messageId/archive', { preHandler: [fastify.requireAdmin] }, async (request, reply) => {
    const messageId = toInt(request.params.messageId, { min: 1, required: true, label: 'ID pesan' });
    const body = request.body || {};
    const companyId =
      body.companyId === null || body.companyId === undefined || body.companyId === ''
        ? null
        : toInt(body.companyId, { min: 1, label: 'Perusahaan' });
    const categoryId = toInt(body.categoryId, { min: 1, required: true, label: 'Kategori' });
    const folderId =
      body.folderId === null || body.folderId === undefined || body.folderId === ''
        ? null
        : toInt(body.folderId, { min: 1, label: 'Folder' });
    const customName = typeof body.name === 'string' && body.name.trim() ? body.name.trim() : null;

    const message = await getMessageRow(messageId);
    if (!message) throw notFound('Pesan tidak ditemukan');
    if (message.sender_type !== 'user' || !message.file_name) {
      throw badRequest('Pesan ini tidak memiliki media untuk diarsipkan');
    }

    const chat = await getChatById(message.chat_id);
    let sourceAbs = null;
    let temporaryCopy = null;

    if (message.archived_file_id) {
      // Salin dari file arsip asal (file asli tidak dipindahkan)
      const original = await queryOne('SELECT * FROM files WHERE id = ?', [message.archived_file_id]);
      if (!original) throw notFound('File arsip asal sudah tidak ada');
      const originalAbs = resolveStoredPath(original.relative_path);
      if (!fs.existsSync(originalAbs)) throw notFound('File arsip asal tidak ditemukan di penyimpanan');
      temporaryCopy = inboxPath(`${randomUuid()}.copy`);
      await fsp.copyFile(originalAbs, temporaryCopy);
      sourceAbs = temporaryCopy;
    } else {
      if (!message.media_path) throw notFound('File media sudah tidak tersedia');
      sourceAbs = resolveStoredPath(message.media_path);
      if (!fs.existsSync(sourceAbs)) throw notFound('File media sudah tidak tersedia');
    }

    try {
      const created = await ingestFile({
        sourcePath: sourceAbs,
        originalName: message.file_name,
        customName,
        companyId,
        categoryId,
        folderId,
        source: 'whatsapp',
        senderName: chat?.name || null,
        senderNumber: chat?.phone || null,
        actor: 'admin',
      });

      if (!message.archived_file_id) {
        await attachArchivedFile(message.id, { fileId: created.id, mediaPath: created.relativePath });
        emitEvent('whatsapp:message:updated', {
          chatId: message.chat_id,
          messageId: message.id,
          fileId: created.id,
        });
      }
      return reply.code(201).send({ file: created });
    } catch (error) {
      if (temporaryCopy) await safeUnlink(temporaryCopy);
      throw error;
    }
  });
}
