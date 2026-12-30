export interface ProvinceCounty {
  id: string;
  name: string;
  shortName: string;
  x: number; // SVG 0..600
  y: number; // SVG 0..360
  radius?: number;
  pihpsAvailable: boolean;
}

export interface ProvinceMapDef {
  name: string;
  centerLabel: string;
  outlinePath: string;
  counties: ProvinceCounty[];
}

const OUTLINE_VARIANTS = [
  "M110,165 L175,115 L255,68 L345,52 L420,95 L480,175 L515,255 L465,318 L365,320 L270,305 L180,270 L105,225 Z",
  "M130,90 L285,48 L435,88 L505,175 L468,285 L370,335 L210,318 L115,255 L92,165 Z",
  "M70,185 L165,120 L295,95 L425,112 L530,155 L520,255 L425,292 L295,302 L160,285 L68,248 Z",
  "M75,145 L195,95 L345,102 L485,128 L528,215 L470,295 L335,315 L185,298 L82,235 Z",
  "M150,75 L310,55 L465,105 L510,205 L430,305 L265,325 L130,275 L88,165 Z",
];

function createCoords(variant: number): Array<[number, number]> {
  const sets: Array<Array<[number, number]>> = [
    [
      [300, 118],
      [295, 185],
      [270, 260],
      [168, 200],
      [425, 248],
    ],
    [
      [328, 188],
      [296, 272],
      [226, 172],
      [392, 134],
      [204, 282],
    ],
    [
      [322, 148],
      [386, 238],
      [268, 232],
      [152, 224],
      [432, 150],
    ],
    [
      [275, 202],
      [152, 174],
      [198, 126],
      [442, 162],
      [350, 258],
    ],
    [
      [298, 112],
      [182, 176],
      [312, 202],
      [418, 182],
      [262, 276],
    ],
  ];
  return sets[variant % sets.length];
}

