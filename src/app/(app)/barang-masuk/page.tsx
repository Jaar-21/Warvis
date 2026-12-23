"use client";

import React, { useEffect, useState } from "react";
import { useWarvis } from "@/components/WarvisProvider";
import { formatRupiah } from "@/lib/utils";
import { AgentCard } from "@/components/AgentCard";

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

function normalizeName(s: string) {
  return s
    .toLowerCase()
    .replace(/\btelor\b/g, "telur")
    .replace(/\bindomie\b/g, "mi")
    .replace(/\bmie\b/g, "mi")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeUnit(u: string) {
  const x = u.toLowerCase().trim();
  if (["liter", "ltr", "l"].includes(x)) return "ltr";
  if (["botol", "btl"].includes(x)) return "btl";
  if (["bungkus", "bks", "pcs"].includes(x)) return "bks";
  if (["kotak", "ktk"].includes(x)) return "ktk";
  if (["pouch", "pch"].includes(x)) return "pch";
  if (["dus", "karton", "box"].includes(x)) return "dus";
  return x;
}

function isSameItem(a: DraftRow, b: DraftRow) {
  if (a.matchedProductId && b.matchedProductId) {
    return a.matchedProductId === b.matchedProductId;
  }
  const nameA = normalizeName(a.rawName);
  const nameB = normalizeName(b.rawName);
  const unitSame = normalizeUnit(a.unit) === normalizeUnit(b.unit);
  if (!unitSame) return false;
  const firstA = nameA.split(" ")[0];
  const firstB = nameB.split(" ")[0];
  return (
    nameA.includes(nameB) ||
    nameB.includes(nameA) ||
    (firstA.length >= 3 && nameB.includes(firstA)) ||
    (firstB.length >= 3 && nameA.includes(firstB))
  );
}

export default function BarangMasukPage() {
  const { data, refresh, showToast } = useWarvis();
  const [step, setStep] = useState<1 | 2>(1);
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [photoItems, setPhotoItems] = useState<DraftRow[]>([]);
  const [uploadedPhotos, setUploadedPhotos] = useState<
    Array<{ label: string; expiryDate?: string }>
  >([
    { label: "Foto 1: Gula Pasir Lokal 1kg (20 kg)" },
    { label: "Foto 2: Telur Ayam Ras / kg (10 kg)" },
    { label: "Foto 3: Minyak Goreng Pouch 2L (6 pch)" },
    { label: "Foto 4: Teh Celup Melati 25s (12 ktk)" },
  ]);
  const [receiptUploaded, setReceiptUploaded] = useState(true);
  const [extracting, setExtracting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [activeSupplier, setActiveSupplier] = useState<string | null>(null);
  const [aiDraftReady, setAiDraftReady] = useState(false);

  const initialDraft = data.intakeDrafts[0];
  const currentDraftId = activeDraftId || initialDraft?.id || "draft-001";
  const isCurrentDraftConfirmed =
    !aiDraftReady && initialDraft?.status === "dikonfirmasi";

  useEffect(() => {
    if (data.intakeItems.length > 0 && rows.length === 0) {
      setRows(
        data.intakeItems.map((it) => ({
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
        }))
      );
    }
  }, [data.intakeItems, rows.length]);

  const updateRow = (id: string, patch: Partial<DraftRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const uploadAndExtract = async (file: File, mode: "kemasan" | "nota") => {
    setExtracting(true);
    showToast("Intake Agent sedang membaca foto dengan Gemini Vision...", "info");
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("mode", mode);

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
          qtyReceipt: Number(it.qtyReceipt || 1),
          buyPrice: Number(it.buyPrice || 0),
          sellPrice: Number(it.sellPrice || 0),
          expiryDate: it.expiryDate ? String(it.expiryDate) : "",
          confidence: Number(it.confidence || 0.8),
          poStatus: String(it.poStatus || "barang_baru"),
        })
      );

      setActiveDraftId(json.draftId || null);
      setActiveSupplier(json.supplierName || "Supplier Nota");
      setAiDraftReady(true);

      if (mode === "kemasan") {
        const labels = extractedRows.map((r, idx) => ({
          label: `Foto ${uploadedPhotos.length + idx + 1}: ${r.rawName} (${
            r.qtyPhoto || r.qtyReceipt
          } ${r.unit})`,
          expiryDate: r.expiryDate || undefined,
        }));
        setUploadedPhotos((prev) => [...prev, ...labels]);
        setPhotoItems((prev) => [...prev, ...extractedRows]);
        setRows((prev) => [...prev, ...extractedRows]);

        const expFound = extractedRows.filter((r) => Boolean(r.expiryDate)).length;
        showToast(
          expFound > 0
            ? `Foto kemasan terbaca (${extractedRows.length} item, ${expFound} EXP otomatis terdeteksi)!`
            : `Foto kemasan terbaca (${extractedRows.length} item). EXP belum terlihat, bisa diisi di Tahap 2.`,
          "success"
        );
      } else {
        let matchedCount = 0;
        let autoExpCount = 0;
        const mergedRows = extractedRows.map((notaRow) => {
          const matchedPhoto = photoItems.find((p) => isSameItem(notaRow, p));
          if (!matchedPhoto) return notaRow;
          matchedCount += 1;
          const nextExp = notaRow.expiryDate || matchedPhoto.expiryDate;
          if (nextExp && !notaRow.expiryDate) autoExpCount += 1;
          return {
            ...notaRow,
            qtyPhoto: matchedPhoto.qtyPhoto || matchedPhoto.qtyReceipt,
            expiryDate: nextExp,
          };
        });

        setReceiptUploaded(true);
        setRows(mergedRows);
        setStep(2);

        showToast(
          matchedCount > 0
            ? `Nota terbaca (${mergedRows.length} item)! ${matchedCount} item cocok dengan foto kemasan (${autoExpCount} EXP terisi otomatis).`
            : `Gemini Vision berhasil membaca ${mergedRows.length} item! Silakan periksa & isi EXP sebelum konfirmasi.`,
          "success"
        );
      }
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
      setPhotoItems([]);
      await refresh();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Gagal konfirmasi", "error");
    } finally {
      setConfirming(false);
    }
  };

  const mismatches = rows.filter(
    (r) =>
      r.qtyPhoto !== r.qtyReceipt ||
      r.poStatus === "harga_naik" ||
      r.poStatus === "selisih_jumlah"
  );

  const statusBadge = (status: string) => {
    if (status === "cocok")
      return "bg-success-container text-on-success-container border-success";
    if (status === "selisih_jumlah" || status === "harga_naik")
      return "bg-warning-container text-on-warning-container border-warning";
    return "bg-light-secondary-container text-light-on-secondary-container border-light-primary";
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-headline text-[28px] sm:text-[30px] font-extrabold tracking-tight text-light-primary leading-tight">
          Barang Masuk
        </h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setStep(1)}
            className={`px-3 py-1.5 border-2 border-light-primary rounded-md font-label text-[12px] font-bold pixel-shadow-sm ${
              step === 1
                ? "bg-light-primary text-light-secondary-container"
                : "bg-white text-light-primary"
            }`}
          >
            1. Foto Barang ({uploadedPhotos.length})
          </button>
          <button
            type="button"
            onClick={() => setStep(2)}
            className={`px-3 py-1.5 border-2 border-light-primary rounded-md font-label text-[12px] font-bold pixel-shadow-sm ${
              step === 2
                ? "bg-light-primary text-light-secondary-container"
                : "bg-white text-light-primary"
            }`}
          >
            2. Foto Nota &amp; Cocokkan
          </button>
        </div>
      </div>

      {isCurrentDraftConfirmed && (
        <div className="p-3.5 bg-success-container text-on-success-container border-2 border-success rounded-md flex items-center gap-2 font-label text-label-sm font-bold">
          <span className="material-symbols-outlined">verified</span>
          <span>
            Draf {currentDraftId} sudah dikonfirmasi ke stok resmi (Gerbang 2 selesai).
          </span>
        </div>
      )}

      {/* Intake Agent Recommendation Banner */}
      <AgentCard
        agentName="Intake Agent"
        mascotSrc="/images/mascots/intake.png"
        mascotAlt="Warvis Intake Agent"
        badgeText={
          extracting
            ? "MEMBACA FOTO..."
            : step === 1
            ? "TAHAP FOTO BARANG"
            : "GERBANG HITL 2"
        }
        recommendation={
          extracting
            ? "Gemini Vision sedang mengekstrak daftar barang, harga, dan tanggal kedaluwarsa..."
            : step === 1
            ? `${uploadedPhotos.length} foto barang sudah terbaca — lanjut foto nota untuk pencocokan otomatis`
            : mismatches.length > 0
            ? `Tahan konfirmasi dulu: ditemukan ${mismatches.length} item selisih antara foto & nota`
            : "Seluruh item foto cocok dengan nota belanja dan siap disimpan"
        }
        reason={
          step === 1
            ? "Intake Agent menyimpan semua hasil bacaan sebagai draf sementara (bukan stok resmi) agar Anda dapat memotret seluruh kiriman produsen sampai habis lalu mencocokkannya 1-per-1 dengan nota."
            : mismatches.length > 0
            ? "Terdapat perbedaan jumlah fisik atau kenaikan harga beli dibanding catatan PO/nota sebelumnya. Koreksi jumlah & pastikan tanggal kedaluwarsa wajib terisi agar perhitungan ulang HPP akurat."
            : "Tidak ditemukan selisih jumlah atau harga mencurigakan. Setelah dikonfirmasi, stok resmi bertambah, batch EXP tercatat, dan HPP dihitung ulang dengan metode rata-rata tertimbang."
        }
      />

      {step === 1 ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <section className="lg:col-span-5 bg-white border-2 border-light-primary rounded-md pixel-shadow p-4 flex flex-col gap-3">
            <h2 className="font-headline text-title-md font-bold text-light-primary">
              Tahap 1 — Foto Barang dari Produsen
            </h2>
            <p className="font-body text-[12px] text-light-on-surface-variant">
              Ambil foto kemasan/barang satu per satu sampai habis (sertakan bagian EXP agar terbaca otomatis). Setelah selesai, lanjut ke Foto Nota.
            </p>
            <div className="relative border-2 border-light-primary rounded-md overflow-hidden bg-light-primary aspect-[4/3]">
              <img
                src="/images/sample-receipt.png"
                alt="Contoh foto barang masuk"
                className="w-full h-full object-cover opacity-95"
              />
              <div className="absolute top-2 left-2 px-2 py-0.5 bg-light-secondary-container text-light-on-secondary-container border border-light-primary font-mono text-[10px] font-bold rounded-sm">
                MODE FOTO SATU PER SATU
              </div>
            </div>
            <div className="flex gap-2">
              <label
                className={`flex-1 text-center cursor-pointer py-2 bg-white border-2 border-light-primary rounded-md font-label text-[12px] font-bold pixel-shadow-sm ${
                  extracting ? "opacity-50 pointer-events-none" : ""
                }`}
              >
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  disabled={extracting}
                  className="hidden"
                  onChange={handleAddPhotoFile}
                />
                {extracting ? "Membaca..." : "+ Foto Barang Berikutnya"}
              </label>
              <button
                type="button"
                disabled={extracting}
                onClick={() => setStep(2)}
                className="flex-1 py-2 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-label text-[12px] font-bold pixel-shadow-sm disabled:opacity-50"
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
              {uploadedPhotos.map((item, i) => (
                <div
                  key={i}
                  className="p-3 bg-white dark:bg-[#0B1120] text-[#09111F] dark:text-[#F8FAFC] border-2 border-light-primary dark:border-[#334155] rounded-md flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="w-7 h-7 bg-light-secondary-container text-light-on-secondary-container border border-light-primary rounded-sm font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                      {i + 1}
                    </span>
                    <div className="flex flex-col">
                      <span className="font-label text-[12px] font-bold text-light-primary">
                        {item.label}
                      </span>
                      {item.expiryDate && (
                        <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                          EXP terdeteksi: {item.expiryDate}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 bg-success-container text-on-success-container border border-success rounded-sm font-mono text-[10px] font-bold shrink-0">
                    TERBACA
                  </span>
                </div>
              ))}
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
                  Periksa baris bertanda <strong>SELISIH JUMLAH</strong> atau{" "}
                  <strong>HARGA NAIK</strong> di bawah sebelum menekan Simpan ke Stok Resmi.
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
                  extracting ? "opacity-50 pointer-events-none" : ""
                }`}
              >
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  disabled={extracting}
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
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {rows.map((r) => {
                    const hasDiff = r.qtyPhoto !== r.qtyReceipt;
                    return (
                      <tr
                        key={r.id}
                        className={hasDiff ? "bg-warning-container/30" : ""}
                      >
                        <td className="px-4 py-2.5">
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
                              min={1}
                              value={r.qtyReceipt}
                              onChange={(e) =>
                                updateRow(r.id, {
                                  qtyReceipt: Number(e.target.value) || 1,
                                })
                              }
                              className="w-14 px-1.5 py-0.5 border-2 border-light-primary rounded-sm text-right"
                            />
                            <span>{r.unit}</span>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-[12px] tabular-nums">
                          {formatRupiah(r.buyPrice)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-[12px] tabular-nums">
                          {formatRupiah(r.sellPrice)}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="date"
                              value={r.expiryDate}
                              onChange={(e) =>
                                updateRow(r.id, { expiryDate: e.target.value })
                              }
                              className="px-2 py-0.5 border-2 border-light-primary rounded-sm font-mono text-[11px]"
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
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="p-4 bg-light-surface-container-low border-t-2 border-light-primary flex flex-wrap items-center justify-between gap-3">
              <p className="font-body text-[12px] text-light-on-surface-variant">
                HPP dihitung ulang rata-rata tertimbang saat Anda menekan Konfirmasi.
              </p>
              <button
                type="button"
                disabled={confirming || extracting || isCurrentDraftConfirmed}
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
    </>
  );
}
