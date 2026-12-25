"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Card, Modal, PageHeader, StatusBadge } from "@/components/ui";
import { useWarvis } from "@/components/WarvisProvider";
import { formatRupiah } from "@/lib/utils";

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

export default function KalenderBelanjaPage() {
  const { data, showToast } = useWarvis();
  const today = new Date();
  const todayKey = toDateKey(today.getFullYear(), today.getMonth(), today.getDate());

  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState(todayKey);

  const [schedules, setSchedules] = useState<ScheduleEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reviewPo, setReviewPo] = useState<ScheduleEntry | null>(null);

  // Create modal state
  const [showAdd, setShowAdd] = useState(false);
  const [supplierName, setSupplierName] = useState("Grosir Sembako Jaya");
  const [budgetLimit, setBudgetLimit] = useState("1000000");
  const [itemText, setItemText] = useState("Beras Pandan Wangi 5kg");
  const [itemQty, setItemQty] = useState("10");
  const [itemUnit, setItemUnit] = useState("sak");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const res = await fetch("/api/kalender-belanja", { cache: "no-store" });
      if (!res.ok) return;
      const json = await res.json();
      setSchedules(json.schedules || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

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
    const map = new Map<string, { scheduled: number; done: number }>();
    for (const s of schedules) {
      const cur = map.get(s.date) || { scheduled: 0, done: 0 };
      if (s.status === "selesai") cur.done += 1;
      else if (s.status !== "dibatalkan") cur.scheduled += 1;
      map.set(s.date, cur);
    }
    return map;
  }, [schedules]);

  const selectedSchedules = schedules.filter((s) => s.date === selectedDate);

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
    setBusyId(poId);
    try {
      const res = await fetch("/api/kalender-belanja", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update_status", poId, status }),
      });
      if (!res.ok) throw new Error("Gagal memperbarui status.");
      showToast(
        status === "selesai" ? "Belanja dikonfirmasi selesai!" : "Jadwal dibatalkan.",
        status === "selesai" ? "success" : "info"
      );
      await loadData();
    } catch {
      showToast("Gagal mengubah status jadwal.", "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const budgetNum = Number(budgetLimit.replace(/\D/g, "")) || 500000;
      const qtyNum = Math.max(1, Number(itemQty) || 1);
      const res = await fetch("/api/kalender-belanja", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          scheduledDate: selectedDate,
          supplierName: supplierName.trim(),
          budgetLimit: budgetNum,
          note: note.trim() || undefined,
          items: itemText.trim()
            ? [
                {
                  productName: itemText.trim(),
                  qty: qtyNum,
                  unit: itemUnit.trim() || "pcs",
                  estPrice: Math.round(budgetNum / qtyNum),
                },
              ]
            : [],
        }),
      });
      if (!res.ok) throw new Error("Gagal menambah jadwal.");
      setShowAdd(false);
      setNote("");
      showToast(`Jadwal belanja ditambahkan untuk ${selectedDate}.`, "success");
      await loadData();
    } catch {
      showToast("Gagal menambah jadwal belanja.", "error");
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
            onClick={() => setShowAdd(true)}
            className="inline-flex min-h-10 items-center gap-1.5 px-3.5 py-1.5 bg-light-secondary-container text-light-on-secondary-container border-[1.5px] border-light-primary rounded-md font-label text-label-sm font-bold pixel-shadow-sm hover:bg-dark-secondary"
          >
            <span className="material-symbols-outlined text-[17px]">add</span>
            <span>Tambah Jadwal</span>
          </button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Monthly Calendar */}
        <Card className="lg:col-span-7 overflow-hidden">
          <div className="px-4 py-3 bg-light-primary text-white border-b-2 border-light-primary flex items-center justify-between">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="px-2.5 py-1 bg-light-primary-container border border-white/30 rounded-sm font-mono text-[12px] font-bold hover:bg-light-secondary-container hover:text-light-primary"
            >
              ‹
            </button>
            <h2 className="font-headline text-[16px] font-bold text-light-secondary-container">
              {MONTH_NAMES[viewMonth]} {viewYear}
            </h2>
            <button
              type="button"
              onClick={handleNextMonth}
              className="px-2.5 py-1 bg-light-primary-container border border-white/30 rounded-sm font-mono text-[12px] font-bold hover:bg-light-secondary-container hover:text-light-primary"
            >
              ›
            </button>
          </div>

          <div className="p-4">
            <div className="grid grid-cols-7 gap-1.5 mb-2">
              {DAY_NAMES.map((d) => (
                <div
                  key={d}
                  className="text-center font-mono text-[11px] font-bold text-light-on-surface-variant py-1"
                >
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {calendarCells.map((cell) => {
                if (!cell.day) {
                  return <div key={cell.key} className="h-14 sm:h-16" />;
                }
                const info = countByDate.get(cell.key);
                const isSelected = cell.key === selectedDate;
                const isToday = cell.key === todayKey;

                return (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => setSelectedDate(cell.key)}
                    className={`h-14 sm:h-16 p-1.5 border-[1.5px] rounded-md flex flex-col justify-between items-start transition-colors text-left ${
                      isSelected
                        ? "bg-light-secondary-container text-light-on-secondary-container border-light-primary pixel-shadow-sm"
                        : isToday
                        ? "bg-light-surface-container-low border-light-primary"
                        : "bg-white dark:bg-[#0B1120] border-light-outline-variant/60 hover:border-light-primary"
                    }`}
                  >
                    <span className="font-mono text-[12px] font-bold">{cell.day}</span>
                    {info && (
                      <div className="flex flex-wrap gap-1 w-full">
                        {info.scheduled > 0 && (
                          <span className="px-1 bg-light-primary text-light-secondary-container rounded-sm font-mono text-[9px] font-bold">
                            {info.scheduled}
                          </span>
                        )}
                        {info.done > 0 && (
                          <span className="px-1 bg-success text-on-success rounded-sm font-mono text-[9px] font-bold">
                            ✓{info.done}
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </Card>

        {/* Right: Selected Date List & Confirmation */}
        <Card className="lg:col-span-5 overflow-hidden flex flex-col">
          <div className="px-4 py-3 bg-light-secondary-container border-b-2 border-light-primary flex items-center justify-between">
            <h2 className="font-headline text-[15px] font-bold text-light-on-secondary-container">
              Jadwal · {selectedDate}
            </h2>
            <span className="font-mono text-[10px] font-bold px-2 py-0.5 bg-light-primary text-light-secondary-container rounded-sm">
              {selectedSchedules.length} Rencana
            </span>
          </div>

          <div className="p-4 flex flex-col gap-3">
            {loading ? (
              <p className="font-body text-[12px] text-light-on-surface-variant py-6 text-center">
                Memuat jadwal...
              </p>
            ) : selectedSchedules.length === 0 ? (
              <div className="p-5 text-center bg-light-surface-container-low border-[1.5px] border-dashed border-light-primary/60 rounded-md flex flex-col items-center gap-2.5">
                <span className="material-symbols-outlined text-3xl text-light-on-surface-variant">
                  event_available
                </span>
                <p className="font-label text-[13px] font-bold text-light-primary">
                  Belum ada rencana belanja di tanggal ini
                </p>
                <div className="flex flex-wrap justify-center gap-2 mt-1">
                  <button
                    type="button"
                    onClick={() => setShowAdd(true)}
                    className="px-3 py-1.5 bg-light-secondary-container text-light-on-secondary-container border-[1.5px] border-light-primary rounded-md font-label text-[11px] font-bold pixel-shadow-sm"
                  >
                    + Buat Jadwal
                  </button>
                  <Link
                    href="/asisten"
                    className="px-3 py-1.5 bg-white text-light-primary border-[1.5px] border-light-primary rounded-md font-label text-[11px] font-bold pixel-shadow-sm"
                  >
                    Minta Rencana AI
                  </Link>
                </div>
              </div>
            ) : (
              <>
                {/* Scheduled / Completed Purchase Orders */}
                {selectedSchedules.map((po) => (
                  <div
                    key={po.id}
                    className="p-3 bg-white dark:bg-[#0B1120] border-[1.5px] border-light-primary rounded-md flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-light-primary">
                        {po.poNumber} · {po.supplierName}
                      </span>
                      <StatusBadge
                        variant={
                          po.status === "selesai"
                            ? "success"
                            : po.status === "dibatalkan"
                            ? "danger"
                            : "primary"
                        }
                      >
                        {po.status.toUpperCase()}
                      </StatusBadge>
                    </div>

                    {po.items.length > 0 && (
                      <ul className="border-t border-light-outline-variant/50 pt-1.5 flex flex-col gap-1">
                        {po.items.map((it) => (
                          <li
                            key={it.id}
                            className="flex justify-between font-body text-[12px] text-light-on-surface"
                          >
                            <span>
                              {it.productName} ({it.qty} {it.unit})
                            </span>
                            <span className="font-mono text-[11px]">
                              {formatRupiah(it.qty * it.estPrice)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-light-outline-variant/50">
                      <span className="font-mono text-[12px] font-bold text-light-primary">
                        Total: {formatRupiah(po.totalAmount)}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setReviewPo(po)}
                          className="px-2 py-1 bg-white text-light-primary border border-light-primary rounded-sm font-label text-[10px] font-bold hover:bg-light-surface-container-low"
                        >
                          Tinjau
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadPdf(po)}
                          className="px-2 py-1 bg-white text-light-primary border border-light-primary rounded-sm font-label text-[10px] font-bold hover:bg-light-surface-container-low"
                        >
                          PDF
                        </button>
                        {po.status !== "selesai" && po.status !== "dibatalkan" && (
                          <>
                            <button
                              type="button"
                              disabled={busyId === po.id}
                              onClick={() => void handleUpdateStatus(po.id, "dibatalkan")}
                              className="px-2 py-1 bg-white text-light-error border border-light-error rounded-sm font-label text-[10px] font-bold"
                            >
                              Batal
                            </button>
                            <button
                              type="button"
                              disabled={busyId === po.id}
                              onClick={() => void handleUpdateStatus(po.id, "selesai")}
                              className="px-2.5 py-1 bg-light-secondary-container text-light-on-secondary-container border border-light-primary rounded-sm font-label text-[10px] font-bold"
                            >
                              Konfirmasi Selesai
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </>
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
            <div className="p-3 bg-light-surface-container-low border border-light-primary rounded-md font-mono text-[11px] flex flex-col gap-1">
              <div className="flex justify-between">
                <span>Tanggal Jadwal:</span>
                <strong>{reviewPo.date}</strong>
              </div>
              <div className="flex justify-between">
                <span>Supplier:</span>
                <strong>{reviewPo.supplierName}</strong>
              </div>
              <div className="flex justify-between">
                <span>Status:</span>
                <strong>{reviewPo.status.toUpperCase()}</strong>
              </div>
            </div>

            {reviewPo.note && (
              <p className="font-body text-[12px] text-light-on-surface-variant bg-white border border-light-outline-variant rounded-md p-2.5">
                {reviewPo.note}
              </p>
            )}

            <div className="border-[1.5px] border-light-primary rounded-md overflow-hidden">
              <table className="w-full text-left border-collapse text-[12px]">
                <thead className="bg-light-primary text-white font-mono text-[10px] uppercase">
                  <tr>
                    <th className="py-2 px-3">Barang</th>
                    <th className="py-2 px-3 text-right">Qty</th>
                    <th className="py-2 px-3 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {reviewPo.items.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-4 text-center text-light-on-surface-variant">
                        Tidak ada rincian barang.
                      </td>
                    </tr>
                  ) : (
                    reviewPo.items.map((it) => (
                      <tr key={it.id} className="border-t border-light-outline-variant/50">
                        <td className="py-2 px-3 font-medium">{it.productName}</td>
                        <td className="py-2 px-3 text-right font-mono text-[11px]">
                          {it.qty} {it.unit}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold">
                          {formatRupiah(it.qty * it.estPrice)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between font-headline text-[14px] font-bold pt-1">
              <span>Total Anggaran</span>
              <span>{formatRupiah(reviewPo.totalAmount)}</span>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleDownloadPdf(reviewPo)}
                className="flex-1 py-2 bg-white text-light-primary border-[1.5px] border-light-primary rounded-md font-label text-[12px] font-bold pixel-shadow-sm"
              >
                Download PDF
              </button>
              {reviewPo.status !== "selesai" && reviewPo.status !== "dibatalkan" && (
                <button
                  type="button"
                  disabled={busyId === reviewPo.id}
                  onClick={async () => {
                    await handleUpdateStatus(reviewPo.id, "selesai");
                    setReviewPo(null);
                  }}
                  className="flex-1 py-2 bg-light-secondary-container text-light-on-secondary-container border-[1.5px] border-light-primary rounded-md font-label text-[12px] font-bold pixel-shadow-sm"
                >
                  Konfirmasi Selesai
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Tambah Jadwal Belanja */}
      <Modal
        open={showAdd}
        onClose={() => setShowAdd(false)}
        title={`Tambah Jadwal Belanja (${selectedDate})`}
      >
        <form onSubmit={handleCreate} className="flex flex-col gap-3">
          <div>
            <label className="font-label text-[11px] font-bold block mb-1">
              Tanggal Belanja
            </label>
            <input
              type="date"
              required
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full px-3 py-2 border-[1.5px] border-light-primary rounded-md font-mono text-[12px]"
            />
          </div>
          <div>
            <label className="font-label text-[11px] font-bold block mb-1">
              Supplier / Tempat Kulakan
            </label>
            <input
              type="text"
              required
              value={supplierName}
              onChange={(e) => setSupplierName(e.target.value)}
              className="w-full px-3 py-2 border-[1.5px] border-light-primary rounded-md font-body text-[12px]"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <label className="font-label text-[11px] font-bold block mb-1">
                Barang Utama
              </label>
              <input
                type="text"
                value={itemText}
                onChange={(e) => setItemText(e.target.value)}
                className="w-full px-3 py-2 border-[1.5px] border-light-primary rounded-md font-body text-[12px]"
              />
            </div>
            <div>
              <label className="font-label text-[11px] font-bold block mb-1">
                Jumlah
              </label>
              <input
                type="number"
                min={1}
                value={itemQty}
                onChange={(e) => setItemQty(e.target.value)}
                className="w-full px-3 py-2 border-[1.5px] border-light-primary rounded-md font-mono text-[12px]"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-label text-[11px] font-bold block mb-1">
                Satuan
              </label>
              <input
                type="text"
                value={itemUnit}
                onChange={(e) => setItemUnit(e.target.value)}
                className="w-full px-3 py-2 border-[1.5px] border-light-primary rounded-md font-body text-[12px]"
              />
            </div>
            <div>
              <label className="font-label text-[11px] font-bold block mb-1">
                Anggaran (Rp)
              </label>
              <input
                type="number"
                required
                min={1000}
                value={budgetLimit}
                onChange={(e) => setBudgetLimit(e.target.value)}
                className="w-full px-3 py-2 border-[1.5px] border-light-primary rounded-md font-mono text-[12px]"
              />
            </div>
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
              className="w-full px-3 py-2 border-[1.5px] border-light-primary rounded-md font-body text-[12px]"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 bg-light-secondary-container text-light-on-secondary-container border-[1.5px] border-light-primary rounded-md font-label text-[12px] font-bold pixel-shadow-sm"
          >
            {saving ? "Menyimpan..." : "Simpan Jadwal"}
          </button>
        </form>
      </Modal>
    </div>
  );
}
