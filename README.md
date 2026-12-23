# WARVIS — Sistem Kasir & Asisten Multi-Agent AI Toko Sembako

**WARVIS** (*Warvis Pixel Edition*) adalah aplikasi web sistem kasir (POS), manajemen stok/batch kedaluwarsa, dan asisten keputusan **Multi-Agent AI berbasis Human-in-the-Loop (HITL)** untuk toko sembako.

Seluruh perhitungan angka penting (stok, HPP rata-rata tertimbang, sisa hari cakupan stok, batas margin promo, dan selisih nota) dijalankan oleh kode deterministik, sementara AI membantu ekstraksi foto, pemahaman perintah bahasa natural, serta penyusunan usulan keputusan yang tetap membutuhkan persetujuan pemilik toko.

---

## Tech Stack

- **Framework:** Next.js 16.5 (App Router + Turbopack), React 19, TypeScript
- **Styling:** Tailwind CSS v4
- **Database & ORM:** SQLite / libSQL (`@libsql/client`) + Drizzle ORM (`drizzle-orm`, `drizzle-kit`)
- **AI:** Vercel AI SDK (`ai`) + Google Gemini (`@ai-sdk/google`)
- **Pemindai & Visualisasi:** `html5-qrcode`, `recharts`, `zod`

---

## Fitur Utama

1. **Autentikasi, Multi-Toko & Role (`owner` / `employee`)**
   - Registrasi toko baru (`/daftar`), login (`/login`) dengan proteksi rate-limit (`login_attempts`), session HTTP-only (`auth_sessions`), serta pengelolaan akun karyawan (`/kelola-karyawan`).
2. **Dashboard & Kotak Persetujuan HITL (`/`)**
   - Kartu ringkasan otomatis (omzet hari ini, nilai total stok, stok kritis `< 3 hari`, batch mendekati kedaluwarsa `< 30 hari`), tabel kedaluwarsa/stok kritis, dan Kotak Persetujuan untuk meninjau usulan agent (Gerbang 1, 2, dan 3).
3. **Kasir FEFO & Sinkronisasi HP (`/kasir`)**
   - Katalog produk dengan status batch (termasuk pemblokiran batch lewat EXP), notifikasi batch diskon dekat EXP saat scan/pilih barang, keranjang pembayaran (`tunai`, `qris`, `transfer`), scan foto produk via AI, serta penerimaan otomatis barcode dari `/hp-pemindai`.
4. **Barang & Stok (`/barang-stok`)**
   - Daftar produk, rincian batch beserta tanggal kedaluwarsa & lokasi rak, tambah produk manual, dan edit harga jual tanpa mengubah HPP historis.
5. **Barang Masuk 2 Tahap — Intake Agent (`/barang-masuk`)**
   - **Tahap 1 (Foto Kemasan):** Upload foto kemasan barang satu per satu ke dalam satu draf aktif (`draftId` bersama).
   - **Tahap 2 (Foto Nota & Rekonsiliasi 1-per-1):** Upload foto nota belanja supplier, lalu backend mencocokkan item foto vs nota dengan status `cocok`, `selisih_jumlah`, `harga_naik`, `barang_baru`, atau `belum_difoto`.
   - Konfirmasi (Gerbang 2) secara atomik memperbarui stok, mencatat batch EXP baru, dan menghitung ulang HPP rata-rata tertimbang.
6. **Barang Keluar (`/barang-keluar`)**
   - Banner rekomendasi tarik batch yang sudah/segera EXP, input manual, dan mode **Foto (AI Vision)** via `/api/stock-out/extract` untuk membaca produk, kondisi, alasan keluar, dan batch yang sesuai sebelum dikonfirmasi.
