"use client";

import React, { useMemo, useState } from "react";
import { useWarvis } from "@/components/WarvisProvider";
import { formatRupiah, daysUntil, calculatePromoProposal } from "@/lib/utils";
import { Card, PageHeader, StatusBadge } from "@/components/ui";

export default function PromoPage() {
  const { user, data, refresh, showToast } = useWarvis();
  const [tab, setTab] = useState<"semua" | "expiry" | "slow">("expiry");
  const [sortAsc, setSortAsc] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{
    batchId: string;
    name: string;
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
        if (!prod || b.qty <= 0 || left === null || left > 30 || left <= 0 || b.status === "diabaikan")
          return null;
        const proposal = calculatePromoProposal(prod.sellPrice, prod.hpp, left, minMarginPct);
        const currentDiscountPct =
          b.promoLabel && b.promoLabel.match(/(\d+)%/)
            ? Number(b.promoLabel.match(/(\d+)%/)?.[1])
            : proposal.discountPct;
        const finalPromoPrice = b.promoPrice ?? proposal.promoPrice;
        return {
          batch: b,
          product: prod,
          daysLeft: left,
          discountPct: currentDiscountPct,
          promoPrice: finalPromoPrice,
          note:
            left <= 7
              ? "Laju jual lambat, perlu diskon cepat sebelum EXP."
              : "Margin tetap aman di atas batas toko.",
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    return list.sort((a, b) => (sortAsc ? a.daysLeft - b.daysLeft : b.daysLeft - a.daysLeft));
  }, [data.batches, data.products, minMarginPct, sortAsc]);

  const slowCards = data.products.filter((p) => p.soldLast7d <= 3 && p.totalStock >= 10);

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
          actor: data.settings?.ownerName || "Pak Budi",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memproses promo");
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
          <button
            type="button"
            onClick={() => setSortAsc((s) => !s)}
            className="inline-flex min-h-10 items-center gap-1.5 px-3.5 py-1.5 bg-white text-light-primary border-[1.5px] border-light-primary rounded-md font-label text-label-sm font-bold hover:bg-light-secondary-container/40"
          >
            <span className="material-symbols-outlined text-[16px]">sort</span>
            <span>Urut: {sortAsc ? "EXP Terdekat" : "EXP Terlama"}</span>
          </button>
        }
      />

      {/* Compact Expiry & Promo Agent Insight */}
      <Card className="p-4 flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-bold uppercase text-light-on-surface-variant">
            Expiry &amp; Promo Agent
          </span>
          <StatusBadge variant="neutral">MARGIN MIN {minMarginPct}%</StatusBadge>
        </div>
        <p className="font-headline text-[16px] font-bold text-light-primary leading-snug">
          {expiryCards.length > 0
            ? `Prioritaskan diskon ${expiryCards[0].discountPct}% untuk ${expiryCards[0].product.name} (${expiryCards[0].daysLeft} hari menuju EXP)`
            : "Tidak ada batch mendesak yang perlu diskon hari ini"}
        </p>
        <details>
          <summary className="w-fit cursor-pointer list-none font-label text-[12px] font-bold text-light-primary underline underline-offset-2">
            Lihat aturan diskon
          </summary>
          <p className="mt-2 font-body text-[12px] text-light-on-surface-variant leading-relaxed border-l-2 border-light-outline-variant pl-2.5">
            {expiryCards.length > 0
              ? `Dari ${expiryCards.length} batch mendekati kedaluwarsa, ${expiryCards[0].product.name} memiliki sisa waktu terpendek (${expiryCards[0].daysLeft} hari, stok ${expiryCards[0].batch.qty} ${expiryCards[0].product.unit}). Diskon dihitung otomatis sesuai tingkat hari (15–30 hr: 10%, 8–14 hr: 20%, 1–7 hr: 30%) dan dibatasi agar tetap di atas batas margin toko ${minMarginPct}%.`
              : `Seluruh batch aktif memiliki sisa umur simpan lebih dari 30 hari. Selain itu terdapat ${slowCards.length} produk perputaran lambat yang bisa dipertimbangkan untuk bundling.`}
          </p>
        </details>
      </Card>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setTab("expiry")}
          className={`min-h-9 px-3.5 py-1.5 border-[1.5px] border-light-primary rounded-md font-label text-label-sm font-bold transition-colors ${
            tab === "expiry" ? "bg-light-primary text-light-secondary-container" : "bg-white text-light-primary hover:bg-light-surface-container-low"
          }`}
        >
          Mendekati EXP ({expiryCards.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("slow")}
          className={`min-h-9 px-3.5 py-1.5 border-[1.5px] border-light-primary rounded-md font-label text-label-sm font-bold transition-colors ${
            tab === "slow" ? "bg-light-primary text-light-secondary-container" : "bg-white text-light-primary hover:bg-light-surface-container-low"
          }`}
        >
          Lama Tidak Laku ({slowCards.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("semua")}
          className={`min-h-9 px-3.5 py-1.5 border-[1.5px] border-light-primary rounded-md font-label text-label-sm font-bold transition-colors ${
            tab === "semua" ? "bg-light-primary text-light-secondary-container" : "bg-white text-light-primary hover:bg-light-surface-container-low"
          }`}
        >
          Semua ({expiryCards.length + slowCards.length})
        </button>
      </div>

      {(tab === "semua" || tab === "expiry") && (
        expiryCards.length === 0 ? (
          tab === "expiry" && (
            <div className="p-8 text-center bg-white border-2 border-light-primary rounded-md pixel-shadow">
              <p className="font-headline text-title-md font-bold text-light-primary">
                Tidak ada barang mendekati kedaluwarsa saat ini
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
              {expiryCards.map(({ batch, product, daysLeft, discountPct, promoPrice, note }) => {
                const isActive = batch.status === "promo_aktif";
                return (
                  <article
                    key={batch.id}
                    className={`bg-white border-[1.5px] border-light-primary/30 border-t-4 ${
                      isActive
                        ? "border-t-success"
                        : daysLeft <= 7
                        ? "border-t-light-error"
                        : "border-t-warning"
                    } rounded-md p-5 flex flex-col justify-between gap-4`}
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
                        <span className="font-mono text-[12px] text-light-on-surface-variant tabular-nums">
                          Sisa {batch.qty} {product.unit}
                        </span>
                      </div>

                      <h2 className="font-headline text-[18px] font-bold text-light-primary mt-1">
                        {product.name}
                      </h2>

                      <p className="font-body text-body-sm text-light-on-surface leading-relaxed">
                        Usulan <strong className="text-light-primary">Diskon {discountPct}%</strong> (
                        <span className="tabular-nums">{formatRupiah(product.sellPrice)}</span> jadi{" "}
                        <strong className="text-light-primary tabular-nums">
                          {formatRupiah(promoPrice)}
                        </strong>
                        ). {note}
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
                        Abaikan
                      </button>
                      <button
                        type="button"
                        disabled={busyId === batch.id}
                        onClick={() =>
                          setEditing({
                            batchId: batch.id,
                            name: product.name,
                            sellPrice: product.sellPrice,
                            hpp: product.hpp,
                            discountPct,
                          })
                        }
                        className="px-3.5 py-1.5 bg-white text-light-primary border-[1.5px] border-light-primary rounded-md font-label text-label-sm font-bold disabled:opacity-50"
                      >
                        Ubah %
                      </button>
                      <button
                        type="button"
                        disabled={busyId === batch.id || isActive}
                        onClick={() => handlePromoAction(batch.id, "setujui", discountPct)}
                        className={`px-4 py-1.5 border-[1.5px] border-light-primary rounded-md font-label text-label-sm font-bold ${
                          isActive
                            ? "bg-success-container text-on-success-container border-success"
                            : "bg-light-secondary-container text-light-on-secondary-container"
                        }`}
                      >
                        {isActive ? "Aktif di Kasir" : busyId === batch.id ? "..." : "Setujui"}
                      </button>
                    </div>
                    ) : (
                      <p className="pt-3 border-t border-light-outline-variant font-body text-[12px] text-slate-600 dark:text-[#94A3B8]">
                        Mode lihat saja. Hanya pemilik toko yang dapat mengubah keputusan promo.
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        )
      )}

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
                      PERPUTARAN LAMBAT
                    </span>
                    <span className="font-mono text-[12px] text-light-on-surface-variant tabular-nums">
                      Terjual {p.soldLast7d} / 7 hr
                    </span>
                  </div>
                  <h2 className="font-headline text-[18px] font-bold text-light-primary">{p.name}</h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                    Stok tertahan: <strong>{p.totalStock} {p.unit}</strong>. Disarankan bundling atau pindah ke rak depan.
                  </p>
                </div>
                <div className="pt-2 border-t border-light-outline-variant flex items-center justify-between font-mono text-[11px]">
                  <span className="text-light-on-surface-variant">Nilai tertahan</span>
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
            <h2 className="font-headline text-title-lg font-bold text-light-primary">
              Ubah Diskon — {editing.name}
            </h2>
            <div>
              <label className="font-label text-label-sm font-bold block mb-1">
                Persentase Diskon (%)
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
                    Harga baru: <strong className="text-light-primary">{formatRupiah(final)}</strong>{" "}
                    {raw < floor ? `(dijaga margin min ${minMarginPct}%)` : ""}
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
