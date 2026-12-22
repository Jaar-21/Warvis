import { db, DEMO_STORE_ID, ensureTables } from "./index";
import {
  products,
  productBatches,
  transactions,
  transactionItems,
  stockMovements,
  intakeDrafts,
  intakeItems,
  regions,
  regionalPrices,
  promoRules,
  pendingActions,
  cashLedger,
  auditLog,
  storeSettings,
  users,
} from "./schema";
import { count, eq } from "drizzle-orm";
import { hashPassword } from "@/lib/password";

const NOW = "2026-12-21T08:15:00+08:00";

export async function seedDatabase(force = false) {
  await ensureTables();
  const [demoOwner] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, "pemilik@warvis.test"));
  const [demoEmployee] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, "karyawan@warvis.test"));
  const now = new Date().toISOString();
  if (!demoOwner) {
    await db.insert(users).values({
      id: "user-demo-owner",
      storeId: DEMO_STORE_ID,
      name: "Ahmad Fajar",
      email: "pemilik@warvis.test",
      username: "pemilik",
      passwordHash: await hashPassword("Warvis123!"),
      role: "owner",
      active: true,
      createdAt: now,
      updatedAt: now,
    }).onConflictDoNothing();
  }
  if (!demoEmployee) {
    await db.insert(users).values({
      id: "user-demo-employee",
      storeId: DEMO_STORE_ID,
      name: "Karyawan Demo",
      email: "karyawan@warvis.test",
      username: "karyawan",
      passwordHash: await hashPassword("Warvis123!"),
      role: "employee",
      active: true,
      createdAt: now,
      updatedAt: now,
    }).onConflictDoNothing();
  }
  const existing = await db.select({ value: count() }).from(products);
  if (!force && (existing[0]?.value ?? 0) > 0) {
    return { seeded: false, message: "Database sudah berisi data." };
  }

  // 1. Store Settings
  await db
    .insert(storeSettings)
    .values({
      id: "default",
      storeId: DEMO_STORE_ID,
      storeName: "Toko Berkah Jaya",
      ownerName: "Ahmad Fajar",
      homeRegion: "Kab. Sleman",
      compareRegionsJson: JSON.stringify(["Kota Yogyakarta", "Kab. Bantul", "Kab. Kulon Progo", "Kota Samarinda"]),
      minMarginPct: 5,
      syncToken: "WRV-8842-SLM",
      phoneDeviceName: "Samsung Galaxy A54 (Pegawai)",
      phoneDeviceStatus: "terhubung",
      updatedAt: NOW,
    })
    .onConflictDoNothing();

  // 2. Promo Rules (Laporan Konsep p.8)
  const rules = [
    { id: "rule-ringan", name: "Promo Ringan (15–30 hari)", minDaysLeft: 15, maxDaysLeft: 30, discountPct: 10, minMarginPct: 5, active: true },
    { id: "rule-sedang", name: "Promo Sedang (8–14 hari)", minDaysLeft: 8, maxDaysLeft: 14, discountPct: 20, minMarginPct: 5, active: true },
    { id: "rule-akhir", name: "Promo Akhir (1–7 hari)", minDaysLeft: 1, maxDaysLeft: 7, discountPct: 30, minMarginPct: 5, active: true },
    { id: "rule-tarik", name: "Tarik dari Rak (≤ 0 hari)", minDaysLeft: -999, maxDaysLeft: 0, discountPct: 0, minMarginPct: 0, active: true },
  ];
  for (const r of rules) {
    await db.insert(promoRules).values({ ...r, storeId: DEMO_STORE_ID }).onConflictDoNothing();
  }

  // 3. Products (matching Stitch Dashboard, Kasir, Barang & Stok, Promo)
  const productSeed = [
    { id: "prd-beras", name: "Beras Pandan Wangi 5kg", brand: "Cap Topi Koki", sku: "BRS-005", barcode: "8991001100051", category: "Sembako Pokok", unit: "sak", packSize: 1, sellPrice: 74000, hpp: 66500, totalStock: 24, minStock: 10, soldLast7d: 21, active: true },
    { id: "prd-minyak", name: "Minyak Goreng Pouch 2L", brand: "SunCo", sku: "MYK-002", barcode: "8992002200023", category: "Sembako Pokok", unit: "pch", packSize: 6, sellPrice: 36500, hpp: 32500, totalStock: 18, minStock: 12, soldLast7d: 28, active: true },
    { id: "prd-gula", name: "Gula Pasir Lokal 1kg", brand: "Gulaku", sku: "GUL-001", barcode: "8993003300018", category: "Sembako Pokok", unit: "kg", packSize: 10, sellPrice: 17500, hpp: 15800, totalStock: 6, minStock: 15, soldLast7d: 56, active: true },
    { id: "prd-telur", name: "Telur Ayam Ras / kg", brand: "Lokal Sleman", sku: "TLR-001", barcode: "8994004400015", category: "Sembako Pokok", unit: "kg", packSize: 10, sellPrice: 28500, hpp: 26200, totalStock: 9, minStock: 15, soldLast7d: 42, active: true },
    { id: "prd-susu", name: "Susu UHT Full Cream 1L", brand: "Ultra Milk", sku: "SSU-100", barcode: "8995005501002", category: "Minuman & Susu", unit: "ktk", packSize: 12, sellPrice: 19000, hpp: 16200, totalStock: 22, minStock: 10, soldLast7d: 18, active: true },
    { id: "prd-yoghurt", name: "Yoghurt Drink 200ml", brand: "Cimory", sku: "YGT-200", barcode: "8996006602001", category: "Minuman & Susu", unit: "btl", packSize: 12, sellPrice: 9500, hpp: 7400, totalStock: 15, minStock: 8, soldLast7d: 9, active: true },
    { id: "prd-roti-tawar", name: "Roti Tawar Kupas 400g", brand: "Sari Roti", sku: "RTI-400", barcode: "8997007704008", category: "Roti & Jajanan", unit: "bks", packSize: 5, sellPrice: 16000, hpp: 11200, totalStock: 8, minStock: 6, soldLast7d: 11, active: true },
    { id: "prd-roti-cokelat", name: "Roti Manis Cokelat", brand: "Sari Roti", sku: "RTI-002", barcode: "8997007700024", category: "Roti & Jajanan", unit: "bks", packSize: 10, sellPrice: 6500, hpp: 5000, totalStock: 4, minStock: 10, soldLast7d: 21, active: true },
    { id: "prd-mie", name: "Mi Instan Goreng 85g", brand: "Indomie", sku: "MIE-085", barcode: "8998866200311", category: "Sembako Pokok", unit: "bks", packSize: 40, sellPrice: 3500, hpp: 2950, totalStock: 64, minStock: 40, soldLast7d: 98, active: true },
    { id: "prd-teriyaki", name: "Saus Teriyaki Botol 275ml", brand: "Saori", sku: "SAU-275", barcode: "8999009902755", category: "Bumbu Dapur", unit: "btl", packSize: 12, sellPrice: 15000, hpp: 12300, totalStock: 14, minStock: 6, soldLast7d: 3, active: true },
    { id: "prd-sarden", name: "Sarden Kaleng Pedas 425g", brand: "ABC", sku: "SRD-425", barcode: "8999119904258", category: "Makanan Kaleng", unit: "klg", packSize: 12, sellPrice: 24500, hpp: 20500, totalStock: 26, minStock: 8, soldLast7d: 2, active: true },
    { id: "prd-kopi", name: "Kopi Sachet Susu (Renceng)", brand: "Kapal Api", sku: "KPI-010", barcode: "8991002101015", category: "Minuman & Susu", unit: "rcg", packSize: 10, sellPrice: 16500, hpp: 14200, totalStock: 5, minStock: 12, soldLast7d: 18, active: true },
  ];
  for (const p of productSeed) {
    await db.insert(products).values({ ...p, storeId: DEMO_STORE_ID, updatedAt: NOW }).onConflictDoNothing();
  }

  // 4. Batches (FEFO with exact Stitch expiry days relative to 2026-12-21)
  const batchSeed = [
    { id: "b-roti-1", productId: "prd-roti-tawar", batchCode: "RTK-2612A", barcodeItem: "8997007704008-A", qty: 8, receivedAt: "2026-12-12", expiryDate: "2026-12-27", buyPrice: 11200, promoPrice: 11200, promoLabel: "Usulan -30%", rackLocation: "Rak B1", status: "promo" },
    { id: "b-ygt-1", productId: "prd-yoghurt", batchCode: "YGT-2612A", barcodeItem: "8996006602001-A", qty: 15, receivedAt: "2026-12-01", expiryDate: "2027-01-01", buyPrice: 7400, promoPrice: 7600, promoLabel: "Usulan -20%", rackLocation: "Chiller 1", status: "promo" },
    { id: "b-susu-1", productId: "prd-susu", batchCode: "SSU-2611A", barcodeItem: "8995005501002-01", qty: 10, receivedAt: "2026-11-10", expiryDate: "2027-01-12", buyPrice: 16200, promoPrice: 17100, promoLabel: "Usulan -10%", rackLocation: "Rak C2", status: "promo" },
    { id: "b-susu-2", productId: "prd-susu", batchCode: "SSU-2612B", barcodeItem: "8995005501002-02", qty: 12, receivedAt: "2026-12-15", expiryDate: "2027-08-20", buyPrice: 16400, promoPrice: null, promoLabel: null, rackLocation: "Rak C2", status: "aktif" },
    { id: "b-teriyaki-1", productId: "prd-teriyaki", batchCode: "SAU-2606A", barcodeItem: "8999009902755-A", qty: 14, receivedAt: "2026-06-20", expiryDate: "2027-01-18", buyPrice: 12300, promoPrice: null, promoLabel: null, rackLocation: "Rak D1", status: "aktif" },
    { id: "b-beras-1", productId: "prd-beras", batchCode: "BRS-2612A", barcodeItem: "8991001100051-A", qty: 24, receivedAt: "2026-12-08", expiryDate: "2027-11-30", buyPrice: 66500, promoPrice: null, promoLabel: null, rackLocation: "Palet A1", status: "aktif" },
    { id: "b-minyak-1", productId: "prd-minyak", batchCode: "MYK-2612A", barcodeItem: "8992002200023-A", qty: 18, receivedAt: "2026-12-10", expiryDate: "2027-12-01", buyPrice: 32500, promoPrice: null, promoLabel: null, rackLocation: "Rak A2", status: "aktif" },
    { id: "b-gula-1", productId: "prd-gula", batchCode: "GUL-2612A", barcodeItem: "8993003300018-A", qty: 6, receivedAt: "2026-12-05", expiryDate: "2028-01-15", buyPrice: 15800, promoPrice: null, promoLabel: null, rackLocation: "Rak A3", status: "aktif" },
    { id: "b-telur-1", productId: "prd-telur", batchCode: "TLR-2612C", barcodeItem: "8994004400015-C", qty: 9, receivedAt: "2026-12-18", expiryDate: "2027-01-03", buyPrice: 26200, promoPrice: null, promoLabel: null, rackLocation: "Meja Kasir", status: "aktif" },
    { id: "b-roti-2", productId: "prd-roti-cokelat", batchCode: "RTC-2612Z", barcodeItem: "8997007700024-Z", qty: 4, receivedAt: "2026-12-15", expiryDate: "2026-12-20", buyPrice: 5000, promoPrice: null, promoLabel: "Lewat EXP", rackLocation: "Rak B2", status: "tarik_rak" },
    { id: "b-mie-1", productId: "prd-mie", batchCode: "MIE-2612A", barcodeItem: "8998866200311-A", qty: 64, receivedAt: "2026-12-10", expiryDate: "2027-09-10", buyPrice: 2950, promoPrice: null, promoLabel: null, rackLocation: "Rak E1", status: "aktif" },
    { id: "b-sarden-1", productId: "prd-sarden", batchCode: "SRD-2603A", barcodeItem: "8999119904258-A", qty: 26, receivedAt: "2026-03-10", expiryDate: "2027-05-15", buyPrice: 20500, promoPrice: null, promoLabel: null, rackLocation: "Rak D3", status: "aktif" },
    { id: "b-kopi-1", productId: "prd-kopi", batchCode: "KPI-2612A", barcodeItem: "8991002101015-A", qty: 5, receivedAt: "2026-12-01", expiryDate: "2027-10-01", buyPrice: 14200, promoPrice: null, promoLabel: null, rackLocation: "Rak C1", status: "aktif" },
  ];
  for (const b of batchSeed) {
    await db.insert(productBatches).values({ ...b, storeId: DEMO_STORE_ID }).onConflictDoNothing();
  }

  // 5. Regions & Regional Prices (PIHPS + BPS + Sintetis clearly labeled)
  const regionSeed = [
    { id: "reg-sleman", name: "Kab. Sleman", province: "DI Yogyakarta", isHomeRegion: true, pihpsAvailable: true },
    { id: "reg-yogya", name: "Kota Yogyakarta", province: "DI Yogyakarta", isHomeRegion: false, pihpsAvailable: true },
    { id: "reg-bantul", name: "Kab. Bantul", province: "DI Yogyakarta", isHomeRegion: false, pihpsAvailable: true },
    { id: "reg-kp", name: "Kab. Kulon Progo", province: "DI Yogyakarta", isHomeRegion: false, pihpsAvailable: true },
    { id: "reg-smd", name: "Kota Samarinda", province: "Kalimantan Timur", isHomeRegion: false, pihpsAvailable: true },
  ];
  for (const reg of regionSeed) {
    await db.insert(regions).values(reg).onConflictDoNothing();
  }

  const priceSeed = [
    { id: "rp-1", regionId: "reg-sleman", regionName: "Kab. Sleman", commodity: "Beras Pandan Wangi", unit: "kg", price: 14200, priceDate: "2026-12-20", source: "PIHPS" },
    { id: "rp-2", regionId: "reg-yogya", regionName: "Kota Yogyakarta", commodity: "Beras Pandan Wangi", unit: "kg", price: 14600, priceDate: "2026-12-20", source: "PIHPS" },
    { id: "rp-3", regionId: "reg-bantul", regionName: "Kab. Bantul", commodity: "Beras Pandan Wangi", unit: "kg", price: 13800, priceDate: "2026-12-20", source: "PIHPS" },
    { id: "rp-4", regionId: "reg-smd", regionName: "Kota Samarinda", commodity: "Beras Pandan Wangi", unit: "kg", price: 15900, priceDate: "2026-12-20", source: "PIHPS" },

    { id: "rp-5", regionId: "reg-sleman", regionName: "Kab. Sleman", commodity: "Telur Ayam Ras", unit: "kg", price: 25650, priceDate: "2026-12-20", source: "PIHPS" },
    { id: "rp-6", regionId: "reg-yogya", regionName: "Kota Yogyakarta", commodity: "Telur Ayam Ras", unit: "kg", price: 26800, priceDate: "2026-12-20", source: "PIHPS" },
    { id: "rp-7", regionId: "reg-bantul", regionName: "Kab. Bantul", commodity: "Telur Ayam Ras", unit: "kg", price: 25200, priceDate: "2026-12-20", source: "PIHPS" },
    { id: "rp-8", regionId: "reg-smd", regionName: "Kota Samarinda", commodity: "Telur Ayam Ras", unit: "kg", price: 29500, priceDate: "2026-12-20", source: "PIHPS" },

    { id: "rp-9", regionId: "reg-sleman", regionName: "Kab. Sleman", commodity: "Gula Pasir Lokal", unit: "kg", price: 16800, priceDate: "2026-12-20", source: "PIHPS" },
    { id: "rp-10", regionId: "reg-yogya", regionName: "Kota Yogyakarta", commodity: "Gula Pasir Lokal", unit: "kg", price: 17000, priceDate: "2026-12-20", source: "PIHPS" },
    { id: "rp-11", regionId: "reg-bantul", regionName: "Kab. Bantul", commodity: "Gula Pasir Lokal", unit: "kg", price: 16500, priceDate: "2026-12-20", source: "PIHPS" },
    { id: "rp-12", regionId: "reg-kp", regionName: "Kab. Kulon Progo", commodity: "Gula Pasir Lokal", unit: "kg", price: 16300, priceDate: "2026-12-20", source: "PIHPS" },

    { id: "rp-13", regionId: "reg-sleman", regionName: "Kab. Sleman", commodity: "Minyak Goreng Kemasan", unit: "L", price: 17400, priceDate: "2026-12-20", source: "PIHPS" },
    { id: "rp-14", regionId: "reg-yogya", regionName: "Kota Yogyakarta", commodity: "Minyak Goreng Kemasan", unit: "L", price: 17800, priceDate: "2026-12-20", source: "PIHPS" },
    { id: "rp-15", regionId: "reg-bantul", regionName: "Kab. Bantul", commodity: "Minyak Goreng Kemasan", unit: "L", price: 17100, priceDate: "2026-12-20", source: "PIHPS" },

    { id: "rp-16", regionId: "reg-sleman", regionName: "Kab. Sleman", commodity: "Mi Instan Goreng 85g", unit: "bks", price: 3200, priceDate: "2026-12-20", source: "sintetis" },
    { id: "rp-17", regionId: "reg-yogya", regionName: "Kota Yogyakarta", commodity: "Mi Instan Goreng 85g", unit: "bks", price: 3300, priceDate: "2026-12-20", source: "sintetis" },
    { id: "rp-18", regionId: "reg-bantul", regionName: "Kab. Bantul", commodity: "Mi Instan Goreng 85g", unit: "bks", price: 3150, priceDate: "2026-12-20", source: "sintetis" },

    { id: "rp-19", regionId: "reg-sleman", regionName: "Kab. Sleman", commodity: "Susu UHT Full Cream 1L", unit: "ktk", price: 18500, priceDate: "2026-12-15", source: "BPS" },
    { id: "rp-20", regionId: "reg-yogya", regionName: "Kota Yogyakarta", commodity: "Susu UHT Full Cream 1L", unit: "ktk", price: 18900, priceDate: "2026-12-15", source: "BPS" },
  ];
  for (const rp of priceSeed) {
    await db.insert(regionalPrices).values(rp).onConflictDoNothing();
  }

  // 6. Recent Transactions
  const trxSeed = [
    { id: "trx-1001", receiptNo: "WRV-261221-001", createdAt: "2026-12-21T07:20:00+08:00", total: 110500, discountTotal: 0, paymentMethod: "tunai", paidAmount: 120000, changeAmount: 9500, cashierName: "Pak Budi", status: "selesai" },
    { id: "trx-1002", receiptNo: "WRV-261221-002", createdAt: "2026-12-21T07:45:00+08:00", total: 63500, discountTotal: 4800, paymentMethod: "qris", paidAmount: 63500, changeAmount: 0, cashierName: "Pak Budi", status: "selesai" },
    { id: "trx-1003", receiptNo: "WRV-261221-003", createdAt: "2026-12-21T08:05:00+08:00", total: 85000, discountTotal: 0, paymentMethod: "tunai", paidAmount: 100000, changeAmount: 15000, cashierName: "Pak Budi", status: "selesai" },
  ];
  for (const t of trxSeed) {
    await db.insert(transactions).values({ ...t, storeId: DEMO_STORE_ID }).onConflictDoNothing();
  }

  const trxItemsSeed = [
    { id: "ti-1", transactionId: "trx-1001", productId: "prd-beras", batchId: "b-beras-1", productName: "Beras Pandan Wangi 5kg", qty: 1, unitPrice: 74000, promoApplied: false, subtotal: 74000 },
    { id: "ti-2", transactionId: "trx-1001", productId: "prd-minyak", batchId: "b-minyak-1", productName: "Minyak Goreng Pouch 2L", qty: 1, unitPrice: 36500, promoApplied: false, subtotal: 36500 },
    { id: "ti-3", transactionId: "trx-1002", productId: "prd-gula", batchId: "b-gula-1", productName: "Gula Pasir Lokal 1kg", qty: 2, unitPrice: 17500, promoApplied: false, subtotal: 35000 },
    { id: "ti-4", transactionId: "trx-1002", productId: "prd-telur", batchId: "b-telur-1", productName: "Telur Ayam Ras / kg", qty: 1, unitPrice: 28500, promoApplied: false, subtotal: 28500 },
    { id: "ti-5", transactionId: "trx-1003", productId: "prd-susu", batchId: "b-susu-1", productName: "Susu UHT Full Cream 1L", qty: 3, unitPrice: 19000, promoApplied: false, subtotal: 57000 },
    { id: "ti-6", transactionId: "trx-1003", productId: "prd-mie", batchId: "b-mie-1", productName: "Mi Instan Goreng 85g", qty: 8, unitPrice: 3500, promoApplied: false, subtotal: 28000 },
  ];
  for (const ti of trxItemsSeed) {
    await db.insert(transactionItems).values({ ...ti, storeId: DEMO_STORE_ID }).onConflictDoNothing();
  }

  // 7. Pending Actions (Approval Gate — HITL 1, 2, 3)
  const pendingSeed = [
    {
      id: "pa-promo-susu",
      gate: "gerbang_3_promo",
      title: "Promo Susu UHT 1L (-10%)",
      summary: "Batch SSU-2611A (10 ktk) tersisa 22 hari kedaluwarsa. Usulan harga promo Rp 17.100 (margin tetap 5,6% di atas HPP Rp 16.200).",
      reason: "Expiry & Promo Agent mendeteksi batch masuk rentang 15–30 hari. Diskon 10% menurunkan risiko kedaluwarsa tanpa rugi.",
      payloadJson: JSON.stringify({ batchId: "b-susu-1", productId: "prd-susu", promoPrice: 17100, discountPct: 10, label: "Promo -10%" }),
      status: "menunggu",
      createdByAgent: "Expiry & Promo Agent",
      createdAt: "2026-12-21T07:50:00+08:00",
    },
    {
      id: "pa-belanja-7d",
      gate: "gerbang_1_belanja",
      title: "Belanja 7 Hari (Rp 965.000)",
      summary: "Prioritas restock untuk Gula Pasir 1kg (20 kg), Telur Ayam Ras (15 kg), Minyak Goreng 2L (6 pch), dan Kopi Sachet (10 rcg). Di bawah modal Rp 1.000.000.",
      reason: "Stock & Demand Agent menemukan 3 produk kritis (< 3 hari cakupan stok) berdasarkan rata-rata penjualan 7 hari terakhir.",
      payloadJson: JSON.stringify({
        budgetLimit: 1000000,
        totalAmount: 965000,
        supplierName: "Grosir Jaya Sleman",
        items: [
          { productId: "prd-gula", productName: "Gula Pasir Lokal 1kg", qty: 20, unit: "kg", estPrice: 15800 },
          { productId: "prd-telur", productName: "Telur Ayam Ras / kg", qty: 10, unit: "kg", estPrice: 26200 },
          { productId: "prd-minyak", productName: "Minyak Goreng Pouch 2L", qty: 6, unit: "pch", estPrice: 32500 },
          { productId: "prd-kopi", productName: "Kopi Sachet Susu (Renceng)", qty: 10, unit: "rcg", estPrice: 14200 },
        ],
        deferred: [
          { productName: "Sarden Kaleng Pedas 425g", reason: "Cakupan stok masih > 60 hari" },
          { productName: "Mi Instan Goreng 85g", reason: "Stok aman 64 bks; ditunda agar muat modal" },
        ],
      }),
      status: "menunggu",
      createdByAgent: "Orchestrator + Regional Price Agent",
      createdAt: "2026-12-21T08:00:00+08:00",
    },
  ];
  for (const pa of pendingSeed) {
    await db.insert(pendingActions).values({ ...pa, storeId: DEMO_STORE_ID }).onConflictDoNothing();
  }

  // 8. Sample Intake Draft (matching Stitch Barang Masuk AI Intake)
  await db
    .insert(intakeDrafts)
    .values({
      id: "draft-001",
      storeId: DEMO_STORE_ID,
      supplierName: "Grosir Jaya Sleman",
      photoUrl: "/images/sample-receipt.png",
      receiptPhotoUrl: "/images/sample-receipt.png",
      extractedJson: JSON.stringify({ source: "simulasi_nota_sintetis", note: "4 item terbaca dari foto barang dan nota grosir" }),
      avgConfidence: 0.91,
      status: "draf",
      createdAt: "2026-12-21T07:30:00+08:00",
    })
    .onConflictDoNothing();

  const intakeSeed = [
    { id: "ii-1", draftId: "draft-001", matchedProductId: "prd-gula", rawName: "Gula Pasir Lokal 1kg", brand: "Gulaku", unit: "kg", qtyPhoto: 20, qtyReceipt: 20, buyPrice: 15800, sellPrice: 17500, expiryDate: "2028-02-15", batchCode: "GUL-2612B", confidence: 0.97, poStatus: "cocok" },
    { id: "ii-2", draftId: "draft-001", matchedProductId: "prd-telur", rawName: "Telur Ayam Ras / kg", brand: "Lokal Sleman", unit: "kg", qtyPhoto: 10, qtyReceipt: 10, buyPrice: 26200, sellPrice: 28500, expiryDate: "2027-01-05", batchCode: "TLR-2612D", confidence: 0.89, poStatus: "harga_naik" },
    { id: "ii-3", draftId: "draft-001", matchedProductId: "prd-minyak", rawName: "Minyak Goreng Pouch 2L", brand: "SunCo", unit: "pch", qtyPhoto: 6, qtyReceipt: 8, buyPrice: 32500, sellPrice: 36500, expiryDate: "2028-01-10", batchCode: "MYK-2612B", confidence: 0.84, poStatus: "selisih_jumlah" },
    { id: "ii-4", draftId: "draft-001", matchedProductId: null, rawName: "Teh Celup Melati 25s", brand: "SariWangi", unit: "ktk", qtyPhoto: 12, qtyReceipt: 12, buyPrice: 6800, sellPrice: 8500, expiryDate: "2027-11-30", batchCode: "TEH-2612A", confidence: 0.93, poStatus: "barang_baru" },
  ];
  for (const ii of intakeSeed) {
    await db.insert(intakeItems).values({ ...ii, storeId: DEMO_STORE_ID }).onConflictDoNothing();
  }

  // 9. Stock Movements
  const movementSeed = [
    { id: "sm-1", productId: "prd-beras", productName: "Beras Pandan Wangi 5kg", batchId: "b-beras-1", type: "sale", qty: -1, reason: "Penjualan Kasir WRV-261221-001", actor: "Pak Budi", status: "selesai", createdAt: "2026-12-21T07:20:00+08:00" },
    { id: "sm-2", productId: "prd-roti-cokelat", productName: "Roti Manis Cokelat", batchId: "b-roti-2", type: "expired", qty: -2, reason: "Kemasan melewati EXP 20 Des 2026", actor: "Pak Budi", status: "selesai", createdAt: "2026-12-20T18:10:00+08:00" },
    { id: "sm-3", productId: "prd-susu", productName: "Susu UHT Full Cream 1L", batchId: "b-susu-2", type: "intake", qty: 12, reason: "Barang masuk nota Grosir Jaya (Gerbang 2)", actor: "Pak Budi", status: "selesai", createdAt: "2026-12-15T10:30:00+08:00" },
  ];
  for (const sm of movementSeed) {
    await db.insert(stockMovements).values({ ...sm, storeId: DEMO_STORE_ID }).onConflictDoNothing();
  }

  // 10. Cash Ledger & Audit Log
  const ledgerSeed = [
    { id: "cl-1", createdAt: "2026-12-21T07:20:00+08:00", direction: "in", amount: 110500, description: "Penjualan WRV-261221-001 (Tunai)", refType: "transaction", refId: "trx-1001" },
    { id: "cl-2", createdAt: "2026-12-21T07:45:00+08:00", direction: "in", amount: 63500, description: "Penjualan WRV-261221-002 (QRIS)", refType: "transaction", refId: "trx-1002" },
    { id: "cl-3", createdAt: "2026-12-21T08:05:00+08:00", direction: "in", amount: 85000, description: "Penjualan WRV-261221-003 (Tunai)", refType: "transaction", refId: "trx-1003" },
  ];
  for (const cl of ledgerSeed) {
    await db.insert(cashLedger).values({ ...cl, storeId: DEMO_STORE_ID }).onConflictDoNothing();
  }

  const auditSeed = [
    { id: "al-1", action: "Usulan Promo Batch SSU-2611A", actor: "Expiry & Promo Agent", createdAt: "2026-12-21T07:50:00+08:00", beforeJson: JSON.stringify({ sellPrice: 19000 }), afterJson: JSON.stringify({ proposedPromo: 17100 }), decision: "Menunggu" },
    { id: "al-2", action: "Usulan Belanja 7 Hari Rp 965.000", actor: "Orchestrator", createdAt: "2026-12-21T08:00:00+08:00", beforeJson: JSON.stringify({ budgetLimit: 1000000 }), afterJson: JSON.stringify({ totalAmount: 965000, items: 4 }), decision: "Menunggu" },
    { id: "al-3", action: "Konfirmasi Barang Masuk Nota #GJ-1215", actor: "Pak Budi (Gerbang 2)", createdAt: "2026-12-15T10:30:00+08:00", beforeJson: JSON.stringify({ stockSusu: 10 }), afterJson: JSON.stringify({ stockSusu: 22 }), decision: "Disetujui" },
  ];
  for (const al of auditSeed) {
    await db.insert(auditLog).values({ ...al, storeId: DEMO_STORE_ID }).onConflictDoNothing();
  }

  return { seeded: true, message: "Seed data Warvis berhasil dibuat." };
}
