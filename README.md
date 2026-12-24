# WARVIS — Sistem Kasir & Asisten Multi-Agent AI Toko Sembako

**WARVIS** (*Warvis Pixel Edition*) adalah aplikasi web sistem kasir (POS), manajemen stok/batch kedaluwarsa, dan asisten keputusan **Multi-Agent AI berbasis Human-in-the-Loop (HITL)** untuk toko sembako.

- **Live Demo:** [https://warvis.vercel.app](https://warvis.vercel.app)
- **Akun Demo Pemilik Toko:** `pemilik@warvis.test` / `Warvis123!`
- **Akun Demo Karyawan:** `karyawan@warvis.test` / `Warvis123!`

Seluruh perhitungan angka penting (stok, HPP rata-rata tertimbang, sisa hari cakupan stok, estimasi habis stok, batas margin promo, dan selisih nota) dijalankan oleh kode deterministik di backend. AI berperan dalam ekstraksi foto, penalaran strategi promo per batch, pemahaman perintah bahasa natural, serta penyusunan usulan keputusan yang tetap membutuhkan persetujuan pemilik toko.

## Tech Stack

- **Framework:** Next.js 16.5 (App Router + Turbopack), React 19, TypeScript
- **Styling:** Tailwind CSS v4 (layout bersih & responsif, light/dark mode)
- **Database & ORM:** **PostgreSQL (Supabase)** + `postgres` (`postgres-js`) + Drizzle ORM (`drizzle-orm/pg-core`, `drizzle-kit`)
- **AI:** Vercel AI SDK (`ai`) + Google Gemini (`@ai-sdk/google` / REST API, `gemini-3.5-flash` atau `gemini-3.5-flash-lite`)
- **Pemindai & Visualisasi:** `html5-qrcode`, `qrcode`, `recharts`, `zod`

## Fitur Utama

1. **Autentikasi, Multi-Toko & Role (`owner` / `employee`)**
   - Registrasi toko baru (`/daftar`), login (`/login`) dengan proteksi rate-limit (`login_attempts`), session HTTP-only (`auth_sessions`), serta pengelolaan akun karyawan (`/kelola-karyawan`).
2. **Dashboard & Kotak Persetujuan HITL (`/`)**
   - Kartu ringkasan interaktif (omzet, nilai total stok, stok kritis `< 3 hari`, batch mendekati kedaluwarsa `< 30 hari`), tabel monitoring top 5 prioritas, strip 3 aktivitas terbaru, dan **Kotak Persetujuan** top 3 usulan dengan detail rencana belanja/promo lengkap.
3. **Kasir FEFO, Smart Nudge & Sinkronisasi HP (`/kasir`)**
   - Katalog produk dengan status batch (`TERKUNCI EXP`, badge `Promo -X%` khusus batch `promo_aktif` yang sudah disetujui pemilik, jumlah stok layak jual), tombol **Foto / Scan Barang**, serta sinkronisasi barcode otomatis dari `/hp-pemindai`.
   - **FEFO Smart Nudge (`Pilih Batch`):** Saat pembeli mengambil produk yang memiliki batch diskon mendekati EXP, kasir otomatis melihat kartu **Saran Hemat Buat Pembeli** dengan pilihan eksplisit **Pakai yang Diskon** vs **Pakai Stok Baru**.
   - Pilihan batch kasir dikirim melalui `preferredBatchCode` ke `/api/kasir/checkout` sehingga stok dan harga yang terpotong di database benar-benar akurat sesuai keputusan kasir.
4. **Barang & Stok (`/barang-stok`)**
   - Daftar produk ringkas, panel rincian batch & tanggal kedaluwarsa sticky di desktop, tambah produk manual, dan edit harga jual tanpa mengubah HPP historis.
5. **Barang Masuk 2 Tahap — Intake Agent (`/barang-masuk`)**
   - **Tahap 1 (Foto Kemasan):** Upload foto kemasan barang satu per satu ke dalam satu draf aktif (`draftId` bersama).
   - **Tahap 2 (Foto Nota & Rekonsiliasi 1-per-1):** Upload foto nota belanja supplier, lalu backend mencocokkan item foto vs nota (termasuk toleransi beda satuan volume vs kemasan seperti `1 ltr` vs `ktk`) dengan status `cocok`, `selisih_jumlah`, `harga_naik`, `barang_baru`, atau `belum_difoto`.
   - Konfirmasi (Gerbang 2) secara atomik memperbarui stok, mencatat batch EXP baru, dan menghitung ulang HPP rata-rata tertimbang.
6. **Barang Keluar (`/barang-keluar`)**
   - Kartu rekomendasi tarik batch yang sudah/segera EXP, input manual, dan mode **Foto (AI Vision)** via `/api/stock-out/extract` untuk membaca produk, kondisi, alasan keluar, dan batch yang sesuai sebelum dikonfirmasi.
7. **HP Pemindai & Pairing Perangkat (`/hp-pemindai`, `/pengaturan`)**
   - Halaman khusus HP untuk **Barcode Kasir** (`html5-qrcode` + input manual), **Nota / Kemasan Masuk**, dan **Barang Keluar**.
   - Pairing perangkat dengan `syncToken` dan QR code di `/pengaturan` lengkap dengan panduan penggunaan.
8. **Promo AI Per Batch, Analisis AI, Analisis Wilayah, Asisten & Laporan**
   - **Promo & Kedaluwarsa (`/promo`):** **Hybrid Smart Promo Agent (`POST /api/promo/suggest`)** yang menghitung `daysLeft`, `dailySalesRate` (7 hari terakhir), `daysToSellOut`, deteksi batch lebih baru, dan batas margin aman di backend, lalu memanggil Gemini AI untuk memilih strategi (**Belum Perlu Diskon**, **Cocok Didiskon**, **Cocok Paket Hemat**, atau **Cek / Tarik dari Rak**) beserta alasan bahasa santai & tips kasir. Dilengkapi guardrail margin deterministik dan fallback aman jika API key tidak tersedia.
   - **Analisis AI (`/analisis-ai`):** Grafik utama dengan toggle `Omzet | Transaksi` (**7 Hari** & **30 Hari** harian, rentang **> 60 hari** agregasi bulanan), donut kontribusi kategori, dan panel `Cakupan & Restock | Top 5 Terlaris`.
   - **Analisis Wilayah (`/analisis-wilayah`):** Peta dan peringkat harga **30 provinsi Indonesia (150 kota/kabupaten)** untuk **20 komoditas berbeda** dengan pemilih provinsi dan ringkasan perbandingan regional.
   - **Asisten Warvis AI (`/asisten`):** Chat *Orchestrator* (khusus `owner`) dengan timeline agen collapsible dan **Surat Antrean** berdetail lengkap.
   - **Laporan & Riwayat (`/laporan`):** Tab `Barang Masuk`, `Barang Keluar`, `Transaksi`, dan `Audit Log` beserta modal detail & ekspor CSV.

## Ringkasan API Routes (`src/app/api/`)

| Endpoint | Method | Role | Fungsi |
| --- | --- | --- | --- |
| `/api/auth/register` | `POST` | Publik | Registrasi toko & akun pemilik (Drizzle transaction) |
| `/api/auth/login` | `POST` | Publik | Login email/username + session cookie |
| `/api/auth/logout` | `POST` | Authenticated | Hapus session |
| `/api/auth/me` | `GET` | Authenticated | Info pengguna aktif |
| `/api/bootstrap` | `GET` | `owner`, `employee` | Data awal toko (query aman untuk Supabase pooler) |
| `/api/products` | `POST`, `PATCH` | `owner` / `owner, employee` | Tambah produk baru / edit harga jual |
| `/api/kasir/checkout` | `POST` | `owner`, `employee` | Proses transaksi kasir & potong stok sesuai `preferredBatchCode` / FEFO |
| `/api/intake/extract` | `POST` | `owner`, `employee` | Ekstraksi foto `kemasan`/`nota` + rekonsiliasi 1-per-1 |
| `/api/intake/confirm` | `POST` | `owner`, `employee` | Konfirmasi draf barang masuk ke stok & HPP |
| `/api/stock-out/extract` | `POST` | `owner`, `employee` | Ekstraksi AI foto barang keluar / scan produk |
| `/api/stock-out` | `POST` | `owner`, `employee` | Catat barang keluar non-penjualan & kurangi batch |
| `/api/scanner/pair` | `GET`, `POST` | `owner`, `employee` | Info perangkat & pairing HP via `syncToken` |
| `/api/scanner/events` | `GET`, `POST`, `PATCH` | `owner`, `employee` | Antrean sinkronisasi scan (`barcode`, `nota`, `keluar`) |
| `/api/promo/suggest` | `POST` | `owner` | Analisis Hybrid Smart Promo AI per batch dengan guardrail margin |
| `/api/promo/decide` | `POST` | `owner` | Setujui/ubah/lewati usulan promo EXP & sinkronisasi gerbang HITL |
| `/api/approvals/decide` | `POST` | `owner` | Setujui/tolak aksi di Kotak Persetujuan |
| `/api/assistant` | `POST` | `owner` | Chat Asisten Multi-Agent AI Warvis |
| `/api/employees` | `GET`, `POST` | `owner` | Daftar & tambah karyawan |
| `/api/employees/[id]` | `PATCH` | `owner` | Nonaktifkan karyawan / reset password |
| `/api/settings` | `POST` | `owner` | Simpan profil toko, wilayah, margin, perangkat, email |

## Transparansi Data & Arsitektur AI

- **Bukan model yang melatih ulang diri sendiri:** Warvis menggunakan pendekatan **context-aware AI** — setiap kali pemilik toko meminta saran, Gemini membaca konteks stok, batch EXP, transaksi 7 hari terakhir, dan pengaturan margin terbaru dari database.
- **Data Analisis Wilayah:** Peta 30 provinsi (150 kota/kabupaten) dan 20 komoditas saat ini menggunakan **data baseline sintetis** agar seluruh wilayah Indonesia tetap stabil dan konsisten saat demo (*cold-start*), sambil menjaga label sumber secara transparan. Integrasi sumber resmi (mis. PIHPS/BPS) atau benchmark anonim dari riwayat kulakan antar-pengguna masuk dalam roadmap pengembangan berikutnya.
- **Human-in-the-Loop (HITL):** Usulan promo hanya berlaku di `/kasir` setelah disetujui pemilik (`promo_aktif`). Batas margin minimum toko selalu divalidasi ulang secara deterministik di backend.

## Cara Menjalankan di Lokal

### 1. Prasyarat
- Node.js 20+ dan npm
- Project **Supabase (PostgreSQL)**

### 2. Instalasi Dependensi
```bash
npm install
