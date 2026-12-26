import fsp from 'node:fs/promises';
import pino from 'pino';
import { downloadMediaMessage, getContentType } from '@whiskeysockets/baileys';
import { emitEvent } from '../../realtime/socket.js';
import {
  inboxPath,
  randomUuid,
  resolveStoredPath,
  safeUnlink,
  sanitizeFileName,
  storageRelative,
} from '../../utils/paths.js';
import { lidFromJid, phoneFromJid } from '../../utils/phone.js';
import { ingestFile } from '../fileService.js';
import {
  canWhatsappAccessCompany,
  hasWhatsappAccess,
  resolveWhatsappAccess,
} from '../accessControlService.js';
import { findCompanyMatches, parseSearchQuery, searchArchivedFiles, SEARCH_RESULT_LIMIT } from '../fileSearchService.js';
import { createCategory, createFolderByPath } from '../folderService.js';
import { createCompany } from '../companyService.js';
import { getBotConfig } from '../settingsService.js';
import { getArchiveTree } from '../treeService.js';
import {
  buildArchiveSuccessMessage,
  buildAskNameMessage,
  buildCategoryPrompt,
  buildCompaniesMessage,
  buildCompanyPrompt,
  buildFolderTreeMessage,
  buildHelpMessage,
  buildInvalidCompanyMessage,
  buildInvalidSelectionMessage,
  buildResendCaption,
  buildSearchClosedMessage,
  buildSearchCompanyNotFoundMessage,
  buildSearchExpiredMessage,
  buildSearchNotFoundMessage,
  buildSearchResultsMessage,
  buildSearchUsageMessage,
  buildWhatsappAccessDeniedMessage,
  buildWhatsappAdminOnlyMessage,
  buildWhatsappCompanyAccessDeniedMessage,
  formatBytes,
  resolveCompanySelection,
  resolveFolderSelection,
} from './botText.js';
import {
  attachArchivedFile,
  insertMessage,
  setMessageMediaPath,
  upsertChat,
} from './waStore.js';

const silentLogger = pino({ level: 'silent' });

/** Sesi interaktif per chat: perusahaan → folder → nama file, atau hasil `/cari`. */
const sessions = new Map();
let activeSocket = null;

/** Perintah `/cari` (+ alias) yang dapat dipanggil kapan pun, termasuk di tengah sesi arsip. */
const SEARCH_COMMANDS = new Set(['cari', 'search', 'find']);
/** Perintah yang dikenali bot — dipakai mendeteksi "perintah baru" saat sesi berjalan. */
const KNOWN_COMMANDS = new Set([
  'help',
  'start',
  'menu',
  'folders',
  'companies',
  'newcompany',
  'newcategory',
  'newfolder',
  'cancel',
  'batal',
  'cari',
  'search',
  'find',
]);
/** Hasil pencarian disimpan sementara per chat agar nomor bisa dibalas (berlaku 3 menit). */
const SEARCH_SESSION_TTL_SECONDS = 180;
/** Batas aman baca file arsip ke memori sebelum dikirim ulang ke WhatsApp. */
const SEARCH_RESEND_MAX_BYTES = 100 * 1024 * 1024;

const EMPTY_TREE = { companies: [], totals: { companies: 0, categories: 0, folders: 0, files: 0, sizeBytes: 0 } };

async function loadArchiveTree(companyId = null, allowedCompanyIds = null) {
  try {
    return await getArchiveTree({ includeFiles: false, companyId, allowedCompanyIds });
  } catch {
    return EMPTY_TREE;
  }
}

function scopedCompanyTree(tree, companyId) {
  const company = (tree.companies || []).find((item) => item.id === Number(companyId)) || null;
  return {
    categories: company?.children || [],
    totals: tree.totals || EMPTY_TREE.totals,
    company,
  };
}

/**
 * Cari perusahaan di pohon yang SUDAH difilter akses nomor pengirim.
 * Bila perusahaan ada di database tetapi tidak termasuk akses nomor ini,
 * hasilnya error "tidak memiliki akses" (bukan sekadar "tidak ditemukan").
 */
async function findCompanyStrict(nameOrSlug, allowedCompanyIds = null) {
  const needle = String(nameOrSlug || '').trim().toLowerCase();
  const matchesName = (item) =>
    item.name.toLowerCase() === needle ||
    String(item.slug || '').toLowerCase() === needle ||
    String(item.shortName || '').toLowerCase() === needle;

  const scopedTree = await loadArchiveTree(null, allowedCompanyIds);
  const company = (scopedTree.companies || []).find(matchesName) || null;
  if (company) return company;

  if (Array.isArray(allowedCompanyIds)) {
    const globalTree = await loadArchiveTree();
    if ((globalTree.companies || []).some(matchesName)) {
      throw new Error('Anda tidak memiliki akses ke perusahaan ini');
    }
  }
  throw new Error(`Perusahaan "${nameOrSlug}" tidak ditemukan`);
}

export function setActiveSocket(socket) {
  activeSocket = socket;
}