7. **HP Pemindai & Pairing Perangkat (`/hp-pemindai`, `/pengaturan`)**
   - Halaman khusus HP untuk:
     - **Barcode Kasir:** kamera live (`html5-qrcode`) + input barcode/SKU manual yang langsung disinkronkan ke `/kasir`.
     - **Nota / Kemasan Masuk:** foto kemasan & foto nota yang sinkron ke `/barang-masuk`.
     - **Barang Keluar:** foto barang rusak/EXP yang otomatis mengisi form `/barang-keluar`.
   - Pairing perangkat dengan `syncToken` toko di `/pengaturan` (termasuk panduan menghubungkan perangkat & login karyawan).
8. **Analisis AI, Analisis Wilayah, Promo, Asisten AI & Laporan**
   - **Analisis AI (`/analisis-ai`):** Tren omzet, volume transaksi, margin kotor, dan status cakupan stok.
   - **Analisis Wilayah (`/analisis-wilayah`):** Peta dan perbandingan harga komoditas antar kabupaten/kota (`PIHPS`, `BPS`, `sintetis`).
   - **Promo & Kedaluwarsa (`/promo`):** Usulan diskon bertahap untuk batch mendekati EXP dengan pengaman margin minimum.
   - **Asisten Warvis AI (`/asisten`):** Chat *Orchestrator* (khusus `owner`) dengan 4 agen spesialis dan antrean persetujuan belanja/promo.
   - **Laporan & Riwayat (`/laporan`):** Riwayat barang masuk, barang keluar non-jual, transaksi kasir, dan `audit_log` beserta ekspor CSV.

---

## Ringkasan API Routes (`src/app/api/`)

| Endpoint | Method | Role | Fungsi |
| --- | --- | --- | --- |
| `/api/auth/register` | `POST` | Publik | Registrasi toko & akun pemilik |
| `/api/auth/login` | `POST` | Publik | Login email/username + session cookie |
| `/api/auth/logout` | `POST` | Authenticated | Hapus session |
| `/api/auth/me` | `GET` | Authenticated | Info pengguna aktif |
| `/api/bootstrap` | `GET` | `owner`, `employee` | Data awal toko (difilter sesuai role) |
| `/api/products` | `POST`, `PATCH` | `owner` / `owner, employee` | Tambah produk baru / edit harga jual |
| `/api/kasir/checkout` | `POST` | `owner`, `employee` | Proses transaksi kasir & potong stok FEFO |
| `/api/intake/extract` | `POST` | `owner`, `employee` | Ekstraksi foto `kemasan`/`nota` + rekonsiliasi 1-per-1 |
| `/api/intake/confirm` | `POST` | `owner`, `employee` | Konfirmasi draf barang masuk ke stok & HPP |
| `/api/stock-out/extract` | `POST` | `owner`, `employee` | Ekstraksi AI foto barang keluar / scan produk |
| `/api/stock-out` | `POST` | `owner`, `employee` | Catat barang keluar non-penjualan & kurangi batch |
| `/api/scanner/pair` | `GET`, `POST` | `owner`, `employee` | Info perangkat & pairing HP via `syncToken` |
| `/api/scanner/events` | `GET`, `POST`, `PATCH` | `owner`, `employee` | Antrean sinkronisasi scan (`barcode`, `nota`, `keluar`) |
| `/api/promo/decide` | `POST` | `owner` | Setujui/ubah/abaikan usulan promo EXP |
| `/api/approvals/decide` | `POST` | `owner` | Setujui/tolak aksi di Kotak Persetujuan |
| `/api/assistant` | `POST` | `owner` | Chat Asisten Multi-Agent AI Warvis |
| `/api/employees` | `GET`, `POST` | `owner` | Daftar & tambah karyawan |
| `/api/employees/[id]` | `PATCH` | `owner` | Nonaktifkan karyawan / reset password |
| `/api/settings` | `POST` | `owner` | Simpan profil toko, wilayah, margin, perangkat, email |

---

## Cara Menjalankan di Lokal

