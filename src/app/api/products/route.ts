import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, ensureTables } from "@/db";
import { products, productBatches, stockMovements, auditLog } from "@/db/schema";
import { requireRole } from "@/lib/auth";

const addProductSchema = z.object({
  name: z.string().min(2),
  brand: z.string().optional(),
  category: z.string().min(2),
  unit: z.string().min(1),
  sellPrice: z.number().int().min(100),
  hpp: z.number().int().min(100),
  initialStock: z.number().int().min(0).default(0),
  minStock: z.number().int().min(1).default(5),
  expiryDate: z.string().optional(),
  barcode: z.string().optional(),
});

const editPriceSchema = z.object({
  id: z.string().min(1),
  sellPrice: z.number().int().min(100),
  minStock: z.number().int().min(0).optional(),
  actor: z.string().default("Pemilik"),
});

export async function POST(req: Request) {
  try {
    const auth = await requireRole(["owner"]);
    if (!auth.ok) return auth.response;
    await ensureTables();
    const raw = await req.json();
    const parsed = addProductSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Data barang baru tidak valid." },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const now = new Date().toISOString();
    const id = `prd-${Date.now()}`;
    const sku =
      d.name.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() +
      "-" +
      String(Math.floor(Math.random() * 900) + 100);

    await db.insert(products).values({
      id,
      storeId: auth.user.storeId,
      name: d.name,
      brand: d.brand || "Umum",
      sku,
      barcode: d.barcode || null,
      category: d.category,
      unit: d.unit,
      packSize: 1,
      sellPrice: d.sellPrice,
      hpp: d.hpp,
      totalStock: d.initialStock,
      minStock: d.minStock,
      soldLast7d: 0,
      active: true,
      updatedAt: now,
    });

    if (d.initialStock > 0) {
      const batchId = `b-${Date.now()}`;
      await db.insert(productBatches).values({
        id: batchId,
        storeId: auth.user.storeId,
        productId: id,
        batchCode: `NEW-${now.slice(2, 10).replace(/-/g, "")}`,
        qty: d.initialStock,
        receivedAt: now.slice(0, 10),
        expiryDate: d.expiryDate || null,
        buyPrice: d.hpp,
        rackLocation: "Rak Utama",
        status: "aktif",
      });

      await db.insert(stockMovements).values({
        id: `sm-${Date.now()}`,
        storeId: auth.user.storeId,
        productId: id,
        productName: d.name,
        batchId,
        type: "intake",
        qty: d.initialStock,
        reason: "Stok awal produk baru",
        actor: auth.user.name,
        status: "selesai",
        createdAt: now,
      });
    }

    return NextResponse.json({
      success: true,
      id,
      sku,
      message: `Produk "${d.name}" berhasil ditambahkan.`,
    });
  } catch (err) {
    console.error("POST /api/products error:", err);
    return NextResponse.json({ error: "Gagal menambah produk." }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const auth = await requireRole(["owner", "employee"]);
    if (!auth.ok) return auth.response;
    await ensureTables();
    const raw = await req.json();
    const parsed = editPriceSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Harga atau data produk tidak valid." },
        { status: 400 }
      );
    }

    const { id, sellPrice, minStock } = parsed.data;
    const scope = and(eq(products.id, id), eq(products.storeId, auth.user.storeId));
    const [existing] = await db.select().from(products).where(scope);
    if (!existing) {
      return NextResponse.json({ error: "Produk tidak ditemukan." }, { status: 404 });
    }

    const now = new Date().toISOString();
    await db
      .update(products)
      .set({
        sellPrice,
        ...(minStock !== undefined ? { minStock } : {}),
        updatedAt: now,
      })
      .where(scope);

    await db.insert(auditLog).values({
      id: `al-${Date.now()}`,
      storeId: auth.user.storeId,
      action: `Edit Harga Jual: ${existing.name}`,
      actor: auth.user.name,
      actorUserId: auth.user.id,
      actorRole: auth.user.role,
      createdAt: now,
      beforeJson: JSON.stringify({
        sellPrice: existing.sellPrice,
        minStock: existing.minStock,
      }),
      afterJson: JSON.stringify({
        sellPrice,
        minStock: minStock ?? existing.minStock,
      }),
      decision: "Diperbarui",
    });

    return NextResponse.json({
      success: true,
      message: `Harga jual ${existing.name} berhasil diperbarui.`,
    });
  } catch (err) {
    console.error("PATCH /api/products error:", err);
    return NextResponse.json(
      { error: "Gagal memperbarui harga produk." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const auth = await requireRole(["owner"]);
    if (!auth.ok) return auth.response;
    await ensureTables();
    const { searchParams } = new URL(req.url);
    const body = await req.json().catch(() => ({}));
    const id = String(searchParams.get("id") || body?.id || "").trim();
    if (!id) {
      return NextResponse.json({ error: "ID produk wajib diisi." }, { status: 400 });
    }

    const scope = and(eq(products.id, id), eq(products.storeId, auth.user.storeId));
    const [existing] = await db.select().from(products).where(scope);
    if (!existing) {
      return NextResponse.json({ error: "Produk tidak ditemukan." }, { status: 404 });
    }

    const now = new Date().toISOString();
    await db
      .update(products)
      .set({ active: false, updatedAt: now })
      .where(scope);

    await db.insert(auditLog).values({
      id: `al-${Date.now()}`,
      storeId: auth.user.storeId,
      action: `Nonaktifkan Produk: ${existing.name}`,
      actor: auth.user.name,
      actorUserId: auth.user.id,
      actorRole: auth.user.role,
      createdAt: now,
      beforeJson: JSON.stringify({ active: existing.active }),
      afterJson: JSON.stringify({ active: false }),
      decision: "Dinonaktifkan",
    });

    return NextResponse.json({
      success: true,
      message: `Produk "${existing.name}" berhasil dinonaktifkan.`,
    });
  } catch (err) {
    console.error("DELETE /api/products error:", err);
    return NextResponse.json(
      { error: "Gagal menonaktifkan produk." },
      { status: 500 }
    );
  }
}
