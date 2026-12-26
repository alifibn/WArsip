-- ============================================================
--  WArsip — Skema Database MySQL
--  Charset : utf8mb4 / utf8mb4_unicode_ci
--  Engine  : InnoDB
--  Hierarki : Perusahaan → Kategori → Subfolder → File
--  Pemakaian:
--    mysql -u root -p < database/schema.sql
--
--  ATURAN PENTING (Fase 11 — Persistensi Riwayat Chat):
--  1. Skrip ini 100% IDEMPOTEN: seluruh tabel memakai
--     `CREATE TABLE IF NOT EXISTS` — TIDAK ADA `DROP TABLE`.
--     Mengimpor ulang skema untuk update kode TIDAK PERNAH
--     menghapus data arsip maupun riwayat chat WhatsApp.
--  2. Riwayat chat WhatsApp disimpan permanen di MySQL pada
--     tabel `whatsapp_chats` + `whatsapp_messages`
--     (bukan di memori RAM / state React).
--  3. Migrasi dari tabel lama `wa_chats` / `wa_messages`
--     dijalankan otomatis oleh `npm run migrate` (lihat
--     backend/src/db/migrate.js) — aditif, tanpa TRUNCATE/DROP.
-- ============================================================

CREATE DATABASE IF NOT EXISTS warsip
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE warsip;

