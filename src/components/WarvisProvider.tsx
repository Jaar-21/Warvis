"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import type { CurrentUser } from "@/lib/auth";

export interface WarvisProduct {
  id: string;
  name: string;
  brand: string | null;
  sku: string;
  barcode: string | null;
  category: string;
  unit: string;
  packSize: number;
  sellPrice: number;
  hpp: number;
  totalStock: number;
  minStock: number;
  soldLast7d: number;
  active: boolean;
}

export interface WarvisBatch {
  id: string;
  productId: string;
  batchCode: string;
  barcodeItem: string | null;
  qty: number;
  receivedAt: string;
  expiryDate: string | null;
  buyPrice: number;
  promoPrice: number | null;
  promoLabel: string | null;
  rackLocation: string | null;
  status: string;
}

export interface WarvisPendingAction {
  id: string;
  gate: string;
  title: string;
  summary: string;
  reason: string;
  payloadJson: string;
  status: string;
  createdByAgent: string;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
}

export interface WarvisTransaction {
  id: string;
  receiptNo: string;
  createdAt: string;
  total: number;
  discountTotal: number;
  paymentMethod: string;
  paidAmount: number;
  changeAmount: number;
  cashierName: string;
  status: string;
}

export interface WarvisTransactionItem {
  id: string;
  transactionId: string;
  productId: string;
  productName: string;
  qty: number;
  unitPrice: number;
  promoApplied: boolean;
  subtotal: number;
}

export interface WarvisMovement {
  id: string;
  productId: string;
  productName: string;
  batchId: string | null;
  type: string;
  qty: number;
  reason: string;
  actor: string;
  status: string;
  createdAt: string;
}

export interface WarvisRegionalPrice {
  id: string;
  regionId: string;
  regionName: string;
  commodity: string;
  unit: string;
  price: number;
  priceDate: string;
  source: string;
}

export interface WarvisRegion {
  id: string;
  name: string;
  province: string;
  isHomeRegion: boolean;
  pihpsAvailable: boolean;
}

export interface WarvisIntakeDraft {
  id: string;
  supplierName: string | null;
  photoUrl: string | null;
  receiptPhotoUrl: string | null;
  avgConfidence: number;
  status: string;
  createdAt: string;
}

export interface WarvisIntakeItem {
  id: string;
  draftId: string;
  matchedProductId: string | null;
  rawName: string;
  brand: string | null;
  unit: string;
  qtyPhoto: number;
  qtyReceipt: number;
  buyPrice: number;
  sellPrice: number;
  expiryDate: string | null;
  batchCode: string | null;
  confidence: number;
  poStatus: string;
}

export interface WarvisAuditLog {
  id: string;
  action: string;
  actor: string;
  createdAt: string;
  beforeJson: string | null;
  afterJson: string | null;
  decision: string;
}

export interface WarvisSettings {
  id: string;
  storeName: string;
  ownerName: string;
  province: string;
  homeRegion: string;
  compareRegionsJson: string;
  minMarginPct: number;
  syncToken: string;
  phoneDeviceName: string;
  phoneDeviceStatus: string;
  devicesJson: string;
  notificationEmail: string;
  emailAlertsEnabled: boolean;
}

export interface WarvisBootstrapData {
  products: WarvisProduct[];
  batches: WarvisBatch[];
  transactions: WarvisTransaction[];
  transactionItems: WarvisTransactionItem[];
  movements: WarvisMovement[];
  intakeDrafts: WarvisIntakeDraft[];
  intakeItems: WarvisIntakeItem[];
  regions: WarvisRegion[];
  regionalPrices: WarvisRegionalPrice[];
  pendingActions: WarvisPendingAction[];
  auditLog: WarvisAuditLog[];
  settings: WarvisSettings | null;
}

interface WarvisContextValue {
  user: CurrentUser;
  data: WarvisBootstrapData;
  loading: boolean;
  error: string | null;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  refresh: () => Promise<void>;
  toast: { message: string; type: "success" | "error" | "info" } | null;
  showToast: (message: string, type?: "success" | "error" | "info") => void;
}

const emptyData: WarvisBootstrapData = {
  products: [],
  batches: [],
  transactions: [],
  transactionItems: [],
  movements: [],
  intakeDrafts: [],
  intakeItems: [],
  regions: [],
  regionalPrices: [],
  pendingActions: [],
  auditLog: [],
  settings: null,
};

const WarvisContext = createContext<WarvisContextValue | null>(null);

export function WarvisProvider({
  children,
  currentUser,
}: {
  children: React.ReactNode;
  currentUser: CurrentUser;
}) {
  const [data, setData] = useState<WarvisBootstrapData>(emptyData);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);

  const showToast = useCallback((message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3600);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/bootstrap", { cache: "no-store" });
      if (!res.ok) throw new Error("Gagal memuat data dari server.");
      const json = await res.json();
      setData(json);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan jaringan.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <WarvisContext.Provider value={{ user: currentUser, data, loading, error, searchQuery, setSearchQuery, refresh, toast, showToast }}>
      {children}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 border-2 border-light-primary px-4 py-3 rounded-md pixel-shadow font-label text-label-md ${
            toast.type === "error"
              ? "bg-light-error-container text-light-on-error-container"
              : toast.type === "info"
              ? "bg-light-secondary-container text-light-on-secondary-container"
              : "bg-success-container text-on-success-container"
          }`}
        >
          <span className="material-symbols-outlined text-[18px]">
            {toast.type === "error" ? "error" : toast.type === "info" ? "info" : "check_circle"}
          </span>
          <span>{toast.message}</span>
        </div>
      )}
    </WarvisContext.Provider>
  );
}

export function useWarvis() {
  const ctx = useContext(WarvisContext);
  if (!ctx) {
    throw new Error("useWarvis harus dipakai di dalam WarvisProvider");
  }
  return ctx;
}
