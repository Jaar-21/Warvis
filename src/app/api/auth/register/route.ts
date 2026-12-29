import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, ensureTables } from "@/db";
import { otpVerifications, users } from "@/db/schema";
import { createSession, setSessionCookie } from "@/lib/auth";
import { buildOtpEmailHtml } from "@/lib/email-templates";
import { isGmailConfigured, sendWarvisEmail } from "@/lib/mailer";
import {
  createRegisteredStoreAccount,
  generateOtpCode,
  hashOtpCode,
  isEmailOtpRequired,
  OTP_EXPIRY_MINUTES,
  OTP_EXPIRY_MS,
  OTP_RESEND_COOLDOWN_SECONDS,
  registrationSchema,
  type PendingRegistrationPayload,
} from "@/lib/otp";
import { hashPassword } from "@/lib/password";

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
    .where(sql`lower(${users.email}) = ${email}`)
    .limit(1);
  if (existing) {
    return NextResponse.json(
      { error: "Email sudah terdaftar. Silakan gunakan email lain atau langsung masuk." },
      { status: 409 }
    );
  }

  const passwordHash = await hashPassword(input.password);
  const payload: PendingRegistrationPayload = {
    name: input.name,
    email,
    passwordHash,
    storeName: input.storeName,
    province: input.province,
    county: input.county,
  };

  if (!isEmailOtpRequired()) {
    const { ownerId } = await createRegisteredStoreAccount(payload);
    const session = await createSession(ownerId);
    await setSessionCookie(session.token, session.expiresAt);
    return NextResponse.json(
      { success: true, requiresOtp: false, redirectTo: "/" },
      { status: 201 }
    );
  }

  if (!isGmailConfigured()) {
    return NextResponse.json(
      {
        error:
          "Layanan email OTP belum dikonfigurasi. Hubungi admin untuk mengatur GMAIL_USER dan GMAIL_APP_PASSWORD.",
      },
      { status: 500 }
    );
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MS).toISOString();
  const otpCode = generateOtpCode();
  const otpId = `otp-${randomUUID()}`;

  await db.delete(otpVerifications).where(eq(otpVerifications.email, email));
  await db.insert(otpVerifications).values({
    id: otpId,
    email,
    code: hashOtpCode(email, otpCode),
    payloadJson: JSON.stringify(payload),
    expiresAt,
    createdAt: now.toISOString(),
  });

  try {
    await sendWarvisEmail({
      to: email,
      subject: `${otpCode} adalah kode verifikasi OTP WARVIS Anda`,
      html: buildOtpEmailHtml({
        name: input.name,
        storeName: input.storeName,
        code: otpCode,
        expiresMinutes: OTP_EXPIRY_MINUTES,
      }),
      text: `Halo ${input.name}, kode OTP verifikasi pendaftaran WARVIS Anda adalah ${otpCode}. Kode ini berlaku selama ${OTP_EXPIRY_MINUTES} menit.`,
    });
  } catch (error) {
    await db.delete(otpVerifications).where(eq(otpVerifications.id, otpId));
    console.error("[auth/register] Failed to send OTP email:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? `Gagal mengirim kode OTP ke email: ${error.message}`
            : "Gagal mengirim kode OTP ke email. Coba beberapa saat lagi.",
      },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      success: true,
      requiresOtp: true,
      email,
      expiresMinutes: OTP_EXPIRY_MINUTES,
      cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    },
    { status: 200 }
  );
}
