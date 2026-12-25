import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, ensureTables } from "@/db";
import { products } from "@/db/schema";
import { requireRole } from "@/lib/auth";

const reqSchema = z.object({
  transcript: z.string().trim().min(1).max(300),
  currentPath: z.string().trim().max(120).optional(),
});

export interface VoiceIntentResult {
  action:
    | "scroll"
    | "navigate"
    | "kasir_add"
    | "kasir_pay"
    | "kasir_clear"
    | "kasir_checkout"
    | "export_csv"
    | "theme"
    | "back"
    | "reload"
    | "ask_assistant";
  direction?: "up" | "down" | "top" | "bottom";
  href?: string;
  label?: string;
  productQuery?: string;
  qty?: number;
  paymentMethod?: "tunai" | "qris" | "transfer";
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

Daftar aksi yang tersedia:
1. scroll: {"action":"scroll","direction":"down"|"up"|"top"|"bottom","speech":"..."}
2. navigate: {"action":"navigate","href":"<salah satu rute diizinkan>","label":"...","speech":"Membuka ..."}
3. kasir_add: {"action":"kasir_add","productQuery":"nama produk ringkas","qty":1,"paymentMethod":"tunai"|"qris"|"transfer"(opsional),"speech":"Menambahkan ..."}
4. kasir_pay: {"action":"kasir_pay","paymentMethod":"tunai"|"qris"|"transfer","speech":"Mengubah pembayaran ke ..."}
5. kasir_clear: {"action":"kasir_clear","speech":"Keranjang dikosongkan"}
6. kasir_checkout: {"action":"kasir_checkout","speech":"Membuka konfirmasi bayar"}
7. export_csv: {"action":"export_csv","speech":"Mengekspor laporan CSV"}
8. theme: {"action":"theme","theme":"dark"|"light","speech":"Mode ... aktif"}
9. back: {"action":"back","speech":"Kembali"}
10. reload: {"action":"reload","speech":"Memuat ulang"}
11. ask_assistant: {"action":"ask_assistant","speech":"Menanyakan ke Asisten Warvis"}

Catatan penting:
- Jika user bertanya analisis, rekomendasi, saran belanja, budget, atau perubahan aturan AI, pilih "ask_assistant".
- Jangan mengarang rute di luar daftar yang diizinkan.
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

    // Validate route permissions server-side
    if (intent.action === "navigate") {
      if (!intent.href || !allowedSet.has(intent.href)) {
        return NextResponse.json({
          intent: {
            action: "ask_assistant",
            speech: isOwner
              ? "Menanyakan ke Asisten Warvis"
              : "Halaman ini khusus pemilik toko",
          } satisfies VoiceIntentResult,
        });
      }
    }

    if (intent.action === "export_csv" && !isOwner) {
      return NextResponse.json({
        intent: {
          action: "ask_assistant",
          speech: "Ekspor laporan khusus pemilik toko",
        } satisfies VoiceIntentResult,
      });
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
