import { NextResponse } from "next/server";
import { db, ensureTables } from "@/db";
import { storeSettings, auditLog, stores, users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { requireRole } from "@/lib/auth";

const settingsUpdateSchema = z.object({
  storeName: z.string().min(2).max(100),
  ownerName: z.string().min(2).max(100),
  province: z.string().min(2).max(100),
  homeRegion: z.string().min(2).max(100),
  minMarginPct: z.number().int().min(0).max(50),
  maxPurchaseBudget: z.number().int().min(100000).max(2000000000).optional(),
  phoneDeviceName: z.string().max(100).optional(),
  phoneDeviceStatus: z.enum(["terhubung", "terputus"]).optional(),
  syncToken: z.string().trim().min(4).max(80).optional(),
  devicesJson: z.string().optional(),
  paymentMethodsJson: z.string().optional(),
  notificationEmail: z.string().max(150).optional(),
  emailAlertsEnabled: z.boolean().optional(),
  emailScheduleFreq: z.enum(["harian", "senin_kamis", "mingguan"]).optional(),
  emailScheduleTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .optional(),
});

export async function POST(req: Request) {
  try {
    const auth = await requireRole(["owner"]);
    if (!auth.ok) return auth.response;
    await ensureTables();
    const raw = await req.json();
    const parsed = settingsUpdateSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: "Data pengaturan tidak valid." }, { status: 400 });
    }

    const now = new Date().toISOString();
    const settingScope = eq(storeSettings.storeId, auth.user.storeId);
    const [existing] = await db.select().from(storeSettings).where(settingScope);

    if (!existing) {
      await db.insert(storeSettings).values({
        id: `set-${Date.now()}`,
        storeId: auth.user.storeId,
        storeName: parsed.data.storeName,
        ownerName: parsed.data.ownerName,
        province: parsed.data.province,
        homeRegion: parsed.data.homeRegion,
        compareRegionsJson: "[]",
        minMarginPct: parsed.data.minMarginPct,
        maxPurchaseBudget: parsed.data.maxPurchaseBudget ?? 5000000,
        syncToken: parsed.data.syncToken || `WRV-${Math.floor(1000 + Math.random() * 9000)}`,
        phoneDeviceName: parsed.data.phoneDeviceName || "Perangkat Utama",
        phoneDeviceStatus: parsed.data.phoneDeviceStatus || "terhubung",
        devicesJson: parsed.data.devicesJson ?? "[]",
        paymentMethodsJson: parsed.data.paymentMethodsJson ?? "{}",
        notificationEmail: parsed.data.notificationEmail ?? "",
        emailAlertsEnabled: parsed.data.emailAlertsEnabled ?? false,
        emailScheduleFreq: parsed.data.emailScheduleFreq ?? "harian",
        emailScheduleTime: parsed.data.emailScheduleTime ?? "08:00",
        updatedAt: now,
      });
    } else {
      await db
        .update(storeSettings)
        .set({
          storeName: parsed.data.storeName,
          ownerName: parsed.data.ownerName,
          province: parsed.data.province,
          homeRegion: parsed.data.homeRegion,
          minMarginPct: parsed.data.minMarginPct,
          ...(parsed.data.maxPurchaseBudget !== undefined
            ? { maxPurchaseBudget: parsed.data.maxPurchaseBudget }
            : {}),
          ...(parsed.data.phoneDeviceName ? { phoneDeviceName: parsed.data.phoneDeviceName } : {}),
          ...(parsed.data.phoneDeviceStatus
            ? { phoneDeviceStatus: parsed.data.phoneDeviceStatus }
            : {}),
          ...(parsed.data.syncToken ? { syncToken: parsed.data.syncToken } : {}),
          ...(parsed.data.devicesJson !== undefined ? { devicesJson: parsed.data.devicesJson } : {}),
          ...(parsed.data.paymentMethodsJson !== undefined
            ? { paymentMethodsJson: parsed.data.paymentMethodsJson }
            : {}),
          ...(parsed.data.notificationEmail !== undefined
            ? { notificationEmail: parsed.data.notificationEmail }
            : {}),
          ...(parsed.data.emailAlertsEnabled !== undefined
            ? { emailAlertsEnabled: parsed.data.emailAlertsEnabled }
            : {}),
          ...(parsed.data.emailScheduleFreq !== undefined
            ? { emailScheduleFreq: parsed.data.emailScheduleFreq }
            : {}),
          ...(parsed.data.emailScheduleTime !== undefined
            ? { emailScheduleTime: parsed.data.emailScheduleTime }
            : {}),
          updatedAt: now,
        })
        .where(settingScope);
    }

    await db
      .update(stores)
      .set({
        name: parsed.data.storeName,
        province: parsed.data.province,
        county: parsed.data.homeRegion,
      })
      .where(eq(stores.id, auth.user.storeId));

    await db
      .update(users)
      .set({ name: parsed.data.ownerName })
      .where(eq(users.id, auth.user.id));

    await db.insert(auditLog).values({
      id: `al-${Date.now()}`,
      storeId: auth.user.storeId,
      action: "Pembaruan Pengaturan Toko",
      actor: parsed.data.ownerName,
      actorUserId: auth.user.id,
      actorRole: auth.user.role,
      createdAt: now,
      beforeJson: existing
        ? JSON.stringify({
            province: existing.province,
            homeRegion: existing.homeRegion,
            maxPurchaseBudget: existing.maxPurchaseBudget,
          })
        : null,
      afterJson: JSON.stringify({
        province: parsed.data.province,
        homeRegion: parsed.data.homeRegion,
        maxPurchaseBudget: parsed.data.maxPurchaseBudget,
        notificationEmail: parsed.data.notificationEmail,
        emailAlertsEnabled: parsed.data.emailAlertsEnabled,
        emailScheduleFreq: parsed.data.emailScheduleFreq,
        emailScheduleTime: parsed.data.emailScheduleTime,
      }),
      decision: "Tersimpan",
    });

    return NextResponse.json({ success: true, message: "Pengaturan toko berhasil disimpan." });
  } catch (err) {
    console.error("POST /api/settings error:", err);
    return NextResponse.json({ error: "Gagal menyimpan pengaturan." }, { status: 500 });
  }
}
