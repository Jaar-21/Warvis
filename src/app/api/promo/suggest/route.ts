import { NextResponse } from "next/server";
import { db, ensureTables } from "@/db";
import { productBatches, products } from "@/db/schema";
import { daysUntil, formatRupiah } from "@/lib/utils";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { getGeminiModelChain } from "@/lib/gemini";

const requestSchema = z.object({
  minMarginPct: z.number().min(0).max(50).optional(),
});

const aiSuggestionItemSchema = z.object({
  batchId: z.string(),
  strategy: z.enum(["tahan_harga", "diskon", "bundling", "tarik_rak"]),
  discountPct: z.number().min(0).max(70),
  reason: z.string().min(1),
  cashierTip: z.string().optional(),
  bundleSuggestion: z.string().optional(),
});

const aiResponseSchema = z.object({
  headline: z.string().min(1),
  summary: z.string().min(1),
  items: z.array(aiSuggestionItemSchema),
});

export interface PromoSuggestion {
  batchId: string;
  batchCode: string;
  productId: string;
  productName: string;
  strategy: "tahan_harga" | "diskon" | "bundling" | "tarik_rak";
  discountPct: number;
  promoPrice: number;
  floorPrice: number;
  marginGuarded: boolean;
  daysLeft: number;
  dailySalesRate: number;
  daysToSellOut: number | null;
  estQtyAtRisk: number;
  potentialLoss: number;
  hasNewerBatch: boolean;
  reason: string;
  cashierTip: string;
  bundleSuggestion?: string;
}

type BatchInput = {
  batchId: string;
  batchCode: string;
  productId: string;
  productName: string;
  unit: string;
  qty: number;
  sellPrice: number;
  hpp: number;
  soldLast7d: number;
  daysLeft: number;
  dailySalesRate: number;
  daysToSellOut: number | null;
  estQtyAtRisk: number;
  potentialLoss: number;
  floorPrice: number;
  maxSafeDiscountPct: number;
  hasNewerBatch: boolean;
};

