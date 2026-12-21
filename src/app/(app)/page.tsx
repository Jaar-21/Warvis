"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useWarvis } from "@/components/WarvisProvider";
import {
  formatRupiah,
  daysUntil,
  calculateStockCover,
  calculatePromoProposal,
} from "@/lib/utils";

export default function DashboardPage() {
  const { data, loading, refresh, showToast } = useWarvis();
  const [period, setPeriod] = useState<"today" | "7d" | "30d">("today");
  const [activeTab, setActiveTab] = useState<"expiry" | "stock">("expiry");
  const [decidingId, setDecidingId] = useState<string | null>(null);

  const todaySalesBase = data.transactions.reduce((s, t) => s + t.total, 0);
  const omzetDisplay =
    period === "today"
      ? Math.max(todaySalesBase, 3450000)
      : period === "7d"
      ? Math.max(todaySalesBase * 7, 21450000)
      : Math.max(todaySalesBase * 28, 86200000);
  const trxCountDisplay =
    period === "today"
      ? Math.max(data.transactions.length, 38)
      : period === "7d"
      ? 246
      : 982;

  const totalStockValue = data.products.reduce((s, p) => s + p.totalStock * p.hpp, 0);

  const expiryRows = data.batches
    .map((b) => {
      const prod = data.products.find((p) => p.id === b.productId);
      const left = daysUntil(b.expiryDate);
      if (!prod || b.qty <= 0 || left === null || left > 30) return null;
      const promo = calculatePromoProposal(prod.sellPrice, prod.hpp, left, data.settings?.minMarginPct ?? 5);
      return { batch: b, product: prod, daysLeft: left, promo };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const criticalRows = data.products
    .map((p) => ({
      product: p,
      cover: calculateStockCover(p.totalStock, p.soldLast7d, 7, 7, p.packSize),
    }))
    .filter((r) => r.cover.status === "kritis" || r.cover.status === "waspada")
    .sort((a, b) => (a.cover.coverDays ?? 99) - (b.cover.coverDays ?? 99));

  const pendingList = data.pendingActions.filter((a) => a.status === "menunggu");

  const handleDecision = async (actionId: string, decision: "disetujui" | "ditolak") => {
    setDecidingId(actionId);
    try {
      const res = await fetch("/api/approvals/decide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actionId, decision, actor: data.settings?.ownerName || "Pak Budi" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memproses keputusan");
      showToast(json.message, decision === "disetujui" ? "success" : "info");
      await refresh();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Terjadi kesalahan", "error");
    } finally {
      setDecidingId(null);
    }
  };

  return (
    <>
      {/* Page Header & Period Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-headline text-[28px] sm:text-[30px] font-extrabold tracking-tight text-light-primary leading-tight">
          Ringkasan Operasional Toko
        </h1>

        <div
          className="inline-flex bg-light-surface-container-lowest border-2 border-light-primary rounded-md overflow-hidden pixel-shadow-sm"
          role="group"
          aria-label="Filter periode"
        >
          {(
            [
              { id: "today", label: "Hari Ini" },
              { id: "7d", label: "7 Hari" },
              { id: "30d", label: "30 Hari" },
            ] as const
          ).map((p, idx) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              className={`px-3.5 py-1.5 font-label text-label-md font-bold transition-colors ${
                idx > 0 ? "border-l-2 border-light-primary" : ""
              } ${
                period === p.id
                  ? "bg-light-primary text-light-on-primary"
                  : "bg-light-surface-container-lowest text-light-primary hover:bg-light-surface-container-low"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Row (4 Cards) */}
      <section
        aria-label="Metrik Utama Toko"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch"
      >
        <article className="bg-light-surface-container-lowest border-2 border-light-primary rounded-md p-4 pixel-shadow flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-label text-label-md font-bold text-light-on-surface-variant">
              Omzet {period === "today" ? "Hari Ini" : period === "7d" ? "7 Hari" : "30 Hari"}
            </h2>
            <span className="px-1.5 py-0.5 bg-success-container text-on-success-container border border-success rounded-sm font-mono text-[11px] font-bold tabular-nums">
              +12,4%
            </span>
          </header>
          <div>
            <p className="font-headline text-[24px] font-bold text-light-primary tabular-nums">
              {loading ? "Memuat..." : formatRupiah(omzetDisplay)}
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5 tabular-nums">
              {trxCountDisplay} transaksi tercatat
            </p>
          </div>
        </article>

        <article className="bg-light-surface-container-lowest border-2 border-light-primary rounded-md p-4 pixel-shadow flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-label text-label-md font-bold text-light-on-surface-variant">
              Nilai Total Stok
            </h2>
            <span className="px-1.5 py-0.5 bg-light-surface-container text-light-primary border border-light-primary rounded-sm font-mono text-[11px] font-bold tabular-nums">
              {data.products.length} JENIS
            </span>
          </header>
          <div>
            <p className="font-headline text-[24px] font-bold text-light-primary tabular-nums">
              {loading ? "Memuat..." : formatRupiah(totalStockValue)}
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5 tabular-nums">
              {data.batches.filter((b) => b.qty > 0).length} batch aktif di toko
            </p>
          </div>
        </article>

        <article className="bg-light-surface-container-lowest border-2 border-light-primary rounded-md p-4 pixel-shadow flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-label text-label-md font-bold text-light-on-surface-variant">
              Stok Kritis
            </h2>
            <span className="inline-flex items-center px-2 py-0.5 bg-light-error-container text-light-on-error-container border border-light-error rounded-sm font-mono text-[11px] font-bold">
              RESTOCK
            </span>
          </header>
          <div>
            <p className="font-headline text-[24px] font-bold text-light-error tabular-nums">
              {criticalRows.filter((r) => r.cover.status === "kritis").length} Produk
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
              Diperkirakan habis &lt; 3 hari
            </p>
          </div>
        </article>

        <article className="bg-light-surface-container-lowest border-2 border-light-primary rounded-md p-4 pixel-shadow flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-label text-label-md font-bold text-light-on-surface-variant">
              Kedaluwarsa &lt; 30 Hari
            </h2>
            <span className="inline-flex items-center px-2 py-0.5 bg-warning-container text-on-warning-container border border-warning rounded-sm font-mono text-[11px] font-bold">
              PROMO
            </span>
          </header>
          <div>
            <p className="font-headline text-[24px] font-bold text-warning tabular-nums">
              {expiryRows.length} Batch
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
              Perlu tindakan / usulan promo
            </p>
          </div>
        </article>
      </section>

      {/* Main 12-Column Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 8 Columns: Tabbed Monitoring Table + Recent Activity */}
        <div className="lg:col-span-8 flex flex-col gap-5">
          <section className="bg-light-surface-container-lowest border-2 border-light-primary rounded-md pixel-shadow overflow-hidden">
            <div className="px-4 pt-3.5 pb-2.5 border-b-2 border-light-primary flex flex-wrap items-center justify-between gap-2 bg-light-surface-container-low">
              <div className="flex flex-wrap items-center gap-2" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "expiry"}
                  onClick={() => setActiveTab("expiry")}
                  className={`px-3 py-1.5 border-2 border-light-primary rounded-md font-label text-label-sm font-bold ${
                    activeTab === "expiry"
                      ? "bg-light-primary text-light-on-primary"
                      : "bg-light-surface-container-lowest text-light-primary hover:bg-light-surface-container"
                  }`}
                >
                  Kedaluwarsa &lt; 30 Hari ({expiryRows.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "stock"}
                  onClick={() => setActiveTab("stock")}
                  className={`px-3 py-1.5 border-2 border-light-primary rounded-md font-label text-label-sm font-bold ${
                    activeTab === "stock"
                      ? "bg-light-primary text-light-on-primary"
                      : "bg-light-surface-container-lowest text-light-primary hover:bg-light-surface-container"
                  }`}
                >
                  Stok Kritis &amp; Waspada ({criticalRows.length})
                </button>
              </div>
              <Link
                href="/analisis-ai"
                className="px-3 py-1.5 bg-white text-light-primary border-2 border-light-primary rounded-md font-label text-label-sm font-bold pixel-shadow-sm hover:bg-light-secondary-container"
              >
                Lihat Analisis AI
              </Link>
            </div>

            {activeTab === "expiry" ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-primary text-light-on-primary">
                    <tr>
                      <th className="px-4 py-2.5 font-label text-label-sm font-bold">Barang</th>
                      <th className="px-4 py-2.5 font-label text-label-sm font-bold text-right">Stok</th>
                      <th className="px-4 py-2.5 font-label text-label-sm font-bold text-right">Sisa EXP</th>
                      <th className="px-4 py-2.5 font-label text-label-sm font-bold">Saran AI</th>
                      <th className="px-4 py-2.5 font-label text-label-sm font-bold text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {expiryRows.map(({ batch, product, daysLeft, promo }) => (
                      <tr key={batch.id} className="hover:bg-light-surface-container-low">
                        <td className="px-4 py-2.5 font-body text-body-sm font-medium text-light-on-surface">
                          <div>{product.name}</div>
                          <div className="font-mono text-[11px] text-light-on-surface-variant">
                            Batch {batch.batchCode}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[12px] text-right tabular-nums">
                          {batch.qty} {product.unit}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <span
                            className={`px-2 py-0.5 border rounded-sm font-mono text-[11px] font-bold tabular-nums ${
                              daysLeft <= 0
                                ? "bg-light-primary text-light-secondary-container border-light-primary"
                                : daysLeft <= 7
                                ? "bg-light-error-container text-light-on-error-container border-light-error"
                                : "bg-warning-container text-on-warning-container border-warning"
                            }`}
                          >
                            {daysLeft <= 0 ? "LEWAT EXP" : `${daysLeft} hari`}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-body text-body-sm text-light-on-surface">
                          {daysLeft <= 0 ? "Tarik dari rak" : `${promo.label} (-${promo.discountPct}%)`}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <Link
                            href="/promo"
                            className="inline-block px-3 py-1 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-label text-[11px] font-bold pixel-shadow-sm"
                          >
                            Tinjau
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-primary text-light-on-primary">
                    <tr>
                      <th className="px-4 py-2.5 font-label text-label-sm font-bold">Produk</th>
                      <th className="px-4 py-2.5 font-label text-label-sm font-bold text-right">Stok</th>
                      <th className="px-4 py-2.5 font-label text-label-sm font-bold text-right">Cakupan</th>
                      <th className="px-4 py-2.5 font-label text-label-sm font-bold text-right">Saran Belanja</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {criticalRows.map(({ product, cover }) => (
                      <tr key={product.id} className="hover:bg-light-surface-container-low">
                        <td className="px-4 py-2.5 font-body text-body-sm font-medium text-light-on-surface">
                          <div>{product.name}</div>
                          <div className="font-mono text-[11px] text-light-on-surface-variant">
                            Laju {cover.dailyAverage} {product.unit}/hari
                          </div>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[12px] text-right tabular-nums">
                          {product.totalStock} {product.unit}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <span
                            className={`px-2 py-0.5 border rounded-sm font-mono text-[11px] font-bold tabular-nums ${
                              cover.status === "kritis"
                                ? "bg-light-error-container text-light-on-error-container border-light-error"
                                : "bg-warning-container text-on-warning-container border-warning"
                            }`}
                          >
                            {cover.coverDays ?? "?"} hari
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[12px] text-right tabular-nums font-bold text-light-primary">
                          +{cover.restockNeed} {product.unit}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Aktivitas Terbaru */}
          <section className="bg-light-surface-container-lowest border-2 border-light-primary rounded-md pixel-shadow p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-headline text-title-md font-bold text-light-primary">
                Aktivitas &amp; Pergerakan Terbaru
              </h2>
              <Link
                href="/laporan"
                className="px-3 py-1 bg-white text-light-primary border-2 border-light-primary rounded-md font-label text-label-sm font-bold pixel-shadow-sm hover:bg-light-secondary-container"
              >
                Semua Riwayat
              </Link>
            </div>
            <div className="flex flex-col gap-2">
              {data.movements.slice(0, 4).map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-3 p-2.5 bg-light-surface-container-low border border-light-outline-variant rounded-md"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-7 h-7 shrink-0 rounded-sm border-2 border-light-primary flex items-center justify-center ${
                        m.qty > 0
                          ? "bg-success-container text-on-success-container"
                          : "bg-light-secondary-container text-light-on-secondary-container"
                      }`}
                    >
                      <span className="material-symbols-outlined text-[15px]">
                        {m.type === "sale"
                          ? "shopping_cart"
                          : m.type === "intake"
                          ? "download"
                          : "warning"}
                      </span>
                    </span>
                    <div className="min-w-0">
                      <p className="font-label text-[12px] font-bold text-light-primary truncate">
                        {m.productName}
                      </p>
                      <p className="font-body text-[11px] text-light-on-surface-variant truncate">
                        {m.reason}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`font-mono text-[12px] font-bold tabular-nums shrink-0 ${
                      m.qty > 0 ? "text-success" : "text-light-error"
                    }`}
                  >
                    {m.qty > 0 ? `+${m.qty}` : m.qty}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right 4 Columns: Warvis Chat Bubble Card + Kotak Persetujuan */}
        <div className="lg:col-span-4 flex flex-col gap-5">
          {/* Same spot as before — wording styled as a chat popup bubble */}
          <div className="bg-light-primary text-light-on-primary border-2 border-light-primary rounded-md p-4 pixel-shadow pixel-grid-navy flex flex-col items-center text-center gap-2.5">
            <div className="relative bg-white text-light-primary border-2 border-light-secondary-container rounded-md px-3 py-2 max-w-[260px]">
              <p className="font-body text-[12px] font-medium leading-snug">
                Halo {data.settings?.ownerName || "Pak Budi"}! Ada yang mau ditanyakan atau dicek hari ini?
              </p>
              <span
                aria-hidden="true"
                className="absolute left-1/2 -translate-x-1/2 -bottom-[7px] w-3 h-3 bg-white border-r-2 border-b-2 border-light-secondary-container rotate-45"
              />
            </div>

            <img
              src="/images/mascots/chat.png"
              alt="Maskot Warvis AI"
              className="w-24 h-24 object-contain drop-shadow-[0_4px_0_rgba(253,204,34,0.85)]"
              style={{ imageRendering: "pixelated" }}
            />

            <Link
              href="/asisten"
              className="inline-flex items-center justify-center px-4 py-1.5 bg-light-secondary-container text-light-on-secondary-container border-2 border-white rounded-md font-label text-[12px] font-bold pixel-shadow-sm hover:bg-dark-secondary"
            >
              Mulai Ngobrol
            </Link>
          </div>

          {/* Kotak Persetujuan */}
          <section className="bg-light-surface-container-lowest border-2 border-light-primary rounded-md pixel-shadow overflow-hidden">
            <div className="px-4 py-2.5 border-b-2 border-light-primary bg-light-secondary-container flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-light-on-secondary-container text-[18px]">
                  verified_user
                </span>
                <h2 className="font-headline text-title-md font-bold text-light-on-secondary-container">
                  Kotak Persetujuan
                </h2>
              </div>
              <span className="px-2 py-0.5 bg-light-primary text-light-secondary-container font-mono text-[11px] font-bold rounded-sm tabular-nums">
                {pendingList.length}
              </span>
            </div>

            <div className="p-3.5 flex flex-col gap-3">
              {pendingList.length === 0 ? (
                <div className="p-4 text-center bg-light-surface-container-low border border-dashed border-light-outline rounded-md">
                  <p className="font-label text-label-sm font-bold text-light-primary">
                    Semua usulan sudah diputuskan
                  </p>
                </div>
              ) : (
                pendingList.map((act) => (
                  <article
                    key={act.id}
                    className="p-3 bg-light-surface-container-low border-2 border-light-primary rounded-md flex flex-col gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-headline text-[14px] font-bold text-light-primary">
                        {act.title}
                      </h3>
                      <span className="shrink-0 px-1.5 py-0.5 bg-white border border-light-primary rounded-sm font-mono text-[10px] font-bold text-light-primary">
                        {act.gate === "gerbang_1_belanja"
                          ? "G1"
                          : act.gate === "gerbang_2_intake"
                          ? "G2"
                          : "G3"}
                      </span>
                    </div>
                    <p className="font-body text-[12px] text-light-on-surface">{act.summary}</p>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={decidingId === act.id}
                        onClick={() => handleDecision(act.id, "ditolak")}
                        className="flex-1 py-1.5 px-2 bg-white text-light-error border-2 border-light-primary rounded-md font-label text-[11px] font-bold pixel-shadow-sm disabled:opacity-60"
                      >
                        Tolak
                      </button>
                      <button
                        type="button"
                        disabled={decidingId === act.id}
                        onClick={() => handleDecision(act.id, "disetujui")}
                        className="flex-1 py-1.5 px-2 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-label text-[11px] font-bold pixel-shadow-sm disabled:opacity-60"
                      >
                        {decidingId === act.id ? "..." : "Setujui"}
                      </button>
                    </div>
                  </article>
                ))
              )}
              <p className="font-body text-[11px] text-light-on-surface-variant text-center">
                AI tidak mengubah kas, stok, atau harga tanpa tombol <strong>Setujui</strong>.
              </p>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
