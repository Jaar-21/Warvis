"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useWarvis } from "@/components/WarvisProvider";
import { PROVINCE_MAPS, PROVINCE_NAMES, buildRegionalPriceMatrix } from "@/lib/provinces";
import { formatRupiah, calculateRegionalDeltaPct, formatDateId } from "@/lib/utils";
import { Card, PageHeader } from "@/components/ui";

const COMMODITY_BASES = [
  { name: "Beras Pandan Wangi", unit: "kg", basePrice: 14500 },
  { name: "Telur Ayam Ras", unit: "kg", basePrice: 27500 },
  { name: "Gula Pasir Lokal", unit: "kg", basePrice: 17200 },
  { name: "Minyak Goreng Kemasan", unit: "L", basePrice: 18000 },
  { name: "Daging Ayam Ras", unit: "kg", basePrice: 36500 },
  { name: "Daging Sapi Murni", unit: "kg", basePrice: 135000 },
  { name: "Bawang Merah", unit: "kg", basePrice: 38000 },
  { name: "Bawang Putih", unit: "kg", basePrice: 42000 },
  { name: "Cabai Rawit Merah", unit: "kg", basePrice: 58000 },
  { name: "Cabai Merah Keriting", unit: "kg", basePrice: 46000 },
  { name: "Tepung Terigu", unit: "kg", basePrice: 12500 },
  { name: "Susu UHT Full Cream 1L", unit: "ktk", basePrice: 18500 },
  { name: "Mi Instan Goreng 85g", unit: "bks", basePrice: 3200 },
  { name: "Kopi Sachet Susu (Renceng)", unit: "rcg", basePrice: 15500 },
  { name: "Teh Celup Isi 25", unit: "ktk", basePrice: 8500 },
  { name: "Kecap Manis Botol 275ml", unit: "btl", basePrice: 13500 },
  { name: "Saus Sambal Botol 275ml", unit: "btl", basePrice: 12000 },
  { name: "Garam Dapur 500g", unit: "bks", basePrice: 4500 },
  { name: "Sabun Cuci Piring 750ml", unit: "pch", basePrice: 14500 },
  { name: "Air Mineral Galon 19L", unit: "gln", basePrice: 21000 },
];

