/**
 * WArsip — Verifikasi akses bot WhatsApp untuk pengirim ber-JID **LID**.
 *
 * Regresi yang dijaga:
 *   Nomor yang sudah ditambahkan di "Pengaturan Akun → Nomor WhatsApp saya"
 *   (tabel `user_whatsapp_numbers`) TIDAK boleh ditolak bot hanya karena
 *   WhatsApp mengalamatkan chat 1:1 dengan JID LID (`…@lid`) tanpa menyertakan
 *   `remoteJidAlt` (nomor telepon).
 *
 * Jalankan: `npm run verify:wa-lid` (di folder backend/)
 *
 * Keamanan:
 *  - Bagian 1–3 read-only.
 *  - Bagian 4 (simulasi end-to-end) menulis ke `whatsapp_chats` /
 *    `whatsapp_messages` memakai JID LID **sintetis** lalu menghapusnya lagi
 *    (FK `ON DELETE CASCADE`). Tabel arsip, perusahaan, dan akun tidak disentuh.
 *  - Menolak berjalan bila `NODE_ENV=production` kecuali diberi `--force`.
 */
import bcrypt from 'bcryptjs';
import { closePool, execute, query, queryOne } from '../db/pool.js';
import { lidFromJid, normalizePhoneNumber, phoneFromJid } from '../utils/phone.js';
import { PRIMARY_WHATSAPP_NUMBER, resolveWhatsappAccess } from '../services/accessControlService.js';
import { buildWhatsappAccessDeniedMessage } from '../services/whatsapp/botText.js';
import { handleIncomingMessages, resolveSenderPhone } from '../services/whatsapp/botHandler.js';
import { upsertChat } from '../services/whatsapp/waStore.js';

const TARGET_NUMBER = '628123456789';
const args = new Set(process.argv.slice(2));
let failures = 0;

function check(label, condition, detail = '') {
  const ok = Boolean(condition);
  if (!ok) failures += 1;
  console.log(`  ${ok ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`);
  return ok;
}

/** Socket Baileys tiruan: hanya `sendMessage` + `signalRepository.lidMapping`. */
function makeFakeSocket({ lidMap = {} } = {}) {
  const sent = [];
  return {
    sent,
    signalRepository: {
      lidMapping: {
        async getPNForLID(lid) {
          const pn = lidMap[lid] || null;
          return pn ? `${pn}:0@s.whatsapp.net` : null;
        },
      },
    },
    async sendMessage(jid, content) {
      sent.push({ jid, ...content });
      return { key: { id: `VERIFY-${Date.now()}-${sent.length}` } };
    },
  };
}

/** Kirim satu pesan teks masuk ke handler bot, kembalikan balasan terakhir. */
async function sendIncomingText(socket, jid, id, text) {
  await handleIncomingMessages(socket, {
    type: 'notify',
    messages: [{ key: { remoteJid: jid, id, fromMe: false }, message: { conversation: text }, pushName: 'Verifikasi LID' }],
  });
  const replies = socket.sent.map((item) => String(item.text || ''));
  return { reply: replies[replies.length - 1] || '', replies };
}

/** Cari nomor sintetis yang belum dipakai user / chat / whitelist mana pun. */
async function pickFreePhone() {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const candidate = `628000000${Math.floor(Math.random() * 900) + 100}`;
    const taken = await queryOne(
      `SELECT 1 AS taken FROM users WHERE TRIM(whatsapp_number) = ?
       UNION ALL SELECT 1 FROM user_whatsapp_numbers WHERE TRIM(phone_number) = ?
       UNION ALL SELECT 1 FROM whatsapp_chats WHERE TRIM(phone_number) = ?
       UNION ALL SELECT 1 FROM company_whatsapp_whitelist WHERE TRIM(phone_number) = ?
       LIMIT 1`,
      [candidate, candidate, candidate, candidate],
    );
    if (!taken) return candidate;
  }
  throw new Error('Tidak dapat menemukan nomor sintetis yang bebas dipakai');
}

