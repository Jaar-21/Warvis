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
      {/* Subtle retro CRT scanlines */}
      <div className="pointer-events-none fixed inset-0 pixel-scanlines" aria-hidden="true" />

      {/* Twinkling pixel stars & rising pixels */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <span className="animate-pixel-sparkle absolute top-[12%] left-[10%] h-2 w-2 bg-[#FDCC22]" />
        <span className="animate-pixel-sparkle absolute top-[20%] right-[14%] h-2 w-2 bg-[#38BDF8]" style={{ animationDelay: "0.7s" }} />
        <span className="animate-pixel-sparkle absolute top-[35%] left-[22%] h-1.5 w-1.5 bg-white/70" style={{ animationDelay: "1.3s" }} />
        <span className="animate-pixel-sparkle absolute top-[18%] left-[42%] h-1.5 w-1.5 bg-[#4ADE80]" style={{ animationDelay: "0.4s" }} />
        <span className="animate-pixel-sparkle absolute top-[28%] right-[28%] h-2 w-2 bg-[#FDCC22]" style={{ animationDelay: "1.6s" }} />

        <span
          className="animate-pixel-rise absolute bottom-10 left-[12%] h-3 w-3 bg-[#FDCC22] border border-[#00142F]"
          style={{ animationDelay: "0s", ["--drift-x" as string]: "14px" }}
        />
        <span
          className="animate-pixel-rise absolute bottom-14 left-[28%] h-2.5 w-2.5 bg-[#38BDF8] border border-[#00142F]"
          style={{ animationDelay: "1.1s", ["--drift-x" as string]: "-12px" }}
        />
        <span
          className="animate-pixel-rise absolute bottom-8 right-[24%] h-3 w-3 bg-[#4ADE80] border border-[#00142F]"
          style={{ animationDelay: "0.6s", ["--drift-x" as string]: "10px" }}
        />
        <span
          className="animate-pixel-rise absolute bottom-16 right-[12%] h-2.5 w-2.5 bg-[#FDCC22] border border-[#00142F]"
          style={{ animationDelay: "1.9s", ["--drift-x" as string]: "-16px" }}
        />
      </div>

      {/* Pixel Warung Skyline & Ground Horizon */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 h-20 overflow-hidden" aria-hidden="true">
        <div className="absolute inset-x-0 bottom-0 h-6 bg-[#040C1B] border-t-4 border-[#0E2954]" />
        <div className="mx-auto max-w-6xl h-full relative">
          {/* Left pixel shop silhouette */}
          <div className="absolute bottom-6 left-4 sm:left-10 flex items-end gap-1 opacity-70">
            <div className="w-8 h-8 bg-[#0B2042] border-t-4 border-[#1D407A]" />
            <div className="w-12 h-12 bg-[#0B2042] border-t-4 border-[#FDCC22]/60 flex items-center justify-center">
              <span className="w-4 h-3 bg-[#FDCC22]/40 block" />
            </div>
            <div className="w-6 h-6 bg-[#0B2042] border-t-4 border-[#1D407A]" />
          </div>
          {/* Right pixel shop silhouette */}
          <div className="absolute bottom-6 right-4 sm:right-10 flex items-end gap-1 opacity-70">
            <div className="w-7 h-7 bg-[#0B2042] border-t-4 border-[#1D407A]" />
            <div className="w-14 h-10 bg-[#0B2042] border-t-4 border-[#38BDF8]/50 flex items-center justify-around px-1">
              <span className="w-2.5 h-2.5 bg-[#FDCC22]/40 block" />
              <span className="w-2.5 h-2.5 bg-[#FDCC22]/40 block" />
            </div>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? "Aktifkan tema terang" : "Aktifkan tema gelap"}
        aria-pressed={isDark}
        className="fixed right-4 top-4 z-20 inline-flex h-11 w-11 items-center justify-center border-2 border-[#00142F] bg-[#0B2042] text-[#FDCC22] rounded-sm shadow-[3px_3px_0_#000000] transition-all hover:bg-[#FDCC22] hover:text-[#00142F] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none cursor-pointer"
      >
        <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
          {isDark ? "light_mode" : "dark_mode"}
        </span>
      </button>

      <div className={`relative z-10 w-full ${wide ? "max-w-xl" : "max-w-lg"}`}>
        {children}
      </div>
    </main>
  );
}
