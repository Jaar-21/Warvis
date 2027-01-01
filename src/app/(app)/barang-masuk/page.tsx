"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useWarvis } from "@/components/WarvisProvider";
import { PROVINCE_MAPS, PROVINCE_NAMES } from "@/lib/provinces";
import { formatRupiah, formatDateTimeId, daysUntil, parseStrictRupiahInteger } from "@/lib/utils";
import { Modal, PageHeader } from "@/components/ui";
import { PixelSelect } from "@/components/ui/PixelSelect";
import { PixelDateInput } from "@/components/ui/PixelDateInput";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { compressImageForUpload, parseVisionApiResponse } from "@/lib/imageCompress";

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

const ALL_CITY_OPTIONS: Array<{ county: string; province: string }> = PROVINCE_NAMES.flatMap(
  (prov) =>
    (PROVINCE_MAPS[prov]?.counties || []).map((c) => ({
      county: c.name,
      province: prov,
    }))
);

const STATUS_LABELS: Record<string, string> = {
  cocok: "Cocok",
  manual: "Input Manual",
  selisih_jumlah: "Jumlah beda",
  harga_naik: "Harga beli naik",
  harga_berbeda: "Harga beda nota",
  belum_difoto: "Belum difoto",
  tidak_ada_di_nota: "Tidak ada di nota",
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
    status === "harga_berbeda" ||
    status === "belum_difoto" ||
    status === "tidak_ada_di_nota"
  ) {
    return "bg-[#FDCC22] text-[#00142F] border-[#00142F]";
  }
  if (status === "manual") {
    return "bg-[#E2E8F0] text-[#00142F] border-[#00142F]";
  }
  return "bg-[#7DD3FC] text-[#00142F] border-[#00142F]";
}

const MAX_INTAKE_PRICE = 50_000_000;

