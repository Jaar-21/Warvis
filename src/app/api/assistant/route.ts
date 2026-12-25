import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, ensureTables } from "@/db";
import {
  products,
  productBatches,
  storeSettings,
  cashLedger,
  pendingActions,
  auditLog,
} from "@/db/schema";
import { requireRole } from "@/lib/auth";

const MAX_PG_INT = 2_000_000_000;
const DEFAULT_MAX_BUDGET = 5_000_000;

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

function formatRp(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString("id-ID")}`;
}

function parseRupiahAmount(text: string): number | null {
  const lower = text.toLowerCase();

  // Tangkap nominal dengan satuan: miliar/milyar/m, juta/jt, ribu/rb/k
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

  // Tangkap nominal angka penuh, misal: Rp 1.000.000 atau 500000
  const plainMatch = lower.match(/(?:rp\.?\s*)?(\d{1,3}(?:\.\d{3})+|\d{5,10})\b/);
  if (plainMatch) {
    const clean = Number.parseInt(plainMatch[1].replace(/\./g, ""), 10);
    if (Number.isFinite(clean) && clean >= 10_000) {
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

function isBudgetUpdateIntent(text: string): boolean {
  const lower = text.toLowerCase();
  const hasAction =
    /(ubah|ganti|set|atur|naikin|naikkan|turunin|turunkan|update|simpan)/.test(lower);
  const hasTarget =
    /(batas|limit|maksimal|maks|plafon|budget|modal).*(belanja|kulakan|ai|restock)?/.test(
      lower
    );
  return hasAction && hasTarget && parseRupiahAmount(text) !== null;
}

function isPurchasePlanIntent(text: string): boolean {
  const lower = text.toLowerCase();
  if (isBudgetUpdateIntent(text)) return false;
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
  wantUpdateBudget: boolean;
  requestedBudget: number | null;
  days: number;
  maxPurchaseBudget: number;
  hasCashData: boolean;
}): string[] {
  const steps: string[] = [];
  const shortQ =
    params.query.length > 48 ? `${params.query.slice(0, 48)}...` : params.query;

  steps.push(`Memahami maksud pertanyaan: "${shortQ}"`);

  if (params.wantUpdateBudget && params.requestedBudget) {
    steps.push(
      `Mendeteksi permintaan ubah batas belanja menjadi ${formatRp(params.requestedBudget)}`
    );
    steps.push("Memvalidasi hak akses pemilik dan menyimpan ke pengaturan toko");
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

async function callGemini(systemPrompt: string, userPrompt: string): Promise<{
  text: string | null;
  modelUsed: string | null;
}> {
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!apiKey) return { text: null, modelUsed: null };

  const primaryModel = process.env.GEMINI_MODEL || "gemini-3.5-flash";
  const models =
    primaryModel === "gemini-3.5-flash-lite"
      ? ["gemini-3.5-flash-lite", "gemini-3.5-flash"]
      : [primaryModel, "gemini-3.5-flash-lite"];

  for (const model of models) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12_000);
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
              temperature: 0.55,
              maxOutputTokens: 700,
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
    const wantUpdateBudget = isBudgetUpdateIntent(userMessage);
    const wantPlan = isPurchasePlanIntent(userMessage);

    // 1. Jika user minta ubah batas belanja maksimal AI lewat chat (ide Fahriel)
    if (wantUpdateBudget && requestedBudget !== null) {
      const thinkingSteps = buildThinkingSteps({
        query: userMessage,
        wantPlan: false,
        wantUpdateBudget: true,
        requestedBudget,
        days,
        maxPurchaseBudget,
        hasCashData: false,
      });

      if (auth.user.role !== "owner") {
        return NextResponse.json({
          reply: `Maaf, hanya pemilik toko (${ownerName}) yang bisa mengubah **Batas Belanja Maksimal AI**. Saat ini batas toko masih **${formatRp(
            maxPurchaseBudget
          )}**.`,
          thinkingSteps,
          usedAi: false,
          maxPurchaseBudget,
        });
      }

      const now = new Date().toISOString();
      await db
        .update(storeSettings)
        .set({ maxPurchaseBudget: requestedBudget, updatedAt: now })
        .where(eq(storeSettings.storeId, storeId));

      await db.insert(auditLog).values({
        id: `al-${Date.now()}`,
        storeId,
        action: "Ubah Batas Belanja Maksimal AI (via Chat)",
        actor: auth.user.name,
        actorUserId: auth.user.id,
        actorRole: auth.user.role,
        createdAt: now,
        beforeJson: JSON.stringify({ maxPurchaseBudget }),
        afterJson: JSON.stringify({ maxPurchaseBudget: requestedBudget }),
        decision: "disetujui",
      });

      return NextResponse.json({
        reply: `Siap! **Batas Belanja Maksimal AI** untuk ${storeName} sudah saya ubah dari **${formatRp(
          maxPurchaseBudget
        )}** menjadi **${formatRp(
          requestedBudget
        )}** (juga otomatis tersinkron ke halaman Pengaturan).`,
        thinkingSteps,
        usedAi: false,
        maxPurchaseBudget: requestedBudget,
      });
    }

    // 2. Ambil snapshot data toko (read-only) per storeId
    const [storeProducts, storeBatches, ledgerRows] = await Promise.all([
      db.select().from(products).where(eq(products.storeId, storeId)),
      db.select().from(productBatches).where(eq(productBatches.storeId, storeId)),
      db.select().from(cashLedger).where(eq(cashLedger.storeId, storeId)),
    ]);

    // Layer 2 (Fajar): Hitung saldo kas asli dari cash_ledger
    const hasCashData = ledgerRows.length > 0;
    const cashBalance = ledgerRows.reduce((sum, row) => {
      return row.direction === "in" ? sum + row.amount : sum - row.amount;
    }, 0);

    // Hitung stok kritis, waspada, terlaris, dan batch mendekati EXP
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

    // Layer 1 & 3: Guardrail modal & rencana belanja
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
      wantUpdateBudget: false,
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
- Kalau ada peringatan di guardrail.warnings, sampaikan dengan jujur dan beri saran praktis (misalnya: beli sesuai kebutuhan ${days} hari saja, alokasikan sisa modal untuk kas/produk baru, atau ubah Batas Belanja Maksimal AI lewat Pengaturan / chat).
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

    // Fallback natural kalau API Gemini sedang lambat/tidak tersedia
    let reply = ai.text;
    if (!reply) {
      const lower = userMessage.toLowerCase();
      if (/^(halo|hai|hi|hello|pagi|siang|sore|malam|woi|tes|test)\b/.test(lower)) {
        reply = `Halo, ${auth.user.name}! Ada yang bisa Warvis bantu untuk ${storeName} hari ini? Mau cek stok kritis, barang terlaris, atau bikin rencana belanja?`;
      } else if (/(terima kasih|makasih|thanks|sip|oke|ok)\b/.test(lower)) {
        reply = `Sama-sama, ${auth.user.name}! Kalau butuh bantuan cek stok atau atur modal belanja lagi, tinggal bilang ya.`;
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
        }. Mau saya susunkan rencana belanja atau cek barang tertentu?`;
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
