import { NextResponse } from "next/server";
import { db, ensureTables } from "@/db";
import { seedDatabase } from "@/db/seed";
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
import { desc } from "drizzle-orm";

export async function GET() {
  try {
    await ensureTables();
    await seedDatabase(false);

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
      db.select().from(products),
      db.select().from(productBatches),
      db.select().from(transactions).orderBy(desc(transactions.createdAt)).limit(50),
      db.select().from(transactionItems),
      db.select().from(stockMovements).orderBy(desc(stockMovements.createdAt)).limit(50),
      db.select().from(intakeDrafts).orderBy(desc(intakeDrafts.createdAt)).limit(10),
      db.select().from(intakeItems),
      db.select().from(regions),
      db.select().from(regionalPrices),
      db.select().from(purchaseOrders).orderBy(desc(purchaseOrders.createdAt)).limit(20),
      db.select().from(promoRules),
      db.select().from(pendingActions).orderBy(desc(pendingActions.createdAt)),
      db.select().from(cashLedger).orderBy(desc(cashLedger.createdAt)).limit(50),
      db.select().from(auditLog).orderBy(desc(auditLog.createdAt)).limit(50),
      db.select().from(storeSettings).limit(1),
    ]);

    return NextResponse.json({
      products: allProducts,
      batches: allBatches,
      transactions: allTrx,
      transactionItems: allTrxItems,
      movements: allMovements,
      intakeDrafts: allDrafts,
      intakeItems: allDraftItems,
      regions: allRegions,
      regionalPrices: allPrices,
      purchaseOrders: allPos,
      promoRules: allPromoRules,
      pendingActions: allPending,
      cashLedger: allLedger,
      auditLog: allAudit,
      settings: settingsRows[0] ?? null,
    });
  } catch (err) {
    console.error("GET /api/bootstrap error:", err);
    return NextResponse.json(
      { error: "Gagal memuat data Warvis dari database." },
      { status: 500 }
    );
  }
}
