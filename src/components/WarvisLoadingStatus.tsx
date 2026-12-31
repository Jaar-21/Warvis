"use client";

import React, { useEffect, useState } from "react";

const LOADING_MESSAGES = [
  "Warvis sedang mengambil data toko...",
  "Merapikan catatan stok & rak digital...",
  "Mengecek tanggal EXP biar barang aman...",
  "Menghitung transaksi & untung terbaru...",
  "Sebentar ya, hampir beres...",
];

interface WarvisLoadingStatusProps {
  variant?: "card" | "pill";
  className?: string;
}

export function WarvisLoadingStatus({
  variant = "card",
  className = "",
}: WarvisLoadingStatusProps) {
  const [msgIndex, setMsgIndex] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setMsgIndex((prev) => (prev + 1) % LOADING_MESSAGES.length);
    }, 1800);
    return () => window.clearInterval(id);
  }, []);

  const message = LOADING_MESSAGES[msgIndex];

  if (variant === "pill") {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`pointer-events-none inline-flex max-w-full items-center gap-2.5 rounded-md border-2 border-[#00142F] bg-white px-3 py-1.5 text-[#00142F] shadow-[3px_3px_0_#00142F] dark:border-[#FDCC22] dark:bg-[#0F2342] dark:text-[#F8FAFC] dark:shadow-[3px_3px_0_rgba(253,204,34,0.4)] ${className}`}
      >
        <img
          src="/images/mascots/wave.png"
          alt="Maskot Warvis"
          width={28}
          height={28}
          className="h-7 w-7 shrink-0 object-contain animate-mascot-bob motion-reduce:animate-none"
        />
        <span
          aria-hidden="true"
          className="h-4 w-4 shrink-0 rounded-full border-[2.5px] border-[#00142F]/20 border-t-[#FDCC22] animate-spin motion-reduce:animate-none dark:border-white/20 dark:border-t-[#FDCC22]"
        />
        <span className="font-label text-[12px] font-bold truncate">
          {message}
        </span>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex items-center gap-3.5 rounded-md border-2 border-[#00142F] bg-[#FEF9C3] px-4 py-3 text-[#00142F] shadow-[3px_3px_0_#00142F] dark:border-[#FDCC22] dark:bg-[#0F2342] dark:text-[#F8FAFC] dark:shadow-[3px_3px_0_rgba(253,204,34,0.35)] ${className}`}
    >
      <img
        src="/images/mascots/wave.png"
        alt="Maskot Warvis"
        width={48}
        height={48}
        className="h-12 w-12 shrink-0 object-contain animate-mascot-bob drop-shadow-[0_3px_0_rgba(0,20,47,0.25)] motion-reduce:animate-none"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="h-4 w-4 shrink-0 rounded-full border-[3px] border-[#00142F]/20 border-t-[#00142F] animate-spin motion-reduce:animate-none dark:border-white/25 dark:border-t-[#FDCC22]"
          />
          <p className="font-headline text-[14px] font-extrabold leading-tight">
            Memuat...
          </p>
        </div>
        <p className="mt-0.5 truncate font-body text-[12px] font-medium text-[#00142F]/80 dark:text-slate-300">
          {message}
        </p>
      </div>
    </div>
  );
}
