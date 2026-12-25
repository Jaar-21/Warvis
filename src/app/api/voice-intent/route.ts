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

const SYSTEM_PROMPT = `Kamu adalah parser niat suara (Voice Intent) untuk aplikasi kasir & toko sembako WARVIS.
Ubah kalimat suara pengguna Bahasa Indonesia (santai/informal/typo speech-to-text) menjadi SATU JSON valid tanpa markdown/penjelasan.

Daftar aksi yang tersedia:
1. scroll: {"action":"scroll","direction":"down"|"up"|"top"|"bottom","speech":"..."}
2. navigate: {"action":"navigate","href":"/"|"/kasir"|"/barang-stok"|"/barang-masuk"|"/barang-keluar"|"/keuangan"|"/analisis-ai"|"/analisis-wilayah"|"/promo"|"/asisten"|"/laporan"|"/pengaturan"|"/kelola-karyawan","label":"...","speech":"Membuka ..."}
3. kasir_add: {"action":"kasir_add","productQuery":"nama produk ringkas","qty":1,"paymentMethod":"tunai"|"qris"|"transfer"(opsional),"speech":"Menambahkan ..."}
4. kasir_pay: {"action":"kasir_pay","paymentMethod":"tunai"|"qris"|"transfer","speech":"Mengubah pembayaran ke ..."}
5. kasir_clear: {"action":"kasir_clear","speech":"Keranjang dikosongkan"}
6. kasir_checkout: {"action":"kasir_checkout","speech":"Membuka konfirmasi bayar"}
7. export_csv: {"action":"export_csv","speech":"Mengekspor laporan CSV"}
8. theme: {"action":"theme","theme":"dark"|"light","speech":"Mode ... aktif"}
9. back: {"action":"back","speech":"Kembali"}
10. reload: {"action":"reload","speech":"Memuat ulang"}
11. ask_assistant: {"action":"ask_assistant","speech":"Menanyakan ke Asisten Warvis"}

Hanya balas JSON murni.`;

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

    const storeProducts = await db
      .select({ name: products.name })
      .from(products)
      .where(eq(products.storeId, auth.user.storeId));

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({
        intent: {
          action: "ask_assistant",
          speech: "Menanyakan ke Asisten Warvis",
        } satisfies VoiceIntentResult,
      });
    }

    const model = process.env.GEMINI_MODEL || "gemini-3.5-flash";
    const userPayload = JSON.stringify({
      transcript: parsed.data.transcript,
      currentPath: parsed.data.currentPath || "/",
      availableProducts: storeProducts.map((p) => p.name).slice(0, 40),
    });

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [{ role: "user", parts: [{ text: userPayload }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
        }),
      }
    );

    if (!res.ok) {
      return NextResponse.json({
        intent: {
          action: "ask_assistant",
          speech: "Menanyakan ke Asisten Warvis",
        } satisfies VoiceIntentResult,
      });
    }

    const data = await res.json();
    const text =
      data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return NextResponse.json({
        intent: {
          action: "ask_assistant",
          speech: "Menanyakan ke Asisten Warvis",
        } satisfies VoiceIntentResult,
      });
    }

    const intent = JSON.parse(jsonMatch[0]) as VoiceIntentResult;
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
