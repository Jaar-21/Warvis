"use client";

import React, { useMemo, useState } from "react";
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
  const end = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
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

function aggregateSalesByMonth(days: DailySalePoint[]) {
  const byMonth = new Map<string, { label: string; omzet: number; transaksi: number }>();
  for (const d of days) {
    const key = d.date.slice(0, 7);
    const yearShort = key.slice(2, 4);
    const monthIdx = Number(key.slice(5, 7)) - 1;
    const current = byMonth.get(key) ?? {
      label: `${MONTH_SHORT_ID[monthIdx]} ${yearShort}`,
      omzet: 0,
      transaksi: 0,
    };
    current.omzet += d.omzet;
    current.transaksi += d.transaksi;
    byMonth.set(key, current);
  }
  return Array.from(byMonth.values());
}

const PIE_COLORS = ["#00142F", "#FDCC22", "#15803D", "#B45309", "#44474E"];

const MONTH_NAMES = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];
const DAY_NAMES = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

function toDateKey(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export default function AnalisisAiPage() {
  const { data } = useWarvis();
  const { isDark } = useThemeMode();
  const [range, setRange] = useState<"7d" | "30d" | "custom">("7d");
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 13);
    return toLocalIsoDate(d);
  });
  const [endDate, setEndDate] = useState(() => toLocalIsoDate(new Date()));
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [pickStep, setPickStep] = useState<"start" | "end">("start");
  const [calYear, setCalYear] = useState(() => new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(() => new Date().getMonth());
  const [chartMetric, setChartMetric] = useState<"omzet" | "transaksi">("omzet");
  const [productTab, setProductTab] = useState<"velocity" | "bestsellers">("velocity");

  const dailySales = useMemo(() => buildDailySalesSeries(data.transactions), [data.transactions]);

  const calendarCells = useMemo(() => {
    const first = new Date(calYear, calMonth, 1);
    const startOffset = (first.getDay() + 6) % 7;
    const totalDays = new Date(calYear, calMonth + 1, 0).getDate();
    const cells: Array<{ key: string; day: number | null }> = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push({ key: `pad-${i}`, day: null });
    }
    for (let d = 1; d <= totalDays; d++) {
      cells.push({ key: toDateKey(calYear, calMonth, d), day: d });
    }
    return cells;
  }, [calYear, calMonth]);

  const handlePickDate = (dateKey: string) => {
    if (pickStep === "start") {
      setStartDate(dateKey);
      if (dateKey > endDate) {
        setEndDate(dateKey);
      }
      setPickStep("end");
    } else {
      if (dateKey < startDate) {
        setEndDate(startDate);
        setStartDate(dateKey);
      } else {
        setEndDate(dateKey);
      }
      setPickStep("start");
      setShowDatePicker(false);
    }
  };

  const { chartData, chartGranularity, activeFromDate, activeToDate } = useMemo(() => {
    const todayIso = toLocalIsoDate(new Date());
    if (range === "7d") {
      const slice = dailySales.slice(-7);
      return {
        chartData: slice,
        chartGranularity: "harian" as const,
        activeFromDate: slice[0]?.date ?? todayIso,
        activeToDate: slice[slice.length - 1]?.date ?? todayIso,
      };
    }
    if (range === "30d") {
      const slice = dailySales.slice(-30);
      return {
        chartData: slice,
        chartGranularity: "harian" as const,
        activeFromDate: slice[0]?.date ?? todayIso,
        activeToDate: slice[slice.length - 1]?.date ?? todayIso,
      };
    }
    const [from, to] = startDate <= endDate ? [startDate, endDate] : [endDate, startDate];
    const filtered = dailySales.filter((d) => d.date >= from && d.date <= to);
    const active = filtered.length > 0 ? filtered : dailySales.slice(-7);
    const spanDays =
      Math.round(
        (new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) /
          86400000
      ) + 1;
    if (spanDays > 60) {
      return {
        chartData: aggregateSalesByMonth(active),
        chartGranularity: "bulanan" as const,
        activeFromDate: from,
        activeToDate: to,
      };
    }
    return {
      chartData: active,
      chartGranularity: "harian" as const,
      activeFromDate: from,
      activeToDate: to,
    };
  }, [dailySales, range, startDate, endDate]);

  const productMetrics = useMemo(() => {
    return data.products.map((p) => {
      const cover = calculateStockCover(p.totalStock, p.soldLast7d, 7, 7, p.packSize);
      const marginRp = p.sellPrice - p.hpp;
      const marginPct = p.sellPrice > 0 ? Math.round((marginRp / p.sellPrice) * 1000) / 10 : 0;
      const weeklyRevenue = p.soldLast7d * p.sellPrice;
      const weeklyProfit = p.soldLast7d * marginRp;
      return { product: p, cover, marginRp, marginPct, weeklyRevenue, weeklyProfit };
    });
  }, [data.products]);

  const critical = productMetrics.filter((m) => m.cover.status === "kritis");
  const slowMoving = [...productMetrics]
    .filter((m) => m.product.soldLast7d <= 5 && m.product.totalStock >= 8)
    .sort((a, b) => a.product.soldLast7d - b.product.soldLast7d);

  const avgMarginPct =
    productMetrics.length > 0
      ? (productMetrics.reduce((s, m) => s + m.marginPct, 0) / productMetrics.length).toFixed(1)
      : "0";
  const estWeeklyProfit = productMetrics.reduce((s, m) => s + m.weeklyProfit, 0);
  const chartGridColor = isDark ? "#1E293B" : "#E0E2EB";
  const chartAxisColor = isDark ? "#94A3B8" : "#00142F";
  const revenueColor = isDark ? "#FACC15" : "#00142F";
  const transactionColor = isDark ? "#38BDF8" : "#00142F";

  const nearExpiry = data.batches.filter((b) => {
    const d = daysUntil(b.expiryDate);
    return b.qty > 0 && d !== null && d <= 30;
  });

  const categoryData = useMemo(() => {
    const productCategoryById = new Map<string, string>();
    const categoryMap = new Map<string, number>();

    for (const p of data.products) {
      productCategoryById.set(p.id, p.category);
      if (!categoryMap.has(p.category)) {
        categoryMap.set(p.category, 0);
      }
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
      const cat = productCategoryById.get(item.productId) ?? "Lainnya";
      categoryMap.set(cat, (categoryMap.get(cat) || 0) + item.subtotal);
    }

    return Array.from(categoryMap.entries()).map(([name, value]) => ({
      name,
      value,
    }));
  }, [data.products, data.transactions, data.transactionItems, activeFromDate, activeToDate]);

  const velocityTop = [...productMetrics]
    .sort((a, b) => (a.cover.coverDays ?? 999) - (b.cover.coverDays ?? 999))
    .slice(0, 5);

  const totalUnitsSold = productMetrics.reduce((s, m) => s + m.product.soldLast7d, 0);
  const topBestSellers = [...productMetrics]
    .sort((a, b) => b.product.soldLast7d - a.product.soldLast7d)
    .slice(0, 5)
    .map((m) => ({
      ...m,
      sharePct: totalUnitsSold > 0 ? Math.round((m.product.soldLast7d / totalUnitsSold) * 100) : 0,
      actionTag:
        m.cover.status === "kritis"
          ? "Prioritas Restock"
          : m.marginPct >= 14
          ? "Dorong Bundling"
          : "Produk Andalan",
    }));

  const recommendationHeadline =
    critical.length > 0
      ? `Restock ${critical.length} produk kritis (${critical
          .slice(0, 3)
          .map((c) => c.product.name)
          .join(", ")})`
      : "Seluruh stok produk utama dalam kondisi aman";

  const recommendationDetail =
    critical.length > 0
      ? `Berdasarkan rata-rata penjualan 7 hari terakhir, produk tersebut memiliki cakupan stok di bawah 3 hari. Produk paling laris adalah ${
          topBestSellers[0]?.product.name ?? "-"
        } (${topBestSellers[0]?.product.soldLast7d ?? 0} ${
          topBestSellers[0]?.product.unit ?? "unit"
        }/minggu) dengan rata-rata margin toko ${avgMarginPct}%.`
      : `Tidak ada produk dengan cakupan stok di bawah 3 hari. Pantau ${slowMoving.length} barang lambat bergerak dan ${nearExpiry.length} batch mendekati kedaluwarsa untuk menjaga arus kas.`;

  return (
    <div className="flex flex-col gap-6 pb-8">
      {/* Header & Range Switcher */}
      <PageHeader
        title="Analisis AI & Kondisi Toko"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex items-center gap-1 p-1 bg-light-surface-container-low border-2 border-light-primary rounded-md pixel-shadow-sm"
              role="group"
              aria-label="Rentang waktu grafik"
            >
              {(
                [
                  { id: "7d", label: "7 Hari" },
                  { id: "30d", label: "30 Hari" },
                  { id: "custom", label: "Pilih Tanggal" },
                ] as const
              ).map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => {
                    setRange(btn.id);
                    if (btn.id === "custom") {
                      setShowDatePicker(true);
                      setPickStep("start");
                    } else {
                      setShowDatePicker(false);
                    }
                  }}
                  className={`min-h-8 px-3 py-1 rounded-sm font-mono text-[11px] font-bold transition-all cursor-pointer ${
                    range === btn.id
                      ? "bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary shadow-[2px_2px_0_#00142F]"
                      : "bg-transparent text-light-primary border-2 border-transparent hover:bg-white/70"
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>

            {range === "custom" && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowDatePicker((open) => !open)}
                  className="inline-flex items-center gap-2 bg-white dark:bg-[#0D1629] text-[#00142F] dark:text-white border-2 border-[#00142F] dark:border-slate-500 rounded-sm px-3 py-1.5 min-h-10 font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] hover:bg-[#FEF9C3] dark:hover:bg-slate-800 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                >
                  <MaterialIcon name="calendar_month" className="material-symbols-outlined text-[16px]" />
                  <span>
                    {formatDateId(startDate)} – {formatDateId(endDate)}
                  </span>
                  <span className="text-[10px]">{showDatePicker ? "▴" : "▾"}</span>
                </button>

                {showDatePicker && (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setShowDatePicker(false)}
                    />
                    <div className="absolute right-0 top-full mt-2 z-40 w-[310px] sm:w-[340px] bg-white dark:bg-[#0D1629] border-2 border-[#00142F] dark:border-slate-500 rounded-md shadow-[6px_6px_0_#00142F] dark:shadow-[6px_6px_0_#030712] overflow-hidden">
                      {/* Header Navy ala Kalender Belanja */}
                      <div className="px-3.5 py-2.5 bg-[#00142F] dark:bg-[#060C18] text-white border-b-2 border-[#00142F] dark:border-slate-500 flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => {
                            if (calMonth === 0) {
                              setCalYear((y) => y - 1);
                              setCalMonth(11);
                            } else {
                              setCalMonth((m) => m - 1);
                            }
                          }}
                          aria-label="Bulan sebelumnya"
                          className="w-8 h-8 inline-flex items-center justify-center bg-white text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[14px] font-bold shadow-[2px_2px_0_#000000] hover:bg-[#FDCC22] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                        >
                          ‹
                        </button>
                        <span className="font-headline text-[14px] font-extrabold text-white">
                          {MONTH_NAMES[calMonth]} {calYear}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (calMonth === 11) {
                              setCalYear((y) => y + 1);
                              setCalMonth(0);
                            } else {
                              setCalMonth((m) => m + 1);
                            }
                          }}
                          aria-label="Bulan berikutnya"
                          className="w-8 h-8 inline-flex items-center justify-center bg-white text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[14px] font-bold shadow-[2px_2px_0_#000000] hover:bg-[#FDCC22] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                        >
                          ›
                        </button>
                      </div>

                      {/* Step Info Bar */}
                      <div className="px-3 py-2 bg-[#F8FAFC] dark:bg-[#0B1120] border-b border-[#00142F]/20 dark:border-slate-700 flex items-center justify-between gap-2 font-mono text-[10px] font-bold">
                        <span className="text-[#00142F] dark:text-slate-200">
                          {pickStep === "start" ? "Pilih Tanggal Mulai" : "Pilih Tanggal Akhir"}
                        </span>
                        <span className="px-1.5 py-0.5 bg-[#FDCC22] text-[#00142F] border border-[#00142F] rounded-sm tabular-nums">
                          {startDate.slice(5)} → {endDate.slice(5)}
                        </span>
                      </div>

                      {/* 7-Column Pixel Calendar Grid */}
                      <div className="p-3">
                        <div className="grid grid-cols-7 gap-1 mb-1.5">
                          {DAY_NAMES.map((d) => (
                            <div
                              key={d}
                              className="text-center font-headline text-[11px] font-bold text-[#00142F] dark:text-slate-300 py-0.5"
                            >
                              {d}
                            </div>
                          ))}
                        </div>
                        <div className="grid grid-cols-7 gap-1">
                          {calendarCells.map((cell) => {
                            if (!cell.day) {
                              return <div key={cell.key} className="h-9" />;
                            }
                            const [from, to] =
                              startDate <= endDate ? [startDate, endDate] : [endDate, startDate];
                            const isEdge = cell.key === from || cell.key === to;
                            const isInRange = cell.key > from && cell.key < to;
                            return (
                              <button
                                key={cell.key}
                                type="button"
                                onClick={() => handlePickDate(cell.key)}
                                className={`h-9 rounded-sm font-headline text-[12px] font-extrabold tabular-nums transition-all cursor-pointer ${
                                  isEdge
                                    ? "bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] shadow-[2px_2px_0_#00142F]"
                                    : isInRange
                                    ? "bg-[#FEF9C3] dark:bg-[#FACC15]/20 text-[#00142F] dark:text-[#FDCC22] border-2 border-[#00142F]/70"
                                    : "bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 border-[1.5px] border-[#00142F] dark:border-slate-500 hover:bg-[#FEF9C3]/70 dark:hover:bg-slate-800"
                                }`}
                              >
                                {cell.day}
                              </button>
                            );
                          })}
                        </div>

                        <div className="mt-3 flex justify-end">
                          <button
                            type="button"
                            onClick={() => setShowDatePicker(false)}
                            className="px-3 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[11px] font-bold shadow-[2px_2px_0_#00142F] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                          >
                            Tutup
                          </button>
                        </div>
                      </div>
                    </div>
                  </>
                )}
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
            {avgMarginPct}%
          </p>
        </Card>

        <Card className="p-5 flex flex-col justify-between gap-2">
          <p className="font-label text-[12px] font-bold text-light-on-surface-variant">
            Est. Laba Kotor (7 Hr)
          </p>
          <p className="font-headline text-[26px] leading-tight font-bold text-light-primary tabular-nums">
            {formatRupiah(estWeeklyProfit)}
          </p>
        </Card>

        <Card className="p-5 flex flex-col justify-between gap-2">
          <p className="font-label text-[12px] font-bold text-light-on-surface-variant">
            Risiko Habis (&lt;3 Hr)
          </p>
          <p className="font-headline text-[26px] leading-tight font-bold text-light-error tabular-nums">
            {critical.length} Produk
          </p>
        </Card>

        <Card className="p-5 flex flex-col justify-between gap-2">
          <p className="font-label text-[12px] font-bold text-light-on-surface-variant">
            Dekat EXP / Lambat
          </p>
          <div>
            <p className="font-headline text-[26px] leading-tight font-bold text-warning tabular-nums">
              {nearExpiry.length} Batch
            </p>
            <p className="font-body text-[12px] text-light-on-surface-variant mt-0.5">
              {slowMoving.length} produk lambat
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
                    : `(${formatDateId(startDate)} – ${formatDateId(endDate)} · per ${
                        chartGranularity === "bulanan" ? "bulan" : "hari"
                      })`}
                </span>
              </h2>
            </div>
            <div className="inline-flex items-center gap-2">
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
                  className={`cursor-pointer px-3.5 py-1.5 rounded-sm border-2 border-[#00142F] dark:border-slate-500 font-label text-[12px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all ${
                    chartMetric === m.id
                      ? "bg-[#FDCC22] text-[#00142F]"
                      : "bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 hover:bg-[#FEF9C3] dark:hover:bg-slate-800"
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
                  <XAxis dataKey="label" minTickGap={18} tick={{ fill: chartAxisColor, fontSize: 11 }} />
                  <YAxis
                    domain={
                      chartData.some((d) => Number(d.omzet) > 0)
                        ? [0, "auto"]
                        : [0, 100_000]
                    }
                    tickFormatter={(v) => {
                      const num = Number(v) || 0;
                      if (num === 0) return "0";
                      if (num < 1000) return `${Math.round(num)}`;
                      if (num < 1_000_000) return `${Math.round(num / 1000)}rb`;
                      return `${(num / 1_000_000).toFixed(1)}jt`;
                    }}
                    tick={{ fill: chartAxisColor, fontSize: 11 }}
                  />
                  <Tooltip formatter={(value) => formatRupiah(Number(value))} />
                  <Bar
                    dataKey="omzet"
                    fill={revenueColor}
                    stroke={revenueColor}
                    strokeWidth={2}
                    radius={[2, 2, 0, 0]}
                  />
                </BarChart>
              ) : (
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                  <XAxis dataKey="label" minTickGap={18} tick={{ fill: chartAxisColor, fontSize: 11 }} />
                  <YAxis tick={{ fill: chartAxisColor, fontSize: 11 }} />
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
          <h2 className="font-headline text-title-md font-bold text-light-primary">
            Kontribusi Kategori
          </h2>
          <div className="h-44 w-full">
            {categoryData.every((c) => c.value <= 0) ? (
              <div className="h-full flex items-center justify-center border-2 border-dashed border-light-outline-variant rounded-md text-center px-4">
                <p className="font-body text-[12px] text-light-on-surface-variant">
                  Belum ada penjualan kategori pada periode ini.
                </p>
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
          <div className="inline-flex items-center gap-2">
            <button
              type="button"
              onClick={() => setProductTab("velocity")}
              className={`cursor-pointer px-3.5 py-1.5 rounded-sm border-2 font-label text-[12px] font-bold shadow-[2px_2px_0_#000000] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all ${
                productTab === "velocity"
                  ? "bg-[#FDCC22] text-[#00142F] border-[#00142F]"
                  : "bg-[#0F294A] text-white border-[#2B4570] hover:bg-[#163661]"
              }`}
            >
              Cakupan &amp; Restock
            </button>
            <button
              type="button"
              onClick={() => setProductTab("bestsellers")}
              className={`cursor-pointer px-3.5 py-1.5 rounded-sm border-2 font-label text-[12px] font-bold shadow-[2px_2px_0_#000000] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all ${
                productTab === "bestsellers"
                  ? "bg-[#FDCC22] text-[#00142F] border-[#00142F]"
                  : "bg-[#0F294A] text-white border-[#2B4570] hover:bg-[#163661]"
              }`}
            >
              Top 5 Terlaris
            </button>
          </div>
          <span className="px-2.5 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[10px] font-bold shadow-[2px_2px_0_#000000] tabular-nums">
            TOTAL {totalUnitsSold} UNIT (7 HR)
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
                {velocityTop.map(({ product, cover, marginPct }) => (
                  <tr key={product.id} className="hover:bg-slate-50 dark:hover:bg-[#1E293B]">
                    <td className="px-4 py-3 font-label text-[13px] font-bold text-light-primary">
                      {product.name}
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
            {topBestSellers.map((item, idx) => (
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
                      {item.product.soldLast7d} {item.product.unit}
                    </strong>{" "}
                    <span className="text-slate-500 dark:text-slate-400">
                      ({item.sharePct}%) · {formatRupiah(item.weeklyRevenue)}
                    </span>
                  </div>
                </div>
                <div className="w-full h-3.5 bg-slate-100 dark:bg-slate-800 border-2 border-[#00142F] dark:border-slate-500 rounded-sm overflow-hidden">
                  <div
                    className={`h-full border-r-2 border-[#00142F] ${
                      idx === 0 ? "bg-[#FDCC22]" : "bg-[#00142F] dark:bg-[#38BDF8]"
                    }`}
                    style={{ width: `${Math.max(8, item.sharePct * 2.2)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
