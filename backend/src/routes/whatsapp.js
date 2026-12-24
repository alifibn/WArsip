import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { execute, queryOne } from '../db/pool.js';
import { emitEvent } from '../realtime/socket.js';
import { badRequest, notFound } from '../utils/errors.js';
import { inboxPath, randomUuid, resolveStoredPath, safeUnlink } from '../utils/paths.js';
import { toInt } from '../utils/validate.js';
import { ingestFile } from '../services/fileService.js';
import { connectWhatsApp, getWhatsAppStatus, logoutWhatsApp } from '../services/whatsapp/waManager.js';
import { listChats, listMessages, serializeChat } from '../services/whatsapp/waStore.js';

export default async function whatsappRoutes(fastify) {
  fastify.addHook('preHandler', fastify.authenticate);

  fastify.get('/status', async () => getWhatsAppStatus());
  fastify.post('/connect', async () => connectWhatsApp());
  fastify.post('/logout', async () => logoutWhatsApp({ actor: 'admin' }));

  fastify.get('/chats', async () => ({ chats: await listChats() }));

  fastify.get('/chats/:chatId/messages', async (request) => {
    const chatId = toInt(request.params.chatId, { min: 1, required: true, label: 'ID chat' });
    const limit = toInt(request.query?.limit, { min: 1, max: 500, fallback: 150, label: 'Limit' });
    const chatRow = await queryOne('SELECT * FROM wa_chats WHERE id = ?', [chatId]);
    if (!chatRow) throw notFound('Chat tidak ditemukan');
    return { chat: serializeChat(chatRow), messages: await listMessages(chatId, limit) };
  });

  // Ambil media dari sebuah pesan (inline)
  fastify.get('/messages/:messageId/media', async (request, reply) => {
    const messageId = toInt(request.params.messageId, { min: 1, required: true, label: 'ID pesan' });
    const message = await queryOne('SELECT * FROM wa_messages WHERE id = ?', [messageId]);
    if (!message) throw notFound('Pesan tidak ditemukan');
    if (!message.media_path) throw notFound('Media pesan ini sudah tidak tersedia');
    const abs = resolveStoredPath(message.media_path);
    if (!fs.existsSync(abs)) throw notFound('File media tidak ditemukan di penyimpanan');
    const name = message.media_name || 'media';
    const ascii = name.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');
    reply.header('Content-Type', message.media_mime || 'application/octet-stream');
    reply.header(
      'Content-Disposition',
      `inline; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    );
    reply.header('X-Content-Type-Options', 'nosniff');
    return reply.send(fs.createReadStream(abs));
  });

  // Arsipkan (ulang) media dari riwayat chat ke folder pilihan
  fastify.post('/messages/:messageId/archive', async (request, reply) => {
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

    const message = await queryOne('SELECT * FROM wa_messages WHERE id = ?', [messageId]);
    if (!message) throw notFound('Pesan tidak ditemukan');
    if (message.direction !== 'in' || !message.media_name) {
      throw badRequest('Pesan ini tidak memiliki media untuk diarsipkan');
    }

    const chat = await queryOne('SELECT * FROM wa_chats WHERE id = ?', [message.chat_id]);
    let sourceAbs = null;
    let temporaryCopy = null;

    if (message.file_id) {
      // Salin dari file arsip asal (file asli tidak dipindahkan)
      const archived = await queryOne(
        'SELECT f.* FROM files f WHERE f.id = ?',
        [message.file_id],
      );
      if (!archived) throw notFound('File arsip asal sudah tidak ada');
      const originalAbs = resolveStoredPath(archived.relative_path);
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
        originalName: message.media_name,
        customName,
        companyId,
        categoryId,
        folderId,
        source: 'whatsapp',
        senderName: chat?.name || null,
        senderNumber: chat?.phone || null,
        actor: 'admin',
      });

      if (!message.file_id) {
        await execute('UPDATE wa_messages SET file_id = ?, media_path = ? WHERE id = ?', [
          created.id,
          created.relativePath,
          message.id,
        ]);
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
