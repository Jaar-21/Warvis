"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Modal, PageHeader } from "@/components/ui";
import {
  useWarvis,
  type WarvisBatch,
  type WarvisProduct,
} from "@/components/WarvisProvider";
import { formatRupiah, formatDateId, daysUntil } from "@/lib/utils";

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
  return (
    <section id={id} className={`w-full overflow-hidden ${NEO_CARD}`}>
      <div className="p-4 sm:p-5 bg-[#00142F] dark:bg-[#060C18] text-white border-b-2 border-[#00142F] dark:border-[#334155]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="inline-block px-2 py-0.5 bg-[#FDCC22] text-[#00142F] rounded-sm font-headline text-[11px] font-bold">
              {product.category}
            </span>
            <h2 className="font-headline text-[20px] font-extrabold tracking-tight text-white mt-1.5 leading-snug">
              {product.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onEditPrice}
            className={`px-3 py-1.5 bg-[#FDCC22] text-[#00142F] font-headline text-[12px] font-bold shrink-0 hover:brightness-95 ${NEO_BTN}`}
          >
            Edit harga
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2.5 mt-4">
          <div className="p-2.5 bg-[#0F294A] rounded-md border-2 border-[#2B4570]">
            <p className="font-headline text-[11px] font-bold text-slate-300">
              Stok
            </p>
            <p className="font-headline text-[16px] font-extrabold text-white tabular-nums mt-0.5">
              {product.totalStock} {product.unit}
            </p>
          </div>
          <div className="p-2.5 bg-[#0F294A] rounded-md border-2 border-[#2B4570]">
            <p className="font-headline text-[11px] font-bold text-slate-300">
              HPP
            </p>
            <p className="font-headline text-[16px] font-extrabold text-white tabular-nums mt-0.5">
              {formatRupiah(product.hpp)}
            </p>
          </div>
          <div className="p-2.5 bg-[#FDCC22] text-[#00142F] rounded-md border-2 border-[#00142F]">
            <p className="font-headline text-[11px] font-bold">Harga jual</p>
            <p className="font-headline text-[16px] font-extrabold tabular-nums mt-0.5">
              {formatRupiah(product.sellPrice)}
            </p>
          </div>
        </div>
      </div>

      <div className="p-4 sm:p-5">
        <h3 className="font-headline text-[15px] font-extrabold text-light-primary mb-3 tracking-tight">
          Rincian Batch &amp; Tanggal EXP
        </h3>
        <div className="overflow-x-auto border-2 border-[#00142F] dark:border-[#334155] rounded-md">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b-2 border-[#00142F] dark:border-[#334155]">
              <tr>
                <th className="px-3.5 py-2.5 font-headline text-[12px] font-bold text-light-primary">
                  Batch
                </th>
                <th className="px-3.5 py-2.5 font-headline text-[12px] font-bold text-light-primary">
                  EXP
                </th>
                <th className="px-3.5 py-2.5 font-headline text-[12px] font-bold text-light-primary text-right">
                  Qty
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#00142F]/15 dark:divide-[#334155]">
              {batches.length === 0 ? (
                <tr>
                  <td
                    colSpan={3}
                    className="px-3.5 py-6 text-center font-body text-[13px] text-light-on-surface-variant"
                  >
                    Belum ada batch aktif untuk barang ini.
                  </td>
                </tr>
              ) : (
                batches.map((batch) => {
                  const left = daysUntil(batch.expiryDate);
                  return (
                    <tr key={batch.id}>
                      <td className="px-3.5 py-2.5">
                        <div className="font-body text-[12px] font-semibold text-light-primary">
                          Rak: {batch.rackLocation || "-"}
                        </div>
                        <div className="font-mono text-[11px] text-light-on-surface-variant">
                          {batch.batchCode}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-body text-[12px] font-semibold text-light-primary tabular-nums">
                          {formatDateId(batch.expiryDate)}
                        </div>
                        {left !== null && left <= 30 && (
                          <span
                            className={`inline-block mt-1 px-2 py-0.5 border rounded-sm font-headline text-[11px] font-bold ${
                              left <= 0
                                ? "bg-light-error-container text-light-on-error-container border-light-error"
                                : "bg-warning-container text-on-warning-container border-warning"
                            }`}
                          >
                            {left <= 0 ? "Tarik rak" : `${left} hari`}
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 font-headline text-[14px] text-right font-extrabold text-light-primary tabular-nums">
                        {batch.qty}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

export default function BarangStokPage() {
  const { user, data, refresh, showToast } = useWarvis();
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("Semua");
  const [selectedId, setSelectedId] = useState<string | null>("prd-susu");
  const [mobileDetailsOpen, setMobileDetailsOpen] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editPriceProd, setEditPriceProd] = useState<{
    id: string;
    name: string;
    hpp: string;
    sellPrice: string;
    minStock: string;
  } | null>(null);
  const [form, setForm] = useState({
    name: "",
    brand: "",
    category: "Sembako Pokok",
    unit: "pcs",
    hpp: "",
    sellPrice: "",
    initialStock: "0",
    expiryDate: "",
  });

  useEffect(() => {
    const desktopQuery = window.matchMedia("(min-width: 1024px)");
    const closeMobileDetailsOnDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) setMobileDetailsOpen(false);
    };

    desktopQuery.addEventListener("change", closeMobileDetailsOnDesktop);
    return () =>
      desktopQuery.removeEventListener("change", closeMobileDetailsOnDesktop);
  }, []);

  const categories = [
    "Semua",
    ...Array.from(new Set(data.products.map((p) => p.category))),
  ];

  const filtered = data.products.filter((p) => {
    const matchCat =
      categoryFilter === "Semua" || p.category === categoryFilter;
    const matchSearch =
      !searchQuery ||
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.sku.toLowerCase().includes(searchQuery.toLowerCase());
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
    setEditPriceProd({
      id: product.id,
      name: product.name,
      hpp: String(product.hpp),
      sellPrice: String(product.sellPrice),
      minStock: String(product.minStock),
    });
    setMobileDetailsOpen(false);
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          brand: form.brand || "Umum",
          category: form.category,
          unit: form.unit,
          hpp: Number(form.hpp),
          sellPrice: Number(form.sellPrice),
          initialStock: Number(form.initialStock || 0),
          expiryDate: form.expiryDate || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menambah barang");
      showToast(json.message, "success");
      setShowAdd(false);
      setForm({
        name: "",
        brand: "",
        category: "Sembako Pokok",
        unit: "pcs",
        hpp: "",
        sellPrice: "",
        initialStock: "0",
        expiryDate: "",
      });
      await refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menyimpan", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleSavePrice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPriceProd) return;
    setSaving(true);
    try {
      const res = await fetch("/api/products", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editPriceProd.id,
          sellPrice: Number(editPriceProd.sellPrice),
          minStock: Number(editPriceProd.minStock || 5),
          actor: data.settings?.ownerName || "Pak Budi",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal mengubah harga");
      showToast(json.message, "success");
      setEditPriceProd(null);
      await refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menyimpan", "error");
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
              <span className="material-symbols-outlined text-[18px]">
                qr_code_scanner
              </span>
              <span>Scan</span>
            </Link>
            {user.role === "owner" && (
              <button
                type="button"
                onClick={() => setShowAdd(true)}
                className={`inline-flex min-h-10 items-center gap-1.5 px-4 py-2 bg-[#FDCC22] text-[#00142F] font-headline text-[13px] font-bold hover:brightness-95 ${NEO_BTN}`}
              >
                <span className="material-symbols-outlined text-[18px]">add</span>
                <span>Tambah</span>
              </button>
            )}
          </div>
        }
      />

      {/* Local Search + Category Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`min-h-9 px-3.5 py-1.5 font-headline text-[13px] font-bold ${NEO_BTN} ${
                categoryFilter === cat
                  ? "bg-[#00142F] text-[#FDCC22] dark:bg-[#FDCC22] dark:text-[#00142F]"
                  : "bg-white dark:bg-[var(--bg-surface)] text-light-primary hover:bg-[#FDCC22]/30"
              }`}
            >
              {cat} {cat === "Semua" ? `(${data.products.length})` : ""}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-72">
          <span className="material-symbols-outlined absolute left-3 top-2.5 text-light-on-surface-variant text-[18px]">
            search
          </span>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama barang atau SKU..."
            className="w-full min-h-10 pl-9 pr-3 py-1.5 bg-white dark:bg-[var(--bg-surface)] border-2 border-[#00142F] dark:border-[#334155] rounded-md shadow-[2px_2px_0px_#000000] font-body text-[13px] text-light-primary"
          />
        </div>
      </div>

      {/* Split Layout: Table + Selected Batch Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className={`lg:col-span-7 overflow-hidden ${NEO_CARD}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#00142F] dark:bg-[#060C18] text-white border-b-2 border-[#00142F] dark:border-[#334155]">
                <tr>
                  <th className="px-4 py-3.5 font-headline text-[13px] font-bold">
                    Nama Barang
                  </th>
                  <th className="px-4 py-3.5 font-headline text-[13px] font-bold text-right">
                    Total Stok
                  </th>
                  <th className="px-4 py-3.5 font-headline text-[13px] font-bold text-right">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#00142F]/15 dark:divide-[#334155]">
                {filtered.length === 0 ? (
                  <tr>
                    <td
                      colSpan={3}
                      className="px-4 py-8 text-center font-body text-[13px] text-light-on-surface-variant"
                    >
                      Tidak ada barang yang cocok dengan pencarian.
                    </td>
                  </tr>
                ) : (
                  filtered.map((p) => {
                    const isSel = selectedProduct?.id === p.id;
                    const low = p.totalStock <= p.minStock;
                    return (
                      <tr
                        key={p.id}
                        onClick={() => setSelectedId(p.id)}
                        className={`cursor-pointer transition-colors ${
                          isSel
                            ? "bg-[#FEF3C7] dark:bg-[#FACC15]/15 border-l-4 border-l-[#00142F] dark:border-l-[#FDCC22]"
                            : "hover:bg-slate-100 dark:hover:bg-[#1E293B]"
                        }`}
                      >
                        <td className="px-4 py-3.5">
                          <div className="font-headline text-[14px] font-bold text-light-primary">
                            {p.name}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 border-2 border-light-primary rounded-sm font-mono text-[11px] font-bold tabular-nums shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] ${
                              low
                                ? "bg-[#FF6B6B] text-[#00142F]"
                                : "bg-[#4ADE80] text-[#00142F]"
                            }`}
                          >
                            {p.totalStock} {p.unit}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditPriceProd({
                                id: p.id,
                                name: p.name,
                                hpp: String(p.hpp),
                                sellPrice: String(p.sellPrice),
                                minStock: String(p.minStock),
                              });
                            }}
                            className={`px-3 py-1 bg-[#FDCC22] text-[#00142F] font-headline text-[12px] font-bold hover:brightness-95 ${NEO_BTN}`}
                          >
                            Edit harga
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
          {selectedProduct && (
            <ProductDetailsPanel
              id="desktop-product-details"
              product={selectedProduct}
              batches={selectedBatches}
              onEditPrice={() => openEditPrice(selectedProduct)}
            />
          )}
        </div>
      </div>

      {selectedProduct && (
        <button
          type="button"
          onClick={() => setMobileDetailsOpen(true)}
          aria-label={`Buka detail stok ${selectedProduct.name}`}
          aria-expanded={mobileDetailsOpen}
          aria-controls={mobileDetailsOpen ? "mobile-product-details" : undefined}
          className="lg:hidden fixed right-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 min-h-12 inline-flex items-center justify-center gap-2 rounded-full border-2 border-[#00142F] bg-[#FDCC22] px-4 text-[#00142F] shadow-[3px_3px_0px_#000000] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
        >
          <span
            aria-hidden="true"
            className="material-symbols-outlined text-[20px]"
          >
            inventory_2
          </span>
          <span className="font-headline text-[13px] font-bold">
            Detail stok
          </span>
        </button>
      )}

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
          const profit = sellNum - hppNum;
          const marginPct =
            sellNum > 0 ? ((profit / sellNum) * 100).toFixed(1) : "0.0";
          return (
            <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
              <form
                onSubmit={handleSavePrice}
                className="bg-white dark:bg-[var(--bg-surface)] border-2 border-[#00142F] dark:border-[#334155] rounded-lg max-w-md w-full shadow-[6px_6px_0px_#000000] overflow-hidden"
              >
                <div className="px-5 py-3.5 bg-[#00142F] dark:bg-[#060C18] text-white border-b-2 border-[#FDCC22] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-headline text-[11px] text-[#FDCC22] font-bold">
                      Edit harga produk
                    </p>
                    <h2 className="font-headline text-[18px] font-extrabold truncate">
                      {editPriceProd.name}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditPriceProd(null)}
                    className="p-1.5 border border-white/40 rounded-sm hover:bg-white/10"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      close
                    </span>
                  </button>
                </div>
                <div className="p-5 flex flex-col gap-3.5">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-headline text-[12px] font-bold block mb-1 text-light-on-surface-variant">
                        HPP / Harga beli
                      </label>
                      <input
                        type="text"
                        readOnly
                        disabled
                        value={formatRupiah(hppNum)}
                        className="w-full px-3 py-2 border-2 border-[#00142F]/30 dark:border-[#334155] bg-light-surface-container rounded-md font-body text-[13px] font-semibold tabular-nums text-light-on-surface-variant cursor-not-allowed"
                      />
                    </div>
                    <div>
                      <label className="font-headline text-[12px] font-bold block mb-1 text-light-primary">
                        Harga jual (Rp)
                      </label>
                      <input
                        type="number"
                        required
                        min={100}
                        value={editPriceProd.sellPrice}
                        onChange={(e) =>
                          setEditPriceProd({
                            ...editPriceProd,
                            sellPrice: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 border-2 border-[#00142F] dark:border-[#334155] rounded-md bg-[var(--bg-surface)] font-headline text-[14px] font-bold tabular-nums"
                      />
                    </div>
                  </div>
                  <p className="font-body text-[12px] text-light-on-surface-variant -mt-1">
                    HPP diperbarui otomatis dari nota di menu Barang Masuk.
                  </p>

                  {/* Live Margin Preview */}
                  <div
                    className={`p-3 rounded-md border-2 flex items-center justify-between font-headline text-[13px] tabular-nums ${
                      profit >= 0
                        ? "bg-success-container text-on-success-container border-success"
                        : "bg-light-error-container text-light-on-error-container border-light-error"
                    }`}
                  >
                    <span className="font-bold">Estimasi margin</span>
                    <span className="font-extrabold">
                      {formatRupiah(profit)} ({marginPct}%)
                    </span>
                  </div>

                  <div>
                    <label className="font-headline text-[12px] font-bold block mb-1 text-light-primary">
                      Batas stok minimum
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editPriceProd.minStock}
                      onChange={(e) =>
                        setEditPriceProd({
                          ...editPriceProd,
                          minStock: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 border-2 border-[#00142F] dark:border-[#334155] rounded-md bg-[var(--bg-surface)] font-headline text-[14px] font-bold tabular-nums"
                    />
                  </div>

                  <div className="flex justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setEditPriceProd(null)}
                      className={`px-4 py-2 bg-white dark:bg-[var(--bg-surface)] text-light-primary font-headline text-[13px] font-bold ${NEO_BTN}`}
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className={`px-4 py-2 bg-[#FDCC22] text-[#00142F] font-headline text-[13px] font-bold ${NEO_BTN}`}
                    >
                      {saving ? "Menyimpan..." : "Simpan harga"}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          );
        })()}

      {/* Add Product Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleAddProduct}
            className="bg-white dark:bg-[var(--bg-surface)] border-2 border-[#00142F] dark:border-[#334155] rounded-lg p-6 max-w-lg w-full shadow-[6px_6px_0px_#000000] flex flex-col gap-4"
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
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 border-2 border-[#00142F] dark:border-[#334155] rounded-md bg-[var(--bg-surface)] font-body text-[13px]"
                  placeholder="cth: Kecap Manis Botol 520ml"
                />
              </div>
              <div>
                <label className="font-headline text-[12px] font-bold block mb-1">
                  Merek
                </label>
                <input
                  value={form.brand}
                  onChange={(e) => setForm({ ...form, brand: e.target.value })}
                  className="w-full px-3 py-2 border-2 border-[#00142F] dark:border-[#334155] rounded-md bg-[var(--bg-surface)] font-body text-[13px]"
                />
              </div>
              <div>
                <label className="font-headline text-[12px] font-bold block mb-1">
                  Satuan *
                </label>
                <input
                  required
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  className="w-full px-3 py-2 border-2 border-[#00142F] dark:border-[#334155] rounded-md bg-[var(--bg-surface)] font-body text-[13px]"
                />
              </div>
              <div>
                <label className="font-headline text-[12px] font-bold block mb-1">
                  HPP / Harga beli *
                </label>
                <input
                  required
                  type="number"
                  value={form.hpp}
                  onChange={(e) => setForm({ ...form, hpp: e.target.value })}
                  className="w-full px-3 py-2 border-2 border-[#00142F] dark:border-[#334155] rounded-md bg-[var(--bg-surface)] font-headline text-[13px] font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="font-headline text-[12px] font-bold block mb-1">
                  Harga jual *
                </label>
                <input
                  required
                  type="number"
                  value={form.sellPrice}
                  onChange={(e) =>
                    setForm({ ...form, sellPrice: e.target.value })
                  }
                  className="w-full px-3 py-2 border-2 border-[#00142F] dark:border-[#334155] rounded-md bg-[var(--bg-surface)] font-headline text-[13px] font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="font-headline text-[12px] font-bold block mb-1">
                  Stok awal
                </label>
                <input
                  type="number"
                  value={form.initialStock}
                  onChange={(e) =>
                    setForm({ ...form, initialStock: e.target.value })
                  }
                  className="w-full px-3 py-2 border-2 border-[#00142F] dark:border-[#334155] rounded-md bg-[var(--bg-surface)] font-headline text-[13px] font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="font-headline text-[12px] font-bold block mb-1">
                  Tanggal EXP batch
                </label>
                <input
                  type="date"
                  value={form.expiryDate}
                  onChange={(e) =>
                    setForm({ ...form, expiryDate: e.target.value })
                  }
                  className="w-full px-3 py-2 border-2 border-[#00142F] dark:border-[#334155] rounded-md bg-[var(--bg-surface)] font-body text-[13px]"
                />
              </div>
            </div>
            <div className="flex gap-2.5 justify-end pt-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className={`px-4 py-2 bg-white dark:bg-[var(--bg-surface)] text-light-primary font-headline text-[13px] font-bold ${NEO_BTN}`}
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className={`px-4 py-2 bg-[#FDCC22] text-[#00142F] font-headline text-[13px] font-bold ${NEO_BTN}`}
              >
                {saving ? "Menyimpan..." : "Simpan barang"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
