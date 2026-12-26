import { NextResponse } from "next/server";
import { db, ensureTables } from "@/db";
import { auditLog } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { getStoreNotificationContext } from "@/lib/email-data";
import {
  buildAlertEmailHtml,
  buildCustomNotificationEmailHtml,
  buildDailySummaryEmailHtml,
  type AlertEmailData,
  type DailySummaryEmailData,
} from "@/lib/email-templates";
import { isValidEmail, sendWarvisEmail } from "@/lib/mailer";

interface NotifyRequestBody {
  to?: string;
  type?: "alert" | "daily_summary" | "test";
  subject?: string;
  message?: string;
  data?: Record<string, unknown>;
}

export async function POST(req: Request) {
  try {
    const auth = await requireRole(["owner"]);
    if (!auth.ok) return auth.response;
    await ensureTables();

    const body = (await req.json().catch(() => null)) as NotifyRequestBody | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { success: false, message: "Format payload JSON tidak valid." },
        { status: 400 }
      );
    }

    const ctx = await getStoreNotificationContext(auth.user.storeId);
    const to = (body.to || ctx.settings?.notificationEmail || "").trim();

    if (!to || !isValidEmail(to)) {
      return NextResponse.json(
        { success: false, message: "Alamat email tujuan tidak valid." },
        { status: 400 }
      );
    }

    let subject = "";
    let html = "";
    let textFallback = "";

    if (body.type === "alert" || body.type === "test") {
      const provided = body.data as Partial<AlertEmailData> | undefined;
      const alertData: AlertEmailData = {
        storeName: provided?.storeName || ctx.alertData.storeName,
        ownerName: provided?.ownerName || ctx.alertData.ownerName,
        generatedAt: provided?.generatedAt || ctx.alertData.generatedAt,
        lowStockItems: Array.isArray(provided?.lowStockItems)
          ? provided.lowStockItems
          : ctx.alertData.lowStockItems,
        expiringBatches: Array.isArray(provided?.expiringBatches)
          ? provided.expiringBatches
          : ctx.alertData.expiringBatches,
      };
      subject =
        body.subject?.trim() ||
        `[WARVIS - ${alertData.storeName}] ${
          body.type === "test" ? "Tes Notifikasi" : "Peringatan"
        } (${alertData.lowStockItems.length} Stok Menipis, ${
          alertData.expiringBatches.length
        } FEFO)`;
      html = buildAlertEmailHtml(alertData);
      textFallback = `${subject}\nStok menipis: ${alertData.lowStockItems.length} barang\nBatch mendekati kedaluwarsa: ${alertData.expiringBatches.length} batch`;
    } else if (body.type === "daily_summary") {
      const provided = body.data as Partial<DailySummaryEmailData> | undefined;
      const summaryData: DailySummaryEmailData = {
        storeName: provided?.storeName || ctx.dailySummaryData.storeName,
        ownerName: provided?.ownerName || ctx.dailySummaryData.ownerName,
        dateLabel: provided?.dateLabel || ctx.dailySummaryData.dateLabel,
        totalRevenue:
          typeof provided?.totalRevenue === "number"
            ? provided.totalRevenue
            : ctx.dailySummaryData.totalRevenue,
        transactionCount:
          typeof provided?.transactionCount === "number"
            ? provided.transactionCount
            : ctx.dailySummaryData.transactionCount,
        topProducts: Array.isArray(provided?.topProducts)
          ? provided.topProducts
          : ctx.dailySummaryData.topProducts,
        lowStockItems: Array.isArray(provided?.lowStockItems)
          ? provided.lowStockItems
          : ctx.dailySummaryData.lowStockItems,
        expiringBatches: Array.isArray(provided?.expiringBatches)
          ? provided.expiringBatches
          : ctx.dailySummaryData.expiringBatches,
      };
      subject =
        body.subject?.trim() ||
        `[WARVIS - ${summaryData.storeName}] Ringkasan Kas Harian (${summaryData.dateLabel})`;
      html = buildDailySummaryEmailHtml(summaryData);
      textFallback = `${subject}\nTotal transaksi: ${summaryData.transactionCount}\nOmzet: Rp ${summaryData.totalRevenue}`;
    } else {
      const customSubject = (body.subject || "").trim();
      const customMessage = (body.message || "").trim();
      if (!customSubject || !customMessage) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Isi 'type' ('alert' | 'daily_summary' | 'test') atau lengkapi 'subject' dan 'message'.",
          },
          { status: 400 }
        );
      }
      subject = customSubject;
      html = buildCustomNotificationEmailHtml({
        storeName: ctx.storeName,
        ownerName: ctx.ownerName,
        title: customSubject,
        message: customMessage,
      });
      textFallback = customMessage;
    }

    const result = await sendWarvisEmail({
      to,
      subject,
      html,
      text: textFallback,
    });

    await db.insert(auditLog).values({
      id: `al-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      storeId: auth.user.storeId,
      action: `Kirim Email Notifikasi (${body.type || "custom"}) ke ${to}`,
      actor: auth.user.name,
      actorUserId: auth.user.id,
      actorRole: auth.user.role,
      createdAt: new Date().toISOString(),
      beforeJson: null,
      afterJson: JSON.stringify({
        to,
        subject,
        type: body.type || "custom",
        messageId: result.messageId,
      }),
      decision: "Terkirim",
    });

    return NextResponse.json({
      success: true,
      message: `Email berhasil dikirim ke ${to}.`,
      messageId: result.messageId,
      to,
      subject,
    });
  } catch (err) {
    console.error("POST /api/email/notify error:", err);
    const message =
      err instanceof Error ? err.message : "Gagal mengirim email notifikasi.";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
