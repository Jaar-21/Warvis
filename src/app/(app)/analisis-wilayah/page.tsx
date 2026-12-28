"use client";

import React, { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useWarvis } from "@/components/WarvisProvider";
import { PROVINCE_MAPS, PROVINCE_NAMES, buildRegionalPriceMatrix } from "@/lib/provinces";
import { formatRupiah, calculateRegionalDeltaPct, formatDateId } from "@/lib/utils";
import { Card, PageHeader, StatusBadge } from "@/components/ui";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";
import { PixelSelect } from "@/components/ui/PixelSelect";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

const IndonesiaPriceMap = dynamic(() => import("@/components/IndonesiaPriceMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[340px] sm:h-[380px] rounded-md bg-[#0B2240] border border-light-on-primary-container/30 flex items-center justify-center font-mono text-[12px] text-light-secondary-container">
      Memuat peta interaktif...
    </div>
  ),
});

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
  const [showAllMap, setShowAllMap] = useState(false);
  const [showAllRanking, setShowAllRanking] = useState(false);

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
    const absDelta = String(Math.abs(delta)).replace(".", ",");
    if (delta > 0) return `${homeShortName} ${absDelta}% lebih mahal dari rata-rata ${province}`;
    if (delta < 0) return `${homeShortName} ${absDelta}% lebih murah dari rata-rata ${province}`;
    return `Harga di ${homeShortName} sama dengan rata-rata ${province}`;
  }, [provinceStats.deltaVsAvg, homeShortName, province]);

  const aiDetail = useMemo(() => {
    const { avgPrice, cheapest, highest, homeEntry, spreadPct } = provinceStats;
    if (!homeEntry || !cheapest?.entry || !highest?.entry) {
      return "Data harga provinsi sedang dimuat.";
    }
    return `Rata-rata ${activeItem.name} di ${province} sekitar ${formatRupiah(
      avgPrice
    )}/${activeItem.unit}. Paling murah di ${cheapest.county.name} (${formatRupiah(
      cheapest.entry.price
    )}) dan paling mahal di ${highest.county.name} (${formatRupiah(
      highest.entry.price
    )}), beda sekitar ${String(spreadPct).replace(".", ",")}%. Catatan: angka ini masih data simulasi demo dan terpisah dari nota belanja toko asli.`;
  }, [provinceStats, activeItem, province]);

  return (
    <div className="flex flex-col gap-6 pb-8">
      {/* Header + Province Selector */}
      <PageHeader
        title={`Analisis Wilayah · ${province}`}
        actions={
          <PixelSelect
            value={province}
            onChange={(nextVal) => setSelectedProvince(nextVal)}
            ariaLabel="Pilih provinsi"
            className="min-w-[200px]"
            options={PROVINCE_NAMES.map((prov) => ({
              value: prov,
              label: prov,
            }))}
          />
        }
      />

      {/* Prominent Simulation Notice */}
      <div className="px-4 py-2.5 bg-warning-container text-on-warning-container border-2 border-[#00142F] rounded-sm shadow-[3px_3px_0_#00142F] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[13px] font-bold">
          <span className="px-2 py-0.5 bg-[#00142F] text-[#FDCC22] rounded-sm font-mono text-[11px] font-extrabold uppercase">
            DATA SIMULASI
          </span>
          <span>
            Harga lintas kabupaten/kota di halaman ini adalah data simulasi acuan demo, bukan harga pasar real-time.
          </span>
        </div>
      </div>

      {/* Compact Commodity Selector: Dropdown + Search */}
      <div className="flex flex-wrap items-center gap-2.5">
        <PixelSelect
          ariaLabel="Pilih komoditas"
          value={activeItem.name}
          onChange={(nextVal) => setSelectedCommodity(nextVal)}
          className="w-full sm:w-auto min-w-[240px]"
          options={filteredCommodities.map((c) => ({
            value: c.name,
            label: `${c.name} (${c.unit})`,
          }))}
        />

        <div className="relative w-full sm:w-64">
          <MaterialIcon name="search" className="material-symbols-outlined absolute left-2.5 top-2.5 text-[#00142F]/70 dark:text-[#F8FAFC]/70 text-[18px]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari komoditas..."
            className="w-full min-h-10 pl-9 pr-3 py-1.5 bg-white dark:bg-[#111C35] border-2 border-[#00142F] dark:border-[#334155] rounded-sm font-body text-body-sm text-[#00142F] dark:text-[#F8FAFC] shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] focus:outline-none focus:ring-2 focus:ring-[#FDCC22]"
          />
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-light-surface-container-low border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F]">
          <button
            type="button"
            onClick={() => setShowAllMap(false)}
            className={`min-h-8 px-3 py-1 rounded-sm font-mono text-[11px] font-bold transition-all cursor-pointer ${
              !showAllMap
                ? "bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] shadow-[2px_2px_0_#00142F]"
                : "bg-transparent text-[#00142F] dark:text-slate-200 border-2 border-transparent hover:bg-white/70"
            }`}
          >
            Fokus Provinsi
          </button>
          <button
            type="button"
            onClick={() => setShowAllMap(true)}
            className={`min-h-8 px-3 py-1 rounded-sm font-mono text-[11px] font-bold transition-all cursor-pointer ${
              showAllMap
                ? "bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] shadow-[2px_2px_0_#00142F]"
                : "bg-transparent text-[#00142F] dark:text-slate-200 border-2 border-transparent hover:bg-white/70"
            }`}
          >
            Semua
          </button>
        </div>

        <button
          type="button"
          onClick={() => setSelectedProvince(defaultProvince)}
          className={`sm:ml-auto cursor-pointer inline-flex min-h-10 items-center px-3.5 py-1.5 border-2 border-[#00142F] dark:border-[#334155] rounded-sm font-label text-[12px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all whitespace-nowrap ${
            isUserProvince
              ? "bg-[#FDCC22] text-[#00142F] dark:bg-[#FDCC22] dark:text-[#00142F] hover:brightness-95"
              : "bg-white dark:bg-[#111C35] text-[#00142F] dark:text-[#F8FAFC] hover:bg-[#FEF9C3] dark:hover:bg-slate-800"
          }`}
        >
          Lokasi Toko
        </button>
      </div>

      {/* Row 1: Calm 3-Card KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5 flex flex-col justify-between gap-2">
          <p className="font-label text-[12px] font-bold text-light-on-surface-variant">
            Rata-rata {province}
          </p>
          <div>
            <p className="font-headline text-[24px] leading-tight font-bold text-light-primary tabular-nums">
              <AnimatedNumber value={provinceStats.avgPrice} format={(n) => formatRupiah(Math.round(n))} />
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
              <AnimatedNumber value={provinceStats.cheapest?.entry?.price ?? 0} format={(n) => formatRupiah(Math.round(n))} />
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
              <AnimatedNumber value={provinceStats.highest?.entry?.price ?? 0} format={(n) => formatRupiah(Math.round(n))} />
            </p>
            <p className="font-body text-[12px] text-light-on-surface-variant mt-1">
              {provinceStats.highest?.county.name} · selisih {provinceStats.spreadPct}%
            </p>
          </div>
        </Card>
      </section>

      {/* Row 2: Focused 2-Column Map + Ranking */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Columns: Interactive OpenStreetMap / Leaflet Map */}
        <section className="lg:col-span-7 bg-light-primary text-white border-2 border-light-primary rounded-md p-4 pixel-shadow pixel-grid-navy flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-headline text-title-md font-bold text-white">
              {mapDef.centerLabel} · {activeItem.name}
            </h2>
          </div>

          <IndonesiaPriceMap
            province={province}
            homeRegion={homeRegion}
            commodityName={activeItem.name}
            commodityUnit={activeItem.unit}
            basePrice={activeItem.basePrice}
            cheapestId={provinceStats.cheapest?.county.id}
            highestId={provinceStats.highest?.county.id}
            avgPrice={provinceStats.avgPrice}
            isUserProvince={isUserProvince}
            showAll={showAllMap}
            onSelectProvince={(prov) => {
              setSelectedProvince(prov);
              setShowAllMap(false);
            }}
          />

          <div className="flex flex-wrap gap-2 font-mono text-[11px] text-white">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#0A2246] border-2 border-[#FDCC22]/70 rounded-sm">
              <span className="w-3 h-3 bg-[#FDCC22] border border-[#00142F] inline-block rounded-none" />
              {isUserProvince ? `Toko (${homeShortName})` : `Acuan (${homeShortName})`}
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#0A2246] border-2 border-white/25 rounded-sm">
              <span className="w-3 h-3 bg-[#14532D] border border-[#FDCC22] inline-block rounded-none" />
              Termurah
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#0A2246] border-2 border-white/25 rounded-sm">
              <span className="w-3 h-3 bg-[#93000A] border border-[#FDCC22] inline-block rounded-none" />
              Tertinggi
            </span>
          </div>
        </section>

        {/* Right 5 Columns: Compact Price Summary + Clean County Ranking */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          <Card className="p-4 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-bold uppercase text-light-on-surface-variant">
                Ringkasan Harga
              </span>
              <span className="px-1.5 py-0.5 border rounded-sm font-mono text-[10px] font-bold uppercase bg-light-secondary-container text-light-on-secondary-container border-light-primary">
                SIMULASI
              </span>
            </div>
            <p className="font-headline text-[16px] font-bold text-light-primary leading-snug">
              {aiHeadline}
            </p>
            <details className="group">
              <summary className="w-fit cursor-pointer list-none inline-flex items-center gap-1.5 px-3 py-1 bg-white dark:bg-[#0F1D36] text-[#00142F] dark:text-[#FDCC22] border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] hover:bg-[#FEF9C3] dark:hover:bg-slate-800 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all">
                <span>Lihat rincian analisis</span>
                <span className="transition-transform group-open:rotate-180">▾</span>
              </summary>
              <p className="mt-2.5 p-3 bg-light-surface-container-low border-2 border-[#00142F]/25 dark:border-slate-600 rounded-sm font-body text-[12px] text-light-on-surface-variant leading-relaxed">
                {aiDetail}
              </p>
            </details>
          </Card>

          <section className="bg-white border-2 border-light-primary rounded-md pixel-shadow overflow-hidden">
            <div className="px-4 py-3 bg-light-primary text-white border-b-2 border-light-primary flex items-center justify-between">
              <h2 className="font-headline text-[15px] font-bold text-white">
                Peringkat Harga ({province})
              </h2>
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
                  {(showAllRanking
                    ? provinceStats.entries
                    : provinceStats.entries.slice(0, 5)
                  ).map(({ county, entry }) => {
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
            {provinceStats.entries.length > 5 && (
              <div className="px-4 py-2.5 border-t-2 border-[#00142F]/15 bg-light-surface-container-low flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowAllRanking((v) => !v)}
                  className="px-3 py-1 bg-white dark:bg-[#0F1D36] text-[#00142F] dark:text-[#FDCC22] border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] hover:bg-[#FEF9C3] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                >
                  {showAllRanking
                    ? "Tampilkan 5"
                    : `Lihat semua (${provinceStats.entries.length})`}
                </button>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Row 3: Collapsible All-Commodities Comparison Matrix */}
      <section className="bg-white dark:bg-[#111C35] border-2 border-light-primary rounded-md pixel-shadow overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAllMatrix((open) => !open)}
          aria-expanded={showAllMatrix}
          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left bg-light-surface-container-low hover:bg-light-secondary-container/30 transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <h2 className="font-headline text-[15px] font-bold text-light-primary">
              Matriks Harga Semua Komoditas
            </h2>
            <span className="px-2 py-0.5 bg-light-primary text-white font-mono text-[10px] font-bold rounded-sm">
              {filteredCommodities.length}
            </span>
          </div>
          <MaterialIcon name={showAllMatrix ? "expand_less" : "expand_more"} className="material-symbols-outlined text-light-primary shrink-0" />
        </button>

        {showAllMatrix && (
          <div className="border-t-2 border-light-primary overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-primary text-light-on-primary">
                <tr>
                  <th className="px-4 py-3 font-label text-label-sm font-bold">Komoditas</th>
                  {mapDef.counties.map((c) => (
                    <th
                      key={c.id}
                      className={`px-3 py-3 font-label text-label-sm font-bold text-right ${
                        c.name === homeRegion
                          ? "text-light-secondary-container"
                          : ""
                      }`}
                    >
                      {c.shortName}
                      {c.name === homeRegion ? " ★" : ""}
                    </th>
                  ))}
                  <th className="px-3 py-3 font-label text-label-sm font-bold text-right">Rata-rata</th>
                  <th className="px-3 py-3 font-label text-label-sm font-bold text-center">Tren 7 Hr</th>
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
                      className={`cursor-pointer transition-colors ${
                        activeItem.name === item.name
                          ? "bg-light-secondary-container/25 dark:bg-[#FACC15]/15"
                          : "hover:bg-slate-100 dark:hover:bg-[#1E293B]"
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="font-label text-[13px] font-bold text-light-primary">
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
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        <StatusBadge
                          variant={
                            trendPct > 0
                              ? "danger"
                              : trendPct < 0
                              ? "success"
                              : "neutral"
                          }
                        >
                          {trendPct > 0
                            ? `+${trendPct}%`
                            : trendPct < 0
                            ? `${trendPct}%`
                            : "Stabil"}
                        </StatusBadge>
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
