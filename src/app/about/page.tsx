import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import packageJson from "../../../package.json";

export const metadata: Metadata = {
  title: "Tentang Warvis",
};

export default function AboutPage() {
  const version = packageJson.version;

  return (
    <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] pixel-grid-bg flex items-center justify-center p-4 sm:p-6">
      <section className="w-full max-w-2xl bg-white dark:bg-[#0D1629] border-[3px] border-[#00142F] dark:border-slate-500 rounded-md shadow-[8px_8px_0_#00142F] dark:shadow-[8px_8px_0_#030712] overflow-hidden">
        <div className="bg-[#00142F] px-5 py-3 border-b-[3px] border-[#00142F] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2" aria-hidden="true">
            <span className="w-3 h-3 bg-[#FF6B6B] border border-black inline-block" />
            <span className="w-3 h-3 bg-[#FDCC22] border border-black inline-block" />
            <span className="w-3 h-3 bg-[#4ADE80] border border-black inline-block" />
          </div>
          <span className="px-2.5 py-0.5 bg-[#FDCC22] text-[#00142F] font-mono text-[11px] font-extrabold rounded-sm">
            TENTANG WARVIS
          </span>
        </div>

        <div className="p-6 sm:p-8 flex flex-col gap-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b-2 border-[#00142F]/15 dark:border-slate-700 pb-5">
            <div className="flex items-center gap-4">
              <Image
                src="/images/mascots/peek.webp"
                alt="Maskot Warvis"
                width={72}
                height={72}
                className="w-16 h-16 object-contain [image-rendering:pixelated] shrink-0"
                priority
              />
              <div>
                <Image
                  src="/images/warvis-logo.svg"
                  alt="WARVIS"
                  width={160}
                  height={40}
                  className="h-9 w-auto object-contain [image-rendering:pixelated]"
                  priority
                />
                <p className="font-body text-[12px] text-[#44474E] dark:text-slate-300 mt-1">
                  Warvis Pixel Edition
                </p>
              </div>
            </div>

            <div className="self-start sm:self-center px-3.5 py-2 bg-[#FEF9C3] dark:bg-[#162744] border-2 border-[#00142F] dark:border-[#FDCC22] rounded-md shadow-[3px_3px_0_#00142F] dark:shadow-[3px_3px_0_#030712]">
              <p className="font-mono text-[10px] font-bold uppercase text-[#44474E] dark:text-slate-300">
                Versi Aplikasi
              </p>
              <p className="font-mono text-[20px] font-extrabold text-[#00142F] dark:text-[#FDCC22] leading-tight">
                v{version}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-3 font-body text-[14px] text-[#09111F] dark:text-slate-200 leading-relaxed">
            <p>
              <strong>Warvis</strong> adalah sistem kasir web (POS) dan asisten keputusan berbasis{" "}
              <strong>Multi-Agent AI (Human-in-the-Loop)</strong> untuk membantu pemilik{" "}
              <strong>toko sembako</strong> mengelola stok, pencatatan barang masuk, perbandingan
              harga antar kabupaten/kota, serta promo berbasis tanggal kedaluwarsa.
            </p>
            <p>
              <strong>Prinsip utama:</strong> seluruh angka penting (stok, HPP rata-rata tertimbang,
              sisa hari cakupan, selisih harga, dan batas margin) dihitung oleh kode deterministik —
              bukan tebakan LLM. AI membantu membaca foto, memahami instruksi, dan menjelaskan
              alasan, sedangkan keputusan akhir tetap di tangan pemilik toko.
            </p>
            <p className="text-[12px] text-[#44474E] dark:text-slate-400">
              Catatan transparansi: data produk, transaksi, dan komoditas non-strategis pada mode
              demo menggunakan data sintetis. Data harga PIHPS merupakan acuan eceran pasar
              tradisional, bukan harga kulakan grosir.
            </p>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <Link
              href="/"
              className="inline-flex min-h-11 items-center justify-center px-5 py-2.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-md font-headline text-[14px] font-extrabold shadow-[3px_3px_0_#00142F] hover:brightness-105 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all"
            >
              Kembali ke Dashboard
            </Link>
            <Link
              href="/pengaturan"
              className="inline-flex min-h-11 items-center justify-center px-5 py-2.5 bg-white dark:bg-[#111C35] text-[#00142F] dark:text-white border-2 border-[#00142F] dark:border-slate-500 rounded-md font-headline text-[14px] font-bold shadow-[3px_3px_0_#00142F] dark:shadow-[3px_3px_0_#030712] hover:bg-[#FEF9C3] dark:hover:bg-[#1E293B] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all"
            >
              Buka Pengaturan
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
