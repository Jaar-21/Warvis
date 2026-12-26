import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, ensureTables } from "@/db";
import { auditLog, storeSettings } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { getStoreDailySummaryContext } from "@/lib/email-data";
import { buildDailySummaryEmailHtml } from "@/lib/email-templates";
import { isValidEmail, sendWarvisEmail } from "@/lib/mailer";

export async function POST(req: Request) {
  try {
    const auth = await requireRole(["owner"]);
    if (!auth.ok) return auth.response;
    await ensureTables();

    const body = (await req.json().catch(() => ({}))) as { to?: string };
    const ctx = await getStoreDailySummaryContext(auth.user.storeId);
    const to = (body.to || ctx.settings?.notificationEmail || "").trim();

    if (!to || !isValidEmail(to)) {
      return NextResponse.json(
        {
          success: false,
          message: "Masukkan alamat email tujuan yang valid terlebih dahulu.",
        },
        { status: 400 }
      );
    }

    const subject = `[WARVIS - ${ctx.storeName}] Ringkasan Kas Harian (${ctx.dailySummaryData.dateLabel})`;
    const html = buildDailySummaryEmailHtml(ctx.dailySummaryData);
    const text = `Ringkasan Kas Harian ${ctx.storeName} (${ctx.dailySummaryData.dateLabel})\nOmzet: Rp ${ctx.dailySummaryData.totalRevenue}\nTransaksi: ${ctx.dailySummaryData.transactionCount}\nStok menipis: ${ctx.dailySummaryData.lowStockItems.length}\nBatch mendekati kedaluwarsa: ${ctx.dailySummaryData.expiringBatches.length}`;

    const result = await sendWarvisEmail({ to, subject, html, text });

    await db.insert(auditLog).values({
      id: `al-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      storeId: auth.user.storeId,
      action: `Kirim Ringkasan Kas Harian ke ${to}`,
      actor: auth.user.name,
      actorUserId: auth.user.id,
      actorRole: auth.user.role,
      createdAt: new Date().toISOString(),
      beforeJson: null,
      afterJson: JSON.stringify({
        to,
        subject,
        messageId: result.messageId,
        totalRevenue: ctx.dailySummaryData.totalRevenue,
        transactionCount: ctx.dailySummaryData.transactionCount,
      }),
      decision: "Terkirim",
    });

    return NextResponse.json({
      success: true,
      message: `Ringkasan kas harian berhasil dikirim ke ${to}.`,
      messageId: result.messageId,
      to,
      summary: {
        dateLabel: ctx.dailySummaryData.dateLabel,
        totalRevenue: ctx.dailySummaryData.totalRevenue,
        transactionCount: ctx.dailySummaryData.transactionCount,
        lowStockCount: ctx.dailySummaryData.lowStockItems.length,
        expiringCount: ctx.dailySummaryData.expiringBatches.length,
      },
    });
  } catch (err) {
    console.error("POST /api/email/daily-summary error:", err);
    const message =
      err instanceof Error
        ? err.message
        : "Gagal mengirim ringkasan kas harian.";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function GET(req: Request) {
  try {
    const cronSecret = process.env.CRON_SECRET?.trim();
    if (cronSecret) {
      const authHeader = req.headers.get("authorization") || "";
      if (authHeader !== `Bearer ${cronSecret}`) {
        return NextResponse.json(
          { success: false, message: "Unauthorized cron request." },
          { status: 401 }
        );
      }
    }

    await ensureTables();
    const enabledStores = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.emailAlertsEnabled, true));

    const results: Array<{
      storeId: string;
      to: string;
      success: boolean;
      message: string;
    }> = [];

    for (const store of enabledStores) {
      const to = (store.notificationEmail || "").trim();
      if (!to || !isValidEmail(to)) continue;

      try {
        const ctx = await getStoreDailySummaryContext(store.storeId);
        const subject = `[WARVIS - ${ctx.storeName}] Ringkasan Kas Harian (${ctx.dailySummaryData.dateLabel})`;
        const html = buildDailySummaryEmailHtml(ctx.dailySummaryData);
        await sendWarvisEmail({ to, subject, html });
        results.push({
          storeId: store.storeId,
          to,
          success: true,
          message: "Terkirim",
        });
      } catch (err) {
        results.push({
          storeId: store.storeId,
          to,
          success: false,
          message: err instanceof Error ? err.message : "Gagal kirim",
        });
      }
    }

    return NextResponse.json({
      success: true,
      processed: results.length,
      results,
    });
  } catch (err) {
    console.error("GET /api/email/daily-summary cron error:", err);
    return NextResponse.json(
      {
        success: false,
        message:
          err instanceof Error
            ? err.message
            : "Gagal menjalankan cron ringkasan harian.",
      },
      { status: 500 }
    );
  }
}
