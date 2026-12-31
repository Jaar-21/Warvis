"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useThemeMode } from "./ThemeProvider";
import { useWarvis } from "./WarvisProvider";
import { PROVINCE_MAPS, PROVINCE_NAMES } from "@/lib/provinces";
import { formatRupiah } from "@/lib/utils";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

export const VOICE_ENABLED_KEY = "warvis-voice-enabled";
export const VOICE_TTS_KEY = "warvis-voice-tts";
export const VOICE_VOLUME_KEY = "warvis-voice-volume";
export const VOICE_INPUT_DEVICE_KEY = "warvis-voice-input-device";

const LEARNED_KEY = "warvis-voice-learned-v3";
const EMPLOYEE_ALLOWED_HREFS = new Set([
  "/",
  "/kasir",
  "/barang-stok",
  "/barang-masuk",
  "/barang-keluar",
  "/promo",
]);

const PROVINCE_ALIASES: Record<string, string> = {
  kaltim: "Kalimantan Timur",
  kaltara: "Kalimantan Utara",
  kalsel: "Kalimantan Selatan",
  kalbar: "Kalimantan Barat",
  kalteng: "Kalimantan Tengah",
  jogja: "DI Yogyakarta",
  yogyakarta: "DI Yogyakarta",
  diy: "DI Yogyakarta",
  jabar: "Jawa Barat",
  jatim: "Jawa Timur",
  jateng: "Jawa Tengah",
  jakarta: "DKI Jakarta",
  dki: "DKI Jakarta",
  sumut: "Sumatera Utara",
  sumbar: "Sumatera Barat",
  sumsel: "Sumatera Selatan",
  sulsel: "Sulawesi Selatan",
  sulut: "Sulawesi Utara",
};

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
  notificationEmail?: string;
}

interface VoiceIntent {
  action?: string;
  direction?: "up" | "down" | "top" | "bottom";
  href?: string;
  label?: string;
  settingsPatch?: VoiceSettingsPatch;
  productQuery?: string;
  sellPrice?: number;
  qty?: number;
  paidAmount?: number;
  paymentMethod?: "tunai" | "qris" | "transfer";
  decision?: "setujui" | "tolak";
  actionQuery?: string;
  reportTab?: "masuk" | "keluar" | "transaksi" | "audit";
  emailReportType?: "test" | "alerts" | "daily_summary";
  summaryTopic?: "omzet" | "stok_kritis" | "fefo" | "persetujuan";
  theme?: "dark" | "light";
  speech?: string;
}

const ROUTE_MAP: Array<{
  keywords: string[];
  href: string;
  label: string;
  ownerOnly?: boolean;
}> = [
  { keywords: ["kalender belanja", "kalender", "jadwal belanja"], href: "/kalender-belanja", label: "Kalender Belanja", ownerOnly: true },
  { keywords: ["barang masuk", "nota masuk", "kulakan", "restok", "restock"], href: "/barang-masuk", label: "Barang Masuk" },
  { keywords: ["barang keluar", "barang rusak", "tarik rak", "retur"], href: "/barang-keluar", label: "Barang Keluar" },
  { keywords: ["arus kas", "keuangan", "pemasukan", "pengeluaran", "kas toko", "saldo kas"], href: "/keuangan", label: "Keuangan", ownerOnly: true },
  { keywords: ["analisis wilayah", "peta harga", "wilayah", "peta", "provinsi", "kabupaten", "daerah"], href: "/analisis-wilayah", label: "Analisis Wilayah", ownerOnly: true },
  { keywords: ["analisis ai", "analisis", "analisa", "prediksi", "grafik", "tren"], href: "/analisis-ai", label: "Analisis Ringkasan", ownerOnly: true },
  { keywords: ["barang dan stok", "barang stok", "cek stok", "stok", "gudang", "produk"], href: "/barang-stok", label: "Barang & Stok" },
  { keywords: ["kasir", "jualan", "transaksi", "checkout"], href: "/kasir", label: "Kasir" },
  { keywords: ["promo", "diskon", "kadaluarsa", "kedaluwarsa", "expired", "exp"], href: "/promo", label: "Promo & Kedaluwarsa" },
  { keywords: ["asisten warvis", "asisten", "ngobrol", "chat"], href: "/asisten", label: "Asisten Warvis", ownerOnly: true },
  { keywords: ["laporan", "riwayat", "audit log", "history"], href: "/laporan", label: "Laporan & Riwayat", ownerOnly: true },
  { keywords: ["pengaturan", "setting", "setelan", "perangkat"], href: "/pengaturan", label: "Pengaturan", ownerOnly: true },
  { keywords: ["dashboard", "beranda", "halaman utama", "home"], href: "/", label: "Dashboard" },
];

