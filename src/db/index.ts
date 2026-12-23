import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import fs from "fs";
import path from "path";
import * as schema from "./schema";

export const DEMO_STORE_ID = "store-demo";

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

let initialization: Promise<void> | null = null;

export async function ensureTables() {
  if (!initialization) {
    initialization = initializeTables().catch((error) => {
      initialization = null;
      throw error;
    });
  }
  await initialization;
}

async function initializeTables() {
  const statements = [
    `CREATE TABLE IF NOT EXISTS stores (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      province TEXT NOT NULL,
      county TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id),
      name TEXT NOT NULL,
      email TEXT,
      username TEXT,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('owner', 'employee')),
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS auth_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS login_attempts (
      identifier_hash TEXT PRIMARY KEY,
      failures INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      updated_at TEXT NOT NULL
    )`,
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
    `CREATE TABLE IF NOT EXISTS scanner_events (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id),
      device_name TEXT NOT NULL,
      mode TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL,
      consumed_at TEXT
    )`,
  ];

  for (const sql of statements) {
    await client.execute(sql);
  }

  const legacyColumns = [
    ["store_settings", "province TEXT NOT NULL DEFAULT 'DI Yogyakarta'"],
    ["store_settings", "devices_json TEXT NOT NULL DEFAULT '[]'"],
    ["store_settings", "notification_email TEXT NOT NULL DEFAULT ''"],
    ["store_settings", "email_alerts_enabled INTEGER NOT NULL DEFAULT 0"],
  ];

  const tenantTables = [
    "products",
    "product_batches",
    "transactions",
    "transaction_items",
    "stock_movements",
    "intake_drafts",
    "intake_items",
    "purchase_orders",
    "po_items",
    "promo_rules",
    "pending_actions",
    "cash_ledger",
    "audit_log",
    "store_settings",
    "scanner_events",
  ];
  const tenantColumns: Array<[string, string]> = tenantTables.map((table) => [
    table,
    "store_id TEXT",
  ]);
  const auditColumns: Array<[string, string]> = [
    ["audit_log", "actor_user_id TEXT"],
    ["audit_log", "actor_role TEXT"],
  ];

  for (const [table, definition] of [...legacyColumns, ...tenantColumns, ...auditColumns]) {
    const columnName = definition.split(" ")[0];
    const result = await client.execute(`PRAGMA table_info("${table}")`);
    const exists = result.rows.some((row) => row.name === columnName);
    if (!exists) {
      await client.execute(`ALTER TABLE "${table}" ADD COLUMN ${definition}`);
    }
  }

  const now = new Date().toISOString();
  const legacySettings = await client.execute(
    "SELECT province, home_region FROM store_settings LIMIT 1"
  );
  const legacyProvince = String(legacySettings.rows[0]?.province || "DI Yogyakarta");
  const legacyCounty = String(legacySettings.rows[0]?.home_region || "Kab. Sleman");
  await client.execute({
    sql: `INSERT OR IGNORE INTO stores (id, name, province, county, created_at)
      VALUES (?, ?, ?, ?, ?)`,
    args: [DEMO_STORE_ID, "Toko Berkah Jaya", legacyProvince, legacyCounty, now],
  });

  for (const table of tenantTables) {
    await client.execute(
      `UPDATE "${table}" SET store_id = '${DEMO_STORE_ID}' WHERE store_id IS NULL OR store_id = ''`
    );
    await client.execute(
      `CREATE INDEX IF NOT EXISTS "idx_${table}_store_id" ON "${table}" (store_id)`
    );
  }

  await client.execute(
    "CREATE INDEX IF NOT EXISTS idx_users_store_id ON users (store_id)"
  );
  await client.execute(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_unique ON users (email) WHERE email IS NOT NULL"
  );
  await client.execute(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_unique ON users (username) WHERE username IS NOT NULL"
  );
  await client.execute(
    "CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_id ON auth_sessions (user_id)"
  );
}
