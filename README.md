# WARVIS: Sistem Kasir & Asisten Multi-Agent AI Toko Sembako

**WARVIS** adalah aplikasi web dan Android untuk sistem kasir (POS), manajemen stok dan batch kedaluwarsa, serta asisten keputusan **Multi-Agent AI berbasis Human-in-the-Loop (HITL)** bagi pemilik toko sembako.

Seluruh perhitungan angka penting (stok, HPP rata-rata tertimbang, sisa hari cakupan stok, batas margin promo, dan selisih nota) dijalankan oleh kode deterministik, sementara 5 agen AI membantu ekstraksi foto, pemahaman perintah suara, analisis promo, serta penyusunan usulan keputusan yang tetap membutuhkan persetujuan pemilik toko.

- **Kompetisi:** Tech League 2026 (GDG on Campus IPB University)
- **Kategori:** Software Development
- **Tema:** *Agentic Era: Human-AI Collaboration in the Digital Economy*
- **Tim:** Tim Anu Ini Itu (Universitas Mulawarman)
- **Live Demo (Web):** [https://warvis.vercel.app](https://warvis.vercel.app)
- **Rilis Aplikasi Android (APK v0.1.2):** [https://github.com/Jaar-21/Warvis/releases/tag/v0.1.2](https://github.com/Jaar-21/Warvis/releases/tag/v0.1.2)

---

## Key Features

1. **Autentikasi Multi-Toko & Keamanan Sesi**
   - Registrasi toko baru (`/daftar`) dengan verifikasi OTP 6 digit via email (`/verify-otp`), login (`/login`) dengan proteksi rate-limit, reset kata sandi (`/lupa-password`), serta session cookie HTTP-only (`auth_sessions`). Demo dan alur utama berfokus pada 1 akun pemilik toko (`owner`).
2. **Dashboard & Kotak Persetujuan HITL (`/`)**
   - Kartu ringkasan interaktif (omzet, nilai total stok, stok kritis, batch mendekati kedaluwarsa), tabel monitoring prioritas, aktivitas terbaru, dan **Kotak Persetujuan** dengan rincian rencana belanja/promo sebelum dieksekusi ke database.
3. **Kasir FEFO & Sinkronisasi HP (`/kasir`)**
   - Pemotongan stok otomatis mendahulukan batch paling cepat kedaluwarsa (*First-Expired, First-Out*), penguncian batch sudah EXP, saran diskon batch dekat EXP, metode bayar Tunai/QRIS/Transfer, cetak struk, foto scan barang langsung, serta sinkronisasi barcode dari `/hp-pemindai`.
4. **Barang & Stok (`/barang-stok`)**
   - Katalog produk, rincian batch dan sisa hari kedaluwarsa, tambah produk manual, edit harga jual dan stok minimum tanpa mengubah HPP historis, serta nonaktifkan produk.
5. **Barang Masuk 2 Tahap & Kompresi Foto Client-Side (`/barang-masuk`)**
   - **Tahap 1 (Foto Kemasan):** Upload foto kemasan ke dalam satu draf aktif.
   - **Tahap 2 (Foto Nota & Rekonsiliasi):** Pencocokan item foto vs nota supplier (status `cocok`, `selisih_jumlah`, `harga_naik`, `barang_baru`, `belum_difoto`), plus opsi input manual beserta wilayah.
   - **Kompresi Foto Client-Side (`src/lib/imageCompress.ts`):** Foto dari kamera HP/upload otomatis di-resize proporsional (sisi terpanjang maks. `1280px`) dan dikompres ke JPEG kualitas `0.72` melalui `<canvas>` sebelum dikirim ke API Vision, dilengkapi parser respons aman untuk mencegah error HTTP `413` di Vercel.
6. **Barang Keluar (`/barang-keluar`)**
   - Pencatatan barang rusak/EXP/retur secara manual maupun melalui foto AI Vision (`/api/stock-out/extract`) yang juga memanfaatkan kompresi foto client-side.
7. **HP Pemindai & Aplikasi Android APK v0.1.2 (`/hp-pemindai`, `/pengaturan`, `android/`)**
   - Pemindai nirkabel berbasis `syncToken` untuk mode **Barcode Kasir** (`html5-qrcode`), **Nota/Kemasan Masuk**, dan **Barang Keluar**.
   - Tersedia wrapper **Android APK (`v0.1.2`)** dengan dukungan kamera, mikrofon perintah suara, dan penyimpanan unduhan lokal.
8. **Asisten Warvis & Panel Surat Antrean (`/asisten`)**
   - Chat *Orchestrator* khusus `owner` dengan perintah teks maupun suara.
   - Panel **Surat Antrean (HITL)** menampilkan ringkasan bersih, aksen peringatan **Catatan AI**, daftar barang dengan estimasi sisa hari rapi (`Stok habis`, `Est. <1 hr`, `Est. N hr` tanpa `~`), format nominal Rupiah (`-Rp` konsisten dan tidak terpotong baris), serta kontrol tanggal jadwal belanja sebelum disetujui.
9. **Analisis AI, Analisis Wilayah, Promo, Keuangan, & Kalender Belanja**
   - **Analisis AI (`/analisis-ai`):** Tren omzet dan volume transaksi (harian 7/30 hari serta agregasi bulanan untuk rentang > 60 hari) yang 100% dihitung dari tabel `transactions` di Supabase (`LIMIT 50` via `src/lib/bootstrap.ts`), dilengkapi donut kontribusi kategori sesuai rentang tanggal aktif.
   - **Analisis Wilayah (`/analisis-wilayah`):** Peta interaktif (`leaflet` + OpenStreetMap) dan peringkat harga lintas 38 provinsi/kabupaten-kota menggunakan **data harga komoditas simulasi/baseline (`SIMULASI`)** sebagai acuan pembanding.
   - **Promo & Kedaluwarsa (`/promo`):** Rekomendasi diskon/bundling/tarik rak otomatis dengan pengaman batas margin minimum (*floor price*).
   - **Keuangan (`/keuangan`) & Kalender Belanja (`/kalender-belanja`):** Pencatatan arus kas (`cash_ledger`), grafik pemasukan vs pengeluaran, filter periode, dan penjadwalan PO belanja.
10. **Laporan & Riwayat (`/laporan`)**
    - Tab `Barang Masuk`, `Barang Keluar`, `Transaksi`, dan `Audit Log` dengan modal detail, cetak ulang nota HTML, **Export PDF** berlayout A4 bersih (`src/lib/pdfExport.ts`), dan **Export Excel asli (`.xlsx`)** via `exceljs` (`src/lib/excelExport.ts`) dengan baris total yang akurat.

---

## Tech Stack

- **Framework:** Next.js `16.5.3` (App Router + Turbopack), React `19.3.1`, TypeScript `^5`
- **Styling:** Tailwind CSS `4.3.3`
- **Database & ORM:** Supabase PostgreSQL (`@supabase/supabase-js` `^2.120.1`, `postgres` `^4.3.0`), Drizzle ORM (`^0.45.4`), `drizzle-kit` (`^0.31.11`)
- **AI & Orchestration:** Vercel AI SDK (`ai` `^7.1.16`) + Google Gemini (`@ai-sdk/google` `^4.0.147`)
- **Export & Dokumen:** `exceljs` `^4.4.0` (`.xlsx` asli), generator PDF A4 internal (`src/lib/pdfExport.ts`)
- **Pemindai, Peta, Grafik, Validasi, & Email:** `html5-qrcode` `^2.3.9`, `qrcode` `^1.5.4`, `leaflet` `^1.9.4`, `recharts` `^3.11.3`, `zod` `^4.6.7`, `nodemailer` `^11.3.0`

### Arsitektur 5 Agen AI (`src/lib/gemini-config.ts`)

Konfigurasi API key dan model setiap agen AI dikelola secara terpusat di `src/lib/gemini-config.ts`. Setiap agen mendukung **API key terpisah** dan **rantai fallback model otomatis** jika model utama gagal atau terkena batas kuota, serta fallback otomatis ke `GOOGLE_GENERATIVE_AI_API_KEY` (atau `GEMINI_API_KEY`) dan `GEMINI_MODEL` bila env khusus agen belum diisi.

| Agen AI | Endpoint | Env API Key | Env Model | Model Default | Urutan Fallback |
| --- | --- | --- | --- | --- | --- |
| **Orchestrator + Belanja Agent** | `/api/assistant` | `GEMINI_API_KEY_ASSISTANT` | `GEMINI_MODEL_ASSISTANT` | `gemini-helium` | `gemini-2.5-flash` -> `gemini-3.5-flash-lite` |
| **Intake Vision Agent** | `/api/intake/extract` | `GEMINI_API_KEY_INTAKE` | `GEMINI_MODEL_INTAKE` | `gemini-3.8-flash` | `gemini-3.5-flash-lite` -> `gemini-2.5-flash` |
| **Stock-Out Vision Agent** | `/api/stock-out/extract` | `GEMINI_API_KEY_STOCK_OUT` | `GEMINI_MODEL_STOCK_OUT` | `gemini-3.8-flash` | `gemini-3.5-flash-lite` -> `gemini-2.5-flash` |
| **Expiry & Promo Agent** | `/api/promo/suggest` | `GEMINI_API_KEY_PROMO` | `GEMINI_MODEL_PROMO` | `gemini-3.5-flash-lite` | `gemini-2.5-flash` |
| **Voice Intent Agent** | `/api/voice-intent` | `GEMINI_API_KEY_VOICE` | `GEMINI_MODEL_VOICE` | `gemini-3.5-flash-lite` | `gemini-2.5-flash` |

### Ringkasan API Routes (`src/app/api/` - 32 Endpoint)

| Endpoint | Method | Role | Fungsi |
| --- | --- | --- | --- |
| `/api/auth/register` | `POST` | Publik | Registrasi toko & akun pemilik + kirim OTP email |
| `/api/auth/send-otp` | `POST` | Publik | Mengirim ulang alur OTP registrasi |
| `/api/auth/verify-otp` | `POST` | Publik | Verifikasi kode OTP 6 digit & buat session |
| `/api/auth/resend-otp` | `POST` | Publik | Kirim ulang kode OTP registrasi dengan cooldown |
| `/api/auth/login` | `POST` | Publik | Login email/username + session cookie HTTP-only |
| `/api/auth/logout` | `POST` | Authenticated | Hapus session |
| `/api/auth/me` | `GET` | Authenticated | Info pengguna aktif |
| `/api/auth/forgot-password` | `POST` | Publik | Kirim OTP reset password ke email |
| `/api/auth/reset-password` | `POST` | Publik | Verifikasi OTP & simpan password baru |
| `/api/bootstrap` | `GET` | `owner`, `employee` | Data awal toko (`json_build_object` untuk Supabase pooler) |
| `/api/products` | `POST`, `PATCH`, `DELETE` | `owner` / `owner, employee` | Tambah produk, edit harga jual/stok min, nonaktifkan produk |
| `/api/kasir/checkout` | `POST` | `owner`, `employee` | Proses transaksi kasir & potong stok FEFO |
| `/api/intake/extract` | `POST` | `owner`, `employee` | Ekstraksi foto kemasan/nota + rekonsiliasi 1-per-1 |
| `/api/intake/confirm` | `POST` | `owner`, `employee` | Konfirmasi draf barang masuk ke stok & HPP |
| `/api/stock-out/extract` | `POST` | `owner`, `employee` | Ekstraksi AI foto barang keluar / scan produk |
| `/api/stock-out` | `POST` | `owner`, `employee` | Catat barang keluar non-penjualan & kurangi batch |
| `/api/scanner/pair` | `GET`, `POST`, `DELETE` | `owner`, `employee` | Info perangkat, pairing HP via `syncToken`, & putuskan perangkat |
| `/api/scanner/events` | `GET`, `POST`, `PATCH` | `owner`, `employee` | Antrean sinkronisasi scan (`barcode`, `nota`, `keluar`) |
| `/api/kalender-belanja` | `GET`, `POST` | `owner`, `employee` | Jadwal rencana belanja (PO) & update status jadwal |
| `/api/keuangan` | `GET`, `POST` | `owner`, `employee` | Ringkasan arus keuangan & tambah catatan kas |
| `/api/promo/suggest` | `POST` | `owner` | Usulan promo AI untuk batch mendekati EXP |
| `/api/promo/decide` | `POST` | `owner` | Setujui/ubah/abaikan usulan promo EXP |
| `/api/approvals/decide` | `POST` | `owner` | Setujui/tolak aksi di Kotak Persetujuan |
| `/api/assistant` | `POST` | `owner` | Chat Asisten Multi-Agent AI Warvis |
| `/api/voice-intent` | `POST` | `owner`, `employee` | Parsing perintah suara (navigasi, aksi, pengaturan) |
| `/api/settings` | `POST` | `owner` | Simpan profil toko, wilayah, pembayaran, margin, email |
| `/api/notifications/email` | `POST` | `owner` | Kirim notifikasi email stok kritis, EXP, & persetujuan |
| `/api/email/notify` | `POST` | `owner` | Kirim email uji/custom/alert/ringkasan harian |
| `/api/email/alerts` | `GET`, `POST` | Cron / `owner` | Penjadwal & pemicu manual email peringatan stok/EXP |
| `/api/email/daily-summary` | `GET`, `POST` | Cron / `owner` | Penjadwal & pemicu manual email ringkasan kas harian |
| `/api/cron/alerts` | `GET` | Cron (`CRON_SECRET`) | Alias cron untuk `/api/email/alerts` |
| `/api/cron/daily-summary` | `GET` | Cron (`CRON_SECRET`) | Alias cron untuk `/api/email/daily-summary` |

---

## System Prerequisites

- **Node.js 20+** dan **npm**
- Project **Supabase (PostgreSQL)** aktif dengan connection string Transaction Pooler (port `6543`)
- API Key **Google Gemini** dan akun **Gmail App Password** (opsional untuk email OTP/notifikasi)

---

## Environment Variables

Salin `.env.example` menjadi `.env.local` dan isi dengan kredensial Anda sendiri (jangan pernah commit `.env` atau `.env.local` ke repositori):

```env
# Supabase PostgreSQL (Transaction Pooler port 6543)
DATABASE_URL="postgresql://postgres.<PROJECT_REF>:<DB_PASSWORD>@aws-0-<REGION>.pooler.supabase.com:6543/postgres"
SESSION_SECRET="ganti-dengan-string-acak-minimal-32-karakter"

# Fallback Global Gemini API
GOOGLE_GENERATIVE_AI_API_KEY="isi-api-key-gemini-cadangan"
GEMINI_MODEL="gemini-3.5-flash-lite"

# Konfigurasi API Key & Model Per Agen AI (opsional, otomatis fallback ke global jika kosong)
GEMINI_API_KEY_ASSISTANT=""
GEMINI_MODEL_ASSISTANT="gemini-helium"

GEMINI_API_KEY_INTAKE=""
GEMINI_MODEL_INTAKE="gemini-3.8-flash"

GEMINI_API_KEY_STOCK_OUT=""
GEMINI_MODEL_STOCK_OUT="gemini-3.8-flash"

GEMINI_API_KEY_PROMO=""
GEMINI_MODEL_PROMO="gemini-3.5-flash-lite"

GEMINI_API_KEY_VOICE=""
GEMINI_MODEL_VOICE="gemini-3.5-flash-lite"

# Email OTP & Notifikasi (Nodemailer Gmail SMTP)
GMAIL_USER="emailproyek@gmail.com"
GMAIL_APP_PASSWORD="16karakterapppassword"
```

---

## Getting Started

1. **Instalasi dependensi:**
   ```bash
   npm install
   ```
2. **Salin dan isi file environment:**
   ```bash
   cp .env.example .env.local
   ```
3. **Isi data demo khusus juri ke Supabase (opsional untuk lingkungan lokal baru):**
   ```bash
   npx tsx --env-file=.env.local scripts/seed-juri.ts
   ```
4. **Jalankan server development:**
   ```bash
   npm run dev
   ```
   Buka `http://localhost:3000`.
5. **Verifikasi tipe & production build:**
   ```bash
   npx tsc --noEmit
   npm run build
   ```

### Instalasi Aplikasi Android (APK v0.1.2)

1. Unduh berkas `warvis-android-v0.1.2.apk` dari halaman rilis: [https://github.com/Jaar-21/Warvis/releases/tag/v0.1.2](https://github.com/Jaar-21/Warvis/releases/tag/v0.1.2).
2. Jika sebelumnya sudah memasang versi lama (`v0.1.0` atau `v0.1.1`), uninstall terlebih dahulu sebelum memasang `v0.1.2` karena build memakai keystore sementara (`ephemeral`).
3. Buka berkas APK di HP Android, lalu aktifkan izin **Instal aplikasi tidak dikenal** (*Install unknown apps*) jika diminta oleh sistem.
4. Setelah terpasang, buka aplikasi **WARVIS** dan berikan izin **Kamera** serta **Mikrofon** agar fitur Scan Barcode, Foto Barang Masuk/Keluar, dan Perintah Suara berjalan normal.
5. Masuk menggunakan akun demo di bawah untuk mencoba seluruh alur operasional langsung dari perangkat Android.

---

## Usage Example

1. Buka [https://warvis.vercel.app](https://warvis.vercel.app) (atau aplikasi Android WARVIS) dan login dengan akun demo.
2. Masuk ke halaman **Asisten Warvis** (`/asisten`), lalu ketik atau ucapkan:
   `"Buatkan rencana belanja 7 hari dengan modal Rp 1.500.000"`
3. Periksa ringkasan rekomendasi, kotak peringatan **Catatan AI**, serta daftar barang dan estimasi sisa hari pada panel **Surat Antrean**, lalu klik **Setujui** (gerbang **Human-in-the-Loop**).
4. Buka **Kalender Belanja** (`/kalender-belanja`) dan **Keuangan** (`/keuangan`) untuk melihat jadwal PO serta pencatatan anggaran kas yang otomatis masuk setelah disetujui.
5. Uji **Kasir FEFO** (`/kasir`) atau **Barang Masuk** (`/barang-masuk`) untuk melihat pemotongan stok batch terdekat kedaluwarsa dan kompresi foto otomatis saat memindai kemasan/nota.

---

## Demo Credentials

Gunakan akun demo bersih berikut khusus untuk peninjauan dan *smoke test* Tech League 2026:

- **Toko:** Toko Sumber Rezeki (Kab. Berau, Kalimantan Timur)
- **Email / Username:** `akun@warvis.test` / `juri`
- **Password:** `Warvis123!`

---

## Roadmap

### Sudah Selesai
- [x] Autentikasi multi-toko, verifikasi OTP email, reset password, dan proteksi rate-limit login
- [x] Kasir FEFO, notifikasi batch dekat EXP, manajemen produk/batch, promo margin-guarded, dan Kotak Persetujuan HITL
- [x] Barang Masuk 2 tahap (foto kemasan + rekonsiliasi nota) serta input manual lintas wilayah
- [x] Kompresi foto client-side (`src/lib/imageCompress.ts`) dan safe JSON parser anti-413
- [x] HP Pemindai (`/hp-pemindai`) via `syncToken` serta rilis aplikasi **Android APK `v0.1.2`** (`android/`)
- [x] Arsitektur 5 Agen AI dengan API key dan fallback model per agen (`src/lib/gemini-config.ts`)
- [x] Grafik `Analisis AI` 100% dari tabel `transactions` Supabase (`LIMIT 50`) dan label `SIMULASI` pada `Analisis Wilayah`
- [x] Notifikasi email berkala via Nodemailer (Gmail SMTP) dan endpoint cron
- [x] Export laporan **PDF** berlayout A4 bersih (`src/lib/pdfExport.ts`) dan **Excel `.xlsx` asli** (`src/lib/excelExport.ts`)
- [x] Skrip seed demo juri terisolasi (`scripts/seed-juri.ts`), pengujian live AI, dan pengujian pada perangkat Android fisik

### Rencana Berikutnya
- [ ] **Integrasi Data Harga Publik Resmi:** Menghubungkan `regional_prices` dengan sumber harga komoditas resmi apabila tersedia API publik terbuka
- [ ] **Penyempurnaan Lint Hook:** Membersihkan peringatan `eslint` tersisa pada hook sinkronisasi state lokal
- [ ] **Keystore Rilis Android Permanen:** Menggunakan keystore tetap untuk pembaruan APK Android tanpa perlu uninstall versi lama

---

## License & Acknowledgments

- Proyek ini dilisensikan dengan hak cipta **All Rights Reserved** oleh **Tim Anu Ini Itu (Universitas Mulawarman)** khusus untuk keperluan peninjauan dan evaluasi **Tech League 2026** (lihat [LICENSE](./LICENSE)).
- **Library & Framework:** Next.js, React, Tailwind CSS, Zod, Supabase (PostgreSQL), Drizzle ORM, Nodemailer, Vercel AI SDK, Google Gemini API, ExcelJS, Recharts, `html5-qrcode`, `qrcode`.
- **Peta & Tipografi:** Leaflet dan tile peta **OpenStreetMap** (`© OpenStreetMap contributors`), serta **Google Fonts** (*Plus Jakarta Sans*, *Inter*, *JetBrains Mono*).
- **Aset & Data:** Seluruh ilustrasi maskot WARVIS merupakan aset internal tim. Data harga komoditas pada **Analisis Wilayah** dan data awal akun demo merupakan **data simulasi/sintetis** untuk keperluan demonstrasi.
