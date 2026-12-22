"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Modal } from "@/components/ui";
import { useWarvis, type WarvisBatch, type WarvisProduct } from "@/components/WarvisProvider";
import { formatRupiah, formatDateId, daysUntil } from "@/lib/utils";

interface ProductDetailsPanelProps {
  id: string;
  product: WarvisProduct;
  batches: WarvisBatch[];
  onEditPrice: () => void;
}

function ProductDetailsPanel({ id, product, batches, onEditPrice }: ProductDetailsPanelProps) {
  return (
    <section id={id} className="w-full bg-white border-2 border-light-primary rounded-md pixel-shadow overflow-hidden">
      <div className="p-4 bg-light-primary text-white border-b-2 border-light-primary">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="font-mono text-[10px] text-light-secondary-container">
              {product.sku} • {product.category}
            </span>
            <h2 className="font-headline text-title-lg font-bold mt-0.5">
              {product.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onEditPrice}
            className="px-2.5 py-1 bg-light-secondary-container text-light-on-secondary-container border border-white rounded-sm font-label text-[11px] font-bold shrink-0"
          >
            Edit Harga
          </button>
        </div>
        <div className="grid grid-cols-3 gap-2 mt-3">
          <div className="p-2 bg-light-primary-container rounded-md border border-light-on-primary-container/40">
            <p className="font-mono text-[9px] text-light-on-primary-container">STOK</p>
            <p className="font-headline text-[14px] font-bold tabular-nums">
              {product.totalStock} {product.unit}
            </p>
          </div>
          <div className="p-2 bg-light-primary-container rounded-md border border-light-on-primary-container/40">
            <p className="font-mono text-[9px] text-light-on-primary-container">HPP</p>
            <p className="font-headline text-[14px] font-bold tabular-nums">
              {formatRupiah(product.hpp)}
            </p>
          </div>
          <div className="p-2 bg-light-secondary-container text-light-on-secondary-container rounded-md border border-white">
            <p className="font-mono text-[9px] font-bold">HARGA JUAL</p>
            <p className="font-headline text-[14px] font-bold tabular-nums">
              {formatRupiah(product.sellPrice)}
            </p>
          </div>
        </div>
      </div>

      <div className="p-4">
        <h3 className="font-headline text-[14px] font-bold text-light-primary mb-2.5">
          Rincian Batch &amp; Tanggal EXP
        </h3>
        <div className="overflow-x-auto border-2 border-light-primary rounded-md">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b-2 border-light-primary">
              <tr>
                <th className="px-3 py-2 font-label text-[11px] font-bold">Batch</th>
                <th className="px-3 py-2 font-label text-[11px] font-bold">EXP</th>
                <th className="px-3 py-2 font-label text-[11px] font-bold text-right">Qty</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {batches.map((batch) => {
                const left = daysUntil(batch.expiryDate);
                return (
                  <tr key={batch.id}>
                    <td className="px-3 py-2">
                      <div className="font-mono text-[11px] font-bold text-light-primary">
                        {batch.batchCode}
                      </div>
                      <div className="font-body text-[10px] text-light-on-surface-variant">
                        Rak: {batch.rackLocation || "-"}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-mono text-[11px] tabular-nums">
                        {formatDateId(batch.expiryDate)}
                      </div>
                      {left !== null && left <= 30 && (
                        <span
                          className={`inline-block mt-0.5 px-1.5 py-0.5 rounded-sm font-mono text-[9px] font-bold ${
                            left <= 0
                              ? "bg-light-primary text-light-secondary-container"
                              : "bg-warning-container text-on-warning-container"
                          }`}
                        >
                          {left <= 0 ? "TARIK RAK" : `${left} hari`}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 font-mono text-[12px] text-right font-bold tabular-nums">
                      {batch.qty}
                    </td>
                  </tr>
                );
              })}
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
    return () => desktopQuery.removeEventListener("change", closeMobileDetailsOnDesktop);
  }, []);

  const categories = ["Semua", ...Array.from(new Set(data.products.map((p) => p.category)))];

  const filtered = data.products.filter((p) => {
    const matchCat = categoryFilter === "Semua" || p.category === categoryFilter;
    const matchSearch =
      !searchQuery ||
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.sku.toLowerCase().includes(searchQuery.toLowerCase());
    return matchCat && matchSearch;
  });

  const selectedProduct = data.products.find((p) => p.id === selectedId) || filtered[0] || null;
  const selectedBatches = selectedProduct
    ? data.batches
        .filter((b) => b.productId === selectedProduct.id)
        .sort((a, b) => (a.expiryDate || "9999").localeCompare(b.expiryDate || "9999"))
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
      setForm({ name: "", brand: "", category: "Sembako Pokok", unit: "pcs", hpp: "", sellPrice: "", initialStock: "0", expiryDate: "" });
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
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-headline text-[28px] sm:text-[30px] font-extrabold tracking-tight text-light-primary leading-tight">
          Barang &amp; Stok
        </h1>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/barang-masuk"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white dark:bg-[#111C35] text-light-primary border-2 border-light-primary rounded-md font-label text-label-sm font-bold pixel-shadow-sm transition-colors hover:bg-light-secondary-container dark:hover:!bg-[#FACC15] dark:hover:!text-[#09111F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container"
          >
            <span className="material-symbols-outlined text-[17px]">qr_code_scanner</span>
            <span>Otomatis via Foto Nota</span>
          </Link>
          {user.role === "owner" && <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-label text-label-sm font-bold pixel-shadow-sm transition-colors hover:bg-dark-secondary dark:hover:!bg-[#FACC15] dark:hover:!text-[#09111F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container"
          >
            <span className="material-symbols-outlined text-[17px]">add</span>
            <span>Tambah Manual</span>
          </button>}
        </div>
      </div>

      {/* Local Search + Category Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 border-2 border-light-primary rounded-md font-label text-[12px] font-bold pixel-shadow-sm ${
                categoryFilter === cat
                  ? "bg-light-primary text-light-secondary-container"
                  : "bg-white dark:bg-[#111C35] text-light-primary hover:bg-light-secondary-container dark:hover:!bg-[#FACC15] dark:hover:!text-[#09111F]"
              }`}
            >
              {cat} {cat === "Semua" ? `(${data.products.length})` : ""}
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
            placeholder="Cari nama barang atau SKU..."
            className="w-full pl-9 pr-3 py-1.5 bg-white border-2 border-light-primary rounded-md font-body text-body-sm pixel-shadow-sm focus:outline-none focus:ring-2 focus:ring-light-secondary-container"
          />
        </div>
      </div>

      {/* Split Layout: Table + Selected Batch Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 bg-white border-2 border-light-primary rounded-md pixel-shadow overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-primary text-light-on-primary">
                <tr>
                  <th className="px-4 py-2.5 font-label text-[12px] font-bold">Jenis</th>
                  <th className="px-4 py-2.5 font-label text-[12px] font-bold">Nama Barang</th>
                  <th className="px-4 py-2.5 font-label text-[12px] font-bold text-right">Total Stok</th>
                  <th className="px-4 py-2.5 font-label text-[12px] font-bold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {filtered.map((p) => {
                  const isSel = selectedProduct?.id === p.id;
                  const low = p.totalStock <= p.minStock;
                  return (
                    <tr
                      key={p.id}
                      onClick={() => setSelectedId(p.id)}
                      className={`cursor-pointer transition-colors ${
                        isSel
                          ? "bg-light-secondary-container/25 dark:bg-[#FACC15]/15 dark:hover:!bg-[#1E293B]"
                          : "hover:bg-slate-100 dark:hover:!bg-[#1E293B]"
                      }`}
                    >
                      <td className="px-4 py-2.5 font-body text-[12px] text-light-on-surface-variant">
                        {p.category}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-label text-[12px] font-bold text-light-primary">
                          {p.name}
                        </div>
                        <div className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                          {p.sku} • HPP {formatRupiah(p.hpp)} • Jual {formatRupiah(p.sellPrice)}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <span
                          className={`px-2 py-0.5 border rounded-sm font-mono text-[11px] font-bold tabular-nums ${
                            low
                              ? "bg-light-error-container text-light-on-error-container border-light-error"
                              : "bg-success-container text-on-success-container border-success"
                          }`}
                        >
                          {p.totalStock} {p.unit}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right">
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
                          className="px-2.5 py-1 bg-light-secondary-container border border-light-primary rounded-sm font-label text-[11px] font-bold transition-colors hover:bg-dark-secondary dark:hover:!bg-[#FACC15] dark:hover:!text-[#09111F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container"
                        >
                          Edit Harga
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="hidden lg:block lg:col-span-5">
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
          className="lg:hidden fixed right-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 min-h-12 inline-flex items-center justify-center gap-2 rounded-full border-2 border-light-primary bg-light-secondary-container px-4 text-light-on-secondary-container pixel-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
            inventory_2
          </span>
          <span className="font-label text-[12px] font-bold">Detail Stok</span>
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

      {/* Edit Price Modal with Navy Header & Live Margin Preview */}
      {editPriceProd && (() => {
        const hppNum = Number(editPriceProd.hpp) || 0;
        const sellNum = Number(editPriceProd.sellPrice) || 0;
        const profit = sellNum - hppNum;
        const marginPct = sellNum > 0 ? ((profit / sellNum) * 100).toFixed(1) : "0.0";
        return (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <form
              onSubmit={handleSavePrice}
              className="bg-white border-2 border-light-primary rounded-md max-w-md w-full pixel-shadow-lg overflow-hidden"
            >
              <div className="px-5 py-3.5 bg-light-primary text-white border-b-2 border-light-secondary-container flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-[10px] text-light-secondary-container font-bold">
                    EDIT HARGA PRODUK
                  </p>
                  <h2 className="font-headline text-[16px] font-bold truncate">
                    {editPriceProd.name}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setEditPriceProd(null)}
                  className="p-1 border border-light-on-primary-container rounded-sm"
                >
                  <span className="material-symbols-outlined text-[18px]">close</span>
                </button>
              </div>
              <div className="p-5 flex flex-col gap-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-label text-[11px] font-bold block mb-1 text-light-on-surface-variant">
                      HPP / Harga Beli (Terkunci)
                    </label>
                    <input
                      type="text"
                      readOnly
                      disabled
                      value={formatRupiah(hppNum)}
                      className="w-full px-3 py-2 border-2 border-light-outline-variant bg-light-surface-container rounded-md font-mono text-body-sm tabular-nums text-light-on-surface-variant cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label className="font-label text-[11px] font-bold block mb-1">Harga Jual (Rp)</label>
                    <input
                      type="number"
                      required
                      min={100}
                      value={editPriceProd.sellPrice}
                      onChange={(e) => setEditPriceProd({ ...editPriceProd, sellPrice: e.target.value })}
                      className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-mono text-body-sm tabular-nums"
                    />
                  </div>
                </div>
                <p className="font-body text-[11px] text-light-on-surface-variant -mt-2">
                  HPP hanya diperbarui otomatis dari nota resmi di menu Barang Masuk.
                </p>

                {/* Live Margin Preview */}
                <div
                  className={`p-3 rounded-md border-2 flex items-center justify-between font-mono text-[12px] tabular-nums ${
                    profit >= 0
                      ? "bg-success-container text-on-success-container border-success"
                      : "bg-light-error-container text-light-on-error-container border-light-error"
                  }`}
                >
                  <span className="font-bold">Estimasi Margin</span>
                  <span className="font-bold">
                    {formatRupiah(profit)} ({marginPct}%)
                  </span>
                </div>

                <div>
                  <label className="font-label text-[11px] font-bold block mb-1">Batas Stok Minimum</label>
                  <input
                    type="number"
                    min={0}
                    value={editPriceProd.minStock}
                    onChange={(e) => setEditPriceProd({ ...editPriceProd, minStock: e.target.value })}
                    className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-mono text-body-sm tabular-nums"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setEditPriceProd(null)}
                    className="px-4 py-2 bg-white border-2 border-light-primary rounded-md font-label text-label-sm font-bold"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-label text-label-sm font-bold pixel-shadow-sm"
                  >
                    {saving ? "Menyimpan..." : "Simpan Harga"}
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
            className="bg-white border-2 border-light-primary rounded-md p-6 max-w-lg w-full pixel-shadow-lg flex flex-col gap-4"
          >
            <h2 className="font-headline text-headline-md font-bold text-light-primary">
              Tambah Barang Manual
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="font-label text-label-sm font-bold block mb-1">Nama Barang *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-body-sm"
                  placeholder="cth: Kecap Manis Botol 520ml"
                />
              </div>
              <div>
                <label className="font-label text-label-sm font-bold block mb-1">Merek</label>
                <input
                  value={form.brand}
                  onChange={(e) => setForm({ ...form, brand: e.target.value })}
                  className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-body-sm"
                />
              </div>
              <div>
                <label className="font-label text-label-sm font-bold block mb-1">Satuan *</label>
                <input
                  required
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-body-sm"
                />
              </div>
              <div>
                <label className="font-label text-label-sm font-bold block mb-1">HPP / Harga Beli *</label>
                <input
                  required
                  type="number"
                  value={form.hpp}
                  onChange={(e) => setForm({ ...form, hpp: e.target.value })}
                  className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-mono text-body-sm"
                />
              </div>
              <div>
                <label className="font-label text-label-sm font-bold block mb-1">Harga Jual *</label>
                <input
                  required
                  type="number"
                  value={form.sellPrice}
                  onChange={(e) => setForm({ ...form, sellPrice: e.target.value })}
                  className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-mono text-body-sm"
                />
              </div>
              <div>
                <label className="font-label text-label-sm font-bold block mb-1">Stok Awal</label>
                <input
                  type="number"
                  value={form.initialStock}
                  onChange={(e) => setForm({ ...form, initialStock: e.target.value })}
                  className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-mono text-body-sm"
                />
              </div>
              <div>
                <label className="font-label text-label-sm font-bold block mb-1">Tanggal EXP Batch</label>
                <input
                  type="date"
                  value={form.expiryDate}
                  onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                  className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-mono text-body-sm"
                />
              </div>
            </div>
            <div className="flex gap-2 justify-end pt-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="px-4 py-2 bg-white border-2 border-light-primary rounded-md font-label text-label-md font-bold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-label text-label-md font-bold pixel-shadow-sm"
              >
                {saving ? "Menyimpan..." : "Simpan Barang"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
