/**
 * WArsip — Penyimpanan riwayat chat WhatsApp (MySQL, 100% persisten).
 *
 * Sumber kebenaran (source of truth) halaman `/whatsapp`:
 *   - `whatsapp_chats`    : daftar kontak / room percakapan
 *   - `whatsapp_messages` : seluruh pesan masuk (user) + balasan bot
 *
 * Tidak ada array/Map di memori yang dipakai sebagai penyimpanan riwayat.
 * Memori hanya dipakai untuk sesi interaktif bot (lihat botHandler.js).
 *
 * Jaminan:
 *   - `insertMessage()` idempoten terhadap `wa_message_id` (UNIQUE) → pesan
 *     ganda akibat reconnect / history sync tidak pernah tercatat dua kali.
 *   - `upsertChat()` mengenali kontak berdasarkan JID *atau* nomor telepon,
 *     sehingga percakapan `@lid` dan `@s.whatsapp.net` tidak terpecah.
 *   - Tidak ada fungsi di file ini yang menghapus (DELETE/TRUNCATE) riwayat.
 */
import { execute, query, queryOne } from '../../db/pool.js';
import { emitEvent } from '../../realtime/socket.js';
import { serializeDate } from '../../utils/validate.js';

const CHATS = 'whatsapp_chats';
const MESSAGES = 'whatsapp_messages';

const SENDER_TYPES = new Set(['user', 'bot', 'system']);
const MESSAGE_TYPES = new Set(['text', 'image', 'document', 'video', 'audio', 'other']);
const LAST_MESSAGE_MAX = 1000;

/* ------------------------------------------------------------------ */
/* Serialisasi (bentuk respons API dipertahankan + field baru)         */
/* ------------------------------------------------------------------ */

export function serializeMessage(row) {
  const senderType = SENDER_TYPES.has(row.sender_type) ? row.sender_type : 'user';
  const at = serializeDate(row.timestamp ?? row.created_at);
  return {
    id: Number(row.id),
    chatId: Number(row.chat_id),
    senderType,
    // `direction` dipertahankan agar UI lama (`in`/`out`) tidak regresi.
    direction: senderType === 'user' ? 'in' : 'out',
    type: row.message_type,
    body: row.body ?? null,
    mediaName: row.file_name ?? null,
    mediaMime: row.mime_type ?? null,
    mediaPath: row.media_path ?? null,
    mediaSize: row.file_size !== null && row.file_size !== undefined ? Number(row.file_size) : null,
    fileId: row.archived_file_id ?? null,
    waMessageId: row.wa_message_id ?? null,
    timestamp: at,
    createdAt: at,
  };
}

export function serializeChat(row) {
  return {
    id: Number(row.id),
    jid: row.jid,
    name: row.contact_name || (row.phone_number ? `+${row.phone_number}` : 'Kontak WhatsApp'),
    phone: row.phone_number ?? null,
    isGroup: Boolean(row.is_group),
    lastMessage: row.last_message ?? null,
    lastMessageAt: serializeDate(row.last_message_at ?? row.created_at),
    unreadCount: Number(row.unread_count || 0),
    createdAt: serializeDate(row.created_at),
    updatedAt: serializeDate(row.updated_at ?? row.created_at),
  };
}

/* ------------------------------------------------------------------ */
/* Helper                                                              */
/* ------------------------------------------------------------------ */

function cleanPhone(phone) {
  if (phone === null || phone === undefined) return null;
  const digits = String(phone).replace(/\D/g, '');
  return digits || null;
}

function looksLikePhoneName(name) {
  return !name || /^\+?[\d\s-]+$/.test(String(name).trim());
}

function normalizeMessageType(type) {
  const value = String(type || 'text').toLowerCase();
  if (value === 'sticker' || value === 'unsupported' || value === 'empty') return 'other';
  return MESSAGE_TYPES.has(value) ? value : 'other';
}

function buildPreview({ body, type, fileName }) {
  const text = body ? String(body).replace(/\s+/g, ' ').trim() : '';
  if (text) return text.slice(0, LAST_MESSAGE_MAX);
  return `[${type}]${fileName ? ` ${fileName}` : ''}`;
}

/* ------------------------------------------------------------------ */
/* Chat / room                                                         */
/* ------------------------------------------------------------------ */

/**
 * Cari room percakapan untuk kontak ini.
 * Pencocokan: JID lebih dulu, lalu nomor telepon — supaya kontak yang sama
 * (`@lid` vs `@s.whatsapp.net`) tetap memakai SATU room & riwayat tidak pecah.
 */
async function findChat({ jid, phone }) {
  if (jid) {
    const byJid = await queryOne(`SELECT * FROM ${CHATS} WHERE jid = ? LIMIT 1`, [jid]);
    if (byJid) return byJid;
  }
  if (phone) {
    const byPhone = await queryOne(
      `SELECT * FROM ${CHATS} WHERE phone_number = ? ORDER BY id ASC LIMIT 1`,
      [phone],
    );
    if (byPhone) return byPhone;
  }
  return null;
}

