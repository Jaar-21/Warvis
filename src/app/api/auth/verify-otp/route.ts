import { desc, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, ensureTables } from "@/db";
import { otpVerifications, users } from "@/db/schema";
import { createSession, setSessionCookie } from "@/lib/auth";
import {
  createRegisteredStoreAccount,
  verifyOtpHash,
  verifyOtpSchema,
  type PendingRegistrationPayload,
} from "@/lib/otp";

export async function POST(request: Request) {
  await ensureTables();
  const parsed = verifyOtpSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message || "Masukkan email dan kode OTP 6 digit yang valid.",
      },
      { status: 400 }
    );
  }

  const email = parsed.data.email.toLowerCase();
  const code = parsed.data.code;

  const [otpRecord] = await db
    .select()
    .from(otpVerifications)
    .where(eq(otpVerifications.email, email))
    .orderBy(desc(otpVerifications.createdAt))
    .limit(1);

  if (!otpRecord) {
    const [alreadyRegistered] = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = ${email}`)
      .limit(1);

    if (alreadyRegistered) {
      return NextResponse.json(
        {
          error:
            "Akun dengan email ini sudah terverifikasi dan terdaftar. Silakan langsung masuk.",
          alreadyVerified: true,
        },
        { status: 409 }
      );
    }

    return NextResponse.json(
      {
        error:
          "Kode OTP tidak ditemukan untuk email ini. Silakan daftar ulang atau kirim ulang kode OTP.",
      },
      { status: 400 }
    );
  }

  if (new Date(otpRecord.expiresAt).getTime() <= Date.now()) {
    await db.delete(otpVerifications).where(eq(otpVerifications.email, email));
    return NextResponse.json(
      { error: "Kode OTP sudah kedaluwarsa. Silakan kirim ulang kode OTP baru." },
      { status: 400 }
    );
  }

  if (!verifyOtpHash(email, code, otpRecord.code)) {
    return NextResponse.json(
      { error: "Kode OTP tidak cocok. Periksa kembali kode 6 digit di email Anda." },
      { status: 400 }
    );
  }

  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`lower(${users.email}) = ${email}`)
    .limit(1);
  if (existing) {
    await db.delete(otpVerifications).where(eq(otpVerifications.email, email));
    return NextResponse.json(
      { error: "Email ini sudah terdaftar. Silakan langsung masuk ke akun Anda." },
      { status: 409 }
    );
  }

  let payload: PendingRegistrationPayload;
  try {
    payload = JSON.parse(otpRecord.payloadJson) as PendingRegistrationPayload;
    if (!payload.name || !payload.storeName || !payload.passwordHash || !payload.province || !payload.county) {
      throw new Error("Incomplete payload");
    }
  } catch {
    await db.delete(otpVerifications).where(eq(otpVerifications.email, email));
    return NextResponse.json(
      { error: "Data pendaftaran tidak valid atau rusak. Silakan daftar kembali." },
      { status: 400 }
    );
  }

  const { ownerId } = await createRegisteredStoreAccount({ ...payload, email });

  const session = await createSession(ownerId);
  await setSessionCookie(session.token, session.expiresAt);
  return NextResponse.json({ success: true, redirectTo: "/" }, { status: 201 });
}
