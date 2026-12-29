import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, ensureTables } from "@/db";
import {
  pendingActions,
  productBatches,
  products,
  transactions,
} from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { PROVINCE_MAPS, PROVINCE_NAMES } from "@/lib/provinces";
import { daysUntil, formatRupiah } from "@/lib/utils";
import {
  normalizeSpokenEmail,
  normalizeVoiceTranscript,
} from "@/lib/voice-normalize";
import { getGeminiModelChain } from "@/lib/gemini";

const reqSchema = z.object({
  transcript: z.string().trim().min(1).max(300),
  currentPath: z.string().trim().max(120).optional(),
  recentCommands: z.array(z.string().max(160)).max(5).optional(),
  pendingTitles: z.array(z.string().max(160)).max(10).optional(),
  cartSummary: z.array(z.string().max(120)).max(15).optional(),
});

export interface VoiceSettingsPatch {
  storeName?: string;
  ownerName?: string;
  province?: string;
  homeRegion?: string;
  minMarginPct?: number;
  maxPurchaseBudget?: number;
  emailAlertsEnabled?: boolean;
  notificationEmail?: string;
}

export type VoiceEmailReportType = "test" | "alerts" | "daily_summary";
export type VoiceSummaryTopic =
  | "omzet"
  | "stok_kritis"
  | "fefo"
  | "persetujuan";

export interface VoiceIntentResult {
  action:
    | "scroll"
    | "navigate"
    | "update_settings"
    | "update_product_price"
    | "kasir_add"
    | "kasir_remove"
    | "kasir_pay"
    | "kasir_paid"
    | "kasir_clear"
    | "kasir_checkout"
    | "approve_action"
    | "promo_suggest"
    | "search_product"
    | "export_csv"
    | "send_email_report"
    | "read_summary"
    | "ask_clarify"
    | "theme"
    | "back"
    | "reload"
    | "ask_assistant";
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
  emailReportType?: VoiceEmailReportType;
  summaryTopic?: VoiceSummaryTopic;
  theme?: "dark" | "light";
  speech?: string;
}

const OWNER_ROUTES = new Set([
  "/",
  "/kasir",
  "/barang-stok",
  "/barang-masuk",
  "/barang-keluar",
  "/keuangan",
  "/kalender-belanja",
  "/analisis-ai",
  "/analisis-wilayah",
  "/promo",
  "/asisten",
  "/laporan",
  "/pengaturan",
]);

const EMPLOYEE_ROUTES = new Set([
  "/",
  "/kasir",
  "/barang-stok",
  "/barang-masuk",
  "/barang-keluar",
  "/promo",
]);

