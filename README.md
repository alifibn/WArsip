# WArsip

> A local document & media archive management system that integrates directly with **WhatsApp Web (QR scan)**, complete with a `tree`-style folder visualization inspired by the macOS/Linux `tree` command and an analytics dashboard built around the **Neutral Elegance** theme.

**React (Vite) · Fastify · Baileys · Socket.IO · MySQL · FastAPI**

Frontend `localhost:8888` · Backend `localhost:3333` · Python service `localhost:4444`

---

## Latest Updates

This release focuses on **multi-user security**: separating Admin and Regular User access, self-service account management through the profile menu, user management with a one-click-copy random password generator, and layered WhatsApp access control (multiple numbers per account + per-company whitelists).

| Feature | Summary |
|---|---|
| **Multi-User & Role-Based Access Control (RBAC)** | Two roles — `Admin` and `Regular User` — with per-company access scoping. Only assigned companies appear in the dashboard, archive, search, and WhatsApp Bot; every permission is validated on the server. |
| **Account Profile Menu (Top-Right Corner)** | A clear separation of settings: Regular Users manage their profile, change their password, and register their personal WhatsApp numbers straight from the profile dropdown without ever seeing global system settings (Settings & WhatsApp Bot are Admin-only). |
| **Practical User Management** | Account creation with an **automatic random password generator** (`crypto.getRandomValues`) that is ready to copy (copy-paste) in a single click, company access selected from the available company list, plus role, active status, and primary WhatsApp number. |
| **Multi-Number WhatsApp per Account (Max. 5 Numbers)** | Every account (Admin or Regular User) can register up to 5 WhatsApp numbers; each number automatically inherits that account's company access on the WhatsApp Bot. |
| **Per-Company WhatsApp Whitelist** | Admins decide which WhatsApp numbers may access a given company from the dashboard; unregistered numbers receive a polite reply and the files they send are not stored. |
| **WhatsApp Number Normalization** | Every number from the dashboard, API, or Baileys JIDs is normalized to the standard `628xxxxxxxxxx` format before being stored. |

### Previous Releases

- **4-Level Archive Hierarchy & Unlimited Nested Subfolders** — `Company → Category → Subfolder (unlimited recursion) → File` with tree connector lines (`├──`, `└──`, `│`).
- **Folder Tree State Persistence** in `localStorage` plus **Drag & Drop** for reordering nodes and moving files between subfolders.
- **Double-Click File Preview** (images, PDF, video/audio, text, download card) without leaving the page.
- **File Search via WhatsApp Bot** (`/cari`, `/search`, `/find`) including sending a file back to the chat.
- **Persistent WhatsApp Chat History** in MySQL (`whatsapp_chats` & `whatsapp_messages`).
- **Modern Typography** — Google Font **Lexend** with the *Neutral Elegance* Light & Dark Mode themes.

