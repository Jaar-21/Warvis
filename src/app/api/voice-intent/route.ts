import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, ensureTables } from "@/db";
import { products } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { PROVINCE_MAPS, PROVINCE_NAMES } from "@/lib/provinces";

const reqSchema = z.object({
  transcript: z.string().trim().min(1).max(300),
  currentPath: z.string().trim().max(120).optional(),
});

export interface VoiceSettingsPatch {
  storeName?: string;
  ownerName?: string;
  province?: string;
  homeRegion?: string;
  minMarginPct?: number;
  maxPurchaseBudget?: number;
  emailAlertsEnabled?: boolean;
}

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
  return `Kamu adalah parser niat suara (Voice Intent) untuk aplikasi kasir & toko sembako WARVIS.
Ubah kalimat suara pengguna Bahasa Indonesia (santai/informal/typo speech-to-text) menjadi SATU JSON valid tanpa markdown/penjelasan.

Rute navigasi yang DIIZINKAN untuk pengguna ini:
${allowedRoutes.join(", ")}

Daftar provinsi valid (gunakan nama persis seperti ini untuk update_settings.province):
${PROVINCE_NAMES.join(", ")}

Daftar aksi yang tersedia:
1. scroll: {"action":"scroll","direction":"down"|"up"|"top"|"bottom","speech":"..."}
2. navigate: {"action":"navigate","href":"<salah satu rute diizinkan>","label":"...","speech":"Membuka ..."}
3. update_settings: {"action":"update_settings","settingsPatch":{"ownerName":"...","storeName":"...","province":"...","homeRegion":"...","minMarginPct":5,"maxPurchaseBudget":10000000,"emailAlertsEnabled":true},"speech":"Mengubah ..."}
4. update_product_price: {"action":"update_product_price","productQuery":"nama barang","sellPrice":20000,"speech":"Mengubah harga ..."}
5. kasir_add: {"action":"kasir_add","productQuery":"nama produk ringkas","qty":1,"paymentMethod":"tunai"|"qris"|"transfer"(opsional),"speech":"Menambahkan ..."}
6. kasir_remove: {"action":"kasir_remove","productQuery":"nama produk ringkas","qty":1,"speech":"Mengurangi ..."}
7. kasir_pay: {"action":"kasir_pay","paymentMethod":"tunai"|"qris"|"transfer","speech":"Mengubah pembayaran ke ..."}
8. kasir_paid: {"action":"kasir_paid","paidAmount":100000,"speech":"Uang diterima 100 ribu"}
9. kasir_clear: {"action":"kasir_clear","speech":"Keranjang dikosongkan"}
10. kasir_checkout: {"action":"kasir_checkout","speech":"Membuka konfirmasi bayar"}
11. approve_action: {"action":"approve_action","decision":"setujui"|"tolak","actionQuery":"kata kunci usulan (opsional)","speech":"Memproses persetujuan ..."}
12. promo_suggest: {"action":"promo_suggest","speech":"Membuka saran promo"}
13. search_product: {"action":"search_product","productQuery":"nama barang","speech":"Mencari ..."}
14. export_csv: {"action":"export_csv","reportTab":"masuk"|"keluar"|"transaksi"|"audit"(opsional),"speech":"Mengekspor laporan CSV"}
15. theme: {"action":"theme","theme":"dark"|"light","speech":"Mode ... aktif"}
16. back: {"action":"back","speech":"Kembali"}
17. reload: {"action":"reload","speech":"Memuat ulang"}
18. ask_assistant: {"action":"ask_assistant","speech":"Menanyakan ke Asisten Warvis"}

Catatan:
- "20 ribu" / "20rb" -> 20000, "10 juta" / "10jt" -> 10000000.
- Singkatan provinsi: "kaltim" -> "Kalimantan Timur", "kaltara" -> "Kalimantan Utara", "jogja" -> "DI Yogyakarta", "jabar" -> "Jawa Barat", "jatim" -> "Jawa Timur", "jateng" -> "Jawa Tengah", "jakarta" -> "DKI Jakarta".
- Hanya balas JSON murni.`;
}

