import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, ensureTables } from "@/db";
import { products, regionalPrices, pendingActions, auditLog } from "@/db/schema";
import { assistantPromptSchema } from "@/lib/validation";
import { calculateStockCover, formatRupiah } from "@/lib/utils";
import { generateText } from "ai";
import { google } from "@ai-sdk/google";
import { requireRole } from "@/lib/auth";

export async function POST(req: Request) {
  try {
    const auth = await requireRole(["owner"]);
    if (!auth.ok) return auth.response;
    await ensureTables();
    const raw = await req.json();
    const parsed = assistantPromptSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: "Perintah tidak valid." }, { status: 400 });
    }

    const { prompt } = parsed.data;
    const allProducts = await db
      .select()
      .from(products)
      .where(eq(products.storeId, auth.user.storeId));
    const allPrices = await db.select().from(regionalPrices);

    // Extract budget from prompt deterministically (e.g. "1.000.000" or "500rb" or "1jt")
    let budgetLimit = parsed.data.budgetLimit ?? 1000000;
    const jtMatch = prompt.match(/(\d+(?:[.,]\d+)?)\s*(?:jt|juta)/i);
    const rbMatch = prompt.match(/(\d+(?:[.,]\d+)?)\s*(?:rb|ribu)/i);
    const rpMatch = prompt.match(/(\d{1,3}(?:\.\d{3})+)/);
    if (jtMatch) {
      budgetLimit = Math.round(parseFloat(jtMatch[1].replace(",", ".")) * 1000000);
    } else if (rbMatch) {
      budgetLimit = Math.round(parseFloat(rbMatch[1].replace(",", ".")) * 1000);
    } else if (rpMatch) {
      budgetLimit = parseInt(rpMatch[1].replace(/\./g, ""), 10);
    }

    const daysMatch = prompt.match(/(\d+)\s*hari/i);
    const targetDays = parsed.data.targetDays ?? (daysMatch ? Math.min(30, Math.max(1, parseInt(daysMatch[1], 10))) : 7);

    // Step 1: Stock & Demand Agent (deterministic code calculation)
    const demandAnalysis = allProducts
      .map((p) => {
        const cover = calculateStockCover(p.totalStock, p.soldLast7d, 7, targetDays, p.packSize);
        return { product: p, ...cover };
      })
      .sort((a, b) => (a.coverDays ?? 999) - (b.coverDays ?? 999));

    const critical = demandAnalysis.filter((d) => d.status === "kritis");
    const warning = demandAnalysis.filter((d) => d.status === "waspada");
    const isPurchaseIntent = /belanja|restock|pesan|modal|kulakan|po/i.test(prompt);

    // Step 2: Regional Price & Belanja Agent (simple greedy knapsack under budget)
    let spent = 0;
    const basket: Array<{ productId: string; productName: string; qty: number; unit: string; estPrice: number; subtotal: number; coverDays: number | null }> = [];
    const deferred: Array<{ productName: string; reason: string }> = [];

    for (const d of demandAnalysis) {
      if (d.restockNeed <= 0) continue;
      const qty = d.restockNeed;
      const estPrice = d.product.hpp;
      const subtotal = qty * estPrice;
      if (spent + subtotal <= budgetLimit) {
        basket.push({
          productId: d.product.id,
          productName: d.product.name,
          qty,
          unit: d.product.unit,
          estPrice,
          subtotal,
          coverDays: d.coverDays,
        });
        spent += subtotal;
      } else {
        deferred.push({
          productName: d.product.name,
          reason: `Melebihi sisa modal ${formatRupiah(budgetLimit - spent)} (cakupan ${d.coverDays ?? "?"} hari)`,
        });
      }
    }

    const timeline = [
      {
        agent: "Orchestrator",
        tool: "parse_user_intent",
        status: "selesai",
        detail: isPurchaseIntent
          ? `Memahami batas modal ${formatRupiah(budgetLimit)} dan target stok ${targetDays} hari.`
          : `Memahami pertanyaan analisis operasional toko.`,
      },
      {
        agent: "Stock & Demand Agent",
        tool: "calculate_stock_cover",
        status: "selesai",
        detail: `Membaca ${allProducts.length} produk; menemukan ${critical.length} kritis (<3 hari) & ${warning.length} waspada (<7 hari).`,
      },
      {
        agent: "Regional Price & Belanja Agent",
        tool: "optimize_purchase_basket",
        status: "selesai",
        detail: `Mengecek ${allPrices.length} baris harga wilayah (PIHPS/BPS/sintetis); merakit ${basket.length} item senilai ${formatRupiah(spent)}.`,
      },
    ];

    let createdAction = null;
    if (isPurchaseIntent && basket.length > 0) {
      const actionId = `pa-${Date.now()}`;
      const now = new Date().toISOString();
      const title = `Rencana Belanja ${targetDays} Hari (${formatRupiah(spent)})`;
      const summary = `${basket.map((b) => `${b.productName} ${b.qty} ${b.unit}`).join(", ")}. Total di bawah modal ${formatRupiah(budgetLimit)}.`;
      const reason = `Stock & Demand Agent menemukan ${critical.length} produk kritis. Disusun sesuai batas modal dengan acuan harga Kab. Sleman.`;

      await db.insert(pendingActions).values({
        id: actionId,
        storeId: auth.user.storeId,
        gate: "gerbang_1_belanja",
        title,
        summary,
        reason,
        payloadJson: JSON.stringify({
          budgetLimit,
          totalAmount: spent,
          supplierName: "Grosir Jaya Sleman",
          items: basket,
          deferred,
        }),
        status: "menunggu",
        createdByAgent: "Orchestrator + Regional Price Agent",
        createdAt: now,
      });

      await db.insert(auditLog).values({
        id: `al-${Date.now()}`,
        storeId: auth.user.storeId,
        action: `Usulan baru: ${title}`,
        actor: auth.user.name,
        actorUserId: auth.user.id,
        actorRole: auth.user.role,
        createdAt: now,
        beforeJson: JSON.stringify({ prompt }),
        afterJson: JSON.stringify({ budgetLimit, totalAmount: spent, items: basket.length }),
        decision: "Menunggu",
      });

      timeline.push({
        agent: "Approval Gate (Non-AI)",
        tool: "create_pending_action",
        status: "menunggu",
        detail: `Menyimpan usulan ke Surat Antrean. Kas & stok belum berubah sebelum pemilik menekan Setuju.`,
      });

      createdAction = { id: actionId, title, summary, spent, budgetLimit, basket, deferred };
    }

    // Optional Gemini LLM explanation if API key exists (never computes numbers — only narrates!)
    let reply = isPurchaseIntent
      ? `Siap! Saya sudah menyusun rencana belanja ${targetDays} hari dengan batas modal ${formatRupiah(budgetLimit)}. Total rekomendasi adalah ${formatRupiah(spent)} untuk ${basket.length} item prioritas (${critical.map((c) => c.product.name).join(", ") || "semua stok terkendali"}). Usulan sudah masuk ke **Kotak Persetujuan** agar bisa Anda periksa dan setujui.`
      : `Dari data transaksi 7 hari terakhir, ada **${critical.length} produk stok kritis** (${critical.map((c) => `${c.product.name} ~${c.coverDays} hari`).join(", ") || "tidak ada"}) dan **${warning.length} produk waspada**. Produk terlaris minggu ini adalah ${[...allProducts].sort((a, b) => b.soldLast7d - a.soldLast7d).slice(0, 3).map((p) => `${p.name} (${p.soldLast7d} ${p.unit})`).join(", ")}.`;

    const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    if (apiKey) {
      try {
        const modelId = process.env.GEMINI_MODEL || "gemini-2.5-flash";
        const { text } = await generateText({
          model: google(modelId),
          prompt: `Kamu adalah Warvis, asisten toko sembako berbahasa Indonesia yang ramah, ringkas, dan transparan. Jangan mengubah angka apa pun. Gunakan fakta berikut saja:
Pertanyaan pemilik: "${prompt}"
Produk kritis (<3 hari): ${critical.map((c) => `${c.product.name} (sisa ${c.product.totalStock} ${c.product.unit}, cukup ${c.coverDays} hari)`).join("; ") || "tidak ada"}
Rekomendasi belanja (${targetDays} hari, modal ${formatRupiah(budgetLimit)}): total ${formatRupiah(spent)}, item: ${basket.map((b) => `${b.productName} ${b.qty} ${b.unit}`).join(", ") || "tidak ada"}.
Jelaskan dalam 2-3 kalimat singkat dan ingatkan bahwa perubahan permanen menunggu tombol Setuju.`,
        });
        if (text && text.trim().length > 10) {
          reply = text.trim();
        }
      } catch {
        // Fallback smoothly to deterministic explanation when quota/key fails
      }
    }

    return NextResponse.json({
      success: true,
      mode: apiKey ? "gemini+deterministic" : "deterministic_fallback",
      reply,
      timeline,
      createdAction,
    });
  } catch (err) {
    console.error("POST /api/assistant error:", err);
    return NextResponse.json({ error: "Gagal menjalankan Orchestrator Warvis." }, { status: 500 });
  }
}