export async function upsertChat({ jid, name, phone = null, isGroup = false }) {
  const cleanJid = String(jid || '').trim();
  if (!cleanJid) throw new Error('JID percakapan wajib diisi');
  const cleanNumber = cleanPhone(phone);
  const incomingName = name && String(name).trim() ? String(name).trim().slice(0, 150) : null;

  const existing = await findChat({ jid: cleanJid, phone: cleanNumber });
  if (existing) {
    // Nama asli lebih diprioritaskan daripada nama berisi nomor telepon saja.
    const resolvedName =
      incomingName && !looksLikePhoneName(incomingName)
        ? incomingName
        : existing.contact_name || incomingName || 'Kontak WhatsApp';
    const resolvedPhone = cleanNumber || existing.phone_number || null;
    const resolvedJid = cleanJid || existing.jid;
    if (
      resolvedName !== existing.contact_name ||
      resolvedPhone !== existing.phone_number ||
      resolvedJid !== existing.jid
    ) {
      await execute(
        `UPDATE ${CHATS} SET jid = ?, contact_name = ?, phone_number = ? WHERE id = ?`,
        [resolvedJid, resolvedName, resolvedPhone, existing.id],
      );
    }
    return {
      ...existing,
      jid: resolvedJid,
      name: resolvedName, // dipakai botHandler saat membalas (field `name`)
      contact_name: resolvedName,
      phone: resolvedPhone,
      phone_number: resolvedPhone,
    };
  }

  const chatName = incomingName || (cleanNumber ? `+${cleanNumber}` : 'Kontak WhatsApp');
  try {
    const result = await execute(
      `INSERT INTO ${CHATS} (jid, phone_number, contact_name, is_group) VALUES (?, ?, ?, ?)`,
      [cleanJid, cleanNumber, chatName, isGroup ? 1 : 0],
    );
    return {
      id: result.insertId,
      jid: cleanJid,
      name: chatName,
      contact_name: chatName,
      phone: cleanNumber,
      phone_number: cleanNumber,
      is_group: isGroup ? 1 : 0,
    };
  } catch (error) {
    // Balapan insert (dua pesan datang bersamaan) → ambil baris yang sudah ada.
    if (error?.code === 'ER_DUP_ENTRY') {
      const raced = await queryOne(`SELECT * FROM ${CHATS} WHERE jid = ? LIMIT 1`, [cleanJid]);
      if (raced) return { ...raced, name: raced.contact_name, phone: raced.phone_number };
    }
    throw error;
  }
}

export async function getChatById(chatId) {
  const row = await queryOne(`SELECT * FROM ${CHATS} WHERE id = ?`, [chatId]);
  return row ? serializeChat(row) : null;
}

/** Ambil banyak chat, terbaru di atas (sumber: MySQL). */
export async function listChats() {
  const rows = await query(
    `SELECT * FROM ${CHATS} ORDER BY COALESCE(last_message_at, created_at) DESC, id DESC LIMIT 500`,
  );
  return rows.map(serializeChat);
}

/** Tandai seluruh pesan pada room sudah dibaca admin. */
export async function markChatRead(chatId) {
  await execute(`UPDATE ${CHATS} SET unread_count = 0 WHERE id = ? AND unread_count <> 0`, [chatId]);
}

/* ------------------------------------------------------------------ */
/* Pesan                                                               */
/* ------------------------------------------------------------------ */

/**
 * Simpan satu pesan ke MySQL. IDEMPOTEN terhadap `wa_message_id`:
 * pemanggilan ulang untuk pesan WhatsApp yang sama (reconnect / history
 * sync / event ganda) tidak membuat baris baru — mengembalikan baris lama
 * dengan `duplicate: true`.
 *
 * `senderType` default diturunkan dari `direction` (`in` → user, `out` → bot)
 * agar pemanggil lama tetap kompatibel.
 */
