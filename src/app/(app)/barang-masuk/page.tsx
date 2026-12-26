"use client";

import React, { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { useWarvis } from "@/components/WarvisProvider";
import { PROVINCE_MAPS, PROVINCE_NAMES } from "@/lib/provinces";
import { formatRupiah } from "@/lib/utils";
import { PageHeader } from "@/components/ui";

interface IntakeRow {
  id: string;
  matchedProductId: string | null;
  rawName: string;
  brand: string;
  unit: string;
  qtyPhoto: number;
  qtyReceipt: number;
  buyPrice: number;
  sellPrice: number;
  expiryDate: string;
  confidence: number;
  poStatus: string;
}

const STATUS_LABELS: Record<string, string> = {
  cocok: "Cocok",
  selisih_jumlah: "Jumlah beda",
  harga_naik: "Harga beli naik",
  belum_difoto: "Belum difoto",
  barang_baru: "Barang baru",
};

function getStatusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status.replace(/_/g, " ");
}

function getStatusBadgeClass(status: string): string {
  if (status === "cocok") {
    return "bg-[#4ADE80] text-[#00142F] border-[#00142F]";
  }
  if (
    status === "selisih_jumlah" ||
    status === "harga_naik" ||
    status === "belum_difoto"
  ) {
    return "bg-[#FDCC22] text-[#00142F] border-[#00142F]";
  }
  return "bg-[#7DD3FC] text-[#00142F] border-[#00142F]";
}

