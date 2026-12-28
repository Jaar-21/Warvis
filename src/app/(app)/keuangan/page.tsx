"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { PageHeader } from "@/components/ui";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";
import { PixelDateRangeBar, type DateRangePreset } from "@/components/ui/PixelDateRangeBar";
import { PixelSelect } from "@/components/ui/PixelSelect";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

interface CashEntry {
  id: string;
  createdAt: string;
  direction: "in" | "out";
  amount: number;
  description: string;
  refType: string | null;
}

interface FinanceSummary {
  totalIn: number;
  totalOut: number;
  netCashflow: number;
  todayIn: number;
  todayOut: number;
  totalOmzet: number;
  estimatedProfit: number;
  expenseRatio: number;
  safeRestockBudget: number;
}

function formatRp(n: number) {
  const abs = Math.abs(n).toLocaleString("id-ID");
  return n < 0 ? `-Rp ${abs}` : `Rp ${abs}`;
}

function formatDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const CATEGORY_LABELS: Record<string, string> = {
  transaction: "Penjualan",
  purchase_order: "Belanja PO",
  operasional: "Operasional",
  modal: "Modal",
  gaji: "Gaji",
  lainnya: "Lainnya",
  umum: "Umum",
};

function getCategoryLabel(refType: string | null) {
  const key = (refType || "umum").toLowerCase();
  return CATEGORY_LABELS[key] || refType || "Umum";
}

function getCategoryPillClass(refType: string | null, direction: "in" | "out") {
  const key = (refType || "").toLowerCase();
  if (key.includes("modal") || key.includes("po")) {
    return "bg-[#FDCC22] text-[#00142F]";
  }
  if (direction === "in") {
    return "bg-[#4ADE80] text-[#00142F]";
  }
  if (direction === "out") {
    return "bg-[#FF6B6B] text-[#00142F]";
  }
  return "bg-[#CBD5E1] text-[#00142F]";
}

const NEO_CONTAINER =
  "bg-white dark:bg-[#0F1D36] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[4px_4px_0_#00142F] dark:shadow-[4px_4px_0_#030712]";

