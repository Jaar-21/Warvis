# WARVIS — Sistem Kasir & Asisten Multi-Agent AI Toko Sembako

**WARVIS** (*Warvis Pixel Edition*) adalah aplikasi web sistem kasir (POS), manajemen stok/batch kedaluwarsa, dan asisten keputusan **Multi-Agent AI berbasis Human-in-the-Loop (HITL)** untuk toko sembako.

Seluruh perhitungan angka penting (stok, HPP rata-rata tertimbang, sisa hari cakupan stok, batas margin promo, dan selisih nota) dijalankan oleh kode deterministik, sementara AI membantu ekstraksi foto, pemahaman perintah bahasa natural, serta penyusunan usulan keputusan yang tetap membutuhkan persetujuan pemilik toko.

---

## Tech Stack

- **Framework:** Next.js 16.5 (App Router + Turbopack), React 19, TypeScript
- **Styling:** Tailwind CSS v4 (layout bersih & responsif, light/dark mode)
- **Database & ORM:** **PostgreSQL (Supabase)** + `postgres` (`postgres-js`) + Drizzle ORM (`drizzle-orm/pg-core`, `drizzle-kit`)
- **AI:** Vercel AI SDK (`ai`) + Google Gemini (`@ai-sdk/google`, default `gemini-4-hydrogen` dengan fallback otomatis ke `gemini-3.5-flash` → `gemini-3.5-flash-lite` via `src/lib/gemini.ts`)
- **Pemindai & Visualisasi:** `html5-qrcode`, `recharts`, `zod`

---

## Fitur Utama

1. **Autentikasi, Multi-Toko & Role (`owner` / `employee`)**
   - Registrasi toko baru (`/daftar`) dengan verifikasi **OTP 6 digit via email** (`/verify-otp`, dapat dimatikan sementara saat testing via `REQUIRE_EMAIL_OTP=false`), lupa/reset password (`/lupa-password`), login (`/login`) dengan proteksi rate-limit (`login_attempts`), serta session HTTP-only (`auth_sessions`).
2. **Dashboard & Kotak Persetujuan HITL (`/`)**
   - Kartu ringkasan interaktif (omzet, nilai total stok, stok kritis `< 3 hari`, batch mendekati kedaluwarsa `< 30 hari`), tabel monitoring top 5 prioritas, strip 3 aktivitas terbaru, dan **Kotak Persetujuan** top 3 usulan dengan **detail rencana belanja/promo lengkap** (`Lihat detail`: supplier, item × harga, batas & sisa modal, item ditunda).
3. **Kasir FEFO & Sinkronisasi HP (`/kasir`)**
   - Katalog produk rapi dengan status batch (`TERKUNCI EXP`, `DISKON EXP`, jumlah stok), tombol **Foto / Scan Barang** di header (terhubung ke `/api/stock-out/extract`), notifikasi batch diskon dekat EXP on-demand, keranjang pembayaran (`tunai`, `qris`, `transfer`) dengan chip nominal cepat bebas duplikat, penerimaan otomatis barcode dari `/hp-pemindai`, serta **Cetak Struk** di tab baru terpisah (fallback unduh `.html` jika pop-up diblokir agar modal tidak membeku).
4. **Barang & Stok (`/barang-stok`)**
   - Daftar produk ringkas, panel rincian batch & tanggal kedaluwarsa sticky di desktop, stok layak jual vs fisik/expired yang konsisten, tambah produk manual, edit harga jual & **barcode opsional** (termasuk pencarian berdasarkan barcode), serta nonaktifkan produk dengan peringatan nilai stok.
5. **Barang Masuk 2 Tahap — Intake Agent (`/barang-masuk`)**
   - **Tahap 1 (Foto Kemasan):** Upload foto kemasan barang satu per satu ke dalam satu draf aktif (`draftId` bersama).
   - **Tahap 2 (Foto Nota & Rekonsiliasi 1-per-1):** Upload foto nota belanja supplier, lalu backend mencocokkan item foto vs nota (termasuk mengabaikan beda satuan volume vs kemasan seperti `1 ltr` vs `ktk`) dengan status `cocok`, `selisih_jumlah`, `harga_naik`, `barang_baru`, atau `belum_difoto`.
   - Konfirmasi (Gerbang 2) secara atomik memperbarui stok, mencatat batch EXP baru, dan menghitung ulang HPP rata-rata tertimbang.