function buildSystemPrompt(allowedRoutes: string[]) {
  return `Kamu adalah parser niat suara (Voice Intent) cerdas untuk aplikasi kasir & toko sembako WARVIS.
Ubah kalimat suara pengguna Bahasa Indonesia (santai/informal/typo speech-to-text) menjadi SATU JSON valid dengan field "actions" (array berisi 1 sampai 5 aksi berurutan) tanpa markdown/penjelasan.

Jika pengguna mengucapkan beberapa perintah dalam satu kalimat, pecah menjadi beberapa item di dalam "actions" sesuai urutan.
Contoh multi-perintah:
- "tambah beras 2, telur 1, bayar pakai QRIS" ->
  {"actions":[{"action":"kasir_add","productQuery":"Beras Pandan Wangi","qty":2,"speech":"Tambah 2 beras"},{"action":"kasir_add","productQuery":"Telur Ayam Ras","qty":1,"speech":"Tambah 1 telur"},{"action":"kasir_pay","paymentMethod":"qris","speech":"Pembayaran QRIS"}]}
- "ganti mode gelap lalu buka kasir" ->
  {"actions":[{"action":"theme","theme":"dark","speech":"Mode gelap aktif"},{"action":"navigate","href":"/kasir","label":"Kasir","speech":"Membuka Kasir"}]}

Gunakan konteks yang diberikan (availableProducts, pendingTitles, cartSummary, recentCommands) untuk mencocokkan nama produk yang typo, merujuk kata ganti ("itu", "tadi", "yang pertama"), atau memahami lanjutan perintah sebelumnya.

Rute navigasi yang DIIZINKAN untuk pengguna ini:
${allowedRoutes.join(", ")}

Daftar provinsi valid (gunakan nama persis seperti ini untuk update_settings.province):
${PROVINCE_NAMES.join(", ")}

Daftar aksi yang tersedia (setiap elemen array "actions"):
1. scroll: {"action":"scroll","direction":"down"|"up"|"top"|"bottom","speech":"..."}
2. navigate: {"action":"navigate","href":"<salah satu rute diizinkan>","label":"...","speech":"Membuka ..."}
3. update_settings: {"action":"update_settings","settingsPatch":{"ownerName":"...","storeName":"...","province":"...","homeRegion":"...","minMarginPct":5,"maxPurchaseBudget":10000000,"emailAlertsEnabled":true,"notificationEmail":"..."},"speech":"Mengubah ..."}
4. update_product_price: {"action":"update_product_price","productQuery":"nama produk persis dari availableProducts","sellPrice":20000,"speech":"Mengubah harga ..."}
5. kasir_add: {"action":"kasir_add","productQuery":"nama produk","qty":1,"paymentMethod":"tunai"|"qris"|"transfer"(opsional),"speech":"Menambahkan ..."}
6. kasir_remove: {"action":"kasir_remove","productQuery":"nama produk","qty":1,"speech":"Mengurangi ..."}
7. kasir_pay: {"action":"kasir_pay","paymentMethod":"tunai"|"qris"|"transfer","speech":"Mengubah pembayaran ke ..."}
8. kasir_paid: {"action":"kasir_paid","paidAmount":100000,"speech":"Uang diterima 100 ribu"}
9. kasir_clear: {"action":"kasir_clear","speech":"Keranjang dikosongkan"}
10. kasir_checkout: {"action":"kasir_checkout","speech":"Membuka konfirmasi bayar"}
11. approve_action: {"action":"approve_action","decision":"setujui"|"tolak","actionQuery":"kata kunci usulan (cocokkan dengan pendingTitles bila ada)","speech":"Memproses persetujuan ..."}
12. promo_suggest: {"action":"promo_suggest","speech":"Membuka saran promo"}
13. search_product: {"action":"search_product","productQuery":"nama barang","speech":"Mencari ..."}
14. export_csv: {"action":"export_csv","reportTab":"masuk"|"keluar"|"transaksi"|"audit"(opsional),"speech":"Mengekspor laporan CSV"}
15. send_email_report: {"action":"send_email_report","emailReportType":"test"|"alerts"|"daily_summary","speech":"Mengirim ... ke email"}
    - Gunakan "test" untuk tes email.
    - Gunakan "alerts" untuk laporan stok kritis, FEFO, atau usulan persetujuan.
    - Gunakan "daily_summary" untuk ringkasan kas harian / omzet hari ini.
16. read_summary: {"action":"read_summary","summaryTopic":"omzet"|"stok_kritis"|"fefo"|"persetujuan","speech":"Mengecek data toko"}
    - Gunakan saat user bertanya langsung (mis. "omzet hari ini berapa?", "stok apa yang mau habis?", "barang apa hampir expired?", "ada usulan persetujuan berapa?").
17. ask_clarify: {"action":"ask_clarify","speech":"Pertanyaan singkat dan ramah untuk meminta detail yang kurang"}
    - Gunakan saat perintah terlalu ambigu atau kurang info penting (mis. "hapus barang" tanpa nama barang, "ubah harga" tanpa nama/nominal, "tambah ke kasir" tanpa nama barang).
18. theme: {"action":"theme","theme":"dark"|"light","speech":"Mode ... aktif"}
19. back: {"action":"back","speech":"Kembali"}
20. reload: {"action":"reload","speech":"Memuat ulang"}
21. ask_assistant: {"action":"ask_assistant","speech":"Menanyakan ke Asisten Warvis"}

Catatan penting:
- "20 ribu" / "20rb" -> 20000, "10 juta" / "10jt" -> 10000000.
- Singkatan provinsi: "kaltim" -> "Kalimantan Timur", "kaltara" -> "Kalimantan Utara", "jogja" -> "DI Yogyakarta", "jabar" -> "Jawa Barat", "jatim" -> "Jawa Timur", "jateng" -> "Jawa Tengah", "jakarta" -> "DKI Jakarta".
- Jika user meminta ubah/isi email notifikasi, rapikan spasi dan gunakan format email valid.
- Hanya balas JSON murni dengan root key "actions".`;
}

