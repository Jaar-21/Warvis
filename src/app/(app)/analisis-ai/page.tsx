"use client";

import React, { useMemo, useState } from "react";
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
import { AgentCard } from "@/components/AgentCard";
import { useThemeMode } from "@/components/ThemeProvider";

const SALES_SERIES = [
  { date: "2026-12-08", label: "08 Des", omzet: 2650000, transaksi: 29 },
  { date: "2026-12-09", label: "09 Des", omzet: 2980000, transaksi: 33 },
  { date: "2026-12-10", label: "10 Des", omzet: 3120000, transaksi: 36 },
  { date: "2026-12-11", label: "11 Des", omzet: 2740000, transaksi: 30 },
  { date: "2026-12-12", label: "12 Des", omzet: 3560000, transaksi: 41 },
  { date: "2026-12-13", label: "13 Des", omzet: 4180000, transaksi: 48 },
  { date: "2026-12-14", label: "14 Des", omzet: 3320000, transaksi: 39 },
  { date: "2026-12-15", label: "15 Des", omzet: 2850000, transaksi: 31 },
  { date: "2026-12-16", label: "16 Des", omzet: 3120000, transaksi: 34 },
  { date: "2026-12-17", label: "17 Des", omzet: 2940000, transaksi: 32 },
  { date: "2026-12-18", label: "18 Des", omzet: 3480000, transaksi: 40 },
  { date: "2026-12-19", label: "19 Des", omzet: 3920000, transaksi: 45 },
  { date: "2026-12-20", label: "20 Des", omzet: 4210000, transaksi: 49 },
  { date: "2026-12-21", label: "21 Des", omzet: 3450000, transaksi: 38 },
];

const SALES_30D = [
  { label: "Mg 1", omzet: 19200000, transaksi: 210 },
  { label: "Mg 2", omzet: 21400000, transaksi: 234 },
  { label: "Mg 3", omzet: 20850000, transaksi: 229 },
  { label: "Mg 4", omzet: 24750000, transaksi: 268 },
];

const PIE_COLORS = ["#00142F", "#FDCC22", "#15803D", "#B45309", "#44474E"];

