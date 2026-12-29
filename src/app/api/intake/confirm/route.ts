import { NextResponse } from "next/server";
import { db, ensureTables } from "@/db";
import {
  intakeDrafts,
  products,
  productBatches,
  stockMovements,
  auditLog,
  regions,
  regionalPrices,
} from "@/db/schema";
import { intakeConfirmSchema } from "@/lib/validation";
import { calculateNewHpp } from "@/lib/utils";
import { invalidateRegionsCache } from "@/lib/bootstrap";
import { and, eq } from "drizzle-orm";
import { requireRole } from "@/lib/auth";

export async function POST(req: Request) {
  try {
    const auth = await requireRole(["owner", "employee"]);
    if (!auth.ok) return auth.response;
    await ensureTables();
    const raw = await req.json();
    const parsed = intakeConfirmSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            "Pastikan seluruh item memiliki tanggal kedaluwarsa yang valid sebelum konfirmasi.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const { draftId, manualEntry, originRegion, supplierName, items } = parsed.data;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const label = item.rawName.trim() || `Item #${i + 1}`;
      if (item.buyPrice > 50_000_000) {
        return NextResponse.json(
          {
            error: `Harga beli "${label}" maksimal Rp 50.000.000.`,
            field: `items.${i}.buyPrice`,
          },
          { status: 400 }
        );
      }
      if (item.sellPrice > 50_000_000) {
        return NextResponse.json(
          {
            error: `Harga jual "${label}" maksimal Rp 50.000.000.`,
            field: `items.${i}.sellPrice`,
          },
          { status: 400 }
        );
      }
    }
    const now = new Date().toISOString();
    const resolvedDraftId = manualEntry ? `manual-${Date.now()}` : draftId || "";
    if (!resolvedDraftId) {
      return NextResponse.json(
        { error: "ID draf barang masuk wajib disertakan." },
        { status: 400 }
      );
    }

    const draftScope = and(
      eq(intakeDrafts.id, resolvedDraftId),
      eq(intakeDrafts.storeId, auth.user.storeId)
    );

    const txResult = await db.transaction(async (tx) => {
      if (manualEntry) {
        await tx.insert(intakeDrafts).values({
          id: resolvedDraftId,
          storeId: auth.user.storeId,
          supplierName: supplierName || (originRegion ? `Manual (${originRegion})` : "Input Manual"),
          photoUrl: null,
          receiptPhotoUrl: null,
          extractedJson: JSON.stringify(items),
          avgConfidence: 1,
          status: "dikonfirmasi",
          createdAt: now,
          confirmedAt: now,
        });
      } else {
        const [draft] = await tx
          .select()
          .from(intakeDrafts)
          .where(draftScope);

        if (!draft) {
          return { kind: "not_found" as const };
        }

        // Kunci atomik: hanya konfirmasi jika status masih "draf"
        const [claimed] = await tx
          .update(intakeDrafts)
          .set({ status: "dikonfirmasi", confirmedAt: now })
          .where(and(draftScope, eq(intakeDrafts.status, "draf")))
          .returning();

        if (!claimed) {
          return { kind: "idempotent" as const };
        }
      }

      const results: Array<{
        name: string;
        qty: number;
        newHpp: number;
        isNew: boolean;
      }> = [];
      const updatedProducts: Array<typeof products.$inferSelect> = [];
      const createdBatches: Array<typeof productBatches.$inferSelect> = [];

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        let productId = item.matchedProductId || null;
        let isNew = false;

        if (!productId && item.rawName.trim()) {
          const storeProds = await tx
            .select()
            .from(products)
            .where(eq(products.storeId, auth.user.storeId));
          const normalized = item.rawName.trim().toLowerCase();
          const byName = storeProds.find(
            (p) => p.active && p.name.trim().toLowerCase() === normalized
          );
          if (byName) {
            productId = byName.id;
          }
        }

        if (productId) {
          const productScope = and(
            eq(products.id, productId),
            eq(products.storeId, auth.user.storeId)
          );
          const [existing] = await tx
            .select()
            .from(products)
            .where(productScope);
          if (existing) {
            const newHpp = calculateNewHpp(
              existing.totalStock,
              existing.hpp,
              item.qtyReceipt,
              item.buyPrice
            );
            const [updatedProd] = await tx
              .update(products)
              .set({
                totalStock: existing.totalStock + item.qtyReceipt,
                hpp: newHpp,
                sellPrice: item.sellPrice,
                updatedAt: now,
              })
              .where(productScope)
              .returning();
            if (updatedProd) updatedProducts.push(updatedProd);
            results.push({
              name: existing.name,
              qty: item.qtyReceipt,
              newHpp,
              isNew: false,
            });
          } else {
            productId = null;
          }
        }

        if (!productId) {
          isNew = true;
          productId = `prd-${Date.now()}-${i}`;
          const sku =
            item.rawName
              .replace(/[^A-Za-z]/g, "")
              .slice(0, 3)
              .toUpperCase() +
            "-" +
            String(Math.floor(Math.random() * 900) + 100);
          const newProdRow: typeof products.$inferSelect = {
            id: productId,
            storeId: auth.user.storeId,
            name: item.rawName,
            brand: item.brand || "Umum",
            sku,
            barcode: null,
            category: "Sembako Pokok",
            unit: item.unit,
            packSize: 1,
            sellPrice: item.sellPrice,
            hpp: item.buyPrice,
            totalStock: item.qtyReceipt,
            minStock: 5,
            soldLast7d: 0,
            active: true,
            photoUrl: null,
            updatedAt: now,
          };
          await tx.insert(products).values(newProdRow);
          updatedProducts.push(newProdRow);
          results.push({
            name: item.rawName,
            qty: item.qtyReceipt,
            newHpp: item.buyPrice,
            isNew: true,
          });
        }

        const batchId = `b-${Date.now()}-${i}`;
        const newBatchRow: typeof productBatches.$inferSelect = {
          id: batchId,
          storeId: auth.user.storeId,
          productId,
          batchCode: `IN-${now.slice(2, 10).replace(/-/g, "")}-${i + 1}`,
          barcodeItem: null,
          qty: item.qtyReceipt,
          receivedAt: now.slice(0, 10),
          expiryDate: item.expiryDate,
          buyPrice: item.buyPrice,
          promoPrice: null,
          promoLabel: null,
          rackLocation: "Gudang Masuk",
          status: "aktif",
        };
        await tx.insert(productBatches).values(newBatchRow);
        createdBatches.push(newBatchRow);

        await tx.insert(stockMovements).values({
          id: `sm-${Date.now()}-${i}`,
          storeId: auth.user.storeId,
          productId,
          productName: item.rawName,
          batchId,
          type: "intake",
          qty: item.qtyReceipt,
          reason: `${manualEntry ? "Barang Masuk Manual" : "Konfirmasi Barang Masuk (Gerbang 2)"}${
            originRegion ? ` • Wilayah: ${originRegion}` : ""
          } — ${resolvedDraftId}${isNew ? " [Produk Baru]" : ""}`,
          actor: auth.user.name,
          status: "selesai",
          createdAt: now,
        });
      }

      // Sinkronkan harga & komoditas ke Analisis Wilayah berdasarkan originRegion
      const regionParts = (originRegion || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const regionCounty = regionParts[0] || "";
      const regionProvince = regionParts.slice(1).join(", ") || "Lainnya";
      if (regionCounty) {
        const existingRegions = await tx
          .select()
          .from(regions)
          .where(eq(regions.name, regionCounty));
        let targetRegionId = existingRegions[0]?.id;
        if (!targetRegionId) {
          const slug = regionCounty
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/(^-|-$)/g, "");
          targetRegionId = `reg-${slug || Date.now()}`;
          await tx
            .insert(regions)
            .values({
              id: targetRegionId,
              name: regionCounty,
              province: regionProvince,
              isHomeRegion: false,
              pihpsAvailable: false,
            })
            .onConflictDoNothing();
        }

        const existingRegionPrices = await tx
          .select()
          .from(regionalPrices)
          .where(eq(regionalPrices.regionId, targetRegionId));

        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          const commodityName = item.rawName.trim();
          if (!commodityName || item.buyPrice <= 0) continue;
          const match = existingRegionPrices.find(
            (rp) => rp.commodity.trim().toLowerCase() === commodityName.toLowerCase()
          );
          if (match) {
            await tx
              .update(regionalPrices)
              .set({
                price: item.buyPrice,
                unit: item.unit,
                priceDate: now.slice(0, 10),
                source: "Barang Masuk",
              })
              .where(eq(regionalPrices.id, match.id));
          } else {
            await tx.insert(regionalPrices).values({
              id: `rp-${Date.now()}-${i}`,
              regionId: targetRegionId,
              regionName: regionCounty,
              commodity: commodityName,
              unit: item.unit,
              price: item.buyPrice,
              priceDate: now.slice(0, 10),
              source: "Barang Masuk",
            });
          }
        }
      }

      await tx.insert(auditLog).values({
        id: `al-${Date.now()}`,
        storeId: auth.user.storeId,
        action: `${manualEntry ? "Barang Masuk Manual" : "Konfirmasi Barang Masuk"} ${resolvedDraftId}`,
        actor: auth.user.name,
        actorUserId: auth.user.id,
        actorRole: auth.user.role,
        createdAt: now,
        beforeJson: JSON.stringify({ draftStatus: manualEntry ? "manual" : "draf" }),
        afterJson: JSON.stringify({ originRegion: originRegion || null, itemsCount: items.length, results }),
        decision: "Disetujui",
      });

      return { kind: "ok" as const, results, updatedProducts, createdBatches };
    });

    if (txResult.kind === "not_found") {
      return NextResponse.json(
        { error: "Draf barang masuk tidak ditemukan." },
        { status: 404 }
      );
    }

    if (txResult.kind === "idempotent") {
      return NextResponse.json({
        success: true,
        idempotent: true,
        message: "Draf barang masuk ini sudah dikonfirmasi sebelumnya.",
      });
    }

    invalidateRegionsCache();

    return NextResponse.json({
      success: true,
      message: `${items.length} item berhasil disimpan ke stok resmi dan HPP dihitung ulang.`,
      results: txResult.results,
      updatedProducts: txResult.updatedProducts,
      createdBatches: txResult.createdBatches,
    });
  } catch (err) {
    console.error("POST /api/intake/confirm error:", err);
    return NextResponse.json(
      { error: "Gagal mengonfirmasi barang masuk." },
      { status: 500 }
    );
  }
}
