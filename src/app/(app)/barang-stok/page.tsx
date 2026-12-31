"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Modal, PageHeader } from "@/components/ui";
import { PixelDateInput } from "@/components/ui/PixelDateInput";
import { PixelSelect } from "@/components/ui/PixelSelect";
import {
  useWarvis,
  type WarvisBatch,
  type WarvisProduct,
} from "@/components/WarvisProvider";
import { formatRupiah, formatDateId, daysUntil, parseStrictRupiahInteger, fetchWithTimeout } from "@/lib/utils";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

const PRODUCT_CATEGORIES = [
  "Sembako Pokok",
  "Minuman",
  "Makanan & Roti",
  "Produk Dingin & Susu",
  "Kebutuhan Rumah",
  "Snack & Kopi",
  "Lainnya",
];

const NEO_CARD =
  "bg-white dark:bg-[var(--bg-surface)] text-light-primary border-2 border-[#00142F] dark:border-[#334155] rounded-lg shadow-[4px_4px_0px_#000000]";

const NEO_BTN =
  "border-2 border-[#00142F] dark:border-[#334155] rounded-md shadow-[2px_2px_0px_#000000] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all";

interface ProductDetailsPanelProps {
  id: string;
  product: WarvisProduct;
  batches: WarvisBatch[];
  onEditPrice: () => void;
}

