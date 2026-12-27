import { randomUUID } from "node:crypto";
import { desc, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, ensureTables } from "@/db";
import { otpVerifications, users } from "@/db/schema";
import { buildOtpEmailHtml } from "@/lib/email-templates";
import { isGmailConfigured, sendWarvisEmail } from "@/lib/mailer";
import {
  generateOtpCode,
  hashOtpCode,
  OTP_EXPIRY_MINUTES,
  OTP_EXPIRY_MS,
  OTP_RESEND_COOLDOWN_SECONDS,
  resendOtpSchema,
  type PendingRegistrationPayload,
} from "@/lib/otp";

export async function POST(request: Request) {
  await ensureTables();
  const parsed = resendOtpSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Alamat email tidak valid." }, { status: 400 });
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

  const email = parsed.data.email.toLowerCase();

  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`lower(${users.email}) = ${email}`)
    .limit(1);
  if (existing) {
    await db.delete(otpVerifications).where(eq(otpVerifications.email, email));
    return NextResponse.json(
      { error: "Email ini sudah terdaftar. Silakan langsung masuk." },
      { status: 409 }
    );
  }

  const [latest] = await db
    .select()
    .from(otpVerifications)
    .where(eq(otpVerifications.email, email))
    .orderBy(desc(otpVerifications.createdAt))
    .limit(1);

  if (!latest) {
    return NextResponse.json(
      {
        error:
          "Data registrasi sementara tidak ditemukan. Silakan isi ulang formulir pendaftaran.",
      },
      { status: 404 }
    );
  }

  const elapsedSeconds = Math.floor(
    (Date.now() - new Date(latest.createdAt).getTime()) / 1000
  );
  if (elapsedSeconds < OTP_RESEND_COOLDOWN_SECONDS) {
    const retryAfterSeconds = OTP_RESEND_COOLDOWN_SECONDS - elapsedSeconds;
    return NextResponse.json(
      {
        error: `Tunggu ${retryAfterSeconds} detik sebelum meminta kode OTP baru.`,
        retryAfterSeconds,
      },
      { status: 429 }
    );
  }

  let payload: PendingRegistrationPayload;
  try {
    payload = JSON.parse(latest.payloadJson) as PendingRegistrationPayload;
  } catch {
    return NextResponse.json(
      { error: "Data pendaftaran sementara rusak. Silakan daftar ulang." },
      { status: 400 }
    );
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MS).toISOString();
  const otpCode = generateOtpCode();
  const newOtpId = `otp-${randomUUID()}`;

  await db.insert(otpVerifications).values({
    id: newOtpId,
    email,
    code: hashOtpCode(email, otpCode),
    payloadJson: latest.payloadJson,
    expiresAt,
    createdAt: now.toISOString(),
  });

  try {
    await sendWarvisEmail({
      to: email,
      subject: `${otpCode} adalah kode verifikasi OTP WARVIS Anda`,
      html: buildOtpEmailHtml({
        name: payload.name,
        storeName: payload.storeName,
        code: otpCode,
        expiresMinutes: OTP_EXPIRY_MINUTES,
      }),
      text: `Halo ${payload.name}, kode OTP verifikasi pendaftaran WARVIS Anda yang baru adalah ${otpCode}. Kode ini berlaku selama ${OTP_EXPIRY_MINUTES} menit.`,
    });
  } catch (error) {
    await db.delete(otpVerifications).where(eq(otpVerifications.id, newOtpId));
    console.error("[auth/resend-otp] Failed to send OTP email:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? `Gagal mengirim ulang kode OTP: ${error.message}`
            : "Gagal mengirim ulang kode OTP. Coba lagi nanti.",
      },
      { status: 500 }
    );
  }

  await db.delete(otpVerifications).where(eq(otpVerifications.id, latest.id));

  return NextResponse.json(
    {
      success: true,
      email,
      expiresMinutes: OTP_EXPIRY_MINUTES,
      cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    },
    { status: 200 }
  );
}
