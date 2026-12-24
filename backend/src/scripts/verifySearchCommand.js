/**
 * Verifikasi fitur pencarian arsip via WhatsApp Bot (`/cari`, `/search`, `/find`)
 * — berjalan TANPA scan QR (socket WhatsApp dipalsukan / fake socket).
 *
 * Yang diuji:
 *  1. Parser perintah: `/cari laporan`, `/cari laporan pdf`, `/cari laporan | pdf`,
 *     `/cari invoice type:pdf`, `/cari desain ext:png`, `/cari pdf`, `/cari gambar`,
 *     `/cari laporan pdf company:ayalna`, `/cari` (tanpa argumen), `/cari zzzzz`.
 *  2. Balasan bot terformat (header, nomor, Lokasi, Info) + batas 10 hasil.
 *  3. Balas nomor hasil → file fisik dikirim ulang (document/image) + tercatat di MySQL.
 *  4. Pesan user & balasan bot (termasuk pesan file) tersimpan di `whatsapp_messages`
 *     dan room muncul di `whatsapp_chats` (persisten setelah refresh `/whatsapp`).
 *  5. Perintah baru di tengah sesi (mis. `/folders` saat hasil pencarian aktif)
 *     menutup sesi lama dengan bersih.
 *
 * Jalankan: npm run verify:search   (di folder backend/)
 * Catatan: skrip ini MENAMBAH satu room uji "Uji Pencarian /cari (Otomatis)" dan
 * tidak menghapus apa pun — riwayat chat memang tidak boleh dihapus.
 */
import fsp from 'node:fs/promises';
import { closePool, queryOne } from '../db/pool.js';
import { parseSearchQuery } from '../services/fileSearchService.js';
import { resolveStoredPath } from '../utils/paths.js';
import { handleIncomingMessages } from '../services/whatsapp/botHandler.js';
import { listChats, listMessages } from '../services/whatsapp/waStore.js';

const TEST_JID = '628000000002@s.whatsapp.net';
const TEST_PHONE = '628000000002';
const TEST_NAME = 'Uji Pencarian /cari (Otomatis)';

const sent = [];
let counter = 0;
const fakeSocket = {
  async sendMessage(jid, payload) {
    sent.push({ jid, payload });
    return { key: { id: `BOT-SEARCH-${Date.now()}-${(counter += 1)}` } };
  },
};

function assert(condition, label) {
  if (condition) {
    console.log(`  PASS  ${label}`);
    return true;
  }
  console.log(`  FAIL  ${label}`);
  process.exitCode = 1;
  return false;
}

function inboundMessage(id, text) {
  return {
    key: { id, remoteJid: TEST_JID, remoteJidAlt: TEST_JID, fromMe: false },
    pushName: TEST_NAME,
    message: { conversation: text },
  };
}

const stamp = Date.now();
let userMessages = 0;

/** Kirim satu pesan teks dari user uji lalu kembalikan balasan bot (payload WhatsApp). */
async function send(text) {
  const before = sent.length;
  userMessages += 1;
  const id = `SEARCH-${stamp}-${userMessages}`;
  await handleIncomingMessages(fakeSocket, { type: 'notify', messages: [inboundMessage(id, text)] });
  return sent.slice(before).map((item) => item.payload);
}

function textOf(payload) {
  return String(payload?.text || payload?.caption || '');
}

function numberedFileLines(body) {
  return body.split('\n').filter((line) => /^\d+\.\s/.test(line));
}

