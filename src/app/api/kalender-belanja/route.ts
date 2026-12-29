import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, ensureTables } from "@/db";
import {
  auditLog,
  poItems,
  purchaseOrders,
} from "@/db/schema";
import { requireRole } from "@/lib/auth";

const createScheduleSchema = z.object({
  action: z.literal("create"),
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  supplierName: z.string().trim().max(100).optional().default(""),
  budgetLimit: z.number().int().nonnegative().max(2_000_000_000),
  note: z.string().trim().max(300).optional(),
  items: z
    .array(
      z.object({
        productName: z.string().trim().min(1).max(100),
        qty: z.number().int().positive(),
        unit: z.string().trim().min(1).max(20),
        estPrice: z.number().int().nonnegative(),
      })
    )
    .optional(),
});

const updateStatusSchema = z.object({
  action: z.literal("update_status"),
  poId: z.string().min(1),
  status: z.enum(["terjadwal", "dikirim", "selesai", "dibatalkan"]),
});

const updateSupplierSchema = z.object({
  action: z.literal("update_supplier"),
  poId: z.string().min(1),
  supplierName: z.string().trim().min(2).max(100),
});

const updateScheduleSchema = z.object({
  action: z.literal("update_schedule"),
  poId: z.string().min(1),
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  supplierName: z.string().trim().min(2).max(100),
  budgetLimit: z.number().int().nonnegative().max(2_000_000_000),
  note: z.string().trim().max(300).optional(),
  items: z
    .array(
      z.object({
        productName: z.string().trim().min(1).max(100),
        qty: z.number().int().positive(),
        unit: z.string().trim().min(1).max(20),
        estPrice: z.number().int().nonnegative(),
      })
    )
    .optional(),
});

