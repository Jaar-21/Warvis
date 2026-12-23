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

    const storeId = auth.user.storeId;
    const isOwner = auth.user.role === "owner";

    // Jalankan per batch kecil (3 query sekali jalan) agar aman di Supabase Free Transaction Pooler
    const [allProducts, allBatches, settingsRows] = await Promise.all([
      db.select().from(products).where(eq(products.storeId, storeId)),
      db.select().from(productBatches).where(eq(productBatches.storeId, storeId)),
      db.select().from(storeSettings).where(eq(storeSettings.storeId, storeId)).limit(1),
    ]);

    const [allTrx, allMovements, allPending] = await Promise.all([
      db
        .select()
        .from(transactions)
        .where(eq(transactions.storeId, storeId))
        .orderBy(desc(transactions.createdAt))
        .limit(50),
      db
        .select()
        .from(stockMovements)
        .where(eq(stockMovements.storeId, storeId))
        .orderBy(desc(stockMovements.createdAt))
        .limit(50),
      db
        .select()
        .from(pendingActions)
        .where(eq(pendingActions.storeId, storeId))
        .orderBy(desc(pendingActions.createdAt)),
    ]);

    const [allDrafts, allDraftItems, allPromoRules] = await Promise.all([
      db
        .select()
        .from(intakeDrafts)
        .where(eq(intakeDrafts.storeId, storeId))
        .orderBy(desc(intakeDrafts.createdAt))
        .limit(10),
      db.select().from(intakeItems).where(eq(intakeItems.storeId, storeId)),
      db.select().from(promoRules).where(eq(promoRules.storeId, storeId)),
    ]);

    const [allRegions, allPrices] = await Promise.all([
      db.select().from(regions),
      db.select().from(regionalPrices),
    ]);

    let allTrxItems: (typeof transactionItems.$inferSelect)[] = [];
    let allPos: (typeof purchaseOrders.$inferSelect)[] = [];
    let allLedger: (typeof cashLedger.$inferSelect)[] = [];
    let allAudit: (typeof auditLog.$inferSelect)[] = [];

    if (isOwner) {
      [allTrxItems, allPos] = await Promise.all([
        db.select().from(transactionItems).where(eq(transactionItems.storeId, storeId)),
        db
          .select()
          .from(purchaseOrders)
          .where(eq(purchaseOrders.storeId, storeId))
          .orderBy(desc(purchaseOrders.createdAt))
          .limit(20),
      ]);

      [allLedger, allAudit] = await Promise.all([
        db
          .select()
          .from(cashLedger)
          .where(eq(cashLedger.storeId, storeId))
          .orderBy(desc(cashLedger.createdAt))
          .limit(50),
        db
          .select()
          .from(auditLog)
          .where(eq(auditLog.storeId, storeId))
          .orderBy(desc(auditLog.createdAt))
          .limit(50),
      ]);
    }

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
