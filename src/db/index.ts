import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import fs from "fs";
import path from "path";
import * as schema from "./schema";

const dbUrl = process.env.DATABASE_URL || "file:./data/warvis.db";

if (dbUrl.startsWith("file:")) {
  const dataDir = path.join(process.cwd(), "data");
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
}

export const client = createClient({
  url: dbUrl,
  authToken: process.env.DATABASE_AUTH_TOKEN || undefined,
});

export const db = drizzle(client, { schema });

let initialized = false;

export async function ensureTables() {
  if (initialized) return;
  const statements = [
    `CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      brand TEXT,
      sku TEXT NOT NULL,
      barcode TEXT,
      category TEXT NOT NULL,
      unit TEXT NOT NULL,
      pack_size INTEGER NOT NULL DEFAULT 1,
      sell_price INTEGER NOT NULL,
      hpp INTEGER NOT NULL,
      total_stock INTEGER NOT NULL DEFAULT 0,
      min_stock INTEGER NOT NULL DEFAULT 5,
      sold_last_7d INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      photo_url TEXT,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS product_batches (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL REFERENCES products(id),
      batch_code TEXT NOT NULL,
      barcode_item TEXT,
      qty INTEGER NOT NULL DEFAULT 0,
      received_at TEXT NOT NULL,
      expiry_date TEXT,
      buy_price INTEGER NOT NULL,
      promo_price INTEGER,
      promo_label TEXT,
      rack_location TEXT,
      status TEXT NOT NULL DEFAULT 'aktif'
    )`,
    `CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      receipt_no TEXT NOT NULL,
      created_at TEXT NOT NULL,
      total INTEGER NOT NULL,
      discount_total INTEGER NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL DEFAULT 'tunai',
      paid_amount INTEGER NOT NULL,
      change_amount INTEGER NOT NULL DEFAULT 0,
      cashier_name TEXT NOT NULL DEFAULT 'Pak Budi',
      status TEXT NOT NULL DEFAULT 'selesai'
    )`,
    `CREATE TABLE IF NOT EXISTS transaction_items (
      id TEXT PRIMARY KEY,
      transaction_id TEXT NOT NULL REFERENCES transactions(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      batch_id TEXT,
      product_name TEXT NOT NULL,
      qty INTEGER NOT NULL,
      unit_price INTEGER NOT NULL,
      promo_applied INTEGER NOT NULL DEFAULT 0,
      subtotal INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS stock_movements (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      product_name TEXT NOT NULL,
      batch_id TEXT,
      type TEXT NOT NULL,
      qty INTEGER NOT NULL,
      reason TEXT NOT NULL,
      proof_url TEXT,
      actor TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'selesai',
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS intake_drafts (
      id TEXT PRIMARY KEY,
      supplier_name TEXT,
      photo_url TEXT,
      receipt_photo_url TEXT,
      extracted_json TEXT NOT NULL,
      avg_confidence REAL NOT NULL DEFAULT 0.9,
      status TEXT NOT NULL DEFAULT 'draf',
      created_at TEXT NOT NULL,
      confirmed_at TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS intake_items (
      id TEXT PRIMARY KEY,
      draft_id TEXT NOT NULL REFERENCES intake_drafts(id),
      matched_product_id TEXT,
      raw_name TEXT NOT NULL,
      brand TEXT,
      unit TEXT NOT NULL,
      qty_photo INTEGER NOT NULL,
      qty_receipt INTEGER NOT NULL,
      buy_price INTEGER NOT NULL,
      sell_price INTEGER NOT NULL,
      expiry_date TEXT,
      batch_code TEXT,
      confidence REAL NOT NULL DEFAULT 0.9,
      po_status TEXT NOT NULL DEFAULT 'cocok'
    )`,
    `CREATE TABLE IF NOT EXISTS regions (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      province TEXT NOT NULL,
      is_home_region INTEGER NOT NULL DEFAULT 0,
      pihps_available INTEGER NOT NULL DEFAULT 1
    )`,
    `CREATE TABLE IF NOT EXISTS regional_prices (
      id TEXT PRIMARY KEY,
      region_id TEXT NOT NULL REFERENCES regions(id),
      region_name TEXT NOT NULL,
      commodity TEXT NOT NULL,
      unit TEXT NOT NULL,
      price INTEGER NOT NULL,
      price_date TEXT NOT NULL,
      source TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS purchase_orders (
      id TEXT PRIMARY KEY,
      po_number TEXT NOT NULL,
      supplier_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draf',
      budget_limit INTEGER NOT NULL,
      total_amount INTEGER NOT NULL,
      note TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS po_items (
      id TEXT PRIMARY KEY,
      po_id TEXT NOT NULL REFERENCES purchase_orders(id),
      product_id TEXT,
      product_name TEXT NOT NULL,
      qty INTEGER NOT NULL,
      unit TEXT NOT NULL,
      est_price INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS promo_rules (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      min_days_left INTEGER NOT NULL,
      max_days_left INTEGER NOT NULL,
      discount_pct INTEGER NOT NULL,
      min_margin_pct INTEGER NOT NULL DEFAULT 5,
      active INTEGER NOT NULL DEFAULT 1
    )`,
    `CREATE TABLE IF NOT EXISTS pending_actions (
      id TEXT PRIMARY KEY,
      gate TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      reason TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'menunggu',
      created_by_agent TEXT NOT NULL,
      created_at TEXT NOT NULL,
      decided_at TEXT,
      decided_by TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS cash_ledger (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      direction TEXT NOT NULL,
      amount INTEGER NOT NULL,
      description TEXT NOT NULL,
      ref_type TEXT,
      ref_id TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS audit_log (
      id TEXT PRIMARY KEY,
      action TEXT NOT NULL,
      actor TEXT NOT NULL,
      created_at TEXT NOT NULL,
      before_json TEXT,
      after_json TEXT,
      decision TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS store_settings (
      id TEXT PRIMARY KEY,
      store_name TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      province TEXT NOT NULL DEFAULT 'DI Yogyakarta',
      home_region TEXT NOT NULL,
      compare_regions_json TEXT NOT NULL,
      min_margin_pct INTEGER NOT NULL DEFAULT 5,
      sync_token TEXT NOT NULL,
      phone_device_name TEXT NOT NULL,
      phone_device_status TEXT NOT NULL,
      devices_json TEXT NOT NULL DEFAULT '[]',
      notification_email TEXT NOT NULL DEFAULT '',
      email_alerts_enabled INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    )`,
  ];

  for (const sql of statements) {
    await client.execute(sql);
  }

  // Safe migrations for existing local SQLite DB files
  const alterStatements = [
    `ALTER TABLE store_settings ADD COLUMN province TEXT NOT NULL DEFAULT 'DI Yogyakarta'`,
    `ALTER TABLE store_settings ADD COLUMN devices_json TEXT NOT NULL DEFAULT '[]'`,
    `ALTER TABLE store_settings ADD COLUMN notification_email TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE store_settings ADD COLUMN email_alerts_enabled INTEGER NOT NULL DEFAULT 0`,
  ];
  for (const sql of alterStatements) {
    try {
      await client.execute(sql);
    } catch {
      // Column already exists
    }
  }

  initialized = true;
}
