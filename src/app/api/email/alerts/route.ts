import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, ensureTables } from "@/db";
import { auditLog, storeSettings } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { getStoreNotificationContext } from "@/lib/email-data";
import { buildAlertEmailHtml } from "@/lib/email-templates";
import { isValidEmail, sendWarvisEmail } from "@/lib/mailer";

const WITA_TIMEZONE = "Asia/Makassar";

function getWitaClockParts(date: Date) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: WITA_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value || "";
  return {
    dateKey: `${pick("year")}-${pick("month")}-${pick("day")}`,
    hour: Number(pick("hour")) % 24,
    minute: Number(pick("minute")),
    weekday: pick("weekday"), // Mon, Tue, Wed, Thu, Fri, Sat, Sun
  };
}

function isScheduleDue(params: {
  freq: string;
  timeStr: string;
  lastSentAt: string | null;
  now: Date;
}): boolean {
  const { freq, timeStr, lastSentAt, now } = params;
  const nowWita = getWitaClockParts(now);

  if (freq === "mingguan" && nowWita.weekday !== "Mon") return false;
  if (
    freq === "senin_kamis" &&
    nowWita.weekday !== "Mon" &&
    nowWita.weekday !== "Thu"
  ) {
    return false;
  }

  const [targetHourRaw] = (timeStr || "08:00").split(":");
  const targetHour = Number(targetHourRaw);
  if (!Number.isFinite(targetHour) || nowWita.hour < targetHour) {
    return false;
  }

  if (lastSentAt) {
    const lastDate = new Date(lastSentAt);
    if (!Number.isNaN(lastDate.getTime())) {
      const lastWita = getWitaClockParts(lastDate);
      if (lastWita.dateKey === nowWita.dateKey) {
        return false; // Sudah terkirim hari ini
      }
    }
  }

  return true;
}

export async function POST(req: Request) {
  try {
    const auth = await requireRole(["owner"]);
    if (!auth.ok) return auth.response;
    await ensureTables();

    const body = (await req.json().catch(() => ({}))) as { to?: string };
    const ctx = await getStoreNotificationContext(auth.user.storeId);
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

    const pendingCount = ctx.alertData.pendingActions?.length ?? 0;
    const subject = `[WARVIS - ${ctx.storeName}] Laporan Terjadwal (${ctx.alertData.lowStockItems.length} Kritis, ${ctx.alertData.expiringBatches.length} FEFO, ${pendingCount} Persetujuan)`;
    const html = buildAlertEmailHtml(ctx.alertData);
    const text = `${subject}\nStok kritis: ${ctx.alertData.lowStockItems.length}\nBatch hampir kedaluwarsa: ${ctx.alertData.expiringBatches.length}\nUsulan persetujuan: ${pendingCount}`;

    const result = await sendWarvisEmail({ to, subject, html, text });
    const nowIso = new Date().toISOString();

    await db
      .update(storeSettings)
      .set({ emailLastSentAt: nowIso, updatedAt: nowIso })
      .where(eq(storeSettings.storeId, auth.user.storeId));

    await db.insert(auditLog).values({
      id: `al-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      storeId: auth.user.storeId,
      action: `Kirim Laporan Stok Kritis, FEFO & Persetujuan ke ${to}`,
      actor: auth.user.name,
      actorUserId: auth.user.id,
      actorRole: auth.user.role,
      createdAt: nowIso,
      beforeJson: null,
      afterJson: JSON.stringify({
        to,
        subject,
        messageId: result.messageId,
        lowStockCount: ctx.alertData.lowStockItems.length,
        expiringCount: ctx.alertData.expiringBatches.length,
        pendingCount,
      }),
      decision: "Terkirim",
    });

    return NextResponse.json({
      success: true,
      message: `Laporan stok kritis, FEFO & persetujuan berhasil dikirim ke ${to}.`,
      messageId: result.messageId,
      sentAt: nowIso,
      counts: {
        lowStock: ctx.alertData.lowStockItems.length,
        expiring: ctx.alertData.expiringBatches.length,
        pendingActions: pendingCount,
      },
    });
  } catch (err) {
    console.error("POST /api/email/alerts error:", err);
    return NextResponse.json(
      {
        success: false,
        message:
          err instanceof Error
            ? err.message
            : "Gagal mengirim laporan stok kritis & persetujuan.",
      },
      { status: 500 }
    );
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
    const url = new URL(req.url);
    const force = url.searchParams.get("force") === "1";
    const now = new Date();
    const nowIso = now.toISOString();

    const enabledStores = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.emailAlertsEnabled, true));

    const results: Array<{
      storeId: string;
      to: string;
      status: "sent" | "skipped" | "failed";
      reason: string;
    }> = [];

    for (const store of enabledStores) {
      const to = (store.notificationEmail || "").trim();
      if (!to || !isValidEmail(to)) continue;

      if (
        !force &&
        !isScheduleDue({
          freq: store.emailScheduleFreq || "harian",
          timeStr: store.emailScheduleTime || "08:00",
          lastSentAt: store.emailLastSentAt ?? null,
          now,
        })
      ) {
        results.push({
          storeId: store.storeId,
          to,
          status: "skipped",
          reason: "Belum masuk jadwal atau sudah terkirim hari ini.",
        });
        continue;
      }

      try {
        const ctx = await getStoreNotificationContext(store.storeId);
        const lowCount = ctx.alertData.lowStockItems.length;
        const expCount = ctx.alertData.expiringBatches.length;
        const pendingCount = ctx.alertData.pendingActions?.length ?? 0;

        if (!force && lowCount === 0 && expCount === 0 && pendingCount === 0) {
          results.push({
            storeId: store.storeId,
            to,
            status: "skipped",
            reason: "Tidak ada stok kritis, batch hampir EXP, atau usulan menunggu.",
          });
          continue;
        }

        const subject = `[WARVIS - ${ctx.storeName}] Laporan Terjadwal (${lowCount} Kritis, ${expCount} FEFO, ${pendingCount} Persetujuan)`;
        const html = buildAlertEmailHtml(ctx.alertData);
        await sendWarvisEmail({ to, subject, html });

        await db
          .update(storeSettings)
          .set({ emailLastSentAt: nowIso, updatedAt: nowIso })
          .where(eq(storeSettings.storeId, store.storeId));

        await db.insert(auditLog).values({
          id: `al-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          storeId: store.storeId,
          action: `Cron Laporan Stok Kritis, FEFO & Persetujuan ke ${to}`,
          actor: "Penjadwal Otomatis",
          actorUserId: null,
          actorRole: "system",
          createdAt: nowIso,
          beforeJson: null,
          afterJson: JSON.stringify({
            to,
            lowStockCount: lowCount,
            expiringCount: expCount,
            pendingCount,
          }),
          decision: "Terkirim",
        });

        results.push({
          storeId: store.storeId,
          to,
          status: "sent",
          reason: "Terkirim",
        });
      } catch (err) {
        results.push({
          storeId: store.storeId,
          to,
          status: "failed",
          reason: err instanceof Error ? err.message : "Gagal kirim",
        });
      }
    }

    return NextResponse.json({
      success: true,
      processed: results.length,
      results,
    });
  } catch (err) {
    console.error("GET /api/email/alerts cron error:", err);
    return NextResponse.json(
      {
        success: false,
        message:
          err instanceof Error
            ? err.message
            : "Gagal menjalankan penjadwal laporan email.",
      },
      { status: 500 }
    );
  }
}
