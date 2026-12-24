/**
 * WArsip — Migrasi & penjaminan skema riwayat chat WhatsApp.
 *
 * Prinsip:
 *  1. 100% IDEMPOTEN — seluruh perintah aditif (`CREATE TABLE IF NOT EXISTS`,
 *     `ADD COLUMN`/`ADD INDEX` hanya bila belum ada).
 *  2. TIDAK PERNAH `DROP TABLE` / `TRUNCATE` riwayat chat. Satu-satunya
 *     `DELETE` yang mungkin adalah deduplikasi baris ber-`wa_message_id`
 *     identik (duplikat murni) sebelum indeks UNIQUE dibuat.
 *  3. Data lama pada tabel `wa_chats` / `wa_messages` (versi sebelum
 *     Fase 11) disalin ke `whatsapp_chats` / `whatsapp_messages` tanpa
 *     menghapus tabel lama (tetap menjadi cadangan).
 *
 * Dipakai oleh:
 *  - `server.js` saat startup (`ensureWhatsAppSchema()`), sehingga tabel
 *    selalu siap walau database baru di-restore/diimpor ulang.
 *  - `npm run migrate` (CLI) untuk dijalankan manual.
 */
import { pathToFileURL } from 'node:url';
import { pool, query, queryOne } from './pool.js';

const CHATS_TABLE = 'whatsapp_chats';
const MESSAGES_TABLE = 'whatsapp_messages';
const LEGACY_CHATS_TABLE = 'wa_chats';
const LEGACY_MESSAGES_TABLE = 'wa_messages';

