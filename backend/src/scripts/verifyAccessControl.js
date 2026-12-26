/**
 * WArsip — Verifikasi Access Control (RBAC), Whitelist WhatsApp & Multi-Nomor Akun.
 *
 * Jalankan: `npm run verify:access` (di folder backend/)
 *
 * Skrip ini READ-ONLY (tidak mengubah data) dan memeriksa:
 *  1. Normalisasi nomor telepon (0812… / +62 / JID) → 628…
 *  2. Seed whitelist PT. Ayalna Inovasi Group (bila `PRIMARY_WHATSAPP_NUMBER` diset di .env).
 *  3. Seed nomor default Admin di `user_whatsapp_numbers` (Nomor Utama Admin).
 *  4. Akses bot: nomor admin (semua PT) vs nomor asing (ditolak).
 *  5. Aturan keras: nomor non-admin tanpa whitelist tidak pernah mendapat AIG.
 *  6. Konsistensi `user_company_access` + `user_whatsapp_numbers` (maks 5/akun).
 */
import { closePool, query, queryOne } from '../db/pool.js';
import { normalizePhoneNumber } from '../utils/phone.js';
import {
  canWhatsappAccessCompany,
  getAllowedCompanyIds,
  hasWhatsappAccess,
  MAX_WHATSAPP_NUMBERS_PER_USER,
  PRIMARY_COMPANY_NAME,
  PRIMARY_WHATSAPP_NUMBER,
  resolveWhatsappAccess,
} from '../services/accessControlService.js';

let failures = 0;

function check(label, condition, detail = '') {
  const ok = Boolean(condition);
  if (!ok) failures += 1;
  console.log(`  ${ok ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`);
  return ok;
}

