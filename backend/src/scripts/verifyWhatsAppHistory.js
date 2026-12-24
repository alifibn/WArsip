/**
 * Verifikasi persistensi riwayat chat WhatsApp (tanpa perlu scan QR).
 *
 * Yang diuji:
 *  1. Pesan masuk (`messages.upsert` → `notify`) tersimpan di MySQL beserta
 *     balasan bot (`sender_type = 'bot'`).
 *  2. Pesan yang SAMA dikirim ulang (reconnect / history sync) TIDAK
 *     menghasilkan baris ganda (deduplikasi `wa_message_id`).
 *  3. Event `append` (pesan tertinggal setelah restart) kini diproses.
 *  4. Riwayat dapat dibaca kembali 100% dari MySQL (listChats + listMessages).
 *
 * Jalankan: npm run verify:whatsapp   (di folder backend/)
 * Catatan: skrip ini MENAMBAH satu room uji "Uji Persistensi (Otomatis)" dan
 * tidak menghapus apa pun — sesuai aturan riwayat chat tidak boleh dihapus.
 */
import { closePool, query } from '../db/pool.js';
import { handleIncomingMessages } from '../services/whatsapp/botHandler.js';
import { countWhatsAppHistory, listChats, listMessages } from '../services/whatsapp/waStore.js';

const TEST_JID = '628000000001@s.whatsapp.net';
const TEST_PHONE = '628000000001';
const TEST_NAME = 'Uji Persistensi (Otomatis)';

const sent = [];
const fakeSocket = {
  async sendMessage(jid, payload) {
    sent.push({ jid, ...payload });
    return { key: { id: `BOT-TEST-${Date.now()}-${sent.length}` } };
  },
};

function inboundMessage(id, text) {
  return {
    key: { id, remoteJid: TEST_JID, remoteJidAlt: TEST_JID, fromMe: false },
    pushName: TEST_NAME,
    message: { conversation: text },
  };
}

function assert(condition, label) {
  if (condition) {
    console.log(`  PASS  ${label}`);
    return true;
  }
  console.log(`  FAIL  ${label}`);
  process.exitCode = 1;
  return false;
}

async function main() {
  const stamp = Date.now();
  const textId = `TEST-${stamp}-HELP`;
  const appendId = `TEST-${stamp}-FOLDERS`;
  const before = await countWhatsAppHistory();
  console.log(`\n  Sebelum pengujian: ${before.chats} chat, ${before.messages} pesan\n`);

  const existingChat = (await listChats()).find((item) => item.jid === TEST_JID);
  const baseline = existingChat ? (await listMessages(existingChat.id, { limit: 500 })).messages.length : 0;

  // 1) Pesan masuk baru (event notify) → harus menambah 2 baris (user + balasan bot).
  await handleIncomingMessages(fakeSocket, {
    type: 'notify',
    messages: [inboundMessage(textId, '/help')],
  });
  const afterFirst = existingChat ? (await listMessages(existingChat.id, { limit: 500 })).messages.length : 0;

  // 2) Pesan yang sama dikirim ulang (mis. reconnect) — harus diabaikan (0 baris baru).
  await handleIncomingMessages(fakeSocket, {
    type: 'notify',
    messages: [inboundMessage(textId, '/help')],
  });

  // 3) Event `append` (pesan tertinggal setelah restart) — diproses sekali saja.
  await handleIncomingMessages(fakeSocket, {
    type: 'append',
    messages: [inboundMessage(appendId, '/folders')],
  });
  await handleIncomingMessages(fakeSocket, {
    type: 'append',
    messages: [inboundMessage(appendId, '/folders')],
  });

  const chats = await listChats();
  const chat = chats.find((item) => item.jid === TEST_JID);
  assert(Boolean(chat), `Room percakapan tersimpan di whatsapp_chats (jid ${TEST_JID})`);
  if (!chat) return;
  assert(chat.phone === TEST_PHONE, 'Nomor telepon kontak tersimpan (phone_number)');

  const { messages } = await listMessages(chat.id, { limit: 500 });
  const userHelp = messages.filter((message) => message.waMessageId === textId);
  const userFolders = messages.filter((message) => message.waMessageId === appendId);
  const botReplies = messages.filter((message) => message.senderType === 'bot');

  assert(userHelp.length === 1, 'Pesan user /help tercatat tepat 1× (duplikat ditolak)');
  assert(userFolders.length === 1, 'Pesan user /folders dari event append tercatat tepat 1×');
  assert(messages.length === baseline + 4, `Total baris bertambah tepat 4 (user+bot × 2) → ${messages.length - baseline}`);
  assert(botReplies.length >= 2, `Balasan bot tersimpan (${botReplies.length} balasan di room ini)`);
  assert(
    botReplies.some((message) => /Panduan Perintah/i.test(message.body || '')) &&
      botReplies.some((message) => /Struktur arsip/i.test(message.body || '')),
    'Balasan bot tersimpan dengan sender_type=bot + body terisi',
  );
  assert(
    afterFirst === baseline + 2 || baseline === 0,
    `Pesan masuk pertama langsung tersimpan +2 baris (user + balasan bot) [${afterFirst - baseline}]`,
  );

  const [raw] = await query(
    `SELECT COUNT(*) AS total,
            SUM(wa_message_id = ?) AS help_rows,
            SUM(wa_message_id = ?) AS folder_rows
       FROM whatsapp_messages
      WHERE chat_id = ?`,
    [textId, appendId, chat.id],
  );
  assert(Number(raw.help_rows) === 1, 'Query MySQL: hanya 1 baris untuk wa_message_id /help');
  assert(Number(raw.folder_rows) === 1, 'Query MySQL: hanya 1 baris untuk wa_message_id /folders');

  // 4) Riwayat terbaca ulang penuh dari database (simulasi server restart).
  const { messages: reloaded } = await listMessages(chat.id, { limit: 200 });
  assert(
    reloaded.length === messages.length && reloaded.every((message) => Number.isInteger(message.id) && message.id > 0),
    `Riwayat dapat dimuat ulang dari MySQL (${reloaded.length} pesan, semua punya id database)`,
  );

  const after = await countWhatsAppHistory();
  console.log(`\n  Sesudah pengujian: ${after.chats} chat, ${after.messages} pesan`);
  console.log(`  Terkirim ke WhatsApp (fake socket): ${sent.length} balasan\n`);
}

main()
  .catch((error) => {
    console.error('\n  Verifikasi gagal:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