export default function AnalisisWilayahPage() {
  const { data } = useWarvis();
  const defaultProvince = data.settings?.province || "DI Yogyakarta";
  const [selectedProvince, setSelectedProvince] = useState<string>("");

  const province =
    selectedProvince && PROVINCE_MAPS[selectedProvince]
      ? selectedProvince
      : PROVINCE_MAPS[defaultProvince]
      ? defaultProvince
      : "DI Yogyakarta";

  const mapDef = PROVINCE_MAPS[province];
  const isUserProvince = province === defaultProvince;
  const homeRegion = isUserProvince
    ? mapDef.counties.find((c) => c.name === data.settings?.homeRegion)?.name ||
      mapDef.counties[0].name
    : mapDef.counties[0].name;

  const [query, setQuery] = useState("");
  const [selectedCommodity, setSelectedCommodity] = useState("Telur Ayam Ras");
  const [showAllMatrix, setShowAllMatrix] = useState(false);

  const filteredCommodities = useMemo(
    () =>
      COMMODITY_BASES.filter(
        (c) => !query || c.name.toLowerCase().includes(query.toLowerCase())
      ),
    [query]
  );

  const activeItem =
    filteredCommodities.find((c) => c.name === selectedCommodity) ||
    filteredCommodities[0] ||
    COMMODITY_BASES[0];

  const matrix = useMemo(
    () => buildRegionalPriceMatrix(province, activeItem.name, activeItem.basePrice),
    [province, activeItem]
  );

  const provinceStats = useMemo(() => {
    const entries = mapDef.counties.map((c) => ({
      county: c,
      entry: matrix[c.name],
    }));
    const prices = entries.map((e) => e.entry?.price ?? 0).filter((p) => p > 0);
    const avgPrice =
      prices.length > 0
        ? Math.round(prices.reduce((a, b) => a + b, 0) / prices.length)
        : 0;
    const sorted = [...entries].sort(
      (a, b) => (a.entry?.price ?? 999999) - (b.entry?.price ?? 999999)
    );
    const cheapest = sorted[0];
    const highest = sorted[sorted.length - 1];
    const homeEntry = matrix[homeRegion];
    const spreadPct =
      cheapest?.entry && highest?.entry
        ? calculateRegionalDeltaPct(highest.entry.price, cheapest.entry.price)
        : 0;
    const deltaVsAvg =
      homeEntry && avgPrice > 0
        ? calculateRegionalDeltaPct(homeEntry.price, avgPrice)
        : 0;
    return {
      entries: sorted,
      avgPrice,
      cheapest,
      highest,
      homeEntry,
      spreadPct,
      deltaVsAvg,
    };
  }, [mapDef.counties, matrix, homeRegion]);

  const homeShortName = homeRegion.replace(/^(Kab\.|Kota)\s+/i, "");

  const aiHeadline = useMemo(() => {
    const delta = provinceStats.deltaVsAvg ?? 0;
    if (delta > 0) return `${homeShortName} +${delta}% di atas rata-rata ${province}`;
    if (delta < 0) return `${homeShortName} ${delta}% di bawah rata-rata ${province}`;
    return `${homeShortName} sejajar rata-rata ${province}`;
  }, [provinceStats.deltaVsAvg, homeShortName, province]);

  const aiDetail = useMemo(() => {
    const { avgPrice, cheapest, highest, homeEntry, spreadPct } = provinceStats;
    if (!homeEntry || !cheapest?.entry || !highest?.entry) {
      return "Data harga provinsi sedang dimuat.";
    }
    return `Rata-rata ${activeItem.name} di ${mapDef.counties.length} kab/kota adalah ${formatRupiah(
      avgPrice
    )}/${activeItem.unit}. Terendah di ${cheapest.county.name} (${formatRupiah(
      cheapest.entry.price
    )}) dan tertinggi di ${highest.county.name} (${formatRupiah(
      highest.entry.price
    )}, selisih ${spreadPct}%). Data awal berlabel SINTETIS (simulasi baseline demo untuk ${PROVINCE_NAMES.length} provinsi × ${COMMODITY_BASES.length} komoditas) dan terpisah dari riwayat nota toko asli.`;
  }, [provinceStats, activeItem, mapDef.counties.length]);

  return (
    <div className="flex flex-col gap-6 pb-8">
      {/* Header + Province Selector + Search */}
      <PageHeader
        title={`Analisis Wilayah — ${province}`}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={province}
              onChange={(e) => setSelectedProvince(e.target.value)}
              aria-label="Pilih provinsi"
              className="min-h-10 px-3 py-1.5 bg-white border-[1.5px] border-light-primary rounded-md font-label text-[12px] font-bold text-light-primary focus:outline-none focus:ring-2 focus:ring-light-secondary-container"
            >
              {PROVINCE_NAMES.map((prov) => (
                <option key={prov} value={prov}>
                  {prov}
                </option>
              ))}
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

      {/* Commodity Selector Pills (20 distinct commodities) */}
      <div className="flex flex-wrap gap-2">
        {filteredCommodities.map((c) => (
          <button
            key={c.name}
            type="button"
            onClick={() => setSelectedCommodity(c.name)}
            className={`px-3 py-1.5 border-[1.5px] border-light-primary rounded-md font-label text-[12px] font-bold transition-colors ${
              activeItem.name === c.name
                ? "bg-light-secondary-container text-light-on-secondary-container pixel-shadow-sm"
                : "bg-white text-light-primary hover:bg-light-surface-container-low"
            }`}
          >
            {c.name}
          </button>
        ))}
      </div>

      {/* Row 1: Calm 3-Card KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5 flex flex-col justify-between gap-2">
          <p className="font-label text-[12px] font-bold text-light-on-surface-variant">
            Rata-rata {province}
          </p>
          <div>
            <p className="font-headline text-[24px] leading-tight font-bold text-light-primary tabular-nums">
              {formatRupiah(provinceStats.avgPrice)}
              <span className="font-mono text-[12px] font-normal text-light-on-surface-variant">
                /{activeItem.unit}
              </span>
            </p>
            <p className="font-body text-[12px] text-light-on-surface-variant mt-1">
              {mapDef.counties.length} kab/kota · data simulasi (baseline)
            </p>
          </div>
        </Card>

        <Card className="p-5 flex flex-col justify-between gap-2">
          <p className="font-label text-[12px] font-bold text-success">
            Harga Terendah
          </p>
          <div>
            <p className="font-headline text-[24px] leading-tight font-bold text-success tabular-nums">
              {formatRupiah(provinceStats.cheapest?.entry?.price ?? 0)}
            </p>
            <p className="font-body text-[12px] text-light-on-surface-variant mt-1">
              {provinceStats.cheapest?.county.name}
            </p>
          </div>
        </Card>

        <Card className="p-5 flex flex-col justify-between gap-2">
          <p className="font-label text-[12px] font-bold text-light-error">
            Harga Tertinggi
          </p>
          <div>
            <p className="font-headline text-[24px] leading-tight font-bold text-light-error tabular-nums">
              {formatRupiah(provinceStats.highest?.entry?.price ?? 0)}
            </p>
            <p className="font-body text-[12px] text-light-on-surface-variant mt-1">
              {provinceStats.highest?.county.name} · selisih {provinceStats.spreadPct}%
            </p>
          </div>
        </Card>
      </section>

      {/* Row 2: Focused 2-Column Map + Ranking */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Columns: Province Map */}
        <section className="lg:col-span-7 bg-light-primary text-white border-2 border-light-primary rounded-md p-4 pixel-shadow pixel-grid-navy flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-headline text-title-md font-bold text-light-secondary-container">
              {mapDef.centerLabel} — {activeItem.name}
            </h2>
            <span className="font-mono text-[11px] text-light-on-primary-container">
              {formatDateId(provinceStats.homeEntry?.date)}
            </span>
          </div>

          <div className="bg-[#0B2240] border border-light-on-primary-container/30 rounded-md overflow-hidden">
            <svg viewBox="0 0 600 360" className="w-full h-[300px] sm:h-[340px]">
              <defs>
                <pattern id="mapGrid" width="30" height="30" patternUnits="userSpaceOnUse">
                  <path
                    d="M 30 0 L 0 0 0 30"
                    fill="none"
                    stroke="rgba(253,204,34,0.08)"
                    strokeWidth="1"
                  />
                </pattern>
              </defs>
              <rect width="600" height="360" fill="url(#mapGrid)" />

              <path
                d={mapDef.outlinePath}
                fill="#163661"
                stroke="#FDCC22"
                strokeWidth="3"
                strokeLinejoin="round"
              />

              {mapDef.counties.map((county) => {
                const isHome = county.name === homeRegion;
                const isCheapest = county.id === provinceStats.cheapest?.county.id;
                const isHighest = county.id === provinceStats.highest?.county.id;
                const entry = matrix[county.name];

                const dotColor = isHome
                  ? "#FDCC22"
                  : isCheapest
                  ? "#DCFCE7"
                  : isHighest
                  ? "#FFDAD6"
                  : "#D5E3FF";
                const borderColor = isCheapest
                  ? "#15803D"
                  : isHighest
                  ? "#BA1A1A"
                  : "#00142F";

                return (
                  <g key={county.id}>
                    <circle
                      cx={county.x}
                      cy={county.y}
                      r={isHome || isCheapest ? 14 : 11}
                      fill={dotColor}
                      stroke={borderColor}
                      strokeWidth="3"
                    />
                    <circle cx={county.x} cy={county.y} r={4} fill="#00142F" />
                    <rect
                      x={county.x - 58}
                      y={county.y + 18}
                      width="116"
                      height="34"
                      rx="3"
                      fill={
                        isHome
                          ? "#FDCC22"
                          : isCheapest
                          ? "#14532D"
                          : isHighest
                          ? "#93000A"
                          : "#00142F"
                      }
                      stroke={isHome ? "#FFFFFF" : "#FDCC22"}
                      strokeWidth="1.5"
                    />
                    <text
                      x={county.x}
                      y={county.y + 32}
                      textAnchor="middle"
                      fill={isHome ? "#00142F" : "#FFFFFF"}
                      fontSize="10"
                      fontWeight="700"
                      fontFamily="Space Grotesk, sans-serif"
                    >
                      {county.shortName} {isHome ? "★" : ""}
                    </text>
                    <text
                      x={county.x}
                      y={county.y + 45}
                      textAnchor="middle"
                      fill={isHome ? "#00142F" : "#FDCC22"}
                      fontSize="10"
                      fontWeight="700"
                      fontFamily="Space Mono, monospace"
                    >
                      {entry ? formatRupiah(entry.price) : "-"}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="flex flex-wrap gap-4 font-mono text-[11px] text-light-on-primary-container">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 bg-[#FDCC22] border border-white inline-block rounded-sm" />
              {isUserProvince ? `Toko (${homeShortName})` : `Acuan (${homeShortName})`}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 bg-[#14532D] border border-[#FDCC22] inline-block rounded-sm" />
              Termurah
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 bg-[#93000A] border border-[#FDCC22] inline-block rounded-sm" />
              Tertinggi
            </span>
          </div>
        </section>

        {/* Right 5 Columns: Compact AI Insight + Clean County Ranking */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          <Card className="p-4 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-bold uppercase text-light-on-surface-variant">
                Regional Price Agent
              </span>
              <span className="px-1.5 py-0.5 border rounded-sm font-mono text-[10px] font-bold uppercase bg-light-secondary-container text-light-on-secondary-container border-light-primary">
                SINTETIS
              </span>
            </div>
            <p className="font-headline text-[16px] font-bold text-light-primary leading-snug">
              {aiHeadline}
            </p>
            <details>
              <summary className="w-fit cursor-pointer list-none font-label text-[12px] font-bold text-light-primary underline underline-offset-2">
                Lihat rincian analisis
              </summary>
              <p className="mt-2 font-body text-[12px] text-light-on-surface-variant leading-relaxed border-l-2 border-light-outline-variant pl-2.5">
                {aiDetail}
              </p>
            </details>
          </Card>

          <section className="bg-white border-2 border-light-primary rounded-md pixel-shadow overflow-hidden">
            <div className="px-4 py-3 bg-light-primary text-white border-b-2 border-light-primary flex items-center justify-between">
              <h2 className="font-headline text-[15px] font-bold text-light-secondary-container">
                Peringkat Harga ({province})
              </h2>
              <span className="font-mono text-[10px] text-light-on-primary-container">
                termurah → tertinggi
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-4 py-2.5 font-label text-[12px] font-bold">Kab/Kota</th>
                    <th className="px-4 py-2.5 font-label text-[12px] font-bold text-right">Harga</th>
                    <th className="px-4 py-2.5 font-label text-[12px] font-bold text-right">vs Rata²</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {provinceStats.entries.map(({ county, entry }) => {
                    const isHome = county.name === homeRegion;
                    const diff = entry
                      ? calculateRegionalDeltaPct(entry.price, provinceStats.avgPrice)
                      : null;
                    return (
                      <tr
                        key={county.id}
                        className={isHome ? "bg-light-secondary-container/30" : ""}
                      >
                        <td className="px-4 py-3">
                          <span className="font-label text-[13px] font-bold text-light-primary">
                            {county.shortName}
                          </span>
                          {isHome && (
                            <span className="ml-1.5 font-mono text-[10px] font-bold text-light-on-surface-variant">
                              {isUserProvince ? "(Toko)" : "(Acuan)"}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-[13px] text-right font-bold tabular-nums">
                          {entry ? formatRupiah(entry.price) : "-"}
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
                  })}
                </tbody>
              </table>
            </div>
          </section>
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
              Buka untuk membandingkan seluruh {filteredCommodities.length} komoditas di {mapDef.counties.length} kab/kota ({province}) sekaligus.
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
                  {mapDef.counties.map((c) => (
                    <th
                      key={c.id}
                      className={`px-3 py-2.5 font-label text-[11px] font-bold text-right ${
                        c.name === homeRegion
                          ? "bg-light-secondary-container/40 text-light-primary"
                          : ""
                      }`}
                    >
                      {c.shortName}
                      {c.name === homeRegion ? " ★" : ""}
                    </th>
                  ))}
                  <th className="px-3 py-2.5 font-label text-[11px] font-bold text-right">Rata-rata</th>
                  <th className="px-3 py-2.5 font-label text-[11px] font-bold text-center">Tren 7 Hr</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {filteredCommodities.map((item, idx) => {
                  const m = buildRegionalPriceMatrix(province, item.name, item.basePrice);
                  const vals = mapDef.counties
                    .map((c) => m[c.name]?.price ?? 0)
                    .filter((v) => v > 0);
                  const avg =
                    vals.length > 0
                      ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)
                      : 0;
                  const trendPct = [-1.4, +2.1, +0.8, 0.0, -0.5, +1.2, -0.9, +1.7, +3.2, -2.1][idx % 10];
                  return (
                    <tr
                      key={item.name}
                      onClick={() => setSelectedCommodity(item.name)}
                      className={`cursor-pointer ${
                        activeItem.name === item.name
                          ? "bg-light-secondary-container/25"
                          : "hover:bg-light-surface-container-low"
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="font-label text-[12px] font-bold text-light-primary">
                          {item.name}
                        </div>
                        <div className="font-mono text-[10px] text-light-on-surface-variant">
                          per {item.unit}
                        </div>
                      </td>
                      {mapDef.counties.map((c) => (
                        <td
                          key={c.id}
                          className={`px-3 py-3 font-mono text-[12px] text-right tabular-nums ${
                            c.name === homeRegion
                              ? "font-bold bg-light-secondary-container/20"
                              : ""
                          }`}
                        >
                          {m[c.name] ? formatRupiah(m[c.name].price) : "-"}
                        </td>
                      ))}
                      <td className="px-3 py-3 font-mono text-[12px] text-right font-bold text-light-primary tabular-nums">
                        {formatRupiah(avg)}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span
                          className={`px-2 py-0.5 border rounded-sm font-mono text-[10px] font-bold tabular-nums ${
                            trendPct > 0
                              ? "bg-light-error-container text-light-on-error-container border-light-error"
                              : trendPct < 0
                              ? "bg-success-container text-on-success-container border-success"
                              : "bg-light-surface-container text-light-primary border-light-primary"
                          }`}
                        >
                          {trendPct > 0
                            ? `+${trendPct}%`
                            : trendPct < 0
                            ? `${trendPct}%`
                            : "Stabil"}
                        </span>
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
