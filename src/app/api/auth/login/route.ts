import { or, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, ensureTables } from "@/db";
import { users } from "@/db/schema";
import {
  clearLoginFailures,
  createSession,
  isLoginLocked,
  recordFailedLogin,
  setSessionCookie,
} from "@/lib/auth";
import { verifyPassword } from "@/lib/password";

const loginSchema = z.object({
  identifier: z.string().trim().min(1).max(150),
  password: z.string().min(1).max(256),
});
const DUMMY_PASSWORD_HASH = `scrypt$${"0".repeat(32)}$${"0".repeat(128)}`;

export async function POST(request: Request) {
  await ensureTables();
  const parsed = loginSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Masukkan email/username dan password." }, { status: 400 });
  }

  const { identifier, password } = parsed.data;
  if (await isLoginLocked(identifier)) {
    return NextResponse.json(
      { error: "Login gagal atau sementara dibatasi. Coba lagi beberapa saat." },
      { status: 429 }
    );
  }

  const normalized = identifier.toLowerCase();
  const [user] = await db
    .select()
    .from(users)
    .where(
      or(
        sql`lower(${users.email}) = ${normalized}`,
        sql`lower(${users.username}) = ${normalized}`
      )
    )
    .limit(1);

  const valid = await verifyPassword(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
  if (!user || !valid || !user.active) {
    await recordFailedLogin(identifier);
    return NextResponse.json(
      { error: "Email/username atau password salah, atau akun tidak aktif." },
      { status: 401 }
    );
  }

  await clearLoginFailures(identifier);
  const session = await createSession(user.id);
  await setSessionCookie(session.token, session.expiresAt);

  return NextResponse.json({
    success: true,
    user: {
      id: user.id,
      storeId: user.storeId,
      name: user.name,
      email: user.email,
      username: user.username,
      role: user.role,
    },
  });
}
