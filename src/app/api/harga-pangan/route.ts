import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { stores } from "@/db/schema";
import { requireUser } from "@/lib/auth";

const BASE_URL = "https://harga-pangan.fly.dev";

export async function GET(request: NextRequest) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("mode") || "terbaru";
  const komoditas = searchParams.get("komoditas")?.trim() || "";
  const provinsiParam = searchParams.get("provinsi")?.trim() || "";
  const kotaParam = searchParams.get("kota")?.trim() || "";
  const hari = searchParams.get("hari")?.trim() || "30";
  const level = searchParams.get("level")?.trim() || "";
  const useAll = searchParams.get("all") === "1";

  // Ambil lokasi toko user yang login (sebagai default wilayah)
  const [store] = await db
    .select({
      province: stores.province,
      county: stores.county,
    })
    .from(stores)
    .where(eq(stores.id, auth.user.storeId))
    .limit(1);

  const userProvince = store?.province || "";
  const userCounty = store?.county || "";

  let targetUrl = "";

  if (mode === "komoditas") {
    targetUrl = `${BASE_URL}/komoditas`;
  } else if (mode === "wilayah") {
    const qs = new URLSearchParams();
    if (level) qs.set("level", level);
    if (provinsiParam) qs.set("provinsi", provinsiParam);
    targetUrl = `${BASE_URL}/wilayah${qs.toString() ? `?${qs.toString()}` : ""}`;
  } else if (mode === "historis") {
    const qs = new URLSearchParams();
    if (komoditas) qs.set("komoditas", komoditas);
    if (kotaParam) qs.set("kota", kotaParam);
    else if (provinsiParam) qs.set("provinsi", provinsiParam);
    else if (userCounty) qs.set("kota", userCounty);
    else if (userProvince) qs.set("provinsi", userProvince);
    qs.set("hari", hari);
    targetUrl = `${BASE_URL}/harga/historis?${qs.toString()}`;
  } else {
    // mode === "terbaru"
    const qs = new URLSearchParams();
    if (komoditas) qs.set("komoditas", komoditas);
    if (!useAll) {
      if (kotaParam) qs.set("kota", kotaParam);
      if (provinsiParam) qs.set("provinsi", provinsiParam);
      if (!kotaParam && !provinsiParam && userProvince) {
        qs.set("provinsi", userProvince);
      }
    }
    targetUrl = `${BASE_URL}/harga/terbaru${qs.toString() ? `?${qs.toString()}` : ""}`;
  }

  try {
    const res = await fetch(targetUrl, {
      next: { revalidate: 300 }, // cache 5 menit di server Next.js
      headers: {
        "User-Agent": "Warvis/1.0 (+https://warvis.vercel.app)",
      },
    });

    const data = await res.json();
    if (!res.ok) {
      return NextResponse.json(
        { error: data?.error || "Gagal mengambil data dari API Harga Pangan." },
        { status: res.status }
      );
    }

    return NextResponse.json({
      ...data,
      userLocation: {
        province: userProvince,
        county: userCounty,
      },
    });
  } catch (err) {
    console.error("GET /api/harga-pangan error:", err);
    return NextResponse.json(
      { error: "API Harga Pangan sedang tidak dapat diakses." },
      { status: 502 }
    );
  }
}
