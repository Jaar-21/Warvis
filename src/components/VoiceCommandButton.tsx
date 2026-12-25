"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

export const VOICE_ENABLED_KEY = "warvis-voice-enabled";
export const VOICE_TTS_KEY = "warvis-voice-tts";
export const VOICE_VOLUME_KEY = "warvis-voice-volume";
export const VOICE_INPUT_DEVICE_KEY = "warvis-voice-input-device";

interface SpeechRecResult {
  isFinal?: boolean;
  0: { transcript: string };
}

interface SpeechRecEvent {
  resultIndex?: number;
  results: {
    length: number;
    [index: number]: SpeechRecResult;
  };
}

interface SpeechRecInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: SpeechRecEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function speakFeedback(text: string) {
  if (typeof window === "undefined") return;
  const ttsOn = window.localStorage.getItem(VOICE_TTS_KEY) !== "false";
  if (!ttsOn || !("speechSynthesis" in window)) return;
  const volRaw = Number(window.localStorage.getItem(VOICE_VOLUME_KEY) ?? "1");
  const volume = Number.isFinite(volRaw) ? Math.min(1, Math.max(0, volRaw)) : 1;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = "id-ID";
  utter.rate = 1.05;
  utter.volume = volume;
  window.speechSynthesis.speak(utter);
}

const ROUTE_MAP: Array<{ keywords: string[]; href: string; label: string }> = [
  { keywords: ["keuangan", "arus kas", "uang", "pengeluaran", "pemasukan"], href: "/keuangan", label: "Keuangan" },
  { keywords: ["kasir", "jualan", "transaksi", "checkout"], href: "/kasir", label: "Kasir" },
  { keywords: ["barang masuk", "kulakan", "restok", "restock", "nota masuk"], href: "/barang-masuk", label: "Barang Masuk" },
  { keywords: ["barang keluar", "rusak", "retur"], href: "/barang-keluar", label: "Barang Keluar" },
  { keywords: ["stok", "barang", "gudang", "produk"], href: "/barang-stok", label: "Barang & Stok" },
  { keywords: ["wilayah", "peta", "daerah", "provinsi", "kabupaten"], href: "/analisis-wilayah", label: "Analisis Wilayah" },
  { keywords: ["analisis", "analisa", "tren", "grafik"], href: "/analisis-ai", label: "Analisis AI" },
  { keywords: ["promo", "diskon", "kadaluarsa", "kedaluwarsa", "exp"], href: "/promo", label: "Promo & Kedaluwarsa" },
  { keywords: ["asisten", "warvis", "tanya", "chat"], href: "/asisten", label: "Asisten Warvis" },
  { keywords: ["laporan", "riwayat", "history", "ekspor"], href: "/laporan", label: "Laporan & Riwayat" },
  { keywords: ["pengaturan", "setting", "setelan", "qr", "perangkat"], href: "/pengaturan", label: "Pengaturan" },
  { keywords: ["karyawan", "pegawai", "staff"], href: "/kelola-karyawan", label: "Kelola Karyawan" },
  { keywords: ["dashboard", "beranda", "utama", "home"], href: "/", label: "Dashboard" },
];

