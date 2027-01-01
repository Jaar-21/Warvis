"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useWarvis } from "@/components/WarvisProvider";
import {
  formatRupiah,
  daysUntil,
  calculateStockCover,
  formatDateId,
  formatCoverEstimate,
  normalizeApprovalText,
} from "@/lib/utils";
import { Button, Card, EmptyState, PageHeader, StatusBadge } from "@/components/ui";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

const MAX_TABLE_ROWS = 5;
const MAX_APPROVAL_CARDS = 3;
const MAX_ACTIVITY_ROWS = 6;

interface PlanItem {
  productName?: string;
  name?: string;
  qty?: number;
  needQty?: number;
  unit?: string;
  estPrice?: number;
  hpp?: number;
  subtotal?: number;
  coverDays?: number | null;
  daysCover?: number | null;
}

interface DeferredItem {
  productName?: string;
  name?: string;
  reason?: string;
}

interface ActionPayload {
  days?: number;
  supplierName?: string;
  budgetLimit?: number;
  requestedBudget?: number;
  totalAmount?: number;
  suggestedDate?: string;
  items?: PlanItem[];
  deferred?: DeferredItem[];
  promoPrice?: number;
  discountPct?: number;
  label?: string;
}

function parsePayload(raw?: string | null): ActionPayload {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export default function DashboardPage() {
  const { user, data, loading, error, refresh, showToast } = useWarvis();
  const [period, setPeriod] = useState<"today" | "7d" | "30d">("today");
  const [activeTab, setActiveTab] = useState<"expiry" | "stock">("expiry");
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [expandedApprovals, setExpandedApprovals] = useState<Record<string, boolean>>({});
  const [mascotMsgIdx, setMascotMsgIdx] = useState(0);
  const [typedLen, setTypedLen] = useState(0);

  const ownerName = data.settings?.ownerName || user.name || "Pemilik";
  const mascotMessages = useMemo(
    () => [
      `Halo ${ownerName}! Ada yang mau dicek?`,
      "Cek stok kritis hari ini, yuk!",
      "Mau saya buatkan rencana belanja?",
      "Ada batch hampir kedaluwarsa nih.",
      "Siap bantu atur promo biar cepat laku!",
      "Klik saya untuk tanya apa saja!",
    ],
    [ownerName]
  );

  const activeMascotMessage = mascotMessages[mascotMsgIdx % mascotMessages.length];

  useEffect(() => {
    const rotateTimer = window.setInterval(() => {
      setMascotMsgIdx((prev) => (prev + 1) % mascotMessages.length);
      setTypedLen(0);
    }, 10000);
    return () => window.clearInterval(rotateTimer);
  }, [mascotMessages.length]);

  useEffect(() => {
    if (typedLen >= activeMascotMessage.length) return;
    const typeTimer = window.setTimeout(() => {
      setTypedLen((prev) => prev + 1);
    }, 45);
    return () => window.clearTimeout(typeTimer);
  }, [typedLen, activeMascotMessage]);

  const displayedMascotText = activeMascotMessage.slice(0, typedLen);

  const { omzetDisplay, profitDisplay, trxCountDisplay, growthBadge } = useMemo(() => {
    const validTrx = data.transactions.filter((t) => !t.status || t.status === "selesai");
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const dayMs = 24 * 60 * 60 * 1000;
    const periodDays = period === "today" ? 1 : period === "7d" ? 7 : 30;
    const periodStart = startOfToday - (periodDays - 1) * dayMs;
    const prevStart = periodStart - periodDays * dayMs;

    let currentTotal = 0;
    let currentCount = 0;
    let prevTotal = 0;
    const currentTxIds = new Set<string>();

    for (const trx of validTrx) {
      const ts = new Date(trx.createdAt).getTime();
      if (Number.isNaN(ts)) continue;
      if (ts >= periodStart) {
        currentTotal += trx.total;
        currentCount += 1;
        currentTxIds.add(trx.id);
      } else if (ts >= prevStart && ts < periodStart) {
        prevTotal += trx.total;
      }
    }

    const hppById = new Map(data.products.map((p) => [p.id, p.hpp]));
    let grossProfit = 0;
    for (const item of data.transactionItems) {
      if (!currentTxIds.has(item.transactionId)) continue;
      const hpp = hppById.get(item.productId) ?? 0;
      grossProfit += (item.unitPrice - hpp) * item.qty;
    }

    let badge: { label: string; variant: "success" | "danger" | "neutral" };
    if (currentTotal === 0 && currentCount === 0) {
      badge = { label: "BELUM ADA", variant: "neutral" };
    } else if (prevTotal > 0) {
      const deltaPct = ((currentTotal - prevTotal) / prevTotal) * 100;
      const formatted = Math.abs(deltaPct).toFixed(1).replace(".", ",");
      if (deltaPct > 0) {
        badge = { label: `+${formatted}%`, variant: "success" };
      } else if (deltaPct < 0) {
        badge = { label: `-${formatted}%`, variant: "danger" };
      } else {
        badge = { label: "STABIL", variant: "neutral" };
      }
    } else {
      badge = { label: "AKTIF", variant: "success" };
    }

    return {
      omzetDisplay: currentTotal,
      profitDisplay: grossProfit,
      trxCountDisplay: currentCount,
      growthBadge: badge,
    };
  }, [data.transactions, data.transactionItems, data.products, period]);

  const activeProducts = useMemo(
    () => data.products.filter((p) => p.active !== false),
    [data.products]
  );
  const activeProductIds = useMemo(
    () => new Set(activeProducts.map((p) => p.id)),
    [activeProducts]
  );

  const { sellableStockValue, expiredUnitsTotal, activeBatchesCount } = useMemo(() => {
    const expiredByProd = new Map<string, number>();
    let expiredUnits = 0;
    let activeBatches = 0;
    for (const b of data.batches) {
      if (b.qty <= 0 || !activeProductIds.has(b.productId)) continue;
      const left = daysUntil(b.expiryDate);
      const isExpired = (left !== null && left <= 0) || b.status === "tarik_rak" || b.status === "kadaluarsa";
      if (isExpired) {
        expiredByProd.set(b.productId, (expiredByProd.get(b.productId) ?? 0) + b.qty);
        expiredUnits += b.qty;
      } else {
        activeBatches += 1;
      }
    }
    const value = activeProducts.reduce((s, p) => {
      const sellable = Math.max(0, p.totalStock - (expiredByProd.get(p.id) ?? 0));
      return s + sellable * p.hpp;
    }, 0);
    return {
      sellableStockValue: value,
      expiredUnitsTotal: expiredUnits,
      activeBatchesCount: activeBatches,
    };
  }, [activeProducts, activeProductIds, data.batches]);

  const expiryRows = data.batches
    .map((b) => {
      const prod = activeProducts.find((p) => p.id === b.productId);
      const left = daysUntil(b.expiryDate);
      if (!prod || b.qty <= 0 || left === null || left > 30) return null;
      return { batch: b, product: prod, daysLeft: left };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const criticalRows = activeProducts
    .map((p) => ({
      product: p,
      cover: calculateStockCover(p.totalStock, p.soldLast7d, 7, 7, p.packSize),
    }))
    .filter(
      (r) =>
        r.cover.status === "kritis" ||
        r.cover.status === "waspada" ||
        r.product.totalStock <= r.product.minStock ||
        r.product.totalStock <= 3
    )
    .sort((a, b) => (a.cover.coverDays ?? 99) - (b.cover.coverDays ?? 99));

  const criticalCount = criticalRows.filter(
    (r) =>
      r.cover.status === "kritis" ||
      r.product.totalStock <= 3 ||
      r.product.totalStock <= r.product.minStock
  ).length;
  const pendingList = data.pendingActions.filter((a) => a.status === "menunggu");
  const visibleExpiry = expiryRows.slice(0, MAX_TABLE_ROWS);
  const visibleCritical = criticalRows.slice(0, MAX_TABLE_ROWS);
  const visiblePending = pendingList.slice(0, MAX_APPROVAL_CARDS);
  const visibleMovements = data.movements.slice(0, MAX_ACTIVITY_ROWS);

  const handleDecision = async (actionId: string, decision: "disetujui" | "ditolak") => {
    setDecidingId(actionId);
    try {
      const res = await fetch("/api/approvals/decide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actionId,
          decision,
          actor: data.settings?.ownerName || user.name || "Pemilik",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memproses keputusan");
      showToast(json.message, decision === "disetujui" ? "success" : "info");
      await refresh();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Terjadi kesalahan", "error");
    } finally {
      setDecidingId(null);
    }
  };

  const handleMonitoringTabKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    currentTab: "expiry" | "stock"
  ) => {
    let nextTab: "expiry" | "stock" | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      nextTab = currentTab === "expiry" ? "stock" : "expiry";
    } else if (event.key === "Home") {
      nextTab = "expiry";
    } else if (event.key === "End") {
      nextTab = "stock";
    }

    if (nextTab) {
      event.preventDefault();
      setActiveTab(nextTab);
      document.getElementById(`dashboard-tab-${nextTab}`)?.focus();
    }
  };

  return (
    <div className="flex flex-col gap-6 pb-8">
      {/* Header & Period Switcher */}
      <PageHeader
        title="Ringkasan Operasional Toko"
        actions={
          <div
            className="inline-flex items-center gap-1 p-1 bg-light-surface-container-low border-2 border-light-primary rounded-md pixel-shadow-sm"
            role="group"
            aria-label="Filter periode omzet"
          >
            {(
              [
                { id: "today", label: "Hari Ini" },
                { id: "7d", label: "7 Hari" },
                { id: "30d", label: "30 Hari" },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`min-h-8 px-3 py-1 rounded-sm font-mono text-[11px] font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container ${
                  period === p.id
                    ? "bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary shadow-[2px_2px_0_#00142F]"
                    : "bg-transparent text-light-primary border-2 border-transparent hover:bg-white/70"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        }
      />

      {loading ? (
        <div className="flex flex-col gap-6 animate-pulse" aria-busy="true">
          {/* Row 1: 4-Card KPI Skeleton */}
          <section className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4 items-stretch">
            {[0, 1, 2, 3].map((i) => (
              <Card key={i} className="p-3 sm:p-5 flex flex-col justify-between gap-2 sm:gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="h-3.5 w-20 sm:w-28 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                  <div className="hidden sm:block h-5 w-16 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                </div>
                <div className="flex flex-col gap-1.5 sm:gap-2">
                  <div className="h-6 sm:h-8 w-24 sm:w-36 bg-slate-300 dark:bg-slate-600 rounded-sm" />
                  <div className="h-3 w-20 sm:w-28 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                </div>
              </Card>
            ))}
          </section>

          {/* Row 2: 2-Column Workspace Skeleton */}
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-6 items-stretch">
            <div className="min-w-0 flex flex-col gap-6">
              <div className="flex flex-col gap-2">
                <div className="flex gap-2">
                  <div className="h-10 w-44 bg-slate-200 dark:bg-slate-700 rounded-t-md" />
                  <div className="h-10 w-36 bg-slate-200 dark:bg-slate-800 rounded-t-md" />
                </div>
                <Card className="p-4 flex flex-col gap-3">
                  <div className="h-9 w-full bg-slate-200 dark:bg-slate-700 rounded-sm" />
                  {[0, 1, 2, 3, 4].map((r) => (
                    <div key={r} className="h-11 w-full bg-slate-100 dark:bg-slate-800 rounded-sm" />
                  ))}
                </Card>
              </div>

              <Card className="p-4 flex flex-col gap-3">
                <div className="h-9 w-full bg-amber-100/70 dark:bg-slate-700 rounded-sm" />
                {[0, 1, 2, 3, 4].map((r) => (
                  <div key={r} className="flex items-center justify-between gap-3 py-1">
                    <div className="flex items-center gap-3 flex-1">
                      <div className="w-8 h-8 bg-slate-200 dark:bg-slate-700 rounded-sm shrink-0" />
                      <div className="h-4 w-44 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                    </div>
                    <div className="h-6 w-12 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                  </div>
                ))}
              </Card>
            </div>

            <div className="flex flex-col gap-5 lg:mt-[45px]">
              {user.role === "owner" && (
                <div className="h-44 bg-[#00142F]/80 border-2 border-[#00142F]/30 rounded-md" />
              )}
              <Card className="p-4 flex flex-col gap-3">
                <div className="h-9 w-full bg-amber-100/70 dark:bg-slate-700 rounded-sm" />
                {[0, 1, 2].map((c) => (
                  <div
                    key={c}
                    className="p-3 border border-slate-200 dark:border-slate-700 rounded-md flex flex-col gap-2.5"
                  >
                    <div className="h-4 w-3/4 bg-slate-300 dark:bg-slate-600 rounded-sm" />
                    <div className="flex justify-between gap-2">
                      <div className="h-6 w-24 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                      <div className="h-6 w-24 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                    </div>
                    <div className="flex gap-2">
                      <div className="h-9 flex-1 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                      <div className="h-9 flex-[2] bg-amber-200/70 dark:bg-slate-600 rounded-sm" />
                    </div>
                  </div>
                ))}
              </Card>
            </div>
          </div>
        </div>
      ) : error ? (
        <Card className="p-6 flex flex-col items-center text-center gap-3">
          <MaterialIcon name="error" className="material-symbols-outlined text-[32px] text-light-error" />
          <h2 className="font-headline text-title-md font-bold text-light-primary">
            Gagal memuat ringkasan toko
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant max-w-md">
            {error}
          </p>
          <button
            type="button"
            onClick={() => void refresh()}
            className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#00142F] hover:brightness-95 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
          >
            Coba lagi
          </button>
        </Card>
      ) : (
      <>
      {/* Row 1: Calm 4-Card KPI Strip (2x2 compact on mobile) */}
      <section
        aria-label="Metrik Utama Toko"
        className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4 items-stretch"
      >
        <Card className="p-3 sm:p-5 flex flex-col justify-between gap-1.5 sm:gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-label text-[11px] sm:text-[12px] font-bold text-light-on-surface-variant truncate">
              Omzet {period === "today" ? "Hari Ini" : period === "7d" ? "7 Hari" : "30 Hari"}
            </h2>
            <span className="hidden sm:inline-flex shrink-0">
              <StatusBadge variant={growthBadge.variant}>{growthBadge.label}</StatusBadge>
            </span>
          </div>
          <div>
            <p className="font-headline text-[18px] sm:text-[26px] leading-tight font-bold text-light-primary tabular-nums truncate">
              <AnimatedNumber value={omzetDisplay} format={(n) => formatRupiah(Math.round(n))} />
            </p>
            <p className="font-body text-[11px] sm:text-[12px] text-light-on-surface-variant mt-0.5 sm:mt-1 tabular-nums truncate">
              <AnimatedNumber value={trxCountDisplay} /> trx
              <span className="hidden sm:inline">
                {user.role === "owner" ? ` · Laba kotor: ${formatRupiah(profitDisplay)}` : ""}
              </span>
            </p>
          </div>
        </Card>

        <Card className="p-3 sm:p-5 flex flex-col justify-between gap-1.5 sm:gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-label text-[11px] sm:text-[12px] font-bold text-light-on-surface-variant truncate">
              Nilai Stok
            </h2>
            <span className="hidden sm:inline-flex shrink-0">
              <StatusBadge variant="neutral">{activeProducts.length} JENIS</StatusBadge>
            </span>
          </div>
          <div>
            <p className="font-headline text-[18px] sm:text-[26px] leading-tight font-bold text-light-primary tabular-nums truncate">
              <AnimatedNumber value={sellableStockValue} format={(n) => formatRupiah(Math.round(n))} />
            </p>
            <p className="font-body text-[11px] sm:text-[12px] text-light-on-surface-variant mt-0.5 sm:mt-1 tabular-nums truncate">
              <AnimatedNumber value={activeBatchesCount} /> batch layak
              <span className="hidden sm:inline">
                {expiredUnitsTotal > 0 ? ` · ${expiredUnitsTotal} unit EXP dikecualikan` : ""}
              </span>
            </p>
          </div>
        </Card>

        <button
          type="button"
          onClick={() => setActiveTab("stock")}
          aria-controls="dashboard-monitoring"
          className="text-left rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container transition-transform hover:-translate-y-0.5 active:scale-[0.98]"
        >
          <Card className="h-full p-3 sm:p-5 flex flex-col justify-between gap-1.5 sm:gap-3 hover:bg-light-surface-container-low/60">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-label text-[11px] sm:text-[12px] font-bold text-light-on-surface-variant truncate">
                Stok Menipis
              </h2>
              <span className="hidden sm:inline-flex shrink-0">
                <StatusBadge variant="danger">BELANJA</StatusBadge>
              </span>
            </div>
            <div>
              <p className="font-headline text-[18px] sm:text-[26px] leading-tight font-bold text-light-error tabular-nums">
                <AnimatedNumber value={criticalCount} /> Barang
              </p>
              <p className="font-body text-[11px] sm:text-[12px] text-light-on-surface-variant mt-0.5 sm:mt-1 truncate">
                &lt; 3 hari<span className="hidden sm:inline"> · Cek daftar</span>
              </p>
            </div>
          </Card>
        </button>

        <Link
          href="/promo"
          className="block rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container transition-transform hover:-translate-y-0.5 active:scale-[0.98]"
        >
          <Card className="h-full p-3 sm:p-5 flex flex-col justify-between gap-1.5 sm:gap-3 hover:bg-light-surface-container-low/60">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-label text-[11px] sm:text-[12px] font-bold text-light-on-surface-variant truncate">
                Hampir EXP
              </h2>
              <span className="hidden sm:inline-flex shrink-0">
                <StatusBadge variant="warning">PROMO</StatusBadge>
              </span>
            </div>
            <div>
              <p className="font-headline text-[18px] sm:text-[26px] leading-tight font-bold text-warning tabular-nums">
                <AnimatedNumber value={expiryRows.length} /> Batch
              </p>
              <p className="font-body text-[11px] sm:text-[12px] text-light-on-surface-variant mt-0.5 sm:mt-1 truncate">
                &lt; 30 hari<span className="hidden sm:inline"> · Atur diskon</span>
              </p>
            </div>
          </Card>
        </Link>
      </section>

      {/* Mobile Quick Actions (1-tap access without cluttering header) */}
      <section aria-label="Aksi cepat" className="grid grid-cols-3 gap-2 lg:hidden">
        <Link
          href="/kasir"
          className="flex min-h-11 items-center justify-center gap-1.5 rounded-md border-2 border-[#00142F] bg-[#FDCC22] px-2 py-2 font-headline text-[12px] font-extrabold text-[#00142F] shadow-[2px_2px_0_#00142F] active:scale-[0.96] transition-transform motion-reduce:transition-none"
        >
          <MaterialIcon name="point_of_sale" className="material-symbols-outlined text-[18px]" />
          <span>Kasir</span>
        </Link>
        <Link
          href="/barang-masuk"
          className="flex min-h-11 items-center justify-center gap-1.5 rounded-md border-2 border-[#00142F] dark:border-slate-500 bg-white dark:bg-[#0F2342] px-2 py-2 font-headline text-[12px] font-bold text-[#00142F] dark:text-[#F8FAFC] shadow-[2px_2px_0_#00142F] active:scale-[0.96] transition-transform motion-reduce:transition-none"
        >
          <MaterialIcon name="qr_code_scanner" className="material-symbols-outlined text-[18px]" />
          <span>Masuk</span>
        </Link>
        {user.role === "owner" ? (
          <Link
            href="/asisten"
            className="relative flex min-h-11 items-center justify-center gap-1.5 rounded-md border-2 border-[#00142F] bg-[#00142F] px-2 py-2 font-headline text-[12px] font-bold text-[#FDCC22] shadow-[2px_2px_0_#00142F] active:scale-[0.96] transition-transform motion-reduce:transition-none"
          >
            <MaterialIcon name="forum" className="material-symbols-outlined text-[18px]" />
            <span>Asisten</span>
            {pendingList.length > 0 && (
              <span className="ml-0.5 min-w-4 h-4 px-1 inline-flex items-center justify-center rounded-sm bg-[#FDCC22] text-[#00142F] font-mono text-[10px] font-extrabold tabular-nums">
                {pendingList.length}
              </span>
            )}
          </Link>
        ) : (
          <Link
            href="/promo"
            className="flex min-h-11 items-center justify-center gap-1.5 rounded-md border-2 border-[#00142F] bg-[#00142F] px-2 py-2 font-headline text-[12px] font-bold text-[#FDCC22] shadow-[2px_2px_0_#00142F] active:scale-[0.96] transition-transform motion-reduce:transition-none"
          >
            <MaterialIcon name="sell" className="material-symbols-outlined text-[18px]" />
            <span>Promo</span>
          </Link>
        )}
      </section>

      {/* Row 2: Focused 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-6 items-stretch">
        {/* Left: Compact Priority Table (Top 5) + Aktivitas Terbaru */}
        <div className="min-w-0 flex flex-col gap-6 h-full">
          <section id="dashboard-monitoring" className="min-w-0 flex flex-col">
          <div className="dashboard-folder-tabs-scroll">
            <div
              className="dashboard-folder-tablist"
              role="tablist"
              aria-label="Pemantauan stok dan kedaluwarsa"
            >
              <button
                type="button"
                id="dashboard-tab-expiry"
                role="tab"
                aria-controls="dashboard-monitoring-panel"
                aria-selected={activeTab === "expiry"}
                tabIndex={activeTab === "expiry" ? 0 : -1}
                onClick={() => setActiveTab("expiry")}
                onKeyDown={(event) => handleMonitoringTabKeyDown(event, "expiry")}
                className="dashboard-folder-tab"
              >
                <span>Hampir Kedaluwarsa</span>
                <span className="dashboard-folder-tab__badge">{expiryRows.length}</span>
              </button>
              <button
                type="button"
                id="dashboard-tab-stock"
                role="tab"
                aria-controls="dashboard-monitoring-panel"
                aria-selected={activeTab === "stock"}
                tabIndex={activeTab === "stock" ? 0 : -1}
                onClick={() => setActiveTab("stock")}
                onKeyDown={(event) => handleMonitoringTabKeyDown(event, "stock")}
                className="dashboard-folder-tab"
              >
                <span>Stok Menipis</span>
                <span className="dashboard-folder-tab__badge">{criticalRows.length}</span>
              </button>
            </div>
          </div>

          <div
            id="dashboard-monitoring-panel"
            role="tabpanel"
            aria-labelledby={`dashboard-tab-${activeTab}`}
            tabIndex={0}
            className="dashboard-folder-panel"
          >
            {activeTab === "expiry" ? (
              <>
                <div className="sm:hidden divide-y divide-light-outline-variant">
                  {visibleExpiry.length === 0 ? (
                    <div className="px-4 py-6 text-center flex flex-col items-center gap-2">
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        Tidak ada batch mendekati kedaluwarsa.
                      </p>
                      <Link
                        href="/barang-stok"
                        className="inline-flex items-center px-3 py-1.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F]"
                      >
                        Cek Barang &amp; Stok →
                      </Link>
                    </div>
                  ) : (
                    visibleExpiry.map(({ batch, product, daysLeft }) => (
                      <div key={batch.id} className="px-3.5 py-3 flex items-center justify-between gap-2.5">
                        <div className="min-w-0">
                          <p className="font-headline text-[13px] font-bold text-light-on-surface truncate">
                            {product.name}
                          </p>
                          <div className="mt-1 flex items-center gap-2">
                            <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                              {batch.qty} {product.unit}
                            </span>
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 border border-light-primary rounded-sm font-mono text-[10px] font-bold tabular-nums ${
                                daysLeft <= 0
                                  ? "expiry-overdue-badge bg-[#DC2626] text-white"
                                  : daysLeft <= 7
                                  ? "bg-[#FF6B6B] text-[#00142F]"
                                  : "bg-[#FDBA74] text-[#00142F]"
                              }`}
                            >
                              {daysLeft <= 0 ? "LEWAT EXP" : `${daysLeft} hr`}
                            </span>
                          </div>
                        </div>
                        <Link
                          href="/promo"
                          className="shrink-0 inline-flex min-h-9 items-center px-3 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-label text-[11px] font-bold shadow-[2px_2px_0_#00142F] active:scale-[0.96] transition-transform"
                        >
                          {daysLeft <= 0 ? "Tarik" : "Tinjau"}
                        </Link>
                      </div>
                    ))
                  )}
                </div>
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="dashboard-folder-panel-heading">
                      <tr>
                        <th className="px-4 py-3 font-label text-label-sm font-bold">Barang</th>
                        <th className="px-4 py-3 font-label text-label-sm font-bold text-right">Stok</th>
                        <th className="px-4 py-3 font-label text-label-sm font-bold text-right">Sisa EXP</th>
                        <th className="px-4 py-3 font-label text-label-sm font-bold text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant">
                      {visibleExpiry.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-4 py-8 text-center">
                            <div className="flex flex-col items-center gap-2">
                              <p className="font-body text-body-sm text-light-on-surface-variant">
                                Tidak ada batch mendekati kedaluwarsa.
                              </p>
                              <Link
                                href="/barang-stok"
                                className="inline-flex items-center px-3 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F]"
                              >
                                Cek Barang &amp; Stok →
                              </Link>
                            </div>
                          </td>
                        </tr>
                      ) : (
                        visibleExpiry.map(({ batch, product, daysLeft }) => (
                            <tr key={batch.id} className="hover:bg-slate-50 dark:hover:bg-[#1E293B]">
                              <td className="px-4 py-3.5 font-body text-body-sm font-medium text-light-on-surface">
                                <div>{product.name}</div>
                              </td>
                              <td className="px-4 py-3.5 font-mono text-[12px] text-right tabular-nums whitespace-nowrap">
                                {batch.qty} {product.unit}
                              </td>
                              <td className="px-4 py-3.5 text-right whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center px-2.5 py-1 border-2 border-light-primary rounded-sm font-mono text-[11px] font-bold tabular-nums shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] ${
                                    daysLeft <= 0
                                      ? "expiry-overdue-badge bg-[#DC2626] text-white"
                                      : daysLeft <= 7
                                      ? "bg-[#FF6B6B] text-[#00142F]"
                                      : "bg-[#FDBA74] text-[#00142F]"
                                  }`}
                                >
                                  {daysLeft <= 0 ? "LEWAT EXP" : `${daysLeft} hari`}
                                </span>
                              </td>
                              <td className="px-4 py-3.5 text-right">
                                <Link
                                  href="/promo"
                                  className="inline-flex items-center px-2.5 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-label text-[11px] font-bold shadow-[2px_2px_0_#00142F] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all"
                                >
                                  {daysLeft <= 0 ? "Tarik" : "Tinjau"}
                                </Link>
                              </td>
                            </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="px-4 py-3 border-t border-light-outline-variant flex items-center justify-between gap-2 text-[12px]">
                  <span className="font-body text-light-on-surface-variant">
                    {visibleExpiry.length === expiryRows.length
                      ? `Menampilkan ${expiryRows.length} batch prioritas`
                      : `Menampilkan ${visibleExpiry.length} dari ${expiryRows.length} batch prioritas`}
                  </span>
                  <Link
                    href="/promo"
                    className="inline-flex items-center gap-1.5 px-3 py-1 bg-white dark:bg-[#0F1D36] text-[#00142F] dark:text-[#FDCC22] border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] hover:bg-[#FEF9C3] dark:hover:bg-slate-800 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
                  >
                    Lihat semua promo →
                  </Link>
                </div>
              </>
            ) : (
              <>
                <div className="sm:hidden divide-y divide-light-outline-variant">
                  {visibleCritical.length === 0 ? (
                    <div className="px-4 py-6 text-center flex flex-col items-center gap-2">
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        Seluruh stok dalam kondisi aman.
                      </p>
                      <Link
                        href="/kasir"
                        className="inline-flex items-center px-3 py-1.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F]"
                      >
                        Buka Kasir →
                      </Link>
                    </div>
                  ) : (
                    visibleCritical.map(({ product, cover }) => (
                      <div key={product.id} className="px-3.5 py-3 flex items-center justify-between gap-2.5">
                        <div className="min-w-0">
                          <p className="font-headline text-[13px] font-bold text-light-on-surface truncate">
                            {product.name}
                          </p>
                          <div className="mt-1 flex items-center gap-2">
                            <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                              Sisa {product.totalStock} {product.unit}
                            </span>
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 border border-light-primary rounded-sm font-mono text-[10px] font-bold tabular-nums ${
                                cover.status === "kritis"
                                  ? "bg-[#FF6B6B] text-[#00142F]"
                                  : "bg-[#FDBA74] text-[#00142F]"
                              }`}
                            >
                              {cover.coverDays ?? "?"} hr
                            </span>
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-[12px] font-extrabold text-light-primary tabular-nums">
                          +{cover.restockNeed} {product.unit}
                        </span>
                      </div>
                    ))
                  )}
                </div>
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="dashboard-folder-panel-heading">
                      <tr>
                        <th className="px-4 py-3 font-label text-label-sm font-bold">Produk</th>
                        <th className="px-4 py-3 font-label text-label-sm font-bold text-right">Stok</th>
                        <th className="px-4 py-3 font-label text-label-sm font-bold text-right">Cakupan</th>
                        <th className="px-4 py-3 font-label text-label-sm font-bold text-right">Saran Belanja</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant">
                      {visibleCritical.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-4 py-8 text-center">
                            <div className="flex flex-col items-center gap-2">
                              <p className="font-body text-body-sm text-light-on-surface-variant">
                                Seluruh stok dalam kondisi aman.
                              </p>
                              <Link
                                href="/kasir"
                                className="inline-flex items-center px-3 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F]"
                              >
                                Buka Kasir →
                              </Link>
                            </div>
                          </td>
                        </tr>
                      ) : (
                        visibleCritical.map(({ product, cover }) => (
                          <tr key={product.id} className="hover:bg-slate-50 dark:hover:bg-[#1E293B]">
                            <td className="px-4 py-3.5 font-body text-body-sm font-medium text-light-on-surface">
                              <div>{product.name}</div>
                              <div className="font-mono text-[11px] text-light-on-surface-variant mt-0.5">
                                {cover.dailyAverage} {product.unit}/hari
                              </div>
                            </td>
                            <td className="px-4 py-3.5 font-mono text-[12px] text-right tabular-nums whitespace-nowrap">
                              {product.totalStock} {product.unit}
                            </td>
                            <td className="px-4 py-3.5 text-right whitespace-nowrap">
                              <span
                                className={`inline-flex items-center px-2.5 py-1 border-2 border-light-primary rounded-sm font-mono text-[11px] font-bold tabular-nums shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] ${
                                  cover.status === "kritis"
                                    ? "bg-[#FF6B6B] text-[#00142F]"
                                    : "bg-[#FDBA74] text-[#00142F]"
                                }`}
                              >
                                {cover.coverDays ?? "?"} hari
                              </span>
                            </td>
                            <td className="px-4 py-3.5 font-mono text-[12px] text-right tabular-nums font-bold text-light-primary whitespace-nowrap">
                              +{cover.restockNeed} {product.unit}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="px-4 py-3 border-t border-light-outline-variant flex items-center justify-between gap-2 text-[12px]">
                  <span className="font-body text-light-on-surface-variant">
                    Menampilkan {visibleCritical.length} dari {criticalRows.length} produk
                  </span>
                  {user.role === "owner" && (
                    <Link
                      href="/analisis-ai"
                      className="inline-flex items-center gap-1.5 px-3 py-1 bg-white dark:bg-[#0F1D36] text-[#00142F] dark:text-[#FDCC22] border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] hover:bg-[#FEF9C3] dark:hover:bg-slate-800 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
                    >
                      Lihat Analisis AI →
                    </Link>
                  )}
                </div>
              </>
            )}
          </div>
        </section>

        {/* Recent Activity Strip (inside left column to eliminate blank space) */}
        <section className="flex-1 flex flex-col bg-light-surface-container-lowest border-2 border-[#00142F] dark:border-slate-500 rounded-md pixel-shadow overflow-hidden">
          <div className="px-4 py-2.5 bg-[#FDCC22] text-[#00142F] border-b-2 border-[#00142F] flex items-center justify-between gap-2">
            <h2 className="font-headline text-[15px] font-extrabold text-[#00142F]">
              Aktivitas Terbaru
            </h2>
            {user.role === "owner" && (
              <Link
                href="/laporan"
                className="px-2.5 py-1 bg-white text-[#00142F] border-2 border-[#00142F] rounded-sm font-label text-[11px] font-bold shadow-[2px_2px_0_#00142F] hover:bg-slate-50 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
              >
                Semua Riwayat →
              </Link>
            )}
          </div>
          {visibleMovements.length === 0 ? (
            <div className="p-6 flex flex-col items-center text-center gap-2">
              <p className="font-body text-[12px] text-light-on-surface-variant">
                Belum ada pergerakan stok tercatat.
              </p>
              <Link
                href="/barang-masuk"
                className="inline-flex items-center px-3 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F]"
              >
                Catat Barang Masuk →
              </Link>
            </div>
          ) : (
            <div className="flex-1 flex flex-col divide-y-2 divide-[#00142F]/15 dark:divide-slate-700">
              {visibleMovements.map((m) => (
                <div
                  key={m.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-light-surface-container-low/50"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-8 h-8 shrink-0 rounded-sm border-2 border-[#00142F] shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] flex items-center justify-center text-[#00142F] ${
                        m.type === "intake"
                          ? "bg-[#4ADE80]"
                          : m.type === "sale"
                          ? "bg-[#FDCC22]"
                          : "bg-[#FF6B6B]"
                      }`}
                    >
                      <MaterialIcon name={m.type === "sale"
                          ? "shopping_cart"
                          : m.type === "intake"
                          ? "download"
                          : "warning"} className="material-symbols-outlined text-[16px]" />
                    </span>
                    <div className="min-w-0 flex items-center gap-2">
                      <p className="font-headline text-[13px] font-extrabold text-[#00142F] dark:text-[#F8FAFC] truncate">
                        {m.productName}
                      </p>
                      <span
                        className={`shrink-0 px-2 py-0.5 border-2 border-[#00142F] rounded-sm font-mono text-[10px] font-bold text-[#00142F] shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] ${
                          m.type === "intake"
                            ? "bg-[#4ADE80]"
                            : m.type === "sale"
                            ? "bg-[#CBD5E1]"
                            : "bg-[#FF6B6B]"
                        }`}
                      >
                        {m.type === "sale" ? "Terjual" : m.type === "intake" ? "Masuk" : "Keluar"}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold tabular-nums text-[#00142F] shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] ${
                      m.qty > 0 ? "bg-[#4ADE80]" : "bg-[#FF6B6B]"
                    }`}
                  >
                    {m.qty > 0 ? `+${m.qty}` : m.qty}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
        </div>

        {/* Right: Warvis Chat Card + Focused Approval Queue */}
        <div className="flex flex-col gap-5 lg:mt-[45px] lg:h-[calc(100%-45px)]">
          {user.role === "owner" && (
            <Link
              href="/asisten"
              title="Klik untuk membuka Asisten Warvis"
              className="hidden lg:flex group relative overflow-hidden bg-[#00142F] text-white border-2 border-light-primary rounded-md p-4 pixel-shadow pixel-grid-navy flex-col items-center text-center gap-2 hover:border-light-secondary-container transition-colors shadow-[4px_4px_0_#00142F,0_0_24px_rgba(253,204,34,0.28)]"
            >
              {/* Soft pulsing yellow aura + rising pixel particles */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 bottom-2 -translate-x-1/2 w-40 h-40 rounded-full bg-[#FDCC22]/35 blur-2xl animate-pulse"
              />
              {[
                { left: "14%", bottom: "10%", delay: "0s", dur: "3.2s", drift: "-10px", size: "w-1.5 h-1.5", color: "bg-[#FDCC22]" },
                { left: "26%", bottom: "4%", delay: "0.9s", dur: "3.6s", drift: "-14px", size: "w-2 h-2", color: "bg-[#FEF08A]" },
                { left: "38%", bottom: "8%", delay: "1.6s", dur: "2.9s", drift: "-6px", size: "w-1.5 h-1.5", color: "bg-[#FDCC22]" },
                { left: "50%", bottom: "2%", delay: "0.4s", dur: "3.3s", drift: "4px", size: "w-2 h-2", color: "bg-[#FDCC22]" },
                { left: "62%", bottom: "6%", delay: "1.2s", dur: "3.8s", drift: "10px", size: "w-1.5 h-1.5", color: "bg-[#FEF08A]" },
                { left: "74%", bottom: "12%", delay: "2.1s", dur: "3.1s", drift: "14px", size: "w-2 h-2", color: "bg-[#FDCC22]" },
                { left: "84%", bottom: "5%", delay: "0.7s", dur: "3.5s", drift: "8px", size: "w-1.5 h-1.5", color: "bg-[#38BDF8]" },
                { left: "20%", bottom: "18%", delay: "2.4s", dur: "3.0s", drift: "-8px", size: "w-1.5 h-1.5", color: "bg-[#38BDF8]" },
              ].map((p, idx) => (
                <span
                  key={idx}
                  aria-hidden="true"
                  className={`pointer-events-none absolute ${p.size} ${p.color} rounded-none animate-pixel-rise shadow-[0_0_6px_rgba(253,204,34,0.8)]`}
                  style={
                    {
                      left: p.left,
                      bottom: p.bottom,
                      animationDelay: p.delay,
                      animationDuration: p.dur,
                      "--drift-x": p.drift,
                    } as React.CSSProperties
                  }
                />
              ))}

              <div className="relative z-10 mt-1 w-fit min-w-[28px] max-w-[260px] min-h-[34px] flex items-center justify-center bg-white text-[#00142F] border-2 border-light-secondary-container rounded-none px-3 py-1.5 shadow-[3px_3px_0_#FDCC22] dark:bg-[#0F2342] dark:text-white transition-all duration-100">
                <p className="font-mono text-[11px] font-bold leading-snug whitespace-pre-wrap">
                  {displayedMascotText}
                  <span
                    aria-hidden="true"
                    className="inline-block w-[6px] h-[11px] ml-0.5 align-middle bg-[#00142F] dark:bg-[#FDCC22] animate-pulse"
                  />
                </p>
                <span
                  aria-hidden="true"
                  className="absolute left-1/2 -translate-x-1/2 -bottom-[6px] w-2.5 h-2.5 bg-white dark:bg-[#0F2342] border-r-2 border-b-2 border-light-secondary-container rotate-45"
                />
              </div>

              <img
                src="/images/mascots/chat.png"
                alt="Maskot Warvis"
                className="relative z-10 w-24 h-24 object-contain animate-mascot-bob drop-shadow-[0_4px_0_rgba(253,204,34,0.85)] group-hover:scale-105 transition-transform"
                style={{ imageRendering: "pixelated" }}
              />
            </Link>
          )}

          {/* Focused Approval Queue (Top 3) */}
          <section className="flex-1 flex flex-col bg-light-surface-container-lowest border-2 border-light-primary rounded-md pixel-shadow overflow-hidden">
            <div className="px-4 py-3 border-b-2 border-light-primary bg-light-secondary-container flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MaterialIcon name="verified_user" className="material-symbols-outlined text-light-on-secondary-container text-[18px]" />
                <h2 className="font-headline text-title-md font-bold text-light-on-secondary-container">
                  Kotak Persetujuan
                </h2>
              </div>
              <span className="px-2 py-0.5 bg-light-primary text-white font-mono text-[12px] font-bold rounded-sm tabular-nums">
                {pendingList.length}
              </span>
            </div>

            <div className="p-4 flex-1 flex flex-col gap-3">
              {visiblePending.length === 0 ? (
                <EmptyState
                  icon="task_alt"
                  title="Semua usulan selesai"
                  description="Tidak ada keputusan yang menunggu tindakan."
                />
              ) : (
                visiblePending.map((act) => {
                  const payload = parsePayload(act.payloadJson);
                  const items = Array.isArray(payload.items) ? payload.items : [];
                  const deferred = Array.isArray(payload.deferred) ? payload.deferred : [];
                  const totalAmount = Number(payload.totalAmount || 0);
                  const budgetLimit = Number(payload.budgetLimit ?? payload.requestedBudget ?? 0);

                  return (
                    <article
                      key={act.id}
                      className="p-3 bg-white dark:bg-[#0B1120] border-[1.5px] border-[#09111F]/25 dark:border-[#334155] rounded-md flex flex-col gap-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-headline text-[16px] font-bold text-[#09111F] dark:text-[#F8FAFC] leading-snug">
                          {act.title}
                        </h3>
                        <span className="shrink-0 px-1.5 py-0.5 bg-light-surface-container-low border border-light-primary rounded-sm font-mono text-[10px] font-bold text-light-primary">
                          {act.gate === "gerbang_1_belanja"
                            ? "G1"
                            : act.gate === "gerbang_2_intake"
                            ? "G2"
                            : "G3"}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedApprovals((prev) => ({
                              ...prev,
                              [act.id]: !prev[act.id],
                            }))
                          }
                          aria-expanded={Boolean(expandedApprovals[act.id])}
                          className="w-fit cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1 bg-white dark:bg-[#0F1D36] text-[#00142F] dark:text-[#FDCC22] border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-mono text-[10px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] hover:bg-[#FEF9C3] dark:hover:bg-slate-800 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
                        >
                          <span>Lihat detail</span>
                          <span
                            className={`transition-transform ${
                              expandedApprovals[act.id] ? "rotate-180" : ""
                            }`}
                          >
                            ▾
                          </span>
                        </button>

                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#FEF9C3] dark:bg-[#162744] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] font-mono text-[10px] font-extrabold text-[#00142F] dark:text-[#FDCC22] tabular-nums">
                          <MaterialIcon name="calendar_month" className="material-symbols-outlined text-[13px]" />
                          <span>
                            {act.gate === "gerbang_1_belanja" && payload.suggestedDate
                              ? formatDateId(payload.suggestedDate)
                              : formatDateId(act.createdAt)}
                          </span>
                        </span>
                      </div>

                      {expandedApprovals[act.id] && (
                        <div className="p-2.5 bg-light-surface-container-low border-2 border-[#00142F]/25 dark:border-slate-600 rounded-sm flex flex-col gap-2 font-body text-[12px] leading-relaxed text-light-on-surface-variant">
                          {(act.summary || (act.gate === "gerbang_1_belanja" && items.length > 0)) && (
                            <p>
                              {act.gate === "gerbang_1_belanja" &&
                              items.length > 0 &&
                              (!act.summary || /Budget diminta:|item lain\)/i.test(act.summary))
                                ? `Rekomendasi restock untuk ${items.length} barang berdasarkan kebutuhan ${payload.days ?? 7} hari.`
                                : normalizeApprovalText(act.summary || "")}
                            </p>
                          )}
                          {act.reason && <p>{normalizeApprovalText(act.reason)}</p>}

                          {act.gate === "gerbang_1_belanja" && items.length > 0 && (
                            <div className="flex flex-col gap-1">
                              {payload.supplierName && (
                                <p className="font-mono text-[10px]">
                                  Supplier: {payload.supplierName}
                                </p>
                              )}
                              <p className="font-mono font-bold uppercase text-[10px] text-light-primary">
                                Daftar Barang ({items.length})
                              </p>
                              {items.map((it, idx) => {
                                const itemName = it.productName || it.name || "Barang";
                                const qty = Number(it.qty ?? it.needQty ?? 0);
                                const estPrice = Number(it.estPrice ?? it.hpp ?? 0);
                                const subtotal = Number(it.subtotal ?? qty * estPrice);
                                const coverText = formatCoverEstimate(it.coverDays ?? it.daysCover);
                                return (
                                  <div
                                    key={`${act.id}-it-${idx}`}
                                    className="pb-1 border-b border-dashed border-light-outline-variant/60 last:border-b-0 last:pb-0"
                                  >
                                    <div className="flex items-start justify-between gap-2 font-bold text-light-on-surface">
                                      <span className="line-clamp-2 leading-snug min-w-0">
                                        {itemName}
                                      </span>
                                      <span className="font-mono text-[11px] shrink-0 whitespace-nowrap">
                                        {formatRupiah(subtotal)}
                                      </span>
                                    </div>
                                    <div className="flex justify-between text-[10px] font-mono">
                                      <span>
                                        {qty} {it.unit || "pcs"} × {formatRupiah(estPrice)}
                                      </span>
                                      {coverText && (
                                        <span className="whitespace-nowrap">{coverText}</span>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                              {budgetLimit > 0 && (
                                <div className="pt-1 border-t border-light-outline-variant flex flex-col gap-0.5 font-mono text-[10px]">
                                  <div className="flex justify-between">
                                    <span>Total belanja</span>
                                    <span className="font-bold">{formatRupiah(totalAmount)}</span>
                                  </div>
                                  <div className="flex justify-between">
                                    <span>Batas modal</span>
                                    <span>{formatRupiah(budgetLimit)}</span>
                                  </div>
                                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-bold">
                                    <span>Sisa modal</span>
                                    <span>{formatRupiah(Math.max(0, budgetLimit - totalAmount))}</span>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {deferred.length > 0 && (
                            <div className="pt-1 border-t border-light-outline-variant flex flex-col gap-1">
                              <p className="font-mono font-bold uppercase text-[10px] text-amber-700 dark:text-amber-400">
                                Ditunda ({deferred.length})
                              </p>
                              {deferred.map((d, dIdx) => (
                                <div key={`${act.id}-def-${dIdx}`} className="text-[10px] leading-snug">
                                  <strong>{d.productName || d.name || "Barang"}:</strong> {d.reason}
                                </div>
                              ))}
                            </div>
                          )}

                          {act.gate === "gerbang_3_promo" && payload.promoPrice !== undefined && (
                            <div className="font-mono text-[10px] flex flex-col gap-0.5">
                              <span>Label: {payload.label || `Promo -${payload.discountPct ?? 0}%`}</span>
                              <span className="font-bold">
                                Harga Promo: {formatRupiah(Number(payload.promoPrice))}
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                      {user.role === "owner" ? (
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={decidingId === act.id}
                            onClick={() => handleDecision(act.id, "ditolak")}
                            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 px-3.5 py-2 bg-white text-light-error border-2 border-light-primary rounded-md font-label text-[12px] font-bold pixel-shadow-sm transition-colors hover:bg-light-error-container hover:text-light-on-error-container dark:bg-red-950/40 dark:text-red-400 dark:border-red-500/70 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-error focus-visible:ring-offset-2 focus-visible:ring-offset-light-surface-container-lowest"
                          >
                            Tolak
                          </button>
                          <Button
                            variant="primary"
                            disabled={decidingId === act.id}
                            onClick={() => handleDecision(act.id, "disetujui")}
                            className="flex-[2]"
                          >
                            {decidingId === act.id ? "..." : "Setujui"}
                          </Button>
                        </div>
                      ) : (
                        <p className="font-body text-[11px] text-slate-500">
                          Menunggu persetujuan pemilik.
                        </p>
                      )}
                    </article>
                  );
                })
              )}

              {user.role === "owner" && (
                <Link
                  href="/asisten"
                  className="mt-auto w-full text-center inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-white dark:bg-[#0F1D36] text-[#00142F] dark:text-[#FDCC22] border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] hover:bg-[#FEF9C3] dark:hover:bg-slate-800 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
                >
                  {pendingList.length > MAX_APPROVAL_CARDS
                    ? `Lihat semua (${pendingList.length}) di Asisten Warvis →`
                    : "Buka Asisten Warvis →"}
                </Link>
              )}
            </div>
          </section>
        </div>
      </div>
      </>
      )}
    </div>
  );
}
