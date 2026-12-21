"use client";

import React from "react";
import Link from "next/link";

export default function LoadingScreenPage() {
  return (
    <div className="min-h-screen bg-light-primary text-white flex flex-col items-center justify-center p-6 pixel-grid-navy">
      <div className="max-w-sm w-full flex flex-col items-center text-center gap-5">
        <img
          src="/images/mascots/wave.png"
          alt="Maskot Pixel Warvis"
          className="w-32 h-32 object-contain drop-shadow-[0_6px_0_rgba(253,204,34,0.85)]"
        />
        <div>
          <h1 className="font-headline text-display-lg font-bold text-light-secondary-container tracking-tight">
            WARVIS
          </h1>
          <p className="font-mono text-label-sm text-light-on-primary-container mt-1">
            PIXEL EDITION • MULTI-AGENT POS
          </p>
        </div>

        {/* Stepped Pixel Loading Bar */}
        <div className="w-full h-6 bg-light-primary-container border-2 border-white p-1 flex gap-1">
          {Array.from({ length: 10 }).map((_, i) => (
            <div
              key={i}
              className={`flex-1 h-full ${
                i < 8 ? "bg-light-secondary-container" : "bg-light-primary-container animate-pixel-blink"
              }`}
            />
          ))}
        </div>

        <p className="font-mono text-[12px] text-light-on-primary-container">
          Menyiapkan Kasir FEFO &amp; 4 Agen Spesialis...
        </p>

        <Link
          href="/"
          className="px-5 py-2 bg-light-secondary-container text-light-on-secondary-container border-2 border-white rounded-md font-label text-label-md font-bold pixel-shadow-sm"
        >
          Masuk ke Dashboard
        </Link>
      </div>
    </div>
  );
}
