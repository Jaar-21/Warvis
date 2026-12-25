import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, ensureTables } from "@/db";
import {
  products,
  productBatches,
  stockMovements,
  storeSettings,
  stores,
  users,
  cashLedger,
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

type SettingsPatch = Partial<{
  ownerName: string;
  storeName: string;
  province: string;
  homeRegion: string;
  minMarginPct: number;
  maxPurchaseBudget: number;
  syncToken: string;
  emailAlertsEnabled: boolean;
}>;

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

function generateSyncToken(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "WRV-";
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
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
  const hasNavVerb = /^(?:buka|ke|pergi ke|tampilkan|lihat|pindah ke|masuk ke|cek halaman|bukain|bukakan)\b/i.test(lower);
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
  patch: SettingsPatch;
  labels: string[];
} | null {
  const cleanText = text.trim().replace(/[.,!?]+$/g, "");
  const lower = cleanText.toLowerCase();
  const patch: SettingsPatch = {};
  const labels: string[] = [];

  // Token scan (syncToken)
  if (/(?:token\s*(?:scan|hp|sinkron|sync|qr)|kode\s*(?:scan|hp|sync))/.test(lower)) {
    const customTokenMatch = /(?:jadi|ke|menjadi|=)\s*([A-Za-z0-9_-]{4,40})$/i.exec(cleanText);
    if (customTokenMatch) {
      patch.syncToken = customTokenMatch[1].trim();
      labels.push(`Token Scan menjadi **${patch.syncToken}**`);
    } else if (/(?:buat|bikin|generate|ganti|ubah|reset|acak|baru)/.test(lower)) {
      patch.syncToken = generateSyncToken();
      labels.push(`Token Scan baru menjadi **${patch.syncToken}**`);
    }
  }

  // Batas belanja maksimal AI
  const budgetMatch =
    /(?:ubah|ganti|set|atur|naikin|naikkan|turunin|turunkan|update|simpan|edit).*(?:batas|limit|maksimal|maks|plafon|budget|modal)(?:\s+(?:belanja|kulakan|ai|restock|saya|toko))*/i.test(
      lower
    );
  if (budgetMatch) {
    const val = parseRupiahAmount(text);
    if (val && val >= 100_000) {
      patch.maxPurchaseBudget = val;
      labels.push(`Batas Belanja Maksimal AI menjadi **${formatRp(val)}**`);
    }
  }

  // Nama toko vs Nama pemilik
  const storeMatch =
    /(?:ubah|ganti|set|atur|update|simpan|edit)\s+nama\s+toko(?:\s+saya)?\s+(?:jadi|ke|menjadi)\s+(.+)$/i.exec(
      cleanText
    );
  if (storeMatch) {
    const name = titleCase(storeMatch[1]);
    if (name.length >= 2) {
      patch.storeName = name;
      labels.push(`Nama Toko menjadi **${name}**`);
    }
  } else {
    const ownerMatch =
      /(?:ubah|ganti|set|atur|update|simpan|edit)\s+nama(?:\s+(?:saya|ku|pemilik|akun|profil))?\s+(?:jadi|ke|menjadi)\s+(.+)$/i.exec(
        cleanText
      );
    if (ownerMatch) {
      const name = titleCase(ownerMatch[1]);
      if (name.length >= 2) {
        patch.ownerName = name;
        labels.push(`Nama Pemilik menjadi **${name}**`);
      }
    }
  }

  // Provinsi
  const provMatch =
    /(?:ubah|ganti|set|atur|pindah|update|simpan|edit)\s+provinsi(?:\s+toko|\s+saya)?\s+(?:jadi|ke|menjadi)\s+(.+)$/i.exec(
      cleanText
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

  // Kota/Kabupaten
  const cityMatch =
    /(?:ubah|ganti|set|atur|pindah|update|simpan|edit)\s+(?:kota|kabupaten|daerah|lokasi)(?:\s+toko|\s+saya)?\s+(?:jadi|ke|menjadi)\s+(.+)$/i.exec(
      cleanText
    );
  if (cityMatch) {
    const city = titleCase(cityMatch[1]);
    if (city.length >= 2) {
      patch.homeRegion = city;
      labels.push(`Kota/Kabupaten menjadi **${city}**`);
    }
  }

  // Margin minimal
  const marginMatch =
    /(?:ubah|ganti|set|atur|update|simpan|edit)\s+margin(?:\s+minimal)?\s+(?:jadi|ke|menjadi)\s+(\d+)/i.exec(
      lower
    );
  if (marginMatch) {
    const pct = Math.min(50, Math.max(0, Number(marginMatch[1])));
    patch.minMarginPct = pct;
    labels.push(`Margin Minimal menjadi **${pct}%**`);
  }

  // Email alerts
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
  const cleanText = text.trim().replace(/[.,!?]+$/g, "");
  const m =
    /(?:ubah|ganti|edit|set|atur|update|simpan|naikkan|naikin|turunkan|turunin)\s+harga(?:\s+jual)?\s+(.+?)\s+(?:jadi|ke|menjadi|sebesar)\s+(.+)$/i.exec(
      cleanText
    );
  if (!m) return null;
  const sellPrice = parseRupiahAmount(m[2]);
  if (!sellPrice || sellPrice < 100) return null;
  return { productQuery: m[1].trim(), sellPrice };
}

function detectAddProductIntent(text: string): boolean {
  const lower = text.toLowerCase();
  return /(?:tambah|tambahkan|masukkan|buat|bikin|input)\s+(?:barang|produk|item)(?:\s+baru)?\b/.test(
    lower
  );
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

async function callGemini(
  systemPrompt: string,
  userPrompt: string,
  jsonMode = false
): Promise<{
  text: string | null;
  modelUsed: string | null;
}> {
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY;
  if (!apiKey) return { text: null, modelUsed: null };

  const primaryModel = process.env.GEMINI_MODEL || "gemini-3.5-flash";
  const models =
    primaryModel === "gemini-3.5-flash-lite"
      ? ["gemini-3.5-flash-lite", "gemini-3.5-flash"]
      : [primaryModel, "gemini-3.5-flash-lite"];

  for (const model of models) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8_000);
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
              temperature: jsonMode ? 0.1 : 0.55,
              maxOutputTokens: 700,
              ...(jsonMode ? { responseMimeType: "application/json" } : {}),
            },
          }),
        }
      );
      clearTimeout(timeout);
      if (!res.ok) continue;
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
      continue;
    }
  }

  return { text: null, modelUsed: null };
}

