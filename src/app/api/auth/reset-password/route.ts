import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, ensureTables } from "@/db";
import { authSessions, otpVerifications, users } from "@/db/schema";
import { verifyOtpHash } from "@/lib/otp";
import { hashPassword } from "@/lib/password";

const resetSchema = z
  .object({
    email: z.string().trim().email("Email tidak valid.").max(150),
    code: z.string().trim().regex(/^\d{6}$/, "Kode OTP harus 6 digit angka."),
    newPassword: z.string().min(8, "Password minimal 8 karakter.").max(128),
    confirmPassword: z.string().min(8).max(128),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "Konfirmasi password tidak sama.",
  });

export async function POST(request: Request) {
  await ensureTables();
  const parsed = resetSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Data reset password tidak valid." },
      { status: 400 }
    );
  }

  const email = parsed.data.email.toLowerCase();
  const key = `reset:${email}`;

  const [otpRecord] = await db
    .select()
    .from(otpVerifications)
    .where(eq(otpVerifications.email, key))
    .orderBy(desc(otpVerifications.createdAt))
    .limit(1);

  if (!otpRecord) {
    return NextResponse.json(
      { error: "Kode OTP tidak ditemukan. Silakan minta kode reset baru." },
      { status: 400 }
    );
  }

  if (new Date(otpRecord.expiresAt).getTime() <= Date.now()) {
    await db.delete(otpVerifications).where(eq(otpVerifications.email, key));
    return NextResponse.json(
      { error: "Kode OTP sudah kedaluwarsa. Silakan minta ulang." },
      { status: 400 }
    );
  }

  if (!verifyOtpHash(email, parsed.data.code, otpRecord.code)) {
    return NextResponse.json(
      { error: "Kode OTP tidak cocok." },
      { status: 400 }
    );
  }

  let payload: { userId?: string };
  try {
    payload = JSON.parse(otpRecord.payloadJson) as { userId?: string };
  } catch {
    return NextResponse.json({ error: "Data reset tidak valid." }, { status: 400 });
  }

  if (!payload.userId) {
    return NextResponse.json({ error: "Pengguna tidak ditemukan." }, { status: 404 });
  }

  const newHash = await hashPassword(parsed.data.newPassword);
  const now = new Date().toISOString();

  await db
    .update(users)
    .set({ passwordHash: newHash, updatedAt: now })
    .where(eq(users.id, payload.userId));

  await db.delete(authSessions).where(eq(authSessions.userId, payload.userId));
  await db.delete(otpVerifications).where(eq(otpVerifications.email, key));

  return NextResponse.json({
    success: true,
    message: "Password berhasil diubah. Silakan masuk dengan password baru.",
  });
}
