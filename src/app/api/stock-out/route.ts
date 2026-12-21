import { NextResponse } from "next/server";
import { db, ensureTables } from "@/db";
import { products, productBatches, stockMovements, auditLog } from "@/db/schema";
import { stockOutSchema } from "@/lib/validation";
import { eq } from "drizzle-orm";

export async function POST(req: Request) {
  try {
    await ensureTables();
    const raw = await req.json();
    const parsed = stockOutSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: "Input barang keluar tidak valid." }, { status: 400 });
    }

    const { productId, batchId, type, qty, reason, actor } = parsed.data;
    const now = new Date().toISOString();

    const [prod] = await db.select().from(products).where(eq(products.id, productId));
    if (!prod) {
      return NextResponse.json({ error: "Produk tidak ditemukan." }, { status: 404 });
    }

    const batches = await db
      .select()
      .from(productBatches)
      .where(eq(productBatches.productId, productId));
    const targetBatch = batchId
      ? batches.find((b) => b.id === batchId)
      : batches.find((b) => b.qty > 0);

    if (targetBatch) {
      const nextBatchQty = Math.max(0, targetBatch.qty - qty);
      await db
        .update(productBatches)
        .set({
          qty: nextBatchQty,
          ...(nextBatchQty === 0 ? { status: "habis" } : {}),
        })
        .where(eq(productBatches.id, targetBatch.id));
    }

    const nextStock = Math.max(0, prod.totalStock - qty);
    await db
      .update(products)
      .set({ totalStock: nextStock, updatedAt: now })
      .where(eq(products.id, productId));

    await db.insert(stockMovements).values({
      id: `sm-${Date.now()}`,
      productId,
      productName: prod.name,
      batchId: targetBatch?.id || null,
      type,
      qty: -qty,
      reason,
      actor,
      status: "selesai",
      createdAt: now,
    });

    await db.insert(auditLog).values({
      id: `al-${Date.now()}`,
      action: `Barang Keluar (${type}): ${prod.name}`,
      actor,
      createdAt: now,
      beforeJson: JSON.stringify({ stock: prod.totalStock }),
      afterJson: JSON.stringify({ stock: nextStock, qtyRemoved: qty, reason }),
      decision: "Tercatat",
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
