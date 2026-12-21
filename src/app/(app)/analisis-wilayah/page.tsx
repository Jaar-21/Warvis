"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useWarvis } from "@/components/WarvisProvider";
import { PROVINCE_MAPS, buildRegionalPriceMatrix } from "@/lib/provinces";
import { formatRupiah, calculateRegionalDeltaPct, formatDateId } from "@/lib/utils";
import { AgentCard } from "@/components/AgentCard";

const COMMODITY_BASES = [
  { name: "Beras Pandan Wangi", unit: "kg", basePrice: 14200 },
  { name: "Telur Ayam Ras", unit: "kg", basePrice: 25650 },
  { name: "Gula Pasir Lokal", unit: "kg", basePrice: 16800 },
  { name: "Minyak Goreng Kemasan", unit: "L", basePrice: 17400 },
  { name: "Susu UHT Full Cream 1L", unit: "ktk", basePrice: 18500 },
  { name: "Mi Instan Goreng 85g", unit: "bks", basePrice: 3200 },
];

export default function AnalisisWilayahPage() {
  const { data } = useWarvis();
  const province = data.settings?.province || "DI Yogyakarta";
  const mapDef = PROVINCE_MAPS[province] || PROVINCE_MAPS["DI Yogyakarta"];
  const homeRegion =
    mapDef.counties.find((c) => c.name === data.settings?.homeRegion)?.name ||
    mapDef.counties[0].name;

  const [query, setQuery] = useState("");
  const [selectedCommodity, setSelectedCommodity] = useState("Telur Ayam Ras");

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

  // Automatic whole-province benchmark (no manual 1-by-1 county selection)
  const provinceStats = useMemo(() => {
    const entries = mapDef.counties.map((c) => ({
      county: c,
      entry: matrix[c.name],
    }));
    const prices = entries.map((e) => e.entry?.price ?? 0).filter((p) => p > 0);
    const avgPrice = prices.length > 0 ? Math.round(prices.reduce((a, b) => a + b, 0) / prices.length) : 0;
    const sorted = [...entries].sort((a, b) => (a.entry?.price ?? 999999) - (b.entry?.price ?? 999999));
    const cheapest = sorted[0];
    const highest = sorted[sorted.length - 1];
    const homeEntry = matrix[homeRegion];
    const spreadPct =
      cheapest?.entry && highest?.entry
        ? calculateRegionalDeltaPct(highest.entry.price, cheapest.entry.price)
        : 0;
    const deltaVsAvg =
      homeEntry && avgPrice > 0 ? calculateRegionalDeltaPct(homeEntry.price, avgPrice) : 0;
    return { entries: sorted, avgPrice, cheapest, highest, homeEntry, spreadPct, deltaVsAvg };
  }, [mapDef.counties, matrix, homeRegion]);

  const aiExplanation = useMemo(() => {
    const { avgPrice, cheapest, highest, homeEntry, spreadPct, deltaVsAvg } = provinceStats;
    if (!homeEntry || !cheapest?.entry || !highest?.entry) return "Data harga provinsi sedang dimuat.";

    const sourceNote =
      homeEntry.source === "PIHPS"
        ? "Sumber: acuan eceran pasar tradisional PIHPS Bank Indonesia (bukan harga kulakan grosir)."
        : homeEntry.source === "BPS"
        ? "Sumber: Survei Harga Konsumen BPS bulanan."
        : "Dilabeli SINTETIS (komoditas di luar 10 pangan strategis PIHPS).";

    const pos =
      (deltaVsAvg ?? 0) > 0
        ? `+${deltaVsAvg}% di atas rata-rata ${province}`
        : `${deltaVsAvg}% di bawah rata-rata ${province}`;

    return `Secara otomatis membandingkan seluruh ${mapDef.counties.length} kabupaten/kota di ${province}: rata-rata harga ${activeItem.name} adalah ${formatRupiah(avgPrice)}/${activeItem.unit}. Wilayah toko (${homeRegion}: ${formatRupiah(homeEntry.price)}) berada ${pos}. Harga terendah terpantau di ${cheapest.county.name} (${formatRupiah(cheapest.entry.price)} — mengindikasikan kedekatan sentra distribusi/produsen), sedangkan tertinggi di ${highest.county.name} (${formatRupiah(highest.entry.price)}, selisih sebar ${spreadPct}%). ${sourceNote}`;
  }, [provinceStats, province, mapDef.counties.length, activeItem, homeRegion]);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-headline text-[28px] sm:text-[30px] font-extrabold tracking-tight text-light-primary leading-tight">
          Analisis Wilayah — {province}
        </h1>

        <div className="relative w-full sm:w-72">
          <span className="material-symbols-outlined absolute left-2.5 top-2 text-light-on-surface-variant text-[18px]">
            search
          </span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari barang (mis. Beras, Telur, Gula)..."
            className="w-full pl-9 pr-3 py-1.5 bg-white border-2 border-light-primary rounded-md font-body text-body-sm pixel-shadow-sm focus:outline-none focus:ring-2 focus:ring-light-secondary-container"
          />
        </div>
      </div>

      {/* Commodity Selector Chips */}
      <div className="flex flex-wrap gap-2">
        {filteredCommodities.map((c) => (
          <button
            key={c.name}
            type="button"
            onClick={() => setSelectedCommodity(c.name)}
            className={`px-3 py-1 border-2 border-light-primary rounded-md font-label text-[12px] font-bold pixel-shadow-sm ${
              activeItem.name === c.name
                ? "bg-light-secondary-container text-light-on-secondary-container"
                : "bg-white text-light-primary hover:bg-light-surface-container-low"
            }`}
          >
            {c.name}
          </button>
        ))}
      </div>

      {/* Automatic Whole-Province KPI Summary */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <article className="bg-white border-2 border-light-primary rounded-md p-4 pixel-shadow">
          <p className="font-mono text-[10px] font-bold text-light-on-surface-variant">
            RATA-RATA {province.toUpperCase()}
          </p>
          <p className="font-headline text-[22px] font-bold text-light-primary tabular-nums mt-0.5">
            {formatRupiah(provinceStats.avgPrice)}
            <span className="font-mono text-[11px] font-normal">/{activeItem.unit}</span>
          </p>
        </article>
        <article className="bg-white border-2 border-light-primary rounded-md p-4 pixel-shadow">
          <p className="font-mono text-[10px] font-bold text-success">
            TERENDAH (DEKAT SENTRA / PRODUSEN)
          </p>
          <p className="font-headline text-[19px] font-bold text-light-primary mt-0.5">
            {provinceStats.cheapest?.county.shortName} •{" "}
            <span className="font-mono text-[16px] text-success tabular-nums">
              {formatRupiah(provinceStats.cheapest?.entry?.price ?? 0)}
            </span>
          </p>
        </article>
        <article className="bg-white border-2 border-light-primary rounded-md p-4 pixel-shadow">
          <p className="font-mono text-[10px] font-bold text-light-error">
            TERTINGGI DI PROVINSI
          </p>
          <p className="font-headline text-[19px] font-bold text-light-primary mt-0.5">
            {provinceStats.highest?.county.shortName} •{" "}
            <span className="font-mono text-[16px] text-light-error tabular-nums">
              {formatRupiah(provinceStats.highest?.entry?.price ?? 0)}
            </span>
          </p>
        </article>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 7 Columns: Automatic Whole-Province Map */}
        <section className="lg:col-span-7 bg-light-primary text-white border-2 border-light-primary rounded-md p-4 pixel-shadow pixel-grid-navy flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-headline text-title-md font-bold text-light-secondary-container">
              {mapDef.centerLabel} — {activeItem.name}
            </h2>
            <Link
              href="/pengaturan"
              className="px-2.5 py-1 bg-light-secondary-container text-light-on-secondary-container border-2 border-white rounded-md font-label text-[11px] font-bold pixel-shadow-sm"
            >
              Ubah Provinsi
            </Link>
          </div>

          <div className="bg-[#0B2240] border-2 border-light-on-primary-container/30 rounded-md overflow-hidden relative">
            <svg viewBox="0 0 600 360" className="w-full h-[300px] sm:h-[340px]">
              <defs>
                <pattern id="mapGrid" width="30" height="30" patternUnits="userSpaceOnUse">
                  <path d="M 30 0 L 0 0 0 30" fill="none" stroke="rgba(253,204,34,0.08)" strokeWidth="1" />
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

              {/* Auto markers colored by role: Yellow = Toko, Green = Termurah, Red = Tertinggi */}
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
                const borderColor = isCheapest ? "#15803D" : isHighest ? "#BA1A1A" : "#00142F";

                return (
                  <g key={county.id}>
                    <circle
                      cx={county.x}
                      cy={county.y}
                      r={isHome || isCheapest ? 15 : 11}
                      fill={dotColor}
                      stroke={borderColor}
                      strokeWidth="3"
                    />
                    <circle cx={county.x} cy={county.y} r={4} fill="#00142F" />
                    <rect
                      x={county.x - 56}
                      y={county.y + 19}
                      width="112"
                      height="34"
                      rx="3"
                      fill={isHome ? "#FDCC22" : isCheapest ? "#14532D" : isHighest ? "#93000A" : "#00142F"}
                      stroke={isHome ? "#FFFFFF" : "#FDCC22"}
                      strokeWidth="1.5"
                    />
                    <text
                      x={county.x}
                      y={county.y + 33}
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
                      y={county.y + 46}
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

          <div className="flex flex-wrap gap-4 font-mono text-[10px]">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 bg-[#FDCC22] border border-white inline-block rounded-sm" />
              Toko Anda ({homeRegion})
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 bg-[#14532D] border border-[#FDCC22] inline-block rounded-sm" />
              Termurah (Dekat Produsen)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 bg-[#93000A] border border-[#FDCC22] inline-block rounded-sm" />
              Tertinggi
            </span>
          </div>
        </section>

        {/* Right 5 Columns: Automatic AI Explanation + Full Province Table */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          <AgentCard
            variant="white"
            agentName="Regional Price Agent"
            mascotSrc="/images/mascots/map.png"
            mascotAlt="Warvis Regional Price Agent"
            badgeText={provinceStats.homeEntry?.source || "ACUAN"}
            recommendation={`Posisi ${homeRegion.replace(/^(Kab\.|Kota)\s+/i, "")}: ${
              (provinceStats.deltaVsAvg ?? 0) > 0
                ? `+${provinceStats.deltaVsAvg}% di atas`
                : `${provinceStats.deltaVsAvg}% di bawah`
            } rata-rata ${province}`}
            reason={aiExplanation}
          />

          <section className="bg-white border-2 border-light-primary rounded-md pixel-shadow overflow-hidden">
            <div className="px-4 py-2.5 bg-light-primary text-white border-b-2 border-light-primary flex items-center justify-between">
              <h2 className="font-headline text-[15px] font-bold text-light-secondary-container">
                Seluruh Kab/Kota ({province})
              </h2>
              <span className="font-mono text-[10px] text-light-on-primary-container">
                urut termurah
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b-2 border-light-primary">
                  <tr>
                    <th className="px-3 py-2 font-label text-[11px] font-bold">Kab/Kota</th>
                    <th className="px-3 py-2 font-label text-[11px] font-bold text-right">Harga</th>
                    <th className="px-3 py-2 font-label text-[11px] font-bold text-right">vs Rata²</th>
                    <th className="px-3 py-2 font-label text-[11px] font-bold text-right">Sumber</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {provinceStats.entries.map(({ county, entry }) => {
                    const isHome = county.name === homeRegion;
                    const diff = entry ? calculateRegionalDeltaPct(entry.price, provinceStats.avgPrice) : null;
                    return (
                      <tr
                        key={county.id}
                        className={isHome ? "bg-light-secondary-container/30" : ""}
                      >
                        <td className="px-3 py-2">
                          <div className="font-label text-[12px] font-bold text-light-primary">
                            {county.shortName} {isHome && "(Toko)"}
                          </div>
                          <div className="font-mono text-[10px] text-light-on-surface-variant">
                            {formatDateId(entry?.date)}
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono text-[12px] text-right font-bold tabular-nums">
                          {entry ? formatRupiah(entry.price) : "-"}
                        </td>
                        <td
                          className={`px-3 py-2 font-mono text-[11px] text-right font-bold tabular-nums ${
                            (diff ?? 0) > 0 ? "text-light-error" : "text-success"
                          }`}
                        >
                          {diff === null ? "-" : diff > 0 ? `+${diff}%` : `${diff}%`}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <span
                            className={`px-1.5 py-0.5 border rounded-sm font-mono text-[9px] font-bold uppercase ${
                              entry?.source === "PIHPS"
                                ? "bg-light-primary text-light-secondary-container border-light-primary"
                                : entry?.source === "BPS"
                                ? "bg-success-container text-on-success-container border-success"
                                : "bg-light-secondary-container text-light-on-secondary-container border-light-primary"
                            }`}
                          >
                            {entry?.source || "-"}
                          </span>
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

      {/* Full-Width All-Commodities Trend Table for Selected Province */}
      <section className="bg-white border-2 border-light-primary rounded-md pixel-shadow overflow-hidden">
        <div className="px-4 py-3 bg-light-primary text-white border-b-2 border-light-primary flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-headline text-[15px] font-bold text-light-secondary-container">
            Tabel Tren Semua Komoditas — {province}
          </h2>
          <span className="font-mono text-[10px] text-light-on-primary-container">
            {mapDef.counties.length} Kab/Kota • Klik baris untuk lihat di peta
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b-2 border-light-primary">
              <tr>
                <th className="px-3.5 py-2.5 font-label text-[11px] font-bold">Komoditas</th>
                {mapDef.counties.map((c) => (
                  <th
                    key={c.id}
                    className={`px-3 py-2.5 font-label text-[11px] font-bold text-right ${
                      c.name === homeRegion ? "bg-light-secondary-container/40 text-light-primary" : ""
                    }`}
                  >
                    {c.shortName}
                    {c.name === homeRegion ? " ★" : ""}
                  </th>
                ))}
                <th className="px-3 py-2.5 font-label text-[11px] font-bold text-right">Rata-rata</th>
                <th className="px-3 py-2.5 font-label text-[11px] font-bold text-center">Tren 7 Hr</th>
                <th className="px-3 py-2.5 font-label text-[11px] font-bold text-center">Sumber</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {filteredCommodities.map((item, idx) => {
                const m = buildRegionalPriceMatrix(province, item.name, item.basePrice);
                const vals = mapDef.counties.map((c) => m[c.name]?.price ?? 0).filter((v) => v > 0);
                const avg = vals.length > 0 ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : 0;
                const src = m[homeRegion]?.source || "sintetis";
                const trendPct = [-1.4, +2.1, +0.8, 0.0, -0.5, +1.2][idx % 6];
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
                    <td className="px-3.5 py-2.5">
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
                        className={`px-3 py-2.5 font-mono text-[12px] text-right tabular-nums ${
                          c.name === homeRegion ? "font-bold bg-light-secondary-container/20" : ""
                        }`}
                      >
                        {m[c.name] ? formatRupiah(m[c.name].price) : "-"}
                      </td>
                    ))}
                    <td className="px-3 py-2.5 font-mono text-[12px] text-right font-bold text-light-primary tabular-nums">
                      {formatRupiah(avg)}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <span
                        className={`px-2 py-0.5 border rounded-sm font-mono text-[10px] font-bold tabular-nums ${
                          trendPct > 0
                            ? "bg-light-error-container text-light-on-error-container border-light-error"
                            : trendPct < 0
                            ? "bg-success-container text-on-success-container border-success"
                            : "bg-light-surface-container text-light-primary border-light-primary"
                        }`}
                      >
                        {trendPct > 0 ? `Naik +${trendPct}%` : trendPct < 0 ? `Turun ${trendPct}%` : "Stabil"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <span
                        className={`px-1.5 py-0.5 border rounded-sm font-mono text-[9px] font-bold uppercase ${
                          src === "PIHPS"
                            ? "bg-light-primary text-light-secondary-container border-light-primary"
                            : src === "BPS"
                            ? "bg-success-container text-on-success-container border-success"
                            : "bg-light-secondary-container text-light-on-secondary-container border-light-primary"
                        }`}
                      >
                        {src}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
