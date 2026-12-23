export interface MatchableProduct {
  id: string;
  name: string;
  unit: string;
  barcode?: string | null;
  sku?: string | null;
}

export interface ReconcileStoreProduct extends MatchableProduct {
  brand?: string | null;
  hpp: number;
  sellPrice: number;
}

export interface ExistingPhotoItem {
  id: string;
  matchedProductId: string | null;
  rawName: string;
  brand: string | null;
  unit: string;
  qtyPhoto: number;
  buyPrice: number;
  sellPrice: number;
  expiryDate: string | null;
  batchCode: string | null;
  confidence: number;
}

export interface ExtractedReceiptItem {
  rawName: string;
  brand?: string;
  unit?: string;
  qty: number;
  buyPrice: number;
  expiryDate?: string | null;
  batchCode?: string | null;
  confidence: number;
}

export interface ReconciledIntakeRow {
  id: string;
  storeId: string;
  draftId: string;
  matchedProductId: string | null;
  rawName: string;
  brand: string;
  unit: string;
  qtyPhoto: number;
  qtyReceipt: number;
  buyPrice: number;
  sellPrice: number;
  expiryDate: string | null;
  batchCode: string | null;
  confidence: number;
  poStatus:
    | "cocok"
    | "selisih_jumlah"
    | "harga_naik"
    | "barang_baru"
    | "belum_difoto";
}

