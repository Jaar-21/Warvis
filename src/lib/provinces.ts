export interface ProvinceCounty {
  id: string;
  name: string;
  shortName: string;
  x: number; // SVG 0..600
  y: number; // SVG 0..380
  radius?: number;
  pihpsAvailable: boolean;
}

export interface ProvinceMapDef {
  name: string;
  centerLabel: string;
  outlinePath: string;
  counties: ProvinceCounty[];
}

export const PROVINCE_MAPS: Record<string, ProvinceMapDef> = {
  "DI Yogyakarta": {
    name: "DI Yogyakarta",
    centerLabel: "Peta Kab/Kota DIY",
    outlinePath:
      "M110,165 L175,115 L255,68 L345,52 L420,95 L480,175 L515,255 L465,318 L365,320 L270,305 L180,270 L105,225 Z",
    counties: [
      { id: "reg-sleman", name: "Kab. Sleman", shortName: "Sleman", x: 300, y: 120, pihpsAvailable: true },
      { id: "reg-yogya", name: "Kota Yogyakarta", shortName: "Kota Yogya", x: 295, y: 185, pihpsAvailable: true },
      { id: "reg-bantul", name: "Kab. Bantul", shortName: "Bantul", x: 270, y: 262, pihpsAvailable: true },
      { id: "reg-kp", name: "Kab. Kulon Progo", shortName: "Kulon Progo", x: 168, y: 202, pihpsAvailable: true },
      { id: "reg-gk", name: "Kab. Gunungkidul", shortName: "Gunungkidul", x: 425, y: 255, pihpsAvailable: false },
    ],
  },
  "Kalimantan Timur": {
    name: "Kalimantan Timur",
    centerLabel: "Peta Kab/Kota Kaltim",
    outlinePath:
      "M130,90 L285,48 L435,88 L505,175 L468,285 L370,335 L210,318 L115,255 L92,165 Z",
    counties: [
      { id: "reg-smd", name: "Kota Samarinda", shortName: "Samarinda", x: 332, y: 196, pihpsAvailable: true },
      { id: "reg-bpp", name: "Kota Balikpapan", shortName: "Balikpapan", x: 300, y: 278, pihpsAvailable: true },
      { id: "reg-kukar", name: "Kab. Kutai Kartanegara", shortName: "Kukar", x: 235, y: 185, pihpsAvailable: true },
      { id: "reg-bontang", name: "Kota Bontang", shortName: "Bontang", x: 392, y: 140, pihpsAvailable: true },
      { id: "reg-paser", name: "Kab. Paser", shortName: "Paser", x: 215, y: 295, pihpsAvailable: false },
    ],
  },
  "Jawa Tengah": {
    name: "Jawa Tengah",
    centerLabel: "Peta Kab/Kota Jateng",
    outlinePath:
      "M70,185 L165,120 L295,95 L425,112 L530,155 L520,255 L425,292 L295,302 L160,285 L68,248 Z",
    counties: [
      { id: "reg-smg", name: "Kota Semarang", shortName: "Semarang", x: 325, y: 152, pihpsAvailable: true },
      { id: "reg-ska", name: "Kota Surakarta", shortName: "Solo", x: 382, y: 242, pihpsAvailable: true },
      { id: "reg-mgl", name: "Kab. Magelang", shortName: "Magelang", x: 270, y: 235, pihpsAvailable: true },
      { id: "reg-bms", name: "Kab. Banyumas", shortName: "Purwokerto", x: 145, y: 238, pihpsAvailable: true },
      { id: "reg-kds", name: "Kab. Kudus", shortName: "Kudus", x: 425, y: 150, pihpsAvailable: false },
    ],
  },
  "Jawa Barat": {
    name: "Jawa Barat",
    centerLabel: "Peta Kab/Kota Jabar",
    outlinePath:
      "M75,145 L195,95 L345,102 L485,128 L528,215 L470,295 L335,315 L185,298 L82,235 Z",
    counties: [
      { id: "reg-bdg", name: "Kota Bandung", shortName: "Bandung", x: 275, y: 205, pihpsAvailable: true },
      { id: "reg-bgr", name: "Kota Bogor", shortName: "Bogor", x: 148, y: 175, pihpsAvailable: true },
      { id: "reg-bks", name: "Kota Bekasi", shortName: "Bekasi", x: 192, y: 128, pihpsAvailable: true },
      { id: "reg-crb", name: "Kota Cirebon", shortName: "Cirebon", x: 452, y: 162, pihpsAvailable: true },
      { id: "reg-grt", name: "Kab. Garut", shortName: "Garut", x: 342, y: 262, pihpsAvailable: false },
    ],
  },
};

export const PROVINCE_NAMES = Object.keys(PROVINCE_MAPS);

/** Deterministic regional price multiplier so every province shows realistic comparisons */
export function buildRegionalPriceMatrix(
  province: string,
  commodity: string,
  basePrice: number
): Record<string, { price: number; source: "PIHPS" | "BPS" | "sintetis"; date: string }> {
  const mapDef = PROVINCE_MAPS[province] || PROVINCE_MAPS["DI Yogyakarta"];
  const isStrategic = /beras|telur|gula|minyak/i.test(commodity);
  const isBps = /susu/i.test(commodity);
  const source: "PIHPS" | "BPS" | "sintetis" = isStrategic ? "PIHPS" : isBps ? "BPS" : "sintetis";

  const seedOffset = commodity.length * 173 + province.length * 91;
  const out: Record<string, { price: number; source: "PIHPS" | "BPS" | "sintetis"; date: string }> = {};
  mapDef.counties.forEach((c, idx) => {
    const hash = ((seedOffset + idx * 37) % 13) - 6; // -6% .. +6%
    const provBoost = province === "Kalimantan Timur" ? 1.09 : province === "Jawa Barat" ? 1.02 : province === "Jawa Tengah" ? 0.98 : 1.0;
    const price = Math.round((basePrice * provBoost * (1 + hash / 100)) / 50) * 50;
    out[c.name] = {
      price,
      source: c.pihpsAvailable ? source : "sintetis",
      date: source === "BPS" ? "2026-12-15" : "2026-12-20",
    };
  });
  return out;
}
