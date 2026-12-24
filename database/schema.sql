-- ============================================================
--  WArsip — Skema Database MySQL
--  Charset : utf8mb4 / utf8mb4_unicode_ci
--  Engine  : InnoDB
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
DROP TABLE IF EXISTS settings;
SET FOREIGN_KEY_CHECKS = 1;

-- ------------------------------------------------------------
-- Kategori utama (level teratas arsip)
-- ------------------------------------------------------------
CREATE TABLE categories (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name        VARCHAR(120) NOT NULL,
  description VARCHAR(255) NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_categories_name (name)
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
-- File arsip (metadata lengkap + relasi ke folder/kategori)
-- relative_path : path relatif dari STORAGE_ROOT, pemisah '/'
-- thumbnail_file: nama file di dalam storage/.thumbnails/
-- ------------------------------------------------------------
CREATE TABLE files (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  uuid           CHAR(36) NOT NULL,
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
  KEY idx_files_category (category_id),
  KEY idx_files_folder (folder_id),
  KEY idx_files_kind (kind),
  KEY idx_files_created (created_at),
  KEY idx_files_extension (extension),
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

