import { NextResponse } from "next/server";
import { db, ensureTables } from "@/db";
import { productBatches, products, auditLog, pendingActions } from "@/db/schema";
import { formatRupiah } from "@/lib/utils";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { requireRole } from "@/lib/auth";

const promoDecideSchema = z.object({
  batchId: z.string().min(1),
  decision: z.enum(["setujui", "ubah", "abaikan"]),
  discountPct: z.number().int().min(1).max(70).optional(),
  minMarginPct: z.number().min(0).max(50).optional(),
  actor: z.string().default("Pemilik Toko"),
});

export async function POST(req: Request) {
  try {
    const auth = await requireRole(["owner"]);
    if (!auth.ok) return auth.response;
    await ensureTables();
    const raw = await req.json();
    const parsed = promoDecideSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: "Input keputusan promo belum valid." }, { status: 400 });
    }

    const { batchId, decision, discountPct, minMarginPct = 5 } = parsed.data;
    const batchScope = and(
      eq(productBatches.id, batchId),
      eq(productBatches.storeId, auth.user.storeId)
    );
    const [batch] = await db.select().from(productBatches).where(batchScope);
    if (!batch) return NextResponse.json({ error: "Batch tidak ditemukan." }, { status: 404 });

    const [prod] = await db
      .select()
      .from(products)
      .where(and(eq(products.id, batch.productId), eq(products.storeId, auth.user.storeId)));
    if (!prod) return NextResponse.json({ error: "Produk tidak ditemukan." }, { status: 404 });

    const now = new Date().toISOString();

    if (decision === "abaikan") {
      await db
        .update(productBatches)
        .set({ status: "diabaikan", promoLabel: "Diabaikan" })
        .where(batchScope);

      await db.insert(auditLog).values({
        id: `al-${Date.now()}`,
        storeId: auth.user.storeId,
        action: `Lewati Promo: ${prod.name} (${batch.batchCode})`,
        actor: auth.user.name,
        actorUserId: auth.user.id,
        actorRole: auth.user.role,
        createdAt: now,
        beforeJson: JSON.stringify({ status: batch.status }),
        afterJson: JSON.stringify({ status: "diabaikan" }),
        decision: "Diabaikan",
      });

      return NextResponse.json({
        success: true,
        message: `Siap, usulan promo ${prod.name} (${batch.batchCode}) dilewati dulu ya.`,
      });
    }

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
      .where(batchScope);

    if (decision === "setujui") {
      const pendings = await db
        .select()
        .from(pendingActions)
        .where(eq(pendingActions.storeId, auth.user.storeId));
      for (const pa of pendings) {
        if (
          pa.gate === "gerbang_3_promo" &&
          pa.status === "menunggu" &&
          pa.payloadJson.includes(batchId)
        ) {
          await db
            .update(pendingActions)
            .set({ status: "disetujui", decidedAt: now, decidedBy: auth.user.id })
            .where(and(eq(pendingActions.id, pa.id), eq(pendingActions.storeId, auth.user.storeId)));
        }
      }
    }

    await db.insert(auditLog).values({
      id: `al-${Date.now()}`,
      storeId: auth.user.storeId,
      action: `${decision === "setujui" ? "Setujui" : "Ubah %"} Promo: ${prod.name} (${batch.batchCode}, -${usePct}%)`,
      actor: auth.user.name,
      actorUserId: auth.user.id,
      actorRole: auth.user.role,
      createdAt: now,
      beforeJson: JSON.stringify({ sellPrice: prod.sellPrice, promoPrice: batch.promoPrice }),
      afterJson: JSON.stringify({
        promoPrice: finalPrice,
        discountPct: usePct,
        marginProtected: adjusted,
      }),
      decision: decision === "setujui" ? "Disetujui" : "Diubah",
    });

    return NextResponse.json({
      success: true,
      finalPrice,
      message:
        decision === "setujui"
          ? `Sip! Promo ${prod.name} (-${usePct}%) sudah aktif. Harga di kasir jadi ${formatRupiah(finalPrice)}${
              adjusted ? ` (ditahan biar untung ${minMarginPct}% tetap aman).` : "."
            }`
          : `Diskon ${prod.name} diganti ke ${usePct}% (${formatRupiah(finalPrice)})${
              adjusted ? ` — disesuaikan batas untung aman ${minMarginPct}%.` : "."
            }`,
    });
  } catch (err) {
    console.error("POST /api/promo/decide error:", err);
    return NextResponse.json({ error: "Belum bisa memperbarui promo." }, { status: 500 });
  }
}
