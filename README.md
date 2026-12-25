# WArsip

> Sistem manajemen arsip dokumen & media lokal yang terintegrasi langsung dengan **WhatsApp Web (scan QR)**, dilengkapi visualisasi *tree* folder bergaya perintah `tree` macOS/Linux dan dashboard analitik bertema **Neutral Elegance**.

**React (Vite) · Fastify · Baileys · Socket.IO · MySQL · FastAPI**

Frontend `localhost:8888` · Backend `localhost:3333` · Python service `localhost:4444`

---

## Pembaruan Terbaru

Rilis ini memfokuskan diri pada **kualitas pengelolaan arsip**: hierarki folder tanpa batas kedalaman, interaksi *drag & drop* langsung di pohon arsip, pratinjau file tanpa berpindah halaman, dan pencarian arsip langsung dari chat WhatsApp.

| Fitur | Ringkasan |
|---|---|
| **Hierarki Arsip 4 Tingkat & Unlimited Nested Subfolder** | Struktur `Perusahaan → Kategori → Subfolder (rekursif tanpa batas) → File`, divisualisasikan dengan garis penghubung pohon (`├──`, `└──`, `│`). |
| **Persistensi State Tree Folder** | Status *collapse / expand* tiap perusahaan, kategori, dan subfolder otomatis tersimpan di `localStorage` — bertahan setelah refresh maupun perpindahan halaman. |
| **Drag & Drop Reordering** | Urutan **Perusahaan**, **Kategori**, dan **Subfolder** diatur bebas dengan menyeret pegangan node; urutan tersimpan ke MySQL (`sort_order`) dengan *optimistic UI* + rollback. |
| **Drag & Drop Pindah File Antar Subfolder** | Memindahkan file cukup dengan menyeretnya ke folder/subfolder tujuan di dalam tampilan tree `/arsip` — file fisik & metadata ikut berpindah. |
| **Double-Click Preview File** | Klik 2× pada file di tree `/arsip` membuka modal pratinjau elegan: gambar, PDF, video/audio, teks, maupun kartu unduhan dokumen. |
| **Pencarian File via WhatsApp Bot** | Perintah `/cari`, `/search`, `/find` mencari file berdasarkan nama dan/atau jenis file, lengkap dengan **kirim ulang file** langsung ke chat. |
| **Riwayat Chat WhatsApp Persisten** | Seluruh percakapan masuk dan balasan bot tersimpan permanen di MySQL (`whatsapp_chats` & `whatsapp_messages`) dengan *auto-scroll* yang presisi. |
| **Keamanan & Akun** | Ganti password admin langsung dari halaman **Pengaturan → Keamanan & Akun** (bcrypt, langsung aktif tanpa restart). |
| **Tipografi Modern** | Google Font **Lexend** untuk seluruh antarmuka dengan tema *Neutral Elegance* — Light & Dark Mode. |