const VOICE_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    actions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          action: {
            type: "STRING",
            enum: [
              "scroll",
              "navigate",
              "update_settings",
              "update_product_price",
              "kasir_add",
              "kasir_remove",
              "kasir_pay",
              "kasir_paid",
              "kasir_clear",
              "kasir_checkout",
              "approve_action",
              "promo_suggest",
              "search_product",
              "export_csv",
              "send_email_report",
              "read_summary",
              "ask_clarify",
              "theme",
              "back",
              "reload",
              "ask_assistant",
            ],
          },
          direction: { type: "STRING", enum: ["up", "down", "top", "bottom"] },
          href: { type: "STRING" },
          label: { type: "STRING" },
          settingsPatch: {
            type: "OBJECT",
            properties: {
              storeName: { type: "STRING" },
              ownerName: { type: "STRING" },
              province: { type: "STRING" },
              homeRegion: { type: "STRING" },
              minMarginPct: { type: "NUMBER" },
              maxPurchaseBudget: { type: "NUMBER" },
              emailAlertsEnabled: { type: "BOOLEAN" },
              notificationEmail: { type: "STRING" },
            },
          },
          productQuery: { type: "STRING" },
          sellPrice: { type: "NUMBER" },
          qty: { type: "NUMBER" },
          paidAmount: { type: "NUMBER" },
          paymentMethod: { type: "STRING", enum: ["tunai", "qris", "transfer"] },
          decision: { type: "STRING", enum: ["setujui", "tolak"] },
          actionQuery: { type: "STRING" },
          reportTab: {
            type: "STRING",
            enum: ["masuk", "keluar", "transaksi", "audit"],
          },
          emailReportType: {
            type: "STRING",
            enum: ["test", "alerts", "daily_summary"],
          },
          summaryTopic: {
            type: "STRING",
            enum: ["omzet", "stok_kritis", "fefo", "persetujuan"],
          },
          theme: { type: "STRING", enum: ["dark", "light"] },
          speech: { type: "STRING" },
        },
        required: ["action"],
      },
    },
  },
  required: ["actions"],
};

async function callGeminiVoice(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPayload: string
): Promise<VoiceIntentResult[] | null> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPayload }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
            responseSchema: VOICE_RESPONSE_SCHEMA,
          },
        }),
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;
    const parsed = JSON.parse(jsonMatch[0]) as {
      actions?: VoiceIntentResult[];
      action?: VoiceIntentResult["action"];
    };
    if (Array.isArray(parsed.actions) && parsed.actions.length > 0) {
      return parsed.actions.slice(0, 5);
    }
    if (parsed.action) {
      return [parsed as VoiceIntentResult];
    }
    return null;
  } catch {
    return null;
  }
}