function buildFallbackItem(input: BatchInput, minMarginPct: number): PromoSuggestion {
  let strategy: PromoSuggestion["strategy"] = "diskon";
  let rawPct = 10;
  let reason = "";
  let cashierTip = "";
  let bundleSuggestion: string | undefined;

  const isVeryClose = input.daysLeft <= 3;
  const sellingFast = input.daysToSellOut !== null && input.daysToSellOut <= input.daysLeft;

  if (isVeryClose && input.estQtyAtRisk >= input.qty * 0.5) {
    strategy = "tarik_rak";
    rawPct = 0;
    reason = `Waktunya tinggal ${input.daysLeft} hari dan masih sisa ${input.qty} ${input.unit}. Lebih aman ditarik dulu dari rak biar kualitas toko tetap terjaga.`;
    cashierTip = `Cek ulang kondisi fisik batch ${input.batchCode} sebelum diputuskan retur atau alokasi lain.`;
  } else if (sellingFast && input.daysLeft > 7) {
    strategy = "tahan_harga";
    rawPct = 0;
    reason = `Penjualannya lagi kencang (${input.dailySalesRate}/hari). Kemungkinan besar habis dalam ${input.daysToSellOut} hari, jadi belum perlu potong harga.`;
    cashierTip = input.hasNewerBatch
      ? `Dahulukan keluar batch ${input.batchCode} ini dulu sebelum membuka stok yang lebih baru.`
      : `Tetap jual normal, tapi pajang batch ${input.batchCode} di bagian paling depan rak.`;
  } else if (input.maxSafeDiscountPct < 8 && input.estQtyAtRisk > 0) {
    strategy = "bundling";
    rawPct = Math.max(0, input.maxSafeDiscountPct);
    bundleSuggestion = "Paketkan dengan barang yang sering dicari pembeli";
    reason = `Margin produknya agak tipis untuk diskon besar. Lebih pas dibuat paket hemat biar ${input.qty} ${input.unit} ini tetap kebawa pembeli.`;
    cashierTip = `Tawarkan sekalian bareng belanjaan harian pembeli supaya cepat habis tanpa rugi.`;
  } else {
    if (input.daysLeft <= 7) rawPct = 30;
    else if (input.daysLeft <= 14) rawPct = 20;
    else rawPct = 10;

    const clamped = Math.min(rawPct, Math.max(0, input.maxSafeDiscountPct));
    const marginGuarded = clamped < rawPct;
    const estPromoPrice = Math.round(
      Math.max(input.sellPrice * (1 - rawPct / 100), input.floorPrice)
    );

    if (marginGuarded) {
      reason = `Sisa ${input.daysLeft} hari (${input.qty} ${input.unit}). Diskonnya kutahan di ${formatRupiah(estPromoPrice)} supaya nggak mepet modal dan untung ${minMarginPct}% tetap aman.`;
    } else if (input.daysLeft <= 7) {
      reason = `Tinggal ${input.daysLeft} hari lagi dan perputaran agak pelan (${input.dailySalesRate}/hari). Potongan ${rawPct}% pas biar cepat habis sebelum basi.`;
    } else {
      reason = `Masih ada ${input.daysLeft} hari untuk ${input.qty} ${input.unit}. Diskon ringan ${rawPct}% bisa bantu lebih cepat dilirik pembeli.`;
    }

    cashierTip = input.hasNewerBatch
      ? `Kalau ada pembeli ambil stok yang lebih baru, tawarkan batch ini ya—lebih hemat!`
      : `Bisa dikasih tanda kuning di rak biar pembeli tahu lagi ada potongan harga.`;
  }

  const rawPrice = input.sellPrice * (1 - rawPct / 100);
  const marginGuarded = strategy === "diskon" && rawPrice < input.floorPrice;
  const promoPrice =
    strategy === "tahan_harga" || strategy === "tarik_rak"
      ? input.sellPrice
      : Math.round(Math.max(rawPrice, input.floorPrice));

  const actualPct =
    strategy === "tahan_harga" || strategy === "tarik_rak"
      ? 0
      : input.sellPrice > 0
      ? Math.max(0, Math.round(((input.sellPrice - promoPrice) / input.sellPrice) * 100))
      : 0;

  if (strategy === "diskon" && marginGuarded) {
    reason = `Sisa ${input.daysLeft} hari (${input.qty} ${input.unit}). Diskonnya kutahan di -${actualPct}% (${formatRupiah(promoPrice)}) supaya nggak mepet modal dan untung ${minMarginPct}% tetap aman.`;
  }

  return {
    batchId: input.batchId,
    batchCode: input.batchCode,
    productId: input.productId,
    productName: input.productName,
    strategy,
    discountPct: actualPct,
    promoPrice,
    floorPrice: input.floorPrice,
    marginGuarded,
    daysLeft: input.daysLeft,
    dailySalesRate: input.dailySalesRate,
    daysToSellOut: input.daysToSellOut,
    estQtyAtRisk: input.estQtyAtRisk,
    potentialLoss: input.potentialLoss,
    hasNewerBatch: input.hasNewerBatch,
    reason,
    cashierTip,
    bundleSuggestion,
  };
}

