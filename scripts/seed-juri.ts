import { eq, or } from "drizzle-orm";
import { client, db, ensureTables } from "@/db";
import {
  auditLog,
  cashLedger,
  pendingActions,
  poItems,
  productBatches,
  products,
  promoRules,
  purchaseOrders,
  stockMovements,
  storeSettings,
  stores,
  transactionItems,
  transactions,
  users,
} from "@/db/schema";
import { hashPassword } from "@/lib/password";

const JURI_STORE_ID = "store-juri-demo";
const JURI_USER_ID = "user-juri-demo";
const JURI_SETTINGS_ID = "settings-juri-demo";
const JURI_EMAIL = "akun@warvis.test";
const JURI_USERNAME = "juri";

function daysOffsetIsoDate(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function daysOffsetTimestamp(daysOffset: number, hour = 10, minute = 15): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function receiptCode(daysOffset: number, seq: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const yy = String(d.getFullYear()).slice(2);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `WRV-${yy}${mm}${dd}-${String(seq).padStart(3, "0")}`;
}

async function seedJuriDemo() {
  await ensureTables();

  const existingUsers = await db
    .select({ id: users.id, email: users.email, username: users.username })
    .from(users)
    .where(or(eq(users.email, JURI_EMAIL), eq(users.username, JURI_USERNAME)));

  const existingStore = await db
    .select({ id: stores.id })
    .from(stores)
    .where(eq(stores.id, JURI_STORE_ID));

  if (existingUsers.length > 0 || existingStore.length > 0) {
    console.log(
      "Akun atau toko demo juri (akun@warvis.test / store-juri-demo) sudah ada. Tidak ada data yang diubah."
    );
    return;
  }

  const nowIso = new Date().toISOString();
  const ownerName = "Bapak Hendra Wijaya";
  const storeName = "Toko Sumber Rezeki";

  // 1. Toko & Akun Pemilik Khusus Juri
  await db.insert(stores).values({
    id: JURI_STORE_ID,
    name: storeName,
    province: "Kalimantan Timur",
    county: "Kab. Berau",
    createdAt: nowIso,
  });

  await db.insert(users).values({
    id: JURI_USER_ID,
    storeId: JURI_STORE_ID,
    name: ownerName,
    email: JURI_EMAIL,
    username: JURI_USERNAME,
    passwordHash: await hashPassword("Warvis123!"),
    role: "owner",
    active: true,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  // 2. Pengaturan Toko (tanpa dummy metode pembayaran)
  await db.insert(storeSettings).values({
    id: JURI_SETTINGS_ID,
    storeId: JURI_STORE_ID,
    storeName,
    ownerName,
    province: "Kalimantan Timur",
    homeRegion: "Kab. Berau",
    compareRegionsJson: JSON.stringify([
      "Kota Samarinda",
      "Kota Balikpapan",
      "Kota Bontang",
      "Kab. Kutai Timur",
    ]),
    minMarginPct: 5,
    maxPurchaseBudget: 5000000,
    syncToken: "WRV-2026-BRU",
    phoneDeviceName: "",
    phoneDeviceStatus: "terputus",
    devicesJson: "[]",
    paymentMethodsJson: "{}",
    notificationEmail: "",
    emailAlertsEnabled: false,
    emailScheduleFreq: "harian",
    emailScheduleTime: "08:00",
    updatedAt: nowIso,
  });

  // 3. Aturan Promo
  const rules = [
    {
      id: "juri-rule-ringan",
      name: "Promo Ringan (15-30 hari)",
      minDaysLeft: 15,
      maxDaysLeft: 30,
      discountPct: 10,
      minMarginPct: 5,
      active: true,
    },
    {
      id: "juri-rule-sedang",
      name: "Promo Sedang (8-14 hari)",
      minDaysLeft: 8,
      maxDaysLeft: 14,
      discountPct: 20,
      minMarginPct: 5,
      active: true,
    },
    {
      id: "juri-rule-akhir",
      name: "Promo Akhir (1-7 hari)",
      minDaysLeft: 1,
      maxDaysLeft: 7,
      discountPct: 30,
      minMarginPct: 5,
      active: true,
    },
    {
      id: "juri-rule-tarik",
      name: "Tarik dari Rak (<= 0 hari)",
      minDaysLeft: -999,
      maxDaysLeft: 0,
      discountPct: 0,
      minMarginPct: 0,
      active: true,
    },
  ];
  await db.insert(promoRules).values(rules.map((r) => ({ ...r, storeId: JURI_STORE_ID })));

  // 4. Produk Sembako Realistis (13 SKU, termasuk 3 stok kritis < 3 hari)
  const productSeed = [
    {
      id: "juri-prd-beras",
      name: "Beras Pandan Wangi 5kg",
      brand: "Cap Topi Koki",
      sku: "BRS-005",
      barcode: "8991001100051",
      category: "Sembako Pokok",
      unit: "sak",
      packSize: 1,
      sellPrice: 75000,
      hpp: 67000,
      totalStock: 22,
      minStock: 10,
      soldLast7d: 24,
      active: true,
    },
    {
      id: "juri-prd-minyak",
      name: "Minyak Goreng Pouch 2L",
      brand: "SunCo",
      sku: "MYK-002",
      barcode: "8992002200023",
      category: "Sembako Pokok",
      unit: "pch",
      packSize: 6,
      sellPrice: 37000,
      hpp: 32500,
      totalStock: 18,
      minStock: 12,
      soldLast7d: 26,
      active: true,
    },
    {
      id: "juri-prd-gula",
      name: "Gula Pasir Lokal 1kg",
      brand: "Gulaku",
      sku: "GUL-001",
      barcode: "8993003300018",
      category: "Sembako Pokok",
      unit: "kg",
      packSize: 10,
      sellPrice: 17500,
      hpp: 15500,
      totalStock: 5,
      minStock: 15,
      soldLast7d: 35,
      active: true,
    },
    {
      id: "juri-prd-telur",
      name: "Telur Ayam Ras / kg",
      brand: "Peternakan Berau",
      sku: "TLR-001",
      barcode: "8994004400015",
      category: "Sembako Pokok",
      unit: "kg",
      packSize: 10,
      sellPrice: 29000,
      hpp: 26000,
      totalStock: 6,
      minStock: 15,
      soldLast7d: 28,
      active: true,
    },
    {
      id: "juri-prd-susu",
      name: "Susu UHT Full Cream 1L",
      brand: "Ultra Milk",
      sku: "SSU-100",
      barcode: "8995005501002",
      category: "Minuman & Susu",
      unit: "ktk",
      packSize: 12,
      sellPrice: 19500,
      hpp: 16500,
      totalStock: 20,
      minStock: 10,
      soldLast7d: 16,
      active: true,
    },
    {
      id: "juri-prd-kopi",
      name: "Kopi Sachet Susu (Renceng)",
      brand: "Kapal Api",
      sku: "KPI-010",
      barcode: "8991002101015",
      category: "Minuman & Susu",
      unit: "rcg",
      packSize: 10,
      sellPrice: 16500,
      hpp: 14000,
      totalStock: 4,
      minStock: 12,
      soldLast7d: 21,
      active: true,
    },
    {
      id: "juri-prd-mie",
      name: "Mi Instan Goreng 85g",
      brand: "Indomie",
      sku: "MIE-085",
      barcode: "8998866200311",
      category: "Sembako Pokok",
      unit: "bks",
      packSize: 40,
      sellPrice: 3500,
      hpp: 2900,
      totalStock: 72,
      minStock: 40,
      soldLast7d: 84,
      active: true,
    },
    {
      id: "juri-prd-roti",
      name: "Roti Tawar Kupas 400g",
      brand: "Sari Roti",
      sku: "RTI-400",
      barcode: "8997007704008",
      category: "Roti & Jajanan",
      unit: "bks",
      packSize: 5,
      sellPrice: 16000,
      hpp: 11500,
      totalStock: 9,
      minStock: 6,
      soldLast7d: 12,
      active: true,
    },
    {
      id: "juri-prd-tepung",
      name: "Tepung Terigu Serbaguna 1kg",
      brand: "Segitiga Biru",
      sku: "TPG-001",
      barcode: "8998008800012",
      category: "Sembako Pokok",
      unit: "bks",
      packSize: 10,
      sellPrice: 13500,
      hpp: 11200,
      totalStock: 24,
      minStock: 10,
      soldLast7d: 14,
      active: true,
    },
    {
      id: "juri-prd-kecap",
      name: "Kecap Manis Botol 520ml",
      brand: "Bango",
      sku: "KCP-520",
      barcode: "8999009905206",
      category: "Bumbu Dapur",
      unit: "btl",
      packSize: 12,
      sellPrice: 21000,
      hpp: 17800,
      totalStock: 16,
      minStock: 8,
      soldLast7d: 9,
      active: true,
    },
    {
      id: "juri-prd-teh",
      name: "Teh Celup Melati 25s",
      brand: "SariWangi",
      sku: "TEH-025",
      barcode: "8999220000254",
      category: "Minuman & Susu",
      unit: "ktk",
      packSize: 12,
      sellPrice: 8500,
      hpp: 6800,
      totalStock: 28,
      minStock: 10,
      soldLast7d: 11,
      active: true,
    },
    {
      id: "juri-prd-yoghurt",
      name: "Yoghurt Drink 200ml",
      brand: "Cimory",
      sku: "YGT-200",
      barcode: "8996006602001",
      category: "Minuman & Susu",
      unit: "btl",
      packSize: 12,
      sellPrice: 9500,
      hpp: 7400,
      totalStock: 14,
      minStock: 8,
      soldLast7d: 10,
      active: true,
    },
    {
      id: "juri-prd-sabun",
      name: "Sabun Mandi Cair Refill 450ml",
      brand: "Lifebuoy",
      sku: "SBN-450",
      barcode: "8999999004507",
      category: "Kebersihan Rumah",
      unit: "pch",
      packSize: 12,
      sellPrice: 24500,
      hpp: 20500,
      totalStock: 15,
      minStock: 8,
      soldLast7d: 6,
      active: true,
    },
  ];
  await db
    .insert(products)
    .values(productSeed.map((p) => ({ ...p, storeId: JURI_STORE_ID, updatedAt: nowIso })));

  // 5. Batch Stok (termasuk 3 batch mendekati EXP: 6, 12, dan 15 hari lagi)
  const batchSeed = [
    {
      id: "juri-b-roti-1",
      productId: "juri-prd-roti",
      batchCode: "RTW-2701A",
      barcodeItem: "8997007704008-A",
      qty: 9,
      receivedAt: daysOffsetIsoDate(-5),
      expiryDate: daysOffsetIsoDate(6),
      buyPrice: 11500,
      promoPrice: 12800,
      promoLabel: "Promo -20%",
      rackLocation: "Rak B1",
      status: "promo_aktif",
    },
    {
      id: "juri-b-susu-1",
      productId: "juri-prd-susu",
      batchCode: "SSU-2701A",
      barcodeItem: "8995005501002-01",
      qty: 8,
      receivedAt: daysOffsetIsoDate(-30),
      expiryDate: daysOffsetIsoDate(12),
      buyPrice: 16500,
      promoPrice: 17550,
      promoLabel: "Usulan -10%",
      rackLocation: "Rak C2",
      status: "promo",
    },
    {
      id: "juri-b-susu-2",
      productId: "juri-prd-susu",
      batchCode: "SSU-2708B",
      barcodeItem: "8995005501002-02",
      qty: 12,
      receivedAt: daysOffsetIsoDate(-4),
      expiryDate: daysOffsetIsoDate(210),
      buyPrice: 16500,
      promoPrice: null,
      promoLabel: null,
      rackLocation: "Rak C2",
      status: "aktif",
    },
    {
      id: "juri-b-ygt-1",
      productId: "juri-prd-yoghurt",
      batchCode: "YGT-2701A",
      barcodeItem: "8996006602001-A",
      qty: 14,
      receivedAt: daysOffsetIsoDate(-14),
      expiryDate: daysOffsetIsoDate(15),
      buyPrice: 7400,
      promoPrice: null,
      promoLabel: null,
      rackLocation: "Chiller 1",
      status: "aktif",
    },
    {
      id: "juri-b-beras-1",
      productId: "juri-prd-beras",
      batchCode: "BRS-2710A",
      barcodeItem: "8991001100051-A",
      qty: 22,
      receivedAt: daysOffsetIsoDate(-10),
      expiryDate: daysOffsetIsoDate(300),
      buyPrice: 67000,
      promoPrice: null,
      promoLabel: null,
      rackLocation: "Palet A1",
      status: "aktif",
    },
    {
      id: "juri-b-minyak-1",
      productId: "juri-prd-minyak",
      batchCode: "MYK-2711A",
      barcodeItem: "8992002200023-A",
      qty: 18,
      receivedAt: daysOffsetIsoDate(-8),
      expiryDate: daysOffsetIsoDate(320),
      buyPrice: 32500,
      promoPrice: null,
      promoLabel: null,
      rackLocation: "Rak A2",
      status: "aktif",
    },
    {
      id: "juri-b-gula-1",
      productId: "juri-prd-gula",
      batchCode: "GUL-2801A",
      barcodeItem: "8993003300018-A",
      qty: 5,
      receivedAt: daysOffsetIsoDate(-18),
      expiryDate: daysOffsetIsoDate(365),
      buyPrice: 15500,
      promoPrice: null,
      promoLabel: null,
      rackLocation: "Rak A3",
      status: "aktif",
    },
    {
      id: "juri-b-telur-1",
      productId: "juri-prd-telur",
      batchCode: "TLR-2701A",
      barcodeItem: "8994004400015-A",
      qty: 6,
      receivedAt: daysOffsetIsoDate(-6),
      expiryDate: daysOffsetIsoDate(21),
      buyPrice: 26000,
      promoPrice: null,
      promoLabel: null,
      rackLocation: "Meja Kasir",
      status: "aktif",
    },
    {
      id: "juri-b-kopi-1",
      productId: "juri-prd-kopi",
      batchCode: "KPI-2710A",
      barcodeItem: "8991002101015-A",
      qty: 4,
      receivedAt: daysOffsetIsoDate(-15),
      expiryDate: daysOffsetIsoDate(270),
      buyPrice: 14000,
      promoPrice: null,
      promoLabel: null,
      rackLocation: "Rak C1",
      status: "aktif",
    },
    {
      id: "juri-b-mie-1",
      productId: "juri-prd-mie",
      batchCode: "MIE-2709A",
      barcodeItem: "8998866200311-A",
      qty: 72,
      receivedAt: daysOffsetIsoDate(-9),
      expiryDate: daysOffsetIsoDate(240),
      buyPrice: 2900,
      promoPrice: null,
      promoLabel: null,
      rackLocation: "Rak E1",
      status: "aktif",
    },
    {
      id: "juri-b-tepung-1",
      productId: "juri-prd-tepung",
      batchCode: "TPG-2708A",
      barcodeItem: "8998008800012-A",
      qty: 24,
      receivedAt: daysOffsetIsoDate(-12),
      expiryDate: daysOffsetIsoDate(220),
      buyPrice: 11200,
      promoPrice: null,
      promoLabel: null,
      rackLocation: "Rak A4",
      status: "aktif",
    },
    {
      id: "juri-b-kecap-1",
      productId: "juri-prd-kecap",
      batchCode: "KCP-2711A",
      barcodeItem: "8999009905206-A",
      qty: 16,
      receivedAt: daysOffsetIsoDate(-11),
      expiryDate: daysOffsetIsoDate(310),
      buyPrice: 17800,
      promoPrice: null,
      promoLabel: null,
      rackLocation: "Rak D1",
      status: "aktif",
    },
    {
      id: "juri-b-teh-1",
      productId: "juri-prd-teh",
      batchCode: "TEH-2712A",
      barcodeItem: "8999220000254-A",
      qty: 28,
      receivedAt: daysOffsetIsoDate(-10),
      expiryDate: daysOffsetIsoDate(330),
      buyPrice: 6800,
      promoPrice: null,
      promoLabel: null,
      rackLocation: "Rak C3",
      status: "aktif",
    },
    {
      id: "juri-b-sabun-1",
      productId: "juri-prd-sabun",
      batchCode: "SBN-2801A",
      barcodeItem: "8999999004507-A",
      qty: 15,
      receivedAt: daysOffsetIsoDate(-7),
      expiryDate: daysOffsetIsoDate(360),
      buyPrice: 20500,
      promoPrice: null,
      promoLabel: null,
      rackLocation: "Rak F1",
      status: "aktif",
    },
  ];
  await db
    .insert(productBatches)
    .values(batchSeed.map((b) => ({ ...b, storeId: JURI_STORE_ID })));

  // 6. Riwayat Transaksi 30 Hari Terakhir (bervariasi agar grafik Analisis AI hidup)
  const productIndex = new Map(productSeed.map((p) => [p.id, p]));
  const batchByProduct = new Map<string, string>([
    ["juri-prd-beras", "juri-b-beras-1"],
    ["juri-prd-minyak", "juri-b-minyak-1"],
    ["juri-prd-gula", "juri-b-gula-1"],
    ["juri-prd-telur", "juri-b-telur-1"],
    ["juri-prd-susu", "juri-b-susu-2"],
    ["juri-prd-kopi", "juri-b-kopi-1"],
    ["juri-prd-mie", "juri-b-mie-1"],
    ["juri-prd-roti", "juri-b-roti-1"],
    ["juri-prd-tepung", "juri-b-tepung-1"],
    ["juri-prd-kecap", "juri-b-kecap-1"],
    ["juri-prd-teh", "juri-b-teh-1"],
    ["juri-prd-yoghurt", "juri-b-ygt-1"],
    ["juri-prd-sabun", "juri-b-sabun-1"],
  ]);

  const txTemplates: Array<{
    daysAgo: number;
    hour: number;
    method: "tunai" | "qris" | "transfer";
    lines: Array<{ productId: string; qty: number }>;
  }> = [
    { daysAgo: 26, hour: 9, method: "tunai", lines: [{ productId: "juri-prd-beras", qty: 2 }, { productId: "juri-prd-minyak", qty: 2 }] },
    { daysAgo: 24, hour: 11, method: "qris", lines: [{ productId: "juri-prd-gula", qty: 4 }, { productId: "juri-prd-telur", qty: 3 }, { productId: "juri-prd-mie", qty: 10 }] },
    { daysAgo: 21, hour: 15, method: "tunai", lines: [{ productId: "juri-prd-beras", qty: 3 }, { productId: "juri-prd-kecap", qty: 2 }, { productId: "juri-prd-tepung", qty: 4 }] },
    { daysAgo: 18, hour: 10, method: "transfer", lines: [{ productId: "juri-prd-susu", qty: 5 }, { productId: "juri-prd-yoghurt", qty: 4 }, { productId: "juri-prd-roti", qty: 3 }] },
    { daysAgo: 16, hour: 16, method: "tunai", lines: [{ productId: "juri-prd-beras", qty: 2 }, { productId: "juri-prd-sabun", qty: 3 }, { productId: "juri-prd-teh", qty: 4 }] },
    { daysAgo: 14, hour: 13, method: "qris", lines: [{ productId: "juri-prd-minyak", qty: 4 }, { productId: "juri-prd-gula", qty: 5 }, { productId: "juri-prd-kopi", qty: 3 }] },
    { daysAgo: 11, hour: 9, method: "tunai", lines: [{ productId: "juri-prd-beras", qty: 4 }, { productId: "juri-prd-telur", qty: 4 }] },
    { daysAgo: 9, hour: 17, method: "qris", lines: [{ productId: "juri-prd-mie", qty: 20 }, { productId: "juri-prd-susu", qty: 4 }, { productId: "juri-prd-roti", qty: 3 }] },
    { daysAgo: 6, hour: 10, method: "tunai", lines: [{ productId: "juri-prd-beras", qty: 3 }, { productId: "juri-prd-minyak", qty: 3 }, { productId: "juri-prd-tepung", qty: 5 }] },
    { daysAgo: 5, hour: 14, method: "qris", lines: [{ productId: "juri-prd-gula", qty: 6 }, { productId: "juri-prd-telur", qty: 5 }, { productId: "juri-prd-kopi", qty: 4 }] },
    { daysAgo: 4, hour: 11, method: "transfer", lines: [{ productId: "juri-prd-beras", qty: 3 }, { productId: "juri-prd-kecap", qty: 3 }, { productId: "juri-prd-sabun", qty: 2 }] },
    { daysAgo: 3, hour: 16, method: "tunai", lines: [{ productId: "juri-prd-minyak", qty: 4 }, { productId: "juri-prd-mie", qty: 24 }, { productId: "juri-prd-teh", qty: 5 }] },
    { daysAgo: 2, hour: 9, method: "qris", lines: [{ productId: "juri-prd-susu", qty: 4 }, { productId: "juri-prd-yoghurt", qty: 6 }, { productId: "juri-prd-roti", qty: 4 }] },
    { daysAgo: 1, hour: 12, method: "tunai", lines: [{ productId: "juri-prd-beras", qty: 2 }, { productId: "juri-prd-gula", qty: 4 }, { productId: "juri-prd-telur", qty: 3 }] },
    { daysAgo: 0, hour: 9, method: "qris", lines: [{ productId: "juri-prd-minyak", qty: 2 }, { productId: "juri-prd-kopi", qty: 2 }, { productId: "juri-prd-mie", qty: 10 }] },
    { daysAgo: 0, hour: 11, method: "tunai", lines: [{ productId: "juri-prd-beras", qty: 2 }, { productId: "juri-prd-susu", qty: 2 }] },
  ];

  const trxRows: Array<typeof transactions.$inferInsert> = [];
  const trxItemRows: Array<typeof transactionItems.$inferInsert> = [];
  const ledgerRows: Array<typeof cashLedger.$inferInsert> = [
    {
      id: "juri-cl-modal",
      storeId: JURI_STORE_ID,
      createdAt: daysOffsetTimestamp(-29, 8, 0),
      direction: "in",
      amount: 5000000,
      description: "Saldo Awal Kas Toko Sumber Rezeki",
      refType: "modal",
      refId: "juri-modal-awal",
    },
  ];

  let totalSalesAmount = 0;

  txTemplates.forEach((tpl, idx) => {
    const seq = idx + 1;
    const txId = `juri-trx-${seq}`;
    const createdAt = daysOffsetTimestamp(-tpl.daysAgo, tpl.hour, 15 + idx);
    const rNo = receiptCode(-tpl.daysAgo, seq);
    let txTotal = 0;

    tpl.lines.forEach((line, lIdx) => {
      const p = productIndex.get(line.productId);
      if (!p) return;
      const subtotal = p.sellPrice * line.qty;
      txTotal += subtotal;
      trxItemRows.push({
        id: `juri-ti-${seq}-${lIdx + 1}`,
        storeId: JURI_STORE_ID,
        transactionId: txId,
        productId: p.id,
        batchId: batchByProduct.get(p.id) ?? null,
        productName: p.name,
        qty: line.qty,
        unitPrice: p.sellPrice,
        promoApplied: false,
        subtotal,
      });
    });

    totalSalesAmount += txTotal;
    const paidAmount =
      tpl.method === "tunai" ? Math.ceil(txTotal / 10000) * 10000 : txTotal;
    const changeAmount = paidAmount - txTotal;

    trxRows.push({
      id: txId,
      storeId: JURI_STORE_ID,
      receiptNo: rNo,
      createdAt,
      total: txTotal,
      discountTotal: 0,
      paymentMethod: tpl.method,
      paidAmount,
      changeAmount,
      cashierName: ownerName,
      status: "selesai",
    });

    ledgerRows.push({
      id: `juri-cl-trx-${seq}`,
      storeId: JURI_STORE_ID,
      createdAt,
      direction: "in",
      amount: txTotal,
      description: `Penjualan ${rNo} (${tpl.method.toUpperCase()})`,
      refType: "transaction",
      refId: txId,
    });
  });

  // Pengeluaran kulakan realistis agar saldo kas bersih tetap positif (~Rp 8.500.000)
  const targetCashBalance = 8500000;
  const totalIn = 5000000 + totalSalesAmount;
  const totalOutNeeded = Math.max(1200000, totalIn - targetCashBalance);
  const firstPoOut = Math.round((totalOutNeeded * 0.6) / 1000) * 1000;
  const secondPoOut = Math.max(400000, totalOutNeeded - firstPoOut);

  ledgerRows.push(
    {
      id: "juri-cl-po-1",
      storeId: JURI_STORE_ID,
      createdAt: daysOffsetTimestamp(-10, 14, 0),
      direction: "out",
      amount: firstPoOut,
      description: "Kulakan Stok CV Berkah Mandiri",
      refType: "purchase_order",
      refId: "juri-po-hist-1",
    },
    {
      id: "juri-cl-po-2",
      storeId: JURI_STORE_ID,
      createdAt: daysOffsetTimestamp(-4, 15, 30),
      direction: "out",
      amount: secondPoOut,
      description: "Kulakan Stok Distributor Kaltim Jaya",
      refType: "purchase_order",
      refId: "juri-po-hist-2",
    }
  );

  await db.insert(transactions).values(trxRows);
  await db.insert(transactionItems).values(trxItemRows);
  await db.insert(cashLedger).values(ledgerRows);

  // 7. Riwayat Barang Masuk, Barang Keluar, & Jadwal Belanja
  await db.insert(stockMovements).values([
    {
      id: "juri-sm-in-1",
      storeId: JURI_STORE_ID,
      productId: "juri-prd-beras",
      productName: "Beras Pandan Wangi 5kg",
      batchId: "juri-b-beras-1",
      type: "intake",
      qty: 22,
      reason: "Barang masuk nota CV Berkah Mandiri",
      actor: ownerName,
      status: "selesai",
      createdAt: daysOffsetTimestamp(-10, 14, 0),
    },
    {
      id: "juri-sm-in-2",
      storeId: JURI_STORE_ID,
      productId: "juri-prd-minyak",
      productName: "Minyak Goreng Pouch 2L",
      batchId: "juri-b-minyak-1",
      type: "intake",
      qty: 18,
      reason: "Barang masuk nota Distributor Kaltim Jaya",
      actor: ownerName,
      status: "selesai",
      createdAt: daysOffsetTimestamp(-8, 13, 20),
    },
    {
      id: "juri-sm-in-3",
      storeId: JURI_STORE_ID,
      productId: "juri-prd-susu",
      productName: "Susu UHT Full Cream 1L",
      batchId: "juri-b-susu-2",
      type: "intake",
      qty: 12,
      reason: "Barang masuk nota Distributor Kaltim Jaya",
      actor: ownerName,
      status: "selesai",
      createdAt: daysOffsetTimestamp(-4, 15, 30),
    },
    {
      id: "juri-sm-out-1",
      storeId: JURI_STORE_ID,
      productId: "juri-prd-roti",
      productName: "Roti Tawar Kupas 400g",
      batchId: "juri-b-roti-1",
      type: "expired",
      qty: -2,
      reason: "Penarikan rak batch lama mendekati tanggal kedaluwarsa",
      actor: ownerName,
      status: "selesai",
      createdAt: daysOffsetTimestamp(-3, 18, 10),
    },
    {
      id: "juri-sm-out-2",
      storeId: JURI_STORE_ID,
      productId: "juri-prd-telur",
      productName: "Telur Ayam Ras / kg",
      batchId: "juri-b-telur-1",
      type: "damaged",
      qty: -1,
      reason: "Telur pecah saat penataan rak etalase",
      actor: ownerName,
      status: "selesai",
      createdAt: daysOffsetTimestamp(-2, 16, 40),
    },
  ]);

  await db.insert(purchaseOrders).values({
    id: "juri-po-hist-1",
    storeId: JURI_STORE_ID,
    poNumber: "PO-BRU-001",
    supplierName: "CV Berkah Mandiri",
    status: "selesai",
    budgetLimit: firstPoOut,
    totalAmount: firstPoOut,
    note: "Pengadaan beras dan kebutuhan pokok bulanan",
    createdAt: daysOffsetTimestamp(-10, 14, 0),
  });

  await db.insert(poItems).values([
    {
      id: "juri-poi-1",
      storeId: JURI_STORE_ID,
      poId: "juri-po-hist-1",
      productId: "juri-prd-beras",
      productName: "Beras Pandan Wangi 5kg",
      qty: 22,
      unit: "sak",
      estPrice: 67000,
    },
  ]);

  // 8. Dua Usulan Siap Tinjau di Kotak Persetujuan / Surat Antrean (HITL)
  await db.insert(pendingActions).values([
    {
      id: "juri-pa-belanja-7d",
      storeId: JURI_STORE_ID,
      gate: "gerbang_1_belanja",
      title: "Rencana Belanja 7 Hari (Rp\u00A01.185.000)",
      summary: "Rekomendasi restock untuk 4 barang berdasarkan kebutuhan 7 hari.",
      reason:
        "Terdapat 3 produk dengan stok kritis (< 3 hari cakupan): Gula Pasir Lokal 1kg, Telur Ayam Ras / kg, dan Kopi Sachet Susu (Renceng). Total belanja masih aman di bawah batas maksimal toko (Rp\u00A05.000.000) dan saldo kas.",
      payloadJson: JSON.stringify({
        days: 7,
        suggestedDate: daysOffsetIsoDate(1),
        budgetLimit: 1500000,
        requestedBudget: 1500000,
        totalAmount: 1185000,
        supplierName: "CV Berkah Mandiri",
        items: [
          {
            productId: "juri-prd-gula",
            productName: "Gula Pasir Lokal 1kg",
            qty: 30,
            unit: "kg",
            estPrice: 15500,
            subtotal: 465000,
            coverDays: 1,
          },
          {
            productId: "juri-prd-telur",
            productName: "Telur Ayam Ras / kg",
            qty: 15,
            unit: "kg",
            estPrice: 26000,
            subtotal: 390000,
            coverDays: 1.5,
          },
          {
            productId: "juri-prd-kopi",
            productName: "Kopi Sachet Susu (Renceng)",
            qty: 15,
            unit: "rcg",
            estPrice: 14000,
            subtotal: 210000,
            coverDays: 1.3,
          },
          {
            productId: "juri-prd-minyak",
            productName: "Minyak Goreng Pouch 2L",
            qty: 4,
            unit: "pch",
            estPrice: 30000,
            subtotal: 120000,
            coverDays: 4.8,
          },
        ],
        deferred: [
          {
            productName: "Mi Instan Goreng 85g",
            reason: "Stok masih mencukupi (72 bks, sekitar 6 hari)",
          },
        ],
      }),
      status: "menunggu",
      createdByAgent: "Orchestrator + Regional Price & Belanja Agent",
      createdAt: daysOffsetTimestamp(0, 8, 30),
    },
    {
      id: "juri-pa-promo-susu",
      storeId: JURI_STORE_ID,
      gate: "gerbang_3_promo",
      title: "Promo Susu UHT Full Cream 1L (-10%)",
      summary:
        "Batch SSU-2701A (8 ktk) tersisa 12 hari kedaluwarsa. Usulan harga promo Rp\u00A017.550 menjaga margin tetap aman di 6,0% di atas HPP Rp\u00A016.500.",
      reason:
        "Expiry & Promo Agent mendeteksi batch masuk rentang 8-14 hari. Diskon 10% mempercepat perputaran stok tanpa melanggar batas margin minimum 5%.",
      payloadJson: JSON.stringify({
        batchId: "juri-b-susu-1",
        productId: "juri-prd-susu",
        promoPrice: 17550,
        discountPct: 10,
        label: "Promo -10%",
      }),
      status: "menunggu",
      createdByAgent: "Expiry & Promo Agent",
      createdAt: daysOffsetTimestamp(0, 8, 45),
    },
  ]);

  // 9. Audit Log Awal
  await db.insert(auditLog).values([
    {
      id: "juri-al-1",
      storeId: JURI_STORE_ID,
      action: "Usulan Belanja 7 Hari Rp 1.185.000",
      actor: "Orchestrator",
      actorUserId: JURI_USER_ID,
      actorRole: "owner",
      createdAt: daysOffsetTimestamp(0, 8, 30),
      beforeJson: JSON.stringify({ budgetLimit: 1500000 }),
      afterJson: JSON.stringify({ totalAmount: 1185000, items: 4 }),
      decision: "Menunggu",
    },
    {
      id: "juri-al-2",
      storeId: JURI_STORE_ID,
      action: "Usulan Promo Batch SSU-2701A (-10%)",
      actor: "Expiry & Promo Agent",
      actorUserId: JURI_USER_ID,
      actorRole: "owner",
      createdAt: daysOffsetTimestamp(0, 8, 45),
      beforeJson: JSON.stringify({ sellPrice: 19500 }),
      afterJson: JSON.stringify({ proposedPromo: 17550 }),
      decision: "Menunggu",
    },
  ]);

  console.log(
    `Berhasil membuat akun & data demo juri: ${JURI_EMAIL} (username: ${JURI_USERNAME}) untuk ${storeName} (${JURI_STORE_ID}).`
  );
}

seedJuriDemo()
  .catch((error: unknown) => {
    console.error("Seed akun demo juri gagal:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await client.end();
  });
