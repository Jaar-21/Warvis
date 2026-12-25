import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, ensureTables } from "@/db";
import { auditLog, cashLedger, transactions } from "@/db/schema";
import { requireRole } from "@/lib/auth";

const createEntrySchema = z.object({
  direction: z.enum(["in", "out"]),
  amount: z.number().int().positive().max(1_000_000_000),
  category: z.string().trim().min(2).max(40),
  description: z.string().trim().min(2).max(200),
});

export async function GET() {
  try {
    await ensureTables();
    const auth = await requireRole(["owner", "employee"]);
    if (!auth.ok) return auth.response;

    const [ledgerRows, txRows] = await Promise.all([
      db
        .select()
        .from(cashLedger)
        .where(eq(cashLedger.storeId, auth.user.storeId))
        .orderBy(desc(cashLedger.createdAt)),
      db
        .select()
        .from(transactions)
        .where(eq(transactions.storeId, auth.user.storeId)),
    ]);

    const todayPrefix = new Date().toISOString().slice(0, 10);
    let totalIn = 0;
    let totalOut = 0;
    let todayIn = 0;
    let todayOut = 0;

    for (const row of ledgerRows) {
      if (row.direction === "in") {
        totalIn += row.amount;
        if (row.createdAt.startsWith(todayPrefix)) todayIn += row.amount;
      } else {
        totalOut += row.amount;
        if (row.createdAt.startsWith(todayPrefix)) todayOut += row.amount;
      }
    }

    const totalOmzet = txRows.reduce((sum, t) => sum + t.total, 0);
    const totalHpp = txRows.reduce((sum, t) => sum + t.totalHpp, 0);
    const estimatedProfit = totalOmzet - totalHpp;
    const netCashflow = totalIn - totalOut;

    const expenseRatio = totalIn > 0 ? Math.round((totalOut / totalIn) * 100) : 0;
    const safeRestockBudget = Math.max(0, Math.round(netCashflow * 0.6));

    let aiAdvice =
      "Arus kas sehat. Agen AI dapat merekomendasikan restock prioritas sesuai margin.";
    if (totalIn === 0 && totalOut === 0) {
      aiAdvice =
        "Belum ada catatan arus kas. Catat pemasukan/pengeluaran atau lakukan transaksi di Kasir agar AI bisa menganalisis anggaran.";
    } else if (netCashflow < 0) {
      aiAdvice =
        "Arus kas bersih negatif. Agen AI menyarankan tunda belanja stok non-kritis dan fokus jual barang stok lama / promo EXP.";
    } else if (expenseRatio > 80) {
      aiAdvice = `Pengeluaran mencapai ${expenseRatio}% dari pemasukan. Batas aman belanja stok berikutnya: Rp ${safeRestockBudget.toLocaleString("id-ID")}.`;
    } else {
      aiAdvice = `Rasio pengeluaran ${expenseRatio}% (aman). Anggaran belanja stok yang disarankan AI: hingga Rp ${safeRestockBudget.toLocaleString("id-ID")}.`;
    }

    return NextResponse.json({
      summary: {
        totalIn,
        totalOut,
        netCashflow,
        todayIn,
        todayOut,
        totalOmzet,
        estimatedProfit,
        expenseRatio,
        safeRestockBudget,
      },
      aiAdvice,
      entries: ledgerRows,
    });
  } catch (err) {
    console.error("GET /api/keuangan error:", err);
    return NextResponse.json(
      { error: "Gagal memuat data keuangan." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    await ensureTables();
    const auth = await requireRole(["owner", "employee"]);
    if (!auth.ok) return auth.response;

    const raw = await req.json();
    const parsed = createEntrySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Data keuangan tidak valid. Periksa nominal dan keterangan." },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    const id = `cash-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const entry = {
      id,
      storeId: auth.user.storeId,
      createdAt: now,
      direction: parsed.data.direction,
      amount: parsed.data.amount,
      description: parsed.data.description,
      refType: parsed.data.category,
      refId: null,
    };

    await db.insert(cashLedger).values(entry);
    await db.insert(auditLog).values({
      id: `al-${Date.now()}`,
      storeId: auth.user.storeId,
      action: `Catat Keuangan (${parsed.data.direction === "in" ? "Pemasukan" : "Pengeluaran"}): ${parsed.data.description}`,
      actor: auth.user.name,
      actorUserId: auth.user.id,
      actorRole: auth.user.role,
      createdAt: now,
      beforeJson: null,
      afterJson: JSON.stringify(entry),
      decision: "Tercatat",
    });

    return NextResponse.json({ success: true, entry });
  } catch (err) {
    console.error("POST /api/keuangan error:", err);
    return NextResponse.json(
      { error: "Gagal menyimpan catatan keuangan." },
      { status: 500 }
    );
  }
}
