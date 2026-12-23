import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, ensureTables } from "@/db";
import { auditLog, storeSettings } from "@/db/schema";
import { requireRole } from "@/lib/auth";

interface PairedDevice {
  id: string;
  name: string;
  role: string;
  status: "terhubung" | "terputus";
}

const pairSchema = z.object({
  deviceName: z.string().trim().min(2).max(80),
  role: z.string().trim().min(2).max(80).optional(),
  syncToken: z.string().trim().max(80).optional(),
});

function parseDevices(raw: string | null | undefined): PairedDevice[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PairedDevice[]) : [];
  } catch {
    return [];
  }
}

export async function GET() {
  try {
    const auth = await requireRole(["owner", "employee"]);
    if (!auth.ok) return auth.response;
    await ensureTables();

    const [settings] = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.storeId, auth.user.storeId))
      .limit(1);

    if (!settings) {
      return NextResponse.json(
        { error: "Pengaturan toko belum tersedia." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      storeId: auth.user.storeId,
      storeName: settings.storeName,
      userName: auth.user.name,
      userRole: auth.user.role,
      devices: parseDevices(settings.devicesJson),
      ...(auth.user.role === "owner" ? { syncToken: settings.syncToken } : {}),
    });
  } catch (err) {
    console.error("GET /api/scanner/pair error:", err);
    return NextResponse.json(
      { error: "Gagal memuat informasi perangkat." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireRole(["owner", "employee"]);
    if (!auth.ok) return auth.response;
    await ensureTables();

    const raw = await req.json();
    const parsed = pairSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Nama perangkat tidak valid (minimal 2 karakter)." },
        { status: 400 }
      );
    }

    const [settings] = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.storeId, auth.user.storeId))
      .limit(1);

    if (!settings) {
      return NextResponse.json(
        { error: "Pengaturan toko belum tersedia." },
        { status: 404 }
      );
    }

    if (
      parsed.data.syncToken &&
      parsed.data.syncToken.trim().toUpperCase() !==
        settings.syncToken.trim().toUpperCase()
    ) {
      return NextResponse.json(
        { error: "Token sinkronisasi tidak cocok dengan toko ini." },
        { status: 403 }
      );
    }

    const devices = parseDevices(settings.devicesJson);
    const targetIdx = devices.findIndex(
      (d) => d.name.trim().toLowerCase() === parsed.data.deviceName.toLowerCase()
    );
    const roleLabel = parsed.data.role || "Pemindai Kasir / Nota";

    let activeDevice: PairedDevice;
    if (targetIdx >= 0) {
      activeDevice = {
        ...devices[targetIdx],
        name: parsed.data.deviceName,
        role: parsed.data.role || devices[targetIdx].role,
        status: "terhubung",
      };
      devices[targetIdx] = activeDevice;
    } else {
      activeDevice = {
        id: `dev-${Date.now()}`,
        name: parsed.data.deviceName,
        role: roleLabel,
        status: "terhubung",
      };
      devices.push(activeDevice);
    }

    const now = new Date().toISOString();
    await db
      .update(storeSettings)
      .set({
        devicesJson: JSON.stringify(devices),
        phoneDeviceName: activeDevice.name,
        phoneDeviceStatus: "terhubung",
        updatedAt: now,
      })
      .where(eq(storeSettings.storeId, auth.user.storeId));

    await db.insert(auditLog).values({
      id: `al-${Date.now()}`,
      storeId: auth.user.storeId,
      action: `Hubungkan Perangkat: ${activeDevice.name}`,
      actor: auth.user.name,
      actorUserId: auth.user.id,
      actorRole: auth.user.role,
      createdAt: now,
      beforeJson: null,
      afterJson: JSON.stringify(activeDevice),
      decision: "Terhubung",
    });

    return NextResponse.json({
      success: true,
      device: activeDevice,
      devices,
      storeName: settings.storeName,
    });
  } catch (err) {
    console.error("POST /api/scanner/pair error:", err);
    return NextResponse.json(
      { error: "Gagal menghubungkan perangkat." },
      { status: 500 }
    );
  }
}
