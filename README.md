# WARVIS — Sistem Kasir & Asisten Keputusan Multi-Agent AI Toko Sembako

Implementasi web responsif **Warvis Pixel Edition** (Navy `#00142F` • Putih `#FFFFFF` • Kuning `#FDCC22`) berdasarkan **Laporan Konsep Warvis (Revisi)**, **PRD v1.0**, dan referensi desain **Stitch (`stitch_smart_pos_ai_umkm`)**.

## Tech Stack (sesuai Laporan Konsep)

- **Frontend**: Next.js 16 (App Router, React 19, TypeScript), Tailwind CSS 4, mobile-first
- **Tipografi**: `Space Grotesk` (judul & KPI), `Ubuntu` (body & tabel), `Space Mono` (SKU, batch, harga Rupiah, timestamp `tabular-nums`), `Material Symbols Outlined`
- **Backend / API**: Next.js Route Handlers (`/api/*`) dengan logika hitungan deterministik di sisi server
- **Database**: SQLite lokal via `@libsql/client` + `drizzle-orm` (auto-create & auto-seed pada akses pertama), siap pindah ke PostgreSQL / Supabase
- **Validasi**: `zod` untuk seluruh payload API & parameter tool agen
- **AI / Multi-Agent**: Vercel AI SDK (`ai`) + `@ai-sdk/google` (Gemini API opsional lewat `.env`, dengan fallback deterministik sehingga demo tetap berjalan tanpa API key)
- **Visualisasi**: `recharts` pada halaman Analisis AI
- **Barcode Scanner**: `html5-qrcode` (siap diintegrasikan ke kamera HP) + simulator cepat pada halaman Kasir & HP Pemindai

## Struktur Halaman (13 Layar Stitch + PRD)

| Rute | Halaman | Keterangan |
|---|---|---|
| `/` | Dashboard | Ringkasan KPI, filter periode, tabel kedaluwarsa & stok kritis, quick AI box, Kotak Persetujuan |
| `/kasir` | Kasir Toko | Modul non-AI, pemblokiran batch lewat EXP, FEFO otomatis, keranjang & cetak struk |
| `/barang-stok` | Barang & Stok (Gudang FEFO) | Master produk, tambah barang, inspektor batch, kode rak, HPP & harga jual |
| `/barang-masuk` | Barang Masuk (AI Intake) | Alur 2 langkah Foto Barang → Foto Nota, confidence, wajib EXP, Gerbang HITL 2 |
| `/barang-keluar` | Barang Keluar | Input manual & panduan Scan AI untuk EXP, rusak, hilang, retur, dan riwayat |
| `/analisis-ai` | Analisis AI | 3 kartu insight agen + grafik tren penjualan & kontribusi kategori |
| `/analisis-wilayah` | Analisis Wilayah | Perbandingan harga antar kabupaten/kota (label transparan `PIHPS` / `BPS` / `sintetis`) |
| `/promo` | Promo & Kedaluwarsa | Diskon bertahap berbasis sisa hari batch dengan pengaman margin minimum, Gerbang HITL 3 |
| `/asisten` | Asisten Warvis & Surat Antrean | Orchestrator chat dengan **tool-call timeline** + Kotak Persetujuan idempoten |
| `/laporan` | Laporan & Riwayat | Riwayat transaksi, pergerakan stok, Audit Log AI, dan ekspor CSV |
| `/pengaturan` | Pengaturan | Sinkronisasi 2 perangkat, wilayah toko, batas margin promo |
| `/hp-pemindai` | HP Pemindai (Mobile) | Antarmuka mobile pemindai nota/barcode dengan antrean sinkronisasi |
| `/loading` | Loading Screen | Splash screen Warvis Pixel Edition |

## Menjalankan Secara Lokal

1. Salin `.env.example` menjadi `.env.local` bila ingin menambahkan `GOOGLE_GENERATIVE_AI_API_KEY` atau Supabase.
2. Jalankan server pengembangan:

```bash
npm run dev
```

3. Buka `http://localhost:3000`. Database SQLite (`./data/warvis.db`) dibuat dan diisi data **sintetis** secara otomatis saat pertama kali dibuka.

> **Catatan Windows / PowerShell**: bila terdapat konfigurasi global `allow-scripts` di `~/.npmrc`, gunakan `npm --userconfig=NUL install`.

## Transparansi Data Demo

- Seluruh data produk, stok, transaksi, nota, dan komoditas non-strategis merupakan **data sintetis** untuk keperluan demo & pengujian.
- Harga **PIHPS** pada menu Analisis Wilayah ditampilkan sebagai **harga eceran pasar tradisional** (acuan kewajaran harga), bukan harga kulakan grosir.
