import { client, ensureTables } from "@/db";
import type {
  WarvisAuditLog,
  WarvisBatch,
  WarvisBootstrapData,
  WarvisIntakeDraft,
  WarvisIntakeItem,
  WarvisMovement,
  WarvisPendingAction,
  WarvisProduct,
  WarvisRegion,
  WarvisRegionalPrice,
  WarvisSettings,
  WarvisTransaction,
  WarvisTransactionItem,
} from "@/components/WarvisProvider";

const REGIONS_CACHE_TTL_MS = 10 * 60 * 1000;

interface RegionsCacheEntry {
  regions: WarvisRegion[];
  regionalPrices: WarvisRegionalPrice[];
  expiresAt: number;
}

const globalForCache = globalThis as unknown as {
  __warvisRegionsCache?: RegionsCacheEntry | null;
};

export function invalidateRegionsCache(): void {
  globalForCache.__warvisRegionsCache = null;
}

export interface FullBootstrapPayload extends WarvisBootstrapData {
  purchaseOrders: Array<Record<string, unknown>>;
  promoRules: Array<Record<string, unknown>>;
  cashLedger: Array<Record<string, unknown>>;
}

function camelizeRow<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    const camel = key.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
    out[camel] = value;
  }
  return out as T;
}

function camelizeRows<T>(rows: unknown): T[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) =>
    row && typeof row === "object"
      ? camelizeRow<T>(row as Record<string, unknown>)
      : (row as T)
  );
}

