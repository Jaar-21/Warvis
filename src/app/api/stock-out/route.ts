import { NextResponse } from "next/server";
import { db, ensureTables } from "@/db";
import { products, productBatches, stockMovements, auditLog } from "@/db/schema";
import { stockOutSchema } from "@/lib/validation";
import { and, eq } from "drizzle-orm";
import { requireRole } from "@/lib/auth";

export async function POST(req: Request) {
  try {
    const auth = await requireRole(["owner", "employee"]);
    if (!auth.ok) return auth.response;
    await ensureTables();
    const raw = await req.json();
    const parsed = stockOutSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: "Input barang keluar tidak valid." }, { status: 400 });
    }

    const { productId, batchId, type, qty, reason } = parsed.data;
    const now = new Date().toISOString();

    const productScope = and(eq(products.id, productId), eq(products.storeId, auth.user.storeId));
    const [prod] = await db.select().from(products).where(productScope);
    if (!prod || !prod.active) {
      return NextResponse.json({ error: "Produk tidak ditemukan atau sudah dihapus." }, { status: 404 });
    }

    const batches = await db
      .select()
      .from(productBatches)
      .where(and(eq(productBatches.productId, productId), eq(productBatches.storeId, auth.user.storeId)));

    if (batchId) {
      const targetBatch = batches.find((b) => b.id === batchId);
      if (!targetBatch) {
        return NextResponse.json({ error: "Batch produk tidak ditemukan." }, { status: 404 });
      }
      if (targetBatch.qty <= 0) {
        return NextResponse.json(
          { error: `Stok batch sudah habis (0 ${prod.unit}).` },
          { status: 400 }
        );
      }
      if (qty > targetBatch.qty) {
        return NextResponse.json(
          {
            error: `Jumlah keluar (${qty} ${prod.unit}) melebihi stok batch (${targetBatch.qty} ${prod.unit}).`,
          },
          { status: 400 }
        );
      }
    } else if (qty > prod.totalStock) {
      return NextResponse.json(
        {
          error: `Jumlah keluar (${qty} ${prod.unit}) melebihi stok tersedia (${prod.totalStock} ${prod.unit}).`,
        },
        { status: 400 }
      );
    }

    const nextStock = Math.max(0, prod.totalStock - qty);
    let recordedBatchId: string | null = null;

    await db.transaction(async (tx) => {
      if (batchId) {
        const targetBatch = batches.find((b) => b.id === batchId)!;
        recordedBatchId = targetBatch.id;
        const nextBatchQty = targetBatch.qty - qty;
        await tx
          .update(productBatches)
          .set({
            qty: nextBatchQty,
            ...(nextBatchQty === 0 ? { status: "habis" } : {}),
          })
          .where(and(eq(productBatches.id, targetBatch.id), eq(productBatches.storeId, auth.user.storeId)));
      } else {
        const activeBatches = [...batches]
          .filter((b) => b.qty > 0)
          .sort((a, b) => (a.expiryDate || "9999").localeCompare(b.expiryDate || "9999"));
        let remaining = qty;
        for (const b of activeBatches) {
          if (remaining <= 0) break;
          const take = Math.min(b.qty, remaining);
          if (!recordedBatchId) recordedBatchId = b.id;
          const nextBatchQty = b.qty - take;
          await tx
            .update(productBatches)
            .set({
              qty: nextBatchQty,
              ...(nextBatchQty === 0 ? { status: "habis" } : {}),
            })
            .where(and(eq(productBatches.id, b.id), eq(productBatches.storeId, auth.user.storeId)));
          remaining -= take;
        }
      }

      await tx
        .update(products)
        .set({ totalStock: nextStock, updatedAt: now })
        .where(productScope);

      await tx.insert(stockMovements).values({
        id: `sm-${Date.now()}`,
        storeId: auth.user.storeId,
        productId,
        productName: prod.name,
        batchId: recordedBatchId,
        type,
        qty: -qty,
        reason,
        actor: auth.user.name,
        status: "selesai",
        createdAt: now,
      });

      await tx.insert(auditLog).values({
        id: `al-${Date.now()}`,
        storeId: auth.user.storeId,
        action: `Barang Keluar (${type}): ${prod.name}`,
        actor: auth.user.name,
        actorUserId: auth.user.id,
        actorRole: auth.user.role,
        createdAt: now,
        beforeJson: JSON.stringify({ stock: prod.totalStock }),
        afterJson: JSON.stringify({ stock: nextStock, qtyRemoved: qty, reason }),
        decision: "Tercatat",
      });
    });

    return NextResponse.json({
      success: true,
      message: `${qty} ${prod.unit} ${prod.name} dicatat keluar (${type}).`,
    });
  } catch (err) {
    console.error("POST /api/stock-out error:", err);
    return NextResponse.json({ error: "Gagal mencatat barang keluar." }, { status: 500 });
  }
}