export default function BarangMasukPage() {
  const { user, data, loading, error, refresh, showToast, applyIntakeLocal } = useWarvis();
  const [step, setStep] = useState<1 | 2>(1);
  const [inputMode, setInputMode] = useState<"scan" | "manual">("scan");
  const [editedRows, setEditedRows] = useState<IntakeRow[] | null>(null);
  const [confirmClearAllOpen, setConfirmClearAllOpen] = useState(false);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);
  const [pendingDeleteRow, setPendingDeleteRow] = useState<IntakeRow | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [confirmAttempted, setConfirmAttempted] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  const [activeSupplier, setActiveSupplier] = useState<string | null>(null);
  const [supplierDraft, setSupplierDraft] = useState<string | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [aiBatchReady, setAiBatchReady] = useState(false);
  const [freshBatchMode, setFreshBatchMode] = useState(true);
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
  const [manualErrors, setManualErrors] = useState<{
    name?: string;
    qty?: string;
    buyPrice?: string;
    sellPrice?: string;
    expiry?: string;
  }>({});
  const [manualRows, setManualRows] = useState<IntakeRow[]>([]);
  const lastManualAddRef = useRef<number>(0);
  const [pastExpiryConfirm, setPastExpiryConfirm] = useState<{
    mode: "add_manual" | "confirm_batch";
    label: string;
    expiryDate: string;
    pendingRow?: IntakeRow;
  } | null>(null);

  const activeProducts = useMemo(
    () => data.products.filter((p) => p.active !== false),
    [data.products]
  );

  useEffect(() => {
    if (!showReceiptModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowReceiptModal(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showReceiptModal]);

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

  const intakeMovements = useMemo(() => {
    const raw = data.movements.filter((m) => m.type === "intake" || m.qty > 0);
    const groups: Array<{
      key: string;
      rep: typeof raw[number];
      count: number;
      totalQty: number;
    }> = [];
    const byDraft = new Map<string, number>();

    for (const m of raw) {
      const match = m.reason.match(/(?:—|-)\s*((?:drf|draft|manual)-[A-Za-z0-9_-]+)/i);
      const draftId = match?.[1] || null;
      if (draftId) {
        const idx = byDraft.get(draftId);
        if (idx !== undefined) {
          groups[idx].count += 1;
          groups[idx].totalQty += m.qty;
          continue;
        }
        byDraft.set(draftId, groups.length);
        groups.push({ key: draftId, rep: m, count: 1, totalQty: m.qty });
      } else {
        groups.push({ key: m.id, rep: m, count: 1, totalQty: m.qty });
      }
    }
    return groups;
  }, [data.movements]);

  const mismatches = useMemo(
    () =>
      rows.filter(
        (r) =>
          r.qtyPhoto !== r.qtyReceipt ||
          r.poStatus === "harga_naik" ||
          r.poStatus === "harga_berbeda" ||
          r.poStatus === "selisih_jumlah" ||
          r.poStatus === "belum_difoto" ||
          r.poStatus === "tidak_ada_di_nota"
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
      const compressedFile = await compressImageForUpload(file);
      const formData = new FormData();
      formData.append("file", compressedFile);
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
        setReceiptPreviewUrl(URL.createObjectURL(compressedFile));
      }

      const res = await fetch("/api/intake/extract", {
        method: "POST",
        body: formData,
      });
      const json = await parseVisionApiResponse<{
        draftId?: string;
        supplierName?: string;
        items?: Array<Record<string, unknown>>;
        summary?: { mismatches?: number };
      }>(res, "Gagal membaca foto. Coba foto ulang yang lebih jelas.");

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

      let finalRows = extractedRows;
      let notInReceiptCount = 0;

      if (mode === "nota" && rows.length > 0) {
        const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
        const usedExtracted = new Set<number>();

        const mergedExisting: IntakeRow[] = rows.map((existing) => {
          const matchIdx = extractedRows.findIndex((ext, idx) => {
            if (usedExtracted.has(idx)) return false;
            if (
              existing.matchedProductId &&
              ext.matchedProductId &&
              existing.matchedProductId === ext.matchedProductId
            ) {
              return true;
            }
            return norm(existing.rawName) === norm(ext.rawName);
          });

          if (matchIdx >= 0) {
            usedExtracted.add(matchIdx);
            const ext = extractedRows[matchIdx];
            const nextQtyReceipt = ext.qtyReceipt > 0 ? ext.qtyReceipt : existing.qtyReceipt;
            const qtyMismatch =
              existing.qtyPhoto > 0 && nextQtyReceipt > 0 && existing.qtyPhoto !== nextQtyReceipt;
            const priceMismatch =
              existing.buyPrice > 0 && ext.buyPrice > 0 && existing.buyPrice !== ext.buyPrice;
            const nextStatus = qtyMismatch
              ? "selisih_jumlah"
              : priceMismatch
              ? ext.buyPrice > existing.buyPrice
                ? "harga_naik"
                : "harga_berbeda"
              : ext.poStatus === "harga_naik"
              ? "harga_naik"
              : "cocok";
            return {
              ...existing,
              qtyReceipt: nextQtyReceipt,
              buyPrice: ext.buyPrice > 0 ? ext.buyPrice : existing.buyPrice,
              sellPrice: existing.sellPrice > 0 ? existing.sellPrice : ext.sellPrice,
              expiryDate: existing.expiryDate || ext.expiryDate,
              poStatus: nextStatus,
            };
          }

          notInReceiptCount += 1;
          return {
            ...existing,
            poStatus: "tidak_ada_di_nota",
          };
        });

        const extraFromReceipt = extractedRows
          .filter((_, idx) => !usedExtracted.has(idx))
          .map((ext) => ({
            ...ext,
            poStatus: ext.qtyPhoto === 0 ? "belum_difoto" : ext.poStatus,
          }));

        finalRows = [...mergedExisting, ...extraFromReceipt];
      } else if (mode === "kemasan" && rows.length > 0) {
        const existingNames = new Set(rows.map((r) => r.rawName.trim().toLowerCase()));
        const uniqueExtracted = extractedRows.filter(
          (ext) => !existingNames.has(ext.rawName.trim().toLowerCase())
        );
        finalRows = [...rows, ...uniqueExtracted];
      }

      setEditedRows(finalRows);

      if (mode === "nota") {
        setStep(2);
      }

      showToast(
        mode === "kemasan"
          ? `Foto barang terbaca (${extractedRows.length} jenis barang).`
          : notInReceiptCount > 0
          ? `Nota dicocokkan: ${notInReceiptCount} barang yang dicatat tidak ditemukan di nota (ditandai kuning).`
          : `Nota selesai dicocokkan: ${finalRows.length} jenis barang (${json.summary?.mismatches ?? 0} perlu dicek).`,
        notInReceiptCount > 0 ? "info" : "success"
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

  const validateConfirmBatch = (): boolean => {
    setActionError(null);
    setConfirmAttempted(true);
    if (rows.length === 0) {
      const msg = "Daftar barang masuk masih kosong.";
      setActionError(msg);
      showToast(msg, "error");
      return false;
    }
    const zeroQty = rows.find((r) => r.qtyReceipt < 1);
    if (zeroQty) {
      const msg = `Isi jumlah di nota atau hapus barang "${zeroQty.rawName}".`;
      setActionError(msg);
      setStep(2);
      showToast(msg, "error");
      return false;
    }
    const invalidPrice = rows.find((r) => r.buyPrice < 1 || r.sellPrice < 1);
    if (invalidPrice) {
      const msg = `Harga beli dan harga jual untuk "${invalidPrice.rawName}" harus lebih dari Rp0.`;
      setActionError(msg);
      setStep(2);
      showToast(msg, "error");
      return false;
    }
    const overMaxPrice = rows.find(
      (r) => r.buyPrice > MAX_INTAKE_PRICE || r.sellPrice > MAX_INTAKE_PRICE
    );
    if (overMaxPrice) {
      const msg = `Harga beli/jual untuk "${overMaxPrice.rawName}" maksimal Rp50.000.000.`;
      setActionError(msg);
      setStep(2);
      showToast(msg, "error");
      return false;
    }
    const missingExp = rows.find((r) => !r.expiryDate);
    if (missingExp) {
      const msg = `Tanggal kedaluwarsa (EXP *) untuk "${missingExp.rawName}" wajib diisi sebelum disimpan.`;
      setActionError(msg);
      setStep(2);
      showToast(msg, "error");
      return false;
    }
    return true;
  };

  const requestConfirmBatch = () => {
    if (confirming) return;
    if (!validateConfirmBatch()) return;
    setConfirmSaveOpen(true);
  };

  const handleConfirm = async (allowPastExpiry = false) => {
    if (confirming) return;
    if (!validateConfirmBatch()) return;
    if (!allowPastExpiry) {
      const pastRow = rows.find((r) => {
        const left = daysUntil(r.expiryDate);
        return left !== null && left <= 0;
      });
      if (pastRow) {
        setPastExpiryConfirm({
          mode: "confirm_batch",
          label: pastRow.rawName,
          expiryDate: pastRow.expiryDate,
        });
        return;
      }
    }

    setConfirming(true);
    try {
      const effectiveSupplier = (
        supplierDraft ?? (activeSupplier || initialRecord?.supplierName || manualSupplier)
      ).trim();
      const isManualSubmit = !currentRecordId;
      const res = await fetch("/api/intake/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draftId: isManualSubmit ? undefined : currentRecordId,
          manualEntry: isManualSubmit,
          supplierName: effectiveSupplier || undefined,
          originRegion: `${manualRegion}, ${manualProvince}`,
          items: rows,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Gagal menyimpan barang ke stok.");
      }
      if (!json.idempotent && (json.updatedProducts || json.createdBatches)) {
        applyIntakeLocal(json.updatedProducts || [], json.createdBatches || []);
      }
      showToast(
        json.idempotent
          ? "Kiriman barang ini sudah disimpan sebelumnya."
          : `${rows.length} barang berhasil disimpan ke stok dan modal rata-rata diperbarui.`,
        "success"
      );
      setAiBatchReady(false);
      setConfirmAttempted(false);
      setEditedRows([]);
      setFreshBatchMode(true);
      setActiveBatchId(null);
      void refresh();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Gagal menyimpan barang ke stok.";
      setActionError(msg);
      showToast(msg, "error");
    } finally {
      setConfirming(false);
    }
  };

  const provinceCityOptions = useMemo(() => {
    const prov = PROVINCE_MAPS[manualProvince] || PROVINCE_MAPS["DI Yogyakarta"];
    return (prov?.counties || []).map((c) => ({
      value: c.name,
      label: c.name,
    }));
  }, [manualProvince]);

  const handleSelectProvince = (nextProv: string) => {
    setManualProvinceOverride(nextProv);
    const firstCounty = PROVINCE_MAPS[nextProv]?.counties[0]?.name || "";
    if (firstCounty) setManualRegionOverride(firstCounty);
  };

  const handleSelectCity = (countyName: string) => {
    setManualRegionOverride(countyName);
  };

  const totalQty = rows.reduce((s, r) => s + r.qtyReceipt, 0);
  const totalEstimasiJual = rows.reduce(
    (s, r) => s + r.sellPrice * r.qtyReceipt,
    0
  );

  const handleSelectManualProduct = (prodId: string) => {
    setManualSelectedProdId(prodId);
    const prod = activeProducts.find((p) => p.id === prodId);
    if (prod) {
      setManualName(prod.name);
      setManualBrand(prod.brand || "Umum");
      setManualUnit(prod.unit);
      setManualBuyPrice(String(prod.hpp || ""));
      setManualSellPrice(String(prod.sellPrice || ""));
      setManualErrors({});
    }
  };

  const commitManualRow = (newItem: IntakeRow) => {
    setFreshBatchMode(false);
    setAiBatchReady(true);
    setEditedRows((prev) => [...(prev ?? rows), newItem]);
    if (manualSupplier.trim()) {
      setActiveSupplier(manualSupplier.trim());
    }
    showToast(`"${newItem.rawName}" ditambahkan ke daftar.`, "success");
    setManualSelectedProdId("");
    setManualName("");
    setManualBrand("");
    setManualQty("1");
    setManualBuyPrice("");
    setManualSellPrice("");
    setManualExpiry("");
    setManualErrors({});
  };

  const handleAddManualRow = () => {
    const nowMs = Date.now();
    if (nowMs - lastManualAddRef.current < 400) return;
    lastManualAddRef.current = nowMs;

    const qtyNum = Number(manualQty);
    const buyParsed = parseStrictRupiahInteger(manualBuyPrice);
    const sellParsed = parseStrictRupiahInteger(manualSellPrice);
    const errs: typeof manualErrors = {};

    if (!manualName.trim()) {
      errs.name = "Nama barang wajib diisi.";
    }
    if (!Number.isInteger(qtyNum) || qtyNum < 1) {
      errs.qty = "Jumlah minimal 1.";
    } else if (qtyNum > 100_000) {
      errs.qty = "Jumlah maksimal 100.000.";
    }
    let buyNum = 0;
    if (!buyParsed.ok) {
      errs.buyPrice =
        buyParsed.reason === "decimal"
          ? "Harga beli harus bilangan bulat rupiah (tanpa desimal)."
          : "Harga beli harus berupa angka yang valid.";
    } else if (buyParsed.value < 1) {
      errs.buyPrice = "Harga beli harus lebih dari Rp0.";
    } else if (buyParsed.value > MAX_INTAKE_PRICE) {
      errs.buyPrice = "Harga beli maksimal Rp50.000.000.";
    } else {
      buyNum = buyParsed.value;
    }
    let sellNum = 0;
    if (!sellParsed.ok) {
      errs.sellPrice =
        sellParsed.reason === "decimal"
          ? "Harga jual harus bilangan bulat rupiah (tanpa desimal)."
          : "Harga jual harus berupa angka yang valid.";
    } else if (sellParsed.value < 1) {
      errs.sellPrice = "Harga jual harus lebih dari Rp0.";
    } else if (sellParsed.value > MAX_INTAKE_PRICE) {
      errs.sellPrice = "Harga jual maksimal Rp50.000.000.";
    } else {
      sellNum = sellParsed.value;
    }
    if (!manualExpiry) {
      errs.expiry = "Tanggal kedaluwarsa (EXP *) wajib diisi.";
    }

    setManualErrors(errs);
    if (Object.keys(errs).length > 0) {
      const firstMsg = Object.values(errs)[0];
      if (firstMsg) showToast(firstMsg, "error");
      return;
    }

    const newItem: IntakeRow = {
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
      poStatus: "manual",
    };

    const daysLeft = daysUntil(manualExpiry);
    if (daysLeft !== null && daysLeft <= 0) {
      setPastExpiryConfirm({
        mode: "add_manual",
        label: newItem.rawName,
        expiryDate: manualExpiry,
        pendingRow: newItem,
      });
      return;
    }

    commitManualRow(newItem);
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
          <button
            type="button"
            onClick={handleStartNewShipment}
            className="min-h-10 px-4 py-2 border-2 border-light-primary rounded-md font-label text-[12px] font-bold bg-light-secondary-container text-light-on-secondary-container pixel-shadow-sm hover:bg-dark-secondary active:translate-y-[1px] transition-all cursor-pointer"
          >
            Mulai Kiriman Baru
          </button>
        }
      />

      {/* 2-Step Progress Bar */}
      <nav
        aria-label="Tahapan barang masuk"
        className="inline-flex flex-col sm:flex-row w-full sm:w-fit border-2 border-[#00142F] dark:border-slate-500 rounded-sm overflow-hidden bg-[var(--bg-surface)] shadow-[3px_3px_0_#00142F] dark:shadow-[3px_3px_0_#030712] divide-y-2 sm:divide-y-0 sm:divide-x-2 divide-[#00142F] dark:divide-slate-500"
      >
        <button
          type="button"
          onClick={() => setStep(1)}
          className={`flex items-center gap-2.5 px-4 py-2 text-left font-headline text-sm font-bold whitespace-nowrap transition-colors cursor-pointer ${
            step === 1 && !isCurrentRecordSaved
              ? "bg-[#00142F] text-white dark:bg-[#060C18]"
              : step1Done
              ? "bg-success-container text-on-success-container hover:brightness-95"
              : "text-light-primary hover:bg-light-surface-container-low"
          }`}
        >
          <span
            className={`w-6 h-6 rounded-sm font-mono text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums border-2 ${
              step === 1 && !isCurrentRecordSaved
                ? "bg-[#FDCC22] text-[#00142F] border-black shadow-[2px_2px_0_#000000]"
                : "border-[#00142F] bg-white/70 dark:bg-black/20"
            }`}
          >
            1
          </span>
          <span>{step1Done ? "Foto barang (selesai)" : "Foto barang"}</span>
        </button>

        <button
          type="button"
          onClick={() => setStep(2)}
          className={`flex items-center gap-2.5 px-4 py-2 text-left font-headline text-sm font-bold whitespace-nowrap transition-colors cursor-pointer ${
            step === 2 && !isCurrentRecordSaved
              ? "bg-[#00142F] text-white dark:bg-[#060C18]"
              : step2Done
              ? "bg-success-container text-on-success-container hover:brightness-95"
              : "text-light-primary hover:bg-light-surface-container-low"
          }`}
        >
          <span
            className={`w-6 h-6 rounded-sm font-mono text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums border-2 ${
              step === 2 && !isCurrentRecordSaved
                ? "bg-[#FDCC22] text-[#00142F] border-black shadow-[2px_2px_0_#000000]"
                : "border-[#00142F] bg-white/70 dark:bg-black/20"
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
        <div className="p-3.5 bg-[#FEF2F2] dark:bg-red-950/40 text-[#991B1B] dark:text-red-200 border-2 border-[#00142F] dark:border-red-500 rounded-sm shadow-[4px_4px_0_#00142F] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 font-body text-[13px] font-semibold">
            <span className="w-6 h-6 shrink-0 inline-flex items-center justify-center bg-[#DC2626] text-white border-2 border-[#00142F] rounded-sm font-mono text-[12px] font-extrabold">
              !
            </span>
            <span>Gagal memuat data barang masuk: {error}</span>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            className="px-3 py-1.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-extrabold shadow-[2px_2px_0_#00142F] hover:brightness-95 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
          >
            Coba lagi
          </button>
        </div>
      )}

      {/* Action / Upload / Validation Error Banner */}
      {actionError && (
        <div
          role="alert"
          className="p-3.5 bg-[#FEF2F2] dark:bg-red-950/40 text-[#991B1B] dark:text-red-200 border-2 border-[#00142F] dark:border-red-500 rounded-sm shadow-[4px_4px_0_#00142F] flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 font-body text-[13px] font-semibold">
            <span className="w-6 h-6 shrink-0 inline-flex items-center justify-center bg-[#DC2626] text-white border-2 border-[#00142F] rounded-sm font-mono text-[12px] font-extrabold">
              !
            </span>
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="px-3 py-1 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-mono text-[11px] font-extrabold shadow-[2px_2px_0_#00142F] hover:bg-[#FDCC22] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all shrink-0 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Already Saved State */}
      {isCurrentRecordSaved && currentRecordId && (
        <div className="p-3.5 bg-[#DCFCE7] dark:bg-emerald-950/40 text-[#14532D] dark:text-emerald-200 border-2 border-[#00142F] dark:border-emerald-500 rounded-sm shadow-[4px_4px_0_#00142F] flex flex-wrap items-center justify-between gap-3 font-label text-[13px] font-bold">
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 shrink-0 inline-flex items-center justify-center bg-[#15803D] text-white border-2 border-[#00142F] rounded-sm font-mono text-[12px] font-extrabold">
              ✓
            </span>
            <span>
              Kiriman ini sudah tersimpan ke stok toko. Klik &ldquo;Mulai kiriman baru&rdquo; untuk mencatat kiriman berikutnya.
            </span>
          </div>
        </div>
      )}

      {/* Initial Loading State */}
      {loading && rows.length === 0 ? (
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
      ) : step === 1 ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Panel: Toggle Scan / Manual */}
          <section className="lg:col-span-7 bg-[var(--bg-surface)] border-2 border-[#00142F] dark:border-slate-500 rounded-sm p-4 sm:p-5 shadow-[4px_4px_0_#00142F] flex flex-col gap-4">
            <div className="inline-flex self-start items-center gap-1.5 p-1 bg-light-surface-container-low border-2 border-[#00142F] rounded-sm shadow-[2px_2px_0_#00142F]">
              <button
                type="button"
                onClick={() => setInputMode("scan")}
                className={`min-h-8 px-3.5 py-1 rounded-sm font-mono text-[11px] font-bold transition-all cursor-pointer ${
                  inputMode === "scan"
                    ? "bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] shadow-[2px_2px_0_#00142F]"
                    : "bg-transparent text-[#00142F] dark:text-slate-200 border-2 border-transparent hover:bg-white/70"
                }`}
              >
                Scan / Foto
              </button>
              <button
                type="button"
                onClick={() => setInputMode("manual")}
                className={`min-h-8 px-3.5 py-1 rounded-sm font-mono text-[11px] font-bold transition-all cursor-pointer ${
                  inputMode === "manual"
                    ? "bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] shadow-[2px_2px_0_#00142F]"
                    : "bg-transparent text-[#00142F] dark:text-slate-200 border-2 border-transparent hover:bg-white/70"
                }`}
              >
                Catat Manual
              </button>
            </div>

            {inputMode === "scan" ? (
              <>
                <div
                  className={`border-2 border-dashed border-[#00142F]/50 dark:border-[#2B4570] rounded-sm px-4 py-6 sm:py-8 bg-[#FEF9E7] dark:bg-[#162744] flex flex-col items-center justify-center text-center gap-2.5 ${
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
                    <label className="cursor-pointer px-5 py-2.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-sm font-bold shadow-[2px_2px_0_#00142F] hover:brightness-95 transition-all">
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={extracting || isCurrentRecordSaved}
                        className="hidden"
                        onChange={handleAddPhotoFile}
                      />
                      {extracting ? "Membaca foto..." : "Pilih foto"}
                    </label>

                    <Link
                      href="/hp-pemindai"
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#00142F] text-[#FDCC22] border-2 border-[#00142F] rounded-sm font-headline text-sm font-bold shadow-[2px_2px_0_#00142F] hover:brightness-110 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all"
                    >
                      <MaterialIcon name="qr_code_scanner" className="material-symbols-outlined text-[18px]" />
                      <span>Buka Scan</span>
                    </Link>
                  </div>

                  <span className="font-body text-xs text-light-on-surface-variant mt-1">
                    JPG, PNG, atau WebP, maksimal 5 MB
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-light-surface-container-low border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F]">
                  <p className="font-body text-[12px] font-semibold text-[#00142F] dark:text-slate-200 leading-snug">
                    Pakai Scan dari HP? Foto lewat HP, hasilnya otomatis muncul di panel kanan.
                  </p>
                  <Link
                    href="/hp-pemindai"
                    className="shrink-0 inline-flex items-center gap-1 px-3 py-1 bg-white dark:bg-[#0F1D36] text-[#00142F] dark:text-[#FDCC22] border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] hover:bg-[#FEF9C3] transition-colors"
                  >
                    <span>Buka Scan →</span>
                  </Link>
                </div>
              </>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-mono text-[11px] font-bold uppercase text-[#00142F] dark:text-slate-300 block mb-1">
                      Provinsi Asal
                    </label>
                    <PixelSelect
                      value={manualProvince}
                      onChange={handleSelectProvince}
                      ariaLabel="Provinsi asal barang"
                      options={PROVINCE_NAMES.map((p) => ({ value: p, label: p }))}
                    />
                  </div>
                  <div>
                    <label className="font-mono text-[11px] font-bold uppercase text-[#00142F] dark:text-slate-300 block mb-1">
                      Kota / Kabupaten
                    </label>
                    <PixelSelect
                      value={manualRegion}
                      onChange={handleSelectCity}
                      ariaLabel="Kota atau kabupaten asal barang"
                      options={provinceCityOptions}
                    />
                  </div>
                  <div>
                    <label className="font-mono text-[11px] font-bold uppercase text-[#00142F] dark:text-slate-300 block mb-1">
                      Pemasok (Opsional)
                    </label>
                    <input
                      type="text"
                      value={manualSupplier}
                      onChange={(e) => setManualSupplier(e.target.value)}
                      placeholder="Contoh: PT Sumber Makmur (opsional)"
                      className="w-full min-h-[40px] px-3 py-1.5 border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] font-body text-sm font-bold placeholder:font-normal placeholder:text-slate-400 bg-white dark:bg-[#0B1120]"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-mono text-[11px] font-bold uppercase text-[#00142F] dark:text-slate-300 block mb-1">
                    Pilih Barang Terdaftar (Opsional)
                  </label>
                  <PixelSelect
                    value={manualSelectedProdId}
                    onChange={handleSelectManualProduct}
                    ariaLabel="Pilih barang terdaftar"
                    options={[
                      { value: "", label: "-- Ketik barang baru atau pilih --" },
                      ...activeProducts.map((p) => ({
                        value: p.id,
                        label: `${p.name} (${p.unit})`,
                      })),
                    ]}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-mono text-[11px] font-bold uppercase text-[#00142F] dark:text-slate-300 block mb-1">
                      Nama Barang *
                    </label>
                    <input
                      type="text"
                      value={manualName}
                      aria-invalid={Boolean(manualErrors.name)}
                      onChange={(e) => {
                        setManualName(e.target.value);
                        if (manualErrors.name) setManualErrors((p) => ({ ...p, name: undefined }));
                      }}
                      placeholder="mis. Beras Pandan Wangi 5kg"
                      className={`w-full min-h-[40px] px-3 py-1.5 border-2 rounded-sm shadow-[2px_2px_0_#00142F] font-body text-sm font-bold bg-white dark:bg-[#0B1120] ${
                        manualErrors.name
                          ? "border-[#DC2626]"
                          : "border-[#00142F] dark:border-slate-500"
                      }`}
                    />
                    {manualErrors.name && (
                      <p role="alert" className="mt-1 font-body text-[11px] font-semibold text-[#B91C1C] dark:text-red-400">
                        {manualErrors.name}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="font-mono text-[11px] font-bold uppercase text-[#00142F] dark:text-slate-300 block mb-1">
                      Merek
                    </label>
                    <input
                      type="text"
                      value={manualBrand}
                      onChange={(e) => setManualBrand(e.target.value)}
                      placeholder="mis. Cap Bunga"
                      className="w-full min-h-[40px] px-3 py-1.5 border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] font-body text-sm font-bold bg-white dark:bg-[#0B1120]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="font-mono text-[11px] font-bold uppercase text-[#00142F] dark:text-slate-300 block mb-1">
                      Kuantitas *
                    </label>
                    <input
                      type="number"
                      value={manualQty}
                      aria-invalid={Boolean(manualErrors.qty)}
                      onChange={(e) => {
                        setManualQty(e.target.value);
                        if (manualErrors.qty) setManualErrors((p) => ({ ...p, qty: undefined }));
                      }}
                      className={`w-full min-h-[40px] px-3 py-1.5 border-2 rounded-sm shadow-[2px_2px_0_#00142F] font-mono text-sm font-extrabold tabular-nums bg-white dark:bg-[#0B1120] ${
                        manualErrors.qty
                          ? "border-[#DC2626]"
                          : "border-[#00142F] dark:border-slate-500"
                      }`}
                    />
                    {manualErrors.qty && (
                      <p role="alert" className="mt-1 font-body text-[11px] font-semibold text-[#B91C1C] dark:text-red-400">
                        {manualErrors.qty}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="font-mono text-[11px] font-bold uppercase text-[#00142F] dark:text-slate-300 block mb-1">
                      Satuan
                    </label>
                    <input
                      type="text"
                      value={manualUnit}
                      onChange={(e) => setManualUnit(e.target.value)}
                      placeholder="pcs / kg / sak"
                      className="w-full min-h-[40px] px-3 py-1.5 border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] font-mono text-sm font-bold bg-white dark:bg-[#0B1120]"
                    />
                  </div>
                  <div>
                    <label className="font-mono text-[11px] font-bold uppercase text-[#00142F] dark:text-slate-300 block mb-1">
                      Harga Beli *
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={manualBuyPrice}
                      aria-invalid={Boolean(manualErrors.buyPrice)}
                      onChange={(e) => {
                        setManualBuyPrice(e.target.value);
                        if (manualErrors.buyPrice) setManualErrors((p) => ({ ...p, buyPrice: undefined }));
                      }}
                      placeholder="Rp"
                      className={`w-full min-h-[40px] px-3 py-1.5 border-2 rounded-sm shadow-[2px_2px_0_#00142F] font-mono text-sm font-extrabold tabular-nums bg-white dark:bg-[#0B1120] ${
                        manualErrors.buyPrice
                          ? "border-[#DC2626]"
                          : "border-[#00142F] dark:border-slate-500"
                      }`}
                    />
                    {manualErrors.buyPrice && (
                      <p role="alert" className="mt-1 font-body text-[11px] font-semibold text-[#B91C1C] dark:text-red-400">
                        {manualErrors.buyPrice}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="font-mono text-[11px] font-bold uppercase text-[#00142F] dark:text-slate-300 block mb-1">
                      Harga Jual *
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={manualSellPrice}
                      aria-invalid={Boolean(manualErrors.sellPrice)}
                      onChange={(e) => {
                        setManualSellPrice(e.target.value);
                        if (manualErrors.sellPrice) setManualErrors((p) => ({ ...p, sellPrice: undefined }));
                      }}
                      placeholder="Rp"
                      className={`w-full min-h-[40px] px-3 py-1.5 border-2 rounded-sm shadow-[2px_2px_0_#00142F] font-mono text-sm font-extrabold tabular-nums bg-white dark:bg-[#0B1120] ${
                        manualErrors.sellPrice
                          ? "border-[#DC2626]"
                          : "border-[#00142F] dark:border-slate-500"
                      }`}
                    />
                    {manualErrors.sellPrice && (
                      <p role="alert" className="mt-1 font-body text-[11px] font-semibold text-[#B91C1C] dark:text-red-400">
                        {manualErrors.sellPrice}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase text-[#00142F] dark:text-slate-300">
                        <span>EXP *</span>
                        {manualExpiry === "NO_EXP" ? (
                          <span className="px-1.5 py-0.5 bg-[#DCFCE7] text-[#166534] border border-[#15803D] rounded-sm text-[9px] font-extrabold">
                            No EXP
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 bg-[#FEE2E2] text-[#991B1B] border border-[#991B1B]/50 rounded-sm text-[9px] font-extrabold">
                            Wajib
                          </span>
                        )}
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setManualExpiry((prev) => (prev === "NO_EXP" ? "" : "NO_EXP"));
                          if (manualErrors.expiry) setManualErrors((p) => ({ ...p, expiry: undefined }));
                        }}
                        className={`px-2 py-0.5 border-2 border-[#00142F] rounded-sm font-mono text-[10px] font-extrabold shadow-[2px_2px_0_#00142F] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer ${
                          manualExpiry === "NO_EXP"
                            ? "bg-[#00142F] text-[#FDCC22]"
                            : "bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 hover:bg-[#FEF9C3]"
                        }`}
                      >
                        {manualExpiry === "NO_EXP" ? "✓ No EXP" : "No EXP"}
                      </button>
                    </div>
                    <div
                      className={`rounded-sm ${
                        manualErrors.expiry
                          ? "ring-2 ring-[#DC2626] bg-[#FEF2F2]"
                          : ""
                      }`}
                    >
                      {manualExpiry === "NO_EXP" ? (
                        <div className="w-full min-h-[40px] px-3 py-2 bg-[#F8FAFC] dark:bg-[#0B1120] border-2 border-[#00142F] dark:border-slate-500 rounded-sm flex items-center justify-between gap-2 font-mono text-[12px] font-bold text-[#00142F] dark:text-slate-200">
                          <span>Tanpa Kedaluwarsa</span>
                          <button
                            type="button"
                            onClick={() => setManualExpiry("")}
                            className="text-[11px] underline text-[#00142F]/70 dark:text-slate-400 hover:text-[#00142F] cursor-pointer"
                          >
                            Pilih tanggal
                          </button>
                        </div>
                      ) : (
                        <PixelDateInput
                          value={manualExpiry}
                          onChange={(next) => {
                            setManualExpiry(next);
                            if (manualErrors.expiry) setManualErrors((p) => ({ ...p, expiry: undefined }));
                          }}
                          ariaLabel="Tanggal kedaluwarsa (EXP) wajib"
                          alignRight={false}
                          openUpward
                        />
                      )}
                    </div>
                    {manualErrors.expiry && (
                      <p role="alert" className="mt-1 font-body text-[11px] font-semibold text-[#B91C1C] dark:text-red-400">
                        {manualErrors.expiry}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleAddManualRow}
                    className="w-full min-h-[40px] py-2 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-sm font-extrabold shadow-[3px_3px_0_#00142F] hover:brightness-95 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                  >
                    + Tambah ke Daftar
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Right Panel: Unified Data Barang Masuk */}
          <section className="lg:col-span-5 bg-[var(--bg-surface)] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[4px_4px_0_#00142F] overflow-hidden flex flex-col">
            <div className="px-4 py-3 bg-[#00142F] text-white border-b-2 border-[#00142F] flex items-center justify-between gap-2">
              <h2 className="font-headline text-base font-extrabold text-white">
                Data Barang Masuk
              </h2>
              <span className="px-2 py-0.5 bg-[#FDCC22] text-[#00142F] border border-black font-mono text-[10px] font-extrabold rounded-sm tabular-nums shadow-[2px_2px_0_#000000]">
                {uploadedPhotoRows.length} ITEM
              </span>
            </div>

            <div className="p-4 flex-1 flex flex-col gap-3">
              <div className={`flex flex-col gap-2.5 pr-0.5 ${uploadedPhotoRows.length === 0 ? "flex-1" : "max-h-[380px] overflow-y-auto"}`}>
                {uploadedPhotoRows.length === 0 ? (
                  <div className="flex-1 py-6 px-4 border-2 border-dashed border-[#00142F]/30 rounded-sm text-center font-body text-sm text-light-on-surface-variant bg-light-surface-container-low leading-relaxed flex items-center justify-center">
                    Belum ada data barang. Scan/foto barang di sebelah kiri atau pilih Catat Manual.
                  </div>
                ) : (
                  uploadedPhotoRows.map((item) => (
                    <div
                      key={item.id}
                      className="p-3 bg-[var(--bg-surface)] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] flex flex-col gap-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-headline text-sm font-bold text-light-primary truncate">
                            {item.rawName}
                          </div>
                          <div className="font-mono text-[12px] font-bold text-light-on-surface-variant tabular-nums">
                            {item.qtyPhoto} {item.unit} · {formatRupiah(item.buyPrice * item.qtyPhoto)}
                          </div>
                          {!item.expiryDate && (
                            <span className="mt-1 inline-flex items-center px-1.5 py-0.5 bg-[#FEE2E2] text-[#991B1B] border border-[#991B1B] rounded-sm font-mono text-[10px] font-extrabold">
                              EXP * wajib diisi
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteRow(item)}
                          aria-label={`Batal ${item.rawName}`}
                          title="Batalkan barang"
                          className="w-7 h-7 inline-flex items-center justify-center bg-[#FF6B6B] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[13px] font-extrabold shadow-[2px_2px_0_#00142F] hover:brightness-95 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all shrink-0 cursor-pointer"
                        >
                          ×
                        </button>
                      </div>

                      <details className="group">
                        <summary className="w-fit cursor-pointer list-none inline-flex items-center gap-1 px-2.5 py-0.5 bg-white dark:bg-[#0F1D36] text-[#00142F] dark:text-[#FDCC22] border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-mono text-[10px] font-bold shadow-[2px_2px_0_#00142F] hover:bg-[#FEF9C3]">
                          <span>Lihat detail</span>
                          <span className="transition-transform group-open:rotate-180">▾</span>
                        </summary>
                        <div className="mt-2 p-2.5 bg-light-surface-container-low border-2 border-[#00142F]/20 rounded-sm font-mono text-[11px] grid grid-cols-2 gap-1.5">
                          <div>
                            <span className="text-light-on-surface-variant block text-[10px]">Merek</span>
                            <span className="font-bold text-light-primary">{item.brand || "-"}</span>
                          </div>
                          <div>
                            <span className="text-light-on-surface-variant block text-[10px]">EXP</span>
                            <span className="font-bold text-light-primary">
                              {item.expiryDate === "NO_EXP" ? "No EXP" : item.expiryDate || "-"}
                            </span>
                          </div>
                          <div>
                            <span className="text-light-on-surface-variant block text-[10px]">Harga Beli</span>
                            <span className="font-bold text-light-primary">{formatRupiah(item.buyPrice)}</span>
                          </div>
                          <div>
                            <span className="text-light-on-surface-variant block text-[10px]">Harga Jual</span>
                            <span className="font-bold text-light-primary">{formatRupiah(item.sellPrice)}</span>
                          </div>
                        </div>
                      </details>
                    </div>
                  ))
                )}
              </div>

              <div className="mt-auto flex flex-col gap-2 pt-2">
                {uploadedPhotoRows.length > 0 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={confirming || extracting}
                      onClick={requestConfirmBatch}
                      className={`flex-1 py-2.5 inline-flex items-center justify-center gap-1.5 border-2 border-[#00142F] rounded-sm font-headline text-sm font-extrabold shadow-[3px_3px_0_#00142F] hover:brightness-95 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer ${
                        inputMode === "manual"
                          ? "bg-[#FDCC22] text-[#00142F]"
                          : "bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-white dark:border-slate-500 hover:bg-[#FEF9C3]"
                      }`}
                    >
                      {confirming && <MaterialIcon name="progress_activity" className="text-[16px] animate-spin" />}
                      <span>{confirming ? "Menyimpan..." : "Simpan ke Stok"}</span>
                    </button>
                    {!isCurrentRecordSaved && (
                      <button
                        type="button"
                        disabled={confirming || extracting}
                        onClick={() => setConfirmClearAllOpen(true)}
                        className="shrink-0 px-3.5 py-2.5 bg-[#DC2626] text-white border-2 border-[#00142F] rounded-sm font-headline text-xs font-extrabold shadow-[3px_3px_0_#00142F] hover:bg-[#B91C1C] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all disabled:opacity-50 cursor-pointer"
                      >
                        Hapus Semua
                      </button>
                    )}
                  </div>
                )}
                {inputMode !== "manual" && (
                  <button
                    type="button"
                    disabled={extracting}
                    onClick={() => setStep(2)}
                    className="w-full py-2.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-sm font-extrabold shadow-[3px_3px_0_#00142F] hover:brightness-95 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all disabled:opacity-50 cursor-pointer"
                  >
                    Lanjut foto nota →
                  </button>
                )}
              </div>
            </div>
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
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Left Column: Upload Nota Card + Item Cards */}
            <div className="lg:col-span-8 flex flex-col gap-3">
              {/* Dedicated Nota Upload Bar (separated from Detail Keseluruhan) */}
              <div className="bg-[var(--bg-surface)] border-2 border-[#00142F] dark:border-slate-500 rounded-md p-4 shadow-[4px_4px_0_#00142F] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 shrink-0 bg-[#FEF9C3] border-2 border-[#00142F] rounded-sm flex items-center justify-center">
                    <MaterialIcon name="receipt_long" className="material-symbols-outlined text-[20px] text-[#00142F]" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-headline text-sm font-extrabold text-[#00142F] dark:text-white">
                      {extracting
                        ? "Membaca foto nota..."
                        : receiptUploaded || displayedReceiptImage
                        ? "Foto nota siap dicocokkan"
                        : "Unggah foto nota belanja (opsional)"}
                    </p>
                    <p className="font-mono text-[11px] text-light-on-surface-variant truncate">
                      {displayedReceiptImage
                        ? "Klik lampiran di Detail Keseluruhan untuk melihat foto."
                        : "Scan nota agar AI membaca barang & harga secara otomatis."}
                    </p>
                  </div>
                </div>

                <label
                  className={`shrink-0 cursor-pointer px-4 py-2 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm shadow-[2px_2px_0_#00142F] font-headline text-xs font-extrabold hover:brightness-95 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all ${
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
                    ? "Membaca..."
                    : receiptUploaded || displayedReceiptImage
                    ? "Ganti Foto Nota"
                    : "Unggah Foto Nota"}
                </label>
              </div>

            {rows.length === 0 ? (
              <div className="flex-1 p-8 bg-[var(--bg-surface)] border-2 border-dashed border-light-primary rounded-lg shadow-[4px_4px_0_#00142F] dark:shadow-[4px_4px_0_#030712] text-center flex flex-col items-center justify-center gap-2.5">
                <MaterialIcon name="receipt_long" className="material-symbols-outlined text-[28px] text-light-primary" />
                <p className="font-headline text-base font-bold text-light-primary">
                  Belum ada barang untuk dicocokkan
                </p>
                <p className="font-body text-sm text-light-on-surface-variant max-w-md leading-relaxed">
                  Unggah foto nota belanja di atas atau kembali ke langkah 1 untuk menambah barang.
                </p>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="mt-1 px-4 py-2 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-xs font-extrabold shadow-[2px_2px_0_#00142F] hover:brightness-95 cursor-pointer"
                >
                  ← Tambah / Foto Barang
                </button>
              </div>
            ) : (
              rows.map((r) => {
                const qtyDiffers =
                  r.qtyPhoto !== r.qtyReceipt ||
                  r.poStatus === "selisih_jumlah" ||
                  r.poStatus === "belum_difoto";
                const priceIncreased = r.poStatus === "harga_naik";
                const buyInvalid = r.buyPrice > MAX_INTAKE_PRICE || (confirmAttempted && r.buyPrice < 1);
                const sellInvalid = r.sellPrice > MAX_INTAKE_PRICE || (confirmAttempted && r.sellPrice < 1);
                const expMissing = !r.expiryDate;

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
                            onClick={() => setPendingDeleteRow(r)}
                            className="inline-flex items-center px-2.5 py-1 bg-[#DC2626] text-white border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] hover:bg-[#B91C1C] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer"
                          >
                            Hapus
                          </button>
                        )}
                      </div>
                    </div>

                    {/* 4-Field Pixel Grid: Kuantitas, Harga beli, Harga jual, Kedaluwarsa */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block font-mono text-[11px] font-bold uppercase text-[#00142F] dark:text-slate-300 mb-1">
                          Kuantitas
                        </label>
                        <div
                          className={`flex items-center gap-1.5 min-h-[38px] px-2.5 py-1.5 border-2 rounded-sm shadow-[2px_2px_0_#00142F] ${
                            qtyDiffers
                              ? "border-[#D97706] bg-[#FEF9C3]"
                              : "border-[#00142F] dark:border-slate-500 bg-white dark:bg-[#0B1120]"
                          }`}
                        >
                          <input
                            type="number"
                            min={0}
                            aria-label={`Kuantitas untuk ${r.rawName}`}
                            value={r.qtyReceipt}
                            disabled={isCurrentRecordSaved}
                            onChange={(e) => {
                              const nextQty = Math.max(0, Number(e.target.value) || 0);
                              updateRow(r.id, {
                                qtyReceipt: nextQty,
                                qtyPhoto: nextQty,
                              });
                            }}
                            className="w-full min-w-0 bg-transparent font-mono text-sm font-extrabold text-[#00142F] dark:text-white tabular-nums outline-none disabled:opacity-70"
                          />
                          <span className="font-mono text-[11px] font-bold text-[#475569] dark:text-slate-300 shrink-0">
                            {r.unit}
                          </span>
                        </div>
                      </div>

                      <div>
                        <label className="block font-mono text-[11px] font-bold uppercase text-[#00142F] dark:text-slate-300 mb-1">
                          Harga beli
                        </label>
                        <div
                          className={`flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 border-2 rounded-sm shadow-[2px_2px_0_#00142F] ${
                            buyInvalid
                              ? "border-[#DC2626] bg-[#FEF2F2]"
                              : priceIncreased
                              ? "border-[#D97706] bg-[#FEF9C3]"
                              : "border-[#00142F] dark:border-slate-500 bg-white dark:bg-[#0B1120]"
                          }`}
                        >
                          <span className="font-mono text-[11px] font-bold text-[#475569] dark:text-slate-300 shrink-0">
                            Rp
                          </span>
                          <input
                            type="number"
                            aria-label={`Harga beli untuk ${r.rawName}`}
                            aria-invalid={buyInvalid}
                            value={r.buyPrice}
                            disabled={isCurrentRecordSaved}
                            onChange={(e) =>
                              updateRow(r.id, {
                                buyPrice: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full min-w-0 bg-transparent font-mono text-sm font-extrabold text-[#00142F] dark:text-white tabular-nums outline-none disabled:opacity-70"
                          />
                        </div>
                        {r.buyPrice > MAX_INTAKE_PRICE && (
                          <p role="alert" className="mt-1 font-body text-[11px] font-semibold text-[#B91C1C]">
                            Maks. Rp50.000.000.
                          </p>
                        )}
                        {confirmAttempted && r.buyPrice < 1 && (
                          <p role="alert" className="mt-1 font-body text-[11px] font-semibold text-[#B91C1C]">
                            Harus &gt; Rp0.
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="block font-mono text-[11px] font-bold uppercase text-[#00142F] dark:text-slate-300 mb-1">
                          Harga jual
                        </label>
                        <div
                          className={`flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 border-2 rounded-sm shadow-[2px_2px_0_#00142F] ${
                            sellInvalid
                              ? "border-[#DC2626] bg-[#FEF2F2]"
                              : "border-[#00142F] dark:border-slate-500 bg-white dark:bg-[#0B1120]"
                          }`}
                        >
                          <span className="font-mono text-[11px] font-bold text-[#475569] dark:text-slate-300 shrink-0">
                            Rp
                          </span>
                          <input
                            type="number"
                            aria-label={`Harga jual untuk ${r.rawName}`}
                            aria-invalid={sellInvalid}
                            value={r.sellPrice}
                            disabled={isCurrentRecordSaved}
                            onChange={(e) =>
                              updateRow(r.id, {
                                sellPrice: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full min-w-0 bg-transparent font-mono text-sm font-extrabold text-[#00142F] dark:text-white tabular-nums outline-none disabled:opacity-70"
                          />
                        </div>
                        {r.sellPrice > MAX_INTAKE_PRICE && (
                          <p role="alert" className="mt-1 font-body text-[11px] font-semibold text-[#B91C1C]">
                            Maks. Rp50.000.000.
                          </p>
                        )}
                        {confirmAttempted && r.sellPrice < 1 && (
                          <p role="alert" className="mt-1 font-body text-[11px] font-semibold text-[#B91C1C]">
                            Harus &gt; Rp0.
                          </p>
                        )}
                      </div>

                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase text-[#00142F] dark:text-slate-300">
                            <span>EXP *</span>
                            <span
                              className={`px-1.5 py-0.5 border rounded-sm text-[9px] font-extrabold ${
                                r.expiryDate === "NO_EXP"
                                  ? "bg-[#DCFCE7] text-[#166534] border-[#15803D]"
                                  : expMissing
                                    ? "bg-[#FEE2E2] text-[#991B1B] border-[#DC2626]"
                                    : "bg-[#DCFCE7] text-[#166534] border-[#15803D]"
                              }`}
                            >
                              {r.expiryDate === "NO_EXP" ? "No EXP" : "Wajib"}
                            </span>
                          </label>
                          {!isCurrentRecordSaved && (
                            <button
                              type="button"
                              onClick={() =>
                                updateRow(r.id, {
                                  expiryDate: r.expiryDate === "NO_EXP" ? "" : "NO_EXP",
                                })
                              }
                              className={`px-2 py-0.5 border-2 border-[#00142F] rounded-sm font-mono text-[10px] font-extrabold shadow-[2px_2px_0_#00142F] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer ${
                                r.expiryDate === "NO_EXP"
                                  ? "bg-[#00142F] text-[#FDCC22]"
                                  : "bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 hover:bg-[#FEF9C3]"
                              }`}
                            >
                              {r.expiryDate === "NO_EXP" ? "✓ No EXP" : "No EXP"}
                            </button>
                          )}
                        </div>
                        <div
                          className={`rounded-sm ${
                            expMissing && !isCurrentRecordSaved
                              ? confirmAttempted
                                ? "ring-2 ring-[#DC2626] bg-[#FEF2F2]"
                                : "ring-2 ring-[#D97706] bg-[#FEF9C3]/60"
                              : ""
                          }`}
                        >
                          {r.expiryDate === "NO_EXP" ? (
                            <div className="w-full min-h-[40px] px-3 py-2 bg-[#F8FAFC] dark:bg-[#0B1120] border-2 border-[#00142F] dark:border-slate-500 rounded-sm flex items-center justify-between gap-2 font-mono text-[12px] font-bold text-[#00142F] dark:text-slate-200">
                              <span>Tanpa Kedaluwarsa</span>
                              {!isCurrentRecordSaved && (
                                <button
                                  type="button"
                                  onClick={() => updateRow(r.id, { expiryDate: "" })}
                                  className="text-[11px] underline text-[#00142F]/70 dark:text-slate-400 hover:text-[#00142F] cursor-pointer"
                                >
                                  Pilih tanggal
                                </button>
                              )}
                            </div>
                          ) : (
                            <PixelDateInput
                              value={r.expiryDate}
                              disabled={isCurrentRecordSaved}
                              ariaLabel={`Tanggal kedaluwarsa (EXP wajib) untuk ${r.rawName}`}
                              onChange={(nextDate) =>
                                updateRow(r.id, { expiryDate: nextDate })
                              }
                            />
                          )}
                        </div>
                        {expMissing && !isCurrentRecordSaved && (
                          <p
                            role={confirmAttempted ? "alert" : undefined}
                            className={`mt-1 font-body text-[11px] font-semibold ${
                              confirmAttempted ? "text-[#B91C1C]" : "text-[#B45309]"
                            }`}
                          >
                            EXP wajib diisi sebelum simpan.
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Contextual Helper Hints */}
                    {r.poStatus === "tidak_ada_di_nota" ? (
                      <p className="font-body text-[13px] text-[#B45309] dark:text-[#FDCC22] font-semibold leading-relaxed">
                        Barang ini Anda catat/foto, tetapi tidak tercantum di foto nota. Periksa apakah barangnya memang masuk atau notanya yang belum lengkap.
                      </p>
                    ) : (
                      <>
                        {r.qtyPhoto !== r.qtyReceipt && r.qtyPhoto > 0 && (
                          <p className="font-body text-[13px] text-warning font-medium leading-relaxed">
                            Difoto/dicatat {r.qtyPhoto}, di nota {r.qtyReceipt}. Hitung ulang barangnya, lalu betulkan jumlahnya.
                          </p>
                        )}
                        {(r.poStatus === "belum_difoto" ||
                          (r.qtyPhoto === 0 && r.qtyReceipt > 0)) && (
                          <p className="font-body text-[13px] text-warning font-medium leading-relaxed">
                            Barang ada di nota tapi belum dicatat/difoto. Pastikan barangnya memang datang.
                          </p>
                        )}
                        {priceIncreased && (
                          <p className="font-body text-[13px] text-warning font-medium leading-relaxed">
                            Lebih mahal dari kiriman sebelumnya. Cek lagi harga jualnya.
                          </p>
                        )}
                      </>
                    )}
                  </article>
                );
              })
            )}
          </div>

          {/* Right Column: Detail Keseluruhan */}
          <aside className="lg:col-span-4 bg-[var(--bg-surface)] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[4px_4px_0_#00142F] dark:shadow-[4px_4px_0_#030712] overflow-hidden flex flex-col">
            <div className="px-5 py-3 bg-[#00142F] text-white border-b-2 border-[#00142F] flex items-center justify-between gap-2">
              <h2 className="font-headline text-base font-extrabold text-white">
                Detail Keseluruhan
              </h2>
              <span className="px-2 py-0.5 bg-[#FDCC22] text-[#00142F] border-2 border-black shadow-[2px_2px_0_#000000] font-mono text-[10px] font-extrabold rounded-sm tabular-nums">
                {rows.length} ITEM
              </span>
            </div>

            <div className="p-5 flex-1 flex flex-col gap-4">
              <div>
                <label className="block font-mono text-[11px] font-bold uppercase text-[#00142F] dark:text-slate-300 mb-1">
                  Pemasok (Opsional)
                </label>
                <input
                  type="text"
                  disabled={isCurrentRecordSaved}
                  value={
                    supplierDraft ??
                    (activeSupplier || initialRecord?.supplierName || manualSupplier)
                  }
                  onChange={(e) => setSupplierDraft(e.target.value)}
                  placeholder="mis. PT Sumber Makmur (opsional)"
                  className="w-full min-h-[38px] px-2.5 py-1.5 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-white border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] font-body text-[13px] font-bold disabled:opacity-60"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-mono text-[11px] font-bold uppercase text-[#00142F] dark:text-slate-300 mb-1">
                    Provinsi
                  </label>
                  <PixelSelect
                    value={manualProvince}
                    disabled={isCurrentRecordSaved}
                    onChange={handleSelectProvince}
                    ariaLabel="Provinsi asal barang"
                    options={PROVINCE_NAMES.map((p) => ({ value: p, label: p }))}
                  />
                </div>
                <div>
                  <label className="block font-mono text-[11px] font-bold uppercase text-[#00142F] dark:text-slate-300 mb-1">
                    Kota / Kab
                  </label>
                  <PixelSelect
                    value={manualRegion}
                    disabled={isCurrentRecordSaved}
                    onChange={handleSelectCity}
                    ariaLabel="Kota asal barang"
                    options={provinceCityOptions}
                  />
                </div>
              </div>

              {/* Compact Receipt File/Image Attachment Row (click to view) */}
              <div>
                <span className="block font-mono text-[11px] font-bold uppercase text-[#00142F] dark:text-slate-300 mb-1">
                  Lampiran Foto Nota
                </span>
                {displayedReceiptImage ? (
                  <button
                    type="button"
                    onClick={() => setShowReceiptModal(true)}
                    className="w-full px-3 py-2 bg-[#F8FAFC] dark:bg-[#0B1120] text-[#00142F] dark:text-white border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] flex items-center justify-between gap-2 hover:bg-[#FEF9C3] transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="w-7 h-7 shrink-0 bg-[#FDCC22] border-2 border-[#00142F] rounded-sm flex items-center justify-center">
                        <MaterialIcon name="image" className="material-symbols-outlined text-[16px] text-[#00142F]" />
                      </span>
                      <span className="font-mono text-[11px] font-bold truncate">
                        nota_belanja.jpg
                      </span>
                    </span>
                    <span className="px-2 py-0.5 bg-[#00142F] text-white font-mono text-[10px] font-bold rounded-sm shrink-0">
                      Lihat
                    </span>
                  </button>
                ) : (
                  <div className="px-3 py-2 bg-light-surface-container-low border-2 border-dashed border-[#00142F]/30 rounded-sm flex items-center gap-2 text-light-on-surface-variant">
                    <MaterialIcon name="image" className="material-symbols-outlined text-[17px]" />
                    <span className="font-mono text-[11px]">
                      Belum ada foto nota
                    </span>
                  </div>
                )}
              </div>

              {/* Rincian Item Ringkas */}
              {rows.length > 0 && (
                <div className="border-2 border-[#00142F]/25 dark:border-slate-600 rounded-sm bg-light-surface-container-low p-2.5 max-h-40 overflow-y-auto flex flex-col gap-1.5">
                  {rows.map((r) => (
                    <div
                      key={`sum-${r.id}`}
                      className="flex items-center justify-between gap-2 text-[11px] font-mono"
                    >
                      <span className="truncate font-bold text-light-primary">
                        {r.rawName} ({r.qtyReceipt} {r.unit})
                      </span>
                      <span className="shrink-0 font-bold tabular-nums text-light-primary">
                        {formatRupiah(r.buyPrice * r.qtyReceipt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-col gap-1.5 pt-2 border-t-2 border-dashed border-[#00142F]/25 text-xs font-mono">
                <div className="flex items-center justify-between">
                  <span className="text-light-on-surface-variant">Jenis barang</span>
                  <span className="font-bold text-light-primary tabular-nums">{rows.length} jenis</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-light-on-surface-variant">Total kuantitas</span>
                  <span className="font-bold text-light-primary tabular-nums">{totalQty} unit</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-light-on-surface-variant">Perlu dicek</span>
                  <span className="font-bold text-light-primary tabular-nums">{mismatches.length}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-light-on-surface-variant">Estimasi nilai jual</span>
                  <span className="font-bold text-light-primary tabular-nums">
                    {formatRupiah(totalEstimasiJual)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-light-on-surface-variant">Estimasi laba</span>
                  <span className="font-bold text-success tabular-nums">
                    {formatRupiah(totalEstimasiJual - totalBelanja)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between pt-2 mt-1 border-t-2 border-[#00142F]/20">
                  <span className="font-bold text-[#00142F] dark:text-white">Total modal</span>
                  <span className="font-headline text-xl font-extrabold text-light-primary tabular-nums tracking-tight">
                    {formatRupiah(totalBelanja)}
                  </span>
                </div>
              </div>

              <div className="mt-auto flex items-center gap-2">
                <button
                  type="button"
                  disabled={
                    confirming ||
                    extracting ||
                    isCurrentRecordSaved ||
                    rows.length === 0
                  }
                  onClick={requestConfirmBatch}
                  className="flex-1 py-2.5 inline-flex items-center justify-center gap-1.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-sm font-extrabold shadow-[3px_3px_0_#00142F] hover:brightness-95 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                >
                  {confirming && <MaterialIcon name="progress_activity" className="text-[16px] animate-spin" />}
                  <span>
                    {confirming
                      ? "Menyimpan..."
                      : isCurrentRecordSaved
                      ? "Sudah tersimpan"
                      : "Simpan ke stok"}
                  </span>
                </button>
                {rows.length > 0 && !isCurrentRecordSaved && (
                  <button
                    type="button"
                    disabled={confirming || extracting}
                    onClick={() => setConfirmClearAllOpen(true)}
                    className="shrink-0 px-3.5 py-2.5 bg-[#DC2626] text-white border-2 border-[#00142F] rounded-sm font-headline text-xs font-extrabold shadow-[3px_3px_0_#00142F] hover:bg-[#B91C1C] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all disabled:opacity-50 cursor-pointer"
                  >
                    Hapus Semua
                  </button>
                )}
              </div>
            </div>
          </aside>
          </div>
        </div>
      )}

      {/* Riwayat Barang Masuk */}
      {!loading && (
        <section className="flex flex-col max-h-[380px] border-2 border-[#00142F] dark:border-slate-500 shadow-[4px_4px_0_#00142F] dark:shadow-[4px_4px_0_#030712] rounded-md bg-white dark:bg-[#0D1629] overflow-hidden">
          <div className="shrink-0 px-5 py-3 bg-[#00142F] text-white border-b-2 border-[#00142F] dark:border-slate-500 flex items-center justify-between gap-2">
            <h2 className="font-headline text-[15px] font-extrabold tracking-tight">
              Riwayat barang masuk ({intakeMovements.length})
            </h2>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#00142F]/20 dark:divide-slate-700">
            {intakeMovements.length === 0 ? (
              <p className="px-5 py-8 text-center font-body text-[13px] text-slate-500 dark:text-slate-400">
                Belum ada catatan barang masuk.
              </p>
            ) : (
              intakeMovements.slice(0, 30).map((g) => {
                const m = g.rep;
                const unit = data.products.find((p) => p.id === m.productId)?.unit;
                const isInitial = /stok awal/i.test(m.reason);
                return (
                  <div
                    key={g.key}
                    className="px-5 py-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-headline text-[14px] font-extrabold text-[#00142F] dark:text-white truncate">
                          {g.count > 1
                            ? `${m.productName} (+${g.count - 1})`
                            : m.productName}
                        </p>
                        <span
                          className={`px-1.5 py-0.5 rounded-sm border font-mono text-[10px] font-bold uppercase ${
                            isInitial
                              ? "bg-[#E2E8F0] text-[#0F172A] border-[#475569]"
                              : "bg-[#DCFCE7] text-[#14532D] border-[#15803D]"
                          }`}
                        >
                          {isInitial ? "Stok Awal" : "Pembelian"}
                        </span>
                      </div>
                      <p className="font-body text-[12px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {formatDateTimeId(m.createdAt)} ·{" "}
                        {m.reason
                          .replace(/\s*\(Gerbang 2\)/gi, "")
                          .replace(/^(?:Konfirmasi\s+)?Barang Masuk(?:\s+Manual)?\s*(?:•|-)?\s*/i, "")
                          .replace(/Wilayah:\s*/gi, "")
                          .replace(/\s*[—-]\s*(?:drf|draft|manual)-[A-Za-z0-9_-]+/gi, "")
                          .replace(/\s*\[Produk Baru\]/gi, "")
                          .split(",")[0]
                          .trim() || "Pembelian"}
                      </p>
                    </div>
                    <span className="shrink-0 inline-flex items-center px-2.5 py-1 bg-[#4ADE80] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold tabular-nums shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712]">
                      +{g.totalQty}
                      {g.count === 1 && unit ? ` ${unit}` : ""}
                    </span>
                  </div>
                );
              })
            )}
          </div>

          {user.role === "owner" && (
            <div className="mt-auto shrink-0 px-5 py-3 border-t border-[#00142F]/20 dark:border-slate-700 flex justify-end">
              <Link
                href="/laporan?tab=masuk"
                className="inline-flex items-center gap-1.5 px-3 py-1 bg-white dark:bg-[#0F1D36] text-[#00142F] dark:text-[#FDCC22] border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] hover:bg-[#FEF9C3] dark:hover:bg-slate-800 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
              >
                Semua riwayat →
              </Link>
            </div>
          )}
        </section>
      )}

      {/* Modal Konfirmasi Simpan ke Stok */}
      <Modal
        open={confirmSaveOpen}
        onClose={() => setConfirmSaveOpen(false)}
        title="Simpan Barang Masuk ke Stok?"
        description="Pastikan jumlah, harga, dan tanggal EXP sudah sesuai sebelum menambah stok toko."
        className="sm:max-w-md"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setConfirmSaveOpen(false)}
              className="px-4 py-2 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#00142F] hover:bg-[#FEF9C3] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmSaveOpen(false);
                void handleConfirm();
              }}
              className="px-4 py-2 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-extrabold shadow-[3px_3px_0_#00142F] hover:brightness-95 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
            >
              Ya, Simpan ke Stok
            </button>
          </div>
        }
      >
        <div className="p-3 bg-[#F8FAFC] dark:bg-[#0B1120] border-2 border-[#00142F] rounded-sm shadow-[3px_3px_0_#00142F] font-mono text-[12px] flex flex-col gap-2">
          <span className="w-fit px-2 py-0.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm text-[10px] font-extrabold uppercase">
            Verifikasi Stok Masuk
          </span>
          <div className="flex items-center justify-between">
            <span className="text-slate-600 dark:text-slate-400">Jenis barang</span>
            <strong className="text-[#00142F] dark:text-white">{rows.length} jenis</strong>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-600 dark:text-slate-400">Total modal</span>
            <strong className="text-[#00142F] dark:text-[#FDCC22]">{formatRupiah(totalBelanja)}</strong>
          </div>
        </div>
      </Modal>

      {/* Modal Konfirmasi Hapus 1 Barang */}
      <Modal
        open={Boolean(pendingDeleteRow)}
        onClose={() => setPendingDeleteRow(null)}
        title="Hapus Barang dari Daftar?"
        description={
          pendingDeleteRow
            ? `Barang "${pendingDeleteRow.rawName}" akan dihapus dari daftar barang masuk.`
            : ""
        }
        className="sm:max-w-md"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setPendingDeleteRow(null)}
              className="px-4 py-2 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#00142F] hover:bg-[#FEF9C3] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => {
                if (pendingDeleteRow) {
                  removeRow(pendingDeleteRow.id);
                  showToast(`"${pendingDeleteRow.rawName}" dihapus dari daftar.`, "info");
                }
                setPendingDeleteRow(null);
              }}
              className="px-4 py-2 bg-[#DC2626] text-white border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-extrabold shadow-[3px_3px_0_#00142F] hover:bg-[#B91C1C] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
            >
              Ya, Hapus
            </button>
          </div>
        }
      >
        <div className="p-3 bg-[#FEF2F2] dark:bg-red-950/30 border-2 border-[#00142F] rounded-sm shadow-[3px_3px_0_#00142F] font-body text-[13px] font-semibold text-[#991B1B] dark:text-red-200 flex flex-col gap-1.5">
          <span className="w-fit px-2 py-0.5 bg-[#DC2626] text-white border-2 border-[#00142F] rounded-sm font-mono text-[10px] font-extrabold uppercase">
            Hapus Item
          </span>
          <span>
            {pendingDeleteRow?.rawName} ({pendingDeleteRow?.qtyPhoto || pendingDeleteRow?.qtyReceipt || 0}{" "}
            {pendingDeleteRow?.unit || "pcs"})
          </span>
        </div>
      </Modal>

      {/* Modal Konfirmasi Hapus Semua */}
      <Modal
        open={confirmClearAllOpen}
        onClose={() => setConfirmClearAllOpen(false)}
        title="Hapus Semua Daftar Barang?"
        description="Semua barang yang sudah di-scan atau dicatat di daftar ini akan dikosongkan."
        className="sm:max-w-md"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setConfirmClearAllOpen(false)}
              className="px-4 py-2 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#00142F] hover:bg-[#FEF9C3] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => {
                setEditedRows([]);
                setAiBatchReady(false);
                setFreshBatchMode(true);
                setActiveBatchId(null);
                setReceiptPreviewUrl(null);
                setSupplierDraft(null);
                setConfirmClearAllOpen(false);
                showToast("Semua daftar barang masuk dikosongkan.", "info");
              }}
              className="px-4 py-2 bg-[#DC2626] text-white border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-extrabold shadow-[3px_3px_0_#00142F] hover:bg-[#B91C1C] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer"
            >
              Ya, Hapus Semua
            </button>
          </div>
        }
      >
        <div className="p-3.5 bg-[#FEF2F2] dark:bg-red-950/30 border-2 border-[#00142F] dark:border-red-500/70 rounded-sm shadow-[3px_3px_0_#00142F] dark:shadow-[3px_3px_0_#030712] flex flex-col gap-2.5">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 bg-[#DC2626] text-white border-2 border-[#00142F] rounded-sm font-mono text-[10px] font-extrabold uppercase tracking-[0.06em] shadow-[2px_2px_0_#00142F]">
              Konfirmasi Hapus
            </span>
          </div>
          <p className="font-body text-[13px] text-[#00142F] dark:text-slate-100 leading-relaxed">
            Yakin ingin menghapus seluruh{" "}
            <span className="inline-block px-2 py-0.5 mx-0.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline font-extrabold shadow-[2px_2px_0_#00142F]">
              {uploadedPhotoRows.length} barang
            </span>{" "}
            dari daftar barang masuk?
          </p>
          <p className="font-mono text-[11px] text-[#7F1D1D] dark:text-red-200 leading-snug">
            Stok lama di toko tidak terpengaruh karena daftar ini belum disimpan.
          </p>
        </div>
      </Modal>

      {/* Modal Preview Foto Nota */}
      {showReceiptModal && displayedReceiptImage && (
        <div
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
          onClick={() => setShowReceiptModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white dark:bg-[#0D1629] border-2 border-[#00142F] dark:border-slate-500 rounded-md shadow-[6px_6px_0_#00142F] overflow-hidden"
          >
            <div className="px-4 py-3 bg-[#00142F] text-white border-b-2 border-[#00142F] flex items-center justify-between gap-2">
              <h3 className="font-headline text-sm font-extrabold text-white">
                Foto Nota Belanja
              </h3>
              <button
                type="button"
                onClick={() => setShowReceiptModal(false)}
                aria-label="Tutup foto nota"
                className="w-7 h-7 inline-flex items-center justify-center bg-[#FF6B6B] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-sm font-extrabold cursor-pointer"
              >
                ×
              </button>
            </div>
            <div className="p-4 bg-light-surface-container-low max-h-[75vh] overflow-auto flex items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={displayedReceiptImage}
                alt="Foto nota belanja"
                className="max-w-full max-h-[65vh] object-contain border-2 border-[#00142F] rounded-sm"
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Tanggal EXP Masa Lalu */}
      {pastExpiryConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi tanggal kedaluwarsa lewat"
          className="fixed inset-0 z-[100] bg-black/65 dark:bg-black/75 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-[var(--bg-surface)] text-[#00142F] dark:text-[#F8FAFC] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[6px_6px_0_#00142F] dark:shadow-[6px_6px_0_#030712] overflow-hidden">
            <div className="px-4 py-3 bg-[#00142F] text-white border-b-2 border-[#00142F] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className="px-2 py-0.5 bg-[#DC2626] text-white border border-white/30 rounded-sm font-mono text-[10px] font-extrabold uppercase shrink-0">
                  EXP LEWAT
                </span>
                <h3 className="font-headline text-sm sm:text-base font-extrabold truncate">
                  Tanggal EXP Sudah Lewat
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPastExpiryConfirm(null)}
                aria-label="Tutup peringatan"
                className="w-7 h-7 shrink-0 inline-flex items-center justify-center bg-white text-[#00142F] border-2 border-black rounded-sm font-mono text-[14px] font-extrabold shadow-[2px_2px_0_#000000] hover:bg-[#FDCC22] cursor-pointer"
              >
                ×
              </button>
            </div>
            <div className="p-4 flex flex-col gap-3.5">
              <div className="p-3 bg-[#FEF2F2] dark:bg-red-950/30 border-2 border-[#00142F] dark:border-red-500/70 rounded-sm shadow-[3px_3px_0_#00142F] flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="px-2 py-0.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-extrabold shadow-[2px_2px_0_#00142F]">
                    {pastExpiryConfirm.label}
                  </span>
                  <span className="px-2 py-0.5 bg-white dark:bg-[#0B1120] text-[#DC2626] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-extrabold">
                    EXP {pastExpiryConfirm.expiryDate}
                  </span>
                </div>
                <p className="font-body text-[13px] font-semibold text-[#00142F] dark:text-slate-100 leading-snug">
                  Tanggal kedaluwarsa sudah lewat atau hari ini. Tetap masukkan ke stok?
                </p>
              </div>
              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setPastExpiryConfirm(null)}
                  className="px-4 py-2 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#00142F] hover:bg-[#FEF9C3] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                >
                  Perbaiki Tanggal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const ctx = pastExpiryConfirm;
                    setPastExpiryConfirm(null);
                    if (ctx.mode === "add_manual" && ctx.pendingRow) {
                      commitManualRow(ctx.pendingRow);
                    } else if (ctx.mode === "confirm_batch") {
                      void handleConfirm(true);
                    }
                  }}
                  className="px-4 py-2 bg-[#DC2626] text-white border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-extrabold shadow-[3px_3px_0_#00142F] hover:bg-[#B91C1C] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer"
                >
                  Tetap Masukkan
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