function escapeRegex(str: string) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasKeyword(text: string, kw: string) {
  return new RegExp(`\\b${escapeRegex(kw)}\\b`, "i").test(text);
}

function parseRupiahSpeech(raw: string): number | null {
  const cleaned = raw
    .toLowerCase()
    .replace(/\brp\.?\b/g, "")
    .replace(/\brupiah\b/g, "")
    .trim();

  const m = /(\d+(?:[.,]\d+)?)\s*(miliar|m|juta|jt|ribu|rb|k)?\b/.exec(cleaned);
  if (!m) return null;

  const numStr = m[1];
  const unit = m[2] || "";
  let value = 0;

  if (unit) {
    value = Number(numStr.replace(",", "."));
    if (!Number.isFinite(value)) return null;
    if (unit === "miliar" || unit === "m") value *= 1_000_000_000;
    else if (unit === "juta" || unit === "jt") value *= 1_000_000;
    else if (unit === "ribu" || unit === "rb" || unit === "k") value *= 1_000;
  } else {
    value = Number(numStr.replace(/[.,]/g, ""));
  }

  return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
}

function resolveProvinceName(raw: string): string | null {
  const clean = raw.trim().toLowerCase();
  if (PROVINCE_ALIASES[clean]) return PROVINCE_ALIASES[clean];
  const exact = PROVINCE_NAMES.find((p) => p.toLowerCase() === clean);
  if (exact) return exact;
  const partial = PROVINCE_NAMES.find((p) => p.toLowerCase().includes(clean));
  return partial || null;
}

