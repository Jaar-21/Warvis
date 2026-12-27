import {
  pgTable,
  text,
  integer,
  doublePrecision,
  boolean,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const stores = pgTable("stores", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  province: text("province").notNull(),
  county: text("county").notNull(),
  createdAt: text("created_at").notNull(),
});

export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id),
    name: text("name").notNull(),
    email: text("email"),
    username: text("username"),
    passwordHash: text("password_hash").notNull(),
    role: text("role", { enum: ["owner", "employee"] }).notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("users_email_unique")
      .on(table.email)
      .where(sql`${table.email} IS NOT NULL`),
    uniqueIndex("users_username_unique")
      .on(table.username)
      .where(sql`${table.username} IS NOT NULL`),
    index("users_store_id_idx").on(table.storeId),
  ]
);

export const authSessions = pgTable(
  "auth_sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: text("expires_at").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("auth_sessions_user_id_idx").on(table.userId)]
);

export const loginAttempts = pgTable("login_attempts", {
  identifierHash: text("identifier_hash").primaryKey(),
  failures: integer("failures").notNull().default(0),
  lockedUntil: text("locked_until"),
  updatedAt: text("updated_at").notNull(),
});

export const otpVerifications = pgTable(
  "otp_verifications",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    code: text("code").notNull(),
    payloadJson: text("payload_json").notNull(),
    expiresAt: text("expires_at").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("otp_verifications_email_idx").on(table.email)]
);

export const products = pgTable("products", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id),
  name: text("name").notNull(),
  brand: text("brand"),
  sku: text("sku").notNull(),
  barcode: text("barcode"),
  category: text("category").notNull(),
  unit: text("unit").notNull(),
  packSize: integer("pack_size").notNull().default(1),
  sellPrice: integer("sell_price").notNull(),
  hpp: integer("hpp").notNull(),
  totalStock: integer("total_stock").notNull().default(0),
  minStock: integer("min_stock").notNull().default(5),
  soldLast7d: integer("sold_last_7d").notNull().default(0),
  active: boolean("active").notNull().default(true),
  photoUrl: text("photo_url"),
  updatedAt: text("updated_at").notNull(),
});

export const productBatches = pgTable("product_batches", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id),
  productId: text("product_id")
    .notNull()
    .references(() => products.id),
  batchCode: text("batch_code").notNull(),
  barcodeItem: text("barcode_item"),
  qty: integer("qty").notNull().default(0),
  receivedAt: text("received_at").notNull(),
  expiryDate: text("expiry_date"),
  buyPrice: integer("buy_price").notNull(),
  promoPrice: integer("promo_price"),
  promoLabel: text("promo_label"),
  rackLocation: text("rack_location"),
  status: text("status").notNull().default("aktif"), // aktif | promo | promo_aktif | diabaikan | tarik_rak | habis
});

export const transactions = pgTable("transactions", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id),
  receiptNo: text("receipt_no").notNull(),
  createdAt: text("created_at").notNull(),
  total: integer("total").notNull(),
  discountTotal: integer("discount_total").notNull().default(0),
  paymentMethod: text("payment_method").notNull().default("tunai"), // tunai | qris | transfer
  paidAmount: integer("paid_amount").notNull(),
  changeAmount: integer("change_amount").notNull().default(0),
  cashierName: text("cashier_name").notNull().default("Pak Budi"),
  status: text("status").notNull().default("selesai"), // selesai | void | retur
});

export const transactionItems = pgTable("transaction_items", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id),
  transactionId: text("transaction_id")
    .notNull()
    .references(() => transactions.id),
  productId: text("product_id")
    .notNull()
    .references(() => products.id),
  batchId: text("batch_id"),
  productName: text("product_name").notNull(),
  qty: integer("qty").notNull(),
  unitPrice: integer("unit_price").notNull(),
  promoApplied: boolean("promo_applied").notNull().default(false),
  subtotal: integer("subtotal").notNull(),
});

export const stockMovements = pgTable("stock_movements", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id),
  productId: text("product_id").notNull(),
  productName: text("product_name").notNull(),
  batchId: text("batch_id"),
  type: text("type").notNull(), // sale | intake | expired | damaged | lost | return_supplier | return_customer | adjustment
  qty: integer("qty").notNull(),
  reason: text("reason").notNull(),
  proofUrl: text("proof_url"),
  actor: text("actor").notNull(),
  status: text("status").notNull().default("selesai"),
  createdAt: text("created_at").notNull(),
});

export const intakeDrafts = pgTable("intake_drafts", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id),
  supplierName: text("supplier_name"),
  photoUrl: text("photo_url"),
  receiptPhotoUrl: text("receipt_photo_url"),
  extractedJson: text("extracted_json").notNull(),
  avgConfidence: doublePrecision("avg_confidence").notNull().default(0.9),
  status: text("status").notNull().default("draf"), // draf | dikonfirmasi | ditolak
  createdAt: text("created_at").notNull(),
  confirmedAt: text("confirmed_at"),
});

