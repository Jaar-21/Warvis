"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useWarvis } from "@/components/WarvisProvider";
import { formatDateId, daysUntil } from "@/lib/utils";
import { Modal, PageHeader } from "@/components/ui";
import { PixelSelect } from "@/components/ui/PixelSelect";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { compressImageForUpload, parseVisionApiResponse } from "@/lib/imageCompress";

type StockOutReason =
  | "expired"
  | "damaged"
  | "lost"
  | "return_supplier"
  | "adjustment";

interface AiDetectedInfo {
  productId: string | null;
  name: string;
  confidence: number;
  batchCode: string | null;
  conditionNote: string;
}

const REASON_OPTIONS: Array<{
  value: StockOutReason;
  label: string;
  defaultNote: string;
}> = [
  { value: "expired", label: "Kedaluwarsa", defaultNote: "Barang kedaluwarsa" },
  { value: "damaged", label: "Rusak", defaultNote: "Barang rusak" },
  { value: "adjustment", label: "Dipakai sendiri", defaultNote: "Dipakai sendiri" },
  { value: "lost", label: "Hilang", defaultNote: "Barang hilang / selisih" },
];

const REASON_BADGE_MAP: Record<string, { label: string; cls: string }> = {
  expired: { label: "Kedaluwarsa", cls: "bg-[#FEE2E2] text-[#991B1B] border-[#DC2626]" },
  damaged: { label: "Rusak", cls: "bg-[#FFEDD5] text-[#9A3412] border-[#EA580C]" },
  lost: { label: "Hilang", cls: "bg-[#F3E8FF] text-[#6B21A8] border-[#9333EA]" },
  return_supplier: { label: "Retur Supplier", cls: "bg-[#DBEAFE] text-[#1E40AF] border-[#2563EB]" },
  adjustment: { label: "Penyesuaian", cls: "bg-[#E2E8F0] text-[#0F172A] border-[#475569]" },
};

const NEO_BTN =
  "border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all";

