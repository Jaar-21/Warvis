"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useWarvis } from "@/components/WarvisProvider";
import { formatRupiah, daysUntil, calculatePromoProposal } from "@/lib/utils";
import { Card, PageHeader, StatusBadge } from "@/components/ui";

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
  tahan_harga: "Belum Perlu Diskon",
  diskon: "Cocok Didiskon",
  bundling: "Cocok Paket Hemat",
  tarik_rak: "Cek / Tarik dari Rak",
};

export default function PromoPage() {
  const { user, data, refresh, showToast } = useWarvis();
  const [tab, setTab] = useState<"semua" | "expiry" | "slow">("expiry");
  const [sortAsc, setSortAsc] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiUsed, setAiUsed] = useState(false);
  const [aiHeadline, setAiHeadline] = useState<string | null>(null);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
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

  // Detect products that have more than one active batch (for FEFO nudge)
  const maxDaysByProduct = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of data.batches) {
      if (b.qty <= 0 || b.status === "diabaikan") continue;
      const left = daysUntil(b.expiryDate);
      if (left === null || left <= 0) continue;
      const prev = map.get(b.productId) ?? 0;
      if (left > prev) map.set(b.productId, left);
    }
    return map;
  }, [data.batches]);

  const expiryCards = useMemo(() => {
    const list = data.batches
      .map((b) => {
        const prod = data.products.find((p) => p.id === b.productId);
        const left = daysUntil(b.expiryDate);
        if (!prod || b.qty <= 0 || left === null || left > 30 || left <= 0 || b.status === "diabaikan")
          return null;

        const proposal = calculatePromoProposal(prod.sellPrice, prod.hpp, left, minMarginPct);
        const ai = aiMap[b.id];

        const dailyRate = Number((prod.soldLast7d / 7).toFixed(1));
        const daysToSellOut = dailyRate > 0 ? Math.ceil(b.qty / dailyRate) : null;
        const maxDays = maxDaysByProduct.get(b.productId) ?? left;
        const hasNewerBatch = maxDays > left + 1;

        const isPromoActive = b.status === "promo_aktif";
        const currentDiscountPct = isPromoActive
          ? b.promoLabel && b.promoLabel.match(/(\d+)%/)
            ? Number(b.promoLabel.match(/(\d+)%/)?.[1])
            : proposal.discountPct
          : ai
          ? ai.discountPct
          : b.promoLabel && b.promoLabel.match(/(\d+)%/)
          ? Number(b.promoLabel.match(/(\d+)%/)?.[1])
          : proposal.discountPct;

        const floorPrice = Math.round(prod.hpp * (1 + minMarginPct / 100));
        const rawPromo = prod.sellPrice * (1 - currentDiscountPct / 100);
        const finalPromoPrice = isPromoActive
          ? b.promoPrice ?? proposal.promoPrice
          : ai
          ? ai.promoPrice
          : b.promoPrice ?? proposal.promoPrice;
        const isMarginGuarded = ai ? ai.marginGuarded : rawPromo < floorPrice;

        // Warm human copy before AI button is clicked
        let defaultNote = "";
        if (isPromoActive) {
          defaultNote = `Promo ${currentDiscountPct}% lagi jalan. Masih ada ${b.qty} ${prod.unit}—tawarkan duluan kalau ada pembeli cari ${prod.name.toLowerCase()}.`;
        } else if (isMarginGuarded) {
          defaultNote = `Sisa ${left} hari. Harga diskonnya ditahan di ${formatRupiah(finalPromoPrice)} biar nggak mepet modal dan toko tetap untung.`;
        } else if (left <= 7) {
          defaultNote = `Tinggal ${left} hari lagi dan perputaran lagi agak pelan. Potongan ${currentDiscountPct}% pas biar cepat habis sebelum basi.`;
        } else if (left <= 14) {
          defaultNote = `Masih ${left} hari untuk ${b.qty} ${prod.unit}. Potongan ${currentDiscountPct}% bisa bantu lebih cepat dilirik pembeli.`;
        } else {
          defaultNote = `Masih ada waktu ${left} hari. Diskon santai ${currentDiscountPct}% sudah cukup biar stok ini jalan duluan.`;
        }

        const defaultTip = hasNewerBatch
          ? "Kalau ada pembeli ambil stok yang lebih baru, tawarkan batch ini ya—lebih hemat."
          : "Pajang batch ini di rak paling depan biar cepat kelihatan pembeli.";

        return {
          batch: b,
          product: prod,
          daysLeft: left,
          dailyRate,
          daysToSellOut,
          hasNewerBatch,
          discountPct: currentDiscountPct,
          promoPrice: finalPromoPrice,
          strategy: ai?.strategy,
          bundleSuggestion: ai?.bundleSuggestion,
          note: ai ? ai.reason : defaultNote,
          cashierTip: ai ? ai.cashierTip : defaultTip,
          potentialLoss: ai?.potentialLoss ?? 0,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    return list.sort((a, b) => (sortAsc ? a.daysLeft - b.daysLeft : b.daysLeft - a.daysLeft));
  }, [data.batches, data.products, minMarginPct, sortAsc, aiMap, maxDaysByProduct]);

  const slowCards = data.products.filter((p) => p.soldLast7d <= 3 && p.totalStock >= 10);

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
      setAiHeadline(json.headline || null);
      setAiSummary(json.summary || null);
      setAiUsed(Boolean(json.usedAi));
      showToast("Saran promo diperbarui sesuai stok & tanggal kedaluwarsa.", "success");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Terjadi kendala saat menganalisis", "error");
    } finally {
      setAiLoading(false);
    }
  }, [minMarginPct, showToast]);

  useEffect(() => {
    const checkVoice = (detail: { type?: string; command?: string } | null) => {
      if (detail?.type === "promo" && detail?.command === "suggest" && user.role === "owner") {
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
    <div className="flex flex-col gap-6 pb-8">
      <PageHeader
        title="Promo & Kedaluwarsa"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {user.role === "owner" && expiryCards.length > 0 && (
              <button
                type="button"
                disabled={aiLoading}
                onClick={handleAskAi}
                className="inline-flex min-h-10 items-center gap-1.5 px-3.5 py-1.5 bg-light-secondary-container text-light-on-secondary-container border-[1.5px] border-light-primary rounded-md font-label text-label-sm font-bold pixel-shadow-sm hover:opacity-90 disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[16px]">tune</span>
                <span>{aiLoading ? "Menghitung..." : "Hitung Ulang Promo"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSortAsc((s) => !s)}
              className="inline-flex min-h-10 items-center gap-1.5 px-3.5 py-1.5 bg-white text-light-primary border-[1.5px] border-light-primary rounded-md font-label text-label-sm font-bold pixel-shadow-sm hover:bg-light-secondary-container/40"
            >
              <span className="material-symbols-outlined text-[16px]">sort</span>
              <span>{sortAsc ? "EXP Terdekat" : "EXP Terlama"}</span>
            </button>
          </div>
        }
      />

      {/* Compact Priority Strip */}
      <Card className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-headline text-[15px] font-bold text-light-primary truncate">
            {aiHeadline
              ? aiHeadline
              : expiryCards.length > 0
              ? `Prioritas: ${expiryCards[0].product.name} (sisa ${expiryCards[0].daysLeft} hari)`
              : "Semua stok aman, belum ada yang perlu didiskon."}
          </p>
        </div>
        <StatusBadge variant="neutral">MARGIN MIN {minMarginPct}%</StatusBadge>
      </Card>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setTab("expiry")}
          className={`min-h-9 px-3.5 py-1.5 border-[1.5px] border-light-primary rounded-md font-label text-label-sm font-bold transition-colors ${
            tab === "expiry"
              ? "bg-light-primary text-light-secondary-container"
              : "bg-white text-light-primary hover:bg-light-surface-container-low"
          }`}
        >
          Mendekati EXP ({expiryCards.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("slow")}
          className={`min-h-9 px-3.5 py-1.5 border-[1.5px] border-light-primary rounded-md font-label text-label-sm font-bold transition-colors ${
            tab === "slow"
              ? "bg-light-primary text-light-secondary-container"
              : "bg-white text-light-primary hover:bg-light-surface-container-low"
          }`}
        >
          Lama Tidak Laku ({slowCards.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("semua")}
          className={`min-h-9 px-3.5 py-1.5 border-[1.5px] border-light-primary rounded-md font-label text-label-sm font-bold transition-colors ${
            tab === "semua"
              ? "bg-light-primary text-light-secondary-container"
              : "bg-white text-light-primary hover:bg-light-surface-container-low"
          }`}
        >
          Semua ({expiryCards.length + slowCards.length})
        </button>
      </div>

      {(tab === "semua" || tab === "expiry") &&
        (expiryCards.length === 0 ? (
          tab === "expiry" && (
            <div className="p-8 text-center bg-white border-2 border-light-primary rounded-md pixel-shadow">
              <p className="font-headline text-title-md font-bold text-light-primary">
                Mantap, belum ada barang yang mendekati kedaluwarsa
              </p>
            </div>
          )
        ) : (
          <div className="flex flex-col gap-2.5">
            {tab === "semua" && (
              <h2 className="font-headline text-[16px] font-bold text-light-primary">
                Mendekati Kedaluwarsa ({expiryCards.length})
              </h2>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {expiryCards.map(
                ({
                  batch,
                  product,
                  daysLeft,
                  dailyRate,
                  daysToSellOut,
                  hasNewerBatch,
                  discountPct,
                  promoPrice,
                  strategy,
                  bundleSuggestion,
                  note,
                  cashierTip,
                }) => {
                  const isActive = batch.status === "promo_aktif";
                  const showPrice = strategy !== "tahan_harga" && strategy !== "tarik_rak";
                  return (
                    <article
                      key={batch.id}
                      className={`bg-white border-[1.5px] border-light-primary/30 border-t-4 ${
                        isActive
                          ? "border-t-success"
                          : daysLeft <= 7
                          ? "border-t-light-error"
                          : "border-t-warning"
                      } rounded-md p-4 flex flex-col justify-between gap-3`}
                    >
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`px-2 py-0.5 border rounded-sm font-mono text-[11px] font-bold uppercase ${
                              isActive
                                ? "bg-success-container text-on-success-container border-success"
                                : daysLeft <= 7
                                ? "bg-light-error-container text-light-on-error-container border-light-error"
                                : "bg-warning-container text-on-warning-container border-warning"
                            }`}
                          >
                            {isActive ? "PROMO AKTIF" : `SISA ${daysLeft} HARI`}
                          </span>
                          <span className="font-mono text-[12px] font-bold text-light-on-surface-variant tabular-nums">
                            {batch.qty} {product.unit}
                          </span>
                        </div>

                        <div>
                          <h2 className="font-headline text-[17px] font-bold text-light-primary leading-snug">
                            {product.name}
                          </h2>
                          <p className="font-mono text-[11px] text-light-on-surface-variant">
                            Batch {batch.batchCode} · Laku ~{dailyRate}/hari
                          </p>
                        </div>

                        {showPrice && (
                          <div className="flex items-center gap-2 pt-1">
                            <span className="px-2 py-0.5 bg-light-secondary-container text-light-on-secondary-container border border-light-primary rounded-sm font-mono text-[11px] font-bold">
                              -{discountPct}%
                            </span>
                            <span className="font-mono text-[12px] line-through text-light-on-surface-variant tabular-nums">
                              {formatRupiah(product.sellPrice)}
                            </span>
                            <span className="font-headline text-[17px] font-bold text-light-primary tabular-nums">
                              {formatRupiah(promoPrice)}
                            </span>
                          </div>
                        )}

                        <p className="font-body text-[12px] text-light-on-surface-variant line-clamp-2">
                          {note}
                        </p>
                      </div>

                      {user.role === "owner" ? (
                        <div className="pt-3 border-t border-light-outline-variant flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={busyId === batch.id}
                            onClick={() => handlePromoAction(batch.id, "abaikan")}
                            className="px-3.5 py-1.5 bg-white text-light-primary border-[1.5px] border-light-primary rounded-md font-label text-label-sm font-bold disabled:opacity-50"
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
                            className="px-3.5 py-1.5 bg-white text-light-primary border-[1.5px] border-light-primary rounded-md font-label text-label-sm font-bold disabled:opacity-50"
                          >
                            Ubah %
                          </button>
                          <button
                            type="button"
                            disabled={busyId === batch.id || isActive || discountPct === 0}
                            onClick={() => handlePromoAction(batch.id, "setujui", discountPct)}
                            className={`px-4 py-1.5 border-[1.5px] border-light-primary rounded-md font-label text-label-sm font-bold disabled:opacity-60 ${
                              isActive
                                ? "bg-success-container text-on-success-container border-success"
                                : "bg-light-secondary-container text-light-on-secondary-container"
                            }`}
                          >
                            {isActive
                              ? "Aktif di Kasir"
                              : busyId === batch.id
                              ? "..."
                              : discountPct === 0
                              ? "Tanpa Diskon"
                              : "Setujui"}
                          </button>
                        </div>
                      ) : (
                        <p className="pt-3 border-t border-light-outline-variant font-body text-[12px] text-slate-600 dark:text-[#94A3B8]">
                          Mode lihat saja. Hanya pemilik toko yang bisa mengatur promo.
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
        <div className="flex flex-col gap-2.5">
          {tab === "semua" && (
            <h2 className="font-headline text-[16px] font-bold text-light-primary">
              Lama Tidak Laku ({slowCards.length})
            </h2>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {slowCards.map((p) => (
              <article
                key={p.id}
                className="bg-[var(--bg-surface)] text-[var(--text-primary)] border-[1.5px] border-[var(--border-color)]/30 border-l-4 border-l-light-primary rounded-md p-5 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="px-2 py-0.5 bg-light-primary text-light-secondary-container rounded-sm font-mono text-[10px] font-bold">
                      AGAK SEPI
                    </span>
                    <span className="font-mono text-[12px] text-light-on-surface-variant tabular-nums">
                      Laku {p.soldLast7d} / 7 hr
                    </span>
                  </div>
                  <h2 className="font-headline text-[18px] font-bold text-light-primary">{p.name}</h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                    Masih ada <strong>{p.totalStock} {p.unit}</strong> di toko. Coba dipajang di depan atau dipaketkan bareng barang laris.
                  </p>
                </div>
                <div className="pt-2 border-t border-light-outline-variant flex items-center justify-between font-mono text-[11px]">
                  <span className="text-light-on-surface-variant">Modal yang ketahan</span>
                  <span className="font-bold text-light-primary tabular-nums">
                    {formatRupiah(p.totalStock * p.hpp)}
                  </span>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* Modal Ubah % Diskon */}
      {editing && user.role === "owner" && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white border-2 border-light-primary rounded-md p-5 max-w-sm w-full pixel-shadow-lg flex flex-col gap-4">
            <div>
              <h2 className="font-headline text-title-lg font-bold text-light-primary">
                Atur Diskon — {editing.name}
              </h2>
              <p className="font-mono text-[11px] text-light-on-surface-variant mt-0.5">
                Khusus batch {editing.batchCode} saja
              </p>
            </div>
            <div>
              <label className="font-label text-label-sm font-bold block mb-1">
                Mau kasih diskon berapa persen?
              </label>
              <input
                type="number"
                min={1}
                max={70}
                value={editing.discountPct}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    discountPct: Math.max(1, Math.min(70, Number(e.target.value) || 1)),
                  })
                }
                className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-mono text-title-md tabular-nums"
              />
              {(() => {
                const raw = editing.sellPrice * (1 - editing.discountPct / 100);
                const floor = editing.hpp * (1 + minMarginPct / 100);
                const final = Math.round(Math.max(raw, floor));
                return (
                  <p className="font-mono text-[12px] mt-2 text-light-on-surface-variant">
                    Harga jual jadi:{" "}
                    <strong className="text-light-primary">{formatRupiah(final)}</strong>{" "}
                    {raw < floor ? `(ditahan biar untung min ${minMarginPct}%)` : ""}
                  </p>
                );
              })()}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-3.5 py-1.5 bg-white border-2 border-light-primary rounded-md font-label text-label-sm font-bold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => handlePromoAction(editing.batchId, "ubah", editing.discountPct)}
                className="px-4 py-1.5 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-label text-label-sm font-bold pixel-shadow-sm"
              >
                Simpan Diskon
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