export default function AnalisisAiPage() {
  const { data } = useWarvis();
  const { isDark } = useThemeMode();
  const [range, setRange] = useState<"7d" | "30d" | "custom">("7d");
  const [startDate, setStartDate] = useState("2026-12-10");
  const [endDate, setEndDate] = useState("2026-12-21");

  const chartData = useMemo(() => {
    if (range === "30d") return SALES_30D;
    if (range === "custom") {
      const filtered = SALES_SERIES.filter(
        (d) => d.date >= startDate && d.date <= endDate
      );
      return filtered.length > 0 ? filtered : SALES_SERIES.slice(-7);
    }
    return SALES_SERIES.slice(-7);
  }, [range, startDate, endDate]);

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

  const categoryMap = new Map<string, number>();
  for (const m of productMetrics) {
    categoryMap.set(
      m.product.category,
      (categoryMap.get(m.product.category) || 0) + m.weeklyRevenue
    );
  }
  const categoryData = Array.from(categoryMap.entries()).map(([name, value]) => ({
    name,
    value,
  }));

  const velocityTop = [...productMetrics]
    .sort((a, b) => (a.cover.coverDays ?? 999) - (b.cover.coverDays ?? 999))
    .slice(0, 6);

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

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-headline text-[28px] sm:text-[30px] font-extrabold tracking-tight text-light-primary leading-tight">
          Analisis AI &amp; Kondisi Toko
        </h1>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-white border-2 border-light-primary rounded-md overflow-hidden pixel-shadow-sm">
            {(
              [
                { id: "7d", label: "7 Hari" },
                { id: "30d", label: "30 Hari" },
                { id: "custom", label: "Pilih Tanggal" },
              ] as const
            ).map((btn, i) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setRange(btn.id)}
                className={`px-3 py-1.5 font-label text-[12px] font-bold ${
                  i > 0 ? "border-l-2 border-light-primary" : ""
                } ${
                  range === btn.id
                    ? "bg-light-primary text-light-secondary-container"
                    : "text-light-primary"
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          {range === "custom" && (
            <div className="flex items-center gap-1.5 bg-white border-2 border-light-primary rounded-md px-2 py-1 pixel-shadow-sm">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="font-mono text-[11px] bg-transparent focus:outline-none"
              />
              <span className="font-mono text-[11px] text-light-on-surface-variant">s/d</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="font-mono text-[11px] bg-transparent focus:outline-none"
              />
            </div>
          )}
        </div>
      </div>

      {/* Stock & Demand Agent Recommendation Banner */}
      <AgentCard
        agentName="Stock & Demand Agent"
        mascotSrc="/images/mascots/analyst.png"
        mascotAlt="Warvis Stock & Demand Agent"
        badgeText="HITUNGAN DETERMINISTIK"
        recommendation={
          critical.length > 0
            ? `Segera restock ${critical.length} produk kritis (${critical.slice(0, 3).map((c) => c.product.name).join(", ")})`
            : "Seluruh stok produk utama dalam kondisi aman"
        }
        reason={
          critical.length > 0
            ? `Berdasarkan rata-rata penjualan 7 hari terakhir, produk tersebut memiliki cakupan stok di bawah 3 hari. Produk paling laris adalah ${topBestSellers[0]?.product.name ?? "-"} (${topBestSellers[0]?.product.soldLast7d ?? 0} ${topBestSellers[0]?.product.unit ?? "unit"}/minggu) dengan rata-rata margin toko ${avgMarginPct}%.`
            : `Tidak ada produk dengan cakupan stok di bawah 3 hari. Pantau ${slowMoving.length} barang lambat bergerak dan ${nearExpiry.length} batch mendekati kedaluwarsa untuk menjaga arus kas.`
        }
      />

      {/* 4 Compact Analytical Summary KPIs feeding AI decisions */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <article className="bg-white border-2 border-light-primary rounded-md p-4 pixel-shadow">
          <p className="font-mono text-[10px] font-bold text-light-on-surface-variant">
            RATA-RATA MARGIN KOTOR
          </p>
          <p className="font-headline text-[24px] font-bold text-success tabular-nums mt-1">
            {avgMarginPct}%
          </p>
        </article>
        <article className="bg-white border-2 border-light-primary rounded-md p-4 pixel-shadow">
          <p className="font-mono text-[10px] font-bold text-light-on-surface-variant">
            EST. LABA KOTOR (7 HARI)
          </p>
          <p className="font-headline text-[24px] font-bold text-light-primary tabular-nums mt-1">
            {formatRupiah(estWeeklyProfit)}
          </p>
        </article>
        <article className="bg-white border-2 border-light-primary rounded-md p-4 pixel-shadow">
          <p className="font-mono text-[10px] font-bold text-light-on-surface-variant">
            RISIKO KEHABISAN (&lt;3 HR)
          </p>
          <p className="font-headline text-[24px] font-bold text-light-error tabular-nums mt-1">
            {critical.length} Produk
          </p>
        </article>
        <article className="bg-white border-2 border-light-primary rounded-md p-4 pixel-shadow">
          <p className="font-mono text-[10px] font-bold text-light-on-surface-variant">
            LAMBAT BERGERAK / DEKAT EXP
          </p>
          <p className="font-headline text-[24px] font-bold text-warning tabular-nums mt-1">
            {slowMoving.length} / {nearExpiry.length} Batch
          </p>
        </article>
      </section>

      {/* Row 1 Charts: Omzet Bar + Transaksi Trend Line */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 bg-white border-2 border-light-primary rounded-md p-4 pixel-shadow">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-headline text-title-md font-bold text-light-primary">
              Tren Omzet{" "}
              {range === "7d"
                ? "(7 Hari)"
                : range === "30d"
                ? "(30 Hari)"
                : `(${formatDateId(startDate)} – ${formatDateId(endDate)})`}
            </h2>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                <XAxis dataKey="label" tick={{ fill: chartAxisColor, fontSize: 11 }} />
                <YAxis
                  tickFormatter={(v) => `${(v / 1000000).toFixed(1)}jt`}
                  tick={{ fill: chartAxisColor, fontSize: 11 }}
                />
                <Tooltip formatter={(value) => formatRupiah(Number(value))} />
                <Bar dataKey="omzet" fill={revenueColor} stroke={revenueColor} strokeWidth={2} radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border-2 border-light-primary rounded-md p-4 pixel-shadow">
          <h2 className="font-headline text-title-md font-bold text-light-primary mb-3">
            Tren Volume Transaksi
          </h2>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                <XAxis dataKey="label" tick={{ fill: chartAxisColor, fontSize: 11 }} />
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
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Row 2: AI Decision Inputs — Stock Velocity, Margin & Category Share */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Velocity & Stock Cover Table */}
        <section className="lg:col-span-7 bg-white border-2 border-light-primary rounded-md pixel-shadow overflow-hidden">
          <div className="px-4 py-2.5 bg-light-primary text-white border-b-2 border-light-primary">
            <h2 className="font-headline text-[15px] font-bold text-light-secondary-container">
              Kecepatan Jual, Margin &amp; Cakupan Stok (Dasar Keputusan AI)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b-2 border-light-primary">
                <tr>
                  <th className="px-3.5 py-2 font-label text-[11px] font-bold">Produk</th>
                  <th className="px-3.5 py-2 font-label text-[11px] font-bold text-right">Laju/Hr</th>
                  <th className="px-3.5 py-2 font-label text-[11px] font-bold text-right">Margin</th>
                  <th className="px-3.5 py-2 font-label text-[11px] font-bold text-right">Cakupan</th>
                  <th className="px-3.5 py-2 font-label text-[11px] font-bold text-right">Restock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {velocityTop.map(({ product, cover, marginPct }) => (
                  <tr key={product.id}>
                    <td className="px-3.5 py-2 font-label text-[12px] font-bold text-light-primary">
                      {product.name}
                    </td>
                    <td className="px-3.5 py-2 font-mono text-[12px] text-right tabular-nums">
                      {cover.dailyAverage} {product.unit}
                    </td>
                    <td className="px-3.5 py-2 font-mono text-[12px] text-right text-success font-bold tabular-nums">
                      {marginPct}%
                    </td>
                    <td className="px-3.5 py-2 text-right">
                      <span
                        className={`px-1.5 py-0.5 border rounded-sm font-mono text-[10px] font-bold tabular-nums ${
                          cover.status === "kritis"
                            ? "bg-light-error-container text-light-on-error-container border-light-error"
                            : cover.status === "waspada"
                            ? "bg-warning-container text-on-warning-container border-warning"
                            : "bg-success-container text-on-success-container border-success"
                        }`}
                      >
                        {cover.coverDays ?? "-"} hr
                      </span>
                    </td>
                    <td className="px-3.5 py-2 font-mono text-[12px] text-right font-bold tabular-nums">
                      +{cover.restockNeed}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Category Pie */}
        <section className="lg:col-span-5 bg-white border-2 border-light-primary rounded-md p-4 pixel-shadow">
          <h2 className="font-headline text-title-md font-bold text-light-primary mb-2">
            Kontribusi Omzet per Kategori
          </h2>
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={categoryData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={36}
                  outerRadius={68}
                  stroke="#00142F"
                  strokeWidth={2}
                >
                  {categoryData.map((_, i) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(value) => formatRupiah(Number(value))} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-col gap-1 mt-1">
            {categoryData.map((c, i) => (
              <div key={c.name} className="flex items-center justify-between text-[12px]">
                <span className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 border border-light-primary inline-block"
                    style={{ backgroundColor: PIE_COLORS[i % PIE_COLORS.length] }}
                  />
                  {c.name}
                </span>
                <span className="font-mono font-bold tabular-nums">{formatRupiah(c.value)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Top Produk Sering Terjual & Rekomendasi Strategi AI */}
      <section className="bg-white border-2 border-light-primary rounded-md pixel-shadow overflow-hidden">
        <div className="px-4 py-2.5 bg-light-secondary-container border-b-2 border-light-primary flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-headline text-[15px] font-bold text-light-on-secondary-container">
            Top 5 Produk Paling Sering Terjual &amp; Saran AI
          </h2>
          <span className="font-mono text-[10px] font-bold px-2 py-0.5 bg-light-primary text-light-secondary-container rounded-sm">
            TOTAL {totalUnitsSold} UNIT (7 HR)
          </span>
        </div>
        <div className="p-4 flex flex-col gap-3">
          {topBestSellers.map((item, idx) => (
            <div key={item.product.id} className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-6 h-6 shrink-0 bg-light-primary text-light-secondary-container font-mono text-[11px] font-bold rounded-sm flex items-center justify-center">
                    {idx + 1}
                  </span>
                  <span className="font-label text-[13px] font-bold text-light-primary truncate">
                    {item.product.name}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 border rounded-sm font-mono text-[9px] font-bold uppercase shrink-0 ${
                      item.actionTag === "Prioritas Restock"
                        ? "bg-light-error-container text-light-on-error-container border-light-error"
                        : item.actionTag === "Dorong Bundling"
                        ? "bg-success-container text-on-success-container border-success"
                        : "bg-light-surface-container text-light-primary border-light-primary"
                    }`}
                  >
                    {item.actionTag}
                  </span>
                </div>
                <div className="font-mono text-[12px] tabular-nums text-right">
                  <strong>{item.product.soldLast7d} {item.product.unit}</strong>{" "}
                  <span className="text-light-on-surface-variant">({item.sharePct}%) • {formatRupiah(item.weeklyRevenue)}</span>
                </div>
              </div>
              <div className="w-full h-3 bg-light-surface-container border border-light-primary rounded-sm overflow-hidden">
                <div
                  className={`h-full ${idx === 0 ? "bg-light-secondary-container" : "bg-light-primary"}`}
                  style={{ width: `${Math.max(8, item.sharePct * 2.2)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
