import fsp from 'node:fs/promises';
import pino from 'pino';
import { downloadMediaMessage, getContentType } from '@whiskeysockets/baileys';
import { execute } from '../../db/pool.js';
import { emitEvent } from '../../realtime/socket.js';
import { inboxPath, randomUuid, safeUnlink, sanitizeFileName, storageRelative } from '../../utils/paths.js';
import { ingestFile } from '../fileService.js';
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
  formatBytes,
  resolveCompanySelection,
  resolveFolderSelection,
} from './botText.js';
import { insertMessage, upsertChat } from './waStore.js';

const silentLogger = pino({ level: 'silent' });

/** Sesi interaktif per chat: perusahaan → folder → nama file. */
const sessions = new Map();
let activeSocket = null;

const EMPTY_TREE = { companies: [], totals: { companies: 0, categories: 0, folders: 0, files: 0, sizeBytes: 0 } };

async function loadArchiveTree(companyId = null) {
  try {
    return await getArchiveTree({ includeFiles: false, companyId });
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

async function findCompanyStrict(nameOrSlug) {
  const tree = await loadArchiveTree();
  const needle = String(nameOrSlug || '').trim().toLowerCase();
  const company =
    (tree.companies || []).find((item) => item.name.toLowerCase() === needle) ||
    (tree.companies || []).find((item) => String(item.slug || '').toLowerCase() === needle) ||
    (tree.companies || []).find((item) => String(item.shortName || '').toLowerCase() === needle) ||
    null;
  if (!company) throw new Error(`Perusahaan "${nameOrSlug}" tidak ditemukan`);
  return company;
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
  try {
    await insertMessage({
      chatId: chat.id,
      direction: 'out',
      type: 'text',
      body: text,
      waMessageId: sent?.key?.id || null,
    });
  } catch {
    /* pencatatan pesan keluar tidak boleh menggagalkan balasan */
  }
  return sent;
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
    await execute('UPDATE wa_messages SET media_path = ? WHERE id = ?', [mediaPath, messageId]);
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

  if (declaredSize > maxBytes) {
    await insertMessage({
      chatId: chat.id,
      direction: 'in',
      type: content.messageType,
      body: content.caption || null,
      mediaName,
      mediaMime: content.mime || null,
      mediaSize: declaredSize,
      waMessageId: msg.key?.id || null,
    });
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
    await insertMessage({
      chatId: chat.id,
      direction: 'in',
      type: content.messageType,
      body: content.caption || null,
      mediaName,
      mediaMime: content.mime || null,
      waMessageId: msg.key?.id || null,
    });
    await sendBotReply(chat, 'Maaf, file gagal diunduh dari WhatsApp. Silakan kirim ulang file tersebut.');
    return;
  }

  if (!buffer || buffer.length === 0) {
    await sendBotReply(chat, 'File kosong atau tidak terbaca. Silakan kirim ulang file tersebut.');
    return;
  }
  if (buffer.length > maxBytes) {
    await insertMessage({
      chatId: chat.id,
      direction: 'in',
      type: content.messageType,
      body: content.caption || null,
      mediaName,
      mediaMime: content.mime || null,
      mediaSize: buffer.length,
      waMessageId: msg.key?.id || null,
    });
    await sendBotReply(chat, `Maaf, ukuran file ${formatBytes(buffer.length)} melebihi batas ${botConfig.maxFileSizeMb} MB.`);
    return;
  }

  const inboxAbs = inboxPath(`${randomUuid()}.inbox`);
  await fsp.writeFile(inboxAbs, buffer);
  const mediaRelPath = storageRelative(inboxAbs);

  const inMessage = await insertMessage({
    chatId: chat.id,
    direction: 'in',
    type: content.messageType,
    body: content.caption || null,
    mediaName,
    mediaMime: content.mime || null,
    mediaPath: mediaRelPath,
    mediaSize: buffer.length,
    waMessageId: msg.key?.id || null,
  });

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

  const tree = await loadArchiveTree();
  await sendBotReply(chat, buildCompanyPrompt({ originalName: mediaName, sizeBytes: buffer.length, tree }));
}

async function finalizeSession(key, customName, { auto = false } = {}) {
  const session = cancelSession(key);
  if (!session) return;
  const chat = { id: session.chatId, jid: session.jid };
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
    await execute('UPDATE wa_messages SET file_id = ?, media_path = ? WHERE id = ?', [
      file.id,
      file.relativePath,
      session.messageId,
    ]);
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

  await insertMessage({
    chatId: chat.id,
    direction: 'in',
    type: 'text',
    body: normalized,
    waMessageId: msg.key?.id || null,
  });

  const botConfig = await getBotConfig();
  const session = sessions.get(remoteJid);

  if (session) {
    if (lower === '/cancel' || lower === 'batal') {
      const cancelled = cancelSession(remoteJid);
      if (cancelled) {
        await safeUnlink(cancelled.inboxAbs);
        await updateMessageMedia(cancelled.messageId, null);
        await sendBotReply(chat, `Dibatalkan. File ${cancelled.originalName} tidak disimpan.`);
      }
      return;
    }

    if (session.step === 'awaiting_company') {
      const tree = await loadArchiveTree();
      const selection = resolveCompanySelection(tree, normalized);
      if (selection.error) {
        await sendBotReply(chat, buildInvalidCompanyMessage(selection.error, tree));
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
      const tree = await loadArchiveTree(session.companyId);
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

  if (['help', 'start', 'menu'].includes(command)) {
    await sendBotReply(chat, buildHelpMessage());
    return;
  }
  if (command === 'folders') {
    const tree = await loadArchiveTree();
    await sendBotReply(chat, buildFolderTreeMessage(tree));
    return;
  }
  if (command === 'companies') {
    const tree = await loadArchiveTree();
    await sendBotReply(chat, buildCompaniesMessage(tree));
    return;
  }
  if (command === 'newcompany') {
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
        company = await findCompanyStrict(parts[0]);
        categoryName = parts.slice(1).join('/');
      } else {
        const tree = await loadArchiveTree();
        if (!tree.companies.length) throw new Error('Belum ada perusahaan. Buat dulu dengan /newcompany');
        company = tree.companies[0];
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
    if (parts.length < 3) {
      await sendBotReply(
        chat,
        'Format: /newfolder <Perusahaan>/<Kategori>/<Subfolder>\nContoh: /newfolder PT. Ayalna Inovasi Group/Keuangan/2026/Pajak',
      );
      return;
    }
    const [companyName, categoryName, ...segments] = parts;
    try {
      const folder = await createFolderByPath({ companyName, categoryName, segments, actor });
      await sendBotReply(chat, `Folder berhasil dibuat.\nPath: ${folder.path}`);
    } catch (error) {
      await sendBotReply(chat, `Gagal membuat folder: ${error.message}`);
    }
    return;
  }
  if (command === 'cancel') {
    await sendBotReply(chat, 'Tidak ada sesi aktif saat ini.');
    return;
  }
  await sendBotReply(chat, `Perintah "/${command}" tidak dikenali.\n\n${buildHelpMessage()}`);
}

async function handleSessionTimeout(key, step) {
  const session = sessions.get(key);
  if (!session || session.step !== step) return;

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

function extractPhone(key) {
  const candidates = [key?.remoteJidAlt, key?.remoteJid].filter(Boolean);
  const pn = candidates.find((jid) => String(jid).endsWith('@s.whatsapp.net'));
  if (!pn) return null;
  const local = String(pn).split('@')[0].replace(/:\d+$/, '').replace(/\D/g, '');
  return local || null;
}

async function handleSingleMessage(socket, msg) {
  if (!msg?.message || msg.key?.fromMe) return;
  const remoteJid = msg.key?.remoteJid || '';
  if (!remoteJid || remoteJid === 'status@broadcast' || remoteJid.endsWith('@g.us') || remoteJid.endsWith('@newsletter')) {
    return;
  }
  const content = extractContent(msg);
  if (content.kind === 'empty') return;

  const phone = extractPhone(msg.key);
  const senderName = (msg.pushName || '').trim() || (phone ? `+${phone}` : 'Kontak WhatsApp');
  const chat = await upsertChat({ jid: remoteJid, name: senderName, phone, isGroup: false });
  const context = { remoteJid, chat, senderName, senderNumber: phone };

  if (content.kind === 'text') {
    await handleIncomingText(socket, msg, context, content.text);
    return;
  }
  if (content.kind === 'media') {
    await handleIncomingMedia(socket, msg, context, content);
    return;
  }

  await insertMessage({
    chatId: chat.id,
    direction: 'in',
    type: content.type || 'unsupported',
    waMessageId: msg.key?.id || null,
  });
  await sendBotReply(
    chat,
    'Jenis pesan ini belum didukung. Kirim dokumen, gambar, video, atau audio untuk diarsipkan.\nKetik /help untuk panduan.',
  );
}

/** Entry point dari waManager saat Baileys memancarkan event `messages.upsert`. */
export async function handleIncomingMessages(socket, event) {
  if (!socket || !event?.messages?.length) return;
  if (event.type !== 'notify') return;
  activeSocket = socket;
  for (const msg of event.messages) {
    try {
      await handleSingleMessage(socket, msg);
    } catch (error) {
      console.error('[whatsapp] gagal memproses pesan:', error.message);
    }
  }
}