async function applySettingsMutation(params: {
  storeId: string;
  userId: string;
  userName: string;
  userRole: string;
  settings: typeof storeSettings.$inferSelect | undefined;
  patch: SettingsPatch;
  labels: string[];
  query: string;
  days: number;
  requestedBudget: number | null;
  maxPurchaseBudget: number;
}) {
  const now = new Date().toISOString();
  const { patch, labels, storeId, userId, userName, userRole, settings } = params;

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
      ...(patch.syncToken !== undefined ? { syncToken: patch.syncToken } : {}),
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
      .where(eq(users.id, userId));
  }

  await db.insert(auditLog).values({
    id: `al-${Date.now()}`,
    storeId,
    action: "Ubah Pengaturan Toko (via Chat)",
    actor: patch.ownerName || userName,
    actorUserId: userId,
    actorRole: userRole,
    createdAt: now,
    beforeJson: settings
      ? JSON.stringify({
          ownerName: settings.ownerName,
          storeName: settings.storeName,
          province: settings.province,
          homeRegion: settings.homeRegion,
          syncToken: settings.syncToken,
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
    thinkingSteps: buildThinkingSteps({
      query: params.query,
      wantPlan: false,
      actionLabel: "Mendeteksi permintaan ubah dan simpan pengaturan toko",
      requestedBudget: params.requestedBudget,
      days: params.days,
      maxPurchaseBudget: params.maxPurchaseBudget,
      hasCashData: false,
    }),
    usedAi: false,
    settingsUpdated: true,
    maxPurchaseBudget: patch.maxPurchaseBudget ?? params.maxPurchaseBudget,
  });
}

async function applyPriceMutation(params: {
  storeId: string;
  storeName: string;
  userId: string;
  userName: string;
  userRole: string;
  productQuery: string;
  sellPrice: number;
  query: string;
  days: number;
  requestedBudget: number | null;
  maxPurchaseBudget: number;
}) {
  const storeProducts = await db
    .select()
    .from(products)
    .where(eq(products.storeId, params.storeId));

  const q = params.productQuery.toLowerCase();
  const tokens = q.split(/\s+/).filter(Boolean);
  const matched =
    storeProducts.find((p) => p.name.toLowerCase() === q) ||
    storeProducts.find((p) => p.name.toLowerCase().includes(q)) ||
    storeProducts.find((p) => tokens.every((t) => p.name.toLowerCase().includes(t))) ||
    storeProducts.find((p) =>
      tokens.some((t) => t.length >= 4 && p.name.toLowerCase().includes(t))
    );

  const thinkingSteps = buildThinkingSteps({
    query: params.query,
    wantPlan: false,
    actionLabel: `Mencari produk "${params.productQuery}" untuk ubah harga`,
    requestedBudget: params.requestedBudget,
    days: params.days,
    maxPurchaseBudget: params.maxPurchaseBudget,
    hasCashData: false,
  });

  if (!matched) {
    return NextResponse.json({
      reply: `Produk **"${params.productQuery}"** belum ketemu di daftar barang ${params.storeName}. Coba sebut nama barang lebih spesifik ya.`,
      thinkingSteps,
      usedAi: false,
      maxPurchaseBudget: params.maxPurchaseBudget,
    });
  }

  const now = new Date().toISOString();
  await db
    .update(products)
    .set({ sellPrice: Math.round(params.sellPrice), updatedAt: now })
    .where(and(eq(products.id, matched.id), eq(products.storeId, params.storeId)));

  await db.insert(auditLog).values({
    id: `al-${Date.now()}`,
    storeId: params.storeId,
    action: `Edit Harga Jual: ${matched.name} (via Chat)`,
    actor: params.userName,
    actorUserId: params.userId,
    actorRole: params.userRole,
    createdAt: now,
    beforeJson: JSON.stringify({ sellPrice: matched.sellPrice }),
    afterJson: JSON.stringify({ sellPrice: Math.round(params.sellPrice) }),
    decision: "Diperbarui",
  });

  return NextResponse.json({
    reply: `Harga jual **${matched.name}** berhasil diubah dari **${formatRp(
      matched.sellPrice
    )}** menjadi **${formatRp(Math.round(params.sellPrice))}**.`,
    thinkingSteps,
    usedAi: false,
    settingsUpdated: true,
    maxPurchaseBudget: params.maxPurchaseBudget,
  });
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
    const isOwner = auth.user.role === "owner";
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

    // 1. Ubah pengaturan toko (termasuk token scan / syncToken)
    const settingsUpdate = detectSettingsPatch(userMessage);
    if (settingsUpdate) {
      if (!isOwner) {
        return NextResponse.json({
          reply: `Maaf, hanya pemilik toko (${ownerName}) yang bisa mengubah pengaturan toko.`,
          thinkingSteps: buildThinkingSteps({
            query: userMessage,
            wantPlan: false,
            actionLabel: "Mengecek izin pemilik toko",
            requestedBudget,
            days,
            maxPurchaseBudget,
            hasCashData: false,
          }),
          usedAi: false,
          maxPurchaseBudget,
        });
      }
      return applySettingsMutation({
        storeId,
        userId: auth.user.id,
        userName: auth.user.name,
        userRole: auth.user.role,
        settings,
        patch: settingsUpdate.patch,
        labels: settingsUpdate.labels,
        query: userMessage,
        days,
        requestedBudget,
        maxPurchaseBudget,
      });
    }

    // 2. Edit harga barang langsung
    const priceIntent = detectPriceUpdateIntent(userMessage);
    if (priceIntent) {
      return applyPriceMutation({
        storeId,
        storeName,
        userId: auth.user.id,
        userName: auth.user.name,
        userRole: auth.user.role,
        productQuery: priceIntent.productQuery,
        sellPrice: priceIntent.sellPrice,
        query: userMessage,
        days,
        requestedBudget,
        maxPurchaseBudget,
      });
    }

    // 3. Tambah barang baru (pakai Gemini JSON parser agar bebas format kalimat)
    if (detectAddProductIntent(userMessage)) {
      if (!isOwner) {
        return NextResponse.json({
          reply: `Maaf, menambah barang baru khusus untuk pemilik toko (${ownerName}).`,
          usedAi: false,
          maxPurchaseBudget,
        });
      }

      const addRes = await callGemini(
        `Ekstrak data barang baru dari kalimat Bahasa Indonesia ke SATU JSON valid:
{"name":"...","brand":"Umum","category":"Sembako Pokok"|"Minuman & Susu"|"Roti & Jajanan"|"Bumbu Dapur"|"Makanan Kaleng","unit":"pcs","hpp":10000,"sellPrice":12000,"initialStock":0,"minStock":5}
Jika HPP atau harga jual tidak disebut lengkap, isi 0.`,
        userMessage,
        true
      );

      let parsedProd: {
        name?: string;
        brand?: string;
        category?: string;
        unit?: string;
        hpp?: number;
        sellPrice?: number;
        initialStock?: number;
        minStock?: number;
      } | null = null;

      try {
        const match = addRes.text?.match(/\{[\s\S]*\}/);
        if (match) parsedProd = JSON.parse(match[0]);
      } catch {
        parsedProd = null;
      }

      if (
        !parsedProd?.name ||
        parsedProd.name.trim().length < 2 ||
        !parsedProd.hpp ||
        parsedProd.hpp < 100 ||
        !parsedProd.sellPrice ||
        parsedProd.sellPrice < 100
      ) {
        return NextResponse.json({
          reply: `Boleh sebut lebih lengkap biar langsung aku simpan? Contoh: **"Tambah barang Teh Kotak 250ml, harga beli 4000, harga jual 6000, stok 20 ktk"**. Atau aku bukakan halaman **Barang & Stok** ya.`,
          navigateTo: { href: "/barang-stok", label: "Barang & Stok" },
          thinkingSteps: buildThinkingSteps({
            query: userMessage,
            wantPlan: false,
            actionLabel: "Mengecek kelengkapan data barang baru",
            requestedBudget,
            days,
            maxPurchaseBudget,
            hasCashData: false,
          }),
          usedAi: Boolean(addRes.text),
          maxPurchaseBudget,
        });
      }

      const now = new Date().toISOString();
      const id = `prd-${Date.now()}`;
      const cleanName = parsedProd.name.trim();
      const sku =
        cleanName.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() +
        "-" +
        String(Math.floor(Math.random() * 900) + 100);
      const initStock = Math.max(0, Math.round(Number(parsedProd.initialStock || 0)));
      const hpp = Math.round(Number(parsedProd.hpp));
      const sellPrice = Math.round(Number(parsedProd.sellPrice));
      const unit = (parsedProd.unit || "pcs").trim();
      const category = (parsedProd.category || "Sembako Pokok").trim();

      await db.insert(products).values({
        id,
        storeId,
        name: cleanName,
        brand: (parsedProd.brand || "Umum").trim(),
        sku,
        barcode: null,
        category,
        unit,
        packSize: 1,
        sellPrice,
        hpp,
        totalStock: initStock,
        minStock: Math.max(1, Math.round(Number(parsedProd.minStock || 5))),
        soldLast7d: 0,
        active: true,
        updatedAt: now,
      });

      if (initStock > 0) {
        const batchId = `b-${Date.now()}`;
        await db.insert(productBatches).values({
          id: batchId,
          storeId,
          productId: id,
          batchCode: `NEW-${now.slice(2, 10).replace(/-/g, "")}`,
          qty: initStock,
          receivedAt: now.slice(0, 10),
          expiryDate: null,
          buyPrice: hpp,
          rackLocation: "Rak Utama",
          status: "aktif",
        });

        await db.insert(stockMovements).values({
          id: `sm-${Date.now()}`,
          storeId,
          productId: id,
          productName: cleanName,
          batchId,
          type: "intake",
          qty: initStock,
          reason: "Stok awal produk baru (via Chat)",
          actor: auth.user.name,
          status: "selesai",
          createdAt: now,
        });
      }

      await db.insert(auditLog).values({
        id: `al-${Date.now()}`,
        storeId,
        action: `Tambah Barang Baru: ${cleanName} (via Chat)`,
        actor: auth.user.name,
        actorUserId: auth.user.id,
        actorRole: auth.user.role,
        createdAt: now,
        beforeJson: null,
        afterJson: JSON.stringify({ sku, hpp, sellPrice, initialStock: initStock, unit }),
        decision: "Ditambahkan",
      });

      return NextResponse.json({
        reply: `Produk baru **${cleanName}** (${sku}) berhasil ditambahkan! HPP **${formatRp(
          hpp
        )}**, Harga Jual **${formatRp(sellPrice)}**, Stok Awal **${initStock} ${unit}**.`,
        thinkingSteps: buildThinkingSteps({
          query: userMessage,
          wantPlan: false,
          actionLabel: `Menambahkan produk "${cleanName}" ke database`,
          requestedBudget,
          days,
          maxPurchaseBudget,
          hasCashData: false,
        }),
        settingsUpdated: true,
        usedAi: true,
        maxPurchaseBudget,
      });
    }

    // 4. Navigasi langsung ke semua halaman Warvis
    const navIntent = detectNavigateIntent(userMessage);
    if (navIntent) {
      if (navIntent.ownerOnly && !isOwner) {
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

    // 5. Ambil snapshot data toko (read-only) per storeId
    const wantPlan = isPurchasePlanIntent(userMessage);
    const [storeProducts, storeBatches, ledgerRows] = await Promise.all([
      db.select().from(products).where(eq(products.storeId, storeId)),
      db.select().from(productBatches).where(eq(productBatches.storeId, storeId)),
      db.select().from(cashLedger).where(eq(cashLedger.storeId, storeId)),
    ]);

    // Fallback: cek apakah kalimat santai user sebenarnya maksud edit harga / navigasi
    if (!wantPlan && /\b(edit|ubah|ganti|naikin|turunin|buka|bukain|pindah|toko|scan|token|harga)\b/i.test(userMessage)) {
      const routerRes = await callGemini(
        `Tentukan aksi terbaik dari kalimat user untuk aplikasi WARVIS. Balas JSON murni:
- {"type":"edit_price","productQuery":"...","sellPrice":20000}
- {"type":"navigate","href":"/"|"/kasir"|"/barang-stok"|"/barang-masuk"|"/barang-keluar"|"/keuangan"|"/kalender-belanja"|"/analisis-ai"|"/analisis-wilayah"|"/promo"|"/laporan"|"/pengaturan","label":"..."}
- {"type":"none"}
Produk toko: ${storeProducts.map((p) => p.name).slice(0, 30).join(", ")}`,
        userMessage,
        true
      );
      try {
        const match = routerRes.text?.match(/\{[\s\S]*\}/);
        const parsed = match ? JSON.parse(match[0]) : null;
        if (parsed?.type === "edit_price" && parsed.productQuery && Number(parsed.sellPrice) >= 100) {
          return applyPriceMutation({
            storeId,
            storeName,
            userId: auth.user.id,
            userName: auth.user.name,
            userRole: auth.user.role,
            productQuery: String(parsed.productQuery),
            sellPrice: Number(parsed.sellPrice),
            query: userMessage,
            days,
            requestedBudget,
            maxPurchaseBudget,
          });
        }
        if (parsed?.type === "navigate" && parsed.href) {
          const valid = NAV_ROUTES.find((r) => r.href === parsed.href);
          if (valid && (!valid.ownerOnly || isOwner)) {
            return NextResponse.json({
              reply: `Siap, membuka halaman **${valid.label}** sekarang.`,
              navigateTo: { href: valid.href, label: valid.label },
              thinkingSteps: buildThinkingSteps({
                query: userMessage,
                wantPlan: false,
                actionLabel: `Mengarahkan ke halaman ${valid.label}`,
                requestedBudget,
                days,
                maxPurchaseBudget,
                hasCashData: false,
              }),
              usedAi: true,
              maxPurchaseBudget,
            });
          }
        }
      } catch {
        // lanjut ke chat biasa
      }
    }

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

      const urgentItem = plan.selected.some((i) => i.daysCover <= 2);
      const suggestedDateObj = new Date(nowIso);
      if (!urgentItem) suggestedDateObj.setDate(suggestedDateObj.getDate() + 1);
      const suggestedDate = suggestedDateObj.toISOString().slice(0, 10);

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

    const systemPrompt = `Kamu adalah Asisten Warvis, asisten toko sembako yang hangat, santai, cerdas, dan jujur untuk ${storeName} di ${homeRegion}.
Panggil pengguna dengan ramah (${auth.user.name}). Jawab dalam Bahasa Indonesia natural dan ringkas (maks 4-6 kalimat kecuali perlu rincian).
Aturan ketat:
- JANGAN mengarang angka; pakai hanya data JSON di bawah.
- Kalau pengguna hanya menyapa (halo, hai, makasih, woi), balas ramah & singkat tanpa langsung menumpahkan data stok kecuali ditanya.
- Kalau ada peringatan di guardrail.warnings, sampaikan dengan jujur dan beri saran praktis.
- Kalau createdAction tidak null, beri tahu bahwa usulan sudah masuk ke Surat Antrean di sebelah kanan untuk disetujui manusia.`;

    const contextPayload = {
      userMessage,
      store: { storeName, homeRegion, userRole: auth.user.role },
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
        criticalItems: criticalItems.slice(0, 5),
        warningCount: warningItems.length,
        topSelling,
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
      if (/^(halo|hai|hi|hello|pagi|siang|sore|malam|woi|tes|test)\b/.test(lower)) {
        reply = `Halo, ${auth.user.name}! Ada yang bisa Warvis bantu untuk ${storeName} hari ini? Kamu bisa minta buka halaman, ubah pengaturan/token scan, tambah barang, edit harga, atau susun rencana belanja.`;
      } else if (/(terima kasih|makasih|thanks|sip|oke|ok)\b/.test(lower)) {
        reply = `Sama-sama, ${auth.user.name}! Kalau butuh bantuan cek stok, tambah barang, atau atur modal belanja lagi, tinggal bilang ya.`;
      } else if (wantPlan && createdAction) {
        const warnText = warnings.length > 0 ? `\n\nCatatan: ${warnings.join(" ")}` : "";
        reply = `Siap! Rencana belanja **${days} hari** sudah saya hitung dengan total estimasi **${formatRp(
          plan.totalSelected
        )}** untuk **${plan.selected.length} produk prioritas** (sisa budget **${formatRp(
          plan.leftoverBudget
        )}**). Usulannya sudah masuk ke **Surat Antrean** di sebelah kanan.${warnText}`;
      } else if (/(exp|kedaluwarsa|kadaluarsa|basi|promo)/.test(lower)) {
        reply =
          nearExpiryBatches.length > 0
            ? `Ada **${nearExpiryBatches.length} batch** yang perlu dipantau dalam 30 hari ke depan, paling dekat: ${nearExpiryBatches
                .slice(0, 3)
                .map((b) => `**${b.productName}** (${b.daysLeft} hari, ${b.qty} unit)`)
                .join(", ")}. Cek menu **Promo & Kedaluwarsa** untuk saran diskon AI.`
            : "Aman! Belum ada batch aktif yang mendekati kedaluwarsa dalam 30 hari ke depan.";
      } else if (/(laris|laku|top|terjual)/.test(lower)) {
        reply = `Barang paling laris 7 hari terakhir: ${topSelling
          .slice(0, 3)
          .map((p) => `**${p.name}** (${p.soldLast7d} ${p.unit})`)
          .join(", ")}.`;
      } else {
        reply = `Saat ini ${storeName} punya **${criticalItems.length} produk stok kritis** dan **${warningItems.length} produk waspada**. Batas Belanja Maksimal AI aktif di **${formatRp(
          maxPurchaseBudget
        )}**${
          hasCashData ? ` dengan saldo kas tercatat **${formatRp(cashBalance)}**` : ""
        }. Mau saya bukakan halaman, tambah barang, edit harga, atau susunkan rencana belanja?`;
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