6. **Barang Keluar (`/barang-keluar`)**
   - Kartu status/rekomendasi tarik batch yang sudah/segera EXP, input manual, dan mode **Foto (AI Vision)** via `/api/stock-out/extract` untuk membaca produk, kondisi, alasan keluar, dan batch yang sesuai sebelum dikonfirmasi.
7. **HP Pemindai & Pairing Perangkat (`/hp-pemindai`, `/pengaturan`)**
   - Halaman khusus HP untuk:
     - **Barcode Kasir:** kamera live (`html5-qrcode`) + input barcode/SKU manual yang langsung disinkronkan ke `/kasir`.
     - **Nota / Kemasan Masuk:** foto kemasan & foto nota yang sinkron ke `/barang-masuk`.
     - **Barang Keluar:** foto barang rusak/EXP yang otomatis mengisi form `/barang-keluar`.
   - Pairing perangkat dengan `syncToken` toko di `/pengaturan` (lengkap dengan panduan collapsible menghubungkan perangkat & login karyawan).
8. **Analisis AI, Analisis Wilayah, Promo, Asisten AI & Laporan**
   - **Analisis AI (`/analisis-ai`):** Grafik utama dengan toggle `Omzet | Transaksi` — tampilan **7 Hari** & **30 Hari** seluruhnya **per hari**, dan rentang **Pilih Tanggal** otomatis beralih ke **per bulan** bila rentang **> 60 hari** (skala multi-bulan/tahunan) — dilengkapi donut kontribusi kategori dan panel tab `Cakupan & Restock | Top 5 Terlaris`.
   - **Analisis Wilayah (`/analisis-wilayah`):** Peta dan peringkat harga kab/kota (`PIHPS`, `BPS`, `sintetis`) dengan ringkasan AI ringkas serta matriks semua komoditas yang dapat dibuka-tutup.
   - **Promo & Kedaluwarsa (`/promo`):** Fokus default ke tab **Mendekati EXP** dengan usulan diskon bertahap dan pengaman margin minimum.
   - **Asisten Warvis AI (`/asisten`):** Chat *Orchestrator* (khusus `owner`) dengan timeline agen collapsible dan **Surat Antrean** berdetail lengkap.
   - **Laporan & Riwayat (`/laporan`):** Tab `Barang Masuk`, `Barang Keluar`, `Transaksi`, dan `Audit Log` beserta modal detail, ekspor CSV, dan **Export Nota** unduh file `.html` siap cetak.
   - **Tentang & Versi (`/about`):** Informasi aplikasi dan versi rilis saat ini (`0.1.0`).
   - **Reliabilitas & Indikator Loading:** Helper `fetchWithTimeout` di aksi utama client, `abortSignal` 15 detik per model Vision AI, guardrail saldo kas & tunda potong kas untuk PO terjadwal masa depan, serta indikator loading maskot Warvis (`WarvisLoadingStatus.tsx`) bersama skeleton & top progress bar.
   - **Kalender Belanja (`/kalender-belanja`):** Kalender rencana belanja per tanggal beserta daftar jadwal/PO, status, dan pembuatan jadwal baru.
   - **Keuangan (`/keuangan`):** Ringkasan arus kas serta pencatatan pemasukan dan pengeluaran toko (`cash_ledger`).
   - **Perintah Suara:** Tombol voice command untuk navigasi, aksi kasir, dan pembaruan pengaturan melalui `/api/voice-intent`.
   - **Notifikasi Email Berkala:** Integrasi Nodemailer (Gmail SMTP) dengan pengaturan email di `/pengaturan` untuk laporan stok kritis, batch mendekati kedaluwarsa, usulan persetujuan, ringkasan kas harian, dan email uji, dijalankan via penjadwal/cron (`/api/email/alerts`, `/api/email/daily-summary`, `/api/cron/*`).

---

## Ringkasan API Routes (`src/app/api/`)