const CREATE_WHATSAPP_CHATS = `
CREATE TABLE IF NOT EXISTS whatsapp_chats (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  jid             VARCHAR(128) NOT NULL,
  phone_number    VARCHAR(32) NULL,
  contact_name    VARCHAR(150) NULL,
  is_group        TINYINT(1) NOT NULL DEFAULT 0,
  last_message    TEXT NULL,
  last_message_at DATETIME NULL,
  unread_count    INT UNSIGNED NOT NULL DEFAULT 0,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_whatsapp_chats_jid (jid),
  KEY idx_whatsapp_chats_phone (phone_number),
  KEY idx_whatsapp_chats_last (last_message_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

const CREATE_WHATSAPP_MESSAGES = `
CREATE TABLE IF NOT EXISTS whatsapp_messages (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  chat_id          INT UNSIGNED NOT NULL,
  wa_message_id    VARCHAR(128) NULL,
  sender_type      ENUM('user','bot','system') NOT NULL DEFAULT 'user',
  message_type     ENUM('text','image','document','video','audio','other') NOT NULL DEFAULT 'text',
  body             LONGTEXT NULL,
  file_name        VARCHAR(255) NULL,
  file_size        BIGINT UNSIGNED NULL,
  mime_type        VARCHAR(120) NULL,
  media_path       VARCHAR(1024) NULL,
  archived_file_id INT UNSIGNED NULL,
  \`timestamp\`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_whatsapp_messages_wa_id (wa_message_id),
  KEY idx_whatsapp_messages_chat_time (chat_id, \`timestamp\`),
  KEY idx_whatsapp_messages_time (\`timestamp\`),
  KEY idx_whatsapp_messages_file (archived_file_id),
  CONSTRAINT fk_whatsapp_messages_chat FOREIGN KEY (chat_id)
    REFERENCES whatsapp_chats (id) ON DELETE CASCADE,
  CONSTRAINT fk_whatsapp_messages_file FOREIGN KEY (archived_file_id)
    REFERENCES files (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

/** Kolom wajib — ditambahkan otomatis bila tabel berasal dari versi lama. */
const CHAT_COLUMNS = [
  ['jid', 'VARCHAR(128) NOT NULL DEFAULT ""'],
  ['phone_number', 'VARCHAR(32) NULL'],
  ['contact_name', 'VARCHAR(150) NULL'],
  ['is_group', 'TINYINT(1) NOT NULL DEFAULT 0'],
  ['last_message', 'TEXT NULL'],
  ['last_message_at', 'DATETIME NULL'],
  ['unread_count', 'INT UNSIGNED NOT NULL DEFAULT 0'],
  ['created_at', 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP'],
  ['updated_at', 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'],
];

const MESSAGE_COLUMNS = [
  ['chat_id', 'INT UNSIGNED NOT NULL DEFAULT 0'],
  ['wa_message_id', 'VARCHAR(128) NULL'],
  ['sender_type', "ENUM('user','bot','system') NOT NULL DEFAULT 'user'"],
  ['message_type', "ENUM('text','image','document','video','audio','other') NOT NULL DEFAULT 'text'"],
  ['body', 'LONGTEXT NULL'],
  ['file_name', 'VARCHAR(255) NULL'],
  ['file_size', 'BIGINT UNSIGNED NULL'],
  ['mime_type', 'VARCHAR(120) NULL'],
  ['media_path', 'VARCHAR(1024) NULL'],
  ['archived_file_id', 'INT UNSIGNED NULL'],
  ['timestamp', 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP'],
  ['created_at', 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP'],
];

const CHAT_INDEXES = [
  ['uq_whatsapp_chats_jid', 'UNIQUE KEY uq_whatsapp_chats_jid (jid)'],
  ['idx_whatsapp_chats_phone', 'KEY idx_whatsapp_chats_phone (phone_number)'],
  ['idx_whatsapp_chats_last', 'KEY idx_whatsapp_chats_last (last_message_at)'],
];

const MESSAGE_INDEXES = [
  ['uq_whatsapp_messages_wa_id', 'UNIQUE KEY uq_whatsapp_messages_wa_id (wa_message_id)'],
  ['idx_whatsapp_messages_chat_time', 'KEY idx_whatsapp_messages_chat_time (chat_id, `timestamp`)'],
  ['idx_whatsapp_messages_time', 'KEY idx_whatsapp_messages_time (`timestamp`)'],
  ['idx_whatsapp_messages_file', 'KEY idx_whatsapp_messages_file (archived_file_id)'],
];

/* ------------------------------------------------------------------ */
/* Helper introspeksi skema                                            */
/* ------------------------------------------------------------------ */

async function tableExists(table) {
  const row = await queryOne(
    'SELECT COUNT(*) AS total FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    [table],
  );
  return Number(row?.total || 0) > 0;
}

async function columnNames(table) {
  const rows = await query(
    'SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    [table],
  );
  return new Set(rows.map((row) => row.name ?? row.COLUMN_NAME));
}

async function indexNames(table) {
  const rows = await query(
    'SELECT DISTINCT INDEX_NAME AS name FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    [table],
  );
  return new Set(rows.map((row) => row.name ?? row.INDEX_NAME));
}

async function addMissingColumns(table, definitions) {
  const existing = await columnNames(table);
  const added = [];
  for (const [name, definition] of definitions) {
    if (existing.has(name)) continue;
    await pool.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${name}\` ${definition}`);
    added.push(`${table}.${name}`);
  }
  return added;
}

async function addMissingIndexes(table, definitions) {
  const existing = await indexNames(table);
  const added = [];
  for (const [name, definition] of definitions) {
    if (existing.has(name)) continue;
    try {
      await pool.query(`ALTER TABLE \`${table}\` ADD ${definition}`);
      added.push(`${table}.${name}`);
    } catch (error) {
      if (name === 'uq_whatsapp_messages_wa_id' && error?.code === 'ER_DUP_ENTRY') {
        // Riwayat lama sempat menyimpan pesan ganda (belum ada UNIQUE KEY):
        // deduplikasi baris identik lalu ulangi pembuatan indeks.
        const removed = await dedupeWhatsAppMessages();
        await pool.query(`ALTER TABLE \`${table}\` ADD ${definition}`);
        added.push(`${table}.${name} (dedup ${removed} baris)`);
      } else {
        throw error;
      }
    }
  }
  return added;
}

/**
 * Bersihkan baris `whatsapp_messages` dengan `wa_message_id` identik.
 * Baris tertua (id terkecil) dipertahankan; metadata arsip pada baris
 * duplikat disalin bila baris tertua belum memilikinya.
 */
