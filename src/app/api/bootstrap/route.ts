import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db, ensureTables } from "@/db";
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
  purchaseOrders,
  promoRules,
  pendingActions,
  cashLedger,
  auditLog,
  storeSettings,
} from "@/db/schema";
import { requireUser } from "@/lib/auth";

export async function GET() {
  try {
    const auth = await requireUser();
    if (!auth.ok) return auth.response;
    await ensureTables();

    const [
      allProducts,
      allBatches,
      allTrx,
      allTrxItems,
      allMovements,
      allDrafts,
      allDraftItems,
      allRegions,
      allPrices,
      allPos,
      allPromoRules,
      allPending,
      allLedger,
      allAudit,
      settingsRows,
    ] = await Promise.all([
      db.select().from(products).where(eq(products.storeId, auth.user.storeId)),
      db.select().from(productBatches).where(eq(productBatches.storeId, auth.user.storeId)),
      db.select().from(transactions).where(eq(transactions.storeId, auth.user.storeId)).orderBy(desc(transactions.createdAt)).limit(50),
      db.select().from(transactionItems).where(eq(transactionItems.storeId, auth.user.storeId)),
      db.select().from(stockMovements).where(eq(stockMovements.storeId, auth.user.storeId)).orderBy(desc(stockMovements.createdAt)).limit(50),
      db.select().from(intakeDrafts).where(eq(intakeDrafts.storeId, auth.user.storeId)).orderBy(desc(intakeDrafts.createdAt)).limit(10),
      db.select().from(intakeItems).where(eq(intakeItems.storeId, auth.user.storeId)),
      db.select().from(regions),
      db.select().from(regionalPrices),
      db.select().from(purchaseOrders).where(eq(purchaseOrders.storeId, auth.user.storeId)).orderBy(desc(purchaseOrders.createdAt)).limit(20),
      db.select().from(promoRules).where(eq(promoRules.storeId, auth.user.storeId)),
      db.select().from(pendingActions).where(eq(pendingActions.storeId, auth.user.storeId)).orderBy(desc(pendingActions.createdAt)),
      db.select().from(cashLedger).where(eq(cashLedger.storeId, auth.user.storeId)).orderBy(desc(cashLedger.createdAt)).limit(50),
      db.select().from(auditLog).where(eq(auditLog.storeId, auth.user.storeId)).orderBy(desc(auditLog.createdAt)).limit(50),
      db.select().from(storeSettings).where(eq(storeSettings.storeId, auth.user.storeId)).limit(1),
    ]);

    const isOwner = auth.user.role === "owner";
    const settings = settingsRows[0]
      ? { ...settingsRows[0], syncToken: isOwner ? settingsRows[0].syncToken : "" }
      : null;
    return NextResponse.json({
      products: allProducts,
      batches: allBatches,
      transactions: allTrx,
      transactionItems: isOwner ? allTrxItems : [],
      movements: allMovements,
      intakeDrafts: allDrafts,
      intakeItems: allDraftItems,
      regions: allRegions,
      regionalPrices: allPrices,
      purchaseOrders: isOwner ? allPos : [],
      promoRules: allPromoRules,
      pendingActions: allPending,
      cashLedger: isOwner ? allLedger : [],
      auditLog: isOwner ? allAudit : [],
      settings,
    });
  } catch (err) {
    console.error("GET /api/bootstrap error:", err);
    return NextResponse.json(
      { error: "Gagal memuat data Warvis dari database." },
      { status: 500 }
    );
  }
}
