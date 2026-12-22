"use client";

import Link from "next/link";
import Image from "next/image";
import { useThemeMode } from "@/components/ThemeProvider";

export function AuthFrame({
  children,
  title,
  description,
}: {
  children: React.ReactNode;
  title: string;
  description: string;
}) {
  const { isDark, toggleTheme } = useThemeMode();

  return (
    <main className="min-h-screen bg-[var(--bg-page)] p-3 text-[var(--text-primary)] sm:p-6">
      <div className="mx-auto grid min-h-[calc(100vh-1.5rem)] max-w-6xl overflow-hidden border-2 border-light-primary bg-[var(--bg-surface)] pixel-shadow sm:min-h-[calc(100vh-3rem)] lg:grid-cols-2">
        <aside className="relative hidden flex-col justify-between bg-[#061329] p-8 text-white lg:flex">
          <Link href="/login" className="inline-flex items-center gap-3 self-start">
            <Image
              src="/images/mascots/wave.png"
              alt=""
              width={48}
              height={48}
              className="h-12 w-12 object-contain [image-rendering:pixelated]"
            />
            <span className="font-headline text-[28px] font-extrabold tracking-tight text-[#FACC15]">
              WARVIS
            </span>
          </Link>
          <div className="flex flex-col items-center text-center">
            <Image
              src="/images/mascots/chat.png"
              alt="Maskot Warvis"
              width={224}
              height={224}
              className="mb-6 h-56 w-56 object-contain [image-rendering:pixelated]"
            />
            <h1 className="font-headline text-[30px] font-extrabold text-[#FACC15]">
              {title}
            </h1>
            <p className="mt-3 max-w-sm font-body text-[15px] leading-relaxed text-slate-200">
              {description} Warvis membantu toko tetap rapi, stok terpantau, dan keputusan tetap di tangan Anda.
            </p>
          </div>
          <p className="font-mono text-[12px] text-slate-300">Warvis Pixel Edition</p>
        </aside>

        <section className="relative flex min-w-0 flex-col justify-center px-4 py-8 sm:px-8 lg:px-12">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? "Aktifkan tema terang" : "Aktifkan tema gelap"}
            aria-pressed={isDark}
            className="absolute right-4 top-4 inline-flex min-h-11 min-w-11 items-center justify-center border-2 border-light-primary bg-white text-light-primary pixel-shadow-sm transition-colors hover:bg-light-secondary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:bg-[#111C35] dark:text-white"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              {isDark ? "light_mode" : "dark_mode"}
            </span>
          </button>
          <div className="mx-auto w-full max-w-md">
            <div className="mb-6 lg:hidden">
              <p className="font-headline text-[24px] font-extrabold text-light-primary">WARVIS</p>
            </div>
            <h2 className="font-headline text-[26px] font-extrabold text-[var(--text-primary)]">{title}</h2>
            <p className="mb-6 mt-1 font-body text-[13px] text-[var(--text-secondary)]">{description}</p>
            {children}
          </div>
        </section>
      </div>
    </main>
  );
}
