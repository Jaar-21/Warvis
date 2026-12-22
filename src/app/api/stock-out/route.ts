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
    if (!prod) {
      return NextResponse.json({ error: "Produk tidak ditemukan." }, { status: 404 });
    }

    const batches = await db
      .select()
      .from(productBatches)
      .where(and(eq(productBatches.productId, productId), eq(productBatches.storeId, auth.user.storeId)));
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
        .where(and(eq(productBatches.id, targetBatch.id), eq(productBatches.storeId, auth.user.storeId)));
    }

    const nextStock = Math.max(0, prod.totalStock - qty);
    await db
      .update(products)
      .set({ totalStock: nextStock, updatedAt: now })
      .where(productScope);

    await db.insert(stockMovements).values({
      id: `sm-${Date.now()}`,
      storeId: auth.user.storeId,
      productId,
      productName: prod.name,
      batchId: targetBatch?.id || null,
      type,
      qty: -qty,
      reason,
      actor: auth.user.name,
      status: "selesai",
      createdAt: now,
    });

    await db.insert(auditLog).values({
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

    return NextResponse.json({
      success: true,
      message: `${qty} ${prod.unit} ${prod.name} dicatat keluar (${type}).`,
    });
  } catch (err) {
    console.error("POST /api/stock-out error:", err);
    return NextResponse.json({ error: "Gagal mencatat barang keluar." }, { status: 500 });
  }
}
