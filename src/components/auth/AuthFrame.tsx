"use client";

import { useThemeMode } from "@/components/ThemeProvider";
import { ThemeToggleIcon } from "@/components/ThemeToggleIcon";

export function AuthFrame({
  children,
  wide = false,
}: {
  children: React.ReactNode;
  wide?: boolean;
}) {
  const { isDark, toggleTheme } = useThemeMode();

  return (
    <main
      className="relative min-h-dvh overflow-y-auto overflow-x-hidden bg-white dark:bg-[#061329] text-[#00142F] dark:text-white flex flex-col items-center p-3 sm:p-6 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-8"
      style={{
        backgroundImage: isDark
          ? "linear-gradient(to right, rgba(253,204,34,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(253,204,34,0.06) 1px, transparent 1px)"
          : "linear-gradient(to right, rgba(0,20,47,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,20,47,0.06) 1px, transparent 1px)",
        backgroundSize: "24px 24px",
      }}
    >
      {/* Floating retro pixel blocks */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <span className="animate-pixel-sparkle absolute top-[14%] left-[10%] h-3 w-3 bg-[#FDCC22] border-2 border-[#00142F]" />
        <span className="animate-pixel-sparkle absolute top-[22%] right-[12%] h-3 w-3 bg-[#38BDF8] border-2 border-[#00142F]" style={{ animationDelay: "0.7s" }} />
        <span className="animate-pixel-sparkle absolute top-[32%] left-[22%] h-2.5 w-2.5 bg-[#4ADE80] border-2 border-[#00142F]" style={{ animationDelay: "1.2s" }} />
        <span className="animate-pixel-sparkle absolute top-[16%] right-[28%] h-2.5 w-2.5 bg-[#FDCC22] border-2 border-[#00142F]" style={{ animationDelay: "1.7s" }} />

        <span
          className="animate-pixel-rise absolute bottom-12 left-[14%] h-3.5 w-3.5 bg-[#FDCC22] border-2 border-[#00142F]"
          style={{ animationDelay: "0s", ["--drift-x" as string]: "14px" }}
        />
        <span
          className="animate-pixel-rise absolute bottom-14 left-[30%] h-3 w-3 bg-[#38BDF8] border-2 border-[#00142F]"
          style={{ animationDelay: "1.1s", ["--drift-x" as string]: "-12px" }}
        />
        <span
          className="animate-pixel-rise absolute bottom-10 right-[24%] h-3.5 w-3.5 bg-[#4ADE80] border-2 border-[#00142F]"
          style={{ animationDelay: "0.6s", ["--drift-x" as string]: "10px" }}
        />
        <span
          className="animate-pixel-rise absolute bottom-16 right-[14%] h-3 w-3 bg-[#FDCC22] border-2 border-[#00142F]"
          style={{ animationDelay: "1.9s", ["--drift-x" as string]: "-16px" }}
        />
      </div>

      {/* Theme toggle kept in normal flow so it never overlaps forms at 320px or 200% zoom */}
      <div className={`relative z-20 w-full ${wide ? "max-w-6xl" : "max-w-5xl"} flex items-center justify-start mb-3 shrink-0`}>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? "Aktifkan tema terang" : "Aktifkan tema gelap"}
          aria-pressed={isDark}
          className="inline-flex h-11 w-11 items-center justify-center border-2 border-[#00142F] bg-white text-[#00142F] rounded-sm shadow-[3px_3px_0_#00142F] transition-all hover:bg-[#FDCC22] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none dark:border-slate-500 dark:bg-[#111C35] dark:text-[#FDCC22] cursor-pointer"
        >
          <ThemeToggleIcon isDark={isDark} />
        </button>
      </div>

      <div className={`relative z-10 w-full my-auto ${wide ? "max-w-6xl" : "max-w-5xl"}`}>
        {children}
      </div>

      {/* Pixel ground kept in normal flow below form so it never overlaps content at 320px or 200% zoom */}
      <div className="pointer-events-none hidden md:block relative z-0 w-full max-w-6xl h-16 mt-8 shrink-0" aria-hidden="true">
        <div className="absolute inset-x-0 bottom-0 h-4 bg-[#00142F] dark:bg-[#040C1B] border-t-4 border-[#FDCC22]" />
        <div className="mx-auto max-w-6xl h-full relative">
          <div className="flex absolute bottom-4 left-8 items-end gap-1">
            <div className="w-7 h-7 bg-[#E2E8F0] dark:bg-[#0B2042] border-2 border-[#00142F]" />
            <div className="w-12 h-11 bg-[#FDCC22] border-2 border-[#00142F] flex items-center justify-center">
              <span className="w-5 h-4 bg-white border-2 border-[#00142F] block" />
            </div>
            <div className="w-6 h-5 bg-[#4ADE80] border-2 border-[#00142F]" />
          </div>
          <div className="flex absolute bottom-4 right-8 items-end gap-1">
            <div className="w-6 h-6 bg-[#38BDF8] border-2 border-[#00142F]" />
            <div className="w-12 h-9 bg-[#E2E8F0] dark:bg-[#0B2042] border-2 border-[#00142F] flex items-center justify-around px-1">
              <span className="w-2.5 h-2.5 bg-[#FDCC22] border border-[#00142F] block" />
              <span className="w-2.5 h-2.5 bg-[#FDCC22] border border-[#00142F] block" />
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
