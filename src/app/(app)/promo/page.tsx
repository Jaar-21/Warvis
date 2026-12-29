"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useWarvis } from "@/components/WarvisProvider";
import { formatRupiah, daysUntil, calculatePromoProposal, fetchWithTimeout } from "@/lib/utils";
import { Modal, PageHeader } from "@/components/ui";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

type Strategy = "tahan_harga" | "diskon" | "bundling" | "tarik_rak";

interface AiSuggestion {
  batchId: string;
  batchCode: string;
  productId: string;
  productName: string;
  strategy: Strategy;
  discountPct: number;
  promoPrice: number;
  floorPrice: number;
  marginGuarded: boolean;
  daysLeft: number;
  dailySalesRate: number;
  daysToSellOut: number | null;
  estQtyAtRisk: number;
  potentialLoss: number;
  hasNewerBatch: boolean;
  reason: string;
  cashierTip: string;
  bundleSuggestion?: string;
}

const STRATEGY_LABEL: Record<Strategy, string> = {
  tahan_harga: "Belum perlu diskon",
  diskon: "Cocok didiskon",
  bundling: "Cocok paket hemat",
  tarik_rak: "Tarik dari rak",
};

const NEO_CARD =
  "bg-white dark:bg-[var(--bg-surface)] border-2 border-[#09111F] dark:border-slate-500 rounded-lg shadow-[4px_4px_0_#09111F] dark:shadow-[4px_4px_0_#030712]";

const PRIMARY_BTN =
  "bg-[#FFD028] text-[#09111F] border-2 border-[#09111F] rounded-md font-bold shadow-[2px_2px_0_#09111F] dark:shadow-[2px_2px_0_#030712] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all hover:brightness-95 disabled:opacity-60";

const SECONDARY_BTN =
  "bg-white dark:bg-[var(--bg-surface)] text-[#09111F] dark:text-slate-100 border-2 border-[#09111F] dark:border-slate-500 rounded-md font-semibold shadow-[2px_2px_0_#09111F] dark:shadow-[2px_2px_0_#030712] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-all disabled:opacity-50";

