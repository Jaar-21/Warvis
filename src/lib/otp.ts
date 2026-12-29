import { createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { otpVerifications, promoRules, stores, storeSettings, users } from "@/db/schema";
import { PROVINCE_MAPS, PROVINCE_NAMES } from "@/lib/provinces";

export const OTP_EXPIRY_MINUTES = 10;
export const OTP_EXPIRY_MS = OTP_EXPIRY_MINUTES * 60 * 1000;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;

export interface PendingRegistrationPayload {
  name: string;
  email: string;
  passwordHash: string;
  storeName: string;
  province: string;
  county: string;
}

export const registrationSchema = z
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

export const verifyOtpSchema = z.object({
  email: z.string().trim().email().max(150),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Kode OTP harus terdiri dari 6 digit angka."),
});

export const resendOtpSchema = z.object({
  email: z.string().trim().email().max(150),
});

function otpSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET harus diatur dengan minimal 32 karakter.");
  }
  return secret;
}

export function generateOtpCode(): string {
  return randomInt(100000, 1000000).toString();
}

export function hashOtpCode(email: string, code: string): string {
  const normalizedEmail = email.trim().toLowerCase();
  return createHmac("sha256", otpSecret())
    .update(`warvis-otp:${normalizedEmail}:${code.trim()}`)
    .digest("hex");
}

export function verifyOtpHash(email: string, code: string, storedHash: string): boolean {
  const expected = Buffer.from(storedHash, "hex");
  const actual = Buffer.from(hashOtpCode(email, code), "hex");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

// shortcut: email OTP bypassed for testing; set REQUIRE_EMAIL_OTP=true in production to re-enable
export function isEmailOtpRequired(): boolean {
  return process.env.REQUIRE_EMAIL_OTP === "true";
}

const DEFAULT_PROMO_RULES = [
  { name: "Promo Ringan (15–30 hari)", minDaysLeft: 15, maxDaysLeft: 30, discountPct: 10 },
  { name: "Promo Sedang (8–14 hari)", minDaysLeft: 8, maxDaysLeft: 14, discountPct: 20 },
  { name: "Promo Akhir (1–7 hari)", minDaysLeft: 1, maxDaysLeft: 7, discountPct: 30 },
  { name: "Tarik dari Rak (≤ 0 hari)", minDaysLeft: -999, maxDaysLeft: 0, discountPct: 0 },
];

export async function createRegisteredStoreAccount(
  payload: PendingRegistrationPayload
): Promise<{ storeId: string; ownerId: string }> {
  const email = payload.email.toLowerCase();
  const now = new Date().toISOString();
  const storeId = `store-${randomUUID()}`;
  const ownerId = `user-${randomUUID()}`;

  await db.transaction(async (tx) => {
    await tx.insert(stores).values({
      id: storeId,
      name: payload.storeName,
      province: payload.province,
      county: payload.county,
      createdAt: now,
    });
    await tx.insert(users).values({
      id: ownerId,
      storeId,
      name: payload.name,
      email,
      username: null,
      passwordHash: payload.passwordHash,
      role: "owner",
      active: true,
      createdAt: now,
      updatedAt: now,
    });
    await tx.insert(storeSettings).values({
      id: storeId,
      storeId,
      storeName: payload.storeName,
      ownerName: payload.name,
      province: payload.province,
      homeRegion: payload.county,
      compareRegionsJson: "[]",
      minMarginPct: 5,
      syncToken: `WRV-${randomBytes(4).toString("hex").toUpperCase()}`,
      phoneDeviceName: "Perangkat Utama",
      phoneDeviceStatus: "terputus",
      devicesJson: "[]",
      notificationEmail: email,
      emailAlertsEnabled: false,
      updatedAt: now,
    });
    for (let index = 0; index < DEFAULT_PROMO_RULES.length; index++) {
      const rule = DEFAULT_PROMO_RULES[index];
      await tx.insert(promoRules).values({
        id: `${storeId}-rule-${index + 1}`,
        storeId,
        name: rule.name,
        minDaysLeft: rule.minDaysLeft,
        maxDaysLeft: rule.maxDaysLeft,
        discountPct: rule.discountPct,
        minMarginPct: 5,
        active: true,
      });
    }
    await tx.delete(otpVerifications).where(eq(otpVerifications.email, email));
  });

  return { storeId, ownerId };
}
