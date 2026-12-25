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
              html: `<div style="width:12px;height:12px;border-radius:999px;background:${bg};border:2px solid #FFFFFF;box-shadow:0 1px 4px rgba(0,0,0,0.35);"></div>`,
              iconSize: [12, 12],
              iconAnchor: [6, 6],
            })
          : L.divIcon({
              className: "",
              html: `<div style="transform:translate(-50%,-100%);display:flex;flex-direction:column;align-items:center;pointer-events:auto;">
                <div style="background:${bg};color:${text};border:2px solid ${border};border-radius:6px;padding:3px 7px;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.3);font-family:system-ui,sans-serif;line-height:1.15;">
                  <div style="font-size:10px;font-weight:700;">${county.shortName}${isHome ? " ★" : ""}</div>
                  <div style="font-size:10px;font-weight:700;color:${priceColor};font-family:ui-monospace,monospace;">${entry ? formatRupiah(entry.price) : "-"}</div>
                </div>
                <div style="width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:6px solid ${border};"></div>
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
          <div style="font-family:system-ui,sans-serif;min-width:170px;">
            <div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;">${provName}</div>
            <div style="font-size:13px;font-weight:800;color:#00142F;margin-top:2px;">${county.name}</div>
            <div style="font-size:14px;font-weight:800;color:#00142F;font-family:ui-monospace,monospace;margin-top:4px;">
              ${entry ? formatRupiah(entry.price) : "-"}<span style="font-size:11px;font-weight:400;color:#64748b;">/${commodityUnit}</span>
            </div>
            ${
              isFocusProv
                ? `<div style="font-size:11px;margin-top:3px;color:${(diffVsProvAvg ?? 0) > 0 ? "#b91c1c" : "#15803d"};font-weight:600;">${deltaText}</div>`
                : `<div style="font-size:11px;margin-top:3px;color:#475569;">Klik pin untuk pindah provinsi</div>`
            }
            <div style="font-size:10px;color:#64748b;margin-top:4px;">
              ${isHome ? (isUserProvince ? "Lokasi toko kamu · " : "Kota acuan · ") : ""}Data simulasi (baseline)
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
    <div className="relative w-full h-[340px] sm:h-[380px] rounded-md overflow-hidden border border-light-on-primary-container/30 bg-[#e2e8f0]">
      <div ref={containerRef} className="w-full h-full z-0" />
      <div className="absolute top-2.5 right-2.5 z-[400] flex gap-1.5">
        <button
          type="button"
          onClick={() => setShowAll(false)}
          className={`px-2.5 py-1 rounded-sm text-[11px] font-bold border border-light-primary shadow-sm ${
            !showAll
              ? "bg-light-secondary-container text-light-on-secondary-container"
              : "bg-white text-light-primary"
          }`}
        >
          Fokus Provinsi
        </button>
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className={`px-2.5 py-1 rounded-sm text-[11px] font-bold border border-light-primary shadow-sm ${
            showAll
              ? "bg-light-secondary-container text-light-on-secondary-container"
              : "bg-white text-light-primary"
          }`}
        >
          Semua Indonesia (150)
        </button>
      </div>
    </div>
  );
}