| Endpoint | Method | Role | Fungsi |
| --- | --- | --- | --- |
| `/api/auth/register` | `POST` | Publik | Registrasi toko & akun pemilik (Drizzle transaction) + kirim kode OTP ke email |
| `/api/auth/send-otp` | `POST` | Publik | Alias registrasi untuk mengirim ulang alur OTP registrasi |
| `/api/auth/verify-otp` | `POST` | Publik | Verifikasi kode OTP 6 digit, aktifkan akun, dan buat session |
| `/api/auth/resend-otp` | `POST` | Publik | Kirim ulang kode OTP registrasi (dengan cooldown) |
| `/api/auth/login` | `POST` | Publik | Login email/username + session cookie |
| `/api/auth/forgot-password` | `POST` | Publik | Minta tautan/kode reset password |
| `/api/auth/reset-password` | `POST` | Publik | Simpan password baru hasil reset |
| `/api/auth/logout` | `POST` | Authenticated | Hapus session |
| `/api/auth/me` | `GET` | Authenticated | Info pengguna aktif |
| `/api/bootstrap` | `GET` | `owner`, `employee` | Data awal toko (1 query SQL `json_build_object` + cache `regions` 10 menit via `src/lib/bootstrap.ts`) |
| `/api/products` | `POST`, `PATCH`, `DELETE` | `owner` / `owner, employee` | Tambah produk baru / edit harga, kategori, stok min, & barcode / nonaktifkan produk |
| `/api/kasir/checkout` | `POST` | `owner`, `employee` | Proses transaksi kasir & potong stok FEFO |
| `/api/intake/extract` | `POST` | `owner`, `employee` | Ekstraksi foto `kemasan`/`nota` + rekonsiliasi 1-per-1 |
| `/api/intake/confirm` | `POST` | `owner`, `employee` | Konfirmasi draf barang masuk ke stok & HPP |
| `/api/stock-out/extract` | `POST` | `owner`, `employee` | Ekstraksi AI foto barang keluar / scan produk |
| `/api/stock-out` | `POST` | `owner`, `employee` | Catat barang keluar non-penjualan & kurangi batch |
| `/api/scanner/pair` | `GET`, `POST`, `DELETE` | `owner`, `employee` | Info perangkat, pairing HP via `syncToken`, & hapus/putuskan perangkat |
| `/api/scanner/events` | `GET`, `POST`, `PATCH` | `owner`, `employee` | Antrean sinkronisasi scan (`barcode`, `nota`, `keluar`) |
| `/api/kalender-belanja` | `GET`, `POST` | `owner`, `employee` | Jadwal rencana belanja (PO) & update status jadwal |
| `/api/keuangan` | `GET`, `POST` | `owner`, `employee` | Ringkasan kas/arus keuangan & tambah catatan pemasukan/pengeluaran |
| `/api/promo/suggest` | `POST` | `owner` | Usulan promo AI untuk batch mendekati EXP dengan pengaman margin |
| `/api/promo/decide` | `POST` | `owner` | Setujui/ubah/abaikan usulan promo EXP |
| `/api/approvals/decide` | `POST` | `owner` | Setujui/tolak aksi di Kotak Persetujuan (validasi saldo kas & tunda potong kas untuk PO masa depan) |
| `/api/assistant` | `POST` | `owner` | Chat Asisten Multi-Agent AI Warvis |
| `/api/voice-intent` | `POST` | `owner`, `employee` | Parsing perintah suara (navigasi, aksi, & pembaruan pengaturan) |
| `/api/settings` | `POST` | `owner` | Simpan profil toko, wilayah, margin, perangkat, email |
| `/api/notifications/email` | `POST` | `owner` | Kirim notifikasi email stok kritis, EXP, & persetujuan ke email toko |
| `/api/email/notify` | `POST` | `owner` | Kirim email uji/custom/alert/ringkasan harian (Nodemailer Gmail SMTP) |
| `/api/email/alerts` | `GET`, `POST` | Cron (`CRON_SECRET`) / `owner` | GET: penjadwal laporan stok kritis, FEFO & persetujuan sesuai jadwal; POST: kirim manual alert |
| `/api/email/daily-summary` | `GET`, `POST` | Cron (`CRON_SECRET`) / `owner` | GET: penjadwal ringkasan kas harian sesuai jadwal; POST: kirim manual ringkasan harian |
| `/api/cron/alerts` | `GET` | Cron (`CRON_SECRET`) | Alias cron untuk `/api/email/alerts` |
| `/api/cron/daily-summary` | `GET` | Cron (`CRON_SECRET`) | Alias cron untuk `/api/email/daily-summary` |

---

## Cara Menjalankan di Lokal

