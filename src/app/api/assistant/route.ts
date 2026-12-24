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
import { requireRole } from "@/lib/auth";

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

function parseBudgetFromText(prompt: string, fallback: number): { budget: number; found: boolean } {
  const jtMatch = prompt.match(/(\d+(?:[.,]\d+)?)\s*(?:jt|juta)/i);
  if (jtMatch) {
    return { budget: Math.round(parseFloat(jtMatch[1].replace(",", ".")) * 1000000), found: true };
  }
  const rbMatch = prompt.match(/(\d+(?:[.,]\d+)?)\s*(?:rb|ribu)/i);
  if (rbMatch) {
    return { budget: Math.round(parseFloat(rbMatch[1].replace(",", ".")) * 1000), found: true };
  }
  const rpDotted = prompt.match(/rp\.?\s*(\d{1,3}(?:\.\d{3})+)/i) || prompt.match(/(\d{1,3}(?:\.\d{3})+)/);
  if (rpDotted) {
    return { budget: parseInt(rpDotted[1].replace(/\./g, ""), 10), found: true };
  }
  const rpPlain = prompt.match(/rp\.?\s*(\d{5,9})/i);
  if (rpPlain) {
    return { budget: parseInt(rpPlain[1], 10), found: true };
  }
  return { budget: fallback, found: false };
}

export async function POST(req: Request) {
  const startedAt = Date.now();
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
            reason: `Melebihi sisa modal ${formatRupiah(budgetLimit - spent)} (cakupan ${d.coverDays ?? "?"} hari)`,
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
        .map((b) => `${b.productName} ${b.qty}${b.unit}`)
        .join(", ")}. Total di bawah modal ${formatRupiah(budgetLimit)}.`;
      const reason = `Ditemukan ${critical.length} produk kritis. Disusun sesuai batas modal dengan acuan harga ${homeRegion}.`;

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
          instructions: `Kamu adalah Warvis Orchestrator, asisten AI untuk toko sembako milik ${ownerName} di ${homeRegion}.
