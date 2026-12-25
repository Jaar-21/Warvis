import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, ensureTables } from "@/db";
import {
  storeSettings,
  products,
  productBatches,
  pendingActions,
  auditLog,
} from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { daysUntil } from "@/lib/utils";

export async function POST(req: Request) {
  try {
    const auth = await requireRole(["owner"]);
    if (!auth.ok) return auth.response;
    await ensureTables();

    const body = (await req.json().catch(() => ({}))) as { email?: string };
    const [settings] = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.storeId, auth.user.storeId));

    const targetEmail = (body.email || settings?.notificationEmail || "").trim();
    if (!targetEmail || !targetEmail.includes("@")) {
      return NextResponse.json(
        { error: "Masukkan alamat email notifikasi yang valid terlebih dahulu." },
        { status: 400 }
      );
    }

    const storeName = settings?.storeName || "Toko Warvis";
    const ownerName = settings?.ownerName || auth.user.name;

    const [storeProducts, storeBatches, waitingActions] = await Promise.all([
      db.select().from(products).where(eq(products.storeId, auth.user.storeId)),
      db.select().from(productBatches).where(eq(productBatches.storeId, auth.user.storeId)),
      db
        .select()
        .from(pendingActions)
        .where(
          and(
            eq(pendingActions.storeId, auth.user.storeId),
            eq(pendingActions.status, "menunggu")
          )
        ),
    ]);

    const criticalProducts = storeProducts
      .filter((p) => p.active)
      .map((p) => {
        const daily = Math.max(0.1, p.soldLast7d / 7);
        const daysCover = Number((p.totalStock / daily).toFixed(1));
        return { name: p.name, stock: p.totalStock, unit: p.unit, daysCover };
      })
      .filter((p) => p.daysCover < 3)
      .sort((a, b) => a.daysCover - b.daysCover);

    const nearExpiry = storeBatches
      .filter((b) => b.qty > 0 && b.expiryDate && b.status !== "habis")
      .map((b) => {
        const prod = storeProducts.find((p) => p.id === b.productId);
        const left = daysUntil(b.expiryDate);
        return {
          productName: prod?.name || b.batchCode,
          batchCode: b.batchCode,
          qty: b.qty,
          unit: prod?.unit || "unit",
          daysLeft: left ?? 999,
        };
      })
      .filter((b) => b.daysLeft <= 14)
      .sort((a, b) => a.daysLeft - b.daysLeft);

    const lines: string[] = [
      `Halo ${ownerName},`,
      `Berikut ringkasan hal penting untuk ${storeName} hari ini:`,
      "",
      `1. Stok Kritis (${criticalProducts.length} barang):`,
      ...(criticalProducts.length > 0
        ? criticalProducts
            .slice(0, 8)
            .map((p) => `- ${p.name}: sisa ${p.stock} ${p.unit} (cukup ${p.daysCover} hari)`)
        : ["- Tidak ada stok kritis."]),
      "",
      `2. Mendekati Kedaluwarsa <= 14 hari (${nearExpiry.length} batch):`,
      ...(nearExpiry.length > 0
        ? nearExpiry
            .slice(0, 8)
            .map((b) =>
              b.daysLeft <= 0
                ? `- ${b.productName} (${b.batchCode}): SUDAH LEWAT EXP (${b.qty} ${b.unit})`
                : `- ${b.productName} (${b.batchCode}): sisa ${b.daysLeft} hari (${b.qty} ${b.unit})`
            )
        : ["- Tidak ada batch mendekati kedaluwarsa."]),
      "",
      `3. Menunggu Persetujuan (${waitingActions.length} usulan):`,
      ...(waitingActions.length > 0
        ? waitingActions.slice(0, 5).map((a) => `- ${a.title}: ${a.summary}`)
        : ["- Tidak ada usulan menunggu."]),
      "",
      "— Dikirim otomatis dari Warvis POS",
    ];

    const subject = `[Warvis - ${storeName}] Notifikasi Stok (${criticalProducts.length} Kritis, ${nearExpiry.length} EXP)`;
    const bodyText = lines.join("\n");

    let sentDirectly = false;
    const resendKey = process.env.RESEND_API_KEY;
    if (resendKey) {
      const fromEmail = process.env.RESEND_FROM_EMAIL || "Warvis <onboarding@resend.dev>";
      const mailRes = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [targetEmail],
          subject,
          text: bodyText,
        }),
      });
      sentDirectly = mailRes.ok;
    }

    const now = new Date().toISOString();
    await db.insert(auditLog).values({
      id: `al-${Date.now()}`,
      storeId: auth.user.storeId,
      action: sentDirectly
        ? `Kirim Notifikasi Email ke ${targetEmail}`
        : `Siapkan Ringkasan Email untuk ${targetEmail}`,
      actor: ownerName,
      actorUserId: auth.user.id,
      actorRole: auth.user.role,
      createdAt: now,
      beforeJson: null,
      afterJson: JSON.stringify({
        to: targetEmail,
        criticalCount: criticalProducts.length,
        nearExpiryCount: nearExpiry.length,
        waitingCount: waitingActions.length,
        sentDirectly,
      }),
      decision: sentDirectly ? "Terkirim" : "Siap Dikirim",
    });

    const mailtoUrl = `mailto:${encodeURIComponent(targetEmail)}?subject=${encodeURIComponent(
      subject
    )}&body=${encodeURIComponent(bodyText)}`;

    return NextResponse.json({
      ok: true,
      sentDirectly,
      to: targetEmail,
      subject,
      bodyText,
      mailtoUrl,
      summaryCounts: {
        critical: criticalProducts.length,
        nearExpiry: nearExpiry.length,
        waiting: waitingActions.length,
      },
    });
  } catch (err) {
    console.error("POST /api/notifications/email error:", err);
    return NextResponse.json(
      { error: "Gagal memproses notifikasi email." },
      { status: 500 }
    );
  }
}