export async function loadBootstrapData(
  storeId: string,
  isOwner: boolean
): Promise<FullBootstrapPayload> {
  await ensureTables();

  const now = Date.now();
  const cachedRegions = globalForCache.__warvisRegionsCache;
  const hasWarmRegions = Boolean(cachedRegions && cachedRegions.expiresAt > now);

  // Single SQL query avoids 15 sequential round-trips and PgBouncer pipelining hangs.
  const rows = await client<Array<{ payload: unknown }>>`
    SELECT json_build_object(
      'products', COALESCE((
        SELECT json_agg(t) FROM (
          SELECT * FROM public.products
          WHERE store_id = ${storeId} AND active = true
        ) t
      ), '[]'::json),
      'batches', COALESCE((
        SELECT json_agg(t) FROM (
          SELECT b.* FROM public.product_batches b
          INNER JOIN public.products p ON p.id = b.product_id
          WHERE b.store_id = ${storeId} AND p.store_id = ${storeId} AND p.active = true
        ) t
      ), '[]'::json),
      'transactions', COALESCE((
        SELECT json_agg(t) FROM (
          SELECT * FROM public.transactions
          WHERE store_id = ${storeId}
          ORDER BY created_at DESC
          LIMIT 50
        ) t
      ), '[]'::json),
      'transactionItems', CASE WHEN ${isOwner} THEN COALESCE((
        SELECT json_agg(t) FROM (
          SELECT * FROM public.transaction_items
          WHERE store_id = ${storeId}
        ) t
      ), '[]'::json) ELSE '[]'::json END,
      'movements', COALESCE((
        SELECT json_agg(t) FROM (
          SELECT * FROM public.stock_movements
          WHERE store_id = ${storeId}
          ORDER BY created_at DESC
          LIMIT 50
        ) t
      ), '[]'::json),
      'intakeDrafts', COALESCE((
        SELECT json_agg(t) FROM (
          SELECT * FROM public.intake_drafts
          WHERE store_id = ${storeId}
          ORDER BY created_at DESC
          LIMIT 10
        ) t
      ), '[]'::json),
      'intakeItems', COALESCE((
        SELECT json_agg(t) FROM (
          SELECT * FROM public.intake_items
          WHERE store_id = ${storeId}
        ) t
      ), '[]'::json),
      'regions', CASE WHEN ${!hasWarmRegions} THEN COALESCE((
        SELECT json_agg(t) FROM public.regions t
      ), '[]'::json) ELSE NULL END,
      'regionalPrices', CASE WHEN ${!hasWarmRegions} THEN COALESCE((
        SELECT json_agg(t) FROM public.regional_prices t
      ), '[]'::json) ELSE NULL END,
      'purchaseOrders', CASE WHEN ${isOwner} THEN COALESCE((
        SELECT json_agg(t) FROM (
          SELECT * FROM public.purchase_orders
          WHERE store_id = ${storeId}
          ORDER BY created_at DESC
          LIMIT 20
        ) t
      ), '[]'::json) ELSE '[]'::json END,
      'promoRules', COALESCE((
        SELECT json_agg(t) FROM (
          SELECT * FROM public.promo_rules
          WHERE store_id = ${storeId}
        ) t
      ), '[]'::json),
      'pendingActions', COALESCE((
        SELECT json_agg(t) FROM (
          SELECT * FROM public.pending_actions
          WHERE store_id = ${storeId}
          ORDER BY created_at DESC
        ) t
      ), '[]'::json),
      'cashLedger', CASE WHEN ${isOwner} THEN COALESCE((
        SELECT json_agg(t) FROM (
          SELECT * FROM public.cash_ledger
          WHERE store_id = ${storeId}
          ORDER BY created_at DESC
          LIMIT 50
        ) t
      ), '[]'::json) ELSE '[]'::json END,
      'auditLog', CASE WHEN ${isOwner} THEN COALESCE((
        SELECT json_agg(t) FROM (
          SELECT * FROM public.audit_log
          WHERE store_id = ${storeId}
          ORDER BY created_at DESC
          LIMIT 50
        ) t
      ), '[]'::json) ELSE '[]'::json END,
      'settings', (
        SELECT row_to_json(t) FROM (
          SELECT * FROM public.store_settings
          WHERE store_id = ${storeId}
          LIMIT 1
        ) t
      )
    ) AS payload
  `;

  const rawPayload = rows[0]?.payload;
  const parsed = (
    typeof rawPayload === "string" ? JSON.parse(rawPayload) : rawPayload
  ) as Record<string, unknown> | null;

  let regionsList: WarvisRegion[];
  let regionalPricesList: WarvisRegionalPrice[];
  if (hasWarmRegions && cachedRegions) {
    regionsList = cachedRegions.regions;
    regionalPricesList = cachedRegions.regionalPrices;
  } else {
    regionsList = camelizeRows<WarvisRegion>(parsed?.regions);
    regionalPricesList = camelizeRows<WarvisRegionalPrice>(parsed?.regionalPrices);
    globalForCache.__warvisRegionsCache = {
      regions: regionsList,
      regionalPrices: regionalPricesList,
      expiresAt: now + REGIONS_CACHE_TTL_MS,
    };
  }

  const rawSettings = parsed?.settings;
  const settings =
    rawSettings && typeof rawSettings === "object"
      ? (() => {
          const s = camelizeRow<WarvisSettings>(rawSettings as Record<string, unknown>);
          return { ...s, syncToken: isOwner ? s.syncToken : "" };
        })()
      : null;

  return {
    products: camelizeRows<WarvisProduct>(parsed?.products),
    batches: camelizeRows<WarvisBatch>(parsed?.batches),
    transactions: camelizeRows<WarvisTransaction>(parsed?.transactions),
    transactionItems: isOwner
      ? camelizeRows<WarvisTransactionItem>(parsed?.transactionItems)
      : [],
    movements: camelizeRows<WarvisMovement>(parsed?.movements),
    intakeDrafts: camelizeRows<WarvisIntakeDraft>(parsed?.intakeDrafts),
    intakeItems: camelizeRows<WarvisIntakeItem>(parsed?.intakeItems),
    regions: regionsList,
    regionalPrices: regionalPricesList,
    purchaseOrders: isOwner
      ? camelizeRows<Record<string, unknown>>(parsed?.purchaseOrders)
      : [],
    promoRules: camelizeRows<Record<string, unknown>>(parsed?.promoRules),
    pendingActions: camelizeRows<WarvisPendingAction>(parsed?.pendingActions),
    cashLedger: isOwner
      ? camelizeRows<Record<string, unknown>>(parsed?.cashLedger)
      : [],
    auditLog: isOwner ? camelizeRows<WarvisAuditLog>(parsed?.auditLog) : [],
    settings,
  };
}