function sanitizeSettingsPatch(raw?: VoiceSettingsPatch): VoiceSettingsPatch | null {
  if (!raw || typeof raw !== "object") return null;
  const patch: VoiceSettingsPatch = {};

  if (typeof raw.ownerName === "string" && raw.ownerName.trim().length >= 2) {
    patch.ownerName = raw.ownerName.trim().slice(0, 100);
  }
  if (typeof raw.storeName === "string" && raw.storeName.trim().length >= 2) {
    patch.storeName = raw.storeName.trim().slice(0, 100);
  }
  if (typeof raw.province === "string") {
    const target = raw.province.trim().toLowerCase();
    const matchedProv = PROVINCE_NAMES.find((p) => p.toLowerCase() === target);
    if (matchedProv) patch.province = matchedProv;
  }
  if (typeof raw.homeRegion === "string" && raw.homeRegion.trim().length >= 2) {
    patch.homeRegion = raw.homeRegion.trim().slice(0, 100);
  }
  if (patch.province && !patch.homeRegion && PROVINCE_MAPS[patch.province]) {
    patch.homeRegion = PROVINCE_MAPS[patch.province].counties[0]?.name;
  }
  if (typeof raw.minMarginPct === "number" && Number.isFinite(raw.minMarginPct)) {
    patch.minMarginPct = Math.min(50, Math.max(0, Math.round(raw.minMarginPct)));
  }
  if (
    typeof raw.maxPurchaseBudget === "number" &&
    Number.isFinite(raw.maxPurchaseBudget)
  ) {
    patch.maxPurchaseBudget = Math.min(
      2_000_000_000,
      Math.max(100_000, Math.round(raw.maxPurchaseBudget))
    );
  }
  if (typeof raw.emailAlertsEnabled === "boolean") {
    patch.emailAlertsEnabled = raw.emailAlertsEnabled;
  }
  if (typeof raw.notificationEmail === "string") {
    const cleaned = normalizeSpokenEmail(raw.notificationEmail);
    if (cleaned) patch.notificationEmail = cleaned;
  }

  return Object.keys(patch).length > 0 ? patch : null;
}

