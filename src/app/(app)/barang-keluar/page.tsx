"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useWarvis } from "@/components/WarvisProvider";
import { formatDateId, daysUntil } from "@/lib/utils";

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProd) return;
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
    <>
      <h1 className="font-headline text-[28px] sm:text-[30px] font-extrabold tracking-tight text-light-primary leading-tight">
        Barang Keluar
      </h1>

      {/* Warvis AI Alert Banner for Expired / Urgent Near-EXP items */}
      <section className="bg-light-primary text-white border-2 border-light-primary rounded-md p-4 pixel-shadow flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/images/mascots/wave.png"
              alt="Warvis AI"
              className="w-14 h-14 object-contain shrink-0 drop-shadow-[0_3px_0_rgba(253,204,34,0.85)]"
              style={{ imageRendering: "pixelated" }}
            />
            <div>
              <span className="px-1.5 py-0.5 bg-light-secondary-container text-light-on-secondary-container font-mono text-[9px] font-bold rounded-sm">
                WARVIS AI DETEKSI
              </span>
              <h2 className="font-headline text-[16px] font-bold text-light-secondary-container mt-0.5">
                {urgentPullAlerts.length > 0
                  ? `Rekomendasi: Tarik ${urgentPullAlerts.length} batch sudah EXP atau segera kedaluwarsa`
                  : "Semua batch aman — belum ada barang wajib ditarik"}
              </h2>
              <p className="font-body text-[12px] text-light-on-primary-container mt-0.5">
                <strong className="text-white">Alasan:</strong>{" "}
                {urgentPullAlerts.length > 0
                  ? `Batch melewati atau mendekati ≤ 10 hari EXP otomatis diblokir dari penjualan normal di Kasir agar mutu barang tetap terjaga.`
                  : "Tidak ditemukan batch melewati tanggal kedaluwarsa maupun sisa umur simpan di bawah 10 hari."}
              </p>
            </div>
          </div>
        </div>

        {urgentPullAlerts.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {urgentPullAlerts.map((item) => (
              <div
                key={item.batch.id}
                className="bg-white text-light-primary border-2 border-light-secondary-container rounded-md p-3 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <span
                    className={`inline-block px-1.5 py-0.5 rounded-sm font-mono text-[9px] font-bold ${
                      item.daysLeft <= 0
                        ? "bg-light-error-container text-light-on-error-container border border-light-error"
                        : "bg-warning-container text-on-warning-container border border-warning"
                    }`}
                  >
                    {item.daysLeft <= 0
                      ? "SUDAH EXP"
                      : `SISA ${item.daysLeft} HARI`}
                  </span>
                  <p className="font-label text-[12px] font-bold truncate mt-1">
                    {item.product.name}
                  </p>
                  <p className="font-mono text-[10px] text-light-on-surface-variant">
                    {item.batch.batchCode} • {item.batch.qty}{" "}
                    {item.product.unit}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => selectAlertBatch(item)}
                  className="shrink-0 px-2.5 py-1.5 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-label text-[11px] font-bold pixel-shadow-sm"
                >
                  Tarik
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-5 bg-white border-2 border-light-primary rounded-md pixel-shadow overflow-hidden">
          <div className="p-3 bg-light-surface-container-low border-b-2 border-light-primary flex gap-2">
            <button
              type="button"
              onClick={() => setMode("manual")}
              className={`flex-1 py-1.5 border-2 border-light-primary rounded-md font-label text-[12px] font-bold ${
                mode === "manual"
                  ? "bg-light-primary text-light-secondary-container"
                  : "bg-white text-light-primary"
              }`}
            >
              Input Manual
            </button>
            <button
              type="button"
              onClick={() => setMode("foto")}
              className={`flex-1 py-1.5 border-2 border-light-primary rounded-md font-label text-[12px] font-bold ${
                mode === "foto"
                  ? "bg-light-primary text-light-secondary-container"
                  : "bg-white text-light-primary"
              }`}
            >
              Foto (Opsional AI)
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-4 flex flex-col gap-3">
            {mode === "foto" && (
              <div className="p-3 bg-light-surface-container-low border-2 border-dashed border-light-primary rounded-md flex flex-col gap-2">
                <p className="font-body text-[12px] text-light-on-surface">
                  Unggah/ambil foto barang rusak atau lewat EXP. AI akan membaca nama barang &amp; kondisi, Anda cukup mengonfirmasi kebenarannya.
                </p>
                <label
                  className={`w-full text-center cursor-pointer py-2 bg-light-secondary-container border-2 border-light-primary rounded-md font-label text-[12px] font-bold pixel-shadow-sm ${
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
                  {scanning ? "Membaca Foto dengan AI..." : "Ambil / Pilih Foto"}
                </label>
                {aiDetected && (
                  <div className="p-2.5 bg-warning-container text-on-warning-container border border-warning rounded-md text-[12px] flex flex-col gap-0.5">
                    <span>
                      <strong>Hasil Baca AI ({aiDetected.confidence}%):</strong>{" "}
                      {aiDetected.name}
                      {aiDetected.batchCode ? ` • Batch ${aiDetected.batchCode}` : ""}
                    </span>
                    <span className="text-[11px]">
                      {aiDetected.productId
                        ? aiDetected.conditionNote
                        : `Belum cocok otomatis di katalog — silakan pilih produk secara manual di bawah. (${aiDetected.conditionNote})`}
                    </span>
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="font-label text-[11px] font-bold block mb-1">
                Pilih Barang (Konfirmasi)
              </label>
              <select
                value={effectiveProductId}
                onChange={(e) => {
                  setProductId(e.target.value);
                  setSelectedBatchId(null);
                }}
                className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-body-sm bg-white"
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
                <label className="font-label text-[11px] font-bold block mb-1">
                  Alasan Keluar
                </label>
                <select
                  value={reasonType}
                  onChange={(e) =>
                    setReasonType(e.target.value as StockOutReason)
                  }
                  className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-body-sm bg-white"
                >
                  <option value="expired">Kedaluwarsa (EXP)</option>
                  <option value="damaged">Barang Rusak</option>
                  <option value="lost">Hilang / Selisih</option>
                  <option value="return_supplier">Retur Supplier</option>
                  <option value="adjustment">Penyesuaian Opname</option>
                </select>
              </div>
              <div>
                <label className="font-label text-[11px] font-bold block mb-1">
                  Jumlah ({selectedProd?.unit || "pcs"})
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-mono text-body-sm tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="font-label text-[11px] font-bold block mb-1">
                Keterangan / Bukti
              </label>
              <textarea
                rows={2}
                required
                value={reasonText}
                onChange={(e) => setReasonText(e.target.value)}
                className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-body-sm"
              />
            </div>

            <button
              type="submit"
              disabled={saving || scanning || !selectedProd}
              className="w-full py-2.5 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-headline text-[14px] font-bold pixel-shadow-sm disabled:opacity-50"
            >
              {saving ? "Menyimpan..." : "Konfirmasi & Catat Barang Keluar"}
            </button>
          </form>
        </section>

        <section className="lg:col-span-7 h-full flex flex-col bg-white border-2 border-light-primary rounded-md pixel-shadow overflow-hidden">
          <div className="px-4 py-3 bg-light-primary text-white border-b-2 border-light-primary flex items-center justify-between gap-3">
            <h2 className="font-headline text-title-md font-bold text-light-secondary-container">
              Riwayat Barang Keluar Non-Penjualan
            </h2>
            <span className="shrink-0 px-2 py-1 bg-light-secondary-container text-light-on-secondary-container border border-light-primary rounded-sm font-mono text-[11px] font-bold">
              {nonSaleMovements.length} catatan
            </span>
          </div>
          <div className="min-h-0 flex-1 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-100 dark:bg-[#0B1120] text-[#09111F] dark:text-[#94A3B8] border-b-2 border-light-primary dark:border-[#334155]">
                <tr>
                  <th className="px-4 py-2.5 font-label text-[12px] font-bold">
                    Waktu
                  </th>
                  <th className="px-4 py-2.5 font-label text-[12px] font-bold">
                    Nama Barang
                  </th>
                  <th className="px-4 py-2.5 font-label text-[12px] font-bold">
                    Alasan
                  </th>
                  <th className="px-4 py-2.5 font-label text-[12px] font-bold text-right">
                    Jumlah
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {nonSaleMovements.map((m) => {
                  const unit = data.products.find(
                    (p) => p.id === m.productId
                  )?.unit;
                  return (
                    <tr key={m.id}>
                      <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums">
                        {formatDateId(m.createdAt)}
                      </td>
                      <td className="px-4 py-2.5 font-label text-[12px] font-bold text-light-primary">
                        {m.productName}
                      </td>
                      <td className="px-4 py-2.5 font-body text-[12px] text-light-on-surface-variant">
                        {m.reason}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <span className="inline-flex whitespace-nowrap px-2 py-1 bg-light-error-container text-light-on-error-container border border-light-error rounded-sm font-mono text-[12px] font-bold tabular-nums">
                          {m.qty}
                          {unit ? ` ${unit}` : ""}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {user.role === "owner" && (
            <div className="mt-auto px-4 pt-3 pb-3 border-t border-light-outline-variant">
              <Link
                href="/laporan"
                className="font-label text-[12px] font-bold text-light-primary underline underline-offset-2 hover:text-light-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container"
              >
                Lihat semua riwayat di Laporan &amp; Riwayat →
              </Link>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
