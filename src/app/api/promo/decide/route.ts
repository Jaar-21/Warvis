import { NextResponse } from "next/server";
import { db, ensureTables } from "@/db";
import { productBatches, products, auditLog, pendingActions } from "@/db/schema";
import { calculatePromoProposal, formatRupiah } from "@/lib/utils";
import { eq } from "drizzle-orm";
import { z } from "zod";

const promoDecideSchema = z.object({
  batchId: z.string().min(1),
  decision: z.enum(["setujui", "ubah", "abaikan"]),
  discountPct: z.number().int().min(1).max(70).optional(),
  actor: z.string().default("Pak Budi"),
});

export async function POST(req: Request) {
  try {
    await ensureTables();
    const raw = await req.json();
    const parsed = promoDecideSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: "Input keputusan promo tidak valid." }, { status: 400 });
    }

    const { batchId, decision, discountPct, actor } = parsed.data;
    const [batch] = await db.select().from(productBatches).where(eq(productBatches.id, batchId));
    if (!batch) return NextResponse.json({ error: "Batch tidak ditemukan." }, { status: 404 });

    const [prod] = await db.select().from(products).where(eq(products.id, batch.productId));
    if (!prod) return NextResponse.json({ error: "Produk tidak ditemukan." }, { status: 404 });

    const now = new Date().toISOString();

    if (decision === "abaikan") {
      await db
        .update(productBatches)
        .set({ status: "diabaikan", promoLabel: "Diabaikan" })
        .where(eq(productBatches.id, batchId));

      await db.insert(auditLog).values({
        id: `al-${Date.now()}`,
        action: `Abaikan Promo: ${prod.name} (${batch.batchCode})`,
        actor: `${actor} (Gerbang 3)`,
        createdAt: now,
        beforeJson: JSON.stringify({ status: batch.status }),
        afterJson: JSON.stringify({ status: "diabaikan" }),
        decision: "Diabaikan",
      });

      return NextResponse.json({
        success: true,
        message: `Usulan promo untuk ${prod.name} diabaikan.`,
      });
    }

    // Calculate discount price with minimum margin protection (5%)
    const minMarginPct = 5;
    const usePct = discountPct ?? 15;
    const rawDiscounted = prod.sellPrice * (1 - usePct / 100);
    const floorPrice = prod.hpp * (1 + minMarginPct / 100);
    const finalPrice = Math.round(Math.max(rawDiscounted, floorPrice));
    const adjusted = rawDiscounted < floorPrice;

    await db
      .update(productBatches)
      .set({
        promoPrice: finalPrice,
        promoLabel: `Promo -${usePct}%`,
        status: decision === "setujui" ? "promo_aktif" : "promo",
      })
      .where(eq(productBatches.id, batchId));

    // Sync matching pending action if any
    if (decision === "setujui") {
      const pendings = await db.select().from(pendingActions);
      for (const pa of pendings) {
        if (pa.gate === "gerbang_3_promo" && pa.status === "menunggu" && pa.payloadJson.includes(batchId)) {
          await db
            .update(pendingActions)
            .set({ status: "disetujui", decidedAt: now, decidedBy: actor })
            .where(eq(pendingActions.id, pa.id));
        }
      }
    }

    await db.insert(auditLog).values({
      id: `al-${Date.now()}`,
      action: `${decision === "setujui" ? "Setujui" : "Ubah %"} Promo: ${prod.name} (-${usePct}%)`,
      actor: `${actor} (Gerbang 3)`,
      createdAt: now,
      beforeJson: JSON.stringify({ sellPrice: prod.sellPrice, promoPrice: batch.promoPrice }),
      afterJson: JSON.stringify({ promoPrice: finalPrice, discountPct: usePct, marginProtected: adjusted }),
      decision: decision === "setujui" ? "Disetujui" : "Diubah",
    });

    // Helper check imported cleanly
    void calculatePromoProposal;

    return NextResponse.json({
      success: true,
      finalPrice,
      message:
        decision === "setujui"
          ? `Promo ${prod.name} (-${usePct}%) disetujui! Harga kasir kini ${formatRupiah(finalPrice)}${adjusted ? " (dijaga batas margin 5%)." : "."}`
          : `Diskon ${prod.name} diubah ke ${usePct}% (${formatRupiah(finalPrice)})${adjusted ? " — disesuaikan margin aman 5%." : "."}`,
    });
  } catch (err) {
    console.error("POST /api/promo/decide error:", err);
    return NextResponse.json({ error: "Gagal memperbarui promo." }, { status: 500 });
  }
}
