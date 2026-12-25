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
  const { showToast, refresh: refreshGlobal } = useWarvis();
  const today = new Date();
  const todayKey = toDateKey(today.getFullYear(), today.getMonth(), today.getDate());

  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState(todayKey);

  const [schedules, setSchedules] = useState<ScheduleEntry[]>([]);
  const [pendingPlans, setPendingPlans] = useState<PendingPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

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
      setPendingPlans(json.pendingPlans || []);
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
    const map = new Map<string, { scheduled: number; pending: number; done: number }>();
    for (const s of schedules) {
      const cur = map.get(s.date) || { scheduled: 0, pending: 0, done: 0 };
      if (s.status === "selesai") cur.done += 1;
      else if (s.status !== "dibatalkan") cur.scheduled += 1;
      map.set(s.date, cur);
    }
    for (const p of pendingPlans) {
      const cur = map.get(p.date) || { scheduled: 0, pending: 0, done: 0 };
      cur.pending += 1;
      map.set(p.date, cur);
    }
    return map;
  }, [schedules, pendingPlans]);

  const selectedSchedules = schedules.filter((s) => s.date === selectedDate);
  const selectedPending = pendingPlans.filter((p) => p.date === selectedDate);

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

  const handleDecisionPending = async (
    actionId: string,
    decision: "disetujui" | "ditolak"
  ) => {
    setBusyId(actionId);
    try {
      const res = await fetch("/api/approvals/decide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actionId, decision }),
      });
      if (!res.ok) throw new Error("Gagal memproses keputusan.");
      showToast(
        decision === "disetujui"
          ? "Rencana belanja disetujui & masuk jadwal!"
          : "Rencana belanja ditolak.",
        decision === "disetujui" ? "success" : "info"
      );
      await Promise.all([loadData(), refreshGlobal()]);
    } catch {
      showToast("Gagal memproses persetujuan.", "error");
    } finally {
      setBusyId(null);
    }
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
                        {info.pending > 0 && (
                          <span className="px-1 bg-warning text-on-warning rounded-sm font-mono text-[9px] font-bold">
                            {info.pending} AI
                          </span>
                        )}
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
              {selectedSchedules.length + selectedPending.length} Rencana
            </span>
          </div>

          <div className="p-4 flex flex-col gap-3">
            {loading ? (
              <p className="font-body text-[12px] text-light-on-surface-variant py-6 text-center">
                Memuat jadwal...
              </p>
            ) : selectedPending.length === 0 && selectedSchedules.length === 0 ? (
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
                {/* Pending AI Shopping Plans (Needs Confirmation) */}
                {selectedPending.map((plan) => (
                  <div
                    key={plan.id}
                    className="p-3 bg-light-surface-container-low border-[1.5px] border-light-primary rounded-md flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge variant="warning">USULAN AI</StatusBadge>
                      <span className="font-mono text-[11px] font-bold text-light-primary">
                        {formatRupiah(plan.totalAmount)}
                      </span>
                    </div>
                    <p className="font-label text-[13px] font-bold text-light-primary">
                      {plan.title}
                    </p>
                    <p className="font-body text-[12px] text-light-on-surface-variant leading-snug">
                      {plan.summary}
                    </p>
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busyId === plan.id}
                        onClick={() => void handleDecisionPending(plan.id, "ditolak")}
                        className="flex-1 py-1.5 bg-white text-light-error border-[1.5px] border-light-error rounded-sm font-label text-[11px] font-bold"
                      >
                        Tolak
                      </button>
                      <button
                        type="button"
                        disabled={busyId === plan.id}
                        onClick={() => void handleDecisionPending(plan.id, "disetujui")}
                        className="flex-1 py-1.5 bg-light-secondary-container text-light-on-secondary-container border-[1.5px] border-light-primary rounded-sm font-label text-[11px] font-bold pixel-shadow-sm"
                      >
                        Setujui &amp; Jadwalkan
                      </button>
                    </div>
                  </div>
                ))}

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

                    <div className="flex items-center justify-between pt-1 border-t border-light-outline-variant/50">
                      <span className="font-mono text-[12px] font-bold text-light-primary">
                        Total: {formatRupiah(po.totalAmount)}
                      </span>
                      {po.status !== "selesai" && po.status !== "dibatalkan" && (
                        <div className="flex gap-1.5">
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
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        </Card>
      </div>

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
