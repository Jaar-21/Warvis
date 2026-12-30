import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { cache } from "react";
import { and, eq, gt } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { db, ensureTables } from "@/db";
import { authSessions, loginAttempts, users } from "@/db/schema";

export type UserRole = "owner" | "employee";

export interface CurrentUser {
  id: string;
  storeId: string;
  name: string;
  email: string | null;
  username: string | null;
  role: UserRole;
}

export type AuthResult =
  | { ok: true; user: CurrentUser }
  | { ok: false; response: NextResponse };

const SESSION_COOKIE = "warvis_session";
const SESSION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_LOGIN_FAILURES = 5;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

function sessionSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET harus diatur dengan minimal 32 karakter.");
  }
  return secret;
}

function hashSessionToken(token: string) {
  return createHmac("sha256", sessionSecret()).update(token).digest("hex");
}

function hashLoginIdentifier(identifier: string) {
  return createHash("sha256").update(identifier.trim().toLowerCase()).digest("hex");
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_LIFETIME_MS);

  await db.insert(authSessions).values({
    id: randomUUID(),
    userId,
    tokenHash: hashSessionToken(token),
    createdAt: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
  });

  return { token, expiresAt };
}

export async function setSessionCookie(token: string, expiresAt: Date) {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function clearSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    await ensureTables();
    await db
      .delete(authSessions)
      .where(eq(authSessions.tokenHash, hashSessionToken(token)));
  }
  cookieStore.delete(SESSION_COOKIE);
}

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  await ensureTables();

  const [record] = await db
    .select({
      id: users.id,
      storeId: users.storeId,
      name: users.name,
      email: users.email,
      username: users.username,
      role: users.role,
      active: users.active,
    })
    .from(authSessions)
    .innerJoin(users, eq(authSessions.userId, users.id))
    .where(
      and(
        eq(authSessions.tokenHash, hashSessionToken(token)),
        gt(authSessions.expiresAt, new Date().toISOString())
      )
    )
    .limit(1);

  if (!record || !record.active) return null;
  return {
    id: record.id,
    storeId: record.storeId,
    name: record.name,
    email: record.email,
    username: record.username,
    role: record.role as UserRole,
  };
});

export async function requireUser(): Promise<AuthResult> {
  const user = await getCurrentUser();
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Silakan login untuk melanjutkan." }, { status: 401 }),
    };
  }
  return { ok: true, user };
}

export async function requireRole(roles: readonly UserRole[]): Promise<AuthResult> {
  const result = await requireUser();
  if (!result.ok) return result;
  if (!roles.includes(result.user.role)) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Anda tidak memiliki izin untuk tindakan ini." }, { status: 403 }),
    };
  }
  return result;
}

export async function requirePageRole(roles: readonly UserRole[]) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!roles.includes(user.role)) redirect("/");
  return user;
}

export async function isLoginLocked(identifier: string) {
  const [attempt] = await db
    .select()
    .from(loginAttempts)
    .where(eq(loginAttempts.identifierHash, hashLoginIdentifier(identifier)))
    .limit(1);
  return Boolean(attempt?.lockedUntil && attempt.lockedUntil > new Date().toISOString());
}

export async function recordFailedLogin(identifier: string) {
  const identifierHash = hashLoginIdentifier(identifier);
  const [attempt] = await db
    .select()
    .from(loginAttempts)
    .where(eq(loginAttempts.identifierHash, identifierHash))
    .limit(1);
  const failures = (attempt?.failures ?? 0) + 1;
  const now = new Date().toISOString();
  const lockedUntil =
    failures >= MAX_LOGIN_FAILURES
      ? new Date(Date.now() + LOGIN_LOCKOUT_MS).toISOString()
      : null;

  await db
    .insert(loginAttempts)
    .values({ identifierHash, failures, lockedUntil, updatedAt: now })
    .onConflictDoUpdate({
      target: loginAttempts.identifierHash,
      set: { failures, lockedUntil, updatedAt: now },
    });
}

export async function clearLoginFailures(identifier: string) {
  await db
    .delete(loginAttempts)
    .where(eq(loginAttempts.identifierHash, hashLoginIdentifier(identifier)));
}