export async function insertMessage({
  chatId,
  senderType = null,
  direction = null,
  type = 'text',
  body = null,
  mediaName = null,
  mediaMime = null,
  mediaPath = null,
  mediaSize = null,
  waMessageId = null,
  fileId = null,
  timestamp = null,
  createdAt = null,
  emit = true,
}) {
  const resolvedSender = SENDER_TYPES.has(senderType)
    ? senderType
    : String(direction || '').toLowerCase() === 'in'
      ? 'user'
      : 'bot';
  const at = timestamp || createdAt || new Date();
  const messageType = normalizeMessageType(type);
  const cleanWaId = waMessageId ? String(waMessageId).slice(0, 128) : null;
  const fileName = mediaName ? String(mediaName).slice(0, 255) : null;
  const mime = mediaMime ? String(mediaMime).slice(0, 120) : null;
  const sizeBytes =
    mediaSize === null || mediaSize === undefined ? null : Math.max(0, Math.trunc(Number(mediaSize) || 0));

  // 1. Sudah pernah tersimpan? → jangan duplikasi.
  if (cleanWaId) {
    const existing = await queryOne(`SELECT * FROM ${MESSAGES} WHERE wa_message_id = ? LIMIT 1`, [cleanWaId]);
    if (existing) return { ...serializeMessage(existing), duplicate: true };
  }

  // 2. Insert (UNIQUE `wa_message_id` menjaga balapan dua event bersamaan).
  let insertId = null;
  try {
    const result = await execute(
      `INSERT INTO ${MESSAGES}
         (chat_id, wa_message_id, sender_type, message_type, body, file_name, file_size, mime_type,
          media_path, archived_file_id, \`timestamp\`, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        chatId,
        cleanWaId,
        resolvedSender,
        messageType,
        body ?? null,
        fileName,
        sizeBytes,
        mime,
        mediaPath ?? null,
        fileId ?? null,
        at,
        at,
      ],
    );
    insertId = result.insertId;
  } catch (error) {
    if (error?.code === 'ER_DUP_ENTRY' && cleanWaId) {
      const existing = await queryOne(`SELECT * FROM ${MESSAGES} WHERE wa_message_id = ? LIMIT 1`, [cleanWaId]);
      if (existing) return { ...serializeMessage(existing), duplicate: true };
    }
    throw error;
  }

  // 3. Ringkasan room (urutan & last_message halaman /whatsapp).
  const preview = buildPreview({ body, type: messageType, fileName });
  const unreadDelta = resolvedSender === 'user' ? 1 : 0;
  await execute(
    `UPDATE ${CHATS}
        SET last_message    = CASE WHEN last_message_at IS NULL OR last_message_at <= ? THEN ? ELSE last_message END,
            last_message_at = CASE WHEN last_message_at IS NULL OR last_message_at <= ? THEN ? ELSE last_message_at END,
            unread_count    = unread_count + ?
      WHERE id = ?`,
    [at, preview, at, at, unreadDelta, chatId],
  );

  const row = await queryOne(`SELECT * FROM ${MESSAGES} WHERE id = ?`, [insertId]);
  const message = serializeMessage(row);

  if (emit) {
    const chatRow = await queryOne(`SELECT * FROM ${CHATS} WHERE id = ?`, [chatId]);
    emitEvent('whatsapp:message', {
      chatId: Number(chatId),
      jid: chatRow?.jid ?? null,
      message,
      chat: chatRow ? serializeChat(chatRow) : null,
    });
  }

  return { ...message, duplicate: false };
}

export async function getMessage(messageId) {
  const row = await queryOne(`SELECT * FROM ${MESSAGES} WHERE id = ?`, [messageId]);
  return row ? serializeMessage(row) : null;
}

export async function getMessageRow(messageId) {
  return queryOne(`SELECT * FROM ${MESSAGES} WHERE id = ?`, [messageId]);
}

/**
 * Riwayat pesan sebuah room, urut `timestamp ASC` (siap dirender).
 * Mendukung paginasi: `limit` (1–500) dan `beforeId` (kursor pesan lebih lama).
 * @param {number} chatId
 * @param {{limit?: number, beforeId?: number}|number} [options]
 */
export async function listMessages(chatId, options = {}) {
  const opts = typeof options === 'number' ? { limit: options } : options || {};
  const safeLimit = Math.min(Math.max(Number(opts.limit) || 200, 1), 500);
  const params = [chatId];
  let cursor = '';
  if (opts.beforeId) {
    cursor = 'AND id < ?';
    params.push(Number(opts.beforeId));
  }
  params.push(safeLimit + 1);
  const rows = await query(
    `SELECT * FROM (
       SELECT * FROM ${MESSAGES} WHERE chat_id = ? ${cursor}
       ORDER BY \`timestamp\` DESC, id DESC LIMIT ?
     ) latest ORDER BY \`timestamp\` ASC, id ASC`,
    params,
  );
  const hasMore = rows.length > safeLimit;
  const sliced = hasMore ? rows.slice(1) : rows;
  return { messages: sliced.map(serializeMessage), hasMore };
}

/** Perbarui / kosongkan path file sementara (inbox) milik sebuah pesan. */
export async function setMessageMediaPath(messageId, mediaPath) {
  if (!messageId) return;
  await execute(`UPDATE ${MESSAGES} SET media_path = ? WHERE id = ?`, [mediaPath ?? null, messageId]);
}

/** Tautkan file arsip hasil ingest ke pesan asal (tombol Buka/Unduh/Arsipkan). */
export async function attachArchivedFile(messageId, { fileId, mediaPath = null }) {
  await execute(
    `UPDATE ${MESSAGES} SET archived_file_id = ?, media_path = COALESCE(?, media_path) WHERE id = ?`,
    [fileId, mediaPath, messageId],
  );
  const row = await queryOne(`SELECT * FROM ${MESSAGES} WHERE id = ?`, [messageId]);
  return row ? serializeMessage(row) : null;
}

/** Statistik ringkas riwayat chat (diagnostik / CLI). */
export async function countWhatsAppHistory() {
  const [chats] = await query(`SELECT COUNT(*) AS total FROM ${CHATS}`);
  const [messages] = await query(`SELECT COUNT(*) AS total FROM ${MESSAGES}`);
  return { chats: Number(chats?.total || 0), messages: Number(messages?.total || 0) };
}



