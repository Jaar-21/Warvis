import { NextResponse } from "next/server";
import { db, ensureTables } from "@/db";
import {
  pendingActions,
  productBatches,
  purchaseOrders,
  poItems,
  cashLedger,
  auditLog,
} from "@/db/schema";
import { approveActionSchema } from "@/lib/validation";
import { and, eq } from "drizzle-orm";

export async function POST(req: Request) {
  try {
    await ensureTables();
    const raw = await req.json();
    const parsed = approveActionSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Input persetujuan tidak valid." },
        { status: 400 }
      );
    }

    const { actionId, decision, actor } = parsed.data;
    const now = new Date().toISOString();

    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(pendingActions)
        .where(eq(pendingActions.id, actionId));

      if (!existing) {
        return { kind: "not_found" as const };
      }

      // Kunci atomik: hanya ubah status jika masih "menunggu"
      const [claimed] = await tx
        .update(pendingActions)
        .set({ status: decision, decidedAt: now, decidedBy: actor })
        .where(
          and(
            eq(pendingActions.id, actionId),
            eq(pendingActions.status, "menunggu")
          )
        )
        .returning();

      if (!claimed) {
        return { kind: "idempotent" as const, action: existing };
      }

      const payload = JSON.parse(claimed.payloadJson || "{}");

      if (decision === "disetujui") {
        if (claimed.gate === "gerbang_3_promo" && payload.batchId) {
          await tx
            .update(productBatches)
            .set({
              promoPrice: Number(payload.promoPrice),
              promoLabel: String(
                payload.label || `Promo -${payload.discountPct}%`
              ),
              status: "promo_aktif",
            })
            .where(eq(productBatches.id, String(payload.batchId)));
        }

        if (claimed.gate === "gerbang_1_belanja") {
          const poId = `po-${Date.now()}`;
          const poNumber = `PO-${now.slice(2, 10).replace(/-/g, "")}-${
            Math.floor(Math.random() * 90) + 10
          }`;
          const totalAmount = Number(payload.totalAmount || 0);

          await tx.insert(purchaseOrders).values({
            id: poId,
            poNumber,
            supplierName: String(payload.supplierName || "Supplier Pilihan"),
            status: "dikirim",
            budgetLimit: Number(payload.budgetLimit || totalAmount),
            totalAmount,
            note: claimed.summary,
            createdAt: now,
          });

          const poList = Array.isArray(payload.items) ? payload.items : [];
          for (let i = 0; i < poList.length; i++) {
            const it = poList[i];
            await tx.insert(poItems).values({
              id: `poi-${Date.now()}-${i}`,
              poId,
              productId: it.productId || null,
              productName: String(it.productName || "Barang"),
              qty: Number(it.qty || 1),
              unit: String(it.unit || "pcs"),
              estPrice: Number(it.estPrice || 0),
            });
          }

          if (totalAmount > 0) {
            await tx.insert(cashLedger).values({
              id: `cl-${Date.now()}`,
              createdAt: now,
              direction: "out",
              amount: totalAmount,
              description: `Rencana Belanja Disetujui (${poNumber})`,
              refType: "po",
              refId: poId,
            });
          }
        }
      }

      await tx.insert(auditLog).values({
        id: `al-${Date.now()}`,
        action: `${decision === "disetujui" ? "Setujui" : "Tolak"}: ${claimed.title}`,
        actor: `${actor} (Approval Gate)`,
        createdAt: now,
        beforeJson: JSON.stringify({ status: "menunggu", gate: claimed.gate }),
        afterJson: JSON.stringify({ status: decision, payload }),
        decision: decision === "disetujui" ? "Disetujui" : "Ditolak",
      });

      return { kind: "ok" as const, action: claimed };
    });

    if (result.kind === "not_found") {
      return NextResponse.json(
        { error: "Usulan tidak ditemukan." },
        { status: 404 }
      );
    }

    if (result.kind === "idempotent") {
      return NextResponse.json({
        success: true,
        idempotent: true,
        message: `Usulan ini sudah berstatus "${result.action.status}". Tidak ada pencatatan ganda.`,
        action: result.action,
      });
    }

    return NextResponse.json({
      success: true,
      decision,
      message:
        decision === "disetujui"
          ? `Usulan "${result.action.title}" disetujui dan tercatat ke Ledger.`
          : `Usulan "${result.action.title}" ditolak.`,
    });
  } catch (err) {
    console.error("POST /api/approvals/decide error:", err);
    return NextResponse.json(
      { error: "Gagal memproses persetujuan." },
      { status: 500 }
    );
  }
}
