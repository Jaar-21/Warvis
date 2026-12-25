"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Card, PageHeader, StatusBadge } from "@/components/ui";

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
    <div className="flex flex-col gap-6 pb-8">
      <PageHeader
        title="Keuangan"
        actions={
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex min-h-10 items-center px-3.5 py-1.5 bg-white dark:bg-[#111C35] text-light-primary dark:text-[#F8FAFC] border-[1.5px] border-light-primary dark:border-[#334155] rounded-md font-label text-[12px] font-bold pixel-shadow-sm"
          >
            Refresh
          </button>
        }
      />

      {/* Summary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 flex flex-col justify-between gap-1.5">
          <span className="font-label text-[11px] font-bold text-light-on-surface-variant">
            Pemasukan
          </span>
          <p className="font-headline text-2xl font-extrabold text-success tabular-nums">
            {loading ? "..." : formatRp(summary?.totalIn ?? 0)}
          </p>
          <span className="font-mono text-[10px] text-light-on-surface-variant">
            Hari ini: {formatRp(summary?.todayIn ?? 0)}
          </span>
        </Card>

        <Card className="p-4 flex flex-col justify-between gap-1.5">
          <span className="font-label text-[11px] font-bold text-light-on-surface-variant">
            Pengeluaran
          </span>
          <p className="font-headline text-2xl font-extrabold text-light-error tabular-nums">
            {loading ? "..." : formatRp(summary?.totalOut ?? 0)}
          </p>
          <span className="font-mono text-[10px] text-light-on-surface-variant">
            Hari ini: {formatRp(summary?.todayOut ?? 0)}
          </span>
        </Card>

        <Card className="p-4 flex flex-col justify-between gap-1.5">
          <span className="font-label text-[11px] font-bold text-light-on-surface-variant">
            Kas Bersih
          </span>
          <p className="font-headline text-2xl font-extrabold text-light-primary tabular-nums">
            {loading ? "..." : formatRp(summary?.netCashflow ?? 0)}
          </p>
          <span className="font-mono text-[10px] text-light-on-surface-variant">
            Rasio keluar: {summary?.expenseRatio ?? 0}%
          </span>
        </Card>

        <Card className="p-4 flex flex-col justify-between gap-1.5">
          <span className="font-label text-[11px] font-bold text-light-on-surface-variant">
            Anggaran Restock AI
          </span>
          <p className="font-headline text-2xl font-extrabold text-light-primary tabular-nums">
            {loading ? "..." : formatRp(summary?.safeRestockBudget ?? 0)}
          </p>
          <span className="font-mono text-[10px] text-light-on-surface-variant">
            Omzet: {formatRp(summary?.totalOmzet ?? 0)}
          </span>
        </Card>
      </section>

      {/* AI Insight Banner */}
      <Card className="p-4 flex items-center gap-3.5">
        <img
          src="/images/mascots/analyst.png"
          alt="AI Keuangan"
          className="w-12 h-12 object-contain shrink-0"
          style={{ imageRendering: "pixelated" }}
        />
        <div className="min-w-0 flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <StatusBadge variant="primary">CATATAN KAS</StatusBadge>
            <span className="font-headline text-[13px] font-bold text-light-primary">
              Ringkasan Arus Kas
            </span>
          </div>
          <p className="font-body text-[13px] text-light-on-surface leading-snug">
            {aiAdvice || "Memuat analisis arus kas..."}
          </p>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form Catat Pemasukan / Pengeluaran */}
        <section className="lg:col-span-5 bg-white dark:bg-[#111C35] border-[1.5px] border-light-primary rounded-md pixel-shadow-sm overflow-hidden">
          <div className="p-3 bg-light-surface-container-low border-b-2 border-light-primary flex gap-2">
            <button
              type="button"
              onClick={() => {
                setDirection("in");
                setCategory("penjualan_lain");
              }}
              className={`flex-1 py-1.5 border-2 border-light-primary rounded-md font-label text-[12px] font-bold ${
                direction === "in"
                  ? "bg-light-primary text-light-secondary-container"
                  : "bg-white dark:bg-[#0B1120] text-light-primary dark:text-[#F8FAFC]"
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
              className={`flex-1 py-1.5 border-2 border-light-primary rounded-md font-label text-[12px] font-bold ${
                direction === "out"
                  ? "bg-light-primary text-light-secondary-container"
                  : "bg-white dark:bg-[#0B1120] text-light-primary dark:text-[#F8FAFC]"
              }`}
            >
              - Pengeluaran
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-4 flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <label className="font-label text-[11px] font-bold text-light-primary">
                Kategori
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="px-3 py-2 bg-white dark:bg-[#0B1120] text-light-primary border-[1.5px] border-light-primary rounded-md font-body text-[12px]"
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
              <label className="font-label text-[11px] font-bold text-light-primary">
                Nominal (Rp)
              </label>
              <input
                type="number"
                required
                min={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Contoh: 150000"
                className="px-3 py-2 bg-white dark:bg-[#0B1120] text-light-primary border-[1.5px] border-light-primary rounded-md font-mono text-[12px]"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="font-label text-[11px] font-bold text-light-primary">
                Keterangan
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Contoh: Bayar token listrik toko"
                className="px-3 py-2 bg-white dark:bg-[#0B1120] text-light-primary border-[1.5px] border-light-primary rounded-md font-body text-[12px]"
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
              className="w-full py-2.5 bg-light-secondary-container text-light-on-secondary-container border-[1.5px] border-light-primary rounded-md font-label text-[12px] font-bold pixel-shadow-sm hover:bg-dark-secondary disabled:opacity-50"
            >
              {submitting ? "Menyimpan..." : "Simpan Catatan"}
            </button>
          </form>
        </section>

        {/* Riwayat Arus Kas */}
        <section className="lg:col-span-7 bg-white dark:bg-[#111C35] border-[1.5px] border-light-primary rounded-md pixel-shadow-sm overflow-hidden flex flex-col">
          <div className="px-4 py-3 bg-light-surface-container-low border-b-2 border-light-primary flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-headline text-[15px] font-bold text-light-primary">
              Riwayat Arus Kas
            </h2>
            <div className="flex gap-1.5">
              {(["all", "in", "out"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilterDir(f)}
                  className={`px-2.5 py-1 border-[1.5px] border-light-primary rounded-sm font-label text-[11px] font-bold ${
                    filterDir === f
                      ? "bg-light-secondary-container text-light-on-secondary-container"
                      : "bg-white dark:bg-[#0B1120] text-light-primary"
                  }`}
                >
                  {f === "all" ? "Semua" : f === "in" ? "Masuk" : "Keluar"}
                </button>
              ))}
            </div>
          </div>

          <div className="p-3 border-b border-light-outline-variant/60">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari keterangan atau kategori..."
              className="w-full px-3 py-1.5 bg-white dark:bg-[#0B1120] text-light-primary border-[1.5px] border-light-primary rounded-md font-body text-[12px]"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-primary text-white font-mono text-[10px] uppercase">
                <tr>
                  <th className="py-2.5 px-3">Waktu</th>
                  <th className="py-2.5 px-3">Keterangan</th>
                  <th className="py-2.5 px-3">Kategori</th>
                  <th className="py-2.5 px-3 text-right">Nominal</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="py-8 text-center font-body text-[12px] text-light-on-surface-variant"
                    >
                      Belum ada catatan arus kas.
                    </td>
                  </tr>
                ) : (
                  filtered.map((item) => (
                    <tr
                      key={item.id}
                      className="border-b border-light-outline-variant/40 font-body text-[12px] hover:bg-light-surface-container-low/50"
                    >
                      <td className="py-2.5 px-3 font-mono text-[10px] whitespace-nowrap text-light-on-surface-variant">
                        {formatDate(item.createdAt)}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-light-primary">
                        {item.description}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[10px] uppercase text-light-on-surface-variant">
                        {item.refType || "umum"}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono font-bold whitespace-nowrap ${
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
        </section>
      </div>
    </div>
  );
}
