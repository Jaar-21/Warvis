import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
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

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const auth = await requireUser();
    if (!auth.ok) return auth.response;
    await ensureTables();

    const isOwner = auth.user.role === "owner";

    // Sequential queries avoid postgres-js pipelining hangs on Supabase Transaction Pooler (port 6543).
    const allProducts = await db
      .select()
      .from(products)
      .where(and(eq(products.storeId, auth.user.storeId), eq(products.active, true)));
    const allBatches = await db.select().from(productBatches).where(eq(productBatches.storeId, auth.user.storeId));
    const activeProductIds = new Set(allProducts.map((p) => p.id));
    const activeBatches = allBatches.filter((b) => activeProductIds.has(b.productId));
    const allTrx = await db.select().from(transactions).where(eq(transactions.storeId, auth.user.storeId)).orderBy(desc(transactions.createdAt)).limit(50);
    const allTrxItems = isOwner
      ? await db.select().from(transactionItems).where(eq(transactionItems.storeId, auth.user.storeId))
      : [];
    const allMovements = await db.select().from(stockMovements).where(eq(stockMovements.storeId, auth.user.storeId)).orderBy(desc(stockMovements.createdAt)).limit(50);
    const allDrafts = await db.select().from(intakeDrafts).where(eq(intakeDrafts.storeId, auth.user.storeId)).orderBy(desc(intakeDrafts.createdAt)).limit(10);
    const allDraftItems = await db.select().from(intakeItems).where(eq(intakeItems.storeId, auth.user.storeId));
    const allRegions = await db.select().from(regions);
    const allPrices = await db.select().from(regionalPrices);
    const allPos = isOwner
      ? await db.select().from(purchaseOrders).where(eq(purchaseOrders.storeId, auth.user.storeId)).orderBy(desc(purchaseOrders.createdAt)).limit(20)
      : [];
    const allPromoRules = await db.select().from(promoRules).where(eq(promoRules.storeId, auth.user.storeId));
    const allPending = await db.select().from(pendingActions).where(eq(pendingActions.storeId, auth.user.storeId)).orderBy(desc(pendingActions.createdAt));
    const allLedger = isOwner
      ? await db.select().from(cashLedger).where(eq(cashLedger.storeId, auth.user.storeId)).orderBy(desc(cashLedger.createdAt)).limit(50)
      : [];
    const allAudit = isOwner
      ? await db.select().from(auditLog).where(eq(auditLog.storeId, auth.user.storeId)).orderBy(desc(auditLog.createdAt)).limit(50)
      : [];
    const settingsRows = await db.select().from(storeSettings).where(eq(storeSettings.storeId, auth.user.storeId)).limit(1);

    const settings = settingsRows[0]
      ? { ...settingsRows[0], syncToken: isOwner ? settingsRows[0].syncToken : "" }
      : null;
    return NextResponse.json(
      {
        products: allProducts,
        batches: activeBatches,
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
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (err) {
    console.error("GET /api/bootstrap error:", err);
    return NextResponse.json(
      { error: "Gagal memuat data Warvis dari database." },
      { status: 500 }
    );
  }
}