export async function dedupeWhatsAppMessages() {
  const duplicates = await query(
    `SELECT wa_message_id, MIN(id) AS keep_id, COUNT(*) AS total
       FROM ${MESSAGES_TABLE}
      WHERE wa_message_id IS NOT NULL AND wa_message_id <> ''
      GROUP BY wa_message_id
     HAVING total > 1`,
  );
  let removed = 0;
  for (const group of duplicates) {
    await pool.query(
      `UPDATE ${MESSAGES_TABLE} keep_row
         JOIN (
           SELECT MAX(archived_file_id) AS archived_file_id,
                  MAX(media_path) AS media_path,
                  MAX(body) AS body
             FROM ${MESSAGES_TABLE}
            WHERE wa_message_id = ? AND id <> ?
         ) dup ON 1 = 1
          SET keep_row.archived_file_id = COALESCE(keep_row.archived_file_id, dup.archived_file_id),
              keep_row.media_path       = COALESCE(keep_row.media_path, dup.media_path),
              keep_row.body             = COALESCE(keep_row.body, dup.body)
        WHERE keep_row.id = ?`,
      [group.wa_message_id, group.keep_id, group.keep_id],
    );
    const [result] = await pool.query(
      `DELETE FROM ${MESSAGES_TABLE} WHERE wa_message_id = ? AND id <> ?`,
      [group.wa_message_id, group.keep_id],
    );
    removed += Number(result?.affectedRows || 0);
  }
  return removed;
}

/* ------------------------------------------------------------------ */
/* Migrasi tabel lama wa_chats / wa_messages                           */
/* ------------------------------------------------------------------ */

function mapLegacySenderType(direction) {
  return String(direction || '').toLowerCase() === 'in' ? 'user' : 'bot';
}

function mapLegacyMessageType(type) {
  const value = String(type || 'text').toLowerCase();
  return ['text', 'image', 'document', 'video', 'audio'].includes(value) ? value : 'other';
}

function trimTo(value, max = null) {
  if (value === null || value === undefined) return null;
  const text = String(value);
  if (!max) return text;
  return text.length > max ? text.slice(0, max) : text;
}

