import { NextResponse } from "next/server";
import { db, ensureTables } from "@/db";
import { auditLog } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import {
  getStoreNotificationBasics,
  getStoreNotificationContext,
} from "@/lib/email-data";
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

    const isTestOrCustom =
      body.type === "test" ||
      (body.type !== "alert" && body.type !== "daily_summary");
    const basics = isTestOrCustom
      ? await getStoreNotificationBasics(auth.user.storeId)
      : null;
    const ctx = basics ? null : await getStoreNotificationContext(auth.user.storeId);
    const storeName = basics?.storeName || ctx?.storeName || "Toko WARVIS";
    const ownerName = basics?.ownerName || ctx?.ownerName || auth.user.name;
    const savedEmail = basics?.settings?.notificationEmail || ctx?.settings?.notificationEmail || "";
    const to = (body.to || savedEmail).trim();

    if (!to || !isValidEmail(to)) {
      return NextResponse.json(
        { success: false, message: "Alamat email tujuan tidak valid." },
        { status: 400 }
      );
    }

    let subject = "";
    let html = "";
    let textFallback = "";

    if (body.type === "test") {
      const customSubject =
        body.subject?.trim() || `[WARVIS - ${storeName}] Tes Notifikasi Email`;
      subject = customSubject;
      html = buildCustomNotificationEmailHtml({
        storeName,
        ownerName,
        title: "Tes Notifikasi Email Berhasil",
        message:
          body.message?.trim() ||
          `Halo! Ini adalah email tes dari sistem notifikasi WARVIS untuk toko ${storeName}.\nKoneksi Gmail SMTP aktif dan siap mengirimkan laporan stok kritis, batch hampir kedaluwarsa (FEFO), usulan persetujuan, serta ringkasan kas harian.`,
      });
      textFallback = `${subject}\nKoneksi Gmail SMTP WARVIS aktif untuk ${storeName}.`;
    } else if (body.type === "alert") {
      const provided = body.data as Partial<AlertEmailData> | undefined;
      const alertData: AlertEmailData = {
        storeName: provided?.storeName || ctx!.alertData.storeName,
        ownerName: provided?.ownerName || ctx!.alertData.ownerName,
        generatedAt: provided?.generatedAt || ctx!.alertData.generatedAt,
        lowStockItems: Array.isArray(provided?.lowStockItems)
          ? provided.lowStockItems
          : ctx!.alertData.lowStockItems,
        expiringBatches: Array.isArray(provided?.expiringBatches)
          ? provided.expiringBatches
          : ctx!.alertData.expiringBatches,
      };
      subject =
        body.subject?.trim() ||
        `[WARVIS - ${alertData.storeName}] Peringatan (${alertData.lowStockItems.length} Stok Menipis, ${alertData.expiringBatches.length} FEFO)`;
      html = buildAlertEmailHtml(alertData);
      textFallback = `${subject}\nStok menipis: ${alertData.lowStockItems.length} barang\nBatch mendekati kedaluwarsa: ${alertData.expiringBatches.length} batch`;
    } else if (body.type === "daily_summary") {
      const provided = body.data as Partial<DailySummaryEmailData> | undefined;
      const summaryData: DailySummaryEmailData = {
        storeName: provided?.storeName || ctx!.dailySummaryData.storeName,
        ownerName: provided?.ownerName || ctx!.dailySummaryData.ownerName,
        dateLabel: provided?.dateLabel || ctx!.dailySummaryData.dateLabel,
        totalRevenue:
          typeof provided?.totalRevenue === "number"
            ? provided.totalRevenue
            : ctx!.dailySummaryData.totalRevenue,
        transactionCount:
          typeof provided?.transactionCount === "number"
            ? provided.transactionCount
            : ctx!.dailySummaryData.transactionCount,
        topProducts: Array.isArray(provided?.topProducts)
          ? provided.topProducts
          : ctx!.dailySummaryData.topProducts,
        lowStockItems: Array.isArray(provided?.lowStockItems)
          ? provided.lowStockItems
          : ctx!.dailySummaryData.lowStockItems,
        expiringBatches: Array.isArray(provided?.expiringBatches)
          ? provided.expiringBatches
          : ctx!.dailySummaryData.expiringBatches,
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
        storeName,
        ownerName,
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
