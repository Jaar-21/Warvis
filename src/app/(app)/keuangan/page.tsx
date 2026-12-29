"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { Modal, PageHeader } from "@/components/ui";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";
import { PixelDateRangeBar, type DateRangePreset } from "@/components/ui/PixelDateRangeBar";
import { PixelSelect } from "@/components/ui/PixelSelect";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { parseStrictRupiahInteger } from "@/lib/utils";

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

const MAX_FINANCE_AMOUNT = 50_000_000;

const CATEGORY_LABELS: Record<string, string> = {
  transaction: "Penjualan",
  purchase_order: "Belanja PO",
  penjualan_lain: "Penjualan Lain",
  belanja_stok: "Belanja Stok",
  piutang: "Piutang",
  operasional: "Operasional",
  modal: "Modal",
  gaji: "Gaji",
  lainnya: "Lainnya",
  umum: "Umum",
};

const IN_CATEGORIES = [
  { value: "penjualan_lain", label: "Penjualan Lainnya" },
  { value: "modal", label: "Tambah Modal" },
  { value: "piutang", label: "Pelunasan Piutang" },
  { value: "lainnya", label: "Pemasukan Lain" },
];

const OUT_CATEGORIES = [
  { value: "operasional", label: "Operasional (Listrik/Air/Sewa)" },
  { value: "belanja_stok", label: "Belanja Stok / Supplier" },
  { value: "lainnya", label: "Pengeluaran Lain" },
];