export default function BarangKeluarPage() {
  const { user, data, loading, error, refresh, showToast } = useWarvis();
  const [mode, setMode] = useState<"manual" | "foto">("manual");
  const [productId, setProductId] = useState("");
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [reasonType, setReasonType] = useState<StockOutReason>("expired");
  const [isCustomReason, setIsCustomReason] = useState(false);
  const [qty, setQty] = useState("1");
  const [qtyError, setQtyError] = useState<string | null>(null);
  const [confirmStockOut, setConfirmStockOut] = useState<{
    productId: string;
    productName: string;
    unit: string;
    qty: number;
    reason: string;
    batchId?: string;
  } | null>(null);
  const [reasonText, setReasonText] = useState("");
  const [aiDetected, setAiDetected] = useState<AiDetectedInfo | null>(null);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);

  const activeProducts = useMemo(
    () => data.products.filter((p) => p.active !== false),
    [data.products]
  );

  const selectedProd =
    productId ? activeProducts.find((p) => p.id === productId) ?? null : null;

  useEffect(() => {
    let active = true;
    const poll = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/scanner/events?mode=keluar&status=pending", {
          cache: "no-store",
        });
        if (!res.ok) return;
        const json = await res.json();
        const events = Array.isArray(json.events) ? json.events : [];
        if (events.length === 0 || !active) return;

        for (const ev of events) {
          await fetch("/api/scanner/events", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: ev.id }),
          });
        }
        const payload = events[0]?.payload || {};
        const matchedProductId = payload.matchedProductId
          ? String(payload.matchedProductId)
          : null;
        const confidencePct =
          typeof payload.confidence === "number"
            ? Math.round(payload.confidence * (payload.confidence <= 1 ? 100 : 1))
            : 80;
        const conditionNote = String(
          payload.conditionNote || "Diterima dari HP Pemindai."
        );
        const rawName = String(payload.productName || payload.rawName || "Barang");
        const validReasons: StockOutReason[] = [
          "expired",
          "damaged",
          "lost",
          "return_supplier",
          "adjustment",
        ];
        const nextReason = validReasons.includes(payload.suggestedReason)
          ? (payload.suggestedReason as StockOutReason)
          : "damaged";

        setMode("foto");
        setAiDetected({
          productId: matchedProductId,
          name: rawName,
          confidence: confidencePct,
          batchCode: payload.batchCode ? String(payload.batchCode) : null,
          conditionNote,
        });
        if (matchedProductId) {
          setProductId(matchedProductId);
        }
        setSelectedBatchId(payload.batchId ? String(payload.batchId) : null);
        setReasonType(nextReason);
        if (Number(payload.qty) > 0) setQty(String(Number(payload.qty)));
        setReasonText(conditionNote);
        showToast(
          `Foto barang keluar "${rawName}" diterima dari HP Pemindai!`,
          "info"
        );
      } catch {
        // abaikan error polling sementara
      }
    };

    const timer = window.setInterval(poll, 3000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [showToast]);

  // Warvis AI scans active batches for expired or urgent near-EXP items to pull out
  const urgentPullAlerts = useMemo(() => {
    return data.batches
      .map((b) => {
        const prod = activeProducts.find((p) => p.id === b.productId);
        const left = daysUntil(b.expiryDate);
        if (!prod || b.qty <= 0 || left === null || left > 10) return null;
        return { batch: b, product: prod, daysLeft: left };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [data.batches, activeProducts]);

  const nonSaleMovements = data.movements.filter(
    (m) => m.qty < 0 && m.type !== "sale"
  );

  const selectAlertBatch = (item: {
    batch: (typeof data.batches)[number];
    product: (typeof data.products)[number];
    daysLeft: number;
  }) => {
    setMode("manual");
    setProductId(item.product.id);
    setSelectedBatchId(item.batch.id);
    setReasonType("expired");
    setQty(String(item.batch.qty));
    setReasonText(
      item.daysLeft <= 0
        ? `Batch ${item.batch.batchCode} sudah melewati EXP (${formatDateId(item.batch.expiryDate)}), wajib ditarik dari rak.`
        : `Batch ${item.batch.batchCode} tinggal ${item.daysLeft} hari EXP (${formatDateId(item.batch.expiryDate)}), ditarik lebih awal.`
    );
    showToast(`Form diisi otomatis untuk ${item.product.name}.`, "info");
  };

  const handlePhotoScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setScanning(true);
    showToast("AI sedang membaca foto barang keluar...", "info");
    try {
      const compressedFile = await compressImageForUpload(file);
      const formData = new FormData();
      formData.append("file", compressedFile);

      const res = await fetch("/api/stock-out/extract", {
        method: "POST",
        body: formData,
      });
      const json = await parseVisionApiResponse<{
        matchedProductId?: string | null;
        confidence?: number;
        conditionNote?: string;
        productName?: string;
        rawName?: string;
        batchCode?: string | null;
        batchId?: string | null;
        suggestedReason?: StockOutReason;
        qty?: number;
      }>(res, "Gagal membaca foto barang dengan AI.");

      const matchedProductId = json.matchedProductId
        ? String(json.matchedProductId)
        : null;
      const confidencePct = Math.round(Number(json.confidence || 0.8) * 100);
      const conditionNote = String(
        json.conditionNote || "Terdeteksi dari foto untuk dikonfirmasi."
      );

      setAiDetected({
        productId: matchedProductId,
        name: String(json.productName || json.rawName || "Barang"),
        confidence: confidencePct,
        batchCode: json.batchCode ? String(json.batchCode) : null,
        conditionNote,
      });

      if (matchedProductId) {
        setProductId(matchedProductId);
        setSelectedBatchId(json.batchId ? String(json.batchId) : null);
        setReasonType(json.suggestedReason || "damaged");
        if (Number(json.qty) > 0) setQty(String(Number(json.qty)));
        setReasonText(conditionNote);
        showToast(
          `AI mengenali "${json.productName}" (${confidencePct}%). Periksa lalu konfirmasi!`,
          "success"
        );
      } else {
        setSelectedBatchId(null);
        setReasonText(conditionNote);
        showToast(
          `AI membaca "${json.rawName}", namun belum cocok dengan produk toko. Pilih produk secara manual.`,
          "info"
        );
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Gagal memindai foto.",
        "error"
      );
    } finally {
      setScanning(false);
    }
  };

  const selectedBatch = selectedBatchId
    ? data.batches.find((b) => b.id === selectedBatchId) ?? null
    : null;
  const maxAllowedQty = selectedBatch
    ? selectedBatch.qty
    : selectedProd?.totalStock ?? 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProd) return;
    setQtyError(null);
    const qtyNum = Number(qty);
    if (!Number.isInteger(qtyNum) || qtyNum <= 0) {
      const msg = "Jumlah barang keluar minimal 1.";
      setQtyError(msg);
      showToast(msg, "error");
      return;
    }
    if (qtyNum > maxAllowedQty) {
      const msg = selectedBatch
        ? `Jumlah keluar (${qtyNum}) melebihi stok batch (${selectedBatch.qty} ${selectedProd.unit}).`
        : `Jumlah keluar (${qtyNum}) melebihi total stok (${selectedProd.totalStock} ${selectedProd.unit}).`;
      setQtyError(msg);
      showToast(msg, "error");
      return;
    }
    const fallbackReason =
      REASON_OPTIONS.find((r) => r.value === reasonType)?.defaultNote ||
      "Barang keluar non-penjualan";
    const finalReason =
      reasonText.trim().length >= 3 ? reasonText.trim() : fallbackReason;
    setConfirmStockOut({
      productId: selectedProd.id,
      productName: selectedProd.name,
      unit: selectedProd.unit,
      qty: qtyNum,
      reason: finalReason,
      batchId: selectedBatchId || undefined,
    });
  };

  const executeStockOut = async () => {
    if (!confirmStockOut) return;
    const payload = confirmStockOut;
    setConfirmStockOut(null);
    setSaving(true);
    try {
      const res = await fetch("/api/stock-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: payload.productId,
          ...(payload.batchId ? { batchId: payload.batchId } : {}),
          type: reasonType,
          qty: payload.qty,
          reason: payload.reason,
          actor: data.settings?.ownerName || "Pak Budi",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal mencatat barang keluar");
      showToast(json.message, "success");
      setAiDetected(null);
      setSelectedBatchId(null);
      setReasonText("");
      setQty("1");
      setQtyError(null);
      await refresh();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Terjadi kesalahan",
        "error"
      );
    } finally {
      setSaving(false);
    }
  };

  const qtyNumVal = Number(qty) || 1;

  return (
    <div className="flex flex-col gap-6 pb-8">
      <PageHeader title="Barang Keluar" />

      {error && (
        <div
          role="alert"
          className="px-4 py-3.5 bg-[#FEF2F2] dark:bg-red-950/40 text-[#991B1B] dark:text-red-200 border-2 border-[#00142F] dark:border-red-500 rounded-sm shadow-[4px_4px_0_#00142F] flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 font-body text-[13px] font-semibold">
            <MaterialIcon name="error" className="text-[18px]" />
            <span>Gagal memuat data barang keluar: {error}</span>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            className="px-3.5 py-1.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#00142F] cursor-pointer"
          >
            Coba lagi
          </button>
        </div>
      )}

      {loading && data.products.length === 0 ? (
        <div className="flex flex-col gap-6 animate-pulse">
          <div className="h-14 border-2 border-[#00142F] dark:border-slate-500 rounded-md bg-white dark:bg-[#0D1629] px-4 flex items-center gap-3 shadow-[4px_4px_0_#00142F]">
            <div className="h-5 w-5 rounded-sm bg-slate-200 dark:bg-slate-700" />
            <div className="h-4 w-72 rounded-sm bg-slate-200 dark:bg-slate-700" />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 h-[420px] border-2 border-[#00142F] dark:border-slate-500 rounded-md bg-white dark:bg-[#0D1629] shadow-[4px_4px_0_#00142F] overflow-hidden">
              <div className="h-11 bg-[#00142F]" />
              <div className="p-5 flex flex-col gap-4">
                <div className="h-10 w-48 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                <div className="h-10 w-full bg-slate-200 dark:bg-slate-700 rounded-sm" />
                <div className="h-10 w-64 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                <div className="h-10 w-36 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                <div className="h-10 w-full bg-slate-200 dark:bg-slate-700 rounded-sm" />
                <div className="h-11 w-full bg-slate-300 dark:bg-slate-600 rounded-sm mt-2" />
              </div>
            </div>
            <div className="lg:col-span-6 h-[420px] border-2 border-[#00142F] dark:border-slate-500 rounded-md bg-white dark:bg-[#0D1629] shadow-[4px_4px_0_#00142F] overflow-hidden">
              <div className="h-11 bg-[#00142F]" />
              <div className="p-5 flex flex-col gap-3">
                {[0, 1, 2, 3].map((idx) => (
                  <div key={idx} className="h-14 w-full bg-slate-200 dark:bg-slate-700 rounded-sm" />
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
      <>
      {/* Batch Expiry Pull Alert */}
      {urgentPullAlerts.length === 0 ? (
        <div className="px-4 py-3 flex items-center gap-2.5 border-2 border-[#00142F] dark:border-slate-500 shadow-[4px_4px_0_#00142F] dark:shadow-[4px_4px_0_#030712] rounded-md bg-emerald-100 dark:bg-emerald-950/60">
          <MaterialIcon name="verified" className="material-symbols-outlined text-emerald-700 dark:text-emerald-300 text-[20px]" />
          <p className="font-headline text-[13px] font-bold text-[#00142F] dark:text-slate-100">
            Semua batch aman, belum ada barang yang perlu ditarik.
          </p>
        </div>
      ) : (
        <section className="border-2 border-[#00142F] dark:border-slate-500 shadow-[4px_4px_0_#00142F] dark:shadow-[4px_4px_0_#030712] rounded-md bg-white dark:bg-[#0D1629] overflow-hidden">
          <div className="px-4 py-2.5 bg-[#FDCC22] text-[#00142F] border-b-2 border-[#00142F] dark:border-slate-500">
            <h2 className="font-headline text-[14px] font-extrabold tracking-tight">
              Perlu ditarik dari rak ({urgentPullAlerts.length})
            </h2>
          </div>

          <ul className="divide-y divide-[#00142F]/20 dark:divide-slate-700 bg-white dark:bg-[#0D1629]">
            {urgentPullAlerts.map((item) => (
              <li
                key={item.batch.id}
                className="flex items-center justify-between gap-3 px-4 py-3.5"
              >
                <div className="min-w-0">
                  <p className="font-headline text-[14px] font-extrabold text-[#00142F] dark:text-white truncate">
                    {item.product.name}
                  </p>
                  <p className="font-body text-[12px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                    {item.batch.qty} {item.product.unit} ·{" "}
                    {item.daysLeft <= 0
                      ? "lewat EXP"
                      : `sisa ${item.daysLeft} hari`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => selectAlertBatch(item)}
                  className={`shrink-0 bg-[#FDCC22] text-[#00142F] font-headline font-bold px-4 py-1.5 text-[12px] hover:brightness-95 ${NEO_BTN}`}
                >
                  Tarik {item.batch.qty} {item.product.unit}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Catat barang keluar */}
        <section className="lg:col-span-6 flex flex-col border-2 border-[#00142F] dark:border-slate-500 shadow-[4px_4px_0_#00142F] dark:shadow-[4px_4px_0_#030712] rounded-md bg-white dark:bg-[#0D1629] overflow-hidden">
          <div className="px-5 py-3 bg-[#00142F] text-white border-b-2 border-[#00142F] dark:border-slate-500">
            <h2 className="font-headline text-[15px] font-extrabold tracking-tight">
              Catat barang keluar
            </h2>
          </div>

          <form onSubmit={handleSubmit} noValidate className="p-5 flex flex-col gap-4">
            {/* Mode Toggle Buttons (Unified Segmented Bar) */}
            <div className="inline-flex self-start items-center gap-1 p-1 bg-light-surface-container-low border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F]">
              <button
                type="button"
                onClick={() => setMode("manual")}
                className={`min-h-8 px-3.5 py-1 rounded-sm font-mono text-[11px] font-bold transition-all cursor-pointer ${
                  mode === "manual"
                    ? "bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] shadow-[2px_2px_0_#00142F]"
                    : "bg-transparent text-[#00142F] dark:text-slate-200 border-2 border-transparent hover:bg-white/70"
                }`}
              >
                Catat Manual
              </button>
              <button
                type="button"
                onClick={() => setMode("foto")}
                className={`min-h-8 px-3.5 py-1 rounded-sm font-mono text-[11px] font-bold transition-all cursor-pointer ${
                  mode === "foto"
                    ? "bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] shadow-[2px_2px_0_#00142F]"
                    : "bg-transparent text-[#00142F] dark:text-slate-200 border-2 border-transparent hover:bg-white/70"
                }`}
              >
                Scan / Foto
              </button>
            </div>

            {mode === "foto" && (
              <div className="p-3.5 bg-[#FEF9E7] dark:bg-amber-500/10 border-2 border-dashed border-[#00142F] dark:border-slate-500 rounded-sm flex flex-col gap-2.5">
                <p className="font-body text-[12px] text-[#00142F] dark:text-slate-200">
                  Foto barang rusak atau lewat EXP untuk dibaca otomatis.
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <label
                    className={`flex-1 min-w-[140px] text-center cursor-pointer py-2 px-3 bg-[#FDCC22] text-[#00142F] font-headline text-[12px] font-bold ${NEO_BTN} ${
                      scanning ? "opacity-50 pointer-events-none" : ""
                    }`}
                  >
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={scanning}
                      className="hidden"
                      onChange={handlePhotoScan}
                    />
                    {scanning ? "Membaca foto..." : "Pilih foto"}
                  </label>
                  <Link
                    href="/hp-pemindai"
                    className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#00142F] text-[#FDCC22] font-headline text-[12px] font-bold hover:brightness-110 ${NEO_BTN}`}
                  >
                    <MaterialIcon name="qr_code_scanner" className="material-symbols-outlined text-[16px]" />
                    <span>Buka Scan</span>
                  </Link>
                </div>
                {aiDetected && (
                  <div className="p-2.5 bg-warning-container text-on-warning-container border-2 border-[#00142F] rounded-sm text-[12px] flex flex-col gap-0.5">
                    <span>
                      <strong>Terbaca ({aiDetected.confidence}%):</strong>{" "}
                      {aiDetected.name}
                      {aiDetected.batchCode ? ` • ${aiDetected.batchCode}` : ""}
                    </span>
                    <span className="text-[11px]">
                      {aiDetected.productId
                        ? aiDetected.conditionNote
                        : `Belum cocok di katalog — pilih manual di bawah. (${aiDetected.conditionNote})`}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Barang Dropdown */}
            <div>
              <label className="font-headline text-[13px] font-bold text-[#00142F] dark:text-slate-100 block mb-1.5">
                Barang
              </label>
              <PixelSelect
                ariaLabel="Pilih barang"
                placeholder="Pilih barang..."
                value={productId}
                onChange={(nextId) => {
                  setProductId(nextId);
                  setSelectedBatchId(null);
                  setQtyError(null);
                }}
                options={[
                  { value: "", label: "Pilih barang..." },
                  ...activeProducts.map((p) => ({
                    value: p.id,
                    label: `${p.name} (Stok: ${p.totalStock} ${p.unit})`,
                  })),
                ]}
              />
              {!loading && !error && activeProducts.length === 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-2 font-body text-[12px] text-slate-600 dark:text-slate-300">
                  <span>Belum ada barang aktif di toko.</span>
                  <Link
                    href="/barang-stok"
                    className="font-headline font-bold underline text-[#00142F] dark:text-[#FDCC22]"
                  >
                    Tambah Barang
                  </Link>
                </div>
              )}
            </div>

            {/* Alasan Pill Buttons */}
            <div>
              <label className="font-headline text-[13px] font-bold text-[#00142F] dark:text-slate-100 block mb-1.5">
                Alasan
              </label>
              <div className="flex flex-wrap gap-2">
                {REASON_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setReasonType(opt.value);
                      setIsCustomReason(false);
                    }}
                    className={`px-3 py-1.5 font-headline text-[12px] font-bold cursor-pointer ${NEO_BTN} ${
                      !isCustomReason && reasonType === opt.value
                        ? "bg-[#FDCC22] text-[#00142F]"
                        : "bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setReasonType("adjustment");
                    setIsCustomReason(true);
                  }}
                  className={`px-3 py-1.5 font-headline text-[12px] font-bold cursor-pointer ${NEO_BTN} ${
                    isCustomReason
                      ? "bg-[#FDCC22] text-[#00142F]"
                      : "bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  }`}
                >
                  Lainnya
                </button>
              </div>
            </div>

            {/* Jumlah Stepper */}
            <div>
              <label className="font-headline text-[13px] font-bold text-[#00142F] dark:text-slate-100 block mb-1.5">
                Jumlah{selectedProd ? ` (${selectedProd.unit})` : ""}
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setQty(String(Math.max(1, qtyNumVal - 1)))}
                  aria-label="Kurangi jumlah"
                  className={`w-10 h-10 inline-flex items-center justify-center bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-white font-headline text-[16px] font-bold hover:bg-slate-50 dark:hover:bg-slate-800 ${NEO_BTN}`}
                >
                  −
                </button>
                <input
                  type="number"
                  value={qty}
                  onChange={(e) => {
                    setQty(e.target.value);
                    if (qtyError) setQtyError(null);
                  }}
                  aria-invalid={Boolean(qtyError)}
                  className={`w-20 h-10 px-2 border-2 rounded-sm shadow-[2px_2px_0_#00142F] font-headline text-[14px] font-extrabold text-center tabular-nums bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-100 outline-none focus:ring-2 ${
                    qtyError
                      ? "border-[#DC2626] focus:ring-[#DC2626]"
                      : "border-[#00142F] dark:border-slate-500 focus:ring-[#FDCC22]"
                  }`}
                />
                <button
                  type="button"
                  onClick={() => {
                    setQty(String(qtyNumVal + 1));
                    if (qtyError) setQtyError(null);
                  }}
                  aria-label="Tambah jumlah"
                  className={`w-10 h-10 inline-flex items-center justify-center bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-white font-headline text-[16px] font-bold hover:bg-slate-50 dark:hover:bg-slate-800 ${NEO_BTN}`}
                >
                  +
                </button>
              </div>
              {qtyError && (
                <p role="alert" className="mt-1.5 font-body text-[12px] font-semibold text-[#B91C1C] dark:text-red-400">
                  {qtyError}
                </p>
              )}
            </div>

            {/* Keterangan (opsional) */}
            <div>
              <label className="font-headline text-[13px] font-bold text-[#00142F] dark:text-slate-100 block mb-1.5">
                Keterangan (opsional)
              </label>
              <input
                type="text"
                value={reasonText}
                onChange={(e) => setReasonText(e.target.value)}
                placeholder="Contoh: kemasan sobek"
                className="w-full px-3 py-2.5 border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] font-body text-[14px] font-semibold bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-100 placeholder:text-slate-400 outline-none focus:bg-[#FEF9C3]/35 focus:ring-2 focus:ring-[#FDCC22]"
              />
            </div>

            <button
              type="submit"
              disabled={saving || scanning || !selectedProd}
              className={`w-full rounded-md py-2.5 inline-flex items-center justify-center gap-2 font-headline text-[14px] font-extrabold transition-all ${
                !selectedProd
                  ? "bg-[#FEF08A] text-[#00142F]/45 border-2 border-[#00142F]/30 cursor-not-allowed"
                  : "bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] shadow-[3px_3px_0_#00142F] dark:shadow-[3px_3px_0_#030712] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none hover:brightness-95 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
              }`}
            >
              {saving && (
                <MaterialIcon name="progress_activity" className="text-[16px] animate-spin" />
              )}
              <span>
                {saving
                  ? "Menyimpan..."
                  : !selectedProd
                  ? "Pilih barang dulu"
                  : "Catat barang keluar"}
              </span>
            </button>
          </form>
        </section>

        {/* Right: Riwayat barang keluar */}
        <section className="lg:col-span-6 flex flex-col max-h-[520px] lg:max-h-none lg:h-0 lg:min-h-full border-2 border-[#00142F] dark:border-slate-500 shadow-[4px_4px_0_#00142F] dark:shadow-[4px_4px_0_#030712] rounded-md bg-white dark:bg-[#0D1629] overflow-hidden">
          <div className="shrink-0 px-5 py-3 bg-[#00142F] text-white border-b-2 border-[#00142F] dark:border-slate-500">
            <h2 className="font-headline text-[15px] font-extrabold tracking-tight">
              Riwayat barang keluar ({nonSaleMovements.length})
            </h2>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#00142F]/20 dark:divide-slate-700">
            {nonSaleMovements.length === 0 ? (
              <p className="px-5 py-8 text-center font-body text-[13px] text-slate-500 dark:text-slate-400">
                Belum ada catatan barang keluar.
              </p>
            ) : (
              nonSaleMovements.map((m) => {
                const unit = data.products.find(
                  (p) => p.id === m.productId
                )?.unit;
                const badge = REASON_BADGE_MAP[m.type] || {
                  label: m.type || "Keluar",
                  cls: "bg-[#E2E8F0] text-[#0F172A] border-[#475569]",
                };
                return (
                  <div
                    key={m.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-headline text-[14px] font-extrabold text-[#00142F] dark:text-white truncate">
                          {m.productName}
                        </p>
                        <span className={`px-1.5 py-0.5 rounded-sm border font-mono text-[10px] font-bold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </div>
                      <p className="font-body text-[12px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {formatDateId(m.createdAt)} · {m.reason}
                      </p>
                    </div>
                    <span className="shrink-0 inline-flex items-center px-2.5 py-1 bg-[#FF6B6B] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold tabular-nums shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712]">
                      {m.qty}
                      {unit ? ` ${unit}` : ""}
                    </span>
                  </div>
                );
              })
            )}
          </div>

          {user.role === "owner" && (
            <div className="mt-auto shrink-0 px-5 py-3 border-t border-[#00142F]/20 dark:border-slate-700 flex justify-end">
              <Link
                href="/laporan?tab=keluar"
                className="inline-flex items-center gap-1.5 px-3 py-1 bg-white dark:bg-[#0F1D36] text-[#00142F] dark:text-[#FDCC22] border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] hover:bg-[#FEF9C3] dark:hover:bg-slate-800 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
              >
                Semua riwayat →
              </Link>
            </div>
          )}
        </section>
      </div>
      </>
      )}

      <Modal
        open={Boolean(confirmStockOut)}
        onClose={() => setConfirmStockOut(null)}
        title="Konfirmasi Barang Keluar?"
        description="Stok toko akan langsung dikurangi sesuai catatan ini."
        className="sm:max-w-md"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setConfirmStockOut(null)}
              className="px-4 py-2 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#00142F] hover:bg-[#FEF9C3] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => void executeStockOut()}
              className="px-4 py-2 bg-[#DC2626] text-white border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-extrabold shadow-[3px_3px_0_#00142F] hover:bg-[#B91C1C] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
            >
              Ya, Catat Keluar
            </button>
          </div>
        }
      >
        {confirmStockOut && (
          <div className="p-3 bg-[#FEF2F2] dark:bg-red-950/30 border-2 border-[#00142F] rounded-sm shadow-[3px_3px_0_#00142F] font-mono text-[12px] flex flex-col gap-2">
            <span className="w-fit px-2 py-0.5 bg-[#DC2626] text-white border-2 border-[#00142F] rounded-sm text-[10px] font-extrabold uppercase">
              Verifikasi Stok Keluar
            </span>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-400">Barang</span>
              <strong className="text-[#00142F] dark:text-white text-right">{confirmStockOut.productName}</strong>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-400">Jumlah keluar</span>
              <strong className="text-[#DC2626]">-{confirmStockOut.qty} {confirmStockOut.unit}</strong>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-400">Alasan</span>
              <strong className="text-[#00142F] dark:text-slate-200 text-right">{confirmStockOut.reason}</strong>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
