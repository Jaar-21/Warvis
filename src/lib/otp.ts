import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { z } from "zod";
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
