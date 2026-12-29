"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { useWarvis } from "@/components/WarvisProvider";
import { formatRupiah, calculateStockCover, daysUntil, formatDateId } from "@/lib/utils";
import { useThemeMode } from "@/components/ThemeProvider";
import { Card, PageHeader, StatusBadge } from "@/components/ui";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";
import { PixelDateRangeBar, type DateRangePreset } from "@/components/ui/PixelDateRangeBar";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

const MONTH_SHORT_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

interface DailySalePoint {
  date: string;
  label: string;
  omzet: number;
  transaksi: number;
}

function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function buildDailySalesSeries(
  transactions: Array<{ createdAt: string; total: number; status: string }>
): DailySalePoint[] {
  const realMap = new Map<string, { omzet: number; transaksi: number }>();

  for (const t of transactions) {
    if (t.status && t.status !== "selesai") continue;
    const parsed = new Date(t.createdAt);
    const iso = Number.isNaN(parsed.getTime())
      ? t.createdAt.slice(0, 10)
      : toLocalIsoDate(parsed);
    const cur = realMap.get(iso) ?? { omzet: 0, transaksi: 0 };
    cur.omzet += t.total;
    cur.transaksi += 1;
    realMap.set(iso, cur);
  }

  const now = new Date();
  let end = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  for (const iso of realMap.keys()) {
    const dt = new Date(`${iso}T00:00:00Z`);
    if (!Number.isNaN(dt.getTime()) && dt.getTime() > end.getTime()) {
      end = dt;
    }
  }
  const out: DailySalePoint[] = [];

  for (let i = 364; i >= 0; i--) {
    const dt = new Date(end);
    dt.setUTCDate(dt.getUTCDate() - i);
    const iso = dt.toISOString().slice(0, 10);
    const day = dt.getUTCDate();
    const month = dt.getUTCMonth();
    const label = `${String(day).padStart(2, "0")} ${MONTH_SHORT_ID[month]}`;
    const real = realMap.get(iso);

    out.push({
      date: iso,
      label,
      omzet: real?.omzet ?? 0,
      transaksi: real?.transaksi ?? 0,
    });
  }
  return out;
}

function aggregateSalesByMonth(
  days: DailySalePoint[],
  fromIso: string,
  toIso: string
) {
  const byMonth = new Map<string, { label: string; omzet: number; transaksi: number }>();

  // Seed every calendar month continuously from fromIso to toIso so no month (e.g. Nov) is ever skipped
  const startY = Number(fromIso.slice(0, 4));
  const startM = Number(fromIso.slice(5, 7)) - 1;
  const endY = Number(toIso.slice(0, 4));
  const endM = Number(toIso.slice(5, 7)) - 1;

  if (
    Number.isFinite(startY) &&
    Number.isFinite(startM) &&
    Number.isFinite(endY) &&
    Number.isFinite(endM)
  ) {
    let y = startY;
    let m = startM;
    let guard = 0;
    while ((y < endY || (y === endY && m <= endM)) && guard < 48) {
      const key = `${y}-${String(m + 1).padStart(2, "0")}`;
      byMonth.set(key, {
        label: `${MONTH_SHORT_ID[m]} ${String(y).slice(2, 4)}`,
        omzet: 0,
        transaksi: 0,
      });
      m += 1;
      if (m > 11) {
        m = 0;
        y += 1;
      }
      guard += 1;
    }
  }

  for (const d of days) {
    const key = d.date.slice(0, 7);
    const current = byMonth.get(key);
    if (current) {
      current.omzet += d.omzet;
      current.transaksi += d.transaksi;
    }
  }

  return Array.from(byMonth.values());
}

function formatYAxisRupiah(value: unknown): string {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return "Rp0";
  if (num < 1_000) return `Rp${Math.round(num)}`;
  if (num < 1_000_000) return `${Math.round(num / 1_000)}rb`;
  const jt = num / 1_000_000;
  return Number.isInteger(jt) ? `${jt}jt` : `${Number(jt.toFixed(1))}jt`;
}

const PIE_COLORS = ["#00142F", "#FDCC22", "#15803D", "#B45309", "#44474E"];