export async function POST(req: Request) {
  try {
    const auth = await requireRole(["owner"]);
    if (!auth.ok) return auth.response;
    await ensureTables();

    const body = await req.json().catch(() => ({}));
    const parsedBody = requestSchema.safeParse(body);
    const minMarginPct = parsedBody.success ? (parsedBody.data.minMarginPct ?? 5) : 5;

    // Sequential queries avoid postgres-js pipelining hangs on Supabase Transaction Pooler (port 6543).
    const allBatches = await db
      .select()
      .from(productBatches)
      .where(eq(productBatches.storeId, auth.user.storeId));
    const allProducts = await db
      .select()
      .from(products)
      .where(and(eq(products.storeId, auth.user.storeId), eq(products.active, true)));

    const productMap = new Map(allProducts.filter((p) => p.active !== false).map((p) => [p.id, p]));

    // Track longest expiry per product so we know if a newer batch exists
    const maxDaysByProduct = new Map<string, number>();
    for (const b of allBatches) {
      if (b.qty <= 0 || b.status === "diabaikan") continue;
      const left = daysUntil(b.expiryDate);
      if (left === null || left <= 0) continue;
      const prev = maxDaysByProduct.get(b.productId) ?? 0;
      if (left > prev) maxDaysByProduct.set(b.productId, left);
    }

    const inputs: BatchInput[] = [];
    for (const b of allBatches) {
      if (b.qty <= 0 || b.status === "diabaikan") continue;
      const prod = productMap.get(b.productId);
      const left = daysUntil(b.expiryDate);
      if (!prod || left === null || left <= 0 || left > 30) continue;

      const dailySalesRate = Number((prod.soldLast7d / 7).toFixed(2));
      const daysToSellOut = dailySalesRate > 0 ? Math.ceil(b.qty / dailySalesRate) : null;
      const estSoldBeforeExp = Math.floor(dailySalesRate * left);
      const estQtyAtRisk = Math.max(0, b.qty - estSoldBeforeExp);
      const potentialLoss = estQtyAtRisk * prod.hpp;
      const floorPrice = Math.round(prod.hpp * (1 + minMarginPct / 100));
      const maxSafeDiscountPct =
        prod.sellPrice > 0
          ? Math.max(0, Math.floor(((prod.sellPrice - floorPrice) / prod.sellPrice) * 100))
          : 0;
      const maxDays = maxDaysByProduct.get(b.productId) ?? left;
      const hasNewerBatch = maxDays > left + 1;

      inputs.push({
        batchId: b.id,
        batchCode: b.batchCode,
        productId: prod.id,
        productName: prod.name,
        unit: prod.unit,
        qty: b.qty,
        sellPrice: prod.sellPrice,
        hpp: prod.hpp,
        soldLast7d: prod.soldLast7d,
        daysLeft: left,
        dailySalesRate,
        daysToSellOut,
        estQtyAtRisk,
        potentialLoss,
        floorPrice,
        maxSafeDiscountPct,
        hasNewerBatch,
      });
    }

    inputs.sort((a, b) => a.daysLeft - b.daysLeft);

    if (inputs.length === 0) {
      return NextResponse.json({
        usedAi: false,
        headline: "Semua stok aman, belum ada yang perlu didiskon",
        summary: "Tidak ada batch yang akan kedaluwarsa dalam 30 hari ke depan.",
        suggestions: [],
      });
    }

    const fallbackSuggestions = inputs.map((item) => buildFallbackItem(item, minMarginPct));
    const urgent = fallbackSuggestions[0];
    const fallbackHeadline = `${urgent.productName} perlu didulukan, tinggal ${urgent.daysLeft} hari lagi`;
    const fallbackSummary = `Ada ${inputs.length} batch yang perlu perhatian. Saran di bawah dihitung dari sisa hari, kecepatan laku 7 hari terakhir, dan batas untung aman ${minMarginPct}%.`;

    const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;

    if (!apiKey) {
      return NextResponse.json({
        usedAi: false,
        headline: fallbackHeadline,
        summary: fallbackSummary,
        suggestions: fallbackSuggestions,
      });
    }

    const prompt = `Kamu adalah asisten toko kelontong/warung di Indonesia yang ramah, santai, dan ngerti bisnis.
Bantu pemilik toko menentukan strategi promo **PER BATCH** (bukan per produk!) berdasarkan data stok nyata berikut.

Aturan gaya bahasa (PENTING):
- Pakai bahasa Indonesia yang hangat, akrab, dan singkat—seperti teman jaga toko yang ngasih saran praktis.
- JANGAN kaku atau pakai kata teknis/robotik seperti "Laju jual lambat", "Berdasarkan parameter", "Margin tetap aman di atas batas toko" secara berulang-ulang.
- Buat setiap alasan (reason) unik sesuai angka batch tersebut.
- Untuk "cashierTip", tulis 1 kalimat pendek yang bisa diucapkan/dipakai kasir kalau ada pembeli malah mengambil stok yang lebih baru (FEFO nudge).
- Pilih strategi:
  - "tahan_harga": kalau penjualan cepat (daysToSellOut <= daysLeft) dan waktu masih cukup.
  - "diskon": kalau butuh dorongan supaya habis tepat waktu.
  - "bundling": kalau margin tipis (maxSafeDiscountPct < 8) atau cocok dipaketkan dengan barang harian.
  - "tarik_rak": kalau tinggal <= 3 hari dan berisiko besar nggak terjual/berisiko kualitas.
- Angka discountPct harus masuk akal (0 untuk tahan_harga atau tarik_rak; jangan melebihi maxSafeDiscountPct jika memungkinkan).

Batas untung minimum toko: ${minMarginPct}%.
Data batch yang perlu dianalisis:
${JSON.stringify(inputs, null, 2)}

Balas HANYA dalam format JSON valid dengan struktur persis:
{
  "headline": "1 kalimat pendek ramah untuk bagian atas halaman",
  "summary": "1-2 kalimat santai menjelaskan prioritas hari ini",
  "items": [
    {
      "batchId": "string",
      "strategy": "tahan_harga" | "diskon" | "bundling" | "tarik_rak",
      "discountPct": 0,
      "reason": "1-2 kalimat natural unik untuk batch ini",
      "cashierTip": "1 kalimat pendek saran ke pembeli/kasir",
      "bundleSuggestion": "opsional jika bundling"
    }
  ]
}`;

    let parsedAiData: z.infer<typeof aiResponseSchema> | null = null;
    for (const model of getGeminiModelChain()) {
      try {
        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            model
          )}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: AbortSignal.timeout(10_000),
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: prompt }] }],
              generationConfig: {
                temperature: 0.5,
                responseMimeType: "application/json",
              },
            }),
          }
        );
        if (!geminiRes.ok) continue;

        const geminiJson = await geminiRes.json();
        const rawText = geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawText) continue;

        const cleanedText = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
        const parsedAi = aiResponseSchema.safeParse(JSON.parse(cleanedText));
        if (parsedAi.success) {
          parsedAiData = parsedAi.data;
          break;
        }
      } catch {
        // try next model in fallback chain
      }
    }

    if (!parsedAiData) {
      return NextResponse.json({
        usedAi: false,
        headline: fallbackHeadline,
        summary: fallbackSummary,
        suggestions: fallbackSuggestions,
      });
    }

    const aiMap = new Map(parsedAiData.items.map((it) => [it.batchId, it]));
    const merged: PromoSuggestion[] = inputs.map((input, idx) => {
      const aiItem = aiMap.get(input.batchId);
      if (!aiItem) return fallbackSuggestions[idx];

      let discountPct = Math.round(aiItem.discountPct);
      if (aiItem.strategy === "tahan_harga" || aiItem.strategy === "tarik_rak") {
        discountPct = 0;
      }

      // Guardrail margin deterministik di backend (never trust LLM math blindly)
      const rawPrice = input.sellPrice * (1 - discountPct / 100);
      const marginGuarded =
        aiItem.strategy === "diskon" && discountPct > 0 && rawPrice < input.floorPrice;
      const promoPrice =
        aiItem.strategy === "tahan_harga" || aiItem.strategy === "tarik_rak"
          ? input.sellPrice
          : Math.round(Math.max(rawPrice, input.floorPrice));
      const actualPct =
        aiItem.strategy === "tahan_harga" || aiItem.strategy === "tarik_rak"
          ? 0
          : input.sellPrice > 0
          ? Math.max(0, Math.round(((input.sellPrice - promoPrice) / input.sellPrice) * 100))
          : 0;

      return {
        batchId: input.batchId,
        batchCode: input.batchCode,
        productId: input.productId,
        productName: input.productName,
        strategy: aiItem.strategy,
        discountPct: actualPct,
        promoPrice,
        floorPrice: input.floorPrice,
        marginGuarded,
        daysLeft: input.daysLeft,
        dailySalesRate: input.dailySalesRate,
        daysToSellOut: input.daysToSellOut,
        estQtyAtRisk: input.estQtyAtRisk,
        potentialLoss: input.potentialLoss,
        hasNewerBatch: input.hasNewerBatch,
        reason: aiItem.reason,
        cashierTip:
          aiItem.cashierTip ||
          (input.hasNewerBatch
            ? "Kalau ada yang ambil stok baru, tawarkan batch ini yang lebih hemat."
            : "Taruh di rak paling depan biar cepat kelihatan pembeli."),
        bundleSuggestion: aiItem.bundleSuggestion,
      };
    });

    return NextResponse.json({
      usedAi: true,
      headline: parsedAiData.headline,
      summary: parsedAiData.summary,
      suggestions: merged,
    });
  } catch (err) {
    console.error("POST /api/promo/suggest error:", err);
    return NextResponse.json({ error: "Belum bisa memuat saran promo." }, { status: 500 });
  }
}