export function normalizeIntakeText(s: string): string {
  return s
    .toLowerCase()
    .replace(/\btelor\b/g, "telur")
    .replace(/\bindomie\b/g, "mi")
    .replace(/\bmie\b/g, "mi")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeIntakeUnit(u: string): string {
  const x = u.toLowerCase().trim();
  if (["liter", "ltr", "l"].includes(x)) return "ltr";
  if (["botol", "btl"].includes(x)) return "btl";
  if (["bungkus", "bks", "pcs"].includes(x)) return "bks";
  if (["kotak", "ktk"].includes(x)) return "ktk";
  if (["pouch", "pch"].includes(x)) return "pch";
  if (["dus", "karton", "box"].includes(x)) return "dus";
  return x;
}

export function matchStoreProduct<T extends MatchableProduct>(
  query: { rawName: string; unit?: string; barcode?: string | null },
  storeProducts: T[]
): T | null {
  const trimmedCode = query.barcode?.trim().toLowerCase();
  if (trimmedCode) {
    const exactCodeMatch = storeProducts.find(
      (p) =>
        (p.barcode && p.barcode.trim().toLowerCase() === trimmedCode) ||
        (p.sku && p.sku.trim().toLowerCase() === trimmedCode)
    );
    if (exactCodeMatch) return exactCodeMatch;
  }

  const normName = normalizeIntakeText(query.rawName);
  if (!normName) return null;
  const firstWord = normName.split(" ")[0];
  const hasUnit = Boolean(query.unit && query.unit.trim().length > 0);
  const normUnit = hasUnit ? normalizeIntakeUnit(query.unit!) : "";

  return (
    storeProducts.find((p) => {
      const pName = normalizeIntakeText(p.name);
      const nameMatch =
        pName.includes(normName) ||
        normName.includes(pName.split(" ")[0]) ||
        (firstWord.length >= 3 && pName.includes(firstWord));
      if (!nameMatch) return false;
      if (hasUnit) return normalizeIntakeUnit(p.unit) === normUnit;
      return true;
    }) ?? null
  );
}

const MATCH_STOP_WORDS = new Set([
  "1",
  "2",
  "kg",
  "gr",
  "g",
  "ltr",
  "l",
  "ml",
  "pcs",
  "bks",
  "btl",
  "ktk",
  "pch",
]);

function isSamePhotoReceiptName(nameA: string, nameB: string): boolean {
  const a = normalizeIntakeText(nameA);
  const b = normalizeIntakeText(nameB);
  if (!a || !b) return false;
  if (a.includes(b) || b.includes(a)) return true;

  // Abaikan beda satuan volume vs kemasan (mis. "1 ltr" di kemasan vs "ktk" di nota)
  const wordsA = a.split(" ").filter((w) => w.length >= 2 && !MATCH_STOP_WORDS.has(w));
  const wordsB = b.split(" ").filter((w) => w.length >= 2 && !MATCH_STOP_WORDS.has(w));
  const shared = wordsA.filter((w) => wordsB.includes(w));
  return shared.length >= 2 || (wordsA.length === 1 && shared.length === 1);
}

export function reconcileIntakeItems(params: {
  existingPhotoItems: ExistingPhotoItem[];
  receiptItems: ExtractedReceiptItem[];
  storeProducts: ReconcileStoreProduct[];
  draftId: string;
  storeId: string;
  idPrefix?: string;
}): ReconciledIntakeRow[] {
  const {
    existingPhotoItems,
    receiptItems,
    storeProducts,
    draftId,
    storeId,
    idPrefix = `itm-${Date.now()}`,
  } = params;

  const usedPhotoIds = new Set<string>();
  const rows: ReconciledIntakeRow[] = [];

  for (let idx = 0; idx < receiptItems.length; idx++) {
    const receipt = receiptItems[idx];
    const receiptUnit = receipt.unit || "pcs";
    const matchedProduct = matchStoreProduct(
      { rawName: receipt.rawName, unit: receiptUnit },
      storeProducts
    );
    const normReceiptName = normalizeIntakeText(receipt.rawName);
    const normReceiptUnit = normalizeIntakeUnit(receiptUnit);

    const matchedPhoto = existingPhotoItems.find((photo) => {
      if (usedPhotoIds.has(photo.id)) return false;
      if (
        matchedProduct &&
        photo.matchedProductId &&
        photo.matchedProductId === matchedProduct.id
      ) {
        return true;
      }
      return (
        (normalizeIntakeText(photo.rawName) === normReceiptName &&
          normalizeIntakeUnit(photo.unit) === normReceiptUnit) ||
        isSamePhotoReceiptName(photo.rawName, receipt.rawName)
      );
    });

    if (matchedPhoto) {
      usedPhotoIds.add(matchedPhoto.id);
      const buyPrice =
        receipt.buyPrice > 0
          ? receipt.buyPrice
          : matchedPhoto.buyPrice || matchedProduct?.hpp || 0;
      const sellPrice =
        matchedProduct?.sellPrice ??
        (matchedPhoto.sellPrice || Math.round(buyPrice * 1.15));

      let poStatus: ReconciledIntakeRow["poStatus"];
      if (matchedPhoto.qtyPhoto !== receipt.qty) {
        poStatus = "selisih_jumlah";
      } else if (
        matchedProduct &&
        buyPrice > 0 &&
        matchedProduct.hpp > 0 &&
        buyPrice > matchedProduct.hpp
      ) {
        poStatus = "harga_naik";
      } else if (!matchedProduct) {
        poStatus = "barang_baru";
      } else {
        poStatus = "cocok";
      }

      rows.push({
        id: `${idPrefix}-${idx}`,
        storeId,
        draftId,
        matchedProductId: matchedProduct?.id ?? matchedPhoto.matchedProductId,
        rawName: receipt.rawName,
        brand:
          receipt.brand ||
          matchedPhoto.brand ||
          matchedProduct?.brand ||
          "Umum",
        unit: receiptUnit || matchedPhoto.unit || matchedProduct?.unit || "pcs",
        qtyPhoto: matchedPhoto.qtyPhoto,
        qtyReceipt: receipt.qty,
        buyPrice,
        sellPrice,
        expiryDate: receipt.expiryDate || matchedPhoto.expiryDate || null,
        batchCode: receipt.batchCode || matchedPhoto.batchCode || null,
        confidence: receipt.confidence,
        poStatus,
      });
    } else {
      const buyPrice =
        receipt.buyPrice > 0 ? receipt.buyPrice : matchedProduct?.hpp ?? 0;
      const sellPrice =
        matchedProduct?.sellPrice ?? Math.round(buyPrice * 1.15);

      let poStatus: ReconciledIntakeRow["poStatus"];
      if (existingPhotoItems.length > 0) {
        poStatus = "belum_difoto";
      } else if (!matchedProduct) {
        poStatus = "barang_baru";
      } else if (
        matchedProduct.hpp > 0 &&
        buyPrice > matchedProduct.hpp
      ) {
        poStatus = "harga_naik";
      } else {
        poStatus = "cocok";
      }

      rows.push({
        id: `${idPrefix}-${idx}`,
        storeId,
        draftId,
        matchedProductId: matchedProduct?.id ?? null,
        rawName: receipt.rawName,
        brand: receipt.brand || matchedProduct?.brand || "Umum",
        unit: receiptUnit || matchedProduct?.unit || "pcs",
        qtyPhoto: 0,
        qtyReceipt: receipt.qty,
        buyPrice,
        sellPrice,
        expiryDate: receipt.expiryDate || null,
        batchCode: receipt.batchCode || null,
        confidence: receipt.confidence,
        poStatus,
      });
    }
  }

  for (let i = 0; i < existingPhotoItems.length; i++) {
    const photo = existingPhotoItems[i];
    if (usedPhotoIds.has(photo.id)) continue;
    rows.push({
      id: `${idPrefix}-p-${i}`,
      storeId,
      draftId,
      matchedProductId: photo.matchedProductId,
      rawName: photo.rawName,
      brand: photo.brand || "Umum",
      unit: photo.unit,
      qtyPhoto: photo.qtyPhoto,
      qtyReceipt: 0,
      buyPrice: photo.buyPrice,
      sellPrice: photo.sellPrice,
      expiryDate: photo.expiryDate,
      batchCode: photo.batchCode,
      confidence: photo.confidence,
      poStatus: "selisih_jumlah",
    });
  }

  return rows;
}
