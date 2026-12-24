-- ============================================================
--  WArsip — Skema Database MySQL
--  Charset : utf8mb4 / utf8mb4_unicode_ci
--  Engine  : InnoDB
--  Hierarki : Perusahaan → Kategori → Subfolder → File
--  Pemakaian:
--    mysql -u root -p < database/schema.sql
-- ============================================================

CREATE DATABASE IF NOT EXISTS warsip
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE warsip;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS wa_messages;
DROP TABLE IF EXISTS wa_chats;
DROP TABLE IF EXISTS activities;
DROP TABLE IF EXISTS files;
DROP TABLE IF EXISTS folders;
DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS companies;
DROP TABLE IF EXISTS settings;
DROP TABLE IF EXISTS users;
SET FOREIGN_KEY_CHECKS = 1;

-- ------------------------------------------------------------
-- Perusahaan (level tertinggi arsip)
-- slug dipakai sebagai nama folder fisik di storage/
-- ------------------------------------------------------------
CREATE TABLE companies (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name        VARCHAR(160) NOT NULL,
  slug        VARCHAR(100) NOT NULL,
  short_name  VARCHAR(40) NULL,
  description VARCHAR(500) NULL,
  is_active   TINYINT(1) NOT NULL DEFAULT 1,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_companies_name (name),
  UNIQUE KEY uq_companies_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- Kategori utama di bawah sebuah perusahaan
-- slug dipakai sebagai nama folder fisik di storage/
-- ------------------------------------------------------------
CREATE TABLE categories (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  company_id  INT UNSIGNED NOT NULL,
  name        VARCHAR(120) NOT NULL,
  slug        VARCHAR(120) NOT NULL,
  description VARCHAR(255) NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_categories_company_name (company_id, name),
  UNIQUE KEY uq_categories_company_slug (company_id, slug),
  KEY idx_categories_company (company_id),
  CONSTRAINT fk_categories_company FOREIGN KEY (company_id)
    REFERENCES companies (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- Folder & subfolder bertingkat di dalam sebuah kategori
-- parent_id NULL berarti folder induk langsung di bawah kategori
-- ------------------------------------------------------------
CREATE TABLE folders (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  category_id INT UNSIGNED NOT NULL,
  parent_id   INT UNSIGNED NULL,
  name        VARCHAR(120) NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_folders_category (category_id),
  KEY idx_folders_parent (parent_id),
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
CREATE TABLE files (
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
CREATE TABLE activities (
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
-- WhatsApp: daftar chat & riwayat pesan (untuk halaman Chat)
-- ------------------------------------------------------------
CREATE TABLE wa_chats (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  jid             VARCHAR(120) NOT NULL,
  name            VARCHAR(160) NOT NULL,
  phone           VARCHAR(40) NULL,
  is_group        TINYINT(1) NOT NULL DEFAULT 0,
  last_message    VARCHAR(500) NULL,
  last_message_at DATETIME NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wa_chats_jid (jid),
  KEY idx_wa_chats_last (last_message_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE wa_messages (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  chat_id       INT UNSIGNED NOT NULL,
  direction     ENUM('in','out') NOT NULL,
  message_type  VARCHAR(30) NOT NULL DEFAULT 'text',
  body          TEXT NULL,
  media_name    VARCHAR(255) NULL,
  media_mime    VARCHAR(150) NULL,
  media_path    VARCHAR(1024) NULL,
  media_size    BIGINT UNSIGNED NULL,
  wa_message_id VARCHAR(120) NULL,
  file_id       INT UNSIGNED NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_wa_messages_chat (chat_id, created_at),
  KEY idx_wa_messages_file (file_id),
  CONSTRAINT fk_wa_messages_chat FOREIGN KEY (chat_id)
    REFERENCES wa_chats (id) ON DELETE CASCADE,
  CONSTRAINT fk_wa_messages_file FOREIGN KEY (file_id)
    REFERENCES files (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- Pengaturan sistem (key-value)
-- ------------------------------------------------------------
CREATE TABLE settings (
  setting_key   VARCHAR(80) NOT NULL,
  setting_value TEXT NOT NULL,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (setting_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- Akun admin (bootstrap dari .env, perubahan password disimpan di sini)
-- ------------------------------------------------------------
CREATE TABLE users (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username      VARCHAR(80) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role          VARCHAR(30) NOT NULL DEFAULT 'admin',
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

