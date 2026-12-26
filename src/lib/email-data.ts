import { and, eq } from "drizzle-orm";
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

export async function getStoreNotificationContext(storeId: string) {
  const now = new Date();
  const todayPrefix = getTodayDatePrefix(now);
  const todayUtcPrefix = now.toISOString().slice(0, 10);

  const [
    settingsRows,
    storeProducts,
    storeBatches,
    storeTransactions,
    storeTransactionItems,
    storePendingActions,
  ] = await Promise.all([
    db.select().from(storeSettings).where(eq(storeSettings.storeId, storeId)),
    db.select().from(products).where(eq(products.storeId, storeId)),
    db.select().from(productBatches).where(eq(productBatches.storeId, storeId)),
    db.select().from(transactions).where(eq(transactions.storeId, storeId)),
    db.select().from(transactionItems).where(eq(transactionItems.storeId, storeId)),
    db
      .select()
      .from(pendingActionsTable)
      .where(
        and(
          eq(pendingActionsTable.storeId, storeId),
          eq(pendingActionsTable.status, "menunggu")
        )
      ),
  ]);

  const settings = settingsRows[0] ?? null;
  const storeName = settings?.storeName || "Toko WARVIS";
  const ownerName = settings?.ownerName || "Pemilik Toko";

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

  const todayTransactions = storeTransactions.filter((t) => {
    if (t.status !== "selesai") return false;
    return (
      t.createdAt.startsWith(todayPrefix) ||
      t.createdAt.startsWith(todayUtcPrefix)
    );
  });

  const todayTxIds = new Set(todayTransactions.map((t) => t.id));
  const totalRevenue = todayTransactions.reduce((sum, t) => sum + t.total, 0);
  const transactionCount = todayTransactions.length;

  const topMap = new Map<string, TopProductItem>();
  for (const item of storeTransactionItems) {
    if (!todayTxIds.has(item.transactionId)) continue;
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

  const topProducts = Array.from(topMap.values())
    .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty)
    .slice(0, 5);

  const dateLabel = formatDateId(now);

  const pendingApprovals: PendingApprovalItem[] = storePendingActions
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 10)
    .map((a) => ({
      title: a.title,
      summary: a.summary,
      gate: a.gate,
      createdByAgent: a.createdByAgent,
      createdAt: a.createdAt,
    }));

  const alertData: AlertEmailData = {
    storeName,
    ownerName,
    generatedAt: dateLabel,
    lowStockItems,
    expiringBatches,
    pendingActions: pendingApprovals,
  };

  const dailySummaryData: DailySummaryEmailData = {
    storeName,
    ownerName,
    dateLabel,
    totalRevenue,
    transactionCount,
    topProducts,
    lowStockItems: lowStockItems.slice(0, 5),
    expiringBatches: expiringBatches.slice(0, 5),
  };

  return {
    settings,
    storeName,
    ownerName,
    alertData,
    dailySummaryData,
  };
}
