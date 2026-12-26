import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  pendingActions as pendingActionsTable,
  products,
  productBatches,
  storeSettings,
  transactions,
  transactionItems,
} from "@/db/schema";
import type {
  AlertEmailData,
  DailySummaryEmailData,
  ExpiringBatchItem,
  LowStockItem,
  PendingApprovalItem,
  TopProductItem,
} from "@/lib/email-templates";
import { daysUntil, formatDateId } from "@/lib/utils";

function getTodayDatePrefix(now: Date): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export async function getStoreNotificationBasics(storeId: string) {
  const settingsRows = await db
    .select({
      storeId: storeSettings.storeId,
      storeName: storeSettings.storeName,
      ownerName: storeSettings.ownerName,
      notificationEmail: storeSettings.notificationEmail,
      emailAlertsEnabled: storeSettings.emailAlertsEnabled,
      emailScheduleFreq: storeSettings.emailScheduleFreq,
      emailScheduleTime: storeSettings.emailScheduleTime,
      emailLastSentAt: storeSettings.emailLastSentAt,
    })
    .from(storeSettings)
    .where(eq(storeSettings.storeId, storeId));
  const settings = settingsRows[0] ?? null;
  return {
    settings,
    storeName: settings?.storeName || "Toko WARVIS",
    ownerName: settings?.ownerName || "Pemilik Toko",
  };
}

async function fetchStockAndExpiry(storeId: string) {
  const storeProducts = await db
    .select({
      id: products.id,
      name: products.name,
      unit: products.unit,
      totalStock: products.totalStock,
      minStock: products.minStock,
      soldLast7d: products.soldLast7d,
      active: products.active,
    })
    .from(products)
    .where(eq(products.storeId, storeId));

  const storeBatches = await db
    .select({
      productId: productBatches.productId,
      batchCode: productBatches.batchCode,
      qty: productBatches.qty,
      expiryDate: productBatches.expiryDate,
      status: productBatches.status,
    })
    .from(productBatches)
    .where(eq(productBatches.storeId, storeId));

  const productMap = new Map(storeProducts.map((p) => [p.id, p]));

  const lowStockItems: LowStockItem[] = storeProducts
    .filter((p) => p.active)
    .map((p) => {
      const daily = p.soldLast7d > 0 ? p.soldLast7d / 7 : 0;
      const daysCover = daily > 0 ? Number((p.totalStock / daily).toFixed(1)) : null;
      const isLow =
        p.totalStock <= p.minStock || (daysCover !== null && daysCover < 3);
      return {
        name: p.name,
        stock: p.totalStock,
        minStock: p.minStock,
        unit: p.unit,
        daysCover,
        isLow,
      };
    })
    .filter((item) => item.isLow)
    .sort((a, b) => (a.daysCover ?? 999) - (b.daysCover ?? 999))
    .slice(0, 10)
    .map(({ name, stock, minStock, unit, daysCover }) => ({
      name,
      stock,
      minStock,
      unit,
      daysCover,
    }));

  const expiringBatches: ExpiringBatchItem[] = storeBatches
    .filter((b) => b.qty > 0 && b.expiryDate && b.status !== "habis")
    .map((b) => {
      const prod = productMap.get(b.productId);
      const left = daysUntil(b.expiryDate);
      return {
        productName: prod?.name || b.batchCode,
        batchCode: b.batchCode,
        qty: b.qty,
        unit: prod?.unit || "unit",
        expiryDate: b.expiryDate || "",
        daysLeft: left ?? 999,
      };
    })
    .filter((b) => b.daysLeft <= 14)
    .sort((a, b) => a.daysLeft - b.daysLeft)
    .slice(0, 10);

  return { lowStockItems, expiringBatches };
}

export async function getStoreAlertsContext(storeId: string) {
  const now = new Date();
  const dateLabel = formatDateId(now);
  const basics = await getStoreNotificationBasics(storeId);
  const { lowStockItems, expiringBatches } = await fetchStockAndExpiry(storeId);

  const storePendingActions = await db
    .select({
      title: pendingActionsTable.title,
      summary: pendingActionsTable.summary,
      gate: pendingActionsTable.gate,
      createdByAgent: pendingActionsTable.createdByAgent,
      createdAt: pendingActionsTable.createdAt,
    })
    .from(pendingActionsTable)
    .where(
      and(
        eq(pendingActionsTable.storeId, storeId),
        eq(pendingActionsTable.status, "menunggu")
      )
    );

  const pendingApprovals: PendingApprovalItem[] = storePendingActions
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 10);

  const alertData: AlertEmailData = {
    storeName: basics.storeName,
    ownerName: basics.ownerName,
    generatedAt: dateLabel,
    lowStockItems,
    expiringBatches,
    pendingActions: pendingApprovals,
  };

  return {
    ...basics,
    alertData,
  };
}

export async function getStoreDailySummaryContext(storeId: string) {
  const now = new Date();
  const dateLabel = formatDateId(now);
  const todayPrefix = getTodayDatePrefix(now);
  const todayUtcPrefix = now.toISOString().slice(0, 10);

  const basics = await getStoreNotificationBasics(storeId);
  const { lowStockItems, expiringBatches } = await fetchStockAndExpiry(storeId);

  const storeTransactions = await db
    .select({
      id: transactions.id,
      total: transactions.total,
      createdAt: transactions.createdAt,
      status: transactions.status,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.storeId, storeId),
        eq(transactions.status, "selesai")
      )
    );

  const todayTransactions = storeTransactions.filter(
    (t) =>
      t.createdAt.startsWith(todayPrefix) ||
      t.createdAt.startsWith(todayUtcPrefix)
  );

  const todayTxIds = todayTransactions.map((t) => t.id);
  const totalRevenue = todayTransactions.reduce((sum, t) => sum + t.total, 0);
  const transactionCount = todayTransactions.length;

  const topMap = new Map<string, TopProductItem>();
  if (todayTxIds.length > 0) {
    const items = await db
      .select({
        productId: transactionItems.productId,
        productName: transactionItems.productName,
        qty: transactionItems.qty,
        subtotal: transactionItems.subtotal,
      })
      .from(transactionItems)
      .where(
        and(
          eq(transactionItems.storeId, storeId),
          inArray(transactionItems.transactionId, todayTxIds)
        )
      );

    for (const item of items) {
      const key = item.productId || item.productName;
      const prev = topMap.get(key) ?? {
        name: item.productName,
        qty: 0,
        revenue: 0,
      };
      prev.qty += item.qty;
      prev.revenue += item.subtotal;
      topMap.set(key, prev);
    }
  }

  const topProducts = Array.from(topMap.values())
    .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty)
    .slice(0, 5);

  const dailySummaryData: DailySummaryEmailData = {
    storeName: basics.storeName,
    ownerName: basics.ownerName,
    dateLabel,
    totalRevenue,
    transactionCount,
    topProducts,
    lowStockItems: lowStockItems.slice(0, 5),
    expiringBatches: expiringBatches.slice(0, 5),
  };

  return {
    ...basics,
    dailySummaryData,
  };
}

export async function getStoreNotificationContext(storeId: string) {
  const alertsCtx = await getStoreAlertsContext(storeId);
  const summaryCtx = await getStoreDailySummaryContext(storeId);
  return {
    settings: alertsCtx.settings,
    storeName: alertsCtx.storeName,
    ownerName: alertsCtx.ownerName,
    alertData: alertsCtx.alertData,
    dailySummaryData: summaryCtx.dailySummaryData,
  };
}
