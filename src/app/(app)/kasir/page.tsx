"use client";

import React, { useMemo, useState } from "react";
import { useWarvis } from "@/components/WarvisProvider";
import { formatRupiah, daysUntil, formatDateId } from "@/lib/utils";

interface CartItem {
  productId: string;
  name: string;
  unit: string;
  unitPrice: number;
  normalPrice: number;
  promoApplied: boolean;
  batchCode?: string;
  qty: number;
  maxQty: number;
}

interface AiScanConfirmation {
  productId: string;
  name: string;
  unit: string;
  normalPrice: number;
  sellableQty: number;
  promoBatch: {
    batchCode: string;
    expiryDate: string | null;
    daysLeft: number | null;
    promoPrice: number;
    promoLabel: string;
    qty: number;
  } | null;
  normalBatch: {
    batchCode: string;
    expiryDate: string | null;
  } | null;
}

interface CompletedReceipt {
  receiptNo: string;
  createdAt: string;
  total: number;
  discountTotal: number;
  paymentMethod: string;
  paidAmount: number;
  changeAmount: number;
  items: Array<{ productName: string; qty: number; unitPrice: number; subtotal: number; promoApplied?: boolean }>;
}

export default function KasirPage() {
  const { data, refresh, showToast } = useWarvis();
  const [searchQuery, setSearchQuery] = useState("");
  const [category, setCategory] = useState("Semua");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<"tunai" | "qris" | "transfer">("tunai");
  const [paidInput, setPaidInput] = useState("");
  const [checkingOut, setCheckingOut] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [receipt, setReceipt] = useState<CompletedReceipt | null>(null);
  const [aiScan, setAiScan] = useState<AiScanConfirmation | null>(null);

  const enrichedProducts = useMemo(() => {
    return data.products.map((p) => {
      const pBatches = data.batches.filter((b) => b.productId === p.id && b.qty > 0);
      const sellableBatches = pBatches
        .filter((b) => {
          if (b.status === "tarik_rak") return false;
          const left = daysUntil(b.expiryDate);
          return left === null || left > 0;
        })
        .sort((a, b) => (a.expiryDate || "9999").localeCompare(b.expiryDate || "9999"));
      const sellableQty = sellableBatches.reduce((acc, b) => acc + b.qty, 0);
      const promoBatch = sellableBatches.find(
        (b) => (b.status === "promo_aktif" || b.status === "promo") && b.promoPrice
      );
      const activePromoBatch = sellableBatches.find((b) => b.status === "promo_aktif" && b.promoPrice);
      const normalBatch = sellableBatches.find((b) => b.status === "aktif") || sellableBatches[0] || null;
      const effectivePrice = activePromoBatch?.promoPrice ?? p.sellPrice;
      const isLocked = p.totalStock > 0 && sellableQty === 0;
      return {
        ...p,
        sellableQty,
        earliestExp: sellableBatches[0]?.expiryDate ?? pBatches[0]?.expiryDate ?? null,
        effectivePrice,
        hasPromo: !!activePromoBatch,
        promoLabel: activePromoBatch?.promoLabel ?? null,
        promoBatch: promoBatch
          ? {
              batchCode: promoBatch.batchCode,
              expiryDate: promoBatch.expiryDate,
              daysLeft: daysUntil(promoBatch.expiryDate),
              promoPrice: promoBatch.promoPrice!,
              promoLabel: promoBatch.promoLabel || "Diskon Dekat EXP",
              qty: promoBatch.qty,
            }
          : null,
        normalBatch: normalBatch
          ? { batchCode: normalBatch.batchCode, expiryDate: normalBatch.expiryDate }
          : null,
        isLocked,
      };
    });
  }, [data.products, data.batches]);

  const filteredProducts = enrichedProducts.filter((p) => {
    const matchSearch =
      !searchQuery ||
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.sku.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.barcode && p.barcode.includes(searchQuery));
    if (!matchSearch) return false;
    if (category === "Semua") return true;
    if (category === "Promo") return p.hasPromo;
    return p.category.toLowerCase().includes(category.toLowerCase());
  });

  const addToCartDirect = (productId: string, usePromoPrice = false, batchCode?: string) => {
    const p = enrichedProducts.find((x) => x.id === productId);
    if (!p) return;
    if (p.isLocked || p.sellableQty <= 0) {
      showToast(`${p.name} terkunci karena batch lewat tanggal kedaluwarsa atau stok habis.`, "error");
      return;
    }
    const price = usePromoPrice && p.promoBatch ? p.promoBatch.promoPrice : p.effectivePrice;
    const promoUsed = usePromoPrice ? !!p.promoBatch : p.hasPromo;
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === p.id);
      if (existing) {
        if (existing.qty >= p.sellableQty) {
          showToast(`Stok layak jual maksimal ${p.sellableQty} ${p.unit}.`, "info");
          return prev;
        }
        return prev.map((i) =>
          i.productId === p.id ? { ...i, qty: i.qty + 1, unitPrice: price, promoApplied: promoUsed } : i
        );
      }
      return [
        ...prev,
        {
          productId: p.id,
          name: p.name,
          unit: p.unit,
          unitPrice: price,
          normalPrice: p.sellPrice,
          promoApplied: promoUsed,
          batchCode: batchCode || p.promoBatch?.batchCode || p.normalBatch?.batchCode,
          qty: 1,
          maxQty: p.sellableQty,
        },
      ];
    });
  };

  /** AI Scan at Cashier: identifies product + warns if same item has near-EXP discounted batch! */
  const triggerAiScan = (productId: string) => {
    const p = enrichedProducts.find((x) => x.id === productId);
    if (!p) return;
    setAiScan({
      productId: p.id,
      name: p.name,
      unit: p.unit,
      normalPrice: p.sellPrice,
      sellableQty: p.sellableQty,
      promoBatch: p.promoBatch,
      normalBatch: p.normalBatch,
    });
  };

  const updateQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((i) => {
          if (i.productId !== productId) return i;
          const next = i.qty + delta;
          if (next > i.maxQty) return i;
          return { ...i, qty: next };
        })
        .filter((i) => i.qty > 0)
    );
  };

  const subtotal = cart.reduce((s, i) => s + i.qty * i.unitPrice, 0);
  const totalSavings = cart.reduce(
    (s, i) => s + i.qty * Math.max(0, i.normalPrice - i.unitPrice),
    0
  );
  const paidNum = paymentMethod === "tunai" ? Number(paidInput.replace(/\D/g, "")) || 0 : subtotal;
  const changeAmount = Math.max(0, paidNum - subtotal);

  const openConfirmation = () => {
    if (cart.length === 0) return;
    if (paymentMethod === "tunai" && paidNum < subtotal) {
      showToast("Nominal uang tunai kurang dari total belanja.", "error");
      return;
    }
    setShowConfirmModal(true);
  };

  const handleCheckout = async () => {
    setCheckingOut(true);
    try {
      const res = await fetch("/api/kasir/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentMethod,
          paidAmount: paidNum,
          items: cart.map((i) => ({ productId: i.productId, qty: i.qty })),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memproses transaksi");
      setShowConfirmModal(false);
      setReceipt(json.transaction);
      setCart([]);
      setPaidInput("");
      showToast(`Transaksi ${json.transaction.receiptNo} selesai!`, "success");
      await refresh();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Gagal checkout", "error");
    } finally {
      setCheckingOut(false);
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-headline text-[28px] sm:text-[30px] font-extrabold tracking-tight text-light-primary leading-tight">
          Kasir Toko
        </h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 8 Columns: AI Scan Confirmation Banner + Catalog */}
        <div className="lg:col-span-8 flex flex-col gap-4">
          {/* Redesigned Single-Row Scan Barang Card */}
          <section className="bg-light-primary text-white border-2 border-light-primary rounded-md px-4 py-3.5 pixel-shadow flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 shrink-0 rounded-md bg-light-primary-container border-2 border-light-secondary-container flex items-center justify-center">
                  <span className="material-symbols-outlined text-light-secondary-container text-[22px]">
                    barcode_scanner
                  </span>
                </span>
                <div className="min-w-0">
                  <h2 className="font-headline text-[16px] font-bold text-light-secondary-container leading-tight">
                    Scan Barang
                  </h2>
                  <p className="font-body text-[12px] text-light-on-primary-container truncate">
                    Deteksi otomatis barang &amp; info batch diskon dekat EXP.
                  </p>
                </div>
              </div>
              <label className="shrink-0 inline-flex items-center justify-center gap-1.5 cursor-pointer px-4 py-2 bg-light-secondary-container text-light-on-secondary-container border-2 border-white rounded-md font-label text-[12px] font-bold pixel-shadow-sm hover:bg-dark-secondary whitespace-nowrap">
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={() => triggerAiScan("prd-susu")}
                />
                <span className="material-symbols-outlined text-[16px]">photo_camera</span>
                <span>Foto / Scan Barang</span>
              </label>
            </div>

            {/* AI Scan Detection Result + Near-EXP Swap Advisory */}
            {aiScan && (
              <div className="bg-white text-light-on-surface border-2 border-light-secondary-container rounded-md p-3.5 flex flex-col gap-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="px-1.5 py-0.5 bg-light-primary text-light-secondary-container font-mono text-[10px] font-bold rounded-sm">
                      HASIL DETEKSI AI — MOHON KONFIRMASI
                    </span>
                    <h3 className="font-headline text-title-md font-bold text-light-primary mt-1">
                      {aiScan.name} — {formatRupiah(aiScan.normalPrice)}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAiScan(null)}
                    className="text-light-on-surface-variant font-mono text-[11px] underline"
                  >
                    Tutup
                  </button>
                </div>

                {aiScan.promoBatch ? (
                  <div className="p-3 bg-warning-container text-on-warning-container border-2 border-warning rounded-md flex flex-col gap-2">
                    <p className="font-body text-[12px] leading-snug">
                      <strong>💡 Info Warvis AI untuk Kasir:</strong> Barang yang diambil adalah batch normal (EXP{" "}
                      {formatDateId(aiScan.normalBatch?.expiryDate)}). Namun tersedia{" "}
                      <strong>batch {aiScan.promoBatch.batchCode}</strong> ({aiScan.promoBatch.qty} {aiScan.unit}, sisa{" "}
                      <strong>{aiScan.promoBatch.daysLeft} hari EXP</strong>) dengan promo{" "}
                      <strong>{aiScan.promoBatch.promoLabel}</strong> seharga{" "}
                      <strong>{formatRupiah(aiScan.promoBatch.promoPrice)}</strong>! Arahkan pembeli bila ingin mengganti ke batch diskon agar lebih hemat.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          addToCartDirect(aiScan.productId, true, aiScan.promoBatch?.batchCode);
                          showToast("Ditambahkan menggunakan batch diskon dekat EXP!", "success");
                          setAiScan(null);
                        }}
                        className="px-3 py-1.5 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-label text-[11px] font-bold pixel-shadow-sm"
                      >
                        Arahkan &amp; Pakai Batch Diskon ({formatRupiah(aiScan.promoBatch.promoPrice)})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          addToCartDirect(aiScan.productId, false);
                          setAiScan(null);
                        }}
                        className="px-3 py-1.5 bg-white text-light-primary border-2 border-light-primary rounded-md font-label text-[11px] font-bold"
                      >
                        Tetap Batch Normal ({formatRupiah(aiScan.normalPrice)})
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-body text-[12px] text-light-on-surface-variant">
                      Tidak ada batch diskon mendekati EXP untuk barang ini. Apakah sudah sesuai?
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        addToCartDirect(aiScan.productId, false);
                        setAiScan(null);
                      }}
                      className="px-3 py-1.5 bg-light-secondary-container border-2 border-light-primary rounded-md font-label text-[11px] font-bold"
                    >
                      Konfirmasi &amp; Tambah
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Local Search + Category Filter */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              {["Semua", "Sembako", "Minuman", "Roti", "Promo"].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-3 py-1.5 border-2 border-light-primary rounded-md font-label text-[12px] font-bold pixel-shadow-sm ${
                    category === cat
                      ? "bg-light-primary text-light-secondary-container"
                      : "bg-white text-light-primary hover:bg-light-surface-container-low"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <span className="material-symbols-outlined absolute left-2.5 top-2 text-light-on-surface-variant text-[18px]">
                search
              </span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari barang, SKU, atau barcode..."
                className="w-full pl-9 pr-3 py-1.5 bg-white border-2 border-light-primary rounded-md font-body text-body-sm pixel-shadow-sm focus:outline-none focus:ring-2 focus:ring-light-secondary-container"
              />
            </div>
          </div>

          {/* Product Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {filteredProducts.map((p) => (
              <article
                key={p.id}
                className={`bg-white border-2 border-light-primary rounded-md p-3.5 pixel-shadow flex flex-col justify-between gap-2.5 ${
                  p.isLocked ? "opacity-75 bg-light-surface-container-low" : ""
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold text-light-on-surface-variant">
                      {p.sku}
                    </span>
                    {p.isLocked ? (
                      <span className="px-1.5 py-0.5 bg-light-primary text-light-secondary-container font-mono text-[10px] font-bold rounded-sm">
                        TERKUNCI EXP
                      </span>
                    ) : p.promoBatch ? (
                      <span className="px-1.5 py-0.5 bg-light-secondary-container text-light-on-secondary-container border border-light-primary font-mono text-[10px] font-bold rounded-sm">
                        {p.hasPromo ? p.promoLabel : "ADA DISKON EXP"}
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 bg-success-container text-on-success-container font-mono text-[10px] font-bold rounded-sm tabular-nums">
                        {p.sellableQty} {p.unit}
                      </span>
                    )}
                  </div>
                  <h2 className="font-headline text-[15px] font-bold text-light-primary mt-1.5">
                    {p.name}
                  </h2>
                  <p className="font-body text-[11px] text-light-on-surface-variant">
                    EXP terdekat: {formatDateId(p.earliestExp)}
                  </p>
                </div>

                <div className="flex items-end justify-between gap-2 pt-2 border-t border-light-outline-variant">
                  <div>
                    {p.hasPromo && (
                      <p className="font-mono text-[10px] line-through text-light-on-surface-variant tabular-nums">
                        {formatRupiah(p.sellPrice)}
                      </p>
                    )}
                    <p className="font-headline text-[16px] font-bold text-light-primary tabular-nums">
                      {formatRupiah(p.effectivePrice)}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={p.isLocked || p.sellableQty <= 0}
                    onClick={() =>
                      p.promoBatch ? triggerAiScan(p.id) : addToCartDirect(p.id, false)
                    }
                    className={`px-3 py-1 border-2 border-light-primary rounded-md font-label text-[11px] font-bold pixel-shadow-sm ${
                      p.isLocked || p.sellableQty <= 0
                        ? "bg-light-surface-container-highest text-light-on-surface-variant cursor-not-allowed"
                        : "bg-light-secondary-container text-light-on-secondary-container"
                    }`}
                  >
                    {p.isLocked ? "Terkunci" : p.promoBatch ? "Cek & Tambah" : "+ Tambah"}
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>

        {/* Right 4 Columns: Warvis hugging the top of Keranjang Belanja */}
        <div className="lg:col-span-4 flex flex-col items-center lg:sticky lg:top-16">
          <img
            src="/images/mascots/peek-cashier.png"
            alt="Warvis Kasir"
            className="w-28 h-auto -mb-[2px] relative z-10 object-contain select-none pointer-events-none"
            style={{ imageRendering: "pixelated" }}
          />
          <aside className="relative z-20 w-full bg-white border-2 border-light-primary rounded-md pixel-shadow overflow-hidden">
          <div className="px-4 py-3 bg-light-primary text-white border-b-2 border-light-primary flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-light-secondary-container text-[20px]">
                shopping_cart
              </span>
              <h2 className="font-headline text-title-md font-bold text-light-secondary-container">
                Keranjang Belanja
              </h2>
            </div>
            <span className="px-2 py-0.5 bg-light-secondary-container text-light-on-secondary-container font-mono text-[11px] font-bold rounded-sm tabular-nums">
              {cart.reduce((s, i) => s + i.qty, 0)}
            </span>
          </div>

          <div className="p-3.5 flex flex-col gap-3">
            {cart.length === 0 ? (
              <div className="py-8 text-center bg-light-surface-container-low border-2 border-dashed border-light-outline-variant rounded-md">
                <span className="material-symbols-outlined text-[28px] text-light-on-surface-variant">
                  point_of_sale
                </span>
                <p className="font-label text-label-sm font-bold text-light-primary mt-1">
                  Keranjang masih kosong
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2 max-h-[260px] overflow-y-auto pr-1">
                {cart.map((item) => (
                  <div
                    key={item.productId}
                    className="p-2.5 bg-light-surface-container-low border-2 border-light-primary rounded-md flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-label text-[12px] font-bold text-light-primary truncate">
                        {item.name}
                      </p>
                      <p className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                        {formatRupiah(item.unitPrice)} / {item.unit}{" "}
                        {item.promoApplied && (
                          <span className="text-success font-bold">• DISKON</span>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateQty(item.productId, -1)}
                        className="w-6 h-6 bg-white border-2 border-light-primary rounded-sm font-bold text-[12px]"
                      >
                        -
                      </button>
                      <span className="w-6 text-center font-mono text-[12px] font-bold tabular-nums">
                        {item.qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateQty(item.productId, 1)}
                        className="w-6 h-6 bg-light-secondary-container border-2 border-light-primary rounded-sm font-bold text-[12px]"
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="border-t-2 border-light-primary pt-3 flex flex-col gap-2.5">
              {totalSavings > 0 && (
                <div className="flex items-center justify-between text-[12px] text-success font-mono font-bold">
                  <span>Hemat Diskon EXP</span>
                  <span>-{formatRupiah(totalSavings)}</span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="font-label text-label-md font-bold text-light-on-surface-variant">
                  Total Bayar
                </span>
                <span className="font-headline text-[20px] font-bold text-light-primary tabular-nums">
                  {formatRupiah(subtotal)}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(["tunai", "qris", "transfer"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPaymentMethod(m)}
                    className={`py-1.5 border-2 border-light-primary rounded-md font-label text-[11px] font-bold uppercase ${
                      paymentMethod === m
                        ? "bg-light-primary text-light-secondary-container"
                        : "bg-white text-light-primary"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              {paymentMethod === "tunai" && (
                <div>
                  <label className="font-label text-[11px] font-bold text-light-primary block mb-1">
                    Uang Diterima (Rp)
                  </label>
                  <input
                    type="text"
                    value={paidInput}
                    onChange={(e) => setPaidInput(e.target.value)}
                    placeholder={String(subtotal || 50000)}
                    className="w-full px-3 py-1.5 bg-light-surface-container-low border-2 border-light-primary rounded-md font-mono text-[13px] tabular-nums"
                  />
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {[subtotal, Math.ceil(subtotal / 10000) * 10000, 100000].map(
                      (amt, i) =>
                        amt > 0 && (
                          <button
                            key={`${amt}-${i}`}
                            type="button"
                            onClick={() => setPaidInput(String(amt))}
                            className="px-2 py-0.5 bg-light-surface-container border border-light-primary rounded-sm font-mono text-[10px] font-bold"
                          >
                            {amt === subtotal ? "Uang Pas" : formatRupiah(amt)}
                          </button>
                        )
                    )}
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={cart.length === 0 || checkingOut}
                onClick={openConfirmation}
                className="w-full py-2.5 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-headline text-[15px] font-bold pixel-shadow-sm disabled:opacity-50"
              >
                Lanjut Konfirmasi Pembayaran
              </button>
            </div>
          </div>
        </aside>
        </div>
      </div>

      {/* Confirmation Modal BEFORE Committing Transaction */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white border-2 border-light-primary rounded-md p-5 max-w-md w-full pixel-shadow-lg flex flex-col gap-4">
            <div className="flex items-center gap-2 border-b-2 border-light-primary pb-2.5">
              <span className="material-symbols-outlined text-warning">verified_user</span>
              <h2 className="font-headline text-title-lg font-bold text-light-primary">
                Konfirmasi Transaksi
              </h2>
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Periksa kembali daftar belanja dan nominal pembayaran sebelum transaksi disimpan permanen ke buku kas &amp; stok FEFO:
            </p>
            <div className="bg-light-surface-container-low border border-light-primary rounded-md p-3 max-h-48 overflow-y-auto flex flex-col gap-1.5">
              {cart.map((it) => (
                <div key={it.productId} className="flex justify-between font-mono text-[12px] tabular-nums">
                  <span>
                    {it.name} × {it.qty}
                  </span>
                  <span className="font-bold">{formatRupiah(it.qty * it.unitPrice)}</span>
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-1 font-mono text-[12px] tabular-nums border-t-2 border-dashed border-light-primary pt-2">
              <div className="flex justify-between text-light-primary font-bold text-[14px]">
                <span>TOTAL ({paymentMethod.toUpperCase()})</span>
                <span>{formatRupiah(subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span>Uang Diterima</span>
                <span>{formatRupiah(paidNum)}</span>
              </div>
              <div className="flex justify-between text-success font-bold">
                <span>Kembalian</span>
                <span>{formatRupiah(changeAmount)}</span>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="flex-1 py-2 bg-white border-2 border-light-primary rounded-md font-label text-label-md font-bold"
              >
                Periksa Lagi
              </button>
              <button
                type="button"
                disabled={checkingOut}
                onClick={handleCheckout}
                className="flex-1 py-2 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-label text-label-md font-bold pixel-shadow-sm"
              >
                {checkingOut ? "Menyimpan..." : "Ya, Selesaikan!"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upgraded Thermal Receipt Modal */}
      {receipt && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="bg-white border-2 border-light-primary rounded-md max-w-sm w-full pixel-shadow-lg overflow-hidden">
            {/* Zigzag-feel navy header */}
            <div className="bg-light-primary text-white p-4 text-center border-b-4 border-light-secondary-container">
              <div className="flex items-center justify-center gap-2">
                <img
                  src="/images/mascots/cashier.png"
                  alt="Warvis"
                  className="w-10 h-10 object-contain"
                />
                <div className="text-left leading-tight">
                  <p className="font-headline text-[17px] font-bold text-light-secondary-container">
                    {data.settings?.storeName || "Toko Berkah Jaya"}
                  </p>
                  <p className="font-mono text-[10px] text-light-on-primary-container">
                    {data.settings?.homeRegion || "Kab. Sleman"} • {data.settings?.province || "DI Yogyakarta"}
                  </p>
                </div>
              </div>
            </div>

            <div className="p-5 font-mono text-[12px] flex flex-col gap-3">
              <div className="border-b-2 border-dashed border-light-outline pb-2.5 flex justify-between text-[11px]">
                <div>
                  <p className="font-bold text-light-primary">{receipt.receiptNo}</p>
                  <p className="text-light-on-surface-variant">{formatDateId(receipt.createdAt)}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold uppercase">{receipt.paymentMethod}</p>
                  <p className="text-light-on-surface-variant">Kasir: {data.settings?.ownerName || "Pak Budi"}</p>
                </div>
              </div>

              <div className="border-b-2 border-dashed border-light-outline pb-2.5 flex flex-col gap-2">
                {receipt.items.map((it, idx) => (
                  <div key={idx} className="flex justify-between gap-2 tabular-nums">
                    <div>
                      <p className="font-bold text-light-primary leading-tight">{it.productName}</p>
                      <p className="text-[11px] text-light-on-surface-variant">
                        {it.qty} × {formatRupiah(it.unitPrice)}{" "}
                        {it.promoApplied ? "[PROMO EXP]" : ""}
                      </p>
                    </div>
                    <span className="font-bold shrink-0">{formatRupiah(it.subtotal)}</span>
                  </div>
                ))}
              </div>

              <div className="flex flex-col gap-1 tabular-nums">
                {receipt.discountTotal > 0 && (
                  <div className="flex justify-between text-success">
                    <span>Diskon Promo</span>
                    <span>-{formatRupiah(receipt.discountTotal)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[15px] font-bold text-light-primary border-t border-light-primary pt-1">
                  <span>TOTAL</span>
                  <span>{formatRupiah(receipt.total)}</span>
                </div>
                <div className="flex justify-between text-light-on-surface-variant">
                  <span>Dibayar ({receipt.paymentMethod.toUpperCase()})</span>
                  <span>{formatRupiah(receipt.paidAmount)}</span>
                </div>
                <div className="flex justify-between font-bold text-success">
                  <span>Kembalian</span>
                  <span>{formatRupiah(receipt.changeAmount)}</span>
                </div>
              </div>

              {/* Faux Barcode Block */}
              <div className="pt-2 border-t-2 border-dashed border-light-outline text-center">
                <div className="mx-auto w-44 h-8 bg-[repeating-linear-gradient(90deg,#00142F_0px,#00142F_2px,transparent_2px,transparent_4px,#00142F_4px,#00142F_7px,transparent_7px,transparent_9px)]" />
                <p className="text-[10px] text-light-on-surface-variant mt-1.5">
                  Terima kasih telah berbelanja! Struk digital oleh <strong>WARVIS POS</strong>.
                </p>
              </div>

              <div className="flex gap-2 pt-2 print:hidden">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex-1 py-2 bg-light-primary text-light-secondary-container border-2 border-light-primary rounded-md font-label text-label-sm font-bold"
                >
                  Cetak / Simpan PDF
                </button>
                <button
                  type="button"
                  onClick={() => setReceipt(null)}
                  className="flex-1 py-2 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-label text-label-sm font-bold"
                >
                  Selesai
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
