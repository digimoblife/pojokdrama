# PojokDrama (web)

Next.js (App Router) + TypeScript + PostgreSQL (Drizzle). Dokumen produk dan desain ada di `../docs/`.

## Menjalankan di lokal

```bash
cp .env.example .env.local   # lalu isi DATABASE_URL
npm install
createdb pojokdrama          # PostgreSQL 15+
npm run db:migrate           # terapkan skema
npm run db:seed              # paket, pengaturan, dan 32 judul contoh
npm run dev                  # http://localhost:3000
```

Perintah lain: `npm run build`, `npm run typecheck`, `npm run db:generate` (setelah mengubah `src/db/schema.ts`).

Produksi: lihat `../docs/deployment.md` (VPS, nginx, systemd, cadangan). Seed produksi: `npm run db:seed -- --no-sample` (tanpa judul contoh). Pembaruan: `./deploy/deploy.sh`.

## Admin

Buat akun admin lalu buka `/dashboard/admin` (tidak diindeks mesin pencari, sesi 12 jam, 5 percobaan login per 10 menit):

```bash
npm run admin:create -- email@contoh.com "Nama" "kata-sandi-min-12-karakter"
```

Fitur: ringkasan, katalog (cari, filter, edit metadata dan status), editor URL video per episode dengan Cek URL (penjaga SSRF), impor CSV/JSON dengan pratinjau dan konfirmasi (idempoten), paket dan harga, pengaturan kuota (termasuk episode gratis per serial), log audit, daftar video bermasalah. Tes parser impor: `npm test`.

## Akun dan pemutaran

- Daftar/masuk di `/masuk` (email + password, atau Google bila `GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET` diisi), profil di `/akun` (riwayat, favorit, transaksi).
- Lupa password di `/masuk/lupa`: tautan sekali pakai 60 menit lewat email, semua sesi dicabut setelah ganti. Tanpa `SMTP_HOST` di pengembangan, email dicetak ke log server.
- Google Cloud Console: buat OAuth client tipe Web application, Authorized redirect URI `{SITE_URL}/api/auth/google/callback` (mis. `https://pojokdrama.com/api/auth/google/callback`).
- Pemutar di halaman judul memanggil `POST /api/play` (cek kuota, batas episode gratis, 720p premium, satu stream per akun) lalu heartbeat `POST /api/play/heartbeat` tiap 30 detik.
- Video selalu lewat proxy: produksi memakai nginx (`deploy/nginx/video.conf`, isi `VIDEO_SECRET`, `INTERNAL_KEY`, `VIDEO_BASE_URL`); lokal memakai `/api/dev-video` otomatis.
- Untuk mencoba pemutaran lokal, arahkan `media_sources.origin_url` ke file mp4 yang bisa dijangkau dan mendukung HTTP Range.
- Premium manual: admin > Pengguna > buka pengguna > Beri membership (paket atau jumlah hari, alasan wajib, durasi ditambahkan ke sisa premium). Di halaman yang sama: cabut membership, blokir (mengeluarkan dari semua perangkat), dan kirim tautan reset password.

## Status (M0 selesai, M1 hampir selesai, M2 sebagian)

Sudah: skema database, seed, halaman publik, tema terang/gelap, SEO dasar, dashboard admin dan impor katalog, akun email + password dan Google, reset password lewat email, profil, pemutar, kuota, token video, satu stream per akun, konfigurasi nginx.

Belum: pembayaran (M3), admin transaksi, analitik, `security_events`, section Lanjutkan Menonton di beranda, JSON-LD.

Poster: URL poster dari impor diunduh di latar belakang (setelah impor dan tiap 5 menit), diubah ke WebP 400x600, disimpan di `POSTER_DIR`, dan disajikan di `/poster/`. Jalankan manual: `npm run posters` (tambahkan `-- --retry` untuk mengulang yang gagal).

Catatan: halaman judul memakai `searchParams` (`?ep=`) sehingga dirender dinamis; status login diambil di klien (`/api/me`) agar nanti bisa ISR. UI admin memakai CSS prototipe, bukan TailAdmin. Pembatas percobaan login dan daftar ada di memori proses (cukup untuk satu instance).
