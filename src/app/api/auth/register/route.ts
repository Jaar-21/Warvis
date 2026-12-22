import { randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { client, db, ensureTables } from "@/db";
import { users } from "@/db/schema";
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
    province: z.string().refine((value) => PROVINCE_NAMES.includes(value), "Pilih provinsi yang tersedia."),
    county: z.string().trim().min(2).max(100),
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "Konfirmasi password tidak sama.",
  })
  .refine(
    (value) => PROVINCE_MAPS[value.province]?.counties.some((county) => county.name === value.county),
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
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing) {
    return NextResponse.json({ error: "Email tidak dapat digunakan untuk registrasi." }, { status: 409 });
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
  await client.batch(
    [
      {
        sql: "INSERT INTO stores (id, name, province, county, created_at) VALUES (?, ?, ?, ?, ?)",
        args: [storeId, input.storeName, input.province, input.county, now],
      },
      {
        sql: `INSERT INTO users
          (id, store_id, name, email, username, password_hash, role, active, created_at, updated_at)
          VALUES (?, ?, ?, ?, NULL, ?, 'owner', 1, ?, ?)`,
        args: [ownerId, storeId, input.name, email, passwordHash, now, now],
      },
      {
        sql: `INSERT INTO store_settings
          (id, store_id, store_name, owner_name, province, home_region, compare_regions_json,
          min_margin_pct, sync_token, phone_device_name, phone_device_status, devices_json,
          notification_email, email_alerts_enabled, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, '[]', 5, ?, 'Perangkat Utama', 'terputus', '[]', '', 0, ?)`,
        args: [
          storeId,
          storeId,
          input.storeName,
          input.name,
          input.province,
          input.county,
          `WRV-${randomBytes(4).toString("hex").toUpperCase()}`,
          now,
        ],
      },
      ...defaults.map((rule, index) => ({
        sql: `INSERT INTO promo_rules
          (id, store_id, name, min_days_left, max_days_left, discount_pct, min_margin_pct, active)
          VALUES (?, ?, ?, ?, ?, ?, 5, 1)`,
        args: [
          `${storeId}-rule-${index + 1}`,
          storeId,
          rule.name,
          rule.minDaysLeft,
          rule.maxDaysLeft,
          rule.discountPct,
        ],
      })),
    ],
    "write"
  );

  const session = await createSession(ownerId);
  await setSessionCookie(session.token, session.expiresAt);
  return NextResponse.json({ success: true }, { status: 201 });
}
