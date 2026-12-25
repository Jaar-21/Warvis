import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, ensureTables } from "@/db";
import {
  auditLog,
  pendingActions,
  poItems,
  purchaseOrders,
} from "@/db/schema";
import { requireRole } from "@/lib/auth";

const createScheduleSchema = z.object({
  action: z.literal("create"),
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

const updateStatusSchema = z.object({
  action: z.literal("update_status"),
  poId: z.string().min(1),
  status: z.enum(["terjadwal", "dikirim", "selesai", "dibatalkan"]),
});

export async function GET() {
  try {
    await ensureTables();
    const auth = await requireRole(["owner", "employee"]);
    if (!auth.ok) return auth.response;

    const [orders, items, pending] = await Promise.all([
      db
        .select()
        .from(purchaseOrders)
        .where(eq(purchaseOrders.storeId, auth.user.storeId))
        .orderBy(desc(purchaseOrders.createdAt)),
      db
        .select()
        .from(poItems)
        .where(eq(poItems.storeId, auth.user.storeId)),
      db
        .select()
        .from(pendingActions)
        .where(
          and(
            eq(pendingActions.storeId, auth.user.storeId),
            eq(pendingActions.gate, "gerbang_1_belanja"),
            eq(pendingActions.status, "menunggu")
          )
        )
        .orderBy(desc(pendingActions.createdAt)),
    ]);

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

    const pendingPlans = pending.map((p) => {
      let payload: Record<string, unknown> = {};
      try {
        payload = JSON.parse(p.payloadJson || "{}");
      } catch {
        payload = {};
      }
      return {
        id: p.id,
        title: p.title,
        summary: p.summary,
        date: p.createdAt.slice(0, 10),
        supplierName: String(payload.supplierName || "Supplier Pilihan"),
        totalAmount: Number(payload.totalAmount || 0),
        items: Array.isArray(payload.items) ? payload.items : [],
      };
    });

    return NextResponse.json({ schedules, pendingPlans });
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

    const parsed = createScheduleSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Data jadwal belanja tidak valid." },
        { status: 400 }
      );
    }

    const { scheduledDate, supplierName, budgetLimit, note, items = [] } = parsed.data;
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
