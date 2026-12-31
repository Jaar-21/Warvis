"use client";

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import type { CurrentUser } from "@/lib/auth";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { WarvisLoadingStatus } from "@/components/WarvisLoadingStatus";
import { fetchWithTimeout } from "@/lib/utils";

export interface AssistantTimelineStep {
  agent: string;
  tool: string;
  status: string;
  detail: string;
}

export interface AssistantChatMessage {
  role: "user" | "assistant";
  content: string;
  timeline?: AssistantTimelineStep[];
  mode?: string;
  durationMs?: number;
}

const CHAT_STORAGE_KEY = "warvis-assistant-chat-v1";

function createWelcomeMessage(ownerName: string): AssistantChatMessage {
  return {
    role: "assistant",
    content: `Halo ${ownerName}! Saya asisten **Warvis**. Tanya kondisi toko, barang terlaris, cek EXP, atau minta dibuatkan rencana belanja sesuai modal, nanti usulannya masuk ke **Surat Antrean** dan baru jalan setelah kamu klik **Setujui**.`,
    timeline: [
      {
        agent: "Siap Membantu",
        tool: "ready",
        status: "selesai",
        detail: "Terhubung dengan data stok, penjualan, dan harga wilayah toko.",
      },
    ],
  };
}

function getThinkingStepsForQuery(query: string): string[] {
  const raw = query.trim();
  const q = raw.toLowerCase();
  const shortQ = raw.length > 42 ? `${raw.slice(0, 42)}...` : raw;

  if (/^(o+i+|wo+i+|ha+lo+|ha+i+|he+llo+|pa+gi+|sia+ng+|so+re+|ma+la+m+|te+s+|test|makasih|terima kasih|thanks|si+p+|o+k+e*)\b/.test(q)) {
    return [`Membaca pesan "${shortQ}"...`, "Menyiapkan balasan..."];
  }
  if (/siapa\s+(?:kamu|warvis|aku|saya)|nama\s+(?:kamu|saya)/.test(q)) {
    return ["Mengidentifikasi konteks pengguna & toko...", "Menyiapkan jawaban..."];
  }
  if (/untung|keuntungan|laba|profit|omzet|penjualan|pendapatan|bulan|tanggal|tgl|hari ini|minggu ini/.test(q)) {
    return [
      "Mengumpulkan data transaksi & HPP produk...",
      "Menghitung omzet dan estimasi keuntungan sesuai periode...",
      "Merangkum hasil analisis...",
    ];
  }
  if (/belanja|restock|modal|kulakan|budget|anggaran|rencana|\d+\s*hari|rp\.?\s*\d/.test(q)) {
    return [
      "Memeriksa saldo kas & batas belanja toko...",
      "Menghitung kebutuhan stok dari laju penjualan...",
      "Menyusun usulan belanja prioritas...",
    ];
  }
  if (/laris|terlaris|paling laku|favorit|terjual|laku/.test(q)) {
    return ["Membaca riwayat penjualan 7 hari terakhir...", "Mengurutkan produk paling laris..."];
  }
  if (/exp|expired|kedaluwarsa|kadaluarsa|promo|diskon|basi/.test(q)) {
    return ["Memeriksa tanggal kedaluwarsa tiap batch...", "Menghitung saran diskon aman margin..."];
  }
  if (/kritis|habis|menipis|sisa stok|stok sekarang|kurang/.test(q)) {
    return ["Mengecek sisa stok & kecepatan jual produk...", "Mengelompokkan stok prioritas..."];
  }
  if (/wilayah|daerah|provinsi|kabupaten|kota|harga pasar/.test(q)) {
    return ["Membandingkan harga toko dengan data acuan wilayah...", "Menyusun ringkasan selisih harga..."];
  }
  return [`Memahami pertanyaan "${shortQ}"...`, "Menganalisis data toko yang relevan...", "Menyusun jawaban..."];
}