async function buildLiveSummarySpeech(
  storeId: string,
  topic: VoiceSummaryTopic
): Promise<string> {
  if (topic === "omzet") {
    const now = new Date();
    const todayLocal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
      2,
      "0"
    )}-${String(now.getDate()).padStart(2, "0")}`;
    const todayUtc = now.toISOString().slice(0, 10);

    const rows = await db
      .select({ total: transactions.total, createdAt: transactions.createdAt })
      .from(transactions)
      .where(
        and(eq(transactions.storeId, storeId), eq(transactions.status, "selesai"))
      );
    const todayRows = rows.filter(
      (r) =>
        r.createdAt.startsWith(todayLocal) || r.createdAt.startsWith(todayUtc)
    );
    const total = todayRows.reduce((sum, r) => sum + r.total, 0);
    if (todayRows.length === 0) {
      return "Belum ada transaksi selesai hari ini.";
    }
    return `Omzet hari ini ${formatRupiah(total)} dari ${todayRows.length} transaksi.`;
  }

  if (topic === "stok_kritis") {
    const storeProducts = await db
      .select({
        name: products.name,
        totalStock: products.totalStock,
        minStock: products.minStock,
        soldLast7d: products.soldLast7d,
        active: products.active,
      })
      .from(products)
      .where(eq(products.storeId, storeId));

    const low = storeProducts.filter((p) => {
      if (!p.active) return false;
      const daily = p.soldLast7d > 0 ? p.soldLast7d / 7 : 0;
      const daysCover = daily > 0 ? p.totalStock / daily : null;
      return p.totalStock <= p.minStock || (daysCover !== null && daysCover < 3);
    });
    if (low.length === 0) {
      return "Semua stok barang dalam kondisi aman.";
    }
    const topNames = low
      .slice(0, 3)
      .map((p) => p.name)
      .join(", ");
    return `Ada ${low.length} barang stok kritis, termasuk ${topNames}.`;
  }

  if (topic === "fefo") {
    const storeProducts = await db
      .select({ id: products.id, name: products.name })
      .from(products)
      .where(eq(products.storeId, storeId));
    const nameMap = new Map(storeProducts.map((p) => [p.id, p.name]));

    const storeBatches = await db
      .select({
        productId: productBatches.productId,
        batchCode: productBatches.batchCode,
        qty: productBatches.qty,
        expiryDate: productBatches.expiryDate,
        status: productBatches.status,
      })
      .from(productBatches)
      .where(eq(productBatches.storeId, storeId));

    const near = storeBatches
      .filter((b) => b.qty > 0 && b.expiryDate && b.status !== "habis")
      .map((b) => ({
        name: nameMap.get(b.productId) || b.batchCode,
        daysLeft: daysUntil(b.expiryDate) ?? 999,
      }))
      .filter((b) => b.daysLeft <= 14)
      .sort((a, b) => a.daysLeft - b.daysLeft);

    if (near.length === 0) {
      return "Tidak ada batch yang mendekati kedaluwarsa.";
    }
    const top = near[0];
    return `Ada ${near.length} batch mendekati kedaluwarsa. Paling dekat ${top.name}, ${
      top.daysLeft <= 0 ? "sudah lewat tanggal expired" : `sisa ${top.daysLeft} hari`
    }.`;
  }

  // persetujuan
  const waiting = await db
    .select({ title: pendingActions.title })
    .from(pendingActions)
    .where(
      and(
        eq(pendingActions.storeId, storeId),
        eq(pendingActions.status, "menunggu")
      )
    );
  if (waiting.length === 0) {
    return "Tidak ada usulan yang menunggu persetujuan.";
  }
  return `Ada ${waiting.length} usulan menunggu persetujuan. Yang pertama: ${waiting[0].title}.`;
}

async function validateSingleIntent(
  intent: VoiceIntentResult,
  opts: { isOwner: boolean; allowedSet: Set<string>; storeId: string }
): Promise<VoiceIntentResult> {
  const { isOwner, allowedSet, storeId } = opts;

  if (intent.action === "update_settings") {
    if (!isOwner) {
      return {
        action: "ask_assistant",
        speech: "Mengubah pengaturan khusus pemilik toko",
      };
    }
    const cleanPatch = sanitizeSettingsPatch(intent.settingsPatch);
    if (!cleanPatch) {
      return {
        action: "ask_assistant",
        speech: "Pengaturan yang diminta belum dikenali",
      };
    }
    return {
      action: "update_settings",
      settingsPatch: cleanPatch,
      speech: intent.speech || "Pengaturan toko diperbarui",
    };
  }

  if (intent.action === "update_product_price") {
    const price = Number(intent.sellPrice);
    if (!intent.productQuery || !Number.isFinite(price) || price < 100) {
      return {
        action: "ask_assistant",
        speech: "Harga produk belum dikenali",
      };
    }
    return {
      action: "update_product_price",
      productQuery: intent.productQuery.trim(),
      sellPrice: Math.round(price),
      speech: intent.speech || `Mengubah harga ${intent.productQuery}`,
    };
  }

  if (intent.action === "send_email_report") {
    if (!isOwner) {
      return {
        action: "ask_assistant",
        speech: "Pengiriman laporan email khusus pemilik toko",
      };
    }
    const reportType: VoiceEmailReportType =
      intent.emailReportType === "alerts" ||
      intent.emailReportType === "daily_summary"
        ? intent.emailReportType
        : "test";
    return {
      action: "send_email_report",
      emailReportType: reportType,
      speech:
        intent.speech ||
        (reportType === "daily_summary"
          ? "Mengirim ringkasan kas hari ini ke email"
          : reportType === "alerts"
          ? "Mengirim laporan stok kritis dan FEFO ke email"
          : "Mengirim tes email"),
    };
  }

  if (intent.action === "read_summary") {
    const topic: VoiceSummaryTopic =
      intent.summaryTopic === "stok_kritis" ||
      intent.summaryTopic === "fefo" ||
      intent.summaryTopic === "persetujuan"
        ? intent.summaryTopic
        : "omzet";
    const summarySpeech = await buildLiveSummarySpeech(storeId, topic);
    return {
      action: "read_summary",
      summaryTopic: topic,
      speech: summarySpeech,
    };
  }

  if (intent.action === "ask_clarify") {
    return {
      action: "ask_clarify",
      speech:
        intent.speech?.trim() ||
        "Maaf, bisa diperjelas lagi perintahnya?",
    };
  }

  if (intent.action === "navigate" && (!intent.href || !allowedSet.has(intent.href))) {
    return {
      action: "ask_assistant",
      speech: isOwner
        ? "Menanyakan ke Asisten Warvis"
        : "Halaman ini khusus pemilik toko",
    };
  }

  if (intent.action === "export_csv" && !isOwner) {
    return {
      action: "ask_assistant",
      speech: "Ekspor laporan khusus pemilik toko",
    };
  }

  if (intent.action === "approve_action" && !isOwner) {
    return {
      action: "ask_assistant",
      speech: "Persetujuan usulan khusus pemilik toko",
    };
  }

  if (intent.action === "kasir_paid") {
    const amt = Number(intent.paidAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      return {
        action: "ask_assistant",
        speech: "Nominal uang diterima belum dikenali",
      };
    }
    return { ...intent, paidAmount: Math.round(amt) };
  }

  return intent;
}

export async function POST(req: Request) {
  try {
    await ensureTables();
    const auth = await requireRole(["owner", "employee"]);
    if (!auth.ok) return auth.response;

    const raw = await req.json();
    const parsed = reqSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: "Transkrip tidak valid." }, { status: 400 });
    }

    const isOwner = auth.user.role === "owner";
    const allowedSet = isOwner ? OWNER_ROUTES : EMPLOYEE_ROUTES;
    const allowedRoutes = Array.from(allowedSet);
    const normalizedTranscript = normalizeVoiceTranscript(parsed.data.transcript);

    const apiKey =
      process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      const fallback: VoiceIntentResult = {
        action: "ask_assistant",
        speech: isOwner ? "Menanyakan ke Asisten Warvis" : "Perintah belum dikenali",
      };
      return NextResponse.json({ intent: fallback, actions: [fallback] });
    }

    const storeProducts = await db
      .select({ name: products.name })
      .from(products)
      .where(eq(products.storeId, auth.user.storeId));

    const systemPrompt = buildSystemPrompt(allowedRoutes);
    const userPayload = JSON.stringify({
      transcript: normalizedTranscript,
      rawTranscript: parsed.data.transcript,
      currentPath: parsed.data.currentPath || "/",
      availableProducts: storeProducts.map((p) => p.name).slice(0, 40),
      pendingTitles: (parsed.data.pendingTitles || []).slice(0, 8),
      cartSummary: (parsed.data.cartSummary || []).slice(0, 10),
      recentCommands: (parsed.data.recentCommands || []).slice(-3),
    });

    let rawActions: VoiceIntentResult[] | null = null;
    for (const model of getGeminiModelChain()) {
      const result = await callGeminiVoice(apiKey, model, systemPrompt, userPayload);
      if (result && result.length > 0) {
        rawActions = result;
        break;
      }
    }

    if (!rawActions || rawActions.length === 0 || !rawActions[0]?.action) {
      const fallback: VoiceIntentResult = {
        action: "ask_assistant",
        speech: isOwner ? "Menanyakan ke Asisten Warvis" : "Perintah belum dikenali",
      };
      return NextResponse.json({ intent: fallback, actions: [fallback] });
    }

    const validatedActions: VoiceIntentResult[] = [];
    for (const item of rawActions) {
      if (!item?.action) continue;
      const clean = await validateSingleIntent(item, {
        isOwner,
        allowedSet,
        storeId: auth.user.storeId,
      });
      validatedActions.push(clean);
    }

    if (validatedActions.length === 0) {
      const fallback: VoiceIntentResult = {
        action: "ask_assistant",
        speech: isOwner ? "Menanyakan ke Asisten Warvis" : "Perintah belum dikenali",
      };
      return NextResponse.json({ intent: fallback, actions: [fallback] });
    }

    return NextResponse.json({
      intent: validatedActions[0],
      actions: validatedActions,
    });
  } catch (err) {
    console.error("POST /api/voice-intent error:", err);
    const fallback: VoiceIntentResult = {
      action: "ask_assistant",
      speech: "Menanyakan ke Asisten Warvis",
    };
    return NextResponse.json({ intent: fallback, actions: [fallback] });
  }
}