function validateFinanceForm(amountRaw: string, descriptionRaw: string) {
  const errors: { amount?: string; description?: string } = {};
  const parsed = parseStrictRupiahInteger(amountRaw);
  let parsedAmount = 0;

  if (!parsed.ok) {
    if (parsed.reason === "empty") {
      errors.amount = "Nominal wajib diisi.";
    } else if (parsed.reason === "decimal") {
      errors.amount = "Nominal harus berupa bilangan bulat rupiah (tanpa desimal).";
    } else {
      errors.amount = "Nominal harus berupa angka yang valid.";
    }
  } else if (parsed.value < 0) {
    errors.amount = "Nominal tidak boleh negatif.";
  } else if (parsed.value === 0) {
    errors.amount = "Nominal harus lebih dari Rp0.";
  } else if (parsed.value > MAX_FINANCE_AMOUNT) {
    errors.amount = "Nominal maksimal Rp50.000.000.";
  } else {
    parsedAmount = parsed.value;
  }

  const trimmedDesc = descriptionRaw.trim();
  if (!trimmedDesc) {
    errors.description = "Keterangan wajib diisi.";
  } else if (trimmedDesc.length < 2) {
    errors.description = "Keterangan minimal 2 karakter.";
  } else if (trimmedDesc.length > 200) {
    errors.description = "Keterangan maksimal 200 karakter.";
  }

  return { errors, parsedAmount, trimmedDesc };
}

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
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const amountInputRef = useRef<HTMLInputElement | null>(null);

  const [direction, setDirection] = useState<"in" | "out">("out");
  const [category, setCategory] = useState("operasional");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [formErrors, setFormErrors] = useState<{ amount?: string; description?: string }>({});
  const [submitting, setSubmitting] = useState(false);

  // Edit & Delete state
  const [editTarget, setEditTarget] = useState<CashEntry | null>(null);
  const [editDirection, setEditDirection] = useState<"in" | "out">("out");
  const [editCategory, setEditCategory] = useState("operasional");
  const [editAmount, setEditAmount] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editErrors, setEditErrors] = useState<{ amount?: string; description?: string; general?: string }>({});
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<CashEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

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

  const loadData = useCallback(async (withMinDelay = false, silent = false) => {
    try {
      if (!silent) {
        setLoading(true);
        setLoadError(null);
      }
      const fetchPromise = fetch(`/api/keuangan?t=${Date.now()}`, { cache: "no-store" });
      const delayPromise = withMinDelay
        ? new Promise((resolve) => setTimeout(resolve, 50))
        : Promise.resolve();
      const [res] = await Promise.all([fetchPromise, delayPromise]);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Gagal memuat data keuangan.");
      }
      setSummary(json.summary);
      setAiAdvice(json.aiAdvice || "");
      setEntries(json.entries || []);
      setLoadError(null);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      const msg = err instanceof Error ? err.message : "Gagal memuat data keuangan.";
      setLoadError(msg);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const res = await fetch(`/api/keuangan?t=${Date.now()}`, { cache: "no-store" });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json.error || "Gagal memuat data keuangan.");
        }
        if (!active) return;
        setSummary(json.summary);
        setAiAdvice(json.aiAdvice || "");
        setEntries(json.entries || []);
        setLoadError(null);
        setRefreshKey((k) => k + 1);
      } catch (err) {
        if (!active) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setLoadError(err instanceof Error ? err.message : "Gagal memuat data keuangan.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { errors, parsedAmount, trimmedDesc } = validateFinanceForm(amount, description);
    setFormErrors(errors);
    if (errors.amount || errors.description) {
      setToast(null);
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
          amount: parsedAmount,
          description: trimmedDesc,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (json.field === "amount" || json.field === "description") {
          setFormErrors({ [json.field]: json.error || "Data tidak valid." });
        }
        throw new Error(json.error || "Gagal menyimpan catatan.");
      }
      if (json.entry) {
        setEntries((prev) => [json.entry as CashEntry, ...prev]);
      }
      setAmount("");
      setDescription("");
      setFormErrors({});
      setToast({
        text: `${direction === "in" ? "Pemasukan" : "Pengeluaran"} berhasil dicatat.`,
        type: "ok",
      });
      await loadData(false, true);
    } catch (err) {
      setToast({
        text: err instanceof Error ? err.message : "Gagal menyimpan.",
        type: "err",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (entry: CashEntry) => {
    const dir = entry.direction === "in" ? "in" : "out";
    const allowedCats = (dir === "in" ? IN_CATEGORIES : OUT_CATEGORIES).map((c) => c.value);
    const existingCat = (entry.refType || "").toLowerCase();
    setEditTarget(entry);
    setEditDirection(dir);
    setEditCategory(allowedCats.includes(existingCat) ? existingCat : "lainnya");
    setEditAmount(String(entry.amount));
    setEditDescription(entry.description);
    setEditErrors({});
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    const { errors, parsedAmount, trimmedDesc } = validateFinanceForm(editAmount, editDescription);
    if (errors.amount || errors.description) {
      setEditErrors(errors);
      return;
    }

    setSavingEdit(true);
    setEditErrors({});
    try {
      const res = await fetch("/api/keuangan", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editTarget.id,
          direction: editDirection,
          category: editCategory,
          amount: parsedAmount,
          description: trimmedDesc,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (json.field === "amount" || json.field === "description") {
          setEditErrors({ [json.field]: json.error || "Data tidak valid." });
        } else {
          setEditErrors({ general: json.error || "Gagal memperbarui catatan." });
        }
        return;
      }
      if (json.entry) {
        setEntries((prev) =>
          prev.map((item) => (item.id === editTarget.id ? (json.entry as CashEntry) : item))
        );
      }
      setEditTarget(null);
      setToast({ text: "Catatan keuangan berhasil diperbarui.", type: "ok" });
      await loadData(false, true);
    } catch (err) {
      setEditErrors({
        general: err instanceof Error ? err.message : "Gagal memperbarui catatan.",
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setToast(null);
    try {
      const res = await fetch(`/api/keuangan?id=${encodeURIComponent(deleteTarget.id)}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Gagal menghapus catatan keuangan.");
      }
      const deletedId = deleteTarget.id;
      setEntries((prev) => prev.filter((item) => item.id !== deletedId));
      setDeleteTarget(null);
      setToast({ text: "Catatan keuangan berhasil dihapus.", type: "ok" });
      await loadData(false, true);
    } catch (err) {
      setToast({
        text: err instanceof Error ? err.message : "Gagal menghapus catatan keuangan.",
        type: "err",
      });
    } finally {
      setDeleting(false);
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

  const { displayIn, displayOut, displayNet, displayRatio, displayTodayIn, displayTodayOut, periodLabel } = useMemo(() => {
    const todayPrefix = new Date().toISOString().slice(0, 10);
    let totalIn = 0;
    let totalOut = 0;
    let todayIn = 0;
    let todayOut = 0;
    for (const e of periodEntries) {
      if (e.direction === "in") {
        totalIn += e.amount;
        if (e.createdAt.startsWith(todayPrefix)) todayIn += e.amount;
      } else {
        totalOut += e.amount;
        if (e.createdAt.startsWith(todayPrefix)) todayOut += e.amount;
      }
    }
    const net = totalIn - totalOut;
    const ratio = totalIn > 0 ? Math.round((totalOut / totalIn) * 100) : totalOut > 0 ? 100 : 0;
    const label =
      period === "all"
        ? null
        : period === "7d"
        ? "7 Hari Terakhir"
        : period === "30d"
        ? "30 Hari Terakhir"
        : `${startDate} s/d ${endDate}`;
    return {
      displayIn: totalIn,
      displayOut: totalOut,
      displayNet: net,
      displayRatio: ratio,
      displayTodayIn: todayIn,
      displayTodayOut: todayOut,
      periodLabel: label,
    };
  }, [period, periodEntries, startDate, endDate]);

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

      {/* Error Banner with Retry */}
      {loadError && !loading && (
        <div
          role="alert"
          className="px-4 py-3.5 bg-[#FEF2F2] dark:bg-red-950/40 text-[#991B1B] dark:text-red-200 border-2 border-[#00142F] dark:border-red-500 rounded-sm shadow-[4px_4px_0_#00142F] dark:shadow-[4px_4px_0_#030712] flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 font-body text-[13px] font-semibold">
            <MaterialIcon name="error" className="material-symbols-outlined text-[18px]" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadData(true)}
            className="px-3.5 py-1.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#00142F] hover:brightness-95 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
          >
            Coba lagi
          </button>
        </div>
      )}

      {/* 4 Primary KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {loading || (loadError && !summary) ? (
          [0, 1, 2, 3].map((idx) => (
            <article key={idx} className={`${NEO_CONTAINER} p-5 flex flex-col gap-2.5 ${loading ? "animate-pulse" : "opacity-60"}`}>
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
                {periodLabel ? `Periode: ${periodLabel}` : `Hari ini: ${formatRp(displayTodayIn)}`}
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
                {periodLabel ? `Periode: ${periodLabel}` : `Hari ini: ${formatRp(displayTodayOut)}`}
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
                <AnimatedNumber value={Math.max(0, Math.round(displayNet * 0.6))} format={(n) => formatRp(Math.round(n))} />
              </p>
              <span className="font-body text-[12px] text-[#475569] dark:text-slate-400 tabular-nums">
                Omzet: <AnimatedNumber value={summary?.totalOmzet ?? 0} format={(n) => formatRp(Math.round(n))} /> · Laba kotor: {formatRp(summary?.estimatedProfit ?? 0)}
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
            <p className="font-mono text-[10px] text-[#475569] dark:text-slate-400">
              Cakupan kas: mencatat penjualan kasir &amp; input kas manual. Pembelian barang masuk manual &amp; barang rusak tercatat sebagai mutasi stok (catat sebagai Pengeluaran bila memotong kas).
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
          {loading ? (
            <div className="h-full flex items-end justify-around gap-3 px-4 pb-3 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-sm animate-pulse">
              {[45, 72, 38, 86, 55, 68, 42].map((h, i) => (
                <div
                  key={i}
                  style={{ height: `${h}%` }}
                  className="flex-1 max-w-[40px] bg-slate-200 dark:bg-slate-700 rounded-t-sm"
                />
              ))}
            </div>
          ) : cashChartData.length === 0 ? (
            <div className="h-full flex items-center justify-center border-2 border-dashed border-light-outline-variant rounded-sm text-[13px] text-[#475569] dark:text-slate-400">
              {loadError ? "Grafik belum bisa dimuat." : "Belum ada data arus kas pada periode ini."}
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

          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="font-headline text-[11px] font-bold uppercase tracking-[0.05em] text-[#475569] dark:text-slate-400">
                Kategori
              </label>
              <PixelSelect
                ariaLabel="Kategori"
                value={category}
                onChange={(nextVal) => setCategory(nextVal)}
                options={direction === "in" ? IN_CATEGORIES : OUT_CATEGORIES}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="keuangan-amount"
                className="font-headline text-[11px] font-bold uppercase tracking-[0.05em] text-[#475569] dark:text-slate-400"
              >
                Nominal (Rp)
              </label>
              <input
                ref={amountInputRef}
                id="keuangan-amount"
                type="text"
                inputMode="numeric"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  if (formErrors.amount) setFormErrors((prev) => ({ ...prev, amount: undefined }));
                }}
                placeholder="Contoh: 150000"
                aria-invalid={Boolean(formErrors.amount)}
                className={`w-full px-3 py-2.5 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-white border-2 rounded-sm shadow-[2px_2px_0_#00142F] font-mono text-[14px] font-bold tabular-nums outline-none focus:bg-[#FEF9C3]/35 focus:ring-2 ${
                  formErrors.amount
                    ? "border-[#DC2626] focus:ring-[#DC2626]"
                    : "border-[#00142F] dark:border-slate-500 focus:ring-[#FDCC22]"
                }`}
              />
              {formErrors.amount && (
                <p role="alert" className="font-body text-[12px] font-semibold text-[#B91C1C] dark:text-red-400">
                  {formErrors.amount}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="keuangan-description"
                className="font-headline text-[11px] font-bold uppercase tracking-[0.05em] text-[#475569] dark:text-slate-400"
              >
                Keterangan
              </label>
              <input
                id="keuangan-description"
                type="text"
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  if (formErrors.description) setFormErrors((prev) => ({ ...prev, description: undefined }));
                }}
                placeholder="Contoh: Bayar token listrik toko"
                aria-invalid={Boolean(formErrors.description)}
                className={`w-full px-3 py-2.5 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-white border-2 rounded-sm shadow-[2px_2px_0_#00142F] font-body text-[14px] font-semibold outline-none focus:bg-[#FEF9C3]/35 focus:ring-2 ${
                  formErrors.description
                    ? "border-[#DC2626] focus:ring-[#DC2626]"
                    : "border-[#00142F] dark:border-slate-500 focus:ring-[#FDCC22]"
                }`}
              />
              {formErrors.description && (
                <p role="alert" className="font-body text-[12px] font-semibold text-[#B91C1C] dark:text-red-400">
                  {formErrors.description}
                </p>
              )}
            </div>

            {toast && (
              <p
                role="status"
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
              className="w-full mt-1 py-2.5 inline-flex items-center justify-center gap-2 bg-[#FACC15] text-black border-2 border-black rounded-sm font-headline text-[14px] font-bold shadow-[3px_3px_0_#000000] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none hover:brightness-95 transition-all disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              {submitting && (
                <MaterialIcon name="progress_activity" className="text-[16px] animate-spin" />
              )}
              <span>{submitting ? "Menyimpan..." : "Simpan Catatan"}</span>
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
                  <th className="py-3 px-4 font-headline text-[11px] font-bold uppercase tracking-[0.05em] text-right">
                    Aksi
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
                      <td className="py-3.5 px-4">
                        <div className="h-7 w-20 bg-slate-200 dark:bg-slate-700 rounded-sm ml-auto" />
                      </td>
                    </tr>
                  ))
                ) : loadError && entries.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 px-4 text-center">
                      <div className="flex flex-col items-center gap-2.5">
                        <p className="font-body text-[14px] font-semibold text-[#B91C1C] dark:text-red-400">
                          {loadError}
                        </p>
                        <button
                          type="button"
                          onClick={() => void loadData(true)}
                          className="px-3.5 py-1.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#00142F] cursor-pointer"
                        >
                          Coba lagi
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="py-10 px-4 text-center font-body text-[14px] text-[#64748B] dark:text-slate-400"
                    >
                      <div className="flex flex-col items-center gap-2.5">
                        <span>
                          {entries.length === 0
                            ? "Belum ada catatan arus kas."
                            : "Tidak ada catatan yang cocok dengan filter."}
                        </span>
                        {entries.length === 0 ? (
                          <button
                            type="button"
                            onClick={() => amountInputRef.current?.focus()}
                            className="px-3.5 py-1.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#00142F] cursor-pointer"
                          >
                            + Catat Transaksi
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setFilterDir("all");
                              setSearch("");
                              setPeriod("all");
                            }}
                            className="px-3.5 py-1.5 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-100 border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#00142F] cursor-pointer"
                          >
                            Reset Filter
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  filtered.map((item) => {
                    const isAutoTx = (item.refType || "").toLowerCase() === "transaction";
                    return (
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
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          {isAutoTx ? (
                            <span className="font-mono text-[10px] font-bold uppercase text-slate-400 dark:text-slate-500">
                              Otomatis
                            </span>
                          ) : (
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditModal(item)}
                                aria-label={`Edit ${item.description}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-100 border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] hover:bg-[#FEF9C3] hover:text-[#00142F] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                              >
                                <MaterialIcon name="edit" className="text-[13px]" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(item)}
                                aria-label={`Hapus ${item.description}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#DC2626] text-white border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] hover:bg-[#B91C1C] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                              >
                                <MaterialIcon name="delete" className="text-[13px]" />
                                <span>Hapus</span>
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Edit Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => {
          if (!savingEdit) setEditTarget(null);
        }}
        title="Edit Catatan Keuangan"
        description="Perbarui rincian pemasukan atau pengeluaran manual."
        className="sm:max-w-md"
      >
        <form onSubmit={handleSaveEdit} noValidate className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={savingEdit}
              onClick={() => {
                setEditDirection("in");
                setEditCategory("penjualan_lain");
              }}
              className={`py-2 px-2 rounded-sm border-2 border-light-primary font-mono text-[12px] font-bold shadow-[2px_2px_0_#00142F] transition-all cursor-pointer disabled:opacity-60 ${
                editDirection === "in"
                  ? "bg-[#4ADE80] text-[#00142F]"
                  : "bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60"
              }`}
            >
              + Pemasukan
            </button>
            <button
              type="button"
              disabled={savingEdit}
              onClick={() => {
                setEditDirection("out");
                setEditCategory("operasional");
              }}
              className={`py-2 px-2 rounded-sm border-2 border-light-primary font-mono text-[12px] font-bold shadow-[2px_2px_0_#00142F] transition-all cursor-pointer disabled:opacity-60 ${
                editDirection === "out"
                  ? "bg-[#FF6B6B] text-[#00142F]"
                  : "bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60"
              }`}
            >
              - Pengeluaran
            </button>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-headline text-[11px] font-bold uppercase tracking-[0.05em] text-[#475569] dark:text-slate-400">
              Kategori
            </label>
            <PixelSelect
              ariaLabel="Kategori edit"
              value={editCategory}
              disabled={savingEdit}
              onChange={(nextVal) => setEditCategory(nextVal)}
              options={editDirection === "in" ? IN_CATEGORIES : OUT_CATEGORIES}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="keuangan-edit-amount"
              className="font-headline text-[11px] font-bold uppercase tracking-[0.05em] text-[#475569] dark:text-slate-400"
            >
              Nominal (Rp)
            </label>
            <input
              id="keuangan-edit-amount"
              type="text"
              inputMode="numeric"
              disabled={savingEdit}
              value={editAmount}
              onChange={(e) => {
                setEditAmount(e.target.value);
                if (editErrors.amount) setEditErrors((prev) => ({ ...prev, amount: undefined }));
              }}
              aria-invalid={Boolean(editErrors.amount)}
              className={`w-full px-3 py-2.5 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-white border-2 rounded-sm shadow-[2px_2px_0_#00142F] font-mono text-[14px] font-bold tabular-nums outline-none focus:ring-2 ${
                editErrors.amount
                  ? "border-[#DC2626] focus:ring-[#DC2626]"
                  : "border-[#00142F] dark:border-slate-500 focus:ring-[#FDCC22]"
              }`}
            />
            {editErrors.amount && (
              <p role="alert" className="font-body text-[12px] font-semibold text-[#B91C1C] dark:text-red-400">
                {editErrors.amount}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="keuangan-edit-description"
              className="font-headline text-[11px] font-bold uppercase tracking-[0.05em] text-[#475569] dark:text-slate-400"
            >
              Keterangan
            </label>
            <input
              id="keuangan-edit-description"
              type="text"
              disabled={savingEdit}
              value={editDescription}
              onChange={(e) => {
                setEditDescription(e.target.value);
                if (editErrors.description) setEditErrors((prev) => ({ ...prev, description: undefined }));
              }}
              aria-invalid={Boolean(editErrors.description)}
              className={`w-full px-3 py-2.5 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-white border-2 rounded-sm shadow-[2px_2px_0_#00142F] font-body text-[14px] font-semibold outline-none focus:ring-2 ${
                editErrors.description
                  ? "border-[#DC2626] focus:ring-[#DC2626]"
                  : "border-[#00142F] dark:border-slate-500 focus:ring-[#FDCC22]"
              }`}
            />
            {editErrors.description && (
              <p role="alert" className="font-body text-[12px] font-semibold text-[#B91C1C] dark:text-red-400">
                {editErrors.description}
              </p>
            )}
          </div>

          {editErrors.general && (
            <p role="alert" className="font-body text-[12px] font-semibold text-[#B91C1C] dark:text-red-400">
              {editErrors.general}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={savingEdit}
              onClick={() => setEditTarget(null)}
              className="px-4 py-2 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] font-headline text-[12px] font-bold hover:bg-[#FEF9C3] cursor-pointer disabled:opacity-60"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm shadow-[3px_3px_0_#00142F] font-headline text-[12px] font-extrabold hover:brightness-95 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {savingEdit && (
                <MaterialIcon name="progress_activity" className="text-[15px] animate-spin" />
              )}
              <span>{savingEdit ? "Menyimpan..." : "Simpan Perubahan"}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        title="Hapus Catatan Keuangan"
        description="Catatan yang dihapus tidak bisa dikembalikan."
        className="sm:max-w-md"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="px-4 py-2 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] font-headline text-[12px] font-bold hover:bg-[#FEF9C3] cursor-pointer disabled:opacity-60"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleConfirmDelete()}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#DC2626] text-white border-2 border-[#00142F] rounded-sm shadow-[3px_3px_0_#00142F] font-headline text-[12px] font-extrabold hover:bg-[#B91C1C] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {deleting && (
                <MaterialIcon name="progress_activity" className="text-[15px] animate-spin" />
              )}
              <span>{deleting ? "Menghapus..." : "Ya, Hapus"}</span>
            </button>
          </div>
        }
      >
        <div className="p-3.5 bg-[#FEF2F2] dark:bg-red-950/30 border-2 border-[#00142F] dark:border-red-500/70 rounded-sm shadow-[3px_3px_0_#00142F] flex flex-col gap-2">
          <p className="font-body text-[13px] text-[#00142F] dark:text-slate-100 leading-relaxed">
            Yakin ingin menghapus catatan{" "}
            <strong className="font-headline">{deleteTarget?.description}</strong> sebesar{" "}
            <strong className="font-mono tabular-nums">
              {deleteTarget ? formatRp(deleteTarget.amount) : ""}
            </strong>
            ?
          </p>
        </div>
      </Modal>
    </div>
  );
}
