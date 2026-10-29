# Rasaji 1.0

**Temukan resep rumahan dari bahan yang kamu punya.** Rasaji adalah katalog resep masakan Indonesia yang membantu pengguna mencari menu, membaca langkah memasak, dan menyimpan resep favorit.

## Keunggulan

- **Pencarian yang relevan** — cari resep berdasarkan nama, bahan, kategori, atau kata kunci.
- **Jelajah yang praktis** — temukan resep lewat kategori, menu terbaru, dan resep populer.
- **Panduan memasak terstruktur** — bahan dan langkah tersedia dalam tampilan yang mudah diikuti.
- **Resep favorit tersimpan** — akun pengguna dapat menyukai dan menyimpan resep.
- **Konten terkelola** — admin dapat meninjau dan memperbarui data resep.

## Teknologi

React · TypeScript · Vite · Express · Prisma · PostgreSQL

## Menjalankan lokal

1. Pasang dependency: `npm ci`
2. Salin `.env.example` menjadi `.env`, lalu isi `DATABASE_URL` PostgreSQL dan `SESSION_SECRET`.
3. Siapkan tabel: `npm run db:push`
4. Jalankan backend dengan `npm start` dan frontend dengan `npm run dev` di dua terminal.
5. Buka <http://localhost:5173>.

Database baru tidak berisi resep otomatis. Untuk memuat 10 resep sampel, jalankan `npm run db:import -- datasets/ayam-sample.json`. Periksa lisensi sumber data sebelum menerbitkan resep.