### 1. Prasyarat
- Node.js 20+ dan npm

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
DATABASE_URL=file:./data/warvis.db
DATABASE_AUTH_TOKEN=
SESSION_SECRET=ganti-dengan-string-acak-minimal-32-karakter-bebas
GOOGLE_GENERATIVE_AI_API_KEY=isi-api-key-gemini-anda
GEMINI_MODEL=gemini-2.5-flash-lite
```

> **Catatan:**
> - `SESSION_SECRET` **wajib minimal 32 karakter** agar proses login/registrasi berjalan.
> - `GOOGLE_GENERATIVE_AI_API_KEY` diperlukan untuk fitur AI (`/api/assistant`, `/api/intake/extract`, `/api/stock-out/extract`). Sesuaikan `GEMINI_MODEL` dengan model Gemini yang aktif di akun Anda.

### 4. Migrasi & Seed Database (Opsional)
```bash
npm run db:migrate
npm run db:seed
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

## Catatan Database (SQLite / libSQL vs Supabase)

- Saat ini skema Drizzle (`src/db/schema.ts`, `drizzle.config.ts`) dan inisialisasi tabel (`src/db/index.ts`) menggunakan dialek **SQLite / libSQL** (`@libsql/client`), sehingga langsung kompatibel dengan file SQLite lokal (`file:./data/warvis.db`) maupun cloud SQLite seperti **Turso** (`libsql://...` + `DATABASE_AUTH_TOKEN`).
- Paket `@supabase/supabase-js` sudah terdaftar di `package.json`, namun **belum dipakai** di `src/`. Untuk memakai database **Supabase (PostgreSQL)**, perlu migrasi skema & driver Drizzle dari `drizzle-orm/sqlite-core` + `@libsql/client` ke `drizzle-orm/pg-core` + driver PostgreSQL (`postgres`/`pg`), serta penyesuaian DDL SQLite di `src/db/index.ts`.

---

## Pengujian & Verifikasi

```bash
# Unit test & verifikasi tabel scanner_events (memakai DB sementara terisolasi)
npx tsx scripts/verify-priority3.ts

# TypeScript check
npx tsc --noEmit

# Production build
npm run build
```

---

## Roadmap

### Sudah Selesai
- [x] Autentikasi multi-toko (`owner`/`employee`), kelola karyawan, dan pembatasan akses per role
- [x] Kasir FEFO, notifikasi batch diskon dekat EXP, manajemen produk/batch, promo, dan Kotak Persetujuan HITL
- [x] Barang Masuk 2 tahap: akumulasi foto kemasan (`draftId` bersama) & rekonsiliasi 1-per-1 dengan foto nota
- [x] HP Pemindai (`/hp-pemindai`) dengan pairing `syncToken`, kamera barcode `html5-qrcode`, input manual, dan antrean sinkronisasi server (`scanner_events`)
- [x] Scan foto AI sungguhan untuk Barang Keluar (`/api/stock-out/extract`) dan Kasir
- [x] Panduan menghubungkan perangkat & login di halaman Pengaturan

### Rencana Berikutnya
- [ ] **Notifikasi Email Berkala:** Integrasi pengirim email (Resend / SMTP / Nodemailer) dan penjadwal untuk laporan stok kritis, batch mendekati kedaluwarsa, serta usulan persetujuan
- [ ] **Data Live PIHPS / BPS:** Mengganti data seed `regional_prices` dengan pengambilan data harga komoditas berkala dari sumber resmi
- [ ] **Pengujian Live AI & Perangkat Fisik:** Verifikasi end-to-end dengan `GOOGLE_GENERATIVE_AI_API_KEY` aktif dan kamera HP melalui HTTPS (reverse proxy/tunnel)
- [ ] **Rapikan Lint Bawaan:** Perbaiki 2 error `react-hooks/set-state-in-effect` yang tersisa di `src/app/(app)/pengaturan/page.tsx` dan `src/components/WarvisProvider.tsx`
- [ ] **Opsi Migrasi PostgreSQL / Supabase:** Jika dibutuhkan, migrasi skema & driver Drizzle dari SQLite/libSQL ke PostgreSQL (Supabase)