> Technical details for every feature above are described in [Key Features](#key-features).

---

## Table of Contents

- [Latest Updates](#latest-updates)
- [Key Features](#key-features)
- [System Architecture](#system-architecture)
- [WhatsApp Bot Commands](#whatsapp-bot-commands)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [`.env` Configuration](#env-configuration)
- [Dummy Data (Seeder)](#dummy-data-seeder)
- [Project Structure](#project-structure)
- [Production Deployment (Subpath)](#production-deployment-subpath)
- [Desktop App (macOS & Windows)](#desktop-app-macos--windows)
- [Security Notes](#security-notes)
- [Contributing](#contributing)

---

## Key Features

### 1. Archive Folder Tree (`tree` / `pwd` style)

The **Company → Category → Subfolder → File** hierarchy with **unlimited nested subfolder depth** (self-referencing `parent_id`, e.g. `Finance → 2026 → Q4 → December → Vendor Invoice → Transfer Receipt`) is rendered by a **recursive** tree component with precise connector lines (`├──`, `└──`, `│`) using a dedicated monospace font for tree lines, complete with:

- Top-level nodes are **companies** (e.g. `PT. Ayalna Inovasi Group`) and can be expanded or collapsed.
- A company filter / selector (Company Switcher) on the Archive, Documents, and Media pages.
- Company CRUD (create, rename, delete) from the tree as well as the Settings page.
- **Collapse/expand state automatically saved to `localStorage`** (`warsip_arsip_tree_expanded_v1`) for every node — company, category, or subfolder at any depth. Refreshing the browser or navigating away and back to `/arsip` preserves the exact state you left. The **Expand** / **Collapse** buttons are saved too; new users start with every company expanded by default.
- **Custom-order drag and drop**: drag the handle (`GripVertical`) on the left side of a node to reorder **Companies**, **Categories**, and **Subfolders** at any level. Nodes can only be swapped with siblings on the same level (same parent & type), so a subfolder can never be dropped into another level; the tree connector lines adapt in real time. The order is saved **optimistically** to `localStorage` and then synced to MySQL through the `sort_order` column (`PUT /api/companies/reorder`, `PUT /api/categories/reorder`, `PUT /api/folders/reorder`) — if the request fails, the order is rolled back and an error toast is shown.
- **Drag & drop files between folders**: drag a file node onto a folder/subfolder (or a category, for the category root) to move it. The destination folder is subtly highlighted with the label *"Lepas untuk memindahkan"*, the physical file & folder move inside `storage/`, and the file count & folder size update immediately (optimistic UI + rollback on failure) via `PUT /api/files/:id/move`.
- **Double-click a file → preview modal**: clicking 2× on a file in the tree opens an elegant preview modal without leaving the page — images (full-resolution `object-contain`), PDF (embedded iframe), video/audio (native player), text/code/markdown (monospace excerpt), and an info card plus a **Download File** button for other formats. The modal header/footer show the file name, full hierarchy path, size & extension, a download button, and the modal closes with `Esc`.
- File count and total size on every node (including descendants, computed recursively).
- Instant search that automatically expands matching branches.
- Quick actions at **every level**: create category / new `+ Subfolder`, rename, move folder, preview, download, delete.
- Hierarchical folder picker (upload modal, move file, and create folder) showing the full breadcrumb path `Finance / 2026 / Q4 / December` with depth indentation.
- Node detail panel (path, dimensions, page count, text excerpt, archive source).

### 2. WhatsApp Web Integration via QR Code

- Real-time status over Socket.IO: **Disconnected → Connecting → Waiting for QR scan → Connected**.
- The QR Code is generated on the backend (Baileys) and sent to the dashboard as an image — no headless browser required.
- Interactive 3-step archiving flow: send a file → the bot shows a numbered list of **companies** → reply with the number/name of the company → the bot shows that company's categories & subfolders → reply with the folder number/path → the bot asks for the **file name** → `skip` / `-` / no reply (timeout) → the file is stored under its original name.
- Management commands straight from chat: `/newcompany`, `/newcategory`, `/newfolder`, `/folders`, `/companies`.
- `/newfolder` supports **unlimited nested subfolders** — `/newfolder Finance/2026/Q4/December` (or prefixed with a company name) automatically creates the entire parent chain that does not exist yet.
- `/folders` prints a tidy **recursive** folder tree with `├──`, `└──`, `│` lines right in the chat.
- **Archive search from chat**: `/cari <file name> [type]` (aliases `/search`, `/find`) — for example `/cari laporan`, `/cari laporan pdf`, `/cari kontrak | docx`, `/cari invoice type:pdf`, `/cari gambar`, `/cari laporan pdf company:ayalna`. The bot replies with a numbered list showing the **full hierarchy location down to the deepest subfolder** + type • size • date; **reply with the file number (e.g. `1`) to have the file re-sent to the chat** (valid for ± 3 minutes, `/batal` to close). Every search and delivered file is recorded in the `/whatsapp` history.
- **Permanent chat history in MySQL**: every conversation & message (incoming, media, bot replies) is stored in the `whatsapp_chats` and `whatsapp_messages` tables, so the `/whatsapp` page stays identical after a refresh or a server restart.
- The **Chat** page: conversation list with independent scrolling, messages auto-scroll to the latest message, a "Pesan baru ↓" indicator while reading history, media previews, and an **Archive** button to copy media from chat history into any archive folder.
- The login session is stored in `backend/auth_info/` (gitignored) and restored automatically when the server starts.

> Bot commands and bot replies are printed by the application in Indonesian; the examples below are shown verbatim as they appear in the app.

### 3. Analytics Dashboard

- Summary cards: total files, categories & folders, storage space, WhatsApp bot status.
- 12-month archive growth chart (Recharts) with a **Files / Size** toggle.
- Category distribution and a recent activity feed (dashboard uploads, WhatsApp, rename, move, delete, folder/category creation).
- Every card & feed updates in real time over Socket.IO.

### 4. Document & Media Library

- **Documents**: table with search, category filter, extension, date range, sorting, pagination, quick preview, download, rename, move, delete.
- **Images & Media**: masonry gallery with thumbnails produced by the Python microservice, full-screen lightbox (keyboard navigation ←/→/Esc), dimension & size info.
- Inline preview for images, PDF (iframe), video, audio, and text files (first 200 KB excerpt).

### 5. Direct Upload from Dashboard

- Multi-file drag-and-drop area with per-file and total progress bars.
- Pick a **company** first (required), then the category is filtered automatically to that company, then the destination subfolder; **create a new folder directly from the upload page**.
- Optional custom file name input — the original extension is preserved automatically.
- Duplicate names automatically receive a `(2)`, `(3)`, etc. suffix.

### 6. Neutral Elegance UI

- **Light Mode**: warm off-white `#FAF9F7`, cards `#FFFFFF`, border `#E5E2DC`, text `#1C1B18`, sage/emerald accent `#1F3A34 → #2E564B`.
- **Dark Mode**: deep charcoal `#111110`, cards `#191917`, border `#2A2926`, ivory text `#F2F0EB`, accent `#2A5448 → #1D2926`.
- The theme is applied before paint (no flash) and persisted in `localStorage`.
- Primary font **Lexend** (Google Fonts, `wght 100..900`) for all UI text: headings, body, buttons, inputs, selects, modals, toasts, tables, sidebar, and the login page. **JetBrains Mono** is used only for tree lines (`├──`, `└──`, `│`); numbers & paths use Lexend with `tabular-nums`.
- Skeleton loading states, minimal toasts, a collapsible sidebar, and calm modals & confirmations.

### 7. Multi-User & Role-Based Access Control (RBAC)

- Two roles: **`Admin`** (full access to every company + system features) and **`Regular User`** (only assigned companies). There is no public registration — accounts are created by an Admin.
- Credentials are stored in the `users` table (MySQL) with **bcrypt** hashes; `.env` (`ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_PASSWORD_HASH`) only provides initial (bootstrap) values while the table has no accounts yet.
- **Per-company access restriction** through the `user_company_access` relation: it filters the company list, categories, folders, archive tree, dashboard, file list, search, activity feed, and file uploads. Requests to a company outside your permissions return `403` (*"Anda tidak memiliki akses ke perusahaan ini."*).
- **Permissions are re-read from MySQL on every request** (not from the token), so revoking access or deactivating an account takes effect immediately without waiting for the session to expire.
- Admin-only endpoints (`/api/admin/*`, `/api/settings/*`, `/api/whatsapp/*`, `/api/system/*`) are guarded by `requireAdmin`; the **Settings** and **WhatsApp** pages only appear in the Admin sidebar.
- **JWT HttpOnly cookie** sessions (`SameSite=Lax`), login rate limit of 15/minute, and every `/api/*` endpoint (except `/api/health` and `/api/auth/login`) is protected.

### 8. Account Profile Menu (Top-Right Corner)

- The profile dropdown in the top-right corner displays the full name, `@username`, and a role badge (**Admin** / **User**).
- It contains **Account Settings** (`/account`) and **Sign Out** — available to every role.
- The `/account` page includes: a profile card (name, username, role, number of company accesses), **change password** (verify the current password, minimum 8 characters, the new hash takes effect immediately without a restart), theme preference, and management of **personal WhatsApp numbers**.
- Regular Users do **not** see global system settings (companies, categories, bot, whitelist, service status) — those are Admin-only.

### 9. User Management (Admin)

- **Settings → User Management** page: account list, add, edit, activate/deactivate, reset password, and delete.
- **Automatic random password generator** (`crypto.getRandomValues`, 14 characters, mixing upper/lowercase letters, digits, and symbols) is pre-filled automatically when the add-user form opens — the Admin can regenerate it or type their own.
- After a user is created, a **credentials** dialog shows `Username: … | Password: …` with a one-click **Copy** button (Clipboard API + `execCommand` fallback), ready to send to the user.
- **Company access selection** as a checklist of available companies; role, active status, full name, and primary WhatsApp number are configured in the same form.
- Safeguards: an Admin cannot deactivate, demote, or delete their own account, and the system always keeps at least one active Admin.

### 10. Multi-Number WhatsApp per Account (Max. 5 Numbers)

- Every account can register up to **5 WhatsApp numbers** through `/account` (*My WhatsApp Numbers* panel) — add, label, and remove them yourself; the first number automatically becomes the primary number.
- **Optional onboarding pop-up**: when entering the dashboard, accounts with no WhatsApp number yet see a *"Hubungkan Nomor WhatsApp Anda"* modal (skippable — the "Nanti saja" state is kept in `sessionStorage`, so it stays out of the way for the rest of the session and re-appears on the next login). The modal adds a number directly via `POST /api/account/whatsapp-numbers` and refreshes the number list in Account Settings.
- All example/placeholder numbers in the UI, documentation, and `.env.example` use the fictional number `08123456789` — no personal numbers are hardcoded in the repository.
- Numbers are normalized to the `628xxxxxxxxxx` format (from `08…`, `+62…`, `8…`, `0062…`, or a `@s.whatsapp.net` JID) with length validation and duplicate rejection across accounts.
- Numbers owned by an **Admin** account are entitled to every company on the WhatsApp Bot (including `/newcompany`, `/newcategory`, `/newfolder`); numbers owned by a Regular User inherit that user's `user_company_access` list.
- The Admin's primary number (optional) is read from `.env` `PRIMARY_WHATSAPP_NUMBER`; when set, that number is seeded once, idempotently, as the Admin's default number and as a whitelist entry for the primary company.

### 11. WhatsApp Whitelist per Company

- **Settings → WhatsApp Whitelist** page (Admin only): pick a company, add allowed numbers, label them, and remove entries.
- For every incoming message the bot determines permission from a combination of the **per-company whitelist** and **number ownership on dashboard accounts**.
- Numbers outside the whitelist receive a polite reply and the files they send are **not stored**; those attempts are still recorded in the chat history so the Admin can audit them.
- Companies with a strict whitelist are only accessible to numbers registered on that company's entries.

### 12. Multi-Company Hierarchy

- **Company → Category → Subfolder (unlimited depth) → File** with the physical path `storage/{company_slug}/{category_slug}/{subfolder...}/{filename}`.
- Every folder node stores `company_id` (denormalized for fast queries), `parent_id` (self-referencing), and `sort_order` (custom order produced by drag & drop).
- The physical path follows the entire parent chain: `storage/{company_slug}/{slug_level_1}/{slug_level_2}/.../{filename}`, with anti path-traversal validation on every operation (create, rename, move, upload, download, delete).
- The seeder prepares 2 default companies: **PT. Ayalna Inovasi Group** and **PT. Ayalna Inovasi Development**.
- Display paths & bot messages use the real names: `/{Company}/{Category}/{Subfolder}/{FileName}`.

---

## System Architecture

```
Browser — localhost:8888
  React 19 (Vite, JSX) · Tailwind CSS v4 · Lucide · Recharts · Socket.IO
        │ REST /api (Vite proxy)                     │ WebSocket /socket.io
        ▼                                            ▼
Backend — localhost:3333
  Fastify 5 · @fastify/{jwt,cookie,cors,multipart,rate-limit}
  ├── routes/    auth · account · admin · companies · dashboard · categories
  │              folders · tree · files · activities · whatsapp · settings · system
  ├── services/  companyService · folderService · fileService · treeService
  │              adminAuthService · accessControlService (RBAC + whitelist)
  │              pythonService · settingsService
  └── services/whatsapp/  waManager (Baileys v7) · botHandler · botText · waStore
        │ mysql2 pool              │ HTTP + X-Service-Key      │ Baileys (QR)
        ▼                          ▼                           ▼
   MySQL 8/9 (db: warsip)    Python :4444                WhatsApp Web
   12 InnoDB tables          FastAPI · PyMuPDF · Pillow   (scan QR from your phone)
        │                          │
        └────────────┬─────────────┘
                     ▼
   storage/ (local filesystem)
   ├── <company_slug>/<category_slug>/<Folder>/.../<file>   physical archive, in sync with DB
   ├── .thumbnails/<uuid>.jpg           JPEG thumbnails
   └── .inbox/                          temporary files (upload / WA)
```

**Archiving flow (dashboard and WhatsApp):**

1. An incoming file lands in `storage/.inbox/` as a temporary file.
2. The backend validates the destination (company → category → folder), sanitizes the name, and moves the file to `storage/{company_slug}/{category_slug}/...`.
3. The Python microservice extracts metadata (size, MIME, dimensions, page count, text excerpt) and generates a JPEG thumbnail.
4. MySQL records the metadata (`files`), activity (`activities`), and WhatsApp chat history (`whatsapp_messages` — incoming messages **and** bot replies).
5. Socket.IO broadcasts `archive:updated` / `whatsapp:message` → the dashboard and chat update without a refresh.

**The hierarchy path is not stored twice in the database.** The path is derived from the `companies` + `categories` + `folders (parent_id)` relations — physical folder names use the company & category `slug`, while display paths use the real names. A rename/move only updates the name/parent and every descendant's `relative_path`. Every folder level can nest **without limit** (`parent_id` points to itself) and `GET /api/tree` builds a recursive JSON tree (`children: [...]` + `files`) from a single efficient query, ordered by `sort_order ASC, id ASC` at every level.

### Database Schema

| Table | Purpose |
|---|---|
| `companies` | Companies (top level of the archive): name, physical folder slug, short name, description, active status, `sort_order` |
| `categories` | Categories under a company (`company_id`), with a physical folder `slug`, `sort_order`, and `parent_id` (self-reference); unique per company |
| `folders` | Folders & subfolders nested **without depth limit** (`parent_id` NULL = category root), `company_id` (denormalized), `sort_order` for ordering among siblings |
| `files` | File metadata: uuid, `company_id`, relative path, MIME, kind, size, checksum, dimensions, pages, thumbnail, excerpt, `meta` JSON, source, WA sender |
| `activities` | Activity trail for the dashboard feed |
| `whatsapp_chats` | WhatsApp conversation list (unique jid, number, contact name, `last_message`, `last_message_at`, `unread_count`) |
| `whatsapp_messages` | Permanent message history: `sender_type` (user/bot/system), `message_type`, `body`, `file_name`/`file_size`/`mime_type`, `archived_file_id` → `files`, `wa_message_id` unique (anti-duplicate), `timestamp` |
| `settings` | Key-value: bot name, welcome message, session timeout, file size limit |
| `users` | Multi-user dashboard accounts: `username`, `password_hash` (bcrypt), `full_name`, `role` (`admin` / `user`), `whatsapp_number`, `is_active` |
| `user_company_access` | RBAC mapping: unique `(user_id, company_id)` — the companies each Regular User may access (`role = 'admin'` does not use this table) |
| `company_whatsapp_whitelist` | Per-company WhatsApp number whitelist (`company_id`, unique `phone_number`, `label`) — determines bot access |
| `user_whatsapp_numbers` | Multi-number WhatsApp per account (max. 5 numbers/user) with `label` and an `is_default` flag |

> **WhatsApp chat history is persistent in MySQL.** Every incoming message (`messages.upsert`) and every bot reply is written to `whatsapp_chats` / `whatsapp_messages` in real time — RAM is used only for interactive bot sessions. The `/whatsapp` page always reloads the chat list + messages from the database (`GET /api/whatsapp/chats`, `GET /api/whatsapp/chats/:chatId/messages`), so **refreshing the browser, restarting the backend/frontend, or updating the code never wipes history**. `database/schema.sql` is idempotent (`CREATE TABLE IF NOT EXISTS`, no `DROP TABLE`), and `npm run migrate` prepares the tables/indexes while copying legacy `wa_chats`/`wa_messages` data without deleting anything.

---

## WhatsApp Bot Commands

Send any file (PDF, DOCX, XLSX, PPTX, image, video, audio, ZIP) to the bot's number. The bot guides you through 3 steps: choose a **company**, choose a **category/subfolder**, then set the **file name**.

| Command | Function |
|---|---|
| `/newcompany <Company Name>` | Creates a new company (database + server folder `storage/{slug}`) |
| `/newcategory <Company>/<Category Name>` | Creates a new category under a company (e.g. `/newcategory PT. Ayalna Inovasi Group/Keuangan`) |
| `/newfolder <Category>/<Subfolder>[/<Subfolder>…]` | Creates unlimited nested subfolders; missing parent chains are created automatically (e.g. `/newfolder Keuangan/2026/Q4/Desember`) |
| `/newfolder <Company>/<Category>/<Subfolder>[/…]` | Full form with a company name (e.g. `/newfolder PT. Ayalna Inovasi Group/Keuangan/2026/Pajak`) |
| `/cari <file name>` | Searches archive files by name fragment (e.g. `/cari laporan`) |
| `/cari <name> <type>` | Name + file type (e.g. `/cari laporan pdf`, `/cari kontrak \| docx`, `/cari invoice type:pdf`, `/cari desain ext:png`) |
| `/cari <type>` | File type only (e.g. `/cari pdf`, `/cari gambar`) |
| `/cari ... company:<name>` | Narrows results to a specific company (e.g. `/cari laporan pdf company:ayalna`) |
| `/search`, `/find` | Aliases for `/cari` |
| `/batal` | Closes search results / cancels the archiving session in progress |
| `/folders` | Prints the complete recursive tree starting from company → category → subfolder (with `├──`, `└──`, `│` lines) |
| `/companies` | Lists numbered companies (only those the sender's number may access) |
| `/help` | Short usage guide |
| `/cancel` | Cancels the archiving session in progress (or reply `batal`) |

> **Number-based bot access.** Every incoming message is checked against the per-company whitelist (`company_whatsapp_whitelist`) and the numbers owned by dashboard accounts (`user_whatsapp_numbers`), read straight from MySQL on every message (no cache), so a number added in **Account Settings** is recognized immediately without a restart. Numbers that are not registered receive a polite reply and the files they send are not stored. The `/newcompany`, `/newcategory`, and `/newfolder` commands are reserved for numbers owned by an **Admin** account; Regular User numbers only see the companies assigned to them.
>
> **JID LID support.** WhatsApp now addresses 1:1 chats using a linked identity (`…@lid`) that contains no phone number. The bot resolves the sender's number from the phone JID (`remoteJidAlt`/`remoteJid`), then from Baileys' LID → number mapping (`auth_info/lid-mapping-*`), and finally from the number stored on the conversation room — so registered numbers are still recognized in every JID format.

Interactive flow example:

```
User  : [mengirim file Laporan.pdf]
Bot   : File diterima.
        Pilih perusahaan tujuan dengan membalas nomor atau namanya.
        1. PT. Ayalna Inovasi Group  (66 file)
        2. PT. Ayalna Inovasi Development  (47 file)
User  : 1
Bot   : Perusahaan dipilih.
        Perusahaan : PT. Ayalna Inovasi Group
        Pilih folder tujuan dengan membalas nomor kategori atau jalurnya.
        1. Keuangan
        ├── 2025
        └── 2026
            ├── Laporan Bulanan
            └── Pajak
        ...
User  : 1/2026/Laporan Bulanan
Bot   : Folder tujuan: /PT. Ayalna Inovasi Group/Keuangan/2026/Laporan Bulanan
        Mau disimpan dengan nama apa? Balas nama baru, atau "skip" / "-".
User  : Laporan Desember 2026
Bot   : File berhasil diarsipkan.
        Path       : /PT. Ayalna Inovasi Group/Keuangan/2026/Laporan Bulanan/Laporan Desember 2026.pdf
        Perusahaan : PT. Ayalna Inovasi Group
        Ukuran     : 132,4 KB
```

Search & re-send example:

```
User  : /cari laporan pdf
Bot   : Hasil pencarian: "laporan" (PDF)
        Ditemukan 2 file:

        1. Laporan_Keuangan_Desember.pdf
           Lokasi: /PT. Ayalna Inovasi Group/Keuangan/2026
           Info: PDF • 1.4 MB • 24 Des 2026

        2. Laporan_Proyek_Q4.pdf
           Lokasi: /PT. Ayalna Inovasi Development/Proyek
           Info: PDF • 820 KB • 20 Des 2026

        Balas nomor file (contoh: 1) untuk mengirim ulang file tersebut ke chat ini, atau ketik /batal untuk menutup.
User  : 1
Bot   : [mengirim ulang Laporan_Keuangan_Desember.pdf + caption lokasi file]
```

Recognized file types: `pdf`, `doc`, `docx`, `xls`, `xlsx`, `ppt`, `pptx`, `txt`, `zip`, `rar`, `jpg`, `jpeg`, `png`, `webp`, `mp4`, `mov`, plus the aliases `gambar`/`image`/`foto`, `dokumen`/`document`, `excel`, `word`, `video`, `audio`, `arsip`. Results are capped at the 10 most recent per reply (the total is still reported), and search results stay valid for ± 3 minutes.

- A company reply accepts a number (`1`), the full name, the slug, or the short name.
- A folder reply accepts a **category number** (`1`), a **subfolder number** (`1/1`), a **folder name** (`Keuangan/2026`), or a combination of both.
- If the user does not reply within `session_timeout_seconds` (default 60 seconds) or replies `skip` / `-`, the file is stored under its **original name**.
- If the user does not pick a company/folder before the timeout, the session is cancelled and the temporary file is deleted.
- Files larger than `max_file_size_mb` (default 50 MB) are rejected with a clear message.
- Sending a new file while a session is pending automatically replaces the old session.

---

## Prerequisites

| Component | Recommended version | Notes |
|---|---|---|
| Node.js | ≥ 20 (tested on 25) | npm ≥ 10 |
| Python | ≥ 3.11 (tested on 3.14) | `python3 -m venv` available |
| MySQL | 8.x / 9.x | `utf8mb4` charset |
| Git | latest | for cloning |

The **Lexend** font is loaded via Google Fonts (`<link>` in `index.html`); **JetBrains Mono**
(for tree lines only) comes from `@fontsource-variable` (no CDN for the mono font).

---

## Installation

### 1. Clone

```bash
git clone https://github.com/alifibn/WArsip.git
cd WArsip
```

### 2. Prepare MySQL

```bash
# macOS (Homebrew) — if MySQL is not running yet
brew services start mysql

# Create the database + all tables
mysql -u root -p < database/schema.sql
```

The schema creates the `warsip` database (utf8mb4) and 12 tables: `companies`,
`categories`, `folders`, `files`, `activities`, `whatsapp_chats`, `whatsapp_messages`,
`settings`, `users`, `user_company_access`, `company_whatsapp_whitelist`,
`user_whatsapp_numbers`. The script is **idempotent** (no `DROP TABLE`), so it is safe to
re-import after a code update — archive data, accounts, & chat history are preserved.

> For older databases (legacy `wa_chats`/`wa_messages` tables) run `cd backend && npm run migrate` — the new tables are created and all legacy history is copied without deleting data.

### 3. Python Microservice (port 4444)

```bash
cd python-service
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env            # match PYTHON_SERVICE_KEY with the backend
uvicorn app.main:app --host 127.0.0.1 --port 4444
```

Check: `curl http://127.0.0.1:4444/health`

### 4. Backend Node.js (port 3333)

```bash
# new terminal
cd backend
cp .env.example .env            # fill in ADMIN_PASSWORD, JWT_SECRET, MySQL credentials, service key
npm install
npm run seed                    # recommended: dummy data + physical files + thumbnails
npm run migrate                 # ensure chat history tables + migrate wa_* → whatsapp_* (safe to re-run)
npm run verify:whatsapp         # test chat history persistence & deduplication (no QR scan needed)
npm run verify:search           # test /cari, file re-send & their persistence (no QR scan needed)
npm run verify:access           # test RBAC, WhatsApp whitelist & multi-number accounts (read-only)
npm run verify:wa-lid           # test bot access for LID JID senders (whitelist regression)
npm run dev                     # http://127.0.0.1:3333
```

Check: `curl http://127.0.0.1:3333/api/health`

> `npm run seed` requires the Python microservice to be running so thumbnails & metadata can be generated. Without the Python service the seeder still runs with basic metadata (no thumbnails).

### Bulk import (optional)

To register many files that are **already** copied into `storage/{company_slug}/{category_slug}/…` (for example after a one-off `rsync` of a company archive), use a JSON manifest plus the following script — idempotent, never deletes data:

```bash
cd backend
node src/scripts/importBulkArchive.js --manifest=/path/bulk-import-manifest.json            # record into MySQL
node src/scripts/importBulkArchive.js --manifest=/path/bulk-import-manifest.json --dry-run  # test without writing
# options: --concurrency=3  --skip-thumbnails  --max-python-bytes=20971520  --limit=50
```

The script creates companies/categories that do not exist yet, calls the Python microservice for metadata + thumbnails, and skips files that are already recorded (`inserted=0 skipped=N` when re-run).

For production: `NODE_ENV=production npm start`, and generate an admin password hash:

```bash
npm run hash-password -- "your-password"
# copy the result into ADMIN_PASSWORD_HASH in backend/.env
```

### 5. Frontend React (port 8888)

```bash
# new terminal
cd frontend
cp .env.example .env            # optional for local development
npm install
npm run dev                     # http://localhost:8888
```

Log in with `ADMIN_USERNAME` / `ADMIN_PASSWORD` from `backend/.env` (bootstrap values). After the first login the active account is stored in the `users` table (MySQL) — the password can be changed from the **top-right profile menu → Account Settings** without restarting the server. Regular User accounts are created by an Admin through **Settings → User Management**; both roles use the same login page.

Vite proxies `/api` and `/socket.io` to `http://127.0.0.1:3333`, so the frontend never needs to know the backend port.

Production build: `npm run build` (output in `frontend/dist`).

---

## `.env` Configuration

### `backend/.env`

| Variable | Default | Description |
|---|---|---|
| `HOST` / `PORT` | `127.0.0.1` / `3333` | Backend address |
| `CLIENT_ORIGIN` | `http://localhost:8888` | Origin allowed by CORS |
| `ADMIN_USERNAME` | `admin` | Initial admin username (bootstrap for the `users` table, used when creating the first admin account) |
| `ADMIN_PASSWORD` | — | Initial admin password — bcrypt-hashed and copied into the `users` table while the table is empty |
| `ADMIN_PASSWORD_HASH` | — | Optional; initial bcrypt hash — when set it replaces `ADMIN_PASSWORD` during bootstrap |
| `PRIMARY_WHATSAPP_NUMBER` | — | Optional. Admin's primary number (bot Super Admin + default whitelist for the primary company). Deliberately not hardcoded in the repo; set your own number in `.env`. Leave empty to disable this special feature |
| `JWT_SECRET` | — | Required, ≥ 32 characters when `NODE_ENV=production` |
| `JWT_EXPIRES_IN` | `7d` | Session lifetime |
| `COOKIE_SECURE` | `false` | Set to `true` when served over HTTPS |
| `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` | `127.0.0.1` / `3306` / `root` / *(empty)* / `warsip` | MySQL connection |
| `PYTHON_SERVICE_URL` | `http://127.0.0.1:4444` | Python microservice address |
| `PYTHON_SERVICE_KEY` | — | Must match `python-service/.env` |
| `STORAGE_ROOT` | `../storage` | Relative to `backend/` |
| `WHATSAPP_AUTH_DIR` | `./auth_info` | Baileys session folder (gitignored) |
| `BOT_MAX_FILE_SIZE_MB` / `BOT_SESSION_TIMEOUT_SECONDS` | `50` / `60` | Initial bot values (editable from the Settings page) |

### `python-service/.env`

| Variable | Default | Description |
|---|---|---|
| `PYTHON_SERVICE_HOST` / `PYTHON_SERVICE_PORT` | `127.0.0.1` / `4444` | Service address |
| `PYTHON_SERVICE_KEY` | — | Shared key (`X-Service-Key`) |
| `STORAGE_ROOT` | `../storage` | Storage root |
| `THUMBNAIL_MAX_WIDTH` / `THUMBNAIL_QUALITY` | `720` / `82` | JPEG thumbnail quality |

### `frontend/.env`

| Variable | Default | Description |
|---|---|---|
| `VITE_API_BASE_URL` | `/api` | API base path (uses the Vite proxy) |
| `VITE_PROXY_TARGET` | `http://127.0.0.1:3333` | Dev proxy target |
| `VITE_SOCKET_URL` | `window.location.origin` | Optional; Socket.IO address when not going through the proxy |

---

## Dummy Data (Seeder)

`backend/src/db/seed.js` creates realistic data so the dashboard feels "alive" right after cloning:

- **2 default companies**:
  1. **PT. Ayalna Inovasi Group** — 5 categories (Keuangan, HR & Legal, Proyek, Desain & Media, Dokumen Pribadi), 16 folders, 66 files.
  2. **PT. Ayalna Inovasi Development** — 5 categories (Keuangan, Legal & Kontrak, Produk & Teknologi, Desain & Media, SDM), 18 folders, 47 files.
- A total of **10 categories**, **34 folders/subfolders**, and **113 dummy files** spread across the last 12 months: multi-page PDFs, DOCX, XLSX, PPTX, ZIP, CSV, JSON, MD, and 19 abstract PNG images — all **real physical files** under `storage/{company_slug}/{category_slug}/...` with checksums, metadata, and JPEG thumbnails generated by the Python microservice.
- **2 demo WhatsApp chats** (Rina Kusuma, Dimas Pratama) containing archived-file history, `/folders` conversations, and bot replies.
- **± 115 activities** (dashboard & WhatsApp uploads) for the "Recent Activity" feed.
- Default bot settings and an admin account in the `users` table (bootstrapped from `.env`), complete with the Admin's primary WhatsApp number in `user_whatsapp_numbers` and a default whitelist entry for the primary company in `company_whatsapp_whitelist` (both idempotent).

```bash
cd backend
npm run seed
```

> **Caution:** the seeder empties (TRUNCATE) the archive tables **including `users`** and wipes the contents of `storage/` (except `.gitkeep`). Do not run it against important data.
>
> **WhatsApp chat history is NOT deleted by the seeder.** `whatsapp_chats` & `whatsapp_messages` are excluded from TRUNCATE; when history already exists, the demo conversations are skipped so real conversations remain intact.

---

## Project Structure

```
WArsip/
├── backend/                     # Node.js (ESM) — Fastify 5 + Baileys 7
│   ├── src/
│   │   ├── config/env.js        # .env parsing & validation
│   │   ├── db/pool.js           # mysql2 pool + query/execute helpers
│   │   ├── db/migrate.js        # ensures chat history schema + wa_* migration (npm run migrate)
│   │   ├── db/seed.js           # dummy data seeder (npm run seed)
│   │   ├── db/seedDevData.js    # dataset for PT. Ayalna Inovasi Development
│   │   ├── db/seedContent.js    # PNG/PDF/DOCX/XLSX/PPTX/ZIP generator
│   │   ├── scripts/verifyWhatsAppHistory.js  # chat persistence & dedupe test (npm run verify:whatsapp)
│   │   ├── scripts/verifySearchCommand.js    # /cari + file re-send + persistence test (npm run verify:search)
│   │   ├── scripts/verifyAccessControl.js    # RBAC, WA whitelist & multi-number test (npm run verify:access)
│   │   ├── scripts/verifyWhatsappLidAccess.js  # bot access test for LID JID senders (npm run verify:wa-lid)
│   │   ├── scripts/importBulkArchive.js      # bulk archive import from a JSON manifest (idempotent, --dry-run)
│   │   ├── scripts/desktopDbInit.js          # desktop Local Mode: create database + apply schema.sql (idempotent)
│   │   ├── plugins/auth.js      # JWT HttpOnly cookie + authenticate + requireAdmin
│   │   ├── realtime/socket.js   # Socket.IO + handshake authentication
│   │   ├── routes/              # auth, account, admin, companies, dashboard,
│   │   │                        # categories, folders, tree, files, activities,
│   │   │                        # whatsapp, settings, system
│   │   ├── services/
│   │   │   ├── companyService.js     # companies (physical folder slug, CRUD)
│   │   │   ├── folderService.js      # categories & folders (rename/move synced with disk)
│   │   │   ├── fileService.js        # ingest, rename, move, delete
│   │   │   ├── fileSearchService.js  # `/cari` archive search (parser + prepared queries)
│   │   │   ├── treeService.js        # company → category → folder → file tree
│   │   │   ├── adminAuthService.js   # multi-user auth + password change (MySQL + bcrypt)
│   │   │   ├── accessControlService.js  # per-company RBAC, user management, whitelist & multi-number WA
│   │   │   ├── pythonService.js      # Python microservice client
│   │   │   ├── settingsService.js · activityService.js
│   │   │   └── whatsapp/        # waManager (Baileys) · botHandler · botText · waStore
│   │   ├── utils/               # paths (anti path-traversal) · order · slug · phone (WA normalization) · errors · validate
│   │   └── server.js            # Fastify + Socket.IO + WA init entrypoint
│   ├── .env.example
│   └── package.json
├── frontend/                    # React 19 + Vite 8 + Tailwind CSS v4 (JS/JSX)
│   ├── src/
│   │   ├── components/
│   │   │   ├── archive/TreeView.jsx     # DnD wrapper + interactive archive tree
│   │   │   ├── archive/FolderTreeNode.jsx  # RECURSIVE tree node (├── └── │ lines, drag handle, 2× preview)
│   │   │   ├── files/                   # preview, rename, move, hierarchical picker, company switcher
│   │   │   ├── whatsapp/                # ConnectionPanel, ChatWorkspace, MessageBubble
│   │   │   ├── account/                 # WhatsAppNumbersPanel (max. 5 numbers) · WhatsAppOnboardingModal (optional pop-up)
│   │   │   ├── settings/                # UserManager, UserFormModal, CredentialsDialog,
│   │   │   │                            # WhatsAppWhitelistManager, SecurityPanel, etc.
│   │   │   ├── layout/ProfileMenu.jsx   # top-right profile menu (account + logout)
│   │   │   ├── dashboard/ · media/ · documents/ · ui/
│   │   ├── context/             # Theme · Toast · Auth · Realtime (Socket.IO)
│   │   ├── lib/                 # api (axios) · format · hooks · navigation · password
│   │   │                        # clipboard (credential copy) · phone (format & normalization) · whatsappOnboarding
│   │   │                        # treePreferences (localStorage expand/order) · treeOps (pure tree operations)
│   │   ├── pages/               # Login, Dashboard, WhatsApp, Archive, Documents,
│   │   │                        # Media, Upload, Settings, Account, NotFound
│   │   ├── index.css            # Neutral Elegance theme tokens (@theme) + Lexend font
│   │   └── App.jsx              # router + providers (lazy pages)
│   ├── index.html               # Google Fonts Lexend + anti-FOUC theme script
│   ├── .env.example
│   └── vite.config.js           # port 8888 + /api & /socket.io proxy
├── python-service/              # FastAPI — metadata & thumbnails
│   ├── app/main.py              # /health, /api/process
│   ├── app/processors.py        # images · PDF (PyMuPDF) · OOXML · text · ZIP
│   ├── requirements.txt
│   └── .env.example
├── desktop/                     # Electron desktop app (macOS .dmg + Windows .exe)
│   ├── main.js                  # main process: windows, native menu, splash, IPC, hybrid mode
│   ├── preload.cjs              # sandboxed contextBridge API (setup / error pages only)
│   ├── lib/config.js            # userData/config.json + password encryption (safeStorage)
│   ├── lib/localServer.js       # static frontend + /api & /socket.io proxy for Local Mode
│   ├── lib/backend.js           # spawn bundled backend (Electron as Node) + health checks
│   ├── lib/remote.js            # remote server URL validation (GET {url}/api/health)
│   ├── setup.html · setup.css · setup.js   # connection mode chooser (Local MySQL / Remote Server)
│   ├── splash.html · error.html # Neutral Elegance splash screen & offline screen
│   ├── build/                   # icon.png (1024²) · icon.icns · icon.ico · icon.svg
│   ├── electron-builder.yml     # dmg (arm64 + x64) + nsis targets, extraResources
│   └── package.json
├── .github/workflows/release-desktop.yml  # CI: build & publish .dmg/.exe on v* tags
├── package.json                 # root helper scripts (desktop:dev · desktop:build:mac/win)
├── database/schema.sql          # full MySQL schema (12 tables, idempotent, no DROP)
├── storage/                     # (gitignored) physical archive + .thumbnails + .inbox
├── .gitignore
├── LICENSE
└── README.md
```

### REST API Summary

Every endpoint requires a session except `GET /api/health` and `POST /api/auth/login`.
Endpoints marked **Admin** reject `role = 'user'` with `403`; data endpoints filter rows
according to the allowed company scope.

| Method & Path | Description |
|---|---|
| `GET /api/health` | Public health check |
| `POST /api/auth/login` · `POST /api/auth/logout` · `GET /api/auth/me` · `PATCH /api/auth/password` | Multi-user login (admin & regular user), session check, logout, and changing your own password |
| `GET/POST /api/account/whatsapp-numbers` · `DELETE /api/account/whatsapp-numbers/:id` | WhatsApp numbers owned by your own account (max. 5 numbers; unique across accounts) |
| `GET/POST /api/admin/users` · `GET/PUT/DELETE /api/admin/users/:id` | **Admin** — user management (role, active status, password, `companyIds` checklist, WhatsApp numbers) |
| `GET/POST /api/admin/whatsapp-whitelist` · `DELETE /api/admin/whatsapp-whitelist/:id` | **Admin** — per-company WhatsApp number whitelist (`?companyId=` filter) |
| `GET/POST /api/companies` · `GET/PATCH/DELETE /api/companies/:id` | Company CRUD (top level of the archive) |
| `PUT /api/companies/reorder` | Save the custom company order (`{ orderedIds }` or `{ items: [{ id, sort_order }] }`) |
| `GET /api/dashboard?companyId=` | Statistics, 12-month chart, category distribution, latest files & activity |
| `GET/POST /api/categories` · `PATCH/DELETE /api/categories/:id` | Category CRUD (`companyId` required on create; `?companyId=` filter) |
| `PUT /api/categories/reorder` | Save category order within one company (single company required) |
| `GET/POST /api/folders` · `PATCH/DELETE /api/folders/:id` | Folder CRUD + move (`targetCategoryId`, `targetParentId`, cross-company; rejects circular references) |
| `PUT /api/folders/reorder` | Save sibling order of folders/subfolders at any level (`category_id` + `parent_id` must match) |
| `GET /api/tree?companyId=` | Company → category → folder → file tree + size aggregates |
| `GET /api/files` | File list (filters: `companyId`, `kind`, `categoryId`, `extension`, `from`, `to`, `search`, `sort`, pagination) |
| `GET /api/files/:id` · `/download` · `/preview` · `/thumbnail` · `/text` | Detail, download, inline preview (Range), thumbnail, text excerpt |
| `POST /api/files/upload` | Multipart upload (`file`, `companyId`, `categoryId`, `folderId?`, `name?`) |
| `PUT /api/files/:id/move` | Move a file to a destination folder/subfolder (`{ target_folder_id }`, or `target_folder_id: null` + `target_category_id`) — synced to disk + MySQL |
| `PATCH /api/files/:id` · `DELETE /api/files/:id` | Rename / move / delete |
| `GET /api/activities` | Activity feed |
| `GET /api/whatsapp/status` · `POST /api/whatsapp/connect` · `POST /api/whatsapp/logout` | **Admin** — connection & QR |
| `GET /api/whatsapp/chats` · `/chats/:id/messages` · `/messages/:id/media` | **Admin** — chat history & media |
| `POST /api/whatsapp/messages/:id/archive` | **Admin** — re-archive media from a chat (`companyId`, `categoryId`, `folderId?`) |
| `GET/PUT /api/settings` · `PUT /api/settings/password` | **Admin** — bot settings & password change |
| `GET /api/system/status` | **Admin** — MySQL, Python service, storage, WhatsApp, and runtime status |

**Socket.IO events:** `whatsapp:status`, `whatsapp:message`, `whatsapp:message:updated`, `archive:updated`, `activity:new`.

---

## Production Deployment (Subpath)

WArsip can also run under a **subpath** — a live example: **`https://ayalna.cloud/app/warsip`** (backend `127.0.0.1:3333`, python `127.0.0.1:4444`, PM2 `warsip-backend` + `warsip-python`).

1. **Build the frontend with the subpath base** — create `frontend/.env.production` (gitignored, example values in `frontend/.env.example`) and build:

   ```bash
   cd frontend && npm run build     # base /app/warsip/ , API /app/warsip/api , socket /app/warsip/socket.io
   ```

   Related variables: `VITE_BASE_PATH` (Vite `base` + `BrowserRouter` basename), `VITE_API_BASE_URL`, `VITE_SOCKET_PATH`, `VITE_SOCKET_URL` (optional).

2. **Production backend `.env`** — in addition to the MySQL/JWT credentials:

   ```ini
   NODE_ENV=production
   CLIENT_ORIGIN=https://example.com,https://www.example.com
   TRUST_PROXY=true
   API_BASE_PATH=/app/warsip/api      # thumbnail/preview/download URLs sent to the frontend
   COOKIE_SECURE=true
   ```

3. **Nginx (Cloudflare active → HTTP/Flexible origin)** — routing in a single snippet:

   ```nginx
   location = /            { return 301 https://example.com/; }          # root domain → main site
   location = /app/warsip  { return 301 /app/warsip/; }
   location /app/warsip/   { alias /var/www/example.com/app/warsip/frontend/dist/;
                             try_files $uri $uri/ /app/warsip/index.html; expires -1; }
   location /app/warsip/api/ {
       proxy_pass http://127.0.0.1:3333/api/;   # trailing /api/ is required
       proxy_set_header Host $host;
       proxy_set_header X-Real-IP $remote_addr;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_set_header X-Forwarded-Proto $scheme;
       proxy_request_buffering off; client_max_body_size 100M;
   }
   location /app/warsip/socket.io/ {
       proxy_pass http://127.0.0.1:3333/socket.io/;
       proxy_http_version 1.1;
       proxy_set_header Upgrade $http_upgrade;
       proxy_set_header Connection "upgrade";
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_read_timeout 86400;
   }
   ```

4. **PM2**: `warsip-backend` (`node src/server.js`) and `warsip-python` (`venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 4444 --interpreter venv/bin/python`), then `pm2 save`.

5. **Releasing updates without losing data** — `rsync` the source + `dist/` into the application directory with `--exclude` for `node_modules`, `.env*`, `storage/`, `auth_info*`, `.wwebjs_auth*`, then run the additive migrations:

   ```bash
   # on the server, inside backend/
   npm install --omit=dev     # only when package.json changed
   npm run migrate           # CREATE TABLE IF NOT EXISTS + ADD COLUMN/INDEX when missing
   pm2 restart warsip-backend # startup also runs the same idempotent migrations
   ```

   All migrations are **non-destructive**: no `DROP TABLE`, `TRUNCATE`, or dummy data seeder in production — companies, archive files, WhatsApp sessions, and chat history stay intact. Production `.env`, `storage/`, and `auth_info/` are never overwritten.

> Operational deployment notes (server paths, which credentials are used, TLS certificates, troubleshooting) live separately in the operator's internal notes — they are not published in this repository.

---

## Desktop App (macOS & Windows)

WArsip is also available as a native desktop app (Electron) for **macOS (`.dmg`)** and **Windows (`.exe` NSIS installer)**.

### Download

1. Open the **[GitHub Releases](https://github.com/alifibn/WArsip/releases)** page and pick the latest release (currently **`v1.1.3`**).
2. Download the installer for your platform:
   - macOS (Apple Silicon / Intel): `WArsip-<version>-mac-arm64.dmg` or `WArsip-<version>-mac-x64.dmg`
   - Windows (x64): `WArsip-Setup-<version>.exe`
3. Install like any other app. The builds are **ad-hoc signed, not notarized**:
   - Windows: on the SmartScreen prompt choose **More info → Run anyway**.
   - macOS: drag `WArsip.app` into **Applications**, then see the note below if Gatekeeper complains.

> **macOS Users:** Because this open-source build is not notarized with a paid Apple Developer ID, run the following command in Terminal after dragging `WArsip.app` to Applications if Gatekeeper shows a "damaged" warning:
>
> ```bash
> xattr -cr /Applications/WArsip.app
> ```
>
> Alternatively, right-click the app → **Open**, or allow it in *System Settings → Privacy & Security*.

The desktop app keeps the same **Neutral Elegance** look, **Lexend** typography, **Light & Dark Mode**, and responsive layout as the web version (default window `1280 × 800`, minimum `960 × 640`, resizable to full screen).

### Hybrid Mode — two ways to connect

On first launch (and anytime via the **Connection** menu → *Ganti Mode Koneksi…*) you choose how the app talks to WArsip:

| Mode | What it does |
|---|---|
| **Local Mode** *(default)* | Runs the WArsip backend on your own computer. Fill in a short MySQL form (**Host, Port, User, Password, Database Name**) plus the initial admin account; the app creates the database (idempotent schema, never drops existing tables) and starts the bundled backend on `http://localhost:3333`. Storage, WhatsApp sessions, and logs are kept inside the app's `userData` folder. |
| **Remote Server Mode** | Connect to a WArsip server that is already running. Enter the generic URL of your server (for example `https://your-server.com/warsip`); the app validates the connection via `GET {URL}/api/health` before loading the login page, and remembers the address for the next launch. |

Notes:

- Configuration lives in `userData/config.json` (`~/Library/Application Support/WArsip` on macOS, `%APPDATA%/WArsip` on Windows); passwords are encrypted with the OS keychain (Keychain / DPAPI) through Electron `safeStorage`.
- The desktop window uses `contextIsolation: true`, `nodeIntegration: false`, and a sandboxed preload script. External links (`target="_blank"`) open in the system browser.
- The Python microservice (thumbnails/metadata) is optional; Local Mode works without it.
- The desktop build is completely separate from the web build: `frontend/` still builds to `dist/` with the production base path, and `backend/` is unchanged for browser deployments.

### Build from source

```bash
# run the app locally (builds the desktop frontend, then starts Electron)
npm run desktop:dev

# build installers locally
npm run desktop:build:mac    # → release/*.dmg
npm run desktop:build:win    # → release/*.exe (run on Windows)
```

Releases are automated: pushing a version tag (`v1.0.0`, `v1.1.3`, …) triggers `.github/workflows/release-desktop.yml`, which builds both platforms (`macos-15` for `.dmg`, `windows-latest` for `.exe`) in parallel and uploads every installer to a **single GitHub Release** page.

---

## Security Notes

- **No hardcoded credentials.** All secrets live only in `.env` (gitignored); `.env.example` contains placeholders.
- **Passwords in the database.** bcrypt hashes are stored in the `users` table (MySQL); `.env` only holds bootstrap values. Change passwords via `/account` (`PATCH /api/auth/password`) or `PUT /api/settings/password`: the current password is verified with `bcrypt.compare`, the new password must be at least 8 characters, and it is stored with `bcrypt.hash` — effective immediately, without a restart and without touching `.env`.
- **RBAC enforced on the server.** Every route uses access scoping (`getRequestScope` / `assertCompanyAccess`); data for companies outside your permissions is never sent to the client, and direct requests to a forbidden company ID return `403`. Admin endpoints use the `requireAdmin` hook; role, active status, and company membership are re-read from MySQL on every request so revoked access takes effect immediately.
- **Trusted WhatsApp numbers only.** The bot only serves numbers registered in a company whitelist or on an active account's `user_whatsapp_numbers`; attempts from unknown numbers grant no access and are recorded in the chat history for auditing.
- **Random passwords for new users.** The generator uses `crypto.getRandomValues` (not `Math.random()`), at least 8 characters, and the result is shown only once in the credentials dialog (never re-sent through the API).
- **Path traversal guard.** Every category/folder/file name passes through `sanitizeName()` (rejecting `/ \ : * ? " < > |`, `..`, control characters, and reserved Windows names). Every absolute path is verified to be inside `STORAGE_ROOT` before being touched — in both the backend and the Python microservice (`safe_resolve`).
- **SQL prepared statements.** All queries use `?` placeholders; `LIKE` wildcards are escaped; `ORDER BY` is taken from a fixed whitelist.
- **Strict auth.** JWT HttpOnly cookie (`SameSite=Lax`), login rate limit (15/minute), and the Socket.IO handshake verifies the same JWT.
- **Safe uploads.** Extensions are limited to `[a-z0-9]{1,10}`, file names are sanitized, the `max_file_size_mb` limit is enforced on the multipart stream (HTTP 413), and temporary files are deleted on failure.
- **File security headers.** `X-Content-Type-Options: nosniff`, `Content-Disposition` with RFC 5987 encoding, private `Cache-Control` for archive files.
- **Gitignored sensitive folders:** `backend/.env`, `frontend/.env.production`, all `.env.*` variants, `backend/auth_info*` (WhatsApp session), `storage/*` (real archive), `node_modules`, `.venv`, plus internal operator notes that are kept locally only.
- **Python microservice** listens on `127.0.0.1` only and requires the `X-Service-Key` header.

---

## Contributing

WArsip is open to collaboration. Contributions of any kind — bug reports, feature
requests, documentation fixes, and Pull Requests — are warmly welcome. Before you start,
please read:

- **[`CONTRIBUTING.md`](CONTRIBUTING.md)** — the full guide: local development setup
  (frontend `8888`, backend `3333`, Python microservice `4444`, MySQL), code conventions
  (React Vite plain JS/JSX, no TypeScript; Lexend font + Neutral Elegance Light/Dark;
  Fastify with prepared statements & anti path traversal validation), the Git workflow
  (Conventional Commits), and the security rules you must follow before committing.
- **[`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)** — community behavior standards
  (Contributor Covenant v2.1) and how to report violations.

Issue and Pull Request templates are available in the [`.github/`](.github/) folder and
will appear automatically when you open a new issue or PR.

---

## License

[MIT](./LICENSE) © 2026 alifibn