export const intakeItems = pgTable("intake_items", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id),
  draftId: text("draft_id")
    .notNull()
    .references(() => intakeDrafts.id),
  matchedProductId: text("matched_product_id"),
  rawName: text("raw_name").notNull(),
  brand: text("brand"),
  unit: text("unit").notNull(),
  qtyPhoto: integer("qty_photo").notNull(),
  qtyReceipt: integer("qty_receipt").notNull(),
  buyPrice: integer("buy_price").notNull(),
  sellPrice: integer("sell_price").notNull(),
  expiryDate: text("expiry_date"),
  batchCode: text("batch_code"),
  confidence: doublePrecision("confidence").notNull().default(0.9),
  poStatus: text("po_status").notNull().default("cocok"), // cocok | selisih_jumlah | harga_naik | barang_baru | belum_difoto
});

export const regions = pgTable("regions", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  province: text("province").notNull(),
  isHomeRegion: boolean("is_home_region").notNull().default(false),
  pihpsAvailable: boolean("pihps_available").notNull().default(true),
});

export const regionalPrices = pgTable("regional_prices", {
  id: text("id").primaryKey(),
  regionId: text("region_id")
    .notNull()
    .references(() => regions.id),
  regionName: text("region_name").notNull(),
  commodity: text("commodity").notNull(),
  unit: text("unit").notNull(),
  price: integer("price").notNull(),
  priceDate: text("price_date").notNull(),
  source: text("source").notNull(), // PIHPS | BPS | sintetis
});

export const purchaseOrders = pgTable("purchase_orders", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id),
  poNumber: text("po_number").notNull(),
  supplierName: text("supplier_name").notNull(),
  status: text("status").notNull().default("draf"),
  budgetLimit: integer("budget_limit").notNull(),
  totalAmount: integer("total_amount").notNull(),
  note: text("note"),
  createdAt: text("created_at").notNull(),
});

export const poItems = pgTable("po_items", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id),
  poId: text("po_id")
    .notNull()
    .references(() => purchaseOrders.id),
  productId: text("product_id"),
  productName: text("product_name").notNull(),
  qty: integer("qty").notNull(),
  unit: text("unit").notNull(),
  estPrice: integer("est_price").notNull(),
});

export const promoRules = pgTable("promo_rules", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id),
  name: text("name").notNull(),
  minDaysLeft: integer("min_days_left").notNull(),
  maxDaysLeft: integer("max_days_left").notNull(),
  discountPct: integer("discount_pct").notNull(),
  minMarginPct: integer("min_margin_pct").notNull().default(5),
  active: boolean("active").notNull().default(true),
});

export const pendingActions = pgTable("pending_actions", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id),
  gate: text("gate").notNull(),
  title: text("title").notNull(),
  summary: text("summary").notNull(),
  reason: text("reason").notNull(),
  payloadJson: text("payload_json").notNull(),
  status: text("status").notNull().default("menunggu"),
  createdByAgent: text("created_by_agent").notNull(),
  createdAt: text("created_at").notNull(),
  decidedAt: text("decided_at"),
  decidedBy: text("decided_by"),
});

export const cashLedger = pgTable("cash_ledger", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id),
  createdAt: text("created_at").notNull(),
  direction: text("direction").notNull(),
  amount: integer("amount").notNull(),
  description: text("description").notNull(),
  refType: text("ref_type"),
  refId: text("ref_id"),
});

export const auditLog = pgTable("audit_log", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id),
  action: text("action").notNull(),
  actor: text("actor").notNull(),
  actorUserId: text("actor_user_id"),
  actorRole: text("actor_role"),
  createdAt: text("created_at").notNull(),
  beforeJson: text("before_json"),
  afterJson: text("after_json"),
  decision: text("decision").notNull(),
});

export const storeSettings = pgTable("store_settings", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id),
  storeName: text("store_name").notNull(),
  ownerName: text("owner_name").notNull(),
  province: text("province").notNull().default("DI Yogyakarta"),
  homeRegion: text("home_region").notNull(),
  compareRegionsJson: text("compare_regions_json").notNull(),
  minMarginPct: integer("min_margin_pct").notNull().default(5),
  maxPurchaseBudget: integer("max_purchase_budget").notNull().default(5000000),
  syncToken: text("sync_token").notNull(),
  phoneDeviceName: text("phone_device_name").notNull(),
  phoneDeviceStatus: text("phone_device_status").notNull(),
  devicesJson: text("devices_json").notNull().default("[]"),
  paymentMethodsJson: text("payment_methods_json").notNull().default("{}"),
  notificationEmail: text("notification_email").notNull().default(""),
  emailAlertsEnabled: boolean("email_alerts_enabled").notNull().default(false),
  emailScheduleFreq: text("email_schedule_freq").notNull().default("harian"), // harian | senin_kamis | mingguan
  emailScheduleTime: text("email_schedule_time").notNull().default("08:00"), // HH:MM (WITA)
  emailLastSentAt: text("email_last_sent_at"),
  updatedAt: text("updated_at").notNull(),
});

export const scannerEvents = pgTable("scanner_events", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id),
  deviceName: text("device_name").notNull(),
  mode: text("mode").notNull(), // barcode | nota | keluar
  payloadJson: text("payload_json").notNull(),
  status: text("status").notNull().default("pending"), // pending | consumed
  createdAt: text("created_at").notNull(),
  consumedAt: text("consumed_at"),
});
