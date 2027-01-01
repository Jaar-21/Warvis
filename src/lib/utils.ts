import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatRupiah(amount: number): string {
  const rounded = Math.round(amount);
  const absFormatted = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return rounded < 0 ? `-Rp\u00A0${absFormatted}` : `Rp\u00A0${absFormatted}`;
}

export function formatCoverEstimate(days: number | string | null | undefined): string | null {
  if (days === null || days === undefined || days === "") return null;
  const num = Number(days);
  if (Number.isNaN(num)) return null;
  if (num <= 0) return "Stok habis";
  if (num < 1) return "Est. <1 hr";
  return `Est. ${Math.round(num)} hr`;
}

export function normalizeApprovalText(text: string): string {
  return String(text ?? "")
    .replace(/[—–]/g, "-")
    .replace(/Rp\s*-\s*([\d.]+)/gi, "-Rp\u00A0$1")
    .replace(/Rp\s+([\d.]+)/gi, "Rp\u00A0$1")
    .replace(/(\d)(bks|pcs|ktk|btl|sak|rcg|kg|ltr|dus|pch)\b/gi, "$1 $2")
    .replace(
      /Membelanjakan seluruh\s+(-?Rp[\s\u00A0]*[\d.]+)\s+(?:sekaligus melebihi kebutuhan \d+ hari dan|untuk barang yang sama)\s+berisiko overstock\s*(?:&|dan|serta)\s*kedaluwarsa\.?/gi,
      "Belanja sekaligus $1 berisiko overstock dan kedaluwarsa."
    )
    .replace(/untuk barang yang sama/gi, "sekaligus melebihi kebutuhan 7 hari")
    .replace(/\s{2,}/g, " ")
    .trim();
}

const MONTHS_ID = [
  "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
  "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
];

export function formatDateId(dateInput: string | Date | null | undefined): string {
  if (!dateInput) return "-";
  if (dateInput === "NO_EXP") return "No EXP";
  let d: Date;
  if (typeof dateInput === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
    const [y, m, day] = dateInput.trim().split("-").map(Number);
    d = new Date(y, m - 1, day);
  } else {
    d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  }
  if (Number.isNaN(d.getTime())) return String(dateInput);
  const day = String(d.getDate()).padStart(2, "0");
  return `${day} ${MONTHS_ID[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatDateTimeId(dateInput: string | Date | null | undefined): string {
  if (!dateInput) return "-";
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return String(dateInput);
  const day = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${day} ${MONTHS_ID[d.getMonth()]} ${d.getFullYear()}, ${hh}:${mm}`;
}

export function parseStrictRupiahInteger(
  raw: string
): { ok: true; value: number } | { ok: false; reason: "empty" | "decimal" | "invalid" } {
  const cleaned = raw.trim().replace(/^rp\.?\s*/i, "").replace(/\s+/g, "");
  if (!cleaned) return { ok: false, reason: "empty" };
  if (/^-?\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    const value = Number(cleaned.replace(/\./g, ""));
    return Number.isSafeInteger(value) ? { ok: true, value } : { ok: false, reason: "invalid" };
  }
  if (cleaned.includes(".") || cleaned.includes(",")) {
    return { ok: false, reason: "decimal" };
  }
  if (/^-?\d+$/.test(cleaned)) {
    const value = Number(cleaned);
    return Number.isSafeInteger(value) ? { ok: true, value } : { ok: false, reason: "invalid" };
  }
  return { ok: false, reason: "invalid" };
}

