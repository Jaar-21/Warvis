"use client";

import React, { useCallback, useEffect, useState } from "react";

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
  return `Rp ${n.toLocaleString("id-ID")}`;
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

export default function KeuanganPage() {
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [aiAdvice, setAiAdvice] = useState("");
  const [entries, setEntries] = useState<CashEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const [direction, setDirection] = useState<"in" | "out">("out");
  const [category, setCategory] = useState("operasional");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [filterDir, setFilterDir] = useState<"all" | "in" | "out">("all");
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState<{ text: string; type: "ok" | "err" } | null>(null);

  const loadData = useCallback(async () => {
    try {
      const res = await fetch("/api/keuangan", { cache: "no-store" });
      if (!res.ok) return;
      const json = await res.json();
      setSummary(json.summary);
      setAiAdvice(json.aiAdvice || "");
      setEntries(json.entries || []);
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

  const filtered = entries.filter((e) => {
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

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-headline text-2xl font-bold text-light-primary dark:text-[#F8FAFC]">
          Keuangan & Arus Kas
        </h1>
        <button
          type="button"
          onClick={() => void loadData()}
          className="px-3 py-1.5 bg-white dark:bg-[#111C35] text-light-primary dark:text-[#F8FAFC] border-2 border-light-primary dark:border-[#334155] rounded-md font-label text-[12px] font-bold pixel-shadow-sm"
        >
          Refresh
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 bg-white dark:bg-[#111C35] border-2 border-light-primary dark:border-[#334155] rounded-md pixel-shadow-sm">
          <p className="font-mono text-[10px] uppercase text-light-on-surface-variant dark:text-[#94A3B8]">
            Total Pemasukan
          </p>
          <p className="font-headline text-xl font-bold text-success mt-1">
            {loading ? "..." : formatRp(summary?.totalIn ?? 0)}
          </p>
          <p className="font-mono text-[10px] text-light-on-surface-variant dark:text-[#94A3B8] mt-1">
            Hari ini: {formatRp(summary?.todayIn ?? 0)}
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-[#111C35] border-2 border-light-primary dark:border-[#334155] rounded-md pixel-shadow-sm">
          <p className="font-mono text-[10px] uppercase text-light-on-surface-variant dark:text-[#94A3B8]">
            Total Pengeluaran
          </p>
          <p className="font-headline text-xl font-bold text-light-error mt-1">
            {loading ? "..." : formatRp(summary?.totalOut ?? 0)}
          </p>
          <p className="font-mono text-[10px] text-light-on-surface-variant dark:text-[#94A3B8] mt-1">
            Hari ini: {formatRp(summary?.todayOut ?? 0)}
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-[#111C35] border-2 border-light-primary dark:border-[#334155] rounded-md pixel-shadow-sm">
          <p className="font-mono text-[10px] uppercase text-light-on-surface-variant dark:text-[#94A3B8]">
            Arus Kas Bersih
          </p>
          <p className="font-headline text-xl font-bold text-light-primary dark:text-[#FACC15] mt-1">
            {loading ? "..." : formatRp(summary?.netCashflow ?? 0)}
          </p>
          <p className="font-mono text-[10px] text-light-on-surface-variant dark:text-[#94A3B8] mt-1">
            Rasio keluar: {summary?.expenseRatio ?? 0}%
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-[#111C35] border-2 border-light-primary dark:border-[#334155] rounded-md pixel-shadow-sm">
          <p className="font-mono text-[10px] uppercase text-light-on-surface-variant dark:text-[#94A3B8]">
            Estimasi Laba Kotor
          </p>
          <p className="font-headline text-xl font-bold text-light-primary dark:text-[#F8FAFC] mt-1">
            {loading ? "..." : formatRp(summary?.estimatedProfit ?? 0)}
          </p>
          <p className="font-mono text-[10px] text-light-on-surface-variant dark:text-[#94A3B8] mt-1">
            Anggaran Restock AI: {formatRp(summary?.safeRestockBudget ?? 0)}
          </p>
        </div>
      </div>

      {/* AI Keuangan Insight */}
      <div className="p-4 bg-light-primary text-white border-2 border-light-primary rounded-md pixel-shadow-sm flex items-center gap-3.5">
        <img
          src="/images/mascots/analyst.png"
          alt="AI Keuangan"
          className="w-12 h-12 object-contain shrink-0"
          style={{ imageRendering: "pixelated" }}
        />
        <div className="min-w-0">
          <p className="font-label text-[11px] font-bold text-light-secondary-container uppercase">
            Analisis Keuangan AI (Dasar Keputusan Restock & Promo)
          </p>
          <p className="font-body text-[13px] text-white mt-0.5 leading-snug">
            {aiAdvice || "Memuat analisis arus kas..."}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {/* Form Catat Pemasukan / Pengeluaran */}
        <form
          onSubmit={handleSubmit}
          className="p-4 bg-white dark:bg-[#111C35] border-2 border-light-primary dark:border-[#334155] rounded-md pixel-shadow-sm flex flex-col gap-3"
        >
          <h2 className="font-headline text-base font-bold text-light-primary dark:text-[#F8FAFC]">
            Catat Arus Kas
          </h2>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setDirection("in");
                setCategory("penjualan_lain");
              }}
              className={`py-2 border-2 rounded-md font-label text-[12px] font-bold ${
                direction === "in"
                  ? "bg-success-container text-on-success-container border-success"
                  : "bg-white dark:bg-[#0B1120] text-light-primary dark:text-[#94A3B8] border-light-primary dark:border-[#334155]"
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
              className={`py-2 border-2 rounded-md font-label text-[12px] font-bold ${
                direction === "out"
                  ? "bg-light-error-container text-light-on-error-container border-light-error"
                  : "bg-white dark:bg-[#0B1120] text-light-primary dark:text-[#94A3B8] border-light-primary dark:border-[#334155]"
              }`}
            >
              - Pengeluaran
            </button>
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-label text-[11px] font-bold text-light-primary dark:text-[#CBD5E1]">
              Kategori
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-2.5 py-2 bg-white dark:bg-[#0B1120] text-light-primary dark:text-[#F8FAFC] border-2 border-light-primary dark:border-[#334155] rounded-md font-body text-[12px]"
            >
              {direction === "in" ? (
                <>
                  <option value="penjualan_lain">Penjualan Lainnya</option>
                  <option value="modal">Tambah Modal</option>
                  <option value="piutang">Pelunasan Piutang</option>
                  <option value="lainnya">Pemasukan Lain</option>
                </>
              ) : (
                <>
                  <option value="operasional">Operasional (Listrik/Air/Sewa)</option>
                  <option value="gaji">Gaji Karyawan</option>
                  <option value="belanja_stok">Belanja Stok / Supplier</option>
                  <option value="lainnya">Pengeluaran Lain</option>
                </>
              )}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-label text-[11px] font-bold text-light-primary dark:text-[#CBD5E1]">
              Nominal (Rp)
            </label>
            <input
              type="number"
              required
              min={1}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Contoh: 150000"
              className="px-2.5 py-2 bg-white dark:bg-[#0B1120] text-light-primary dark:text-[#F8FAFC] border-2 border-light-primary dark:border-[#334155] rounded-md font-mono text-[12px]"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-label text-[11px] font-bold text-light-primary dark:text-[#CBD5E1]">
              Keterangan
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Contoh: Bayar token listrik toko"
              className="px-2.5 py-2 bg-white dark:bg-[#0B1120] text-light-primary dark:text-[#F8FAFC] border-2 border-light-primary dark:border-[#334155] rounded-md font-body text-[12px]"
            />
          </div>

          {toast && (
            <p
              className={`font-mono text-[11px] font-bold ${
                toast.type === "ok" ? "text-success" : "text-light-error"
              }`}
            >
              {toast.text}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-label text-[12px] font-bold pixel-shadow-sm disabled:opacity-50"
          >
            {submitting ? "Menyimpan..." : "Simpan Catatan"}
          </button>
        </form>

        {/* Riwayat Arus Kas */}
        <div className="lg:col-span-2 p-4 bg-white dark:bg-[#111C35] border-2 border-light-primary dark:border-[#334155] rounded-md pixel-shadow-sm flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-headline text-base font-bold text-light-primary dark:text-[#F8FAFC]">
              Riwayat Pemasukan & Pengeluaran
            </h2>
            <div className="flex gap-1.5">
              {(["all", "in", "out"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilterDir(f)}
                  className={`px-2.5 py-1 border-2 rounded-sm font-mono text-[10px] font-bold ${
                    filterDir === f
                      ? "bg-light-secondary-container text-light-on-secondary-container border-light-primary"
                      : "bg-white dark:bg-[#0B1120] text-light-primary dark:text-[#94A3B8] border-light-primary dark:border-[#334155]"
                  }`}
                >
                  {f === "all" ? "Semua" : f === "in" ? "Masuk" : "Keluar"}
                </button>
              ))}
            </div>
          </div>

          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari keterangan atau kategori..."
            className="px-3 py-1.5 bg-white dark:bg-[#0B1120] text-light-primary dark:text-[#F8FAFC] border-2 border-light-primary dark:border-[#334155] rounded-md font-body text-[12px]"
          />

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b-2 border-light-primary dark:border-[#334155] font-mono text-[10px] uppercase text-light-on-surface-variant dark:text-[#94A3B8]">
                  <th className="py-2 pr-3">Tanggal</th>
                  <th className="py-2 pr-3">Keterangan</th>
                  <th className="py-2 pr-3">Kategori</th>
                  <th className="py-2 text-right">Nominal</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="py-6 text-center font-body text-[12px] text-light-on-surface-variant dark:text-[#94A3B8]"
                    >
                      Belum ada catatan arus kas.
                    </td>
                  </tr>
                ) : (
                  filtered.map((item) => (
                    <tr
                      key={item.id}
                      className="border-b border-light-outline-variant/40 dark:border-[#334155]/60 font-body text-[12px]"
                    >
                      <td className="py-2 pr-3 font-mono text-[10px] whitespace-nowrap text-light-on-surface-variant dark:text-[#94A3B8]">
                        {formatDate(item.createdAt)}
                      </td>
                      <td className="py-2 pr-3 font-medium text-light-primary dark:text-[#F8FAFC]">
                        {item.description}
                      </td>
                      <td className="py-2 pr-3 font-mono text-[10px] uppercase text-light-on-surface-variant dark:text-[#94A3B8]">
                        {item.refType || "umum"}
                      </td>
                      <td
                        className={`py-2 text-right font-mono font-bold whitespace-nowrap ${
                          item.direction === "in" ? "text-success" : "text-light-error"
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
        </div>
      </div>
    </div>
  );
}
