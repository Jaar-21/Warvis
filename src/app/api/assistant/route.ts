import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, ensureTables } from "@/db";
import {
  products,
  productBatches,
  regionalPrices,
  pendingActions,
  auditLog,
  storeSettings,
} from "@/db/schema";
import { assistantPromptSchema } from "@/lib/validation";
import { calculateStockCover, daysUntil, formatRupiah } from "@/lib/utils";
import { generateText, isStepCount, tool } from "ai";
import { google } from "@ai-sdk/google";
import { z } from "zod";

type TimelineItem = {
  agent: string;
  tool: string;
  status: string;
  detail: string;
};

type BasketItem = {
  productId: string;
  productName: string;
  qty: number;
  unit: string;
  estPrice: number;
  subtotal: number;
  coverDays: number | null;
};
import { requireRole } from "@/lib/auth";

export async function POST(req: Request) {
  try {
    const auth = await requireRole(["owner"]);
    if (!auth.ok) return auth.response;
    await ensureTables();
    const raw = await req.json();
    const parsed = assistantPromptSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Perintah tidak valid." },
        { status: 400 }
      );
    }

    const { prompt } = parsed.data;
    const allProducts = await db
      .select()
      .from(products)
      .where(eq(products.storeId, auth.user.storeId));
    const allBatches = await db
      .select()
      .from(productBatches)
      .where(eq(productBatches.storeId, auth.user.storeId));

    const allPrices = await db.select().from(regionalPrices);
    const [settings] = await db.select().from(storeSettings).limit(1);

    const homeRegion = settings?.homeRegion || "Kota Samarinda";
    const ownerName = settings?.ownerName || "Pemilik Toko";
    const defaultBudget = parsed.data.budgetLimit ?? 1000000;
    const defaultDays = parsed.data.targetDays ?? 7;

    // Helper deterministik untuk Stock & Demand Agent
    const computeDemand = (targetDays: number) =>
      allProducts
        .map((p) => {
          const cover = calculateStockCover(
            p.totalStock,
            p.soldLast7d,
            7,
            targetDays,
            p.packSize
          );
          return { product: p, ...cover };
        })
        .sort((a, b) => (a.coverDays ?? 999) - (b.coverDays ?? 999));

    // Helper deterministik untuk merakit usulan belanja di bawah modal (Gerbang 1)
    const buildPurchasePlan = async (budgetLimit: number, targetDays: number) => {
      const demandAnalysis = computeDemand(targetDays);
      const critical = demandAnalysis.filter((d) => d.status === "kritis");
      let spent = 0;
      const basket: BasketItem[] = [];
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
            reason: `Melebihi sisa modal ${formatRupiah(
              budgetLimit - spent
            )} (cakupan ${d.coverDays ?? "?"} hari)`,
          });
        }
      }

      if (basket.length === 0) {
        return {
          created: false,
          budgetLimit,
          spent: 0,
          basket: [],
          deferred,
          message: "Belum ada barang yang perlu di-restock dalam batas modal.",
        };
      }

      const actionId = `pa-${Date.now()}`;
      const now = new Date().toISOString();
      const title = `Rencana Belanja ${targetDays} Hari (${formatRupiah(spent)})`;
      const summary = `${basket
        .map((b) => `${b.productName} ${b.qty} ${b.unit}`)
        .join(", ")}. Total di bawah modal ${formatRupiah(budgetLimit)}.`;
      const reason = `Stock & Demand Agent menemukan ${critical.length} produk kritis. Disusun sesuai batas modal dengan acuan harga ${homeRegion}.`;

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
          supplierName: `Supplier ${homeRegion}`,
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
        afterJson: JSON.stringify({
          budgetLimit,
          totalAmount: spent,
          items: basket.length,
        }),
        decision: "Menunggu",
      });

      return {
        created: true,
        id: actionId,
        title,
        summary,
        spent,
        budgetLimit,
        basket,
        deferred,
      };
    };

    const timeline: TimelineItem[] = [];
    let createdAction: {
      id: string;
      title: string;
      summary: string;
      spent: number;
      budgetLimit: number;
      basket: BasketItem[];
      deferred: Array<{ productName: string; reason: string }>;
    } | null = null;

    const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    let reply = "";
    let mode = "deterministic_fallback";

    if (apiKey) {
      try {
        const modelId = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

        const result = await generateText({
          model: google(modelId),
          stopWhen: isStepCount(5),
          instructions: `Kamu adalah Warvis Orchestrator, asisten AI multi-agent untuk toko sembako milik ${ownerName} di ${homeRegion}.
Aturan wajib:
1. Jawab singkat, jelas, dan ramah dalam Bahasa Indonesia (2-4 kalimat).
2. Selalu panggil tool yang relevan untuk membaca data toko — JANGAN mengarang angka atau stok sendiri.
3. Jika pemilik meminta rencana belanja, restock, atau kulakan dengan modal tertentu, panggil get_stock_cover dan get_regional_prices dulu, lalu panggil propose_purchase_plan agar usulan masuk ke Kotak Persetujuan (Gerbang HITL 1).
4. Jika pemilik menanyakan barang hampir kedaluwarsa atau promo, panggil get_expiring_batches.
5. Ingatkan bahwa semua perubahan kas, stok, dan harga permanen menunggu pemilik menekan tombol Setuju di Kotak Persetujuan.`,
          prompt,
          tools: {
            get_stock_cover: tool({
              description:
                "Menghitung rata-rata penjualan harian, sisa hari cakupan stok, dan daftar produk kritis/waspada dari data transaksi kasir.",
              inputSchema: z.object({
                targetDays: z
                  .number()
                  .int()
                  .min(1)
                  .max(30)
                  .default(defaultDays)
                  .describe("Target hari cakupan stok, misal 7"),
              }),
              execute: async ({ targetDays }) => {
                const demand = computeDemand(targetDays);
                const critical = demand.filter((d) => d.status === "kritis");
                const warning = demand.filter((d) => d.status === "waspada");
                const topSelling = [...allProducts]
                  .sort((a, b) => b.soldLast7d - a.soldLast7d)
                  .slice(0, 3)
                  .map((p) => ({
                    name: p.name,
                    soldLast7d: p.soldLast7d,
                    unit: p.unit,
                  }));

                timeline.push({
                  agent: "Stock & Demand Agent",
                  tool: "get_stock_cover",
                  status: "selesai",
                  detail: `Membaca ${allProducts.length} produk (target ${targetDays} hari): ${critical.length} kritis (<3 hari) & ${warning.length} waspada (<7 hari).`,
                });

                return {
                  totalProducts: allProducts.length,
                  critical: critical.map((c) => ({
                    name: c.product.name,
                    stock: c.product.totalStock,
                    unit: c.product.unit,
                    coverDays: c.coverDays,
                    restockNeed: c.restockNeed,
                  })),
                  warningCount: warning.length,
                  topSelling,
                };
              },
            }),

            get_regional_prices: tool({
              description:
                "Mengambil data harga acuan bahan pokok antar kabupaten/kota (PIHPS/BPS/sintetis) untuk wilayah toko.",
              inputSchema: z.object({
                commodity: z
                  .string()
                  .optional()
                  .describe("Nama komoditas opsional, misal Gula atau Telur"),
              }),
              execute: async ({ commodity }) => {
                const filtered = commodity
                  ? allPrices.filter((p) =>
                      p.commodity
                        .toLowerCase()
                        .includes(commodity.toLowerCase())
                    )
                  : allPrices;

                timeline.push({
                  agent: "Regional Price Agent",
                  tool: "get_regional_prices",
                  status: "selesai",
                  detail: `Mengecek ${filtered.length} baris harga acuan wilayah untuk ${homeRegion}${
                    commodity ? ` (filter: ${commodity})` : ""
                  }.`,
                });

                return {
                  homeRegion,
                  count: filtered.length,
                  sample: filtered.slice(0, 8).map((p) => ({
                    region: p.regionName,
                    commodity: p.commodity,
                    price: p.price,
                    unit: p.unit,
                    source: p.source,
                  })),
                };
              },
            }),

            get_expiring_batches: tool({
              description:
                "Mencari batch barang yang sudah lewat atau mendekati tanggal kedaluwarsa (<= 30 hari).",
              inputSchema: z.object({
                maxDaysLeft: z
                  .number()
                  .int()
                  .min(0)
                  .max(90)
                  .default(30)
                  .describe("Batas sisa hari kedaluwarsa"),
              }),
              execute: async ({ maxDaysLeft }) => {
                const expiring = allBatches
                  .filter((b) => {
                    if (b.qty <= 0) return false;
                    const left = daysUntil(b.expiryDate);
                    return left !== null && left <= maxDaysLeft;
                  })
                  .map((b) => {
                    const prod = allProducts.find((p) => p.id === b.productId);
                    return {
                      batchCode: b.batchCode,
                      productName: prod?.name || b.productId,
                      qty: b.qty,
                      daysLeft: daysUntil(b.expiryDate),
                      status: b.status,
                    };
                  })
                  .sort((a, b) => (a.daysLeft ?? 999) - (b.daysLeft ?? 999));

                timeline.push({
                  agent: "Expiry & Promo Agent",
                  tool: "get_expiring_batches",
                  status: "selesai",
                  detail: `Menemukan ${expiring.length} batch dengan sisa EXP ≤ ${maxDaysLeft} hari.`,
                });

                return { count: expiring.length, batches: expiring.slice(0, 10) };
              },
            }),

            propose_purchase_plan: tool({
              description:
                "Merakit rencana belanja di bawah batas modal memakai kode deterministik dan menyimpannya ke Kotak Persetujuan (pending_actions) tanpa mengubah kas/stok permanen.",
              inputSchema: z.object({
                budgetLimit: z
                  .number()
                  .int()
                  .min(50000)
                  .max(100000000)
                  .default(defaultBudget)
                  .describe("Batas modal belanja dalam Rupiah"),
                targetDays: z
                  .number()
                  .int()
                  .min(1)
                  .max(30)
                  .default(defaultDays)
                  .describe("Target hari stok"),
              }),
              execute: async ({ budgetLimit, targetDays }) => {
                const plan = await buildPurchasePlan(budgetLimit, targetDays);
                if (plan.created && plan.id && plan.title && plan.summary) {
                  createdAction = {
                    id: plan.id,
                    title: plan.title,
                    summary: plan.summary,
                    spent: plan.spent,
                    budgetLimit: plan.budgetLimit,
                    basket: plan.basket,
                    deferred: plan.deferred,
                  };
                  timeline.push({
                    agent: "Approval Gate (Non-AI)",
                    tool: "propose_purchase_plan",
                    status: "menunggu",
                    detail: `Menyimpan usulan "${plan.title}" ke Kotak Persetujuan. Kas & stok belum berubah sebelum pemilik menekan Setuju.`,
                  });
                }
                return plan;
              },
            }),
          },
        });

        reply = result.text?.trim() || "";
        if (timeline.length === 0) {
          timeline.push({
            agent: "Orchestrator",
            tool: "gemini_direct_response",
            status: "selesai",
            detail: `Gemini menjawab langsung tanpa perlu memanggil tool database.`,
          });
        }
        mode = "gemini_tool_calling";
      } catch (aiErr) {
        console.warn("Gemini tool calling fallback triggered:", aiErr);
      }
    }

    // Fallback deterministik jika API key kosong, error jaringan, atau kuota habis
    if (!reply) {
      let budgetLimit = defaultBudget;
      const jtMatch = prompt.match(/(\d+(?:[.,]\d+)?)\s*(?:jt|juta)/i);
      const rbMatch = prompt.match(/(\d+(?:[.,]\d+)?)\s*(?:rb|ribu)/i);
      const rpMatch = prompt.match(/(\d{1,3}(?:\.\d{3})+)/);
      if (jtMatch) {
        budgetLimit = Math.round(
          parseFloat(jtMatch[1].replace(",", ".")) * 1000000
        );
      } else if (rbMatch) {
        budgetLimit = Math.round(
          parseFloat(rbMatch[1].replace(",", ".")) * 1000
        );
      } else if (rpMatch) {
        budgetLimit = parseInt(rpMatch[1].replace(/\./g, ""), 10);
      }

      const daysMatch = prompt.match(/(\d+)\s*hari/i);
      const targetDays =
        parsed.data.targetDays ??
        (daysMatch ? Math.min(30, Math.max(1, parseInt(daysMatch[1], 10))) : 7);

      const demandAnalysis = computeDemand(targetDays);
      const critical = demandAnalysis.filter((d) => d.status === "kritis");
      const warning = demandAnalysis.filter((d) => d.status === "waspada");
      const isPurchaseIntent = /belanja|restock|pesan|modal|kulakan|po/i.test(
        prompt
      );

      timeline.push(
        {
          agent: "Orchestrator (Fallback)",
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
          detail: `Mengecek ${allPrices.length} baris harga wilayah untuk ${homeRegion}.`,
        }
      );

      if (isPurchaseIntent) {
        const plan = await buildPurchasePlan(budgetLimit, targetDays);
        if (plan.created && plan.id && plan.title && plan.summary) {
          createdAction = {
            id: plan.id,
            title: plan.title,
            summary: plan.summary,
            spent: plan.spent,
            budgetLimit: plan.budgetLimit,
            basket: plan.basket,
            deferred: plan.deferred,
          };
          timeline.push({
            agent: "Approval Gate (Non-AI)",
            tool: "create_pending_action",
            status: "menunggu",
            detail: `Menyimpan usulan ke Kotak Persetujuan. Kas & stok belum berubah sebelum pemilik menekan Setuju.`,
          });
        }
        reply = `Siap! Saya sudah menyusun rencana belanja ${targetDays} hari dengan batas modal ${formatRupiah(
          budgetLimit
        )}. Total rekomendasi adalah ${formatRupiah(
          plan.spent
        )} untuk ${plan.basket.length} item prioritas (${
          critical.map((c) => c.product.name).join(", ") || "semua stok terkendali"
        }). Usulan sudah masuk ke **Kotak Persetujuan** agar bisa Anda periksa dan setujui.`;
      } else {
        reply = `Dari data transaksi 7 hari terakhir, ada **${critical.length} produk stok kritis** (${
          critical
            .map((c) => `${c.product.name} ~${c.coverDays} hari`)
            .join(", ") || "tidak ada"
        }) dan **${warning.length} produk waspada**. Produk terlaris minggu ini adalah ${[
          ...allProducts,
        ]
          .sort((a, b) => b.soldLast7d - a.soldLast7d)
          .slice(0, 3)
          .map((p) => `${p.name} (${p.soldLast7d} ${p.unit})`)
          .join(", ")}.`;
      }
    }

    return NextResponse.json({
      success: true,
      mode,
      reply,
      timeline,
      createdAction,
    });
  } catch (err) {
    console.error("POST /api/assistant error:", err);
    return NextResponse.json(
      { error: "Gagal menjalankan Orchestrator Warvis." },
      { status: 500 }
    );
  }
}