export function daysUntil(dateInput: string | Date | null | undefined, refDate = new Date()): number | null {
  if (!dateInput) return null;
  let target: Date;
  if (typeof dateInput === "string" && /^\d{4}-\d{2}-\d{2}/.test(dateInput.trim())) {
    const [y, m, day] = dateInput.trim().slice(0, 10).split("-").map(Number);
    target = new Date(y, m - 1, day);
  } else {
    target = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  }
  if (Number.isNaN(target.getTime())) return null;
  const targetDay = new Date(target.getFullYear(), target.getMonth(), target.getDate());
  const refDay = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
  const diffMs = targetDay.getTime() - refDay.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

/** Deterministic formula from PRD §9.2: Stock Cover & Restock Need */
export function calculateStockCover(
  stock: number,
  soldInWindow: number,
  windowDays: number,
  targetCoverDays = 7,
  packSize = 1
) {
  if (windowDays <= 0 || soldInWindow <= 0) {
    return {
      dailyAverage: 0,
      coverDays: null as number | null,
      restockNeed: 0,
      status: "data_kurang" as const,
    };
  }
  const dailyAverage = soldInWindow / windowDays;
  const coverDays = stock / dailyAverage;
  const rawNeed = Math.max(0, dailyAverage * targetCoverDays - stock);
  const restockNeed = packSize > 1 ? Math.ceil(rawNeed / packSize) * packSize : Math.ceil(rawNeed);
  const status =
    coverDays < 3 ? ("kritis" as const) : coverDays < 7 ? ("waspada" as const) : ("aman" as const);
  return {
    dailyAverage: Number(dailyAverage.toFixed(2)),
    coverDays: Number(coverDays.toFixed(1)),
    restockNeed,
    status,
  };
}

/** Deterministic formula from Laporan Konsep p.7: Weighted Average HPP */
export function calculateNewHpp(
  oldStock: number,
  oldHpp: number,
  incomingQty: number,
  buyPrice: number
): number {
  const totalQty = oldStock + incomingQty;
  if (totalQty <= 0) return buyPrice;
  return Math.round((oldStock * oldHpp + incomingQty * buyPrice) / totalQty);
}

/** Deterministic formula from PRD §9.5 & Laporan Konsep p.8: Expiry Promo Price */
export function calculatePromoProposal(
  sellPrice: number,
  hpp: number,
  daysLeft: number,
  minMarginPct = 5
) {
  if (daysLeft <= 0) {
    return {
      tier: "tarik_rak" as const,
      label: "Tarik dari Rak",
      discountPct: 0,
      promoPrice: 0,
      feasible: false,
      note: "Lewat atau tepat tanggal kedaluwarsa — blokir dari penjualan normal.",
    };
  }
  let tier: "ringan" | "sedang" | "akhir" | "normal" = "normal";
  let label = "Normal";
  let discountPct = 0;

  if (daysLeft <= 7) {
    tier = "akhir";
    label = "Promo Akhir";
    discountPct = 30;
  } else if (daysLeft <= 14) {
    tier = "sedang";
    label = "Promo Sedang";
    discountPct = 20;
  } else if (daysLeft <= 30) {
    tier = "ringan";
    label = "Promo Ringan";
    discountPct = 10;
  }

  if (discountPct === 0) {
    return { tier, label, discountPct: 0, promoPrice: sellPrice, feasible: true, note: "Belum masuk rentang promo." };
  }

  const discounted = sellPrice * (1 - discountPct / 100);
  const floorPrice = Math.ceil(hpp * (1 + minMarginPct / 100));
  const marginClamped = discounted < floorPrice;
  const promoPrice = Math.round(Math.max(discounted, floorPrice));
  const actualDiscountPct =
    sellPrice > 0
      ? Math.max(
          0,
          marginClamped
            ? Math.floor(((sellPrice - promoPrice) / sellPrice) * 100)
            : Math.round(((sellPrice - promoPrice) / sellPrice) * 100)
        )
      : 0;

  if (floorPrice >= sellPrice) {
    return {
      tier,
      label,
      discountPct: 0,
      promoPrice: sellPrice,
      feasible: false,
      note: "Batas margin minimum melebihi harga jual normal; promo tidak layak.",
    };
  }

  return {
    tier,
    label,
    discountPct: actualDiscountPct,
    promoPrice,
    feasible: true,
    note:
      discounted < floorPrice
        ? `Disesuaikan ke ${actualDiscountPct}% (batas margin min ${minMarginPct}%, HPP ${formatRupiah(hpp)}).`
        : `Diskon ${actualDiscountPct}% sesuai sisa ${daysLeft} hari kedaluwarsa.`,
  };
}

/** Deterministic formula from PRD §9.2: Regional price delta % */
export function calculateRegionalDeltaPct(myBuyPrice: number, referencePrice: number): number | null {
  if (!referencePrice || referencePrice <= 0) return null;
  return Number((((myBuyPrice - referencePrice) / referencePrice) * 100).toFixed(1));
}

export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 20_000
): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (controller.signal.aborted) {
      throw new Error("Koneksi terlalu lama (timeout). Silakan coba lagi.");
    }
    throw err;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export function downloadBlobFile(blob: Blob, filename: string): void {
  if (typeof window === "undefined") return;
  const bridge = (
    window as unknown as {
      WarvisAndroid?: {
        saveBase64File?: (dataUrl: string, fileName: string, mimeType: string) => void;
      };
    }
  ).WarvisAndroid;

  if (bridge?.saveBase64File) {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") {
        bridge.saveBase64File?.(
          reader.result,
          filename,
          blob.type || "application/octet-stream"
        );
      }
    };
    reader.readAsDataURL(blob);
    return;
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 15_000);
}