async function main() {
  // Baseline room uji (skrip aman dijalankan berulang — hitungan diuji sebagai selisih).
  const existingChat = (await listChats()).find((item) => item.jid === TEST_JID);
  const baselineRow = existingChat
    ? await queryOne(
        `SELECT SUM(sender_type = 'user') AS user_rows, SUM(sender_type = 'bot') AS bot_rows, COUNT(*) AS total
           FROM whatsapp_messages WHERE chat_id = ?`,
        [existingChat.id],
      )
    : null;
  const baseline = {
    user: Number(baselineRow?.user_rows || 0),
    bot: Number(baselineRow?.bot_rows || 0),
    total: Number(baselineRow?.total || 0),
  };

  console.log('\n  == 1. Parser perintah /cari ==');
  const parseCases = [
    ['laporan', { name: 'laporan', type: null, company: null, empty: false }],
    ['laporan pdf', { name: 'laporan', type: 'pdf', company: null, empty: false }],
    ['laporan | pdf', { name: 'laporan', type: 'pdf', company: null, empty: false }],
    ['invoice type:pdf', { name: 'invoice', type: 'pdf', company: null, empty: false }],
    ['desain ext:png', { name: 'desain', type: 'png', company: null, empty: false }],
    ['pdf', { name: null, type: 'pdf', company: null, empty: false }],
    ['gambar', { name: null, type: 'gambar', company: null, empty: false }],
    ['laporan pdf company:ayalna', { name: 'laporan', type: 'pdf', company: 'ayalna', empty: false }],
    ['laporan 2026', { name: 'laporan 2026', type: null, company: null, empty: false }],
    ['', { name: null, type: null, company: null, empty: true }],
  ];
  for (const [raw, expected] of parseCases) {
    const parsed = parseSearchQuery(raw);
    assert(
      parsed.name === expected.name &&
        (parsed.type?.key || null) === expected.type &&
        parsed.company === expected.company &&
        parsed.empty === expected.empty,
      `parse "${raw || '(kosong)'}" → name=${parsed.name} type=${parsed.type?.key || '-'} company=${parsed.company || '-'}`,
    );
  }
  assert(parseSearchQuery('gambar').type.extensions.includes('png'), 'alias "gambar" memetakan ekstensi gambar nyata');
  assert(parseSearchQuery('dokumen').type.extensions.includes('docx'), 'alias "dokumen" memetakan ekstensi dokumen');
  assert(parseSearchQuery('video').type.kinds.includes('video'), 'alias "video" memetakan kind video');
  assert(parseSearchQuery('kontrak | docx').type.key === 'docx', 'pemisah "|" dikenali untuk jenis file');

  console.log('\n  == 2. Perintah /cari lewat bot (fake socket) ==');
  const usage = await send('/cari');
  assert(/Pencarian file arsip/i.test(textOf(usage[0])), '/cari tanpa argumen → panduan penggunaan');
  assert(/company:/.test(textOf(usage[0])) && /type:/.test(textOf(usage[0])), 'panduan memuat parameter company: & type:');

  const byName = textOf((await send('/cari laporan'))[0]);
  assert(/Hasil pencarian: "laporan"/.test(byName), '/cari laporan → header sesuai');
  assert(numberedFileLines(byName).length > 0, `/cari laporan → daftar bernomor (${numberedFileLines(byName).length} baris)`);
  assert(/Lokasi: \//.test(byName) && /Info: /.test(byName), 'setiap hasil memuat Lokasi lengkap + Info jenis/ukuran/tanggal');

  const byNameType = textOf((await send('/cari laporan pdf'))[0]);
  assert(/Hasil pencarian: "laporan" \(PDF\)/.test(byNameType), '/cari laporan pdf → header "laporan" (PDF)');
  assert(
    numberedFileLines(byNameType).every((line) => /\.pdf$/i.test(line.trim())),
    '/cari laporan pdf → seluruh hasil berakhiran .pdf',
  );
  assert(/menampilkan 10 terbaru/.test(byNameType), `hasil > 10 dibatasi 10 + info total (${byNameType.split('\n')[1]})`);

  const piped = textOf((await send('/cari laporan | pdf'))[0]);
  assert(/Hasil pencarian: "laporan" \(PDF\)/.test(piped), '/cari laporan | pdf → sama seperti "laporan pdf"');
  assert(
    numberedFileLines(piped).length === numberedFileLines(byNameType).length,
    '/cari laporan | pdf → jumlah hasil sama dengan "laporan pdf"',
  );

  const byType = textOf((await send('/cari pdf'))[0]);
  assert(/Hasil pencarian: jenis PDF/.test(byType), '/cari pdf → pencarian jenis file saja');
  assert(numberedFileLines(byType).every((line) => /\.pdf$/i.test(line.trim())), '/cari pdf → seluruh hasil PDF');

  const images = textOf((await send('/cari gambar'))[0]);
  assert(/Hasil pencarian: jenis Gambar/.test(images), '/cari gambar → pencarian jenis Gambar');
  assert(
    numberedFileLines(images).every((line) => /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(line.trim())),
    '/cari gambar → seluruh hasil berekstensi gambar',
  );

  const typed = textOf((await send('/cari invoice type:pdf'))[0]);
  assert(
    /Hasil pencarian: "invoice" \(PDF\)/.test(typed) || /Tidak ada file yang cocok/.test(typed),
    '/cari invoice type:pdf → diparse sebagai nama+PDF',
  );

  const extTyped = textOf((await send('/cari desain ext:png'))[0]);
  assert(/\(PNG\)/.test(extTyped) || /Tidak ada file yang cocok/.test(extTyped), '/cari desain ext:png → diparse sebagai nama+PNG');

  const scoped = textOf((await send('/cari laporan pdf company:ayalna'))[0]);
  assert(/perusahaan: ayalna/.test(scoped), '/cari laporan pdf company:ayalna → filter perusahaan diterapkan');

  const noCompany = textOf((await send('/cari laporan company:zzzzz'))[0]);
  assert(/Perusahaan "zzzzz" tidak ditemukan/.test(noCompany), 'company: tidak dikenal → pesan jelas (tidak crash)');

  const notFound = textOf((await send('/cari zzzzz'))[0]);
  assert(/Tidak ada file yang cocok/.test(notFound), '/cari zzzzz → pesan tidak ditemukan yang ramah');
  assert(/\/folders/.test(notFound), '/cari zzzzz → menyarankan /folders');

  const aliasSearch = textOf((await send('/search pdf'))[0]);
  const aliasFind = textOf((await send('/find laporan'))[0]);
  assert(/Hasil pencarian: jenis PDF/.test(aliasSearch), 'alias /search berfungsi');
  assert(/Hasil pencarian: "laporan"/.test(aliasFind), 'alias /find berfungsi');


  console.log('\n  == 3. Kirim ulang file dengan membalas nomor ==');
  await send('/cari gambar');
  const imageReply = await send('1');
  const imagePayload = imageReply[0] || {};
  assert(Buffer.isBuffer(imagePayload.image), 'balas "1" pada hasil gambar → file gambar dikirim ulang (image buffer)');
  assert(/^image\//.test(imagePayload.mimetype || ''), `mime gambar sesuai (${imagePayload.mimetype})`);
  assert(/File arsip:/.test(textOf(imagePayload)), 'caption kirim ulang memuat nama file & lokasi');

  await send('/cari laporan pdf');
  const docReply = await send('1');
  const docPayload = docReply[0] || {};
  assert(Buffer.isBuffer(docPayload.document), 'balas "1" pada hasil PDF → file dikirim sebagai document');
  assert(/\.pdf$/i.test(docPayload.fileName || ''), `nama file dokumen dipertahankan (${docPayload.fileName})`);
  assert((docPayload.document?.length || 0) > 0, `isi file dikirim (${docPayload.document?.length} byte)`);

  const invalidIndex = textOf((await send('99'))[0]);
  assert(/tidak ada dalam daftar/.test(invalidIndex), 'nomor di luar daftar → balasan sopan (tidak crash)');

  const closed = textOf((await send('/batal'))[0]);
  assert(/Pencarian ditutup/.test(closed), '/batal → sesi pencarian ditutup');

  console.log('\n  == 3b. File hanya metadata (file fisik tidak ada di disk) ==');
  const docxRow = await queryOne(
    "SELECT display_name, relative_path FROM files WHERE LOWER(extension) = 'docx' ORDER BY id ASC LIMIT 1",
  );
  if (docxRow) {
    const baseName = docxRow.display_name.replace(/\.docx$/i, '');
    const docxReply = textOf((await send(`/cari ${baseName} docx`))[0]);
    const firstNumbered = /^1\.\s+(.+)$/m.exec(docxReply);
    const pickedName = firstNumbered ? firstNumbered[1].trim() : null;
    const picked = pickedName
      ? await queryOne('SELECT display_name, relative_path FROM files WHERE display_name = ? LIMIT 1', [pickedName])
      : null;
    if (picked) {
      let originalPath = null;
      let hiddenPath = null;
      try {
        originalPath = resolveStoredPath(picked.relative_path);
        hiddenPath = `${originalPath}.verify-hidden`;
        await fsp.rename(originalPath, hiddenPath);
        const missingReply = textOf((await send('1'))[0]);
        assert(/metadata arsip/.test(missingReply), `file fisik hilang → balasan sopan ("${picked.display_name}")`);
      } finally {
        if (hiddenPath) await fsp.rename(hiddenPath, originalPath).catch(() => {});
      }
      const restored = await fsp.stat(originalPath).then(() => true).catch(() => false);
      assert(restored, 'file uji dipulihkan ke lokasi semula');
    }
  }

  console.log('\n  == 4. Bentrok dengan perintah lain & /help ==');
  await send('/cari pdf');
  const foldersDuringSearch = textOf((await send('/folders'))[0]);
  assert(/Struktur arsip/.test(foldersDuringSearch), '/folders saat hasil pencarian aktif → perintah diprioritaskan');
  const help = textOf((await send('/help'))[0]);
  assert(/\/cari <kata kunci>/.test(help), '/help memuat informasi perintah /cari');
  assert(/\/batal untuk menutup/.test(help), '/help menjelaskan cara menutup hasil pencarian');

  console.log('\n  == 5. Persistensi MySQL (whatsapp_chats & whatsapp_messages) ==');
  const chats = await listChats();
  const chat = chats.find((item) => item.jid === TEST_JID);
  assert(Boolean(chat), `room uji tersimpan di whatsapp_chats (jid ${TEST_JID})`);
  if (!chat) return;
  assert(chat.phone === TEST_PHONE, 'nomor telepon kontak tersimpan');
  assert(typeof chat.lastMessage === 'string' && chat.lastMessage.length > 0, 'last_message room terisi');

  const { messages } = await listMessages(chat.id, { limit: 500 });
  const botMessages = messages.filter((message) => message.senderType === 'bot');
  const botMedia = botMessages.filter((message) => message.mediaName);
  const firstLaporan = messages.find((message) => message.senderType === 'user' && message.body === '/cari laporan');
  const searchReplies = botMessages.filter((message) => /Hasil pencarian:/.test(message.body || ''));
  assert(Boolean(firstLaporan), 'pesan user /cari laporan tersimpan di whatsapp_messages');
  assert(searchReplies.length >= 5, `balasan hasil pencarian tersimpan (${searchReplies.length} balasan)`);
  assert(botMedia.length >= 2, `pesan file bot (kirim ulang) tersimpan (${botMedia.length} baris media)`);
  assert(
    botMedia.some((message) => message.type === 'document' && /\.pdf$/i.test(message.mediaName || '') && message.fileId),
    'pesan file dokumen menyimpan mediaName, mime, mediaPath, dan archived_file_id',
  );
  assert(
    botMedia.some((message) => message.type === 'image' && /^image\//.test(message.mediaMime || '')),
    'pesan file gambar menyimpan mime image/*',
  );

  const row = await queryOne(
    `SELECT COUNT(*) AS total, SUM(sender_type = 'user') AS user_rows, SUM(sender_type = 'bot') AS bot_rows
       FROM whatsapp_messages WHERE chat_id = ?`,
    [chat.id],
  );
  assert(
    Number(row?.user_rows) - baseline.user === userMessages,
    `pesan user baru di MySQL = ${userMessages} (${Number(row?.user_rows) - baseline.user})`,
  );
  assert(
    Number(row?.bot_rows) - baseline.bot === sent.length,
    `balasan bot baru di MySQL = ${sent.length} (${Number(row?.bot_rows) - baseline.bot})`,
  );

  // Muat ulang penuh (simulasi refresh halaman / restart server).
  const { messages: reloaded } = await listMessages(chat.id, { limit: 500 });
  assert(
    reloaded.length === messages.length && reloaded.every((message) => Number.isInteger(message.id) && message.id > 0),
    `riwayat pencarian dapat dimuat ulang 100% dari MySQL (${reloaded.length} pesan)`,
  );

  console.log(
    `\n  Selesai: ${userMessages} perintah user, ${sent.length} balasan bot, total room uji ${baseline.total + userMessages + sent.length} pesan.\n`,
  );
}

main()
  .catch((error) => {
    console.error('\n  Verifikasi gagal:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });

