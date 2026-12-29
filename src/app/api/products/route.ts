import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, ensureTables } from "@/db";
import { products, productBatches, stockMovements, auditLog } from "@/db/schema";
import { requireRole } from "@/lib/auth";

const MAX_PRICE = 50_000_000;
const MAX_STOCK = 100_000;

const addProductSchema = z.object({
  name: z
    .string("Nama barang wajib diisi.")
    .trim()
    .min(2, "Nama barang minimal 2 karakter.")
    .max(120, "Nama barang maksimal 120 karakter."),
  brand: z.string().trim().optional(),
  category: z
    .string("Kategori wajib diisi.")
    .trim()
    .min(2, "Kategori minimal 2 karakter.")
    .max(80, "Kategori maksimal 80 karakter."),
  unit: z
    .string("Satuan wajib diisi.")
    .trim()
    .min(1, "Satuan wajib diisi.")
    .max(30, "Satuan maksimal 30 karakter."),
  sellPrice: z
    .number("Harga jual harus berupa angka.")
    .int("Harga jual harus berupa bilangan bulat.")
    .min(100, "Harga jual minimal Rp 100.")
    .max(MAX_PRICE, "Harga jual maksimal Rp 50.000.000."),
  hpp: z
    .number("HPP harus berupa angka.")
    .int("HPP harus berupa bilangan bulat.")
    .min(100, "HPP minimal Rp 100.")
    .max(MAX_PRICE, "HPP maksimal Rp 50.000.000."),
  initialStock: z
    .number("Stok awal harus berupa angka.")
    .int("Stok awal harus berupa bilangan bulat.")
    .min(0, "Stok awal tidak boleh negatif.")
    .max(MAX_STOCK, "Stok awal maksimal 100.000.")
    .default(0),
  minStock: z
    .number("Stok minimum harus berupa angka.")
    .int("Stok minimum harus berupa bilangan bulat.")
    .min(1, "Stok minimum minimal 1.")
    .max(MAX_STOCK, "Stok minimum maksimal 100.000.")
    .default(5),
  expiryDate: z.string().optional(),
  barcode: z.string().trim().optional(),
});

const editPriceSchema = z.object({
  id: z.string("ID produk wajib diisi.").min(1, "ID produk wajib diisi."),
  sellPrice: z
    .number("Harga jual harus berupa angka.")
    .int("Harga jual harus berupa bilangan bulat.")
    .min(100, "Harga jual minimal Rp 100.")
    .max(MAX_PRICE, "Harga jual maksimal Rp 50.000.000."),
  minStock: z
    .number("Stok minimum harus berupa angka.")
    .int("Stok minimum harus berupa bilangan bulat.")
    .min(0, "Stok minimum tidak boleh negatif.")
    .max(MAX_STOCK, "Stok minimum maksimal 100.000.")
    .optional(),
  category: z.string().trim().min(2).max(80).optional(),
  barcode: z.string().trim().max(80).nullable().optional(),
  actor: z.string().default("Pemilik"),
});

function validationErrorResponse(error: z.ZodError, fallback: string) {
  const issue = error.issues[0];
  const field = issue?.path?.[0] !== undefined ? String(issue.path[0]) : undefined;
  return NextResponse.json(
    { error: issue?.message || fallback, field },
    { status: 400 }
  );
}

export async function POST(req: Request) {
  try {
    const auth = await requireRole(["owner"]);
    if (!auth.ok) return auth.response;
    await ensureTables();
    const raw = await req.json();
    const parsed = addProductSchema.safeParse(raw);
    if (!parsed.success) {
      return validationErrorResponse(parsed.error, "Data barang baru tidak valid.");
    }

    const d = parsed.data;
    const trimmedName = d.name.trim();
    const normalizedName = trimmedName.toLowerCase();
    const activeProducts = await db
      .select({ id: products.id, name: products.name })
      .from(products)
      .where(and(eq(products.storeId, auth.user.storeId), eq(products.active, true)));
    if (activeProducts.some((p) => p.name.trim().toLowerCase() === normalizedName)) {
      return NextResponse.json(
        {
          error: `Produk dengan nama "${trimmedName}" sudah ada di toko Anda.`,
          field: "name",
        },
        { status: 409 }
      );
    }

    const now = new Date().toISOString();
    const id = `prd-${Date.now()}`;
    const sku =
      d.name.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() +
      "-" +
      String(Math.floor(Math.random() * 900) + 100);

    const createdProduct = {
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
    };
    await db.insert(products).values(createdProduct);

    let createdBatch: typeof productBatches.$inferSelect | null = null;
    if (d.initialStock > 0) {
      const batchId = `b-${Date.now()}`;
      createdBatch = {
        id: batchId,
        storeId: auth.user.storeId,
        productId: id,
        batchCode: `NEW-${now.slice(2, 10).replace(/-/g, "")}`,
        barcodeItem: null,
        qty: d.initialStock,
        receivedAt: now.slice(0, 10),
        expiryDate: d.expiryDate || null,
        buyPrice: d.hpp,
        promoPrice: null,
        promoLabel: null,
        rackLocation: "Rak Utama",
        status: "aktif",
      };
      await db.insert(productBatches).values(createdBatch);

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

    await db.insert(auditLog).values({
      id: `al-${Date.now()}`,
      storeId: auth.user.storeId,
      action: `Tambah Produk: ${d.name}`,
      actor: auth.user.name,
      actorUserId: auth.user.id,
      actorRole: auth.user.role,
      createdAt: now,
      beforeJson: null,
      afterJson: JSON.stringify({
        name: d.name,
        category: d.category,
        hpp: d.hpp,
        sellPrice: d.sellPrice,
        initialStock: d.initialStock,
      }),
      decision: "Ditambahkan",
    });

    return NextResponse.json({
      success: true,
      id,
      sku,
      product: createdProduct,
      batch: createdBatch,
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
      return validationErrorResponse(parsed.error, "Harga atau data produk tidak valid.");
    }

    const { id, sellPrice, minStock, category, barcode } = parsed.data;
    const scope = and(eq(products.id, id), eq(products.storeId, auth.user.storeId));
    const [existing] = await db.select().from(products).where(scope);
    if (!existing || !existing.active) {
      return NextResponse.json(
        { error: "Produk tidak ditemukan atau sudah dihapus." },
        { status: 404 }
      );
    }

    const now = new Date().toISOString();
    const nextBarcode =
      barcode === undefined ? existing.barcode : barcode ? barcode.trim() || null : null;
    await db
      .update(products)
      .set({
        sellPrice,
        ...(minStock !== undefined ? { minStock } : {}),
        ...(category !== undefined ? { category } : {}),
        ...(barcode !== undefined ? { barcode: nextBarcode } : {}),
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
        category: existing.category,
        barcode: existing.barcode,
      }),
      afterJson: JSON.stringify({
        sellPrice,
        minStock: minStock ?? existing.minStock,
        category: category ?? existing.category,
        barcode: nextBarcode,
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
