"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useWarvis } from "@/components/WarvisProvider";
import { formatRupiah, daysUntil, calculatePromoProposal } from "@/lib/utils";
import { PageHeader } from "@/components/ui";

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
  const { user, data, refresh, showToast } = useWarvis();
  const [tab, setTab] = useState<"semua" | "expiry" | "slow">("expiry");
  const [sortAsc, setSortAsc] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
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

  const expiryCards = useMemo(() => {
    const list = data.batches
      .map((b) => {
        const prod = data.products.find((p) => p.id === b.productId);
        const left = daysUntil(b.expiryDate);
        if (
          !prod ||
          b.qty <= 0 ||
          left === null ||
          left > 30 ||
          left <= 0 ||
          b.status === "diabaikan"
        ) {
          return null;
        }

        const proposal = calculatePromoProposal(
          prod.sellPrice,
          prod.hpp,
          left,
          minMarginPct
        );
        const ai = aiMap[b.id];
        const isPromoActive = b.status === "promo_aktif";

        const labelMatch = b.promoLabel?.match(/(\d+)%/);
        const currentDiscountPct = isPromoActive
          ? labelMatch
            ? Number(labelMatch[1])
            : proposal.discountPct
          : ai
          ? ai.discountPct
          : labelMatch
          ? Number(labelMatch[1])
          : proposal.discountPct;

        const finalPromoPrice = isPromoActive
          ? b.promoPrice ?? proposal.promoPrice
          : ai
          ? ai.promoPrice
          : b.promoPrice ?? proposal.promoPrice;

        return {
          batch: b,
          product: prod,
          daysLeft: left,
          discountPct: currentDiscountPct,
          promoPrice: finalPromoPrice,
          strategy: ai?.strategy,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    return list.sort((a, b) =>
      sortAsc ? a.daysLeft - b.daysLeft : b.daysLeft - a.daysLeft
    );
  }, [data.batches, data.products, minMarginPct, sortAsc, aiMap]);

  const slowCards = useMemo(
    () => data.products.filter((p) => p.soldLast7d <= 3 && p.totalStock >= 10),
    [data.products]
  );

  const handleAskAi = React.useCallback(async () => {
    setAiLoading(true);
    try {
      const res = await fetch("/api/promo/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ minMarginPct }),
      });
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

  const handlePromoAction = async (
    batchId: string,
    decision: "setujui" | "ubah" | "abaikan",
    discountPct?: number
  ) => {
    setBusyId(batchId);
    try {
      const res = await fetch("/api/promo/decide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batchId,
          decision,
          discountPct,
          minMarginPct,
          actor: data.settings?.ownerName || "Pemilik Toko",
        }),
      });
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
            {user.role === "owner" && expiryCards.length > 0 && (
              <button
                type="button"
                disabled={aiLoading}
                onClick={handleAskAi}
                className={`inline-flex min-h-10 items-center gap-1.5 px-4 py-2 font-headline text-[13px] ${PRIMARY_BTN}`}
              >
                <span className="material-symbols-outlined text-[16px]">tune</span>
                <span>{aiLoading ? "Menghitung..." : "Hitung ulang promo"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSortAsc((s) => !s)}
              className={`inline-flex min-h-10 items-center gap-1.5 px-4 py-2 font-headline text-[13px] ${SECONDARY_BTN}`}
            >
              <span className="material-symbols-outlined text-[16px]">sort</span>
              <span>{sortAsc ? "EXP terdekat" : "EXP terlama"}</span>
            </button>
          </div>
        }
      />

      {/* Filter Bar + Margin Badge */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("expiry")}
            className={`min-h-9 px-3.5 py-1.5 rounded-md border-2 font-headline text-[13px] font-bold transition-colors ${
              tab === "expiry"
                ? "bg-[#09111F] text-white dark:bg-[#FFD028] dark:text-[#09111F] border-[#09111F] dark:border-[#FFD028]"
                : "bg-white dark:bg-[var(--bg-surface)] text-[#09111F] dark:text-slate-200 border-[#09111F] dark:border-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800/70"
            }`}
          >
            Mendekati EXP (<span className="font-mono tabular-nums">{expiryCards.length}</span>)
          </button>
          <button
            type="button"
            onClick={() => setTab("slow")}
            className={`min-h-9 px-3.5 py-1.5 rounded-md border-2 font-headline text-[13px] font-bold transition-colors ${
              tab === "slow"
                ? "bg-[#09111F] text-white dark:bg-[#FFD028] dark:text-[#09111F] border-[#09111F] dark:border-[#FFD028]"
                : "bg-white dark:bg-[var(--bg-surface)] text-[#09111F] dark:text-slate-200 border-[#09111F] dark:border-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800/70"
            }`}
          >
            Sepi Peminat (<span className="font-mono tabular-nums">{slowCards.length}</span>)
          </button>
          <button
            type="button"
            onClick={() => setTab("semua")}
            className={`min-h-9 px-3.5 py-1.5 rounded-md border-2 font-headline text-[13px] font-bold transition-colors ${
              tab === "semua"
                ? "bg-[#09111F] text-white dark:bg-[#FFD028] dark:text-[#09111F] border-[#09111F] dark:border-[#FFD028]"
                : "bg-white dark:bg-[var(--bg-surface)] text-[#09111F] dark:text-slate-200 border-[#09111F] dark:border-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800/70"
            }`}
          >
            Semua (<span className="font-mono tabular-nums">{expiryCards.length + slowCards.length}</span>)
          </button>
        </div>

        <span className="inline-flex items-center px-2.5 py-1 bg-slate-100 dark:bg-slate-800 text-[#09111F] dark:text-slate-200 border-2 border-[#09111F] dark:border-slate-500 rounded-md font-mono text-[12px] font-bold tabular-nums shrink-0">
          Margin min {minMarginPct}%
        </span>
      </div>

      {(tab === "semua" || tab === "expiry") &&
        (expiryCards.length === 0 ? (
          tab === "expiry" && (
            <div className={`${NEO_CARD} p-8 text-center`}>
              <p className="font-headline text-[15px] font-semibold text-[#09111F] dark:text-slate-100">
                Semua aman, belum ada barang yang mendekati kedaluwarsa.
              </p>
            </div>
          )
        ) : (
          <div className="flex flex-col gap-3">
            {tab === "semua" && (
              <h2 className="font-headline text-[15px] font-bold text-[#09111F] dark:text-slate-100 tracking-tight">
                Mendekati Kedaluwarsa ({expiryCards.length})
              </h2>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {expiryCards.map(
                ({ batch, product, daysLeft, discountPct, promoPrice, strategy }) => {
                  const isActive = batch.status === "promo_aktif";
                  const showPrice =
                    strategy !== "tahan_harga" && strategy !== "tarik_rak";
                  return (
                    <article
                      key={batch.id}
                      className={`${NEO_CARD} border-t-[4px] ${
                        isActive
                          ? "border-t-emerald-600"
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
                                : daysLeft <= 0
                                ? "bg-[#DC2626] text-white"
                                : daysLeft <= 7
                                ? "bg-[#FF6B6B] text-[#00142F]"
                                : "bg-[#FDBA74] text-[#00142F]"
                            }`}
                          >
                            {isActive ? "Promo aktif" : `Sisa ${daysLeft} hari`}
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
                          <button
                            type="button"
                            disabled={busyId === batch.id}
                            onClick={() => handlePromoAction(batch.id, "abaikan")}
                            className={`mr-auto px-3 py-1.5 text-[12px] font-bold ${SECONDARY_BTN}`}
                          >
                            Lewati
                          </button>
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
                            className={`px-3 py-1.5 font-headline text-[12px] ${SECONDARY_BTN}`}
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
                              disabled={busyId === batch.id || discountPct === 0}
                              onClick={() =>
                                handlePromoAction(batch.id, "setujui", discountPct)
                              }
                              className={`px-3.5 py-1.5 font-headline text-[12px] ${PRIMARY_BTN}`}
                            >
                              {busyId === batch.id
                                ? "Menyimpan..."
                                : discountPct === 0
                                ? "Tanpa diskon"
                                : "Setujui"}
                            </button>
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
          </div>
        ))}

      {(tab === "semua" || tab === "slow") && (
        <div className="flex flex-col gap-3">
          {tab === "semua" && (
            <h2 className="font-headline text-[15px] font-bold text-[#09111F] dark:text-slate-100 tracking-tight">
              Sepi Peminat ({slowCards.length})
            </h2>
          )}
          {slowCards.length === 0 ? (
            tab === "slow" && (
              <div className={`${NEO_CARD} p-8 text-center`}>
                <p className="font-headline text-[15px] font-semibold text-[#09111F] dark:text-slate-100">
                  Belum ada barang yang sepi peminat.
                </p>
              </div>
            )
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

      {/* Modal Ubah % Diskon */}
      {editing && user.role === "owner" && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[var(--bg-surface)] border-2 border-[#09111F] dark:border-slate-500 rounded-lg p-5 max-w-sm w-full shadow-[4px_4px_0_#09111F] flex flex-col gap-4">
            <div>
              <h2 className="font-headline text-[18px] font-bold text-[#09111F] dark:text-white tracking-tight">
                Atur Diskon — {editing.name}
              </h2>
              <p className="font-mono text-[12px] text-slate-500 dark:text-slate-400 mt-0.5">
                Batch {editing.batchCode}
              </p>
            </div>
            <div>
              <label className="font-headline text-[13px] font-semibold block mb-1.5 text-[#09111F] dark:text-slate-100">
                Persentase diskon (%)
              </label>
              <input
                type="number"
                min={1}
                max={70}
                value={editing.discountPct}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    discountPct: Math.max(
                      1,
                      Math.min(70, Number(e.target.value) || 1)
                    ),
                  })
                }
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-[var(--bg-surface)] font-mono text-[16px] font-bold tabular-nums text-[#09111F] dark:text-white"
              />
              {(() => {
                const raw = editing.sellPrice * (1 - editing.discountPct / 100);
                const floor = editing.hpp * (1 + minMarginPct / 100);
                const final = Math.round(Math.max(raw, floor));
                return (
                  <p className="font-body text-[13px] mt-2 text-slate-500 dark:text-slate-400">
                    Harga baru:{" "}
                    <strong className="font-mono font-bold text-[#09111F] dark:text-white tabular-nums">
                      {formatRupiah(final)}
                    </strong>{" "}
                    {raw < floor ? `(batas untung ${minMarginPct}%)` : ""}
                  </p>
                );
              })()}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className={`px-3.5 py-1.5 font-headline text-[12px] ${SECONDARY_BTN}`}
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() =>
                  handlePromoAction(editing.batchId, "ubah", editing.discountPct)
                }
                className={`px-4 py-1.5 font-headline text-[12px] ${PRIMARY_BTN}`}
              >
                Simpan diskon
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
