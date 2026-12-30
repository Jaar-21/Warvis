import { NextResponse } from "next/server";
import { db, ensureTables } from "@/db";
import { storeSettings, auditLog, stores, users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { requireRole } from "@/lib/auth";

const settingsUpdateSchema = z.object({
  storeName: z
    .string()
    .trim()
    .min(2, "Nama toko minimal 2 karakter.")
    .max(100, "Nama toko maksimal 100 karakter."),
  ownerName: z
    .string()
    .trim()
    .min(2, "Nama pemilik minimal 2 karakter.")
    .max(100, "Nama pemilik maksimal 100 karakter."),
  province: z
    .string()
    .trim()
    .min(2, "Provinsi wajib dipilih.")
    .max(100, "Nama provinsi maksimal 100 karakter."),
  homeRegion: z
    .string()
    .trim()
    .min(2, "Kabupaten / Kota wajib dipilih.")
    .max(100, "Nama kabupaten / kota maksimal 100 karakter."),
  minMarginPct: z
    .number({ message: "Batas margin minimum harus berupa angka." })
    .int("Batas margin minimum harus bilangan bulat.")
    .min(0, "Batas margin minimum minimal 0%.")
    .max(50, "Batas margin minimum maksimal 50%."),
  maxPurchaseBudget: z
    .number({ message: "Batas belanja maksimal harus berupa angka." })
    .int("Batas belanja maksimal harus bilangan bulat.")
    .min(100000, "Batas belanja maksimal minimal Rp 100.000.")
    .max(2000000000, "Batas belanja maksimal maksimal Rp 2.000.000.000.")
    .optional(),
  phoneDeviceName: z.string().max(100).optional(),
  phoneDeviceStatus: z.enum(["terhubung", "terputus"]).optional(),
  syncToken: z.string().trim().min(4, "Token sinkronisasi minimal 4 karakter.").max(80).optional(),
  devicesJson: z.string().optional(),
  paymentMethodsJson: z.string().optional(),
  notificationEmail: z
    .string()
    .trim()
    .max(150, "Email notifikasi maksimal 150 karakter.")
    .refine(
      (val) => val === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
      "Format email notifikasi tidak valid."
    )
    .optional(),
  emailAlertsEnabled: z.boolean().optional(),
  emailScheduleFreq: z.enum(["harian", "senin_kamis", "mingguan"]).optional(),
  emailScheduleTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Format jam pengiriman harus HH:MM.")
    .optional(),
});

export async function POST(req: Request) {
  try {
    const auth = await requireRole(["owner"]);
    if (!auth.ok) return auth.response;
    await ensureTables();
    const raw = await req.json().catch(() => null);
    const parsed = settingsUpdateSchema.safeParse(raw);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message || "Data pengaturan tidak valid.",
          field: String(firstIssue?.path?.[0] ?? ""),
        },
        { status: 400 }
      );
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
            storeName: existing.storeName,
            province: existing.province,
            homeRegion: existing.homeRegion,
            maxPurchaseBudget: existing.maxPurchaseBudget,
          })
        : null,
      afterJson: JSON.stringify({
        storeName: parsed.data.storeName,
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

    const [updatedSettings] = await db.select().from(storeSettings).where(settingScope);

    return NextResponse.json({
      success: true,
      message: "Pengaturan toko berhasil disimpan.",
      settings: updatedSettings ?? null,
    });
  } catch (err) {
    console.error("POST /api/settings error:", err);
    return NextResponse.json({ error: "Gagal menyimpan pengaturan." }, { status: 500 });
  }
}
