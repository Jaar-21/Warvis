"use client";

import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import VoiceCommandButton from "@/components/VoiceCommandButton";
import { TopProgressBar } from "@/components/TopProgressBar";
import { usePathname, useRouter } from "next/navigation";
import { useWarvis } from "./WarvisProvider";
import { useThemeMode } from "./ThemeProvider";
import { ThemeToggleIcon } from "./ThemeToggleIcon";
import { calculateStockCover, daysUntil, fetchWithTimeout } from "@/lib/utils";
import type { CurrentUser } from "@/lib/auth";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { Modal } from "@/components/ui";

const NAV_GROUPS = [
  {
    label: "Operasional",
    items: [
      { href: "/", icon: "dashboard", label: "Dashboard" },
      { href: "/kasir", icon: "point_of_sale", label: "Kasir" },
      { href: "/barang-stok", icon: "inventory_2", label: "Barang & Stok" },
      { href: "/barang-masuk", icon: "qr_code_scanner", label: "Barang Masuk" },
      { href: "/barang-keluar", icon: "outbox", label: "Barang Keluar" },
      { href: "/keuangan", icon: "account_balance_wallet", label: "Keuangan" },
      { href: "/kalender-belanja", icon: "calendar_month", label: "Kalender Belanja" },
    ],
  },
  {
    label: "AI & Analisis",
    items: [
      { href: "/analisis-ai", icon: "analytics", label: "Analisis AI" },
      { href: "/analisis-wilayah", icon: "map", label: "Analisis Wilayah" },
      { href: "/promo", icon: "sell", label: "Promo & Kedaluwarsa" },
      { href: "/asisten", icon: "forum", label: "Asisten Warvis", badge: true },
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

const PAGE_TITLES: Record<string, string> = Object.fromEntries(
  NAV_GROUPS.flatMap((g) => g.items.map((i) => [i.href, i.label]))
);

const MOBILE_BOTTOM_NAV = [
  { href: "/", icon: "dashboard", label: "Beranda" },
  { href: "/kasir", icon: "point_of_sale", label: "Kasir" },
  { href: "/barang-masuk", icon: "qr_code_scanner", label: "Masuk", primary: true },
  { href: "/barang-stok", icon: "inventory_2", label: "Stok" },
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
  const [notifOpen, setNotifOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [logoutError, setLogoutError] = useState("");
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const notifButtonRef = useRef<HTMLButtonElement | null>(null);
  const mobileMenuButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => setPendingHref(null), 0);
    return () => window.clearTimeout(id);
  }, [pathname]);

  useEffect(() => {
    if (!notifOpen && !mobileOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      if (notifOpen) {
        setNotifOpen(false);
        notifButtonRef.current?.focus();
      } else if (mobileOpen) {
        setMobileOpen(false);
        mobileMenuButtonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [notifOpen, mobileOpen]);

  const currentPath = pendingHref ?? pathname;
  const allNavHrefs = NAV_GROUPS.flatMap((g) => g.items.map((i) => i.href));
  const activeHref =
    allNavHrefs.find((href) => href === currentPath) ??
    allNavHrefs
      .filter((href) => href !== "/" && currentPath.startsWith(`${href}/`))
      .sort((a, b) => b.length - a.length)[0] ??
    null;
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
    setLoggingOut(true);
    try {
      const response = await fetchWithTimeout("/api/auth/logout", { method: "POST" }, 15_000);
      if (!response.ok) throw new Error("Gagal mengakhiri sesi. Coba lagi.");
      try {
        window.localStorage.removeItem("warvis-scanner-sync-token");
      } catch {
        // ignore storage errors
      }
      setLogoutConfirmOpen(false);
      router.replace("/login");
      router.refresh();
    } catch (error) {
      setLogoutError(error instanceof Error ? error.message : "Gagal mengakhiri sesi.");
    } finally {
      setLoggingOut(false);
    }
  };

  const pendingCount = data.pendingActions.filter((a) => a.status === "menunggu").length;
  const criticalCount = data.products.filter(
    (p) =>
      p.active !== false &&
      calculateStockCover(p.totalStock, p.soldLast7d, 7, 7, p.packSize).status === "kritis"
  ).length;
  const nearExpiryCount = data.batches.filter((b) => {
    const left = daysUntil(b.expiryDate);
    return b.qty > 0 && left !== null && left <= 14;
  }).length;
  const totalNotifCount = pendingCount + criticalCount + nearExpiryCount;
  const ownerName = currentUser.name;
  const initials = ownerName
    .split(" ")
    .map((s) => s[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const activePageTitle = (activeHref && PAGE_TITLES[activeHref]) || "WARVIS";
  const storeDisplayName = data.settings?.storeName || currentUser.name;
  const showMobileBottomNav = pathname !== "/kasir";

  const renderSidebarContent = (compact = false, isMobileDrawer = false) => (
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
              <img
                src="/images/warvis-logo.svg"
                alt="WARVIS"
                className="h-[28px] w-auto max-w-full object-contain translate-x-[4px] translate-y-[3px]"
                style={{ imageRendering: "pixelated" }}
              />
            )}
          </Link>
          {!compact && (
            <button
              type="button"
              className="lg:hidden inline-flex min-h-10 min-w-10 items-center justify-center text-light-on-primary border-2 border-light-on-primary-container/60 rounded-md active:scale-[0.96] transition-transform"
              onClick={() => setMobileOpen(false)}
              aria-label="Tutup menu"
            >
              <MaterialIcon name="close" className="material-symbols-outlined text-[18px]" />
            </button>
          )}
        </div>

        {isMobileDrawer && (
          <div className="mx-2 mt-2 flex items-center gap-2.5 rounded-md border-2 border-[#FDCC22]/50 bg-[#0F294A] px-2.5 py-2 shrink-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border-2 border-[#FDCC22] bg-[#00142F] font-headline text-[12px] font-extrabold text-[#FDCC22]">
              {initials}
            </div>
            <div className="min-w-0 leading-tight">
              <p className="truncate font-headline text-[13px] font-bold text-white">
                {ownerName}
              </p>
              <p className="truncate font-mono text-[10px] text-slate-300">
                {storeDisplayName}
              </p>
            </div>
          </div>
        )}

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
                    const isActive = item.href === activeHref;
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={(event) => {
                            setMobileOpen(false);
                            if (
                              !event.defaultPrevented &&
                              event.button === 0 &&
                              !event.metaKey &&
                              !event.ctrlKey &&
                              !event.shiftKey &&
                              !event.altKey &&
                              item.href !== pathname
                            ) {
                              setPendingHref(item.href);
                            }
                          }}
                          aria-current={isActive ? "page" : undefined}
                          title={compact ? item.label : undefined}
                          className={`group relative flex items-center ${compact ? "justify-center px-2" : "justify-between px-2.5"} gap-2 py-2 rounded-md font-label text-[13px] font-bold ${
                            isActive
                              ? "bg-[#FDCC22] text-[#00142F] border-2 border-[#FFFFFF] hover:bg-[#FDCC22] hover:text-[#00142F]"
                              : "text-white hover:bg-[#1E3A5F] hover:text-white border-2 border-transparent"
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <MaterialIcon name={item.icon} className="material-symbols-outlined shrink-0 text-[16px]" />
                            {!compact && <span className="truncate">{item.label}</span>}
                          </span>
                          {item.badge && pendingCount > 0 && (
                            <span
                              className={`${compact ? "absolute -right-1 -top-1" : "px-1.5 py-0.5"} min-w-4 h-4 flex items-center justify-center px-1 font-mono text-[10px] font-bold rounded-sm tabular-nums ${
                                isActive
                                  ? "bg-[#00142F] text-[#FDCC22]"
                                  : "bg-[#FDCC22] text-[#00142F]"
                              }`}
                            >
                              {pendingCount}
                            </span>
                          )}
                          {compact && (
                            <span className="pointer-events-none absolute left-[calc(100%+8px)] top-1/2 z-50 -translate-y-1/2 whitespace-nowrap rounded-md border-2 border-[#00142F] bg-white px-2 py-1.5 font-label text-[12px] font-bold text-[#00142F] opacity-0 shadow-[2px_2px_0_#00142F] transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 dark:border-[#FDCC22] dark:bg-[#0F2342] dark:text-[#F8FAFC]">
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

      {isMobileDrawer && (
        <div className="border-t-2 border-light-primary-container p-2.5 flex flex-col gap-2 shrink-0 lg:hidden">
          <Link
            href="/hp-pemindai"
            onClick={() => setMobileOpen(false)}
            className="flex min-h-11 items-center justify-center gap-2 rounded-md border-2 border-[#FDCC22] bg-[#0F294A] px-3 py-2 font-label text-[13px] font-bold text-[#FDCC22] active:scale-[0.96] transition-transform motion-reduce:transition-none"
          >
            <MaterialIcon name="qr_code_scanner" className="material-symbols-outlined text-[18px]" />
            <span>Mode HP Pemindai</span>
          </Link>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              setLogoutConfirmOpen(true);
            }}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-md border-2 border-white bg-[#DC2626] px-3 py-2 font-label text-[13px] font-bold text-white active:scale-[0.96] transition-transform motion-reduce:transition-none cursor-pointer"
          >
            <MaterialIcon name="logout" className="material-symbols-outlined text-[18px]" />
            <span>Keluar Akun</span>
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="h-dvh overflow-hidden flex flex-col lg:flex-row bg-[var(--bg-page)] text-[var(--text-primary)]">
      <TopProgressBar />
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
            className="fixed inset-0 bg-black/55"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[84vw] bg-light-primary text-light-on-primary h-full border-r-2 border-light-secondary-container z-10 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] animate-slide-in-left motion-reduce:animate-none">
            {renderSidebarContent(false, true)}
          </aside>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        <header className="shrink-0 z-40 flex items-center justify-between gap-2 border-b-2 border-light-primary bg-[var(--bg-header)] px-3 pb-2.5 pt-[calc(0.625rem+env(safe-area-inset-top))] sm:px-6 lg:px-5 lg:pt-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2 lg:flex-initial">
            <button
              type="button"
              onClick={toggleDesktopSidebar}
              aria-label={desktopCompact ? "Tampilkan sidebar" : "Sembunyikan sidebar"}
              aria-expanded={!desktopCompact}
              aria-controls="desktop-sidebar"
              className="hidden lg:inline-flex min-h-11 min-w-11 items-center justify-center p-1.5 bg-light-surface-container-lowest text-light-primary border-2 border-light-primary rounded-md pixel-shadow-sm hover:bg-light-secondary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container"
            >
              <MaterialIcon name={desktopCompact ? "keyboard_double_arrow_right" : "keyboard_double_arrow_left"} className="material-symbols-outlined text-[20px]" />
            </button>
            {!showMobileBottomNav ? (
              <Link
                href="/"
                aria-label="Kembali ke Dashboard"
                className="lg:hidden inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center p-1.5 bg-light-primary text-light-secondary-container border-2 border-light-primary rounded-md pixel-shadow-sm active:scale-[0.96] transition-transform motion-reduce:transition-none"
              >
                <MaterialIcon name="arrow_back" className="material-symbols-outlined text-[20px]" />
              </Link>
            ) : (
              <button
                ref={mobileMenuButtonRef}
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Buka menu navigasi"
                className="hidden"
              >
                <MaterialIcon name="menu" className="material-symbols-outlined" />
              </button>
            )}
            <div className="flex min-w-0 items-center gap-2 lg:hidden">
              <img
                src="/images/mascots/wave.png"
                alt=""
                width={28}
                height={28}
                className="h-7 w-7 shrink-0 object-contain [image-rendering:pixelated]"
              />
              <div className="min-w-0 leading-tight">
                <p className="truncate font-headline text-[14px] font-extrabold text-[var(--text-primary)]">
                  {activePageTitle}
                </p>
                <p className="truncate font-mono text-[10px] font-semibold text-[var(--text-secondary)]">
                  {storeDisplayName}
                </p>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center justify-end gap-1.5 sm:gap-3">
            <div className="hidden sm:flex">
              <VoiceCommandButton />
            </div>
            <Link
              href="/barang-masuk"
              aria-label="Scan Barang Masuk"
              title="Scan Barang Masuk"
              className="navbar-action hidden min-h-11 items-center justify-center gap-1.5 px-2.5 py-1.5 bg-white dark:bg-[#111C35] text-[var(--text-primary)] border-2 border-light-primary rounded-md font-label text-label-md font-bold pixel-shadow-sm transition-colors hover:bg-light-secondary-container dark:hover:bg-[#FACC15] dark:hover:text-[#09111F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container md:inline-flex sm:px-3.5"
            >
              <MaterialIcon name="photo_camera" className="material-symbols-outlined text-[18px]" />
              <span className="hidden sm:inline">Scan Barang Masuk</span>
            </Link>
            <Link
              href="/kasir"
              className="navbar-action hidden min-h-11 items-center justify-center gap-1.5 px-3.5 py-1.5 bg-white dark:bg-[#111C35] text-[var(--text-primary)] border-2 border-light-primary rounded-md font-label text-label-md font-bold pixel-shadow-sm transition-colors hover:bg-light-secondary-container dark:hover:bg-[#FACC15] dark:hover:text-[#09111F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container md:inline-flex"
            >
              <MaterialIcon name="point_of_sale" className="material-symbols-outlined text-[18px]" />
              <span className="hidden sm:inline">Buka Kasir</span>
            </Link>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? "Aktifkan tema terang" : "Aktifkan tema gelap"}
              aria-pressed={isDark}
              title={isDark ? "Tema terang" : "Tema gelap"}
              className="navbar-action inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border-[1.5px] border-light-primary bg-white dark:bg-[#111C35] text-[var(--text-primary)] transition-transform hover:bg-light-secondary-container dark:hover:bg-[#FACC15] dark:hover:text-[#09111F] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container motion-reduce:transition-none"
            >
              <ThemeToggleIcon isDark={isDark} />
            </button>

            {currentUser.role === "owner" && (
              <div className="relative">
                <button
                  ref={notifButtonRef}
                  type="button"
                  onClick={() => setNotifOpen((prev) => !prev)}
                  aria-label="Notifikasi Toko"
                  aria-expanded={notifOpen}
                  aria-haspopup="dialog"
                  className="navbar-action relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center p-1.5 bg-white dark:bg-[#111C35] text-[var(--text-primary)] border-2 border-light-primary rounded-md pixel-shadow-sm transition-transform hover:bg-light-secondary-container dark:hover:bg-[#FACC15] dark:hover:text-[#09111F] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container motion-reduce:transition-none"
                >
                  <MaterialIcon name="mail" className="material-symbols-outlined text-[18px]" />
                  {totalNotifCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 flex items-center justify-center bg-light-error text-white border border-light-primary rounded-sm font-mono text-[9px] font-bold">
                      {totalNotifCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setNotifOpen(false)} aria-hidden="true" />
                    <div
                      role="dialog"
                      aria-label="Pusat Notifikasi"
                      className="absolute right-0 top-full mt-2 z-50 w-[min(18rem,calc(100vw-1.5rem))] bg-white dark:bg-[#0D1629] border-2 border-[#00142F] dark:border-slate-500 rounded-md shadow-[5px_5px_0_#00142F] overflow-hidden"
                    >
                      <div className="px-3.5 py-2.5 bg-[#00142F] text-white border-b-2 border-[#00142F] flex items-center justify-between">
                        <span className="font-headline text-[13px] font-extrabold text-white">
                          Pusat Notifikasi
                        </span>
                        <span className="px-2 py-0.5 bg-[#FDCC22] text-[#00142F] border border-black rounded-sm font-mono text-[10px] font-extrabold">
                          {totalNotifCount} aktif
                        </span>
                      </div>
                      <div className="p-2.5 flex flex-col gap-2 text-[12px]">
                        <Link
                          href="/asisten"
                          onClick={() => setNotifOpen(false)}
                          className="p-2.5 rounded-sm border-2 border-[#00142F] dark:border-slate-500 bg-white dark:bg-[#0B1120] shadow-[2px_2px_0_#00142F] hover:bg-[#FEF9C3] dark:hover:bg-slate-800 flex items-center justify-between gap-2 transition-colors"
                        >
                          <span className="font-bold text-[#00142F] dark:text-slate-100">
                            Usulan Menunggu Persetujuan
                          </span>
                          <span className="px-2 py-0.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-extrabold shrink-0">
                            {pendingCount}
                          </span>
                        </Link>
                        <Link
                          href="/barang-stok"
                          onClick={() => setNotifOpen(false)}
                          className="p-2.5 rounded-sm border-2 border-[#00142F] dark:border-slate-500 bg-white dark:bg-[#0B1120] shadow-[2px_2px_0_#00142F] hover:bg-[#FEF9C3] dark:hover:bg-slate-800 flex items-center justify-between gap-2 transition-colors"
                        >
                          <span className="font-bold text-[#00142F] dark:text-slate-100">
                            Stok Kritis (&lt;3 Hari)
                          </span>
                          <span className="px-2 py-0.5 bg-[#FF6B6B] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-extrabold shrink-0">
                            {criticalCount}
                          </span>
                        </Link>
                        <Link
                          href="/promo"
                          onClick={() => setNotifOpen(false)}
                          className="p-2.5 rounded-sm border-2 border-[#00142F] dark:border-slate-500 bg-white dark:bg-[#0B1120] shadow-[2px_2px_0_#00142F] hover:bg-[#FEF9C3] dark:hover:bg-slate-800 flex items-center justify-between gap-2 transition-colors"
                        >
                          <span className="font-bold text-[#00142F] dark:text-slate-100">
                            Mendekati EXP (&le;14 Hari)
                          </span>
                          <span className="px-2 py-0.5 bg-[#FEF3C7] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-extrabold shrink-0">
                            {nearExpiryCount}
                          </span>
                        </Link>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            <div className="hidden sm:flex shrink-0 items-center gap-2 border-l-2 border-light-outline-variant pl-2">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border-2 border-light-primary bg-light-primary font-headline text-[12px] font-bold text-white sm:h-8 sm:w-8">
                {initials}
              </div>
              <div className="hidden max-w-[88px] leading-tight sm:block sm:max-w-none">
                <p className="truncate font-label text-[11px] font-bold text-[var(--text-primary)] sm:text-[12px]">{ownerName}</p>
                <p className="font-body text-[10px] text-[var(--text-secondary)] sm:text-[11px]">
                  Pemilik Toko
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLogoutConfirmOpen(true)}
              title="Keluar"
              aria-label="Keluar"
              className="hidden min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md border-2 border-light-primary bg-white px-2 text-light-primary pixel-shadow-sm transition-colors hover:bg-light-secondary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container dark:border-[#334155] dark:bg-[#111C35] dark:text-[#F8FAFC] dark:hover:bg-[#FACC15] dark:hover:text-[#09111F] sm:inline-flex"
            >
              <MaterialIcon name="logout" className="material-symbols-outlined text-[18px]" />
              <span className="hidden xl:inline font-label text-[12px] font-bold">Keluar</span>
            </button>
          </div>
        </header>
        {logoutError && (
          <p role="alert" className="px-4 pt-2 text-[12px] font-bold text-red-700">
            {logoutError}
          </p>
        )}

        <main
          className={`flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-4 lg:p-5 flex flex-col gap-4 sm:gap-5 max-w-[1440px] w-full mx-auto bg-[var(--bg-page)] text-[var(--text-primary)] ${
            showMobileBottomNav
              ? "pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-5"
              : "pb-4 lg:pb-5"
          }`}
        >
          {children}
        </main>
      </div>

      {showMobileBottomNav && (
        <nav
          aria-label="Navigasi bawah mobile"
          className="fixed inset-x-0 bottom-0 z-40 lg:hidden border-t-2 border-[#00142F] dark:border-[#2B4570] bg-[#00142F] text-white pb-[env(safe-area-inset-bottom)] shadow-[0_-3px_0_rgba(0,20,47,0.2)]"
        >
          <div className="grid grid-cols-5 items-stretch px-1 pt-1 pb-1 gap-1">
            {MOBILE_BOTTOM_NAV.map((item) => {
              const isActive = item.href === activeHref;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  onClick={(event) => {
                    if (
                      !event.defaultPrevented &&
                      event.button === 0 &&
                      !event.metaKey &&
                      !event.ctrlKey &&
                      !event.shiftKey &&
                      !event.altKey &&
                      item.href !== pathname
                    ) {
                      setPendingHref(item.href);
                    }
                  }}
                  className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 rounded-md border-2 px-1 py-1 text-center font-label text-[11px] font-bold leading-none transition-transform active:scale-[0.96] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDCC22] ${
                    isActive
                      ? "border-white bg-[#FDCC22] text-[#00142F]"
                      : item.primary
                      ? "border-[#FDCC22] bg-[#0F294A] text-[#FDCC22]"
                      : "border-transparent text-slate-200 hover:bg-[#0F294A]"
                  }`}
                >
                  <MaterialIcon name={item.icon} className="material-symbols-outlined text-[20px]" />
                  <span className="truncate max-w-full">{item.label}</span>
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka semua menu"
              aria-expanded={mobileOpen}
              className={`relative flex min-h-[54px] flex-col items-center justify-center gap-0.5 rounded-md border-2 px-1 py-1 text-center font-label text-[11px] font-bold leading-none transition-transform active:scale-[0.96] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDCC22] cursor-pointer ${
                mobileOpen
                  ? "border-white bg-[#FDCC22] text-[#00142F]"
                  : "border-transparent text-slate-200 hover:bg-[#0F294A]"
              }`}
            >
              <MaterialIcon name="apps" className="material-symbols-outlined text-[20px]" />
              <span className="truncate max-w-full">Menu</span>
              {currentUser.role === "owner" && pendingCount > 0 && (
                <span className="absolute right-2 top-1 min-w-4 h-4 px-1 flex items-center justify-center rounded-sm bg-[#FDCC22] text-[#00142F] border border-[#00142F] font-mono text-[9px] font-extrabold tabular-nums">
                  {pendingCount}
                </span>
              )}
            </button>
          </div>
        </nav>
      )}

      <Modal
        open={logoutConfirmOpen}
        onClose={() => {
          if (!loggingOut) setLogoutConfirmOpen(false);
        }}
        title="Keluar dari Akun?"
        description="Sesi laptop dan koneksi Scan aktif akan diputus."
        className="sm:max-w-md"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={loggingOut}
              onClick={() => setLogoutConfirmOpen(false)}
              className="px-4 py-2 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#00142F] hover:bg-[#FEF9C3] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer disabled:opacity-60"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={loggingOut}
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#DC2626] text-white border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-extrabold shadow-[3px_3px_0_#00142F] hover:bg-[#B91C1C] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer disabled:opacity-60"
            >
              {loggingOut && <MaterialIcon name="progress_activity" className="text-[14px] animate-spin" />}
              <span>{loggingOut ? "Keluar..." : "Ya, Keluar"}</span>
            </button>
          </div>
        }
      >
        <div className="p-3.5 bg-[#FEF2F2] dark:bg-red-950/30 border-2 border-[#00142F] dark:border-red-500/70 rounded-sm shadow-[3px_3px_0_#00142F] dark:shadow-[3px_3px_0_#030712] flex flex-col gap-2.5">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 bg-[#DC2626] text-white border-2 border-[#00142F] rounded-sm font-mono text-[10px] font-extrabold uppercase tracking-[0.06em] shadow-[2px_2px_0_#00142F]">
              Konfirmasi Keluar
            </span>
          </div>
          <p className="font-body text-[13px] text-[#00142F] dark:text-slate-100 leading-relaxed">
            Yakin ingin keluar dari akun{" "}
            <span className="inline-block px-2 py-0.5 mx-0.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline font-extrabold shadow-[2px_2px_0_#00142F]">
              {currentUser.name}
            </span>
            ?
          </p>
          <p className="font-mono text-[11px] text-[#7F1D1D] dark:text-red-200 leading-snug">
            Data stok, kas, dan riwayat transaksi toko tetap tersimpan aman.
          </p>
        </div>
      </Modal>
    </div>
  );
}