async function insertLegacyChat(chat) {
  const createdAt = chat.created_at || new Date();
  await pool.query(
    `INSERT IGNORE INTO ${CHATS_TABLE}
       (id, jid, phone_number, contact_name, is_group, last_message, last_message_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      chat.id,
      chat.jid,
      trimTo(chat.phone || null, 32),
      trimTo(chat.name || null, 150),
      chat.is_group ? 1 : 0,
      chat.last_message ?? null,
      chat.last_message_at ?? createdAt,
      createdAt,
      chat.updated_at ?? createdAt,
    ],
  );
}

async function insertLegacyMessage(message, chatId, { withId = true } = {}) {
  const at = message.created_at || new Date();
  const columns = [
    'chat_id',
    'wa_message_id',
    'sender_type',
    'message_type',
    'body',
    'file_name',
    'file_size',
    'mime_type',
    'media_path',
    'archived_file_id',
    '`timestamp`',
    'created_at',
  ];
  const values = [
    chatId,
    trimTo(message.wa_message_id || null, 128),
    mapLegacySenderType(message.direction),
    mapLegacyMessageType(message.message_type),
    message.body ?? null,
    trimTo(message.media_name || null, 255),
    message.media_size ?? null,
    trimTo(message.media_mime || null, 120),
    message.media_path ?? null,
    message.file_id ?? null,
    at,
    at,
  ];
  if (withId) {
    columns.unshift('id');
    values.unshift(message.id);
  }
  const placeholders = columns.map(() => '?').join(', ');
  const [result] = await pool.query(
    `INSERT IGNORE INTO ${MESSAGES_TABLE} (${columns.join(', ')}) VALUES (${placeholders})`,
    values,
  );
  return Number(result?.affectedRows || 0) > 0;
}

/** Apakah baris di tabel baru sudah mewakili pesan lama ini? (pembanding idempoten) */
function isSameLegacyMessage(row, message, chatId) {
  if (!row) return false;
  if (Number(row.chat_id) !== Number(chatId)) return false;
  if (row.sender_type !== mapLegacySenderType(message.direction)) return false;
  if ((row.body ?? null) !== (message.body ?? null)) return false;
  if ((row.file_name ?? null) !== trimTo(message.media_name || null, 255)) return false;
  const rowAt = row.timestamp ? new Date(row.timestamp).getTime() : null;
  const legacyAt = message.created_at ? new Date(message.created_at).getTime() : null;
  if (rowAt !== null && legacyAt !== null && Math.abs(rowAt - legacyAt) > 1500) return false;
  return true;
}

/**
 * Salin riwayat dari tabel lama (`wa_chats` / `wa_messages`) ke tabel baru
 * secara idempoten. Tabel lama TIDAK dihapus — tetap ada sebagai cadangan.
 */
export async function migrateLegacyChatTables() {
  const summary = { chats: 0, messages: 0, skipped: 0 };
  if (!(await tableExists(LEGACY_CHATS_TABLE))) return summary;

  const legacyChats = await query(`SELECT * FROM ${LEGACY_CHATS_TABLE} ORDER BY id ASC`);
  const chatIdMap = new Map();

  for (const chat of legacyChats) {
    const existing = await queryOne(
      `SELECT * FROM ${CHATS_TABLE} WHERE jid = ? OR id = ? ORDER BY (jid = ?) DESC, id ASC LIMIT 1`,
      [chat.jid, chat.id, chat.jid],
    );
    if (existing) {
      chatIdMap.set(chat.id, existing.id);
      // Lengkapi kolom yang masih kosong — data yang sudah ada tidak ditimpa.
      await pool.query(
        `UPDATE ${CHATS_TABLE}
            SET phone_number    = COALESCE(phone_number, ?),
                contact_name    = COALESCE(contact_name, ?),
                last_message    = COALESCE(last_message, ?),
                last_message_at = COALESCE(last_message_at, ?)
          WHERE id = ?`,
        [
          trimTo(chat.phone || null, 32),
          trimTo(chat.name || null, 150),
          chat.last_message ?? null,
          chat.last_message_at ?? chat.created_at ?? null,
          existing.id,
        ],
      );
      continue;
    }
    await insertLegacyChat(chat);
    const inserted = await queryOne(
      `SELECT id FROM ${CHATS_TABLE} WHERE jid = ? OR id = ? ORDER BY (jid = ?) DESC, id ASC LIMIT 1`,
      [chat.jid, chat.id, chat.jid],
    );
    chatIdMap.set(chat.id, inserted?.id ?? chat.id);
    summary.chats += 1;
  }

  if (!(await tableExists(LEGACY_MESSAGES_TABLE))) return summary;

  const legacyMessages = await query(`SELECT * FROM ${LEGACY_MESSAGES_TABLE} ORDER BY id ASC`);
  for (const message of legacyMessages) {
    const chatId = chatIdMap.get(message.chat_id);
    if (!chatId) {
      summary.skipped += 1;
      continue;
    }
    if (message.wa_message_id) {
      const duplicate = await queryOne(
        `SELECT id FROM ${MESSAGES_TABLE} WHERE wa_message_id = ? LIMIT 1`,
        [message.wa_message_id],
      );
      if (duplicate) {
        summary.skipped += 1;
        continue;
      }
    }
    // Pesan seed lama tidak punya `wa_message_id` → cek identitas berdasarkan id.
    const existingById = await queryOne(`SELECT * FROM ${MESSAGES_TABLE} WHERE id = ?`, [message.id]);
    if (isSameLegacyMessage(existingById, message, chatId)) {
      summary.skipped += 1;
      continue;
    }
    // Id bentrok dengan baris yang berbeda → pakai id baru (AUTO_INCREMENT).
    const inserted = await insertLegacyMessage(message, chatId, { withId: !existingById });
    if (inserted) summary.messages += 1;
    else summary.skipped += 1;
  }

  return summary;
}

/* ------------------------------------------------------------------ */
/* API utama                                                           */
/* ------------------------------------------------------------------ */

/**
 * Pastikan tabel & indeks riwayat chat WhatsApp tersedia lalu migrasikan
 * data lama. Aman dipanggil berulang kali (startup server / CLI).
 */
export async function ensureWhatsAppSchema({ migrate = true, log = () => {} } = {}) {
  await pool.query(CREATE_WHATSAPP_CHATS);
  await pool.query(CREATE_WHATSAPP_MESSAGES);

  const addedColumns = [
    ...(await addMissingColumns(CHATS_TABLE, CHAT_COLUMNS)),
    ...(await addMissingColumns(MESSAGES_TABLE, MESSAGE_COLUMNS)),
  ];
  const addedIndexes = [
    ...(await addMissingIndexes(CHATS_TABLE, CHAT_INDEXES)),
    ...(await addMissingIndexes(MESSAGES_TABLE, MESSAGE_INDEXES)),
  ];

  let migrated = { chats: 0, messages: 0, skipped: 0 };
  if (migrate) {
    migrated = await migrateLegacyChatTables();
    if (migrated.chats || migrated.messages) {
      log(
        `Migrasi riwayat chat lama → whatsapp_*: ${migrated.chats} chat, ${migrated.messages} pesan disalin (data lama tidak dihapus).`,
      );
    }
  }

  const [chatCount] = await query(`SELECT COUNT(*) AS total FROM ${CHATS_TABLE}`);
  const [messageCount] = await query(`SELECT COUNT(*) AS total FROM ${MESSAGES_TABLE}`);

  return {
    ok: true,
    addedColumns,
    addedIndexes,
    migrated,
    totals: {
      chats: Number(chatCount?.total || 0),
      messages: Number(messageCount?.total || 0),
    },
  };
}

/* ------------------------------------------------------------------ */
/* Skema arsip: urutan kustom (sort_order) + hirarki folder rekursif    */
/* ------------------------------------------------------------------ */

/**
 * Pastikan kolom `sort_order` (companies, categories, folders),
 * `folders.company_id`, dan `categories.parent_id` tersedia.
 * 100% aditif — tidak pernah menghapus data arsip yang ada.
 *
 * `sort_order` awal hanya diisi saat kolom baru saja dibuat (mengikuti
 * urutan abjad seperti tampilan sebelumnya) sehingga urutan pilihan
 * pengguna pada startup berikutnya tidak pernah ditimpa.
 */
export async function ensureArchiveSchema({ log = () => {} } = {}) {
  const addedColumns = [];
  const definitions = {
    companies: [['sort_order', 'INT NOT NULL DEFAULT 0']],
    categories: [
      ['sort_order', 'INT NOT NULL DEFAULT 0'],
      ['parent_id', 'INT UNSIGNED NULL'],
    ],
    folders: [
      ['sort_order', 'INT NOT NULL DEFAULT 0'],
      ['company_id', 'INT UNSIGNED NULL'],
    ],
  };

  const freshSortOrder = new Set();
  for (const [table, columns] of Object.entries(definitions)) {
    if (!(await tableExists(table))) continue;
    const existing = await columnNames(table);
    for (const [name, definition] of columns) {
      if (existing.has(name)) continue;
      await pool.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${name}\` ${definition}`);
      addedColumns.push(`${table}.${name}`);
      if (name === 'sort_order') freshSortOrder.add(table);
    }
  }

  // Lengkapi folders.company_id dari kategori induknya (denormalisasi untuk query cepat).
  if (addedColumns.includes('folders.company_id')) {
    await pool.query(
      `UPDATE folders f JOIN categories c ON c.id = f.category_id
          SET f.company_id = c.company_id
        WHERE f.company_id IS NULL`,
    );
    const [nullRow] = await query('SELECT COUNT(*) AS total FROM folders WHERE company_id IS NULL');
    if (Number(nullRow?.total || 0) === 0) {
      await pool.query('ALTER TABLE folders MODIFY COLUMN company_id INT UNSIGNED NOT NULL');
    }
  }

  // Indeks pendukung pengurutan & hirarki.
  const indexDefinitions = {
    companies: [['idx_companies_sort', 'KEY idx_companies_sort (sort_order, id)']],
    categories: [
      ['idx_categories_sort', 'KEY idx_categories_sort (company_id, sort_order, id)'],
      ['idx_categories_parent', 'KEY idx_categories_parent (parent_id)'],
    ],
    folders: [
      ['idx_folders_sort', 'KEY idx_folders_sort (category_id, parent_id, sort_order, id)'],
      ['idx_folders_company', 'KEY idx_folders_company (company_id)'],
    ],
  };
  const addedIndexes = [];
  for (const [table, definitionsList] of Object.entries(indexDefinitions)) {
    if (!(await tableExists(table))) continue;
    addedIndexes.push(...(await addMissingIndexes(table, definitionsList)));
  }

  // FK self-reference categories.parent_id (idempoten; dilewati bila sudah ada).
  if (addedColumns.includes('categories.parent_id')) {
    try {
      await pool.query(
        `ALTER TABLE categories ADD CONSTRAINT fk_categories_parent
           FOREIGN KEY (parent_id) REFERENCES categories (id) ON DELETE CASCADE`,
      );
    } catch (error) {
      log(`Constraint fk_categories_parent dilewati: ${error.message}`);
    }
  }

  // Urutan awal mengikuti abjad — hanya dijalankan sekali saat kolom belum ada.
  if (freshSortOrder.has('companies')) {
    await pool.query(
      `UPDATE companies c
         JOIN (SELECT id, ROW_NUMBER() OVER (ORDER BY name ASC, id ASC) AS rn FROM companies) t
           ON t.id = c.id
          SET c.sort_order = t.rn`,
    );
  }
  if (freshSortOrder.has('categories')) {
    await pool.query(
      `UPDATE categories c
         JOIN (SELECT id, ROW_NUMBER() OVER (PARTITION BY company_id ORDER BY name ASC, id ASC) AS rn FROM categories) t
           ON t.id = c.id
          SET c.sort_order = t.rn`,
    );
  }
  if (freshSortOrder.has('folders')) {
    await pool.query(
      `UPDATE folders f
         JOIN (SELECT id,
                      ROW_NUMBER() OVER (PARTITION BY category_id, COALESCE(parent_id, 0) ORDER BY name ASC, id ASC) AS rn
                 FROM folders) t
           ON t.id = f.id
          SET f.sort_order = t.rn`,
    );
  }

  if (addedColumns.length) log(`Skema arsip diperbarui: kolom [${addedColumns.join(', ')}]`);
  return { ok: true, addedColumns, addedIndexes };
}

