import { NextResponse } from "next/server";
import { db, ensureTables } from "@/db";
import {
  products,
  productBatches,
  transactions,
  transactionItems,
  stockMovements,
  cashLedger,
  auditLog,
} from "@/db/schema";
import { daysUntil, formatRupiah } from "@/lib/utils";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { requireRole } from "@/lib/auth";

const checkoutWithBatchSchema = z.object({
  paymentMethod: z.enum(["tunai", "qris", "transfer"]),
  paidAmount: z.number().min(0),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        qty: z.number().int().min(1),
        preferredBatchCode: z.string().min(1).optional(),
      })
    )
    .min(1),
});

export async function POST(req: Request) {
  try {
    const auth = await requireRole(["owner", "employee"]);
    if (!auth.ok) return auth.response;
    await ensureTables();
    const raw = await req.json();
    const parsed = checkoutWithBatchSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Data keranjang belum valid.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { paymentMethod, paidAmount, items } = parsed.data;
    const nowDate = new Date();
    const now = nowDate.toISOString();
    const localDateStamp = new Date(nowDate.getTime() + 8 * 60 * 60 * 1000)
      .toISOString()
      .slice(2, 10)
      .replace(/-/g, "");
    const trxId = `trx-${Date.now()}`;
    const receiptNo = `WRV-${localDateStamp}-${String(Math.floor(Math.random() * 900) + 100)}`;

    let total = 0;
    let discountTotal = 0;
    const lineAllocations: Array<{
      productId: string;
      productName: string;
      batchId: string | null;
      batchCode: string | null;
      qty: number;
      normalPrice: number;
      unitPrice: number;
      promoApplied: boolean;
      subtotal: number;
      newBatchQty: number;
      newProductStock: number;
      selectionMode: string;
    }> = [];

    for (const item of items) {
      const [prod] = await db
        .select()
        .from(products)
        .where(and(eq(products.id, item.productId), eq(products.storeId, auth.user.storeId)));
      if (!prod || !prod.active) {
        return NextResponse.json(
          { error: "Produk tidak ditemukan atau sudah dihapus." },
          { status: 404 }
        );
      }
      const batches = await db
        .select()
        .from(productBatches)
        .where(and(eq(productBatches.productId, item.productId), eq(productBatches.storeId, auth.user.storeId)));

      // Exclude expired / tarik_rak; prioritize cashier-chosen batchCode if provided, otherwise FEFO
      const sellable = batches
        .filter((b) => {
          if (b.qty <= 0 || b.status === "tarik_rak") return false;
          const left = daysUntil(b.expiryDate);
          return left === null || left > 0;
        })
        .sort((a, b) => {
          if (item.preferredBatchCode) {
            if (a.batchCode === item.preferredBatchCode && b.batchCode !== item.preferredBatchCode) return -1;
            if (b.batchCode === item.preferredBatchCode && a.batchCode !== item.preferredBatchCode) return 1;
          }
          if (!a.expiryDate) return 1;
          if (!b.expiryDate) return -1;
          return a.expiryDate.localeCompare(b.expiryDate);
        });

      const available = sellable.reduce((acc, b) => acc + b.qty, 0);
      if (available < item.qty) {
        return NextResponse.json(
          {
            error: `Stok layak jual ${prod.name} tidak cukup (tersedia ${available} ${prod.unit}). Batch lewat EXP diblokir otomatis.`,
          },
          { status: 400 }
        );
      }

      let remaining = item.qty;
      let runningProdStock = prod.totalStock;
      const normalPrice = Math.round(prod.sellPrice);
      for (const batch of sellable) {
        if (remaining <= 0) break;
        const take = Math.min(batch.qty, remaining);
        const promoPriceRounded =
          typeof batch.promoPrice === "number" && batch.promoPrice > 0
            ? Math.round(batch.promoPrice)
            : null;
        const promoApplied =
          batch.status === "promo_aktif" &&
          promoPriceRounded !== null &&
          promoPriceRounded < normalPrice;
        const unitPrice = promoApplied && promoPriceRounded !== null ? promoPriceRounded : normalPrice;
        const subtotal = take * unitPrice;
        if (promoApplied) {
          discountTotal += take * (normalPrice - unitPrice);
        }
        total += subtotal;
        runningProdStock -= take;
        lineAllocations.push({
          productId: prod.id,
          productName: prod.name,
          batchId: batch.id,
          batchCode: batch.batchCode,
          qty: take,
          normalPrice,
          unitPrice,
          promoApplied,
          subtotal,
          newBatchQty: batch.qty - take,
          newProductStock: Math.max(0, runningProdStock),
          selectionMode:
            item.preferredBatchCode && batch.batchCode === item.preferredBatchCode
              ? `Batch ${batch.batchCode}`
              : "FEFO",
        });
        remaining -= take;
      }
    }

    total = Math.round(total);
    discountTotal = Math.round(discountTotal);
    const roundedPaid = Math.round(paidAmount);

    if (paymentMethod === "tunai" && roundedPaid < total) {
      return NextResponse.json(
        {
          error: `Uang tunai (${formatRupiah(roundedPaid)}) kurang dari total belanja (${formatRupiah(total)}).`,
        },
        { status: 400 }
      );
    }

    const effectivePaid = paymentMethod === "tunai" ? roundedPaid : total;
    const changeAmount = Math.max(0, effectivePaid - total);

    await db.insert(transactions).values({
      id: trxId,
      storeId: auth.user.storeId,
      receiptNo,
      createdAt: now,
      total,
      discountTotal,
      paymentMethod,
      paidAmount: effectivePaid,
      changeAmount,
      cashierName: auth.user.name,
      status: "selesai",
    });

    for (let i = 0; i < lineAllocations.length; i++) {
      const a = lineAllocations[i];
      await db.insert(transactionItems).values({
        id: `ti-${Date.now()}-${i}`,
        storeId: auth.user.storeId,
        transactionId: trxId,
        productId: a.productId,
        batchId: a.batchId,
        productName: a.productName,
        qty: a.qty,
        unitPrice: a.unitPrice,
        promoApplied: a.promoApplied,
        subtotal: a.subtotal,
      });

      if (a.batchId) {
        await db
          .update(productBatches)
          .set({
            qty: a.newBatchQty,
            ...(a.newBatchQty === 0 ? { status: "habis" } : {}),
          })
          .where(and(eq(productBatches.id, a.batchId), eq(productBatches.storeId, auth.user.storeId)));
      }

      const [latestProd] = await db
        .select()
        .from(products)
        .where(and(eq(products.id, a.productId), eq(products.storeId, auth.user.storeId)));
      if (latestProd) {
        await db
          .update(products)
          .set({
            totalStock: Math.max(0, latestProd.totalStock - a.qty),
            soldLast7d: latestProd.soldLast7d + a.qty,
            updatedAt: now,
          })
          .where(and(eq(products.id, a.productId), eq(products.storeId, auth.user.storeId)));
      }

      await db.insert(stockMovements).values({
        id: `sm-${Date.now()}-${i}`,
        storeId: auth.user.storeId,
        productId: a.productId,
        productName: a.productName,
        batchId: a.batchId,
        type: "sale",
        qty: -a.qty,
        reason: `Penjualan Kasir ${receiptNo} (${a.selectionMode})`,
        actor: auth.user.name,
        status: "selesai",
        createdAt: now,
      });
    }

    await db.insert(cashLedger).values({
      id: `cl-${Date.now()}`,
      storeId: auth.user.storeId,
      createdAt: now,
      direction: "in",
      amount: total,
      description: `Penjualan ${receiptNo} (${paymentMethod.toUpperCase()})`,
      refType: "transaction",
      refId: trxId,
    });

    await db.insert(auditLog).values({
      id: `al-${Date.now()}`,
      storeId: auth.user.storeId,
      action: `Transaksi Kasir ${receiptNo}`,
      actor: auth.user.name,
      actorUserId: auth.user.id,
      actorRole: auth.user.role,
      createdAt: now,
      beforeJson: null,
      afterJson: JSON.stringify({ total, paymentMethod, itemsCount: lineAllocations.length }),
      decision: "Tercatat",
    });

    return NextResponse.json({
      success: true,
      transaction: {
        id: trxId,
        receiptNo,
        createdAt: now,
        total,
        discountTotal,
        paymentMethod,
        paidAmount: effectivePaid,
        changeAmount,
        items: lineAllocations,
      },
    });
  } catch (err) {
    console.error("POST /api/kasir/checkout error:", err);
    return NextResponse.json({ error: "Belum bisa menyelesaikan transaksi kasir." }, { status: 500 });
  }
}
