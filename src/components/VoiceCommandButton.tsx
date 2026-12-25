"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useThemeMode } from "./ThemeProvider";
import { useWarvis } from "./WarvisProvider";

export const VOICE_ENABLED_KEY = "warvis-voice-enabled";
export const VOICE_TTS_KEY = "warvis-voice-tts";
export const VOICE_VOLUME_KEY = "warvis-voice-volume";
export const VOICE_INPUT_DEVICE_KEY = "warvis-voice-input-device";

const LEARNED_KEY = "warvis-voice-learned-v2";
const EMPLOYEE_ALLOWED_HREFS = new Set([
  "/",
  "/kasir",
  "/barang-stok",
  "/barang-masuk",
  "/barang-keluar",
  "/promo",
]);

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

interface SpeechRecErrorEvent {
  error?: string;
}

interface SpeechRecInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: SpeechRecEvent) => void) | null;
  onerror: ((e: SpeechRecErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface VoiceSettingsPatch {
  storeName?: string;
  ownerName?: string;
  province?: string;
  homeRegion?: string;
  minMarginPct?: number;
  maxPurchaseBudget?: number;
  emailAlertsEnabled?: boolean;
}

interface VoiceIntent {
  action?: string;
  direction?: "up" | "down" | "top" | "bottom";
  href?: string;
  label?: string;
  settingsPatch?: VoiceSettingsPatch;
  productQuery?: string;
  qty?: number;
  paymentMethod?: "tunai" | "qris" | "transfer";
  theme?: "dark" | "light";
  speech?: string;
}

const ROUTE_MAP: Array<{
  keywords: string[];
  href: string;
  label: string;
  ownerOnly?: boolean;
}> = [
  {
    keywords: ["barang masuk", "nota masuk", "kulakan", "restok", "restock"],
    href: "/barang-masuk",
    label: "Barang Masuk",
  },
  {
    keywords: ["barang keluar", "barang rusak", "tarik rak", "retur"],
    href: "/barang-keluar",
    label: "Barang Keluar",
  },
  {
    keywords: ["kalender", "jadwal belanja", "rencana belanja"],
    href: "/kalender-belanja",
    label: "Kalender Belanja",
  },
  {
    keywords: ["arus kas", "keuangan", "pemasukan", "pengeluaran", "kas toko", "saldo kas"],
    href: "/keuangan",
    label: "Keuangan",
    ownerOnly: true,
  },
  {
    keywords: ["analisis wilayah", "peta harga", "wilayah", "peta", "provinsi", "kabupaten", "daerah"],
    href: "/analisis-wilayah",
    label: "Analisis Wilayah",
    ownerOnly: true,
  },
  {
    keywords: ["analisis ai", "analisis", "analisa", "prediksi", "grafik", "tren"],
    href: "/analisis-ai",
    label: "Analisis AI",
    ownerOnly: true,
  },
  {
    keywords: ["barang dan stok", "barang stok", "cek stok", "stok", "gudang", "produk"],
    href: "/barang-stok",
    label: "Barang & Stok",
  },
  {
    keywords: ["kasir", "jualan", "transaksi", "checkout"],
    href: "/kasir",
    label: "Kasir",
  },
  {
    keywords: ["promo", "diskon", "kadaluarsa", "kedaluwarsa", "expired", "exp"],
    href: "/promo",
    label: "Promo & Kedaluwarsa",
  },
  {
    keywords: ["asisten warvis", "asisten", "ngobrol", "chat ai"],
    href: "/asisten",
    label: "Asisten Warvis",
    ownerOnly: true,
  },
  {
    keywords: ["laporan", "riwayat", "audit log", "history"],
    href: "/laporan",
    label: "Laporan & Riwayat",
    ownerOnly: true,
  },
  {
    keywords: ["pengaturan", "setting", "setelan", "perangkat"],
    href: "/pengaturan",
    label: "Pengaturan",
    ownerOnly: true,
  },
  {
    keywords: ["dashboard", "beranda", "halaman utama", "home"],
    href: "/",
    label: "Dashboard",
  },
];

function escapeRegex(str: string) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasKeyword(text: string, kw: string) {
  return new RegExp(`\\b${escapeRegex(kw)}\\b`, "i").test(text);
}

export default function VoiceCommandButton() {
  const router = useRouter();
  const { user, data, refresh, showToast } = useWarvis();
  const { isDark, toggleTheme } = useThemeMode();
  const isOwner = user?.role !== "employee";

  const [enabled, setEnabled] = useState(true);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const recRef = useRef<SpeechRecInstance | null>(null);
  const shouldListenRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const hideTimerRef = useRef<number | null>(null);
  const isDarkRef = useRef(isDark);
  const settingsRef = useRef(data.settings);
  const lastActionRef = useRef<
    | { type: "scroll"; dir: "down" | "up" }
    | { type: "kasir_add"; productQuery: string; qty: number }
    | null
  >(null);

  useEffect(() => {
    isDarkRef.current = isDark;
  }, [isDark]);

  useEffect(() => {
    settingsRef.current = data.settings;
  }, [data.settings]);

  const showTempTranscript = (msg: string, ms = 2400) => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    setTranscript(msg);
    hideTimerRef.current = window.setTimeout(() => {
      setTranscript("");
    }, ms);
  };

  const speakFeedback = (text: string) => {
    if (typeof window === "undefined") return;
    const ttsOn = window.localStorage.getItem(VOICE_TTS_KEY) !== "false";
    if (!ttsOn || !("speechSynthesis" in window)) return;
    const volRaw = Number(window.localStorage.getItem(VOICE_VOLUME_KEY) ?? "1");
    const volume = Number.isFinite(volRaw) ? Math.min(1, Math.max(0, volRaw)) : 1;

    window.speechSynthesis.cancel();
    isSpeakingRef.current = true;
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "id-ID";
    utter.rate = 1.05;
    utter.volume = volume;
    utter.onend = () => {
      window.setTimeout(() => {
        isSpeakingRef.current = false;
      }, 350);
    };
    utter.onerror = () => {
      isSpeakingRef.current = false;
    };
    window.speechSynthesis.speak(utter);
  };

  useEffect(() => {
    const sync = () => {
      setEnabled(window.localStorage.getItem(VOICE_ENABLED_KEY) !== "false");
    };
    sync();
    window.addEventListener("warvis-voice-settings", sync);
    return () => {
      shouldListenRef.current = false;
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      recRef.current?.stop();
      window.removeEventListener("warvis-voice-settings", sync);
    };
  }, []);

  if (!enabled) return null;

  const canAccessHref = (href: string) => isOwner || EMPLOYEE_ALLOWED_HREFS.has(href);

  const navigateSafe = (href: string, label: string) => {
    if (!canAccessHref(href)) {
      speakFeedback("Halaman ini khusus pemilik toko");
      showTempTranscript("Akses khusus pemilik toko");
      return;
    }
    speakFeedback(`Membuka ${label}`);
    router.push(href);
    showTempTranscript(`Membuka ${label}`);
  };

  const applyTheme = (mode: "dark" | "light") => {
    const wantDark = mode === "dark";
    if (isDarkRef.current !== wantDark) {
      toggleTheme();
    }
    speakFeedback(wantDark ? "Mode gelap aktif" : "Mode terang aktif");
    showTempTranscript(wantDark ? "Mode gelap aktif" : "Mode terang aktif", 1800);
  };

  const applySettingsPatch = async (patch: VoiceSettingsPatch, speech?: string) => {
    if (!isOwner) {
      speakFeedback("Mengubah pengaturan khusus pemilik toko");
      showTempTranscript("Akses khusus pemilik toko");
      return;
    }

    const current = (settingsRef.current || {}) as {
      storeName?: string;
      ownerName?: string;
      province?: string;
      homeRegion?: string;
      minMarginPct?: number;
      maxPurchaseBudget?: number;
      notificationEmail?: string;
      emailAlertsEnabled?: boolean;
    };

    const payload = {
      storeName: patch.storeName ?? current.storeName ?? "Toko Warvis",
      ownerName: patch.ownerName ?? current.ownerName ?? user?.name ?? "Pemilik Toko",
      province: patch.province ?? current.province ?? "DI Yogyakarta",
      homeRegion: patch.homeRegion ?? current.homeRegion ?? "Kota Yogyakarta",
      minMarginPct: patch.minMarginPct ?? current.minMarginPct ?? 5,
      ...(patch.maxPurchaseBudget !== undefined
        ? { maxPurchaseBudget: patch.maxPurchaseBudget }
        : current.maxPurchaseBudget !== undefined
        ? { maxPurchaseBudget: current.maxPurchaseBudget }
        : {}),
      ...(current.notificationEmail !== undefined
        ? { notificationEmail: current.notificationEmail }
        : {}),
      ...(patch.emailAlertsEnabled !== undefined
        ? { emailAlertsEnabled: patch.emailAlertsEnabled }
        : current.emailAlertsEnabled !== undefined
        ? { emailAlertsEnabled: current.emailAlertsEnabled }
        : {}),
    };

    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan pengaturan.");

      const msg = speech || "Pengaturan toko berhasil diperbarui.";
      speakFeedback(msg);
      showTempTranscript(msg, 2800);
      showToast(msg, "success");
      await refresh();
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Gagal menyimpan pengaturan.";
      speakFeedback("Gagal mengubah pengaturan");
      showTempTranscript(errMsg, 3000);
      showToast(errMsg, "error");
    }
  };

  const startRecognition = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      showTempTranscript("Browser tidak mendukung perintah suara.");
      shouldListenRef.current = false;
      setListening(false);
      return;
    }

    const rec = new Rec();
    rec.lang = "id-ID";
    rec.continuous = true;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    recRef.current = rec;

    rec.onresult = (e) => {
      if (isSpeakingRef.current) return;

      const idx = Math.max(0, (e.results.length || 1) - 1);
      const text = e.results?.[idx]?.[0]?.transcript?.trim() || "";
      if (!text) return;

      showTempTranscript(text, 2800);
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
        showTempTranscript(speech || text);
      };

      const askAssistantFallback = (queryText: string) => {
        if (!isOwner) {
          speakFeedback("Perintah belum dikenali");
          showTempTranscript("Perintah belum dikenali");
          return;
        }
        speakFeedback("Menanyakan ke Asisten Warvis");
        router.push(`/asisten?q=${encodeURIComponent(queryText)}`);
        showTempTranscript(`Tanya AI: ${queryText}`);
      };

      const executeAiIntent = (intent: VoiceIntent) => {
        switch (intent.action) {
          case "update_settings":
            if (intent.settingsPatch) {
              void applySettingsPatch(intent.settingsPatch, intent.speech);
            }
            break;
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
            if (intent.speech) speakFeedback(intent.speech);
            break;
          case "navigate":
            if (intent.href) {
              navigateSafe(intent.href, intent.label || "halaman");
            }
            break;
          case "kasir_add":
            lastActionRef.current = {
              type: "kasir_add",
              productQuery: intent.productQuery || "",
              qty: intent.qty || 1,
            };
            dispatchKasir(
              {
                type: "kasir",
                productQuery: intent.productQuery || "",
                qty: intent.qty || 1,
                paymentMethod: intent.paymentMethod || "",
                at: Date.now(),
              },
              intent.speech
            );
            break;
          case "kasir_pay":
            dispatchKasir(
              {
                type: "kasir",
                paymentMethod: intent.paymentMethod || "tunai",
                at: Date.now(),
              },
              intent.speech
            );
            break;
          case "kasir_clear":
            dispatchKasir({ type: "kasir", command: "clear", at: Date.now() }, intent.speech);
            break;
          case "kasir_checkout":
            dispatchKasir({ type: "kasir", command: "checkout", at: Date.now() }, intent.speech);
            break;
          case "export_csv": {
            if (!isOwner) {
              speakFeedback("Ekspor laporan khusus pemilik toko");
              showTempTranscript("Akses khusus pemilik toko");
              return;
            }
            const payload = { type: "laporan", command: "export_csv", at: Date.now() };
            window.sessionStorage.setItem("warvis-voice-action", JSON.stringify(payload));
            window.dispatchEvent(new CustomEvent("warvis-voice-action", { detail: payload }));
            if (intent.speech) speakFeedback(intent.speech);
            router.push("/laporan");
            break;
          }
          case "theme":
            applyTheme(intent.theme === "dark" ? "dark" : "light");
            break;
          case "back":
            if (intent.speech) speakFeedback(intent.speech);
            router.back();
            break;
          case "reload":
            window.location.reload();
            break;
          default:
            askAssistantFallback(text);
            break;
        }
      };

      const runVoiceIntentApi = (skipCache = false) => {
        if (!skipCache) {
          try {
            const learnedRaw = window.localStorage.getItem(LEARNED_KEY);
            const learnedMap = learnedRaw
              ? (JSON.parse(learnedRaw) as Record<string, VoiceIntent>)
              : {};
            if (learnedMap[lower]) {
              executeAiIntent(learnedMap[lower]);
              return;
            }
          } catch {
            // ignore storage errors
          }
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
              const intent = json?.intent as VoiceIntent | undefined;
              if (intent?.action) {
                if (
                  !skipCache &&
                  intent.action !== "ask_assistant" &&
                  intent.action !== "update_settings"
                ) {
                  try {
                    const raw = window.localStorage.getItem(LEARNED_KEY);
                    const map = raw ? (JSON.parse(raw) as Record<string, VoiceIntent>) : {};
                    map[lower] = intent;
                    window.localStorage.setItem(LEARNED_KEY, JSON.stringify(map));
                  } catch {
                    // ignore storage errors
                  }
                }
                executeAiIntent(intent);
                return;
              }
            }
          } catch {
            // ignore network errors
          }
          askAssistantFallback(text);
        })();
      };

      // 0. Context repeat
      if (/^(?:lagi|sekali\s+lagi|ulang|ulangi|tambah\s+lagi)$/i.test(lower)) {
        const last = lastActionRef.current;
        if (last?.type === "scroll") {
          window.scrollBy({ top: last.dir === "down" ? 450 : -450, behavior: "smooth" });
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

      // 1. Scroll & UI control
      if (/(?:paling|mentok)\s+bawah|ke\s+bawah\s+sekali/i.test(lower)) {
        lastActionRef.current = { type: "scroll", dir: "down" };
        window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
        return;
      }
      if (/(?:paling|mentok)\s+atas|ke\s+atas\s+sekali/i.test(lower)) {
        lastActionRef.current = { type: "scroll", dir: "up" };
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      if (
        /(?:scroll|skrol|gulir|geser|turun)\s+(?:ke\s+)?bawah|^(?:bawah|turun|bawah\s+lagi)$/i.test(
          lower
        )
      ) {
        lastActionRef.current = { type: "scroll", dir: "down" };
        window.scrollBy({ top: 450, behavior: "smooth" });
        return;
      }
      if (
        /(?:scroll|skrol|gulir|geser|naik)\s+(?:ke\s+)?atas|^(?:atas|naik|atas\s+lagi)$/i.test(
          lower
        )
      ) {
        lastActionRef.current = { type: "scroll", dir: "up" };
        window.scrollBy({ top: -450, behavior: "smooth" });
        return;
      }
      if (/^(?:kembali|mundur|halaman sebelumnya)$/i.test(lower)) {
        speakFeedback("Kembali");
        router.back();
        return;
      }
      if (/^(?:refresh|muat ulang|reload)$/i.test(lower)) {
        window.location.reload();
        return;
      }
      if (/mode\s+gelap|tema\s+gelap|dark\s+mode/i.test(lower)) {
        applyTheme("dark");
        return;
      }
      if (/mode\s+terang|tema\s+terang|light\s+mode/i.test(lower)) {
        applyTheme("light");
        return;
      }

      // 2. Settings change commands go straight to Gemini /api/voice-intent (never cached)
      if (
        /\b(?:ganti|ubah|set|atur|aktifkan|matikan|nonaktifkan)\b.*\b(?:nama|toko|provinsi|kota|kabupaten|daerah|margin|batas|budget|modal|email|notifikasi)\b/i.test(
          lower
        )
      ) {
        showTempTranscript("Memproses perubahan pengaturan...", 3000);
        runVoiceIntentApi(true);
        return;
      }

      // 3. Export CSV (owner only)
      if (/(?:export|ekspor|unduh|download)\s*(?:data\s*)?(?:csv|laporan)/i.test(lower)) {
        if (!isOwner) {
          speakFeedback("Ekspor laporan khusus pemilik toko");
          showTempTranscript("Akses khusus pemilik toko");
          return;
        }
        const payload = { type: "laporan", command: "export_csv", at: Date.now() };
        window.sessionStorage.setItem("warvis-voice-action", JSON.stringify(payload));
        window.dispatchEvent(new CustomEvent("warvis-voice-action", { detail: payload }));
        speakFeedback("Mengekspor laporan CSV");
        router.push("/laporan");
        return;
      }

      // 4. Explicit questions go straight to Asisten Warvis
      if (/\b(?:tanya|kenapa|gimana|bagaimana|rekomendasi|saran)\b/i.test(lower)) {
        askAssistantFallback(text);
        return;
      }

      // 5. Kasir actions
      if (/(?:kosongkan|hapus|bersihkan)\s+keranjang/i.test(lower)) {
        dispatchKasir({ type: "kasir", command: "clear", at: Date.now() }, "Keranjang dikosongkan");
        return;
      }
      if (/(?:bayar\s+sekarang|proses\s+transaksi|selesaikan\s+transaksi|checkout)/i.test(lower)) {
        dispatchKasir(
          { type: "kasir", command: "checkout", at: Date.now() },
          "Membuka konfirmasi bayar"
        );
        return;
      }

      const norm = normalizeNums(lower)
        .replace(/^(?:tolong|coba|silakan|fitur|eh|hai|warvis)\s+/gi, "")
        .replace(/^(?:ke|buka|cek)\s+(?:fitur\s+)?kasir\s*/i, "");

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

      const qtyFirstMatch =
        /^(?:tambah(?:kan)?|masukkan|beli|ambil)\s+(\d+)\s+([a-z0-9\s]+?)(?:\s+(?:pembayaran|bayar|metode|pakai)\s+(tunai|qris|transfer))?$/i.exec(
          norm
        );
      const prodFirstMatch =
        /^(?:tambah(?:kan)?|masukkan|beli|ambil)\s+([a-z0-9\s]+?)(?:\s+(\d+))?(?:\s+(?:buah|pcs|biji|bungkus|botol|kg|kilo|liter))?(?:\s+(?:pembayaran|bayar|metode|pakai)\s+(tunai|qris|transfer))?$/i.exec(
          norm
        );
      const payOnly = /(?:pembayaran|bayar|metode|pakai)\s+(tunai|qris|transfer)/i.exec(lower);

      if (qtyFirstMatch || prodFirstMatch || payOnly) {
        const rawProd = qtyFirstMatch ? qtyFirstMatch[2] : prodFirstMatch?.[1] || "";
        const rawQty = qtyFirstMatch ? qtyFirstMatch[1] : prodFirstMatch?.[2] || "";
        const rawPay = qtyFirstMatch?.[3] || prodFirstMatch?.[3] || payOnly?.[1] || "";

        const cleanQuery = rawProd
          .replace(
            /\b(?:produk|barang|item|yang|sebanyak|buah|pcs|biji|bungkus|botol|kg|kilo|liter)\b/gi,
            " "
          )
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

      // 6. Strict word-boundary navigation match
      const matched = ROUTE_MAP.find((r) =>
        r.keywords.some((kw) => hasKeyword(lower, kw))
      );
      if (matched) {
        navigateSafe(matched.href, matched.label);
        return;
      }

      // 7. Fallback to Gemini AI Voice Intent
      runVoiceIntentApi(false);
    };

    rec.onerror = (e) => {
      const code = e?.error || "";
      if (code === "not-allowed" || code === "service-not-allowed") {
        shouldListenRef.current = false;
        setListening(false);
        showTempTranscript("Izin mikrofon ditolak browser.", 3500);
        return;
      }
      if (code === "audio-capture") {
        shouldListenRef.current = false;
        setListening(false);
        showTempTranscript("Mikrofon tidak ditemukan.", 3500);
        return;
      }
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

    try {
      setTranscript("Mendengarkan...");
      setListening(true);
      rec.start();
    } catch {
      shouldListenRef.current = false;
      setListening(false);
      showTempTranscript("Gagal menyalakan mikrofon.");
    }
  };

  const handleToggle = () => {
    if (listening) {
      shouldListenRef.current = false;
      window.speechSynthesis?.cancel();
      isSpeakingRef.current = false;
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
            ? "bg-light-error text-white"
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
