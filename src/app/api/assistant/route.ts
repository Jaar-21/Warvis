import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, ensureTables } from "@/db";
import {
  products,
  productBatches,
  storeSettings,
  stores,
  users,
  cashLedger,
  transactions,
  transactionItems,
  purchaseOrders,
  regionalPrices,
  pendingActions,
  auditLog,
} from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { PROVINCE_MAPS, PROVINCE_NAMES } from "@/lib/provinces";

const MAX_PG_INT = 2_000_000_000;
const DEFAULT_MAX_BUDGET = 5_000_000;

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

const NAV_ROUTES: Array<{
  keywords: string[];
  href: string;
  label: string;
  ownerOnly?: boolean;
}> = [
  { keywords: ["kalender belanja", "kalender", "jadwal belanja"], href: "/kalender-belanja", label: "Kalender Belanja", ownerOnly: true },
  { keywords: ["barang masuk", "nota masuk", "scan nota", "kulakan"], href: "/barang-masuk", label: "Barang Masuk" },
  { keywords: ["barang keluar", "barang rusak", "tarik rak", "retur"], href: "/barang-keluar", label: "Barang Keluar" },
  { keywords: ["keuangan", "arus kas", "kas toko", "pemasukan", "pengeluaran", "saldo kas"], href: "/keuangan", label: "Keuangan", ownerOnly: true },
  { keywords: ["analisis wilayah", "peta harga", "peta", "wilayah"], href: "/analisis-wilayah", label: "Analisis Wilayah", ownerOnly: true },
  { keywords: ["analisis ai", "analisa ai", "analisis", "prediksi"], href: "/analisis-ai", label: "Analisis AI", ownerOnly: true },
  { keywords: ["barang stok", "barang & stok", "barang dan stok", "inventaris", "gudang"], href: "/barang-stok", label: "Barang & Stok" },
  { keywords: ["kasir", "pos", "transaksi"], href: "/kasir", label: "Kasir" },
  { keywords: ["promo", "kedaluwarsa", "kadaluarsa", "diskon"], href: "/promo", label: "Promo & Kedaluwarsa" },
  { keywords: ["laporan", "riwayat", "audit log"], href: "/laporan", label: "Laporan & Riwayat", ownerOnly: true },
  { keywords: ["pengaturan", "setting", "setelan"], href: "/pengaturan", label: "Pengaturan", ownerOnly: true },
  { keywords: ["dashboard", "beranda", "halaman utama"], href: "/", label: "Dashboard" },
];

type RestockItem = {
  productId: string;
  name: string;
  unit: string;
  hpp: number;
  currentStock: number;
  dailyRate: number;
  daysCover: number;
  needQty: number;
  subtotal: number;
};

