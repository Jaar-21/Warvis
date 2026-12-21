"use client";

import React, { useState } from "react";
import Link from "next/link";

export default function HpPemindaiPage() {
  const [mode, setMode] = useState<"nota" | "barcode" | "keluar">("nota");
  const [queue, setQueue] = useState<Array<{ id: string; mode: string; time: string; status: string }>>([
    { id: "SYNC-101", mode: "Nota Grosir Jaya", time: "07:30", status: "Terkirim" },
  ]);

  const handleCapture = () => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const label =
      mode === "nota" ? "Foto Nota Masuk" : mode === "barcode" ? "Scan Barcode Kasir" : "Foto Barang Keluar";
    setQueue((prev) => [
      { id: `SYNC-${Math.floor(Math.random() * 900) + 100}`, mode: label, time: `${hh}:${mm}`, status: "Sinkron" },
      ...prev,
    ]);
  };

  return (
    <div className="min-h-screen bg-light-primary text-white flex flex-col items-center justify-between p-4 pixel-grid-navy">
      <div className="w-full max-w-md flex flex-col gap-4">
        {/* Top Bar */}
        <header className="flex items-center justify-between border-b-2 border-light-primary-container pb-3">
          <div className="flex items-center gap-2">
            <img
              src="/images/mascot.png"
              alt="Warvis"
              className="w-10 h-10 rounded-md border-2 border-light-secondary-container object-cover"
            />
            <div>
              <p className="font-headline text-title-md font-bold text-light-secondary-container">
                WARVIS HP PEMINDAI
              </p>
              <p className="font-mono text-[10px] text-success-container">
                ● Terhubung ke Laptop Toko
              </p>
            </div>
          </div>
          <Link
            href="/"
            className="px-3 py-1.5 bg-light-primary-container border-2 border-light-on-primary-container rounded-md font-label text-label-sm font-bold"
          >
            Dashboard
          </Link>
        </header>

        {/* Mode Switcher */}
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: "nota", label: "Nota Masuk" },
              { id: "barcode", label: "Barcode Kasir" },
              { id: "keluar", label: "Barang Keluar" },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`py-2 px-1 border-2 rounded-md font-label text-[12px] font-bold ${
                mode === m.id
                  ? "bg-light-secondary-container text-light-on-secondary-container border-white"
                  : "bg-light-primary-container text-white border-light-on-primary-container/50"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Camera Viewfinder */}
        <div className="relative aspect-[3/4] max-h-[340px] w-full bg-black border-4 border-light-secondary-container rounded-md overflow-hidden pixel-shadow-yellow">
          <img
            src="/images/sample-receipt.png"
            alt="Kamera HP Pemindai"
            className="w-full h-full object-cover opacity-80"
          />
          <div className="absolute inset-x-4 top-6 h-1 bg-light-secondary-container animate-scan-line shadow-[0_0_12px_#FDCC22]" />
          <div className="absolute bottom-3 inset-x-3 p-2 bg-black/70 border border-light-secondary-container rounded-sm text-center font-mono text-[11px] text-light-secondary-container">
            {mode === "nota"
              ? "Arahkan ke nota pembelian / kemasan"
              : mode === "barcode"
              ? "Arahkan ke barcode produk"
              : "Arahkan ke barang rusak / lewat EXP"}
          </div>
        </div>

        <button
          type="button"
          onClick={handleCapture}
          className="w-full py-3.5 bg-light-secondary-container text-light-on-secondary-container border-2 border-white rounded-md font-headline text-title-md font-bold flex items-center justify-center gap-2 pixel-shadow-sm"
        >
          <span className="material-symbols-outlined">photo_camera</span>
          <span>Ambil Foto &amp; Kirim ke Laptop</span>
        </button>

        {/* Sync Queue */}
        <section className="bg-light-primary-container border-2 border-light-on-primary-container/40 rounded-md p-3.5">
          <h2 className="font-headline text-label-lg font-bold text-light-secondary-container mb-2">
            Antrean Sinkron Laptop
          </h2>
          <div className="flex flex-col gap-2">
            {queue.map((q) => (
              <div
                key={q.id}
                className="flex items-center justify-between p-2 bg-light-primary border border-light-on-primary-container/30 rounded-sm font-mono text-[11px]"
              >
                <span>
                  {q.mode} • {q.time}
                </span>
                <span className="px-1.5 py-0.5 bg-success-container text-on-success-container rounded-sm font-bold">
                  {q.status}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
