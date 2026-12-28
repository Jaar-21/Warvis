import Image from "next/image";
import Link from "next/link";

export default function NotFound() {
  return (
    <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] pixel-grid-bg flex items-center justify-center p-4 sm:p-6">
      <section className="w-full max-w-xl bg-white dark:bg-[#0D1629] border-[3px] border-[#00142F] dark:border-slate-500 rounded-md shadow-[8px_8px_0_#00142F] dark:shadow-[8px_8px_0_#030712] overflow-hidden">
        <div className="bg-[#00142F] px-5 py-3 border-b-[3px] border-[#00142F] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2" aria-hidden="true">
            <span className="w-3 h-3 bg-[#FF6B6B] border border-black inline-block" />
            <span className="w-3 h-3 bg-[#FDCC22] border border-black inline-block" />
            <span className="w-3 h-3 bg-[#4ADE80] border border-black inline-block" />
          </div>
          <span className="px-2.5 py-0.5 bg-[#FDCC22] text-[#00142F] font-mono text-[11px] font-extrabold rounded-sm">
            ERROR 404
          </span>
        </div>

        <div className="p-6 sm:p-8 flex flex-col items-center text-center gap-4">
          <img
            src="/images/warvis-logo.svg"
            alt="WARVIS"
            className="h-10 w-auto object-contain [image-rendering:pixelated]"
          />

          <Image
            src="/images/mascots/peek.webp"
            alt="Maskot Warvis bingung mencari halaman"
            width={160}
            height={160}
            className="w-36 h-36 object-contain [image-rendering:pixelated]"
            priority
          />

          <div className="flex flex-col gap-1.5">
            <h1 className="font-headline text-[26px] sm:text-[30px] font-extrabold tracking-tight text-[#00142F] dark:text-white leading-tight">
              Halaman Tidak Ditemukan
            </h1>
            <p className="font-body text-[14px] text-[#44474E] dark:text-slate-300 max-w-md leading-relaxed">
              Maaf, alamat yang Anda buka tidak tersedia atau sudah dipindahkan. Silakan kembali ke Dashboard atau masuk ke akun toko Anda.
            </p>
          </div>

          <div className="w-full pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
            <Link
              href="/"
              className="inline-flex min-h-11 items-center justify-center px-5 py-2.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-md font-headline text-[14px] font-extrabold shadow-[3px_3px_0_#00142F] hover:brightness-105 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all"
            >
              Kembali ke Dashboard
            </Link>
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center justify-center px-5 py-2.5 bg-white dark:bg-[#111C35] text-[#00142F] dark:text-white border-2 border-[#00142F] dark:border-slate-500 rounded-md font-headline text-[14px] font-bold shadow-[3px_3px_0_#00142F] dark:shadow-[3px_3px_0_#030712] hover:bg-[#FEF9C3] dark:hover:bg-[#1E293B] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all"
            >
              Ke Halaman Login
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
