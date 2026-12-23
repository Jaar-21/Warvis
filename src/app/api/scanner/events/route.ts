import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, ensureTables } from "@/db";
import { products, scannerEvents, storeSettings } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { matchStoreProduct } from "@/lib/intake-match";

async function resolveScannerStoreId(req: Request): Promise<
  | { ok: true; storeId: string }
  | { ok: false; response: NextResponse }
> {
  const { searchParams } = new URL(req.url);
  const token =
    req.headers.get("x-warvis-sync-token")?.trim() ||
    searchParams.get("token")?.trim() ||
    "";

  if (token) {
    const allSettings = await db.select().from(storeSettings);
    const matched = allSettings.find(
      (s) => s.syncToken.trim().toUpperCase() === token.toUpperCase()
    );
    if (!matched) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Token sinkronisasi tidak valid." },
          { status: 403 }
        ),
      };
    }
    return { ok: true, storeId: matched.storeId };
  }

  const auth = await requireRole(["owner", "employee"]);
  if (!auth.ok) return auth;
  return { ok: true, storeId: auth.user.storeId };
}

const createEventSchema = z.object({
  mode: z.enum(["barcode", "nota", "keluar"]),
  deviceName: z.string().trim().min(1).max(80),
  payload: z.record(z.string(), z.unknown()),
});

const consumeEventSchema = z.object({
  id: z.string().min(1),
});

function parsePayload(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export async function GET(req: Request) {
  try {
    await ensureTables();
    const access = await resolveScannerStoreId(req);
    if (!access.ok) return access.response;

    const { searchParams } = new URL(req.url);
    const mode = searchParams.get("mode");
    const status = searchParams.get("status");

    const conditions = [eq(scannerEvents.storeId, access.storeId)];
    if (mode === "barcode" || mode === "nota" || mode === "keluar") {
      conditions.push(eq(scannerEvents.mode, mode));
    }
    if (status === "pending" || status === "consumed") {
      conditions.push(eq(scannerEvents.status, status));
    }

    const rows = await db
      .select()
      .from(scannerEvents)
      .where(and(...conditions))
      .orderBy(desc(scannerEvents.createdAt))
      .limit(20);

    return NextResponse.json({
      events: rows.map((row) => ({
        ...row,
        payload: parsePayload(row.payloadJson),
      })),
    });
  } catch (err) {
    console.error("GET /api/scanner/events error:", err);
    return NextResponse.json(
      { error: "Gagal memuat antrean pemindai." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    await ensureTables();
    const access = await resolveScannerStoreId(req);
    if (!access.ok) return access.response;

    const raw = await req.json();
    const parsed = createEventSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Data event pemindai tidak valid." },
        { status: 400 }
      );
    }

    const enrichedPayload: Record<string, unknown> = { ...parsed.data.payload };

    if (
      parsed.data.mode === "barcode" &&
      typeof enrichedPayload.code === "string" &&
      enrichedPayload.code.trim().length > 0
    ) {
      const code = enrichedPayload.code.trim();
      const storeProducts = await db
        .select()
        .from(products)
        .where(eq(products.storeId, access.storeId));
      const matched = matchStoreProduct(
        { rawName: code, barcode: code },
        storeProducts
      );
      enrichedPayload.code = code;
      enrichedPayload.matchedProductId = matched?.id ?? null;
      enrichedPayload.matchedProductName = matched?.name ?? null;
      enrichedPayload.matchedSku = matched?.sku ?? null;
    }

    const now = new Date().toISOString();
    const id = `scn-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const record = {
      id,
      storeId: access.storeId,
      deviceName: parsed.data.deviceName,
      mode: parsed.data.mode,
      payloadJson: JSON.stringify(enrichedPayload),
      status: "pending",
      createdAt: now,
      consumedAt: null,
    };

    await db.insert(scannerEvents).values(record);

    return NextResponse.json(
      {
        success: true,
        event: {
          ...record,
          payload: enrichedPayload,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/scanner/events error:", err);
    return NextResponse.json(
      { error: "Gagal mengirim hasil pindai ke laptop." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const auth = await requireRole(["owner", "employee"]);
    if (!auth.ok) return auth.response;
    await ensureTables();

    const raw = await req.json();
    const parsed = consumeEventSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "ID event pemindai tidak valid." },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    const [updated] = await db
      .update(scannerEvents)
      .set({ status: "consumed", consumedAt: now })
      .where(
        and(
          eq(scannerEvents.id, parsed.data.id),
          eq(scannerEvents.storeId, auth.user.storeId)
        )
      )
      .returning();

    if (!updated) {
      return NextResponse.json(
        { error: "Event pemindai tidak ditemukan." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      event: {
        ...updated,
        payload: parsePayload(updated.payloadJson),
      },
    });
  } catch (err) {
    console.error("PATCH /api/scanner/events error:", err);
    return NextResponse.json(
      { error: "Gagal memperbarui status event pemindai." },
      { status: 500 }
    );
  }
}
