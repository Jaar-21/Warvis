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
  ip?: string;
  os?: string;
}

function getClientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "";
  const real = req.headers.get("x-real-ip")?.trim() || "";
  const raw = fwd || real;
  return raw.replace(/^::ffff:/i, "");
}

function getClientOs(req: Request): string {
  const ua = req.headers.get("user-agent") || "";
  if (/iphone/i.test(ua)) return "iPhone";
  if (/ipad/i.test(ua)) return "iPad";
  if (/android/i.test(ua)) {
    const m = ua.match(/Android[^;]*;\s*([^;)]+?)(?:\s+Build\/|\))/i);
    const model = m?.[1]?.trim();
    if (model && model.toLowerCase() !== "k" && model.length >= 2) {
      return `${model} (Android)`;
    }
    return "Android";
  }
  if (/windows/i.test(ua)) return "Windows";
  if (/macintosh|mac os/i.test(ua)) return "Mac";
  return "Perangkat";
}

const pairSchema = z.object({
  deviceId: z.string().trim().max(80).optional(),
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

export async function GET(req: Request) {
  try {
    await ensureTables();
    const { searchParams } = new URL(req.url);
    const tokenParam =
      req.headers.get("x-warvis-sync-token")?.trim() ||
      searchParams.get("token")?.trim() ||
      "";

    if (tokenParam) {
      const allSettings = await db.select().from(storeSettings);
      const matched = allSettings.find(
        (s) => s.syncToken.trim().toUpperCase() === tokenParam.toUpperCase()
      );
      if (!matched) {
        return NextResponse.json(
          { error: "Token sinkronisasi tidak valid." },
          { status: 403 }
        );
      }
      return NextResponse.json({
        storeId: matched.storeId,
        storeName: matched.storeName,
        userName: "HP Pemindai",
        userRole: "scanner",
        syncToken: matched.syncToken,
        devices: parseDevices(matched.devicesJson),
      });
    }

    const auth = await requireRole(["owner", "employee"]);
    if (!auth.ok) return auth.response;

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
    await ensureTables();
    const raw = await req.json();
    const parsed = pairSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Nama perangkat tidak valid (minimal 2 karakter)." },
        { status: 400 }
      );
    }

    const headerToken = req.headers.get("x-warvis-sync-token")?.trim() || "";
    const providedToken = (parsed.data.syncToken || headerToken).trim();

    let settings: (typeof storeSettings.$inferSelect) | undefined;
    let actorName = "HP Pemindai (QR)";

    if (providedToken) {
      const allSettings = await db.select().from(storeSettings);
      settings = allSettings.find(
        (s) => s.syncToken.trim().toUpperCase() === providedToken.toUpperCase()
      );
      if (!settings) {
        return NextResponse.json(
          { error: "Token sinkronisasi tidak cocok dengan toko mana pun." },
          { status: 403 }
        );
      }
    } else {
      const auth = await requireRole(["owner", "employee"]);
      if (!auth.ok) return auth.response;
      actorName = auth.user.name;
      const [found] = await db
        .select()
        .from(storeSettings)
        .where(eq(storeSettings.storeId, auth.user.storeId))
        .limit(1);
      settings = found;
    }

    if (!settings) {
      return NextResponse.json(
        { error: "Pengaturan toko belum tersedia." },
        { status: 404 }
      );
    }

    const clientIp = getClientIp(req);
    const clientOs = getClientOs(req);
    const reqDeviceId = parsed.data.deviceId?.trim() || "";
    const devices = parseDevices(settings.devicesJson);
    const targetIdx = devices.findIndex((d) =>
      reqDeviceId
        ? d.id === reqDeviceId
        : clientIp && d.ip
        ? d.ip === clientIp
        : d.name.trim().toLowerCase() === parsed.data.deviceName.toLowerCase() && !d.ip
    );
    const roleLabel = parsed.data.role || "Pemindai Kasir / Nota";
    const displayName =
      parsed.data.deviceName === "HP Pemindai" && clientOs !== "Perangkat"
        ? `HP Pemindai (${clientOs})`
        : parsed.data.deviceName;

    let activeDevice: PairedDevice;
    if (targetIdx >= 0) {
      activeDevice = {
        ...devices[targetIdx],
        name: displayName,
        role: parsed.data.role || devices[targetIdx].role,
        status: "terhubung",
        ...(clientIp ? { ip: clientIp } : {}),
        ...(clientOs ? { os: clientOs } : {}),
      };
      devices[targetIdx] = activeDevice;
    } else {
      activeDevice = {
        id: reqDeviceId || `dev-${Date.now()}`,
        name: displayName,
        role: roleLabel,
        status: "terhubung",
        ...(clientIp ? { ip: clientIp } : {}),
        ...(clientOs ? { os: clientOs } : {}),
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
      .where(eq(storeSettings.storeId, settings.storeId));

    await db.insert(auditLog).values({
      id: `al-${Date.now()}`,
      storeId: settings.storeId,
      action: `Hubungkan Perangkat: ${activeDevice.name}`,
      actor: actorName,
      actorUserId: null,
      actorRole: providedToken ? "scanner" : "user",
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

export async function DELETE(req: Request) {
  try {
    await ensureTables();
    const body = (await req.json().catch(() => ({}))) as {
      deviceId?: string;
      deviceName?: string;
      ip?: string;
      syncToken?: string;
    };
    const headerToken = req.headers.get("x-warvis-sync-token")?.trim() || "";
    const providedToken = (body.syncToken || headerToken).trim();

    let settings: (typeof storeSettings.$inferSelect) | undefined;
    if (providedToken) {
      const allSettings = await db.select().from(storeSettings);
      settings = allSettings.find(
        (s) => s.syncToken.trim().toUpperCase() === providedToken.toUpperCase()
      );
      if (!settings) {
        return NextResponse.json({ error: "Token tidak valid." }, { status: 403 });
      }
    } else {
      const auth = await requireRole(["owner", "employee"]);
      if (!auth.ok) return auth.response;
      const [found] = await db
        .select()
        .from(storeSettings)
        .where(eq(storeSettings.storeId, auth.user.storeId))
        .limit(1);
      settings = found;
    }

    if (!settings) {
      return NextResponse.json({ error: "Pengaturan toko belum tersedia." }, { status: 404 });
    }

    const reqDeviceId = (body.deviceId || "").trim();
    const clientIp = (body.ip || getClientIp(req)).trim();
    const targetName = (body.deviceName || "").trim().toLowerCase();
    const devices = parseDevices(settings.devicesJson).filter((d) => {
      if (reqDeviceId) return d.id !== reqDeviceId;
      if (clientIp && d.ip) return d.ip !== clientIp;
      if (targetName) return d.name.trim().toLowerCase() !== targetName;
      return false;
    });

    const now = new Date().toISOString();
    await db
      .update(storeSettings)
      .set({
        devicesJson: JSON.stringify(devices),
        phoneDeviceName: devices[0]?.name || "",
        phoneDeviceStatus: devices.some((d) => d.status === "terhubung") ? "terhubung" : "terputus",
        updatedAt: now,
      })
      .where(eq(storeSettings.storeId, settings.storeId));

    return NextResponse.json({ success: true, devices });
  } catch (err) {
    console.error("DELETE /api/scanner/pair error:", err);
    return NextResponse.json(
      { error: "Gagal memutus perangkat." },
      { status: 500 }
    );
  }
}
