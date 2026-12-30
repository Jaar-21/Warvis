"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Card, Modal, PageHeader } from "@/components/ui";
import { PixelDateInput } from "@/components/ui/PixelDateInput";
import { useWarvis } from "@/components/WarvisProvider";
import { formatRupiah } from "@/lib/utils";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

interface ScheduleItem {
  id: string;
  productName: string;
  qty: number;
  unit: string;
  estPrice: number;
}

interface ScheduleEntry {
  id: string;
  poNumber: string;
  supplierName: string;
  status: string;
  budgetLimit: number;
  totalAmount: number;
  note: string | null;
  date: string;
  items: ScheduleItem[];
}

interface PendingPlan {
  id: string;
  title: string;
  summary: string;
  date: string;
  supplierName: string;
  totalAmount: number;
  items: Array<{
    productName?: string;
    qty?: number;
    unit?: string;
    estPrice?: number;
  }>;
}

const MONTH_NAMES = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

const DAY_NAMES = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

function toDateKey(y: number, m: number, d: number) {
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function formatDateWithDay(dateKey: string) {
  const parts = dateKey.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateKey;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatPoStatusLabel(status: string) {
  if (!status) return "Dijadwalkan";
  return status.charAt(0).toUpperCase() + status.slice(1).toLowerCase();
}

export default function KalenderBelanjaPage() {
  const { data, showToast } = useWarvis();
  const today = new Date();
  const todayKey = toDateKey(today.getFullYear(), today.getMonth(), today.getDate());

  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState(todayKey);

  const [schedules, setSchedules] = useState<ScheduleEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reviewPo, setReviewPo] = useState<ScheduleEntry | null>(null);
  const [editSupplierName, setEditSupplierName] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editBudget, setEditBudget] = useState("");
  const [editNote, setEditNote] = useState("");
  const [editItems, setEditItems] = useState<
    Array<{ id: string; productName: string; qty: string; unit: string; estPrice: string }>
  >([]);
  const [savingSupplier, setSavingSupplier] = useState(false);
  const [supplierError, setSupplierError] = useState<string | null>(null);
  const [confirmDeletePo, setConfirmDeletePo] = useState<ScheduleEntry | null>(null);
  const [deletingPo, setDeletingPo] = useState(false);
  const [expandedPoId, setExpandedPoId] = useState<string | null>(null);
  const [showMonthPicker, setShowMonthPicker] = useState(false);
  const [pickerYear, setPickerYear] = useState(today.getFullYear());

  // Create modal state
  const [showAdd, setShowAdd] = useState(false);
  const [supplierName, setSupplierName] = useState("");
  const [budgetLimit, setBudgetLimit] = useState("");
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const [draftItems, setDraftItems] = useState<
    Array<{ id: string; productName: string; qty: string; unit: string }>
  >([{ id: "it-1", productName: "", qty: "1", unit: "pcs" }]);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async (silent = false) => {
    try {
      if (!silent) {
        setLoading(true);
        setLoadError(null);
      }
      const res = await fetch(`/api/kalender-belanja?t=${Date.now()}`, { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Gagal memuat kalender belanja.");
      }
      setSchedules(json.schedules || []);
      setLoadError(null);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      const msg = err instanceof Error ? err.message : "Gagal memuat kalender belanja.";
      setLoadError(msg);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [setLoading, setLoadError, setSchedules]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const res = await fetch(`/api/kalender-belanja?t=${Date.now()}`, { cache: "no-store" });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json.error || "Gagal memuat kalender belanja.");
        }
        if (!active) return;
        setSchedules(json.schedules || []);
        setLoadError(null);
      } catch (err) {
        if (!active) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setLoadError(err instanceof Error ? err.message : "Gagal memuat kalender belanja.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, []);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ day: number | null; key: string }> = [];
    for (let i = 0; i < firstDay; i++) {
      cells.push({ day: null, key: `empty-${i}` });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ day: d, key: toDateKey(viewYear, viewMonth, d) });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const countByDate = useMemo(() => {
    const map = new Map<
      string,
      { scheduled: number; done: number; cancelled: number }
    >();
    for (const s of schedules) {
      const cur = map.get(s.date) || { scheduled: 0, done: 0, cancelled: 0 };
      if (s.status === "selesai") cur.done += 1;
      else if (s.status === "dibatalkan") cur.cancelled += 1;
      else cur.scheduled += 1;
      map.set(s.date, cur);
    }
    return map;
  }, [schedules]);

  const countByMonth = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of schedules) {
      if (s.status === "dibatalkan") continue;
      const ym = s.date.slice(0, 7);
      map.set(ym, (map.get(ym) || 0) + 1);
    }
    return map;
  }, [schedules]);

  const monthSummary = useMemo(() => {
    const prefix = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-`;
    let scheduled = 0;
    let done = 0;
    let scheduledAmount = 0;
    for (const s of schedules) {
      if (!s.date.startsWith(prefix)) continue;
      if (s.status === "selesai") {
        done += 1;
      } else if (s.status !== "dibatalkan") {
        scheduled += 1;
        scheduledAmount += s.totalAmount;
      }
    }
    return { scheduled, done, scheduledAmount };
  }, [schedules, viewYear, viewMonth]);

  const selectedSchedules = schedules.filter((s) => s.date === selectedDate);

  useEffect(() => {
    const active = schedules.find(
      (s) =>
        s.date === selectedDate &&
        s.status !== "selesai" &&
        s.status !== "dibatalkan"
    );
    setExpandedPoId(active?.id ?? null);
  }, [selectedDate, schedules]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleDownloadPdf = (po: ScheduleEntry) => {
    const storeName = data.settings?.storeName || "Toko Berkah Jaya";
    const rowsHtml =
      po.items.length > 0
        ? po.items
            .map(
              (it, i) => `
          <tr>
            <td style="text-align:center;">&#9744;</td>
            <td>${i + 1}. ${it.productName}</td>
            <td style="text-align:right;">${it.qty} ${it.unit}</td>
            <td style="text-align:right;">${formatRupiah(it.estPrice)}</td>
            <td style="text-align:right;font-weight:700;">${formatRupiah(it.qty * it.estPrice)}</td>
          </tr>`
            )
            .join("")
        : `<tr><td colspan="5" style="text-align:center;color:#64748b;">Tidak ada rincian barang</td></tr>`;

    const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Daftar Belanja ${po.poNumber}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #00142F; padding: 28px; }
    h1 { margin: 0 0 4px; font-size: 20px; }
    .meta { font-size: 12px; color: #334155; margin-bottom: 18px; line-height: 1.6; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 13px; }
    th, td { border: 1.5px solid #00142F; padding: 8px 10px; }
    th { background: #00142F; color: #FDCC22; text-align: left; }
    .total { margin-top: 14px; text-align: right; font-size: 15px; font-weight: 700; }
    .note { margin-top: 12px; padding: 10px; border: 1px dashed #00142F; font-size: 12px; }
    @media print { body { padding: 12px; } }
  </style>
</head>
<body>
  <h1>WARVIS · Daftar Belanja (${storeName})</h1>
  <div class="meta">
    <strong>No. PO:</strong> ${po.poNumber} &nbsp;|&nbsp;
    <strong>Tanggal:</strong> ${po.date} &nbsp;|&nbsp;
    <strong>Supplier:</strong> ${po.supplierName} &nbsp;|&nbsp;
    <strong>Status:</strong> ${po.status.toUpperCase()}
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:42px;text-align:center;">Cek</th>
        <th>Nama Barang</th>
        <th style="text-align:right;">Jumlah</th>
        <th style="text-align:right;">Est. Harga</th>
        <th style="text-align:right;">Subtotal</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="total">Total Anggaran: ${formatRupiah(po.totalAmount)}</div>
  ${po.note ? `<div class="note"><strong>Catatan:</strong> ${po.note}</div>` : ""}
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`;

    const win = window.open("", "_blank", "width=820,height=650");
    if (!win) {
      showToast("Popup diblokir browser. Izinkan popup untuk cetak/PDF.", "error");
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
  };

  const handleUpdateStatus = async (
    poId: string,
    status: "selesai" | "dibatalkan"
  ) => {
    if (busyId) return;
    setBusyId(poId);
    try {
      const res = await fetch("/api/kalender-belanja", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update_status", poId, status }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gagal memperbarui status.");
      setSchedules((prev) =>
        prev.map((s) => (s.id === poId ? { ...s, status } : s))
      );
      showToast(
        status === "selesai" ? "Belanja dikonfirmasi selesai!" : "Jadwal dibatalkan.",
        status === "selesai" ? "success" : "info"
      );
      await loadData(true);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Gagal mengubah status jadwal.",
        "error"
      );
    } finally {
      setBusyId(null);
    }
  };

  const openReviewPo = (po: ScheduleEntry) => {
    setReviewPo(po);
    setEditSupplierName(po.supplierName);
    setEditDate(po.date);
    setEditBudget(String(po.budgetLimit || po.totalAmount || 0));
    setEditNote(po.note || "");
    setEditItems(
      po.items.map((it) => ({
        id: it.id,
        productName: it.productName,
        qty: String(it.qty),
        unit: it.unit,
        estPrice: String(it.estPrice),
      }))
    );
    setSupplierError(null);
  };

  const handleSaveSchedule = async () => {
    if (!reviewPo || savingSupplier) return;
    if (editSupplierName.trim().length < 2) {
      setSupplierError("Nama supplier minimal 2 karakter.");
      showToast("Nama supplier minimal 2 karakter.", "error");
      return;
    }
    const budgetNum = Number(editBudget.replace(/\./g, "").trim());
    if (!Number.isFinite(budgetNum) || budgetNum < 0) {
      setSupplierError("Anggaran harus berupa angka bulat >= 0.");
      return;
    }
    setSupplierError(null);
    setSavingSupplier(true);
    try {
      const nextSupplier = editSupplierName.trim();
      const validItems = editItems
        .map((it) => ({
          productName: it.productName.trim(),
          qty: Math.max(1, Math.round(Number(it.qty) || 1)),
          unit: it.unit.trim() || "pcs",
          estPrice: Math.max(0, Math.round(Number(it.estPrice) || 0)),
        }))
        .filter((it) => it.productName.length > 0);
      const res = await fetch("/api/kalender-belanja", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_schedule",
          poId: reviewPo.id,
          scheduledDate: editDate || reviewPo.date,
          supplierName: nextSupplier,
          budgetLimit: Math.round(budgetNum),
          note: editNote.trim() || undefined,
          items: validItems,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gagal memperbarui jadwal.");
      setReviewPo(null);
      showToast("Jadwal belanja berhasil diperbarui.", "success");
      await loadData(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal memperbarui jadwal.";
      setSupplierError(msg);
      showToast(msg, "error");
    } finally {
      setSavingSupplier(false);
    }
  };

  const handleDeleteSchedulePermanent = async () => {
    if (!confirmDeletePo || deletingPo) return;
    setDeletingPo(true);
    try {
      const res = await fetch(
        `/api/kalender-belanja?id=${encodeURIComponent(confirmDeletePo.id)}`,
        { method: "DELETE" }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gagal menghapus jadwal belanja.");
      setSchedules((prev) => prev.filter((s) => s.id !== confirmDeletePo.id));
      if (reviewPo?.id === confirmDeletePo.id) setReviewPo(null);
      setConfirmDeletePo(null);
      showToast("Jadwal belanja dihapus permanen.", "success");
      await loadData(true);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Gagal menghapus jadwal belanja.",
        "error"
      );
    } finally {
      setDeletingPo(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const rawBudget = budgetLimit.trim();
    const budgetNum = Number(rawBudget.replace(/\./g, "").replace(",", "."));
    if (!rawBudget || !Number.isFinite(budgetNum) || budgetNum < 1000) {
      setBudgetError("Anggaran minimal Rp1.000.");
      return;
    }
    if (budgetNum > 2_000_000_000) {
      setBudgetError("Anggaran maksimal Rp2.000.000.000.");
      return;
    }
    setBudgetError(null);
    setSaving(true);
    try {
      const roundedBudget = Math.round(budgetNum);
      const validItems = draftItems
        .map((it) => ({
          productName: it.productName.trim(),
          qty: Math.max(1, Number(it.qty) || 1),
          unit: it.unit.trim() || "pcs",
        }))
        .filter((it) => it.productName.length > 0);
      const totalQty = validItems.reduce((sum, it) => sum + it.qty, 0);
      const perUnitEst = totalQty > 0 ? Math.round(roundedBudget / totalQty) : 0;

      const res = await fetch("/api/kalender-belanja", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          scheduledDate: selectedDate,
          supplierName: supplierName.trim() || "Kulakan Umum",
          budgetLimit: roundedBudget,
          note: note.trim() || undefined,
          items: validItems.map((it) => ({
            productName: it.productName,
            qty: it.qty,
            unit: it.unit,
            estPrice: perUnitEst,
          })),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gagal menambah jadwal.");
      setShowAdd(false);
      setSupplierName("");
      setBudgetLimit("");
      setBudgetError(null);
      setDraftItems([{ id: `it-${Date.now()}`, productName: "", qty: "1", unit: "pcs" }]);
      setNote("");
      showToast(`Jadwal belanja ditambahkan untuk ${selectedDate}.`, "success");
      await loadData(true);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Gagal menambah jadwal belanja.",
        "error"
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 pb-8">
      <PageHeader
        title="Kalender Belanja"
        actions={
          <button
            type="button"
            onClick={() => {
              setBudgetError(null);
              setShowAdd(true);
            }}
            className="inline-flex min-h-10 items-center gap-1.5 px-3.5 py-1.5 bg-light-secondary-container text-light-on-secondary-container border-[1.5px] border-light-primary rounded-md font-label text-label-sm font-bold pixel-shadow-sm hover:bg-dark-secondary cursor-pointer"
          >
            <MaterialIcon name="add" className="material-symbols-outlined text-[17px]" />
            <span>Tambah Jadwal</span>
          </button>
        }
      />

      {loadError && !loading && (
        <div
          role="alert"
          className="px-4 py-3.5 bg-[#FEF2F2] dark:bg-red-950/40 text-[#991B1B] dark:text-red-200 border-2 border-[#00142F] dark:border-red-500 rounded-sm shadow-[4px_4px_0_#00142F] flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 font-body text-[13px] font-semibold">
            <MaterialIcon name="error" className="text-[18px]" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadData(false)}
            className="px-3.5 py-1.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#00142F] cursor-pointer"
          >
            Coba lagi
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Monthly Calendar */}
        <Card padding="none" className="lg:col-span-7 overflow-visible">
          <div className="relative px-4 py-3 bg-[#00142F] dark:bg-[#060C18] text-white border-b-2 border-[#00142F] dark:border-slate-500 rounded-t-[4px] flex items-center justify-between">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Bulan sebelumnya"
              className="w-8 h-8 inline-flex items-center justify-center bg-white text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[14px] font-bold shadow-[2px_2px_0_#000000] hover:bg-[#FDCC22] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all"
            >
              ‹
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setPickerYear(viewYear);
                  setShowMonthPicker((open) => !open);
                }}
                className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1 rounded-sm font-headline text-[16px] font-extrabold text-white hover:bg-white/10 transition-colors"
              >
                <span>
                  {MONTH_NAMES[viewMonth]} {viewYear}
                </span>
                <span className="text-[12px] leading-none">
                  {showMonthPicker ? "▴" : "▾"}
                </span>
              </button>

              {showMonthPicker && (
                <>
                  <div
                    className="fixed inset-0 z-20"
                    onClick={() => setShowMonthPicker(false)}
                  />
                  <div className="absolute left-1/2 -translate-x-1/2 top-full mt-2 z-30 w-64 bg-white dark:bg-[#0F1D36] text-[#00142F] dark:text-white border-2 border-[#00142F] dark:border-slate-500 rounded-md shadow-[4px_4px_0_#00142F] dark:shadow-[4px_4px_0_#030712] p-3 flex flex-col gap-3">
                    {/* Year Switcher */}
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#00142F]/20 dark:border-slate-600">
                      <button
                        type="button"
                        onClick={() => setPickerYear((y) => y - 1)}
                        aria-label="Tahun sebelumnya"
                        className="w-8 h-8 inline-flex items-center justify-center bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-white border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-mono text-[14px] font-bold shadow-[2px_2px_0_#00142F] hover:bg-[#FDCC22] hover:text-[#00142F] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all"
                      >
                        ‹
                      </button>
                      <span className="font-headline text-[15px] font-extrabold tabular-nums">
                        {pickerYear}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPickerYear((y) => y + 1)}
                        aria-label="Tahun berikutnya"
                        className="w-8 h-8 inline-flex items-center justify-center bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-white border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-mono text-[14px] font-bold shadow-[2px_2px_0_#00142F] hover:bg-[#FDCC22] hover:text-[#00142F] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all"
                      >
                        ›
                      </button>
                    </div>

                    {/* Months Grid */}
                    <div className="grid grid-cols-3 gap-2">
                      {MONTH_NAMES.map((mName, idx) => {
                        const isActiveMonth =
                          pickerYear === viewYear && idx === viewMonth;
                        const ymKey = `${pickerYear}-${String(idx + 1).padStart(2, "0")}`;
                        const monthEventCount = countByMonth.get(ymKey) || 0;
                        return (
                          <button
                            key={mName}
                            type="button"
                            onClick={() => {
                              setViewYear(pickerYear);
                              setViewMonth(idx);
                              setShowMonthPicker(false);
                            }}
                            className={`relative py-1.5 px-1 rounded-sm border-2 font-headline text-[12px] font-bold transition-all ${
                              isActiveMonth
                                ? "bg-[#FDCC22] text-[#00142F] border-[#00142F] shadow-[2px_2px_0_#00142F]"
                                : "bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 border-[#00142F]/40 dark:border-slate-600 hover:border-[#00142F] hover:bg-[#FEF9C3] dark:hover:bg-slate-800"
                            }`}
                          >
                            {mName.slice(0, 3)}
                            {monthEventCount > 0 && (
                              <span
                                className={`absolute -top-2 -right-1.5 min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center rounded-sm border-[1.5px] border-[#00142F] font-mono text-[10px] font-bold leading-none tabular-nums ${
                                  isActiveMonth
                                    ? "bg-[#00142F] text-[#FDCC22]"
                                    : "bg-[#FDCC22] text-[#00142F]"
                                }`}
                              >
                                {monthEventCount}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Shortcut to Today */}
                    <button
                      type="button"
                      onClick={() => {
                        const now = new Date();
                        setViewYear(now.getFullYear());
                        setViewMonth(now.getMonth());
                        setSelectedDate(
                          toDateKey(
                            now.getFullYear(),
                            now.getMonth(),
                            now.getDate()
                          )
                        );
                        setShowMonthPicker(false);
                      }}
                      className="w-full py-1.5 bg-[#00142F] text-[#FDCC22] dark:bg-[#FDCC22] dark:text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-bold hover:brightness-110 transition-all"
                    >
                      Bulan ini
                    </button>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Bulan berikutnya"
              className="w-8 h-8 inline-flex items-center justify-center bg-white text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[14px] font-bold shadow-[2px_2px_0_#000000] hover:bg-[#FDCC22] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all"
            >
              ›
            </button>
          </div>

          <div className="p-3 sm:p-4">
            <div className="grid grid-cols-7 gap-1.5 mb-2">
              {DAY_NAMES.map((d) => (
                <div
                  key={d}
                  className="text-center font-headline text-[12px] font-bold text-[#00142F] dark:text-slate-200 py-1"
                >
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {calendarCells.map((cell) => {
                if (!cell.day) {
                  return <div key={cell.key} className="min-h-[68px] sm:min-h-[76px]" />;
                }
                const info = countByDate.get(cell.key);
                const isSelected = cell.key === selectedDate;
                const isToday = cell.key === todayKey;
                const isPastDate = cell.key < todayKey;

                return (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => setSelectedDate(cell.key)}
                    className={`min-h-[68px] sm:min-h-[76px] p-1.5 rounded-md flex flex-col justify-between items-start transition-all text-left ${
                      isSelected
                        ? "bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] shadow-[3px_3px_0_#00142F] dark:shadow-[3px_3px_0_#030712]"
                        : isToday
                        ? "bg-[#FEF9C3]/75 dark:bg-[#FACC15]/15 border-2 border-[#00142F] dark:border-[#FDCC22]"
                        : "bg-white dark:bg-[#0B1120] border-[1.5px] border-[#00142F] dark:border-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800/70"
                    }`}
                  >
                    <span className="font-headline text-[12px] font-extrabold leading-none tabular-nums text-[#00142F] dark:text-inherit">
                      {cell.day}
                    </span>
                    {info &&
                      (info.scheduled > 0 ||
                        info.done > 0 ||
                        info.cancelled > 0) && (
                        <div className="flex flex-col gap-1 w-full mt-1">
                          {info.scheduled > 0 && (
                            <span
                              className={`w-full px-1.5 py-0.5 rounded-sm font-headline text-[10px] font-bold leading-tight truncate tabular-nums ${
                                isPastDate
                                  ? "bg-[#D97706] text-white"
                                  : "bg-[#00142F] text-white"
                              }`}
                            >
                              {info.scheduled}{" "}
                              {isPastDate ? "terlewat" : "rencana"}
                            </span>
                          )}
                          {info.done > 0 && (
                            <span className="w-full px-1.5 py-0.5 bg-[#15803D] text-white rounded-sm font-headline text-[10px] font-bold leading-tight truncate tabular-nums">
                              {info.done} selesai
                            </span>
                          )}
                          {info.cancelled > 0 && (
                            <span className="w-full px-1.5 py-0.5 bg-[#DC2626] text-white rounded-sm font-headline text-[10px] font-bold leading-tight truncate tabular-nums">
                              {info.cancelled} batal
                            </span>
                          )}
                        </div>
                      )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="px-4 py-3 border-t border-[#00142F]/20 dark:border-slate-700 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 font-body text-[12px]">
            <span className="text-light-on-surface-variant">Bulan ini:</span>
            {loading ? (
              <>
                <span className="h-4 w-16 bg-slate-200 dark:bg-slate-700 rounded-sm animate-pulse" />
                <span className="h-4 w-16 bg-slate-200 dark:bg-slate-700 rounded-sm animate-pulse" />
              </>
            ) : (
              <>
                <span className="font-headline font-bold text-light-primary tabular-nums">
                  {monthSummary.scheduled} rencana
                </span>
                <span className="font-headline font-bold text-light-primary tabular-nums">
                  {monthSummary.done} selesai
                </span>
              </>
            )}
          </div>
        </Card>

        {/* Right: Selected Date List & Confirmation */}
        <Card padding="none" className={`lg:col-span-5 overflow-hidden flex flex-col ${loading || selectedSchedules.length === 0 ? "lg:self-stretch" : ""}`}>
          <div className="px-4 py-3 bg-[#FDCC22] border-b-2 border-[#00142F] flex items-center justify-between gap-2">
            <h2 className="font-headline text-[15px] font-extrabold text-[#00142F] truncate">
              {formatDateWithDay(selectedDate)}
            </h2>
            {loading ? (
              <span className="shrink-0 h-7 w-20 bg-[#00142F]/20 border-2 border-[#00142F]/40 rounded-sm animate-pulse" />
            ) : (
              <span className="shrink-0 font-mono text-[12px] font-bold px-3 py-1 bg-[#00142F] text-[#FDCC22] border-2 border-[#00142F] rounded-sm tabular-nums shadow-[2px_2px_0_#000000]">
                {selectedSchedules.length} jadwal
              </span>
            )}
          </div>

          <div className={`p-3.5 sm:p-4 flex flex-col gap-3 ${loading || selectedSchedules.length === 0 ? "flex-1" : ""}`}>
            {loading ? (
              <div className="flex-1 flex flex-col gap-3 animate-pulse">
                {[0, 1, 2].map((idx) => (
                  <div
                    key={idx}
                    className="p-3.5 border-2 border-[#00142F]/30 rounded-md bg-white dark:bg-[#0B1120] flex items-center justify-between gap-3"
                  >
                    <div className="flex flex-col gap-2 flex-1">
                      <div className="h-4 w-36 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                      <div className="h-3 w-24 bg-slate-100 dark:bg-slate-800 rounded-sm" />
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <div className="h-4 w-20 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                      <div className="h-5 w-16 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                    </div>
                  </div>
                ))}
              </div>
            ) : loadError && schedules.length === 0 ? (
              <div className="flex-1 p-5 text-center bg-[#FEF2F2] dark:bg-red-950/30 border-2 border-dashed border-[#DC2626] rounded-md flex flex-col items-center justify-center gap-2.5">
                <MaterialIcon name="error" className="text-3xl text-[#B91C1C]" />
                <p className="font-label text-[13px] font-bold text-[#991B1B] dark:text-red-200">
                  {loadError}
                </p>
                <button
                  type="button"
                  onClick={() => void loadData(false)}
                  className="px-3.5 py-1.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#00142F] cursor-pointer"
                >
                  Coba lagi
                </button>
              </div>
            ) : selectedSchedules.length === 0 ? (
              <div className="flex-1 p-5 text-center bg-light-surface-container-low border-[1.5px] border-dashed border-light-primary/60 rounded-md flex flex-col items-center justify-center gap-2.5">
                <MaterialIcon name="event_available" className="material-symbols-outlined text-3xl text-light-on-surface-variant" />
                <p className="font-label text-[13px] font-bold text-light-primary">
                  Belum ada rencana belanja di tanggal ini
                </p>
                <div className="flex flex-wrap justify-center gap-2 mt-1">
                  <button
                    type="button"
                    onClick={() => setShowAdd(true)}
                    className="px-3 py-1.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[11px] font-bold shadow-[2px_2px_0_#00142F]"
                  >
                    + Buat Jadwal
                  </button>
                  <Link
                    href={`/asisten?draft=${encodeURIComponent(
                      `Siapkan rencana belanja untuk tanggal ${selectedDate} dengan modal Rp `
                    )}`}
                    className="px-3 py-1.5 bg-white text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[11px] font-bold shadow-[2px_2px_0_#00142F] hover:bg-[#FEF9C3]"
                  >
                    Minta Rencana AI
                  </Link>
                </div>
              </div>
            ) : (
              selectedSchedules.map((po) => {
                const isExpanded = expandedPoId === po.id;
                const isActive =
                  po.status !== "selesai" && po.status !== "dibatalkan";
                const isOverdue = isActive && po.date < todayKey;
                const statusClass =
                  po.status === "selesai"
                    ? "bg-[#4ADE80] text-[#00142F]"
                    : po.status === "dibatalkan"
                    ? "bg-[#DC2626] text-white"
                    : isOverdue
                    ? "bg-[#D97706] text-white"
                    : "bg-[#FDCC22] text-[#00142F]";
                const statusText = isOverdue
                  ? "Terlewat"
                  : formatPoStatusLabel(po.status);

                return (
                  <div
                    key={po.id}
                    className="bg-white dark:bg-[#0B1120] border-2 border-[#00142F] dark:border-slate-500 rounded-md overflow-hidden shadow-[3px_3px_0_#00142F] dark:shadow-[3px_3px_0_#030712]"
                  >
                    {/* Accordion Header */}
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedPoId((prev) =>
                          prev === po.id ? null : po.id
                        )
                      }
                      className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="min-w-0 flex items-center gap-2.5">
                        <span className="text-[11px] text-[#00142F] dark:text-slate-300 shrink-0 select-none">
                          {isExpanded ? "▾" : "▸"}
                        </span>
                        <div className="min-w-0">
                          <p className="font-headline text-[13px] font-extrabold text-[#00142F] dark:text-white truncate">
                            {po.supplierName}
                          </p>
                          <p className="font-body text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 tabular-nums">
                            {po.poNumber} · {po.items.length} barang
                          </p>
                        </div>
                      </div>
                      <div className="shrink-0 flex flex-col items-end gap-1">
                        <span className="font-headline text-[13px] font-extrabold text-[#00142F] dark:text-white tabular-nums leading-none">
                          {formatRupiah(po.totalAmount)}
                        </span>
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-sm border-2 border-[#00142F] font-mono text-[10px] font-bold leading-tight shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] ${statusClass}`}
                        >
                          {statusText}
                        </span>
                      </div>
                    </button>

                    {/* Expanded Body */}
                    {isExpanded && (
                      <div className="border-t border-[#00142F]/20 dark:border-slate-700">
                        {po.items.length > 0 && (
                          <ul className="divide-y divide-[#00142F]/15 dark:divide-slate-700">
                            {po.items.map((it) => (
                              <li
                                key={it.id}
                                className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                              >
                                <div className="min-w-0">
                                  <p className="font-headline text-[13px] font-bold text-[#00142F] dark:text-white truncate">
                                    {it.productName}
                                  </p>
                                  <p className="font-body text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                    {it.qty} {it.unit}
                                  </p>
                                </div>
                                <span className="shrink-0 font-headline text-[13px] font-bold text-[#00142F] dark:text-white tabular-nums">
                                  {formatRupiah(it.qty * it.estPrice)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}

                        <div className="px-3.5 py-3 border-t border-[#00142F]/15 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            {isActive && (
                              <>
                                <button
                                  type="button"
                                  disabled={busyId === po.id}
                                  onClick={() =>
                                    void handleUpdateStatus(po.id, "selesai")
                                  }
                                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#00142F] hover:brightness-95 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-60 disabled:cursor-not-allowed transition-all cursor-pointer"
                                >
                                  {busyId === po.id ? (
                                    <MaterialIcon name="progress_activity" className="text-[13px] animate-spin" />
                                  ) : (
                                    <span>✓</span>
                                  )}
                                  <span>{busyId === po.id ? "Memproses..." : "Selesai"}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === po.id}
                                  onClick={() =>
                                    void handleUpdateStatus(po.id, "dibatalkan")
                                  }
                                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#FF6B6B] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#00142F] hover:brightness-95 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-60 disabled:cursor-not-allowed transition-all cursor-pointer"
                                >
                                  <span>Batal</span>
                                </button>
                              </>
                            )}
                          </div>
                          <div className="flex items-center gap-2 ml-auto">
                            <button
                              type="button"
                              onClick={() => openReviewPo(po)}
                              className="cursor-pointer px-3 py-1.5 bg-white dark:bg-[#0D1629] text-[#00142F] dark:text-white border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#00142F] hover:bg-[#FDCC22] hover:text-[#00142F] hover:-translate-y-0.5 hover:shadow-[3px_3px_0_#00142F] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
                            >
                              Tinjau
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadPdf(po)}
                              className="cursor-pointer px-3 py-1.5 bg-white dark:bg-[#0D1629] text-[#00142F] dark:text-white border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#00142F] hover:bg-[#FDCC22] hover:text-[#00142F] hover:-translate-y-0.5 hover:shadow-[3px_3px_0_#00142F] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
                            >
                              PDF
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </Card>
      </div>

      {/* Modal Tinjau Daftar Belanja */}
      <Modal
        open={Boolean(reviewPo)}
        onClose={() => setReviewPo(null)}
        title={reviewPo ? `Tinjauan Belanja · ${reviewPo.poNumber}` : "Tinjauan Belanja"}
      >
        {reviewPo && (
          <div className="flex flex-col gap-3">
            <div className="p-3 bg-light-surface-container-low border border-light-primary rounded-md font-mono text-[11px] flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span>Tanggal:</span>
                <div className="w-40">
                  <PixelDateInput
                    value={editDate || reviewPo.date}
                    onChange={(nextDate) => setEditDate(nextDate)}
                    ariaLabel="Ubah tanggal jadwal"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>Supplier:</span>
                <input
                  type="text"
                  value={editSupplierName}
                  onChange={(e) => {
                    setEditSupplierName(e.target.value);
                    if (supplierError) setSupplierError(null);
                  }}
                  className={`px-2 py-1 bg-white dark:bg-[#0B1120] border rounded-sm font-body text-[12px] font-bold w-44 ${
                    supplierError ? "border-[#DC2626]" : "border-light-primary"
                  }`}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>Anggaran (Rp):</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={editBudget}
                  onChange={(e) => setEditBudget(e.target.value.replace(/[^\d.]/g, ""))}
                  className="px-2 py-1 bg-white dark:bg-[#0B1120] border border-light-primary rounded-sm font-mono text-[12px] font-bold w-44 text-right"
                />
              </div>
              <div className="flex flex-col gap-1">
                <span>Catatan:</span>
                <input
                  type="text"
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  className="px-2 py-1 bg-white dark:bg-[#0B1120] border border-light-primary rounded-sm font-body text-[12px]"
                />
              </div>
              {supplierError && (
                <p role="alert" className="text-right font-body text-[11px] font-semibold text-[#B91C1C]">
                  {supplierError}
                </p>
              )}
              <div className="flex justify-between pt-1 border-t border-light-outline-variant/50">
                <span>Status:</span>
                <strong>{reviewPo.status.toUpperCase()}</strong>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="font-label text-[11px] font-bold">Barang ({editItems.length})</span>
                <button
                  type="button"
                  onClick={() =>
                    setEditItems((prev) => [
                      ...prev,
                      { id: `ei-${Date.now()}-${prev.length}`, productName: "", qty: "1", unit: "pcs", estPrice: "0" },
                    ])
                  }
                  className="px-2 py-0.5 bg-[#FDCC22] text-[#00142F] border border-[#00142F] rounded-sm font-mono text-[10px] font-bold cursor-pointer"
                >
                  + Item
                </button>
              </div>
              <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto">
                {editItems.map((it, idx) => (
                  <div key={it.id} className="grid grid-cols-12 gap-1 items-center">
                    <input
                      type="text"
                      value={it.productName}
                      onChange={(e) =>
                        setEditItems((prev) =>
                          prev.map((row) => (row.id === it.id ? { ...row, productName: e.target.value } : row))
                        )
                      }
                      placeholder={`Barang ${idx + 1}`}
                      className="col-span-5 px-2 py-1 bg-white dark:bg-[#0B1120] border border-light-primary rounded-sm text-[11px]"
                    />
                    <input
                      type="number"
                      min={1}
                      value={it.qty}
                      onChange={(e) =>
                        setEditItems((prev) =>
                          prev.map((row) => (row.id === it.id ? { ...row, qty: e.target.value } : row))
                        )
                      }
                      className="col-span-2 px-1 py-1 bg-white dark:bg-[#0B1120] border border-light-primary rounded-sm text-[11px] text-center font-mono"
                    />
                    <input
                      type="number"
                      min={0}
                      value={it.estPrice}
                      onChange={(e) =>
                        setEditItems((prev) =>
                          prev.map((row) => (row.id === it.id ? { ...row, estPrice: e.target.value } : row))
                        )
                      }
                      placeholder="Harga"
                      className="col-span-4 px-1.5 py-1 bg-white dark:bg-[#0B1120] border border-light-primary rounded-sm text-[11px] text-right font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setEditItems((prev) => prev.filter((row) => row.id !== it.id))}
                      aria-label="Hapus item"
                      className="col-span-1 h-7 bg-[#DC2626] text-white rounded-sm text-[11px] font-bold cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDeletePo(reviewPo)}
                className="px-3 py-2 bg-[#DC2626] text-white border-[1.5px] border-[#00142F] rounded-md font-label text-[12px] font-bold pixel-shadow-sm cursor-pointer"
              >
                Hapus Permanen
              </button>
              <button
                type="button"
                onClick={() => handleDownloadPdf(reviewPo)}
                className="px-3 py-2 bg-white dark:bg-[#0B1120] text-light-primary border-[1.5px] border-light-primary rounded-md font-label text-[12px] font-bold pixel-shadow-sm cursor-pointer"
              >
                PDF
              </button>
              <button
                type="button"
                disabled={savingSupplier}
                onClick={() => void handleSaveSchedule()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 bg-[#FDCC22] text-[#00142F] border-[1.5px] border-[#00142F] rounded-md font-label text-[12px] font-bold pixel-shadow-sm disabled:opacity-60 cursor-pointer"
              >
                {savingSupplier && <MaterialIcon name="progress_activity" className="text-[14px] animate-spin" />}
                <span>{savingSupplier ? "Menyimpan..." : "Simpan Perubahan"}</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(confirmDeletePo)}
        onClose={() => {
          if (!deletingPo) setConfirmDeletePo(null);
        }}
        title="Hapus Jadwal Permanen?"
        description="Jadwal belanja ini beserta daftar barangnya akan dihapus permanen dari kalender."
        className="sm:max-w-md"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={deletingPo}
              onClick={() => setConfirmDeletePo(null)}
              className="px-4 py-2 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-bold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={deletingPo}
              onClick={() => void handleDeleteSchedulePermanent()}
              className="px-4 py-2 bg-[#DC2626] text-white border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-bold cursor-pointer disabled:opacity-60"
            >
              {deletingPo ? "Menghapus..." : "Ya, Hapus Permanen"}
            </button>
          </div>
        }
      >
        <p className="font-body text-[13px] text-[#00142F] dark:text-slate-200">
          Yakin ingin menghapus permanen <strong>{confirmDeletePo?.poNumber}</strong> ({confirmDeletePo?.supplierName})?
        </p>
      </Modal>

      {/* Modal Tambah Jadwal Belanja */}
      <Modal
        open={showAdd}
        onClose={() => {
          if (!saving) setShowAdd(false);
        }}
        title={`Tambah Jadwal Belanja (${selectedDate})`}
      >
        <form onSubmit={handleCreate} noValidate className="flex flex-col gap-3">
          <div>
            <label className="font-label text-[11px] font-bold block mb-1">
              Tanggal Belanja
            </label>
            <PixelDateInput
              value={selectedDate}
              onChange={(nextDate) => setSelectedDate(nextDate)}
              ariaLabel="Tanggal Belanja"
              alignRight={false}
            />
          </div>
          <div>
            <label className="font-label text-[11px] font-bold block mb-1">
              Supplier / Tempat Kulakan (opsional)
            </label>
            <input
              type="text"
              value={supplierName}
              onChange={(e) => setSupplierName(e.target.value)}
              placeholder="Contoh: Agen Sembako Jaya (boleh dikosongkan)"
              className="w-full px-3 py-2 border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] bg-white dark:bg-[#0B1120] font-body text-[12px] font-semibold outline-none focus:ring-2 focus:ring-[#FDCC22]"
            />
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <label className="font-label text-[11px] font-bold">
                Daftar Barang ({draftItems.length})
              </label>
              <button
                type="button"
                onClick={() =>
                  setDraftItems((prev) => [
                    ...prev,
                    { id: `it-${Date.now()}-${prev.length}`, productName: "", qty: "1", unit: "pcs" },
                  ])
                }
                className="px-2.5 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[10px] font-extrabold shadow-[2px_2px_0_#00142F] hover:brightness-95 cursor-pointer"
              >
                + Tambah Barang
              </button>
            </div>
            <div className="flex flex-col gap-2 max-h-44 overflow-y-auto pr-0.5">
              {draftItems.map((it, idx) => (
                <div key={it.id} className="grid grid-cols-12 gap-1.5 items-center">
                  <input
                    type="text"
                    value={it.productName}
                    onChange={(e) =>
                      setDraftItems((prev) =>
                        prev.map((row) =>
                          row.id === it.id ? { ...row, productName: e.target.value } : row
                        )
                      )
                    }
                    placeholder={`Barang ${idx + 1}`}
                    className="col-span-6 px-2.5 py-2 border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] bg-white dark:bg-[#0B1120] font-body text-[12px] font-semibold outline-none focus:ring-2 focus:ring-[#FDCC22]"
                  />
                  <input
                    type="number"
                    min={1}
                    value={it.qty}
                    onChange={(e) =>
                      setDraftItems((prev) =>
                        prev.map((row) =>
                          row.id === it.id ? { ...row, qty: e.target.value } : row
                        )
                      )
                    }
                    aria-label={`Jumlah barang ${idx + 1}`}
                    className="col-span-2 px-2 py-2 border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] bg-white dark:bg-[#0B1120] font-mono text-[12px] font-bold text-center outline-none focus:ring-2 focus:ring-[#FDCC22]"
                  />
                  <input
                    type="text"
                    value={it.unit}
                    onChange={(e) =>
                      setDraftItems((prev) =>
                        prev.map((row) =>
                          row.id === it.id ? { ...row, unit: e.target.value } : row
                        )
                      )
                    }
                    placeholder="pcs"
                    aria-label={`Satuan barang ${idx + 1}`}
                    className="col-span-3 px-2 py-2 border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] bg-white dark:bg-[#0B1120] font-body text-[12px] font-semibold outline-none focus:ring-2 focus:ring-[#FDCC22]"
                  />
                  {draftItems.length > 1 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setDraftItems((prev) => prev.filter((row) => row.id !== it.id))
                      }
                      aria-label={`Hapus barang ${idx + 1}`}
                      className="col-span-1 h-9 inline-flex items-center justify-center bg-[#DC2626] text-white border-2 border-[#00142F] rounded-sm font-mono text-[12px] font-extrabold shadow-[2px_2px_0_#00142F] hover:bg-[#B91C1C] cursor-pointer"
                    >
                      ×
                    </button>
                  ) : (
                    <span className="col-span-1" />
                  )}
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="font-label text-[11px] font-bold block mb-1">
              Anggaran (Rp)
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={budgetLimit}
              aria-invalid={Boolean(budgetError)}
              onChange={(e) => {
                setBudgetLimit(e.target.value);
                if (budgetError) setBudgetError(null);
              }}
              placeholder="Contoh: 500000"
              className={`w-full px-3 py-2 border-2 rounded-sm shadow-[2px_2px_0_#00142F] bg-white dark:bg-[#0B1120] font-mono text-[12px] font-bold outline-none focus:ring-2 ${
                budgetError
                  ? "border-[#DC2626] focus:ring-[#DC2626]"
                  : "border-[#00142F] dark:border-slate-500 focus:ring-[#FDCC22]"
              }`}
            />
            {budgetError && (
              <p role="alert" className="mt-1 font-body text-[11px] font-semibold text-[#B91C1C] dark:text-red-400">
                {budgetError}
              </p>
            )}
          </div>
          <div>
            <label className="font-label text-[11px] font-bold block mb-1">
              Catatan (opsional)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Contoh: Ambil pagi sebelum jam 10"
              className="w-full px-3 py-2 border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] bg-white dark:bg-[#0B1120] font-body text-[12px] font-semibold outline-none focus:ring-2 focus:ring-[#FDCC22]"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 inline-flex items-center justify-center gap-1.5 bg-light-secondary-container text-light-on-secondary-container border-[1.5px] border-light-primary rounded-md font-label text-[12px] font-bold pixel-shadow-sm disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {saving && <MaterialIcon name="progress_activity" className="text-[14px] animate-spin" />}
            <span>{saving ? "Menyimpan..." : "Simpan Jadwal"}</span>
          </button>
        </form>
      </Modal>
    </div>
  );
}
