import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, ensureTables } from "@/db";
import { storeSettings } from "@/db/schema";
import { clearSession, getCurrentUser } from "@/lib/auth";

export async function POST() {
  const user = await getCurrentUser();
  if (user) {
    await ensureTables();
    await db
      .update(storeSettings)
      .set({
        syncToken: `WRV-${randomBytes(4).toString("hex").toUpperCase()}`,
        devicesJson: "[]",
        phoneDeviceName: "",
        phoneDeviceStatus: "terputus",
        updatedAt: new Date().toISOString(),
      })
      .where(eq(storeSettings.storeId, user.storeId));
  }
  await clearSession();
  return NextResponse.json({ success: true });
}
