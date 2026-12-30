import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, ensureTables } from "@/db";
import { auditLog, cashLedger, products, transactionItems, transactions } from "@/db/schema";
import { requireRole } from "@/lib/auth";

const MAX_AMOUNT = 50_000_000;

const entryFieldsSchema = z.object({
  direction: z.enum(["in", "out"], {
    message: "Jenis transaksi harus pemasukan atau pengeluaran.",
  }),
  amount: z
    .number({ message: "Nominal harus berupa angka." })
    .int("Nominal harus berupa bilangan bulat rupiah.")
    .positive("Nominal harus lebih dari Rp0.")
    .max(MAX_AMOUNT, "Nominal maksimal Rp50.000.000."),
  category: z
    .string({ message: "Kategori wajib dipilih." })
    .trim()
    .min(2, "Kategori minimal 2 karakter.")
    .max(40, "Kategori maksimal 40 karakter."),
  description: z
    .string({ message: "Keterangan wajib diisi." })
    .trim()
    .min(2, "Keterangan minimal 2 karakter.")
    .max(200, "Keterangan maksimal 200 karakter."),
});

const createEntrySchema = entryFieldsSchema;

const updateEntrySchema = entryFieldsSchema.extend({
  id: z.string().trim().min(1, "ID catatan keuangan wajib diisi."),
});

function formatZodIssue(error: z.ZodError) {
  const issue = error.issues[0];
  return {
    error: issue?.message || "Data keuangan tidak valid. Periksa nominal dan keterangan.",
    field: issue?.path?.[0] ? String(issue.path[0]) : undefined,
  };
}

export async function GET() {
  try {
    await ensureTables();
    const auth = await requireRole(["owner", "employee"]);
    if (!auth.ok) return auth.response;

    // Sequential queries required for Supabase Transaction Pooler (port 6543)
    const ledgerRows = await db
      .select()
      .from(cashLedger)
      .where(eq(cashLedger.storeId, auth.user.storeId))
      .orderBy(desc(cashLedger.createdAt));

    const txRows = await db
      .select()
      .from(transactions)
      .where(eq(transactions.storeId, auth.user.storeId));

    const txItemRows = await db
      .select()
      .from(transactionItems)
      .where(eq(transactionItems.storeId, auth.user.storeId));

    const productRows = await db
      .select({ id: products.id, hpp: products.hpp })
      .from(products)
      .where(eq(products.storeId, auth.user.storeId));

    const hppMap = new Map(productRows.map((p) => [p.id, p.hpp]));
    const voidTxIds = new Set(txRows.filter((t) => t.status === "void").map((t) => t.id));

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

    const totalOmzet = txRows
      .filter((t) => t.status !== "void")
      .reduce((sum, t) => sum + t.total, 0);
    const estimatedProfit = txItemRows.reduce((sum, item) => {
      if (voidTxIds.has(item.transactionId)) return sum;
      const hpp = hppMap.get(item.productId) ?? 0;
      return sum + (item.unitPrice - hpp) * item.qty;
    }, 0);
    const netCashflow = totalIn - totalOut;

    const expenseRatio =
      totalIn > 0 ? Math.round((totalOut / totalIn) * 100) : totalOut > 0 ? 100 : 0;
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
      return NextResponse.json(formatZodIssue(parsed.error), { status: 400 });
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

export async function PATCH(req: Request) {
  try {
    await ensureTables();
    const auth = await requireRole(["owner", "employee"]);
    if (!auth.ok) return auth.response;

    const raw = await req.json();
    const parsed = updateEntrySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(formatZodIssue(parsed.error), { status: 400 });
    }

    const { id, direction, amount, category, description } = parsed.data;
    const [existing] = await db
      .select()
      .from(cashLedger)
      .where(and(eq(cashLedger.id, id), eq(cashLedger.storeId, auth.user.storeId)));

    if (!existing) {
      return NextResponse.json(
        { error: "Catatan keuangan tidak ditemukan." },
        { status: 404 }
      );
    }

    if ((existing.refType || "").toLowerCase() === "transaction") {
      return NextResponse.json(
        { error: "Transaksi otomatis dari Kasir tidak dapat diubah secara manual." },
        { status: 400 }
      );
    }

    const updated = {
      ...existing,
      direction,
      amount,
      refType: category,
      description,
    };

    await db
      .update(cashLedger)
      .set({ direction, amount, refType: category, description })
      .where(and(eq(cashLedger.id, id), eq(cashLedger.storeId, auth.user.storeId)));

    await db.insert(auditLog).values({
      id: `al-${Date.now()}`,
      storeId: auth.user.storeId,
      action: `Ubah Catatan Keuangan (${direction === "in" ? "Pemasukan" : "Pengeluaran"}): ${description}`,
      actor: auth.user.name,
      actorUserId: auth.user.id,
      actorRole: auth.user.role,
      createdAt: new Date().toISOString(),
      beforeJson: JSON.stringify(existing),
      afterJson: JSON.stringify(updated),
      decision: "Diperbarui",
    });

    return NextResponse.json({ success: true, entry: updated });
  } catch (err) {
    console.error("PATCH /api/keuangan error:", err);
    return NextResponse.json(
      { error: "Gagal memperbarui catatan keuangan." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    await ensureTables();
    const auth = await requireRole(["owner", "employee"]);
    if (!auth.ok) return auth.response;

    let id = new URL(req.url).searchParams.get("id")?.trim() || "";
    if (!id) {
      try {
        const body = await req.json();
        if (typeof body?.id === "string") id = body.id.trim();
      } catch {
        // ignore missing body
      }
    }

    if (!id) {
      return NextResponse.json(
        { error: "ID catatan keuangan wajib diisi." },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select()
      .from(cashLedger)
      .where(and(eq(cashLedger.id, id), eq(cashLedger.storeId, auth.user.storeId)));

    if (!existing) {
      return NextResponse.json(
        { error: "Catatan keuangan tidak ditemukan." },
        { status: 404 }
      );
    }

    if ((existing.refType || "").toLowerCase() === "transaction") {
      return NextResponse.json(
        { error: "Transaksi otomatis dari Kasir tidak dapat dihapus secara manual." },
        { status: 400 }
      );
    }

    await db
      .delete(cashLedger)
      .where(and(eq(cashLedger.id, id), eq(cashLedger.storeId, auth.user.storeId)));

    await db.insert(auditLog).values({
      id: `al-${Date.now()}`,
      storeId: auth.user.storeId,
      action: `Hapus Catatan Keuangan (${existing.direction === "in" ? "Pemasukan" : "Pengeluaran"}): ${existing.description}`,
      actor: auth.user.name,
      actorUserId: auth.user.id,
      actorRole: auth.user.role,
      createdAt: new Date().toISOString(),
      beforeJson: JSON.stringify(existing),
      afterJson: null,
      decision: "Dihapus",
    });

    return NextResponse.json({ success: true, id });
  } catch (err) {
    console.error("DELETE /api/keuangan error:", err);
    return NextResponse.json(
      { error: "Gagal menghapus catatan keuangan." },
      { status: 500 }
    );
  }
}
