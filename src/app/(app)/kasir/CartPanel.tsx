"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Button } from "@/components/ui";
import { formatRupiah } from "@/lib/utils";

export const TRANSFER_BANKS = [
  { id: "BCA", accountNo: "8820 4419 10", label: "Bank BCA" },
  { id: "BRI", accountNo: "0041 0100 8821 50", label: "Bank BRI" },
  { id: "Mandiri", accountNo: "1480 0192 8411 2", label: "Bank Mandiri" },
] as const;

export type TransferBankId = (typeof TRANSFER_BANKS)[number]["id"];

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
  cart: CartItem[];
  subtotal: number;
  totalSavings: number;
  paymentMethod: "tunai" | "qris" | "transfer";
  paidInput: string;
  transferBank: TransferBankId;
  transferRef: string;
  checkingOut: boolean;
  onQtyChange: (productId: string, delta: number) => void;
  onRemove: (productId: string) => void;
  onPaymentMethodChange: (method: "tunai" | "qris" | "transfer") => void;
  onPaidInputChange: (value: string) => void;
  onTransferBankChange: (bank: TransferBankId) => void;
  onTransferRefChange: (ref: string) => void;
  onOpenConfirmation: () => void;
}

export function CartPanel({
  panelId,
  showHeader = true,
  storeName = "Toko Warvis",
  ownerName = "Pemilik Toko",
  cart,
  subtotal,
  totalSavings,
  paymentMethod,
  paidInput,
  transferBank,
  transferRef,
  checkingOut,
  onQtyChange,
  onRemove,
  onPaymentMethodChange,
  onPaidInputChange,
  onTransferBankChange,
  onTransferRefChange,
  onOpenConfirmation,
}: CartPanelProps) {
  const [qrisDataUrl, setQrisDataUrl] = useState<string>("");

  useEffect(() => {
    if (paymentMethod !== "qris" || subtotal <= 0) {
      setQrisDataUrl("");
      return;
    }
    const payload = `00020101021226580014ID.WARVIS.QRIS01189360091400000000000210WARVISPOS520454115303360540${subtotal}5802ID5915${storeName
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
  }, [paymentMethod, subtotal, storeName]);

  const paidNum = Number(paidInput.replace(/\D/g, "")) || 0;
  const tunaiDiff = paidNum - subtotal;
  const selectedBank = TRANSFER_BANKS.find((b) => b.id === transferBank) || TRANSFER_BANKS[0];
  return (
    <aside
      id={panelId}
      className="relative z-20 w-full bg-white dark:!bg-[#111C35] border-2 border-[#09111F] dark:!border-[#334155] rounded-md pixel-shadow overflow-hidden"
    >
      {showHeader && (
        <div className="px-4 py-3 bg-light-primary text-white border-b-2 border-light-primary flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-light-secondary-container text-[20px]">
              shopping_cart
            </span>
            <h2 className="font-headline text-title-md font-bold text-light-secondary-container">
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
            <span aria-hidden="true" className="material-symbols-outlined text-[24px]">
              shopping_cart
            </span>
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
                    <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
                      delete
                    </span>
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

          <div className="grid grid-cols-3 gap-1.5">
            {(["tunai", "qris", "transfer"] as const).map((method) => (
              <button
                key={method}
                type="button"
                onClick={() => onPaymentMethodChange(method)}
                className={`min-h-11 py-2 border-2 border-[#09111F] dark:border-[#334155] rounded-md font-label text-[12px] font-bold uppercase focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container ${
                  paymentMethod === method
                    ? "bg-light-primary text-light-secondary-container"
                    : "bg-white dark:!bg-[#111C35] text-[#09111F] dark:text-[#E2E8F0]"
                }`}
              >
                {method}
              </button>
            ))}
          </div>

          {paymentMethod === "tunai" && (
            <div>
              <label className="font-label text-[12px] font-bold text-[#09111F] dark:text-[#F8FAFC] block mb-1">
                Uang Diterima (Rp)
              </label>
              <input
                type="text"
                value={paidInput}
                onChange={(event) => onPaidInputChange(event.target.value)}
                placeholder={String(subtotal || 50000)}
                className="w-full min-h-11 px-3 py-2 bg-white dark:!bg-[#0B1120] text-[#09111F] dark:text-[#F8FAFC] border-2 border-[#334155] rounded-md font-mono text-[12px] tabular-nums"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {Array.from(
                  new Set(
                    [subtotal, Math.ceil(subtotal / 10000) * 10000, 100000].filter(
                      (amount) => amount > 0
                    )
                  )
                ).map((amount) => (
                  <button
                    key={amount}
                    type="button"
                    onClick={() => onPaidInputChange(String(amount))}
                    className="min-h-9 px-2.5 py-1 bg-white dark:!bg-[#0B1120] text-[#09111F] dark:text-[#F8FAFC] border-[1.5px] border-[#334155] rounded-md font-mono text-[11px] font-bold"
                  >
                    {amount === subtotal ? "Uang Pas" : formatRupiah(amount)}
                  </button>
                ))}
              </div>
              {subtotal > 0 && paidNum > 0 && (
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
            <div className="p-3 bg-light-surface-container-low border-[1.5px] border-light-primary/30 rounded-md flex items-center gap-3">
              {qrisDataUrl ? (
                <img
                  src={qrisDataUrl}
                  alt="Kode QRIS Pembayaran"
                  className="w-20 h-20 rounded-sm border border-light-primary/30 bg-white p-1 shrink-0"
                />
              ) : (
                <div className="w-20 h-20 rounded-sm border border-dashed border-light-primary/30 flex items-center justify-center text-[11px] font-mono text-light-on-surface-variant shrink-0">
                  QRIS
                </div>
              )}
              <div className="min-w-0 flex flex-col gap-0.5">
                <span className="font-label text-[12px] font-bold text-light-primary">
                  QRIS · {storeName}
                </span>
                <span className="font-mono text-[11px] text-light-on-surface-variant">
                  NMID: ID102030405060
                </span>
                <span className="font-mono text-[12px] font-bold text-light-primary tabular-nums">
                  Nominal: {formatRupiah(subtotal)}
                </span>
                <span className="font-body text-[11px] text-light-on-surface-variant">
                  Tunjukkan QR ke pembeli lalu konfirmasi bayar.
                </span>
              </div>
            </div>
          )}

          {paymentMethod === "transfer" && (
            <div className="p-3 bg-light-surface-container-low border-[1.5px] border-light-primary/30 rounded-md flex flex-col gap-2">
              <div className="grid grid-cols-3 gap-1.5">
                {TRANSFER_BANKS.map((bank) => (
                  <button
                    key={bank.id}
                    type="button"
                    onClick={() => onTransferBankChange(bank.id)}
                    className={`min-h-8 py-1 border-[1.5px] border-light-primary rounded-md font-label text-[11px] font-bold ${
                      transferBank === bank.id
                        ? "bg-light-secondary-container text-light-on-secondary-container"
                        : "bg-white text-light-primary"
                    }`}
                  >
                    {bank.id}
                  </button>
                ))}
              </div>
              <div className="flex flex-col gap-0.5 font-mono text-[11px]">
                <span className="font-bold text-light-primary">
                  {selectedBank.label}: {selectedBank.accountNo}
                </span>
                <span className="text-light-on-surface-variant">
                  a.n. {ownerName} · Nominal {formatRupiah(subtotal)}
                </span>
              </div>
              <input
                type="text"
                value={transferRef}
                onChange={(e) => onTransferRefChange(e.target.value)}
                placeholder="No. referensi / nama pengirim (opsional)"
                className="w-full min-h-9 px-2.5 py-1.5 bg-white dark:!bg-[#0B1120] text-[#09111F] dark:text-[#F8FAFC] border border-[#334155] rounded-md font-mono text-[11px]"
              />
            </div>
          )}

          <Button
            variant="primary"
            fullWidth
            disabled={cart.length === 0 || checkingOut}
            onClick={onOpenConfirmation}
            className="font-headline text-[15px]"
          >
            Lanjut Konfirmasi Pembayaran
          </Button>
        </div>
      </div>
    </aside>
  );
}
