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
  const lastActionRef = useRef<
    | { type: "scroll"; dir: "down" | "up" }
    | { type: "kasir_add"; productQuery: string; qty: number }
    | null
  >(null);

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
      const lower = text
        .toLowerCase()
        .replace(/[.,!?]+$/g, "")
        .trim();

      const normalizeNums = (s: string) =>
        s
          .replace(/\b(?:satu|sebuah|sebiji|sebungkus)\b/g, "1")
          .replace(/\bdua\b/g, "2")
          .replace(/\btiga\b/g, "3")
          .replace(/\bempat\b/g, "4")
          .replace(/\blima\b/g, "5")
          .replace(/\benam\b/g, "6")
          .replace(/\btujuh\b/g, "7")
          .replace(/\bdelapan\b/g, "8")
          .replace(/\bsembilan\b/g, "9")
          .replace(/\bsepuluh\b/g, "10");

      const dispatchKasir = (payload: Record<string, unknown>, speech?: string) => {
        window.sessionStorage.setItem("warvis-voice-action", JSON.stringify(payload));
        window.dispatchEvent(new CustomEvent("warvis-voice-action", { detail: payload }));
        if (speech) speakFeedback(speech);
        router.push("/kasir");
        setTimeout(() => setTranscript(""), 2500);
      };

      // 0. Context repeat: "lagi", "sekali lagi", "ulang", "bawah lagi", "atas lagi"
      if (/^(?:lagi|sekali\s+lagi|ulang|ulangi|tambah\s+lagi)$/i.test(lower)) {
        const last = lastActionRef.current;
        if (last?.type === "scroll") {
          window.scrollBy({ top: last.dir === "down" ? 450 : -450, behavior: "smooth" });
          setTimeout(() => setTranscript(""), 1800);
          return;
        }
        if (last?.type === "kasir_add") {
          dispatchKasir(
            { type: "kasir", productQuery: last.productQuery, qty: 1, at: Date.now() },
            `Tambah 1 ${last.productQuery || "lagi"}`
          );
          return;
        }
      }

      // 1. Scroll & UI control commands
      if (/(?:paling|mentok)\s+bawah|ke\s+bawah\s+sekali/i.test(lower)) {
        lastActionRef.current = { type: "scroll", dir: "down" };
        window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
        setTimeout(() => setTranscript(""), 1800);
        return;
      }
      if (/(?:paling|mentok)\s+atas|ke\s+atas\s+sekali/i.test(lower)) {
        lastActionRef.current = { type: "scroll", dir: "up" };
        window.scrollTo({ top: 0, behavior: "smooth" });
        setTimeout(() => setTranscript(""), 1800);
        return;
      }
      if (
        /(?:scroll|skrol|gulir|geser|turun|ke\s+bawah).*\b(?:bawah|turun)\b|^(?:bawah|turun|bawah\s+lagi)$/i.test(
          lower
        )
      ) {
        lastActionRef.current = { type: "scroll", dir: "down" };
        window.scrollBy({ top: 450, behavior: "smooth" });
        setTimeout(() => setTranscript(""), 1800);
        return;
      }
      if (
        /(?:scroll|skrol|gulir|geser|naik|ke\s+atas).*\b(?:atas|naik)\b|^(?:atas|naik|atas\s+lagi)$/i.test(
          lower
        )
      ) {
        lastActionRef.current = { type: "scroll", dir: "up" };
        window.scrollBy({ top: -450, behavior: "smooth" });
        setTimeout(() => setTranscript(""), 1800);
        return;
      }
      if (/\b(?:kembali|mundur)\b/i.test(lower)) {
        speakFeedback("Kembali");
        router.back();
        setTimeout(() => setTranscript(""), 1800);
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
        setTimeout(() => setTranscript(""), 1800);
        return;
      }
      if (/mode\s+terang|tema\s+terang|light\s+mode/i.test(lower)) {
        document.documentElement.classList.remove("dark");
        window.localStorage.setItem("warvis-theme", "light");
        speakFeedback("Mode terang aktif");
        setTimeout(() => setTranscript(""), 1800);
        return;
      }

      // 2. Export CSV / Laporan action
      if (/(?:export|ekspor|unduh|download)\s*(?:data\s*)?(?:csv|laporan)/i.test(lower)) {
        const payload = { type: "laporan", command: "export_csv", at: Date.now() };
        window.sessionStorage.setItem("warvis-voice-action", JSON.stringify(payload));
        window.dispatchEvent(new CustomEvent("warvis-voice-action", { detail: payload }));
        speakFeedback("Mengekspor laporan CSV");
        router.push("/laporan");
        setTimeout(() => setTranscript(""), 2500);
        return;
      }

      // 3. Actionable Kasir voice commands
      if (/(?:kosongkan|hapus|bersihkan)\s+keranjang/i.test(lower)) {
        dispatchKasir({ type: "kasir", command: "clear", at: Date.now() }, "Keranjang dikosongkan");
        return;
      }

      if (/(?:bayar\s+sekarang|proses\s+transaksi|selesaikan\s+transaksi|checkout)/i.test(lower)) {
        dispatchKasir({ type: "kasir", command: "checkout", at: Date.now() }, "Membuka konfirmasi bayar");
        return;
      }

      const norm = normalizeNums(lower)
        .replace(/^(?:tolong|coba|silakan|fitur|eh|hai|warvis)\s+/gi, "")
        .replace(/^(?:ke|buka|cek)\s+(?:fitur\s+)?kasir\s*/i, "");

      // Case A: "tambahkan 2" / "tambah 3" (quantity only, repeats last product)
      const qtyOnlyMatch = /^(?:tambah(?:kan)?|masukkan|beli|ambil)\s+(\d+)$/i.exec(norm);
      if (qtyOnlyMatch) {
        const qty = Math.max(1, Number(qtyOnlyMatch[1]));
        const lastProd =
          lastActionRef.current?.type === "kasir_add" ? lastActionRef.current.productQuery : "";
        lastActionRef.current = { type: "kasir_add", productQuery: lastProd, qty };
        dispatchKasir(
          { type: "kasir", productQuery: lastProd, qty, useLastProduct: true, at: Date.now() },
          `Menambahkan ${qty} lagi`
        );
        return;
      }

      // Case B: "tambah 2 beras" OR "tambahkan beras 2 pembayaran qris"
      const qtyFirstMatch = /^(?:tambah(?:kan)?|masukkan|beli|ambil)\s+(\d+)\s+([a-z0-9\s]+?)(?:\s+(?:pembayaran|bayar|metode|pakai)\s+(tunai|qris|transfer))?$/i.exec(
        norm
      );
      const prodFirstMatch = /^(?:tambah(?:kan)?|masukkan|beli|ambil)\s+([a-z0-9\s]+?)(?:\s+(\d+))?(?:\s+(?:buah|pcs|biji|bungkus|botol|kg|kilo|liter))?(?:\s+(?:pembayaran|bayar|metode|pakai)\s+(tunai|qris|transfer))?$/i.exec(
        norm
      );
      const payOnly = /(?:pembayaran|bayar|metode|pakai)\s+(tunai|qris|transfer)/i.exec(lower);

      if (qtyFirstMatch || prodFirstMatch || payOnly) {
        const rawProd = qtyFirstMatch ? qtyFirstMatch[2] : prodFirstMatch?.[1] || "";
        const rawQty = qtyFirstMatch ? qtyFirstMatch[1] : prodFirstMatch?.[2] || "";
        const rawPay = qtyFirstMatch?.[3] || prodFirstMatch?.[3] || payOnly?.[1] || "";

        const cleanQuery = rawProd
          .replace(/\b(?:produk|barang|item|yang|sebanyak|buah|pcs|biji|bungkus|botol|kg|kilo|liter)\b/gi, " ")
          .replace(/\s+/g, " ")
          .trim();
        const qty = rawQty ? Math.max(1, Number(rawQty)) : 1;
        if (cleanQuery) {
          lastActionRef.current = { type: "kasir_add", productQuery: cleanQuery, qty };
        }
        dispatchKasir(
          {
            type: "kasir",
            productQuery: cleanQuery,
            qty,
            paymentMethod: rawPay.toLowerCase(),
            at: Date.now(),
          },
          cleanQuery
            ? `Menambahkan ${qty} ${cleanQuery} ke kasir`
            : `Mengubah pembayaran ke ${rawPay}`
        );
        return;
      }

      const matched = ROUTE_MAP.find((r) =>
        r.keywords.some((kw) => lower.includes(kw))
      );
      if (matched) {
        speakFeedback(`Membuka ${matched.label}`);
        router.push(matched.href);
        setTimeout(() => setTranscript(""), 2500);
        return;
      }

      // 4. Self-learning cache + Gemini AI Voice Intent fallback
      const LEARNED_KEY = "warvis-voice-learned";
      const executeAiIntent = (intent: {
        action?: string;
        direction?: "up" | "down" | "top" | "bottom";
        href?: string;
        label?: string;
        productQuery?: string;
        qty?: number;
        paymentMethod?: "tunai" | "qris" | "transfer";
        theme?: "dark" | "light";
        speech?: string;
      }) => {
        if (intent.speech) speakFeedback(intent.speech);
        switch (intent.action) {
          case "scroll":
            if (intent.direction === "bottom") {
              lastActionRef.current = { type: "scroll", dir: "down" };
              window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
            } else if (intent.direction === "top") {
              lastActionRef.current = { type: "scroll", dir: "up" };
              window.scrollTo({ top: 0, behavior: "smooth" });
            } else if (intent.direction === "up") {
              lastActionRef.current = { type: "scroll", dir: "up" };
              window.scrollBy({ top: -450, behavior: "smooth" });
            } else {
              lastActionRef.current = { type: "scroll", dir: "down" };
              window.scrollBy({ top: 450, behavior: "smooth" });
            }
            break;
          case "navigate":
            if (intent.href) router.push(intent.href);
            break;
          case "kasir_add":
            lastActionRef.current = {
              type: "kasir_add",
              productQuery: intent.productQuery || "",
              qty: intent.qty || 1,
            };
            dispatchKasir({
              type: "kasir",
              productQuery: intent.productQuery || "",
              qty: intent.qty || 1,
              paymentMethod: intent.paymentMethod || "",
              at: Date.now(),
            });
            break;
          case "kasir_pay":
            dispatchKasir({
              type: "kasir",
              paymentMethod: intent.paymentMethod || "tunai",
              at: Date.now(),
            });
            break;
          case "kasir_clear":
            dispatchKasir({ type: "kasir", command: "clear", at: Date.now() });
            break;
          case "kasir_checkout":
            dispatchKasir({ type: "kasir", command: "checkout", at: Date.now() });
            break;
          case "export_csv": {
            const payload = { type: "laporan", command: "export_csv", at: Date.now() };
            window.sessionStorage.setItem("warvis-voice-action", JSON.stringify(payload));
            window.dispatchEvent(new CustomEvent("warvis-voice-action", { detail: payload }));
            router.push("/laporan");
            break;
          }
          case "theme":
            if (intent.theme === "dark") {
              document.documentElement.classList.add("dark");
              window.localStorage.setItem("warvis-theme", "dark");
            } else {
              document.documentElement.classList.remove("dark");
              window.localStorage.setItem("warvis-theme", "light");
            }
            break;
          case "back":
            router.back();
            break;
          case "reload":
            window.location.reload();
            break;
          default:
            router.push(`/asisten?q=${encodeURIComponent(text)}`);
            break;
        }
      };

      try {
        const learnedRaw = window.localStorage.getItem(LEARNED_KEY);
        const learnedMap = learnedRaw ? (JSON.parse(learnedRaw) as Record<string, unknown>) : {};
        if (learnedMap[lower]) {
          executeAiIntent(learnedMap[lower] as Record<string, unknown>);
          setTimeout(() => setTranscript(""), 2500);
          return;
        }
      } catch {
        // ignore
      }

      void (async () => {
        try {
          const res = await fetch("/api/voice-intent", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              transcript: text,
              currentPath: window.location.pathname,
            }),
          });
          if (res.ok) {
            const json = await res.json();
            const intent = json?.intent;
            if (intent?.action) {
              if (intent.action !== "ask_assistant") {
                try {
                  const raw = window.localStorage.getItem(LEARNED_KEY);
                  const map = raw ? JSON.parse(raw) : {};
                  map[lower] = intent;
                  window.localStorage.setItem(LEARNED_KEY, JSON.stringify(map));
                } catch {
                  // ignore
                }
              }
              executeAiIntent(intent);
              setTimeout(() => setTranscript(""), 2500);
              return;
            }
          }
        } catch {
          // ignore
        }
        speakFeedback("Menanyakan ke Asisten Warvis");
        router.push(`/asisten?q=${encodeURIComponent(text)}`);
        setTimeout(() => setTranscript(""), 2500);
      })();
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