> Rincian teknis setiap fitur di atas diuraikan pada [Fitur Unggulan](#fitur-unggulan).

---

## Daftar Isi

- [Pembaruan Terbaru](#pembaruan-terbaru)
- [Fitur Unggulan](#fitur-unggulan)
- [Arsitektur Sistem](#arsitektur-sistem)
- [Perintah Bot WhatsApp](#perintah-bot-whatsapp)
- [Prasyarat](#prasyarat)
- [Instalasi](#instalasi)
- [Konfigurasi `.env`](#konfigurasi-env)
- [Data Dummy (Seeder)](#data-dummy-seeder)
- [Struktur Proyek](#struktur-proyek)
- [Deployment Produksi (Subpath)](#deployment-produksi-subpath)
- [Catatan Keamanan](#catatan-keamanan)

---

## Fitur Unggulan

### 1. Arsip Folder Tree (`tree` / `pwd` style)

Struktur **Perusahaan → Kategori → Subfolder → File** dengan **subfolder bersarang tanpa batas kedalaman** (self-referencing `parent_id`, mis. `Keuangan → 2026 → Q4 → Desember → Invoice Vendor → Bukti Transfer`) dirender oleh komponen pohon **rekursif** dengan garis penghubung presisi (`├──`, `└──`, `│`) menggunakan font monospace khusus garis pohon, lengkap dengan:

- Level teratas adalah **perusahaan** (mis. `PT. Ayalna Inovasi Group`), dapat di-expand/collapse.
- Filter / pemilih perusahaan (Company Switcher) di halaman Arsip, Dokumen, dan Media.
- CRUD perusahaan (tambah, ganti nama, hapus) dari tree maupun halaman Pengaturan.
- **Status collapse / expand otomatis tersimpan di `localStorage`** (`warsip_arsip_tree_expanded_v1`) untuk setiap node — perusahaan, kategori, maupun subfolder di kedalaman berapa pun. Refresh browser atau berpindah halaman lalu kembali ke `/arsip` mempertahankan status persis seperti terakhir dipilih. Tombol **Perluas** / **Ciutkan** juga ikut tersimpan; pengguna baru mendapat default semua perusahaan terbuka.
- **Drag and Drop urutan kustom**: seret pegangan (`GripVertical`) di sisi kiri node untuk mengatur urutan **Perusahaan**, **Kategori**, maupun **Subfolder** di level mana pun. Node hanya bisa ditukar dengan saudara satu level (induk & tipe sama) sehingga subfolder tidak mungkin terlempar ke level lain; garis penghubung pohon menyesuaikan secara real-time. Urutan disimpan **optimistik** ke `localStorage` lalu disinkronkan ke MySQL lewat kolom `sort_order` (`PUT /api/companies/reorder`, `PUT /api/categories/reorder`, `PUT /api/folders/reorder`) — bila gagal, urutan di-rollback dan toast error ditampilkan.
- **Drag & Drop file antar folder**: seret node file ke atas folder/subfolder (atau kategori untuk root kategori) untuk memindahkannya. Folder tujuan di-highlight halus dengan label *"Lepas untuk memindahkan"*, file & folder fisik ikut berpindah di `storage/`, jumlah file & ukuran folder langsung terbarui (optimistic UI + rollback saat gagal) melalui `PUT /api/files/:id/move`.
- **Double-click file → modal preview**: klik 2× pada file di tree membuka modal pratinjau elegan tanpa meninggalkan halaman — gambar (full-resolution `object-contain`), PDF (iframe embed), video/audio (player native), teks/kode/markdown (cuplikan monospace), dan kartu info + tombol **Unduh File** untuk format lain. Header/footer modal menampilkan nama file, path hierarki lengkap, ukuran & ekstensi, tombol unduh, serta tutup dengan `Esc`.
- Jumlah file dan total ukuran pada setiap node (termasuk turunan, dihitung rekursif).
- Pencarian instan yang otomatis membuka cabang yang cocok.
- Aksi cepat di **setiap level**: buat kategori / `+ Subfolder` baru, ganti nama, pindahkan folder, preview, unduh, hapus.
- Pemilih folder hierarkis (modal upload, pindah file, dan buat folder) menampilkan path breadcrumb lengkap `Keuangan / 2026 / Q4 / Desember` dengan indentasi kedalaman.
- Panel detail node (path, dimensi, jumlah halaman, cuplikan teks, sumber arsip).

### 2. Integrasi WhatsApp Web via QR Code

- Status real-time via Socket.IO: **Disconnected → Connecting → Menunggu Scan QR → Connected**.
- QR Code dibuat di backend (Baileys) dan dikirim ke dashboard sebagai gambar — tidak perlu browser headless.
- Alur arsip interaktif 3 langkah: kirim file → bot menampilkan daftar **perusahaan** bernomor → balas nomor/nama perusahaan → bot menampilkan kategori & subfolder perusahaan tersebut → balas nomor/jalur folder → bot menanyakan **nama file** → `skip` / `-` / tanpa balasan (timeout) → file disimpan dengan nama asli.
- Perintah manajemen langsung dari chat: `/newcompany`, `/newcategory`, `/newfolder`, `/folders`, `/companies`.
- `/newfolder` mendukung **subfolder bertingkat tanpa batas** — `/newfolder Keuangan/2026/Q4/Desember` (atau diawali nama perusahaan) otomatis membuat seluruh rantai induk yang belum ada.
- `/folders` menampilkan pohon folder **rekursif** rapi dengan garis `├──`, `└──`, `│` di chat.
- **Pencarian arsip dari chat**: `/cari <nama file> [jenis]` (alias `/search`, `/find`) — contoh `/cari laporan`, `/cari laporan pdf`, `/cari kontrak | docx`, `/cari invoice type:pdf`, `/cari gambar`, `/cari laporan pdf company:ayalna`. Bot membalas daftar bernomor berisi **lokasi hierarki lengkap hingga subfolder terdalam** + jenis • ukuran • tanggal; **balas nomor file (mis. `1`) untuk dikirim ulang ke chat** (berlaku ± 3 menit, `/batal` untuk menutup). Semua pencarian & file terkirim tercatat di riwayat `/whatsapp`.
- **Riwayat chat permanen di MySQL**: seluruh percakapan & pesan (masuk, media, balasan bot) disimpan di tabel `whatsapp_chats` dan `whatsapp_messages`, sehingga halaman `/whatsapp` selalu identik setelah refresh maupun restart server.
- Halaman **Chat**: daftar percakapan dengan scroll independen, isi pesan auto-scroll ke pesan terbaru, penanda "Pesan baru ↓" saat membaca riwayat, preview media, dan tombol **Arsipkan** untuk menyalin media dari riwayat chat ke folder arsip mana pun.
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
- Pilih **perusahaan** terlebih dahulu (wajib), lalu kategori otomatis terfilter sesuai perusahaan, lalu subfolder tujuan; **buat folder baru langsung dari halaman upload**.
- Input nama file kustom (opsional) — ekstensi asli dipertahankan otomatis.
- Duplikat nama otomatis diberi akhiran `(2)`, `(3)`, dst.

### 6. Neutral Elegance UI

- **Light Mode**: off-white hangat `#FAF9F7`, kartu `#FFFFFF`, border `#E5E2DC`, teks `#1C1B18`, aksen sage/emerald `#1F3A34 → #2E564B`.
- **Dark Mode**: charcoal gelap `#111110`, kartu `#191917`, border `#2A2926`, teks ivory `#F2F0EB`, aksen `#2A5448 → #1D2926`.
- Tema diterapkan sebelum paint (tanpa kedipan), tersimpan di `localStorage`.
- Font utama **Lexend** (Google Fonts, `wght 100..900`) untuk seluruh teks UI: heading, body, tombol, input, select, modal, toast, tabel, sidebar, dan halaman login. **JetBrains Mono** hanya dipakai untuk garis pohon (`├──`, `└──`, `│`); angka & path memakai Lexend dengan `tabular-nums`.
- Skeleton loading, toast minimalis, sidebar collapsible, modal & konfirmasi yang tenang.

### 7. Autentikasi Single Admin

- Satu akun admin — tanpa registrasi publik.
- Kredensial disimpan di tabel `users` (MySQL) dengan hash **bcrypt**; `.env` (`ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_PASSWORD_HASH`) hanya dipakai sebagai nilai awal (bootstrap) saat tabel masih kosong.
- **Ganti password dari halaman Pengaturan → Keamanan & Akun**: verifikasi password saat ini (`bcrypt.compare`), minimal 8 karakter, konfirmasi harus cocok, lalu hash baru disimpan ke MySQL dan langsung aktif tanpa restart server.
- Sesi **JWT HttpOnly cookie** (`SameSite=Lax`), rate limit login, seluruh endpoint `/api/*` (kecuali `/api/health` dan `/api/auth/login`) terlindungi.

### 8. Hierarki Multi-Perusahaan

- **Perusahaan → Kategori → Subfolder (tanpa batas kedalaman) → File** dengan path fisik `storage/{company_slug}/{category_slug}/{subfolder...}/{filename}`.
- Setiap node folder menyimpan `company_id` (denormalisasi untuk query cepat), `parent_id` (self-referencing), dan `sort_order` (urutan kustom hasil drag & drop).
- Path fisik mengikuti seluruh rantai induk: `storage/{company_slug}/{slug_level_1}/{slug_level_2}/.../{filename}`, dengan validasi anti path-traversal di setiap operasi (buat, rename, pindah, upload, unduh, hapus).
- Seeder menyiapkan 2 perusahaan default: **PT. Ayalna Inovasi Group** dan **PT. Ayalna Inovasi Development**.
- Path tampilan & pesan bot memakai nama asli: `/{Perusahaan}/{Kategori}/{Subfolder}/{NamaFile}`.

---

## Arsitektur Sistem

```
Browser — localhost:8888
  React 19 (Vite, JSX) · Tailwind CSS v4 · Lucide · Recharts · Socket.IO
        │ REST /api (proxy Vite)                     │ WebSocket /socket.io
        ▼                                            ▼
Backend — localhost:3333
  Fastify 5 · @fastify/{jwt,cookie,cors,multipart,rate-limit}
  ├── routes/    auth · companies · dashboard · categories · folders · tree
  │              files · activities · whatsapp · settings · system
  ├── services/  companyService · folderService · fileService · treeService
  │              adminAuthService · pythonService · settingsService
  └── services/whatsapp/  waManager (Baileys v7) · botHandler · botText · waStore
        │ mysql2 pool              │ HTTP + X-Service-Key      │ Baileys (QR)
        ▼                          ▼                           ▼
   MySQL 8/9 (db: warsip)    Python :4444                WhatsApp Web
   9 tabel InnoDB            FastAPI · PyMuPDF · Pillow   (scan QR dari ponsel)
        │                          │
        └────────────┬─────────────┘
                     ▼
   storage/ (local filesystem)
   ├── <company_slug>/<category_slug>/<Folder>/.../<file>   arsip fisik, sinkron dengan DB
   ├── .thumbnails/<uuid>.jpg           thumbnail JPEG
   └── .inbox/                          file sementara (upload / WA)
```

**Alur pengarsipan (dashboard maupun WhatsApp):**

1. File masuk ke `storage/.inbox/` sebagai file sementara.
2. Backend memvalidasi tujuan (perusahaan → kategori → folder), sanitasi nama, dan memindahkan file ke `storage/{company_slug}/{category_slug}/...`.
3. Microservice Python mengekstrak metadata (ukuran, MIME, dimensi, jumlah halaman, cuplikan teks) dan membuat thumbnail JPEG.
4. MySQL mencatat metadata (`files`), aktivitas (`activities`), dan riwayat chat WhatsApp (`whatsapp_messages` — pesan masuk **dan** balasan bot).
5. Socket.IO menyiarkan `archive:updated` / `whatsapp:message` → dashboard dan chat terbarui tanpa refresh.

**Path hierarki tidak disimpan ganda di database.** Path diturunkan dari relasi `companies` + `categories` + `folders (parent_id)` — nama folder fisik memakai `slug` perusahaan & kategori, sedangkan path tampilan memakai nama asli. Rename/move cukup memperbarui nama/parent dan seluruh `relative_path` turunannya. Setiap level folder bisa bersarang **tanpa batas** (`parent_id` menunjuk dirinya sendiri) dan `GET /api/tree` menyusun pohon JSON rekursif (`children: [...]` + `files`) dari satu query efisien, terurut `sort_order ASC, id ASC` di setiap level.

### Skema Database

| Tabel | Fungsi |
|---|---|
| `companies` | Perusahaan (level teratas arsip): nama, slug folder fisik, nama singkat, deskripsi, status aktif, `sort_order` |
| `categories` | Kategori di bawah perusahaan (`company_id`), dengan `slug` folder fisik, `sort_order`, dan `parent_id` (self-reference); unik per perusahaan |
| `folders` | Folder & subfolder bertingkat **tanpa batas kedalaman** (`parent_id` NULL = root kategori), `company_id` (denormalisasi), `sort_order` untuk urutan antar saudara |
| `files` | Metadata file: uuid, `company_id`, path relatif, MIME, kind, ukuran, checksum, dimensi, halaman, thumbnail, excerpt, `meta` JSON, sumber, pengirim WA |
| `activities` | Jejak aktivitas untuk feed dashboard |
| `whatsapp_chats` | Daftar percakapan WhatsApp (jid unik, nomor, nama kontak, `last_message`, `last_message_at`, `unread_count`) |
| `whatsapp_messages` | Riwayat pesan permanen: `sender_type` (user/bot/system), `message_type`, `body`, `file_name`/`file_size`/`mime_type`, `archived_file_id` → `files`, `wa_message_id` unik (anti-duplikat), `timestamp` |
| `settings` | Key-value: nama bot, pesan sambutan, timeout sesi, batas ukuran file |
| `users` | Akun admin tunggal (username + `password_hash` bcrypt) — sumber autentikasi login |

> **Riwayat chat WhatsApp persisten di MySQL.** Setiap pesan masuk (`messages.upsert`) dan setiap balasan bot disimpan ke `whatsapp_chats` / `whatsapp_messages` secara real-time — memori RAM hanya dipakai untuk sesi interaktif bot. Halaman `/whatsapp` selalu memuat ulang daftar chat + isi pesan dari database (`GET /api/whatsapp/chats`, `GET /api/whatsapp/chats/:chatId/messages`), sehingga **refresh browser, restart backend/frontend, atau update kode tidak pernah menghapus riwayat**. `database/schema.sql` bersifat idempoten (`CREATE TABLE IF NOT EXISTS`, tanpa `DROP TABLE`), dan `npm run migrate` menyiapkan tabel/indeks sekaligus menyalin data lama `wa_chats`/`wa_messages` tanpa menghapus apa pun.

---

## Perintah Bot WhatsApp

Kirim file apa pun (PDF, DOCX, XLSX, PPTX, gambar, video, audio, ZIP) ke nomor bot. Bot memandu 3 langkah: pilih **perusahaan**, pilih **kategori/subfolder**, lalu tentukan **nama file**.

| Perintah | Fungsi |
|---|---|
| `/newcompany <Nama Perusahaan>` | Membuat perusahaan baru (database + folder server `storage/{slug}`) |
| `/newcategory <Perusahaan>/<NamaKategori>` | Membuat kategori baru di bawah perusahaan (mis. `/newcategory PT. Ayalna Inovasi Group/Keuangan`) |
| `/newfolder <Kategori>/<Subfolder>[/<Subfolder>…]` | Membuat subfolder bertingkat tanpa batas; rantai induk yang belum ada dibuat otomatis (mis. `/newfolder Keuangan/2026/Q4/Desember`) |
| `/newfolder <Perusahaan>/<Kategori>/<Subfolder>[/…]` | Bentuk lengkap dengan nama perusahaan (mis. `/newfolder PT. Ayalna Inovasi Group/Keuangan/2026/Pajak`) |
| `/cari <nama file>` | Mencari file arsip berdasarkan potongan nama (mis. `/cari laporan`) |
| `/cari <nama> <jenis>` | Nama + jenis file (mis. `/cari laporan pdf`, `/cari kontrak \| docx`, `/cari invoice type:pdf`, `/cari desain ext:png`) |
| `/cari <jenis>` | Jenis file saja (mis. `/cari pdf`, `/cari gambar`) |
| `/cari ... company:<nama>` | Mempersempit hasil ke perusahaan tertentu (mis. `/cari laporan pdf company:ayalna`) |
| `/search`, `/find` | Alias perintah `/cari` |
| `/batal` | Menutup hasil pencarian / membatalkan sesi arsip yang sedang berjalan |
| `/folders` | Menampilkan struktur pohon rekursif lengkap mulai dari level perusahaan → kategori → subfolder (garis `├──`, `└──`, `│`) |
| `/companies` | Menampilkan daftar perusahaan bernomor |
| `/help` | Panduan singkat |
| `/cancel` | Membatalkan sesi arsip yang sedang berjalan (atau balas `batal`) |

Contoh alur interaktif:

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

Contoh pencarian & kirim ulang file dari chat:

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

Jenis file yang dikenali: `pdf`, `doc`, `docx`, `xls`, `xlsx`, `ppt`, `pptx`, `txt`, `zip`, `rar`, `jpg`, `jpeg`, `png`, `webp`, `mp4`, `mov`, serta alias `gambar`/`image`/`foto`, `dokumen`/`document`, `excel`, `word`, `video`, `audio`, `arsip`. Hasil dibatasi 10 terbaru per balasan (total tetap disebutkan), dan hasil pencarian berlaku ± 3 menit.

- Balasan perusahaan menerima nomor (`1`), nama lengkap, slug, atau nama singkat.
- Balasan folder menerima **nomor kategori** (`1`), **nomor subfolder** (`1/1`), **nama folder** (`Keuangan/2026`), atau kombinasi keduanya.
- Jika user tidak membalas dalam `session_timeout_seconds` (default 60 detik) atau membalas `skip` / `-`, file disimpan dengan **nama asli**.
- Jika user tidak memilih perusahaan/folder sampai timeout, sesi dibatalkan dan file sementara dihapus.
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

Font **Lexend** dimuat via Google Fonts (`<link>` di `index.html`); **JetBrains Mono** (khusus garis pohon) via `@fontsource-variable` (tanpa CDN untuk mono).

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

Skema membuat database `warsip` (utf8mb4) dan 9 tabel: `companies`, `categories`, `folders`, `files`, `activities`, `whatsapp_chats`, `whatsapp_messages`, `settings`, `users`. Skrip ini **idempoten** (tanpa `DROP TABLE`) sehingga aman diimpor ulang saat update kode — data arsip & riwayat chat tidak hilang.

> Untuk database lama (tabel `wa_chats`/`wa_messages`) jalankan `cd backend && npm run migrate` — tabel baru dibuat dan seluruh riwayat lama disalin tanpa menghapus data.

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
npm run migrate                 # jamin tabel riwayat chat + migrasi wa_* → whatsapp_* (aman diulang)
npm run verify:whatsapp         # uji persistensi & deduplikasi riwayat chat (tanpa scan QR)
npm run verify:search           # uji perintah /cari, kirim ulang file & persistensinya (tanpa scan QR)
npm run dev                     # http://127.0.0.1:3333
```

Cek: `curl http://127.0.0.1:3333/api/health`

> `npm run seed` memerlukan microservice Python aktif agar thumbnail & metadata terbentuk. Tanpa Python service, seeder tetap berjalan dengan metadata dasar (tanpa thumbnail).

### Import massal (opsional)

Untuk mendaftarkan banyak file yang **sudah** tersalin ke `storage/{company_slug}/{category_slug}/…` (mis. hasil satu kali `rsync` arsip perusahaan), gunakan manifest JSON + script berikut — idempoten, tidak pernah menghapus data:

```bash
cd backend
node src/scripts/importBulkArchive.js --manifest=/path/bulk-import-manifest.json            # catat ke MySQL
node src/scripts/importBulkArchive.js --manifest=/path/bulk-import-manifest.json --dry-run  # uji tanpa menulis
# opsi: --concurrency=3  --skip-thumbnails  --max-python-bytes=20971520  --limit=50
```

Script membuat perusahaan/kategori yang belum ada, memanggil microservice Python untuk metadata + thumbnail, dan melewati file yang sudah tercatat (`inserted=0 skipped=N` saat diulang).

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

Login dengan `ADMIN_USERNAME` / `ADMIN_PASSWORD` dari `backend/.env` (nilai awal). Setelah login pertama, kredensial aktif tersimpan di tabel `users` (MySQL) — password dapat diganti dari **Pengaturan → Keamanan & Akun** tanpa restart server.

Vite mem-proxy `/api` dan `/socket.io` ke `http://127.0.0.1:3333`, sehingga frontend tidak perlu mengetahui port backend.

Build produksi: `npm run build` (hasil di `frontend/dist`).

---

## Konfigurasi `.env`

### `backend/.env`

| Variabel | Default | Keterangan |
|---|---|---|
| `HOST` / `PORT` | `127.0.0.1` / `3333` | Alamat backend |
| `CLIENT_ORIGIN` | `http://localhost:8888` | Origin yang diizinkan CORS |
| `ADMIN_USERNAME` | `admin` | Username admin tunggal (bootstrap tabel `users`) |
| `ADMIN_PASSWORD` | — | Password awal admin — di-hash bcrypt dan disalin ke tabel `users` saat tabel masih kosong |
| `ADMIN_PASSWORD_HASH` | — | Opsional; hash bcrypt awal — jika diisi menggantikan `ADMIN_PASSWORD` saat bootstrap |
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

- **2 perusahaan default**:
  1. **PT. Ayalna Inovasi Group** — 5 kategori (Keuangan, HR & Legal, Proyek, Desain & Media, Dokumen Pribadi), 16 folder, 66 file.
  2. **PT. Ayalna Inovasi Development** — 5 kategori (Keuangan, Legal & Kontrak, Produk & Teknologi, Desain & Media, SDM), 18 folder, 47 file.
- Total **10 kategori**, **34 folder/subfolder**, **113 file dummy** tersebar pada 12 bulan terakhir: PDF multi-halaman, DOCX, XLSX, PPTX, ZIP, CSV, JSON, MD, dan 19 gambar abstrak PNG — semuanya **file fisik nyata** di `storage/{company_slug}/{category_slug}/...` dengan checksum, metadata, dan thumbnail JPEG hasil microservice Python.
- **2 chat WhatsApp demo** (Rina Kusuma, Dimas Pratama) berisi riwayat file terarsip, percakapan `/folders`, dan balasan bot.
- **± 115 aktivitas** (upload dashboard & WhatsApp) untuk feed "Aktivitas Terbaru".
- Pengaturan bot default dan akun admin di tabel `users` (bootstrap dari `.env`).

```bash
cd backend
npm run seed
```

> **Perhatian:** seeder mengosongkan (TRUNCATE) tabel arsip **termasuk `users`** dan menghapus isi `storage/` (kecuali `.gitkeep`). Jangan jalankan pada data penting.
>
> **Riwayat chat WhatsApp TIDAK dihapus oleh seeder.** `whatsapp_chats` & `whatsapp_messages` dikecualikan dari TRUNCATE; bila riwayat sudah ada, contoh percakapan demo dilewati sehingga percakapan asli tetap utuh.

---

## Struktur Proyek

```
WArsip/
├── backend/                     # Node.js (ESM) — Fastify 5 + Baileys 7
│   ├── src/
│   │   ├── config/env.js        # pembacaan & validasi .env
│   │   ├── db/pool.js           # mysql2 pool + helper query/execute
│   │   ├── db/migrate.js        # jamin skema riwayat chat + migrasi wa_* (npm run migrate)
│   │   ├── db/seed.js           # seeder data dummy (npm run seed)
│   │   ├── db/seedDevData.js    # dataset PT. Ayalna Inovasi Development
│   │   ├── db/seedContent.js    # generator PNG/PDF/DOCX/XLSX/PPTX/ZIP
│   │   ├── scripts/verifyWhatsAppHistory.js  # uji persistensi & deduplikasi chat (npm run verify:whatsapp)
│   │   ├── scripts/verifySearchCommand.js    # uji /cari + kirim ulang file + persistensi (npm run verify:search)
│   │   ├── scripts/importBulkArchive.js      # import massal arsip dari manifest JSON (idempoten, --dry-run)
│   │   ├── plugins/auth.js      # JWT HttpOnly cookie + authenticate
│   │   ├── realtime/socket.js   # Socket.IO + autentikasi handshake
│   │   ├── routes/              # auth, companies, dashboard, categories,
│   │   │                        # folders, tree, files, activities, whatsapp,
│   │   │                        # settings, system
│   │   ├── services/
│   │   │   ├── companyService.js     # perusahaan (slug folder fisik, CRUD)
│   │   │   ├── folderService.js      # kategori & folder (rename/move sinkron disk)
│   │   │   ├── fileService.js        # ingest, rename, move, delete
│   │   │   ├── fileSearchService.js  # pencarian arsip `/cari` (parser + query prepared)
│   │   │   ├── treeService.js        # pohon perusahaan → kategori → folder → file
│   │   │   ├── adminAuthService.js   # verifikasi & ganti password admin (MySQL + bcrypt)
│   │   │   ├── pythonService.js      # klien microservice Python
│   │   │   ├── settingsService.js · activityService.js
│   │   │   └── whatsapp/        # waManager (Baileys) · botHandler · botText · waStore
│   │   ├── utils/               # paths (anti path-traversal) · order (payload reorder) · slug · errors · validate
│   │   └── server.js            # entrypoint Fastify + Socket.IO + WA init
│   ├── .env.example
│   └── package.json
├── frontend/                    # React 19 + Vite 8 + Tailwind CSS v4 (JS/JSX)
│   ├── src/
│   │   ├── components/
│   │   │   ├── archive/TreeView.jsx     # pembungkus DnD + pohon arsip interaktif
│   │   │   ├── archive/FolderTreeNode.jsx  # node pohon REKURSIF (garis ├── └── │, drag handle, preview 2×)
│   │   │   ├── files/                   # preview, rename, move, picker hierarkis, company switcher
│   │   │   ├── whatsapp/                # ConnectionPanel, ChatWorkspace, MessageBubble
│   │   │   ├── dashboard/ · media/ · documents/ · settings/ · ui/ · layout/
│   │   ├── context/             # Theme · Toast · Auth · Realtime (Socket.IO)
│   │   ├── lib/                 # api (axios) · format · hooks · navigation
│   │   │                        # treePreferences (localStorage expand/order) · treeOps (operasi pohon murni)
│   │   ├── pages/               # Login, Dashboard, WhatsApp, Archive, Documents,
│   │   │                        # Media, Upload, Settings, NotFound
│   │   ├── index.css            # token tema Neutral Elegance (@theme) + font Lexend
│   │   └── App.jsx              # router + provider (lazy pages)
│   ├── index.html               # Google Fonts Lexend + anti-FOUC theme script
│   ├── .env.example
│   └── vite.config.js           # port 8888 + proxy /api & /socket.io
├── python-service/              # FastAPI — metadata & thumbnail
│   ├── app/main.py              # /health, /api/process
│   ├── app/processors.py        # gambar · PDF (PyMuPDF) · OOXML · teks · ZIP
│   ├── requirements.txt
│   └── .env.example
├── database/schema.sql          # skema MySQL lengkap (9 tabel, idempoten tanpa DROP)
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
| `POST /api/auth/login` · `POST /api/auth/logout` · `GET /api/auth/me` · `PATCH /api/auth/password` | Autentikasi single admin + ganti password |
| `GET/POST /api/companies` · `GET/PATCH/DELETE /api/companies/:id` | CRUD perusahaan (level teratas arsip) |
| `PUT /api/companies/reorder` | Simpan urutan kustom perusahaan (`{ orderedIds }` atau `{ items: [{ id, sort_order }] }`) |
| `GET /api/dashboard?companyId=` | Statistik, grafik 12 bulan, distribusi kategori, file & aktivitas terbaru |
| `GET/POST /api/categories` · `PATCH/DELETE /api/categories/:id` | CRUD kategori (`companyId` wajib saat membuat; filter `?companyId=`) |
| `PUT /api/categories/reorder` | Simpan urutan kategori dalam satu perusahaan (wajib satu perusahaan) |
| `GET/POST /api/folders` · `PATCH/DELETE /api/folders/:id` | CRUD folder + pindah (`targetCategoryId`, `targetParentId`, lintas perusahaan; tolak circular reference) |
| `PUT /api/folders/reorder` | Simpan urutan saudara (siblings) folder/subfolder di level mana pun (`category_id` + `parent_id` wajib sama) |
| `GET /api/tree?companyId=` | Pohon perusahaan → kategori → folder → file + agregat ukuran |
| `GET /api/files` | Daftar file (filter `companyId`, `kind`, `categoryId`, `extension`, `from`, `to`, `search`, `sort`, paginasi) |
| `GET /api/files/:id` · `/download` · `/preview` · `/thumbnail` · `/text` | Detail, unduh, preview inline (Range), thumbnail, cuplikan teks |
| `POST /api/files/upload` | Upload multipart (`file`, `companyId`, `categoryId`, `folderId?`, `name?`) |
| `PUT /api/files/:id/move` | Pindahkan file ke folder/subfolder tujuan (`{ target_folder_id }`, atau `target_folder_id: null` + `target_category_id`) — sinkron disk + MySQL |
| `PATCH /api/files/:id` · `DELETE /api/files/:id` | Rename / pindah / hapus |
| `GET /api/activities` | Feed aktivitas |
| `GET /api/whatsapp/status` · `POST /api/whatsapp/connect` · `POST /api/whatsapp/logout` | Koneksi & QR |
| `GET /api/whatsapp/chats` · `/chats/:id/messages` · `/messages/:id/media` | Riwayat chat & media |
| `POST /api/whatsapp/messages/:id/archive` | Arsipkan ulang media dari chat (`companyId`, `categoryId`, `folderId?`) |
| `GET/PUT /api/settings` · `PUT /api/settings/password` | Pengaturan bot & ubah password admin |
| `GET /api/system/status` | Status MySQL, Python service, storage, WhatsApp, runtime |

**Event Socket.IO:** `whatsapp:status`, `whatsapp:message`, `whatsapp:message:updated`, `archive:updated`, `activity:new`.

---

## Deployment Produksi (Subpath)

WArsip juga berjalan di bawah **subpath** — contoh aktif: **`https://ayalna.cloud/app/warsip`** (backend `127.0.0.1:3333`, python `127.0.0.1:4444`, PM2 `warsip-backend` + `warsip-python`).

1. **Build frontend dengan base subpath** — siapkan `frontend/.env.production` (gitignored, contoh nilai di `frontend/.env.example`) lalu build:

   ```bash
   cd frontend && npm run build     # base /app/warsip/ , API /app/warsip/api , socket /app/warsip/socket.io
   ```

   Variabel terkait: `VITE_BASE_PATH` (Vite `base` + `BrowserRouter basename`), `VITE_API_BASE_URL`, `VITE_SOCKET_PATH`, `VITE_SOCKET_URL` (opsional).

2. **Backend `.env` produksi** — selain kredensial MySQL/JWT:

   ```ini
   NODE_ENV=production
   CLIENT_ORIGIN=https://ayalna.cloud,https://www.ayalna.cloud
   TRUST_PROXY=true
   API_BASE_PATH=/app/warsip/api      # URL thumbnail/preview/download yang dikirim ke frontend
   COOKIE_SECURE=true
   ```

3. **Nginx (Cloudflare aktif → origin HTTP/Flexible)** — routing di satu snippet:

   ```nginx
   location = /            { return 301 https://ayalna.id/; }          # root domain → situs utama
   location = /app/warsip  { return 301 /app/warsip/; }
   location /app/warsip/   { alias /var/www/ayalna.cloud/app/warsip/frontend/dist/;
                             try_files $uri $uri/ /app/warsip/index.html; expires -1; }
   location /app/warsip/api/ {
       proxy_pass http://127.0.0.1:3333/api/;   # trailing /api/ wajib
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

4. **PM2**: `warsip-backend` (`node src/server.js`) dan `warsip-python` (`venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 4444 --interpreter venv/bin/python`) lalu `pm2 save`.

> Catatan operasional deployment (path server, kredensial mana yang dipakai, sertifikat Let's Encrypt, troubleshooting) disimpan terpisah di catatan internal operator — tidak dipublikasikan di repositori ini.

---

## Catatan Keamanan

- **Tanpa kredensial hardcode.** Semua rahasia hanya di `.env` (gitignored); `.env.example` berisi placeholder.
- **Password admin di database.** Hash bcrypt tersimpan di tabel `users` (MySQL); `.env` hanya nilai awal (bootstrap). Ganti password lewat `PUT /api/settings/password` / `PATCH /api/auth/password`: verifikasi password saat ini dengan `bcrypt.compare`, password baru minimal 8 karakter, lalu simpan dengan `bcrypt.hash` — langsung aktif tanpa restart & tanpa menyentuh `.env`.
- **Path traversal guard.** Setiap nama kategori/folder/file melewati `sanitizeName()` (menolak `/ \ : * ? " < > |`, `..`, karakter kontrol, nama reserved Windows). Setiap path absolut diverifikasi berada di dalam `STORAGE_ROOT` sebelum disentuh — baik di backend maupun microservice Python (`safe_resolve`).
- **SQL prepared statements.** Semua query memakai placeholder `?`; wildcard `LIKE` di-escape; `ORDER BY` diambil dari whitelist tetap.
- **Auth ketat.** JWT HttpOnly cookie (`SameSite=Lax`), rate limit login (15/menit), handshake Socket.IO memverifikasi JWT yang sama.
- **Upload aman.** Ekstensi dibatasi `[a-z0-9]{1,10}`, nama file disanitasi, batas ukuran `max_file_size_mb` ditegakkan pada stream multipart (HTTP 413), file sementara dihapus bila gagal.
- **Header keamanan file.** `X-Content-Type-Options: nosniff`, `Content-Disposition` dengan encoding RFC 5987, `Cache-Control` privat untuk file arsip.
- **Folder sensitif gitignored:** `backend/.env`, `frontend/.env.production`, seluruh variasi `.env.*`, `backend/auth_info*` (sesi WhatsApp), `storage/*` (arsip asli), `node_modules`, `.venv`, serta catatan internal operator yang hanya disimpan lokal.
- **Microservice Python** hanya mendengarkan di `127.0.0.1` dan mewajibkan header `X-Service-Key`.

---

## Lisensi

[MIT](./LICENSE) © 2026 alifibn
