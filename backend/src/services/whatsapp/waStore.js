import { execute, query, queryOne } from '../../db/pool.js';
import { emitEvent } from '../../realtime/socket.js';
import { serializeDate } from '../../utils/validate.js';

export function serializeMessage(row) {
  return {
    id: row.id,
    chatId: row.chat_id,
    direction: row.direction,
    type: row.message_type,
    body: row.body ?? null,
    mediaName: row.media_name ?? null,
    mediaMime: row.media_mime ?? null,
    mediaPath: row.media_path ?? null,
    mediaSize: row.media_size !== null && row.media_size !== undefined ? Number(row.media_size) : null,
    fileId: row.file_id ?? null,
    createdAt: serializeDate(row.created_at),
  };
}

export function serializeChat(row) {
  return {
    id: row.id,
    jid: row.jid,
    name: row.name,
    phone: row.phone ?? null,
    isGroup: Boolean(row.is_group),
    lastMessage: row.last_message ?? null,
    lastMessageAt: serializeDate(row.last_message_at ?? row.created_at),
    createdAt: serializeDate(row.created_at),
  };
}

export async function upsertChat({ jid, name, phone = null, isGroup = false }) {
  const existing = await queryOne('SELECT * FROM wa_chats WHERE jid = ?', [jid]);
  if (existing) {
    const betterName = name && !name.startsWith('+') && name !== existing.name;
    if (betterName || (phone && phone !== existing.phone)) {
      await execute('UPDATE wa_chats SET name = ?, phone = ? WHERE id = ?', [
        betterName ? name : existing.name,
        phone || existing.phone,
        existing.id,
      ]);
      return { ...existing, name: betterName ? name : existing.name, phone: phone || existing.phone };
    }
    return existing;
  }
  const chatName = name || 'Kontak WhatsApp';
  const result = await execute('INSERT INTO wa_chats (jid, name, phone, is_group) VALUES (?, ?, ?, ?)', [
    jid,
    chatName,
    phone,
    isGroup ? 1 : 0,
  ]);
  return { id: result.insertId, jid, name: chatName, phone, is_group: isGroup ? 1 : 0 };
}

export async function insertMessage({
  chatId,
  direction,
  type = 'text',
  body = null,
  mediaName = null,
  mediaMime = null,
  mediaPath = null,
  mediaSize = null,
  waMessageId = null,
  fileId = null,
  createdAt = null,
  emit = true,
}) {
  const created = createdAt || new Date();
  const result = await execute(
    `INSERT INTO wa_messages
      (chat_id, direction, message_type, body, media_name, media_mime, media_path, media_size, wa_message_id, file_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [chatId, direction, type, body, mediaName, mediaMime, mediaPath, mediaSize, waMessageId, fileId, created],
  );
  const preview = body
    ? String(body).replace(/\s+/g, ' ').slice(0, 480)
    : `[${type}]${mediaName ? ` ${mediaName}` : ''}`;
  await execute('UPDATE wa_chats SET last_message = ?, last_message_at = ? WHERE id = ?', [preview, created, chatId]);

  const row = await queryOne('SELECT * FROM wa_messages WHERE id = ?', [result.insertId]);
  const message = serializeMessage(row);
  if (emit) {
    const chat = await queryOne('SELECT jid FROM wa_chats WHERE id = ?', [chatId]);
    emitEvent('whatsapp:message', { chatId, jid: chat?.jid || null, message });
  }
  return message;
}

export async function listChats() {
  const rows = await query(
    'SELECT * FROM wa_chats ORDER BY COALESCE(last_message_at, created_at) DESC, id DESC LIMIT 100',
  );
  return rows.map(serializeChat);
}

export async function listMessages(chatId, limit = 150) {
  const safeLimit = Math.min(Math.max(Number(limit) || 150, 1), 500);
  const rows = await query(
    `SELECT * FROM (
       SELECT * FROM wa_messages WHERE chat_id = ?
       ORDER BY created_at DESC, id DESC LIMIT ?
     ) latest ORDER BY created_at ASC, id ASC`,
    [chatId, safeLimit],
  );
  return rows.map(serializeMessage);
}