export default function BarangMasukPage() {
  const { data, loading, error, refresh, showToast } = useWarvis();
  const [step, setStep] = useState<1 | 2 | "manual">(1);
  const [editedRows, setEditedRows] = useState<IntakeRow[] | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  const [activeSupplier, setActiveSupplier] = useState<string | null>(null);
  const [aiBatchReady, setAiBatchReady] = useState(false);
  const [freshBatchMode, setFreshBatchMode] = useState(false);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);

  // Catat manual tanpa foto + pilihan wilayah asal
  const [manualProvinceOverride, setManualProvinceOverride] = useState<string | null>(null);
  const [manualRegionOverride, setManualRegionOverride] = useState<string | null>(null);
  const manualProvince = manualProvinceOverride ?? (data.settings?.province || "DI Yogyakarta");
  const manualRegion = manualRegionOverride ?? (data.settings?.homeRegion || "Kab. Sleman");
  const [manualSupplier, setManualSupplier] = useState("");
  const [manualSelectedProdId, setManualSelectedProdId] = useState("");
  const [manualName, setManualName] = useState("");
  const [manualBrand, setManualBrand] = useState("");
  const [manualUnit, setManualUnit] = useState("pcs");
  const [manualQty, setManualQty] = useState("1");
  const [manualBuyPrice, setManualBuyPrice] = useState("");
  const [manualSellPrice, setManualSellPrice] = useState("");
  const [manualExpiry, setManualExpiry] = useState("");
  const [manualRows, setManualRows] = useState<IntakeRow[]>([]);

  useEffect(() => {
    return () => {
      if (receiptPreviewUrl && receiptPreviewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(receiptPreviewUrl);
      }
    };
  }, [receiptPreviewUrl]);

  const initialRecord = freshBatchMode ? undefined : data.intakeDrafts[0];
  const currentRecordId = activeBatchId || initialRecord?.id || null;
  const isCurrentRecordSaved =
    !aiBatchReady && !freshBatchMode && initialRecord?.status === "dikonfirmasi";

  const rows = useMemo(() => {
    if (editedRows !== null) return editedRows;
    if (freshBatchMode || !initialRecord) return [];
    return data.intakeItems
      .filter((it) => it.draftId === initialRecord.id)
      .map((it) => ({
        id: it.id,
        matchedProductId: it.matchedProductId,
        rawName: it.rawName,
        brand: it.brand || "Umum",
        unit: it.unit,
        qtyPhoto: it.qtyPhoto,
        qtyReceipt: it.qtyReceipt,
        buyPrice: it.buyPrice,
        sellPrice: it.sellPrice,
        expiryDate: it.expiryDate || "",
        confidence: it.confidence,
        poStatus: it.poStatus,
      }));
  }, [editedRows, freshBatchMode, initialRecord, data.intakeItems]);

  useEffect(() => {
    let active = true;
    const poll = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/scanner/events?mode=nota&status=pending", {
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
        const latest = events[0];
        const stage = latest?.payload?.stage;
        setFreshBatchMode(false);
        setAiBatchReady(true);
        setEditedRows(null);
        setActionError(null);
        if (latest?.payload?.draftId) {
          setActiveBatchId(String(latest.payload.draftId));
        }
        if (stage === "nota") setStep(2);
        await refresh();
        showToast(
          stage === "nota"
            ? "Nota dari HP Pemindai diterima dan dicocokkan!"
            : "Foto barang dari HP Pemindai diterima!",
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
  }, [refresh, showToast]);

  const uploadedPhotoRows = useMemo(
    () => rows.filter((r) => r.qtyPhoto > 0),
    [rows]
  );

  const receiptUploaded = useMemo(
    () => rows.some((r) => r.qtyReceipt > 0),
    [rows]
  );

  const totalBelanja = useMemo(
    () => rows.reduce((sum, r) => sum + r.qtyReceipt * r.buyPrice, 0),
    [rows]
  );

  const mismatches = useMemo(
    () =>
      rows.filter(
        (r) =>
          r.qtyPhoto !== r.qtyReceipt ||
          r.poStatus === "harga_naik" ||
          r.poStatus === "selisih_jumlah" ||
          r.poStatus === "belum_difoto"
      ),
    [rows]
  );

  const updateRow = (id: string, patch: Partial<IntakeRow>) => {
    setEditedRows(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeRow = (id: string) => {
    setEditedRows(rows.filter((r) => r.id !== id));
  };

  const handleStartNewShipment = () => {
    setActiveBatchId(null);
    setEditedRows([]);
    setActiveSupplier(null);
    setAiBatchReady(false);
    setFreshBatchMode(true);
    setActionError(null);
    if (receiptPreviewUrl && receiptPreviewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(receiptPreviewUrl);
    }
    setReceiptPreviewUrl(null);
    setStep(1);
    showToast("Kiriman baru dimulai. Silakan foto barang yang datang.", "info");
  };

  const uploadAndExtract = async (file: File, mode: "kemasan" | "nota") => {
    setExtracting(true);
    setActionError(null);
    showToast(
      mode === "kemasan"
        ? "Sedang membaca foto barang..."
        : "Sedang membaca foto nota dan mencocokkan barang...",
      "info"
    );
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("mode", mode);

      const reusableRecordId =
        activeBatchId && !isCurrentRecordSaved
          ? activeBatchId
          : !freshBatchMode && initialRecord?.status === "draf"
          ? initialRecord.id
          : null;
      if (reusableRecordId) {
        formData.append("draftId", reusableRecordId);
      }

      if (mode === "nota") {
        if (receiptPreviewUrl && receiptPreviewUrl.startsWith("blob:")) {
          URL.revokeObjectURL(receiptPreviewUrl);
        }
        setReceiptPreviewUrl(URL.createObjectURL(file));
      }

      const res = await fetch("/api/intake/extract", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Gagal membaca foto. Coba foto ulang yang lebih jelas.");
      }

      const extractedRows: IntakeRow[] = (json.items || []).map(
        (it: Record<string, unknown>) => ({
          id: String(it.id),
          matchedProductId: it.matchedProductId
            ? String(it.matchedProductId)
            : null,
          rawName: String(it.rawName || "Barang"),
          brand: String(it.brand || "Umum"),
          unit: String(it.unit || "pcs"),
          qtyPhoto: Number(it.qtyPhoto || 0),
          qtyReceipt: Number(it.qtyReceipt || 0),
          buyPrice: Number(it.buyPrice || 0),
          sellPrice: Number(it.sellPrice || 0),
          expiryDate: it.expiryDate ? String(it.expiryDate) : "",
          confidence: Number(it.confidence || 0.8),
          poStatus: String(it.poStatus || "barang_baru"),
        })
      );

      setFreshBatchMode(false);
      setActiveBatchId(json.draftId || null);
      setActiveSupplier(json.supplierName || "Supplier Nota");
      setAiBatchReady(true);
      setEditedRows(extractedRows);

      if (mode === "nota") {
        setStep(2);
      }

      showToast(
        mode === "kemasan"
          ? `Foto barang terbaca (${extractedRows.length} jenis barang).`
          : `Nota selesai dicocokkan: ${extractedRows.length} jenis barang (${json.summary?.mismatches ?? 0} perlu dicek).`,
        "success"
      );
      await refresh();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Gagal membaca foto.";
      setActionError(msg);
      showToast(msg, "error");
    } finally {
      setExtracting(false);
    }
  };

  const handleAddPhotoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void uploadAndExtract(file, "kemasan");
    e.target.value = "";
  };

  const handleUploadReceipt = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void uploadAndExtract(file, "nota");
    e.target.value = "";
  };

  const handleConfirm = async () => {
    setActionError(null);
    if (!currentRecordId) {
      const msg = "Belum ada kiriman barang masuk untuk disimpan.";
      setActionError(msg);
      showToast(msg, "error");
      return;
    }
    if (rows.length === 0) {
      const msg = "Daftar barang masuk masih kosong.";
      setActionError(msg);
      showToast(msg, "error");
      return;
    }
    const zeroQty = rows.find((r) => r.qtyReceipt < 1);
    if (zeroQty) {
      const msg = `Isi jumlah di nota atau hapus barang "${zeroQty.rawName}".`;
      setActionError(msg);
      showToast(msg, "error");
      return;
    }
    const invalidPrice = rows.find((r) => r.buyPrice < 1 || r.sellPrice < 1);
    if (invalidPrice) {
      const msg = `Harga beli dan harga jual untuk "${invalidPrice.rawName}" harus lebih dari 0.`;
      setActionError(msg);
      showToast(msg, "error");
      return;
    }
    const missingExp = rows.find((r) => !r.expiryDate);
    if (missingExp) {
      const msg = `Tanggal kedaluwarsa untuk "${missingExp.rawName}" wajib diisi sebelum disimpan.`;
      setActionError(msg);
      showToast(msg, "error");
      return;
    }

    setConfirming(true);
    try {
      const res = await fetch("/api/intake/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draftId: currentRecordId,
          items: rows,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Gagal menyimpan barang ke stok.");
      }
      showToast(
        json.idempotent
          ? "Kiriman barang ini sudah disimpan sebelumnya."
          : `${rows.length} barang berhasil disimpan ke stok dan modal rata-rata diperbarui.`,
        "success"
      );
      setAiBatchReady(false);
      await refresh();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Gagal menyimpan barang ke stok.";
      setActionError(msg);
      showToast(msg, "error");
    } finally {
      setConfirming(false);
    }
  };

  const manualRegionOptions = (
    PROVINCE_MAPS[manualProvince] || PROVINCE_MAPS["DI Yogyakarta"]
  ).counties.map((c) => c.name);

  const handleSelectManualProduct = (prodId: string) => {
    setManualSelectedProdId(prodId);
    const prod = data.products.find((p) => p.id === prodId);
    if (prod) {
      setManualName(prod.name);
      setManualBrand(prod.brand || "Umum");
      setManualUnit(prod.unit);
      setManualBuyPrice(String(prod.hpp || ""));
      setManualSellPrice(String(prod.sellPrice || ""));
    }
  };

  const handleAddManualRow = () => {
    const qtyNum = Number(manualQty) || 0;
    const buyNum = Number(manualBuyPrice) || 0;
    const sellNum = Number(manualSellPrice) || 0;
    if (!manualName.trim()) {
      showToast("Nama barang wajib diisi.", "error");
      return;
    }
    if (qtyNum < 1 || buyNum < 1 || sellNum < 1) {
      showToast("Jumlah, harga beli, dan harga jual harus lebih dari 0.", "error");
      return;
    }
    if (!manualExpiry) {
      showToast("Tanggal kedaluwarsa wajib diisi.", "error");
      return;
    }
    setManualRows((prev) => [
      ...prev,
      {
        id: `man-row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        matchedProductId: manualSelectedProdId || null,
        rawName: manualName.trim(),
        brand: manualBrand.trim() || "Umum",
        unit: manualUnit.trim() || "pcs",
        qtyPhoto: qtyNum,
        qtyReceipt: qtyNum,
        buyPrice: buyNum,
        sellPrice: sellNum,
        expiryDate: manualExpiry,
        confidence: 1,
        poStatus: "cocok",
      },
    ]);
    setManualSelectedProdId("");
    setManualName("");
    setManualBrand("");
    setManualQty("1");
    setManualBuyPrice("");
    setManualSellPrice("");
    setManualExpiry("");
  };

  const handleConfirmManual = async () => {
    if (manualRows.length === 0) {
      showToast("Tambahkan minimal 1 barang terlebih dahulu.", "error");
      return;
    }
    setConfirming(true);
    try {
      const originRegion = `${manualRegion}, ${manualProvince}`;
      const res = await fetch("/api/intake/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          manualEntry: true,
          originRegion,
          supplierName: manualSupplier.trim() || undefined,
          items: manualRows,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan barang masuk.");
      showToast(
        `${manualRows.length} barang berhasil disimpan ke stok dan modal rata-rata diperbarui.`,
        "success"
      );
      setManualRows([]);
      setManualSupplier("");
      await refresh();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Gagal menyimpan barang ke stok.", "error");
    } finally {
      setConfirming(false);
    }
  };

  const supplierLabel =
    activeSupplier ||
    (!freshBatchMode ? initialRecord?.supplierName : null) ||
    "Belum ada foto nota";

  const displayedReceiptImage =
    receiptPreviewUrl || (!freshBatchMode ? initialRecord?.receiptPhotoUrl : null);

  const step1Done = step === 2 || isCurrentRecordSaved;
  const step2Done = isCurrentRecordSaved;

  return (
    <div className="flex flex-col gap-5 pb-10">
      <PageHeader
        title="Barang Masuk"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setStep(step === "manual" ? 1 : "manual")}
              className={`min-h-10 px-4 py-2 border-2 border-light-primary rounded-md font-label text-[12px] font-bold pixel-shadow-sm active:translate-y-[1px] transition-all ${
                step === "manual"
                  ? "bg-light-secondary-container text-light-on-secondary-container"
                  : "bg-white text-light-primary hover:bg-light-surface-container-low"
              }`}
            >
              {step === "manual" ? "Kembali ke Foto" : "Catat Manual"}
            </button>
            <button
              type="button"
              onClick={handleStartNewShipment}
              className="min-h-10 px-4 py-2 border-2 border-light-primary rounded-md font-label text-[12px] font-bold bg-light-secondary-container text-light-on-secondary-container pixel-shadow-sm hover:bg-dark-secondary active:translate-y-[1px] transition-all"
            >
              Mulai Kiriman Baru
            </button>
          </div>
        }
      />

      {/* 2-Step Progress Bar */}
      <nav
        aria-label="Tahapan barang masuk"
        className="grid grid-cols-1 sm:grid-cols-2 border-2 border-light-primary rounded-md overflow-hidden bg-[var(--bg-surface)] pixel-shadow-sm divide-y sm:divide-y-0 sm:divide-x divide-light-primary/30 dark:divide-[#2B4570]"
      >
        <button
          type="button"
          onClick={() => setStep(1)}
          className={`flex items-center gap-2.5 px-4 py-2.5 text-left font-headline text-sm font-semibold transition-colors ${
            step === 1 && !isCurrentRecordSaved
              ? "bg-[#00142F] text-white dark:bg-[#060C18]"
              : step1Done
              ? "bg-success-container text-on-success-container hover:brightness-95"
              : "text-light-primary hover:bg-light-surface-container-low"
          }`}
        >
          <span
            className={`w-6 h-6 rounded-sm font-headline text-xs font-bold flex items-center justify-center shrink-0 tabular-nums ${
              step === 1 && !isCurrentRecordSaved
                ? "bg-[#FDCC22] text-[#00142F]"
                : "border border-current bg-white/60 dark:bg-black/20"
            }`}
          >
            1
          </span>
          <span>{step1Done ? "Foto barang (selesai)" : "Foto barang"}</span>
        </button>

        <button
          type="button"
          onClick={() => setStep(2)}
          className={`flex items-center gap-2.5 px-4 py-2.5 text-left font-headline text-sm font-semibold transition-colors ${
            step === 2 && !isCurrentRecordSaved
              ? "bg-[#00142F] text-white dark:bg-[#060C18]"
              : step2Done
              ? "bg-success-container text-on-success-container hover:brightness-95"
              : "text-light-primary hover:bg-light-surface-container-low"
          }`}
        >
          <span
            className={`w-6 h-6 rounded-sm font-headline text-xs font-bold flex items-center justify-center shrink-0 tabular-nums ${
              step === 2 && !isCurrentRecordSaved
                ? "bg-[#FDCC22] text-[#00142F]"
                : "border border-current bg-white/60 dark:bg-black/20"
            }`}
          >
            2
          </span>
          <span>
            {step2Done ? "Cocokkan dengan nota (selesai)" : "Cocokkan dengan nota"}
          </span>
        </button>
      </nav>

      {/* Global Error State */}
      {error && (
        <div className="p-4 bg-light-error-container text-light-on-error-container border-[1.5px] border-light-error rounded-md flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-body text-[13px] font-medium">
            <span className="material-symbols-outlined shrink-0">error</span>
            <span>Gagal memuat data barang masuk: {error}</span>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            className="px-3 py-1.5 bg-[var(--bg-surface)] text-light-primary border border-light-error rounded-md font-label text-[12px] font-bold"
          >
            Muat ulang
          </button>
        </div>
      )}

      {/* Action / Upload / Validation Error Banner */}
      {actionError && (
        <div className="p-3.5 bg-light-error-container text-light-on-error-container border-[1.5px] border-light-error rounded-md flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-body text-[13px] font-medium">
            <span className="material-symbols-outlined shrink-0">warning</span>
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="font-label text-[12px] font-bold underline shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Already Saved State */}
      {isCurrentRecordSaved && currentRecordId && (
        <div className="p-3.5 bg-success-container text-on-success-container border-[1.5px] border-success rounded-md flex flex-wrap items-center justify-between gap-3 font-label text-[13px] font-bold">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined shrink-0">verified</span>
            <span>
              Kiriman ini sudah tersimpan ke stok toko. Klik &ldquo;Mulai kiriman baru&rdquo; untuk mencatat kiriman berikutnya.
            </span>
          </div>
        </div>
      )}

      {/* Initial Loading State */}
      {loading && rows.length === 0 && step !== "manual" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-[var(--bg-surface)] border-2 border-light-primary rounded-lg p-6 pixel-shadow animate-pulse flex flex-col gap-4">
            <div className="h-52 rounded-md bg-light-surface-container" />
            <div className="h-4 w-2/3 rounded bg-light-surface-container" />
          </div>
          <div className="lg:col-span-5 bg-[var(--bg-surface)] border-2 border-light-primary rounded-lg p-5 animate-pulse flex flex-col gap-3">
            <div className="h-5 w-1/2 rounded bg-light-surface-container" />
            <div className="h-12 rounded bg-light-surface-container" />
            <div className="h-12 rounded bg-light-surface-container" />
            <div className="h-10 rounded bg-light-surface-container mt-2" />
          </div>
        </div>
      ) : step === "manual" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 bg-[var(--bg-surface)] border-[1.5px] border-light-primary rounded-lg p-5 flex flex-col gap-3.5">
            <div>
              <h2 className="font-headline text-lg font-bold tracking-tight text-light-primary">
                Catat Barang Masuk Manual
              </h2>
              <p className="font-body text-sm text-light-on-surface-variant mt-1 leading-relaxed">
                Catat barang masuk langsung beserta asal wilayahnya tanpa perlu foto nota.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="font-body text-xs font-semibold block mb-1">
                  Provinsi Asal
                </label>
                <select
                  value={manualProvince}
                  onChange={(e) => {
                    const nextProv = e.target.value;
                    setManualProvinceOverride(nextProv);
                    const firstCounty = PROVINCE_MAPS[nextProv]?.counties[0]?.name || "";
                    if (firstCounty) setManualRegionOverride(firstCounty);
                  }}
                  className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-sm bg-[var(--bg-surface)]"
                >
                  {PROVINCE_NAMES.map((prov) => (
                    <option key={prov} value={prov}>
                      {prov}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-body text-xs font-semibold block mb-1">
                  Kabupaten / Kota Asal
                </label>
                <select
                  value={manualRegion}
                  onChange={(e) => setManualRegionOverride(e.target.value)}
                  className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-sm bg-[var(--bg-surface)]"
                >
                  {manualRegionOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="font-body text-xs font-semibold block mb-1">
                Pemasok / Distributor (Opsional)
              </label>
              <input
                type="text"
                value={manualSupplier}
                onChange={(e) => setManualSupplier(e.target.value)}
                placeholder="Contoh: Grosir Jaya"
                className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-sm bg-[var(--bg-surface)]"
              />
            </div>

            <div>
              <label className="font-body text-xs font-semibold block mb-1">
                Pilih Produk yang Sudah Ada (Opsional)
              </label>
              <select
                value={manualSelectedProdId}
                onChange={(e) => handleSelectManualProduct(e.target.value)}
                className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-sm bg-[var(--bg-surface)]"
              >
                <option value="">-- Ketik Barang Baru atau Pilih Produk --</option>
                {data.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.unit})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="sm:col-span-2">
                <label className="font-body text-xs font-semibold block mb-1">
                  Nama Barang
                </label>
                <input
                  type="text"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="Nama barang"
                  className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-sm bg-[var(--bg-surface)]"
                />
              </div>
              <div>
                <label className="font-body text-xs font-semibold block mb-1">
                  Satuan
                </label>
                <input
                  type="text"
                  value={manualUnit}
                  onChange={(e) => setManualUnit(e.target.value)}
                  placeholder="pcs / kg / bks"
                  className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-sm bg-[var(--bg-surface)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <label className="font-body text-xs font-semibold block mb-1">
                  Jumlah
                </label>
                <input
                  type="number"
                  min={1}
                  value={manualQty}
                  onChange={(e) => setManualQty(e.target.value)}
                  className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-sm font-medium tabular-nums bg-[var(--bg-surface)]"
                />
              </div>
              <div>
                <label className="font-body text-xs font-semibold block mb-1">
                  Harga Beli
                </label>
                <input
                  type="number"
                  min={1}
                  value={manualBuyPrice}
                  onChange={(e) => setManualBuyPrice(e.target.value)}
                  placeholder="Rp"
                  className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-sm font-medium tabular-nums bg-[var(--bg-surface)]"
                />
              </div>
              <div>
                <label className="font-body text-xs font-semibold block mb-1">
                  Harga Jual
                </label>
                <input
                  type="number"
                  min={1}
                  value={manualSellPrice}
                  onChange={(e) => setManualSellPrice(e.target.value)}
                  placeholder="Rp"
                  className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-sm font-medium tabular-nums bg-[var(--bg-surface)]"
                />
              </div>
              <div>
                <label className="font-body text-xs font-semibold block mb-1">
                  Kedaluwarsa
                </label>
                <input
                  type="date"
                  value={manualExpiry}
                  onChange={(e) => setManualExpiry(e.target.value)}
                  className="w-full px-2 py-2 border-2 border-light-primary rounded-md font-body text-xs font-medium tabular-nums bg-[var(--bg-surface)]"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleAddManualRow}
              className="w-full py-2.5 bg-[#00142F] text-[#FDCC22] dark:bg-[#060C18] border-2 border-light-primary rounded-md font-headline text-sm font-semibold"
            >
              + Tambah ke Daftar
            </button>
          </section>

          <section className="lg:col-span-7 bg-[var(--bg-surface)] border-2 border-light-primary rounded-lg pixel-shadow overflow-hidden flex flex-col justify-between">
            <div>
              <div className="px-4 py-3 bg-[#00142F] text-white dark:bg-[#060C18] border-b-2 border-light-primary flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-headline text-base font-bold text-[#FDCC22]">
                  Daftar Barang Masuk Manual ({manualRows.length})
                </h2>
                <span className="font-body text-xs font-medium text-white/85">
                  Wilayah: {manualRegion}, {manualProvince}
                </span>
              </div>

              <div className="p-4 flex flex-col gap-2.5">
                {manualRows.length === 0 ? (
                  <div className="p-8 border-2 border-dashed border-light-outline-variant rounded-md text-center font-body text-sm text-light-on-surface-variant">
                    Belum ada barang ditambahkan. Isi formulir di kiri lalu klik Tambah ke Daftar.
                  </div>
                ) : (
                  manualRows.map((r) => (
                    <div
                      key={r.id}
                      className="p-3 bg-light-surface-container-low border border-light-primary/30 rounded-md flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-headline text-sm font-semibold text-light-primary truncate">
                          {r.rawName} ({r.qtyReceipt} {r.unit})
                        </p>
                        <p className="font-body text-xs text-light-on-surface-variant tabular-nums mt-0.5">
                          Beli {formatRupiah(r.buyPrice)} · Jual {formatRupiah(r.sellPrice)} · Kedaluwarsa {r.expiryDate}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setManualRows((prev) => prev.filter((x) => x.id !== r.id))}
                        className="inline-flex items-center px-2.5 py-1 bg-[#DC2626] text-white border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] hover:bg-[#B91C1C] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer shrink-0"
                      >
                        Hapus
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="p-4 bg-light-surface-container-low border-t-2 border-light-primary flex flex-wrap items-center justify-between gap-3">
              <p className="font-body text-[12px] text-light-on-surface-variant">
                Stok &amp; modal rata-rata langsung diperbarui saat disimpan.
              </p>
              <button
                type="button"
                disabled={confirming || manualRows.length === 0}
                onClick={handleConfirmManual}
                className="px-5 py-2 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-md font-headline text-[14px] font-bold pixel-shadow-sm disabled:opacity-50"
              >
                {confirming ? "Menyimpan..." : "Simpan ke stok"}
              </button>
            </div>
          </section>
        </div>
      ) : step === 1 ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Panel: Capture / Upload */}
          <section className="lg:col-span-7 bg-[var(--bg-surface)] border-2 border-light-primary rounded-lg p-4 sm:p-5 pixel-shadow flex flex-col gap-3.5 h-full">
            <div
              className={`flex-1 border-2 border-dashed border-light-primary/40 dark:border-[#2B4570] rounded-lg px-4 py-10 sm:py-14 bg-[#FEF9E7] dark:bg-[#162744] flex flex-col items-center justify-center text-center gap-3 ${
                extracting || isCurrentRecordSaved ? "opacity-60 pointer-events-none" : ""
              }`}
            >
              <h2 className="font-headline text-xl sm:text-2xl font-bold tracking-tight text-light-primary">
                Foto barang yang baru datang
              </h2>
              <p className="font-body text-sm text-light-on-surface-variant max-w-md leading-relaxed">
                Satu jenis barang per foto. Pastikan nama dan tanggal kedaluwarsanya terbaca.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-3 mt-1">
                <label className="cursor-pointer px-5 py-2.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-md font-headline text-sm font-semibold pixel-shadow-sm hover:brightness-95 transition-all">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="environment"
                    disabled={extracting || isCurrentRecordSaved}
                    className="hidden"
                    onChange={handleAddPhotoFile}
                  />
                  {extracting ? "Membaca foto..." : "Ambil foto"}
                </label>

                <label className="cursor-pointer px-5 py-2.5 bg-[var(--bg-surface)] text-light-primary border-[1.5px] border-light-primary rounded-md font-headline text-sm font-semibold hover:bg-light-surface-container-low transition-colors">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={extracting || isCurrentRecordSaved}
                    className="hidden"
                    onChange={handleAddPhotoFile}
                  />
                  Pilih dari galeri
                </label>
              </div>

              <span className="font-body text-xs text-light-on-surface-variant mt-1">
                JPG, PNG, atau WebP, maksimal 5 MB
              </span>
            </div>

            <p className="font-body text-[13px] text-light-on-surface-variant leading-relaxed">
              Punya HP Pemindai? Foto dari HP, hasilnya otomatis muncul di sini.
            </p>
          </section>

          {/* Right Panel: Photographed Items List */}
          <section className="lg:col-span-5 bg-[var(--bg-surface)] border-2 border-light-primary rounded-lg p-4 sm:p-5 pixel-shadow flex flex-col gap-4 h-full">
            <h2 className="font-headline text-base sm:text-lg font-bold tracking-tight text-light-primary">
              {uploadedPhotoRows.length > 0
                ? `${uploadedPhotoRows.length} barang sudah difoto`
                : "Belum ada barang difoto"}
            </h2>

            <div className="flex-1 flex flex-col gap-2.5">
              {uploadedPhotoRows.length === 0 ? (
                <div className="flex-1 flex items-center justify-center p-6 border border-dashed border-light-outline rounded-md text-center font-body text-sm text-light-on-surface-variant bg-light-surface-container-low leading-relaxed">
                  Belum ada foto barang pada kiriman ini. Ambil foto barang di sebelah kiri atau lewat HP Pemindai.
                </div>
              ) : (
                uploadedPhotoRows.map((item) => (
                  <div
                    key={item.id}
                    className="px-3.5 py-2.5 bg-[var(--bg-surface)] border-2 border-[#00142F] dark:border-slate-500 rounded-md shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-headline text-sm font-semibold text-light-primary truncate">
                        {item.rawName}
                      </div>
                      <div className="font-body text-[13px] text-light-on-surface-variant tabular-nums">
                        {item.qtyPhoto} {item.unit}
                      </div>
                    </div>
                    <span className="inline-flex items-center px-2.5 py-1 bg-[#4ADE80] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] shrink-0">
                      Terbaca
                    </span>
                  </div>
                ))
              )}
            </div>

            <button
              type="button"
              disabled={extracting}
              onClick={() => setStep(2)}
              className="mt-auto w-full py-2.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-md font-headline text-sm font-semibold pixel-shadow-sm hover:brightness-95 disabled:opacity-50"
            >
              Lanjut foto nota
            </button>
          </section>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="animate-slide-in-left px-4 py-3 bg-white dark:bg-[#0F1D36] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[4px_4px_0_#00142F] dark:shadow-[4px_4px_0_#030712] flex items-center gap-3.5">
            <Image
              src="/images/mascots/intake.png"
              width={48}
              height={48}
              alt="Maskot Warvis"
              className="h-12 w-12 shrink-0 object-contain [image-rendering:pixelated]"
            />
            <div className="min-w-0 flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`shrink-0 px-2.5 py-0.5 border-2 border-[#00142F] rounded-sm font-mono text-[10px] font-bold uppercase tracking-[0.06em] shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] ${
                    mismatches.length > 0
                      ? "bg-[#FDCC22] text-[#00142F]"
                      : rows.length > 0
                      ? "bg-[#4ADE80] text-[#00142F]"
                      : "bg-[#00142F] text-white"
                  }`}
                >
                  {mismatches.length > 0
                    ? "Perlu Dicek"
                    : rows.length > 0
                    ? "Cocok"
                    : "Nota Masuk"}
                </span>
              </div>
              <h2 className="font-headline text-base sm:text-lg font-extrabold tracking-tight text-[#00142F] dark:text-white leading-snug">
                {mismatches.length > 0
                  ? `Periksa ${mismatches.length} barang yang ditandai kuning`
                  : rows.length > 0
                  ? `Semua barang cocok (${rows.length} jenis)`
                  : "Daftar barang di nota"}
              </h2>
            </div>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Item Cards */}
            <div className="lg:col-span-8 flex flex-col gap-3">

            {rows.length === 0 ? (
              <div className="p-8 bg-[var(--bg-surface)] border-2 border-dashed border-light-primary rounded-lg shadow-[4px_4px_0_#00142F] dark:shadow-[4px_4px_0_#030712] text-center flex flex-col items-center gap-2">
                <span className="material-symbols-outlined text-[28px] text-light-primary">
                  receipt_long
                </span>
                <p className="font-headline text-base font-bold text-light-primary">
                  Belum ada barang untuk dicocokkan
                </p>
                <p className="font-body text-sm text-light-on-surface-variant max-w-md leading-relaxed">
                  Unggah foto nota belanja di panel kanan untuk membaca daftar barang dan mencocokkannya dengan foto.
                </p>
              </div>
            ) : (
              rows.map((r) => {
                const qtyDiffers =
                  r.qtyPhoto !== r.qtyReceipt ||
                  r.poStatus === "selisih_jumlah" ||
                  r.poStatus === "belum_difoto";
                const priceIncreased = r.poStatus === "harga_naik";

                return (
                  <article
                    key={r.id}
                    className="bg-[var(--bg-surface)] border-2 border-light-primary rounded-lg p-4 shadow-[4px_4px_0_#00142F] dark:shadow-[4px_4px_0_#030712] flex flex-col gap-3"
                  >
                    {/* Top Row: Name, Brand, Status Badge, Delete */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-baseline gap-2 min-w-0">
                        <h3 className="font-headline text-base font-bold text-light-primary">
                          {r.rawName}
                        </h3>
                        {r.brand && (
                          <span className="font-body text-[13px] text-light-on-surface-variant">
                            {r.brand}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 border-2 rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] ${getStatusBadgeClass(
                            r.poStatus
                          )}`}
                        >
                          {getStatusLabel(r.poStatus)}
                        </span>
                        {!isCurrentRecordSaved && (
                          <button
                            type="button"
                            onClick={() => removeRow(r.id)}
                            className="inline-flex items-center px-2.5 py-1 bg-[#DC2626] text-white border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] hover:bg-[#B91C1C] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer"
                          >
                            Hapus
                          </button>
                        )}
                      </div>
                    </div>

                    {/* 5-Field Grid (stacks cleanly on mobile) */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                      <div>
                        <label className="block font-body text-xs font-medium text-light-on-surface-variant mb-1">
                          Difoto
                        </label>
                        <div className="px-2.5 py-1.5 border border-light-primary/30 dark:border-[#2B4570] rounded-md bg-light-surface-container-low font-body text-sm font-semibold text-light-primary tabular-nums">
                          {r.qtyPhoto} {r.unit}
                        </div>
                      </div>

                      <div>
                        <label className="block font-body text-xs font-medium text-light-on-surface-variant mb-1">
                          Di nota
                        </label>
                        <div
                          className={`flex items-center gap-1 px-2.5 py-1.5 border rounded-md ${
                            qtyDiffers
                              ? "border-warning bg-warning-container/40"
                              : "border-light-primary/30 dark:border-[#2B4570] bg-[var(--bg-surface)]"
                          }`}
                        >
                          <input
                            type="number"
                            min={0}
                            aria-label={`Jumlah di nota untuk ${r.rawName}`}
                            value={r.qtyReceipt}
                            disabled={isCurrentRecordSaved}
                            onChange={(e) =>
                              updateRow(r.id, {
                                qtyReceipt: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full min-w-0 bg-transparent font-body text-sm font-semibold text-light-primary tabular-nums disabled:opacity-70"
                          />
                          <span className="font-body text-xs text-light-on-surface-variant shrink-0">
                            {r.unit}
                          </span>
                        </div>
                      </div>

                      <div>
                        <label className="block font-body text-xs font-medium text-light-on-surface-variant mb-1">
                          Harga beli
                        </label>
                        <div
                          className={`flex items-center gap-1 px-2.5 py-1.5 border rounded-md ${
                            priceIncreased
                              ? "border-warning bg-warning-container/40"
                              : "border-light-primary/30 dark:border-[#2B4570] bg-[var(--bg-surface)]"
                          }`}
                        >
                          <span className="font-body text-xs text-light-on-surface-variant shrink-0">
                            Rp
                          </span>
                          <input
                            type="number"
                            min={0}
                            aria-label={`Harga beli untuk ${r.rawName}`}
                            value={r.buyPrice}
                            disabled={isCurrentRecordSaved}
                            onChange={(e) =>
                              updateRow(r.id, {
                                buyPrice: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full min-w-0 bg-transparent font-body text-sm font-semibold text-light-primary tabular-nums disabled:opacity-70"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block font-body text-xs font-medium text-light-on-surface-variant mb-1">
                          Harga jual
                        </label>
                        <div className="flex items-center gap-1 px-2.5 py-1.5 border border-light-primary/30 dark:border-[#2B4570] rounded-md bg-[var(--bg-surface)]">
                          <span className="font-body text-xs text-light-on-surface-variant shrink-0">
                            Rp
                          </span>
                          <input
                            type="number"
                            min={0}
                            aria-label={`Harga jual untuk ${r.rawName}`}
                            value={r.sellPrice}
                            disabled={isCurrentRecordSaved}
                            onChange={(e) =>
                              updateRow(r.id, {
                                sellPrice: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full min-w-0 bg-transparent font-body text-sm font-semibold text-light-primary tabular-nums disabled:opacity-70"
                          />
                        </div>
                      </div>

                      <div className="col-span-2 sm:col-span-1">
                        <label className="block font-body text-xs font-medium text-light-on-surface-variant mb-1">
                          Kedaluwarsa
                        </label>
                        <input
                          type="date"
                          aria-label={`Tanggal kedaluwarsa untuk ${r.rawName}`}
                          value={r.expiryDate}
                          disabled={isCurrentRecordSaved}
                          onChange={(e) =>
                            updateRow(r.id, { expiryDate: e.target.value })
                          }
                          className="w-full px-2 py-1.5 border border-light-primary/30 dark:border-[#2B4570] rounded-md bg-[var(--bg-surface)] font-body text-[13px] font-medium text-light-primary tabular-nums disabled:opacity-70"
                        />
                      </div>
                    </div>

                    {/* Contextual Helper Hints */}
                    {r.qtyPhoto !== r.qtyReceipt && r.qtyPhoto > 0 && (
                      <p className="font-body text-[13px] text-warning font-medium leading-relaxed">
                        Difoto {r.qtyPhoto}, di nota {r.qtyReceipt}. Hitung ulang barangnya, lalu betulkan jumlah di nota.
                      </p>
                    )}
                    {(r.poStatus === "belum_difoto" ||
                      (r.qtyPhoto === 0 && r.qtyReceipt > 0)) && (
                      <p className="font-body text-[13px] text-warning font-medium leading-relaxed">
                        Barang ada di nota tapi belum difoto. Pastikan barangnya memang datang.
                      </p>
                    )}
                    {priceIncreased && (
                      <p className="font-body text-[13px] text-warning font-medium leading-relaxed">
                        Lebih mahal dari kiriman sebelumnya. Cek lagi harga jualnya.
                      </p>
                    )}
                  </article>
                );
              })
            )}
          </div>

          {/* Right Column: Nota Belanja Summary */}
          <aside className="lg:col-span-4 bg-[var(--bg-surface)] border-2 border-light-primary rounded-lg p-5 shadow-[4px_4px_0_#00142F] dark:shadow-[4px_4px_0_#030712] flex flex-col gap-4 lg:sticky lg:top-4">
            <h2 className="font-headline text-lg font-bold tracking-tight text-light-primary">
              Nota belanja
            </h2>

            <p className="font-body text-sm font-semibold text-light-primary -mt-2">
              {supplierLabel}
            </p>

            <div className="h-36 w-full rounded-md border border-light-primary/25 dark:border-[#2B4570] bg-light-surface-container flex items-center justify-center overflow-hidden">
              {displayedReceiptImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={displayedReceiptImage}
                  alt="Foto nota belanja"
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="font-body text-[13px] text-light-on-surface-variant">
                  Foto nota
                </span>
              )}
            </div>

            <label
              className={`w-full text-center cursor-pointer py-2 px-3 bg-[var(--bg-surface)] text-light-primary border-[1.5px] border-light-primary rounded-md font-headline text-sm font-semibold hover:bg-light-surface-container-low transition-colors ${
                extracting || isCurrentRecordSaved ? "opacity-50 pointer-events-none" : ""
              }`}
            >
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={extracting || isCurrentRecordSaved}
                className="hidden"
                onChange={handleUploadReceipt}
              />
              {extracting
                ? "Membaca nota..."
                : receiptUploaded || displayedReceiptImage
                ? "Ganti foto nota"
                : "Unggah foto nota"}
            </label>

            <div className="flex flex-col gap-2 pt-2 border-t border-light-outline-variant/30 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-body text-light-on-surface-variant">
                  Jenis barang
                </span>
                <span className="font-body font-semibold text-light-primary tabular-nums">
                  {rows.length}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-body text-light-on-surface-variant">
                  Perlu dicek
                </span>
                <span className="font-body font-semibold text-light-primary tabular-nums">
                  {mismatches.length}
                </span>
              </div>
              <div className="flex items-baseline justify-between pt-1">
                <span className="font-body text-light-on-surface-variant">
                  Total belanja
                </span>
                <span className="font-headline text-xl font-bold text-light-primary tabular-nums tracking-tight">
                  {formatRupiah(totalBelanja)}
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={
                confirming ||
                extracting ||
                isCurrentRecordSaved ||
                rows.length === 0
              }
              onClick={handleConfirm}
              className="w-full py-2.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-md font-headline text-sm font-bold pixel-shadow-sm hover:brightness-95 disabled:opacity-50"
            >
              {confirming
                ? "Menyimpan..."
                : isCurrentRecordSaved
                ? "Sudah tersimpan"
                : "Simpan ke stok"}
            </button>

            <p className="font-body text-xs text-light-on-surface-variant leading-relaxed">
              Stok baru bertambah setelah tombol ini ditekan. Modal rata-rata tiap barang ikut diperbarui.
            </p>
          </aside>
          </div>
        </div>
      )}
    </div>
  );
}