function formatRp(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString("id-ID")}`;
}

function titleCase(str: string): string {
  return str
    .trim()
    .split(/\s+/)
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : ""))
    .join(" ");
}

function resolveProvinceName(raw: string): string | null {
  const clean = raw.trim().toLowerCase();
  if (PROVINCE_ALIASES[clean]) return PROVINCE_ALIASES[clean];
  const exact = PROVINCE_NAMES.find((p) => p.toLowerCase() === clean);
  if (exact) return exact;
  return PROVINCE_NAMES.find((p) => p.toLowerCase().includes(clean)) || null;
}

function parseRupiahAmount(text: string): number | null {
  const lower = text.toLowerCase();

  const unitMatch = lower.match(
    /(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(miliar|milyar|m\b|juta|jt\b|ribu|rb\b|k\b)/i
  );
  if (unitMatch) {
    const rawNum = unitMatch[1].replace(/\./g, "").replace(",", ".");
    const num = Number.parseFloat(rawNum);
    if (!Number.isFinite(num) || num <= 0) return null;
    const unit = unitMatch[2].toLowerCase();
    let mult = 1;
    if (unit === "miliar" || unit === "milyar" || unit === "m") {
      mult = 1_000_000_000;
    } else if (unit === "juta" || unit === "jt") {
      mult = 1_000_000;
    } else {
      mult = 1_000;
    }
    return Math.min(Math.round(num * mult), MAX_PG_INT);
  }

  const plainMatch = lower.match(/(?:rp\.?\s*)?(\d{1,3}(?:\.\d{3})+|\d{3,10})\b/);
  if (plainMatch) {
    const clean = Number.parseInt(plainMatch[1].replace(/\./g, ""), 10);
    if (Number.isFinite(clean) && clean >= 100) {
      return Math.min(clean, MAX_PG_INT);
    }
  }

  return null;
}

function parseDaysHorizon(text: string): number {
  const match = text.toLowerCase().match(/(\d{1,2})\s*(?:hari|hr)/);
  if (!match) return 7;
  const days = Number.parseInt(match[1], 10);
  if (!Number.isFinite(days)) return 7;
  return Math.max(1, Math.min(days, 30));
}

function detectNavigateIntent(text: string): { href: string; label: string; ownerOnly?: boolean } | null {
  const lower = text.toLowerCase().replace(/[.,!?]+$/g, "").trim();
  const hasNavVerb = /^(?:buka|ke|pergi ke|tampilkan|lihat|pindah ke|masuk ke|cek halaman)\b/i.test(lower);
  const isShortNav = lower.split(/\s+/).length <= 4;
  if (!hasNavVerb && !isShortNav) return null;

  for (const r of NAV_ROUTES) {
    if (r.keywords.some((kw) => new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(lower))) {
      return { href: r.href, label: r.label, ownerOnly: r.ownerOnly };
    }
  }
  return null;
}

function detectSettingsPatch(text: string): {
  patch: Partial<{
    ownerName: string;
    storeName: string;
    province: string;
    homeRegion: string;
    minMarginPct: number;
    maxPurchaseBudget: number;
    emailAlertsEnabled: boolean;
  }>;
  labels: string[];
} | null {
  const lower = text.toLowerCase().replace(/[.,!?]+$/g, "").trim();
  const patch: Partial<{
    ownerName: string;
    storeName: string;
    province: string;
    homeRegion: string;
    minMarginPct: number;
    maxPurchaseBudget: number;
    emailAlertsEnabled: boolean;
  }> = {};
  const labels: string[] = [];

  const budgetMatch =
    /(?:ubah|ganti|set|atur|naikin|naikkan|turunin|turunkan|update|simpan).*(?:batas|limit|maksimal|maks|plafon|budget|modal)(?:\s+(?:belanja|kulakan|ai|restock|saya|toko))*/i.test(
      lower
    );
  if (budgetMatch) {
    const val = parseRupiahAmount(text);
    if (val && val >= 100_000) {
      patch.maxPurchaseBudget = val;
      labels.push(`Batas Belanja Maksimal AI menjadi **${formatRp(val)}**`);
    }
  }

  const storeMatch =
    /(?:ubah|ganti|set|atur|update|simpan)\s+nama\s+toko(?:\s+saya)?\s+(?:jadi|ke|menjadi)\s+(.+)$/i.exec(
      text.trim().replace(/[.,!?]+$/g, "")
    );
  if (storeMatch) {
    const name = titleCase(storeMatch[1]);
    if (name.length >= 2) {
      patch.storeName = name;
      labels.push(`Nama Toko menjadi **${name}**`);
    }
  } else {
    const ownerMatch =
      /(?:ubah|ganti|set|atur|update|simpan)\s+nama(?:\s+(?:saya|ku|pemilik|akun|profil))?\s+(?:jadi|ke|menjadi)\s+(.+)$/i.exec(
        text.trim().replace(/[.,!?]+$/g, "")
      );
    if (ownerMatch) {
      const name = titleCase(ownerMatch[1]);
      if (name.length >= 2) {
        patch.ownerName = name;
        labels.push(`Nama Pemilik menjadi **${name}**`);
      }
    }
  }

  const provMatch =
    /(?:ubah|ganti|set|atur|pindah|update|simpan)\s+provinsi(?:\s+toko|\s+saya)?\s+(?:jadi|ke|menjadi)\s+(.+)$/i.exec(
      text.trim().replace(/[.,!?]+$/g, "")
    );
  if (provMatch) {
    const prov = resolveProvinceName(provMatch[1]);
    if (prov) {
      patch.province = prov;
      if (PROVINCE_MAPS[prov]?.counties?.[0]?.name) {
        patch.homeRegion = PROVINCE_MAPS[prov].counties[0].name;
      }
      labels.push(`Provinsi menjadi **${prov}**`);
    }
  }

  const cityMatch =
    /(?:ubah|ganti|set|atur|pindah|update|simpan)\s+(?:kota|kabupaten|daerah|lokasi)(?:\s+toko|\s+saya)?\s+(?:jadi|ke|menjadi)\s+(.+)$/i.exec(
      text.trim().replace(/[.,!?]+$/g, "")
    );
  if (cityMatch) {
    const city = titleCase(cityMatch[1]);
    if (city.length >= 2) {
      patch.homeRegion = city;
      labels.push(`Kota/Kabupaten menjadi **${city}**`);
    }
  }

  const marginMatch =
    /(?:ubah|ganti|set|atur|update|simpan)\s+margin(?:\s+minimal)?\s+(?:jadi|ke|menjadi)\s+(\d+)/i.exec(
      lower
    );
  if (marginMatch) {
    const pct = Math.min(50, Math.max(0, Number(marginMatch[1])));
    patch.minMarginPct = pct;
    labels.push(`Margin Minimal menjadi **${pct}%**`);
  }

  if (/(?:aktifkan|nyalakan|hidupkan)\s+(?:notifikasi|notif|alert)\s+email/i.test(lower)) {
    patch.emailAlertsEnabled = true;
    labels.push("Notifikasi Email **diaktifkan**");
  } else if (/(?:matikan|nonaktifkan)\s+(?:notifikasi|notif|alert)\s+email/i.test(lower)) {
    patch.emailAlertsEnabled = false;
    labels.push("Notifikasi Email **dimatikan**");
  }

  return labels.length > 0 ? { patch, labels } : null;
}

function detectPriceUpdateIntent(text: string): { productQuery: string; sellPrice: number } | null {
  const m =
    /(?:ubah|ganti|edit|set|atur|update|simpan)\s+harga(?:\s+jual)?\s+(.+?)\s+(?:jadi|ke|menjadi|sebesar)\s+(.+)$/i.exec(
      text.trim().replace(/[.,!?]+$/g, "")
    );
  if (!m) return null;
  const sellPrice = parseRupiahAmount(m[2]);
  if (!sellPrice || sellPrice < 100) return null;
  return { productQuery: m[1].trim(), sellPrice };
}

function isPurchasePlanIntent(text: string): boolean {
  const lower = text.toLowerCase();
  return /(belanja|restock|kulakan|stok ulang|rencana stok|rencana belanja|po\b|beli stok|budget|modal|ada uang|punya uang|rp\.?\s*\d)/.test(
    lower
  );
}

function computeRestockPlan(
  storeProducts: Array<typeof products.$inferSelect>,
  days: number,
  budgetLimit: number
): {
  allNeeds: RestockItem[];
  selected: RestockItem[];
  totalFullNeed: number;
  totalSelected: number;
  leftoverBudget: number;
} {
  const allNeeds: RestockItem[] = storeProducts
    .filter((p) => p.active && p.hpp > 0)
    .map((p) => {
      const dailyRate = Math.max(0.2, p.soldLast7d / 7);
      const targetStock = Math.max(p.minStock, Math.ceil(dailyRate * days));
      const daysCover = Number((p.totalStock / dailyRate).toFixed(1));
      const needQty = Math.max(0, targetStock - p.totalStock);
      return {
        productId: p.id,
        name: p.name,
        unit: p.unit,
        hpp: p.hpp,
        currentStock: p.totalStock,
        dailyRate: Number(dailyRate.toFixed(1)),
        daysCover,
        needQty,
        subtotal: needQty * p.hpp,
      };
    })
    .filter((item) => item.needQty > 0)
    .sort((a, b) => a.daysCover - b.daysCover);

  const totalFullNeed = allNeeds.reduce((acc, item) => acc + item.subtotal, 0);

  const selected: RestockItem[] = [];
  let runningTotal = 0;

  for (const item of allNeeds) {
    if (runningTotal + item.subtotal <= budgetLimit) {
      selected.push(item);
      runningTotal += item.subtotal;
      continue;
    }
    const remaining = budgetLimit - runningTotal;
    const partialQty = Math.floor(remaining / item.hpp);
    if (partialQty >= 1) {
      selected.push({
        ...item,
        needQty: partialQty,
        subtotal: partialQty * item.hpp,
      });
      runningTotal += partialQty * item.hpp;
    }
  }

  return {
    allNeeds,
    selected,
    totalFullNeed,
    totalSelected: runningTotal,
    leftoverBudget: Math.max(0, budgetLimit - runningTotal),
  };
}

function buildThinkingSteps(params: {
  query: string;
  wantPlan: boolean;
  actionLabel?: string;
  requestedBudget: number | null;
  days: number;
  maxPurchaseBudget: number;
  hasCashData: boolean;
}): string[] {
  const steps: string[] = [];
  const shortQ =
    params.query.length > 48 ? `${params.query.slice(0, 48)}...` : params.query;

  steps.push(`Memahami maksud pertanyaan: "${shortQ}"`);

  if (params.actionLabel) {
    steps.push(params.actionLabel);
    steps.push("Memvalidasi hak akses dan menyinkronkan ke database");
    return steps;
  }

  steps.push("Membaca data stok, penjualan 7 hari, dan batch kedaluwarsa toko");

  if (params.wantPlan) {
    const budgetText = params.requestedBudget
      ? formatRp(params.requestedBudget)
      : formatRp(params.maxPurchaseBudget);
    steps.push(
      `Menjalankan 3-Layer Modal Guardrail (batas ${formatRp(
        params.maxPurchaseBudget
      )}${params.hasCashData ? ", saldo kas asli" : ""}, kebutuhan ${params.days} hari vs ${budgetText})`
    );
    steps.push("Menyusun usulan rencana belanja prioritas untuk Surat Antrean");
  } else {
    steps.push("Menyiapkan jawaban kontekstual sesuai kondisi toko saat ini");
  }

  return steps;
}

async function callGemini(systemPrompt: string, userPrompt: string): Promise<{
  text: string | null;
  modelUsed: string | null;
}> {
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY;
  if (!apiKey) return { text: null, modelUsed: null };

  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3_500);
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0.45,
            maxOutputTokens: 450,
          },
        }),
      }
    );
    clearTimeout(timeout);
    if (!res.ok) return { text: null, modelUsed: null };
    const json = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const text = json.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || "")
      .join("")
      .trim();
    if (text) return { text, modelUsed: model };
  } catch {
    // fallback to deterministic answer immediately
  }

  return { text: null, modelUsed: null };
}

function resolveSuggestedDate(text: string, nowIso: string, minCover: number): string {
  const lower = text.toLowerCase();
  const base = new Date(nowIso);

  if (/\b(?:hari\s+ini|sekarang|langsung\s+hari\s+ini)\b/i.test(lower)) {
    return base.toISOString().slice(0, 10);
  }
  if (/\bbesok\b/i.test(lower)) {
    base.setDate(base.getDate() + 1);
    return base.toISOString().slice(0, 10);
  }
  if (/\blusa\b/i.test(lower)) {
    base.setDate(base.getDate() + 2);
    return base.toISOString().slice(0, 10);
  }
  if (/\bminggu\s+depan\b/i.test(lower)) {
    base.setDate(base.getDate() + 7);
    return base.toISOString().slice(0, 10);
  }
  const daysAheadMatch = /\b(\d{1,2})\s+hari\s+(?:lagi|ke\s+depan)\b/i.exec(lower);
  if (daysAheadMatch) {
    const offset = Math.max(1, Math.min(30, Number(daysAheadMatch[1])));
    base.setDate(base.getDate() + offset);
    return base.toISOString().slice(0, 10);
  }
  const tglMatch = /\b(?:tanggal|tgl)\s+(\d{1,2})\b/i.exec(lower);
  if (tglMatch) {
    const day = Math.max(1, Math.min(31, Number(tglMatch[1])));
    const candidate = new Date(base.getFullYear(), base.getMonth(), day, 9, 0, 0);
    if (candidate.getTime() < base.getTime() - 86_400_000) {
      candidate.setMonth(candidate.getMonth() + 1);
    }
    return candidate.toISOString().slice(0, 10);
  }

  // Default: sesuaikan dengan sisa hari stok paling kritis (minimal besok, jangan langsung hari ini)
  const offsetDays = Math.max(1, Math.min(7, Math.round(minCover) || 1));
  base.setDate(base.getDate() + offsetDays);
  return base.toISOString().slice(0, 10);
}

export async function POST(req: Request) {
  try {
    const auth = await requireRole(["owner", "employee"]);
    if (!auth.ok) return auth.response;

    await ensureTables();
    const body = (await req.json().catch(() => ({}))) as {
      message?: string;
      prompt?: string;
      query?: string;
    };
    const userMessage = String(body.message || body.prompt || body.query || "").trim();
    if (!userMessage) {
      return NextResponse.json({ error: "Pesan tidak boleh kosong." }, { status: 400 });
    }

    const storeId = auth.user.storeId;
    const [settings] = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.storeId, storeId));

    const maxPurchaseBudget = settings?.maxPurchaseBudget ?? DEFAULT_MAX_BUDGET;
    const storeName = settings?.storeName || "Toko";
    const ownerName = settings?.ownerName || auth.user.name;
    const homeRegion = settings?.homeRegion || "wilayah toko";

    const requestedBudget = parseRupiahAmount(userMessage);
    const days = parseDaysHorizon(userMessage);

    // 0. Fast-path sapaan singkat agar langsung dijawab instan (<50ms)
    const cleanGreet = userMessage.toLowerCase().replace(/[.,!?]+$/g, "").trim();
    if (
      /^(?:o+i+|wo+i+|ha+lo+|ha+i+|he+llo+|pa+gi+|sia+ng+|so+re+|ma+la+m+|te+s+|test|p+|assalamualaikum|permisi)$/i.test(
        cleanGreet
      )
    ) {
      return NextResponse.json({
        reply: `Halo ${auth.user.name}, ada yang mau dicek untuk ${storeName}?`,
        usedAi: false,
        maxPurchaseBudget,
      });
    }
    if (/^(?:makasih|terima kasih|thanks|thank you|si+p+|o+k+e*|siap|mantap)$/i.test(cleanGreet)) {
      return NextResponse.json({
        reply: `Sama-sama, ${auth.user.name}.`,
        usedAi: false,
        maxPurchaseBudget,
      });
    }
    if (/^(?:siapa\s+kamu|kamu\s+siapa|nama\s+kamu(?:\s+siapa)?|siapa\s+namamu|namamu\s+siapa)$/i.test(cleanGreet)) {
      return NextResponse.json({
        reply: `Nama saya Warvis, asisten ${storeName}. Bisa bantu cek stok, omzet, keuntungan, promo kedaluwarsa, atau buat rencana belanja.`,
        usedAi: false,
        maxPurchaseBudget,
      });
    }
    if (/^(?:siapa\s+(?:aku|saya)|kamu\s+kenal\s+(?:siapa\s+)?(?:aku|saya)|nama\s+(?:aku|saya)(?:\s+siapa)?)$/i.test(cleanGreet)) {
      return NextResponse.json({
        reply: `Kenal dong, kamu ${auth.user.name} dari ${storeName} (${homeRegion}).`,
        usedAi: false,
        maxPurchaseBudget,
      });
    }

    // 1. Cek perintah ubah pengaturan toko (nama, toko, provinsi, kota, margin, batas belanja, email)
    const settingsUpdate = detectSettingsPatch(userMessage);
    if (settingsUpdate) {
      const thinkingSteps = buildThinkingSteps({
        query: userMessage,
        wantPlan: false,
        actionLabel: "Mendeteksi permintaan ubah dan simpan pengaturan toko",
        requestedBudget,
        days,
        maxPurchaseBudget,
        hasCashData: false,
      });

      if (auth.user.role !== "owner") {
        return NextResponse.json({
          reply: `Maaf, hanya pemilik toko (${ownerName}) yang bisa mengubah pengaturan toko.`,
          thinkingSteps,
          usedAi: false,
          maxPurchaseBudget,
        });
      }

      const now = new Date().toISOString();
      const { patch, labels } = settingsUpdate;

      await db
        .update(storeSettings)
        .set({
          ...(patch.storeName !== undefined ? { storeName: patch.storeName } : {}),
          ...(patch.ownerName !== undefined ? { ownerName: patch.ownerName } : {}),
          ...(patch.province !== undefined ? { province: patch.province } : {}),
          ...(patch.homeRegion !== undefined ? { homeRegion: patch.homeRegion } : {}),
          ...(patch.minMarginPct !== undefined ? { minMarginPct: patch.minMarginPct } : {}),
          ...(patch.maxPurchaseBudget !== undefined
            ? { maxPurchaseBudget: patch.maxPurchaseBudget }
            : {}),
          ...(patch.emailAlertsEnabled !== undefined
            ? { emailAlertsEnabled: patch.emailAlertsEnabled }
            : {}),
          updatedAt: now,
        })
        .where(eq(storeSettings.storeId, storeId));

      if (patch.storeName !== undefined || patch.province !== undefined || patch.homeRegion !== undefined) {
        await db
          .update(stores)
          .set({
            ...(patch.storeName !== undefined ? { name: patch.storeName } : {}),
            ...(patch.province !== undefined ? { province: patch.province } : {}),
            ...(patch.homeRegion !== undefined ? { county: patch.homeRegion } : {}),
          })
          .where(eq(stores.id, storeId));
      }

      if (patch.ownerName !== undefined) {
        await db
          .update(users)
          .set({ name: patch.ownerName })
          .where(eq(users.id, auth.user.id));
      }

      await db.insert(auditLog).values({
        id: `al-${Date.now()}`,
        storeId,
        action: "Ubah Pengaturan Toko (via Chat)",
        actor: patch.ownerName || auth.user.name,
        actorUserId: auth.user.id,
        actorRole: auth.user.role,
        createdAt: now,
        beforeJson: settings
          ? JSON.stringify({
              ownerName: settings.ownerName,
              storeName: settings.storeName,
              province: settings.province,
              homeRegion: settings.homeRegion,
              maxPurchaseBudget: settings.maxPurchaseBudget,
            })
          : null,
        afterJson: JSON.stringify(patch),
        decision: "disetujui",
      });

      return NextResponse.json({
        reply: `Siap, sudah disimpan! Pengaturan yang diperbarui: ${labels.join(
          ", "
        )}. Semua halaman dan header langsung ikut tersinkron.`,
        thinkingSteps,
        usedAi: false,
        settingsUpdated: true,
        maxPurchaseBudget: patch.maxPurchaseBudget ?? maxPurchaseBudget,
      });
    }

    // 2. Cek perintah edit harga jual produk lewat chat
    const priceIntent = detectPriceUpdateIntent(userMessage);
    if (priceIntent) {
      const thinkingSteps = buildThinkingSteps({
        query: userMessage,
        wantPlan: false,
        actionLabel: `Mencari produk "${priceIntent.productQuery}" untuk ubah harga`,
        requestedBudget,
        days,
        maxPurchaseBudget,
        hasCashData: false,
      });

      const storeProducts = await db
        .select()
        .from(products)
        .where(eq(products.storeId, storeId));

      const q = priceIntent.productQuery.toLowerCase();
      const tokens = q.split(/\s+/).filter(Boolean);
      const matched =
        storeProducts.find((p) => p.name.toLowerCase() === q) ||
        storeProducts.find((p) => p.name.toLowerCase().includes(q)) ||
        storeProducts.find((p) => tokens.every((t) => p.name.toLowerCase().includes(t))) ||
        storeProducts.find((p) =>
          tokens.some((t) => t.length >= 4 && p.name.toLowerCase().includes(t))
        );

      if (!matched) {
        return NextResponse.json({
          reply: `Produk **"${priceIntent.productQuery}"** belum ketemu di daftar barang ${storeName}. Coba sebut nama barang lebih spesifik ya.`,
          thinkingSteps,
          usedAi: false,
          maxPurchaseBudget,
        });
      }

      const now = new Date().toISOString();
      await db
        .update(products)
        .set({ sellPrice: priceIntent.sellPrice, updatedAt: now })
        .where(and(eq(products.id, matched.id), eq(products.storeId, storeId)));

      await db.insert(auditLog).values({
        id: `al-${Date.now()}`,
        storeId,
        action: `Edit Harga ${matched.name} (via Chat)`,
        actor: auth.user.name,
        actorUserId: auth.user.id,
        actorRole: auth.user.role,
        createdAt: now,
        beforeJson: JSON.stringify({ sellPrice: matched.sellPrice }),
        afterJson: JSON.stringify({ sellPrice: priceIntent.sellPrice }),
        decision: "disetujui",
      });

      return NextResponse.json({
        reply: `Harga jual **${matched.name}** berhasil diubah dari **${formatRp(
          matched.sellPrice
        )}** menjadi **${formatRp(priceIntent.sellPrice)}**.`,
        thinkingSteps,
        usedAi: false,
        settingsUpdated: true,
        maxPurchaseBudget,
      });
    }

    // 3b. Catat Pemasukan / Pengeluaran langsung ke cashLedger (sinkron ke /keuangan & Guardrail Layer 2)
    const cashMatch =
      /(?:catat|tambah|tambahkan|input|masukkan)\s+(pemasukan|pengeluaran|kas masuk|kas keluar)\s+(.+)$/i.exec(
        userMessage.trim().replace(/[.,!?]+$/g, "")
      );
    if (cashMatch) {
      const dirRaw = cashMatch[1].toLowerCase();
      const direction: "in" | "out" =
        dirRaw.includes("masuk") || dirRaw.includes("pemasukan") ? "in" : "out";
      const rest = cashMatch[2].trim();
      const amount = parseRupiahAmount(rest);

      if (amount && amount > 0 && amount <= 1_000_000_000) {
        const descClean = rest
          .replace(
            /(?:sebesar|senilai|rp\.?)\s*\d+(?:[.,]\d+)?\s*(?:miliar|milyar|m\b|juta|jt\b|ribu|rb\b|k\b)?|\d+(?:[.,]\d+)?\s*(?:miliar|milyar|m\b|juta|jt\b|ribu|rb\b|k\b)|\d{1,3}(?:\.\d{3})+|\d{4,10}/gi,
            " "
          )
          .replace(/\b(?:sebesar|senilai|rupiah)\b/gi, " ")
          .replace(/\s+/g, " ")
          .trim();
        const description =
          descClean.length >= 2
            ? descClean.slice(0, 200)
            : direction === "in"
            ? "Pemasukan kas (via Chat)"
            : "Pengeluaran kas (via Chat)";
        const category =
          /modal/i.test(description)
            ? "Modal"
            : /listrik|air|sewa|gaji|internet|wifi|transport|bensin/i.test(description)
            ? "Operasional"
            : direction === "in"
            ? "Pemasukan Lain"
            : "Pengeluaran Lain";

        const now = new Date().toISOString();
        const entry = {
          id: `cash-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          storeId,
          createdAt: now,
          direction,
          amount,
          description,
          refType: category,
          refId: null,
        };

        await db.insert(cashLedger).values(entry);
        await db.insert(auditLog).values({
          id: `al-${Date.now()}`,
          storeId,
          action: `Catat Keuangan (${direction === "in" ? "Pemasukan" : "Pengeluaran"}): ${description} (via Chat)`,
          actor: auth.user.name,
          actorUserId: auth.user.id,
          actorRole: auth.user.role,
          createdAt: now,
          beforeJson: null,
          afterJson: JSON.stringify(entry),
          decision: "Tercatat",
        });

        return NextResponse.json({
          reply: `${
            direction === "in" ? "Pemasukan" : "Pengeluaran"
          } **${description}** sebesar **${formatRp(
            amount
          )}** (kategori: ${category}) berhasil dicatat ke **Keuangan** dan otomatis tersinkron ke saldo kas Guardrail AI.`,
          thinkingSteps: buildThinkingSteps({
            query: userMessage,
            wantPlan: false,
            actionLabel: `Mencatat ${
              direction === "in" ? "pemasukan" : "pengeluaran"
            } ke cashLedger`,
            requestedBudget,
            days,
            maxPurchaseBudget,
            hasCashData: true,
          }),
          settingsUpdated: true,
          usedAi: false,
          maxPurchaseBudget,
        });
      }
    }



    // 3. Cek perintah navigasi langsung ke semua halaman Warvis
    const navIntent = detectNavigateIntent(userMessage);
    if (navIntent) {
      if (navIntent.ownerOnly && auth.user.role !== "owner") {
        return NextResponse.json({
          reply: `Maaf, halaman **${navIntent.label}** khusus untuk pemilik toko.`,
          thinkingSteps: buildThinkingSteps({
            query: userMessage,
            wantPlan: false,
            actionLabel: `Mengecek akses ke ${navIntent.label}`,
            requestedBudget,
            days,
            maxPurchaseBudget,
            hasCashData: false,
          }),
          usedAi: false,
          maxPurchaseBudget,
        });
      }

      return NextResponse.json({
        reply: `Siap, membuka halaman **${navIntent.label}** sekarang.`,
        thinkingSteps: buildThinkingSteps({
          query: userMessage,
          wantPlan: false,
          actionLabel: `Mengarahkan ke halaman ${navIntent.label}`,
          requestedBudget,
          days,
          maxPurchaseBudget,
          hasCashData: false,
        }),
        navigateTo: { href: navIntent.href, label: navIntent.label },
        usedAi: false,
        maxPurchaseBudget,
      });
    }

    // 4. Ambil snapshot data toko (read-only) per storeId
    const wantPlan = isPurchasePlanIntent(userMessage);
    // Sequential queries avoid postgres-js pipelining hangs on Supabase Transaction Pooler (port 6543).
    const storeProducts = await db.select().from(products).where(eq(products.storeId, storeId));
    const storeBatches = await db.select().from(productBatches).where(eq(productBatches.storeId, storeId));
    const ledgerRows = await db.select().from(cashLedger).where(eq(cashLedger.storeId, storeId));
    const storeTransactions = await db.select().from(transactions).where(eq(transactions.storeId, storeId));
    const storeTrxItems = await db.select().from(transactionItems).where(eq(transactionItems.storeId, storeId));
    const storePos = await db.select().from(purchaseOrders).where(eq(purchaseOrders.storeId, storeId));
    const allRegionalPrices = await db.select().from(regionalPrices);

    const upcomingAgenda = storePos
      .filter((po) => po.status === "terjadwal" || po.status === "dikirim")
      .map((po) => ({
        date: po.createdAt.slice(0, 10),
        poNumber: po.poNumber,
        supplier: po.supplierName,
        totalAmount: po.totalAmount,
        status: po.status,
        note: po.note,
      }))
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 15);

    const hppMap = new Map<string, number>();
    for (const p of storeProducts) {
      hppMap.set(p.id, p.hpp);
    }

    const trxProfitMap = new Map<string, number>();
    for (const item of storeTrxItems) {
      const hpp = hppMap.get(item.productId) ?? 0;
      const itemProfit = (item.unitPrice - hpp) * item.qty;
      trxProfitMap.set(
        item.transactionId,
        (trxProfitMap.get(item.transactionId) || 0) + itemProfit
      );
    }

    const byDateMap = new Map<string, { omzet: number; transaksi: number; estimasiKeuntungan: number }>();
    const byMonthMap = new Map<string, { omzet: number; transaksi: number; estimasiKeuntungan: number }>();
    let totalOmzet = 0;
    let totalKeuntungan = 0;

    for (const t of storeTransactions) {
      if (t.status === "void") continue;
      const dateKey = t.createdAt.slice(0, 10);
      const monthKey = t.createdAt.slice(0, 7);
      const profit = trxProfitMap.get(t.id) ?? Math.round(t.total * 0.15);
      totalOmzet += t.total;
      totalKeuntungan += profit;

      const dEntry = byDateMap.get(dateKey) || { omzet: 0, transaksi: 0, estimasiKeuntungan: 0 };
      dEntry.omzet += t.total;
      dEntry.transaksi += 1;
      dEntry.estimasiKeuntungan += profit;
      byDateMap.set(dateKey, dEntry);

      const mEntry = byMonthMap.get(monthKey) || { omzet: 0, transaksi: 0, estimasiKeuntungan: 0 };
      mEntry.omzet += t.total;
      mEntry.transaksi += 1;
      mEntry.estimasiKeuntungan += profit;
      byMonthMap.set(monthKey, mEntry);
    }

    const todayKey = new Date().toISOString().slice(0, 10);
    const currentMonthKey = todayKey.slice(0, 7);
    const todayStats = byDateMap.get(todayKey) || { omzet: 0, transaksi: 0, estimasiKeuntungan: 0 };
    const monthStats = byMonthMap.get(currentMonthKey) || { omzet: 0, transaksi: 0, estimasiKeuntungan: 0 };
    const recentDates = Array.from(byDateMap.entries())
      .map(([date, stats]) => ({ date, ...stats }))
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 31);
    const monthlyStats = Array.from(byMonthMap.entries())
      .map(([month, stats]) => ({ month, ...stats }))
      .sort((a, b) => b.month.localeCompare(a.month))
      .slice(0, 12);

    const homePrices = allRegionalPrices
      .filter((r) => r.regionName.toLowerCase() === homeRegion.toLowerCase())
      .slice(0, 10)
      .map((r) => ({ commodity: r.commodity, price: r.price, unit: r.unit, date: r.priceDate }));

    const hasCashData = ledgerRows.length > 0;
    const cashBalance = ledgerRows.reduce((sum, row) => {
      return row.direction === "in" ? sum + row.amount : sum - row.amount;
    }, 0);

    const stockStats = storeProducts
      .filter((p) => p.active)
      .map((p) => {
        const daily = Math.max(0.1, p.soldLast7d / 7);
        const daysCover = Number((p.totalStock / daily).toFixed(1));
        return {
          name: p.name,
          unit: p.unit,
          sellPrice: p.sellPrice,
          totalStock: p.totalStock,
          soldLast7d: p.soldLast7d,
          daysCover,
        };
      });

    const criticalItems = stockStats
      .filter((p) => p.daysCover < 3)
      .sort((a, b) => a.daysCover - b.daysCover);
    const warningItems = stockStats
      .filter((p) => p.daysCover >= 3 && p.daysCover < 7)
      .sort((a, b) => a.daysCover - b.daysCover);
    const topSelling = [...stockStats]
      .sort((a, b) => b.soldLast7d - a.soldLast7d)
      .slice(0, 5);

    const nowMs = Date.now();
    const nearExpiryBatches = storeBatches
      .filter((b) => b.qty > 0 && b.expiryDate && b.status !== "habis")
      .map((b) => {
        const expMs = new Date(b.expiryDate as string).getTime();
        const daysLeft = Math.ceil((expMs - nowMs) / 86_400_000);
        const prod = storeProducts.find((p) => p.id === b.productId);
        return {
          productName: prod?.name || b.batchCode,
          batchCode: b.batchCode,
          qty: b.qty,
          daysLeft,
          status: b.status,
        };
      })
      .filter((b) => b.daysLeft <= 30)
      .sort((a, b) => a.daysLeft - b.daysLeft)
      .slice(0, 6);

    const targetBudget = requestedBudget ?? maxPurchaseBudget;
    const plan = computeRestockPlan(storeProducts, days, targetBudget);

    const exceedsStoreCap =
      requestedBudget !== null && requestedBudget > maxPurchaseBudget;
    const exceedsCashBalance =
      hasCashData && requestedBudget !== null && requestedBudget > Math.max(0, cashBalance);
    const isSurplusOverstock =
      wantPlan &&
      plan.totalFullNeed > 0 &&
      targetBudget > Math.round(plan.totalFullNeed * 1.5);

    const warnings: string[] = [];
    if (exceedsStoreCap) {
      warnings.push(
        `Budget yang diminta (${formatRp(
          requestedBudget as number
        )}) melebihi Batas Belanja Maksimal AI toko (${formatRp(maxPurchaseBudget)}).`
      );
    }
    if (exceedsCashBalance) {
      warnings.push(
        `Budget melebihi saldo kas tercatat saat ini (${formatRp(cashBalance)}).`
      );
    }
    if (isSurplusOverstock) {
      warnings.push(
        `Total kebutuhan restock ${days} hari untuk ${storeProducts.length} SKU toko ini hanya sekitar ${formatRp(
          plan.totalFullNeed
        )}. Membelanjakan seluruh ${formatRp(
          targetBudget
        )} untuk barang yang sama berisiko overstock & kedaluwarsa.`
      );
    }

    let createdAction: { id: string; title: string; totalAmount: number } | null = null;
    if (wantPlan && plan.selected.length > 0) {
      const actionId = `pa-g1-${Date.now()}`;
      const nowIso = new Date().toISOString();
      const summaryItems = plan.selected
        .slice(0, 4)
        .map((i) => `${i.name} ${i.needQty}${i.unit}`)
        .join(", ");
      const moreCount =
        plan.selected.length > 4 ? ` (+${plan.selected.length - 4} item lain)` : "";
      const title = `Rencana Belanja ${days} Hari (${formatRp(plan.totalSelected)})`;
      const summary = `${summaryItems}${moreCount}. Budget diminta: ${formatRp(
        targetBudget
      )}, sisa: ${formatRp(plan.leftoverBudget)}.`;
      const reason =
        warnings.length > 0
          ? warnings.join(" ")
          : `Prioritas stok paling cepat habis untuk ${days} hari ke depan.`;

      const minCover = Math.min(...plan.selected.map((i) => i.daysCover));
      const suggestedDate = resolveSuggestedDate(userMessage, nowIso, minCover);

      await db.insert(pendingActions).values({
        id: actionId,
        storeId,
        gate: "gerbang_1_belanja",
        title,
        summary,
        reason,
        payloadJson: JSON.stringify({
          days,
          suggestedDate,
          budgetLimit: targetBudget,
          requestedBudget: targetBudget,
          maxPurchaseBudget,
          cashBalance: hasCashData ? cashBalance : null,
          totalFullNeed: plan.totalFullNeed,
          totalAmount: plan.totalSelected,
          items: plan.selected.map((i) => ({
            productId: i.productId,
            productName: i.name,
            qty: i.needQty,
            unit: i.unit,
            estPrice: i.hpp,
            subtotal: i.subtotal,
            coverDays: i.daysCover,
          })),
        }),
        status: "menunggu",
        createdByAgent: "Orchestrator + Regional Price & Belanja Agent",
        createdAt: nowIso,
      });

      createdAction = { id: actionId, title, totalAmount: plan.totalSelected };
    }

    const thinkingSteps = buildThinkingSteps({
      query: userMessage,
      wantPlan,
      requestedBudget,
      days,
      maxPurchaseBudget,
      hasCashData,
    });

    const systemPrompt = `Namamu adalah Warvis, asisten toko ${storeName} (${homeRegion}) yang ngobrol santai, akrab, dan langsung ke intinya bersama ${auth.user.name}.
Aturan gaya bahasa:
- Kalau ditanya siapa namamu atau siapa kamu, jawab bahwa namamu adalah Warvis.
- Jawab persis sesuai pertanyaan yang diajukan, baik pertanyaan operasional maupun analisis bisnis (omzet, estimasi keuntungan per tanggal/bulan, stok, promo, harga wilayah). Jangan melenceng ke topik lain kalau tidak ditanya.
- Pakai Bahasa Indonesia sehari-hari yang natural dan hangat seperti rekan kerja di toko. Jangan kaku, jangan terdengar seperti robot/AI, dan jangan pakai simbol atau emoji.
- Langsung ke jawaban tanpa basa-basi pembuka/penutup ("Tentu!", "Berikut adalah...", "Semoga membantu!").
- Kalau diminta daftar/list, langsung tulis bullet list singkat ("- Nama: info").
- Jangan mengarang angka; pakai hanya data JSON di bawah (pakai salesAnalytics.byDate / byMonth jika ditanya tanggal atau bulan tertentu).
- Kalau ada guardrail.warnings, sampaikan singkat di baris baru.
- Kalau createdAction tidak null, beri tahu singkat bahwa usulan sudah masuk ke Surat Antrean untuk disetujui.`;

    const contextPayload = {
      userMessage,
      assistantName: "Warvis",
      store: { storeName, ownerName, homeRegion, userRole: auth.user.role },
      salesAnalytics: {
        todayDate: todayKey,
        today: todayStats,
        currentMonth: currentMonthKey,
        thisMonth: monthStats,
        totalAllTime: { omzet: totalOmzet, estimasiKeuntungan: totalKeuntungan, transaksi: storeTransactions.length },
        byDate: recentDates,
        byMonth: monthlyStats,
      },
      regionalPricesHome: homePrices,
      upcomingAgenda,
      guardrail: {
        maxPurchaseBudget,
        hasCashData,
        cashBalance: hasCashData ? cashBalance : null,
        requestedBudget,
        daysHorizon: days,
        totalFullNeed7dOrHorizon: plan.totalFullNeed,
        warnings,
      },
      stockSummary: {
        totalActiveProducts: stockStats.length,
        criticalCount: criticalItems.length,
        criticalItems: criticalItems.slice(0, 15),
        warningCount: warningItems.length,
        warningItems: warningItems.slice(0, 15),
        topSelling: [...stockStats].sort((a, b) => b.soldLast7d - a.soldLast7d).slice(0, 10),
        allProducts: stockStats.slice(0, 40),
      },
      nearExpiryBatches,
      restockPlanPreview: wantPlan
        ? {
            selectedCount: plan.selected.length,
            totalSelected: plan.totalSelected,
            leftoverBudget: plan.leftoverBudget,
            items: plan.selected.slice(0, 6),
          }
        : null,
      createdAction,
    };

    const ai = await callGemini(systemPrompt, JSON.stringify(contextPayload));

    let reply = ai.text;
    if (!reply) {
      const lower = userMessage.toLowerCase();
      if (/^(o+i+|wo+i+|ha+lo+|ha+i+|he+llo+|pa+gi+|sia+ng+|so+re+|ma+la+m+|te+s+|test)\b/.test(lower)) {
        reply = `Halo ${auth.user.name}, ada yang mau dicek untuk ${storeName}?`;
      } else if (/(siapa\s+(?:aku|saya)|kenal\s+(?:aku|saya)|nama\s+(?:aku|saya))/i.test(lower)) {
        reply = `Kenal dong, kamu ${auth.user.name} dari ${storeName} (${homeRegion}).`;
      } else if (/(siapa\s+kamu|kamu\s+siapa|nama\s+kamu|namamu)/i.test(lower)) {
        reply = `Nama saya **Warvis**, asisten ${storeName}. Bisa bantu cek stok, omzet & keuntungan, harga barang, promo kedaluwarsa, atau susun rencana belanja.`;
      } else if (/(agenda|jadwal|kalender|besok|lusa)/i.test(lower) && !wantPlan) {
        const targetDateObj = new Date();
        if (/\bbesok\b/i.test(lower)) targetDateObj.setDate(targetDateObj.getDate() + 1);
        else if (/\blusa\b/i.test(lower)) targetDateObj.setDate(targetDateObj.getDate() + 2);
        const targetDateStr = targetDateObj.toISOString().slice(0, 10);
        const matching = /\b(hari ini|besok|lusa)\b/i.test(lower)
          ? upcomingAgenda.filter((a) => a.date === targetDateStr)
          : upcomingAgenda;
        reply =
          matching.length > 0
            ? `Agenda belanja (${/\b(hari ini|besok|lusa)\b/i.test(lower) ? targetDateStr : "terdekat"}):\n` +
              matching
                .map((a) => `- **${a.date}** · ${a.poNumber} (${a.supplier}) — ${formatRp(a.totalAmount)}: ${a.note}`)
                .join("\n")
            : /\b(hari ini|besok|lusa)\b/i.test(lower)
            ? `Belum ada jadwal belanja pada tanggal ${targetDateStr}.`
            : "Belum ada agenda belanja terjadwal.";
      } else if (/(untung|keuntungan|laba|profit|omzet|pendapatan|penjualan)/i.test(lower)) {
        const monthMap: Record<string, string> = {
          januari: "01", februari: "02", maret: "03", april: "04", mei: "05", juni: "06",
          juli: "07", agustus: "08", september: "09", oktober: "10", november: "11", desember: "12",
        };
        const tglMatch = /\b(?:tanggal|tgl)?\s*(\d{1,2})\s*(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)?\b/i.exec(lower);
        const matchedMonthWord = Object.keys(monthMap).find((m) => lower.includes(m));
        if (/\bhari ini\b/i.test(lower)) {
          reply = `Hari ini (${todayKey}) tercatat **${todayStats.transaksi} transaksi** dengan omzet **${formatRp(todayStats.omzet)}** dan estimasi keuntungan **${formatRp(todayStats.estimasiKeuntungan)}**.`;
        } else if (tglMatch && tglMatch[1]) {
          const dayStr = tglMatch[1].padStart(2, "0");
          const mStr = tglMatch[2] ? monthMap[tglMatch[2].toLowerCase()] : currentMonthKey.slice(5, 7);
          const targetDate = `${currentMonthKey.slice(0, 4)}-${mStr}-${dayStr}`;
          const d = byDateMap.get(targetDate);
          reply = d
            ? `Pada tanggal **${targetDate}**, tercatat **${d.transaksi} transaksi** dengan omzet **${formatRp(d.omzet)}** dan estimasi keuntungan **${formatRp(d.estimasiKeuntungan)}**.`
            : `Belum ada transaksi tercatat pada tanggal **${targetDate}**.`;
        } else if (matchedMonthWord || /\bbulan ini\b/i.test(lower)) {
          const targetMonth = matchedMonthWord
            ? `${currentMonthKey.slice(0, 4)}-${monthMap[matchedMonthWord]}`
            : currentMonthKey;
          const m = byMonthMap.get(targetMonth);
          reply = m
            ? `Pada bulan **${targetMonth}**, total **${m.transaksi} transaksi** dengan omzet **${formatRp(m.omzet)}** dan estimasi keuntungan **${formatRp(m.estimasiKeuntungan)}**.`
            : `Belum ada transaksi tercatat pada bulan **${targetMonth}**.`;
        } else {
          reply = `Total tercatat **${storeTransactions.length} transaksi** dengan omzet **${formatRp(totalOmzet)}** dan estimasi keuntungan **${formatRp(totalKeuntungan)}** (bulan ini: omzet **${formatRp(monthStats.omzet)}**, untung **${formatRp(monthStats.estimasiKeuntungan)}**).`;
        }
      } else if (/(terima kasih|makasih|thanks|si+p+|o+k+e*)\b/.test(lower)) {
        reply = `Sama-sama, ${auth.user.name}.`;
      } else if (/(saldo|kas\s+toko|uang\s+kas|keuangan)/i.test(lower)) {
        reply = hasCashData
          ? `Saldo kas tercatat saat ini **${formatRp(cashBalance)}**, dengan batas belanja maksimal **${formatRp(maxPurchaseBudget)}**.`
          : `Belum ada catatan transaksi kas masuk/keluar, batas belanja maksimal saat ini **${formatRp(maxPurchaseBudget)}**.`;
      } else if (wantPlan && createdAction) {
        const warnText = warnings.length > 0 ? `\nCatatan: ${warnings.join(" ")}` : "";
        reply = `Rencana belanja **${days} hari** (${formatRp(plan.totalSelected)}, ${plan.selected.length} produk) sudah masuk ke **Surat Antrean**. Sisa budget: **${formatRp(plan.leftoverBudget)}**.${warnText}`;
      } else if (/(exp|kedaluwarsa|kadaluarsa|basi|promo)/.test(lower)) {
        reply =
          nearExpiryBatches.length > 0
            ? `Batch yang mendekati kedaluwarsa (${nearExpiryBatches.length}):\n` +
              nearExpiryBatches
                .map((b) => `- **${b.productName}** (${b.batchCode}): sisa ${b.daysLeft} hari, stok ${b.qty} unit`)
                .join("\n")
            : "Belum ada batch yang mendekati kedaluwarsa dalam 30 hari ke depan.";
      } else if (/(laris|laku|top|terjual)/.test(lower)) {
        reply =
          `Produk paling laris 7 hari terakhir:\n` +
          topSelling
            .map((p) => `- **${p.name}**: terjual ${p.soldLast7d} ${p.unit} (sisa ${p.totalStock} ${p.unit})`)
            .join("\n");
      } else if (/(kritis|habis|menipis|waspada)/.test(lower)) {
        const urgent = [...criticalItems, ...warningItems].slice(0, 10);
        reply =
          urgent.length > 0
            ? `Stok yang perlu segera diisi (${urgent.length}):\n` +
              urgent
                .map((p) => `- **${p.name}**: sisa ${p.totalStock} ${p.unit} (cukup ${p.daysCover} hari)`)
                .join("\n")
            : "Semua stok produk masih aman.";
      } else if (/(list|daftar|semua|produk|barang|stok)/.test(lower)) {
        reply =
          `Daftar stok aktif (${stockStats.length} produk):\n` +
          stockStats
            .slice(0, 15)
            .map((p) => `- **${p.name}**: ${p.totalStock} ${p.unit} (${formatRp(p.sellPrice)})`)
            .join("\n");
      } else {
        const matchedProd = stockStats.find((p) =>
          p.name
            .toLowerCase()
            .split(/\s+/)
            .some((tok) => tok.length >= 4 && lower.includes(tok))
        );
        if (matchedProd) {
          reply = `**${matchedProd.name}**: sisa stok **${matchedProd.totalStock} ${matchedProd.unit}** (cukup ${matchedProd.daysCover} hari), harga jual **${formatRp(matchedProd.sellPrice)}**.`;
        } else {
          reply = `Bisa diperjelas lagi, ${auth.user.name}? Kamu bisa tanya soal stok barang tertentu, barang laris, promo kedaluwarsa, saldo kas, atau minta buatkan rencana belanja.`;
        }
      }
    }

    return NextResponse.json({
      reply,
      thinkingSteps,
      modelUsed: ai.modelUsed,
      usedAi: Boolean(ai.text),
      createdAction,
      maxPurchaseBudget,
      cashBalance: hasCashData ? cashBalance : null,
      guardrail: {
        maxPurchaseBudget,
        hasCashData,
        cashBalance: hasCashData ? cashBalance : null,
        totalFullNeed: plan.totalFullNeed,
        warnings,
      },
    });
  } catch (err) {
    console.error("Assistant API error:", err);
    return NextResponse.json(
      { error: "Terjadi kesalahan pada Asisten Warvis." },
      { status: 500 }
    );
  }
}