function ProductDetailsPanel({
  id,
  product,
  batches,
  onEditPrice,
}: ProductDetailsPanelProps) {
  const profit = product.sellPrice - product.hpp;
  const marginPct =
    product.sellPrice > 0
      ? ((profit / product.sellPrice) * 100).toFixed(1).replace(".", ",")
      : "0,0";

  const sortedBatches = [...batches].sort((a, b) => {
    const da = daysUntil(a.expiryDate) ?? Number.MAX_SAFE_INTEGER;
    const db = daysUntil(b.expiryDate) ?? Number.MAX_SAFE_INTEGER;
    return da - db;
  });

  const expiredQty = batches.reduce((sum, b) => {
    if (b.qty <= 0) return sum;
    const left = daysUntil(b.expiryDate);
    const isExp = (left !== null && left <= 0) || b.status === "tarik_rak" || b.status === "kadaluarsa";
    return isExp ? sum + b.qty : sum;
  }, 0);
  const sellableQty = Math.max(0, product.totalStock - expiredQty);

  return (
    <section
      id={id}
      className="w-full overflow-hidden bg-white dark:bg-[var(--bg-surface)] text-light-primary border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[4px_4px_0_#00142F] dark:shadow-[4px_4px_0_#030712]"
    >
      {/* Header Navy Pixel */}
      <div className="px-4 py-4 sm:px-5 bg-[#00142F] dark:bg-[#060C18] pixel-grid-navy text-white border-b-2 border-[#00142F] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <span className="inline-block px-2 py-0.5 bg-[#0F294A] text-[#FDCC22] border border-[#FDCC22]/70 rounded-sm font-mono text-[10px] font-bold uppercase tracking-[0.06em]">
            {product.category}
          </span>
          <h2 className="font-headline text-[19px] sm:text-[21px] font-extrabold tracking-tight text-white mt-1.5 leading-snug truncate">
            {product.name}
          </h2>
          {product.barcode && (
            <p className="font-mono text-[10px] font-bold text-slate-300 mt-0.5 tabular-nums">
              Barcode: {product.barcode}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onEditPrice}
          className="px-4 py-2 bg-[#FDCC22] text-[#00142F] border-2 border-black rounded-sm font-headline text-[12px] font-extrabold shrink-0 shadow-[3px_3px_0_#000000] hover:brightness-95 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer"
        >
          Tinjau
        </button>
      </div>

      {/* 2x2 Pixel Stats Grid */}
      <div className="grid grid-cols-2 border-b-2 border-[#00142F] dark:border-slate-500 bg-white dark:bg-[var(--bg-surface)]">
        <div className="px-4 py-3.5 border-b-2 border-r-2 border-[#00142F] dark:border-slate-500 bg-[#FEF9C3]/45 dark:bg-[#162744]">
          <p className="font-mono text-[10px] font-bold uppercase text-[#00142F]/75 dark:text-slate-300">
            Harga jual
          </p>
          <p className="font-mono text-[20px] font-extrabold text-[#00142F] dark:text-[#FDCC22] tabular-nums mt-0.5">
            {formatRupiah(product.sellPrice)}
          </p>
        </div>
        <div className="px-4 py-3.5 border-b-2 border-[#00142F] dark:border-slate-500">
          <p className="font-mono text-[10px] font-bold uppercase text-light-on-surface-variant">
            Stok layak jual
          </p>
          <p className="font-mono text-[20px] font-extrabold text-[#00142F] dark:text-white tabular-nums mt-0.5">
            {sellableQty}{" "}
            <span className="text-[12px] font-bold text-light-on-surface-variant">
              {product.unit}
            </span>
          </p>
          {expiredQty > 0 && (
            <p className="font-mono text-[10px] font-bold text-[#B91C1C] dark:text-red-400 mt-0.5 tabular-nums">
              Total fisik {product.totalStock} ({expiredQty} lewat EXP)
            </p>
          )}
        </div>
        <div className="px-4 py-3 border-r-2 border-[#00142F] dark:border-slate-500">
          <p className="font-mono text-[10px] font-bold uppercase text-light-on-surface-variant">
            HPP / Modal
          </p>
          <p className="font-mono text-[15px] font-extrabold text-light-primary tabular-nums mt-0.5">
            {formatRupiah(product.hpp)}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="font-mono text-[10px] font-bold uppercase text-light-on-surface-variant">
            Untung/{product.unit}
          </p>
          <p
            className={`font-mono text-[15px] font-extrabold tabular-nums mt-0.5 ${
              profit < 0
                ? "text-[#B91C1C] dark:text-red-400"
                : "text-[#15803D] dark:text-emerald-400"
            }`}
          >
            {formatRupiah(profit)}{" "}
            <span className="text-[11px] font-bold text-light-on-surface-variant">
              ({marginPct}%)
            </span>
          </p>
        </div>
      </div>

      {/* Batch & Kedaluwarsa (Pixel List) */}
      <div className="p-4 sm:p-5 bg-white dark:bg-[var(--bg-surface)]">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="font-headline text-[14px] font-extrabold text-light-primary tracking-tight">
            Batch &amp; kedaluwarsa
          </h3>
          <span className="px-2 py-0.5 bg-[#00142F] text-[#FDCC22] border-2 border-[#00142F] rounded-sm font-mono text-[10px] font-extrabold tabular-nums shadow-[2px_2px_0_#00142F]">
            {sortedBatches.length} BATCH
          </span>
        </div>

        {sortedBatches.length === 0 ? (
          <div className="px-3.5 py-5 border-2 border-dashed border-[#00142F]/40 dark:border-slate-500 rounded-sm text-center font-mono text-[12px] text-light-on-surface-variant">
            Belum ada batch aktif untuk barang ini.
          </div>
        ) : (
          <div className="border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[3px_3px_0_#00142F] dark:shadow-[3px_3px_0_#030712] divide-y-2 divide-[#00142F] dark:divide-slate-500 bg-white dark:bg-[#0B1120] overflow-hidden">
            {sortedBatches.map((batch, idx) => {
              const left = daysUntil(batch.expiryDate);
              const isOverdue = left !== null && left <= 0;
              const isPriority =
                left !== null && (left <= 30 || (idx === 0 && sortedBatches.length > 1));

              return (
                <div
                  key={batch.id}
                  className="px-3.5 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[13px] font-extrabold text-light-primary tabular-nums">
                        EXP {formatDateId(batch.expiryDate)}
                      </span>
                      {isOverdue ? (
                        <span className="px-2 py-0.5 rounded-sm border-2 border-[#00142F] bg-[#DC2626] text-white font-mono text-[10px] font-extrabold shadow-[2px_2px_0_#00142F]">
                          Lewat EXP
                        </span>
                      ) : (
                        isPriority && (
                          <span className="px-2 py-0.5 rounded-sm border-2 border-[#00142F] bg-[#FDCC22] text-[#00142F] font-mono text-[10px] font-extrabold shadow-[2px_2px_0_#00142F]">
                            Jual dulu · {left} hr
                          </span>
                        )
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-light-on-surface-variant truncate">
                      {batch.rackLocation
                        ? batch.rackLocation.toLowerCase().startsWith("rak")
                          ? batch.rackLocation
                          : `Rak ${batch.rackLocation}`
                        : "Rak -"}{" "}
                      · {batch.batchCode}
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono text-[16px] font-extrabold text-light-primary tabular-nums">
                    {batch.qty}{" "}
                    <span className="text-[11px] font-bold text-light-on-surface-variant">
                      {product.unit}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

function EmptyProductDetailsPanel({ id }: { id: string }) {
  return (
    <section id={id} className={`w-full overflow-hidden ${NEO_CARD}`}>
      {/* Header Navy */}
      <div className="px-4 py-4 sm:px-5 sm:py-5 bg-[#00142F] dark:bg-[#060C18] text-white">
        <p className="font-headline text-[12px] font-bold text-white/70">
          Detail Barang
        </p>
        <h2 className="font-headline text-[22px] sm:text-[24px] font-extrabold tracking-tight text-white/85 mt-0.5 leading-snug">
          -
        </h2>
      </div>

      {/* Harga Jual Yellow Band */}
      <div className="px-4 py-4 sm:px-5 bg-[#FDCC22] text-[#00142F] border-y-2 border-[#00142F] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-headline text-[12px] font-semibold">Harga jual</p>
          <p className="font-headline text-[28px] sm:text-[32px] font-extrabold tabular-nums leading-tight tracking-tight">
            -
          </p>
        </div>
        <button
          type="button"
          disabled
          className="px-4 py-2 bg-white/70 text-[#00142F]/50 border-2 border-[#00142F]/40 rounded-md font-headline text-[13px] font-bold shrink-0 cursor-not-allowed"
        >
          Edit harga
        </button>
      </div>

      {/* 3-Column Stats Strip */}
      <div className="grid grid-cols-3 border-b-2 border-[#00142F] dark:border-[#334155] divide-x-2 divide-[#00142F] dark:divide-[#334155] bg-white dark:bg-[var(--bg-surface)]">
        <div className="px-3.5 py-3.5 sm:px-4">
          <p className="font-body text-[12px] text-light-on-surface-variant">
            Stok
          </p>
          <p className="font-headline text-[16px] font-extrabold text-light-on-surface-variant tabular-nums mt-0.5">
            -
          </p>
        </div>
        <div className="px-3.5 py-3.5 sm:px-4">
          <p className="font-body text-[12px] text-light-on-surface-variant">
            HPP
          </p>
          <p className="font-headline text-[16px] font-extrabold text-light-on-surface-variant tabular-nums mt-0.5">
            -
          </p>
        </div>
        <div className="px-3.5 py-3.5 sm:px-4">
          <p className="font-body text-[12px] text-light-on-surface-variant">
            Untung
          </p>
          <p className="font-headline text-[16px] font-extrabold text-light-on-surface-variant tabular-nums mt-0.5">
            -
          </p>
        </div>
      </div>

      {/* Batch & Kedaluwarsa Empty State */}
      <div className="p-4 sm:p-5 bg-white dark:bg-[var(--bg-surface)]">
        <h3 className="font-headline text-[15px] font-extrabold text-light-primary mb-3 tracking-tight">
          Batch &amp; kedaluwarsa
        </h3>
        <div className="px-3.5 py-6 border-2 border-dashed border-[#00142F]/25 dark:border-[#334155] rounded-md text-center font-body text-[13px] text-light-on-surface-variant">
          Belum ada barang dipilih.
        </div>
      </div>
    </section>
  );
}

export default function BarangStokPage() {
  const {
    user,
    data,
    loading,
    error,
    refresh,
    showToast,
    updateProductLocal,
    addProductLocal,
    removeProductLocal,
  } = useWarvis();
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("Semua");
  const [selectedId, setSelectedId] = useState<string | null>("prd-susu");
  const [mobileDetailsOpen, setMobileDetailsOpen] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<WarvisProduct | null>(null);
  const [editPriceProd, setEditPriceProd] = useState<{
    id: string;
    name: string;
    category: string;
    barcode: string;
    unit: string;
    totalStock: number;
    hpp: string;
    sellPrice: string;
    originalSellPrice: string;
    minStock: string;
  } | null>(null);
  const [editErrors, setEditErrors] = useState<{
    sellPrice?: string;
    minStock?: string;
    general?: string;
  }>({});
  const [form, setForm] = useState({
    name: "",
    brand: "",
    category: "Sembako Pokok",
    barcode: "",
    unit: "pcs",
    hpp: "",
    sellPrice: "",
    initialStock: "0",
    expiryDate: "",
  });
  const [addErrors, setAddErrors] = useState<{
    name?: string;
    unit?: string;
    hpp?: string;
    sellPrice?: string;
    initialStock?: string;
    general?: string;
  }>({});

  useEffect(() => {
    const desktopQuery = window.matchMedia("(min-width: 1024px)");
    const closeMobileDetailsOnDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) setMobileDetailsOpen(false);
    };

    desktopQuery.addEventListener("change", closeMobileDetailsOnDesktop);
    return () =>
      desktopQuery.removeEventListener("change", closeMobileDetailsOnDesktop);
  }, []);

  useEffect(() => {
    if (!showAdd && !editPriceProd) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) {
        if (editPriceProd) setEditPriceProd(null);
        else if (showAdd) setShowAdd(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showAdd, editPriceProd, saving]);

  const activeProducts = data.products.filter((p) => p.active !== false);

  const categories = [
    "Semua",
    ...Array.from(new Set(activeProducts.map((p) => p.category))),
  ];

  const filtered = activeProducts.filter((p) => {
    const matchCat =
      categoryFilter === "Semua" || p.category === categoryFilter;
    const matchSearch =
      !searchQuery ||
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.sku.toLowerCase().includes(searchQuery.toLowerCase()) ||
      Boolean(p.barcode && p.barcode.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchCat && matchSearch;
  });

  const selectedProduct =
    filtered.find((p) => p.id === selectedId) || filtered[0] || null;
  const selectedBatches = selectedProduct
    ? data.batches
        .filter((b) => b.productId === selectedProduct.id)
        .sort((a, b) =>
          (a.expiryDate || "9999").localeCompare(b.expiryDate || "9999")
        )
    : [];

  const openEditPrice = (product: WarvisProduct) => {
    setEditErrors({});
    setEditPriceProd({
      id: product.id,
      name: product.name,
      category: product.category || "Sembako Pokok",
      barcode: product.barcode || "",
      unit: product.unit,
      totalStock: product.totalStock,
      hpp: String(product.hpp),
      sellPrice: String(product.sellPrice),
      originalSellPrice: String(product.sellPrice),
      minStock: String(product.minStock),
    });
    setMobileDetailsOpen(false);
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const errs: typeof addErrors = {};
    const trimmedName = form.name.trim();
    const trimmedUnit = form.unit.trim();
    const hppParsed = parseStrictRupiahInteger(form.hpp);
    const sellParsed = parseStrictRupiahInteger(form.sellPrice);
    const stockNum = form.initialStock.trim() === "" ? 0 : Number(form.initialStock);

    if (trimmedName.length < 2) {
      errs.name = "Nama barang minimal 2 karakter.";
    }
    if (!trimmedUnit) {
      errs.unit = "Satuan wajib diisi.";
    }
    let hppNum = 0;
    if (!hppParsed.ok) {
      errs.hpp =
        hppParsed.reason === "decimal"
          ? "HPP harus bilangan bulat rupiah (tanpa desimal)."
          : "HPP wajib diisi angka yang valid.";
    } else if (hppParsed.value < 100) {
      errs.hpp = "HPP minimal Rp100.";
    } else if (hppParsed.value > 50_000_000) {
      errs.hpp = "HPP maksimal Rp50.000.000.";
    } else {
      hppNum = hppParsed.value;
    }

    let sellNum = 0;
    if (!sellParsed.ok) {
      errs.sellPrice =
        sellParsed.reason === "decimal"
          ? "Harga jual harus bilangan bulat rupiah (tanpa desimal)."
          : "Harga jual wajib diisi angka yang valid.";
    } else if (sellParsed.value < 100) {
      errs.sellPrice = "Harga jual minimal Rp100.";
    } else if (sellParsed.value > 50_000_000) {
      errs.sellPrice = "Harga jual maksimal Rp50.000.000.";
    } else {
      sellNum = sellParsed.value;
    }

    if (!Number.isInteger(stockNum) || stockNum < 0) {
      errs.initialStock = "Stok awal minimal 0 (bilangan bulat).";
    } else if (stockNum > 100_000) {
      errs.initialStock = "Stok awal maksimal 100.000.";
    }

    setAddErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSaving(true);
    try {
      const res = await fetchWithTimeout(
        "/api/products",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: trimmedName,
            brand: form.brand.trim() || "Umum",
            category: form.category,
            barcode: form.barcode.trim() || undefined,
            unit: trimmedUnit,
            hpp: hppNum,
            sellPrice: sellNum,
            initialStock: stockNum,
            expiryDate: form.expiryDate || undefined,
          }),
        },
        20_000
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json.error || "Gagal menambah barang.";
        if (res.status === 409 || json.field === "name") {
          setAddErrors({ name: msg });
        } else if (
          json.field === "unit" ||
          json.field === "hpp" ||
          json.field === "sellPrice" ||
          json.field === "initialStock"
        ) {
          setAddErrors({ [json.field]: msg });
        } else {
          setAddErrors({ general: msg });
        }
        showToast(msg, "error");
        return;
      }
      if (json.product) {
        addProductLocal(json.product as WarvisProduct, (json.batch ?? null) as WarvisBatch | null);
        setSelectedId((json.product as WarvisProduct).id);
      }
      showToast(json.message || "Barang berhasil ditambahkan.", "success");
      setShowAdd(false);
      setAddErrors({});
      setForm({
        name: "",
        brand: "",
        category: "Sembako Pokok",
        barcode: "",
        unit: "pcs",
        hpp: "",
        sellPrice: "",
        initialStock: "0",
        expiryDate: "",
      });
      void refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menyimpan.";
      setAddErrors({ general: msg });
      showToast(msg, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleSavePrice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPriceProd || saving) return;

    const errs: typeof editErrors = {};
    const sellParsed = parseStrictRupiahInteger(editPriceProd.sellPrice);
    const minStockNum = editPriceProd.minStock.trim() === "" ? 0 : Number(editPriceProd.minStock);

    let sellNum = 0;
    if (!sellParsed.ok) {
      errs.sellPrice =
        sellParsed.reason === "decimal"
          ? "Harga jual harus bilangan bulat rupiah (tanpa desimal)."
          : "Harga jual wajib diisi angka yang valid.";
    } else if (sellParsed.value < 100) {
      errs.sellPrice = "Harga jual minimal Rp100.";
    } else if (sellParsed.value > 50_000_000) {
      errs.sellPrice = "Harga jual maksimal Rp50.000.000.";
    } else {
      sellNum = sellParsed.value;
    }
    if (!Number.isInteger(minStockNum) || minStockNum < 0) {
      errs.minStock = "Batas stok minimal 0 (bilangan bulat).";
    } else if (minStockNum > 100_000) {
      errs.minStock = "Batas stok maksimal 100.000.";
    }

    setEditErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSaving(true);
    try {
      const res = await fetchWithTimeout(
        "/api/products",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: editPriceProd.id,
            sellPrice: sellNum,
            minStock: minStockNum,
            category: editPriceProd.category,
            barcode: editPriceProd.barcode.trim() || null,
            actor: data.settings?.ownerName || "Pemilik",
          }),
        },
        20_000
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json.error || "Gagal mengubah harga.";
        if (json.field === "sellPrice" || json.field === "minStock") {
          setEditErrors({ [json.field]: msg });
        } else {
          setEditErrors({ general: msg });
        }
        showToast(msg, "error");
        return;
      }
      updateProductLocal(editPriceProd.id, {
        sellPrice: sellNum,
        minStock: minStockNum,
        category: editPriceProd.category,
        barcode: editPriceProd.barcode.trim() || null,
      });
      showToast(json.message || "Harga berhasil diperbarui.", "success");
      setEditPriceProd(null);
      setEditErrors({});
      void refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menyimpan.";
      setEditErrors({ general: msg });
      showToast(msg, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivateProduct = (product: WarvisProduct) => {
    setDeleteTarget(product);
  };

  const confirmDeactivateProduct = async () => {
    if (!deleteTarget || saving) return;
    setSaving(true);
    try {
      const res = await fetchWithTimeout(
        `/api/products?id=${encodeURIComponent(deleteTarget.id)}`,
        {
          method: "DELETE",
        },
        20_000
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gagal menonaktifkan barang.");
      removeProductLocal(deleteTarget.id);
      showToast(json.message || "Barang berhasil dihapus.", "success");
      setSelectedId((prev) => (prev === deleteTarget.id ? null : prev));
      setDeleteTarget(null);
      await refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menonaktifkan barang.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 pb-10">
      <PageHeader
        title="Barang & Stok"
        actions={
          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/barang-masuk"
              className={`inline-flex min-h-10 items-center gap-1.5 px-4 py-2 bg-white dark:bg-[var(--bg-surface)] text-light-primary font-headline text-[13px] font-bold hover:bg-[#FDCC22] hover:text-[#00142F] ${NEO_BTN}`}
            >
              <MaterialIcon name="qr_code_scanner" className="material-symbols-outlined text-[18px]" />
              <span>Scan</span>
            </Link>
            {user.role === "owner" && (
              <button
                type="button"
                onClick={() => {
                  setAddErrors({});
                  setShowAdd(true);
                }}
                className={`inline-flex min-h-10 items-center gap-1.5 px-4 py-2 bg-[#FDCC22] text-[#00142F] font-headline text-[13px] font-bold hover:brightness-95 cursor-pointer ${NEO_BTN}`}
              >
                <MaterialIcon name="add" className="material-symbols-outlined text-[18px]" />
                <span>Tambah</span>
              </button>
            )}
          </div>
        }
      />

      {error && (
        <div
          role="alert"
          className="px-4 py-3.5 bg-[#FEF2F2] dark:bg-red-950/40 text-[#991B1B] dark:text-red-200 border-2 border-[#00142F] dark:border-red-500 rounded-sm shadow-[4px_4px_0_#00142F] flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 font-body text-[13px] font-semibold">
            <MaterialIcon name="error" className="text-[18px]" />
            <span>Gagal memuat data barang: {error}</span>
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

      {/* Local Search + Category Pills (search first on mobile, horizontal scroll chips) */}
      <div className="flex flex-col sm:flex-row-reverse sm:items-center sm:justify-between gap-2.5 sm:gap-3">
        <div className="relative w-full sm:w-72 shrink-0">
          <MaterialIcon name="search" className="material-symbols-outlined absolute left-3 top-2.5 text-light-on-surface-variant text-[18px]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama barang, SKU, atau barcode..."
            className="w-full min-h-10 pl-9 pr-3 py-1.5 bg-white dark:bg-[var(--bg-surface)] border-2 border-[#00142F] dark:border-[#334155] rounded-md shadow-[2px_2px_0px_#000000] font-body text-[13px] text-light-primary"
          />
        </div>
        <div className="flex flex-nowrap overflow-x-auto no-scrollbar gap-2 pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0">
          {loading && activeProducts.length === 0 ? (
            [0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="shrink-0 h-9 w-24 rounded-md border-2 border-[#00142F]/30 bg-slate-200 dark:bg-slate-700 animate-pulse"
              />
            ))
          ) : (
            categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`shrink-0 min-h-9 px-3.5 py-1.5 font-headline text-[13px] font-bold cursor-pointer ${NEO_BTN} ${
                  categoryFilter === cat
                    ? "bg-[#00142F] text-white dark:bg-[#FDCC22] dark:text-[#00142F]"
                    : "bg-white dark:bg-[var(--bg-surface)] text-light-primary hover:bg-[#FDCC22]/30"
                }`}
              >
                {cat} {cat === "Semua" ? `(${activeProducts.length})` : ""}
              </button>
            ))
          )}
        </div>
      </div>

      {/* Split Layout: Table + Selected Batch Detail */}
      <div
        className={`grid grid-cols-1 lg:grid-cols-12 gap-6 ${
          filtered.length === 0 ? "items-stretch" : "items-start"
        }`}
      >
        <div
          className={`lg:col-span-7 overflow-hidden ${NEO_CARD} ${
            filtered.length === 0 ? "flex flex-col" : ""
          }`}
        >
          <div
            className={`overflow-x-auto bg-[#00142F] dark:bg-[#060C18] ${
              filtered.length === 0 ? "flex-1 flex flex-col" : ""
            }`}
          >
            <table
              className={`w-full text-left border-collapse bg-white dark:bg-[var(--bg-surface)] ${
                filtered.length === 0 ? "h-full" : ""
              }`}
            >
              <thead className="bg-[#00142F] dark:bg-[#060C18] text-white border-b-2 border-[#00142F] dark:border-[#334155]">
                <tr>
                  <th className="px-4 py-3.5 bg-[#00142F] dark:bg-[#060C18] font-headline text-[13px] font-bold">
                    Nama Barang
                  </th>
                  <th className="px-4 py-3.5 bg-[#00142F] dark:bg-[#060C18] font-headline text-[13px] font-bold text-right">
                    Total Stok
                  </th>
                  <th className="hidden sm:table-cell px-4 py-3.5 bg-[#00142F] dark:bg-[#060C18] font-headline text-[13px] font-bold text-right">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody
                className={`divide-y divide-[#00142F]/15 dark:divide-[#334155] ${
                  filtered.length === 0 ? "h-full" : ""
                }`}
              >
                {loading && activeProducts.length === 0 ? (
                  [0, 1, 2, 3, 4].map((idx) => (
                    <tr key={idx} className="animate-pulse">
                      <td className="px-4 py-3.5">
                        <div className="h-4 w-44 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="h-6 w-16 bg-slate-200 dark:bg-slate-700 rounded-sm ml-auto" />
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="h-7 w-16 bg-slate-200 dark:bg-slate-700 rounded-sm ml-auto" />
                      </td>
                    </tr>
                  ))
                ) : error && activeProducts.length === 0 ? (
                  <tr className="h-full">
                    <td colSpan={3} className="px-4 py-12 text-center align-middle">
                      <div className="flex flex-col items-center gap-2.5">
                        <p className="font-body text-[13px] font-semibold text-[#B91C1C] dark:text-red-400">
                          {error}
                        </p>
                        <button
                          type="button"
                          onClick={() => void refresh()}
                          className={`px-3.5 py-1.5 bg-[#FDCC22] text-[#00142F] font-headline text-[12px] font-bold cursor-pointer ${NEO_BTN}`}
                        >
                          Coba lagi
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr className="h-full">
                    <td
                      colSpan={3}
                      className="px-4 py-12 text-center align-middle font-body text-[13px] text-light-on-surface-variant"
                    >
                      <div className="flex flex-col items-center gap-2.5">
                        <span>
                          {activeProducts.length === 0
                            ? "Belum ada barang yang ditambahkan."
                            : "Tidak ada barang yang cocok dengan pencarian."}
                        </span>
                        {activeProducts.length === 0 ? (
                          user.role === "owner" ? (
                            <button
                              type="button"
                              onClick={() => {
                                setAddErrors({});
                                setShowAdd(true);
                              }}
                              className={`px-3.5 py-1.5 bg-[#FDCC22] text-[#00142F] font-headline text-[12px] font-bold cursor-pointer ${NEO_BTN}`}
                            >
                              + Tambah Barang Pertama
                            </button>
                          ) : (
                            <Link
                              href="/barang-masuk"
                              className={`px-3.5 py-1.5 bg-[#FDCC22] text-[#00142F] font-headline text-[12px] font-bold ${NEO_BTN}`}
                            >
                              Scan Barang Masuk
                            </Link>
                          )
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery("");
                              setCategoryFilter("Semua");
                            }}
                            className={`px-3.5 py-1.5 bg-white dark:bg-[var(--bg-surface)] text-light-primary font-headline text-[12px] font-bold cursor-pointer ${NEO_BTN}`}
                          >
                            Reset Filter
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  filtered.map((p) => {
                    const isSel = selectedProduct?.id === p.id;
                    const expiredQty = data.batches.reduce((sum, b) => {
                      if (b.productId !== p.id || b.qty <= 0) return sum;
                      const left = daysUntil(b.expiryDate);
                      const isExp = (left !== null && left <= 0) || b.status === "tarik_rak" || b.status === "kadaluarsa";
                      return isExp ? sum + b.qty : sum;
                    }, 0);
                    const sellableQty = Math.max(0, p.totalStock - expiredQty);
                    const low = sellableQty <= p.minStock;
                    return (
                      <tr
                        key={p.id}
                        onClick={() => {
                          setSelectedId(p.id);
                          if (typeof window !== "undefined" && window.innerWidth < 1024) {
                            setMobileDetailsOpen(true);
                          }
                        }}
                        className={`cursor-pointer transition-colors ${
                          isSel
                            ? "bg-[#FEF3C7] dark:bg-[#FACC15]/15 shadow-[inset_4px_0_0_#00142F] dark:shadow-[inset_4px_0_0_#FDCC22]"
                            : "hover:bg-slate-100 dark:hover:bg-[#1E293B]"
                        }`}
                      >
                        <td className="px-3.5 sm:px-4 py-3 sm:py-3.5">
                          <div className="font-headline text-[14px] font-bold text-light-primary leading-snug">
                            {p.name}
                          </div>
                          <div className="sm:hidden font-mono text-[11px] font-semibold text-light-on-surface-variant mt-0.5 tabular-nums">
                            {formatRupiah(p.sellPrice)} / {p.unit}
                          </div>
                        </td>
                        <td className="px-3.5 sm:px-4 py-3 sm:py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <div className="inline-flex flex-col items-end gap-1">
                              <span
                                className={`inline-flex items-center px-2.5 py-1 border-2 border-light-primary rounded-sm font-mono text-[11px] font-bold tabular-nums shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] ${
                                  low
                                    ? "bg-[#FF6B6B] text-[#00142F]"
                                    : "bg-[#4ADE80] text-[#00142F]"
                                }`}
                              >
                                {sellableQty} {p.unit}
                              </span>
                              {expiredQty > 0 && (
                                <span className="font-mono text-[10px] font-bold text-[#B91C1C] dark:text-red-400 tabular-nums">
                                  +{expiredQty} lewat EXP
                                </span>
                              )}
                            </div>
                            <MaterialIcon
                              name="chevron_right"
                              className="sm:hidden material-symbols-outlined text-[18px] text-light-on-surface-variant"
                            />
                          </div>
                        </td>
                        <td className="hidden sm:table-cell px-4 py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditPrice(p);
                            }}
                            className="px-3.5 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-extrabold shadow-[2px_2px_0_#00142F] hover:brightness-95 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                          >
                            Tinjau
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="hidden lg:block lg:col-span-5 lg:sticky lg:top-16">
          {loading && activeProducts.length === 0 ? (
            <section className="w-full overflow-hidden bg-white dark:bg-[var(--bg-surface)] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[4px_4px_0_#00142F] animate-pulse">
              <div className="px-5 py-5 bg-[#00142F] flex flex-col gap-2">
                <div className="h-4 w-24 bg-slate-600 rounded-sm" />
                <div className="h-6 w-48 bg-slate-500 rounded-sm" />
              </div>
              <div className="grid grid-cols-2 divide-x-2 divide-y-2 divide-[#00142F]/20">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="p-4 flex flex-col gap-2">
                    <div className="h-3 w-16 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                    <div className="h-6 w-24 bg-slate-300 dark:bg-slate-600 rounded-sm" />
                  </div>
                ))}
              </div>
              <div className="p-5 flex flex-col gap-3">
                <div className="h-4 w-36 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                <div className="h-14 w-full bg-slate-200 dark:bg-slate-700 rounded-sm" />
                <div className="h-14 w-full bg-slate-200 dark:bg-slate-700 rounded-sm" />
              </div>
            </section>
          ) : selectedProduct ? (
            <ProductDetailsPanel
              id="desktop-product-details"
              product={selectedProduct}
              batches={selectedBatches}
              onEditPrice={() => openEditPrice(selectedProduct)}
            />
          ) : (
            <EmptyProductDetailsPanel id="desktop-product-details" />
          )}
        </div>
      </div>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!saving) setDeleteTarget(null);
        }}
        title="Nonaktifkan Barang"
        description="Barang yang dinonaktifkan disembunyikan dari kasir dan stok aktif; riwayat transaksi lama tetap aman."
        className="sm:max-w-md"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={saving}
              onClick={() => setDeleteTarget(null)}
              className="px-4 py-2 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] font-headline text-[12px] font-bold hover:bg-[#FEF9C3] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all disabled:opacity-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void confirmDeactivateProduct()}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#DC2626] text-white border-2 border-[#00142F] rounded-sm shadow-[3px_3px_0_#00142F] font-headline text-[12px] font-extrabold hover:bg-[#B91C1C] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              {saving && <MaterialIcon name="progress_activity" className="text-[14px] animate-spin" />}
              <span>{saving ? "Menonaktifkan..." : "Ya, Nonaktifkan"}</span>
            </button>
          </div>
        }
      >
        <div className="p-3.5 bg-[#FEF2F2] dark:bg-red-950/30 border-2 border-[#00142F] dark:border-red-500/70 rounded-sm shadow-[3px_3px_0_#00142F] dark:shadow-[3px_3px_0_#030712] flex flex-col gap-2.5">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 bg-[#DC2626] text-white border-2 border-[#00142F] rounded-sm font-mono text-[10px] font-extrabold uppercase tracking-[0.06em] shadow-[2px_2px_0_#00142F]">
              Konfirmasi Nonaktif
            </span>
          </div>
          <p className="font-body text-[13px] text-[#00142F] dark:text-slate-100 leading-relaxed">
            Yakin ingin menonaktifkan{" "}
            <span className="inline-block px-2 py-0.5 mx-0.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline font-extrabold shadow-[2px_2px_0_#00142F]">
              {deleteTarget?.name}
            </span>{" "}
            dari daftar barang aktif?
          </p>
          {deleteTarget && deleteTarget.totalStock > 0 && (
            <div className="p-2.5 bg-[#FEF3C7] dark:bg-amber-950/60 border-2 border-[#B45309] rounded-sm font-mono text-[11px] font-bold text-[#78350F] dark:text-amber-200">
              Peringatan: masih ada sisa stok{" "}
              <strong>
                {deleteTarget.totalStock} {deleteTarget.unit}
              </strong>{" "}
              senilai modal{" "}
              <strong>{formatRupiah(deleteTarget.totalStock * deleteTarget.hpp)}</strong>.
            </div>
          )}
          <p className="font-mono text-[11px] text-[#7F1D1D] dark:text-red-200 leading-snug">
            Riwayat transaksi lama tetap tersimpan aman (bukan hapus permanen database).
          </p>
        </div>
      </Modal>

      <Modal
        open={mobileDetailsOpen}
        onClose={() => setMobileDetailsOpen(false)}
        title="Detail Barang & Stok"
        description="Informasi harga, stok, dan batch barang terpilih."
        overlayClassName="lg:hidden"
        className="sm:max-w-2xl"
      >
        {selectedProduct && (
          <ProductDetailsPanel
            id="mobile-product-details"
            product={selectedProduct}
            batches={selectedBatches}
            onEditPrice={() => openEditPrice(selectedProduct)}
          />
        )}
      </Modal>

      {/* Edit Price Modal */}
      {editPriceProd &&
        (() => {
          const hppNum = Number(editPriceProd.hpp) || 0;
          const sellNum = Number(editPriceProd.sellPrice) || 0;
          const minStockNum = Number(editPriceProd.minStock) || 0;
          const profit = sellNum - hppNum;
          const marginPct =
            sellNum > 0
              ? ((profit / sellNum) * 100).toFixed(1).replace(".", ",")
              : "0,0";
          const formattedSell = sellNum
            ? sellNum.toLocaleString("id-ID")
            : editPriceProd.sellPrice === ""
            ? ""
            : "0";
          return (
            <div className="fixed inset-0 z-[100] bg-black/65 dark:bg-black/75 flex items-center justify-center p-4">
              <form
                onSubmit={handleSavePrice}
                noValidate
                className="bg-white dark:bg-[var(--bg-surface)] text-[#00142F] dark:text-[#F8FAFC] border-2 border-[#00142F] dark:border-[#334155] rounded-lg max-w-md w-full shadow-[6px_6px_0px_#000000] overflow-hidden"
              >
                {/* Header Navy */}
                <div className="px-5 py-4 bg-[#00142F] dark:bg-[#060C18] text-white flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-headline text-[22px] sm:text-[24px] font-extrabold truncate leading-snug">
                      {editPriceProd.name}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditPriceProd(null)}
                    aria-label="Tutup"
                    className="w-9 h-9 shrink-0 inline-flex items-center justify-center bg-white text-[#00142F] border-2 border-[#00142F] rounded-md shadow-[2px_2px_0_#00142F] hover:bg-slate-100 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
                  >
                    <MaterialIcon name="close" className="material-symbols-outlined text-[18px]" />
                  </button>
                </div>

                <div className="p-5 flex flex-col gap-4">
                  {/* Harga Jual Input */}
                  <div>
                    <label className="font-headline text-[13px] font-bold block mb-1.5 text-light-primary">
                      Harga jual per {editPriceProd.unit}
                    </label>
                    <div
                      className={`flex items-center gap-2 px-3.5 py-2.5 bg-white dark:bg-[#0B1120] border-2 rounded-md focus-within:ring-2 ${
                        editErrors.sellPrice
                          ? "border-[#DC2626] focus-within:ring-[#DC2626]"
                          : "border-[#00142F] dark:border-[#334155] focus-within:ring-[#FDCC22]"
                      }`}
                    >
                      <span className="font-headline text-[16px] font-bold text-[#00142F] dark:text-slate-300 shrink-0">
                        Rp
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={formattedSell}
                        aria-invalid={Boolean(editErrors.sellPrice)}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, "");
                          setEditPriceProd({
                            ...editPriceProd,
                            sellPrice: digits,
                          });
                          if (editErrors.sellPrice) {
                            setEditErrors((prev) => ({ ...prev, sellPrice: undefined }));
                          }
                        }}
                        className="w-full bg-transparent outline-none font-headline text-[26px] font-extrabold text-[#00142F] dark:text-white tabular-nums leading-none"
                      />
                    </div>
                    {editErrors.sellPrice && (
                      <p role="alert" className="mt-1.5 font-body text-[12px] font-semibold text-[#B91C1C] dark:text-red-400">
                        {editErrors.sellPrice}
                      </p>
                    )}

                    {/* Quick Adjust Buttons */}
                    <div className="grid grid-cols-3 gap-2.5 mt-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setEditPriceProd({
                            ...editPriceProd,
                            sellPrice: String(Math.max(0, sellNum - 500)),
                          })
                        }
                        className={`py-2 bg-[#FF6B6B] text-[#00142F] font-headline text-[13px] font-bold hover:brightness-95 ${NEO_BTN}`}
                      >
                        − 500
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditPriceProd({
                            ...editPriceProd,
                            sellPrice: String(sellNum + 500),
                          })
                        }
                        className={`py-2 bg-[#4ADE80] text-[#00142F] font-headline text-[13px] font-bold hover:brightness-95 ${NEO_BTN}`}
                      >
                        + 500
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditPriceProd({
                            ...editPriceProd,
                            sellPrice: editPriceProd.originalSellPrice,
                          })
                        }
                        className={`py-2 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-white font-headline text-[13px] font-bold hover:bg-slate-50 dark:hover:bg-slate-800 ${NEO_BTN}`}
                      >
                        Reset
                      </button>
                    </div>
                  </div>

                  {/* Live Profit & Margin Card */}
                  <div
                    className={`p-4 rounded-md border-2 border-[#00142F] dark:border-[#334155] ${
                      profit >= 0
                        ? "bg-[#DCFCE7] dark:bg-emerald-950/40"
                        : "bg-[#FEE2E2] dark:bg-red-950/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-headline text-[13px] font-bold text-[#00142F] dark:text-slate-100">
                        Untung per {editPriceProd.unit}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-white dark:bg-[#0B1120] border-[1.5px] border-[#00142F] dark:border-[#334155] font-headline text-[11px] font-bold text-[#00142F] dark:text-slate-100 tabular-nums">
                        Margin {marginPct}%
                      </span>
                    </div>
                    <p
                      className={`font-headline text-[28px] font-extrabold tabular-nums leading-tight mt-1 ${
                        profit >= 0
                          ? "text-[#00142F] dark:text-emerald-300"
                          : "text-[#B91C1C] dark:text-red-400"
                      }`}
                    >
                      {formatRupiah(profit)}
                    </p>
                    <div className="border-t border-dashed border-[#00142F]/40 dark:border-slate-500/60 my-3" />
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-body text-[13px] font-medium text-[#00142F] dark:text-slate-200">
                          Modal (HPP)
                        </p>
                        <p className="font-body text-[11px] text-[#00142F]/70 dark:text-slate-400">
                          Otomatis dari nota Barang Masuk
                        </p>
                      </div>
                      <p className="font-headline text-[14px] font-extrabold text-[#00142F] dark:text-white tabular-nums">
                        {formatRupiah(hppNum)}
                      </p>
                    </div>
                  </div>

                  {/* Low Stock Alert Stepper */}
                  <div>
                    <label className="font-headline text-[13px] font-bold block mb-1.5 text-light-primary">
                      Ingatkan jika stok tinggal
                    </label>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setEditPriceProd({
                            ...editPriceProd,
                            minStock: String(Math.max(0, minStockNum - 1)),
                          })
                        }
                        aria-label="Kurangi batas stok"
                        className={`w-11 h-11 shrink-0 inline-flex items-center justify-center bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-white font-headline text-[18px] font-bold hover:bg-slate-50 dark:hover:bg-slate-800 ${NEO_BTN}`}
                      >
                        −
                      </button>
                      <input
                        type="number"
                        value={editPriceProd.minStock}
                        aria-invalid={Boolean(editErrors.minStock)}
                        onChange={(e) => {
                          setEditPriceProd({
                            ...editPriceProd,
                            minStock: e.target.value,
                          });
                          if (editErrors.minStock) {
                            setEditErrors((prev) => ({ ...prev, minStock: undefined }));
                          }
                        }}
                        className={`flex-1 h-11 px-3 border-2 rounded-md bg-white dark:bg-[#0B1120] text-center font-headline text-[16px] font-extrabold text-[#00142F] dark:text-white tabular-nums ${
                          editErrors.minStock
                            ? "border-[#DC2626]"
                            : "border-[#00142F] dark:border-[#334155]"
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setEditPriceProd({
                            ...editPriceProd,
                            minStock: String(minStockNum + 1),
                          })
                        }
                        aria-label="Tambah batas stok"
                        className={`w-11 h-11 shrink-0 inline-flex items-center justify-center bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-white font-headline text-[18px] font-bold hover:bg-slate-50 dark:hover:bg-slate-800 ${NEO_BTN}`}
                      >
                        +
                      </button>
                    </div>
                    {editErrors.minStock && (
                      <p role="alert" className="mt-1.5 font-body text-[12px] font-semibold text-[#B91C1C] dark:text-red-400">
                        {editErrors.minStock}
                      </p>
                    )}
                    <p className="font-body text-[12px] text-light-on-surface-variant mt-1.5 tabular-nums">
                      Stok sekarang {editPriceProd.totalStock} {editPriceProd.unit}
                    </p>
                  </div>

                  <div>
                    <label className="font-headline text-[13px] font-bold block mb-1.5 text-light-primary">
                      Kategori
                    </label>
                    <PixelSelect
                      ariaLabel="Kategori produk"
                      value={editPriceProd.category}
                      onChange={(nextCat) =>
                        setEditPriceProd({ ...editPriceProd, category: nextCat })
                      }
                      options={PRODUCT_CATEGORIES.map((c) => ({ value: c, label: c }))}
                    />
                  </div>

                  <div>
                    <label className="font-headline text-[13px] font-bold block mb-1.5 text-light-primary">
                      Barcode (opsional)
                    </label>
                    <input
                      type="text"
                      value={editPriceProd.barcode}
                      placeholder="cth: 8991002101234"
                      onChange={(e) =>
                        setEditPriceProd({ ...editPriceProd, barcode: e.target.value })
                      }
                      className="w-full px-3 py-2 border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] bg-white dark:bg-[#0B1120] font-mono text-[13px] font-bold text-[#00142F] dark:text-white outline-none focus:ring-2 focus:ring-[#FDCC22]"
                    />
                  </div>

                  {editErrors.general && (
                    <p role="alert" className="font-body text-[12px] font-semibold text-[#B91C1C] dark:text-red-400">
                      {editErrors.general}
                    </p>
                  )}

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    {user.role === "owner" && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          const target = data.products.find((prod) => prod.id === editPriceProd.id);
                          setEditPriceProd(null);
                          if (target) void handleDeactivateProduct(target);
                        }}
                        className="px-3.5 py-2.5 bg-[#DC2626] text-white border-2 border-[#00142F] rounded-sm font-headline text-[13px] font-extrabold shadow-[3px_3px_0_#00142F] hover:bg-[#B91C1C] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all disabled:opacity-60 cursor-pointer"
                      >
                        Hapus
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => setEditPriceProd(null)}
                      className="flex-1 py-2.5 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-white border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-headline text-[13px] font-bold shadow-[3px_3px_0_#00142F] hover:bg-[#FEF9C3] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all disabled:opacity-60 cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="flex-[1.5] py-2.5 inline-flex items-center justify-center gap-1.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[13px] font-extrabold shadow-[3px_3px_0_#00142F] hover:brightness-95 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {saving && <MaterialIcon name="progress_activity" className="text-[15px] animate-spin" />}
                      <span>{saving ? "Menyimpan..." : "Simpan harga"}</span>
                    </button>
                  </div>
                </div>
              </form>
            </div>
          );
        })()}

      {/* Add Product Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-[100] bg-black/65 dark:bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleAddProduct}
            noValidate
            className="bg-white dark:bg-[var(--bg-surface)] text-[#00142F] dark:text-[#F8FAFC] border-2 border-[#00142F] dark:border-[#334155] rounded-lg p-6 max-w-lg w-full shadow-[6px_6px_0px_#000000] flex flex-col gap-4 max-h-[92vh] overflow-y-auto"
          >
            <h2 className="font-headline text-[20px] font-extrabold text-light-primary tracking-tight">
              Tambah Barang Manual
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="font-headline text-[12px] font-bold block mb-1">
                  Nama barang *
                </label>
                <input
                  value={form.name}
                  aria-invalid={Boolean(addErrors.name)}
                  onChange={(e) => {
                    setForm({ ...form, name: e.target.value });
                    if (addErrors.name) setAddErrors((prev) => ({ ...prev, name: undefined }));
                  }}
                  className={`w-full px-3 py-2 border-2 rounded-sm shadow-[2px_2px_0_#00142F] bg-white dark:bg-[#0B1120] font-body text-[13px] font-semibold outline-none focus:ring-2 ${
                    addErrors.name
                      ? "border-[#DC2626] focus:ring-[#DC2626]"
                      : "border-[#00142F] dark:border-slate-500 focus:ring-[#FDCC22]"
                  }`}
                  placeholder="cth: Kecap Manis Botol 520ml"
                />
                {addErrors.name && (
                  <p role="alert" className="mt-1 font-body text-[12px] font-semibold text-[#B91C1C] dark:text-red-400">
                    {addErrors.name}
                  </p>
                )}
              </div>
              <div>
                <label className="font-headline text-[12px] font-bold block mb-1">
                  Kategori *
                </label>
                <PixelSelect
                  ariaLabel="Kategori produk baru"
                  value={form.category}
                  onChange={(nextCat) => setForm({ ...form, category: nextCat })}
                  options={PRODUCT_CATEGORIES.map((c) => ({ value: c, label: c }))}
                />
              </div>
              <div>
                <label className="font-headline text-[12px] font-bold block mb-1">
                  Merek
                </label>
                <input
                  value={form.brand}
                  onChange={(e) => setForm({ ...form, brand: e.target.value })}
                  className="w-full px-3 py-2 border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] bg-white dark:bg-[#0B1120] font-body text-[13px] font-semibold outline-none focus:ring-2 focus:ring-[#FDCC22]"
                />
              </div>
              <div>
                <label className="font-headline text-[12px] font-bold block mb-1">
                  Satuan *
                </label>
                <input
                  value={form.unit}
                  aria-invalid={Boolean(addErrors.unit)}
                  onChange={(e) => {
                    setForm({ ...form, unit: e.target.value });
                    if (addErrors.unit) setAddErrors((prev) => ({ ...prev, unit: undefined }));
                  }}
                  className={`w-full px-3 py-2 border-2 rounded-sm shadow-[2px_2px_0_#00142F] bg-white dark:bg-[#0B1120] font-body text-[13px] font-semibold outline-none focus:ring-2 ${
                    addErrors.unit
                      ? "border-[#DC2626] focus:ring-[#DC2626]"
                      : "border-[#00142F] dark:border-slate-500 focus:ring-[#FDCC22]"
                  }`}
                />
                {addErrors.unit && (
                  <p role="alert" className="mt-1 font-body text-[12px] font-semibold text-[#B91C1C] dark:text-red-400">
                    {addErrors.unit}
                  </p>
                )}
              </div>
              <div>
                <label className="font-headline text-[12px] font-bold block mb-1">
                  Barcode (opsional)
                </label>
                <input
                  type="text"
                  value={form.barcode}
                  placeholder="cth: 8991002101234"
                  onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                  className="w-full px-3 py-2 border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] bg-white dark:bg-[#0B1120] font-mono text-[13px] font-bold outline-none focus:ring-2 focus:ring-[#FDCC22]"
                />
              </div>
              <div>
                <label className="font-headline text-[12px] font-bold block mb-1">
                  HPP / Harga beli *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="cth: 10000"
                  value={form.hpp}
                  aria-invalid={Boolean(addErrors.hpp)}
                  onChange={(e) => {
                    setForm({ ...form, hpp: e.target.value });
                    if (addErrors.hpp) setAddErrors((prev) => ({ ...prev, hpp: undefined }));
                  }}
                  className={`w-full px-3 py-2 border-2 rounded-sm shadow-[2px_2px_0_#00142F] bg-white dark:bg-[#0B1120] font-headline text-[13px] font-bold tabular-nums outline-none focus:ring-2 ${
                    addErrors.hpp
                      ? "border-[#DC2626] focus:ring-[#DC2626]"
                      : "border-[#00142F] dark:border-slate-500 focus:ring-[#FDCC22]"
                  }`}
                />
                {addErrors.hpp && (
                  <p role="alert" className="mt-1 font-body text-[12px] font-semibold text-[#B91C1C] dark:text-red-400">
                    {addErrors.hpp}
                  </p>
                )}
              </div>
              <div>
                <label className="font-headline text-[12px] font-bold block mb-1">
                  Harga jual *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="cth: 13000"
                  value={form.sellPrice}
                  aria-invalid={Boolean(addErrors.sellPrice)}
                  onChange={(e) => {
                    setForm({ ...form, sellPrice: e.target.value });
                    if (addErrors.sellPrice) setAddErrors((prev) => ({ ...prev, sellPrice: undefined }));
                  }}
                  className={`w-full px-3 py-2 border-2 rounded-sm shadow-[2px_2px_0_#00142F] bg-white dark:bg-[#0B1120] font-headline text-[13px] font-bold tabular-nums outline-none focus:ring-2 ${
                    addErrors.sellPrice
                      ? "border-[#DC2626] focus:ring-[#DC2626]"
                      : "border-[#00142F] dark:border-slate-500 focus:ring-[#FDCC22]"
                  }`}
                />
                {addErrors.sellPrice && (
                  <p role="alert" className="mt-1 font-body text-[12px] font-semibold text-[#B91C1C] dark:text-red-400">
                    {addErrors.sellPrice}
                  </p>
                )}
              </div>
              <div>
                <label className="font-headline text-[12px] font-bold block mb-1">
                  Stok awal
                </label>
                <input
                  type="number"
                  value={form.initialStock}
                  aria-invalid={Boolean(addErrors.initialStock)}
                  onChange={(e) => {
                    setForm({ ...form, initialStock: e.target.value });
                    if (addErrors.initialStock) setAddErrors((prev) => ({ ...prev, initialStock: undefined }));
                  }}
                  className={`w-full px-3 py-2 border-2 rounded-sm shadow-[2px_2px_0_#00142F] bg-white dark:bg-[#0B1120] font-headline text-[13px] font-bold tabular-nums outline-none focus:ring-2 ${
                    addErrors.initialStock
                      ? "border-[#DC2626] focus:ring-[#DC2626]"
                      : "border-[#00142F] dark:border-slate-500 focus:ring-[#FDCC22]"
                  }`}
                />
                {addErrors.initialStock && (
                  <p role="alert" className="mt-1 font-body text-[12px] font-semibold text-[#B91C1C] dark:text-red-400">
                    {addErrors.initialStock}
                  </p>
                )}
              </div>
              <div>
                <label className="font-headline text-[12px] font-bold block mb-1">
                  Tanggal EXP batch
                </label>
                <PixelDateInput
                  value={form.expiryDate}
                  onChange={(nextDate) =>
                    setForm({ ...form, expiryDate: nextDate })
                  }
                  ariaLabel="Tanggal EXP batch"
                  openUpward
                />
              </div>
            </div>
            {addErrors.general && (
              <p role="alert" className="font-body text-[12px] font-semibold text-[#B91C1C] dark:text-red-400">
                {addErrors.general}
              </p>
            )}
            <div className="flex gap-2.5 justify-end pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowAdd(false)}
                className={`px-4 py-2 bg-white dark:bg-[var(--bg-surface)] text-light-primary font-headline text-[13px] font-bold disabled:opacity-60 cursor-pointer ${NEO_BTN}`}
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className={`inline-flex items-center gap-1.5 px-4 py-2 bg-[#FDCC22] text-[#00142F] font-headline text-[13px] font-bold disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer ${NEO_BTN}`}
              >
                {saving && <MaterialIcon name="progress_activity" className="text-[15px] animate-spin" />}
                <span>{saving ? "Menyimpan..." : "Simpan barang"}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