function makeProvince(
  name: string,
  shortLabel: string,
  variant: number,
  cities: Array<[string, string, string, boolean]>
): ProvinceMapDef {
  const coords = createCoords(variant);
  return {
    name,
    centerLabel: `Peta Kab/Kota ${shortLabel}`,
    outlinePath: OUTLINE_VARIANTS[variant % OUTLINE_VARIANTS.length],
    counties: cities.map(([id, fullName, shortName, pihpsAvailable], idx) => ({
      id,
      name: fullName,
      shortName,
      x: coords[idx % coords.length][0],
      y: coords[idx % coords.length][1],
      pihpsAvailable,
    })),
  };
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
      { id: "reg-bpp", name: "Kota Balikpapan", shortName: "Balikpapan", x: 300, y: 278, pihpsAvailable: true },
      { id: "reg-berau", name: "Kab. Berau", shortName: "Berau", x: 410, y: 82, pihpsAvailable: false },
      { id: "reg-bontang", name: "Kota Bontang", shortName: "Bontang", x: 392, y: 140, pihpsAvailable: true },
      { id: "reg-kubar", name: "Kab. Kutai Barat", shortName: "Kubar", x: 165, y: 210, pihpsAvailable: false },
      { id: "reg-kukar", name: "Kab. Kutai Kartanegara", shortName: "Kukar", x: 235, y: 185, pihpsAvailable: true },
      { id: "reg-kutim", name: "Kab. Kutai Timur", shortName: "Kutim", x: 365, y: 112, pihpsAvailable: false },
      { id: "reg-mahulu", name: "Kab. Mahakam Ulu", shortName: "Mahulu", x: 145, y: 135, pihpsAvailable: false },
      { id: "reg-paser", name: "Kab. Paser", shortName: "Paser", x: 215, y: 295, pihpsAvailable: false },
      { id: "reg-ppu", name: "Kab. Penajam Paser Utara", shortName: "PPU", x: 265, y: 265, pihpsAvailable: false },
      { id: "reg-smd", name: "Kota Samarinda", shortName: "Samarinda", x: 332, y: 196, pihpsAvailable: true },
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
      { id: "reg-pkl", name: "Kota Pekalongan", shortName: "Pekalongan", x: 205, y: 150, pihpsAvailable: false },
      { id: "reg-tgl", name: "Kota Tegal", shortName: "Tegal", x: 130, y: 152, pihpsAvailable: true },
      { id: "reg-sltg", name: "Kota Salatiga", shortName: "Salatiga", x: 325, y: 210, pihpsAvailable: false },
    ],
  },
  "Jawa Barat": {
    name: "Jawa Barat",
    centerLabel: "Peta Kab/Kota Jabar",
    outlinePath:
      "M75,145 L195,95 L345,102 L485,128 L528,215 L470,295 L335,315 L185,298 L82,235 Z",
    counties: [
      { id: "reg-bdg", name: "Kota Bandung", shortName: "Bandung", x: 275, y: 205, pihpsAvailable: true },
      { id: "reg-bdg-kab", name: "Kab. Bandung", shortName: "Kab. Bandung", x: 278, y: 238, pihpsAvailable: false },
      { id: "reg-cmh", name: "Kota Cimahi", shortName: "Cimahi", x: 252, y: 198, pihpsAvailable: false },
      { id: "reg-bgr", name: "Kota Bogor", shortName: "Bogor", x: 148, y: 175, pihpsAvailable: true },
      { id: "reg-bgr-kab", name: "Kab. Bogor", shortName: "Kab. Bogor", x: 156, y: 158, pihpsAvailable: false },
      { id: "reg-dpk", name: "Kota Depok", shortName: "Depok", x: 154, y: 138, pihpsAvailable: true },
      { id: "reg-bks", name: "Kota Bekasi", shortName: "Bekasi", x: 192, y: 128, pihpsAvailable: true },
      { id: "reg-bks-kab", name: "Kab. Bekasi", shortName: "Kab. Bekasi", x: 224, y: 132, pihpsAvailable: false },
      { id: "reg-krw", name: "Kab. Karawang", shortName: "Karawang", x: 256, y: 132, pihpsAvailable: false },
      { id: "reg-skm", name: "Kota Sukabumi", shortName: "Sukabumi", x: 178, y: 232, pihpsAvailable: false },
      { id: "reg-crb", name: "Kota Cirebon", shortName: "Cirebon", x: 452, y: 162, pihpsAvailable: true },
      { id: "reg-grt", name: "Kab. Garut", shortName: "Garut", x: 342, y: 262, pihpsAvailable: false },
      { id: "reg-tsm", name: "Kota Tasikmalaya", shortName: "Tasikmalaya", x: 392, y: 268, pihpsAvailable: true },
    ],
  },
  "DKI Jakarta": makeProvince("DKI Jakarta", "Jakarta", 4, [
    ["reg-jkp", "Kota Jakarta Pusat", "Jakpus", true],
    ["reg-jkb", "Kota Jakarta Barat", "Jakbar", true],
    ["reg-jks", "Kota Jakarta Selatan", "Jaksel", true],
    ["reg-jkt", "Kota Jakarta Timur", "Jaktim", true],
    ["reg-jku", "Kota Jakarta Utara", "Jakut", true],
  ]),
  Banten: makeProvince("Banten", "Banten", 0, [
    ["reg-srg", "Kota Serang", "Serang", true],
    ["reg-tng", "Kota Tangerang", "Tangerang", true],
    ["reg-tgs", "Kota Tangerang Selatan", "Tangsel", true],
    ["reg-clg", "Kota Cilegon", "Cilegon", true],
    ["reg-pdg", "Kab. Pandeglang", "Pandeglang", false],
  ]),
  "Jawa Timur": makeProvince("Jawa Timur", "Jatim", 2, [
    ["reg-sby", "Kota Surabaya", "Surabaya", true],
    ["reg-sda", "Kab. Sidoarjo", "Sidoarjo", false],
    ["reg-mlg", "Kota Malang", "Malang", true],
    ["reg-kdr", "Kota Kediri", "Kediri", true],
    ["reg-jbr", "Kab. Jember", "Jember", true],
    ["reg-bwi", "Kab. Banyuwangi", "Banyuwangi", false],
  ]),
  Bali: makeProvince("Bali", "Bali", 1, [
    ["reg-dps", "Kota Denpasar", "Denpasar", true],
    ["reg-bdg-bali", "Kab. Badung", "Badung", true],
    ["reg-gny", "Kab. Gianyar", "Gianyar", true],
    ["reg-bll", "Kab. Buleleng", "Singaraja", true],
    ["reg-tbn", "Kab. Tabanan", "Tabanan", false],
  ]),
  "Nusa Tenggara Barat": makeProvince("Nusa Tenggara Barat", "NTB", 3, [
    ["reg-mtr", "Kota Mataram", "Mataram", true],
    ["reg-bma", "Kota Bima", "Bima", true],
    ["reg-lobar", "Kab. Lombok Barat", "Lobar", false],
    ["reg-loteng", "Kab. Lombok Tengah", "Loteng", false],
    ["reg-sbw", "Kab. Sumbawa", "Sumbawa", false],
  ]),
  "Nusa Tenggara Timur": makeProvince("Nusa Tenggara Timur", "NTT", 2, [
    ["reg-kpg", "Kota Kupang", "Kupang", true],
    ["reg-mgg", "Kab. Manggarai", "Manggarai", false],
    ["reg-skk", "Kab. Sikka", "Maumere", true],
    ["reg-end", "Kab. Ende", "Ende", false],
    ["reg-blw", "Kab. Belu", "Atambua", false],
  ]),
  Aceh: makeProvince("Aceh", "Aceh", 4, [
    ["reg-bna", "Kota Banda Aceh", "Banda Aceh", true],
    ["reg-lsw", "Kota Lhokseumawe", "Lhokseumawe", true],
    ["reg-lgs", "Kota Langsa", "Langsa", false],
    ["reg-achb", "Kab. Aceh Besar", "Aceh Besar", false],
    ["reg-mlbh", "Kab. Aceh Barat", "Meulaboh", true],
  ]),
  "Sumatera Utara": makeProvince("Sumatera Utara", "Sumut", 0, [
    ["reg-mdn", "Kota Medan", "Medan", true],
    ["reg-bnj", "Kota Binjai", "Binjai", false],
    ["reg-pmt", "Kota Pematangsiantar", "Siantar", true],
    ["reg-dsd", "Kab. Deli Serdang", "Deli Serdang", true],
    ["reg-tbl", "Kota Sibolga", "Sibolga", true],
  ]),
  "Sumatera Barat": makeProvince("Sumatera Barat", "Sumbar", 1, [
    ["reg-pdgp", "Kota Padang", "Padang", true],
    ["reg-bkt", "Kota Bukittinggi", "Bukittinggi", true],
    ["reg-pyk", "Kota Payakumbuh", "Payakumbuh", false],
    ["reg-slk", "Kota Solok", "Solok", false],
    ["reg-agm", "Kab. Agam", "Agam", false],
  ]),
  Riau: makeProvince("Riau", "Riau", 3, [
    ["reg-pku", "Kota Pekanbaru", "Pekanbaru", true],
    ["reg-dmi", "Kota Dumai", "Dumai", true],
    ["reg-kpr", "Kab. Kampar", "Kampar", false],
    ["reg-bks-riau", "Kab. Bengkalis", "Bengkalis", false],
    ["reg-siak", "Kab. Siak", "Siak", false],
  ]),
  "Kepulauan Riau": makeProvince("Kepulauan Riau", "Kepri", 4, [
    ["reg-btm", "Kota Batam", "Batam", true],
    ["reg-tpi", "Kota Tanjungpinang", "Tanjungpinang", true],
    ["reg-btn-kepri", "Kab. Bintan", "Bintan", false],
    ["reg-krm", "Kab. Karimun", "Karimun", false],
    ["reg-ntn", "Kab. Natuna", "Natuna", false],
  ]),
  Jambi: makeProvince("Jambi", "Jambi", 0, [
    ["reg-jmb", "Kota Jambi", "Jambi", true],
    ["reg-spn", "Kota Sungai Penuh", "Sungai Penuh", false],
    ["reg-mjb", "Kab. Muaro Jambi", "Muaro Jambi", false],
    ["reg-bng", "Kab. Bungo", "Muara Bungo", true],
    ["reg-bth", "Kab. Batanghari", "Batanghari", false],
  ]),
  "Sumatera Selatan": makeProvince("Sumatera Selatan", "Sumsel", 2, [
    ["reg-plg", "Kota Palembang", "Palembang", true],
    ["reg-llg", "Kota Lubuklinggau", "Lubuklinggau", true],
    ["reg-prm", "Kota Prabumulih", "Prabumulih", false],
    ["reg-oki", "Kab. Ogan Komering Ilir", "OKI", false],
    ["reg-mme", "Kab. Muara Enim", "Muara Enim", false],
  ]),
  Bengkulu: makeProvince("Bengkulu", "Bengkulu", 1, [
    ["reg-bkl", "Kota Bengkulu", "Bengkulu", true],
    ["reg-rjl", "Kab. Rejang Lebong", "Curup", false],
    ["reg-bkl-ut", "Kab. Bengkulu Utara", "Arga Makmur", false],
    ["reg-slm-bkl", "Kab. Seluma", "Seluma", false],
    ["reg-kpn", "Kab. Kepahiang", "Kepahiang", false],
  ]),
  Lampung: makeProvince("Lampung", "Lampung", 3, [
    ["reg-bdl", "Kota Bandar Lampung", "Bandar Lampung", true],
    ["reg-mtr-lpg", "Kota Metro", "Metro", true],
    ["reg-lps", "Kab. Lampung Selatan", "Lamsel", false],
    ["reg-lpt", "Kab. Lampung Tengah", "Lamteng", false],
    ["reg-tlg", "Kab. Tulang Bawang", "Tulang Bawang", false],
  ]),
  "Kepulauan Bangka Belitung": makeProvince("Kepulauan Bangka Belitung", "Babel", 4, [
    ["reg-pkp", "Kota Pangkalpinang", "Pangkalpinang", true],
    ["reg-blt", "Kab. Belitung", "Tanjung Pandan", true],
    ["reg-bgk", "Kab. Bangka", "Sungailiat", false],
    ["reg-bgt", "Kab. Bangka Tengah", "Koba", false],
    ["reg-bgb", "Kab. Bangka Barat", "Muntok", false],
  ]),
  "Kalimantan Barat": makeProvince("Kalimantan Barat", "Kalbar", 0, [
    ["reg-ptk", "Kota Pontianak", "Pontianak", true],
    ["reg-skw", "Kota Singkawang", "Singkawang", true],
    ["reg-kuburaya", "Kab. Kubu Raya", "Kubu Raya", false],
    ["reg-stg", "Kab. Sintang", "Sintang", true],
    ["reg-ktp", "Kab. Ketapang", "Ketapang", false],
  ]),
  "Kalimantan Tengah": makeProvince("Kalimantan Tengah", "Kalteng", 1, [
    ["reg-plk", "Kota Palangka Raya", "Palangka Raya", true],
    ["reg-ktw", "Kab. Kotawaringin Timur", "Sampit", true],
    ["reg-ktb", "Kab. Kotawaringin Barat", "Pangkalan Bun", false],
    ["reg-kps", "Kab. Kapuas", "Kapuas", false],
    ["reg-brt", "Kab. Barito Utara", "Muara Teweh", false],
  ]),
  "Kalimantan Selatan": makeProvince("Kalimantan Selatan", "Kalsel", 2, [
    ["reg-bjm", "Kota Banjarmasin", "Banjarmasin", true],
    ["reg-bjb", "Kota Banjarbaru", "Banjarbaru", true],
    ["reg-bnj-kalsel", "Kab. Banjar", "Martapura", false],
    ["reg-tbl-kalsel", "Kab. Tabalong", "Tanjung", true],
    ["reg-tnl", "Kab. Tanah Laut", "Pelaihari", false],
  ]),
  "Kalimantan Utara": makeProvince("Kalimantan Utara", "Kaltara", 3, [
    ["reg-trk", "Kota Tarakan", "Tarakan", true],
    ["reg-blg", "Kab. Bulungan", "Tanjung Selor", true],
    ["reg-nnk", "Kab. Nunukan", "Nunukan", false],
    ["reg-mln", "Kab. Malinau", "Malinau", false],
    ["reg-tnt", "Kab. Tana Tidung", "Tana Tidung", false],
  ]),
  "Sulawesi Utara": makeProvince("Sulawesi Utara", "Sulut", 4, [
    ["reg-mdo", "Kota Manado", "Manado", true],
    ["reg-btg-sulut", "Kota Bitung", "Bitung", true],
    ["reg-tmh", "Kota Tomohon", "Tomohon", false],
    ["reg-ktm", "Kota Kotamobagu", "Kotamobagu", true],
    ["reg-mnh", "Kab. Minahasa", "Minahasa", false],
  ]),
  "Sulawesi Tengah": makeProvince("Sulawesi Tengah", "Sulteng", 0, [
    ["reg-plu", "Kota Palu", "Palu", true],
    ["reg-lwl", "Kab. Banggai", "Luwuk", true],
    ["reg-poso", "Kab. Poso", "Poso", false],
    ["reg-mwl", "Kab. Morowali", "Morowali", false],
    ["reg-dgg", "Kab. Donggala", "Donggala", false],
  ]),
  "Sulawesi Selatan": makeProvince("Sulawesi Selatan", "Sulsel", 1, [
    ["reg-mks", "Kota Makassar", "Makassar", true],
    ["reg-prp", "Kota Parepare", "Parepare", true],
    ["reg-plp", "Kota Palopo", "Palopo", true],
    ["reg-gwa", "Kab. Gowa", "Gowa", false],
    ["reg-bne", "Kab. Bone", "Watampone", true],
  ]),
  "Sulawesi Tenggara": makeProvince("Sulawesi Tenggara", "Sultra", 2, [
    ["reg-kdi", "Kota Kendari", "Kendari", true],
    ["reg-bub", "Kota Baubau", "Baubau", true],
    ["reg-klk", "Kab. Kolaka", "Kolaka", false],
    ["reg-kns", "Kab. Konawe Selatan", "Konsel", false],
    ["reg-mna", "Kab. Muna", "Raha", false],
  ]),
  Maluku: makeProvince("Maluku", "Maluku", 3, [
    ["reg-amb", "Kota Ambon", "Ambon", true],
    ["reg-tual", "Kota Tual", "Tual", true],
    ["reg-mlt", "Kab. Maluku Tengah", "Masohi", false],
    ["reg-brs", "Kab. Buru", "Namlea", false],
    ["reg-srm", "Kab. Seram Bagian Timur", "Bula", false],
  ]),
  Papua: makeProvince("Papua", "Papua", 4, [
    ["reg-jyp", "Kota Jayapura", "Jayapura", true],
    ["reg-jyp-kab", "Kab. Jayapura", "Sentani", false],
    ["reg-bak", "Kab. Biak Numfor", "Biak", true],
    ["reg-srp", "Kab. Sarmi", "Sarmi", false],
    ["reg-krm-papua", "Kab. Keerom", "Keerom", false],
  ]),
  Gorontalo: makeProvince("Gorontalo", "Gorontalo", 0, [
    ["reg-gto", "Kota Gorontalo", "Gorontalo", true],
    ["reg-gto-kab", "Kab. Gorontalo", "Limboto", false],
    ["reg-bbn", "Kab. Bone Bolango", "Suwawa", false],
    ["reg-blm", "Kab. Boalemo", "Tilamuta", false],
    ["reg-phw", "Kab. Pohuwato", "Marisa", false],
  ]),
  "Sulawesi Barat": makeProvince("Sulawesi Barat", "Sulbar", 1, [
    ["reg-mmj", "Kab. Mamuju", "Mamuju", true],
    ["reg-plm", "Kab. Polewali Mandar", "Polewali", false],
    ["reg-mjn", "Kab. Majene", "Majene", false],
    ["reg-mms", "Kab. Mamasa", "Mamasa", false],
    ["reg-psky", "Kab. Pasangkayu", "Pasangkayu", false],
  ]),
  "Maluku Utara": makeProvince("Maluku Utara", "Malut", 2, [
    ["reg-tte", "Kota Ternate", "Ternate", true],
    ["reg-tdr", "Kota Tidore Kepulauan", "Tidore", false],
    ["reg-hlb", "Kab. Halmahera Barat", "Jailolo", false],
    ["reg-hlu", "Kab. Halmahera Utara", "Tobelo", false],
    ["reg-hls", "Kab. Halmahera Selatan", "Labuha", false],
  ]),
  "Papua Barat": makeProvince("Papua Barat", "Papua Barat", 3, [
    ["reg-mnk", "Kab. Manokwari", "Manokwari", true],
    ["reg-fkf", "Kab. Fakfak", "Fakfak", false],
    ["reg-kmn", "Kab. Kaimana", "Kaimana", false],
    ["reg-tlb", "Kab. Teluk Bintuni", "Bintuni", false],
    ["reg-tlw", "Kab. Teluk Wondama", "Rasiei", false],
  ]),
  "Papua Barat Daya": makeProvince("Papua Barat Daya", "Papua Barat Daya", 4, [
    ["reg-srg", "Kota Sorong", "Sorong", true],
    ["reg-srg-kab", "Kab. Sorong", "Aimas", false],
    ["reg-srg-sel", "Kab. Sorong Selatan", "Teminabuan", false],
    ["reg-rja", "Kab. Raja Ampat", "Waisai", false],
    ["reg-myb", "Kab. Maybrat", "Kumurkek", false],
  ]),
  "Papua Selatan": makeProvince("Papua Selatan", "Papua Selatan", 0, [
    ["reg-mrk", "Kab. Merauke", "Merauke", true],
    ["reg-bvd", "Kab. Boven Digoel", "Tanah Merah", false],
    ["reg-mpy", "Kab. Mappi", "Kepi", false],
    ["reg-asm", "Kab. Asmat", "Agats", false],
  ]),
  "Papua Tengah": makeProvince("Papua Tengah", "Papua Tengah", 1, [
    ["reg-nbx", "Kab. Nabire", "Nabire", true],
    ["reg-mmk", "Kab. Mimika", "Timika", true],
    ["reg-pni", "Kab. Paniai", "Enarotali", false],
    ["reg-dgy", "Kab. Dogiyai", "Kigamani", false],
    ["reg-int", "Kab. Intan Jaya", "Sugapa", false],
  ]),
  "Papua Pegunungan": makeProvince("Papua Pegunungan", "Papua Pegunungan", 2, [
    ["reg-wmn", "Kab. Jayawijaya", "Wamena", true],
    ["reg-yhm", "Kab. Yahukimo", "Dekai", false],
    ["reg-tlk", "Kab. Tolikara", "Karubaga", false],
    ["reg-lnj", "Kab. Lanny Jaya", "Tiom", false],
    ["reg-ndg", "Kab. Nduga", "Kenyam", false],
  ]),
};