function normalizeTimeline(json: {
  timeline?: AssistantTimelineStep[];
  thinkingSteps?: string[];
}): AssistantTimelineStep[] {
  if (Array.isArray(json.timeline) && json.timeline.length > 0) return json.timeline;
  if (Array.isArray(json.thinkingSteps) && json.thinkingSteps.length > 0) {
    return json.thinkingSteps.map((detail, i) => ({
      agent: `Langkah ${i + 1}`,
      tool: "assistant",
      status: "selesai",
      detail,
    }));
  }
  return [];
}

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
  paymentMethodsJson?: string;
  notificationEmail: string;
  emailAlertsEnabled: boolean;
  emailScheduleFreq?: "harian" | "senin_kamis" | "mingguan" | string;
  emailScheduleTime?: string;
  emailLastSentAt?: string | null;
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
  assistantMessages: AssistantChatMessage[];
  assistantLoading: boolean;
  assistantActiveSteps: string[];
  assistantElapsedMs: number;
  assistantThinkingIdx: number;
  sendAssistantMessage: (text: string) => Promise<void>;
  stopAssistantMessage: () => void;
  resetAssistantChat: () => void;
  updatePaymentMethodsLocal: (paymentMethodsJson: string) => void;
  updateSettingsLocal: (patch: Partial<WarvisSettings>) => void;
  updateProductLocal: (id: string, patch: Partial<WarvisProduct>) => void;
  addProductLocal: (product: WarvisProduct, batch?: WarvisBatch | null) => void;
  applyIntakeLocal: (updatedProducts: WarvisProduct[], createdBatches: WarvisBatch[]) => void;
  addPendingActionLocal: (action: WarvisPendingAction) => void;
  applyCheckoutLocal: (
    allocations: Array<{ productId: string; batchId: string | null; qty: number; newBatchQty: number }>,
    trx: WarvisTransaction
  ) => void;
  removeProductLocal: (id: string) => void;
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
  initialData = null,
}: {
  children: React.ReactNode;
  currentUser: CurrentUser;
  initialData?: WarvisBootstrapData | null;
}) {
  const router = useRouter();
  const [data, setData] = useState<WarvisBootstrapData>(initialData ?? emptyData);
  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);

  const ownerName = data.settings?.ownerName || currentUser.name || "Pemilik Toko";
  const chatStorageKey = `${CHAT_STORAGE_KEY}:${ownerName.toLowerCase().trim()}`;
  const hasLoadedChatRef = useRef(false);
  const [assistantMessages, setAssistantMessages] = useState<AssistantChatMessage[]>(() => [
    createWelcomeMessage(ownerName),
  ]);
  const [assistantLoading, setAssistantLoading] = useState(false);
  const [assistantActiveSteps, setAssistantActiveSteps] = useState<string[]>([]);
  const [assistantElapsedMs, setAssistantElapsedMs] = useState(0);
  const [assistantThinkingIdx, setAssistantThinkingIdx] = useState(0);
  const assistantLoadingRef = useRef(false);
  const assistantAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(chatStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as AssistantChatMessage[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setAssistantMessages(parsed);
        }
      }
    } catch {
      // ignore storage errors
    } finally {
      hasLoadedChatRef.current = true;
    }
  }, [chatStorageKey]);

  useEffect(() => {
    if (!hasLoadedChatRef.current) return;
    try {
      window.localStorage.setItem(chatStorageKey, JSON.stringify(assistantMessages.slice(-50)));
    } catch {
      // ignore quota errors
    }
  }, [assistantMessages, chatStorageKey]);

  useEffect(() => {
    if (!assistantLoading) {
      setAssistantElapsedMs(0);
      setAssistantThinkingIdx(0);
      return;
    }
    const start = Date.now();
    const timer = window.setInterval(() => {
      const diff = Date.now() - start;
      setAssistantElapsedMs(diff);
      setAssistantThinkingIdx((prev) =>
        Math.min(
          Math.max(0, assistantActiveSteps.length - 1),
          Math.max(prev, Math.floor(diff / 900))
        )
      );
    }, 100);
    return () => window.clearInterval(timer);
  }, [assistantLoading, assistantActiveSteps.length]);

  const showToast = useCallback((message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3600);
  }, []);

  const refreshSeqRef = useRef(0);

  const refresh = useCallback(async () => {
    const reqId = ++refreshSeqRef.current;
    try {
      const res = await fetchWithTimeout(
        `/api/bootstrap?t=${Date.now()}`,
        {
          cache: "no-store",
          headers: { "Cache-Control": "no-cache" },
        },
        20_000
      );
      if (!res.ok) throw new Error("Gagal memuat data dari server.");
      const json = (await res.json()) as WarvisBootstrapData;
      if (reqId !== refreshSeqRef.current) return;
      setData(json);
      setError(null);
    } catch (e) {
      if (reqId !== refreshSeqRef.current) return;
      setError(e instanceof Error ? e.message : "Terjadi kesalahan jaringan.");
    } finally {
      if (reqId === refreshSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!initialData) {
      refresh();
    }
  }, [initialData, refresh]);

  const stopAssistantMessage = useCallback(() => {
    if (assistantAbortRef.current) {
      assistantAbortRef.current.abort("user_stopped");
      assistantAbortRef.current = null;
    }
    assistantLoadingRef.current = false;
    setAssistantLoading(false);
    setAssistantActiveSteps([]);
  }, []);

  const updatePaymentMethodsLocal = useCallback((paymentMethodsJson: string) => {
    setData((prev) => ({
      ...prev,
      settings: prev.settings ? { ...prev.settings, paymentMethodsJson } : prev.settings,
    }));
  }, []);

  const updateSettingsLocal = useCallback((patch: Partial<WarvisSettings>) => {
    setData((prev) => ({
      ...prev,
      settings: prev.settings ? { ...prev.settings, ...patch } : prev.settings,
    }));
  }, []);

  const updateProductLocal = useCallback((id: string, patch: Partial<WarvisProduct>) => {
    setData((prev) => ({
      ...prev,
      products: prev.products.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  }, []);

  const addProductLocal = useCallback((product: WarvisProduct, batch?: WarvisBatch | null) => {
    setData((prev) => ({
      ...prev,
      products: [...prev.products.filter((p) => p.id !== product.id), product],
      batches: batch ? [...prev.batches.filter((b) => b.id !== batch.id), batch] : prev.batches,
    }));
  }, []);

  const applyIntakeLocal = useCallback(
    (updatedProducts: WarvisProduct[], createdBatches: WarvisBatch[]) => {
      setData((prev) => {
        const nextProducts = [...prev.products];
        for (const prod of updatedProducts) {
          const idx = nextProducts.findIndex((p) => p.id === prod.id);
          if (idx >= 0) nextProducts[idx] = prod;
          else nextProducts.push(prod);
        }
        const existingBatchIds = new Set(createdBatches.map((b) => b.id));
        const nextBatches = [
          ...prev.batches.filter((b) => !existingBatchIds.has(b.id)),
          ...createdBatches,
        ];
        return { ...prev, products: nextProducts, batches: nextBatches };
      });
    },
    []
  );

  const addPendingActionLocal = useCallback((action: WarvisPendingAction) => {
    setData((prev) => ({
      ...prev,
      pendingActions: [
        action,
        ...prev.pendingActions.filter((a) => a.id !== action.id),
      ],
    }));
  }, []);

  const applyCheckoutLocal = useCallback(
    (
      allocations: Array<{ productId: string; batchId: string | null; qty: number; newBatchQty: number }>,
      trx: WarvisTransaction
    ) => {
      setData((prev) => {
        const qtyByProd = new Map<string, number>();
        const newQtyByBatch = new Map<string, number>();
        for (const a of allocations) {
          qtyByProd.set(a.productId, (qtyByProd.get(a.productId) ?? 0) + a.qty);
          if (a.batchId) newQtyByBatch.set(a.batchId, a.newBatchQty);
        }
        return {
          ...prev,
          products: prev.products.map((p) => {
            const sold = qtyByProd.get(p.id);
            if (!sold) return p;
            return {
              ...p,
              totalStock: Math.max(0, p.totalStock - sold),
              soldLast7d: p.soldLast7d + sold,
            };
          }),
          batches: prev.batches.map((b) => {
            const nextQty = newQtyByBatch.get(b.id);
            if (nextQty === undefined) return b;
            return { ...b, qty: nextQty, status: nextQty === 0 ? "habis" : b.status };
          }),
          transactions: [trx, ...prev.transactions],
        };
      });
    },
    []
  );

  const removeProductLocal = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      products: prev.products.filter((p) => p.id !== id),
      batches: prev.batches.filter((b) => b.productId !== id),
    }));
  }, []);

  const sendAssistantMessage = useCallback(
    async (text: string) => {
      const value = text.trim();
      if (!value || assistantLoadingRef.current) return;
      assistantLoadingRef.current = true;
      const controller = new AbortController();
      assistantAbortRef.current = controller;
      const timeoutId = window.setTimeout(() => controller.abort("timeout"), 25_000);

      setAssistantActiveSteps(getThinkingStepsForQuery(value));
      setAssistantMessages((prev) => [...prev, { role: "user", content: value }]);
      setAssistantLoading(true);
      const localStart = Date.now();
      try {
        const res = await fetch("/api/assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({ prompt: value }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Belum bisa menjalankan asisten");
        const replyMsg: AssistantChatMessage = {
          role: "assistant",
          content: json.reply,
          timeline: normalizeTimeline(json),
          mode: json.mode,
          durationMs: json.durationMs ?? Date.now() - localStart,
        };
        setAssistantMessages((prev) => [...prev, replyMsg]);
        // Hilangkan indikator processing seketika saat jawaban sudah tampil
        assistantLoadingRef.current = false;
        setAssistantLoading(false);
        setAssistantActiveSteps([]);
        if (assistantAbortRef.current === controller) {
          assistantAbortRef.current = null;
        }
        if (json.createdAction) {
          if (json.createdAction.id && json.createdAction.gate && json.createdAction.payloadJson !== undefined) {
            addPendingActionLocal(json.createdAction as WarvisPendingAction);
          }
          showToast("Usulan baru masuk ke Surat Antrean!", "success");
        } else if (json.settingsUpdated) {
          showToast("Pengaturan berhasil disimpan!", "success");
        } else if (window.location.pathname !== "/asisten") {
          showToast("Warvis selesai menjawab.", "info");
        }
        void refresh().then(() => {
          if (json.settingsUpdated) {
            router.refresh();
          }
        });
        if (json.navigateTo?.href) {
          showToast(`Membuka ${json.navigateTo.label}...`, "info");
          window.setTimeout(() => {
            router.push(json.navigateTo.href);
          }, 450);
        }
      } catch (e) {
        if (controller.signal.aborted) {
          if (controller.signal.reason === "timeout") {
            showToast("Asisten terlalu lama merespons, coba ulangi.", "error");
            setAssistantMessages((prev) => [
              ...prev,
              { role: "assistant", content: "Maaf, waktu respons habis. Silakan coba lagi." },
            ]);
          } else {
            setAssistantMessages((prev) => [
              ...prev,
              { role: "assistant", content: "_Jawaban dihentikan._" },
            ]);
          }
        } else {
          const errMsg = e instanceof Error ? e.message : "Gagal menghubungi asisten";
          showToast(errMsg, "error");
          setAssistantMessages((prev) => [
            ...prev,
            { role: "assistant", content: `Maaf, terjadi kendala: ${errMsg}` },
          ]);
        }
      } finally {
        window.clearTimeout(timeoutId);
        if (assistantAbortRef.current === controller) {
          assistantAbortRef.current = null;
        }
        assistantLoadingRef.current = false;
        setAssistantLoading(false);
        setAssistantActiveSteps([]);
      }
    },
    [addPendingActionLocal, refresh, router, showToast]
  );

  const resetAssistantChat = useCallback(() => {
    stopAssistantMessage();
    try {
      window.localStorage.removeItem(chatStorageKey);
    } catch {
      // ignore
    }
    setAssistantMessages([createWelcomeMessage(ownerName)]);
    showToast("Riwayat chat dibersihkan.", "info");
  }, [chatStorageKey, ownerName, showToast, stopAssistantMessage]);

  return (
    <WarvisContext.Provider
      value={{
        user: currentUser,
        data,
        loading,
        error,
        searchQuery,
        setSearchQuery,
        refresh,
        toast,
        showToast,
        assistantMessages,
        assistantLoading,
        assistantActiveSteps,
        assistantElapsedMs,
        assistantThinkingIdx,
        sendAssistantMessage,
        stopAssistantMessage,
        resetAssistantChat,
        updatePaymentMethodsLocal,
        updateSettingsLocal,
        updateProductLocal,
        addProductLocal,
        applyIntakeLocal,
        addPendingActionLocal,
        applyCheckoutLocal,
        removeProductLocal,
      }}
    >
      {children}
      {loading && !error && (
        <div className="pointer-events-none fixed left-1/2 top-3 z-[190] -translate-x-1/2 max-w-[calc(100vw-24px)]">
          <WarvisLoadingStatus variant="pill" />
        </div>
      )}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] lg:bottom-5 left-3 right-3 sm:left-auto sm:right-5 z-[120] flex items-center gap-2.5 border-2 border-[#00142F] px-4 py-3 rounded-sm shadow-[4px_4px_0_#00142F] font-headline text-[13px] font-extrabold ${
            toast.type === "error"
              ? "bg-[#FEE2E2] text-[#7F1D1D] dark:border-[#F87171] dark:bg-[#7F1D1D] dark:text-[#FECACA]"
              : toast.type === "info"
              ? "bg-[#FEF08A] text-[#00142F] dark:border-[#FACC15] dark:bg-[#713F12] dark:text-[#FEF08A]"
              : "bg-[#DCFCE7] text-[#14532D] dark:border-[#34D399] dark:bg-[#064E3B] dark:text-[#A7F3D0]"
          }`}
        >
          <MaterialIcon name={toast.type === "error" ? "error" : toast.type === "info" ? "info" : "check_circle"} className="material-symbols-outlined text-[18px]" />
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
