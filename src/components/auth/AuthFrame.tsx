"use client";

import { useThemeMode } from "@/components/ThemeProvider";

export function AuthFrame({
  children,
  wide = false,
}: {
  children: React.ReactNode;
  wide?: boolean;
}) {
  const { isDark, toggleTheme } = useThemeMode();

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#061329] pixel-grid-navy flex items-center justify-center p-4 sm:p-6">
      {/* Animated floating pixel particles in background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <span
          className="animate-pixel-rise absolute bottom-8 left-[12%] h-3 w-3 bg-[#FDCC22] border border-[#00142F]"
          style={{ animationDelay: "0s", ["--drift-x" as string]: "14px" }}
        />
        <span
          className="animate-pixel-rise absolute bottom-12 left-[28%] h-2.5 w-2.5 bg-[#38BDF8] border border-[#00142F]"
          style={{ animationDelay: "1.1s", ["--drift-x" as string]: "-12px" }}
        />
        <span
          className="animate-pixel-rise absolute bottom-6 right-[24%] h-3 w-3 bg-[#4ADE80] border border-[#00142F]"
          style={{ animationDelay: "0.6s", ["--drift-x" as string]: "10px" }}
        />
        <span
          className="animate-pixel-rise absolute bottom-16 right-[12%] h-2.5 w-2.5 bg-[#FDCC22] border border-[#00142F]"
          style={{ animationDelay: "1.9s", ["--drift-x" as string]: "-16px" }}
        />
      </div>

      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? "Aktifkan tema terang" : "Aktifkan tema gelap"}
        aria-pressed={isDark}
        className="fixed right-4 top-4 z-20 inline-flex h-11 w-11 items-center justify-center border-2 border-[#00142F] bg-white text-[#00142F] rounded-sm shadow-[3px_3px_0_#00142F] transition-all hover:bg-[#FDCC22] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none dark:border-slate-500 dark:bg-[#111C35] dark:text-white cursor-pointer"
      >
        <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
          {isDark ? "light_mode" : "dark_mode"}
        </span>
      </button>

      <div
        className={`relative z-10 w-full ${
          wide ? "max-w-xl" : "max-w-md"
        } bg-white dark:bg-[#0D1629] text-[#00142F] dark:text-white border-2 border-[#00142F] dark:border-slate-500 rounded-md shadow-[6px_6px_0_#00142F] dark:shadow-[6px_6px_0_#030712] overflow-hidden`}
      >
        {children}
      </div>
    </main>
  );
}
