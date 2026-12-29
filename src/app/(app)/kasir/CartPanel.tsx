"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { Button } from "@/components/ui";
import { formatRupiah } from "@/lib/utils";
import type { QrisMethod, TransferMethod } from "@/lib/payment-methods";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

/** Parse Indonesian cash inputs like "3500", "3.500", "Rp 3.500", or "3.500,00" into an integer Rupiah amount. */
export function parsePaidAmount(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  const withoutCents = trimmed.replace(/[,.]\d{1,2}$/, "");
  const digits = withoutCents.replace(/\D/g, "");
  if (!digits) return 0;
  const num = Number(digits);
  return Number.isFinite(num) ? Math.round(num) : 0;
}

export interface CartItem {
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

interface CartPanelProps {
  panelId: string;
  showHeader?: boolean;
  storeName?: string;
  ownerName?: string;
  qrisMethods: QrisMethod[];
  transferMethods: TransferMethod[];
  selectedQrisId: string;
  selectedBankId: string;
  cart: CartItem[];
  subtotal: number;
  totalSavings: number;
  paymentMethod: "tunai" | "qris" | "transfer";
  paidInput: string;
  transferRef: string;
  checkingOut: boolean;
  onQtyChange: (productId: string, delta: number) => void;
  onRemove: (productId: string) => void;
  onPaymentMethodChange: (method: "tunai" | "qris" | "transfer") => void;
  onPaidInputChange: (value: string) => void;
  onSelectedQrisIdChange: (id: string) => void;
  onSelectedBankIdChange: (id: string) => void;
  onTransferRefChange: (ref: string) => void;
  onOpenConfirmation: () => void;
}

export function CartPanel({
  panelId,
  showHeader = true,
  storeName = "Toko Warvis",
  ownerName = "Pemilik Toko",
  qrisMethods,
  transferMethods,
  selectedQrisId,
  selectedBankId,
  cart,
  subtotal,
  totalSavings,
  paymentMethod,
  paidInput,
  transferRef,
  checkingOut,
  onQtyChange,
  onRemove,
  onPaymentMethodChange,
  onPaidInputChange,
  onSelectedQrisIdChange,
  onSelectedBankIdChange,
  onTransferRefChange,
  onOpenConfirmation,
}: CartPanelProps) {
  const [qrisDataUrl, setQrisDataUrl] = useState<string>("");

  const activeQris = qrisMethods.find((q) => q.id === selectedQrisId) || qrisMethods[0] || null;
  const activeBank = transferMethods.find((b) => b.id === selectedBankId) || transferMethods[0] || null;

  useEffect(() => {
    if (paymentMethod !== "qris" || !activeQris) {
      setQrisDataUrl("");
      return;
    }
    if (activeQris.qrisInput.startsWith("data:image/")) {
      setQrisDataUrl(activeQris.qrisInput);
      return;
    }
    if (subtotal <= 0 && !activeQris.qrisInput.trim()) {
      setQrisDataUrl("");
      return;
    }
    const payload =
      activeQris.qrisInput.trim() ||
      `00020101021226580014ID.WARVIS.QRIS0118${activeQris.merchantId}0210WARVISPOS520454115303360540${subtotal}5802ID5915${activeQris.name
        .slice(0, 15)
        .toUpperCase()}6009SAMARINDA6304`;
    let active = true;
    QRCode.toDataURL(payload, { width: 160, margin: 1 })
      .then((url) => {
        if (active) setQrisDataUrl(url);
      })
      .catch(() => {
        if (active) setQrisDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [paymentMethod, subtotal, activeQris]);

  const paidNum = parsePaidAmount(paidInput);
  const roundedSubtotal = Math.round(subtotal);
  const tunaiDiff = paidNum - roundedSubtotal;
  const isPaymentUnconfigured =
    (paymentMethod === "qris" && qrisMethods.length === 0) ||
    (paymentMethod === "transfer" && transferMethods.length === 0);
  return (
    <aside
      id={panelId}
      className="relative z-20 w-full bg-white dark:!bg-[#111C35] border-2 border-[#09111F] dark:!border-[#334155] rounded-md pixel-shadow overflow-hidden"
    >
      {showHeader && (
        <div className="px-4 py-3 bg-light-primary text-white border-b-2 border-light-primary flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MaterialIcon name="shopping_cart" className="material-symbols-outlined text-white text-[20px]" />
            <h2 className="font-headline text-title-md font-bold text-white">
              Keranjang Belanja
            </h2>
          </div>
          <span className="px-2 py-0.5 bg-light-secondary-container text-light-on-secondary-container font-mono text-[12px] font-bold rounded-sm tabular-nums">
            {cart.reduce((sum, item) => sum + item.qty, 0)}
          </span>
        </div>
      )}

      <div className="p-4 flex flex-col gap-3.5">
        {cart.length === 0 ? (
          <div className="p-5 text-center bg-slate-50 dark:!bg-[#0B1120] border border-dashed border-[#09111F]/40 dark:!border-[#334155] rounded-md flex flex-col items-center gap-2 text-[#09111F] dark:text-[#94A3B8]">
            <MaterialIcon name="shopping_cart" className="material-symbols-outlined text-[24px]" />
            <p className="font-label text-[12px] font-bold">Keranjang masih kosong</p>
            <p className="font-body text-[12px]">
              Cari atau scan barang untuk menambahkan ke keranjang.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5 max-h-[320px] lg:max-h-[280px] overflow-y-auto pr-1">
            {cart.map((item) => (
              <div
                key={item.productId}
                className="p-3 bg-light-surface-container-low border-[1.5px] border-light-primary/25 rounded-md flex items-center gap-2"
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
                <div className="ml-auto flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onQtyChange(item.productId, -1)}
                    aria-label={`Kurangi ${item.name}`}
                    className="min-h-9 min-w-9 bg-white border-[1.5px] border-light-primary rounded-md font-bold text-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container"
                  >
                    -
                  </button>
                  <span className="min-w-7 text-center font-mono text-[12px] font-bold tabular-nums">
                    {item.qty}
                  </span>
                  <button
                    type="button"
                    onClick={() => onQtyChange(item.productId, 1)}
                    aria-label={`Tambah ${item.name}`}
                    className="min-h-9 min-w-9 bg-light-secondary-container border-[1.5px] border-light-primary rounded-md font-bold text-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemove(item.productId)}
                    aria-label={`Hapus ${item.name}`}
                    className="ml-1 min-h-9 min-w-9 bg-light-error-container text-light-on-error-container border-[1.5px] border-light-error rounded-md inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container"
                  >
                    <MaterialIcon name="delete" className="material-symbols-outlined text-[16px]" />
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
            <span className="font-label text-label-md font-bold text-[#09111F] dark:text-[#F8FAFC]">
              Total Bayar
            </span>
            <span className="font-headline text-[20px] font-bold text-[#09111F] dark:text-[#F8FAFC] tabular-nums">
              {formatRupiah(subtotal)}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(["tunai", "qris", "transfer"] as const).map((method) => (
              <button
                key={method}
                type="button"
                onClick={() => onPaymentMethodChange(method)}
                className={`cursor-pointer min-h-11 py-2 border-2 rounded-sm font-label text-[12px] font-bold uppercase shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDCC22] ${
                  paymentMethod === method
                    ? "bg-[#00142F] text-white border-[#00142F] dark:!bg-[#FDCC22] dark:!text-[#00142F] dark:!border-[#FDCC22]"
                    : "bg-white dark:!bg-[#111C35] text-[#00142F] dark:text-[#E2E8F0] border-[#00142F] dark:border-slate-500 hover:bg-[#FEF9C3] dark:hover:bg-slate-800"
                }`}
              >
                {method}
              </button>
            ))}
          </div>

          {paymentMethod === "tunai" && (
            <div>
              <label className="font-label text-[12px] font-bold text-[#00142F] dark:text-[#F8FAFC] block mb-1">
                Uang Diterima (Rp)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={paidInput}
                onChange={(event) => onPaidInputChange(event.target.value)}
                placeholder={`Contoh: ${roundedSubtotal || 50000}`}
                className="w-full min-h-11 px-3 py-2 bg-white dark:!bg-[#0B1120] text-[#00142F] dark:text-[#F8FAFC] placeholder:text-slate-400 placeholder:font-normal border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] font-mono text-[12px] font-bold tabular-nums outline-none focus:ring-2 focus:ring-[#FDCC22]"
              />
              <div className="flex flex-wrap gap-2 mt-2">
                {Array.from(
                  new Set(
                    [roundedSubtotal, Math.ceil(roundedSubtotal / 10000) * 10000, 100000].filter(
                      (amount) => amount > 0
                    )
                  )
                ).map((amount) => (
                  <button
                    key={amount}
                    type="button"
                    onClick={() => onPaidInputChange(String(amount))}
                    className="cursor-pointer min-h-9 px-2.5 py-1 bg-white dark:!bg-[#0B1120] text-[#00142F] dark:text-[#F8FAFC] border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] hover:bg-[#FEF9C3] dark:hover:bg-slate-800 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
                  >
                    {amount === roundedSubtotal ? "Uang Pas" : formatRupiah(amount)}
                  </button>
                ))}
              </div>
              {roundedSubtotal > 0 && !paidInput.trim() && (
                <p className="mt-2 font-body text-[11px] text-light-on-surface-variant">
                  Ketik nominal uang diterima atau klik <strong>Uang Pas</strong>.
                </p>
              )}
              {roundedSubtotal > 0 && paidNum > 0 && (
                <div className="mt-2 flex items-center justify-between text-[12px] font-mono font-bold tabular-nums">
                  <span className="text-light-on-surface-variant">
                    {tunaiDiff >= 0 ? "Kembalian" : "Kurang"}
                  </span>
                  <span className={tunaiDiff >= 0 ? "text-success" : "text-light-error"}>
                    {formatRupiah(Math.abs(tunaiDiff))}
                  </span>
                </div>
              )}
            </div>
          )}

          {paymentMethod === "qris" && (
            <div className="p-3 bg-white dark:bg-[#0B1120] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[3px_3px_0_#00142F] dark:shadow-[3px_3px_0_#030712] flex flex-col gap-2.5">
              {!activeQris ? (
                <div className="flex flex-col gap-1.5 text-[12px]">
                  <p className="font-bold text-light-error">Belum ada QRIS yang diatur.</p>
                  <p className="text-light-on-surface-variant">
                    Tambahkan QRIS toko di halaman{" "}
                    <Link
                      href="/pengaturan"
                      className="font-bold text-light-primary underline hover:text-dark-secondary"
                    >
                      Pengaturan
                    </Link>{" "}
                    terlebih dahulu sebelum menerima pembayaran QRIS.
                  </p>
                </div>
              ) : (
                <>
                  {qrisMethods.length > 1 && (
                    <div className="flex flex-wrap gap-2">
                      {qrisMethods.map((q) => (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => onSelectedQrisIdChange(q.id)}
                          className={`cursor-pointer min-h-8 px-2.5 py-1 border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-label text-[11px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all ${
                            activeQris.id === q.id
                              ? "bg-[#FDCC22] text-[#00142F]"
                              : "bg-white dark:bg-[#111C35] text-[#00142F] dark:text-slate-200 hover:bg-[#FEF9C3]"
                          }`}
                        >
                          {q.name}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center gap-3">
                    {qrisDataUrl ? (
                      <img
                        src={qrisDataUrl}
                        alt={activeQris.name}
                        className="w-20 h-20 rounded-sm border border-light-primary/30 bg-white p-1 object-contain shrink-0"
                      />
                    ) : (
                      <div className="w-20 h-20 rounded-sm border border-dashed border-light-primary/30 flex items-center justify-center text-[11px] font-mono text-light-on-surface-variant shrink-0">
                        QRIS
                      </div>
                    )}
                    <div className="min-w-0 flex flex-col gap-0.5">
                      <span className="font-label text-[12px] font-bold text-light-primary truncate">
                        {activeQris.name}
                      </span>
                      <span className="font-mono text-[11px] text-light-on-surface-variant truncate">
                        No: {activeQris.merchantId}
                      </span>
                      <span className="font-mono text-[12px] font-bold text-light-primary tabular-nums">
                        Nominal: {formatRupiah(subtotal)}
                      </span>
                      <span className="font-body text-[11px] text-light-on-surface-variant">
                        Tunjukkan QR ke pembeli lalu konfirmasi bayar.
                      </span>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {paymentMethod === "transfer" && (
            <div className="p-3 bg-white dark:bg-[#0B1120] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[3px_3px_0_#00142F] dark:shadow-[3px_3px_0_#030712] flex flex-col gap-2.5">
              {!activeBank ? (
                <div className="flex flex-col gap-1.5 text-[12px]">
                  <p className="font-bold text-light-error">Belum ada rekening bank yang diatur.</p>
                  <p className="text-light-on-surface-variant">
                    Tambahkan rekening bank toko di halaman{" "}
                    <Link
                      href="/pengaturan"
                      className="font-bold text-light-primary underline hover:text-dark-secondary"
                    >
                      Pengaturan
                    </Link>{" "}
                    terlebih dahulu sebelum menerima transfer bank.
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2">
                    {transferMethods.map((bank) => (
                      <button
                        key={bank.id}
                        type="button"
                        onClick={() => onSelectedBankIdChange(bank.id)}
                        className={`cursor-pointer min-h-8 px-2.5 py-1 border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-label text-[11px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all ${
                          activeBank.id === bank.id
                            ? "bg-[#FDCC22] text-[#00142F]"
                            : "bg-white dark:bg-[#111C35] text-[#00142F] dark:text-slate-200 hover:bg-[#FEF9C3]"
                        }`}
                      >
                        {bank.bankName}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-col gap-0.5 font-mono text-[11px]">
                    <span className="font-bold text-light-primary">
                      {activeBank.bankName}: {activeBank.accountNumber}
                    </span>
                    <span className="text-light-on-surface-variant">
                      a.n. {activeBank.accountHolder} · Nominal {formatRupiah(subtotal)}
                    </span>
                  </div>
                  <input
                    type="text"
                    value={transferRef}
                    onChange={(e) => onTransferRefChange(e.target.value)}
                    placeholder="No. referensi / nama pengirim (opsional)"
                    className="w-full min-h-9 px-2.5 py-1.5 bg-white dark:!bg-[#0B1120] text-[#00142F] dark:text-[#F8FAFC] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] font-mono text-[11px] font-bold outline-none focus:ring-2 focus:ring-[#FDCC22]"
                  />
                </>
              )}
            </div>
          )}

          {isPaymentUnconfigured && (
            <p className="font-body text-[11px] font-semibold text-light-error">
              Tombol bayar dinonaktifkan karena {paymentMethod === "qris" ? "QRIS" : "rekening bank"} belum diatur.{" "}
              <Link href="/pengaturan" className="underline font-bold">
                Atur di Pengaturan
              </Link>
            </p>
          )}

          <Button
            variant="primary"
            fullWidth
            disabled={cart.length === 0 || checkingOut || isPaymentUnconfigured}
            onClick={onOpenConfirmation}
            className="font-headline text-[15px]"
          >
            {checkingOut ? (
              <>
                <MaterialIcon name="progress_activity" className="material-symbols-outlined text-[18px] animate-spin" />
                <span>Memproses...</span>
              </>
            ) : (
              "Lanjut Konfirmasi Pembayaran"
            )}
          </Button>
        </div>
      </div>
    </aside>
  );
}