Aturan wajib:
1. Jawab singkat, ramah, dan natural dalam Bahasa Indonesia (2-4 kalimat). Boleh pakai **teks tebal** seperlunya untuk angka penting.
2. Selalu panggil tool yang relevan untuk membaca data toko — JANGAN mengarang angka atau stok sendiri.
3. Jika pemilik meminta rencana belanja, restock, kulakan, atau menyebut nominal uang/budget dengan target hari (misal "saya ada Rp 1.000.000 buatkan rencana 7 hari"), panggil get_stock_cover dan get_regional_prices dulu, lalu panggil propose_purchase_plan agar usulan masuk ke Kotak Persetujuan.
4. Jika pemilik menanyakan barang hampir kedaluwarsa atau promo, panggil get_expiring_batches.
5. Ingatkan singkat bahwa perubahan kas/stok permanen menunggu pemilik menekan tombol Setujui.`,
          prompt,
          tools: {
            get_stock_cover: tool({
              description:
                "Menghitung rata-rata penjualan harian, sisa hari cakupan stok, dan daftar produk kritis/waspada dari data transaksi kasir.",
              inputSchema: z.object({
                targetDays: z.number().int().min(1).max(30).default(defaultDays),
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
                  agent: "Cek Stok & Penjualan",
                  tool: "get_stock_cover",
                  status: "selesai",
                  detail: `Membaca ${allProducts.length} produk (target ${targetDays} hari): ${critical.length} kritis dan ${warning.length} waspada.`,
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
              description: "Mengambil data harga acuan bahan pokok untuk wilayah toko.",
              inputSchema: z.object({
                commodity: z.string().optional(),
              }),
              execute: async ({ commodity }) => {
                const filtered = commodity
                  ? allPrices.filter((p) =>
                      p.commodity.toLowerCase().includes(commodity.toLowerCase())
                    )
                  : allPrices;

                timeline.push({
                  agent: "Cek Harga Wilayah",
                  tool: "get_regional_prices",
                  status: "selesai",
                  detail: `Mengecek ${filtered.length} data harga acuan wilayah ${homeRegion}${
                    commodity ? ` untuk ${commodity}` : ""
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
              description: "Mencari batch barang yang sudah lewat atau mendekati tanggal kedaluwarsa (<= 30 hari).",
              inputSchema: z.object({
                maxDaysLeft: z.number().int().min(0).max(90).default(30),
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
                  agent: "Cek Kedaluwarsa & Promo",
                  tool: "get_expiring_batches",
                  status: "selesai",
                  detail: `Menemukan ${expiring.length} batch dengan sisa EXP ≤ ${maxDaysLeft} hari.`,
                });

                return { count: expiring.length, batches: expiring.slice(0, 10) };
              },
            }),

            propose_purchase_plan: tool({
              description:
                "Merakit rencana belanja di bawah batas modal memakai kode deterministik dan menyimpannya ke Kotak Persetujuan.",
              inputSchema: z.object({
                budgetLimit: z.number().int().min(50000).max(100000000).default(defaultBudget),
                targetDays: z.number().int().min(1).max(30).default(defaultDays),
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
                    agent: "Menyusun Usulan Persetujuan",
                    tool: "propose_purchase_plan",
                    status: "menunggu",
                    detail: `Menyimpan "${plan.title}" ke Surat Antrean. Kas & stok belum berubah sebelum kamu klik Setujui.`,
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
            agent: "Menjawab Langsung",
            tool: "gemini_direct",
            status: "selesai",
            detail: "Menyusun jawaban langsung dari konteks toko.",
          });
        }
        mode = "gemini_tool_calling";
      } catch (aiErr) {
        console.warn("Gemini tool calling fallback triggered:", aiErr);
      }
    }

    // Fallback deterministik yang lebih cerdas membaca kalimat natural
    if (!reply) {
      const { budget: budgetLimit, found: hasBudgetMention } = parseBudgetFromText(prompt, defaultBudget);
      const daysMatch = prompt.match(/(\d+)\s*hari/i);
      const targetDays =
        parsed.data.targetDays ??
        (daysMatch ? Math.min(30, Math.max(1, parseInt(daysMatch[1], 10))) : 7);

      const demandAnalysis = computeDemand(targetDays);
      const critical = demandAnalysis.filter((d) => d.status === "kritis");
      const warning = demandAnalysis.filter((d) => d.status === "waspada");

      const isExpiryIntent = /exp|expired|kedaluwarsa|kadaluwarsa|basi|promo|diskon/i.test(prompt);
      const isPurchaseIntent =
        /belanja|restock|pesan|modal|kulakan|budget|anggaran|po\b/i.test(prompt) ||
        (hasBudgetMention && /rencana|buatkan|siapkan|susun|hari|stok/i.test(prompt)) ||
        (/rencana/i.test(prompt) && /hari|stok|barang/i.test(prompt));

      timeline.push({
        agent: "Memahami Permintaan",
        tool: "intent",
        status: "selesai",
        detail: isPurchaseIntent
          ? `Menangkap rencana belanja ${targetDays} hari dengan batas modal ${formatRupiah(budgetLimit)}.`
          : isExpiryIntent
          ? "Menangkap pertanyaan soal barang mendekati kedaluwarsa & promo."
          : "Menangkap pertanyaan kondisi stok & penjualan toko.",
      });

      if (isPurchaseIntent) {
        timeline.push(
          {
            agent: "Menghitung Kebutuhan Stok",
            tool: "stock_cover",
            status: "selesai",
            detail: `Membaca ${allProducts.length} produk: ${critical.length} kritis (<3 hari) & ${warning.length} waspada (<7 hari).`,
          },
          {
            agent: "Mengecek Harga Wilayah",
            tool: "regional_price",
            status: "selesai",
            detail: `Memakai acuan harga wilayah ${homeRegion} (${allPrices.length} baris).`,
          }
        );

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
            agent: "Menyimpan ke Surat Antrean",
            tool: "approval_gate",
            status: "menunggu",
            detail: `Usulan "${plan.title}" sudah siap diperiksa. Kas & stok belum berubah sebelum disetujui.`,
          });
          reply = `Siap! Saya sudah menyusun rencana belanja **${targetDays} hari** dengan batas modal **${formatRupiah(
            budgetLimit
          )}**. Total estimasi **${formatRupiah(plan.spent)}** untuk **${
            plan.basket.length
          } barang prioritas** (${plan.basket.map((b) => b.productName).join(", ")}). Usulannya sudah masuk ke **Surat Antrean** di sebelah kanan biar bisa kamu periksa dan setujui.`;
        } else {
          reply = `Stok saat ini masih aman atau belum ada barang yang muat di batas modal **${formatRupiah(
            budgetLimit
          )}**. Coba naikkan modalnya atau cek detail di menu Barang & Stok ya.`;
        }
      } else if (isExpiryIntent) {
        const expiring = allBatches
          .filter((b) => {
            if (b.qty <= 0) return false;
            const left = daysUntil(b.expiryDate);
            return left !== null && left <= 30;
          })
          .map((b) => {
            const prod = allProducts.find((p) => p.id === b.productId);
            return {
              name: prod?.name || b.productId,
              qty: b.qty,
              daysLeft: daysUntil(b.expiryDate),
              batchCode: b.batchCode,
            };
          })
          .sort((a, b) => (a.daysLeft ?? 999) - (b.daysLeft ?? 999));

        timeline.push({
          agent: "Mengecek Batch Kedaluwarsa",
          tool: "expiry_check",
          status: "selesai",
          detail: `Menemukan ${expiring.length} batch dengan sisa EXP ≤ 30 hari.`,
        });

        reply =
          expiring.length > 0
            ? `Ada **${expiring.length} batch** yang perlu diperhatikan: ${expiring
                .slice(0, 3)
                .map((e) => `${e.name} (${e.batchCode}, sisa${e.daysLeft} hari)`)
                .join(", ")}. Kamu bisa langsung buka halaman **Promo & Kedaluwarsa** untuk minta saran diskon per batch dari AI.`
            : `Semua batch aktif saat ini aman—tidak ada yang mendekati kedaluwarsa dalam 30 hari ke depan.`;
      } else {
        timeline.push({
          agent: "Menghitung Stok & Terlaris",
          tool: "stock_cover",
          status: "selesai",
          detail: `Membaca ${allProducts.length} produk: ${critical.length} kritis & ${warning.length} waspada.`,
        });

        const top = [...allProducts]
          .sort((a, b) => b.soldLast7d - a.soldLast7d)
          .slice(0, 3)
          .map((p) => `${p.name} (${p.soldLast7d} ${p.unit})`)
          .join(", ");

        reply = `Dari transaksi 7 hari terakhir, ada **${critical.length} produk stok kritis** (${
          critical.map((c) => `${c.product.name} ~${c.coverDays} hr`).join(", ") || "tidak ada"
        }) dan **${warning.length} produk waspada**. Produk terlaris minggu ini: ${top}.`;
      }
    }

    return NextResponse.json({
      success: true,
      mode,
      durationMs: Date.now() - startedAt,
      reply,
      timeline,
      createdAction,
    });
  } catch (err) {
    console.error("POST /api/assistant error:", err);
    return NextResponse.json({ error: "Gagal menjalankan Orchestrator Warvis." }, { status: 500 });
  }
}
