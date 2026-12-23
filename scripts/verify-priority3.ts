import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import {
  matchStoreProduct,
  normalizeIntakeText,
  normalizeIntakeUnit,
  reconcileIntakeItems,
} from "../src/lib/intake-match";

async function run() {
  // 1. Normalization checks
  assert.equal(normalizeIntakeText("Telor Ayam  Ras"), "telur ayam ras");
  assert.equal(normalizeIntakeText("Indomie Goreng"), "mi goreng");
  assert.equal(normalizeIntakeUnit("Liter"), "ltr");
  assert.equal(normalizeIntakeUnit("bungkus"), "bks");
  assert.equal(normalizeIntakeUnit("karton"), "dus");

  const storeProducts = [
    {
      id: "prd-gula",
      name: "Gula Pasir Lokal 1kg",
      brand: "Rose",
      unit: "kg",
      sku: "GUL-001",
      barcode: "8991112223334",
      hpp: 15000,
      sellPrice: 17500,
    },
    {
      id: "prd-mie",
      name: "Mi Instan Goreng 85g",
      brand: "Indomie",
      unit: "bks",
      sku: "MIE-005",
      barcode: "8998866200011",
      hpp: 2800,
      sellPrice: 3500,
    },
    {
      id: "prd-minyak",
      name: "Minyak Goreng Pouch 2L",
      brand: "Sunco",
      unit: "pch",
      sku: "MYK-002",
      barcode: null,
      hpp: 32000,
      sellPrice: 36500,
    },
  ];

  // 2. matchStoreProduct checks
  assert.equal(
    matchStoreProduct({ rawName: "8991112223334", barcode: "8991112223334" }, storeProducts)?.id,
    "prd-gula"
  );
  assert.equal(
    matchStoreProduct({ rawName: "MIE-005", barcode: "mie-005" }, storeProducts)?.id,
    "prd-mie"
  );
  // Prevent '1 dus' matching '1 bks'
  assert.equal(
    matchStoreProduct({ rawName: "Indomie Goreng", unit: "dus" }, storeProducts),
    null
  );
  assert.equal(
    matchStoreProduct({ rawName: "Indomie Goreng", unit: "bungkus" }, storeProducts)?.id,
    "prd-mie"
  );

  // 3. reconcileIntakeItems checks (cocok, selisih_jumlah, harga_naik, belum_difoto, barang_baru, leftover photo)
  const reconciled = reconcileIntakeItems({
    draftId: "drf-test",
    storeId: "store-test",
    storeProducts,
    idPrefix: "t",
    existingPhotoItems: [
      {
        id: "p-1",
        matchedProductId: "prd-gula",
        rawName: "Gula Pasir 1kg",
        brand: "Rose",
        unit: "kg",
        qtyPhoto: 10,
        buyPrice: 15000,
        sellPrice: 17500,
        expiryDate: "2027-06-01",
        batchCode: "B-G1",
        confidence: 0.92,
      },
      {
        id: "p-2",
        matchedProductId: "prd-mie",
        rawName: "Mi Goreng 85g",
        brand: "Indomie",
        unit: "bks",
        qtyPhoto: 5,
        buyPrice: 2800,
        sellPrice: 3500,
        expiryDate: "2027-08-01",
        batchCode: null,
        confidence: 0.9,
      },
      {
        id: "p-3",
        matchedProductId: "prd-minyak",
        rawName: "Minyak Goreng Pouch 2L",
        brand: "Sunco",
        unit: "pch",
        qtyPhoto: 4,
        buyPrice: 32000,
        sellPrice: 36500,
        expiryDate: null,
        batchCode: null,
        confidence: 0.88,
      },
      {
        id: "p-4",
        matchedProductId: null,
        rawName: "Kopi Bubuk Baru",
        brand: "Lokal",
        unit: "bks",
        qtyPhoto: 3,
        buyPrice: 8000,
        sellPrice: 10000,
        expiryDate: null,
        batchCode: null,
        confidence: 0.85,
      },
    ],
    receiptItems: [
      { rawName: "Gula Pasir Lokal 1kg", unit: "kg", qty: 10, buyPrice: 15000, confidence: 0.95 }, // cocok
      { rawName: "Indomie Goreng", unit: "bks", qty: 8, buyPrice: 2800, confidence: 0.93 }, // selisih_jumlah (5 vs 8)
      { rawName: "Minyak Goreng Pouch 2L", unit: "pch", qty: 4, buyPrice: 34000, confidence: 0.91 }, // harga_naik
      { rawName: "Garam Dapur 500g", unit: "bks", qty: 6, buyPrice: 4000, confidence: 0.89 }, // belum_difoto
    ],
  });

  const byName = (part: string) => reconciled.find((r) => r.rawName.includes(part));
  assert.equal(byName("Gula")?.poStatus, "cocok");
  assert.equal(byName("Gula")?.qtyPhoto, 10);
  assert.equal(byName("Gula")?.expiryDate, "2027-06-01");
  assert.equal(byName("Indomie")?.poStatus, "selisih_jumlah");
  assert.equal(byName("Indomie")?.qtyPhoto, 5);
  assert.equal(byName("Indomie")?.qtyReceipt, 8);
  assert.equal(byName("Minyak")?.poStatus, "harga_naik");
  assert.equal(byName("Minyak")?.buyPrice, 34000);
  assert.equal(byName("Garam")?.poStatus, "belum_difoto");
  assert.equal(byName("Kopi Bubuk Baru")?.poStatus, "selisih_jumlah");
  assert.equal(byName("Kopi Bubuk Baru")?.qtyReceipt, 0);

  // Direct nota without Tahap 1 photos
  const directNota = reconcileIntakeItems({
    draftId: "drf-direct",
    storeId: "store-test",
    storeProducts,
    existingPhotoItems: [],
    receiptItems: [
      { rawName: "Barang Unik", unit: "pcs", qty: 2, buyPrice: 10000, confidence: 0.8 },
      { rawName: "Gula Pasir Lokal 1kg", unit: "kg", qty: 2, buyPrice: 15000, confidence: 0.9 },
    ],
  });
  assert.equal(directNota[0].poStatus, "barang_baru");
  assert.equal(directNota[1].poStatus, "cocok");

  // 4. Isolated DB integration check for scanner_events
  const testDbFile = path.join(process.cwd(), "data", "test-warvis.db");
  for (const suffix of ["", "-wal", "-shm"]) {
    if (fs.existsSync(testDbFile + suffix)) fs.unlinkSync(testDbFile + suffix);
  }
  process.env.DATABASE_URL = "file:./data/test-warvis.db";

  const { db, client, ensureTables } = await import("../src/db");
  const { scannerEvents, stores } = await import("../src/db/schema");
  await ensureTables();

  const idxCheck = await client.execute(
    "SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='scanner_events'"
  );
  assert.ok(
    idxCheck.rows.some((r) => String(r.name) === "idx_scanner_events_store_id"),
    "Expected idx_scanner_events_store_id index"
  );

  const now = new Date().toISOString();
  await db.insert(stores).values({
    id: "store-test",
    name: "Toko Uji",
    province: "DI Yogyakarta",
    county: "Kab. Sleman",
    createdAt: now,
  });

  await db.insert(scannerEvents).values({
    id: "scn-test-1",
    storeId: "store-test",
    deviceName: "HP Uji",
    mode: "barcode",
    payloadJson: JSON.stringify({ code: "8991112223334" }),
    status: "pending",
    createdAt: now,
    consumedAt: null,
  });

  const [fetched] = await db
    .select()
    .from(scannerEvents)
    .where(eq(scannerEvents.id, "scn-test-1"));
  assert.equal(fetched?.status, "pending");

  await db
    .update(scannerEvents)
    .set({ status: "consumed", consumedAt: now })
    .where(eq(scannerEvents.id, "scn-test-1"));
  const [consumed] = await db
    .select()
    .from(scannerEvents)
    .where(eq(scannerEvents.id, "scn-test-1"));
  assert.equal(consumed?.status, "consumed");

  client.close();
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      if (fs.existsSync(testDbFile + suffix)) fs.unlinkSync(testDbFile + suffix);
    } catch {
      // Windows libSQL handle may release on process exit
    }
  }

  console.log("ALL PRIORITY-3 UNIT & DB CHECKS PASSED");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