function toNumber(value) {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value.toNumber === 'function') return value.toNumber();
  if (typeof value.toString === 'function') {
    const parsed = Number(value.toString());
    if (Number.isFinite(parsed)) return parsed;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function unwrapMessage(message) {
  let current = message;
  for (let depth = 0; depth < 6 && current; depth += 1) {
    if (current.ephemeralMessage?.message) current = current.ephemeralMessage.message;
    else if (current.viewOnceMessage?.message) current = current.viewOnceMessage.message;
    else if (current.viewOnceMessageV2?.message) current = current.viewOnceMessageV2.message;
    else if (current.viewOnceMessageV2Extension?.message) current = current.viewOnceMessageV2Extension.message;
    else if (current.documentWithCaptionMessage?.message) current = current.documentWithCaptionMessage.message;
    else break;
  }
  return current;
}

function extractContent(msg) {
  const content = unwrapMessage(msg.message);
  if (!content) return { kind: 'empty' };
  const type = getContentType(content);
  if (!type) return { kind: 'empty' };

  if (type === 'conversation') return { kind: 'text', text: content.conversation || '' };
  if (type === 'extendedTextMessage') return { kind: 'text', text: content.extendedTextMessage?.text || '' };

  if (type === 'imageMessage') {
    const node = content.imageMessage;
    return { kind: 'media', messageType: 'image', mime: node?.mimetype || 'image/jpeg', fileName: null, caption: node?.caption || null, fileLength: node?.fileLength };
  }
  if (type === 'videoMessage') {
    const node = content.videoMessage;
    return { kind: 'media', messageType: 'video', mime: node?.mimetype || 'video/mp4', fileName: null, caption: node?.caption || null, fileLength: node?.fileLength };
  }
  if (type === 'audioMessage') {
    const node = content.audioMessage;
    return { kind: 'media', messageType: 'audio', mime: node?.mimetype || 'audio/ogg', fileName: null, caption: null, fileLength: node?.fileLength };
  }
  if (type === 'documentMessage') {
    const node = content.documentMessage;
    return { kind: 'media', messageType: 'document', mime: node?.mimetype || 'application/octet-stream', fileName: node?.fileName || null, caption: node?.caption || null, fileLength: node?.fileLength };
  }
  if (type === 'stickerMessage') {
    return { kind: 'media', messageType: 'sticker', mime: 'image/webp', fileName: null, caption: null, fileLength: null };
  }
  return { kind: 'unsupported', type };
}

function defaultMediaName(messageType, mime) {
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  const subtype = String(mime || '').split('/')[1]?.split(';')[0]?.trim().toLowerCase() || 'bin';
  const ext = subtype === 'jpeg' ? 'jpg' : subtype.replace(/[^a-z0-9]/g, '').slice(0, 6) || 'bin';
  const prefix = { image: 'IMG', video: 'VID', audio: 'AUD', sticker: 'STK', document: 'DOC' }[messageType] || 'FILE';
  return `${prefix}_${stamp}.${ext}`;
}

async function sendBotReply(chat, text) {
  let sent = null;
  if (activeSocket) {
    try {
      sent = await activeSocket.sendMessage(chat.jid, { text });
    } catch {
      sent = null;
    }
  }
  // Balasan bot WAJIB tercatat di MySQL agar riwayat di /whatsapp lengkap
  // dan tetap ada setelah server restart.
  try {
    await insertMessage({
      chatId: chat.id,
      senderType: 'bot',
      type: 'text',
      body: text,
      waMessageId: sent?.key?.id || null,
    });
  } catch (error) {
    console.error('[whatsapp] gagal menyimpan balasan bot ke MySQL:', error.message);
    try {
      // Satu kali percobaan ulang tanpa wa_message_id (mis. id sudah dipakai).
      await insertMessage({ chatId: chat.id, senderType: 'bot', type: 'text', body: text, waMessageId: null });
    } catch (retryError) {
      console.error('[whatsapp] balasan bot tetap gagal disimpan:', retryError.message);
    }
  }
  return sent;
}

/** Tentukan message_type WhatsApp dari kind/mime file arsip. */
function mediaTypeForFile(kind, mimeType) {
  const value = String(kind || '').toLowerCase();
  if (value === 'image' || value === 'video' || value === 'audio') return value;
  const mime = String(mimeType || '').toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  return 'document';
}

/**
 * Kirim file arsip ke chat WhatsApp lalu catat pesannya di MySQL
 * (`sender_type = 'bot'` + metadata media) agar tetap tampil di `/whatsapp`.
 * Mengembalikan objek pesan terkirim, atau null bila pengiriman gagal.
 */
async function sendBotMedia(
  chat,
  { buffer, fileName, mimeType, kind = null, caption = null, fileId = null, mediaPath = null },
) {
  if (!activeSocket) return null;
  const messageType = mediaTypeForFile(kind, mimeType);
  const mime = mimeType || 'application/octet-stream';
  let payload;
  if (messageType === 'image') payload = { image: buffer, caption, mimetype: mime };
  else if (messageType === 'video') payload = { video: buffer, caption, mimetype: mime };
  else if (messageType === 'audio') payload = { audio: buffer, mimetype: mime, ptt: false };
  else payload = { document: buffer, fileName, mimetype: mime, caption };

  let sent = null;
  try {
    sent = await activeSocket.sendMessage(chat.jid, payload);
  } catch (error) {
    console.error('[whatsapp] gagal mengirim file arsip ke WhatsApp:', error.message);
    return null;
  }

  const record = {
    chatId: chat.id,
    senderType: 'bot',
    type: messageType,
    body: caption || null,
    mediaName: fileName,
    mediaMime: mime,
    mediaPath,
    mediaSize: buffer.length,
    fileId,
  };
  try {
    await insertMessage({ ...record, waMessageId: sent?.key?.id || null });
  } catch (error) {
    console.error('[whatsapp] gagal menyimpan pesan file bot ke MySQL:', error.message);
    try {
      await insertMessage({ ...record, waMessageId: null });
    } catch (retryError) {
      console.error('[whatsapp] pesan file bot tetap gagal disimpan:', retryError.message);
    }
  }
  return sent;
}

/** Simpan hasil pencarian terakhir di sesi chat agar user bisa membalas nomor. */
function setSearchSession(chat, parsed, { total, files }) {
  const previous = cancelSession(chat.jid);
  if (previous?.timer) clearTimeout(previous.timer);
  sessions.set(chat.jid, {
    step: 'search_results',
    chatId: chat.id,
    jid: chat.jid,
    query: parsed,
    results: files,
    total,
    timer: null,
  });
  armSessionTimer(chat.jid, 'search_results', SEARCH_SESSION_TTL_SECONDS);
}

/** Perintah `/cari` (alias `/search`, `/find`): cari file arsip di MySQL lalu balas daftar bernomor. */
async function handleSearchCommand(chat, args, access = null) {
  const parsed = parseSearchQuery(args);
  if (parsed.empty) {
    await sendBotReply(chat, buildSearchUsageMessage());
    return;
  }

  const allowed = access?.allowedCompanyIds ?? null;
  const allowedSet = Array.isArray(allowed) ? new Set(allowed.map(Number)) : null;

  let companyIds = allowedSet ? [...allowedSet] : null;
  if (parsed.company) {
    const matches = await findCompanyMatches(parsed.company);
    const scoped = allowedSet ? matches.filter((company) => allowedSet.has(Number(company.id))) : matches;
    if (!scoped.length) {
      // Nomor tanpa akses tidak diberi petunjuk bahwa perusahaan itu ada.
      await sendBotReply(chat, buildSearchCompanyNotFoundMessage(parsed.company));
      return;
    }
    companyIds = scoped.map((company) => company.id);
  }

  const { total, files } = await searchArchivedFiles({
    name: parsed.name,
    extensions: parsed.type?.extensions || [],
    kinds: parsed.type?.kinds || [],
    companyIds,
    limit: SEARCH_RESULT_LIMIT,
  });

  if (!files.length) {
    await sendBotReply(chat, buildSearchNotFoundMessage({ query: parsed }));
    return;
  }

  await sendBotReply(chat, buildSearchResultsMessage({ query: parsed, total, files }));
  setSearchSession(chat, parsed, { total, files });
}

/** Balasan nomor dari daftar hasil `/cari` → kirim ulang file fisik ke chat. */
async function handleSearchResultSelection(chat, session, normalized, access = null) {
  const results = session.results || [];
  const match = /^(\d{1,2})$/.exec(normalized);
  if (!match) {
    await sendBotReply(
      chat,
      `Balas dengan nomor file dari daftar (1-${results.length}), ketik /cari untuk mencari lagi, atau /batal untuk menutup.`,
    );
    armSessionTimer(chat.jid, 'search_results', SEARCH_SESSION_TTL_SECONDS);
    return;
  }

  const selection = Number(match[1]);
  const file = results[selection - 1];
  if (!file) {
    await sendBotReply(
      chat,
      `Nomor ${selection} tidak ada dalam daftar. Pilih angka 1-${results.length} atau ketik /batal.`,
    );
    armSessionTimer(chat.jid, 'search_results', SEARCH_SESSION_TTL_SECONDS);
    return;
  }
  armSessionTimer(chat.jid, 'search_results', SEARCH_SESSION_TTL_SECONDS);

  // Validasi ulang kepemilikan perusahaan file (akses bisa dicabut di tengah sesi).
  if (!canWhatsappAccessCompany(access, file.companyId)) {
    await sendBotReply(chat, buildWhatsappCompanyAccessDeniedMessage());
    return;
  }

  // Validasi path (anti path traversal): resolveStoredPath menolak `..` dan
  // memastikan path tetap berada di dalam STORAGE_ROOT.
  let absPath;
  try {
    absPath = resolveStoredPath(file.relativePath);
  } catch {
    await sendBotReply(chat, `File "${file.name}" tidak dapat dibuka karena path penyimpanan tidak valid.`);
    return;
  }

  let stat = null;
  try {
    stat = await fsp.stat(absPath);
  } catch {
    stat = null;
  }
  if (!stat || !stat.isFile() || stat.size === 0) {
    await sendBotReply(
      chat,
      `File "${file.name}" hanya tersedia sebagai metadata arsip dan tidak ditemukan di penyimpanan server.`,
    );
    return;
  }
  if (stat.size > SEARCH_RESEND_MAX_BYTES) {
    await sendBotReply(
      chat,
      `File "${file.name}" terlalu besar (${formatBytes(stat.size)}) untuk dikirim ulang lewat WhatsApp.`,
    );
    return;
  }
  if (!activeSocket) {
    await sendBotReply(
      chat,
      'Bot sedang tidak terhubung ke WhatsApp sehingga file tidak dapat dikirim ulang. Coba lagi setelah koneksi pulih.',
    );
    return;
  }

  let buffer;
  try {
    buffer = await fsp.readFile(absPath);
  } catch (error) {
    await sendBotReply(chat, `Gagal membaca file "${file.name}" dari penyimpanan: ${error.message}`);
    return;
  }

  const sent = await sendBotMedia(chat, {
    buffer,
    fileName: file.name,
    mimeType: file.mimeType,
    kind: file.kind,
    caption: buildResendCaption(file),
    fileId: file.id,
    mediaPath: file.relativePath,
  });
  if (!sent) {
    await sendBotReply(
      chat,
      `Gagal mengirim file "${file.name}" ke chat ini. Kemungkinan ukuran melebihi batas WhatsApp atau koneksi terputus.`,
    );
  }
}

function armSessionTimer(key, step, timeoutSeconds) {
  const session = sessions.get(key);
  if (!session) return;
  if (session.timer) clearTimeout(session.timer);
  session.timer = setTimeout(
    () => {
      handleSessionTimeout(key, step).catch(() => {});
    },
    Math.max(10, Number(timeoutSeconds) || 60) * 1000,
  );
}

function cancelSession(key) {
  const session = sessions.get(key);
  if (!session) return null;
  if (session.timer) clearTimeout(session.timer);
  sessions.delete(key);
  return session;
}

async function updateMessageMedia(messageId, mediaPath) {
  if (!messageId) return;
  try {
    await setMessageMediaPath(messageId, mediaPath);
  } catch {
    /* abaikan */
  }
}

async function handleIncomingMedia(socket, msg, context, content) {
  const { remoteJid, chat, senderName, senderNumber } = context;
  const botConfig = await getBotConfig();
  const maxBytes = botConfig.maxFileSizeMb * 1024 * 1024;

  // File baru menggantikan sesi tertunda sebelumnya.
  const previous = cancelSession(remoteJid);
  if (previous) {
    await safeUnlink(previous.inboxAbs);
    await updateMessageMedia(previous.messageId, null);
  }

  const declaredSize = toNumber(content.fileLength);
  let mediaName;
  try {
    mediaName = content.fileName
      ? sanitizeFileName(content.fileName, 'Nama file')
      : defaultMediaName(content.messageType, content.mime);
  } catch {
    mediaName = defaultMediaName(content.messageType, content.mime);
  }

  // Whitelist WhatsApp: nomor tanpa akses perusahaan mana pun tidak boleh mengarsipkan.
  // Metadata pesan tetap dicatat agar Admin bisa memantau percobaan akses.
  if (!hasWhatsappAccess(context.access)) {
    const stored = await insertMessage({
      chatId: chat.id,
      senderType: 'user',
      type: content.messageType,
      body: content.caption || null,
      mediaName,
      mediaMime: content.mime || null,
      mediaSize: declaredSize || null,
      waMessageId: msg.key?.id || null,
    });
    if (stored.duplicate) return;
    await sendBotReply(chat, buildWhatsappAccessDeniedMessage({ isMedia: true }));
    return;
  }

  if (declaredSize > maxBytes) {
    const stored = await insertMessage({
      chatId: chat.id,
      senderType: 'user',
      type: content.messageType,
      body: content.caption || null,
      mediaName,
      mediaMime: content.mime || null,
      mediaSize: declaredSize,
      waMessageId: msg.key?.id || null,
    });
    if (stored.duplicate) return; // pesan WA yang sama (reconnect/sync) tidak diproses ulang
    await sendBotReply(chat, `Maaf, ukuran file ${formatBytes(declaredSize)} melebihi batas ${botConfig.maxFileSizeMb} MB.`);
    return;
  }

  let buffer;
  try {
    buffer = await downloadMediaMessage(msg, 'buffer', {}, {
      logger: silentLogger,
      reuploadRequest: socket.updateMediaMessage,
    });
  } catch {
    const stored = await insertMessage({
      chatId: chat.id,
      senderType: 'user',
      type: content.messageType,
      body: content.caption || null,
      mediaName,
      mediaMime: content.mime || null,
      waMessageId: msg.key?.id || null,
    });
    if (stored.duplicate) return;
    await sendBotReply(chat, 'Maaf, file gagal diunduh dari WhatsApp. Silakan kirim ulang file tersebut.');
    return;
  }

  if (!buffer || buffer.length === 0) {
    await sendBotReply(chat, 'File kosong atau tidak terbaca. Silakan kirim ulang file tersebut.');
    return;
  }
  if (buffer.length > maxBytes) {
    const stored = await insertMessage({
      chatId: chat.id,
      senderType: 'user',
      type: content.messageType,
      body: content.caption || null,
      mediaName,
      mediaMime: content.mime || null,
      mediaSize: buffer.length,
      waMessageId: msg.key?.id || null,
    });
    if (stored.duplicate) return;
    await sendBotReply(chat, `Maaf, ukuran file ${formatBytes(buffer.length)} melebihi batas ${botConfig.maxFileSizeMb} MB.`);
    return;
  }

  const inboxAbs = inboxPath(`${randomUuid()}.inbox`);
  await fsp.writeFile(inboxAbs, buffer);
  const mediaRelPath = storageRelative(inboxAbs);

  const inMessage = await insertMessage({
    chatId: chat.id,
    senderType: 'user',
    type: content.messageType,
    body: content.caption || null,
    mediaName,
    mediaMime: content.mime || null,
    mediaPath: mediaRelPath,
    mediaSize: buffer.length,
    waMessageId: msg.key?.id || null,
  });
  if (inMessage.duplicate) {
    // Pesan media yang sama sudah pernah diproses (reconnect / sync history):
    // jangan membuat sesi/arsip ganda.
    await safeUnlink(inboxAbs);
    return;
  }

  sessions.set(remoteJid, {
    step: 'awaiting_company',
    chatId: chat.id,
    jid: remoteJid,
    inboxAbs,
    inboxRelPath: mediaRelPath,
    originalName: mediaName,
    sizeBytes: buffer.length,
    messageId: inMessage.id,
    senderName,
    senderNumber,
    companyId: null,
    companyName: null,
    companySlug: null,
    categoryId: null,
    folderId: null,
    folderPath: null,
    timer: null,
  });
  armSessionTimer(remoteJid, 'awaiting_company', botConfig.sessionTimeoutSeconds);

  const tree = await loadArchiveTree(null, context.access.allowedCompanyIds);
  await sendBotReply(chat, buildCompanyPrompt({ originalName: mediaName, sizeBytes: buffer.length, tree }));
}

async function finalizeSession(key, customName, { auto = false } = {}) {
  const session = cancelSession(key);
  if (!session) return;
  const chat = { id: session.chatId, jid: session.jid };

  // Validasi ulang akses saat penyimpanan (nomor bisa dicabut di tengah sesi).
  const access = await resolveWhatsappAccess(session.senderNumber);
  if (!hasWhatsappAccess(access) || !canWhatsappAccessCompany(access, session.companyId)) {
    await safeUnlink(session.inboxAbs);
    await updateMessageMedia(session.messageId, null);
    await sendBotReply(chat, buildWhatsappCompanyAccessDeniedMessage());
    return;
  }

  try {
    const file = await ingestFile({
      sourcePath: session.inboxAbs,
      originalName: session.originalName,
      customName: customName || null,
      companyId: session.companyId,
      categoryId: session.categoryId,
      folderId: session.folderId,
      source: 'whatsapp',
      senderName: session.senderName,
      senderNumber: session.senderNumber,
      actor: `${session.senderName} (WhatsApp)`,
    });
    await attachArchivedFile(session.messageId, { fileId: file.id, mediaPath: file.relativePath });
    emitEvent('whatsapp:message:updated', {
      chatId: session.chatId,
      messageId: session.messageId,
      fileId: file.id,
    });
    await sendBotReply(chat, buildArchiveSuccessMessage({ file, autoNamed: auto || !customName }));
  } catch (error) {
    await safeUnlink(session.inboxAbs);
    await updateMessageMedia(session.messageId, null);
    await sendBotReply(chat, `Gagal menyimpan file: ${error.message}\nSilakan kirim ulang file atau hubungi admin.`);
  }
}

async function handleIncomingText(socket, msg, context, text) {
  const { remoteJid, chat } = context;
  const normalized = String(text || '').trim();
  if (!normalized) return;
  const lower = normalized.toLowerCase();

  const stored = await insertMessage({
    chatId: chat.id,
    senderType: 'user',
    type: 'text',
    body: normalized,
    waMessageId: msg.key?.id || null,
  });
  // Pesan yang sama terkirim ulang (reconnect / history sync) → jangan balas dua kali.
  if (stored.duplicate) return;

  // Whitelist WhatsApp: nomor yang belum terdaftar hanya menerima pesan penolakan
  // sopan (tetap tercatat di MySQL agar Admin dapat memantau). Sesi tertunda dibatalkan.
  if (!hasWhatsappAccess(context.access)) {
    const pending = cancelSession(remoteJid);
    if (pending?.inboxAbs) {
      await safeUnlink(pending.inboxAbs);
      await updateMessageMedia(pending.messageId, null);
    }
    await sendBotReply(chat, buildWhatsappAccessDeniedMessage());
    return;
  }

  const botConfig = await getBotConfig();
  const session = sessions.get(remoteJid);
  const commandMatch = /^\/([a-zA-Z0-9_]+)(?:\s|$)/.exec(normalized);
  const commandToken = commandMatch ? commandMatch[1].toLowerCase() : null;

  if (session) {
    if (lower === '/cancel' || lower === '/batal' || lower === 'batal') {
      const cancelled = cancelSession(remoteJid);
      if (!cancelled) return;
      if (cancelled.step === 'search_results') {
        await sendBotReply(chat, buildSearchClosedMessage());
        return;
      }
      await safeUnlink(cancelled.inboxAbs);
      await updateMessageMedia(cancelled.messageId, null);
      await sendBotReply(chat, `Dibatalkan. File ${cancelled.originalName} tidak disimpan.`);
      return;
    }

    // Perintah baru di tengah sesi (mis. `/cari` saat alur arsip sedang berjalan):
    // prioritaskan perintah dan tutup sesi lama dengan bersih.
    if (commandToken && KNOWN_COMMANDS.has(commandToken)) {
      const cancelled = cancelSession(remoteJid);
      if (cancelled?.inboxAbs) {
        await safeUnlink(cancelled.inboxAbs);
        await updateMessageMedia(cancelled.messageId, null);
        await sendBotReply(chat, `Sesi arsip file ${cancelled.originalName} dibatalkan karena ada perintah baru.`);
      }
      await handleCommand(chat, normalized, context);
      return;
    }

    if (session.step === 'search_results') {
      await handleSearchResultSelection(chat, session, normalized, context.access);
      return;
    }

    if (session.step === 'awaiting_company') {
      const tree = await loadArchiveTree(null, context.access.allowedCompanyIds);
      const selection = resolveCompanySelection(tree, normalized);
      if (selection.error) {
        await sendBotReply(chat, buildInvalidCompanyMessage(selection.error, tree));
        return;
      }
      // Lapis kedua: pastikan perusahaan terpilih memang dalam akses nomor ini.
      if (!canWhatsappAccessCompany(context.access, selection.companyId)) {
        await sendBotReply(chat, buildWhatsappCompanyAccessDeniedMessage());
        return;
      }
      session.companyId = selection.companyId;
      session.companyName = selection.companyName;
      session.companySlug = selection.companySlug;
      session.step = 'awaiting_folder';
      armSessionTimer(remoteJid, 'awaiting_folder', botConfig.sessionTimeoutSeconds);
      const scoped = scopedCompanyTree(tree, selection.companyId);
      await sendBotReply(chat, buildCategoryPrompt({ companyName: selection.companyName, tree: scoped }));
      return;
    }

    if (session.step === 'awaiting_folder') {
      const tree = await loadArchiveTree(session.companyId, context.access.allowedCompanyIds);
      const scoped = scopedCompanyTree(tree, session.companyId);
      const selection = resolveFolderSelection(scoped, normalized, { prefix: session.companyName || '' });
      if (selection.error) {
        await sendBotReply(
          chat,
          buildInvalidSelectionMessage(selection.error, scoped, { companyName: session.companyName || '' }),
        );
        return;
      }
      session.categoryId = selection.categoryId;
      session.folderId = selection.folderId;
      session.folderPath = selection.path;
      session.step = 'awaiting_name';
      armSessionTimer(remoteJid, 'awaiting_name', botConfig.sessionTimeoutSeconds);
      await sendBotReply(
        chat,
        buildAskNameMessage({
          folderPath: selection.path,
          originalName: session.originalName,
          timeoutSeconds: botConfig.sessionTimeoutSeconds,
        }),
      );
      return;
    }

    if (session.step === 'awaiting_name') {
      const skipWords = new Set(['skip', '-', 'skip nama', 'pakai nama asli', 'nama asli', 'default']);
      await finalizeSession(remoteJid, skipWords.has(lower) ? null : normalized, { auto: false });
      return;
    }
    return;
  }

  if (normalized.startsWith('/')) {
    await handleCommand(chat, normalized, context);
    return;
  }

  await sendBotReply(chat, `${botConfig.welcomeMessage}\n\nKetik /help untuk daftar perintah.`);
}

async function handleCommand(chat, rawText, context) {
  const match = /^\/([a-zA-Z0-9_]+)(?:\s+([\s\S]*))?$/.exec(rawText.trim());
  if (!match) {
    await sendBotReply(chat, buildHelpMessage());
    return;
  }
  const command = match[1].toLowerCase();
  const args = (match[2] || '').trim();
  const actor = `${context.senderName} (WhatsApp)`;
  const allowedCompanyIds = context.access?.allowedCompanyIds ?? null;

  if (['help', 'start', 'menu'].includes(command)) {
    const help = buildHelpMessage();
    // Nomor non-admin diberi catatan agar tidak mencoba perintah admin-only.
    await sendBotReply(
      chat,
      context.access?.isAdmin
        ? help
        : `${help}\n\nCatatan: /newcompany hanya dapat dijalankan oleh Admin WArsip.`,
    );
    return;
  }
  if (command === 'folders') {
    const tree = await loadArchiveTree(null, allowedCompanyIds);
    await sendBotReply(chat, buildFolderTreeMessage(tree));
    return;
  }
  if (SEARCH_COMMANDS.has(command)) {
    await handleSearchCommand(chat, args, context.access);
    return;
  }
  if (command === 'companies') {
    const tree = await loadArchiveTree(null, allowedCompanyIds);
    await sendBotReply(chat, buildCompaniesMessage(tree));
    return;
  }
  if (command === 'newcompany') {
    // Hanya nomor Admin (pemilik akun role admin) yang boleh membuat perusahaan baru.
    if (!context.access?.isAdmin) {
      await sendBotReply(chat, buildWhatsappAdminOnlyMessage('newcompany'));
      return;
    }
    if (!args) {
      await sendBotReply(
        chat,
        'Format: /newcompany <Nama Perusahaan>\nContoh: /newcompany PT. Ayalna Inovasi Development',
      );
      return;
    }
    try {
      const company = await createCompany({ name: args, actor });
      await sendBotReply(
        chat,
        `Perusahaan "${company.name}" berhasil dibuat.\nPath: ${company.path}\nFolder server: storage/${company.slug}`,
      );
    } catch (error) {
      await sendBotReply(chat, `Gagal membuat perusahaan: ${error.message}`);
    }
    return;
  }
  if (command === 'newcategory') {
    const parts = args.split('/').map((part) => part.trim()).filter(Boolean);
    if (!parts.length) {
      await sendBotReply(
        chat,
        'Format: /newcategory <Perusahaan>/<NamaKategori>\nContoh: /newcategory PT. Ayalna Inovasi Group/Keuangan',
      );
      return;
    }
    try {
      let company = null;
      let categoryName = parts[0];
      if (parts.length >= 2) {
        // Dibatasi pada perusahaan yang boleh diakses nomor pengirim.
        company = await findCompanyStrict(parts[0], allowedCompanyIds);
        categoryName = parts.slice(1).join('/');
      } else {
        const tree = await loadArchiveTree(null, allowedCompanyIds);
        if (!tree.companies.length) {
          throw new Error('Belum ada perusahaan yang dapat Anda akses');
        }
        company = tree.companies[0];
      }
      if (!canWhatsappAccessCompany(context.access, company.id)) {
        await sendBotReply(chat, buildWhatsappCompanyAccessDeniedMessage());
        return;
      }
      const category = await createCategory({ companyId: company.id, name: categoryName, actor });
      await sendBotReply(chat, `Kategori "${category.name}" berhasil dibuat.\nPath: ${category.path}`);
    } catch (error) {
      await sendBotReply(chat, `Gagal membuat kategori: ${error.message}`);
    }
    return;
  }
  if (command === 'newfolder') {
    const parts = args.split('/').map((part) => part.trim()).filter(Boolean);
    if (parts.length < 2) {
      await sendBotReply(
        chat,
        'Format: /newfolder <Kategori>/<Subfolder>[/<Subfolder>…]\natau /newfolder <Perusahaan>/<Kategori>/<Subfolder>[/…]\nContoh: /newfolder Keuangan/2026/Q4/Desember\n        /newfolder PT. Ayalna Inovasi Group/Keuangan/2026/Pajak',
      );
      return;
    }
    try {
      // Bentuk lengkap diawali nama perusahaan; bentuk singkat langsung nama kategori.
      // Seluruh rantai induk yang belum ada dibuat otomatis (tanpa batas kedalaman).
      // Pohon di sini sudah difilter sehingga perusahaan di luar akses nomor tidak dikenali.
      const tree = await loadArchiveTree(null, allowedCompanyIds);
      const firstPart = parts[0].toLowerCase();
      const companyMatch = tree.companies.find((company) =>
        [company.name, company.slug, company.shortName]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase() === firstPart),
      );
      let companyName = null;
      let categoryName = parts[0];
      let segments = parts.slice(1);
      if (companyMatch) {
        companyName = parts[0];
        categoryName = parts[1] || '';
        segments = parts.slice(2);
      }
      if (!categoryName || !segments.length) {
        await sendBotReply(chat, 'Nama subfolder wajib diisi.\nContoh: /newfolder Keuangan/2026/Q4/Desember');
        return;
      }
      const folder = await createFolderByPath({
        companyName,
        categoryName,
        segments,
        actor,
        allowedCompanyIds,
      });
      await sendBotReply(chat, `Folder berhasil dibuat.\nPath: ${folder.path}`);
    } catch (error) {
      await sendBotReply(chat, `Gagal membuat folder: ${error.message}`);
    }
    return;
  }
  if (command === 'cancel' || command === 'batal') {
    await sendBotReply(chat, 'Tidak ada sesi aktif saat ini.');
    return;
  }
  await sendBotReply(chat, `Perintah "/${command}" tidak dikenali.\n\n${buildHelpMessage()}`);
}

