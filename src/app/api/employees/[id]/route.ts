import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, ensureTables } from "@/db";
import { authSessions, users } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { hashPassword } from "@/lib/password";

const employeeActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("deactivate") }),
  z.object({ action: z.literal("reset_password"), password: z.string().min(8).max(128) }),
]);

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["owner"]);
  if (!auth.ok) return auth.response;
  await ensureTables();

  const { id } = await params;
  const parsed = employeeActionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Aksi karyawan tidak valid." }, { status: 400 });
  }
  if (id === auth.user.id) {
    return NextResponse.json({ error: "Pemilik tidak dapat menonaktifkan dirinya sendiri." }, { status: 400 });
  }

  const scope = and(eq(users.id, id), eq(users.storeId, auth.user.storeId), eq(users.role, "employee"));
  const [employee] = await db.select({ id: users.id }).from(users).where(scope).limit(1);
  if (!employee) {
    return NextResponse.json({ error: "Karyawan tidak ditemukan." }, { status: 404 });
  }

  if (parsed.data.action === "deactivate") {
    await db.update(users).set({ active: false, updatedAt: new Date().toISOString() }).where(scope);
    await db.delete(authSessions).where(eq(authSessions.userId, id));
  } else {
    await db
      .update(users)
      .set({
        passwordHash: await hashPassword(parsed.data.password),
        updatedAt: new Date().toISOString(),
      })
      .where(scope);
    await db.delete(authSessions).where(eq(authSessions.userId, id));
  }

  return NextResponse.json({ success: true });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["owner"]);
  if (!auth.ok) return auth.response;
  await ensureTables();
  const { id } = await params;
  if (id === auth.user.id) {
    return NextResponse.json({ error: "Pemilik tidak dapat menghapus dirinya sendiri." }, { status: 400 });
  }

  const result = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, id), eq(users.storeId, auth.user.storeId), eq(users.role, "employee")))
    .limit(1);
  if (!result.length) {
    return NextResponse.json({ error: "Karyawan tidak ditemukan." }, { status: 404 });
  }
  await db.delete(authSessions).where(eq(authSessions.userId, id));
  await db
    .delete(users)
    .where(and(eq(users.id, id), eq(users.storeId, auth.user.storeId), eq(users.role, "employee")));
  return NextResponse.json({ success: true });
}