export default function AnalisisAiPage() {
  const { data, loading, error, refresh } = useWarvis();
  const { isDark } = useThemeMode();
  const todayIso = useMemo(() => toLocalIsoDate(new Date()), []);
  const [range, setRange] = useState<DateRangePreset>("7d");
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 13);
    return toLocalIsoDate(d);
  });
  const [endDate, setEndDate] = useState(() => toLocalIsoDate(new Date()));
  const [chartMetric, setChartMetric] = useState<"omzet" | "transaksi">("omzet");
  const [productTab, setProductTab] = useState<"velocity" | "bestsellers">("velocity");

  const rangeHydratedRef = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = window.sessionStorage.getItem("warvis-analisis-ai-range");
        if (saved) {
          const parsed = JSON.parse(saved) as {
            range?: DateRangePreset;
            startDate?: string;
            endDate?: string;
          };
          if (parsed.range === "7d" || parsed.range === "30d" || parsed.range === "all" || parsed.range === "custom") {
            setRange(parsed.range);
          }
          if (parsed.startDate && /^\d{4}-\d{2}-\d{2}$/.test(parsed.startDate)) {
            setStartDate(parsed.startDate > todayIso ? todayIso : parsed.startDate);
          }
          if (parsed.endDate && /^\d{4}-\d{2}-\d{2}$/.test(parsed.endDate)) {
            setEndDate(parsed.endDate > todayIso ? todayIso : parsed.endDate);
          }
        }
      } catch {
        // ignore storage errors
      } finally {
        rangeHydratedRef.current = true;
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [todayIso]);

  useEffect(() => {
    if (!rangeHydratedRef.current) return;
    try {
      window.sessionStorage.setItem(
        "warvis-analisis-ai-range",
        JSON.stringify({ range, startDate, endDate })
      );
    } catch {
      // ignore storage errors
    }
  }, [range, startDate, endDate]);

  const activeProducts = useMemo(
    () => data.products.filter((p) => p.active !== false),
    [data.products]
  );

  const activeProductIds = useMemo(
    () => new Set(activeProducts.map((p) => p.id)),
    [activeProducts]
  );

  const handleSelectCustomRange = (rawStart: string, rawEnd: string) => {
    const clampedS = rawStart > todayIso ? todayIso : rawStart;
    const clampedE = rawEnd > todayIso ? todayIso : rawEnd;
    if (clampedS <= clampedE) {
      setStartDate(clampedS);
      setEndDate(clampedE);
    } else {
      setStartDate(clampedE);
      setEndDate(clampedS);
    }
  };

  const dailySales = useMemo(() => buildDailySalesSeries(data.transactions), [data.transactions]);

  const { chartData, chartGranularity, activeFromDate, activeToDate, periodDays } = useMemo(() => {
    if (range === "7d") {
      const slice = dailySales.slice(-7);
      return {
        chartData: slice,
        chartGranularity: "harian" as const,
        activeFromDate: slice[0]?.date ?? todayIso,
        activeToDate: slice[slice.length - 1]?.date ?? todayIso,
        periodDays: 7,
      };
    }
    if (range === "30d") {
      const slice = dailySales.slice(-30);
      return {
        chartData: slice,
        chartGranularity: "harian" as const,
        activeFromDate: slice[0]?.date ?? todayIso,
        activeToDate: slice[slice.length - 1]?.date ?? todayIso,
        periodDays: 30,
      };
    }
    if (range === "all") {
      const now = new Date();
      const startMonth = new Date(now.getFullYear(), now.getMonth() - 11, 1);
      const from = toLocalIsoDate(startMonth);
      const to = toLocalIsoDate(now);
      return {
        chartData: aggregateSalesByMonth(dailySales, from, to),
        chartGranularity: "bulanan" as const,
        activeFromDate: from,
        activeToDate: to,
        periodDays: 365,
      };
    }
    const safeStart = startDate > todayIso ? todayIso : startDate;
    const safeEnd = endDate > todayIso ? todayIso : endDate;
    const [from, to] = safeStart <= safeEnd ? [safeStart, safeEnd] : [safeEnd, safeStart];
    const filtered = dailySales.filter((d) => d.date >= from && d.date <= to);
    const active = filtered.length > 0 ? filtered : dailySales.slice(-7);
    const spanDays = Math.max(
      1,
      Math.round(
        (new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) /
          86400000
      ) + 1
    );
    if (spanDays > 60) {
      return {
        chartData: aggregateSalesByMonth(active, from, to),
        chartGranularity: "bulanan" as const,
        activeFromDate: from,
        activeToDate: to,
        periodDays: spanDays,
      };
    }
    return {
      chartData: active,
      chartGranularity: "harian" as const,
      activeFromDate: from,
      activeToDate: to,
      periodDays: spanDays,
    };
  }, [dailySales, range, startDate, endDate, todayIso]);

  const periodShortLabel =
    range === "7d"
      ? "7 Hr"
      : range === "30d"
      ? "30 Hr"
      : range === "all"
      ? "12 Bln"
      : `${periodDays} Hr`;

  const periodLongLabel =
    range === "7d"
      ? "7 Hari"
      : range === "30d"
      ? "30 Hari"
      : range === "all"
      ? "12 Bulan Terakhir"
      : `${formatDateId(activeFromDate)} – ${formatDateId(activeToDate)}`;

  const { expiredQtyByProduct, maxUsableDaysByProduct } = useMemo(() => {
    const expMap = new Map<string, number>();
    const maxDaysMap = new Map<string, number>();
    for (const b of data.batches) {
      if (b.qty <= 0 || !activeProductIds.has(b.productId)) continue;
      const d = daysUntil(b.expiryDate);
      if ((d !== null && d <= 0) || b.status === "kadaluarsa" || b.status === "tarik_rak") {
        expMap.set(b.productId, (expMap.get(b.productId) ?? 0) + b.qty);
      } else if (d !== null) {
        const prev = maxDaysMap.get(b.productId);
        if (prev === undefined || d > prev) maxDaysMap.set(b.productId, d);
      }
    }
    return { expiredQtyByProduct: expMap, maxUsableDaysByProduct: maxDaysMap };
  }, [data.batches, activeProductIds]);

  const { periodUnitsByProduct, periodRevenueByProduct, periodTxProfit, periodTxRevenue, periodTxUnits } = useMemo(() => {
    const matchingTxIds = new Set<string>();
    for (const t of data.transactions) {
      if (t.status && t.status !== "selesai") continue;
      const parsed = new Date(t.createdAt);
      const iso = Number.isNaN(parsed.getTime())
        ? t.createdAt.slice(0, 10)
        : toLocalIsoDate(parsed);
      if (iso >= activeFromDate && iso <= activeToDate) {
        matchingTxIds.add(t.id);
      }
    }

    const hppById = new Map(activeProducts.map((p) => [p.id, p.hpp]));
    const unitsMap = new Map<string, number>();
    const revMap = new Map<string, number>();
    let profitSum = 0;
    let revSum = 0;
    let unitsSum = 0;

    for (const item of data.transactionItems) {
      if (!matchingTxIds.has(item.transactionId)) continue;
      if (!activeProductIds.has(item.productId)) continue;
      unitsMap.set(item.productId, (unitsMap.get(item.productId) ?? 0) + item.qty);
      revMap.set(item.productId, (revMap.get(item.productId) ?? 0) + item.subtotal);
      unitsSum += item.qty;
      revSum += item.subtotal;
      const hpp = hppById.get(item.productId) ?? 0;
      profitSum += (item.unitPrice - hpp) * item.qty;
    }

    return {
      periodUnitsByProduct: unitsMap,
      periodRevenueByProduct: revMap,
      periodTxProfit: profitSum,
      periodTxRevenue: revSum,
      periodTxUnits: unitsSum,
    };
  }, [data.transactions, data.transactionItems, activeProducts, activeProductIds, activeFromDate, activeToDate]);

  const productMetrics = useMemo(() => {
    return activeProducts.map((p) => {
      const expiredQty = expiredQtyByProduct.get(p.id) ?? 0;
      const sellableStock = Math.max(0, p.totalStock - expiredQty);
      const baseCover = calculateStockCover(sellableStock, p.soldLast7d, 7, 7, p.packSize);
      const maxUsableDays = maxUsableDaysByProduct.get(p.id);
      const effectiveCoverDays =
        baseCover.coverDays !== null && maxUsableDays !== undefined
          ? Math.min(baseCover.coverDays, maxUsableDays)
          : baseCover.coverDays ?? (maxUsableDays !== undefined ? maxUsableDays : null);
      const isLowOrEmpty = sellableStock <= 0 || sellableStock <= p.minStock || sellableStock <= 3;
      const effectiveStatus =
        isLowOrEmpty || (effectiveCoverDays !== null && effectiveCoverDays < 3)
          ? ("kritis" as const)
          : effectiveCoverDays !== null && effectiveCoverDays < 7
          ? ("waspada" as const)
          : ("aman" as const);
      const effectiveRestockNeed =
        effectiveStatus === "kritis"
          ? Math.max(
              baseCover.restockNeed,
              Math.max(0, p.minStock - sellableStock),
              sellableStock <= 0 ? Math.max(1, p.minStock) : 0
            )
          : baseCover.restockNeed;
      const cover = {
        ...baseCover,
        coverDays: effectiveCoverDays,
        restockNeed: effectiveRestockNeed,
        status: effectiveStatus,
      };
      const marginRp = p.sellPrice - p.hpp;
      const marginPct = p.sellPrice > 0 ? Math.round((marginRp / p.sellPrice) * 1000) / 10 : 0;
      const weeklyRevenue = p.soldLast7d * p.sellPrice;
      const weeklyProfit = p.soldLast7d * marginRp;
      const hasTxData = periodTxUnits > 0;
      const periodSold = hasTxData ? periodUnitsByProduct.get(p.id) ?? 0 : 0;
      const periodRevenue = hasTxData ? periodRevenueByProduct.get(p.id) ?? 0 : 0;
      return {
        product: p,
        expiredQty,
        sellableStock,
        maxUsableDays,
        cover,
        marginRp,
        marginPct,
        weeklyRevenue,
        weeklyProfit,
        periodSold,
        periodRevenue,
      };
    });
  }, [activeProducts, expiredQtyByProduct, maxUsableDaysByProduct, periodTxUnits, periodUnitsByProduct, periodRevenueByProduct]);

  const critical = productMetrics.filter((m) => m.cover.status === "kritis");
  const slowMoving = [...productMetrics]
    .filter((m) => m.product.soldLast7d <= 5 && m.sellableStock >= 8)
    .sort((a, b) => a.product.soldLast7d - b.product.soldLast7d);

  const avgCatalogMarginPct =
    productMetrics.length > 0
      ? productMetrics.reduce((s, m) => s + m.marginPct, 0) / productMetrics.length
      : 0;
  const avgMarginPct = (
    periodTxRevenue > 0
      ? (periodTxProfit / periodTxRevenue) * 100
      : avgCatalogMarginPct
  ).toFixed(1);
  const estPeriodProfit = periodTxUnits > 0 ? periodTxProfit : 0;
  const chartGridColor = isDark ? "#1E293B" : "#E0E2EB";
  const chartAxisColor = isDark ? "#94A3B8" : "#00142F";
  const revenueColor = isDark ? "#FACC15" : "#00142F";
  const transactionColor = isDark ? "#38BDF8" : "#00142F";

  const nearExpiry = data.batches.filter((b) => {
    if (!activeProductIds.has(b.productId) || b.qty <= 0) return false;
    const d = daysUntil(b.expiryDate);
    return d !== null && d <= 30;
  });

  const { categoryData, categoryMode } = useMemo(() => {
    const productCategoryById = new Map<string, string>();
    const salesCategoryMap = new Map<string, number>();
    const stockValueCategoryMap = new Map<string, number>();

    for (const p of activeProducts) {
      productCategoryById.set(p.id, p.category);
      if (!salesCategoryMap.has(p.category)) {
        salesCategoryMap.set(p.category, 0);
      }
      stockValueCategoryMap.set(
        p.category,
        (stockValueCategoryMap.get(p.category) || 0) + Math.max(0, p.totalStock) * Math.max(0, p.hpp)
      );
    }

    const matchingTxIds = new Set<string>();
    for (const t of data.transactions) {
      if (t.status && t.status !== "selesai") continue;
      const parsed = new Date(t.createdAt);
      const iso = Number.isNaN(parsed.getTime())
        ? t.createdAt.slice(0, 10)
        : toLocalIsoDate(parsed);
      if (iso >= activeFromDate && iso <= activeToDate) {
        matchingTxIds.add(t.id);
      }
    }

    for (const item of data.transactionItems) {
      if (!matchingTxIds.has(item.transactionId)) continue;
      if (!activeProductIds.has(item.productId)) continue;
      const cat = productCategoryById.get(item.productId) ?? "Lainnya";
      salesCategoryMap.set(cat, (salesCategoryMap.get(cat) || 0) + item.subtotal);
    }

    const salesRows = Array.from(salesCategoryMap.entries()).map(([name, value]) => ({
      name,
      value,
    }));
    const hasSales = salesRows.some((c) => c.value > 0);
    const hasSoldLast7d = activeProducts.some((p) => p.soldLast7d > 0);

    if (hasSales && hasSoldLast7d) {
      return { categoryData: salesRows, categoryMode: "sales" as const };
    }

    const stockRows = Array.from(stockValueCategoryMap.entries())
      .map(([name, value]) => ({ name, value }))
      .filter((c) => c.value > 0);
    if (stockRows.length > 0) {
      return { categoryData: stockRows, categoryMode: "stock" as const };
    }

    return { categoryData: [], categoryMode: "empty" as const };
  }, [activeProducts, activeProductIds, data.transactions, data.transactionItems, activeFromDate, activeToDate]);

  const velocityTop = [...productMetrics]
    .sort((a, b) => (a.cover.coverDays ?? 999) - (b.cover.coverDays ?? 999))
    .slice(0, 5);

  const totalUnitsPeriod = productMetrics.reduce((s, m) => s + m.periodSold, 0);
  const topBestSellers = [...productMetrics]
    .filter((m) => m.periodSold > 0)
    .sort((a, b) => b.periodSold - a.periodSold)
    .slice(0, 5)
    .map((m) => ({
      ...m,
      sharePct: totalUnitsPeriod > 0 ? Math.round((m.periodSold / totalUnitsPeriod) * 100) : 0,
      actionTag:
        m.cover.status === "kritis"
          ? "Prioritas Restock"
          : m.marginPct >= 14
          ? "Dorong Bundling"
          : "Produk Andalan",
    }));

  const expiredOnlyCritical = critical.filter(
    (m) => m.expiredQty > 0 && m.sellableStock === 0
  );
  const restockCritical = critical.filter(
    (m) => !(m.expiredQty > 0 && m.sellableStock === 0)
  );

  const recommendationHeadline =
    restockCritical.length > 0 && expiredOnlyCritical.length > 0
      ? `Restock ${restockCritical.length} produk kritis & tarik ${expiredOnlyCritical.length} produk lewat EXP`
      : restockCritical.length > 0
      ? `Restock ${restockCritical.length} produk kritis (${restockCritical
          .slice(0, 3)
          .map((c) => c.product.name)
          .join(", ")})`
      : expiredOnlyCritical.length > 0
      ? `Tarik ${expiredOnlyCritical.length} produk lewat EXP (${expiredOnlyCritical
          .slice(0, 3)
          .map((c) => c.product.name)
          .join(", ")}) dari rak sebelum restock`
      : nearExpiry.length > 0
      ? `Perhatikan ${nearExpiry.length} batch mendekati/lewat kedaluwarsa`
      : "Seluruh stok produk utama dalam kondisi aman";

  const recommendationDetail =
    critical.length > 0
      ? `Berdasarkan stok layak jual (batch kedaluwarsa sudah dikecualikan) dan batas minimum/EXP, produk tersebut perlu segera ditinjau. Pada periode ${periodLongLabel}, ${
          topBestSellers[0]
            ? `produk terlaris adalah ${topBestSellers[0].product.name} (${topBestSellers[0].periodSold} ${topBestSellers[0].product.unit})`
            : "belum ada penjualan tercatat"
        } dengan margin kotor ${avgMarginPct}%.`
      : nearExpiry.length > 0
      ? `Stok belum di bawah batas minimum, tetapi ada ${nearExpiry.length} batch mendekati/lewat kedaluwarsa yang perlu promo atau ditarik dari rak.`
      : `Tidak ada produk dengan stok menipis atau mendekati kedaluwarsa. Pantau ${slowMoving.length} barang lambat bergerak untuk menjaga arus kas.`;

  if (loading) {
    return (
      <div className="flex flex-col gap-6 pb-8 animate-pulse" aria-busy="true">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="h-8 w-64 bg-slate-200 dark:bg-slate-700 rounded-sm" />
          <div className="h-10 w-64 bg-slate-200 dark:bg-slate-700 rounded-sm" />
        </div>
        <Card className="p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="h-4 w-44 bg-slate-200 dark:bg-slate-700 rounded-sm" />
            <div className="h-8 w-40 bg-slate-200 dark:bg-slate-700 rounded-sm" />
          </div>
          <div className="h-5 w-3/4 bg-slate-300 dark:bg-slate-600 rounded-sm" />
          <div className="h-7 w-36 bg-slate-200 dark:bg-slate-700 rounded-sm" />
        </Card>
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <Card key={i} className="p-5 flex flex-col gap-3">
              <div className="h-3.5 w-28 bg-slate-200 dark:bg-slate-700 rounded-sm" />
              <div className="h-8 w-32 bg-slate-300 dark:bg-slate-600 rounded-sm" />
            </Card>
          ))}
        </section>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-8 p-5 flex flex-col gap-4">
            <div className="h-6 w-52 bg-slate-300 dark:bg-slate-600 rounded-sm" />
            <div className="h-64 w-full bg-slate-200 dark:bg-slate-800 rounded-sm" />
          </Card>
          <Card className="lg:col-span-4 p-5 flex flex-col gap-4">
            <div className="h-6 w-40 bg-slate-300 dark:bg-slate-600 rounded-sm" />
            <div className="h-40 w-40 mx-auto rounded-full bg-slate-200 dark:bg-slate-800" />
            <div className="flex flex-col gap-2">
              <div className="h-3.5 w-full bg-slate-200 dark:bg-slate-700 rounded-sm" />
              <div className="h-3.5 w-4/5 bg-slate-200 dark:bg-slate-700 rounded-sm" />
            </div>
          </Card>
        </div>
        <Card className="p-4 flex flex-col gap-3">
          <div className="h-9 w-64 bg-slate-200 dark:bg-slate-700 rounded-sm" />
          {[0, 1, 2, 3, 4].map((r) => (
            <div key={r} className="h-10 w-full bg-slate-200 dark:bg-slate-700 rounded-sm" />
          ))}
        </Card>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col gap-6 pb-8">
        <PageHeader title="Analisis AI & Kondisi Toko" />
        <Card className="p-6 flex flex-col items-center text-center gap-3">
          <MaterialIcon name="error" className="material-symbols-outlined text-[32px] text-light-error" />
          <h2 className="font-headline text-title-md font-bold text-light-primary">
            Gagal memuat data analisis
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
      </div>
    );
  }

  if (activeProducts.length === 0) {
    return (
      <div className="flex flex-col gap-6 pb-8">
        <PageHeader title="Analisis AI & Kondisi Toko" />
        <Card className="p-8 flex flex-col items-center text-center gap-3">
          <MaterialIcon name="inventory_2" className="material-symbols-outlined text-[36px] text-light-on-surface-variant" />
          <h2 className="font-headline text-title-md font-bold text-light-primary">
            Belum ada produk aktif untuk dianalisis
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant max-w-md">
            Tambahkan produk dan catat penjualan terlebih dahulu agar Warvis dapat menghitung margin, cakupan stok, dan rekomendasi restock.
          </p>
          <Link
            href="/barang-stok"
            className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#00142F] hover:brightness-95 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all"
          >
            Tambah Produk &amp; Stok →
          </Link>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-8">
      {/* Header & Range Switcher */}
      <PageHeader
        title="Analisis AI & Kondisi Toko"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <PixelDateRangeBar
              range={range}
              startDate={startDate}
              endDate={endDate}
              onSelectPreset={(p) => setRange(p)}
              onSelectRange={handleSelectCustomRange}
            />
            {range === "custom" && (
              <div className="inline-flex flex-wrap items-center gap-1.5 p-1 bg-light-surface-container-low border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F]">
                <input
                  type="date"
                  aria-label="Tanggal mulai"
                  value={startDate}
                  max={todayIso}
                  onChange={(e) => {
                    if (e.target.value) handleSelectCustomRange(e.target.value, endDate);
                  }}
                  className="px-2 py-1 bg-white dark:bg-[#0D1629] text-[#00142F] dark:text-white border border-[#00142F]/40 rounded-sm font-mono text-[11px] font-bold"
                />
                <span className="font-mono text-[11px] font-bold text-light-on-surface-variant">–</span>
                <input
                  type="date"
                  aria-label="Tanggal akhir"
                  value={endDate}
                  max={todayIso}
                  onChange={(e) => {
                    if (e.target.value) handleSelectCustomRange(startDate, e.target.value);
                  }}
                  className="px-2 py-1 bg-white dark:bg-[#0D1629] text-[#00142F] dark:text-white border border-[#00142F]/40 rounded-sm font-mono text-[11px] font-bold"
                />
              </div>
            )}
          </div>
        }
      />

      {/* Compact AI Insight Strip */}
      <Card className="p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] font-bold uppercase text-light-on-surface-variant">
              Stock &amp; Demand Agent
            </span>
            <StatusBadge variant="neutral">DETERMINISTIK</StatusBadge>
          </div>
          <Link
            href="/asisten"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] hover:brightness-95 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
          >
            Buat Rencana Belanja →
          </Link>
        </div>
        <p className="font-headline text-[16px] font-bold text-light-primary leading-snug">
          {recommendationHeadline}
        </p>
        <details className="group">
          <summary className="w-fit cursor-pointer list-none inline-flex items-center gap-1.5 px-3 py-1 bg-white dark:bg-[#0F1D36] text-[#00142F] dark:text-[#FDCC22] border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] hover:bg-[#FEF9C3] dark:hover:bg-slate-800 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all">
            <span>Lihat rincian hitungan</span>
            <span className="transition-transform group-open:rotate-180">▾</span>
          </summary>
          <p className="mt-2.5 p-3 bg-light-surface-container-low border-2 border-[#00142F]/25 dark:border-slate-600 rounded-sm font-body text-[12px] text-light-on-surface-variant leading-relaxed">
            {recommendationDetail}
          </p>
        </details>
      </Card>

      {/* Row 1: Calm 4-Card KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card className="p-5 flex flex-col justify-between gap-2">
          <p className="font-label text-[12px] font-bold text-light-on-surface-variant">
            Margin Kotor
          </p>
          <p className="font-headline text-[26px] leading-tight font-bold text-success tabular-nums">
            <AnimatedNumber value={Number(avgMarginPct) || 0} format={(n) => `${(Math.round(n * 10) / 10)}%`} />
          </p>
        </Card>

        <Card className="p-5 flex flex-col justify-between gap-2">
          <p className="font-label text-[12px] font-bold text-light-on-surface-variant">
            Est. Laba Kotor ({periodShortLabel})
          </p>
          <p className="font-headline text-[26px] leading-tight font-bold text-light-primary tabular-nums">
            <AnimatedNumber value={estPeriodProfit} format={(n) => formatRupiah(Math.round(n))} />
          </p>
        </Card>

        <Card className="p-5 flex flex-col justify-between gap-2">
          <p className="font-label text-[12px] font-bold text-light-on-surface-variant">
            Risiko Habis (&lt;3 Hr)
          </p>
          <p className="font-headline text-[26px] leading-tight font-bold text-light-error tabular-nums">
            <AnimatedNumber value={critical.length} /> Produk
          </p>
        </Card>

        <Card className="p-5 flex flex-col justify-between gap-2">
          <p className="font-label text-[12px] font-bold text-light-on-surface-variant">
            Dekat EXP / Lambat
          </p>
          <div>
            <p className="font-headline text-[26px] leading-tight font-bold text-warning tabular-nums">
              <AnimatedNumber value={nearExpiry.length} /> Batch
            </p>
            <p className="font-body text-[12px] text-light-on-surface-variant mt-0.5">
              <AnimatedNumber value={slowMoving.length} /> produk lambat
            </p>
          </div>
        </Card>
      </section>

      {/* Row 2: Focused Trend Chart (Toggleable) + Category Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <Card className="lg:col-span-8 p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-title-md font-bold text-light-primary">
                {chartMetric === "omzet" ? "Tren Omzet" : "Tren Volume Transaksi"}{" "}
                <span className="font-normal text-light-on-surface-variant text-[13px]">
                  {range === "7d"
                    ? "(7 Hari)"
                    : range === "30d"
                    ? "(30 Hari · per hari)"
                    : range === "all"
                    ? "(12 Bulan Terakhir · per bulan)"
                    : `(${formatDateId(activeFromDate)} – ${formatDateId(activeToDate)} · per ${
                        chartGranularity === "bulanan" ? "bulan" : "hari"
                      })`}
                </span>
              </h2>
            </div>
            <div className="inline-flex items-center gap-1 p-1 bg-light-surface-container-low border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F]">
              {(
                [
                  { id: "omzet", label: "Omzet" },
                  { id: "transaksi", label: "Transaksi" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setChartMetric(m.id)}
                  className={`min-h-8 px-3 py-1 rounded-sm font-mono text-[11px] font-bold transition-all cursor-pointer ${
                    chartMetric === m.id
                      ? "bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] shadow-[2px_2px_0_#00142F]"
                      : "bg-transparent text-[#00142F] dark:text-slate-200 border-2 border-transparent hover:bg-white/70"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {chartMetric === "omzet" ? (
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                  <XAxis
                    dataKey="label"
                    interval={
                      chartGranularity === "bulanan" && chartData.length <= 14
                        ? 0
                        : range === "30d"
                        ? 4
                        : "preserveStartEnd"
                    }
                    minTickGap={chartGranularity === "bulanan" ? 0 : 18}
                    tick={{ fill: chartAxisColor, fontSize: chartGranularity === "bulanan" ? 10 : 11 }}
                  />
                  <YAxis
                    domain={
                      chartData.some((d) => Number(d.omzet) > 0)
                        ? [0, "auto"]
                        : [0, 100_000]
                    }
                    tickFormatter={formatYAxisRupiah}
                    tick={{ fill: chartAxisColor, fontSize: 11 }}
                  />
                  <Tooltip formatter={(value) => formatRupiah(Number(value))} />
                  <Bar
                    dataKey="omzet"
                    fill={revenueColor}
                    stroke={revenueColor}
                    strokeWidth={2}
                    radius={[2, 2, 0, 0]}
                    minPointSize={4}
                    isAnimationActive={false}
                  />
                </BarChart>
              ) : (
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                  <XAxis
                    dataKey="label"
                    interval={
                      chartGranularity === "bulanan" && chartData.length <= 14
                        ? 0
                        : range === "30d"
                        ? 4
                        : "preserveStartEnd"
                    }
                    minTickGap={chartGranularity === "bulanan" ? 0 : 18}
                    tick={{ fill: chartAxisColor, fontSize: chartGranularity === "bulanan" ? 10 : 11 }}
                  />
                  <YAxis allowDecimals={false} tick={{ fill: chartAxisColor, fontSize: 11 }} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="transaksi"
                    stroke={transactionColor}
                    strokeWidth={3}
                    dot={{ fill: "#FDCC22", stroke: transactionColor, strokeWidth: 2, r: 4 }}
                  />
                </LineChart>
              )}
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="lg:col-span-4 p-5 flex flex-col gap-3">
          <div>
            <h2 className="font-headline text-title-md font-bold text-light-primary">
              Kontribusi Kategori
            </h2>
            {categoryMode === "stock" && (
              <p className="font-mono text-[10px] text-light-on-surface-variant mt-0.5">
                Nilai stok aktif (belum ada penjualan di periode {periodShortLabel})
              </p>
            )}
          </div>
          <div className="h-44 min-h-[176px] w-full">
            {categoryMode === "empty" || categoryData.every((c) => c.value <= 0) ? (
              <div className="h-full flex flex-col items-center justify-center gap-2 border-2 border-dashed border-light-outline-variant rounded-md text-center px-4">
                <p className="font-body text-[12px] text-light-on-surface-variant">
                  Belum ada data penjualan maupun nilai stok pada periode {periodLongLabel}.
                </p>
                <Link
                  href="/kasir"
                  className="inline-flex items-center px-3 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F]"
                >
                  Catat Penjualan →
                </Link>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={categoryData.filter((c) => c.value > 0)}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={38}
                    outerRadius={68}
                    stroke="#00142F"
                    strokeWidth={2}
                  >
                    {categoryData
                      .filter((c) => c.value > 0)
                      .map((_, i) => (
                        <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                      ))}
                  </Pie>
                  <Tooltip formatter={(value) => formatRupiah(Number(value))} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="flex flex-col gap-1.5 mt-auto">
            {categoryData.map((c, i) => (
              <div key={c.name} className="flex items-center justify-between text-[12px] gap-2">
                <span className="flex items-center gap-2 min-w-0 truncate">
                  <span
                    className="w-2.5 h-2.5 shrink-0 border border-light-primary inline-block rounded-sm"
                    style={{ backgroundColor: PIE_COLORS[i % PIE_COLORS.length] }}
                  />
                  <span className="truncate">{c.name}</span>
                </span>
                <span className="font-mono font-bold tabular-nums shrink-0">
                  {formatRupiah(c.value)}
                </span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Row 3: Unified Tabbed Product Intelligence Card */}
      <section className="bg-white dark:bg-[#0F1D36] border-2 border-[#00142F] dark:border-slate-500 rounded-md pixel-shadow overflow-hidden">
        <div className="px-4 py-3 bg-[#00142F] dark:bg-[#060C18] text-white border-b-2 border-[#00142F] dark:border-slate-500 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-light-surface-container-low border-2 border-black rounded-sm shadow-[2px_2px_0_#000000]">
            <button
              type="button"
              onClick={() => setProductTab("velocity")}
              className={`min-h-8 px-3 py-1 rounded-sm font-mono text-[11px] font-bold transition-all cursor-pointer ${
                productTab === "velocity"
                  ? "bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] shadow-[2px_2px_0_#00142F]"
                  : "bg-transparent text-[#00142F] dark:text-slate-200 border-2 border-transparent hover:bg-white/70"
              }`}
            >
              Cakupan &amp; Restock
            </button>
            <button
              type="button"
              onClick={() => setProductTab("bestsellers")}
              className={`min-h-8 px-3 py-1 rounded-sm font-mono text-[11px] font-bold transition-all cursor-pointer ${
                productTab === "bestsellers"
                  ? "bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] shadow-[2px_2px_0_#00142F]"
                  : "bg-transparent text-[#00142F] dark:text-slate-200 border-2 border-transparent hover:bg-white/70"
              }`}
            >
              Top 5 Terlaris
            </button>
          </div>
          <span className="px-2.5 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[10px] font-bold shadow-[2px_2px_0_#000000] tabular-nums">
            TOTAL {totalUnitsPeriod} UNIT ({periodShortLabel.toUpperCase()})
          </span>
        </div>

        {productTab === "velocity" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b-2 border-[#00142F] dark:border-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-label text-[12px] font-bold">Produk</th>
                  <th className="px-4 py-2.5 font-label text-[12px] font-bold text-right">Laju/Hr</th>
                  <th className="px-4 py-2.5 font-label text-[12px] font-bold text-right">Margin</th>
                  <th className="px-4 py-2.5 font-label text-[12px] font-bold text-right">Cakupan</th>
                  <th className="px-4 py-2.5 font-label text-[12px] font-bold text-right">Restock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#00142F]/15 dark:divide-slate-700">
                {velocityTop.map(({ product, expiredQty, sellableStock, cover, marginPct }) => (
                  <tr key={product.id} className="hover:bg-slate-50 dark:hover:bg-[#1E293B]">
                    <td className="px-4 py-3 font-label text-[13px] font-bold text-light-primary">
                      <div>{product.name}</div>
                      {expiredQty > 0 && (
                        <div className="font-mono text-[10px] font-normal text-light-error mt-0.5">
                          Layak jual: {sellableStock} {product.unit} ({expiredQty} EXP dikecualikan)
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[12px] text-right tabular-nums whitespace-nowrap">
                      {cover.dailyAverage} {product.unit}
                    </td>
                    <td className="px-4 py-3 font-mono text-[12px] text-right text-success font-bold tabular-nums">
                      {marginPct}%
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold tabular-nums shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] ${
                          cover.status === "kritis"
                            ? "bg-[#FF6B6B] text-[#00142F]"
                            : cover.status === "waspada"
                            ? "bg-[#FDCC22] text-[#00142F]"
                            : "bg-[#4ADE80] text-[#00142F]"
                        }`}
                      >
                        {cover.coverDays ?? "-"} hr
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[12px] text-right font-bold tabular-nums">
                      +{cover.restockNeed}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-4 flex flex-col gap-3">
            {topBestSellers.every((i) => i.periodSold === 0) ? (
              <div className="p-6 text-center border-2 border-dashed border-light-outline-variant rounded-md flex flex-col items-center gap-2">
                <p className="font-body text-[12px] text-light-on-surface-variant">
                  Belum ada penjualan tercatat untuk periode {periodLongLabel}.
                </p>
                <Link
                  href="/kasir"
                  className="inline-flex items-center px-3 py-1.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F]"
                >
                  Buka Kasir →
                </Link>
              </div>
            ) : (
            topBestSellers.map((item, idx) => (
              <div
                key={item.product.id}
                className="p-3 bg-white dark:bg-[#0B1120] border-2 border-[#00142F] dark:border-slate-500 rounded-md shadow-[3px_3px_0_#00142F] dark:shadow-[3px_3px_0_#030712] flex flex-col gap-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span
                      className={`w-6 h-6 shrink-0 border-2 border-[#00142F] font-mono text-[11px] font-bold rounded-sm flex items-center justify-center shadow-[2px_2px_0_#00142F] ${
                        idx === 0
                          ? "bg-[#FDCC22] text-[#00142F]"
                          : "bg-[#00142F] text-[#FDCC22]"
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <span className="font-headline text-[13px] font-extrabold text-[#00142F] dark:text-white truncate">
                      {item.product.name}
                    </span>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 border-2 border-[#00142F] rounded-sm font-mono text-[10px] font-bold uppercase shrink-0 shadow-[2px_2px_0_#00142F] ${
                        item.actionTag === "Prioritas Restock"
                          ? "bg-[#FF6B6B] text-[#00142F]"
                          : item.actionTag === "Dorong Bundling"
                          ? "bg-[#4ADE80] text-[#00142F]"
                          : "bg-[#CBD5E1] text-[#00142F]"
                      }`}
                    >
                      {item.actionTag}
                    </span>
                  </div>
                  <div className="font-mono text-[12px] tabular-nums text-right">
                    <strong className="text-[#00142F] dark:text-white">
                      {item.periodSold} {item.product.unit}
                    </strong>{" "}
                    <span className="text-slate-500 dark:text-slate-400">
                      ({item.sharePct}%) · {formatRupiah(item.periodRevenue)}
                    </span>
                  </div>
                </div>
                <div className="w-full h-3.5 bg-slate-100 dark:bg-slate-800 border-2 border-[#00142F] dark:border-slate-500 rounded-sm overflow-hidden">
                  <div
                    className={`h-full border-r-2 border-[#00142F] ${
                      idx === 0 ? "bg-[#FDCC22]" : "bg-[#00142F] dark:bg-[#38BDF8]"
                    }`}
                    style={{ width: `${Math.min(100, Math.max(8, item.sharePct * 2.2))}%` }}
                  />
                </div>
              </div>
            ))
            )}
          </div>
        )}
      </section>
    </div>
  );
}