async function handleSessionTimeout(key, step) {
  const session = sessions.get(key);
  if (!session || session.step !== step) return;

  if (step === 'search_results') {
    const cancelled = cancelSession(key);
    if (!cancelled) return;
    await sendBotReply({ id: cancelled.chatId, jid: cancelled.jid }, buildSearchExpiredMessage());
    return;
  }

  if (step === 'awaiting_name') {
    await finalizeSession(key, null, { auto: true });
    return;
  }

  const cancelled = cancelSession(key);
  if (!cancelled) return;
  await safeUnlink(cancelled.inboxAbs);
  await updateMessageMedia(cancelled.messageId, null);
  await sendBotReply(
    { id: cancelled.chatId, jid: cancelled.jid },
    `Sesi untuk file ${cancelled.originalName} berakhir karena tidak ada pilihan perusahaan/folder dalam batas waktu.\nSilakan kirim ulang file jika ingin mengarsipkan.`,
  );
}

/**
 * Resolusi nomor pengirim dari `msg.key` Baileys.
 *
 * WhatsApp modern sering mengalamatkan chat 1:1 memakai **LID** (`…@lid`) dan
 * tidak selalu menyertakan `remoteJidAlt` (nomor telepon). Urutan resolusi:
 *   1. JID berformat telepon pada `remoteJidAlt` / `participantAlt` / `remoteJid` / `participant`
 *   2. Pemetaan LID → PN milik Baileys (`signalRepository.lidMapping.getPNForLID`,
 *      sumbernya `auth_info/lid-mapping-*_reverse.json` — persisten, tanpa restart)
 *   3. (di `handleSingleMessage`) nomor yang sudah tersimpan pada room chat
 *
 * @returns {Promise<{ phone: string|null, source: 'jid'|'lid-mapping'|'lid-unmapped'|'unknown', lid: string|null }>}
 */