async function callGeminiVoice(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPayload: string
) {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(6000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: userPayload }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      }),
    }
  );
  if (!res.ok) return null;
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;
  return JSON.parse(jsonMatch[0]) as VoiceIntentResult;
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

  return Object.keys(patch).length > 0 ? patch : null;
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

    const apiKey =
      process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({
        intent: {
          action: "ask_assistant",
          speech: isOwner ? "Menanyakan ke Asisten Warvis" : "Perintah belum dikenali",
        } satisfies VoiceIntentResult,
      });
    }

    const storeProducts = await db
      .select({ name: products.name })
      .from(products)
      .where(eq(products.storeId, auth.user.storeId));

    const systemPrompt = buildSystemPrompt(allowedRoutes);
    const userPayload = JSON.stringify({
      transcript: parsed.data.transcript,
      currentPath: parsed.data.currentPath || "/",
      availableProducts: storeProducts.map((p) => p.name).slice(0, 40),
    });

    const primaryModel = process.env.GEMINI_MODEL || "gemini-3.5-flash";
    const intent =
      (await callGeminiVoice(apiKey, primaryModel, systemPrompt, userPayload)) ||
      (primaryModel !== "gemini-3.5-flash-lite"
        ? await callGeminiVoice(apiKey, "gemini-3.5-flash-lite", systemPrompt, userPayload)
        : null);

    if (!intent?.action) {
      return NextResponse.json({
        intent: {
          action: "ask_assistant",
          speech: isOwner ? "Menanyakan ke Asisten Warvis" : "Perintah belum dikenali",
        } satisfies VoiceIntentResult,
      });
    }

    if (intent.action === "update_settings") {
      if (!isOwner) {
        return NextResponse.json({
          intent: {
            action: "ask_assistant",
            speech: "Mengubah pengaturan khusus pemilik toko",
          } satisfies VoiceIntentResult,
        });
      }
      const cleanPatch = sanitizeSettingsPatch(intent.settingsPatch);
      if (!cleanPatch) {
        return NextResponse.json({
          intent: {
            action: "ask_assistant",
            speech: "Pengaturan yang diminta belum dikenali",
          } satisfies VoiceIntentResult,
        });
      }
      return NextResponse.json({
        intent: {
          action: "update_settings",
          settingsPatch: cleanPatch,
          speech: intent.speech || "Pengaturan toko diperbarui",
        } satisfies VoiceIntentResult,
      });
    }

    if (intent.action === "update_product_price") {
      const price = Number(intent.sellPrice);
      if (!intent.productQuery || !Number.isFinite(price) || price < 100) {
        return NextResponse.json({
          intent: {
            action: "ask_assistant",
            speech: "Harga produk belum dikenali",
          } satisfies VoiceIntentResult,
        });
      }
      return NextResponse.json({
        intent: {
          action: "update_product_price",
          productQuery: intent.productQuery.trim(),
          sellPrice: Math.round(price),
          speech: intent.speech || `Mengubah harga ${intent.productQuery}`,
        } satisfies VoiceIntentResult,
      });
    }

    if (intent.action === "navigate" && (!intent.href || !allowedSet.has(intent.href))) {
      return NextResponse.json({
        intent: {
          action: "ask_assistant",
          speech: isOwner
            ? "Menanyakan ke Asisten Warvis"
            : "Halaman ini khusus pemilik toko",
        } satisfies VoiceIntentResult,
      });
    }

    if (intent.action === "export_csv" && !isOwner) {
      return NextResponse.json({
        intent: {
          action: "ask_assistant",
          speech: "Ekspor laporan khusus pemilik toko",
        } satisfies VoiceIntentResult,
      });
    }

    if (intent.action === "approve_action" && !isOwner) {
      return NextResponse.json({
        intent: {
          action: "ask_assistant",
          speech: "Persetujuan usulan khusus pemilik toko",
        } satisfies VoiceIntentResult,
      });
    }

    if (intent.action === "kasir_paid") {
      const amt = Number(intent.paidAmount);
      if (!Number.isFinite(amt) || amt <= 0) {
        return NextResponse.json({
          intent: {
            action: "ask_assistant",
            speech: "Nominal uang diterima belum dikenali",
          } satisfies VoiceIntentResult,
        });
      }
      intent.paidAmount = Math.round(amt);
    }

    return NextResponse.json({ intent });
  } catch (err) {
    console.error("POST /api/voice-intent error:", err);
    return NextResponse.json({
      intent: {
        action: "ask_assistant",
        speech: "Menanyakan ke Asisten Warvis",
      } satisfies VoiceIntentResult,
    });
  }
}
