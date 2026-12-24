# WArsip

> Sistem manajemen arsip dokumen & media lokal yang terintegrasi langsung dengan **WhatsApp Web (scan QR)**, dilengkapi visualisasi *tree* folder bergaya perintah `tree` macOS/Linux dan dashboard analitik bertema **Neutral Elegance**.

**React (Vite) · Fastify · Baileys · Socket.IO · MySQL · FastAPI**

Frontend `localhost:8888` · Backend `localhost:3333` · Python service `localhost:4444`

---

## Daftar Isi

- [Fitur Unggulan](#fitur-unggulan)
- [Arsitektur Sistem](#arsitektur-sistem)
- [Perintah Bot WhatsApp](#perintah-bot-whatsapp)
- [Prasyarat](#prasyarat)
- [Instalasi](#instalasi)
- [Konfigurasi `.env`](#konfigurasi-env)
- [Data Dummy (Seeder)](#data-dummy-seeder)
- [Struktur Proyek](#struktur-proyek)
- [Catatan Keamanan](#catatan-keamanan)
- [Dokumentasi Obsidian](#dokumentasi-obsidian)

---

## Fitur Unggulan

### 1. Arsip Folder Tree (`tree` / `pwd` style)

Struktur **Kategori → Folder → Subfolder → File** dirender dengan garis penghubung presisi (`├──`, `└──`, `│`) menggunakan font monospace, lengkap dengan:

- Expand / collapse per cabang, "Perluas semua" & "Ciutkan semua".
- Jumlah file dan total ukuran pada setiap node (termasuk turunan).
- Pencarian instan yang otomatis membuka cabang yang cocok.
- Aksi cepat di setiap node: buat subfolder, ganti nama, pindahkan, preview, unduh, hapus.
- Panel detail node (path, dimensi, jumlah halaman, cuplikan teks, sumber arsip).

### 2. Integrasi WhatsApp Web via QR Code

- Status real-time via Socket.IO: **Disconnected → Connecting → Menunggu Scan QR → Connected**.
- QR Code dibuat di backend (Baileys) dan dikirim ke dashboard sebagai gambar — tidak perlu browser headless.
- Alur arsip interaktif: kirim file → bot menampilkan daftar kategori bernomor + tree → balas nomor/jalur folder → bot menanyakan nama file → `skip` / `-` / tanpa balasan (timeout) → file disimpan dengan nama asli.
- Halaman **Chat**: daftar percakapan, isi pesan real-time, preview media, dan tombol **Arsipkan** untuk menyalin media dari riwayat chat ke folder arsip mana pun.
- Sesi login tersimpan di `backend/auth_info/` (gitignored) dan otomatis dipulihkan saat server start.

### 3. Dashboard Analitik

- Kartu ringkasan: total file, kategori & folder, ruang penyimpanan, status bot WhatsApp.
- Grafik pertumbuhan arsip 12 bulan (Recharts) dengan toggle **Jumlah file / Ukuran**.
- Distribusi kategori dan jejak aktivitas terbaru (upload dashboard, WhatsApp, rename, move, delete, pembuatan folder/kategori).
- Semua kartu & feed diperbarui real-time lewat Socket.IO.

### 4. Pustaka Dokumen & Media

- **Daftar Dokumen**: tabel dengan pencarian, filter kategori, ekstensi, rentang tanggal, pengurutan, paginasi, preview cepat, unduh, rename, pindah, hapus.
- **Gambar & Media**: galeri masonry dengan thumbnail hasil microservice Python, lightbox layar penuh (navigasi keyboard ←/→/Esc), info dimensi & ukuran.
- Preview inline untuk gambar, PDF (iframe), video, audio, dan file teks (cuplikan 200 KB pertama).

### 5. Upload Langsung dari Dashboard

- Area drag-and-drop multi-file dengan progress bar per file dan total.
- Pilih kategori & subfolder tujuan; **buat folder baru langsung dari halaman upload**.
- Input nama file kustom (opsional) — ekstensi asli dipertahankan otomatis.
- Duplikat nama otomatis diberi akhiran `(2)`, `(3)`, dst.

### 6. Neutral Elegance UI

- **Light Mode**: off-white hangat `#FAF9F7`, kartu `#FFFFFF`, border `#E5E2DC`, teks `#1C1B18`, aksen sage/emerald `#1F3A34 → #2E564B`.
- **Dark Mode**: obsidian `#111110`, kartu `#191917`, border `#2A2926`, teks ivory `#F2F0EB`, aksen `#2A5448 → #1D2926`.
- Tema diterapkan sebelum paint (tanpa kedipan), tersimpan di `localStorage`.
- Font **Plus Jakarta Sans** (UI) + **JetBrains Mono** (path, ukuran file, tree).
- Skeleton loading, toast minimalis, sidebar collapsible, modal & konfirmasi yang tenang.

### 7. Autentikasi Single Admin

- Satu akun admin dari `.env` — tanpa registrasi publik.
- Password di-hash dengan **bcrypt** (atau `ADMIN_PASSWORD_HASH` untuk produksi).
- Sesi **JWT HttpOnly cookie** (`SameSite=Lax`), rate limit login, seluruh endpoint `/api/*` (kecuali `/api/health` dan `/api/auth/login`) terlindungi.

---

## Arsitektur Sistem

```
Browser — localhost:8888
  React 19 (Vite, JSX) · Tailwind CSS v4 · Lucide · Recharts · Socket.IO
        │ REST /api (proxy Vite)                     │ WebSocket /socket.io
        ▼                                            ▼
Backend — localhost:3333
  Fastify 5 · @fastify/{jwt,cookie,cors,multipart,rate-limit}
  ├── routes/    auth · dashboard · categories · folders · tree · files
  │              activities · whatsapp · settings · system
  ├── services/  folderService · fileService · treeService · pythonService
  └── services/whatsapp/  waManager (Baileys v7) · botHandler · waStore
        │ mysql2 pool              │ HTTP + X-Service-Key      │ Baileys (QR)
        ▼                          ▼                           ▼
   MySQL 8/9 (db: warsip)    Python :4444                WhatsApp Web
   7 tabel InnoDB            FastAPI · PyMuPDF · Pillow   (scan QR dari ponsel)
        │                          │
        └────────────┬─────────────┘
                     ▼
   storage/ (local filesystem)
   ├── <Kategori>/<Folder>/.../<file>   arsip fisik, sinkron dengan DB
   ├── .thumbnails/<uuid>.jpg           thumbnail JPEG
   └── .inbox/                          file sementara (upload / WA)
```

**Alur pengarsipan (dashboard maupun WhatsApp):**

1. File masuk ke `storage/.inbox/` sebagai file sementara.
2. Backend memvalidasi tujuan (kategori/folder), sanitasi nama, dan memindahkan file ke path hierarki.
3. Microservice Python mengekstrak metadata (ukuran, MIME, dimensi, jumlah halaman, cuplikan teks) dan membuat thumbnail JPEG.
4. MySQL mencatat metadata (`files`), aktivitas (`activities`), dan pesan WhatsApp (`wa_messages`).
5. Socket.IO menyiarkan `archive:updated` / `whatsapp:message` → dashboard dan chat terbarui tanpa refresh.

**Path hierarki tidak disimpan ganda di database.** Path diturunkan dari relasi `categories` + `folders (parent_id)` — rename/move cukup memperbarui nama/parent dan seluruh `relative_path` turunannya.

### Skema Database

| Tabel | Fungsi |
|---|---|
| `categories` | Kategori utama (level teratas arsip) |
| `folders` | Folder & subfolder bertingkat (`parent_id` NULL = root kategori) |
| `files` | Metadata file: uuid, path relatif, MIME, kind, ukuran, checksum, dimensi, halaman, thumbnail, excerpt, `meta` JSON, sumber, pengirim WA |
| `activities` | Jejak aktivitas untuk feed dashboard |
| `wa_chats` | Daftar chat WhatsApp (jid, nama, telepon, pesan terakhir) |
| `wa_messages` | Riwayat pesan masuk/keluar + media + relasi ke file arsip |
| `settings` | Key-value: nama bot, pesan sambutan, timeout sesi, batas ukuran file |

---

## Perintah Bot WhatsApp

Kirim file apa pun (PDF, DOCX, XLSX, PPTX, gambar, video, audio, ZIP) ke nomor bot. Bot membalas daftar kategori + struktur folder bernomor, lalu menanyakan nama file.

| Perintah | Fungsi |
|---|---|
| `/newcategory <NamaKategori>` | Membuat kategori utama baru di database & folder server |
| `/newfolder <Kategori>/<Subfolder>` | Membuat subfolder bertingkat (mis. `/newfolder Keuangan/2026/Pajak`) |
| `/folders` | Menampilkan struktur kategori & folder dengan garis `tree` di chat |
| `/help` | Panduan singkat |
| `/cancel` | Membatalkan sesi arsip yang sedang berjalan (atau balas `batal`) |

Contoh alur interaktif:

```
User  : [mengirim file Laporan.pdf]
Bot   : Pilih folder tujuan dengan membalas nomor kategori atau jalurnya.
        1. Keuangan
        ├── 2025
        └── 2026
            ├── Laporan Bulanan
            └── Pajak
        2. HR & Legal
        ...
User  : 1/2026/Laporan Bulanan
Bot   : Mau disimpan dengan nama apa? Balas nama baru, atau "skip" / "-".
User  : Laporan Desember 2026
Bot   : File berhasil diarsipkan.
        Path   : /Keuangan/2026/Laporan Bulanan/Laporan Desember 2026.pdf
        Ukuran : 132,4 KB
```

- Balasan folder menerima **nomor kategori** (`1`), **nomor subfolder** (`1/1`), **nama folder** (`Keuangan/2026`), atau kombinasi keduanya.
- Jika user tidak membalas dalam `session_timeout_seconds` (default 60 detik) atau membalas `skip` / `-`, file disimpan dengan **nama asli**.
- Jika user tidak memilih folder sampai timeout, sesi dibatalkan dan file sementara dihapus.
- File melebihi `max_file_size_mb` (default 50 MB) ditolak dengan pesan yang jelas.
- Mengirim file baru saat ada sesi tertunda otomatis menggantikan sesi lama.

---

## Prasyarat

| Komponen | Versi disarankan | Catatan |
|---|---|---|
| Node.js | ≥ 20 (diuji di 25) | npm ≥ 10 |
| Python | ≥ 3.11 (diuji di 3.14) | `python3 -m venv` tersedia |
| MySQL | 8.x / 9.x | charset `utf8mb4` |
| Git | terbaru | untuk clone |

Font **Plus Jakarta Sans** & **JetBrains Mono** dimuat otomatis via `@fontsource-variable` (tanpa CDN).

---

## Instalasi

### 1. Clone

```bash
git clone https://github.com/alifibn/WArsip.git
cd WArsip
```

### 2. Siapkan MySQL

```bash
# macOS (Homebrew) — jika belum berjalan
brew services start mysql

# Buat database + seluruh tabel
mysql -u root -p < database/schema.sql
```

Skema membuat database `warsip` (utf8mb4) dan 7 tabel: `categories`, `folders`, `files`, `activities`, `wa_chats`, `wa_messages`, `settings`.

### 3. Microservice Python (port 4444)

```bash
cd python-service
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env            # samakan PYTHON_SERVICE_KEY dengan backend
uvicorn app.main:app --host 127.0.0.1 --port 4444
```

Cek: `curl http://127.0.0.1:4444/health`

### 4. Backend Node.js (port 3333)

```bash
# terminal baru
cd backend
cp .env.example .env            # isi ADMIN_PASSWORD, JWT_SECRET, kredensial MySQL, service key
npm install
npm run seed                    # disarankan: data dummy + file fisik + thumbnail
npm run dev                     # http://127.0.0.1:3333
```

Cek: `curl http://127.0.0.1:3333/api/health`

> `npm run seed` memerlukan microservice Python aktif agar thumbnail & metadata terbentuk. Tanpa Python service, seeder tetap berjalan dengan metadata dasar (tanpa thumbnail).

Untuk produksi: `NODE_ENV=production npm start`, dan buat hash password admin:

```bash
npm run hash-password -- "password-anda"
# salin hasilnya ke ADMIN_PASSWORD_HASH di backend/.env
```

### 5. Frontend React (port 8888)

```bash
# terminal baru
cd frontend
cp .env.example .env            # opsional untuk lokal
npm install
npm run dev                     # http://localhost:8888
```

Login dengan `ADMIN_USERNAME` / `ADMIN_PASSWORD` dari `backend/.env`.

Vite mem-proxy `/api` dan `/socket.io` ke `http://127.0.0.1:3333`, sehingga frontend tidak perlu mengetahui port backend.

Build produksi: `npm run build` (hasil di `frontend/dist`).

---

## Konfigurasi `.env`

### `backend/.env`

| Variabel | Default | Keterangan |
|---|---|---|
| `HOST` / `PORT` | `127.0.0.1` / `3333` | Alamat backend |
| `CLIENT_ORIGIN` | `http://localhost:8888` | Origin yang diizinkan CORS |
| `ADMIN_USERNAME` | `admin` | Username admin tunggal |
| `ADMIN_PASSWORD` | — | Password admin (di-hash bcrypt saat runtime) |
| `ADMIN_PASSWORD_HASH` | — | Opsional; hash bcrypt — jika diisi menggantikan `ADMIN_PASSWORD` |
| `JWT_SECRET` | — | Wajib ≥ 32 karakter saat `NODE_ENV=production` |
| `JWT_EXPIRES_IN` | `7d` | Masa berlaku sesi |
| `COOKIE_SECURE` | `false` | Set `true` bila diakses via HTTPS |
| `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` | `127.0.0.1` / `3306` / `root` / *(kosong)* / `warsip` | Koneksi MySQL |
| `PYTHON_SERVICE_URL` | `http://127.0.0.1:4444` | Alamat microservice Python |
| `PYTHON_SERVICE_KEY` | — | Harus sama dengan `python-service/.env` |
| `STORAGE_ROOT` | `../storage` | Relatif terhadap `backend/` |
| `WHATSAPP_AUTH_DIR` | `./auth_info` | Folder sesi Baileys (gitignored) |
| `BOT_MAX_FILE_SIZE_MB` / `BOT_SESSION_TIMEOUT_SECONDS` | `50` / `60` | Nilai awal bot (dapat diubah dari halaman Pengaturan) |

### `python-service/.env`

| Variabel | Default | Keterangan |
|---|---|---|
| `PYTHON_SERVICE_HOST` / `PYTHON_SERVICE_PORT` | `127.0.0.1` / `4444` | Alamat service |
| `PYTHON_SERVICE_KEY` | — | Shared key (`X-Service-Key`) |
| `STORAGE_ROOT` | `../storage` | Root penyimpanan |
| `THUMBNAIL_MAX_WIDTH` / `THUMBNAIL_QUALITY` | `720` / `82` | Kualitas thumbnail JPEG |

### `frontend/.env`

| Variabel | Default | Keterangan |
|---|---|---|
| `VITE_API_BASE_URL` | `/api` | Base path API (memakai proxy Vite) |
| `VITE_PROXY_TARGET` | `http://127.0.0.1:3333` | Target proxy dev |
| `VITE_SOCKET_URL` | `window.location.origin` | Opsional; alamat Socket.IO jika tidak lewat proxy |

---

## Data Dummy (Seeder)

`backend/src/db/seed.js` membuat data realistis agar dashboard langsung "hidup" setelah clone:

- **5 kategori** (Keuangan, HR & Legal, Proyek, Desain & Media, Dokumen Pribadi) dengan **16 folder/subfolder** bertingkat.
- **66 file dummy** tersebar pada 12 bulan terakhir: PDF multi-halaman, DOCX, XLSX, PPTX, ZIP, CSV, JSON, MD, dan 12 gambar abstrak PNG — semuanya **file fisik nyata** di `storage/` dengan checksum, metadata, dan thumbnail JPEG hasil microservice Python.
- **2 chat WhatsApp demo** (Rina Kusuma, Dimas Pratama) berisi riwayat file terarsip, percakapan `/folders`, dan balasan bot.
- **± 70 aktivitas** (upload dashboard & WhatsApp) untuk feed "Aktivitas Terbaru".
- Pengaturan bot default.

```bash
cd backend
npm run seed
```

> **Perhatian:** seeder mengosongkan (TRUNCATE) seluruh tabel arsip dan menghapus isi `storage/` (kecuali `.gitkeep`). Jangan jalankan pada data penting.

---

## Struktur Proyek

```
WArsip/
├── backend/                     # Node.js (ESM) — Fastify 5 + Baileys 7
│   ├── src/
│   │   ├── config/env.js        # pembacaan & validasi .env
│   │   ├── db/pool.js           # mysql2 pool + helper query/execute
│   │   ├── db/seed.js           # seeder data dummy (npm run seed)
│   │   ├── db/seedContent.js    # generator PNG/PDF/DOCX/XLSX/PPTX/ZIP
│   │   ├── plugins/auth.js      # JWT HttpOnly cookie + bcrypt verify
│   │   ├── realtime/socket.js   # Socket.IO + autentikasi handshake
│   │   ├── routes/              # auth, dashboard, categories, folders, tree,
│   │   │                        # files, activities, whatsapp, settings, system
│   │   ├── services/
│   │   │   ├── folderService.js # kategori & folder (rename/move sinkron disk)
│   │   │   ├── fileService.js   # ingest, rename, move, delete
│   │   │   ├── treeService.js   # pohon arsip + agregat ukuran
│   │   │   ├── pythonService.js # klien microservice Python
│   │   │   ├── settingsService.js · activityService.js
│   │   │   └── whatsapp/        # waManager (Baileys) · botHandler · botText · waStore
│   │   ├── utils/               # paths (anti path-traversal) · errors · validate
│   │   └── server.js            # entrypoint Fastify + Socket.IO + WA init
│   ├── .env.example
│   └── package.json
├── frontend/                    # React 19 + Vite 8 + Tailwind CSS v4 (JS/JSX)
│   ├── src/
│   │   ├── components/
│   │   │   ├── archive/TreeView.jsx     # tree view ├── └── │
│   │   │   ├── files/                   # preview, rename, move, picker, dialog hook
│   │   │   ├── whatsapp/                # ConnectionPanel, ChatWorkspace, MessageBubble
│   │   │   ├── dashboard/ · media/ · documents/ · settings/ · ui/ · layout/
│   │   ├── context/             # Theme · Toast · Auth · Realtime (Socket.IO)
│   │   ├── lib/                 # api (axios) · format · hooks · navigation
│   │   ├── pages/               # Login, Dashboard, WhatsApp, Archive, Documents,
│   │   │                        # Media, Upload, Settings, NotFound
│   │   ├── index.css            # token tema Neutral Elegance (@theme)
│   │   └── App.jsx              # router + provider (lazy pages)
│   ├── index.html               # anti-FOUC theme script
│   ├── .env.example
│   └── vite.config.js           # port 8888 + proxy /api & /socket.io
├── python-service/              # FastAPI — metadata & thumbnail
│   ├── app/main.py              # /health, /api/process
│   ├── app/processors.py        # gambar · PDF (PyMuPDF) · OOXML · teks · ZIP
│   ├── requirements.txt
│   └── .env.example
├── database/schema.sql          # skema MySQL lengkap (7 tabel)
├── docs/obsidian/               # vault dokumentasi (MOC, log, arsitektur, setup)
├── storage/                     # (gitignored) arsip fisik + .thumbnails + .inbox
├── .gitignore
├── LICENSE
└── README.md
```

### Ringkasan REST API

Semua endpoint memerlukan sesi kecuali `GET /api/health` dan `POST /api/auth/login`.

| Method & Path | Keterangan |
|---|---|
| `GET /api/health` | Health check publik |
| `POST /api/auth/login` · `POST /api/auth/logout` · `GET /api/auth/me` | Autentikasi single admin |
| `GET /api/dashboard` | Statistik, grafik 12 bulan, distribusi kategori, file & aktivitas terbaru |
| `GET/POST /api/categories` · `PATCH/DELETE /api/categories/:id` | CRUD kategori |
| `GET/POST /api/folders` · `PATCH/DELETE /api/folders/:id` | CRUD folder + pindah (`targetCategoryId`, `targetParentId`) |
| `GET /api/tree` | Pohon arsip lengkap + agregat ukuran |
| `GET /api/files` | Daftar file (filter `kind`, `categoryId`, `extension`, `from`, `to`, `search`, `sort`, paginasi) |
| `GET /api/files/:id` · `/download` · `/preview` · `/thumbnail` · `/text` | Detail, unduh, preview inline (Range), thumbnail, cuplikan teks |
| `POST /api/files/upload` | Upload multipart (`file`, `categoryId`, `folderId?`, `name?`) |
| `PATCH /api/files/:id` · `DELETE /api/files/:id` | Rename / pindah / hapus |
| `GET /api/activities` | Feed aktivitas |
| `GET /api/whatsapp/status` · `POST /api/whatsapp/connect` · `POST /api/whatsapp/logout` | Koneksi & QR |
| `GET /api/whatsapp/chats` · `/chats/:id/messages` · `/messages/:id/media` | Riwayat chat & media |
| `POST /api/whatsapp/messages/:id/archive` | Arsipkan ulang media dari chat |
| `GET/PUT /api/settings` | Pengaturan bot |
| `GET /api/system/status` | Status MySQL, Python service, storage, WhatsApp, runtime |

**Event Socket.IO:** `whatsapp:status`, `whatsapp:message`, `whatsapp:message:updated`, `archive:updated`, `activity:new`.

---

## Catatan Keamanan

- **Tanpa kredensial hardcode.** Semua rahasia hanya di `.env` (gitignored); `.env.example` berisi placeholder.
- **Path traversal guard.** Setiap nama kategori/folder/file melewati `sanitizeName()` (menolak `/ \ : * ? " < > |`, `..`, karakter kontrol, nama reserved Windows). Setiap path absolut diverifikasi berada di dalam `STORAGE_ROOT` sebelum disentuh — baik di backend maupun microservice Python (`safe_resolve`).
- **SQL prepared statements.** Semua query memakai placeholder `?`; wildcard `LIKE` di-escape; `ORDER BY` diambil dari whitelist tetap.
- **Auth ketat.** JWT HttpOnly cookie (`SameSite=Lax`), rate limit login (15/menit), handshake Socket.IO memverifikasi JWT yang sama.
- **Upload aman.** Ekstensi dibatasi `[a-z0-9]{1,10}`, nama file disanitasi, batas ukuran `max_file_size_mb` ditegakkan pada stream multipart (HTTP 413), file sementara dihapus bila gagal.
- **Header keamanan file.** `X-Content-Type-Options: nosniff`, `Content-Disposition` dengan encoding RFC 5987, `Cache-Control` privat untuk file arsip.
- **Folder sensitif gitignored:** `backend/.env`, `backend/auth_info*` (sesi WhatsApp), `storage/*` (arsip asli), `node_modules`, `.venv`.
- **Microservice Python** hanya mendengarkan di `127.0.0.1` dan mewajibkan header `X-Service-Key`.

---

## Dokumentasi Obsidian

Seluruh keputusan teknis, log milestone, dan panduan operasional tercatat di vault Obsidian:

```
docs/obsidian/
├── 00 - WArsip MOC.md
├── 01 - Log Pengembangan.md
├── 02 - Arsitektur & Keputusan Teknis.md
└── 03 - Panduan Setup & Operasional.md
```

Buka folder `docs/obsidian/` sebagai vault di [Obsidian](https://obsidian.md) untuk melihat graph, backlink, dan checklist progres.

---

## Lisensi

[MIT](./LICENSE) © 2026 alifibn