export async function resolveSenderPhone(socket, key) {
  const candidates = [key?.remoteJidAlt, key?.participantAlt, key?.remoteJid, key?.participant]
    .map((jid) => String(jid ?? '').trim())
    .filter(Boolean);

  for (const jid of candidates) {
    const phone = phoneFromJid(jid);
    if (phone) return { phone, source: 'jid', lid: null };
  }

  const lid = candidates.map((jid) => lidFromJid(jid)).find(Boolean) || null;
  if (lid) {
    try {
      const pnJid = await socket?.signalRepository?.lidMapping?.getPNForLID?.(lid);
      const phone = phoneFromJid(pnJid);
      if (phone) return { phone, source: 'lid-mapping', lid };
    } catch (error) {
      console.warn(`[WA-ACCESS-CHECK] gagal memetakan LID ${lid} → PN: ${error?.message}`);
    }
  }

  return { phone: null, source: lid ? 'lid-unmapped' : 'unknown', lid };
}

async function handleSingleMessage(socket, msg) {
  if (!msg?.message || msg.key?.fromMe) return;
  const remoteJid = msg.key?.remoteJid || '';
  if (!remoteJid || remoteJid === 'status@broadcast' || remoteJid.endsWith('@g.us') || remoteJid.endsWith('@newsletter')) {
    return;
  }
  const content = extractContent(msg);
  if (content.kind === 'empty') return;

  const sender = await resolveSenderPhone(socket, msg.key);
  const senderName = (msg.pushName || '').trim() || (sender.phone ? `+${sender.phone}` : 'Kontak WhatsApp');
  const chat = await upsertChat({ jid: remoteJid, name: senderName, phone: sender.phone, isGroup: false });
  // Cadangan terakhir: nomor yang sudah pernah tersimpan pada room percakapan
  // (mis. hasil resolusi sebelumnya) → akses tetap benar walau LID belum terpetakan.
  const chatPhone = chat.phone_number || chat.phone || null;
  const senderPhone = sender.phone || chatPhone;
  const phoneSource = sender.phone ? sender.source : chatPhone ? 'chat-room' : sender.source;

  // Whitelist WhatsApp: tentukan perusahaan yang boleh diakses nomor pengirim.
  // `allowedCompanyIds === null` berarti nomor Admin (semua perusahaan).
  const access = await resolveWhatsappAccess(senderPhone, { remoteJid, lid: sender.lid, phoneSource });
  const context = { remoteJid, chat, senderName, senderNumber: senderPhone, access };

  if (content.kind === 'text') {
    await handleIncomingText(socket, msg, context, content.text);
    return;
  }
  if (content.kind === 'media') {
    await handleIncomingMedia(socket, msg, context, content);
    return;
  }

  const stored = await insertMessage({
    chatId: chat.id,
    senderType: 'user',
    type: content.type || 'unsupported',
    waMessageId: msg.key?.id || null,
  });
  if (stored.duplicate) return;
  if (!hasWhatsappAccess(access)) {
    await sendBotReply(chat, buildWhatsappAccessDeniedMessage());
    return;
  }
  await sendBotReply(
    chat,
    'Jenis pesan ini belum didukung. Kirim dokumen, gambar, video, atau audio untuk diarsipkan.\nKetik /help untuk panduan.',
  );
}

/**
 * Entry point dari waManager saat Baileys memancarkan event `messages.upsert`.
 *
 * `notify` = pesan baru masuk (real-time).
 * `append`  = pesan lama yang dikirim ulang/tertinggal (mis. setelah server
 *             restart atau koneksi putus). Sebelumnya event ini diabaikan
 *             sehingga pesan tersebut hilang dari riwayat & arsip; sekarang
 *             diproses dengan deduplikasi `wa_message_id` (aman, idempoten).
 */
export async function handleIncomingMessages(socket, event) {
  if (!socket || !event?.messages?.length) return;
  const eventType = String(event.type || '').toLowerCase();
  if (eventType !== 'notify' && eventType !== 'append') return;
  activeSocket = socket;
  for (const msg of event.messages) {
    try {
      await handleSingleMessage(socket, msg);
    } catch (error) {
      console.error('[whatsapp] gagal memproses pesan:', error.message);
    }
  }
}