export default function VoiceCommandButton() {
  const router = useRouter();
  const [enabled, setEnabled] = useState(true);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const recRef = useRef<SpeechRecInstance | null>(null);
  const shouldListenRef = useRef(false);

  useEffect(() => {
    const sync = () => {
      setEnabled(window.localStorage.getItem(VOICE_ENABLED_KEY) !== "false");
    };
    sync();
    window.addEventListener("warvis-voice-settings", sync);
    return () => {
      shouldListenRef.current = false;
      recRef.current?.stop();
      window.removeEventListener("warvis-voice-settings", sync);
    };
  }, []);

  if (!enabled) return null;

  const startRecognition = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      setTranscript("Browser tidak mendukung perintah suara.");
      setTimeout(() => setTranscript(""), 2500);
      return;
    }

    const rec = new Rec();
    rec.lang = "id-ID";
    rec.continuous = true;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    recRef.current = rec;

    rec.onresult = (e) => {
      const idx = Math.max(0, (e.results.length || 1) - 1);
      const text = e.results?.[idx]?.[0]?.transcript?.trim() || "";
      if (!text) return;
      setTranscript(text);
      const lower = text.toLowerCase();

      // 1. Scroll & UI control commands
      if (/(?:paling|mentok)\s+bawah|ke\s+bawah\s+sekali/i.test(lower)) {
        window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
        setTimeout(() => setTranscript(""), 2000);
        return;
      }
      if (/(?:paling|mentok)\s+atas|ke\s+atas\s+sekali/i.test(lower)) {
        window.scrollTo({ top: 0, behavior: "smooth" });
        setTimeout(() => setTranscript(""), 2000);
        return;
      }
      if (/(?:scroll|skrol|gulir|geser|turun).*\b(?:bawah|turun)\b|\bturun\b/i.test(lower)) {
        window.scrollBy({ top: 450, behavior: "smooth" });
        setTimeout(() => setTranscript(""), 2000);
        return;
      }
      if (/(?:scroll|skrol|gulir|geser|naik).*\b(?:atas|naik)\b|\bnaik\b/i.test(lower)) {
        window.scrollBy({ top: -450, behavior: "smooth" });
        setTimeout(() => setTranscript(""), 2000);
        return;
      }
      if (/\b(?:kembali|mundur)\b/i.test(lower)) {
        speakFeedback("Kembali");
        router.back();
        setTimeout(() => setTranscript(""), 2000);
        return;
      }
      if (/\b(?:refresh|muat ulang)\b/i.test(lower)) {
        window.location.reload();
        return;
      }
      if (/mode\s+gelap|tema\s+gelap|dark\s+mode/i.test(lower)) {
        document.documentElement.classList.add("dark");
        window.localStorage.setItem("warvis-theme", "dark");
        speakFeedback("Mode gelap aktif");
        setTimeout(() => setTranscript(""), 2000);
        return;
      }
      if (/mode\s+terang|tema\s+terang|light\s+mode/i.test(lower)) {
        document.documentElement.classList.remove("dark");
        window.localStorage.setItem("warvis-theme", "light");
        speakFeedback("Mode terang aktif");
        setTimeout(() => setTranscript(""), 2000);
        return;
      }

      // 2. Actionable Kasir voice commands
      if (/(?:kosongkan|hapus|bersihkan)\s+keranjang/i.test(lower)) {
        const actionPayload = { type: "kasir", command: "clear", at: Date.now() };
        window.sessionStorage.setItem("warvis-voice-action", JSON.stringify(actionPayload));
        window.dispatchEvent(new CustomEvent("warvis-voice-action", { detail: actionPayload }));
        speakFeedback("Keranjang dikosongkan");
        router.push("/kasir");
        setTimeout(() => setTranscript(""), 2500);
        return;
      }

      if (/(?:bayar\s+sekarang|proses\s+transaksi|selesaikan\s+transaksi|checkout)/i.test(lower)) {
        const actionPayload = { type: "kasir", command: "checkout", at: Date.now() };
        window.sessionStorage.setItem("warvis-voice-action", JSON.stringify(actionPayload));
        window.dispatchEvent(new CustomEvent("warvis-voice-action", { detail: actionPayload }));
        speakFeedback("Membuka konfirmasi bayar");
        router.push("/kasir");
        setTimeout(() => setTranscript(""), 2500);
        return;
      }

      const normalizedForKasir = lower
        .replace(/^(?:tolong|coba|silakan|fitur)\s+/gi, "")
        .replace(/^(?:ke|buka|cek)\s+(?:fitur\s+)?kasir\s*/i, "")
        .replace(/\b(?:satu)\b/g, "1")
        .replace(/\b(?:dua)\b/g, "2")
        .replace(/\b(?:tiga)\b/g, "3")
        .replace(/\b(?:empat)\b/g, "4")
        .replace(/\b(?:lima)\b/g, "5")
        .replace(/\b(?:enam)\b/g, "6")
        .replace(/\b(?:tujuh)\b/g, "7")
        .replace(/\b(?:delapan)\b/g, "8")
        .replace(/\b(?:sembilan)\b/g, "9")
        .replace(/\b(?:sepuluh)\b/g, "10");

      const hasAdd = /(?:tambah(?:kan)?|masukkan|beli|ambil)\s+([a-z0-9\s]+?)(?:\s+(\d+))?(?:\s+(?:buah|pcs|biji|bungkus|botol|kg|kilo|liter))?(?:\s+(?:pembayaran|bayar|metode|pakai)\s+(tunai|qris|transfer))?$/i.exec(
        normalizedForKasir
      );
      const payOnly = /(?:pembayaran|bayar|metode|pakai)\s+(tunai|qris|transfer)/i.exec(lower);

      if (hasAdd || payOnly) {
        const rawQuery = (hasAdd?.[1] || "")
          .replace(/\b(?:produk|barang|item|yang|sebanyak|buah|pcs|biji|bungkus|botol|kg|kilo|liter)\b/gi, " ")
          .replace(/\s+/g, " ")
          .trim();
        const actionPayload = {
          type: "kasir",
          productQuery: rawQuery,
          qty: hasAdd?.[2] ? Math.max(1, Number(hasAdd[2])) : 1,
          paymentMethod: (hasAdd?.[3] || payOnly?.[1] || "").toLowerCase() as
            | "tunai"
            | "qris"
            | "transfer"
            | "",
          at: Date.now(),
        };
        window.sessionStorage.setItem("warvis-voice-action", JSON.stringify(actionPayload));
        window.dispatchEvent(new CustomEvent("warvis-voice-action", { detail: actionPayload }));
        speakFeedback(
          actionPayload.productQuery
            ? `Menambahkan ${actionPayload.productQuery} ke kasir`
            : `Mengubah pembayaran ke ${actionPayload.paymentMethod}`
        );
        router.push("/kasir");
        setTimeout(() => setTranscript(""), 2500);
        return;
      }

      const matched = ROUTE_MAP.find((r) =>
        r.keywords.some((kw) => lower.includes(kw))
      );
      if (matched) {
        speakFeedback(`Membuka ${matched.label}`);
        router.push(matched.href);
      } else {
        speakFeedback("Menanyakan ke Asisten Warvis");
        router.push(`/asisten?q=${encodeURIComponent(text)}`);
      }
      setTimeout(() => setTranscript(""), 2500);
    };

    rec.onerror = () => {
      if (!shouldListenRef.current) setListening(false);
    };

    rec.onend = () => {
      if (shouldListenRef.current) {
        try {
          rec.start();
        } catch {
          setListening(false);
          shouldListenRef.current = false;
        }
      } else {
        setListening(false);
      }
    };

    setTranscript("Mendengarkan terus...");
    setListening(true);
    rec.start();
  };

  const handleToggle = () => {
    if (listening) {
      shouldListenRef.current = false;
      recRef.current?.stop();
      setListening(false);
      setTranscript("");
      return;
    }
    shouldListenRef.current = true;
    startRecognition();
  };

  return (
    <div className="relative flex items-center">
      <button
        type="button"
        onClick={handleToggle}
        aria-label="Perintah Suara"
        title="Perintah Suara (klik lalu bicara)"
        className={`min-h-11 min-w-11 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 border-2 border-light-primary rounded-md font-label text-label-md font-bold pixel-shadow-sm transition-colors ${
          listening
            ? "bg-light-error text-white animate-pulse"
            : "bg-light-secondary-container text-light-on-secondary-container hover:bg-light-secondary"
        }`}
      >
        <span className="material-symbols-outlined text-[18px]">
          {listening ? "mic_off" : "mic"}
        </span>
        <span className="hidden xl:inline">{listening ? "Dengar..." : "Suara"}</span>
      </button>

      {transcript && (
        <div className="absolute right-0 top-[calc(100%+8px)] z-50 whitespace-nowrap px-3 py-1.5 bg-light-primary text-light-secondary-container border-2 border-light-secondary-container rounded-md font-mono text-[11px] font-bold pixel-shadow-sm">
          “{transcript}”
        </div>
      )}
    </div>
  );
}