### 1. Prasyarat
- Node.js 20+ dan npm
- Project **Supabase (PostgreSQL)**

### 2. Instalasi Dependensi
```bash
npm install
```

### 3. Konfigurasi `.env`
Salin `.env.example` menjadi `.env`:

```bash
cp .env.example .env
```

Isi variabel berikut di `.env`:
```env
# Ambil dari Supabase Dashboard -> Connect -> Transaction pooler (port 6543)
DATABASE_URL="postgresql://postgres.<PROJECT_REF>:<PASSWORD>@aws-0-<REGION>.pooler.supabase.com:6543/postgres"
SESSION_SECRET=ganti-dengan-string-acak-minimal-32-karakter-bebas
GOOGLE_GENERATIVE_AI_API_KEY=isi-api-key-gemini-anda
GEMINI_MODEL=gemini-4-hydrogen
GMAIL_USER=emailproyekkalian@gmail.com
GMAIL_APP_PASSWORD=16karaktertanpaspasi
# Set "true" untuk mewajibkan verifikasi OTP email saat registrasi
REQUIRE_EMAIL_OTP=false
```

> **Catatan:**
> - Hapus tanda `[` dan `]` saat mengganti placeholder password di `DATABASE_URL` (URL-encode bila password mengandung karakter khusus).
> - `SESSION_SECRET` **wajib minimal 32 karakter** agar proses login/registrasi berjalan.
> - `GOOGLE_GENERATIVE_AI_API_KEY` diperlukan untuk fitur AI (`/api/assistant`, `/api/intake/extract`, `/api/stock-out/extract`, `/api/promo/suggest`, `/api/voice-intent`). Bila `GEMINI_MODEL` tidak diset, urutan default adalah `gemini-4-hydrogen` → `gemini-3.5-flash` → `gemini-3.5-flash-lite`.
> - Aktifkan `REQUIRE_EMAIL_OTP=true` sebelum rilis publik agar registrasi wajib verifikasi OTP email.

### 4. Seed Data Demo ke Supabase
Skema 22 tabel sudah diterapkan di Supabase dengan **Row Level Security (RLS)** aktif pada seluruh tabel schema `public`. Untuk mengisi data awal demo:

```bash
npx tsx --env-file=.env src/db/seed-cli.ts
```

Akun demo bawaan hasil seed (`src/db/seed.ts`):
- **Owner:** `pemilik@warvis.test` (username `pemilik`) / `Warvis123!`
- **Employee:** `karyawan@warvis.test` (username `karyawan`) / `Warvis123!`

### 5. Jalankan Server Development
```bash
npm run dev
```
Buka `http://localhost:3000`.

### 6. Akses HP Pemindai dari Perangkat HP (Jaringan Lokal)
```bash
npx next dev -H 0.0.0.0
```
Buka `http://<IP-Laptop>:3000/hp-pemindai` di browser HP, login dengan akun owner/karyawan, lalu masukkan nama perangkat & token dari menu **Pengaturan**.
*(Untuk kamera barcode live `html5-qrcode` di HP via jaringan lokal, browser modern biasanya memerlukan HTTPS; upload foto & input barcode manual tetap bekerja di HTTP.)*

---

## Arsitektur Koneksi Database & Performa (Supabase Pooler)

- `src/db/index.ts` mengonfigurasi `postgres(DATABASE_URL, { prepare: false, max: 6, idle_timeout: 20, connect_timeout: 10 })` dan menyimpan instance di `globalThis` (dev maupun production) agar serverless instance hangat memakai ulang koneksi.
- `prepare: false` wajib untuk **Supabase Transaction Pooler (Supavisor/PgBouncer, port `6543`)**.
- `src/lib/bootstrap.ts` menggabungkan seluruh pengambilan data awal toko ke dalam **1 query SQL `json_build_object`** (aman dari *hang* pipelining `postgres-js` di port `6543`) dengan cache in-memory 10 menit untuk tabel statis `regions` & `regional_prices`.
- `src/app/(app)/layout.tsx` memuat `initialData` langsung saat SSR untuk menghilangkan *client waterfall*, dan `getCurrentUser` di `src/lib/auth.ts` dibungkus `React.cache` (per-request) untuk deduplikasi query sesi antar layout.
- `vercel.json` mengatur `"regions": ["icn1"]` (Seoul) agar fungsi Vercel satu region dengan database Supabase (`ap-northeast-2`).
- `src/db/seed-cli.ts` dan `src/db/migrate.ts` menutup koneksi pool via `await client.end()` di blok `finally`.