const isDirectRun = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;

if (isDirectRun) {
  ensureWhatsAppSchema({ log: (message) => console.log(`  ${message}`) })
    .then(async (result) => {
      console.log('\n  Migrasi skema WhatsApp selesai.\n');
      console.log(`  Kolom baru   : ${result.addedColumns.length ? result.addedColumns.join(', ') : '-'}`);
      console.log(`  Indeks baru  : ${result.addedIndexes.length ? result.addedIndexes.join(', ') : '-'}`);
      console.log(
        `  Migrasi lama : ${result.migrated.chats} chat, ${result.migrated.messages} pesan (tanpa menghapus data lama)`,
      );
      console.log(`  Total riwayat: ${result.totals.chats} chat, ${result.totals.messages} pesan\n`);

      const archive = await ensureArchiveSchema({ log: (message) => console.log(`  ${message}`) });
      console.log('\n  Migrasi skema arsip selesai.\n');
      console.log(`  Kolom baru   : ${archive.addedColumns.length ? archive.addedColumns.join(', ') : '-'}`);
      console.log(`  Indeks baru  : ${archive.addedIndexes.length ? archive.addedIndexes.join(', ') : '-'}\n`);
      await pool.end();
      process.exit(0);
    })
    .catch(async (error) => {
      console.error('\n  Migrasi skema gagal:', error);
      try {
        await pool.end();
      } catch {
        /* ignore */
      }
      process.exit(1);
    });
}