export default function KeuanganPage() {
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [aiAdvice, setAiAdvice] = useState("");
  const [entries, setEntries] = useState<CashEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  const [direction, setDirection] = useState<"in" | "out">("out");
  const [category, setCategory] = useState("operasional");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [filterDir, setFilterDir] = useState<"all" | "in" | "out">("all");
  const [period, setPeriod] = useState<DateRangePreset>("all");
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const [endDate, setEndDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState<{ text: string; type: "ok" | "err" } | null>(null);

  const loadData = useCallback(async (withMinDelay = false) => {
    setLoading(true);
    try {
      const fetchPromise = fetch("/api/keuangan", { cache: "no-store" });
      const delayPromise = withMinDelay
        ? new Promise((resolve) => setTimeout(resolve, 50))
        : Promise.resolve();
      const [res] = await Promise.all([fetchPromise, delayPromise]);
      if (!res.ok) return;
      const json = await res.json();
      setSummary(json.summary);
      setAiAdvice(json.aiAdvice || "");
      setEntries(json.entries || []);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      console.warn("Gagal memuat data keuangan:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount.replace(/\D/g, ""));
    if (!num || num <= 0) {
      setToast({ text: "Nominal harus lebih dari 0.", type: "err" });
      return;
    }
    setSubmitting(true);
    setToast(null);
    try {
      const res = await fetch("/api/keuangan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          direction,
          category,
          amount: num,
          description: description.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan.");
      setAmount("");
      setDescription("");
      setToast({
        text: `${direction === "in" ? "Pemasukan" : "Pengeluaran"} berhasil dicatat.`,
        type: "ok",
      });
      await loadData();
    } catch (err) {
      setToast({
        text: err instanceof Error ? err.message : "Gagal menyimpan.",
        type: "err",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const periodEntries = useMemo(() => {
    if (period === "all") return entries;
    if (period === "custom") {
      const [from, to] = startDate <= endDate ? [startDate, endDate] : [endDate, startDate];
      return entries.filter((e) => {
        const d = new Date(e.createdAt);
        if (Number.isNaN(d.getTime())) return false;
        const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        return iso >= from && iso <= to;
      });
    }
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const days = period === "7d" ? 7 : 30;
    const cutoff = startOfToday - (days - 1) * 24 * 60 * 60 * 1000;
    return entries.filter((e) => {
      const ts = new Date(e.createdAt).getTime();
      return !Number.isNaN(ts) && ts >= cutoff;
    });
  }, [entries, period, startDate, endDate]);

  const cashChartData = useMemo(() => {
    const byDay = new Map<string, { date: string; label: string; masuk: number; keluar: number }>();
    for (const e of periodEntries) {
      const d = new Date(e.createdAt);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const label = d.toLocaleDateString("id-ID", { day: "2-digit", month: "short" });
      const cur = byDay.get(key) || { date: key, label, masuk: 0, keluar: 0 };
      if (e.direction === "in") cur.masuk += e.amount;
      else cur.keluar += e.amount;
      byDay.set(key, cur);
    }
    return Array.from(byDay.values()).sort((a, b) => a.date.localeCompare(b.date)).slice(-14);
  }, [periodEntries]);

  const filtered = periodEntries.filter((e) => {
    if (filterDir !== "all" && e.direction !== filterDir) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        e.description.toLowerCase().includes(q) ||
        (e.refType || "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  const { displayIn, displayOut, displayNet, displayRatio, periodLabel } = useMemo(() => {
    if (period === "all") {
      return {
        displayIn: summary?.totalIn ?? 0,
        displayOut: summary?.totalOut ?? 0,
        displayNet: summary?.netCashflow ?? 0,
        displayRatio: summary?.expenseRatio ?? 0,
        periodLabel: null as string | null,
      };
    }
    let totalIn = 0;
    let totalOut = 0;
    for (const e of periodEntries) {
      if (e.direction === "in") totalIn += e.amount;
      else totalOut += e.amount;
    }
    const net = totalIn - totalOut;
    const ratio = totalIn > 0 ? Math.round((totalOut / totalIn) * 100) : totalOut > 0 ? 100 : 0;
    const label =
      period === "7d"
        ? "7 Hari Terakhir"
        : period === "30d"
        ? "30 Hari Terakhir"
        : `${startDate} s/d ${endDate}`;
    return {
      displayIn: totalIn,
      displayOut: totalOut,
      displayNet: net,
      displayRatio: ratio,
      periodLabel: label,
    };
  }, [period, periodEntries, summary]);

  return (
    <div className="flex flex-col gap-6 pb-10">
      {/* Page Header */}
      <PageHeader
        title="Keuangan"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <PixelDateRangeBar
              range={period}
              startDate={startDate}
              endDate={endDate}
              onSelectPreset={(p) => setPeriod(p)}
              onSelectRange={(s, e) => {
                setStartDate(s);
                setEndDate(e);
              }}
            />
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadData(true)}
              className="inline-flex min-h-10 items-center gap-1.5 px-4 py-2 bg-white dark:bg-[#0F1D36] text-[#00142F] dark:text-slate-100 border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-headline text-[13px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] hover:bg-slate-50 dark:hover:bg-slate-800 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 transition-all"
            >
              <MaterialIcon name="refresh" className={`material-symbols-outlined text-[16px] ${loading ? "animate-spin" : ""}`} />
              <span>Muat ulang</span>
            </button>
          </div>
        }
      />

      {/* 4 Primary KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {loading ? (
          [0, 1, 2, 3].map((idx) => (
            <article key={idx} className={`${NEO_CONTAINER} p-5 flex flex-col gap-2.5 animate-pulse`}>
              <div className="h-3 w-28 bg-slate-200 dark:bg-slate-700 rounded-sm" />
              <div className="h-8 w-40 bg-slate-300 dark:bg-slate-600 rounded-sm" />
              <div className="h-3 w-24 bg-slate-200 dark:bg-slate-700 rounded-sm" />
            </article>
          ))
        ) : (
          <>
            <article className={`${NEO_CONTAINER} p-5 flex flex-col gap-1.5`}>
              <span className="font-headline text-[11px] font-bold uppercase tracking-[0.05em] text-[#475569] dark:text-slate-400">
                Total Pemasukan
              </span>
              <p className="font-body text-[26px] sm:text-[28px] font-extrabold leading-tight text-[#15803D] dark:text-emerald-400 tabular-nums tracking-tight">
                <AnimatedNumber value={displayIn} format={(n) => formatRp(Math.round(n))} />
              </p>
              <span className="font-body text-[12px] text-[#475569] dark:text-slate-400 tabular-nums">
                {periodLabel ? `Periode: ${periodLabel}` : `Hari ini: ${formatRp(summary?.todayIn ?? 0)}`}
              </span>
            </article>

            <article className={`${NEO_CONTAINER} p-5 flex flex-col gap-1.5`}>
              <span className="font-headline text-[11px] font-bold uppercase tracking-[0.05em] text-[#475569] dark:text-slate-400">
                Total Pengeluaran
              </span>
              <p className="font-body text-[26px] sm:text-[28px] font-extrabold leading-tight text-[#B91C1C] dark:text-red-400 tabular-nums tracking-tight">
                <AnimatedNumber value={displayOut} format={(n) => formatRp(Math.round(n))} />
              </p>
              <span className="font-body text-[12px] text-[#475569] dark:text-slate-400 tabular-nums">
                {periodLabel ? `Periode: ${periodLabel}` : `Hari ini: ${formatRp(summary?.todayOut ?? 0)}`}
              </span>
            </article>

            <article className={`${NEO_CONTAINER} p-5 flex flex-col gap-1.5`}>
              <span className="font-headline text-[11px] font-bold uppercase tracking-[0.05em] text-[#475569] dark:text-slate-400">
                Kas Bersih
              </span>
              <p
                className={`font-body text-[26px] sm:text-[28px] font-extrabold leading-tight tabular-nums tracking-tight ${
                  displayNet < 0
                    ? "text-[#B91C1C] dark:text-red-400"
                    : "text-[#0F172A] dark:text-white"
                }`}
              >
                <AnimatedNumber value={displayNet} format={(n) => formatRp(Math.round(n))} />
              </p>
              <span className="font-body text-[12px] text-[#475569] dark:text-slate-400 tabular-nums">
                Rasio keluar: <AnimatedNumber value={displayRatio} />%
              </span>
            </article>

            <article className={`${NEO_CONTAINER} p-5 flex flex-col gap-1.5`}>
              <span className="font-headline text-[11px] font-bold uppercase tracking-[0.05em] text-[#475569] dark:text-slate-400">
                Anggaran Restock AI
              </span>
              <p className="font-body text-[26px] sm:text-[28px] font-extrabold leading-tight text-[#0F172A] dark:text-white tabular-nums tracking-tight">
                <AnimatedNumber value={summary?.safeRestockBudget ?? 0} format={(n) => formatRp(Math.round(n))} />
              </p>
              <span className="font-body text-[12px] text-[#475569] dark:text-slate-400 tabular-nums">
                Omzet: <AnimatedNumber value={summary?.totalOmzet ?? 0} format={(n) => formatRp(Math.round(n))} />
              </span>
            </article>
          </>
        )}
      </section>

      {/* Minimalist Single-Line Alert Bar with Warvis Mascot */}
      {loading ? (
        <div className="px-4 py-3 bg-white dark:bg-[#0F1D36] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[4px_4px_0_#00142F] dark:shadow-[4px_4px_0_#030712] flex items-center gap-3.5 animate-pulse">
          <div className="h-12 w-12 shrink-0 rounded-sm bg-slate-200 dark:bg-slate-700" />
          <div className="flex-1 flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <div className="h-4 w-20 rounded-sm bg-slate-300 dark:bg-slate-600" />
              <div className="h-4 w-32 rounded-sm bg-slate-200 dark:bg-slate-700" />
            </div>
            <div className="h-3.5 w-3/4 rounded-sm bg-slate-200 dark:bg-slate-700" />
          </div>
        </div>
      ) : (
        <div
          key={refreshKey}
          className="animate-slide-in-left px-4 py-3 bg-white dark:bg-[#0F1D36] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[4px_4px_0_#00142F] dark:shadow-[4px_4px_0_#030712] flex items-center gap-3.5"
        >
          <Image
            src="/images/mascots/analyst.png"
            width={48}
            height={48}
            alt="Maskot Warvis"
            className="h-12 w-12 shrink-0 object-contain [image-rendering:pixelated]"
          />
          <div className="min-w-0 flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="shrink-0 px-2.5 py-0.5 bg-[#00142F] dark:bg-[#FFD028] border border-[#00142F] dark:border-[#FFD028] rounded-sm font-headline text-[10px] font-bold uppercase tracking-[0.06em] text-white dark:text-[#00142F]">
                Catatan Kas
              </span>
              <span className="font-headline text-[13px] font-bold text-[#00142F] dark:text-white">
                Ringkasan Arus Kas
              </span>
            </div>
            <p className="font-body text-[13px] font-medium text-[#00142F] dark:text-slate-100 leading-snug">
              {aiAdvice || "Memuat ringkasan arus kas..."}
            </p>
          </div>
        </div>
      )}

      {/* Grafik Arus Kas (Masuk vs Keluar) */}
      <section className={`${NEO_CONTAINER} p-5 flex flex-col gap-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-headline text-[16px] font-bold text-[#0F172A] dark:text-white tracking-tight">
            Grafik Pemasukan &amp; Pengeluaran
          </h2>
          <span className="font-mono text-[11px] font-bold text-[#475569] dark:text-slate-400">
            {cashChartData.length} hari tercatat
          </span>
        </div>
        <div className="h-52 w-full">
          {cashChartData.length === 0 ? (
            <div className="h-full flex items-center justify-center border-2 border-dashed border-light-outline-variant rounded-sm text-[13px] text-[#475569]">
              Belum ada data arus kas pada periode ini.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cashChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fill: "#00142F", fontSize: 11 }} />
                <YAxis
                  tickFormatter={(v) => {
                    const num = Number(v) || 0;
                    if (num === 0) return "0";
                    if (num < 1_000_000) return `${Math.round(num / 1000)}rb`;
                    return `${(num / 1_000_000).toFixed(1)}jt`;
                  }}
                  tick={{ fill: "#00142F", fontSize: 11 }}
                />
                <Tooltip formatter={(value) => formatRp(Number(value))} />
                <Bar dataKey="masuk" name="Pemasukan" fill="#4ADE80" stroke="#00142F" strokeWidth={1.5} radius={[2, 2, 0, 0]} />
                <Bar dataKey="keluar" name="Pengeluaran" fill="#FF6B6B" stroke="#00142F" strokeWidth={1.5} radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      {/* 2-Column Layout (~32% Left Form : ~68% Right History Table) */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,32%)_minmax(0,68%)] gap-6 items-stretch">
        {/* Left Column: Catat Transaksi */}
        <section className={`${NEO_CONTAINER} p-6 flex flex-col gap-5`}>
          <h2 className="font-headline text-[16px] font-bold text-[#0F172A] dark:text-white tracking-tight">
            Catat Transaksi
          </h2>

          {/* Pastel Toggle */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setDirection("in");
                setCategory("penjualan_lain");
              }}
              className={`py-2 px-2 rounded-sm border-2 border-light-primary font-mono text-[12px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all ${
                direction === "in"
                  ? "bg-[#4ADE80] text-[#00142F]"
                  : "bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60"
              }`}
            >
              + Pemasukan
            </button>
            <button
              type="button"
              onClick={() => {
                setDirection("out");
                setCategory("operasional");
              }}
              className={`py-2 px-2 rounded-sm border-2 border-light-primary font-mono text-[12px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all ${
                direction === "out"
                  ? "bg-[#FF6B6B] text-[#00142F]"
                  : "bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60"
              }`}
            >
              - Pengeluaran
            </button>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="font-headline text-[11px] font-bold uppercase tracking-[0.05em] text-[#475569] dark:text-slate-400">
                Kategori
              </label>
              <PixelSelect
                ariaLabel="Kategori"
                value={category}
                onChange={(nextVal) => setCategory(nextVal)}
                options={
                  direction === "in"
                    ? [
                        { value: "penjualan_lain", label: "Penjualan Lainnya" },
                        { value: "modal", label: "Tambah Modal" },
                        { value: "piutang", label: "Pelunasan Piutang" },
                        { value: "lainnya", label: "Pemasukan Lain" },
                      ]
                    : [
                        { value: "operasional", label: "Operasional (Listrik/Air/Sewa)" },
                        { value: "belanja_stok", label: "Belanja Stok / Supplier" },
                        { value: "lainnya", label: "Pengeluaran Lain" },
                      ]
                }
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-headline text-[11px] font-bold uppercase tracking-[0.05em] text-[#475569] dark:text-slate-400">
                Nominal (Rp)
              </label>
              <input
                type="number"
                required
                min={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Contoh: 150000"
                className="w-full px-3 py-2.5 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-white border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] font-mono text-[14px] font-bold tabular-nums outline-none focus:bg-[#FEF9C3]/35 focus:ring-2 focus:ring-[#FDCC22]"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-headline text-[11px] font-bold uppercase tracking-[0.05em] text-[#475569] dark:text-slate-400">
                Keterangan
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Contoh: Bayar token listrik toko"
                className="w-full px-3 py-2.5 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-white border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] font-body text-[14px] font-semibold outline-none focus:bg-[#FEF9C3]/35 focus:ring-2 focus:ring-[#FDCC22]"
              />
            </div>

            {toast && (
              <p
                className={`font-body text-[13px] font-semibold ${
                  toast.type === "ok"
                    ? "text-[#15803D] dark:text-emerald-400"
                    : "text-[#B91C1C] dark:text-red-400"
                }`}
              >
                {toast.text}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full mt-1 py-2.5 bg-[#FACC15] text-black border-2 border-black rounded-sm font-headline text-[14px] font-bold shadow-[3px_3px_0_#000000] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none hover:brightness-95 transition-all disabled:opacity-50"
            >
              {submitting ? "Menyimpan..." : "Simpan Catatan"}
            </button>
          </form>
        </section>

        {/* Right Column: Riwayat Arus Kas */}
        <section className={`${NEO_CONTAINER} overflow-hidden flex flex-col max-h-[520px] lg:max-h-none lg:h-0 lg:min-h-full`}>
          <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] dark:border-slate-800">
            <h2 className="font-headline text-[16px] font-bold text-[#0F172A] dark:text-white tracking-tight">
              Riwayat Arus Kas
            </h2>

            <div className="inline-flex flex-wrap gap-1 p-1 bg-light-surface-container-low dark:bg-[#0B1120] border-2 border-[#00142F] dark:border-slate-500 rounded-md shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712]">
              {(["all", "in", "out"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilterDir(f)}
                  className={`min-h-8 px-3 py-1 rounded-sm font-mono text-[11px] font-bold transition-all ${
                    filterDir === f
                      ? "bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] shadow-[2px_2px_0_#00142F]"
                      : "bg-transparent text-[#00142F] dark:text-slate-200 border-2 border-transparent hover:bg-white/70 dark:hover:bg-slate-800"
                  }`}
                >
                  {f === "all" ? "Semua" : f === "in" ? "Masuk" : "Keluar"}
                </button>
              ))}
            </div>
          </div>

          <div className="px-5 py-3 border-b border-[#E2E8F0] dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30">
            <div className="relative w-full">
              <MaterialIcon name="search" className="material-symbols-outlined absolute left-2.5 top-2 text-light-on-surface-variant text-[18px]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari keterangan atau kategori..."
                className="w-full min-h-9 pl-9 pr-3 py-1.5 bg-white dark:!bg-[#111C35] text-[#00142F] dark:text-[#F8FAFC] placeholder:text-slate-400 border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] font-body text-[12px] focus:outline-none focus:ring-2 focus:ring-[#FDCC22]"
              />
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-[#00142F] dark:bg-[#0B1120] text-white border-b-2 border-[#00142F] dark:border-slate-600">
                <tr>
                  <th className="py-3 px-4 font-headline text-[11px] font-bold uppercase tracking-[0.05em]">
                    Keterangan
                  </th>
                  <th className="py-3 px-4 font-headline text-[11px] font-bold uppercase tracking-[0.05em]">
                    Kategori
                  </th>
                  <th className="py-3 px-4 font-headline text-[11px] font-bold uppercase tracking-[0.05em] text-right">
                    Nominal
                  </th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  [0, 1, 2, 3, 4].map((idx) => (
                    <tr
                      key={idx}
                      className="border-b border-[#E2E8F0] dark:border-slate-800 last:border-b-0 animate-pulse"
                    >
                      <td className="py-3.5 px-4">
                        <div className="h-4 w-48 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                        <div className="h-3 w-28 bg-slate-100 dark:bg-slate-800 rounded-sm mt-1.5" />
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="h-6 w-20 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded-sm ml-auto" />
                      </td>
                    </tr>
                  ))
                ) : filtered.length === 0 ? (
                  <tr>
                    <td
                      colSpan={3}
                      className="py-10 px-4 text-center font-body text-[14px] text-[#64748B] dark:text-slate-400"
                    >
                      Belum ada catatan arus kas.
                    </td>
                  </tr>
                ) : (
                  filtered.map((item) => (
                    <tr
                      key={item.id}
                      className="border-b border-[#E2E8F0] dark:border-slate-800 last:border-b-0 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="font-body text-[14px] font-medium text-[#0F172A] dark:text-slate-100">
                          {item.description}
                        </div>
                        <div className="font-body text-[12px] text-[#64748B] dark:text-slate-400 tabular-nums mt-0.5">
                          {formatDate(item.createdAt)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-sm border-2 border-light-primary font-mono text-[11px] font-bold uppercase tracking-[0.04em] shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] ${getCategoryPillClass(
                            item.refType,
                            item.direction
                          )}`}
                        >
                          {getCategoryLabel(item.refType)}
                        </span>
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right font-body text-[14px] font-bold tabular-nums whitespace-nowrap ${
                          item.direction === "in"
                            ? "text-[#15803D] dark:text-emerald-400"
                            : "text-[#B91C1C] dark:text-red-400"
                        }`}
                      >
                        {item.direction === "in" ? "+" : "-"}
                        {formatRp(item.amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
