# Panduan Kontribusi WArsip

Terima kasih sudah tertarik untuk berkontribusi pada **WArsip**! 🎉
WArsip adalah sistem manajemen arsip dokumen & media lokal yang terintegrasi dengan
WhatsApp Web (scan QR) — dibangun dengan **React (Vite) · Fastify · Baileys · Socket.IO ·
MySQL · FastAPI**.

Dokumen ini menjelaskan cara menyiapkan lingkungan development, konvensi kode yang
**wajib diikuti**, alur Git & Pull Request, serta aturan keamanan sebelum commit.

> Dengan berkontribusi, Anda dianggap telah membaca dan menyetujui
> [Kode Etik (`CODE_OF_CONDUCT.md`)](CODE_OF_CONDUCT.md).

---

## Daftar Isi

- [Cara Berkontribusi](#cara-berkontribusi)
- [Setup Lingkungan Development Lokal](#setup-lingkungan-development-lokal)
- [Konvensi & Standar Kode WArsip](#konvensi--standar-kode-warsip)
- [Alur Kerja Git & Pull Request](#alur-kerja-git--pull-request)
- [Aturan Keamanan Wajib Sebelum Commit](#aturan-keamanan-wajib-sebelum-commit)
- [Pertanyaan?](#pertanyaan)

---

## Cara Berkontribusi

Ada banyak cara untuk membantu, tidak harus menulis kode:

| Kontribusi | Cara |
|---|---|
| 🐛 **Lapor bug** | Buka *issue* dengan template [Laporan Bug](.github/ISSUE_TEMPLATE/bug_report.md) |
| 💡 **Usul fitur** | Buka *issue* dengan template [Permintaan Fitur](.github/ISSUE_TEMPLATE/feature_request.md) |
| 📝 **Perbaikan dokumentasi** | Salah ketik, tautan rusak, penjelasan kurang jelas — kirim PR `docs/...` |
| 🔧 **Kirim Pull Request** | Perbaikan bug, fitur baru, atau refactor sesuai konvensi di bawah |
| 💬 **Diskusi & review** | Bantu jawab *issue*, beri masukan konstruktif pada PR orang lain |

Sebelum membuat *issue* baru, cari dulu apakah masalah serupa sudah pernah dilaporkan.

---

## Setup Lingkungan Development Lokal

### Prasyarat

| Komponen | Versi disarankan | Catatan |
|---|---|---|
| **Node.js** | ≥ 20 (diuji di 25) | npm ≥ 10 |
| **Python** | ≥ 3.11 (diuji di 3.14) | `python3 -m venv` tersedia |
| **MySQL** | 8.x / 9.x | charset `utf8mb4` |
| **Git** | terbaru | untuk clone & fork |

### 1. Clone repository

```bash
git clone https://github.com/alifibn/WArsip.git
cd WArsip
```

*(Bila Anda bukan maintainer, fork dulu repositori ini lalu clone fork Anda — lihat [Alur Kerja Git](#alur-kerja-git--pull-request).)*

### 2. Siapkan database MySQL

```bash
# macOS (Homebrew) — jika MySQL belum berjalan
brew services start mysql

# Buat database `warsip` + seluruh tabel (idempoten, tanpa DROP)
mysql -u root -p < database/schema.sql
```

### 3. Jalankan microservice Python (port 4444)

```bash
cd python-service
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env               # samakan PYTHON_SERVICE_KEY dengan backend
uvicorn app.main:app --host 127.0.0.1 --port 4444
```

Cek: `curl http://127.0.0.1:4444/health`

### 4. Jalankan backend Node.js (port 3333)

```bash
# terminal baru
cd backend
cp .env.example .env               # isi ADMIN_PASSWORD, JWT_SECRET, kredensial MySQL, service key
npm install
npm run seed                       # data dummy + file fisik + thumbnail (butuh Python service aktif)
npm run migrate                    # jamin tabel riwayat chat + migrasi wa_* → whatsapp_* (aman diulang)
npm run dev                        # http://localhost:3333
```

Cek: `curl http://localhost:3333/api/health`

> **Perhatian:** `npm run seed` mengosongkan (TRUNCATE) tabel arsip dan menghapus isi
> `storage/`. Jangan jalankan pada data penting. Riwayat chat WhatsApp
> (`whatsapp_chats`, `whatsapp_messages`) **tidak** dihapus oleh seeder.

Skrip verifikasi yang berguna (tanpa perlu scan QR WhatsApp):

```bash
npm run verify:whatsapp   # persistensi & deduplikasi riwayat chat
npm run verify:search     # perintah /cari + kirim ulang file
npm run verify:access     # RBAC, whitelist WhatsApp & multi-nomor akun
npm run verify:wa-lid     # akses bot untuk pengirim ber-JID LID
```

### 5. Jalankan frontend React (port 8888)

```bash
# terminal baru
cd frontend
cp .env.example .env               # opsional untuk lokal
npm install
npm run dev                        # http://localhost:8888
```

Login memakai `ADMIN_USERNAME` / `ADMIN_PASSWORD` dari `backend/.env` (nilai awal/bootstrap).
Vite mem-proxy `/api` dan `/socket.io` ke `http://127.0.0.1:3333`, sehingga frontend tidak
perlu mengetahui port backend.

### Ringkasan port

| Layanan | URL |
|---|---|
| Frontend React (Vite) | `http://localhost:8888` |
| Backend Fastify | `http://localhost:3333` |
| Microservice Python | `http://127.0.0.1:4444` |

Rincian konfigurasi `.env`, seeder, dan struktur proyek tersedia di [`README.md`](README.md).

---

## Konvensi & Standar Kode WArsip

> **Penting:** Konvensi di bagian ini **wajib diikuti**. Pull Request yang melanggarnya
> akan diminta menyesuaikan sebelum bisa di-*merge*.

### Frontend

- **React 19 (Vite 8) dengan plain JavaScript / JSX** — hanya `.js` dan `.jsx`.
  **JANGAN menggunakan TypeScript** (tanpa `.ts`/`.tsx`, tanpa `tsconfig.json`, tanpa tipe
  `interface`/`type` ala TypeScript).
- **Tailwind CSS v4** dengan konfigurasi CSS-first `@theme` di `frontend/src/index.css` —
  tanpa file `tailwind.config.js`.
- Komponen ditulis sebagai fungsi dengan *hooks*; state global memakai Context yang sudah
  ada (`Theme`, `Toast`, `Auth`, `Realtime`).
- Panggilan API melalui helper `frontend/src/lib/api.js` (axios) — jangan menebar `fetch`
  mentah di dalam komponen.
- Struktur mengikuti pola yang ada: halaman di `src/pages/`, komponen per domain di
  `src/components/<domain>/`, util murni di `src/lib/`.

### Tipografi & Desain (Neutral Elegance)

- Font utama **Lexend** (Google Fonts, `wght 100..900`) untuk seluruh teks UI — heading,
  body, tombol, input, select, modal, toast, tabel, sidebar, dan halaman login.
  **JetBrains Mono** hanya untuk garis pohon (`├──`, `└──`, `│`).
- Estetika **Neutral Elegance** wajib dipertahankan — warna hangat netral dengan aksen
  sage/emerald redup, **tanpa** gradasi neon atau warna mencolok.
- **Wajib mendukung Light Mode dan Dark Mode.** Setiap elemen baru harus diuji pada kedua
  tema memakai token tema di `index.css` (jangan hardcode satu mode saja):

  | Token | Light Mode | Dark Mode |
  |---|---|---|
  | Background | `#FAF9F7` | `#111110` |
  | Card | `#FFFFFF` | `#191917` |
  | Border | `#E5E2DC` | `#2A2926` |
  | Text | `#1C1B18` | `#F2F0EB` |
  | Aksen | `#1F3A34 → #2E564B` | `#2A5448 → #1D2926` |

- Ikon memakai `lucide-react`; grafik memakai Recharts. Toast/notifikasi memakai
  komponen `ui/` yang sudah ada, bukan `alert()`.

### Backend

- **Node.js (Fastify 5)** dengan ESM (`"type": "module"`), entry `backend/src/server.js`.
- **Prepared statements wajib** untuk seluruh query MySQL — gunakan placeholder `?` pada
  `pool.query` / `pool.execute`. Jangan pernah menyisipkan nilai langsung ke string SQL.
  Wildcard `LIKE` di-escape dan `ORDER BY` berasal dari whitelist tetap.
- **Validasi anti path traversal wajib** pada setiap operasi file/folder (buat, rename,
  pindah, upload, unduh, hapus): lewati `sanitizeName()` dan pastikan path absolut tetap
  berada di dalam `STORAGE_ROOT`. Jangan melemahkan atau melewati pengecekan ini.
- Semua endpoint kecuali `GET /api/health` dan `POST /api/auth/login` wajib terautentikasi;
  endpoint admin memakai hook `requireAdmin`, dan endpoint data wajib memfilter baris
  sesuai scope perusahaan pengguna (`getRequestScope` / `assertCompanyAccess`) — jangan
  menambah endpoint baru tanpa pengecekan akses.
- Pesan error/validasi memakai bahasa Indonesia yang konsisten dengan endpoint yang ada.
- Hindari menambah dependensi baru tanpa alasan kuat — jelaskan alasannya di deskripsi PR.

### Database

- Perubahan skema **wajib aditif dan idempoten**: `CREATE TABLE IF NOT EXISTS`, serta
  `ADD COLUMN` / `ADD INDEX` hanya bila belum ada. **Jangan** memakai `DROP TABLE` atau
  `TRUNCATE` di migrasi.
- **Jangan mengubah atau menghapus tabel riwayat chat WhatsApp yang bersifat permanen** —
  `whatsapp_chats` dan `whatsapp_messages`. Data tersebut harus tetap utuh lintas migrasi,
  restart, dan seeder; memori RAM hanya untuk sesi interaktif bot.

### Microservice Python

- FastAPI, hanya mendengarkan di `127.0.0.1`, dan seluruh request wajib menyertakan header
  `X-Service-Key`.
- Gunakan `safe_resolve` (memastikan path berada di dalam `STORAGE_ROOT`) setiap kali
  mengakses file.

### Gaya penulisan

- UTF-8, 2 spasi untuk JS/JSX/CSS/JSON dan 4 spasi untuk Python (ikuti file sekitarnya),
  akhiri file dengan newline.
- Jangan menyertakan data pribadi, nomor asli, atau kredensial di kode maupun komentar.

---

## Alur Kerja Git & Pull Request

### 1. Fork & clone

1. Buka <https://github.com/alifibn/WArsip> lalu klik **Fork**.
2. Clone fork Anda dan tambahkan upstream:

```bash
git clone https://github.com/<username-anda>/WArsip.git
cd WArsip
git remote add upstream https://github.com/alifibn/WArsip.git
git fetch upstream
```

### 2. Buat branch dari `main`

```bash
git checkout main
git pull upstream main
git checkout -b feat/nama-fitur
```

Gunakan penamaan branch yang rapi:

| Prefix | Kegunaan | Contoh |
|---|---|---|
| `feat/nama-fitur` | Fitur baru | `feat/ekspor-kategori-zip` |
| `fix/nama-bug` | Perbaikan bug | `fix/preview-pdf-dark-mode` |
| `docs/nama-dokumen` | Dokumentasi | `docs/panduan-deploy` |

### 3. Commit dengan Conventional Commits

Format: `type(scope): ringkasan singkat` — scope opsional, deskripsi ditulis konsisten
dengan riwayat repo.

```bash
feat(arsip): tambah tombol ekspor kategori ke ZIP
fix(whatsapp): perbaiki normalisasi nomor pada JID LID
docs: lengkapi panduan kontribusi dan kode etik
refactor(frontend): pisahkan logika pohon ke lib/treeOps
```

Jenis `type` yang dipakai: `feat`, `fix`, `docs`, `refactor`, `style`, `chore`, `test`.

### 4. Pastikan semuanya bersih sebelum PR

- Jalankan `npm run dev` di `backend/` dan `frontend/` — **tidak boleh ada error** di
  console browser maupun terminal.
- Jalankan skrip verifikasi yang relevan (`npm run verify:*`) bila menyentuh backend
  atau bot WhatsApp.
- Uji tampilan pada **Light Mode** dan **Dark Mode**.
- Bila mengubah perilaku publik, perbarui `README.md` terkait.

### 5. Kirim Pull Request

1. Push branch Anda ke fork: `git push origin feat/nama-fitur`.
2. Buka Pull Request ke branch `main` pada `alifibn/WArsip` — template PR akan terisi
   otomatis; lengkapi seluruh checklist-nya.
3. Kaitkan *issue* terkait (mis. `Closes #12`).
4. Tunggu *review*; bila ada permintaan perubahan, tambahkan commit baru pada branch yang
   sama.

> PR yang belum lulus checklist pengujian maupun checklist keamanan tidak akan di-*merge*.

---

## Aturan Keamanan Wajib Sebelum Commit

> **Perhatian:** Repository ini publik. Pelanggaran aturan keamanan dapat menyebabkan
> kontribusi ditolak dan akses kolaborasi dicabut.

**DILARANG meng-commit:**

- File `.env` dalam bentuk apa pun (`.env`, `.env.local`, `.env.production`, `.env.*.local`)
  — hanya `.env.example` berisi placeholder yang boleh di-commit.
- Sesi autentikasi WhatsApp: `auth_info*`, `.wwebjs_auth*`, `.wwebjs_cache/`, `.sessions/`.
- Folder `storage/` dan `uploads/` (arsip fisik, thumbnail, `.inbox/`), `node_modules/`,
  `.venv/`, maupun `dist/`.
- Kredensial apa pun: password, hash, token, `JWT_SECRET`, service key, kredensial
  database, atau manifest impor lokal (`bulk-import-manifest*.json`).
- Data pribadi: nomor telepon asli, IP/alamat server produksi, email/alamat pribadi, isi
  arsip, atau percakapan WhatsApp nyata.

**WAJIB dilakukan:**

- Selalu gunakan **nomor dummy** — misal `08123456789` — untuk contoh, placeholder,
  dokumentasi, maupun data pengujian.
- Periksa file yang akan masuk commit sebelum push:

```bash
git status
git diff --cached --name-only
```

- Bila tidak sengaja meng-commit rahasia: **jangan** lanjut push — batalkan commit lokal
  (`git reset HEAD~1`), rotasi kredensial terkait, lalu buat commit bersih. Bila sudah
  ter-push, segera laporkan ke maintainer agar riwayat dapat dibersihkan.

---

## Pertanyaan?

- Buka *issue* di repository GitHub.
- Baca juga [`README.md`](README.md) untuk dokumentasi arsitektur & fitur, serta
  [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) untuk standar perilaku komunitas.

Terima kasih telah membantu membuat WArsip lebih baik!




