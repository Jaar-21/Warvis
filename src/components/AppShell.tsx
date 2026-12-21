"use client";

import React, { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useWarvis } from "./WarvisProvider";
import { useThemeMode } from "./ThemeProvider";

const NAV_GROUPS = [
  {
    label: "Operasional",
    items: [
      { href: "/", icon: "dashboard", label: "Dashboard" },
      { href: "/kasir", icon: "point_of_sale", label: "Kasir" },
      { href: "/barang-stok", icon: "inventory_2", label: "Barang & Stok" },
      { href: "/barang-masuk", icon: "qr_code_scanner", label: "Barang Masuk" },
      { href: "/barang-keluar", icon: "outbox", label: "Barang Keluar" },
    ],
  },
  {
    label: "AI & Analisis",
    items: [
      { href: "/analisis-ai", icon: "analytics", label: "Analisis AI" },
      { href: "/analisis-wilayah", icon: "map", label: "Analisis Wilayah" },
      { href: "/promo", icon: "sell", label: "Promo & Kedaluwarsa" },
      { href: "/asisten", icon: "smart_toy", label: "Asisten Warvis", badge: true },
    ],
  },
  {
    label: "Sistem",
    items: [
      { href: "/laporan", icon: "receipt_long", label: "Laporan & Riwayat" },
      { href: "/pengaturan", icon: "settings", label: "Pengaturan" },
    ],
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { data } = useWarvis();
  const { isDark, toggleTheme } = useThemeMode();
  const [mobileOpen, setMobileOpen] = useState(false);
  const desktopCompact = useSyncExternalStore(
    (onStoreChange) => {
      window.addEventListener("storage", onStoreChange);
      window.addEventListener("warvis-sidebar-change", onStoreChange);
      return () => {
        window.removeEventListener("storage", onStoreChange);
        window.removeEventListener("warvis-sidebar-change", onStoreChange);
      };
    },
    () => window.localStorage.getItem("warvis-sidebar-compact") === "true",
    () => false
  );

  const toggleDesktopSidebar = () => {
    const next = !desktopCompact;
    window.localStorage.setItem("warvis-sidebar-compact", String(next));
    window.dispatchEvent(new Event("warvis-sidebar-change"));
  };

  const pendingCount = data.pendingActions.filter((a) => a.status === "menunggu").length;
  const ownerName = data.settings?.ownerName || "Pak Budi";
  const initials = ownerName
    .split(" ")
    .map((s) => s[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const renderSidebarContent = (compact = false) => (
    <div className="flex flex-col justify-between h-full">
      <div className="flex flex-col min-h-0 flex-1">
        {/* Brand & Mascot Header (kept at top) */}
        <div className={`${compact ? "px-2 justify-center" : "px-3.5"} py-2.5 border-b-2 border-light-primary-container flex items-center justify-between gap-2 shrink-0`}>
          <Link
            href="/"
            className={`${compact ? "justify-center" : ""} flex items-center gap-2 min-w-0`}
            onClick={() => setMobileOpen(false)}
          >
            <div className="w-9 h-9 shrink-0 flex items-center justify-center">
              <img
                src="/images/mascots/wave.png"
                alt="Maskot Warvis"
                className="w-9 h-9 object-contain drop-shadow-[0_2px_0_rgba(253,204,34,0.85)]"
                style={{ imageRendering: "pixelated" }}
              />
            </div>
            {!compact && (
              <span className="font-headline text-[24px] font-bold text-light-secondary-container tracking-tight">
                WARVIS
              </span>
            )}
          </Link>
          {!compact && (
            <button
              type="button"
              className="lg:hidden p-1 text-light-on-primary border border-light-on-primary-container rounded-md"
              onClick={() => setMobileOpen(false)}
              aria-label="Tutup menu"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          )}
        </div>

        {/* Navigation Groups — compact, zero scrollbar */}
        <nav aria-label="Navigasi Utama" className="px-2 py-2 flex flex-col gap-1.5 overflow-y-auto no-scrollbar flex-1">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              {!compact && (
                <p className="px-2 pb-0.5 font-mono text-[9px] font-bold text-light-on-primary-container/70 uppercase tracking-wider">
                  {group.label}
                </p>
              )}
              <ul className="flex flex-col gap-0.5">
                {group.items.map((item) => {
                  const isActive =
                    item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        aria-current={isActive ? "page" : undefined}
                        title={compact ? item.label : undefined}
                        className={`group relative flex items-center ${compact ? "justify-center px-2" : "justify-between px-2.5"} gap-2 py-1.5 rounded-md font-label text-[12px] font-bold transition-colors ${
                          isActive
                            ? "bg-light-secondary-container text-light-on-secondary-container border-2 border-light-on-primary"
                            : "text-light-on-primary hover:bg-light-primary-container border-2 border-transparent"
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className="material-symbols-outlined shrink-0 text-[16px]"
                            style={isActive ? { fontVariationSettings: "'FILL' 1" } : undefined}
                          >
                            {item.icon}
                          </span>
                          {!compact && <span className="truncate">{item.label}</span>}
                        </span>
                        {item.badge && pendingCount > 0 && (
                          <span
                            className={`${compact ? "absolute -right-1 -top-1" : "px-1.5 py-0.5"} min-w-4 h-4 flex items-center justify-center px-1 font-mono text-[10px] font-bold rounded-sm tabular-nums ${
                              isActive
                                ? "bg-light-primary text-light-secondary-container"
                                : "bg-light-secondary-container text-light-on-secondary-container"
                            }`}
                          >
                            {pendingCount}
                          </span>
                        )}
                        {compact && (
                          <span className="pointer-events-none absolute left-[calc(100%+8px)] top-1/2 z-50 -translate-y-1/2 whitespace-nowrap rounded-md border-2 border-light-primary bg-light-surface-container-lowest px-2 py-1.5 font-label text-[12px] font-bold text-light-primary opacity-0 shadow-[2px_2px_0_#00142F] transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                            {item.label}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </div>

      {/* Bottom-left Warvis mascot (image only, no "Tanya Warvis apa saja..." bar) */}
      {!compact && (
        <Link
          href="/asisten"
          onClick={() => setMobileOpen(false)}
          aria-label="Buka Asisten Warvis"
          className="flex shrink-0 h-[clamp(56px,14vh,96px)] items-end justify-center pt-1 overflow-hidden hover:opacity-95 transition-opacity"
        >
          <img
            src="/images/mascots/peek-chat.png"
            alt="Maskot Warvis"
            className="w-24 max-h-full h-auto object-contain object-bottom select-none"
            style={{ imageRendering: "pixelated" }}
          />
        </Link>
      )}
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[var(--bg-page)] text-[var(--text-primary)]">
      {/* Desktop Persistent Sidebar */}
      <aside
        id="desktop-sidebar"
        className={`hidden lg:flex lg:shrink-0 bg-light-primary text-light-on-primary lg:sticky lg:top-0 lg:h-screen flex-col border-r-2 border-light-primary z-20 transition-[width] duration-200 motion-reduce:transition-none ${
          desktopCompact ? "lg:w-16" : "lg:w-56"
        }`}
      >
        {renderSidebarContent(desktopCompact)}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[82vw] bg-light-primary text-light-on-primary h-full border-r-2 border-light-secondary-container z-10">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-10 bg-[var(--bg-header)] border-b-2 border-light-primary px-4 lg:px-5 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center flex-1 min-w-0">
            <button
              type="button"
              onClick={toggleDesktopSidebar}
              aria-label={desktopCompact ? "Tampilkan sidebar" : "Sembunyikan sidebar"}
              aria-expanded={!desktopCompact}
              aria-controls="desktop-sidebar"
              className="hidden lg:inline-flex min-h-11 min-w-11 items-center justify-center p-1.5 bg-light-surface-container-lowest text-light-primary border-2 border-light-primary rounded-md pixel-shadow-sm hover:bg-light-secondary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container"
            >
              <span className="material-symbols-outlined text-[20px]">
                {desktopCompact ? "keyboard_double_arrow_right" : "keyboard_double_arrow_left"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden inline-flex items-center justify-center p-1.5 bg-light-primary text-light-secondary-container border-2 border-light-primary rounded-md pixel-shadow-sm"
            >
              <span className="material-symbols-outlined">menu</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/barang-masuk"
              aria-label="Scan Barang Masuk"
              title="Scan Barang Masuk"
              className="inline-flex min-h-11 items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 bg-[var(--bg-surface)] text-[var(--text-primary)] border-2 border-[var(--border-color)] rounded-md font-label text-label-md font-bold pixel-shadow-sm transition-colors hover:bg-slate-100 dark:hover:bg-[#1E293B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                photo_camera
              </span>
              <span className="hidden sm:inline">Scan Barang Masuk</span>
            </Link>
            <Link
              href="/kasir"
              className="inline-flex min-h-11 items-center justify-center gap-1.5 px-3.5 py-1.5 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-label text-label-md font-bold pixel-shadow-sm hover:bg-dark-secondary"
            >
              <span className="material-symbols-outlined text-[18px]">point_of_sale</span>
              <span>Buka Kasir</span>
            </Link>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? "Aktifkan tema terang" : "Aktifkan tema gelap"}
              aria-pressed={isDark}
              title={isDark ? "Tema terang" : "Tema gelap"}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border-[1.5px] border-light-primary bg-light-surface-container-lowest text-light-primary hover:bg-light-secondary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
                {isDark ? "light_mode" : "dark_mode"}
              </span>
            </button>

            <Link
              href="/asisten"
              aria-label="Notifikasi Warvis"
              className="relative inline-flex items-center justify-center p-1.5 bg-light-surface-container-lowest text-light-primary border-2 border-light-primary rounded-md pixel-shadow-sm hover:bg-light-secondary-container"
            >
              <span className="material-symbols-outlined text-[18px]">notifications</span>
              {pendingCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 w-4 h-4 flex items-center justify-center bg-light-error text-white border border-light-primary rounded-sm font-mono text-[9px] font-bold">
                  {pendingCount}
                </span>
              )}
            </Link>

            <div className="flex items-center gap-2 pl-2 border-l-2 border-light-outline-variant">
              <div className="w-8 h-8 bg-light-primary text-light-secondary-container border-2 border-light-primary rounded-md flex items-center justify-center font-headline text-[12px] font-bold">
                {initials}
              </div>
              <div className="hidden sm:block leading-tight">
                <p className="font-label text-[12px] font-bold text-light-primary">{ownerName}</p>
                <p className="font-body text-[11px] text-light-on-surface-variant">Pemilik Toko</p>
              </div>
            </div>
          </div>
        </header>

        <main className="p-4 lg:p-5 flex flex-col gap-5 max-w-[1440px] w-full mx-auto bg-[var(--bg-page)] text-[var(--text-primary)]">
          {children}
        </main>
      </div>
    </div>
  );
}