-- ------------------------------------------------------------
-- Perusahaan (level tertinggi arsip)
-- slug dipakai sebagai nama folder fisik di storage/
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS companies (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name        VARCHAR(160) NOT NULL,
  slug        VARCHAR(100) NOT NULL,
  short_name  VARCHAR(40) NULL,
  description VARCHAR(500) NULL,
  is_active   TINYINT(1) NOT NULL DEFAULT 1,
  sort_order  INT NOT NULL DEFAULT 0,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_companies_name (name),
  UNIQUE KEY uq_companies_slug (slug),
  KEY idx_companies_sort (sort_order, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- Kategori utama di bawah sebuah perusahaan
-- slug dipakai sebagai nama folder fisik di storage/
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS categories (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  company_id  INT UNSIGNED NOT NULL,
  parent_id   INT UNSIGNED NULL,
  name        VARCHAR(120) NOT NULL,
  slug        VARCHAR(120) NOT NULL,
  description VARCHAR(255) NULL,
  sort_order  INT NOT NULL DEFAULT 0,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_categories_company_name (company_id, name),
  UNIQUE KEY uq_categories_company_slug (company_id, slug),
  KEY idx_categories_company (company_id),
  KEY idx_categories_parent (parent_id),
  KEY idx_categories_sort (company_id, sort_order, id),
  CONSTRAINT fk_categories_company FOREIGN KEY (company_id)
    REFERENCES companies (id) ON DELETE CASCADE,
  CONSTRAINT fk_categories_parent FOREIGN KEY (parent_id)
    REFERENCES categories (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- Folder & subfolder bertingkat di dalam sebuah kategori
-- parent_id NULL berarti folder induk langsung di bawah kategori
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS folders (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  company_id  INT UNSIGNED NOT NULL,
  category_id INT UNSIGNED NOT NULL,
  parent_id   INT UNSIGNED NULL,
  name        VARCHAR(120) NOT NULL,
  sort_order  INT NOT NULL DEFAULT 0,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_folders_category (category_id),
  KEY idx_folders_parent (parent_id),
  KEY idx_folders_company (company_id),
  KEY idx_folders_sort (category_id, parent_id, sort_order, id),
  CONSTRAINT fk_folders_category FOREIGN KEY (category_id)
    REFERENCES categories (id) ON DELETE CASCADE,
  CONSTRAINT fk_folders_parent FOREIGN KEY (parent_id)
    REFERENCES folders (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- File arsip (metadata lengkap + relasi ke perusahaan/kategori/folder)
-- relative_path : path relatif dari STORAGE_ROOT, pemisah '/'
--                 (company_slug/category_slug/subfolder.../filename)
-- thumbnail_file: nama file di dalam storage/.thumbnails/
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS files (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  uuid           CHAR(36) NOT NULL,
  company_id     INT UNSIGNED NOT NULL,
  category_id    INT UNSIGNED NOT NULL,
  folder_id      INT UNSIGNED NULL,
  display_name   VARCHAR(255) NOT NULL,
  original_name  VARCHAR(255) NOT NULL,
  stored_name    VARCHAR(255) NOT NULL,
  relative_path  VARCHAR(1024) NOT NULL,
  extension      VARCHAR(16) NOT NULL DEFAULT '',
  mime_type      VARCHAR(150) NOT NULL DEFAULT 'application/octet-stream',
  kind           ENUM('document','image','video','audio','archive','other') NOT NULL DEFAULT 'other',
  size_bytes     BIGINT UNSIGNED NOT NULL DEFAULT 0,
  checksum       CHAR(64) NULL,
  width          INT UNSIGNED NULL,
  height         INT UNSIGNED NULL,
  page_count     INT UNSIGNED NULL,
  thumbnail_file VARCHAR(255) NULL,
  excerpt        TEXT NULL,
  meta           JSON NULL,
  source         ENUM('dashboard','whatsapp','seed') NOT NULL DEFAULT 'dashboard',
  sender_name    VARCHAR(160) NULL,
  sender_number  VARCHAR(40) NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_files_uuid (uuid),
  KEY idx_files_company (company_id),
  KEY idx_files_category (category_id),
  KEY idx_files_folder (folder_id),
  KEY idx_files_kind (kind),
  KEY idx_files_created (created_at),
  KEY idx_files_extension (extension),
  CONSTRAINT fk_files_company FOREIGN KEY (company_id)
    REFERENCES companies (id) ON DELETE CASCADE,
  CONSTRAINT fk_files_category FOREIGN KEY (category_id)
    REFERENCES categories (id) ON DELETE CASCADE,
  CONSTRAINT fk_files_folder FOREIGN KEY (folder_id)
    REFERENCES folders (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- Log aktivitas (dashboard "Aktivitas Terbaru")
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS activities (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  type        VARCHAR(40) NOT NULL,
  title       VARCHAR(255) NOT NULL,
  description VARCHAR(500) NULL,
  actor       VARCHAR(160) NOT NULL DEFAULT 'admin',
  file_id     INT UNSIGNED NULL,
  meta        JSON NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_activities_created (created_at),
  KEY idx_activities_type (type),
  CONSTRAINT fk_activities_file FOREIGN KEY (file_id)
    REFERENCES files (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- WhatsApp: riwayat chat PERMANEN (persistence layer halaman /whatsapp)
--   whatsapp_chats    : daftar kontak / room percakapan
--   whatsapp_messages : seluruh pesan masuk (user) & balasan bot
-- Data TIDAK BOLEH dihapus oleh seeder / migrasi / startup server.
-- ------------------------------------------------------------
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
  `timestamp`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_whatsapp_messages_wa_id (wa_message_id),
  KEY idx_whatsapp_messages_chat_time (chat_id, `timestamp`),
  KEY idx_whatsapp_messages_time (`timestamp`),
  KEY idx_whatsapp_messages_file (archived_file_id),
  CONSTRAINT fk_whatsapp_messages_chat FOREIGN KEY (chat_id)
    REFERENCES whatsapp_chats (id) ON DELETE CASCADE,
  CONSTRAINT fk_whatsapp_messages_file FOREIGN KEY (archived_file_id)
    REFERENCES files (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- Pengaturan sistem (key-value)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS settings (
  setting_key   VARCHAR(80) NOT NULL,
  setting_value TEXT NOT NULL,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (setting_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- Akun dashboard (multi-user: admin & user biasa)
--   - role 'admin' : akses penuh ke seluruh perusahaan + fitur admin
--   - role 'user'  : hanya perusahaan yang di-assign di user_company_access
--   - whatsapp_number : format standar 628xxxxxxxxxx (relasi ke bot WA)
-- Bootstrap akun admin awal berasal dari .env (lihat adminAuthService.js).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username        VARCHAR(80) NOT NULL,
  password_hash   VARCHAR(255) NOT NULL,
  full_name       VARCHAR(160) NULL,
  role            ENUM('admin', 'user') NOT NULL DEFAULT 'user',
  whatsapp_number VARCHAR(32) NULL,
  is_active       TINYINT(1) NOT NULL DEFAULT 1,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_username (username),
  KEY idx_users_whatsapp (whatsapp_number),
  KEY idx_users_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- Hak akses user dashboard ke perusahaan tertentu (RBAC per perusahaan)
-- role 'admin' tidak memakai tabel ini (akses ke SEMUA perusahaan).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_company_access (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     INT UNSIGNED NOT NULL,
  company_id  INT UNSIGNED NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_user_company (user_id, company_id),
  KEY idx_user_company_company (company_id),
  CONSTRAINT fk_user_company_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_user_company_company FOREIGN KEY (company_id)
    REFERENCES companies (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- Whitelist nomor WhatsApp per perusahaan (akses bot WhatsApp)
-- phone_number WAJIB format standar 628xxxxxxxxxx.
-- Default: PT. Ayalna Inovasi Group hanya boleh diakses nomor utama Admin
-- (di-seed otomatis & idempoten oleh backend/src/db/migrate.js).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS company_whatsapp_whitelist (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  company_id   INT UNSIGNED NOT NULL,
  phone_number VARCHAR(32) NOT NULL,
  label        VARCHAR(100) NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_company_whatsapp (company_id, phone_number),
  KEY idx_company_whatsapp_phone (phone_number),
  CONSTRAINT fk_company_whatsapp_company FOREIGN KEY (company_id)
    REFERENCES companies (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- Multi-nomor WhatsApp per akun dashboard (MAKSIMAL 5 nomor/user)
-- Nomor dipakai bot WhatsApp untuk menentukan akses perusahaan:
--   - pemilik nomor role 'admin' → semua perusahaan (+ /newcompany)
--   - pemilik nomor role 'user'  → hanya user_company_access miliknya
-- phone_number WAJIB format standar 628xxxxxxxxxx.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_whatsapp_numbers (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id      INT UNSIGNED NOT NULL,
  phone_number VARCHAR(32) NOT NULL,
  label        VARCHAR(80) NULL,
  is_default   TINYINT(1) NOT NULL DEFAULT 0,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_user_whatsapp_number (user_id, phone_number),
  KEY idx_user_whatsapp_phone (phone_number),
  CONSTRAINT fk_user_whatsapp_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

