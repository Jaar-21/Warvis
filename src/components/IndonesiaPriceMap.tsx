"use client";

import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { PROVINCE_MAPS, buildRegionalPriceMatrix } from "@/lib/provinces";
import { CITY_COORDS } from "@/lib/cityCoords";
import { formatRupiah, calculateRegionalDeltaPct } from "@/lib/utils";

interface IndonesiaPriceMapProps {
  province: string;
  homeRegion: string;
  commodityName: string;
  commodityUnit: string;
  basePrice: number;
  cheapestId?: string;
  highestId?: string;
  avgPrice: number;
  isUserProvince: boolean;
  onSelectProvince?: (provName: string) => void;
}

export default function IndonesiaPriceMap({
  province,
  homeRegion,
  commodityName,
  commodityUnit,
  basePrice,
  cheapestId,
  highestId,
  avgPrice,
  isUserProvince,
  onSelectProvince,
}: IndonesiaPriceMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const [showAll, setShowAll] = useState(false);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [-2.5, 118],
      zoom: 5,
      zoomControl: true,
      attributionControl: true,
    });

    // Free, watermark-free OpenStreetMap tiles (no API key required)
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 18,
    }).addTo(map);

    mapRef.current = map;
    layerRef.current = L.layerGroup().addTo(map);
    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 150);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  // Re-render pins whenever province, commodity, or mode changes
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    const bounds: L.LatLngExpression[] = [];
    const provincesToRender = showAll
      ? Object.keys(PROVINCE_MAPS)
      : [province];

    for (const provName of provincesToRender) {
      const def = PROVINCE_MAPS[provName];
      if (!def) continue;
      const matrix = buildRegionalPriceMatrix(provName, commodityName, basePrice);

      for (const county of def.counties) {
        const coords = CITY_COORDS[county.id];
        if (!coords) continue;

        const entry = matrix[county.name];
        const isFocusProv = provName === province;
        const isHome = isFocusProv && county.name === homeRegion;
        const isCheapest = isFocusProv && county.id === cheapestId;
        const isHighest = isFocusProv && county.id === highestId;

        const bg = isHome
          ? "#FDCC22"
          : isCheapest
          ? "#14532D"
          : isHighest
          ? "#93000A"
          : isFocusProv
          ? "#00142F"
          : "#334155";
        const text = isHome ? "#00142F" : "#FFFFFF";
        const priceColor = isHome ? "#00142F" : "#FDCC22";
        const border = isHome ? "#00142F" : "#FDCC22";

        const icon = showAll
          ? L.divIcon({
              className: "",
              html: `<div style="width:12px;height:12px;border-radius:2px;background:${bg};border:2px solid #00142F;box-shadow:2px 2px 0 #00142F;"></div>`,
              iconSize: [12, 12],
              iconAnchor: [6, 6],
            })
          : L.divIcon({
              className: "",
              html: `<div style="transform:translate(-50%,-100%);display:flex;flex-direction:column;align-items:center;pointer-events:auto;">
                <div style="background:${bg};color:${text};border:2px solid ${isHome ? "#00142F" : "#00142F"};outline:1.5px solid ${border};border-radius:2px;padding:3px 7px;white-space:nowrap;box-shadow:3px 3px 0 #00142F;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;line-height:1.2;">
                  <div style="font-size:10px;font-weight:800;letter-spacing:0.02em;">${county.shortName}${isHome ? " ★" : ""}</div>
                  <div style="font-size:10px;font-weight:800;color:${priceColor};">${entry ? formatRupiah(entry.price) : "-"}</div>
                </div>
                <div style="width:8px;height:8px;background:${bg};border-right:2px solid #00142F;border-bottom:2px solid #00142F;transform:rotate(45deg);margin-top:-5px;"></div>
              </div>`,
              iconSize: [0, 0],
              iconAnchor: [0, 0],
            });

        const diffVsProvAvg =
          entry && avgPrice > 0
            ? calculateRegionalDeltaPct(entry.price, avgPrice)
            : null;
        const deltaText =
          diffVsProvAvg === null
            ? "-"
            : diffVsProvAvg > 0
            ? `+${diffVsProvAvg}% di atas rata-rata`
            : diffVsProvAvg < 0
            ? `${diffVsProvAvg}% di bawah rata-rata`
            : "Sejajar rata-rata";

        const marker = L.marker(coords, { icon });
        const popupHtml = `
          <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;min-width:185px;border-left:4px solid #FDCC22;padding-left:8px;">
            <div style="font-size:10px;font-weight:800;color:#475569;text-transform:uppercase;letter-spacing:0.04em;">${provName}</div>
            <div style="font-size:13px;font-weight:800;color:#00142F;margin-top:2px;">${county.name}</div>
            <div style="font-size:14px;font-weight:800;color:#00142F;margin-top:4px;background:#FEF9C3;display:inline-block;padding:2px 6px;border:1.5px solid #00142F;">
              ${entry ? formatRupiah(entry.price) : "-"}<span style="font-size:10px;font-weight:600;color:#475569;">/${commodityUnit}</span>
            </div>
            ${
              isFocusProv
                ? `<div style="font-size:11px;margin-top:4px;color:${(diffVsProvAvg ?? 0) > 0 ? "#b91c1c" : "#15803d"};font-weight:700;">${deltaText}</div>`
                : `<div style="font-size:11px;margin-top:4px;color:#00142F;font-weight:700;">Klik pin untuk pindah provinsi →</div>`
            }
            <div style="font-size:10px;color:#64748b;margin-top:4px;">
              ${isHome ? (isUserProvince ? "Lokasi toko kamu · " : "Kota acuan · ") : ""}Data simulasi
            </div>
          </div>
        `;
        marker.bindPopup(popupHtml);

        if (!isFocusProv && onSelectProvince) {
          marker.on("click", () => {
            onSelectProvince(provName);
            setShowAll(false);
          });
        }

        marker.addTo(layer);
        if (isFocusProv || showAll) {
          bounds.push(coords);
        }
      }
    }

    if (bounds.length > 0) {
      map.invalidateSize();
      map.fitBounds(L.latLngBounds(bounds), {
        padding: showAll ? [28, 28] : [65, 65],
        maxZoom: showAll ? 5 : province === "DKI Jakarta" ? 11 : 7,
        animate: false,
      });
    }
  }, [
    province,
    homeRegion,
    commodityName,
    commodityUnit,
    basePrice,
    cheapestId,
    highestId,
    avgPrice,
    isUserProvince,
    showAll,
    onSelectProvince,
  ]);

  return (
    <div className="relative w-full h-[340px] sm:h-[380px] rounded-sm overflow-hidden border-2 border-[#00142F] shadow-[3px_3px_0_#00142F] bg-[#e2e8f0]">
      <div ref={containerRef} className="w-full h-full z-0" />
      <div className="absolute top-2.5 right-2.5 z-[400] flex gap-1.5">
        <button
          type="button"
          onClick={() => setShowAll(false)}
          className={`px-2.5 py-1 rounded-sm font-mono text-[11px] font-bold border-2 border-[#00142F] shadow-[2px_2px_0_#00142F] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer ${
            !showAll
              ? "bg-[#FDCC22] text-[#00142F]"
              : "bg-white text-[#00142F] hover:bg-[#FEF9C3]"
          }`}
        >
          Fokus Provinsi
        </button>
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className={`px-2.5 py-1 rounded-sm font-mono text-[11px] font-bold border-2 border-[#00142F] shadow-[2px_2px_0_#00142F] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer ${
            showAll
              ? "bg-[#FDCC22] text-[#00142F]"
              : "bg-white text-[#00142F] hover:bg-[#FEF9C3]"
          }`}
        >
          Semua Indonesia (150)
        </button>
      </div>
      <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-[400] px-2.5 py-1 bg-[#00142F] text-[#FDCC22] border-2 border-[#FDCC22] rounded-sm font-mono text-[10px] font-bold uppercase tracking-wider shadow-[2px_2px_0_#00142F]">
        {showAll ? "MODE: NASIONAL · 150 TITIK" : `MODE: ${province}`}
      </div>
    </div>
  );
}