async function main() {
  const isProduction = String(process.env.NODE_ENV || '').toLowerCase() === 'production';
  if (isProduction && !args.has('--force')) {
    console.error('\n  ⚠  Script ini menulis baris sementara ke whatsapp_chats. Jalankan di lokal, atau tambahkan --force.\n');
    process.exit(1);
  }

  console.log('\n=== 1. Helper JID → nomor ===');
  const jidCases = [
    ['628123456789@s.whatsapp.net', '628123456789'],
    ['628123456789:12@s.whatsapp.net', '628123456789'],
    ['628123456789@c.us', '628123456789'],
    ['85960196907082@lid', null],
    ['120363000000000000@g.us', null],
    ['', null],
  ];
  for (const [jid, expected] of jidCases) {
    const actual = phoneFromJid(jid);
    check(`phoneFromJid("${jid || '(kosong)'}") → ${expected}`, actual === expected, `hasil: ${actual}`);
  }
  check('lidFromJid("85960196907082@lid") terdeteksi', lidFromJid('85960196907082@lid') === '85960196907082@lid');
  check('lidFromJid("628123456789@s.whatsapp.net") null', lidFromJid('628123456789@s.whatsapp.net') === null);
  for (const [input, expected] of [
    ['+62 812-3456-789', '628123456789'],
    ['08123456789', '628123456789'],
    ['8123456789', '628123456789'],
    ['628123456789@s.whatsapp.net', '628123456789'],
    ['628123456789:12@s.whatsapp.net', '628123456789'],
  ]) {
    const actual = normalizePhoneNumber(input);
    check(`normalizePhoneNumber("${input}") → ${expected}`, actual === expected, `hasil: ${actual}`);
  }

  console.log('\n=== 2. Resolusi nomor pengirim (PN, LID, LID tanpa pemetaan) ===');
  const PN = '628123456789';
  const LID = '85960196907082@lid';

  const fromPn = await resolveSenderPhone(null, { remoteJid: `${PN}@s.whatsapp.net` });
  check('remoteJid PN → nomor terbaca dari JID', fromPn.phone === PN && fromPn.source === 'jid', JSON.stringify(fromPn));

  const fromAlt = await resolveSenderPhone(null, { remoteJid: LID, remoteJidAlt: `${PN}:3@s.whatsapp.net` });
  check(
    'remoteJid LID + remoteJidAlt PN → nomor terbaca dari JID',
    fromAlt.phone === PN && fromAlt.source === 'jid',
    JSON.stringify(fromAlt),
  );

  const viaLid = await resolveSenderPhone(makeFakeSocket({ lidMap: { [LID]: PN } }), { remoteJid: LID });
  check(
    'remoteJid LID tanpa alt → dipetakan lewat lidMapping.getPNForLID',
    viaLid.phone === PN && viaLid.source === 'lid-mapping' && viaLid.lid === LID,
    JSON.stringify(viaLid),
  );

  const unmapped = await resolveSenderPhone(makeFakeSocket(), { remoteJid: LID });
  check(
    'LID tanpa pemetaan → null (digit LID tidak dianggap nomor)',
    unmapped.phone === null && unmapped.source === 'lid-unmapped',
    JSON.stringify(unmapped),
  );

  console.log('\n=== 3. Hak akses nomor yang ditambahkan di Pengaturan Akun ===');
  const selectNumber = `
    SELECT n.phone_number, n.label, u.username, u.role, u.is_active
      FROM user_whatsapp_numbers n
      JOIN users u ON u.id = n.user_id
     WHERE TRIM(n.phone_number) = ? AND u.is_active = 1
     LIMIT 1`;
  let targetPhone = TARGET_NUMBER;
  let targetRow = await queryOne(selectNumber, [TARGET_NUMBER]);
  if (!targetRow) {
    // Nomor target tidak terdaftar → pakai nomor admin lain (bila ada).
    // `PRIMARY_WHATSAPP_NUMBER` boleh kosong (tidak ada nomor utama hardcode).
    const fallbackSql = `
    SELECT n.phone_number, n.label, u.username, u.role, u.is_active
      FROM user_whatsapp_numbers n
      JOIN users u ON u.id = n.user_id
     WHERE ${PRIMARY_WHATSAPP_NUMBER ? 'TRIM(n.phone_number) <> ? AND ' : ''}u.is_active = 1
     ORDER BY (u.role = 'admin') DESC, n.is_default ASC, n.id ASC
     LIMIT 1`;
    targetRow = await queryOne(fallbackSql, PRIMARY_WHATSAPP_NUMBER ? [PRIMARY_WHATSAPP_NUMBER] : []);
    console.log(
      `  ⚠  ${TARGET_NUMBER} belum terdaftar di user_whatsapp_numbers — memakai nomor lain: ${targetRow?.phone_number ?? '-'}`,
    );
    targetPhone = targetRow?.phone_number || null;
  }

  if (targetRow) {
    check(
      `nomor ${targetPhone} tercatat di user_whatsapp_numbers`,
      Boolean(targetRow),
      `label: ${targetRow.label ?? '-'} · @${targetRow.username} (${targetRow.role})`,
    );
    const access = await resolveWhatsappAccess(targetPhone, { remoteJid: LID, phoneSource: 'verify:wa-lid' });
    check(
      `nomor ${targetPhone} → akses bot diberikan`,
      access.isAdmin === true && access.allowedCompanyIds === null,
      JSON.stringify({ isAdmin: access.isAdmin, isPrimaryAdmin: access.isPrimaryAdmin, allowed: access.allowedCompanyIds }),
    );
  } else {
    // Nomor target belum/tidak terdaftar di DB ini (mis. baru dihapus dari
    // /account) — bukan kegagalan: bagian 4 tetap menguji nomor sintetis.
    console.log(
      `  ⚠  ${TARGET_NUMBER} tidak terdaftar di user_whatsapp_numbers pada DB ini — pemeriksaan nomor target dilewati`,
    );
  }

  const stranger = await resolveWhatsappAccess('081200000000');
  check(
    'nomor asing tetap ditolak ([])',
    Array.isArray(stranger.allowedCompanyIds) && stranger.allowedCompanyIds.length === 0,
  );

  console.log('\n=== 4. Simulasi end-to-end: pesan masuk dari JID LID ===');
  // Isolasi: pakai user + nomor SINTETIS sementara agar tidak pernah menyentuh
  // room/nomor asli (upsertChat mencocokkan room berdasarkan nomor, sehingga
  // memakai nomor nyata bisa mengambil alih room yang sudah ada).
  const stamp = Date.now();
  const tempUsername = `verify_lid_${stamp}`;
  const tempPhone = await pickFreePhone();
  let tempUserId = null;
  const tempChatJids = [];

  try {
    const passwordHash = await bcrypt.hash(`verify-${stamp}`, 4);
    const created = await execute(
      `INSERT INTO users (username, password_hash, full_name, role, is_active)
       VALUES (?, ?, 'Verifikasi LID', 'admin', 1)`,
      [tempUsername, passwordHash],
    );
    tempUserId = created.insertId;
    await execute(
      `INSERT INTO user_whatsapp_numbers (user_id, phone_number, label, is_default)
       VALUES (?, ?, 'Verifikasi LID', 1)`,
      [tempUserId, tempPhone],
    );

    const tempAccess = await resolveWhatsappAccess(tempPhone, { phoneSource: 'verify:wa-lid' });
    check(
      `nomor sintetis ${tempPhone} (admin) langsung dikenali`,
      tempAccess.isAdmin === true && tempAccess.allowedCompanyIds === null,
      JSON.stringify({ isAdmin: tempAccess.isAdmin, allowed: tempAccess.allowedCompanyIds }),
    );

    const lidJid = `9${stamp}0001@lid`;
    const socket = makeFakeSocket({ lidMap: { [lidJid]: tempPhone } });
    tempChatJids.push(lidJid);
    try {
      const hello = await sendIncomingText(socket, lidJid, `VERIFY-LID-${stamp}`, 'Halo');
      check('bot mengirim balasan ke JID LID', hello.replies.length > 0, `${hello.replies.length} balasan`);
      check(
        'balasan BUKAN pesan penolakan whitelist',
        !hello.replies.includes(buildWhatsappAccessDeniedMessage()),
        hello.reply.split('\n')[0],
      );
      check('balasan berisi pesan sambutan bot', hello.replies.some((text) => text.includes('/help')));

      // Perintah khusus admin harus berjalan penuh dari nomor yang baru ditambahkan.
      const help = await sendIncomingText(socket, lidJid, `VERIFY-LID-HELP-${stamp}`, '/help');
      check(
        '/help tidak dibalas catatan khusus non-admin',
        help.replies.length > 0 && !help.reply.includes('hanya dapat dijalankan oleh Admin WArsip'),
        help.reply.split('\n')[0],
      );

      const companies = await sendIncomingText(socket, lidJid, `VERIFY-LID-COMPANIES-${stamp}`, '/companies');
      const allCompanies = await query('SELECT name FROM companies ORDER BY sort_order ASC, id ASC LIMIT 1');
      const firstCompany = allCompanies[0]?.name || '';
      check(
        '/companies menampilkan seluruh perusahaan (admin = tanpa batas)',
        Boolean(firstCompany) && companies.reply.includes(firstCompany),
        firstCompany || 'tidak ada perusahaan di DB',
      );

      const folders = await sendIncomingText(socket, lidJid, `VERIFY-LID-FOLDERS-${stamp}`, '/folders');
      check(
        '/folders menampilkan pohon arsip lengkap',
        folders.replies.length > 0 &&
          !folders.replies.includes(buildWhatsappAccessDeniedMessage()) &&
          Boolean(firstCompany) &&
          folders.reply.includes(firstCompany),
        folders.reply.split('\n')[0],
      );

      const search = await sendIncomingText(socket, lidJid, `VERIFY-LID-SEARCH-${stamp}`, '/cari laporan');
      check(
        '/cari dibalas hasil pencarian (bukan penolakan)',
        search.replies.length > 0 &&
          !search.replies.includes(buildWhatsappAccessDeniedMessage()) &&
          search.reply.startsWith('Hasil pencarian'),
        search.reply.split('\n')[0],
      );

      // Perintah pembuat arsip: kirim tanpa argumen agar hanya menguji gerbang admin
      // (balasan format) tanpa membuat data apa pun.
      for (const cmd of ['/newcompany', '/newcategory', '/newfolder']) {
        const res = await sendIncomingText(socket, lidJid, `VERIFY-LID-${cmd.slice(1)}-${stamp}`, cmd);
        check(
          `${cmd} (tanpa argumen) lolos gerbang admin`,
          res.replies.length > 0 &&
            !res.reply.includes('hanya dapat dijalankan oleh Admin WArsip') &&
            !res.replies.includes(buildWhatsappAccessDeniedMessage()),
          res.reply.split('\n')[0],
        );
      }

      const chat = await queryOne('SELECT phone_number FROM whatsapp_chats WHERE jid = ?', [lidJid]);
      check(
        'room LID menyimpan phone_number hasil pemetaan LID→PN',
        chat?.phone_number === tempPhone,
        chat?.phone_number ?? '-',
      );
    } finally {
      await execute('DELETE FROM whatsapp_chats WHERE jid = ?', [lidJid]);
    }

    // 4b. Pemetaan LID belum ada, tetapi room sudah menyimpan nomor → tetap dikenali.
    const lidJid2 = `9${stamp}0002@lid`;
    await upsertChat({ jid: lidJid2, name: 'Verifikasi LID cadangan', phone: tempPhone });
    tempChatJids.push(lidJid2);
    const socket2 = makeFakeSocket();
    try {
      const fallback = await sendIncomingText(socket2, lidJid2, `VERIFY-LID2-${stamp}`, 'Halo');
      check(
        'LID tanpa pemetaan → memakai nomor room (tetap tidak ditolak)',
        fallback.replies.length > 0 && !fallback.replies.includes(buildWhatsappAccessDeniedMessage()),
        fallback.reply.split('\n')[0],
      );
    } finally {
      await execute('DELETE FROM whatsapp_chats WHERE jid = ?', [lidJid2]);
    }
  } finally {
    // Bersihkan seluruh jejak sintetis (FK cascade menghapus nomor WA & chat).
    for (const jid of tempChatJids) await execute('DELETE FROM whatsapp_chats WHERE jid = ?', [jid]);
    if (tempUserId) await execute('DELETE FROM users WHERE id = ?', [tempUserId]);
  }

  console.log(`\n${failures === 0 ? '✅ SEMUA PEMERIKSAAN LULUS' : `❌ ${failures} pemeriksaan GAGAL`}\n`);
  await closePool();
  process.exit(failures === 0 ? 0 : 1);
}

main().catch(async (error) => {
  console.error('\nVerifikasi gagal dijalankan:', error);
  try {
    await closePool();
  } catch {
    /* ignore */
  }
  process.exit(1);
});

