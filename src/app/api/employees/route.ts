import { randomUUID } from "node:crypto";
import { and, eq, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, ensureTables } from "@/db";
import { users } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { hashPassword } from "@/lib/password";

const employeeSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(150).optional().or(z.literal("")),
    username: z.string().trim().min(3).max(50).optional().or(z.literal("")),
    password: z.string().min(8).max(128),
  })
  .refine((value) => Boolean(value.email || value.username), {
    message: "Isi email atau username karyawan.",
  });

export async function GET() {
  const auth = await requireRole(["owner"]);
  if (!auth.ok) return auth.response;
  await ensureTables();

  const employees = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      username: users.username,
      active: users.active,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(and(eq(users.storeId, auth.user.storeId), eq(users.role, "employee")));
  return NextResponse.json({ employees });
}

export async function POST(request: Request) {
  const auth = await requireRole(["owner"]);
  if (!auth.ok) return auth.response;
  await ensureTables();

  const parsed = employeeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Data karyawan tidak valid." }, { status: 400 });
  }
  const input = parsed.data;
  const email = input.email ? input.email.toLowerCase() : null;
  const username = input.username ? input.username.toLowerCase() : null;
  const duplicateConditions = [
    email ? eq(users.email, email) : undefined,
    username ? eq(users.username, username) : undefined,
  ].filter((condition): condition is NonNullable<typeof condition> => Boolean(condition));
  const duplicate = await db
    .select({ id: users.id })
    .from(users)
    .where(or(...duplicateConditions))
    .limit(1);
  if (duplicate.length) {
    return NextResponse.json({ error: "Email atau username telah digunakan." }, { status: 409 });
  }

  const now = new Date().toISOString();
  await db.insert(users).values({
    id: `user-${randomUUID()}`,
    storeId: auth.user.storeId,
    name: input.name,
    email,
    username,
    passwordHash: await hashPassword(input.password),
    role: "employee",
    active: true,
    createdAt: now,
    updatedAt: now,
  });
  return NextResponse.json({ success: true }, { status: 201 });
}
