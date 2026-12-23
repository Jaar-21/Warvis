import { randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, ensureTables } from "@/db";
import { promoRules, storeSettings, stores, users } from "@/db/schema";
import { createSession, setSessionCookie } from "@/lib/auth";
import { hashPassword } from "@/lib/password";
import { PROVINCE_MAPS, PROVINCE_NAMES } from "@/lib/provinces";

const registrationSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(150),
    password: z.string().min(8).max(128),
    confirmPassword: z.string().min(8).max(128),
    storeName: z.string().trim().min(2).max(100),
    province: z
      .string()
      .refine((value) => PROVINCE_NAMES.includes(value), "Pilih provinsi yang tersedia."),
    county: z.string().trim().min(2).max(100),
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "Konfirmasi password tidak sama.",
  })
  .refine(
    (value) =>
      PROVINCE_MAPS[value.province]?.counties.some((county) => county.name === value.county),
    {
      path: ["county"],
      message: "Kabupaten/kota tidak sesuai dengan provinsi.",
    }
  );

export async function POST(request: Request) {
  await ensureTables();
  const parsed = registrationSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Periksa kembali data registrasi.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const email = input.email.toLowerCase();
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (existing) {
    return NextResponse.json(
      { error: "Email tidak dapat digunakan untuk registrasi." },
      { status: 409 }
    );
  }

  const now = new Date().toISOString();
  const storeId = `store-${randomUUID()}`;
  const ownerId = `user-${randomUUID()}`;
  const passwordHash = await hashPassword(input.password);

  const defaults = [
    { name: "Promo Ringan (15–30 hari)", minDaysLeft: 15, maxDaysLeft: 30, discountPct: 10 },
    { name: "Promo Sedang (8–14 hari)", minDaysLeft: 8, maxDaysLeft: 14, discountPct: 20 },
    { name: "Promo Akhir (1–7 hari)", minDaysLeft: 1, maxDaysLeft: 7, discountPct: 30 },
    { name: "Tarik dari Rak (≤ 0 hari)", minDaysLeft: -999, maxDaysLeft: 0, discountPct: 0 },
  ];

  await db.transaction(async (tx) => {
    await tx.insert(stores).values({
      id: storeId,
      name: input.storeName,
      province: input.province,
      county: input.county,
      createdAt: now,
    });

    await tx.insert(users).values({
      id: ownerId,
      storeId,
      name: input.name,
      email,
      username: null,
      passwordHash,
      role: "owner",
      active: true,
      createdAt: now,
      updatedAt: now,
    });

    await tx.insert(storeSettings).values({
      id: storeId,
      storeId,
      storeName: input.storeName,
      ownerName: input.name,
      province: input.province,
      homeRegion: input.county,
      compareRegionsJson: "[]",
      minMarginPct: 5,
      syncToken: `WRV-${randomBytes(4).toString("hex").toUpperCase()}`,
      phoneDeviceName: "Perangkat Utama",
      phoneDeviceStatus: "terputus",
      devicesJson: "[]",
      notificationEmail: "",
      emailAlertsEnabled: false,
      updatedAt: now,
    });

    await tx.insert(promoRules).values(
      defaults.map((rule, index) => ({
        id: `${storeId}-rule-${index + 1}`,
        storeId,
        name: rule.name,
        minDaysLeft: rule.minDaysLeft,
        maxDaysLeft: rule.maxDaysLeft,
        discountPct: rule.discountPct,
        minMarginPct: 5,
        active: true,
      }))
    );
  });

  const session = await createSession(ownerId);
  await setSessionCookie(session.token, session.expiresAt);
  return NextResponse.json({ success: true }, { status: 201 });
}