export const PROVINCE_NAMES = Object.keys(PROVINCE_MAPS).sort((a, b) =>
  a.localeCompare(b, "id")
);

function getProvinceMultiplier(province: string): number {
  if (/papua|maluku/i.test(province)) return 1.18;
  if (/kalimantan|sulawesi utara/i.test(province)) return 1.09;
  if (/nusa tenggara/i.test(province)) return 1.06;
  if (/aceh|sumatera|riau|jambi|bengkulu|bangka/i.test(province)) return 1.04;
  if (/sulawesi/i.test(province)) return 1.05;
  if (/bali/i.test(province)) return 1.03;
  if (/dki jakarta|banten|jawa barat/i.test(province)) return 1.02;
  if (/jawa tengah|jawa timur/i.test(province)) return 0.98;
  return 1.0;
}

/** Pure FNV-1a 32-bit string hash so regional prices are 100% deterministic with zero drift */
function hashDeterministic(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Deterministic regional price matrix keyed by county name (pure hash of province + county + commodity) */
export function buildRegionalPriceMatrix(
  province: string,
  commodity: string,
  basePrice: number
): Record<string, { price: number; source: "PIHPS" | "BPS" | "sintetis"; date: string }> {
  const mapDef = PROVINCE_MAPS[province] || PROVINCE_MAPS["DI Yogyakarta"];
  const provBoost = getProvinceMultiplier(mapDef.name);
  const safeBase = Number.isFinite(basePrice) && basePrice > 0 ? basePrice : 10000;
  const safeCommodity = (commodity || "").trim().toLowerCase();

  const out: Record<string, { price: number; source: "PIHPS" | "BPS" | "sintetis"; date: string }> = {};
  for (const c of mapDef.counties) {
    const h = hashDeterministic(`${mapDef.name}|${c.name}|${safeCommodity}`);
    const deltaPct = (h % 13) - 6; // -6% .. +6%
    const price = Math.max(50, Math.round((safeBase * provBoost * (1 + deltaPct / 100)) / 50) * 50);
    out[c.name] = {
      price,
      source: "sintetis",
      date: "2026-12-23",
    };
  }
  return out;
}
