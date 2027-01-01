"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useWarvis, type WarvisBatch } from "@/components/WarvisProvider";
import { formatRupiah, daysUntil, formatDateId, fetchWithTimeout, downloadBlobFile } from "@/lib/utils";
import { Button, Card, EmptyState, Modal, PageHeader, StatusBadge } from "@/components/ui";
import { CartPanel, parsePaidAmount, type CartItem } from "./CartPanel";
import { parsePaymentMethodsJson } from "@/lib/payment-methods";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { compressImageForUpload, parseVisionApiResponse } from "@/lib/imageCompress";

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getSellableBatchesSorted(
  batches: WarvisBatch[],
  productId: string,
  preferredBatchCode?: string
): WarvisBatch[] {
  return batches
    .filter((b) => {
      if (b.productId !== productId || b.qty <= 0 || b.status === "tarik_rak") return false;
      const left = daysUntil(b.expiryDate);
      return left === null || left > 0;
    })
    .sort((a, b) => {
      if (preferredBatchCode) {
        if (a.batchCode === preferredBatchCode && b.batchCode !== preferredBatchCode) return -1;
        if (b.batchCode === preferredBatchCode && a.batchCode !== preferredBatchCode) return 1;
      }
      if (!a.expiryDate) return 1;
      if (!b.expiryDate) return -1;
      return a.expiryDate.localeCompare(b.expiryDate);
    });
}

function computeLinePricing(
  item: CartItem,
  sellPrice: number,
  batches: WarvisBatch[]
): { subtotal: number; savings: number } {
  const normalPrice = Math.round(sellPrice);
  const sellable = getSellableBatchesSorted(batches, item.productId, item.batchCode);
  if (sellable.length === 0) {
    const unit = Math.round(item.unitPrice);
    return { subtotal: item.qty * unit, savings: item.qty * Math.max(0, normalPrice - unit) };
  }
  let remaining = item.qty;
  let subtotal = 0;
  let savings = 0;
  for (const batch of sellable) {
    if (remaining <= 0) break;
    const take = Math.min(batch.qty, remaining);
    const promoRounded =
      typeof batch.promoPrice === "number" && batch.promoPrice > 0
        ? Math.round(batch.promoPrice)
        : null;
    const promoApplied =
      batch.status === "promo_aktif" && promoRounded !== null && promoRounded < normalPrice;
    const unitPrice = promoApplied && promoRounded !== null ? promoRounded : normalPrice;
    subtotal += take * unitPrice;
    if (promoApplied) savings += take * (normalPrice - unitPrice);
    remaining -= take;
  }
  if (remaining > 0) subtotal += remaining * normalPrice;
  return { subtotal, savings };
}

interface AiScanConfirmation {
  productId: string;
  name: string;
  unit: string;
  normalPrice: number;
  sellableQty: number;
  promoBatch: {
    batchCode: string;
    expiryDate: string | null;
    daysLeft: number | null;
    promoPrice: number;
    promoLabel: string;
    qty: number;
  } | null;
  normalBatch: {
    batchCode: string;
    expiryDate: string | null;
    daysLeft: number | null;
  } | null;
}

interface CompletedReceipt {
  receiptNo: string;
  createdAt: string;
  total: number;
  discountTotal: number;
  paymentMethod: string;
  paidAmount: number;
  changeAmount: number;
  items: Array<{
    productName: string;
    qty: number;
    normalPrice?: number;
    unitPrice: number;
    subtotal: number;
    promoApplied?: boolean;
  }>;
}