async function main() {
  console.log('\n=== 1. Normalisasi nomor ===');
  const cases = [
    ['08123456789', '628123456789'],
    ['+62 812-3456-789', '628123456789'],
    ['628123456789@s.whatsapp.net', '628123456789'],
    ['628123456789:12@s.whatsapp.net', '628123456789'],
    ['0062 812 3456 789', '628123456789'],
    ['8123456789', '628123456789'],
  ];
  for (const [input, expected] of cases) {
    const actual = normalizePhoneNumber(input);
    check(`"${input}" → ${expected}`, actual === expected, `hasil: ${actual}`);
  }
  check('Input kosong ditolak', normalizePhoneNumber('') === null);
  check('Input bukan nomor ditolak', normalizePhoneNumber('abc') === null);

  console.log('\n=== 2. Seed whitelist PT. Ayalna Inovasi Group ===');
  const company = await queryOne('SELECT id, name FROM companies WHERE LOWER(name) = LOWER(?) LIMIT 1', [
    PRIMARY_COMPANY_NAME,
  ]);
  check(`Perusahaan "${PRIMARY_COMPANY_NAME}" ada`, Boolean(company), company ? `id=${company.id}` : 'tidak ada');
  if (company && PRIMARY_WHATSAPP_NUMBER) {
    const row = await queryOne(
      'SELECT id, phone_number, label FROM company_whatsapp_whitelist WHERE company_id = ? AND phone_number = ?',
      [company.id, PRIMARY_WHATSAPP_NUMBER],
    );
    check(`Whitelist ${PRIMARY_WHATSAPP_NUMBER} pada AIG`, Boolean(row), row ? `label: ${row.label}` : 'belum di-seed');
  } else if (!PRIMARY_WHATSAPP_NUMBER) {
    console.log('  ⚠  PRIMARY_WHATSAPP_NUMBER kosong di .env — pemeriksaan seed nomor utama dilewati');
  }

  console.log('\n=== 3. Nomor default Admin (user_whatsapp_numbers) ===');
  const adminRow = await queryOne("SELECT id, username FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1");
  check('Ada akun admin', Boolean(adminRow), adminRow ? `@${adminRow.username}` : 'tidak ada');
  if (adminRow) {
    if (PRIMARY_WHATSAPP_NUMBER) {
      const seeded = await queryOne(
        'SELECT id, phone_number, label, is_default FROM user_whatsapp_numbers WHERE user_id = ? AND phone_number = ?',
        [adminRow.id, PRIMARY_WHATSAPP_NUMBER],
      );
      check(
        `Nomor default admin ${PRIMARY_WHATSAPP_NUMBER}`,
        Boolean(seeded),
        seeded ? `label: ${seeded.label ?? '-'} · default: ${Boolean(seeded.is_default)}` : 'belum di-seed',
      );
    }
    check('Batas maksimal nomor per akun = 5', MAX_WHATSAPP_NUMBERS_PER_USER === 5);
  }

  console.log('\n=== 4. Akses bot: nomor admin (semua PT) vs nomor asing ===');
  let superAdmin = null;
  if (PRIMARY_WHATSAPP_NUMBER) {
    superAdmin = await resolveWhatsappAccess(PRIMARY_WHATSAPP_NUMBER);
    check(
      'Nomor utama (.env PRIMARY_WHATSAPP_NUMBER) = Super Admin bot',
      superAdmin.isPrimaryAdmin === true && superAdmin.isAdmin === true,
    );
    check('Nomor utama akses semua perusahaan (null)', superAdmin.allowedCompanyIds === null);
  } else {
    const adminDefault = await queryOne(
      `SELECT n.phone_number
         FROM user_whatsapp_numbers n
         JOIN users u ON u.id = n.user_id
        WHERE u.role = 'admin' AND u.is_active = 1 AND n.is_default = 1
        ORDER BY u.id ASC, n.id ASC
        LIMIT 1`,
    );
    if (adminDefault) {
      superAdmin = await resolveWhatsappAccess(adminDefault.phone_number);
      check(
        `Nomor default admin ${adminDefault.phone_number} → akses semua perusahaan`,
        superAdmin.isAdmin === true && superAdmin.allowedCompanyIds === null,
      );
    } else {
      console.log('  ⚠  Belum ada nomor admin terdaftar — pemeriksaan nomor admin dilewati');
      superAdmin = { allowedCompanyIds: null, isAdmin: true };
    }
  }

  const stranger = await resolveWhatsappAccess('081299999999');
  check(
    'Nomor asing tidak punya akses ([])',
    Array.isArray(stranger.allowedCompanyIds) && stranger.allowedCompanyIds.length === 0,
  );

  // Regresi: `allowedCompanyIds = null` berarti TANPA BATAS. Helper bot tidak
  // boleh memperlakukan null sebagai "tidak punya akses" (bug operator `?? []`).
  console.log('\n=== 4b. Helper akses bot (null = semua perusahaan) ===');
  check('hasWhatsappAccess(admin/super admin) = true', hasWhatsappAccess(superAdmin) === true);
  check('hasWhatsappAccess(nomor asing) = false', hasWhatsappAccess(stranger) === false);
  check('hasWhatsappAccess(null) = false', hasWhatsappAccess(null) === false);
  check('canWhatsappAccessCompany(admin, id apa pun) = true', canWhatsappAccessCompany(superAdmin, 999999) === true);
  check('canWhatsappAccessCompany(asing, id apa pun) = false', canWhatsappAccessCompany(stranger, 1) === false);
  check(
    'canWhatsappAccessCompany({allowedCompanyIds:null}) = true',
    canWhatsappAccessCompany({ allowedCompanyIds: null }, 123) === true,
  );
  check(
    'canWhatsappAccessCompany({allowedCompanyIds:[2]}, 2) = true',
    canWhatsappAccessCompany({ allowedCompanyIds: [2] }, 2) === true,
  );

  console.log('\n=== 5. Aturan keras: AIG hanya untuk nomor yang di-whitelist / admin ===');
  const whitelistRows = await query('SELECT DISTINCT phone_number FROM company_whatsapp_whitelist');
  const aigId = company ? Number(company.id) : null;
  for (const row of whitelistRows) {
    const access = await resolveWhatsappAccess(row.phone_number);
    // Nomor milik akun admin selalu punya akses penuh (allowedCompanyIds === null).
    if (access.isAdmin || access.allowedCompanyIds === null) {
      console.log(`  ↷ ${row.phone_number} → akun admin (akses semua perusahaan) — dilewati`);
      continue;
    }
    const hasAig = Array.isArray(access.allowedCompanyIds) && access.allowedCompanyIds.includes(aigId);
    const explicitlyWhitelisted = await queryOne(
      'SELECT id FROM company_whatsapp_whitelist WHERE company_id = ? AND phone_number = ?',
      [aigId, row.phone_number],
    );
    check(
      `${row.phone_number} → AIG ${hasAig ? 'boleh' : 'tidak boleh'}`,
      Boolean(explicitlyWhitelisted) === hasAig,
      hasAig ? 'sesuai whitelist eksplisit' : 'tidak ada whitelist AIG',
    );
  }

  console.log('\n=== 6. Konsistensi akses user & multi-nomor WhatsApp ===');
  const users = await query(
    "SELECT id, username, role, is_active FROM users ORDER BY (role = 'admin') DESC, username ASC",
  );
  for (const user of users) {
    const allowed = await getAllowedCompanyIds(user);
    const companyRows = await query('SELECT company_id FROM user_company_access WHERE user_id = ?', [user.id]);

    if (user.role === 'admin') {
      check(`admin "${user.username}" → akses semua (null)`, allowed === null);
    } else {
      check(
        `user "${user.username}" → ${companyRows.length} perusahaan`,
        Array.isArray(allowed) && allowed.length === companyRows.length,
      );
    }

    const numbers = await query(
      'SELECT phone_number, is_default FROM user_whatsapp_numbers WHERE user_id = ? ORDER BY id ASC',
      [user.id],
    );
    check(
      `nomor WA @${user.username}: ${numbers.length}/${MAX_WHATSAPP_NUMBERS_PER_USER}`,
      numbers.length <= MAX_WHATSAPP_NUMBERS_PER_USER,
    );

    for (const number of numbers) {
      const waAccess = await resolveWhatsappAccess(number.phone_number);
      if (user.role === 'admin') {
        check(
          `  ${number.phone_number} (admin) → semua perusahaan`,
          waAccess.isAdmin === true && waAccess.allowedCompanyIds === null,
        );
        continue;
      }
      const coversAll = companyRows.every(
        (companyRow) =>
          Array.isArray(waAccess.allowedCompanyIds) &&
          waAccess.allowedCompanyIds.includes(Number(companyRow.company_id)),
      );
      check(`  ${number.phone_number} → sesuai akses @${user.username}`, waAccess.isAdmin === false && coversAll);
      if (aigId !== null) {
        const hasAigAccess = companyRows.some((companyRow) => Number(companyRow.company_id) === aigId);
        const phoneHasAig =
          Array.isArray(waAccess.allowedCompanyIds) && waAccess.allowedCompanyIds.includes(aigId);
        check(
          `  ${number.phone_number} → AIG ${hasAigAccess ? 'sesuai akses' : 'diblokir'}`,
          phoneHasAig === hasAigAccess,
        );
      }
    }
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