export default function PromoPage() {
  const { user, data, loading, error, refresh, showToast } = useWarvis();
  const [tab, setTab] = useState<"semua" | "expiry" | "slow">("semua");
  const [sortAsc, setSortAsc] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingPromoConfirm, setPendingPromoConfirm] = useState<{
    batchId: string;
    productName: string;
    batchCode: string;
    action: "tarik_rak" | "abaikan" | "setujui";
    discountPct?: number;
    qtyLabel?: string;
  } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiMap, setAiMap] = useState<Record<string, AiSuggestion>>({});
  const [editing, setEditing] = useState<{
    batchId: string;
    name: string;
    batchCode: string;
    sellPrice: number;
    hpp: number;
    discountPct: number;
  } | null>(null);

  const minMarginPct = data.settings?.minMarginPct ?? 5;

  const activeProducts = useMemo(
    () => data.products.filter((p) => p.active !== false),
    [data.products]
  );

  const expiryCards = useMemo(() => {
    const list = data.batches
      .map((b) => {
        const prod = activeProducts.find((p) => p.id === b.productId);
        const left = daysUntil(b.expiryDate);
        if (
          !prod ||
          b.qty <= 0 ||
          b.status === "tarik_rak" ||
          left === null ||
          left > 30
        ) {
          return null;
        }

        const isExpired = left <= 0;
        const proposal = calculatePromoProposal(
          prod.sellPrice,
          prod.hpp,
          left,
          minMarginPct
        );
        const ai = aiMap[b.id];
        const isPromoActive = !isExpired && b.status === "promo_aktif";
        const isSkipped = !isExpired && b.status === "diabaikan";

        const finalPromoPrice = isExpired
          ? prod.sellPrice
          : isPromoActive
          ? Math.round(b.promoPrice ?? proposal.promoPrice)
          : !isSkipped && ai
          ? Math.round(ai.promoPrice)
          : Math.round(b.promoPrice ?? proposal.promoPrice);

        // Always derive displayed discount % from actual sellPrice vs promoPrice; floor when clamped to margin floor
        const floorPrice = Math.ceil(prod.hpp * (1 + minMarginPct / 100));
        const isAtFloor = finalPromoPrice <= floorPrice;
        const actualDiscountPct =
          isExpired
            ? 0
            : prod.sellPrice > 0
            ? Math.max(
                0,
                isAtFloor
                  ? Math.floor(((prod.sellPrice - finalPromoPrice) / prod.sellPrice) * 100)
                  : Math.round(((prod.sellPrice - finalPromoPrice) / prod.sellPrice) * 100)
              )
            : 0;

        return {
          batch: b,
          product: prod,
          daysLeft: left,
          isExpired,
          discountPct: actualDiscountPct,
          promoPrice: finalPromoPrice,
          strategy: isExpired ? ("tarik_rak" as Strategy) : isSkipped ? undefined : ai?.strategy,
          isSkipped,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    return list.sort((a, b) => {
      if (a.isExpired !== b.isExpired) return a.isExpired ? -1 : 1;
      return sortAsc ? a.daysLeft - b.daysLeft : b.daysLeft - a.daysLeft;
    });
  }, [data.batches, activeProducts, minMarginPct, sortAsc, aiMap]);

  const expiryProductIds = useMemo(
    () => new Set(expiryCards.map((c) => c.product.id)),
    [expiryCards]
  );

  const slowCards = useMemo(
    () =>
      activeProducts.filter(
        (p) => !expiryProductIds.has(p.id) && p.soldLast7d <= 3 && p.totalStock >= 10
      ),
    [activeProducts, expiryProductIds]
  );

  const handleAskAi = React.useCallback(async () => {
    setAiLoading(true);
    try {
      const res = await fetchWithTimeout(
        "/api/promo/suggest",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ minMarginPct }),
        },
        25_000
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Belum bisa memuat saran promo");

      const nextMap: Record<string, AiSuggestion> = {};
      for (const item of json.suggestions || []) {
        nextMap[item.batchId] = item;
      }
      setAiMap(nextMap);
      showToast("Saran promo diperbarui.", "success");
    } catch (e) {
      showToast(
        e instanceof Error ? e.message : "Terjadi kendala saat menghitung promo",
        "error"
      );
    } finally {
      setAiLoading(false);
    }
  }, [minMarginPct, showToast]);

  useEffect(() => {
    const checkVoice = (detail: { type?: string; command?: string } | null) => {
      if (
        detail?.type === "promo" &&
        detail?.command === "suggest" &&
        user.role === "owner"
      ) {
        void handleAskAi();
      }
    };
    try {
      const raw = window.sessionStorage.getItem("warvis-voice-action");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.type === "promo") {
          window.sessionStorage.removeItem("warvis-voice-action");
          checkVoice(parsed);
        }
      }
    } catch {
      // ignore
    }
    const onVoice = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail?.type === "promo") {
        window.sessionStorage.removeItem("warvis-voice-action");
        checkVoice(detail);
      }
    };
    window.addEventListener("warvis-voice-action", onVoice);
    return () => window.removeEventListener("warvis-voice-action", onVoice);
  }, [handleAskAi, user.role]);

  useEffect(() => {
    if (!editing) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && busyId !== editing.batchId) {
        event.preventDefault();
        setEditing(null);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [editing, busyId]);

  const handlePromoAction = async (
    batchId: string,
    decision: "setujui" | "ubah" | "abaikan" | "tarik_rak",
    discountPct?: number
  ) => {
    if (busyId) return;
    setBusyId(batchId);
    try {
      const res = await fetchWithTimeout(
        "/api/promo/decide",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            batchId,
            decision,
            discountPct,
            minMarginPct,
            actor: data.settings?.ownerName || "Pemilik Toko",
          }),
        },
        20_000
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Belum bisa memproses promo");
      showToast(json.message, decision === "abaikan" ? "info" : "success");
      setEditing(null);
      await refresh();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Terjadi kesalahan", "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex flex-col gap-5 pb-10">
      <PageHeader
        title="Promo & Kedaluwarsa"
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            {user.role === "owner" && !loading && expiryCards.length > 0 && (
              <button
                type="button"
                disabled={aiLoading}
                onClick={handleAskAi}
                className={`inline-flex min-h-10 items-center gap-1.5 px-4 py-2 font-headline text-[13px] ${PRIMARY_BTN}`}
              >
                <MaterialIcon
                  name={aiLoading ? "progress_activity" : "tune"}
                  className={`material-symbols-outlined text-[16px] ${aiLoading ? "animate-spin" : ""}`}
                />
                <span>{aiLoading ? "Menghitung..." : "Hitung ulang promo"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSortAsc((s) => !s)}
              className={`inline-flex min-h-10 items-center gap-1.5 px-4 py-2 font-headline text-[13px] ${SECONDARY_BTN}`}
            >
              <MaterialIcon name="sort" className={`material-symbols-outlined text-[16px] transition-transform ${
                  sortAsc ? "scale-y-[-1]" : ""
                }`} />
              <span>{sortAsc ? "EXP terdekat" : "EXP terlama"}</span>
            </button>
          </div>
        }
      />

      {/* Filter Bar + Margin Badge */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1.5 p-1 bg-light-surface-container-low border-2 border-light-primary rounded-md pixel-shadow-sm">
          <button
            type="button"
            onClick={() => setTab("semua")}
            className={`min-h-8 px-3 py-1 rounded-sm font-mono text-[11px] font-bold transition-all ${
              tab === "semua"
                ? "bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary shadow-[2px_2px_0_#00142F]"
                : "bg-transparent text-light-primary border-2 border-transparent hover:bg-white/70"
            }`}
          >
            Semua ({loading ? "…" : <span className="font-mono tabular-nums">{expiryCards.length + slowCards.length}</span>})
          </button>
          <button
            type="button"
            onClick={() => setTab("expiry")}
            className={`min-h-8 px-3 py-1 rounded-sm font-mono text-[11px] font-bold transition-all ${
              tab === "expiry"
                ? "bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary shadow-[2px_2px_0_#00142F]"
                : "bg-transparent text-light-primary border-2 border-transparent hover:bg-white/70"
            }`}
          >
            Mendekati EXP ({loading ? "…" : <span className="font-mono tabular-nums">{expiryCards.length}</span>})
          </button>
          <button
            type="button"
            onClick={() => setTab("slow")}
            className={`min-h-8 px-3 py-1 rounded-sm font-mono text-[11px] font-bold transition-all ${
              tab === "slow"
                ? "bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary shadow-[2px_2px_0_#00142F]"
                : "bg-transparent text-light-primary border-2 border-transparent hover:bg-white/70"
            }`}
          >
            Sepi Peminat ({loading ? "…" : <span className="font-mono tabular-nums">{slowCards.length}</span>})
          </button>
        </div>

        <span className="inline-flex items-center px-3 py-1.5 bg-white dark:bg-slate-800 text-light-primary dark:text-slate-200 border-2 border-light-primary dark:border-slate-500 rounded-md font-mono text-[11px] font-bold tabular-nums pixel-shadow-sm shrink-0">
          Margin min {minMarginPct}%
        </span>
      </div>

      {loading ? (
        <div className="flex flex-col gap-5" aria-busy="true" aria-label="Memuat data promo">
          <div className="h-5 w-52 bg-slate-200 dark:bg-slate-700 rounded-sm animate-pulse" />
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className={`${NEO_CARD} border-t-[4px] border-t-slate-300 dark:border-t-slate-600 p-4 flex flex-col gap-4 animate-pulse`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="h-6 w-28 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                  <div className="h-4 w-14 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                </div>
                <div className="h-6 w-3/4 bg-slate-300 dark:bg-slate-600 rounded-sm" />
                <div className="flex items-baseline gap-2">
                  <div className="h-8 w-28 bg-slate-300 dark:bg-slate-600 rounded-sm" />
                  <div className="h-4 w-16 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                </div>
                <div className="h-4 w-full bg-slate-200 dark:bg-slate-700 rounded-sm" />
                <div className="pt-3 border-t border-slate-200 dark:border-slate-700 flex items-center justify-end gap-2">
                  <div className="h-8 w-16 bg-slate-200 dark:bg-slate-700 rounded-md" />
                  <div className="h-8 w-20 bg-slate-300 dark:bg-slate-600 rounded-md" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : error ? (
        <div className={`${NEO_CARD} p-8 text-center flex flex-col items-center gap-3`}>
          <MaterialIcon name="error" className="material-symbols-outlined text-[32px] text-light-error" />
          <p className="font-headline text-[16px] font-bold text-[#09111F] dark:text-slate-100">
            Gagal memuat data promo
          </p>
          <p className="font-body text-[13px] text-slate-600 dark:text-slate-400">{error}</p>
          <button
            type="button"
            onClick={() => void refresh()}
            className={`px-4 py-2 font-headline text-[13px] ${SECONDARY_BTN}`}
          >
            Coba lagi
          </button>
        </div>
      ) : (
        <>
      {(tab === "semua" || tab === "expiry") && (
        <div className="flex flex-col gap-3">
          {tab === "semua" && (
            <h2 className="font-headline text-[15px] font-bold text-[#09111F] dark:text-slate-100 tracking-tight">
              Mendekati Kedaluwarsa ({expiryCards.length})
            </h2>
          )}
          {expiryCards.length === 0 ? (
            <div className={`${NEO_CARD} p-8 text-center flex flex-col items-center gap-3`}>
              <p className="font-headline text-[15px] font-semibold text-[#09111F] dark:text-slate-100">
                Tidak ada batch mendekati kedaluwarsa dalam 30 hari ke depan.
              </p>
              <Link
                href="/barang-stok"
                className={`inline-flex items-center px-4 py-2 font-headline text-[13px] ${SECONDARY_BTN}`}
              >
                Cek Stok & Tanggal EXP
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {expiryCards.map(
                ({ batch, product, daysLeft, discountPct, promoPrice, strategy, isSkipped }) => {
                  const isActive = batch.status === "promo_aktif";
                  const showPrice =
                    strategy !== "tahan_harga" && strategy !== "tarik_rak";
                  return (
                    <article
                      key={batch.id}
                      className={`${NEO_CARD} border-t-[4px] ${
                        isActive
                          ? "border-t-emerald-600"
                          : isSkipped
                          ? "border-t-slate-500"
                          : daysLeft <= 7
                          ? "border-t-red-600"
                          : "border-t-amber-500"
                      } p-4 flex flex-col justify-between gap-4 transition-colors`}
                    >
                      <div className="flex flex-col gap-3">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 border-2 border-light-primary rounded-sm font-mono text-[11px] font-bold tabular-nums shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] ${
                              isActive
                                ? "bg-[#4ADE80] text-[#00142F]"
                                : isSkipped
                                ? "bg-[#E2E8F0] dark:bg-slate-700 text-[#00142F] dark:text-slate-100"
                                : daysLeft <= 0
                                ? "bg-[#DC2626] text-white"
                                : daysLeft <= 7
                                ? "bg-[#FF6B6B] text-[#00142F]"
                                : "bg-[#FDBA74] text-[#00142F]"
                            }`}
                          >
                            {isActive
                              ? `Promo aktif · Sisa ${daysLeft} hari`
                              : isSkipped
                              ? `Promo Dilewati · Sisa ${daysLeft} hari`
                              : daysLeft <= 0
                              ? "LEWAT EXP"
                              : `Sisa ${daysLeft} hari`}
                          </span>
                          <span className="font-mono text-[12px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                            {batch.qty} {product.unit}
                          </span>
                        </div>

                        <h2 className="font-bold tracking-tight text-lg text-[#09111F] dark:text-slate-50 leading-snug">
                          {product.name}
                        </h2>

                        {aiLoading ? (
                          <div className="flex flex-wrap items-center gap-2 h-8 animate-pulse">
                            <div className="h-7 w-28 bg-slate-300 dark:bg-slate-600 rounded-sm" />
                            <div className="h-4 w-20 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                            <div className="h-5 w-12 bg-[#FFD028]/60 rounded-sm" />
                          </div>
                        ) : showPrice ? (
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span className="font-mono text-2xl font-extrabold tabular-nums text-[#09111F] dark:text-white tracking-tight">
                              {formatRupiah(promoPrice)}
                            </span>
                            <span className="text-sm text-slate-400 line-through font-mono tabular-nums">
                              {formatRupiah(product.sellPrice)}
                            </span>
                            <span className="px-1.5 py-0.5 bg-[#FFD028] text-[#09111F] rounded-sm font-mono text-[11px] font-bold tabular-nums self-center">
                              -{discountPct}%
                            </span>
                          </div>
                        ) : (
                          strategy && (
                            <span className="w-fit px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-sm font-body text-[12px] font-medium">
                              {STRATEGY_LABEL[strategy]}
                            </span>
                          )
                        )}

                        {aiLoading ? (
                          <div className="h-4 w-3/4 bg-slate-200 dark:bg-slate-700 rounded-sm animate-pulse" />
                        ) : (
                          <p className="font-body text-[12px] text-slate-600 dark:text-slate-400 leading-snug">
                            {isActive
                              ? `Aktif di kasir, pembeli hemat ${formatRupiah(Math.max(0, product.sellPrice - promoPrice))}/${product.unit}.`
                              : isSkipped
                              ? `Promo batch ${batch.batchCode} dilewati, tapi stok tetap mendekati EXP. Bisa diaktifkan kembali kapan saja.`
                              : daysLeft <= 0
                              ? "Lewat EXP, segera tarik batch ini dari rak."
                              : showPrice && discountPct > 0
                              ? promoPrice >= product.hpp
                                ? `Diskon aman, tetap untung ${formatRupiah(promoPrice - product.hpp)}/${product.unit}.`
                                : "Jual cepat untuk menekan risiko rugi kedaluwarsa."
                              : `Pantau stok ${batch.qty} ${product.unit} hingga mendekati EXP.`}
                          </p>
                        )}
                      </div>

                      {user.role === "owner" ? (
                        <div className="pt-3 border-t border-slate-200 dark:border-slate-700 flex items-center gap-2">
                          {daysLeft <= 0 ? (
                            <button
                              type="button"
                              disabled={busyId === batch.id}
                              onClick={() =>
                                setPendingPromoConfirm({
                                  batchId: batch.id,
                                  productName: product.name,
                                  batchCode: batch.batchCode,
                                  action: "tarik_rak",
                                  qtyLabel: `${batch.qty} ${product.unit}`,
                                })
                              }
                              className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#DC2626] text-white border-2 border-[#00142F] rounded-md font-headline text-[12px] font-extrabold shadow-[2px_2px_0_#00142F] hover:bg-[#B91C1C] cursor-pointer disabled:opacity-60"
                            >
                              {busyId === batch.id && (
                                <MaterialIcon name="progress_activity" className="material-symbols-outlined text-[14px] animate-spin" />
                              )}
                              <span>{busyId === batch.id ? "Menarik..." : `Tarik dari Rak (${batch.qty} ${product.unit})`}</span>
                            </button>
                          ) : (
                            <>
                              {!isSkipped && (
                                <button
                                  type="button"
                                  disabled={busyId === batch.id}
                                  onClick={() =>
                                    setPendingPromoConfirm({
                                      batchId: batch.id,
                                      productName: product.name,
                                      batchCode: batch.batchCode,
                                      action: "abaikan",
                                    })
                                  }
                                  className={`mr-auto inline-flex items-center gap-1 px-3 py-1.5 text-[12px] font-bold ${SECONDARY_BTN}`}
                                >
                                  {busyId === batch.id ? (
                                    <MaterialIcon name="progress_activity" className="material-symbols-outlined text-[14px] animate-spin" />
                                  ) : null}
                                  <span>Lewati</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busyId === batch.id}
                                onClick={() =>
                                  setEditing({
                                    batchId: batch.id,
                                    name: product.name,
                                    batchCode: batch.batchCode,
                                    sellPrice: product.sellPrice,
                                    hpp: product.hpp,
                                    discountPct: discountPct > 0 ? discountPct : 10,
                                  })
                                }
                                className={`${isSkipped ? "mr-auto " : ""}px-3 py-1.5 font-headline text-[12px] ${SECONDARY_BTN}`}
                              >
                                Ubah %
                              </button>
                              {isActive ? (
                                <span className="inline-flex items-center px-3 py-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800 rounded-md font-headline text-[12px] font-semibold select-none">
                                  Aktif di kasir
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={busyId === batch.id || (!isSkipped && discountPct === 0)}
                                  onClick={() =>
                                    setPendingPromoConfirm({
                                      batchId: batch.id,
                                      productName: product.name,
                                      batchCode: batch.batchCode,
                                      action: "setujui",
                                      discountPct: discountPct > 0 ? discountPct : 10,
                                    })
                                  }
                                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 font-headline text-[12px] ${PRIMARY_BTN}`}
                                >
                                  {busyId === batch.id && (
                                    <MaterialIcon name="progress_activity" className="material-symbols-outlined text-[14px] animate-spin" />
                                  )}
                                  <span>
                                    {busyId === batch.id
                                      ? "Menyimpan..."
                                      : isSkipped
                                      ? "Aktifkan Promo"
                                      : discountPct === 0
                                      ? "Tanpa diskon"
                                      : "Setujui"}
                                  </span>
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      ) : (
                        <p className="pt-3 border-t border-slate-100 dark:border-slate-800 font-body text-[12px] text-slate-500 dark:text-slate-400">
                          Hanya pemilik toko yang dapat mengatur promo.
                        </p>
                      )}
                    </article>
                  );
                }
              )}
            </div>
          )}
        </div>
      )}

      {(tab === "semua" || tab === "slow") && (
        <div className="flex flex-col gap-3">
          {tab === "semua" && (
            <h2 className="font-headline text-[15px] font-bold text-[#09111F] dark:text-slate-100 tracking-tight">
              Sepi Peminat ({slowCards.length})
            </h2>
          )}
          {slowCards.length === 0 ? (
            <div className={`${NEO_CARD} p-8 text-center flex flex-col items-center gap-3`}>
              <p className="font-headline text-[15px] font-semibold text-[#09111F] dark:text-slate-100">
                Belum ada barang yang sepi peminat.
              </p>
              <Link
                href="/laporan"
                className={`inline-flex items-center px-4 py-2 font-headline text-[13px] ${SECONDARY_BTN}`}
              >
                Lihat Laporan Penjualan
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {slowCards.map((p) => (
                <article
                  key={p.id}
                  className={`${NEO_CARD} border-t-[4px] border-t-[#09111F] dark:border-t-[#FFD028] p-4 flex flex-col justify-between gap-3`}
                >
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center px-2.5 py-1 border-2 border-light-primary rounded-sm font-mono text-[11px] font-bold tabular-nums shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] bg-[#CBD5E1] text-[#00142F]">
                        Sepi peminat
                      </span>
                      <span className="font-mono text-[12px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                        {p.soldLast7d} terjual / 7 hr
                      </span>
                    </div>
                    <h2 className="font-bold tracking-tight text-lg text-[#09111F] dark:text-slate-50 leading-snug">
                      {p.name}
                    </h2>
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 text-[13px]">
                    <span className="text-slate-500 dark:text-slate-400">
                      Stok{" "}
                      <strong className="font-mono tabular-nums text-[#09111F] dark:text-slate-100">
                        {p.totalStock} {p.unit}
                      </strong>
                    </span>
                    <span className="font-mono font-bold text-[#09111F] dark:text-white tabular-nums">
                      {formatRupiah(p.totalStock * p.hpp)}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
        </>
      )}

      {/* Modal Ubah % Diskon */}
      {editing && user.role === "owner" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Atur Diskon ${editing.name}`}
          className="fixed inset-0 z-[100] bg-black/65 dark:bg-black/75 flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && busyId !== editing.batchId) setEditing(null);
          }}
        >
          <div className="bg-[var(--bg-surface)] border-2 border-[#00142F] dark:border-slate-500 rounded-sm max-w-sm w-full shadow-[6px_6px_0_#00142F] dark:shadow-[6px_6px_0_#030712] overflow-hidden flex flex-col">
            <div className="px-4 py-3.5 bg-[#00142F] dark:bg-[#060C18] text-white border-b-2 border-[#00142F] dark:border-slate-500 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <span className="inline-block px-2 py-0.5 bg-[#FDCC22] text-[#00142F] border-2 border-black rounded-sm font-mono text-[10px] font-extrabold uppercase tracking-[0.06em] shadow-[2px_2px_0_#000000] mb-1.5">
                  Atur Diskon
                </span>
                <h2 className="font-headline text-[16px] font-extrabold text-white truncate">
                  {editing.name}
                </h2>
                <p className="font-mono text-[11px] text-slate-300 mt-0.5">
                  Batch {editing.batchCode}
                </p>
              </div>
              <button
                type="button"
                disabled={busyId === editing.batchId}
                onClick={() => setEditing(null)}
                aria-label="Tutup"
                className="w-9 h-9 shrink-0 inline-flex items-center justify-center bg-white text-[#00142F] border-2 border-black rounded-sm font-mono text-[16px] font-extrabold shadow-[2px_2px_0_#000000] hover:bg-[#FDCC22] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer disabled:opacity-60"
              >
                ×
              </button>
            </div>

            <div className="p-4 flex flex-col gap-3.5">
              {(() => {
                const floor = Math.ceil(editing.hpp * (1 + minMarginPct / 100));
                const maxSafePct =
                  editing.sellPrice > 0
                    ? Math.max(1, Math.min(70, Math.floor(((editing.sellPrice - floor) / editing.sellPrice) * 100)))
                    : 1;
                const effectivePct = Math.min(editing.discountPct, maxSafePct);
                const raw = editing.sellPrice * (1 - effectivePct / 100);
                const marginClamped = raw < floor;
                const final = Math.round(Math.max(raw, floor));
                const actualPct =
                  editing.sellPrice > 0
                    ? Math.max(
                        0,
                        marginClamped
                          ? Math.floor(((editing.sellPrice - final) / editing.sellPrice) * 100)
                          : Math.round(((editing.sellPrice - final) / editing.sellPrice) * 100)
                      )
                    : 0;
                return (
                  <>
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label className="font-mono text-[11px] font-bold uppercase tracking-[0.05em] text-[#00142F] dark:text-slate-200">
                          Persentase diskon (%)
                        </label>
                        <span className="font-mono text-[10px] font-bold text-[#B45309] dark:text-[#FDCC22]">
                          Maks aman: {maxSafePct}%
                        </span>
                      </div>
                      <div className="flex items-center gap-2 px-3 py-2 bg-white dark:bg-[#0B1120] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] focus-within:ring-2 focus-within:ring-[#FDCC22]">
                        <input
                          type="number"
                          min={1}
                          max={maxSafePct}
                          value={effectivePct}
                          onChange={(e) => {
                            const nextVal = Math.max(1, Math.min(maxSafePct, Number(e.target.value) || 1));
                            setEditing({ ...editing, discountPct: nextVal });
                          }}
                          className="w-full min-w-0 bg-transparent font-mono text-[18px] font-extrabold tabular-nums text-[#00142F] dark:text-white outline-none"
                        />
                        <span className="font-mono text-[14px] font-extrabold text-[#00142F] dark:text-[#FDCC22] shrink-0">
                          %
                        </span>
                      </div>
                    </div>

                    <div className="px-3.5 py-2.5 bg-[#FEF9C3] dark:bg-[#162744] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-[10px] font-bold uppercase text-[#00142F]/75 dark:text-slate-300 block">
                          Harga baru (-{actualPct}%)
                        </span>
                        {editing.discountPct > maxSafePct && (
                          <span className="font-mono text-[10px] font-bold text-[#B45309] dark:text-[#FDCC22]">
                            Dibatasi agar untung min {minMarginPct}% tetap aman
                          </span>
                        )}
                      </div>
                      <strong className="font-mono text-[17px] font-extrabold text-[#00142F] dark:text-[#FDCC22] tabular-nums">
                        {formatRupiah(final)}
                      </strong>
                    </div>
                  </>
                );
              })()}
            </div>

            <div className="px-4 py-3 border-t-2 border-[#00142F] dark:border-slate-500 bg-light-surface-container-low/60 dark:bg-[#0B1120]/40 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={busyId === editing.batchId}
                onClick={() => setEditing(null)}
                className="px-4 py-2 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#00142F] hover:bg-[#FEF9C3] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer disabled:opacity-60"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busyId === editing.batchId}
                onClick={() =>
                  handlePromoAction(editing.batchId, "ubah", editing.discountPct)
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-extrabold shadow-[3px_3px_0_#00142F] hover:brightness-95 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer disabled:opacity-60"
              >
                {busyId === editing.batchId && (
                  <MaterialIcon name="progress_activity" className="material-symbols-outlined text-[14px] animate-spin" />
                )}
                <span>{busyId === editing.batchId ? "Menyimpan..." : "Simpan diskon"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(pendingPromoConfirm)}
        onClose={() => setPendingPromoConfirm(null)}
        title={
          pendingPromoConfirm?.action === "tarik_rak"
            ? "Tarik Batch dari Rak?"
            : pendingPromoConfirm?.action === "setujui"
            ? "Setujui & Aktifkan Promo?"
            : "Lewati Saran Promo?"
        }
        description={
          pendingPromoConfirm?.action === "tarik_rak"
            ? "Batch ini akan dinonaktifkan dari kasir dan dicatat sebagai penarikan dari rak."
            : pendingPromoConfirm?.action === "setujui"
            ? "Harga promo akan langsung aktif di kasir untuk batch ini."
            : "Saran promo untuk batch ini akan ditandai dilewati."
        }
        className="sm:max-w-md"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setPendingPromoConfirm(null)}
              className="px-4 py-2 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#00142F] hover:bg-[#FEF9C3] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => {
                if (pendingPromoConfirm) {
                  const ctx = pendingPromoConfirm;
                  setPendingPromoConfirm(null);
                  void handlePromoAction(ctx.batchId, ctx.action, ctx.discountPct);
                }
              }}
              className={`px-4 py-2 border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-extrabold shadow-[3px_3px_0_#00142F] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer ${
                pendingPromoConfirm?.action === "tarik_rak"
                  ? "bg-[#DC2626] text-white hover:bg-[#B91C1C]"
                  : "bg-[#FDCC22] text-[#00142F] hover:brightness-95"
              }`}
            >
              {pendingPromoConfirm?.action === "tarik_rak"
                ? "Ya, Tarik dari Rak"
                : pendingPromoConfirm?.action === "setujui"
                ? "Ya, Setujui Promo"
                : "Ya, Lewati"}
            </button>
          </div>
        }
      >
        {pendingPromoConfirm && (
          <div className="p-3 bg-[#F8FAFC] dark:bg-[#0B1120] border-2 border-[#00142F] rounded-sm shadow-[3px_3px_0_#00142F] font-mono text-[12px] flex flex-col gap-1.5">
            <span
              className={`w-fit px-2 py-0.5 border-2 border-[#00142F] rounded-sm text-[10px] font-extrabold uppercase ${
                pendingPromoConfirm.action === "tarik_rak"
                  ? "bg-[#DC2626] text-white"
                  : pendingPromoConfirm.action === "setujui"
                  ? "bg-[#4ADE80] text-[#00142F]"
                  : "bg-[#FDCC22] text-[#00142F]"
              }`}
            >
              {pendingPromoConfirm.action === "tarik_rak"
                ? "Tarik dari Rak"
                : pendingPromoConfirm.action === "setujui"
                ? `Setujui Diskon ${pendingPromoConfirm.discountPct ?? 10}%`
                : "Lewati Promo"}
            </span>
            <strong className="text-[#00142F] dark:text-white">{pendingPromoConfirm.productName}</strong>
            <span className="text-slate-600 dark:text-slate-400">
              Batch {pendingPromoConfirm.batchCode}
              {pendingPromoConfirm.qtyLabel ? ` · ${pendingPromoConfirm.qtyLabel}` : ""}
            </span>
          </div>
        )}
      </Modal>
    </div>
  );
}
