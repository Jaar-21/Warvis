"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useWarvis } from "@/components/WarvisProvider";
import { PROVINCE_MAPS, PROVINCE_NAMES } from "@/lib/provinces";
import { formatRupiah } from "@/lib/utils";
import { Card, PageHeader, StatusBadge } from "@/components/ui";

interface DraftRow {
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

export default function BarangMasukPage() {
  const { data, refresh, showToast } = useWarvis();
  const [step, setStep] = useState<1 | 2 | "manual">(1);
  const [editedRows, setEditedRows] = useState<DraftRow[] | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [activeSupplier, setActiveSupplier] = useState<string | null>(null);
  const [aiDraftReady, setAiDraftReady] = useState(false);
  const [freshDraftMode, setFreshDraftMode] = useState(false);

  // Manual intake without scanning + region option
  const defaultProvince = data.settings?.province || "DI Yogyakarta";
  const defaultRegion = data.settings?.homeRegion || "Kab. Sleman";
  const [manualProvince, setManualProvince] = useState(defaultProvince);
  const [manualRegion, setManualRegion] = useState(defaultRegion);
  const [manualSupplier, setManualSupplier] = useState("");
  const [manualSelectedProdId, setManualSelectedProdId] = useState("");
  const [manualName, setManualName] = useState("");
  const [manualBrand, setManualBrand] = useState("");
  const [manualUnit, setManualUnit] = useState("pcs");
  const [manualQty, setManualQty] = useState("1");
  const [manualBuyPrice, setManualBuyPrice] = useState("");
  const [manualSellPrice, setManualSellPrice] = useState("");
  const [manualExpiry, setManualExpiry] = useState("");
  const [manualRows, setManualRows] = useState<DraftRow[]>([]);

  useEffect(() => {
    if (data.settings?.province) setManualProvince(data.settings.province);
    if (data.settings?.homeRegion) setManualRegion(data.settings.homeRegion);
  }, [data.settings?.province, data.settings?.homeRegion]);

  const initialDraft = freshDraftMode ? undefined : data.intakeDrafts[0];
  const currentDraftId = activeDraftId || initialDraft?.id || null;
  const isCurrentDraftConfirmed =
    !aiDraftReady && !freshDraftMode && initialDraft?.status === "dikonfirmasi";

  const rows = useMemo(() => {
    if (editedRows !== null) return editedRows;
    if (freshDraftMode || !initialDraft) return [];
    return data.intakeItems
      .filter((it) => it.draftId === initialDraft.id)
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
  }, [editedRows, freshDraftMode, initialDraft, data.intakeItems]);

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
        setFreshDraftMode(false);
        setAiDraftReady(true);
        setEditedRows(null);
        if (latest?.payload?.draftId) {
          setActiveDraftId(String(latest.payload.draftId));
        }
        if (stage === "nota") setStep(2);
        await refresh();
        showToast(
          stage === "nota"
            ? "Nota dari HP Pemindai diterima & dicocokkan!"
            : "Foto kemasan dari HP Pemindai diterima!",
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

  const uploadedPhotos = useMemo(() => {
    return rows
      .filter((r) => r.qtyPhoto > 0)
      .map(
        (r, idx) => `Foto ${idx + 1}: ${r.rawName} (${r.qtyPhoto} ${r.unit})`
      );
  }, [rows]);

  const receiptUploaded = useMemo(
    () => rows.some((r) => r.qtyReceipt > 0),
    [rows]
  );

  const updateRow = (id: string, patch: Partial<DraftRow>) => {
    setEditedRows(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeRow = (id: string) => {
    setEditedRows(rows.filter((r) => r.id !== id));
  };

  const handleNewDraft = () => {
    setActiveDraftId(null);
    setEditedRows([]);
    setActiveSupplier(null);
    setAiDraftReady(false);
    setFreshDraftMode(true);
    setStep(1);
    showToast("Draf baru dimulai. Silakan foto barang dari produsen.", "info");
  };

  const uploadAndExtract = async (file: File, mode: "kemasan" | "nota") => {
    setExtracting(true);
    showToast("Intake Agent sedang membaca foto dengan Gemini Vision...", "info");
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("mode", mode);

      const reusableDraftId =
        activeDraftId && !isCurrentDraftConfirmed
          ? activeDraftId
          : !freshDraftMode && initialDraft?.status === "draf"
          ? initialDraft.id
          : null;
      if (reusableDraftId) {
        formData.append("draftId", reusableDraftId);
      }

      const res = await fetch("/api/intake/extract", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Gagal membaca foto dengan AI.");
      }

      const extractedRows: DraftRow[] = (json.items || []).map(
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

      setFreshDraftMode(false);
      setActiveDraftId(json.draftId || null);
      setActiveSupplier(json.supplierName || "Supplier Nota");
      setAiDraftReady(true);
      setEditedRows(extractedRows);

      if (mode === "nota") {
        setStep(2);
      }

      showToast(
        mode === "kemasan"
          ? `Foto kemasan terbaca (${extractedRows.length} item dalam draf).`
          : `Nota dicocokkan: ${extractedRows.length} item (${json.summary?.mismatches ?? 0} selisih).`,
        "success"
      );
      await refresh();
    } catch (e) {
      showToast(
        e instanceof Error ? e.message : "Gagal membaca foto.",
        "error"
      );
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
    if (!currentDraftId) {
      showToast("Belum ada draf barang masuk untuk dikonfirmasi.", "error");
      return;
    }
    if (rows.length === 0) {
      showToast("Daftar barang masuk masih kosong.", "error");
      return;
    }
    const zeroQty = rows.find((r) => r.qtyReceipt < 1);
    if (zeroQty) {
      showToast(
        `Hapus atau isi jumlah nota untuk item "${zeroQty.rawName}".`,
        "error"
      );
      return;
    }
    const invalidPrice = rows.find((r) => r.buyPrice < 1 || r.sellPrice < 1);
    if (invalidPrice) {
      showToast(
        `Harga beli & harga jual wajib diisi lebih dari 0 untuk "${invalidPrice.rawName}".`,
        "error"
      );
      return;
    }
    const missingExp = rows.find((r) => !r.expiryDate);
    if (missingExp) {
      showToast(
        `Tanggal EXP wajib diisi untuk "${missingExp.rawName}" sebelum konfirmasi.`,
        "error"
      );
      return;
    }
    setConfirming(true);
    try {
      const res = await fetch("/api/intake/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draftId: currentDraftId,
          items: rows,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan stok resmi");
      showToast(json.message, "success");
      setAiDraftReady(false);
      await refresh();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Gagal konfirmasi", "error");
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
      showToast(json.message, "success");
      setManualRows([]);
      setManualSupplier("");
      await refresh();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Gagal menyimpan", "error");
    } finally {
      setConfirming(false);
    }
  };

  const mismatches = rows.filter(
    (r) =>
      r.qtyPhoto !== r.qtyReceipt ||
      r.poStatus === "harga_naik" ||
      r.poStatus === "selisih_jumlah" ||
      r.poStatus === "belum_difoto"
  );

  const statusBadge = (status: string) => {
    if (status === "cocok")
      return "bg-success-container text-on-success-container border-success";
    if (
      status === "selisih_jumlah" ||
      status === "harga_naik" ||
      status === "belum_difoto"
    )
      return "bg-warning-container text-on-warning-container border-warning";
    return "bg-light-secondary-container text-light-on-secondary-container border-light-primary";
  };

  return (
    <div className="flex flex-col gap-6 pb-8">
      <PageHeader
        title="Barang Masuk"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleNewDraft}
              className="min-h-10 px-3.5 py-1.5 border-[1.5px] border-light-primary rounded-md font-label text-[12px] font-bold bg-white text-light-primary hover:bg-light-secondary-container/40"
            >
              + Draf Baru
            </button>
            <div className="inline-flex border-[1.5px] border-light-primary rounded-md overflow-hidden bg-white">
              <button
                type="button"
                onClick={() => setStep(1)}
                className={`min-h-10 px-3.5 py-1.5 font-label text-[12px] font-bold transition-colors ${
                  step === 1
                    ? "bg-light-primary text-light-secondary-container"
                    : "text-light-primary hover:bg-light-surface-container-low"
                }`}
              >
                1. Foto Barang ({uploadedPhotos.length})
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                className={`min-h-10 px-3.5 py-1.5 font-label text-[12px] font-bold border-l-[1.5px] border-light-primary transition-colors ${
                  step === 2
                    ? "bg-light-primary text-light-secondary-container"
                    : "text-light-primary hover:bg-light-surface-container-low"
                }`}
              >
                2. Foto Nota
              </button>
              <button
                type="button"
                onClick={() => setStep("manual")}
                className={`min-h-10 px-3.5 py-1.5 font-label text-[12px] font-bold border-l-[1.5px] border-light-primary transition-colors ${
                  step === "manual"
                    ? "bg-light-primary text-light-secondary-container"
                    : "text-light-primary hover:bg-light-surface-container-low"
                }`}
              >
                3. Input Manual
              </button>
            </div>
          </div>
        }
      />

      {isCurrentDraftConfirmed && currentDraftId && (
        <div className="p-3.5 bg-success-container text-on-success-container border-[1.5px] border-success rounded-md flex items-center gap-2 font-label text-label-sm font-bold">
          <span className="material-symbols-outlined">verified</span>
          <span>
            Draf {currentDraftId} sudah dikonfirmasi ke stok resmi (Gerbang 2 selesai). Klik &ldquo;+ Draf Baru&rdquo; untuk kiriman berikutnya.
          </span>
        </div>
      )}

      {/* Compact Intake Agent Status */}
      <Card className="p-4 flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-bold uppercase text-light-on-surface-variant">
            Intake Agent
          </span>
          <StatusBadge variant={extracting ? "warning" : step === 1 ? "neutral" : "warning"}>
            {extracting ? "MEMBACA FOTO..." : step === 1 ? "TAHAP FOTO BARANG" : "GERBANG HITL 2"}
          </StatusBadge>
        </div>
        <p className="font-headline text-[16px] font-bold text-light-primary leading-snug">
          {extracting
            ? "Gemini Vision sedang mengekstrak daftar barang, harga, dan tanggal kedaluwarsa..."
            : step === 1
            ? uploadedPhotos.length > 0
              ? `${uploadedPhotos.length} barang sudah terbaca — lanjut foto nota untuk pencocokan otomatis`
              : "Mulai dengan memfoto kemasan barang satu per satu atau langsung unggah foto nota"
            : mismatches.length > 0
            ? `Tahan konfirmasi: ditemukan ${mismatches.length} item selisih antara foto & nota`
            : rows.length > 0
            ? "Seluruh item foto cocok dengan nota belanja dan siap disimpan"
            : "Unggah foto nota belanja untuk mulai mencocokkan item"}
        </p>
        <details>
          <summary className="w-fit cursor-pointer list-none font-label text-[12px] font-bold text-light-primary underline underline-offset-2">
            Lihat panduan alur
          </summary>
          <p className="mt-2 font-body text-[12px] text-light-on-surface-variant leading-relaxed border-l-2 border-light-outline-variant pl-2.5">
            {step === 1
              ? "Intake Agent menyimpan semua hasil bacaan sebagai draf sementara (bukan stok resmi) agar Anda dapat memotret seluruh kiriman produsen sampai habis lalu mencocokkannya 1-per-1 dengan nota."
              : mismatches.length > 0
              ? "Terdapat perbedaan jumlah fisik, barang belum difoto, atau kenaikan harga beli dibanding catatan sebelumnya. Koreksi jumlah/harga & pastikan tanggal kedaluwarsa wajib terisi agar perhitungan ulang HPP akurat."
              : "Tidak ditemukan selisih jumlah atau harga mencurigakan. Setelah dikonfirmasi, stok resmi bertambah, batch EXP tercatat, dan HPP dihitung ulang dengan metode rata-rata tertimbang."}
          </p>
        </details>
      </Card>

      {step === "manual" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 bg-white border-[1.5px] border-light-primary rounded-md p-5 flex flex-col gap-3.5">
            <div>
              <h2 className="font-headline text-title-md font-bold text-light-primary">
                Input Barang Masuk Manual (Tanpa Scan)
              </h2>
              <p className="font-body text-[12px] text-light-on-surface-variant mt-0.5">
                Catat barang masuk langsung beserta asal wilayahnya tanpa perlu foto atau scan.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="font-label text-[11px] font-bold block mb-1">
                  Provinsi Asal
                </label>
                <select
                  value={manualProvince}
                  onChange={(e) => {
                    const nextProv = e.target.value;
                    setManualProvince(nextProv);
                    const firstCounty = PROVINCE_MAPS[nextProv]?.counties[0]?.name || "";
                    if (firstCounty) setManualRegion(firstCounty);
                  }}
                  className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-[12px] bg-white"
                >
                  {PROVINCE_NAMES.map((prov) => (
                    <option key={prov} value={prov}>
                      {prov}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-label text-[11px] font-bold block mb-1">
                  Kabupaten / Kota Asal
                </label>
                <select
                  value={manualRegion}
                  onChange={(e) => setManualRegion(e.target.value)}
                  className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-[12px] bg-white"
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
              <label className="font-label text-[11px] font-bold block mb-1">
                Supplier / Distributor (Opsional)
              </label>
              <input
                type="text"
                value={manualSupplier}
                onChange={(e) => setManualSupplier(e.target.value)}
                placeholder="Contoh: Grosir Jaya"
                className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-[12px]"
              />
            </div>

            <div>
              <label className="font-label text-[11px] font-bold block mb-1">
                Pilih Produk yang Sudah Ada (Opsional)
              </label>
              <select
                value={manualSelectedProdId}
                onChange={(e) => handleSelectManualProduct(e.target.value)}
                className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-[12px] bg-white"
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
                <label className="font-label text-[11px] font-bold block mb-1">
                  Nama Barang
                </label>
                <input
                  type="text"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="Nama barang"
                  className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-[12px]"
                />
              </div>
              <div>
                <label className="font-label text-[11px] font-bold block mb-1">
                  Satuan
                </label>
                <input
                  type="text"
                  value={manualUnit}
                  onChange={(e) => setManualUnit(e.target.value)}
                  placeholder="pcs / kg / bks"
                  className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-[12px]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <label className="font-label text-[11px] font-bold block mb-1">
                  Jumlah
                </label>
                <input
                  type="number"
                  min={1}
                  value={manualQty}
                  onChange={(e) => setManualQty(e.target.value)}
                  className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-mono text-[12px]"
                />
              </div>
              <div>
                <label className="font-label text-[11px] font-bold block mb-1">
                  Harga Beli
                </label>
                <input
                  type="number"
                  min={1}
                  value={manualBuyPrice}
                  onChange={(e) => setManualBuyPrice(e.target.value)}
                  placeholder="Rp"
                  className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-mono text-[12px]"
                />
              </div>
              <div>
                <label className="font-label text-[11px] font-bold block mb-1">
                  Harga Jual
                </label>
                <input
                  type="number"
                  min={1}
                  value={manualSellPrice}
                  onChange={(e) => setManualSellPrice(e.target.value)}
                  placeholder="Rp"
                  className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-mono text-[12px]"
                />
              </div>
              <div>
                <label className="font-label text-[11px] font-bold block mb-1">
                  Tanggal EXP
                </label>
                <input
                  type="date"
                  value={manualExpiry}
                  onChange={(e) => setManualExpiry(e.target.value)}
                  className="w-full px-2 py-2 border-2 border-light-primary rounded-md font-mono text-[11px]"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleAddManualRow}
              className="w-full py-2 bg-light-primary text-light-secondary-container border-2 border-light-primary rounded-md font-label text-[12px] font-bold"
            >
              + Tambah ke Daftar Manual
            </button>
          </section>

          <section className="lg:col-span-7 bg-white border-2 border-light-primary rounded-md pixel-shadow overflow-hidden flex flex-col justify-between">
            <div>
              <div className="px-4 py-3 bg-light-primary text-white border-b-2 border-light-primary flex items-center justify-between gap-2">
                <h2 className="font-headline text-title-md font-bold text-light-secondary-container">
                  Daftar Barang Masuk Manual ({manualRows.length})
                </h2>
                <span className="font-mono text-[11px] text-light-on-primary-container">
                  Wilayah: {manualRegion}, {manualProvince}
                </span>
              </div>

              <div className="p-4 flex flex-col gap-2.5">
                {manualRows.length === 0 ? (
                  <div className="p-8 border-2 border-dashed border-light-outline-variant rounded-md text-center font-body text-[12px] text-light-on-surface-variant">
                    Belum ada barang ditambahkan. Isi form di kiri lalu klik Tambah ke Daftar Manual.
                  </div>
                ) : (
                  manualRows.map((r) => (
                    <div
                      key={r.id}
                      className="p-3 bg-light-surface-container-low border border-light-primary/30 rounded-md flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-label text-[13px] font-bold text-light-primary truncate">
                          {r.rawName} ({r.qtyReceipt} {r.unit})
                        </p>
                        <p className="font-mono text-[11px] text-light-on-surface-variant">
                          Beli {formatRupiah(r.buyPrice)} · Jual {formatRupiah(r.sellPrice)} · EXP {r.expiryDate}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setManualRows((prev) => prev.filter((x) => x.id !== r.id))}
                        className="px-2.5 py-1 bg-white text-light-error border border-light-error rounded-sm font-label text-[11px] font-bold shrink-0"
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
                Stok &amp; HPP langsung diperbarui saat disimpan.
              </p>
              <button
                type="button"
                disabled={confirming || manualRows.length === 0}
                onClick={handleConfirmManual}
                className="px-5 py-2 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-headline text-[14px] font-bold pixel-shadow-sm disabled:opacity-50"
              >
                {confirming ? "Menyimpan..." : "Simpan Barang Masuk Manual"}
              </button>
            </div>
          </section>
        </div>
      ) : step === 1 ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 bg-white border-[1.5px] border-light-primary rounded-md p-5 flex flex-col gap-4">
            <div>
              <h2 className="font-headline text-title-md font-bold text-light-primary">
                Tahap 1 — Foto Barang dari Produsen
              </h2>
              <p className="font-body text-[12px] text-light-on-surface-variant mt-1">
                Ambil foto kemasan/barang satu per satu sampai habis. Setelah selesai, lanjut ke Foto Nota.
              </p>
            </div>
            <label
              className={`border-2 border-dashed border-light-primary/50 rounded-md p-8 bg-light-surface-container-low/60 flex flex-col items-center justify-center text-center gap-2 cursor-pointer hover:bg-light-secondary-container/20 transition-colors ${
                extracting || isCurrentDraftConfirmed ? "opacity-50 pointer-events-none" : ""
              }`}
            >
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                disabled={extracting || isCurrentDraftConfirmed}
                className="hidden"
                onChange={handleAddPhotoFile}
              />
              <span className="material-symbols-outlined text-[36px] text-light-primary">
                add_a_photo
              </span>
              <span className="font-label text-[13px] font-bold text-light-primary">
                {extracting ? "Membaca foto..." : "Ambil / Pilih Foto Kemasan"}
              </span>
              <span className="font-body text-[11px] text-light-on-surface-variant">
                JPG, PNG, atau WebP (maks. 5 MB)
              </span>
            </label>
            <div className="flex gap-2">
              <label
                className={`flex-1 text-center cursor-pointer py-2 bg-white border-[1.5px] border-light-primary rounded-md font-label text-[12px] font-bold hover:bg-light-surface-container-low ${
                  extracting || isCurrentDraftConfirmed ? "opacity-50 pointer-events-none" : ""
                }`}
              >
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  disabled={extracting || isCurrentDraftConfirmed}
                  className="hidden"
                  onChange={handleAddPhotoFile}
                />
                {extracting ? "Membaca..." : "+ Foto Barang Berikutnya"}
              </label>
              <button
                type="button"
                disabled={extracting}
                onClick={() => setStep(2)}
                className="flex-1 py-2 bg-light-secondary-container text-light-on-secondary-container border-[1.5px] border-light-primary rounded-md font-label text-[12px] font-bold disabled:opacity-50"
              >
                Lanjut Foto Nota
              </button>
            </div>
          </section>

          <section className="lg:col-span-7 bg-white border-2 border-light-primary rounded-md pixel-shadow overflow-hidden">
            <div className="px-4 py-3 bg-light-primary text-white border-b-2 border-light-primary flex items-center justify-between">
              <h2 className="font-headline text-title-md font-bold text-light-secondary-container">
                Daftar Foto Barang Terkumpul ({uploadedPhotos.length})
              </h2>
            </div>
            <div className="p-4 flex flex-col gap-2.5">
              {uploadedPhotos.length === 0 ? (
                <div className="p-6 border-2 border-dashed border-light-outline-variant rounded-md text-center font-body text-[12px] text-light-on-surface-variant">
                  Belum ada foto barang pada draf ini. Unggah foto kemasan di panel kiri atau lewat HP Pemindai.
                </div>
              ) : (
                uploadedPhotos.map((label, i) => (
                  <div
                    key={i}
                    className="p-3 bg-white dark:bg-[#0B1120] text-[#09111F] dark:text-[#F8FAFC] border-2 border-light-primary dark:border-[#334155] rounded-md flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="w-7 h-7 bg-light-secondary-container text-light-on-secondary-container border border-light-primary rounded-sm font-mono text-[11px] font-bold flex items-center justify-center">
                        {i + 1}
                      </span>
                      <span className="font-label text-[12px] font-bold text-light-primary">
                        {label}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 bg-success-container text-on-success-container border border-success rounded-sm font-mono text-[10px] font-bold">
                      TERBACA
                    </span>
                  </div>
                ))
              )}
              <button
                type="button"
                disabled={extracting}
                onClick={() => setStep(2)}
                className="w-full py-2.5 mt-1 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-label text-label-md font-bold pixel-shadow-sm disabled:opacity-50"
              >
                Lanjut Foto Nota &amp; Cocokkan AI
              </button>
            </div>
          </section>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {/* Mismatch Alert Notice */}
          {mismatches.length > 0 && (
            <div className="p-3.5 bg-warning-container text-on-warning-container border-2 border-warning rounded-md flex items-start gap-2.5">
              <span className="material-symbols-outlined shrink-0 mt-0.5">
                warning
              </span>
              <div className="font-body text-body-sm">
                <p className="font-bold">
                  AI Menemukan {mismatches.length} Ketidaksesuaian Antara Foto Barang &amp; Nota Belanja!
                </p>
                <p className="mt-0.5">
                  Periksa baris bertanda <strong>SELISIH JUMLAH</strong>,{" "}
                  <strong>BELUM DIFOTO</strong>, atau <strong>HARGA NAIK</strong> di bawah sebelum menekan Simpan ke Stok Resmi.
                </p>
              </div>
            </div>
          )}

          <section className="bg-white border-2 border-light-primary rounded-md pixel-shadow overflow-hidden">
            <div className="px-4 py-3 bg-light-primary text-white border-b-2 border-light-primary flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-headline text-title-md font-bold text-light-secondary-container">
                  Tahap 2 — Pencocokan 1-per-1 Barang Difoto vs Nota (Gerbang 2)
                </h2>
                <p className="font-body text-[12px] text-light-on-primary-container">
                  {receiptUploaded
                    ? `Nota terunggah: ${
                        activeSupplier ||
                        initialDraft?.supplierName ||
                        "Supplier Nota"
                      }`
                    : "Silakan unggah foto nota belanja"}
                </p>
              </div>
              <label
                className={`cursor-pointer px-3 py-1.5 bg-light-secondary-container text-light-on-secondary-container border border-white rounded-md font-label text-[11px] font-bold ${
                  extracting || isCurrentDraftConfirmed ? "opacity-50 pointer-events-none" : ""
                }`}
              >
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  disabled={extracting || isCurrentDraftConfirmed}
                  className="hidden"
                  onChange={handleUploadReceipt}
                />
                {extracting ? "Membaca Nota..." : "Upload / Ganti Foto Nota"}
              </label>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b-2 border-light-primary">
                  <tr>
                    <th className="px-4 py-2.5 font-label text-[12px] font-bold">
                      Nama Barang
                    </th>
                    <th className="px-4 py-2.5 font-label text-[12px] font-bold text-right">
                      Foto / Nota
                    </th>
                    <th className="px-4 py-2.5 font-label text-[12px] font-bold text-right">
                      Harga Beli
                    </th>
                    <th className="px-4 py-2.5 font-label text-[12px] font-bold text-right">
                      Harga Jual
                    </th>
                    <th className="px-4 py-2.5 font-label text-[12px] font-bold">
                      EXP &amp; Status
                    </th>
                    <th className="px-3 py-2.5 font-label text-[12px] font-bold text-center">
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-6 text-center font-body text-[12px] text-light-on-surface-variant"
                      >
                        Belum ada item di draf ini. Klik &ldquo;Upload / Ganti Foto Nota&rdquo; untuk membaca nota.
                      </td>
                    </tr>
                  ) : (
                    rows.map((r) => {
                      const hasDiff =
                        r.qtyPhoto !== r.qtyReceipt ||
                        r.poStatus === "belum_difoto";
                      return (
                        <tr
                          key={r.id}
                          className={hasDiff ? "bg-warning-container/30" : ""}
                        >
                          <td className="px-4 py-3">
                            <div className="font-label text-[12px] font-bold text-light-primary">
                              {r.rawName}
                            </div>
                            <div className="font-mono text-[10px] text-light-on-surface-variant">
                              OCR {Math.round(r.confidence * 100)}%
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1 font-mono text-[12px] tabular-nums">
                              <span
                                className={
                                  hasDiff
                                    ? "text-light-error font-bold"
                                    : "text-light-on-surface-variant"
                                }
                              >
                                {r.qtyPhoto} /
                              </span>
                              <input
                                type="number"
                                min={0}
                                value={r.qtyReceipt}
                                disabled={isCurrentDraftConfirmed}
                                onChange={(e) =>
                                  updateRow(r.id, {
                                    qtyReceipt: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className="w-14 px-1.5 py-0.5 border-2 border-light-primary rounded-sm text-right disabled:opacity-60"
                              />
                              <span>{r.unit}</span>
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-[12px] tabular-nums">
                            {isCurrentDraftConfirmed ? (
                              formatRupiah(r.buyPrice)
                            ) : (
                              <input
                                type="number"
                                min={0}
                                value={r.buyPrice}
                                onChange={(e) =>
                                  updateRow(r.id, {
                                    buyPrice: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className="w-24 px-1.5 py-0.5 border-2 border-light-primary rounded-sm text-right"
                              />
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-[12px] tabular-nums">
                            {isCurrentDraftConfirmed ? (
                              formatRupiah(r.sellPrice)
                            ) : (
                              <input
                                type="number"
                                min={0}
                                value={r.sellPrice}
                                onChange={(e) =>
                                  updateRow(r.id, {
                                    sellPrice: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className="w-24 px-1.5 py-0.5 border-2 border-light-primary rounded-sm text-right"
                              />
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="date"
                                value={r.expiryDate}
                                disabled={isCurrentDraftConfirmed}
                                onChange={(e) =>
                                  updateRow(r.id, { expiryDate: e.target.value })
                                }
                                className="px-2 py-0.5 border-2 border-light-primary rounded-sm font-mono text-[11px] disabled:opacity-60"
                              />
                              <span
                                className={`px-1.5 py-0.5 border rounded-sm font-mono text-[10px] font-bold uppercase ${statusBadge(
                                  r.poStatus
                                )}`}
                              >
                                {r.poStatus.replace("_", " ")}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            {!isCurrentDraftConfirmed && (
                              <button
                                type="button"
                                onClick={() => removeRow(r.id)}
                                className="px-2 py-0.5 border border-light-error text-light-error rounded-sm font-mono text-[10px] font-bold hover:bg-light-error-container"
                              >
                                Hapus
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="p-4 bg-light-surface-container-low border-t-2 border-light-primary flex flex-wrap items-center justify-between gap-3">
              <p className="font-body text-[12px] text-light-on-surface-variant">
                HPP dihitung ulang rata-rata tertimbang saat Anda menekan Konfirmasi.
              </p>
              <button
                type="button"
                disabled={confirming || extracting || isCurrentDraftConfirmed || rows.length === 0}
                onClick={handleConfirm}
                className="px-5 py-2 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-headline text-[14px] font-bold pixel-shadow-sm disabled:opacity-50"
              >
                {confirming
                  ? "Menyimpan..."
                  : isCurrentDraftConfirmed
                  ? "Sudah Tersimpan"
                  : "Simpan ke Stok Resmi"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
