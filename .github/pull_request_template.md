## Ringkasan Perubahan

<!-- Jelaskan secara singkat apa yang diubah dan mengapa perubahan ini diperlukan. -->

## Jenis Perubahan

- [ ] 🐛 Bug fix (`fix`) — memperbaiki perilaku yang salah
- [ ] ✨ New feature (`feat`) — menambahkan fitur baru
- [ ] 📝 Docs (`docs`) — perubahan dokumentasi
- [ ] ♻️ Refactor — perubahan struktur kode tanpa mengubah perilaku
- [ ] 🎨 UI/Style — penyesuaian tampilan (Lexend / Neutral Elegance)

## Issue Terkait

<!-- Contoh: Closes #12 / Refs #34 -->

## Cara Pengujian

<!-- Langkah singkat untuk menguji perubahan ini di lingkungan lokal -->

1.
2.
3.

## Checklist Pengujian

- [ ] Backend berjalan normal di `http://localhost:3333` (`npm run dev` di `backend/`)
- [ ] Microservice Python berjalan normal di `http://127.0.0.1:4444`
- [ ] Frontend berjalan normal di `http://localhost:8888` (`npm run dev` di `frontend/`)
- [ ] Tidak ada error di console browser (F12) maupun terminal backend
- [ ] Tampilan diuji pada **Light Mode** dan **Dark Mode**
- [ ] Font **Lexend** tetap dipakai dan estetika **Neutral Elegance** terjaga
- [ ] Frontend memakai **plain JavaScript / JSX** (tidak ada TypeScript / `.ts` / `.tsx`)
- [ ] Query MySQL memakai prepared statements (`?`) dan validasi anti path traversal tidak dilemahkan
- [ ] Tabel riwayat chat WhatsApp (`whatsapp_chats`, `whatsapp_messages`) tidak diubah atau dihapus

## Checklist Keamanan (Wajib)

- [ ] Tidak ada file `.env` yang ikut ter-commit
- [ ] Tidak ada sesi WhatsApp (`auth_info*`, `.wwebjs_auth*`) yang ikut ter-commit
- [ ] Tidak ada isi `storage/` / `uploads/` maupun arsip asli yang ikut ter-commit
- [ ] Tidak ada kredensial, token, IP server, maupun nomor pribadi di diff (gunakan dummy `08123456789`)

## Catatan untuk Reviewer

<!-- Hal yang perlu diperhatikan saat review, misalnya perubahan skema DB, migrasi, atau keputusan teknis. -->