export async function GET() {
  try {
    await ensureTables();
    const auth = await requireRole(["owner", "employee"]);
    if (!auth.ok) return auth.response;

    // Sequential queries avoid postgres-js pipelining hangs on Supabase Transaction Pooler (port 6543).
    const orders = await db
      .select()
      .from(purchaseOrders)
      .where(eq(purchaseOrders.storeId, auth.user.storeId))
      .orderBy(desc(purchaseOrders.createdAt));
    const items = await db
      .select()
      .from(poItems)
      .where(eq(poItems.storeId, auth.user.storeId));

    const itemsByPo = new Map<string, typeof items>();
    for (const it of items) {
      const list = itemsByPo.get(it.poId) || [];
      list.push(it);
      itemsByPo.set(it.poId, list);
    }

    const schedules = orders.map((po) => ({
      ...po,
      date: po.createdAt.slice(0, 10),
      items: itemsByPo.get(po.id) || [],
    }));

    return NextResponse.json({ schedules });
  } catch (err) {
    console.error("GET /api/kalender-belanja error:", err);
    return NextResponse.json(
      { error: "Gagal memuat kalender belanja." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    await ensureTables();
    const auth = await requireRole(["owner", "employee"]);
    if (!auth.ok) return auth.response;

    const raw = await req.json();

    if (raw?.action === "update_status") {
      const parsed = updateStatusSchema.safeParse(raw);
      if (!parsed.success) {
        return NextResponse.json({ error: "Status tidak valid." }, { status: 400 });
      }
      const now = new Date().toISOString();
      await db
        .update(purchaseOrders)
        .set({ status: parsed.data.status })
        .where(
          and(
            eq(purchaseOrders.id, parsed.data.poId),
            eq(purchaseOrders.storeId, auth.user.storeId)
          )
        );
      await db.insert(auditLog).values({
        id: `al-${Date.now()}`,
        storeId: auth.user.storeId,
        action: `Update Jadwal Belanja: ${parsed.data.status}`,
        actor: auth.user.name,
        actorUserId: auth.user.id,
        actorRole: auth.user.role,
        createdAt: now,
        beforeJson: null,
        afterJson: JSON.stringify(parsed.data),
        decision: parsed.data.status,
      });
      return NextResponse.json({ success: true });
    }

    if (raw?.action === "update_supplier") {
      const parsed = updateSupplierSchema.safeParse(raw);
      if (!parsed.success) {
        return NextResponse.json({ error: "Nama supplier tidak valid (minimal 2 karakter)." }, { status: 400 });
      }
      const now = new Date().toISOString();
      await db
        .update(purchaseOrders)
        .set({ supplierName: parsed.data.supplierName })
        .where(
          and(
            eq(purchaseOrders.id, parsed.data.poId),
            eq(purchaseOrders.storeId, auth.user.storeId)
          )
        );
      await db.insert(auditLog).values({
        id: `al-${Date.now()}`,
        storeId: auth.user.storeId,
        action: `Ubah Supplier Jadwal Belanja: ${parsed.data.supplierName}`,
        actor: auth.user.name,
        actorUserId: auth.user.id,
        actorRole: auth.user.role,
        createdAt: now,
        beforeJson: null,
        afterJson: JSON.stringify(parsed.data),
        decision: "Diperbarui",
      });
      return NextResponse.json({ success: true });
    }

    if (raw?.action === "update_schedule") {
      const parsed = updateScheduleSchema.safeParse(raw);
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Data perubahan jadwal belanja tidak valid." },
          { status: 400 }
        );
      }
      const { poId, scheduledDate, supplierName, budgetLimit, note, items = [] } = parsed.data;
      const scope = and(eq(purchaseOrders.id, poId), eq(purchaseOrders.storeId, auth.user.storeId));
      const [existing] = await db.select().from(purchaseOrders).where(scope);
      if (!existing) {
        return NextResponse.json({ error: "Jadwal belanja tidak ditemukan." }, { status: 404 });
      }
      const totalAmount =
        items.length > 0 ? items.reduce((s, it) => s + it.qty * it.estPrice, 0) : budgetLimit;
      const now = new Date().toISOString();
      await db.transaction(async (tx) => {
        await tx
          .update(purchaseOrders)
          .set({
            supplierName,
            budgetLimit,
            totalAmount,
            note: note?.trim() || null,
            createdAt: `${scheduledDate}T09:00:00.000Z`,
          })
          .where(scope);
        await tx
          .delete(poItems)
          .where(and(eq(poItems.poId, poId), eq(poItems.storeId, auth.user.storeId)));
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          await tx.insert(poItems).values({
            id: `poi-${Date.now()}-${i}`,
            storeId: auth.user.storeId,
            poId,
            productId: null,
            productName: it.productName,
            qty: it.qty,
            unit: it.unit,
            estPrice: it.estPrice,
          });
        }
        await tx.insert(auditLog).values({
          id: `al-${Date.now()}`,
          storeId: auth.user.storeId,
          action: `Edit Jadwal Belanja: ${existing.poNumber}`,
          actor: auth.user.name,
          actorUserId: auth.user.id,
          actorRole: auth.user.role,
          createdAt: now,
          beforeJson: JSON.stringify({
            supplierName: existing.supplierName,
            scheduledDate: existing.createdAt.slice(0, 10),
            budgetLimit: existing.budgetLimit,
          }),
          afterJson: JSON.stringify({ supplierName, scheduledDate, budgetLimit, totalAmount }),
          decision: "Diperbarui",
        });
      });
      return NextResponse.json({ success: true, totalAmount });
    }

    const parsed = createScheduleSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Data jadwal belanja tidak valid." },
        { status: 400 }
      );
    }

    const { scheduledDate, supplierName: rawSupplier, budgetLimit, note, items = [] } = parsed.data;
    const supplierName = rawSupplier.trim() || "Kulakan Umum";
    const poId = `po-${Date.now()}`;
    const poNumber = `PO-${scheduledDate.replace(/-/g, "").slice(2)}-${
      Math.floor(Math.random() * 90) + 10
    }`;
    const totalAmount =
      items.length > 0
        ? items.reduce((s, it) => s + it.qty * it.estPrice, 0)
        : budgetLimit;
    const scheduledIso = `${scheduledDate}T09:00:00.000Z`;

    await db.insert(purchaseOrders).values({
      id: poId,
      storeId: auth.user.storeId,
      poNumber,
      supplierName,
      status: "terjadwal",
      budgetLimit,
      totalAmount,
      note: note || `Jadwal belanja ${scheduledDate}`,
      createdAt: scheduledIso,
    });

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      await db.insert(poItems).values({
        id: `poi-${Date.now()}-${i}`,
        storeId: auth.user.storeId,
        poId,
        productId: null,
        productName: it.productName,
        qty: it.qty,
        unit: it.unit,
        estPrice: it.estPrice,
      });
    }

    await db.insert(auditLog).values({
      id: `al-${Date.now()}`,
      storeId: auth.user.storeId,
      action: `Tambah Jadwal Belanja: ${poNumber}`,
      actor: auth.user.name,
      actorUserId: auth.user.id,
      actorRole: auth.user.role,
      createdAt: new Date().toISOString(),
      beforeJson: null,
      afterJson: JSON.stringify({ poNumber, supplierName, scheduledDate, totalAmount }),
      decision: "terjadwal",
    });

    return NextResponse.json({ success: true, poId, poNumber });
  } catch (err) {
    console.error("POST /api/kalender-belanja error:", err);
    return NextResponse.json(
      { error: "Gagal menyimpan jadwal belanja." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    await ensureTables();
    const auth = await requireRole(["owner", "employee"]);
    if (!auth.ok) return auth.response;

    const poId = new URL(req.url).searchParams.get("id")?.trim() || "";
    if (!poId) {
      return NextResponse.json({ error: "ID jadwal belanja wajib diisi." }, { status: 400 });
    }
    const scope = and(eq(purchaseOrders.id, poId), eq(purchaseOrders.storeId, auth.user.storeId));
    const [existing] = await db.select().from(purchaseOrders).where(scope);
    if (!existing) {
      return NextResponse.json({ error: "Jadwal belanja tidak ditemukan." }, { status: 404 });
    }
    await db.transaction(async (tx) => {
      await tx
        .delete(poItems)
        .where(and(eq(poItems.poId, poId), eq(poItems.storeId, auth.user.storeId)));
      await tx.delete(purchaseOrders).where(scope);
      await tx.insert(auditLog).values({
        id: `al-${Date.now()}`,
        storeId: auth.user.storeId,
        action: `Hapus Permanen Jadwal Belanja: ${existing.poNumber}`,
        actor: auth.user.name,
        actorUserId: auth.user.id,
        actorRole: auth.user.role,
        createdAt: new Date().toISOString(),
        beforeJson: JSON.stringify({
          poNumber: existing.poNumber,
          supplierName: existing.supplierName,
          scheduledDate: existing.createdAt.slice(0, 10),
          totalAmount: existing.totalAmount,
        }),
        afterJson: null,
        decision: "Dihapus",
      });
    });
    return NextResponse.json({ success: true, id: poId });
  } catch (err) {
    console.error("DELETE /api/kalender-belanja error:", err);
    return NextResponse.json(
      { error: "Gagal menghapus jadwal belanja." },
      { status: 500 }
    );
  }
}
