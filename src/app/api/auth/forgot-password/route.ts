import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, ensureTables } from "@/db";
import { otpVerifications, users } from "@/db/schema";
import { generateOtpCode, hashOtpCode, OTP_EXPIRY_MS } from "@/lib/otp";
import { isGmailConfigured, sendWarvisEmail } from "@/lib/mailer";

const forgotSchema = z.object({
  email: z.string().trim().email("Masukkan alamat email yang valid.").max(150),
});

export async function POST(request: Request) {
  await ensureTables();
  const parsed = forgotSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Masukkan email yang valid." },
      { status: 400 }
    );
  }

  const email = parsed.data.email.toLowerCase();
  const [user] = await db
    .select({ id: users.id, name: users.name, email: users.email, active: users.active })
    .from(users)
    .where(sql`lower(${users.email}) = ${email}`)
    .limit(1);

  if (!user || !user.active) {
    return NextResponse.json(
      { error: "Email belum terdaftar atau akun tidak aktif. Periksa kembali email Anda." },
      { status: 404 }
    );
  }

  const code = generateOtpCode();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MS).toISOString();

  await db.delete(otpVerifications).where(eq(otpVerifications.email, `reset:${email}`));
  await db.insert(otpVerifications).values({
    id: `otp-${randomUUID()}`,
    email: `reset:${email}`,
    code: hashOtpCode(email, code),
    payloadJson: JSON.stringify({ userId: user.id, purpose: "reset_password" }),
    expiresAt,
    createdAt: now.toISOString(),
  });

  if (!isGmailConfigured()) {
    return NextResponse.json(
      { error: "Layanan email belum dikonfigurasi di server." },
      { status: 503 }
    );
  }

  try {
    await sendWarvisEmail({
      to: email,
      subject: "Kode Reset Password Akun WARVIS",
      text: `Halo ${user.name},\n\nKode OTP reset password Anda adalah: ${code}\nKode berlaku selama 10 menit.\n\nJika Anda tidak meminta reset password, abaikan email ini.`,
      html: `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:20px;border:2px solid #00142F;border-radius:8px;">
        <h2 style="color:#00142F;margin:0 0 8px;">Reset Password WARVIS</h2>
        <p style="color:#334155;">Halo <strong>${user.name}</strong>, gunakan kode OTP berikut untuk membuat password baru:</p>
        <div style="margin:16px 0;padding:14px;background:#FDCC22;color:#00142F;font-size:28px;font-weight:800;letter-spacing:6px;text-align:center;border:2px solid #00142F;border-radius:6px;">${code}</div>
        <p style="color:#64748B;font-size:12px;">Kode berlaku selama 10 menit. Abaikan email ini jika Anda tidak merasa meminta reset password.</p>
      </div>`,
    });
  } catch (err) {
    console.error("Forgot password email error:", err);
    return NextResponse.json(
      { error: "Gagal mengirim email OTP reset password. Coba lagi." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    success: true,
    message: "Kode OTP reset password telah dikirim ke email Anda.",
  });
}
