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
  const rpDotted =
    prompt.match(/rp\.?\s*(\d{1,3}(?:\.\d{3})+)/i) || prompt.match(/(\d{1,3}(?:\.\d{3})+)/);
  if (rpDotted) {
    return { budget: parseInt(rpDotted[1].replace(/\./g, ""), 10), found: true };
  }
  const rpPlain = prompt.match(/rp\.?\s*(\d{5,9})/i);
  if (rpPlain) {
    return { budget: parseInt(rpPlain[1], 10), found: true };
  }
  return { budget: fallback, found: false };
}

function normalizeGeminiSteps(rawSteps: unknown): TimelineItem[] {
  if (!Array.isArray(rawSteps)) return [];
  const out: TimelineItem[] = [];
  for (const s of rawSteps.slice(0, 5)) {
    if (typeof s === "string" && s.trim()) {
      out.push({
        agent: "Langkah analisis",
        tool: "gemini",
        status: "selesai",
        detail: s.trim(),
      });
    } else if (s && typeof s === "object") {
      const rec = s as Record<string, unknown>;
      const title = String(rec.title || rec.agent || "Langkah analisis").trim();
      const detail = String(rec.detail || rec.description || "").trim();
      if (title || detail) {
        out.push({ agent: title, tool: "gemini", status: "selesai", detail: detail || title });
      }
    }
  }
  return out;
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
    const [allProducts, allBatches, allPrices, settingsRows] = await Promise.all([
      db.select().from(products).where(eq(products.storeId, auth.user.storeId)),
      db.select().from(productBatches).where(eq(productBatches.storeId, auth.user.storeId)),
      db.select().from(regionalPrices),
      db.select().from(storeSettings).limit(1),
    ]);

    const settings = settingsRows[0];
    const homeRegion = settings?.homeRegion || "Kota Samarinda";
    const ownerName = settings?.ownerName || "Pemilik Toko";
    const defaultBudget = parsed.data.budgetLimit ?? 1000000;
    const defaultDays = parsed.data.targetDays ?? 7;

    const { budget: parsedBudget, found: hasBudgetMention } = parseBudgetFromText(
      prompt,
      defaultBudget
    );
    const daysMatch = prompt.match(/(\d+)\s*hari/i);
    const parsedDays =
      parsed.data.targetDays ??
      (daysMatch ? Math.min(30, Math.max(1, parseInt(daysMatch[1], 10))) : defaultDays);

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
          basket: [] as BasketItem[],
          deferred,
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
        createdByAgent: "Warvis AI Assistant",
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

    const demand = computeDemand(parsedDays);
    const critical = demand.filter((d) => d.status === "kritis");
    const warning = demand.filter((d) => d.status === "waspada");
    const topSelling = [...allProducts]
      .sort((a, b) => b.soldLast7d - a.soldLast7d)
      .slice(0, 5)
      .map((p) => ({
        name: p.name,
        soldLast7d: p.soldLast7d,
        stock: p.totalStock,
        unit: p.unit,
      }));
    const expiring = allBatches
      .filter((b) => {
        if (b.qty <= 0) return false;
        const left = daysUntil(b.expiryDate);
        return left !== null && left <= 30;
      })
      .map((b) => {
        const prod = allProducts.find((p) => p.id === b.productId);
        return {
          batchCode: b.batchCode,
          name: prod?.name || b.productId,
          qty: b.qty,
          daysLeft: daysUntil(b.expiryDate),
          status: b.status,
        };
      })
      .sort((a, b) => (a.daysLeft ?? 999) - (b.daysLeft ?? 999));

    const looksLikePurchaseIntent =
      /belanja|restock|pesan|modal|kulakan|budget|anggaran|po\b/i.test(prompt) ||
      (hasBudgetMention && /rencana|buatkan|siapkan|susun|hari|stok/i.test(prompt)) ||
      (/rencana/i.test(prompt) && /hari|stok|barang/i.test(prompt));

    let prebuiltPlan: Awaited<ReturnType<typeof buildPurchasePlan>> | null = null;
    if (looksLikePurchaseIntent) {
      prebuiltPlan = await buildPurchasePlan(parsedBudget, parsedDays);
    }

    const storeSnapshot = {
      ownerName,
      homeRegion,
      totalProducts: allProducts.length,
      criticalStock: critical.map((c) => ({
        name: c.product.name,
        stock: c.product.totalStock,
        unit: c.product.unit,
        coverDays: c.coverDays,
        soldLast7d: c.product.soldLast7d,
      })),
      warningStockCount: warning.length,
      topSelling7Days: topSelling,
      expiringWithin30Days: expiring.slice(0, 6),
      regionalPricesSample: allPrices.slice(0, 6).map((r) => ({
        region: r.regionName,
        commodity: r.commodity,
        price: r.price,
      })),
      planJustCreated: prebuiltPlan?.created
        ? {
            title: prebuiltPlan.title,
            targetDays: parsedDays,
            budgetLimit: prebuiltPlan.budgetLimit,
            spent: prebuiltPlan.spent,
            remainingBudget: Math.max(0, prebuiltPlan.budgetLimit - prebuiltPlan.spent),
            items: prebuiltPlan.basket.map((b) => ({
              name: b.productName,
              qty: b.qty,
              unit: b.unit,
              subtotal: b.subtotal,
            })),
            deferredCount: prebuiltPlan.deferred.length,
          }
        : null,
    };

    const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    const candidateModels = Array.from(
      new Set([
        process.env.GEMINI_MODEL || "gemini-3.5-flash",
        "gemini-3.5-flash-lite",
      ])
    );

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

    if (prebuiltPlan?.created && prebuiltPlan.id && prebuiltPlan.title && prebuiltPlan.summary) {
      createdAction = {
        id: prebuiltPlan.id,
        title: prebuiltPlan.title,
        summary: prebuiltPlan.summary,
        spent: prebuiltPlan.spent,
        budgetLimit: prebuiltPlan.budgetLimit,
        basket: prebuiltPlan.basket,
        deferred: prebuiltPlan.deferred,
      };
    }

    let reply = "";
    let mode = "deterministic_fallback";
    let aiStatus = apiKey ? "not_called" : "missing_api_key";

    if (apiKey) {
      const aiPrompt = `Kamu adalah Warvis, asisten AI toko sembako yang ramah, luwes, dan cerdas untuk ${ownerName} di ${homeRegion}.
Jawab APAPUN pertanyaan pemilik toko secara alami dan tepat sasaran.

Pesan pemilik toko:
"${prompt}"

DATA TOKO NYATA (pakai data ini jika relevan dengan pertanyaan, jangan mengarang angka):
${JSON.stringify(storeSnapshot, null, 2)}

Aturan:
1. Jika pemilik hanya menyapa (misal "halo", "hai", "pagi", "tes"), balas sapaan secara hangat dan tawarkan bantuan singkat — JANGAN langsung memuntahkan daftar stok kritis.
2. Jika pemilik bertanya soal barang terlaris, stok, EXP, promo, harga, atau tips jualan, jawab **langsung ke intinya** (2-4 kalimat natural Bahasa Indonesia). Boleh pakai **teks tebal** seperlunya.
3. Jika "planJustCreated" tidak null, jelaskan ringkas rencana belanja yang baru masuk ke **Surat Antrean** (total, sisa modal, barang) dan ingatkan untuk klik **Setujui**.
4. "reasoningSteps" berisi 2-3 langkah berpikir yang **relevan langsung dengan pesan pemilik**.

Balas HANYA JSON valid:
{
  "reasoningSteps": [{ "title": "string", "detail": "string" }],
  "reply": "string"
}`;

      for (const model of candidateModels) {
        try {
          const geminiRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                contents: [{ role: "user", parts: [{ text: aiPrompt }] }],
                generationConfig: {
                  temperature: 0.5,
                  responseMimeType: "application/json",
                },
              }),
            }
          );

          if (!geminiRes.ok) {
            aiStatus = `${model}_http_${geminiRes.status}`;
            console.warn(`Gemini ${model} returned HTTP ${geminiRes.status}`);
            continue;
          }

          const geminiJson = await geminiRes.json();
          const rawText: string | undefined = geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (!rawText) {
            aiStatus = `${model}_empty_text`;
            continue;
          }

          const cleaned = rawText
            .replace(/^```json\s*/i, "")
            .replace(/^```\s*/i, "")
            .replace(/```$/i, "")
            .trim();

          try {
            const parsedObj = JSON.parse(cleaned) as Record<string, unknown>;
            const maybeReply =
              typeof parsedObj.reply === "string" ? parsedObj.reply.trim() : "";
            if (maybeReply) {
              reply = maybeReply;
              const steps = normalizeGeminiSteps(parsedObj.reasoningSteps);
              timeline.push(
                ...(steps.length > 0
                  ? steps
                  : [
                      {
                        agent: "Memproses pesan",
                        tool: "gemini",
                        status: "selesai",
                        detail: "Menyesuaikan jawaban dengan pertanyaan dan data toko.",
                      },
                    ])
              );
              mode = "gemini_live";
              aiStatus = `${model}_ok`;
              break;
            }
          } catch {
            // Jika Gemini membalas teks biasa (bukan JSON), tetap pakai langsung agar tidak jatuh ke template!
            if (cleaned.length > 0) {
              reply = cleaned;
              timeline.push({
                agent: "Menjawab langsung",
                tool: "gemini",
                status: "selesai",
                detail: "Menjawab langsung sesuai pertanyaan pemilik.",
              });
              mode = "gemini_live";
              aiStatus = `${model}_plain_ok`;
              break;
            }
          }
        } catch (aiErr) {
          aiStatus = `${model}_network_error`;
          console.warn(`Gemini ${model} error:`, aiErr);
        }
      }
    }

    // Fallback ramah & akurat untuk semua tipe pesan (jika Gemini benar-benar sedang tidak bisa diakses)
    if (!reply) {
      const q = prompt.trim().toLowerCase();
      const isGreeting =
        /^(halo|hallo|hai|hi|hey|hello|p|tes|test|permisi|assalamualaikum|selamat\s+(pagi|siang|sore|malam))[\s!.?,]*$/i.test(
          q
        );
      const isThanksOrAck =
        /^(makasih|terima\s*kasih|thanks|thank you|oke|ok|sip|siap|mantap|bagus|noted)[\s!.?,]*$/i.test(
          q
        );
      const isHelpIntent = /bisa apa|bantu apa|fitur|cara pakai|gimana cara|siapa kamu/i.test(q);
      const isExpiryIntent = /exp|expired|kedaluwarsa|kadaluwarsa|basi|promo|diskon/i.test(q);
      const isTopSellingIntent = /laris|terlaris|paling laku|favorit|banyak terjual/i.test(q);
      const isStockIntent = /stok|kritis|habis|kurang|sisa|aman|cek toko|kondisi/i.test(q);

      if (prebuiltPlan) {
        timeline.push(
          {
            agent: "Memahami target belanja",
            tool: "intent",
            status: "selesai",
            detail: `Menangkap modal ${formatRupiah(parsedBudget)} untuk stok ${parsedDays} hari.`,
          },
          {
            agent: "Menghitung kebutuhan stok",
            tool: "stock_cover",
            status: "selesai",
            detail: `Ditemukan ${critical.length} produk kritis dan ${warning.length} waspada dari ${allProducts.length} barang.`,
          },
          {
            agent: "Menyimpan ke Surat Antrean",
            tool: "approval_gate",
            status: prebuiltPlan.created ? "menunggu" : "selesai",
            detail: prebuiltPlan.created
              ? `Usulan "${prebuiltPlan.title}" siap diperiksa pemilik.`
              : "Belum ada item yang cocok dengan batas modal.",
          }
        );

        reply = prebuiltPlan.created
          ? `Siap! Rencana belanja **${parsedDays} hari** dengan batas modal **${formatRupiah(
              parsedBudget
            )}** sudah jadi: total **${formatRupiah(prebuiltPlan.spent)}** untuk **${
              prebuiltPlan.basket.length
            } barang** (${prebuiltPlan.basket.map((b) => b.productName).join(", ")}). Sisa modal **${formatRupiah(
              Math.max(0, parsedBudget - prebuiltPlan.spent)
            )}**. Silakan cek dan klik **Setujui** di **Surat Antrean**.`
          : `Belum ada barang yang perlu di-restock dalam batas modal **${formatRupiah(parsedBudget)}**.`;
      } else if (isGreeting) {
        timeline.push({
          agent: "Menangkap sapaan",
          tool: "chat",
          status: "selesai",
          detail: "Menyapa balik dan menawarkan bantuan yang relevan.",
        });
        reply = `Halo ${ownerName}! Ada yang bisa aku bantu hari ini? Kamu bisa tanya **barang paling laris**, **cek stok kritis**, **cek barang mau EXP**, atau minta **rencana belanja sesuai modal**.`;
      } else if (isThanksOrAck) {
        timeline.push({
          agent: "Merespons pesan",
          tool: "chat",
          status: "selesai",
          detail: "Menutup percakapan dengan singkat dan ramah.",
        });
        reply = "Siap, sama-sama! Kalau butuh bantuan lain soal stok, promo, atau rencana belanja, tinggal tanya aja ya.";
      } else if (isHelpIntent) {
        timeline.push({
          agent: "Menjelaskan fitur",
          tool: "help",
          status: "selesai",
          detail: "Merangkum kemampuan utama Asisten Warvis.",
        });
        reply =
          "Aku bisa bantu beberapa hal buat toko kamu:\n- **Rencana belanja otomatis** sesuai batas modal (mis. *\"saya ada 500rb buatkan rencana 5 hari\"*)\n- **Cek barang paling laris** dan stok yang mulai menipis\n- **Pantau batch mendekati EXP** untuk rekomendasi promo\nSemua usulan perubahan tetap menunggu tombol **Setujui** dari kamu di **Surat Antrean**.";
      } else if (isTopSellingIntent) {
        const top3 = topSelling.slice(0, 3);
        timeline.push(
          {
            agent: "Mengurutkan penjualan 7 hari",
            tool: "sales_rank",
            status: "selesai",
            detail: `Membandingkan penjualan ${allProducts.length} produk.`,
          },
          {
            agent: "Menyiapkan ringkasan terlaris",
            tool: "stock_check",
            status: "selesai",
            detail: `${top3[0]?.name || "Produk teratas"} memimpin dengan ${top3[0]?.soldLast7d ?? 0} ${top3[0]?.unit || "pcs"}.`,
          }
        );

        reply = `Barang paling laris 7 hari terakhir adalah **${top3[0]?.name}** (${top3[0]?.soldLast7d} ${top3[0]?.unit}), disusul **${top3[1]?.name}** (${top3[1]?.soldLast7d} ${top3[1]?.unit}) dan **${top3[2]?.name}** (${top3[2]?.soldLast7d} ${top3[2]?.unit}).`;
      } else if (isExpiryIntent) {
        timeline.push({
          agent: "Mengecek tanggal EXP batch",
          tool: "expiry_check",
          status: "selesai",
          detail: `Menemukan ${expiring.length} batch dengan sisa EXP ≤ 30 hari.`,
        });

        reply =
          expiring.length > 0
            ? `Ada **${expiring.length} batch** yang mendekati kedaluwarsa: ${expiring
                .slice(0, 3)
                .map((e) => `${e.name} (${e.batchCode}, sisa ${e.daysLeft} hari)`)
                .join(", ")}. Cek halaman **Promo & Kedaluwarsa** untuk saran diskon per batch dari AI.`
            : "Semua batch aktif masih aman—belum ada yang mendekati kedaluwarsa dalam 30 hari ke depan.";
      } else if (isStockIntent) {
        timeline.push({
          agent: "Memeriksa stok & cakupan hari",
          tool: "stock_cover",
          status: "selesai",
          detail: `Ditemukan ${critical.length} produk kritis dan ${warning.length} waspada.`,
        });

        reply = `Saat ini ada **${critical.length} produk stok kritis** (${
          critical.map((c) => `${c.product.name} ~${c.coverDays} hr`).join(", ") || "aman semua"
        }) dan **${warning.length} produk waspada**. Mau sekalian kubuatkan rencana belanjanya?`;
      } else {
        timeline.push({
          agent: "Memproses pesan",
          tool: "chat",
          status: "selesai",
          detail: `Menyesuaikan respons untuk "${prompt.slice(0, 50)}"`,
        });

        reply =
          "Aku siap bantu soal operasional toko—coba tanya lebih spesifik ya, misalnya:\n- *\"Barang apa yang paling laris minggu ini?\"*\n- *\"Stok apa yang sudah mau habis?\"*\n- *\"Cek barang yang hampir EXP\"*\n- *\"Saya ada 500rb buatkan rencana belanja 5 hari\"*";
      }
    }

    return NextResponse.json({
      success: true,
      mode,
      aiStatus,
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
