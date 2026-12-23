"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useWarvis } from "@/components/WarvisProvider";
import {
  formatRupiah,
  daysUntil,
  calculateStockCover,
  calculatePromoProposal,
} from "@/lib/utils";
import { Button, Card, EmptyState, PageHeader, StatusBadge } from "@/components/ui";

interface PlanItem {
  productName?: string;
  qty?: number;
  unit?: string;
  estPrice?: number;
  subtotal?: number;
  coverDays?: number | null;
}

interface DeferredItem {
  productName?: string;
  reason?: string;
}

interface ActionPayload {
  supplierName?: string;
  budgetLimit?: number;
  totalAmount?: number;
  items?: PlanItem[];
  deferred?: DeferredItem[];
  promoPrice?: number;
  discountPct?: number;
  label?: string;
}

function parsePayload(raw?: string | null): ActionPayload {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export default function DashboardPage() {
  const { user, data, loading, refresh, showToast } = useWarvis();
  const [period, setPeriod] = useState<"today" | "7d" | "30d">("today");
  const [activeTab, setActiveTab] = useState<"expiry" | "stock">("expiry");
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [greeting, setGreeting] = useState<string | null>(null);
  const ownerName = data.settings?.ownerName?.trim() || "Ahmad Fajar";

  useEffect(() => {
    let hideTimeout: number | null = null;
    const interval = window.setInterval(() => {
      const greetings = [
        `Halo ${ownerName}, ada yang ingin ditanyakan hari ini?`,
        "Mau saya bantu cek stok yang mau habis?",
        "Ada usulan baru di Kotak Persetujuan, cek yuk!",
        "Butuh rencana restock hemat sesuai modal?",
      ];
      setGreeting(greetings[Math.floor(Math.random() * greetings.length)]);
      hideTimeout = window.setTimeout(() => setGreeting(null), 5500);
    }, 30000);

    return () => {
      window.clearInterval(interval);
      if (hideTimeout !== null) window.clearTimeout(hideTimeout);
    };
  }, [ownerName]);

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

  const handleMonitoringTabKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    currentTab: "expiry" | "stock",
  ) => {
    let nextTab: "expiry" | "stock" | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      nextTab = currentTab === "expiry" ? "stock" : "expiry";
    } else if (event.key === "Home") {
      nextTab = "expiry";
    } else if (event.key === "End") {
      nextTab = "stock";
    }

    if (nextTab) {
      event.preventDefault();
      setActiveTab(nextTab);
      document.getElementById(`dashboard-tab-${nextTab}`)?.focus();
    }
  };

  return (
    <>
      {/* Page Header & Period Filter */}
      <PageHeader
        title="Ringkasan Operasional Toko"
        actions={
          <div className="flex flex-col items-end gap-1.5">
            <div
              className="inline-flex bg-light-surface-container-lowest border-[1.5px] border-light-primary rounded-md overflow-hidden"
              role="group"
              aria-label="Filter periode omzet"
              aria-describedby="period-filter-help"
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
                  className={`min-h-11 px-3.5 py-2 font-label text-[12px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container focus-visible:ring-inset ${
                    idx > 0 ? "border-l-[1.5px] border-light-primary" : ""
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
            <p
              id="period-filter-help"
              className="font-body text-[12px] text-light-on-surface-variant text-right"
            >
              Periode hanya memengaruhi omzet
            </p>
          </div>
        }
      />

      {/* KPI Row (4 Cards) */}
      <section
        aria-label="Metrik Utama Toko"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch"
      >
        <Card className="flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-label text-label-md font-bold text-light-on-surface-variant">
              Omzet {period === "today" ? "Hari Ini" : period === "7d" ? "7 Hari" : "30 Hari"}
            </h2>
            <StatusBadge variant="success" className="border-[1.5px]">+12,4%</StatusBadge>
          </header>
          <div>
            <p className="font-headline text-[24px] font-bold text-light-primary tabular-nums">
              {loading ? "Memuat..." : formatRupiah(omzetDisplay)}
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5 tabular-nums">
              {trxCountDisplay} transaksi tercatat
            </p>
          </div>
        </Card>

        <Card className="flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-label text-label-md font-bold text-light-on-surface-variant">
              Nilai Total Stok
            </h2>
            <StatusBadge className="border-[1.5px] dark:!bg-[#1E293B] dark:!text-[#F8FAFC] dark:!border-[#334155]">
              {data.products.length} JENIS
            </StatusBadge>
          </header>
          <div>
            <p className="font-headline text-[24px] font-bold text-light-primary tabular-nums">
              {loading ? "Memuat..." : formatRupiah(totalStockValue)}
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5 tabular-nums">
              {data.batches.filter((b) => b.qty > 0).length} batch aktif di toko
            </p>
          </div>
        </Card>

        <Card className="flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-label text-label-md font-bold text-light-on-surface-variant">
              Stok Kritis
            </h2>
            <button
              type="button"
              onClick={() => setActiveTab("stock")}
              aria-label="Tampilkan Stok Kritis dan Waspada"
              aria-controls="dashboard-monitoring"
              className="group inline-flex min-h-11 items-center justify-center rounded-sm transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container"
            >
              <StatusBadge
                variant="danger"
                className="cursor-pointer border-[1.5px] transition-[filter] group-hover:brightness-95 dark:group-hover:brightness-125"
              >
                RESTOCK
              </StatusBadge>
            </button>
          </header>
          <div>
            <p className="font-headline text-[24px] font-bold text-light-error tabular-nums">
              {criticalRows.filter((r) => r.cover.status === "kritis").length} Produk
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
              Diperkirakan habis &lt; 3 hari
            </p>
          </div>
        </Card>

        <Card className="flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-label text-label-md font-bold text-light-on-surface-variant">
              Kedaluwarsa &lt; 30 Hari
            </h2>
            <Link
              href="/promo"
              aria-label="Buka halaman Promo dan Kedaluwarsa"
              className="group inline-flex min-h-11 items-center justify-center rounded-sm transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container"
            >
              <StatusBadge
                variant="warning"
                className="cursor-pointer border-[1.5px] transition-[filter] group-hover:brightness-95 dark:group-hover:brightness-125"
              >
                PROMO
              </StatusBadge>
            </Link>
          </header>
          <div>
            <p className="font-headline text-[24px] font-bold text-warning tabular-nums">
              {expiryRows.length} Batch
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
              Perlu tindakan / usulan promo
            </p>
          </div>
        </Card>
      </section>

      {/* Main 12-Column Split */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-5 items-stretch">
        {/* Left 8 Columns: Tabbed Monitoring Table + Recent Activity */}
        <div className="min-w-0 flex flex-col gap-5">
          <section id="dashboard-monitoring" className="flex min-w-0 flex-col">
            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div className="dashboard-folder-tabs-scroll">
                <div
                  className="dashboard-folder-tablist"
                  role="tablist"
                  aria-label="Pemantauan stok dan kedaluwarsa"
                >
                  <button
                    type="button"
                    id="dashboard-tab-expiry"
                    role="tab"
                    aria-controls="dashboard-monitoring-panel"
                    aria-selected={activeTab === "expiry"}
                    tabIndex={activeTab === "expiry" ? 0 : -1}
                    onClick={() => setActiveTab("expiry")}
                    onKeyDown={(event) => handleMonitoringTabKeyDown(event, "expiry")}
                    className="dashboard-folder-tab"
                  >
                    <span>Kedaluwarsa &lt; 30 Hari</span>
                    <span className="dashboard-folder-tab__badge" aria-label={`${expiryRows.length} batch`}>
                      {expiryRows.length}
                    </span>
                  </button>
                  <button
                    type="button"
                    id="dashboard-tab-stock"
                    role="tab"
                    aria-controls="dashboard-monitoring-panel"
                    aria-selected={activeTab === "stock"}
                    tabIndex={activeTab === "stock" ? 0 : -1}
                    onClick={() => setActiveTab("stock")}
                    onKeyDown={(event) => handleMonitoringTabKeyDown(event, "stock")}
                    className="dashboard-folder-tab"
                  >
                    <span>Stok Kritis &amp; Waspada</span>
                    <span className="dashboard-folder-tab__badge" aria-label={`${criticalRows.length} produk`}>
                      {criticalRows.length}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            <div
              id="dashboard-monitoring-panel"
              role="tabpanel"
              aria-labelledby={`dashboard-tab-${activeTab}`}
              tabIndex={0}
              className="dashboard-folder-panel"
            >
              {activeTab === "expiry" ? (
                <>
                  <div className="dashboard-folder-panel-heading flex flex-col gap-2 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h2 id="dashboard-table-title" className="font-headline text-[14px] font-bold">
                        Daftar Barang Mendekati Kedaluwarsa
                      </h2>
                      <p className="mt-0.5 font-body text-[12px] opacity-80">
                        Tinjau sisa masa simpan dan saran tindakan untuk setiap batch.
                      </p>
                    </div>
                    {user.role === "owner" && (
                      <Link
                        href="/analisis-ai"
                        className="dashboard-folder-ai-action pixel-shadow-sm inline-flex min-h-11 shrink-0 self-start items-center rounded-md px-3 py-2 font-label text-[12px] font-bold focus-visible:outline-none sm:self-auto"
                      >
                        Lihat Analisis AI
                      </Link>
                    )}
                  </div>
                <div className="overflow-x-auto">
                <table aria-labelledby="dashboard-table-title" className="w-full text-left border-collapse">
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
                      <tr key={batch.id} className="hover:bg-slate-100 dark:hover:bg-[#1E293B]">
                        <td className="px-4 py-2.5 font-body text-body-sm font-medium text-light-on-surface">
                          <div>{product.name}</div>
                          <div className="font-mono text-[12px] text-light-on-surface-variant">
                            Batch {batch.batchCode}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[12px] text-right tabular-nums">
                          {batch.qty} {product.unit}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <span
                            className={`px-2 py-0.5 border-[1.5px] rounded-sm font-mono text-[12px] font-bold tabular-nums ${
                              daysLeft <= 0
                                ? "expiry-overdue-badge bg-[#DC2626] text-white border-[#DC2626]"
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
                            className="inline-flex min-h-11 items-center px-3 py-2 bg-light-secondary-container text-light-on-secondary-container border-[1.5px] border-light-primary rounded-md font-label text-[12px] font-bold"
                          >
                            {daysLeft <= 0 ? "Tarik" : "Tinjau"}
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </>
            ) : (
              <>
                <div className="dashboard-folder-panel-heading flex flex-col gap-2 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 id="dashboard-table-title" className="font-headline text-[14px] font-bold">
                      Daftar Stok Kritis &amp; Waspada
                    </h2>
                    <p className="mt-0.5 font-body text-[12px] opacity-80">
                      Produk dengan cakupan stok rendah dan rekomendasi jumlah restock.
                    </p>
                  </div>
                  {user.role === "owner" && (
                    <Link
                      href="/analisis-ai"
                      className="dashboard-folder-ai-action pixel-shadow-sm inline-flex min-h-11 shrink-0 self-start items-center rounded-md px-3 py-2 font-label text-[12px] font-bold focus-visible:outline-none sm:self-auto"
                    >
                      Lihat Analisis AI
                    </Link>
                  )}
                </div>
                <div className="overflow-x-auto">
                <table aria-labelledby="dashboard-table-title" className="w-full text-left border-collapse">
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
                      <tr key={product.id} className="hover:bg-slate-100 dark:hover:bg-[#1E293B]">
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
                            className={`px-2 py-0.5 border-[1.5px] rounded-sm font-mono text-[12px] font-bold tabular-nums ${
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
              </>
              )}
            </div>
          </section>

          {/* Aktivitas Terbaru */}
          <section className="bg-light-surface-container-lowest border-2 border-light-primary rounded-md pixel-shadow p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-headline text-title-md font-bold text-light-primary">
                Aktivitas &amp; Pergerakan Terbaru
              </h2>
              {user.role === "owner" && <Link
                href="/laporan"
                className="inline-flex min-h-11 items-center px-3 py-2 bg-white text-light-primary border-[1.5px] border-light-primary rounded-md font-label text-[12px] font-bold hover:bg-light-secondary-container"
              >
                Semua Riwayat
              </Link>}
            </div>
            <div className="flex flex-col gap-2">
              {data.movements.slice(0, 4).map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-3 p-2.5 bg-slate-50 dark:bg-[#0B1120] border-[1.5px] border-[#09111F]/15 dark:border-[#334155] rounded-md"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-7 h-7 shrink-0 rounded-sm border-[1.5px] border-light-primary flex items-center justify-center ${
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
                      <p className="font-label text-[12px] font-bold text-[#09111F] dark:text-[#F8FAFC] truncate">
                        {m.productName}
                      </p>
                      <p className="font-body text-[12px] text-slate-600 dark:text-[#94A3B8] truncate">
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

        {/* Kotak Persetujuan */}
        <div className="min-w-0 h-full flex flex-col">
          <section className="h-full flex flex-col bg-light-surface-container-lowest border-2 border-light-primary rounded-md pixel-shadow overflow-hidden">
            <div className="px-4 py-2.5 border-b-2 border-light-primary bg-light-secondary-container flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-light-on-secondary-container text-[18px]">
                  verified_user
                </span>
                <h2 className="font-headline text-title-md font-bold text-light-on-secondary-container">
                  Kotak Persetujuan
                </h2>
              </div>
              <span className="px-2 py-0.5 bg-light-primary text-light-secondary-container font-mono text-[12px] font-bold rounded-sm tabular-nums">
                {pendingList.length}
              </span>
            </div>

            <div className="flex-1 min-h-0 p-3.5 flex flex-col gap-2.5">
              <div className="flex-1 min-h-0 overflow-y-auto pr-1 thin-scrollbar flex flex-col gap-3">
              {pendingList.length === 0 ? (
                <EmptyState
                  icon="task_alt"
                  title="Semua usulan sudah diputuskan"
                  description="Tidak ada keputusan yang menunggu tindakan."
                />
              ) : (
                pendingList.map((act) => {
                  const payload = parsePayload(act.payloadJson);
                  const items = Array.isArray(payload.items) ? payload.items : [];
                  const deferred = Array.isArray(payload.deferred) ? payload.deferred : [];
                  const totalAmount = Number(payload.totalAmount || 0);
                  const budgetLimit = Number(payload.budgetLimit || 0);

                  return (
                    <article
                      key={act.id}
                      className="p-2.5 bg-white dark:bg-[#0B1120] border-[1.5px] border-[#09111F] dark:border-[#334155] rounded-md flex flex-col gap-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-headline text-[14px] font-bold text-[#09111F] dark:text-[#F8FAFC]">
                          {act.title}
                        </h3>
                        <span className="shrink-0 px-1.5 py-0.5 bg-white border-[1.5px] border-light-primary rounded-sm font-mono text-[12px] font-bold text-light-primary">
                          {act.gate === "gerbang_1_belanja"
                            ? "G1"
                            : act.gate === "gerbang_2_intake"
                            ? "G2"
                            : "G3"}
                        </span>
                      </div>
                      <p className="font-body text-[12px] text-slate-600 dark:text-[#94A3B8]">{act.summary}</p>
                      <details className="group">
                        <summary className="w-fit cursor-pointer list-none font-label text-[12px] font-bold text-[#09111F] dark:text-[#FACC15] underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container">
                          Lihat detail
                          <span aria-hidden="true" className="material-symbols-outlined ml-0.5 text-[16px] align-middle">
                            expand_more
                          </span>
                        </summary>
                        <div className="mt-1.5 border-l-[1.5px] border-light-outline-variant pl-2.5 flex flex-col gap-2 text-[11px]">
                          <p className="font-body leading-relaxed text-light-on-surface-variant">
                            <strong className="text-[#09111F] dark:text-[#F8FAFC]">Alasan AI:</strong>{" "}
                            {act.reason}
                          </p>

                          {act.gate === "gerbang_1_belanja" && items.length > 0 && (
                            <div className="flex flex-col gap-1">
                              {payload.supplierName && (
                                <p className="font-mono text-[10px] text-light-on-surface-variant">
                                  Supplier: {payload.supplierName}
                                </p>
                              )}
                              <p className="font-mono font-bold uppercase text-[10px] text-[#09111F] dark:text-[#FACC15]">
                                Daftar Barang ({items.length})
                              </p>
                              {items.map((it, idx) => {
                                const qty = Number(it.qty || 0);
                                const estPrice = Number(it.estPrice || 0);
                                const subtotal = Number(it.subtotal ?? qty * estPrice);
                                return (
                                  <div
                                    key={`${act.id}-it-${idx}`}
                                    className="pb-1 border-b border-dashed border-light-outline-variant/60 last:border-b-0 last:pb-0"
                                  >
                                    <div className="flex justify-between gap-2 font-bold text-[#09111F] dark:text-[#F8FAFC]">
                                      <span className="truncate">{it.productName || "Barang"}</span>
                                      <span className="font-mono shrink-0">{formatRupiah(subtotal)}</span>
                                    </div>
                                    <div className="flex justify-between text-[10px] font-mono text-light-on-surface-variant">
                                      <span>
                                        {qty} {it.unit || "pcs"} × {formatRupiah(estPrice)}
                                      </span>
                                      {it.coverDays !== undefined && it.coverDays !== null && (
                                        <span>sisa ~{it.coverDays} hr</span>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                              {budgetLimit > 0 && (
                                <div className="pt-1 border-t border-light-outline-variant flex flex-col gap-0.5 font-mono text-[10px]">
                                  <div className="flex justify-between">
                                    <span>Total belanja</span>
                                    <span className="font-bold">{formatRupiah(totalAmount)}</span>
                                  </div>
                                  <div className="flex justify-between">
                                    <span>Batas modal</span>
                                    <span>{formatRupiah(budgetLimit)}</span>
                                  </div>
                                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-bold">
                                    <span>Sisa modal</span>
                                    <span>{formatRupiah(Math.max(0, budgetLimit - totalAmount))}</span>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {deferred.length > 0 && (
                            <div className="pt-1 border-t border-light-outline-variant flex flex-col gap-1">
                              <p className="font-mono font-bold uppercase text-[10px] text-amber-700 dark:text-amber-400">
                                Ditunda ({deferred.length})
                              </p>
                              {deferred.map((d, dIdx) => (
                                <div key={`${act.id}-def-${dIdx}`} className="text-[10px] leading-snug">
                                  <strong>{d.productName}:</strong> {d.reason}
                                </div>
                              ))}
                            </div>
                          )}

                          {act.gate === "gerbang_3_promo" && payload.promoPrice !== undefined && (
                            <div className="font-mono text-[10px] flex flex-col gap-0.5">
                              <span>Label: {payload.label || `Promo -${payload.discountPct ?? 0}%`}</span>
                              <span className="font-bold">Harga Promo: {formatRupiah(Number(payload.promoPrice))}</span>
                            </div>
                          )}
                        </div>
                      </details>
                      {user.role === "owner" ? (
                      <div className="flex items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          disabled={decidingId === act.id}
                          onClick={() => handleDecision(act.id, "ditolak")}
                          className="min-h-11 flex-1 px-3 py-2 bg-white text-light-error border-[1.5px] border-light-error rounded-md font-label text-[12px] font-bold hover:bg-light-error-container dark:bg-red-950/40 dark:text-red-400 dark:border-red-500/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-error disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          Tolak
                        </button>
                        <Button
                          variant="primary"
                          disabled={decidingId === act.id}
                          onClick={() => handleDecision(act.id, "disetujui")}
                          className="flex-[2]"
                        >
                          {decidingId === act.id ? "..." : "Setujui"}
                        </Button>
                      </div>
                      ) : (
                        <p className="font-body text-[12px] text-slate-600 dark:text-[#94A3B8]">
                          Keputusan usulan hanya dapat dilakukan oleh pemilik toko.
                        </p>
                      )}
                    </article>
                  );
                })
              )}
              </div>
              <div className="shrink-0 mt-auto flex flex-col gap-2">
                {user.role === "owner" && <Link
                  href="/asisten"
                  className="inline-flex min-h-11 items-center self-start font-label text-[12px] font-bold text-light-primary underline underline-offset-2 hover:text-light-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container"
                >
                  Lihat semua antrean di Asisten Warvis →
                </Link>}
                <p className="font-body text-[12px] text-light-on-surface-variant text-center">
                  AI tidak mengubah kas, stok, atau harga tanpa tombol <strong>Setujui</strong>.
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>

      {user.role === "owner" && <div className="fixed bottom-6 right-6 z-50 flex flex-col items-end gap-2.5">
        {greeting && (
          <div
            aria-live="polite"
            aria-atomic="true"
            className="warvis-speech-bubble animate-bubble-pop motion-reduce:animate-none relative w-64 max-w-[260px] rounded-md border-2 border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-2.5 pr-9 font-body text-[12px] leading-snug text-[var(--text-primary)]"
          >
            <p>{greeting}</p>
            <button
              type="button"
              onClick={() => setGreeting(null)}
              aria-label="Tutup sapaan"
              className="absolute right-1 top-1 inline-flex h-6 w-6 items-center justify-center rounded-sm font-label text-[18px] font-bold text-[var(--text-secondary)] hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container"
            >
              ×
            </button>
          </div>
        )}
        <Link
          href="/asisten"
          aria-label="Tanya Warvis AI"
          title="Tanya Warvis AI"
          className="group relative inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-md border-2 border-light-primary bg-light-secondary-container text-light-on-secondary-container pixel-shadow transition-transform hover:-translate-y-0.5 active:translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2"
        >
          <Image
            src="/images/mascots/wave.png"
            width={48}
            height={48}
            alt=""
            className="h-12 w-12 object-contain [image-rendering:pixelated]"
          />
          <span className="pointer-events-none absolute right-[calc(100%+12px)] whitespace-nowrap rounded-md border-2 border-light-primary bg-light-surface-container-lowest px-3 py-2 font-label text-[12px] font-bold text-light-primary opacity-0 shadow-[2px_2px_0_#00142F] transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
            Tanya Warvis AI
          </span>
        </Link>
      </div>}
    </>
  );
}
