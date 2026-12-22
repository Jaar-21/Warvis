"use client";

import React, { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useWarvis } from "./WarvisProvider";
import { useThemeMode } from "./ThemeProvider";
import type { CurrentUser } from "@/lib/auth";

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
      { href: "/kelola-karyawan", icon: "group", label: "Kelola Karyawan" },
    ],
  },
];

export function AppShell({
  children,
  currentUser,
}: {
  children: React.ReactNode;
  currentUser: CurrentUser;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { data } = useWarvis();
  const { isDark, toggleTheme } = useThemeMode();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoutError, setLogoutError] = useState("");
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

  const handleLogout = async () => {
    setLogoutError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Gagal mengakhiri sesi. Coba lagi.");
      router.replace("/login");
      router.refresh();
    } catch (error) {
      setLogoutError(error instanceof Error ? error.message : "Gagal mengakhiri sesi.");
    }
  };

  const pendingCount = data.pendingActions.filter((a) => a.status === "menunggu").length;
  const ownerName = currentUser.name;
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
          {NAV_GROUPS.map((group) => {
            const visibleItems =
              currentUser.role === "owner"
                ? group.items
                : group.items.filter((item) =>
                    ["/", "/kasir", "/barang-stok", "/barang-masuk", "/barang-keluar", "/promo"].includes(item.href)
                  );
            if (!visibleItems.length) return null;

            return (
              <div key={group.label}>
                {!compact && (
                  <p className="px-2 pb-0.5 font-mono text-[9px] font-bold text-light-on-primary-container/70 uppercase tracking-wider">
                    {group.label}
                  </p>
                )}
                <ul className="flex flex-col gap-0.5">
                  {visibleItems.map((item) => {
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
            );
          })}
        </nav>
      </div>

      {/* Assistant quick link at the bottom of the expanded sidebar */}
      {!compact && currentUser.role === "owner" && (
        <section className="mx-2 mb-2 shrink-0 rounded-md border-2 border-light-primary-container bg-[#061329] p-2 pixel-grid-navy text-center">
          <div className="sidebar-assistant-bubble relative mx-auto max-w-[190px] rounded-md border-2 border-light-secondary-container bg-white px-2 py-1.5 font-body text-[11px] font-bold leading-snug text-[#09111F] dark:!bg-[#111C35] dark:!text-[#F8FAFC]">
            Halo {ownerName || "Ahmad Fajar"}! Ada yang mau ditanyakan atau dicek hari ini?
          </div>
          <img
            src="/images/mascots/chat.png"
            alt="Maskot Asisten Warvis"
            className="mx-auto mt-2 h-[72px] w-[88px] object-contain select-none"
            style={{ imageRendering: "pixelated" }}
          />
          {currentUser.role === "owner" && <Link
            href="/asisten"
            onClick={() => setMobileOpen(false)}
            className="mt-1 inline-flex min-h-9 items-center justify-center rounded-md border-2 border-white bg-light-secondary-container px-3 font-label text-[12px] font-bold text-light-on-secondary-container pixel-shadow-sm transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container focus-visible:ring-offset-2 focus-visible:ring-offset-[#061329]"
          >
            Mulai Ngobrol
          </Link>}
        </section>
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
        <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b-2 border-light-primary bg-[var(--bg-header)] px-3 py-2.5 sm:px-6 lg:px-5">
          <div className="flex shrink-0 items-center">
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
              className="lg:hidden inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center p-1.5 bg-light-primary text-light-secondary-container border-2 border-light-primary rounded-md pixel-shadow-sm"
            >
              <span className="material-symbols-outlined">menu</span>
            </button>
          </div>

          <div className="flex shrink-0 items-center justify-end gap-1.5 sm:gap-3">
            <Link
              href="/barang-masuk"
              aria-label="Scan Barang Masuk"
              title="Scan Barang Masuk"
              className="navbar-action hidden min-h-11 items-center justify-center gap-1.5 px-2.5 py-1.5 bg-white dark:bg-[#111C35] text-[var(--text-primary)] border-2 border-light-primary rounded-md font-label text-label-md font-bold pixel-shadow-sm transition-colors hover:bg-light-secondary-container dark:hover:bg-[#FACC15] dark:hover:text-[#09111F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container md:inline-flex sm:px-3.5"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                photo_camera
              </span>
              <span className="hidden sm:inline">Scan Barang Masuk</span>
            </Link>
            <Link
              href="/kasir"
              className="navbar-action hidden min-h-11 items-center justify-center gap-1.5 px-3.5 py-1.5 bg-white dark:bg-[#111C35] text-[var(--text-primary)] border-2 border-light-primary rounded-md font-label text-label-md font-bold pixel-shadow-sm transition-colors hover:bg-light-secondary-container dark:hover:bg-[#FACC15] dark:hover:text-[#09111F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container md:inline-flex"
            >
              <span className="material-symbols-outlined text-[18px]">point_of_sale</span>
              <span className="hidden sm:inline">Buka Kasir</span>
            </Link>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? "Aktifkan tema terang" : "Aktifkan tema gelap"}
              aria-pressed={isDark}
              title={isDark ? "Tema terang" : "Tema gelap"}
              className="navbar-action inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border-[1.5px] border-light-primary bg-white dark:bg-[#111C35] text-[var(--text-primary)] transition-colors hover:bg-light-secondary-container dark:hover:bg-[#FACC15] dark:hover:text-[#09111F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container sm:min-h-11 sm:min-w-11"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
                {isDark ? "light_mode" : "dark_mode"}
              </span>
            </button>

            {currentUser.role === "owner" && <Link
              href="/asisten"
              aria-label="Notifikasi Warvis"
              className="navbar-action relative inline-flex h-9 w-9 shrink-0 items-center justify-center p-1.5 bg-white dark:bg-[#111C35] text-[var(--text-primary)] border-2 border-light-primary rounded-md pixel-shadow-sm transition-colors hover:bg-light-secondary-container dark:hover:bg-[#FACC15] dark:hover:text-[#09111F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container sm:min-h-11 sm:min-w-11"
            >
              <span className="material-symbols-outlined text-[18px]">notifications</span>
              {pendingCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 w-4 h-4 flex items-center justify-center bg-light-error text-white border border-light-primary rounded-sm font-mono text-[9px] font-bold">
                  {pendingCount}
                </span>
              )}
            </Link>}

            <div className="flex shrink-0 items-center gap-2 border-l-2 border-light-outline-variant pl-1 sm:pl-2">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border-2 border-light-primary bg-light-primary font-headline text-[12px] font-bold text-light-secondary-container sm:h-8 sm:w-8">
                {initials}
              </div>
              <div className="hidden max-w-[88px] leading-tight sm:block sm:max-w-none">
                <p className="truncate font-label text-[11px] font-bold text-[var(--text-primary)] sm:text-[12px]">{ownerName}</p>
                <p className="font-body text-[10px] text-[var(--text-secondary)] sm:text-[11px]">
                  {currentUser.role === "owner" ? "Pemilik Toko" : "Karyawan"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Keluar"
              aria-label="Keluar"
              className="hidden min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md border-2 border-light-primary bg-white px-2 text-light-primary pixel-shadow-sm transition-colors hover:bg-light-secondary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container dark:border-[#334155] dark:bg-[#111C35] dark:text-[#F8FAFC] dark:hover:bg-[#FACC15] dark:hover:text-[#09111F] sm:inline-flex"
            >
              <span className="material-symbols-outlined text-[18px]">logout</span>
              <span className="hidden xl:inline font-label text-[12px] font-bold">Keluar</span>
            </button>
          </div>
        </header>
        {logoutError && (
          <p role="alert" className="px-4 pt-2 text-[12px] font-bold text-red-700">
            {logoutError}
          </p>
        )}

        <main className="p-4 lg:p-5 flex flex-col gap-5 max-w-[1440px] w-full mx-auto bg-[var(--bg-page)] text-[var(--text-primary)]">
          {children}
        </main>
      </div>
    </div>
  );
}
