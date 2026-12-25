import { z } from "zod";

export const checkoutSchema = z.object({
  paymentMethod: z.enum(["tunai", "qris", "transfer"]),
  paidAmount: z.number().int().min(0),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        qty: z.number().int().min(1).max(999),
      })
    )
    .min(1),
});

export const approveActionSchema = z.object({
  actionId: z.string().min(1),
  decision: z.enum(["disetujui", "ditolak"]),
  actor: z.string().default("Pak Budi"),
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  adjustedPayload: z.record(z.string(), z.unknown()).optional(),
});

export const stockOutSchema = z.object({
  productId: z.string().min(1),
  batchId: z.string().optional(),
  type: z.enum(["expired", "damaged", "lost", "return_supplier", "adjustment"]),
  qty: z.number().int().min(1).max(9999),
  reason: z.string().min(3).max(300),
  actor: z.string().default("Pak Budi"),
});

export const intakeConfirmSchema = z.object({
  draftId: z.string().min(1).optional(),
  manualEntry: z.boolean().optional(),
  originRegion: z.string().trim().max(120).optional(),
  supplierName: z.string().trim().max(120).optional(),
  items: z
    .array(
      z.object({
        id: z.string().optional(),
        matchedProductId: z.string().nullable().optional(),
        rawName: z.string().min(1),
        brand: z.string().optional(),
        unit: z.string().min(1),
        qtyReceipt: z.number().int().min(1),
        buyPrice: z.number().int().min(1),
        sellPrice: z.number().int().min(1),
        expiryDate: z.string().min(1, "Tanggal kedaluwarsa wajib diisi sebelum konfirmasi"),
      })
    )
    .min(1),
});

export const assistantPromptSchema = z.object({
  prompt: z.string().min(2).max(500),
  budgetLimit: z.number().int().min(50000).max(100000000).optional(),
  targetDays: z.number().int().min(1).max(30).optional(),
});

export const storeSettingsSchema = z.object({
  storeName: z.string().min(2).max(100),
  ownerName: z.string().min(2).max(100),
  homeRegion: z.string().min(2).max(100),
  minMarginPct: z.number().int().min(0).max(50),
  phoneDeviceName: z.string().min(2).max(100).optional(),
  phoneDeviceStatus: z.enum(["terhubung", "terputus"]).optional(),
});