---

## Pengujian & Verifikasi

```bash
# Unit test & verifikasi tabel scanner_events di Supabase Postgres
npx tsx --env-file=.env scripts/verify-priority3.ts

# TypeScript check
npx tsc --noEmit

# Production build
npm run build
```

---

## Roadmap

### Sudah Selesai
- [x] Autentikasi multi-toko (`owner`/`employee`), kelola karyawan, dan pembatasan akses per role
- [x] Kasir FEFO, notifikasi batch diskon dekat EXP, manajemen produk/batch, promo, dan Kotak Persetujuan HITL berdetail item
- [x] Barang Masuk 2 tahap: akumulasi foto kemasan (`draftId` bersama) & rekonsiliasi 1-per-1 dengan foto nota (termasuk toleransi beda satuan volume vs kemasan)
- [x] HP Pemindai (`/hp-pemindai`) dengan pairing `syncToken`, kamera barcode `html5-qrcode`, input manual, dan antrean sinkronisasi server (`scanner_events`)
- [x] Scan foto AI sungguhan untuk Barang Keluar (`/api/stock-out/extract`) dan Kasir
- [x] Panduan menghubungkan perangkat & login di halaman Pengaturan
- [x] Migrasi penuh database ke **Supabase PostgreSQL** (`drizzle-orm/pg-core` + `postgres-js`, RLS aktif di 22 tabel, perbaikan pooling & sequential `/api/bootstrap`)
- [x] Penyederhanaan tata letak (anti-banjir informasi) di seluruh 13 halaman aplikasi (`Dashboard`, `Kasir`, `Analisis Wilayah`, `Analisis AI`, `Barang & Stok`, `Barang Masuk`, `Barang Keluar`, `Promo`, `Asisten`, `Laporan`, `Pengaturan`, `Kalender Belanja`, `Keuangan`)
- [x] Grafik `Analisis AI`: 30 hari tampil harian penuh & rentang > 60 hari otomatis agregasi bulanan
- [x] **Notifikasi Email Berkala:** Integrasi Nodemailer (Gmail SMTP) dan penjadwal/cron (`/api/email/*`, `/api/cron/*`, `/api/notifications/email`) untuk laporan stok kritis, batch mendekati kedaluwarsa, ringkasan kas harian, serta usulan persetujuan
- [x] **Model AI `gemini-4-hydrogen` + Fallback Berantai:** Rantai fallback otomatis ke `gemini-3.5-flash` → `gemini-3.5-flash-lite` di seluruh 5 endpoint AI (`src/lib/gemini.ts`)
- [x] **Optimasi Loading & Database:** 1 query SQL `json_build_object` + cache `regions` 10 menit (`src/lib/bootstrap.ts`), SSR hydration di `(app)/layout.tsx`, `React.cache` auth, region Vercel `icn1`, dan indikator loading maskot Warvis (`WarvisLoadingStatus.tsx`)
- [x] **Perbaikan Audit Swarm (P1–P3 & Retest):** Halaman `/about` (`0.1.0`), `fetchWithTimeout` & Vision `abortSignal` 15 detik, guardrail saldo kas & tunda potong kas PO masa depan, field/edit/pencarian barcode produk, Export Nota unduh `.html`, dan Cetak Struk di tab terpisah anti-freeze

### Rencana Berikutnya
- [ ] **Sambungkan Grafik Analisis AI ke Data Nyata:** Mengganti deret sintetis 365 hari dengan agregasi langsung dari tabel `transactions` di Supabase
- [ ] **Data Live PIHPS / BPS:** Mengganti data seed `regional_prices` dengan pengambilan data harga komoditas berkala dari sumber resmi
- [ ] **Pengujian Live AI & Perangkat Fisik:** Verifikasi end-to-end dengan `GOOGLE_GENERATIVE_AI_API_KEY` aktif dan kamera HP melalui HTTPS (reverse proxy/tunnel)
- [ ] **Rapikan Lint Bawaan:** Perbaiki 2 error `react-hooks/set-state-in-effect` yang tersisa di `src/app/(app)/pengaturan/page.tsx` dan `src/components/WarvisProvider.tsx`
