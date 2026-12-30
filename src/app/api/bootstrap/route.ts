import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { loadBootstrapData } from "@/lib/bootstrap";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const auth = await requireUser();
    if (!auth.ok) return auth.response;

    const payload = await loadBootstrapData(
      auth.user.storeId,
      auth.user.role === "owner"
    );

    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (err) {
    console.error("GET /api/bootstrap error:", err);
    return NextResponse.json(
      { error: "Gagal memuat data Warvis dari database." },
      { status: 500 }
    );
  }
}
