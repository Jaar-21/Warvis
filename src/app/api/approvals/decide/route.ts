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
import { requireRole } from "@/lib/auth";

export async function POST(req: Request) {
  try {
    const auth = await requireRole(["owner"]);
    if (!auth.ok) return auth.response;
    await ensureTables();
    const raw = await req.json();
    const parsed = approveActionSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: "Input persetujuan tidak valid." }, { status: 400 });
    }

    const { actionId, decision } = parsed.data;
    const actionScope = and(
      eq(pendingActions.id, actionId),
      eq(pendingActions.storeId, auth.user.storeId)
    );
    const [action] = await db.select().from(pendingActions).where(actionScope);
    if (!action) {
      return NextResponse.json({ error: "Usulan tidak ditemukan." }, { status: 404 });
    }

    // Idempotency guard: never double-commit an already decided pending_action
    if (action.status !== "menunggu") {
      return NextResponse.json({
        success: true,
        idempotent: true,
        message: `Usulan ini sudah berstatus "${action.status}". Tidak ada pencatatan ganda.`,
        action,
      });
    }

    const now = new Date().toISOString();
    const payload = JSON.parse(action.payloadJson || "{}");

    await db
      .update(pendingActions)
      .set({ status: decision, decidedAt: now, decidedBy: auth.user.id })
      .where(actionScope);

    if (decision === "disetujui") {
      if (action.gate === "gerbang_3_promo" && payload.batchId) {
        await db
          .update(productBatches)
          .set({
            promoPrice: Number(payload.promoPrice),
            promoLabel: String(payload.label || `Promo -${payload.discountPct}%`),
            status: "promo_aktif",
          })
          .where(and(
            eq(productBatches.id, String(payload.batchId)),
            eq(productBatches.storeId, auth.user.storeId)
          ));
      }

      if (action.gate === "gerbang_1_belanja") {
        const poId = `po-${Date.now()}`;
        const poNumber = `PO-${now.slice(2, 10).replace(/-/g, "")}-${Math.floor(Math.random() * 90) + 10}`;
        const totalAmount = Number(payload.totalAmount || 0);
        await db.insert(purchaseOrders).values({
          id: poId,
          storeId: auth.user.storeId,
          poNumber,
          supplierName: String(payload.supplierName || "Supplier Pilihan"),
          status: "dikirim",
          budgetLimit: Number(payload.budgetLimit || totalAmount),
          totalAmount,
          note: action.summary,
          createdAt: now,
        });

        const poList = Array.isArray(payload.items) ? payload.items : [];
        for (let i = 0; i < poList.length; i++) {
          const it = poList[i];
          await db.insert(poItems).values({
            id: `poi-${Date.now()}-${i}`,
            storeId: auth.user.storeId,
            poId,
            productId: it.productId || null,
            productName: String(it.productName || "Barang"),
            qty: Number(it.qty || 1),
            unit: String(it.unit || "pcs"),
            estPrice: Number(it.estPrice || 0),
          });
        }

        if (totalAmount > 0) {
          await db.insert(cashLedger).values({
            id: `cl-${Date.now()}`,
            storeId: auth.user.storeId,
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

    await db.insert(auditLog).values({
      id: `al-${Date.now()}`,
      storeId: auth.user.storeId,
      action: `${decision === "disetujui" ? "Setujui" : "Tolak"}: ${action.title}`,
      actor: auth.user.name,
      actorUserId: auth.user.id,
      actorRole: auth.user.role,
      createdAt: now,
      beforeJson: JSON.stringify({ status: "menunggu", gate: action.gate }),
      afterJson: JSON.stringify({ status: decision, payload }),
      decision: decision === "disetujui" ? "Disetujui" : "Ditolak",
    });

    return NextResponse.json({
      success: true,
      decision,
      message:
        decision === "disetujui"
          ? `Usulan "${action.title}" disetujui dan tercatat ke Ledger.`
          : `Usulan "${action.title}" ditolak.`,
    });
  } catch (err) {
    console.error("POST /api/approvals/decide error:", err);
    return NextResponse.json({ error: "Gagal memproses persetujuan." }, { status: 500 });
  }
}