export default function KasirPage() {
  const { user, data, loading, error, refresh, showToast, applyCheckoutLocal } = useWarvis();
  const cartStorageKey = `warvis-kasir-cart:${user?.storeId || "default"}`;
  const [searchQuery, setSearchQuery] = useState("");
  const [category, setCategory] = useState("Semua");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartHydrated, setCartHydrated] = useState(false);
  const [cartVisible, setCartVisible] = useState(true);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<"tunai" | "qris" | "transfer">("tunai");
  const [paidInput, setPaidInput] = useState("");
  const paymentConfig = useMemo(
    () =>
      parsePaymentMethodsJson(
        data.settings?.paymentMethodsJson,
        data.settings?.ownerName || "Pemilik Toko"
      ),
    [data.settings?.paymentMethodsJson, data.settings?.ownerName]
  );
  const [selectedQrisId, setSelectedQrisId] = useState("");
  const [selectedBankId, setSelectedBankId] = useState("");
  const [transferRef, setTransferRef] = useState("");
  const [checkingOut, setCheckingOut] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [receipt, setReceipt] = useState<CompletedReceipt | null>(null);
  const [aiScan, setAiScan] = useState<AiScanConfirmation | null>(null);
  const [scanningPhoto, setScanningPhoto] = useState(false);
  const printFrameRef = useRef<HTMLIFrameElement | null>(null);
  const printCleanupTimerRef = useRef<number | null>(null);

  const cleanupPrintFrame = useCallback(() => {
    if (printCleanupTimerRef.current !== null) {
      window.clearTimeout(printCleanupTimerRef.current);
      printCleanupTimerRef.current = null;
    }
    if (printFrameRef.current) {
      printFrameRef.current.remove();
      printFrameRef.current = null;
    }
  }, []);

  useEffect(() => cleanupPrintFrame, [cleanupPrintFrame]);

  useEffect(() => {
    if (!receipt) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        cleanupPrintFrame();
        setReceipt(null);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [receipt, cleanupPrintFrame]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(cartStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          cart?: CartItem[];
          paymentMethod?: "tunai" | "qris" | "transfer";
        };
        if (Array.isArray(parsed.cart)) {
          setCart(parsed.cart);
        }
        if (
          parsed.paymentMethod === "tunai" ||
          parsed.paymentMethod === "qris" ||
          parsed.paymentMethod === "transfer"
        ) {
          setPaymentMethod(parsed.paymentMethod);
        }
      }
    } catch {
      // ignore storage errors
    } finally {
      setCartHydrated(true);
    }
  }, [cartStorageKey]);

  useEffect(() => {
    if (!cartHydrated) return;
    try {
      if (cart.length === 0) {
        window.localStorage.removeItem(cartStorageKey);
      } else {
        window.localStorage.setItem(
          cartStorageKey,
          JSON.stringify({ cart, paymentMethod })
        );
      }
    } catch {
      // ignore storage errors
    }
  }, [cart, paymentMethod, cartHydrated, cartStorageKey]);

  useEffect(() => {
    const desktopQuery = window.matchMedia("(min-width: 1024px)");
    const closeMobileCartOnDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) setMobileCartOpen(false);
    };

    desktopQuery.addEventListener("change", closeMobileCartOnDesktop);
    return () => desktopQuery.removeEventListener("change", closeMobileCartOnDesktop);
  }, []);

  const enrichedProducts = useMemo(() => {
    return data.products
      .filter((p) => p.active !== false)
      .map((p) => {
        const pBatches = data.batches.filter((b) => b.productId === p.id && b.qty > 0);
        const sellableBatches = getSellableBatchesSorted(data.batches, p.id);
        const sellableQty = sellableBatches.reduce((acc, b) => acc + b.qty, 0);
        const normalPrice = Math.round(p.sellPrice);

        // Only show promo_aktif (approved by owner) with real discount so checkout price always matches
        const activePromoBatch = sellableBatches.find(
          (b) =>
            b.status === "promo_aktif" &&
            typeof b.promoPrice === "number" &&
            b.promoPrice > 0 &&
            Math.round(b.promoPrice) < normalPrice
        );
        const normalBatch =
          sellableBatches.find((b) => b !== activePromoBatch) || null;
        const promoPriceRounded = activePromoBatch?.promoPrice
          ? Math.round(activePromoBatch.promoPrice)
          : null;
        const actualPromoPct =
          promoPriceRounded !== null && normalPrice > 0
            ? Math.max(0, Math.round(((normalPrice - promoPriceRounded) / normalPrice) * 100))
            : 0;
        const computedPromoLabel = activePromoBatch
          ? activePromoBatch.promoLabel?.includes("%")
            ? `Promo -${actualPromoPct}%`
            : activePromoBatch.promoLabel || `Promo -${actualPromoPct}%`
          : null;
        const effectivePrice = promoPriceRounded ?? normalPrice;
        const expiredQty = Math.max(0, p.totalStock - sellableQty);
        const isLocked = p.totalStock > 0 && sellableQty === 0;

        return {
          ...p,
          sellPrice: normalPrice,
          sellableQty,
          expiredQty,
          earliestExp: sellableBatches[0]?.expiryDate ?? pBatches[0]?.expiryDate ?? null,
          effectivePrice,
          hasPromo: !!activePromoBatch,
          promoLabel: computedPromoLabel,
          promoBatch:
            activePromoBatch && promoPriceRounded !== null
              ? {
                  batchCode: activePromoBatch.batchCode,
                  expiryDate: activePromoBatch.expiryDate,
                  daysLeft: daysUntil(activePromoBatch.expiryDate),
                  promoPrice: promoPriceRounded,
                  promoLabel: computedPromoLabel || "Diskon EXP Dekat",
                  qty: activePromoBatch.qty,
                }
              : null,
          normalBatch: normalBatch
            ? {
                batchCode: normalBatch.batchCode,
                expiryDate: normalBatch.expiryDate,
                daysLeft: daysUntil(normalBatch.expiryDate),
              }
            : null,
          isLocked,
        };
      });
  }, [data.products, data.batches]);

  // Derive live-reconciled cart from active products & batches (zero cascading renders, exact match with server)
  const effectiveCart = useMemo(() => {
    if (!cartHydrated || loading || cart.length === 0) return cart;
    const nextCart: CartItem[] = [];
    for (const item of cart) {
      const prod = enrichedProducts.find((p) => p.id === item.productId);
      if (!prod || prod.isLocked || prod.sellableQty <= 0) continue;
      const nextQty = Math.min(item.qty, prod.sellableQty);
      const sellable = getSellableBatchesSorted(data.batches, prod.id, item.batchCode);
      const primaryBatch = sellable[0];
      const promoRounded =
        primaryBatch &&
        primaryBatch.status === "promo_aktif" &&
        typeof primaryBatch.promoPrice === "number" &&
        primaryBatch.promoPrice > 0 &&
        Math.round(primaryBatch.promoPrice) < prod.sellPrice
          ? Math.round(primaryBatch.promoPrice)
          : null;
      const nextUnitPrice = promoRounded ?? prod.sellPrice;
      const nextPromoApplied = promoRounded !== null;
      const nextBatchCode = primaryBatch?.batchCode;
      if (
        nextQty !== item.qty ||
        prod.sellableQty !== item.maxQty ||
        prod.sellPrice !== item.normalPrice ||
        nextUnitPrice !== item.unitPrice ||
        nextPromoApplied !== item.promoApplied ||
        nextBatchCode !== item.batchCode
      ) {
        nextCart.push({
          ...item,
          qty: nextQty,
          maxQty: prod.sellableQty,
          normalPrice: prod.sellPrice,
          unitPrice: nextUnitPrice,
          promoApplied: nextPromoApplied,
          batchCode: nextBatchCode,
        });
      } else {
        nextCart.push(item);
      }
    }
    return nextCart;
  }, [cartHydrated, loading, enrichedProducts, data.batches, cart]);

  const filteredProducts = enrichedProducts.filter((p) => {
    const matchSearch =
      !searchQuery ||
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.sku.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.barcode && p.barcode.includes(searchQuery));
    if (!matchSearch) return false;
    if (category === "Semua") return true;
    if (category === "Promo") return p.hasPromo;
    return p.category.toLowerCase().includes(category.toLowerCase());
  });

  const lastVoiceProductIdRef = React.useRef<string>("");

  // Handle AI Voice Command actions (e.g. add product + qty + paymentMethod)
  useEffect(() => {
    const applyVoiceAction = (payload: {
      type?: string;
      command?: string;
      productQuery?: string;
      useLastProduct?: boolean;
      qty?: number;
      paidAmount?: number;
      paymentMethod?: "tunai" | "qris" | "transfer" | "";
    }) => {
      if (!payload || payload.type !== "kasir") return;
      if (payload.command === "clear") {
        setCart([]);
        showToast("Keranjang dikosongkan.", "info");
        return;
      }
      if (payload.command === "set_paid" && payload.paidAmount) {
        setPaymentMethod("tunai");
        setPaidInput(String(payload.paidAmount));
        showToast(`Uang diterima diatur ke ${formatRupiah(payload.paidAmount)}.`, "info");
        return;
      }
      if (payload.command === "remove" && payload.productQuery) {
        const q = payload.productQuery.toLowerCase();
        const decQty = payload.qty || 1;
        setCart((prev) =>
          prev
            .map((item) =>
              item.name.toLowerCase().includes(q)
                ? { ...item, qty: item.qty - decQty }
                : item
            )
            .filter((item) => item.qty > 0)
        );
        showToast(`Mengurangi ${payload.productQuery} dari keranjang.`, "info");
        return;
      }
      if (payload.command === "checkout") {
        setShowConfirmModal(true);
        return;
      }
      if (payload.paymentMethod) {
        setPaymentMethod(payload.paymentMethod);
      }
      if (payload.useLastProduct && !payload.productQuery && lastVoiceProductIdRef.current) {
        const lastProd = enrichedProducts.find((p) => p.id === lastVoiceProductIdRef.current);
        if (lastProd) {
          const count = Math.min(payload.qty || 1, Math.max(1, lastProd.sellableQty));
          for (let i = 0; i < count; i++) {
            addToCartDirect(lastProd.id, false, lastProd.normalBatch?.batchCode);
          }
          showToast(`Suara AI: +${count} ${lastProd.name}`, "success");
          return;
        }
      }
      if (payload.productQuery && enrichedProducts.length > 0) {
        const tokens = payload.productQuery
          .toLowerCase()
          .split(/\s+/)
          .filter((t) => t.length >= 2);
        const scored = enrichedProducts
          .filter((p) => !p.isLocked && p.sellableQty > 0)
          .map((p) => {
            const name = p.name.toLowerCase();
            let score = name.includes(payload.productQuery!.toLowerCase()) ? 10 : 0;
            for (const tok of tokens) {
              if (name.includes(tok)) score += 2;
            }
            return { p, score };
          })
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score);

        const found = scored[0]?.p;
        if (found) {
          lastVoiceProductIdRef.current = found.id;
          const count = Math.min(payload.qty || 1, Math.max(1, found.sellableQty));
          for (let i = 0; i < count; i++) {
            addToCartDirect(found.id, false, found.normalBatch?.batchCode);
          }
          showToast(`Suara AI: +${count} ${found.name}`, "success");
        } else {
          showToast(`Produk "${payload.productQuery}" tidak ditemukan.`, "info");
        }
      }
    };

    try {
      const raw = window.sessionStorage.getItem("warvis-voice-action");
      if (raw && enrichedProducts.length > 0) {
        window.sessionStorage.removeItem("warvis-voice-action");
        applyVoiceAction(JSON.parse(raw));
      }
    } catch {
      // ignore
    }

    const onVoice = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      window.sessionStorage.removeItem("warvis-voice-action");
      applyVoiceAction(detail);
    };
    window.addEventListener("warvis-voice-action", onVoice);
    return () => window.removeEventListener("warvis-voice-action", onVoice);
  }, [enrichedProducts]);

  const addToCartDirect = (productId: string, usePromoPrice = false, explicitBatchCode?: string) => {
    const p = enrichedProducts.find((x) => x.id === productId);
    if (!p) return;
    if (p.isLocked || p.sellableQty <= 0) {
      showToast(`${p.name} terkunci karena batch lewat tanggal kedaluwarsa atau stok habis.`, "error");
      return;
    }

    const preferredCode =
      explicitBatchCode ||
      (usePromoPrice && p.promoBatch ? p.promoBatch.batchCode : p.normalBatch?.batchCode || p.promoBatch?.batchCode);
    const chosenIsPromo = !!(p.promoBatch && preferredCode === p.promoBatch.batchCode);
    const usePromo = chosenIsPromo;
    const price = chosenIsPromo && p.promoBatch ? p.promoBatch.promoPrice : p.sellPrice;
    const chosenBatchCode = preferredCode;

    setCart((prev) => {
      const existing = prev.find((i) => i.productId === p.id);
      if (existing) {
        if (existing.qty >= p.sellableQty) {
          showToast(`Stok layak jual maksimal ${p.sellableQty} ${p.unit}.`, "info");
          return prev;
        }
        return prev.map((i) =>
          i.productId === p.id
            ? {
                ...i,
                qty: i.qty + 1,
                unitPrice: price,
                promoApplied: usePromo,
                batchCode: chosenBatchCode,
              }
            : i
        );
      }
      return [
        ...prev,
        {
          productId: p.id,
          name: p.name,
          unit: p.unit,
          unitPrice: price,
          normalPrice: p.sellPrice,
          promoApplied: usePromo,
          batchCode: chosenBatchCode,
          qty: 1,
          maxQty: p.sellableQty,
        },
      ];
    });
    setCartVisible(true);
  };

  /** AI Scan / FEFO Smart Nudge at Cashier */
  const triggerAiScan = React.useCallback(
    (productId: string) => {
      const p = enrichedProducts.find((x) => x.id === productId);
      if (!p) return;
      setAiScan({
        productId: p.id,
        name: p.name,
        unit: p.unit,
        normalPrice: p.sellPrice,
        sellableQty: p.sellableQty,
        promoBatch: p.promoBatch,
        normalBatch: p.normalBatch,
      });
    },
    [enrichedProducts]
  );

  useEffect(() => {
    let active = true;
    const poll = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/scanner/events?mode=barcode&status=pending", {
          cache: "no-store",
        });
        if (!res.ok) return;
        const json = await res.json();
        const events = Array.isArray(json.events) ? json.events : [];
        if (events.length === 0 || !active) return;

        for (const ev of events) {
          await fetch("/api/scanner/events", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: ev.id }),
          });
        }
        const latest = events[0];
        const matchedProductId = latest?.payload?.matchedProductId
          ? String(latest.payload.matchedProductId)
          : null;
        const code = String(latest?.payload?.code || "");
        if (matchedProductId && enrichedProducts.some((p) => p.id === matchedProductId)) {
          triggerAiScan(matchedProductId);
          showToast("Barcode diterima dari HP Pemindai!", "success");
        } else {
          showToast(`Barcode ${code || "-"} belum terdaftar di produk toko.`, "info");
        }
      } catch {
        // abaikan error polling sementara
      }
    };

    const timer = window.setInterval(poll, 3000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [enrichedProducts, triggerAiScan, showToast]);

  const handleCashierPhotoScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setScanningPhoto(true);
    showToast("AI sedang membaca foto produk...", "info");
    try {
      const compressedFile = await compressImageForUpload(file);
      const formData = new FormData();
      formData.append("file", compressedFile);
      const res = await fetchWithTimeout(
        "/api/stock-out/extract",
        {
          method: "POST",
          body: formData,
        },
        30_000
      );
      const json = await parseVisionApiResponse<{
        matchedProductId?: string | null;
        productName?: string;
        rawName?: string;
      }>(res, "Gagal membaca foto produk.");
      if (json.matchedProductId) {
        triggerAiScan(String(json.matchedProductId));
        showToast(`Ketemu: ${json.productName}`, "success");
      } else {
        showToast(
          `AI melihat "${json.rawName || "produk"}", tapi belum cocok di katalog toko.`,
          "info"
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal memindai foto produk.", "error");
    } finally {
      setScanningPhoto(false);
    }
  };

  const updateQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((i) => {
          if (i.productId !== productId) return i;
          const next = i.qty + delta;
          if (next > i.maxQty) return i;
          return { ...i, qty: next };
        })
        .filter((i) => i.qty > 0)
    );
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  };

  const cartLineBreakdown = useMemo(() => {
    const map = new Map<string, { subtotal: number; savings: number }>();
    let total = 0;
    let savings = 0;
    for (const item of effectiveCart) {
      const prod = enrichedProducts.find((p) => p.id === item.productId);
      const res = computeLinePricing(item, prod?.sellPrice ?? item.normalPrice, data.batches);
      map.set(item.productId, res);
      total += res.subtotal;
      savings += res.savings;
    }
    return { map, total: Math.round(total), savings: Math.round(savings) };
  }, [effectiveCart, enrichedProducts, data.batches]);

  const subtotal = cartLineBreakdown.total;
  const totalSavings = cartLineBreakdown.savings;
  const paidNum = paymentMethod === "tunai" ? parsePaidAmount(paidInput) : subtotal;
  const changeAmount = Math.max(0, paidNum - subtotal);
  const isPaymentUnconfigured =
    (paymentMethod === "qris" && paymentConfig.qrisMethods.length === 0) ||
    (paymentMethod === "transfer" && paymentConfig.transferMethods.length === 0);

  const openConfirmation = () => {
    if (effectiveCart.length === 0 || checkingOut) return false;
    if (paymentMethod === "tunai" && paidNum < subtotal) {
      showToast(
        paidInput.trim()
          ? `Uang tunai (${formatRupiah(paidNum)}) kurang dari total belanja (${formatRupiah(subtotal)}).`
          : `Masukkan uang tunai atau klik Uang Pas (${formatRupiah(subtotal)}).`,
        "error"
      );
      return false;
    }
    if (paymentMethod === "qris" && paymentConfig.qrisMethods.length === 0) {
      showToast("Belum ada QRIS yang diatur. Tambahkan di menu Pengaturan.", "error");
      return false;
    }
    if (paymentMethod === "transfer" && paymentConfig.transferMethods.length === 0) {
      showToast("Belum ada rekening bank yang diatur. Tambahkan di menu Pengaturan.", "error");
      return false;
    }
    setShowConfirmModal(true);
    return true;
  };

  const handleCheckout = async () => {
    if (checkingOut || effectiveCart.length === 0) return;
    setCheckingOut(true);
    try {
      const res = await fetchWithTimeout(
        "/api/kasir/checkout",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            paymentMethod,
            paidAmount: Math.round(paidNum),
            items: effectiveCart.map((i) => ({
              productId: i.productId,
              qty: i.qty,
              preferredBatchCode: i.batchCode || undefined,
            })),
          }),
        },
        20_000
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memproses transaksi");
      setShowConfirmModal(false);
      setReceipt(json.transaction);
      setCart([]);
      setPaidInput("");
      setTransferRef("");
      applyCheckoutLocal(json.transaction.items || [], {
        id: json.transaction.id,
        receiptNo: json.transaction.receiptNo,
        createdAt: json.transaction.createdAt,
        total: json.transaction.total,
        discountTotal: json.transaction.discountTotal,
        paymentMethod: json.transaction.paymentMethod,
        paidAmount: json.transaction.paidAmount,
        changeAmount: json.transaction.changeAmount,
        cashierName: user.name,
        status: "selesai",
      });
      setCheckingOut(false);
      showToast(`Transaksi ${json.transaction.receiptNo} selesai!`, "success");
      void refresh();
    } catch (e) {
      setCheckingOut(false);
      showToast(e instanceof Error ? e.message : "Gagal checkout", "error");
    }
  };

  const handlePrintReceipt = useCallback(() => {
    if (!receipt) return;
    cleanupPrintFrame();
    const subtotalNormal = receipt.items.reduce(
      (sum, it) => sum + it.qty * Math.round(it.normalPrice ?? it.unitPrice),
      0
    );
    const discountTotal =
      receipt.discountTotal > 0
        ? Math.round(receipt.discountTotal)
        : Math.max(0, subtotalNormal - Math.round(receipt.total));
    const rows = receipt.items
      .map((it) => {
        const normal = Math.round(it.normalPrice ?? it.unitPrice);
        const showNormalNote = it.promoApplied && normal > it.unitPrice;
        return `<div style="display:flex;justify-content:space-between;margin:4px 0;gap:8px;"><div><strong>${escapeHtml(it.productName)}</strong><br/><small>${it.qty} × ${escapeHtml(formatRupiah(it.unitPrice))}${showNormalNote ? ` (normal ${escapeHtml(formatRupiah(normal))})` : ""}</small></div><strong>${escapeHtml(formatRupiah(it.subtotal))}</strong></div>`;
      })
      .join("");
    const html = `<!doctype html><html lang="id"><head><meta charset="utf-8"/><title>Struk ${escapeHtml(receipt.receiptNo)}</title><style>body{font-family:monospace;padding:16px;color:#00142F;font-size:12px;margin:0;}hr{border:none;border-top:1px dashed #64748b;margin:10px 0;}.row{display:flex;justify-content:space-between;margin:2px 0;}</style></head><body><h3 style="margin:0;">${escapeHtml(data.settings?.storeName || "Toko Warvis")}</h3><p style="margin:2px 0 8px;">${escapeHtml(receipt.receiptNo)} · ${escapeHtml(formatDateId(receipt.createdAt))}</p><hr/>${rows}<hr/><div class="row"><span>Subtotal Normal</span><span>${escapeHtml(formatRupiah(subtotalNormal))}</span></div>${discountTotal > 0 ? `<div class="row" style="color:#15803d;"><span>Diskon Promo</span><span>-${escapeHtml(formatRupiah(discountTotal))}</span></div>` : ""}<div class="row" style="font-weight:bold;font-size:14px;border-top:1px solid #00142F;padding-top:4px;margin-top:4px;"><span>TOTAL (${escapeHtml(receipt.paymentMethod.toUpperCase())})</span><span>${escapeHtml(formatRupiah(receipt.total))}</span></div><div class="row"><span>Dibayar</span><span>${escapeHtml(formatRupiah(receipt.paidAmount))}</span></div><div class="row" style="font-weight:bold;"><span>Kembalian</span><span>${escapeHtml(formatRupiah(receipt.changeAmount))}</span></div><p style="margin-top:16px;text-align:center;"><button onclick="window.print()" style="padding:8px 16px;font-family:monospace;font-weight:bold;cursor:pointer;">Cetak Struk</button></p></body></html>`;

    // Open in detached tab (noopener) on web, or save directly via Android bridge inside APK.
    try {
      const safeNo = receipt.receiptNo.replace(/[^A-Za-z0-9_-]/g, "-");
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const hasAndroidBridge = Boolean(
        (window as unknown as { WarvisAndroid?: { saveBase64File?: unknown } }).WarvisAndroid?.saveBase64File
      );
      if (hasAndroidBridge) {
        downloadBlobFile(blob, `struk-${safeNo}.html`);
        showToast(`Struk ${receipt.receiptNo} disimpan ke Downloads.`, "success");
        return;
      }
      const url = URL.createObjectURL(blob);
      const win = window.open(url, "_blank", "noopener,noreferrer");
      if (!win) {
        downloadBlobFile(blob, `struk-${safeNo}.html`);
        URL.revokeObjectURL(url);
        showToast(`Struk ${receipt.receiptNo} diunduh (pop-up diblokir).`, "success");
      } else {
        showToast(`Struk ${receipt.receiptNo} dibuka di tab baru siap cetak.`, "success");
        printCleanupTimerRef.current = window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
    } catch {
      cleanupPrintFrame();
      showToast("Gagal menyiapkan struk cetak.", "error");
    }
  }, [receipt, data.settings?.storeName, cleanupPrintFrame, showToast]);

  const hasSeparateNormalBatch =
    aiScan?.normalBatch &&
    aiScan?.promoBatch &&
    aiScan.normalBatch.batchCode !== aiScan.promoBatch.batchCode;

  return (
    <>
      <PageHeader
        title="Kasir Toko"
        actions={
          <div className="flex items-center gap-2">
            <label
              className={`min-h-10 shrink-0 inline-flex items-center justify-center gap-1.5 cursor-pointer px-3.5 py-1.5 bg-light-secondary-container text-light-on-secondary-container border-[1.5px] border-light-primary rounded-md font-label text-label-sm font-bold pixel-shadow-sm hover:bg-dark-secondary whitespace-nowrap focus-within:ring-2 focus-within:ring-light-secondary-container focus-within:ring-offset-2 ${
                scanningPhoto ? "opacity-50 pointer-events-none" : ""
              }`}
            >
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                disabled={scanningPhoto}
                className="hidden"
                onChange={handleCashierPhotoScan}
              />
              <MaterialIcon name="photo_camera" className="material-symbols-outlined text-[16px]" />
              <span>{scanningPhoto ? "Membaca..." : "Scan Barang"}</span>
            </label>
            <div className="hidden lg:block">
              <Button
                variant="secondary"
                onClick={() => setCartVisible((visible) => !visible)}
                aria-expanded={cartVisible}
                aria-controls="cashier-desktop-cart"
                className="min-h-10 py-1.5"
              >
                <MaterialIcon name={cartVisible ? "visibility_off" : "shopping_cart"} className="material-symbols-outlined text-[18px]" />
                {cartVisible ? "Tutup Keranjang" : "Keranjang"}
              </Button>
            </div>
          </div>
        }
      />

      {/* Warm FEFO Smart Nudge / Scan Confirmation */}
      {aiScan && (
        <div className="bg-white dark:!bg-[#111C35] text-light-on-surface border-[1.5px] border-light-primary rounded-md p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="px-1.5 py-0.5 bg-light-primary text-white font-mono text-[11px] font-bold rounded-sm">
                    {aiScan.promoBatch ? "SARAN HEMAT BUAT PEMBELI" : "KONFIRMASI BARANG"}
                  </span>
                  <h3 className="font-headline text-title-md font-bold text-light-primary mt-1.5">
                    {aiScan.name} · {formatRupiah(aiScan.normalPrice)}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setAiScan(null)}
                  className="min-h-9 px-2 text-light-on-surface-variant font-mono text-[12px] underline"
                >
                  Tutup
                </button>
              </div>

              {aiScan.promoBatch ? (
                <div className="p-3.5 bg-[#FEF9C3] dark:bg-amber-950/40 text-[#00142F] dark:text-amber-100 border-2 border-[#00142F] dark:border-amber-500 rounded-sm shadow-[3px_3px_0_#00142F] flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <StatusBadge variant="warning" className="border-warning">
                      ADA BATCH DISKON
                    </StatusBadge>
                    <span className="font-mono text-[12px] font-bold">
                      Sisa EXP {aiScan.promoBatch.daysLeft ?? "?"} hari
                    </span>
                  </div>
                  <p className="font-body text-[13px] leading-snug">
                    Masih ada batch <strong>{aiScan.promoBatch.batchCode}</strong> ({aiScan.promoBatch.qty} {aiScan.unit}) yang lagi <strong>{aiScan.promoBatch.promoLabel}</strong>.{" "}
                    {hasSeparateNormalBatch
                      ? "Kalau pembeli ambil stok yang lebih baru, boleh tawarkan yang ini dulu ya, lebih hemat!"
                      : "Langsung masukin pakai harga promo ini ya."}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="bg-white border-[1.5px] border-light-primary rounded-md p-2.5">
                      <p className="font-label text-[12px] text-light-on-surface-variant">Harga Normal</p>
                      <p className="font-headline text-[16px] font-bold text-light-primary line-through tabular-nums">
                        {formatRupiah(aiScan.normalPrice)}
                      </p>
                    </div>
                    <div className="bg-light-secondary-container border-[1.5px] border-light-primary rounded-md p-2.5">
                      <p className="font-label text-[12px] text-light-on-secondary-container">Harga Promo</p>
                      <p className="font-headline text-[16px] font-bold text-light-on-secondary-container tabular-nums">
                        {formatRupiah(aiScan.promoBatch.promoPrice)}
                      </p>
                    </div>
                  </div>
                  <div className={`grid grid-cols-1 ${hasSeparateNormalBatch ? "sm:grid-cols-2" : ""} gap-2`}>
                    <Button
                      variant="primary"
                      onClick={() => {
                        addToCartDirect(aiScan.productId, true, aiScan.promoBatch?.batchCode);
                        showToast(`Masuk keranjang pakai batch diskon ${aiScan.promoBatch?.batchCode}!`, "success");
                        setAiScan(null);
                      }}
                    >
                      Pakai yang Diskon ({formatRupiah(aiScan.promoBatch.promoPrice)})
                    </Button>
                    {hasSeparateNormalBatch && (
                      <Button
                        variant="secondary"
                        onClick={() => {
                          addToCartDirect(aiScan.productId, false, aiScan.normalBatch?.batchCode);
                          showToast(`Pakai stok baru ${aiScan.normalBatch?.batchCode} (harga normal).`, "info");
                          setAiScan(null);
                        }}
                      >
                        Pakai Stok Baru ({formatRupiah(aiScan.normalPrice)})
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-body text-[12px] text-light-on-surface-variant">
                    Belum ada batch promo untuk barang ini. Langsung masukkan ke keranjang?
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      addToCartDirect(aiScan.productId, false, aiScan.normalBatch?.batchCode);
                      setAiScan(null);
                    }}
                    className="min-h-9 px-3.5 py-1.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-label text-[12px] font-bold shadow-[2px_2px_0_#00142F] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                  >
                    Tambah ke Keranjang
                  </button>
                </div>
              )}
            </div>
          )}

      {/* Local Search + Category Filter (search first on mobile, horizontal scroll chips) */}
      <div className="flex flex-col sm:flex-row-reverse sm:items-center sm:justify-between gap-2.5 sm:gap-3">
        <div className="relative w-full sm:w-64 shrink-0">
          <MaterialIcon name="search" className="material-symbols-outlined absolute left-2.5 top-2.5 text-light-on-surface-variant text-[18px]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari barang, SKU, atau barcode..."
            className="w-full min-h-10 pl-9 pr-3 py-1.5 bg-white dark:!bg-[#111C35] text-[#00142F] dark:text-[#F8FAFC] placeholder:text-slate-400 border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] font-body text-[12px] focus:outline-none focus:ring-2 focus:ring-[#FDCC22]"
          />
        </div>
        <div className="flex flex-nowrap overflow-x-auto no-scrollbar gap-2 pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0">
          {["Semua", "Sembako", "Minuman", "Roti", "Promo"].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`shrink-0 cursor-pointer min-h-9 px-3.5 py-1.5 border-2 rounded-sm font-label text-[12px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDCC22] ${
                category === cat
                  ? "bg-[#00142F] text-white border-[#00142F] dark:!bg-[#FDCC22] dark:!text-[#00142F] dark:!border-[#FDCC22]"
                  : "bg-white dark:!bg-[#111C35] text-[#00142F] dark:text-[#E2E8F0] border-[#00142F] dark:border-slate-500 hover:bg-[#FEF9C3] dark:hover:bg-slate-800"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start pb-44 lg:pb-0">
        {/* Left 8 Columns: Catalog */}
        <div className={`${cartVisible ? "lg:col-span-8" : "lg:col-span-12"} order-2 lg:order-1 flex flex-col gap-5`}>
          {/* Product Grid */}
          {loading ? (
            <div className="grid grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-4" aria-busy="true" aria-label="Memuat daftar barang">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="bg-white dark:!bg-[#111C35] border-[1.5px] border-[#09111F]/20 dark:!border-[#334155] rounded-md p-3 sm:p-4 flex flex-col justify-between gap-3 sm:gap-4 animate-pulse"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="h-4 sm:h-5 w-2/3 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                    <div className="h-4 w-10 sm:w-14 bg-slate-200 dark:bg-slate-700 rounded-sm shrink-0" />
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                    <div className="h-5 sm:h-6 w-20 sm:w-24 bg-slate-300 dark:bg-slate-600 rounded-sm" />
                    <div className="h-9 w-full sm:w-24 bg-slate-200 dark:bg-slate-700 rounded-md" />
                  </div>
                </div>
              ))}
            </div>
          ) : error ? (
            <EmptyState
              icon="error"
              title="Gagal memuat daftar barang"
              description={error}
              action={<Button variant="secondary" onClick={() => void refresh()}>Coba lagi</Button>}
            />
          ) : enrichedProducts.length === 0 ? (
            <EmptyState
              icon="inventory_2"
              title="Belum ada barang aktif"
              description="Tambahkan barang di menu Inventaris supaya bisa dijual di kasir."
              action={
                <Link
                  href="/barang-stok"
                  className="inline-flex min-h-11 items-center justify-center px-4 py-2 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-label text-[12px] font-bold pixel-shadow-sm hover:bg-dark-secondary"
                >
                  Buka Inventaris
                </Link>
              }
            />
          ) : filteredProducts.length === 0 ? (
            <EmptyState
              icon="search_off"
              title="Barang tidak ditemukan"
              description="Coba kata kunci, SKU, barcode, atau kategori lain."
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearchQuery("");
                    setCategory("Semua");
                  }}
                >
                  Reset Filter
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-4">
              {filteredProducts.map((p) => {
                const inCartQty = effectiveCart
                  .filter((i) => i.productId === p.id)
                  .reduce((sum, i) => sum + i.qty, 0);
                return (
                <Card
                  padding="none"
                  key={p.id}
                  className={`p-3 sm:p-4 !bg-white dark:!bg-[#111C35] !border-[1.5px] !border-[#09111F]/25 dark:!border-[#334155] flex flex-col justify-between gap-2 sm:gap-3 ${
                    p.isLocked ? "opacity-75 bg-light-surface-container-low" : ""
                  }`}
                >
                  <div className="flex flex-col gap-1">
                    <div className="flex items-start justify-between gap-1.5">
                      <h2 className="font-headline text-[13px] sm:text-[15px] font-bold text-light-primary leading-snug line-clamp-2">
                        {p.name}
                      </h2>
                      {inCartQty > 0 && (
                        <span className="shrink-0 px-1.5 py-0.5 bg-[#FDCC22] text-[#00142F] border border-[#00142F] rounded-sm font-mono text-[10px] font-extrabold tabular-nums">
                          ×{inCartQty}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {p.isLocked ? (
                        <span className="shrink-0 px-1.5 py-0.5 bg-light-primary text-white font-mono text-[9px] sm:text-[10px] font-bold rounded-sm">
                          TERKUNCI EXP
                        </span>
                      ) : p.promoBatch ? (
                        <span className="shrink-0 px-1.5 py-0.5 bg-light-secondary-container text-light-on-secondary-container border border-light-primary font-mono text-[9px] sm:text-[10px] font-bold rounded-sm">
                          {p.promoLabel || "DISKON EXP"}
                        </span>
                      ) : (
                        <span className="font-mono text-[10px] sm:text-[11px] font-bold text-light-on-surface-variant tabular-nums">
                          {p.sellableQty} {p.unit}
                        </span>
                      )}
                      {!p.isLocked && p.expiredQty > 0 && (
                        <span className="font-mono text-[9px] font-bold text-[#B91C1C] dark:text-red-400 tabular-nums">
                          ({p.expiredQty} EXP)
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 pt-2 border-t border-light-outline-variant">
                    <div className="min-w-0">
                      {p.hasPromo && (
                        <p className="font-mono text-[10px] sm:text-[11px] line-through text-light-on-surface-variant tabular-nums leading-none">
                          {formatRupiah(p.sellPrice)}
                        </p>
                      )}
                      <p className="font-headline text-[15px] sm:text-[17px] font-bold text-light-primary tabular-nums truncate">
                        {formatRupiah(p.effectivePrice)}
                      </p>
                    </div>
                    <Button
                      variant="primary"
                      disabled={p.isLocked || p.sellableQty <= 0}
                      onClick={() =>
                        p.promoBatch ? triggerAiScan(p.id) : addToCartDirect(p.id, false, p.normalBatch?.batchCode)
                      }
                      className="w-full sm:w-auto min-h-9 px-2.5 sm:px-3.5 py-1.5 text-[11px] sm:text-[12px]"
                    >
                      {p.isLocked ? "Terkunci" : p.promoBatch ? "Pilih" : "+ Tambah"}
                    </Button>
                  </div>
                </Card>
                );
              })}
            </div>
          )}
        </div>

        {/* Right 4 Columns: Desktop Cart */}
        <div
          id="cashier-desktop-cart"
          className={
            cartVisible
              ? "hidden lg:col-span-4 lg:order-2 lg:flex lg:flex-col lg:sticky lg:top-16"
              : "hidden"
          }
        >
          {cartVisible &&
            (loading ? (
              <aside
                aria-busy="true"
                aria-label="Memuat keranjang belanja"
                className="w-full bg-white dark:!bg-[#111C35] border-2 border-[#09111F]/25 dark:!border-[#334155] rounded-md pixel-shadow overflow-hidden animate-pulse"
              >
                <div className="px-4 py-3 bg-[#00142F]/85 flex items-center justify-between">
                  <div className="h-5 w-36 bg-white/25 rounded-sm" />
                  <div className="h-5 w-7 bg-[#FDCC22]/60 rounded-sm" />
                </div>
                <div className="p-4 flex flex-col gap-3.5">
                  <div className="h-24 w-full bg-slate-200 dark:bg-slate-700/60 rounded-md" />
                  <div className="border-t-2 border-slate-200 dark:border-slate-700 pt-3 flex flex-col gap-3">
                    <div className="flex justify-between">
                      <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                      <div className="h-6 w-28 bg-slate-300 dark:bg-slate-600 rounded-sm" />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="h-11 bg-slate-300 dark:bg-slate-600 rounded-sm" />
                      <div className="h-11 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                      <div className="h-11 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                    </div>
                    <div className="h-11 w-full bg-slate-200 dark:bg-slate-700 rounded-sm" />
                    <div className="h-12 w-full bg-[#FDCC22]/50 rounded-md" />
                  </div>
                </div>
              </aside>
            ) : (
              <CartPanel
                panelId="cashier-desktop-cart-panel"
                storeName={data.settings?.storeName}
                ownerName={data.settings?.ownerName}
                qrisMethods={paymentConfig.qrisMethods}
                transferMethods={paymentConfig.transferMethods}
                selectedQrisId={selectedQrisId || paymentConfig.qrisMethods[0]?.id || ""}
                selectedBankId={selectedBankId || paymentConfig.transferMethods[0]?.id || ""}
                cart={effectiveCart}
                subtotal={subtotal}
                totalSavings={totalSavings}
                paymentMethod={paymentMethod}
                paidInput={paidInput}
                transferRef={transferRef}
                checkingOut={checkingOut}
                onQtyChange={updateQty}
                onRemove={removeFromCart}
                onPaymentMethodChange={setPaymentMethod}
                onPaidInputChange={setPaidInput}
                onSelectedQrisIdChange={setSelectedQrisId}
                onSelectedBankIdChange={setSelectedBankId}
                onTransferRefChange={setTransferRef}
                onOpenConfirmation={openConfirmation}
              />
            ))}
        </div>
      </div>

      <Modal
        open={mobileCartOpen}
        onClose={() => setMobileCartOpen(false)}
        title="Keranjang Belanja"
        description={`${effectiveCart.reduce((sum, item) => sum + item.qty, 0)} barang di keranjang`}
        overlayClassName="lg:hidden"
        className="sm:max-w-2xl"
      >
        <CartPanel
          panelId="cashier-mobile-cart-panel"
          showHeader={false}
          storeName={data.settings?.storeName}
          ownerName={data.settings?.ownerName}
          qrisMethods={paymentConfig.qrisMethods}
          transferMethods={paymentConfig.transferMethods}
          selectedQrisId={selectedQrisId || paymentConfig.qrisMethods[0]?.id || ""}
          selectedBankId={selectedBankId || paymentConfig.transferMethods[0]?.id || ""}
          cart={effectiveCart}
          subtotal={subtotal}
          totalSavings={totalSavings}
          paymentMethod={paymentMethod}
          paidInput={paidInput}
          transferRef={transferRef}
          checkingOut={checkingOut}
          onQtyChange={updateQty}
          onRemove={removeFromCart}
          onPaymentMethodChange={setPaymentMethod}
          onPaidInputChange={setPaidInput}
          onSelectedQrisIdChange={setSelectedQrisId}
          onSelectedBankIdChange={setSelectedBankId}
          onTransferRefChange={setTransferRef}
          onOpenConfirmation={() => {
            if (openConfirmation()) setMobileCartOpen(false);
          }}
        />
      </Modal>

      <div className="lg:hidden fixed bottom-[calc(4rem+env(safe-area-inset-bottom))] left-0 right-0 z-30 border-t-2 border-light-primary bg-light-surface-container-lowest px-3 py-2 shadow-[0_-2px_0_rgba(0,20,47,0.12)]">
        {isPaymentUnconfigured && (
          <p className="max-w-[1440px] mx-auto mb-1.5 font-body text-[11px] font-semibold text-light-error">
            {paymentMethod === "qris" ? "QRIS" : "Rekening bank"} belum diatur.{" "}
            <Link href="/pengaturan" className="underline font-bold">
              Atur di Pengaturan
            </Link>
          </p>
        )}
        <div className="flex items-center gap-3 max-w-[1440px] mx-auto">
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            aria-label="Buka keranjang belanja"
            aria-expanded={mobileCartOpen}
            aria-controls={mobileCartOpen ? "cashier-mobile-cart-panel" : undefined}
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md border-2 border-transparent py-0.5 text-left active:scale-[0.98] transition-transform cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDCC22]"
          >
            <span className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border-2 border-[#00142F] bg-[#FEF9C3] text-[#00142F]">
              <MaterialIcon name="shopping_cart" className="material-symbols-outlined text-[20px]" />
              {effectiveCart.length > 0 && (
                <span className="absolute -right-1.5 -top-1.5 min-w-5 h-5 px-1 inline-flex items-center justify-center rounded-sm border border-[#00142F] bg-[#00142F] text-[#FDCC22] font-mono text-[10px] font-extrabold tabular-nums">
                  {effectiveCart.reduce((sum, item) => sum + item.qty, 0)}
                </span>
              )}
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block font-label text-[10px] font-bold text-light-on-surface-variant">
                Lihat keranjang ▲
              </span>
              <span className="block font-headline text-[17px] font-extrabold text-light-primary tabular-nums truncate">
                {formatRupiah(subtotal)}
              </span>
            </span>
          </button>
          <Button
            variant="primary"
            disabled={effectiveCart.length === 0 || checkingOut || isPaymentUnconfigured}
            onClick={openConfirmation}
            className="shrink-0 min-w-28"
          >
            {checkingOut ? (
              <>
                <MaterialIcon name="progress_activity" className="material-symbols-outlined text-[16px] animate-spin" />
                <span>Memproses...</span>
              </>
            ) : (
              "Bayar"
            )}
          </Button>
        </div>
      </div>

      {/* Confirmation Modal BEFORE Committing Transaction */}
      <Modal
        open={showConfirmModal}
        onClose={() => {
          if (!checkingOut) setShowConfirmModal(false);
        }}
        title="Konfirmasi Transaksi"
        footer={
          <div className="grid grid-cols-2 gap-2.5">
            <Button
              variant="secondary"
              disabled={checkingOut}
              onClick={() => setShowConfirmModal(false)}
            >
              Periksa Lagi
            </Button>
            <Button variant="primary" disabled={checkingOut} onClick={handleCheckout}>
              {checkingOut ? (
                <>
                  <MaterialIcon name="progress_activity" className="material-symbols-outlined text-[16px] animate-spin" />
                  <span>Menyimpan...</span>
                </>
              ) : (
                "Ya, Selesaikan"
              )}
            </Button>
          </div>
        }
      >
        <div className="bg-[#F8FAFC] dark:bg-[#0B1120] text-[#00142F] dark:text-[#F8FAFC] border-2 border-[#00142F] dark:border-slate-500 rounded-md shadow-[2px_2px_0_#00142F] p-3 max-h-48 overflow-y-auto flex flex-col gap-2">
          {effectiveCart.map((it) => {
            const lineInfo = cartLineBreakdown.map.get(it.productId);
            const lineSubtotal = lineInfo?.subtotal ?? it.qty * it.unitPrice;
            const lineSavings = lineInfo?.savings ?? 0;
            const normalTotal = lineSubtotal + lineSavings;
            const discPct = normalTotal > 0 ? Math.round((lineSavings / normalTotal) * 100) : 0;
            return (
              <div key={it.productId} className="flex items-start justify-between gap-2 font-mono text-[12px] tabular-nums text-[#00142F] dark:text-[#F8FAFC]">
                <div className="min-w-0">
                  <span className="font-bold">
                    {it.name} × {it.qty}
                  </span>
                  {lineSavings > 0 && (
                    <span className="ml-1.5 inline-block px-1.5 py-0.5 bg-[#FDCC22] text-[#00142F] rounded-sm text-[10px] font-bold">
                      -{discPct}%
                    </span>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <span className="font-bold">{formatRupiah(lineSubtotal)}</span>
                  {lineSavings > 0 && (
                    <div className="text-[10px] text-emerald-700 dark:text-emerald-400">
                      hemat {formatRupiah(lineSavings)}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex flex-col gap-1 font-mono text-[12px] tabular-nums border-t-2 border-dashed border-light-primary pt-2 text-[#00142F] dark:text-[#F8FAFC]">
          {totalSavings > 0 && (
            <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-bold">
              <span>Hemat Diskon Promo</span>
              <span>-{formatRupiah(totalSavings)}</span>
            </div>
          )}
          <div className="flex justify-between text-[#00142F] dark:text-[#FDCC22] font-bold text-[14px]">
            <span>TOTAL ({paymentMethod.toUpperCase()})</span>
            <span>{formatRupiah(subtotal)}</span>
          </div>
          {paymentMethod === "tunai" ? (
            <>
              <div className="flex justify-between">
                <span>Uang Diterima</span>
                <span>{formatRupiah(paidNum)}</span>
              </div>
              <div className="flex justify-between text-success font-bold">
                <span>Kembalian</span>
                <span>{formatRupiah(changeAmount)}</span>
              </div>
            </>
          ) : paymentMethod === "qris" ? (
            <div className="flex justify-between text-light-on-surface-variant">
              <span>
                QRIS (
                {(
                  paymentConfig.qrisMethods.find((q) => q.id === selectedQrisId) ||
                  paymentConfig.qrisMethods[0]
                )?.name || "QRIS Toko"}
                )
              </span>
              <span className="font-bold text-success">Pastikan dana sudah masuk</span>
            </div>
          ) : (
            <>
              <div className="flex justify-between text-light-on-surface-variant">
                <span>Bank Tujuan</span>
                <span className="font-bold text-light-primary">
                  {(() => {
                    const bank =
                      paymentConfig.transferMethods.find((b) => b.id === selectedBankId) ||
                      paymentConfig.transferMethods[0];
                    return bank ? `${bank.bankName} (${bank.accountNumber})` : "Transfer Bank";
                  })()}
                </span>
              </div>
              {transferRef.trim() && (
                <div className="flex justify-between text-light-on-surface-variant">
                  <span>Referensi</span>
                  <span className="font-bold">{transferRef.trim()}</span>
                </div>
              )}
            </>
          )}
        </div>
      </Modal>

      {/* Thermal Receipt Modal */}
      {receipt && (() => {
        const receiptSubtotalNormal = receipt.items.reduce(
          (sum, it) => sum + it.qty * Math.round(it.normalPrice ?? it.unitPrice),
          0
        );
        const receiptDiscount =
          receipt.discountTotal > 0
            ? Math.round(receipt.discountTotal)
            : Math.max(0, receiptSubtotalNormal - Math.round(receipt.total));
        return (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Struk ${receipt.receiptNo}`}
          className="fixed inset-0 z-[100] bg-black/65 dark:bg-black/75 flex items-center justify-center p-4 print:static print:bg-transparent print:p-0"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              cleanupPrintFrame();
              setReceipt(null);
            }
          }}
        >
          <div className="bg-white border-2 border-light-primary rounded-md max-w-sm w-full max-h-[90vh] flex flex-col pixel-shadow-lg overflow-hidden print:max-h-none print:overflow-visible print:shadow-none">
            <div className="bg-light-primary text-white p-4 text-center border-b-4 border-light-secondary-container shrink-0">
              <div className="flex items-center justify-center gap-2">
                <img
                  src="/images/mascots/cashier.png"
                  alt="Warvis"
                  className="w-10 h-10 object-contain"
                />
                <div className="text-left leading-tight">
                  <p className="font-headline text-[17px] font-bold text-white">
                    {data.settings?.storeName || "Toko Berkah Jaya"}
                  </p>
                  <p className="font-mono text-[12px] text-light-on-primary-container">
                    {data.settings?.homeRegion || "Kab. Sleman"} • {data.settings?.province || "DI Yogyakarta"}
                  </p>
                </div>
              </div>
            </div>

            <div className="p-5 font-mono text-[12px] flex flex-col gap-3 flex-1 min-h-0 overflow-y-auto print:overflow-visible">
              <div className="border-b-2 border-dashed border-light-outline pb-2.5 flex justify-between text-[12px]">
                <div>
                  <p className="font-bold text-light-primary">{receipt.receiptNo}</p>
                  <p className="text-light-on-surface-variant">{formatDateId(receipt.createdAt)}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold uppercase">{receipt.paymentMethod}</p>
                  <p className="text-light-on-surface-variant">Kasir: {data.settings?.ownerName || "Pemilik Toko"}</p>
                </div>
              </div>

              <div className="border-b-2 border-dashed border-light-outline pb-2.5 flex flex-col gap-2">
                {receipt.items.map((it, idx) => {
                  const normalPrice = Math.round(it.normalPrice ?? it.unitPrice);
                  const showNormalCrossed = it.promoApplied && normalPrice > it.unitPrice;
                  return (
                    <div key={idx} className="flex justify-between gap-2 tabular-nums">
                      <div>
                        <p className="font-bold text-light-primary leading-tight">{it.productName}</p>
                        <p className="text-[12px] text-light-on-surface-variant">
                          {it.qty} × {formatRupiah(it.unitPrice)}{" "}
                          {showNormalCrossed && (
                            <span className="line-through text-[11px]">{formatRupiah(normalPrice)}</span>
                          )}{" "}
                          {it.promoApplied
                            ? `[PROMO -${normalPrice > 0 ? Math.max(0, Math.round(((normalPrice - it.unitPrice) / normalPrice) * 100)) : 0}%]`
                            : ""}
                        </p>
                      </div>
                      <span className="font-bold shrink-0">{formatRupiah(it.subtotal)}</span>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-col gap-1 tabular-nums">
                <div className="flex justify-between text-light-on-surface-variant">
                  <span>Subtotal Normal</span>
                  <span>{formatRupiah(receiptSubtotalNormal)}</span>
                </div>
                {receiptDiscount > 0 && (
                  <div className="flex justify-between text-success">
                    <span>Diskon Promo</span>
                    <span>-{formatRupiah(receiptDiscount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[15px] font-bold text-light-primary border-t border-light-primary pt-1">
                  <span>TOTAL</span>
                  <span>{formatRupiah(receipt.total)}</span>
                </div>
                <div className="flex justify-between text-light-on-surface-variant">
                  <span>Dibayar ({receipt.paymentMethod.toUpperCase()})</span>
                  <span>{formatRupiah(receipt.paidAmount)}</span>
                </div>
                <div className="flex justify-between font-bold text-success">
                  <span>Kembalian</span>
                  <span>{formatRupiah(receipt.changeAmount)}</span>
                </div>
              </div>

              <div className="pt-2 border-t-2 border-dashed border-light-outline text-center">
                <div className="inline-block !bg-white p-2 rounded-sm border border-slate-300">
                  <div className="mx-auto w-44 h-8 bg-[repeating-linear-gradient(90deg,#00142F_0px,#00142F_2px,transparent_2px,transparent_4px,#00142F_4px,#00142F_7px,transparent_7px,transparent_9px)]" />
                </div>
                <p className="text-[12px] text-light-on-surface-variant mt-1.5">
                  Terima kasih sudah belanja! Struk digital oleh <strong>WARVIS POS</strong>.
                </p>
              </div>
            </div>

            <div className="flex gap-2 px-5 py-3.5 bg-white border-t-2 border-light-primary shrink-0 print:hidden">
              <button
                type="button"
                onClick={handlePrintReceipt}
                className="flex-1 py-2 bg-light-primary text-white border-2 border-[#00142F] rounded-md font-label text-label-sm font-bold shadow-[2px_2px_0_#00142F] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
              >
                Cetak Struk
              </button>
              <button
                type="button"
                onClick={() => {
                  cleanupPrintFrame();
                  setReceipt(null);
                }}
                className="flex-1 py-2 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-md font-label text-label-sm font-bold shadow-[2px_2px_0_#00142F] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
        );
      })()}
    </>
  );
}