function titleCase(str: string) {
  return str
    .trim()
    .split(/\s+/)
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : ""))
    .join(" ");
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
  const productsRef = useRef(data.products);
  const pendingRef = useRef(data.pendingActions);
  const recentCommandsRef = useRef<string[]>([]);
  const pendingConfirmRef = useRef<{
    actions: VoiceIntent[];
    prompt: string;
    expiresAt: number;
  } | null>(null);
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

  useEffect(() => {
    productsRef.current = data.products;
  }, [data.products]);

  useEffect(() => {
    pendingRef.current = data.pendingActions;
  }, [data.pendingActions]);

  const showTempTranscript = (msg: string, ms = 2600) => {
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
    if (isDarkRef.current !== wantDark) toggleTheme();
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

    const nextProv = patch.province ?? current.province ?? "DI Yogyakarta";
    const nextHome =
      patch.homeRegion ??
      (patch.province && PROVINCE_MAPS[patch.province]
        ? PROVINCE_MAPS[patch.province].counties[0]?.name
        : current.homeRegion) ??
      "Kota Yogyakarta";

    const payload = {
      storeName: patch.storeName ?? current.storeName ?? "Toko Warvis",
      ownerName: patch.ownerName ?? current.ownerName ?? user?.name ?? "Pemilik Toko",
      province: nextProv,
      homeRegion: nextHome,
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

      const msg = speech || "Pengaturan toko diperbarui.";
      speakFeedback(msg);
      showTempTranscript(msg, 3000);
      showToast(msg, "success");
      await refresh();
      router.refresh();
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Gagal menyimpan pengaturan.";
      speakFeedback("Gagal mengubah pengaturan");
      showTempTranscript(errMsg, 3200);
      showToast(errMsg, "error");
    }
  };

  const applyProductPriceUpdate = async (
    productQuery: string,
    sellPrice: number,
    speech?: string
  ) => {
    if (!Number.isFinite(sellPrice) || sellPrice < 100) {
      showTempTranscript("Nominal harga tidak valid.");
      return;
    }

    const q = productQuery.toLowerCase().trim();
    const list = productsRef.current || [];
    const tokens = q.split(/\s+/).filter(Boolean);

    const matched =
      list.find((p) => p.name.toLowerCase() === q) ||
      list.find((p) => p.name.toLowerCase().includes(q)) ||
      list.find((p) => tokens.every((t) => p.name.toLowerCase().includes(t))) ||
      list.find((p) => tokens.some((t) => t.length >= 4 && p.name.toLowerCase().includes(t)));

    if (!matched) {
      const notFoundMsg = `Produk "${productQuery}" tidak ditemukan.`;
      speakFeedback("Produk tidak ditemukan");
      showTempTranscript(notFoundMsg, 3200);
      showToast(notFoundMsg, "error");
      return;
    }

    try {
      const res = await fetch("/api/products", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: matched.id,
          sellPrice: Math.round(sellPrice),
          minStock: Number(matched.minStock || 5),
          actor: settingsRef.current?.ownerName || user?.name || "Pemilik Toko",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal mengubah harga.");

      const msg =
        speech || `Harga ${matched.name} diubah ke ${formatRupiah(Math.round(sellPrice))}`;
      speakFeedback(`Harga ${matched.name} diubah`);
      showTempTranscript(msg, 3200);
      showToast(msg, "success");
      await refresh();
      router.refresh();
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Gagal mengubah harga.";
      speakFeedback("Gagal mengubah harga");
      showTempTranscript(errMsg, 3200);
      showToast(errMsg, "error");
    }
  };

  const tryLocalSettingsOrPrice = (lower: string): boolean => {
    // A. Edit product price: "ubah/ganti/edit harga telur jadi 29 ribu"
    const priceMatch =
      /^(?:tolong\s+)?(?:ubah|ganti|edit|set|atur)\s+harga(?:\s+jual)?\s+(.+?)\s+(?:jadi|ke|menjadi|sebesar)\s+(.+)$/i.exec(
        lower
      );
    if (priceMatch) {
      const prodQuery = priceMatch[1].trim();
      const priceVal = parseRupiahSpeech(priceMatch[2]);
      if (prodQuery && priceVal) {
        void applyProductPriceUpdate(
          prodQuery,
          priceVal,
          `Mengubah harga ${prodQuery} ke ${formatRupiah(priceVal)}`
        );
        return true;
      }
    }

    // B. Change store name: "ganti nama toko jadi Warung Berkah"
    const storeNameMatch =
      /^(?:tolong\s+)?(?:ubah|ganti|set)\s+nama\s+toko(?:\s+saya)?\s+(?:jadi|ke|menjadi)\s+(.+)$/i.exec(
        lower
      );
    if (storeNameMatch) {
      const name = titleCase(storeNameMatch[1]);
      if (name.length >= 2) {
        void applySettingsPatch(
          { storeName: name },
          `Nama toko diubah jadi ${name}`
        );
        return true;
      }
    }

    // C. Change owner name: "ganti nama jadi Farel"
    const ownerNameMatch =
      /^(?:tolong\s+)?(?:ubah|ganti|set)\s+nama(?:\s+(?:saya|ku|pemilik|akun|profil))?\s+(?:jadi|ke|menjadi)\s+(.+)$/i.exec(
        lower
      );
    if (ownerNameMatch) {
      const name = titleCase(ownerNameMatch[1]);
      if (name.length >= 2) {
        void applySettingsPatch(
          { ownerName: name },
          `Nama diubah jadi ${name}`
        );
        return true;
      }
    }

    // D. Change province: "ganti provinsi ke Kaltim"
    const provMatch =
      /^(?:tolong\s+)?(?:ubah|ganti|set|pindah)\s+provinsi(?:\s+toko|\s+saya)?\s+(?:jadi|ke|menjadi)\s+(.+)$/i.exec(
        lower
      );
    if (provMatch) {
      const prov = resolveProvinceName(provMatch[1]);
      if (prov) {
        void applySettingsPatch(
          { province: prov },
          `Provinsi diubah ke ${prov}`
        );
        return true;
      }
    }

    // E. Change city / homeRegion: "ganti kota ke Samarinda"
    const cityMatch =
      /^(?:tolong\s+)?(?:ubah|ganti|set|pindah)\s+(?:kota|kabupaten|daerah|lokasi)(?:\s+toko|\s+saya)?\s+(?:jadi|ke|menjadi)\s+(.+)$/i.exec(
        lower
      );
    if (cityMatch) {
      const city = titleCase(cityMatch[1]);
      if (city.length >= 2) {
        void applySettingsPatch(
          { homeRegion: city },
          `Kota diubah ke ${city}`
        );
        return true;
      }
    }

    // F. Change max purchase budget: "ubah batas belanja jadi 10 juta"
    const budgetMatch =
      /^(?:tolong\s+)?(?:ubah|ganti|set|atur)\s+(?:batas\s+belanja|batas\s+modal|budget\s+ai|budget)(?:\s+maksimal|\s+ai|\s+saya)?\s+(?:jadi|ke|menjadi)\s+(.+)$/i.exec(
        lower
      );
    if (budgetMatch) {
      const budget = parseRupiahSpeech(budgetMatch[1]);
      if (budget && budget >= 100_000) {
        void applySettingsPatch(
          { maxPurchaseBudget: Math.min(2_000_000_000, budget) },
          `Batas belanja diubah ke ${formatRupiah(Math.min(2_000_000_000, budget))}`
        );
        return true;
      }
    }

    // G. Change min margin: "ubah margin minimal jadi 8 persen"
    const marginMatch =
      /^(?:tolong\s+)?(?:ubah|ganti|set|atur)\s+margin(?:\s+minimal)?\s+(?:jadi|ke|menjadi)\s+(\d+)/i.exec(
        lower
      );
    if (marginMatch) {
      const pct = Math.min(50, Math.max(0, Number(marginMatch[1])));
      void applySettingsPatch(
        { minMarginPct: pct },
        `Margin minimal diubah ke ${pct} persen`
      );
      return true;
    }

    // H. Toggle email alerts
    if (/(?:aktifkan|nyalakan|hidupkan)\s+(?:notifikasi|notif|alert)\s+email/i.test(lower)) {
      void applySettingsPatch(
        { emailAlertsEnabled: true },
        "Notifikasi email diaktifkan"
      );
      return true;
    }
    if (/(?:matikan|nonaktifkan)\s+(?:notifikasi|notif|alert)\s+email/i.test(lower)) {
      void applySettingsPatch(
        { emailAlertsEnabled: false },
        "Notifikasi email dimatikan"
      );
      return true;
    }

    return false;
  };

  const processTranscriptRef = useRef<(rawText: string) => void>(() => {});

  const processVoiceTranscript = (rawText: string) => {
      const text = rawText.trim();
      if (!text) return;

      showTempTranscript(text, 2800);
      recentCommandsRef.current = [...recentCommandsRef.current.slice(-2), text];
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
        const prompt = "Apakah ingin menanyakan ke Asisten Warvis?";
        pendingConfirmRef.current = {
          actions: [
            {
              action: "navigate",
              href: `/asisten?q=${encodeURIComponent(queryText)}`,
              label: "Asisten Warvis",
              speech: "Menanyakan ke Asisten Warvis",
            },
          ],
          prompt,
          expiresAt: Date.now() + 20000,
        };
        speakFeedback(prompt);
        showTempTranscript(prompt, 5500);
      };

      const applyApprovalDecision = async (
        decision: "setujui" | "tolak",
        actionQuery?: string,
        speech?: string
      ) => {
        if (!isOwner) {
          speakFeedback("Persetujuan usulan khusus pemilik toko");
          showTempTranscript("Akses khusus pemilik toko");
          return;
        }
        const waiting = (pendingRef.current || []).filter((p) => p.status === "menunggu");
        if (waiting.length === 0) {
          speakFeedback("Tidak ada usulan yang menunggu persetujuan");
          showTempTranscript("Tidak ada usulan menunggu");
          return;
        }
        const q = (actionQuery || "").toLowerCase().trim();
        const target =
          (q
            ? waiting.find(
                (w) =>
                  w.title.toLowerCase().includes(q) ||
                  w.summary.toLowerCase().includes(q)
              )
            : undefined) || waiting[0];

        try {
          const res = await fetch("/api/approvals/decide", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              actionId: target.id,
              decision: decision === "setujui" ? "disetujui" : "ditolak",
              actor: settingsRef.current?.ownerName || user?.name || "Pemilik Toko",
            }),
          });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || "Gagal memproses usulan.");
          const msg =
            speech ||
            `${target.title} ${decision === "setujui" ? "disetujui" : "ditolak"}`;
          speakFeedback(msg);
          showTempTranscript(msg, 3000);
          showToast(msg, decision === "setujui" ? "success" : "info");
          await refresh();
          router.refresh();
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : "Gagal memproses usulan.";
          speakFeedback("Gagal memproses usulan");
          showTempTranscript(errMsg, 3200);
          showToast(errMsg, "error");
        }
      };

      const executeAiIntent = (intent: VoiceIntent) => {
        switch (intent.action) {
          case "update_settings":
            if (intent.settingsPatch) {
              void applySettingsPatch(intent.settingsPatch, intent.speech);
            }
            break;
          case "update_product_price":
            if (intent.productQuery && intent.sellPrice) {
              void applyProductPriceUpdate(
                intent.productQuery,
                intent.sellPrice,
                intent.speech
              );
            }
            break;
          case "approve_action":
            void applyApprovalDecision(
              intent.decision === "tolak" ? "tolak" : "setujui",
              intent.actionQuery,
              intent.speech
            );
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
            if (intent.href) navigateSafe(intent.href, intent.label || "halaman");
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
          case "kasir_remove":
            dispatchKasir(
              {
                type: "kasir",
                command: "remove",
                productQuery: intent.productQuery || "",
                qty: intent.qty || 1,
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
          case "kasir_paid":
            dispatchKasir(
              {
                type: "kasir",
                command: "set_paid",
                paidAmount: intent.paidAmount || 0,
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
          case "promo_suggest": {
            const payload = { type: "promo", command: "suggest", at: Date.now() };
            window.sessionStorage.setItem("warvis-voice-action", JSON.stringify(payload));
            window.dispatchEvent(new CustomEvent("warvis-voice-action", { detail: payload }));
            speakFeedback(intent.speech || "Membuka saran promo");
            router.push("/promo");
            break;
          }
          case "search_product":
            speakFeedback(intent.speech || `Mencari ${intent.productQuery || "produk"}`);
            router.push(`/barang-stok${intent.productQuery ? `?q=${encodeURIComponent(intent.productQuery)}` : ""}`);
            break;
          case "export_csv": {
            if (!isOwner) {
              speakFeedback("Ekspor laporan khusus pemilik toko");
              showTempTranscript("Akses khusus pemilik toko");
              return;
            }
            const payload = {
              type: "laporan",
              command: "export_csv",
              tab: intent.reportTab,
              at: Date.now(),
            };
            window.sessionStorage.setItem("warvis-voice-action", JSON.stringify(payload));
            window.dispatchEvent(new CustomEvent("warvis-voice-action", { detail: payload }));
            if (intent.speech) speakFeedback(intent.speech);
            router.push("/laporan");
            break;
          }
          case "send_email_report": {
            if (!isOwner) {
              speakFeedback("Pengiriman laporan email khusus pemilik toko");
              showTempTranscript("Akses khusus pemilik toko");
              return;
            }
            const reportType = intent.emailReportType || "test";
            const toEmail = settingsRef.current?.notificationEmail?.trim() || "";
            if (!toEmail || !toEmail.includes("@")) {
              speakFeedback("Alamat email notifikasi belum diatur di Pengaturan");
              showTempTranscript("Atur email notifikasi dulu di Pengaturan", 3500);
              return;
            }
            const endpoint =
              reportType === "daily_summary"
                ? "/api/email/daily-summary"
                : reportType === "alerts"
                ? "/api/email/alerts"
                : "/api/email/notify";
            const payload =
              reportType === "test"
                ? { to: toEmail, type: "test" }
                : { to: toEmail };
            const startMsg =
              intent.speech ||
              (reportType === "daily_summary"
                ? "Mengirim ringkasan kas hari ini ke email"
                : reportType === "alerts"
                ? "Mengirim laporan stok kritis dan FEFO ke email"
                : "Mengirim tes email");
            speakFeedback(startMsg);
            showTempTranscript(startMsg, 4000);
            void (async () => {
              try {
                const res = await fetch(endpoint, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(payload),
                });
                const json = await res.json().catch(() => ({}));
                if (!res.ok || !json.success) {
                  throw new Error(json.message || "Gagal mengirim email.");
                }
                showToast(json.message || `Email terkirim ke ${toEmail}.`, "success");
                speakFeedback("Email berhasil dikirim");
              } catch (err) {
                const msg =
                  err instanceof Error ? err.message : "Gagal mengirim email.";
                showToast(msg, "error");
                speakFeedback("Maaf, gagal mengirim email");
              }
            })();
            break;
          }
          case "read_summary": {
            const msg = intent.speech || "Data toko belum tersedia.";
            speakFeedback(msg);
            showTempTranscript(msg, 5500);
            showToast(msg, "info");
            break;
          }
          case "ask_clarify": {
            const question =
              intent.speech || "Maaf, bisa diperjelas lagi perintahnya?";
            recentCommandsRef.current = [
              ...recentCommandsRef.current.slice(-2),
              `AI bertanya: ${question}`,
            ];
            speakFeedback(question);
            showTempTranscript(question, 5500);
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

      // Check pending voice confirmation (20s window) after executeAiIntent is initialized
      const pendingConfirm = pendingConfirmRef.current;
      if (pendingConfirm && Date.now() < pendingConfirm.expiresAt) {
        if (/^(?:ya|iya|yup|oke|ok|lanjut|lanjutkan|setuju|benar|betul|gas|kirim|silakan)$/i.test(lower)) {
          pendingConfirmRef.current = null;
          const queued = pendingConfirm.actions;
          queued.forEach((act, idx) => {
            window.setTimeout(() => {
              executeAiIntent({ ...act, speech: idx === 0 ? act.speech : undefined });
            }, idx * 240);
          });
          return;
        }
        if (/^(?:batal|batalkan|tidak|nggak|enggak|jangan|cancel|stop|berhenti|tunggu)$/i.test(lower)) {
          pendingConfirmRef.current = null;
          speakFeedback("Baik, perintah dibatalkan");
          showTempTranscript("Perintah dibatalkan", 2800);
          return;
        }
      } else if (pendingConfirm) {
        pendingConfirmRef.current = null;
      }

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
            const pendingTitles = (pendingRef.current || [])
              .filter((p) => p.status === "menunggu")
              .slice(0, 8)
              .map((p) => p.title);
            const res = await fetch("/api/voice-intent", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                transcript: text,
                currentPath: window.location.pathname,
                recentCommands: recentCommandsRef.current,
                pendingTitles,
              }),
            });
            if (res.ok) {
              const json = await res.json();
              const rawList = Array.isArray(json?.actions) && json.actions.length > 0
                ? (json.actions as VoiceIntent[])
                : json?.intent?.action
                ? [json.intent as VoiceIntent]
                : [];
              const actions = rawList.filter((item) => Boolean(item?.action));

              if (actions.length > 0) {
                const first = actions[0];
                const sensitiveAction = actions.find(
                  (a) =>
                    a.action === "update_product_price" ||
                    a.action === "approve_action" ||
                    a.action === "kasir_checkout" ||
                    (a.action === "send_email_report" &&
                      (a.emailReportType === "alerts" ||
                        a.emailReportType === "daily_summary"))
                );

                if (sensitiveAction && !skipCache) {
                  let label = "menjalankan perintah ini";
                  if (sensitiveAction.action === "update_product_price") {
                    label = `mengubah harga ${sensitiveAction.productQuery || "produk"} menjadi ${formatRupiah(sensitiveAction.sellPrice || 0)}`;
                  } else if (sensitiveAction.action === "approve_action") {
                    label = `${sensitiveAction.decision === "tolak" ? "menolak" : "menyetujui"} usulan${sensitiveAction.actionQuery ? ` ${sensitiveAction.actionQuery}` : ""}`;
                  } else if (sensitiveAction.action === "kasir_checkout") {
                    label = "melanjutkan pembayaran kasir";
                  } else if (sensitiveAction.action === "send_email_report") {
                    label =
                      sensitiveAction.emailReportType === "daily_summary"
                        ? "mengirim ringkasan kas hari ini ke email"
                        : "mengirim laporan stok kritis dan FEFO ke email";
                  }
                  const confirmPrompt = `Yakin ingin ${label}? Ucapkan ya untuk lanjut atau batal.`;
                  pendingConfirmRef.current = {
                    actions,
                    prompt: confirmPrompt,
                    expiresAt: Date.now() + 20000,
                  };
                  speakFeedback(confirmPrompt);
                  showTempTranscript(confirmPrompt, 6000);
                  return;
                }

                if (
                  actions.length === 1 &&
                  !skipCache &&
                  first.action !== "ask_assistant" &&
                  first.action !== "ask_clarify" &&
                  first.action !== "update_settings" &&
                  first.action !== "update_product_price" &&
                  first.action !== "send_email_report" &&
                  first.action !== "read_summary" &&
                  first.action !== "approve_action"
                ) {
                  try {
                    const raw = window.localStorage.getItem(LEARNED_KEY);
                    const map = raw ? (JSON.parse(raw) as Record<string, VoiceIntent>) : {};
                    map[lower] = first;
                    window.localStorage.setItem(LEARNED_KEY, JSON.stringify(map));
                  } catch {
                    // ignore storage errors
                  }
                }

                if (actions.length === 1) {
                  executeAiIntent(first);
                } else {
                  const combinedSpeech = actions
                    .map((a) => a.speech)
                    .filter(Boolean)
                    .join(". ");
                  if (combinedSpeech) {
                    showTempTranscript(combinedSpeech, 4500);
                    speakFeedback(combinedSpeech);
                  }
                  actions.forEach((act, idx) => {
                    window.setTimeout(() => {
                      executeAiIntent({ ...act, speech: undefined });
                    }, idx * 240);
                  });
                }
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
      if (/(?:scroll|skrol|gulir|geser|turun)\s+(?:ke\s+)?bawah|^(?:bawah|turun|bawah\s+lagi)$/i.test(lower)) {
        lastActionRef.current = { type: "scroll", dir: "down" };
        window.scrollBy({ top: 450, behavior: "smooth" });
        return;
      }
      if (/(?:scroll|skrol|gulir|geser|naik)\s+(?:ke\s+)?atas|^(?:atas|naik|atas\s+lagi)$/i.test(lower)) {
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

      // 2. Instant local parser for Settings & Edit Price (no wait for Gemini!)
      if (tryLocalSettingsOrPrice(lower)) {
        return;
      }

      // 3. Export CSV (owner only)
      const exportMatch =
        /(?:export|ekspor|unduh|download)\s*(?:data\s*)?(?:csv|laporan)(?:\s+(masuk|keluar|transaksi|audit))?/i.exec(
          lower
        );
      if (exportMatch) {
        if (!isOwner) {
          speakFeedback("Ekspor laporan khusus pemilik toko");
          showTempTranscript("Akses khusus pemilik toko");
          return;
        }
        const tabArg = exportMatch[1]?.toLowerCase() as
          | "masuk"
          | "keluar"
          | "transaksi"
          | "audit"
          | undefined;
        const payload = {
          type: "laporan",
          command: "export_csv",
          tab: tabArg,
          at: Date.now(),
        };
        window.sessionStorage.setItem("warvis-voice-action", JSON.stringify(payload));
        window.dispatchEvent(new CustomEvent("warvis-voice-action", { detail: payload }));
        speakFeedback("Mengekspor laporan CSV");
        router.push("/laporan");
        return;
      }

      // 3b. Approval Gate voice decision ("setujui usulan", "tolak usulan")
      const approvalMatch =
        /^(?:tolong\s+)?(setujui|setuju|terima|tolak)\s+(?:usulan|antrean|rencana|promo|belanja)(?:\s+(.+))?$/i.exec(
          lower
        );
      if (approvalMatch) {
        const dec = approvalMatch[1].toLowerCase() === "tolak" ? "tolak" : "setujui";
        void applyApprovalDecision(dec, approvalMatch[2]);
        return;
      }

      // 4. Kasir actions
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

      const paidMatch =
        /(?:uang\s+(?:diterima|dibayar|cash)|bayar\s+pakai\s+uang|uangnya)\s+(.+)$/i.exec(lower);
      if (paidMatch) {
        const amt = parseRupiahSpeech(paidMatch[1]);
        if (amt && amt > 0) {
          dispatchKasir(
            { type: "kasir", command: "set_paid", paidAmount: amt, at: Date.now() },
            `Uang diterima ${formatRupiah(amt)}`
          );
          return;
        }
      }

      const removeMatch =
        /^(?:tolong\s+)?(?:kurangi|hapus|buang)\s+(?:(\d+)\s+)?([a-z0-9\s]+?)(?:\s+(\d+))?(?:\s+dari\s+keranjang)?$/i.exec(
          normalizeNums(lower)
        );
      if (removeMatch && !/keranjang/i.test(removeMatch[2] || "")) {
        const qty = Number(removeMatch[1] || removeMatch[3] || 1);
        const prodQ = (removeMatch[2] || "").trim();
        if (prodQ) {
          dispatchKasir(
            { type: "kasir", command: "remove", productQuery: prodQ, qty, at: Date.now() },
            `Mengurangi ${qty} ${prodQ}`
          );
          return;
        }
      }

      // 5. Fallback to Gemini for fuzzy settings / price edits
      if (
        /\b(?:ganti|ubah|edit|set|atur|aktifkan|matikan|nonaktifkan)\b.*\b(?:harga|nama|toko|provinsi|kota|kabupaten|daerah|margin|batas|budget|modal|email|notifikasi)\b/i.test(
          lower
        )
      ) {
        showTempTranscript("Memproses perubahan...", 3000);
        runVoiceIntentApi(true);
        return;
      }

      // 6. Explicit questions go straight to Asisten Warvis
      if (/\b(?:tanya|kenapa|gimana|bagaimana|rekomendasi|saran)\b/i.test(lower)) {
        askAssistantFallback(text);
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
      const payOnly =
        /(?:pembayaran|bayar|metode|pakai|pilih|ganti\s+ke|ubah\s+ke)(?:\s+(?:ke|pakai|dengan))?\s+(tunai|qris|transfer)/i.exec(
          lower
        );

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

      // 7. Strict word-boundary navigation match
      const matched = ROUTE_MAP.find((r) =>
        r.keywords.some((kw) => hasKeyword(lower, kw))
      );
      if (matched) {
        navigateSafe(matched.href, matched.label);
        return;
      }

      // 8. Fallback to Gemini AI Voice Intent
      runVoiceIntentApi(false);
  };

  useEffect(() => {
    processTranscriptRef.current = processVoiceTranscript;
  });

  useEffect(() => {
    const handleNativeVoice = (event: Event) => {
      const detail = (event as CustomEvent<{ transcript?: string }>).detail;
      const spoken = detail?.transcript?.trim() || "";
      shouldListenRef.current = false;
      setListening(false);
      if (spoken) {
        processTranscriptRef.current(spoken);
      }
    };
    const handleNativeVoiceEnd = () => {
      shouldListenRef.current = false;
      setListening(false);
      setTranscript("");
    };
    window.addEventListener("warvis-native-voice", handleNativeVoice);
    window.addEventListener("warvis-native-voice-end", handleNativeVoiceEnd);
    return () => {
      window.removeEventListener("warvis-native-voice", handleNativeVoice);
      window.removeEventListener("warvis-native-voice-end", handleNativeVoiceEnd);
    };
  }, []);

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
      if (text) processTranscriptRef.current(text);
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
    const nativeBridge = (
      window as unknown as {
        WarvisAndroid?: { startVoiceInput?: () => void };
      }
    ).WarvisAndroid;
    if (nativeBridge?.startVoiceInput) {
      if (listening) {
        setListening(false);
        setTranscript("");
        return;
      }
      shouldListenRef.current = false;
      window.speechSynthesis?.cancel();
      isSpeakingRef.current = false;
      setTranscript("Mendengarkan...");
      setListening(true);
      nativeBridge.startVoiceInput();
      return;
    }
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

  if (!enabled) return null;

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
        <MaterialIcon name={listening ? "mic_off" : "mic"} className="material-symbols-outlined text-[18px]" />
        <span className="hidden xl:inline">{listening ? "Dengar..." : "Suara"}</span>
      </button>

      {transcript && (
        <div className="absolute right-0 top-[calc(100%+8px)] z-50 max-w-[calc(100vw-1.5rem)] truncate px-3 py-1.5 bg-light-primary text-light-secondary-container border-2 border-light-secondary-container rounded-md font-mono text-[11px] font-bold pixel-shadow-sm">
          “{transcript}”
        </div>
      )}
    </div>
  );
}
