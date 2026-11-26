# PeerAssessment — Web Peer Assessment Kelompok (Vue.js + Neon Console)

Aplikasi web untuk melakukan **Peer Assessment** saat presentasi kelompok. Ketika 1 kelompok maju presentasi, semua teman sekelas dapat memberikan nilai secara individu, dan halaman **Dashboard** langsung menampilkan kelompok dengan **nilai tertinggi**, **nilai terendah**, peringkat lengkap, grafik perbandingan, serta rincian komentar penilai.

## Tech Stack
- **Frontend:** Vue 3 (`<script setup>`), Vue Router, Vite, Tailwind CSS v4, Lucide Icons
- **Backend API:** Node.js + Express (`server/index.js`)
- **Database:** Neon Console PostgreSQL (`@neondatabase/serverless`)

## Fitur Utama
1. **Dashboard Nilai (`/`)**
   - Kartu sorotan **Kelompok Nilai Tertinggi** (hijau) & **Kelompok Nilai Terendah** (merah/oranye).
   - Statistik **Rata-Rata Kelas** & **Total Penilaian Masuk**.
   - Banner otomatis jika ada kelompok yang berstatus **Sedang Maju**.
   - Grafik bar perbandingan & tabel peringkat lengkap dengan rincian per kriteria.
   - Modal **Detail Penilaian** untuk melihat semua nilai individu dan komentar dari teman kelas.
   - **Export CSV** untuk mengunduh rekap nilai.
2. **Form Peer Assessment Individu (`/nilai`)**
   - Otomatis memilih kelompok yang sedang maju.
   - Cegah penilaian ganda per penilai untuk kelompok yang sama, dan cegah menilai kelompok sendiri.
   - Rubrik berbobot otomatis:
     - Penguasaan Materi (**35%**)
     - Penyampaian & Komunikasi (**25%**)
     - Desain Slide / Visual (**20%**)
     - Kekompakan & Sesi Q&A (**20%**)
   - Preview nilai akhir & grade secara live sebelum submit.
3. **Kelola Kelompok (`/kelola`)**
   - Tambah & hapus kelompok beserta topik dan daftar anggota.
   - Tombol 1-klik **Mulai Presentasi** untuk menandai kelompok yang sedang maju.

## Cara Menghubungkan ke Neon Console
1. Buka [Neon Console](https://console.neon.tech) dan buat project baru (atau gunakan project yang sudah ada).
2. Di halaman **Dashboard** project Neon, klik **Connect** lalu salin **Connection string** (format: `postgresql://...`).
3. Salin file `.env.example` menjadi `.env`:
   ```bash
   cp .env.example .env
   ```
4. Tempel connection string Neon ke dalam `DATABASE_URL` di `.env`:
   ```env
   DATABASE_URL="postgresql://neondb_owner:PASSWORD@ep-xxxx.aws.neon.tech/neondb?sslmode=require"
   PORT=3001
   ```
5. Jalankan inisialisasi tabel (opsional, server juga otomatis membuat tabel saat startup):
   ```bash
   npm run db:init
   ```
   *(Anda juga dapat menjalankan query SQL di `server/schema.sql` langsung melalui Neon SQL Editor.)*

> **Catatan:** Jika `DATABASE_URL` belum diisi, aplikasi tetap bisa langsung dijalankan dalam **Mode Demo** (data sementara di memori) untuk uji coba cepat.

## Menjalankan Aplikasi
```bash
# 1. Install dependencies
npm install

# 2. Jalankan mode development (API + Vue Frontend bersamaan)
npm run dev
```
Buka browser ke `http://localhost:5173`.

Untuk production build:
```bash
npm run build
npm start
```
