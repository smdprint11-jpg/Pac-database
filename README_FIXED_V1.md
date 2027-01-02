# Pac-database Fixed V1 — Stabilisasi data dan notifikasi
Baseline: GitHub smdprint11-jpg/Pac-database, main commit 2b052c166aecd676a23aceac11f7aa44dd33cc6e.

## Isi paket
Source lengkap termasuk aset asli, konfigurasi Wrangler, npm dan Bun lockfile, pengujian regresi dan CHANGELOG_FIXED_V1.md. Tidak termasuk .git, .env lokal, node_modules atau dist (hasil build dibuat ulang). Tidak ada deploy, push, atau perubahan data produksi yang dilakukan.

## Uji lokal
Gunakan Node.js 24 atau lebih baru (regresi memakai node:sqlite), dari folder ini:
```sh
npm ci
npm run lint
npm test
npm run build
```
Hasil build berada di dist/. Jangan menganggap npm run dev setara dengan Worker: ia memakai Express/SQL dengan konfigurasi berbeda. Uji Worker terlebih dahulu pada lingkungan staging yang memiliki database D1 dan KV khusus staging. Wrangler konfigurasi dalam repo masih membawa binding produksi asli; ganti ID binding untuk staging, jangan menjalankan deploy dengan konfigurasi asli tanpa backup dan persetujuan pemilik.

## Sebelum deploy produksi
1. Backup D1 dan KV, termasuk koleksi app_state_collections, user dan notifikasi. Jangan mengimpor seed.
2. Pastikan database utama memang D1 app_state_collections. Jika sumber data asli adalah Google Sheets, database PHP/MySQL, atau tabel SQL relasional lain, perlu rekonsiliasi terpisah; paket ini tidak memigrasikan atau menyatukan sumber tersebut.
3. Uji staging dengan akun Super Admin, Admin PAC, Operator Ranting A, Operator Ranting B serta dua akun pada ranting yang sama.
4. Input dan edit satu anggota di A, refresh di A dan PAC; cek B tidak melihatnya. Edit profil A; hitung bahwa ID unit tetap unik. Uji izin hapus dan edit dengan akun terbatas.
5. Operator A mengajukan SP -> hanya Admin PAC/Super Admin menerima pemberitahuan. Admin PAC memverifikasi SP A -> hanya operator A menerima. Gunakan dropdown penerima untuk notifikasi manual.
6. Tandai dibaca/hapus notifikasi dalam satu akun; pastikan akun lain tidak berubah. Uji refresh dan dua tab dengan peran berbeda, serta perubahan simultan untuk konflik versi.
7. Periksa data yang sudah terlanjur tercampur di backup sebelum pemulihan manual. V1 mencegah jalur tercampur yang diuji, tidak menebak ulang unit pemilik record historis.
8. Setelah deploy, login kembali. Sesi Worker kini mengutamakan D1; sesi lama yang hanya ada di KV tidak lagi diterima.
9. Reset total dan Google sign-in ditahan sementara: gunakan login username/password; jangan reset data asli. Aktifkan kembali Google hanya setelah verifikasi token dan penerbitan sesi server telah diuji.

## Hasil pengujian
- npm install: berhasil; package-lock.json dan bun.lock diselaraskan dengan esbuild 0.28.x.
- npm run lint: berhasil.
- npm run build: berhasil; Vite masih memberi peringatan chunk >500 kB (bukan error).
- npm test: 13 pengujian lulus (7 regresi Worker termasuk D1 yang disimulasikan dengan SQLite dan KV Map, 2 regresi utilitas frontend, dan 4 unit test scoring yang sudah ada).
- Belum melakukan browser end-to-end atau pengujian pada akun/database Cloudflare produksi. Express dan Pages mendapat penyesuaian kompatibilitas dasar namun tidak diuji integrasi dengan PostgreSQL/Cloudflare Pages. Backend PHP/MySQL tidak diubah.
- Pembaruan melalui API Worker menggunakan D1 sebagai sumber utama, dengan batch atomik + guard versi untuk PATCH state, delete, dismiss, dan verifikasi. KV-only tidak memiliki transaksi lintas permintaan yang sama. Operasi lain (contoh layout, akun) masih membutuhkan uji konkurensi tambahan.
- Perubahan eksternal langsung ke database tanpa memperbarui versi tidak otomatis terdeteksi oleh polling; gunakan Sinkronkan Ulang. Google Sheets mirror lama hanya digunakan pada verifikasi tertentu dan bukan sumber utama pada Worker.
- Konflik versi ditolak; perubahan yang gagal tidak otomatis diputar ulang untuk menghindari overwrite. Catat input dan masukkan kembali setelah sinkronisasi server. Status baca historis global tidak dapat dipastikan per akun sehingga dianggap belum dibaca, bukan dipindahkan secara otomatis ke akun tertentu.
