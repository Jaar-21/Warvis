"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useWarvis } from "@/components/WarvisProvider";
import { formatDateId, daysUntil } from "@/lib/utils";
import { PageHeader } from "@/components/ui";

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

export default function BarangKeluarPage() {
  const { user, data, refresh, showToast } = useWarvis();
  const [mode, setMode] = useState<"manual" | "foto">("manual");
  const [productId, setProductId] = useState("");
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [reasonType, setReasonType] = useState<StockOutReason>("expired");
  const [qty, setQty] = useState("1");
  const [reasonText, setReasonText] = useState(
    "Lewat tanggal kedaluwarsa, ditarik dari rak display."
  );
  const [aiDetected, setAiDetected] = useState<AiDetectedInfo | null>(null);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);

  const effectiveProductId =
    productId && data.products.some((p) => p.id === productId)
      ? productId
      : data.products[0]?.id || "";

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

  const selectedProd =
    data.products.find((p) => p.id === effectiveProductId) || data.products[0];

  // Warvis AI scans active batches for expired or urgent near-EXP items to pull out
  const urgentPullAlerts = useMemo(() => {
    return data.batches
      .map((b) => {
        const prod = data.products.find((p) => p.id === b.productId);
        const left = daysUntil(b.expiryDate);
        if (!prod || b.qty <= 0 || left === null || left > 10) return null;
        return { batch: b, product: prod, daysLeft: left };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [data.batches, data.products]);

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
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/stock-out/extract", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Gagal membaca foto barang dengan AI.");
      }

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProd) return;
    const qtyNum = Number(qty);
    if (!Number.isInteger(qtyNum) || qtyNum <= 0) {
      showToast("Jumlah barang keluar minimal 1.", "error");
      return;
    }
    if (qtyNum > maxAllowedQty) {
      showToast(
        selectedBatch
          ? `Jumlah keluar (${qtyNum}) melebihi stok batch (${selectedBatch.qty} ${selectedProd.unit}).`
          : `Jumlah keluar (${qtyNum}) melebihi total stok (${selectedProd.totalStock} ${selectedProd.unit}).`,
        "error"
      );
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/stock-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: selectedProd.id,
          ...(selectedBatchId ? { batchId: selectedBatchId } : {}),
          type: reasonType,
          qty: Number(qty),
          reason: reasonText,
          actor: data.settings?.ownerName || "Pak Budi",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal mencatat barang keluar");
      showToast(json.message, "success");
      setAiDetected(null);
      setSelectedBatchId(null);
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

  return (
    <div className="flex flex-col gap-6 pb-8">
      <PageHeader
        title="Barang Keluar"
        description="Tarik stok kedaluwarsa atau catat barang keluar non-penjualan."
      />

      {/* Batch Expiry Pull Alert */}
      {urgentPullAlerts.length === 0 ? (
        <div className="px-4 py-3 flex items-center gap-2.5 border-2 border-[#09111F] dark:border-slate-500 shadow-[4px_4px_0_#09111F] dark:shadow-[4px_4px_0_#030712] rounded-md bg-emerald-100 dark:bg-emerald-950/60">
          <span className="material-symbols-outlined text-emerald-700 dark:text-emerald-300 text-[20px]">
            verified
          </span>
          <p className="font-headline text-[13px] font-bold text-[#09111F] dark:text-slate-100">
            Semua batch aman, belum ada barang yang perlu ditarik.
          </p>
        </div>
      ) : (
        <section className="border-2 border-[#09111F] dark:border-slate-500 shadow-[4px_4px_0_#09111F] dark:shadow-[4px_4px_0_#030712] rounded-md bg-[#FFD028]/15 dark:bg-[#0D1629] overflow-hidden">
          <div className="px-4 py-2.5 bg-[#FFD028] text-[#09111F] border-b-2 border-[#09111F] dark:border-slate-500 flex items-center justify-between gap-2">
            <h2 className="font-headline text-[14px] font-extrabold tracking-tight">
              Perlu ditarik dari rak
            </h2>
            <span className="font-mono text-[11px] font-bold tabular-nums px-2 py-0.5 bg-[#09111F] text-[#FFD028] rounded-sm">
              {urgentPullAlerts.length} batch
            </span>
          </div>

          <ul className="divide-y-2 divide-[#09111F]/20 dark:divide-slate-700 bg-white dark:bg-[#0D1629]">
            {urgentPullAlerts.map((item) => (
              <li
                key={item.batch.id}
                className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span
                    className={`inline-flex shrink-0 items-center px-2 py-0.5 border-2 border-[#09111F] rounded-sm font-mono text-[11px] font-bold tabular-nums ${
                      item.daysLeft <= 0
                        ? "bg-red-500 text-white"
                        : "bg-[#FFD028] text-[#09111F]"
                    }`}
                  >
                    {item.daysLeft <= 0
                      ? "Lewat EXP"
                      : `Sisa ${item.daysLeft} hari`}
                  </span>
                  <span className="font-headline text-[14px] font-bold text-[#09111F] dark:text-white truncate">
                    {item.product.name}
                  </span>
                  <span className="font-mono text-[12px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                    {item.batch.qty} {item.product.unit}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => selectAlertBatch(item)}
                  className="shrink-0 bg-[#FFD028] text-[#09111F] border-2 border-[#09111F] font-headline font-bold shadow-[2px_2px_0_#09111F] dark:shadow-[2px_2px_0_#030712] rounded-sm px-4 py-1.5 text-[12px] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none hover:brightness-95 transition-all"
                >
                  Tarik
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 border-2 border-[#09111F] dark:border-slate-500 shadow-[4px_4px_0_#09111F] dark:shadow-[4px_4px_0_#030712] rounded-md bg-white dark:bg-[#0D1629] overflow-hidden">
          <div className="grid grid-cols-2 border-b-2 border-[#09111F] dark:border-slate-500">
            <button
              type="button"
              onClick={() => setMode("manual")}
              className={`py-2.5 font-headline text-[13px] transition-colors border-r-2 border-[#09111F] dark:border-slate-500 ${
                mode === "manual"
                  ? "bg-[#09111F] text-[#FFD028] font-extrabold"
                  : "bg-white dark:bg-[#0D1629] text-[#09111F] dark:text-slate-200 font-bold hover:bg-slate-100 dark:hover:bg-slate-800/60"
              }`}
            >
              Manual
            </button>
            <button
              type="button"
              onClick={() => setMode("foto")}
              className={`py-2.5 font-headline text-[13px] transition-colors ${
                mode === "foto"
                  ? "bg-[#09111F] text-[#FFD028] font-extrabold"
                  : "bg-white dark:bg-[#0D1629] text-[#09111F] dark:text-slate-200 font-bold hover:bg-slate-100 dark:hover:bg-slate-800/60"
              }`}
            >
              Scan / Foto
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4">
            {mode === "foto" && (
              <div className="p-3.5 bg-[#FEF9E7] dark:bg-amber-500/10 border-2 border-dashed border-[#09111F] dark:border-slate-500 rounded-sm flex flex-col gap-2.5">
                <p className="font-body text-[12px] text-[#09111F] dark:text-slate-200">
                  Foto barang rusak atau lewat EXP untuk dibaca otomatis.
                </p>
                <label
                  className={`w-full text-center cursor-pointer py-2 bg-[#FFD028] text-[#09111F] border-2 border-[#09111F] rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#09111F] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all ${
                    scanning ? "opacity-50 pointer-events-none" : ""
                  }`}
                >
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="environment"
                    disabled={scanning}
                    className="hidden"
                    onChange={handlePhotoScan}
                  />
                  {scanning ? "Membaca foto..." : "Ambil / Pilih foto"}
                </label>
                {aiDetected && (
                  <div className="p-2.5 bg-warning-container text-on-warning-container border-2 border-[#09111F] rounded-sm text-[12px] flex flex-col gap-0.5">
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

            <div>
              <label className="font-headline text-[12px] font-bold text-[#09111F] dark:text-slate-100 block mb-1.5">
                Barang
              </label>
              <select
                value={effectiveProductId}
                onChange={(e) => {
                  setProductId(e.target.value);
                  setSelectedBatchId(null);
                }}
                className="w-full px-3 py-2 border-2 border-[#09111F] dark:border-slate-500 rounded-sm font-body text-[13px] font-medium bg-white dark:bg-[#0D1629] text-[#09111F] dark:text-slate-100"
              >
                {data.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (Stok: {p.totalStock} {p.unit})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="font-headline text-[12px] font-bold text-[#09111F] dark:text-slate-100 block mb-1.5">
                  Alasan
                </label>
                <select
                  value={reasonType}
                  onChange={(e) =>
                    setReasonType(e.target.value as StockOutReason)
                  }
                  className="w-full px-3 py-2 border-2 border-[#09111F] dark:border-slate-500 rounded-sm font-body text-[13px] font-medium bg-white dark:bg-[#0D1629] text-[#09111F] dark:text-slate-100"
                >
                  <option value="expired">Kedaluwarsa (EXP)</option>
                  <option value="damaged">Barang Rusak</option>
                  <option value="lost">Hilang / Selisih</option>
                  <option value="return_supplier">Retur Supplier</option>
                  <option value="adjustment">Penyesuaian Opname</option>
                </select>
              </div>
              <div>
                <label className="font-headline text-[12px] font-bold text-[#09111F] dark:text-slate-100 block mb-1.5">
                  Qty ({selectedProd?.unit || "pcs"})
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="w-full px-3 py-2 border-2 border-[#09111F] dark:border-slate-500 rounded-sm font-mono text-[13px] font-bold tabular-nums bg-white dark:bg-[#0D1629] text-[#09111F] dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="font-headline text-[12px] font-bold text-[#09111F] dark:text-slate-100 block mb-1.5">
                Keterangan
              </label>
              <textarea
                rows={2}
                required
                value={reasonText}
                onChange={(e) => setReasonText(e.target.value)}
                className="w-full px-3 py-2 border-2 border-[#09111F] dark:border-slate-500 rounded-sm font-body text-[13px] bg-white dark:bg-[#0D1629] text-[#09111F] dark:text-slate-100"
              />
            </div>

            <button
              type="submit"
              disabled={saving || scanning || !selectedProd}
              className="w-full bg-[#FFD028] text-[#09111F] border-2 border-[#09111F] font-extrabold shadow-[3px_3px_0_#09111F] dark:shadow-[3px_3px_0_#030712] rounded-sm py-2.5 font-headline text-[14px] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none transition-all hover:brightness-95 disabled:opacity-50"
            >
              {saving ? "Menyimpan..." : "Catat barang keluar"}
            </button>
          </form>
        </section>

        <section className="lg:col-span-7 flex flex-col border-2 border-[#09111F] dark:border-slate-500 shadow-[4px_4px_0_#09111F] dark:shadow-[4px_4px_0_#030712] rounded-md bg-white dark:bg-[#0D1629] overflow-hidden">
          <div className="px-4 py-3 bg-[#09111F] text-white border-b-2 border-[#09111F] dark:border-slate-500 flex items-center justify-between gap-3">
            <h2 className="font-headline text-[15px] font-extrabold text-[#FFD028] tracking-tight">
              Riwayat barang keluar
            </h2>
            <span className="shrink-0 px-2 py-0.5 bg-[#FFD028] text-[#09111F] rounded-sm font-mono text-[11px] font-bold tabular-nums">
              {nonSaleMovements.length}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-100 dark:bg-[#09111F]/80 text-[#09111F] dark:text-slate-300 border-b-2 border-[#09111F] dark:border-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-headline text-[12px] font-bold">
                    Waktu
                  </th>
                  <th className="px-4 py-2.5 font-headline text-[12px] font-bold">
                    Barang
                  </th>
                  <th className="px-4 py-2.5 font-headline text-[12px] font-bold">
                    Alasan
                  </th>
                  <th className="px-4 py-2.5 font-headline text-[12px] font-bold text-right">
                    Qty
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#09111F]/15 dark:divide-slate-800">
                {nonSaleMovements.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-4 py-8 text-center font-body text-[13px] text-slate-500 dark:text-slate-400"
                    >
                      Belum ada catatan barang keluar.
                    </td>
                  </tr>
                ) : (
                  nonSaleMovements.map((m) => {
                    const unit = data.products.find(
                      (p) => p.id === m.productId
                    )?.unit;
                    return (
                      <tr key={m.id}>
                        <td className="px-4 py-3 font-mono text-[12px] text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                          {formatDateId(m.createdAt)}
                        </td>
                        <td className="px-4 py-3 font-headline text-[13px] font-bold text-[#09111F] dark:text-white">
                          {m.productName}
                        </td>
                        <td className="px-4 py-3 font-body text-[12px] text-slate-600 dark:text-slate-300">
                          {m.reason}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <span className="inline-flex px-2 py-0.5 bg-red-100 dark:bg-red-950/60 text-red-800 dark:text-red-300 border-2 border-[#09111F] dark:border-red-500 rounded-sm font-mono text-[12px] font-bold tabular-nums">
                            {m.qty}
                            {unit ? ` ${unit}` : ""}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {user.role === "owner" && (
            <div className="px-4 py-3 border-t-2 border-[#09111F] dark:border-slate-600 bg-slate-50 dark:bg-[#09111F]/40 flex items-center justify-end">
              <Link
                href="/laporan"
                className="font-headline text-[12px] font-bold text-[#09111F] dark:text-[#FFD028] underline underline-offset-4 hover:opacity-75"
              >
                Semua riwayat →
              </Link>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
