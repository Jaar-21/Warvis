"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useWarvis } from "@/components/WarvisProvider";
import { formatRupiah, calculateRegionalDeltaPct, formatDateId } from "@/lib/utils";
import { Card, PageHeader } from "@/components/ui";

type WilayahHarga = {
  wilayah: {
    level: "provinsi" | "kabupaten_kota";
    nama: string;
    provinsi: string | null;
  };
  harga: number;
};

type KomoditasGroup = {
  komoditas: {
    id: string;
    nama: string;
    satuan: string;
  };
  harga: WilayahHarga[];
};

type ApiResponse = {
  sumber?: string;
  tanggal?: string;
  tanggal_update?: string;
  disclaimer?: string;
  data?: KomoditasGroup[];
  userLocation?: {
    province: string;
    county: string;
  };
  error?: string;
};

function normText(value: string): string {
  return value
    .toLowerCase()
    .replace(/^(kabupaten|kab\.?|kota)\s+/i, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export default function AnalisisWilayahPage() {
  const { data } = useWarvis();

  const [apiData, setApiData] = useState<ApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [selectedProvince, setSelectedProvince] = useState<string>("");
  const [selectedCommodityId, setSelectedCommodityId] = useState<string>("");
  const [showAllMatrix, setShowAllMatrix] = useState(false);

  const fetchPrices = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/harga-pangan?mode=terbaru&all=1");
      const json: ApiResponse = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Gagal mengambil data harga pangan.");
      }
      setApiData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat API Harga Pangan.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPrices();
  }, [fetchPrices]);

  const commodities = useMemo(() => apiData?.data ?? [], [apiData]);

  // Daftar seluruh provinsi yang tersedia dari API cakfan
  const provinceList = useMemo(() => {
    const set = new Set<string>();
    for (const group of commodities) {
      for (const h of group.harga) {
        if (h.wilayah.level === "provinsi") {
          set.add(h.wilayah.nama);
        } else if (h.wilayah.provinsi) {
          set.add(h.wilayah.provinsi);
        }
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "id"));
  }, [commodities]);

  const userProvinceRaw =
    apiData?.userLocation?.province || data.settings?.province || "DI Yogyakarta";
  const userCountyRaw =
    apiData?.userLocation?.county || data.settings?.homeRegion || "";

  // Pilih provinsi default sesuai lokasi toko user yang login
  const activeProvince = useMemo(() => {
    if (selectedProvince && provinceList.includes(selectedProvince)) {
      return selectedProvince;
    }
    if (provinceList.length === 0) return userProvinceRaw;
    const normUser = normText(userProvinceRaw);
    const matched = provinceList.find(
      (p) => normText(p) === normUser || normText(p).includes(normUser) || normUser.includes(normText(p))
    );
    return matched || provinceList[0];
  }, [selectedProvince, provinceList, userProvinceRaw]);

  const filteredCommodities = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commodities;
    return commodities.filter((c) => c.komoditas.nama.toLowerCase().includes(q));
  }, [commodities, query]);

  const activeGroup = useMemo(() => {
    if (filteredCommodities.length === 0) return commodities[0] || null;
    return (
      filteredCommodities.find((c) => c.komoditas.id === selectedCommodityId) ||
      filteredCommodities[0]
    );
  }, [filteredCommodities, commodities, selectedCommodityId]);

  // Daftar kota/kab di provinsi aktif (atau harga tingkat provinsi jika tidak ada kota)
  const regionEntries = useMemo(() => {
    if (!activeGroup) return [];
    const normProv = normText(activeProvince);
    const cities = activeGroup.harga.filter(
      (h) =>
        h.wilayah.level === "kabupaten_kota" &&
        h.wilayah.provinsi &&
        normText(h.wilayah.provinsi) === normProv &&
        h.harga > 0
    );
    if (cities.length > 0) return cities;
    return activeGroup.harga.filter(
      (h) =>
        h.wilayah.level === "provinsi" &&
        normText(h.wilayah.nama) === normProv &&
        h.harga > 0
    );
  }, [activeGroup, activeProvince]);

  const provinceStats = useMemo(() => {
    const prices = regionEntries.map((e) => e.harga);
    const avgPrice =
      prices.length > 0
        ? Math.round(prices.reduce((a, b) => a + b, 0) / prices.length)
        : 0;
    const sorted = [...regionEntries].sort((a, b) => a.harga - b.harga);
    const cheapest = sorted[0] || null;
    const highest = sorted[sorted.length - 1] || null;

    const normUserCounty = normText(userCountyRaw);
    const homeEntry =
      sorted.find((e) => normText(e.wilayah.nama) === normUserCounty) || null;

    const spreadPct =
      cheapest && highest && cheapest.harga > 0
        ? calculateRegionalDeltaPct(highest.harga, cheapest.harga)
        : 0;
    const deltaVsAvg =
      homeEntry && avgPrice > 0
        ? calculateRegionalDeltaPct(homeEntry.harga, avgPrice)
        : null;

    return {
      entries: sorted,
      avgPrice,
      cheapest,
      highest,
      homeEntry,
      spreadPct,
      deltaVsAvg,
    };
  }, [regionEntries, userCountyRaw]);

  // Daftar seluruh kota unik di provinsi aktif untuk tabel matriks
  const provinceCities = useMemo(() => {
    const set = new Set<string>();
    const normProv = normText(activeProvince);
    for (const group of commodities) {
      for (const h of group.harga) {
        if (
          h.wilayah.level === "kabupaten_kota" &&
          h.wilayah.provinsi &&
          normText(h.wilayah.provinsi) === normProv
        ) {
          set.add(h.wilayah.nama);
        }
      }
    }
    const list = Array.from(set).sort((a, b) => a.localeCompare(b, "id"));
    if (list.length > 0) return list;
    return [activeProvince];
  }, [commodities, activeProvince]);

  const aiHeadline = useMemo(() => {
    if (loading) return "Memuat harga live PIHPS...";
    if (!activeGroup || provinceStats.entries.length === 0) {
      return `Data belum tersedia untuk ${activeProvince}`;
    }
    if (provinceStats.homeEntry && provinceStats.deltaVsAvg !== null) {
      const name = provinceStats.homeEntry.wilayah.nama.replace(/^(Kab\.|Kota)\s+/i, "");
      if (provinceStats.deltaVsAvg > 0) {
        return `${name} +${provinceStats.deltaVsAvg}% di atas rata-rata ${activeProvince}`;
      }
      if (provinceStats.deltaVsAvg < 0) {
        return `${name} ${provinceStats.deltaVsAvg}% di bawah rata-rata ${activeProvince}`;
      }
      return `${name} sejajar rata-rata ${activeProvince}`;
    }
    return `Rentang harga ${activeGroup.komoditas.nama} di ${activeProvince}`;
  }, [loading, activeGroup, provinceStats, activeProvince]);

  const aiDetail = useMemo(() => {
    const { avgPrice, cheapest, highest, spreadPct } = provinceStats;
    if (!activeGroup || !cheapest || !highest) {
      return "Pilih provinsi atau komoditas lain untuk melihat rincian harga.";
    }
    const kotaNote =
      cheapest.wilayah.nama === highest.wilayah.nama
        ? `Harga acuan tingkat wilayah ${cheapest.wilayah.nama} adalah ${formatRupiah(
            cheapest.harga
          )}/${activeGroup.komoditas.satuan}.`
        : `Terendah di ${cheapest.wilayah.nama} (${formatRupiah(
            cheapest.harga
          )}) dan tertinggi di ${highest.wilayah.nama} (${formatRupiah(
            highest.harga
          )}, selisih ${spreadPct}%).`;

    return `Rata-rata ${activeGroup.komoditas.nama} adalah ${formatRupiah(
      avgPrice
    )}/${activeGroup.komoditas.satuan}. ${kotaNote} Sumber: harga eceran Pasar Tradisional PIHPS Bank Indonesia via agregator komunitas (cakfan/api-harga-pangan), diperbarui ${formatDateId(
      apiData?.tanggal
    )}.`;
  }, [provinceStats, activeGroup, apiData?.tanggal]);

  return (
    <div className="flex flex-col gap-6 pb-8">
      {/* Header + Province Dropdown + Search */}
      <PageHeader
        title={`Analisis Wilayah — ${activeProvince}`}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={activeProvince}
              onChange={(e) => setSelectedProvince(e.target.value)}
              aria-label="Pilih provinsi"
              className="min-h-10 px-3 py-1.5 bg-white border-[1.5px] border-light-primary rounded-md font-label text-[12px] font-bold text-light-primary focus:outline-none focus:ring-2 focus:ring-light-secondary-container"
            >
              {provinceList.length === 0 ? (
                <option value={userProvinceRaw}>{userProvinceRaw}</option>
              ) : (
                provinceList.map((prov) => (
                  <option key={prov} value={prov}>
                    {prov}
                  </option>
                ))
              )}
            </select>

            <div className="relative w-full sm:w-56">
              <span className="material-symbols-outlined absolute left-2.5 top-2.5 text-light-on-surface-variant text-[18px]">
                search
              </span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari komoditas..."
                className="w-full min-h-10 pl-9 pr-3 py-1.5 bg-white border-[1.5px] border-light-primary rounded-md font-body text-body-sm focus:outline-none focus:ring-2 focus:ring-light-secondary-container"
              />
            </div>

            <Link
              href="/pengaturan"
              className="inline-flex min-h-10 items-center px-3.5 py-1.5 bg-white text-light-primary border-[1.5px] border-light-primary rounded-md font-label text-[12px] font-bold hover:bg-light-secondary-container/40 whitespace-nowrap"
            >
              Ubah Lokasi Toko
            </Link>
          </div>
        }
      />

      {/* Error Banner */}
      {error && (
        <div className="p-4 bg-light-error-container text-light-on-error-container border-[1.5px] border-light-error rounded-md flex items-center justify-between gap-3">
          <span className="font-body text-body-sm">{error}</span>
          <button
            type="button"
            onClick={fetchPrices}
            className="px-3 py-1 bg-white text-light-error border border-light-error rounded-md font-label text-[12px] font-bold"
          >
            Coba lagi
          </button>
        </div>
      )}

      {/* Commodity Selector Pills (All 21 Real PIHPS Commodities) */}
      <div className="flex flex-wrap gap-2">
        {loading ? (
          <span className="font-mono text-[12px] text-light-on-surface-variant">
            Memuat 21 komoditas dari PIHPS...
          </span>
        ) : (
          filteredCommodities.map((c) => (
            <button
              key={c.komoditas.id}
              type="button"
              onClick={() => setSelectedCommodityId(c.komoditas.id)}
              className={`px-3 py-1.5 border-[1.5px] border-light-primary rounded-md font-label text-[12px] font-bold transition-colors ${
                activeGroup?.komoditas.id === c.komoditas.id
                  ? "bg-light-secondary-container text-light-on-secondary-container pixel-shadow-sm"
                  : "bg-white text-light-primary hover:bg-light-surface-container-low"
              }`}
            >
              {c.komoditas.nama}
            </button>
          ))
        )}
      </div>

      {/* Row 1: Calm 3-Card KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5 flex flex-col justify-between gap-2">
          <p className="font-label text-[12px] font-bold text-light-on-surface-variant">
            Rata-rata {activeProvince}
          </p>
          <div>
            <p className="font-headline text-[24px] leading-tight font-bold text-light-primary tabular-nums">
              {loading ? "Memuat..." : formatRupiah(provinceStats.avgPrice)}
              {!loading && activeGroup && (
                <span className="font-mono text-[12px] font-normal text-light-on-surface-variant">
                  /{activeGroup.komoditas.satuan}
                </span>
              )}
            </p>
            <p className="font-body text-[12px] text-light-on-surface-variant mt-1">
              {provinceStats.entries.length} wilayah · PIHPS Pasar Tradisional
            </p>
          </div>
        </Card>

        <Card className="p-5 flex flex-col justify-between gap-2">
          <p className="font-label text-[12px] font-bold text-success">
            Harga Terendah
          </p>
          <div>
            <p className="font-headline text-[24px] leading-tight font-bold text-success tabular-nums">
              {loading ? "Memuat..." : formatRupiah(provinceStats.cheapest?.harga ?? 0)}
            </p>
            <p className="font-body text-[12px] text-light-on-surface-variant mt-1">
              {provinceStats.cheapest?.wilayah.nama || "-"}
            </p>
          </div>
        </Card>

        <Card className="p-5 flex flex-col justify-between gap-2">
          <p className="font-label text-[12px] font-bold text-light-error">
            Harga Tertinggi
          </p>
          <div>
            <p className="font-headline text-[24px] leading-tight font-bold text-light-error tabular-nums">
              {loading ? "Memuat..." : formatRupiah(provinceStats.highest?.harga ?? 0)}
            </p>
            <p className="font-body text-[12px] text-light-on-surface-variant mt-1">
              {provinceStats.highest?.wilayah.nama || "-"} · selisih {provinceStats.spreadPct}%
            </p>
          </div>
        </Card>
      </section>

      {/* Row 2: Ranking + AI Insight */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Columns: Clean City/Province Ranking */}
        <section className="lg:col-span-7 bg-white border-2 border-light-primary rounded-md pixel-shadow overflow-hidden">
          <div className="px-4 py-3 bg-light-primary text-white border-b-2 border-light-primary flex items-center justify-between gap-2">
            <h2 className="font-headline text-[15px] font-bold text-light-secondary-container">
              Peringkat Harga — {activeGroup?.komoditas.nama || "-"}
            </h2>
            <span className="font-mono text-[11px] text-light-on-primary-container">
              {formatDateId(apiData?.tanggal)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-4 py-2.5 font-label text-[12px] font-bold">Wilayah</th>
                  <th className="px-4 py-2.5 font-label text-[12px] font-bold text-right">Harga</th>
                  <th className="px-4 py-2.5 font-label text-[12px] font-bold text-right">vs Rata²</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {loading ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-6 text-center font-body text-body-sm text-light-on-surface-variant">
                      Mengambil harga live dari API PIHPS...
                    </td>
                  </tr>
                ) : provinceStats.entries.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-6 text-center font-body text-body-sm text-light-on-surface-variant">
                      Belum ada data harga untuk provinsi ini.
                    </td>
                  </tr>
                ) : (
                  provinceStats.entries.map((entry) => {
                    const isHome = normText(entry.wilayah.nama) === normText(userCountyRaw);
                    const diff =
                      provinceStats.avgPrice > 0
                        ? calculateRegionalDeltaPct(entry.harga, provinceStats.avgPrice)
                        : null;
                    return (
                      <tr
                        key={`${entry.wilayah.level}-${entry.wilayah.nama}`}
                        className={isHome ? "bg-light-secondary-container/30" : ""}
                      >
                        <td className="px-4 py-3">
                          <span className="font-label text-[13px] font-bold text-light-primary">
                            {entry.wilayah.nama}
                          </span>
                          {isHome && (
                            <span className="ml-1.5 font-mono text-[10px] font-bold text-light-on-surface-variant">
                              (Toko)
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-[13px] text-right font-bold tabular-nums">
                          {formatRupiah(entry.harga)}
                        </td>
                        <td
                          className={`px-4 py-3 font-mono text-[12px] text-right font-bold tabular-nums ${
                            (diff ?? 0) > 0 ? "text-light-error" : "text-success"
                          }`}
                        >
                          {diff === null ? "-" : diff > 0 ? `+${diff}%` : `${diff}%`}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right 5 Columns: AI Insight + Source Card */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          <Card className="p-4 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-bold uppercase text-light-on-surface-variant">
                Regional Price Agent
              </span>
              <span className="px-1.5 py-0.5 border rounded-sm font-mono text-[10px] font-bold uppercase bg-light-primary text-light-secondary-container border-light-primary">
                PIHPS
              </span>
            </div>
            <p className="font-headline text-[16px] font-bold text-light-primary leading-snug">
              {aiHeadline}
            </p>
            <details open>
              <summary className="w-fit cursor-pointer list-none font-label text-[12px] font-bold text-light-primary underline underline-offset-2">
                Lihat rincian analisis
              </summary>
              <p className="mt-2 font-body text-[12px] text-light-on-surface-variant leading-relaxed border-l-2 border-light-outline-variant pl-2.5">
                {aiDetail}
              </p>
            </details>
          </Card>

          <Card className="p-4 flex flex-col gap-1.5 bg-light-surface-container-low">
            <p className="font-label text-[12px] font-bold text-light-primary">
              Cakupan Data Live
            </p>
            <p className="font-body text-[12px] text-light-on-surface-variant leading-relaxed">
              Menampilkan <strong>{commodities.length} komoditas</strong> dan{" "}
              <strong>{provinceList.length} provinsi</strong> langsung dari API{" "}
              <span className="font-mono">cakfan/api-harga-pangan</span> (harga eceran Pasar
              Tradisional PIHPS Bank Indonesia, cache 5 menit — tidak disimpan di database).
            </p>
          </Card>
        </div>
      </div>

      {/* Row 3: Collapsible All-Commodities Comparison Matrix */}
      <section className="bg-white border-[1.5px] border-light-primary rounded-md overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAllMatrix((open) => !open)}
          aria-expanded={showAllMatrix}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-light-surface-container-low transition-colors"
        >
          <div>
            <h2 className="font-headline text-[15px] font-bold text-light-primary">
              Matriks Harga Semua Komoditas ({filteredCommodities.length})
            </h2>
            <p className="font-body text-[12px] text-light-on-surface-variant mt-0.5">
              Buka untuk membandingkan seluruh komoditas di {activeProvince} sekaligus.
            </p>
          </div>
          <span className="material-symbols-outlined text-light-primary shrink-0">
            {showAllMatrix ? "expand_less" : "expand_more"}
          </span>
        </button>

        {showAllMatrix && (
          <div className="border-t-[1.5px] border-light-primary overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-4 py-2.5 font-label text-[11px] font-bold">Komoditas</th>
                  {provinceCities.map((city) => {
                    const isHome = normText(city) === normText(userCountyRaw);
                    return (
                      <th
                        key={city}
                        className={`px-3 py-2.5 font-label text-[11px] font-bold text-right ${
                          isHome ? "bg-light-secondary-container/40 text-light-primary" : ""
                        }`}
                      >
                        {city.replace(/^(Kab\.|Kota)\s+/i, "")}
                        {isHome ? " ★" : ""}
                      </th>
                    );
                  })}
                  <th className="px-3 py-2.5 font-label text-[11px] font-bold text-right">Rata-rata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {filteredCommodities.map((group) => {
                  const map = new Map<string, number>();
                  for (const h of group.harga) {
                    if (
                      h.wilayah.level === "kabupaten_kota" &&
                      h.wilayah.provinsi &&
                      normText(h.wilayah.provinsi) === normText(activeProvince)
                    ) {
                      map.set(h.wilayah.nama, h.harga);
                    } else if (
                      h.wilayah.level === "provinsi" &&
                      normText(h.wilayah.nama) === normText(activeProvince) &&
                      !map.has(activeProvince)
                    ) {
                      map.set(activeProvince, h.harga);
                    }
                  }
                  const vals = provinceCities.map((c) => map.get(c) ?? 0).filter((v) => v > 0);
                  const avg =
                    vals.length > 0
                      ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)
                      : 0;
                  return (
                    <tr
                      key={group.komoditas.id}
                      onClick={() => setSelectedCommodityId(group.komoditas.id)}
                      className={`cursor-pointer ${
                        activeGroup?.komoditas.id === group.komoditas.id
                          ? "bg-light-secondary-container/25"
                          : "hover:bg-light-surface-container-low"
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="font-label text-[12px] font-bold text-light-primary">
                          {group.komoditas.nama}
                        </div>
                        <div className="font-mono text-[10px] text-light-on-surface-variant">
                          per {group.komoditas.satuan}
                        </div>
                      </td>
                      {provinceCities.map((city) => {
                        const isHome = normText(city) === normText(userCountyRaw);
                        const val = map.get(city);
                        return (
                          <td
                            key={city}
                            className={`px-3 py-3 font-mono text-[12px] text-right tabular-nums ${
                              isHome ? "font-bold bg-light-secondary-container/20" : ""
                            }`}
                          >
                            {val ? formatRupiah(val) : "-"}
                          </td>
                        );
                      })}
                      <td className="px-3 py-3 font-mono text-[12px] text-right font-bold text-light-primary tabular-nums">
                        {avg > 0 ? formatRupiah(avg) : "-"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
