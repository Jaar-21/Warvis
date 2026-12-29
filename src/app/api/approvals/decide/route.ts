import { NextResponse } from "next/server";
import { db, ensureTables } from "@/db";
import {
  pendingActions,
  products,
  productBatches,
  purchaseOrders,
  poItems,
  cashLedger,
  auditLog,
} from "@/db/schema";
import { approveActionSchema } from "@/lib/validation";
import { formatRupiah } from "@/lib/utils";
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
      return NextResponse.json(
        { error: "Input persetujuan tidak valid." },
        { status: 400 }
      );
    }

    const { actionId, decision, scheduledDate } = parsed.data;
    const now = new Date().toISOString();
    const actionScope = and(
      eq(pendingActions.id, actionId),
      eq(pendingActions.storeId, auth.user.storeId)
    );

    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(pendingActions)
        .where(actionScope);

      if (!existing) {
        return { kind: "not_found" as const };
      }

      // Kunci atomik: hanya ubah status jika masih "menunggu"
      const [claimed] = await tx
        .update(pendingActions)
        .set({ status: decision, decidedAt: now, decidedBy: auth.user.id })
        .where(and(actionScope, eq(pendingActions.status, "menunggu")))
        .returning();

      if (!claimed) {
        return { kind: "idempotent" as const, action: existing };
      }

      const payload = JSON.parse(claimed.payloadJson || "{}");
      let deferredCash = false;
      let auditBefore: Record<string, unknown> = { status: "menunggu", gate: claimed.gate };
      let auditAfter: Record<string, unknown> = { status: decision, payload };

      if (claimed.gate === "gerbang_4_harga" && payload.productId) {
        const newPrice = Number(payload.newSellPrice);
        const oldPrice = Number(payload.oldSellPrice ?? 0);
        auditBefore = {
          status: "menunggu",
          gate: claimed.gate,
          productName: String(payload.productName || ""),
          sellPrice: oldPrice,
        };
        auditAfter = {
          status: decision,
          productName: String(payload.productName || ""),
          ...(decision === "disetujui"
            ? { sellPrice: Math.round(newPrice) }
            : { proposedSellPrice: Math.round(newPrice) }),
        };
      }

      if (decision === "disetujui") {
        if (claimed.gate === "gerbang_4_harga" && payload.productId) {
          const newPrice = Number(payload.newSellPrice);
          if (!Number.isFinite(newPrice) || newPrice < 100 || newPrice > 50_000_000) {
            throw new Error("Harga baru tidak valid.");
          }
          await tx
            .update(products)
            .set({ sellPrice: Math.round(newPrice), updatedAt: now })
            .where(
              and(
                eq(products.id, String(payload.productId)),
                eq(products.storeId, auth.user.storeId)
              )
            );
        }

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
            .where(
              and(
                eq(productBatches.id, String(payload.batchId)),
                eq(productBatches.storeId, auth.user.storeId)
              )
            );
        }

        if (claimed.gate === "gerbang_1_belanja") {
          const totalAmount = Math.round(Number(payload.totalAmount || 0));
          const chosenDate =
            scheduledDate ||
            (typeof payload.suggestedDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(payload.suggestedDate)
              ? payload.suggestedDate
              : now.slice(0, 10));

          if (totalAmount > 0) {
            const ledgerRows = await tx
              .select({ direction: cashLedger.direction, amount: cashLedger.amount })
              .from(cashLedger)
              .where(eq(cashLedger.storeId, auth.user.storeId));
            const currentBalance = ledgerRows.reduce(
              (sum, row) => sum + (row.direction === "in" ? row.amount : -row.amount),
              0
            );
            if (totalAmount > currentBalance) {
              throw new Error(
                `INSUFFICIENT_CASH:${currentBalance}:${totalAmount}`
              );
            }
          }

          const poId = `po-${Date.now()}`;
          const poNumber = `PO-${now.slice(2, 10).replace(/-/g, "")}-${
            Math.floor(Math.random() * 90) + 10
          }`;
          const isFutureSchedule = chosenDate > now.slice(0, 10);
          deferredCash = isFutureSchedule;

          await tx.insert(purchaseOrders).values({
            id: poId,
            storeId: auth.user.storeId,
            poNumber,
            supplierName: String(payload.supplierName || "Supplier Pilihan"),
            status: "terjadwal",
            budgetLimit: Number(payload.budgetLimit || totalAmount),
            totalAmount,
            note: claimed.summary,
            createdAt: `${chosenDate}T09:00:00.000Z`,
          });

          const poList = Array.isArray(payload.items) ? payload.items : [];
          for (let i = 0; i < poList.length; i++) {
            const it = poList[i];
            await tx.insert(poItems).values({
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

          // Deduct cash only when executed today/past; future scheduled POs reserve without draining cash.
          if (totalAmount > 0 && !isFutureSchedule) {
            await tx.insert(cashLedger).values({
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

      await tx.insert(auditLog).values({
        id: `al-${Date.now()}`,
        storeId: auth.user.storeId,
        action: `${decision === "disetujui" ? "Setujui" : "Tolak"}: ${claimed.title}`,
        actor: auth.user.name,
        actorUserId: auth.user.id,
        actorRole: auth.user.role,
        createdAt: now,
        beforeJson: JSON.stringify(auditBefore),
        afterJson: JSON.stringify(auditAfter),
        decision: decision === "disetujui" ? "Disetujui" : "Ditolak",
      });

      return { kind: "ok" as const, action: claimed, deferredCash };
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
          ? result.deferredCash
            ? `Usulan "${result.action.title}" dijadwalkan ke Kalender Belanja (kas belum dipotong sebelum PO dilaksanakan).`
            : `Usulan "${result.action.title}" disetujui dan tercatat ke Ledger.`
          : `Usulan "${result.action.title}" ditolak.`,
    });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("INSUFFICIENT_CASH:")) {
      const [, balRaw, needRaw] = err.message.split(":");
      return NextResponse.json(
        {
          error: `Saldo kas saat ini (${formatRupiah(Number(balRaw))}) belum cukup untuk menyetujui rencana belanja ${formatRupiah(Number(needRaw))}.`,
        },
        { status: 400 }
      );
    }
    console.error("POST /api/approvals/decide error:", err);
    return NextResponse.json(
      { error: "Gagal memproses persetujuan." },
      { status: 500 }
    );
  }
}
