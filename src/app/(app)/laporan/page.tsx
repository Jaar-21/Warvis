"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useWarvis } from "@/components/WarvisProvider";
import { formatRupiah, formatDateId, formatDateTimeId } from "@/lib/utils";
import { Card, PageHeader, StatusBadge } from "@/components/ui";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

const STOCK_OUT_TYPE_LABELS: Record<string, string> = {
  expired: "Kedaluwarsa",
  damaged: "Rusak",
  lost: "Hilang",
  return_supplier: "Retur Supplier",
  adjustment: "Penyesuaian",
};

interface DetailModalState {
  title: string;
  subtitle: string;
  badge: string;
  trxId?: string;
  receiptPhotoUrl?: string | null;
  itemsTitle?: string;
  fields: Array<{ label: string; value: string }>;
  items?: Array<{ name: string; qty: string; price?: string; meta?: string }>;
}

export default function LaporanPage() {
  const { data, loading, error, refresh, showToast } = useWarvis();
  const [tab, setTab] = useState<"masuk" | "keluar" | "transaksi" | "audit">("masuk");
  const [masukFilter, setMasukFilter] = useState<"all" | "pembelian" | "stok_awal">("all");
  const [query, setQuery] = useState("");
  const [detail, setDetail] = useState<DetailModalState | null>(null);
  const [notaPreviewUrl, setNotaPreviewUrl] = useState<string | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const paramTab = new URLSearchParams(window.location.search).get("tab");
    if (
      paramTab === "masuk" ||
      paramTab === "keluar" ||
      paramTab === "transaksi" ||
      paramTab === "audit"
    ) {
      setTab(paramTab);
    }
  }, []);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExportMenuOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [exportMenuOpen]);

  useEffect(() => {
    if (!detail) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDetail(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [detail]);

  const q = query.trim().toLowerCase();
  const isInitialStock = (reason: string) => /stok awal/i.test(reason);
  const masukRows = data.movements.filter((m) => {
    if (!(m.type === "intake" || m.qty > 0)) return false;
    if (masukFilter === "stok_awal" && !isInitialStock(m.reason)) return false;
    if (masukFilter === "pembelian" && isInitialStock(m.reason)) return false;
    return !q || m.productName.toLowerCase().includes(q) || m.reason.toLowerCase().includes(q);
  });
  const keluarRows = data.movements.filter(
    (m) =>
      m.qty < 0 &&
      m.type !== "sale" &&
      (!q ||
        m.productName.toLowerCase().includes(q) ||
        m.reason.toLowerCase().includes(q) ||
        m.type.toLowerCase().includes(q))
  );
  const trxRows = data.transactions.filter(
    (t) =>
      !q || t.receiptNo.toLowerCase().includes(q) || t.paymentMethod.toLowerCase().includes(q)
  );
  const auditRows = data.auditLog.filter(
    (a) =>
      !q ||
      a.action.toLowerCase().includes(q) ||
      a.actor.toLowerCase().includes(q) ||
      a.decision.toLowerCase().includes(q)
  );

  const formatMasukReason = (raw: string) => {
    const cleaned = String(raw ?? "")
      .replace(/\s*\(Gerbang 2\)/gi, "")
      .replace(/^Konfirmasi Barang Masuk\s*(?:•|-)?\s*/i, "")
      .replace(/\s*[—-]\s*(?:drf|draft|manual)-[A-Za-z0-9_-]+/gi, "")
      .replace(/\s*\[Produk Baru\]/gi, "")
      .replace(/\s+/g, " ")
      .trim();
    return cleaned || "Pembelian masuk";
  };

  const getMasukDraftMeta = (m: typeof data.movements[number]) => {
    const draftIdMatch = m.reason.match(/(?:—|-)\s*((?:drf|draft|manual)-[A-Za-z0-9_-]+)/i);
    const matchedDraft = draftIdMatch?.[1]
      ? data.intakeDrafts.find((d) => d.id === draftIdMatch[1])
      : data.intakeDrafts.find((d) => m.reason.includes(d.id));
    const draftId = draftIdMatch?.[1] || matchedDraft?.id || null;
    const batchMovements = draftId
      ? data.movements.filter(
          (mv) => (mv.type === "intake" || mv.qty > 0) && mv.reason.includes(draftId)
        )
      : [];
    return { draftId, draft: matchedDraft, batchMovements };
  };

  const groupedMasukRows = (() => {
    const groups: Array<{
      key: string;
      rep: typeof data.movements[number];
      items: Array<typeof data.movements[number]>;
      totalQty: number;
      draft: typeof data.intakeDrafts[number] | undefined;
    }> = [];
    const byDraft = new Map<string, number>();

    for (const m of masukRows) {
      const { draftId, draft } = getMasukDraftMeta(m);
      if (draftId) {
        const idx = byDraft.get(draftId);
        if (idx !== undefined) {
          groups[idx].items.push(m);
          groups[idx].totalQty += m.qty;
          continue;
        }
        byDraft.set(draftId, groups.length);
        groups.push({
          key: `draft-${draftId}`,
          rep: m,
          items: [m],
          totalQty: m.qty,
          draft,
        });
      } else {
        groups.push({
          key: m.id,
          rep: m,
          items: [m],
          totalQty: m.qty,
          draft,
        });
      }
    }
    return groups;
  })();

  const openMasukDetail = (m: typeof data.movements[number]) => {
    const prod = data.products.find((p) => p.id === m.productId);
    const batch = data.batches.find((b) => b.id === m.batchId);
    const { draft, batchMovements } = getMasukDraftMeta(m);

    const draftItems = draft
      ? data.intakeItems.filter((it) => it.draftId === draft.id)
      : [];

    const groupedItems: Array<{ name: string; qty: string; price?: string; meta?: string }> =
      draftItems.length > 0
        ? draftItems.map((it) => ({
            name: it.rawName,
            qty: `${it.qtyReceipt || it.qtyPhoto} ${it.unit}`,
            price: formatRupiah((it.qtyReceipt || it.qtyPhoto) * it.buyPrice),
            meta: `Beli ${formatRupiah(it.buyPrice)} • EXP ${it.expiryDate ? formatDateId(it.expiryDate) : "-"}`,
          }))
        : batchMovements.map((mv) => {
            const p = data.products.find((x) => x.id === mv.productId);
            const b = data.batches.find((x) => x.id === mv.batchId);
            const unit = p?.unit || "unit";
            const unitPrice = b?.buyPrice ?? p?.hpp ?? 0;
            return {
              name: mv.productName,
              qty: `+${mv.qty} ${unit}`,
              price: unitPrice > 0 ? formatRupiah(mv.qty * unitPrice) : "-",
              meta: `Batch ${b?.batchCode || "-"} • EXP ${b?.expiryDate ? formatDateId(b.expiryDate) : "-"}`,
            };
          });

    setDetail({
      title:
        groupedItems.length > 1
          ? `${m.productName} (+${groupedItems.length - 1} lainnya)`
          : m.productName,
      subtitle: `Barang Masuk${draft?.supplierName ? ` • ${draft.supplierName}` : ""} • ${formatDateTimeId(m.createdAt)}`,
      badge: "BARANG MASUK",
      receiptPhotoUrl: draft?.receiptPhotoUrl || null,
      itemsTitle:
        groupedItems.length > 1
          ? `Seluruh Barang dalam 1x Input (${groupedItems.length} item)`
          : "Rincian Barang Masuk",
      items: groupedItems.length > 0 ? groupedItems : undefined,
      fields: [
        { label: "Jenis / Kategori", value: prod?.category || "Sembako Pokok" },
        { label: "Merek", value: prod?.brand || "Umum" },
        { label: "Jumlah Masuk", value: `+${m.qty} ${prod?.unit || "unit"}` },
        { label: "Harga Beli (Batch)", value: batch ? formatRupiah(batch.buyPrice) : prod ? formatRupiah(prod.hpp) : "-" },
        { label: "Kode Batch", value: batch?.batchCode || "-" },
        { label: "Tanggal EXP", value: batch?.expiryDate ? formatDateId(batch.expiryDate) : "Tidak tercantum" },
        { label: "Dikonfirmasi Oleh", value: m.actor },
        { label: "Keterangan", value: formatMasukReason(m.reason) },
      ],
    });
  };

  const openKeluarDetail = (m: typeof data.movements[number]) => {
    const prod = data.products.find((p) => p.id === m.productId);
    const batch = data.batches.find((b) => b.id === m.batchId);
    const typeLabel = STOCK_OUT_TYPE_LABELS[m.type] || m.type;
    setDetail({
      title: m.productName,
      subtitle: `Barang Keluar Non-Penjualan • ${formatDateId(m.createdAt)}`,
      badge: typeLabel.toUpperCase(),
      fields: [
        { label: "Jenis / Kategori", value: prod?.category || "-" },
        { label: "Merek", value: prod?.brand || "-" },
        { label: "Jumlah Keluar", value: `${m.qty} ${prod?.unit || "unit"}` },
        { label: "Kode Batch", value: batch?.batchCode || "-" },
        { label: "Tanggal EXP Batch", value: batch?.expiryDate ? formatDateId(batch.expiryDate) : "-" },
        { label: "Pelaku / Aktor", value: m.actor },
        { label: "Alasan Keluar", value: m.reason },
        { label: "Status", value: m.status.toUpperCase() },
      ],
    });
  };

  const formatAuditDiffSummary = (beforeJson: string | null, afterJson: string | null) => {
    try {
      const b = beforeJson ? (JSON.parse(beforeJson) as Record<string, unknown>) : null;
      const a = afterJson ? (JSON.parse(afterJson) as Record<string, unknown>) : null;
      if (b?.sellPrice !== undefined && a?.sellPrice !== undefined) {
        return `${formatRupiah(Number(b.sellPrice))} → ${formatRupiah(Number(a.sellPrice))}`;
      }
      if (b?.sellPrice !== undefined && a?.proposedSellPrice !== undefined) {
        return `Usulan ditolak: ${formatRupiah(Number(b.sellPrice))} → ${formatRupiah(Number(a.proposedSellPrice))}`;
      }
      if (a?.name && !b) {
        return `Baru: ${String(a.name)} (${formatRupiah(Number(a.sellPrice ?? 0))})`;
      }
      return null;
    } catch {
      return null;
    }
  };

  const openAuditDetail = (a: typeof data.auditLog[number]) => {
    const parseObj = (raw: string | null) => {
      if (!raw) return null;
      try {
        return JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return null;
      }
    };
    const before = parseObj(a.beforeJson);
    const after = parseObj(a.afterJson);
    const fields: Array<{ label: string; value: string }> = [
      { label: "Waktu", value: formatDateTimeId(a.createdAt) },
      { label: "Aktor", value: a.actor },
      { label: "Keputusan", value: a.decision },
    ];
    if (before && before.sellPrice !== undefined) {
      fields.push({ label: "Harga Lama", value: formatRupiah(Number(before.sellPrice)) });
    }
    if (after && after.sellPrice !== undefined) {
      fields.push({ label: "Harga Baru", value: formatRupiah(Number(after.sellPrice)) });
    }
    if (after && after.proposedSellPrice !== undefined) {
      fields.push({ label: "Harga Diusulkan", value: formatRupiah(Number(after.proposedSellPrice)) });
    }
    if (before && after && before.sellPrice === undefined) {
      fields.push({ label: "Sebelum", value: JSON.stringify(before).slice(0, 160) });
    }
    if (after && after.sellPrice === undefined && after.proposedSellPrice === undefined) {
      fields.push({ label: "Sesudah", value: JSON.stringify(after).slice(0, 160) });
    }
    setDetail({
      title: a.action,
      subtitle: `Audit Log • ${formatDateTimeId(a.createdAt)}`,
      badge: a.decision.toUpperCase(),
      fields,
    });
  };

  const trxSummary = (() => {
    const hppById = new Map(data.products.map((p) => [p.id, p.hpp]));
    const trxIds = new Set(trxRows.filter((t) => t.status !== "void").map((t) => t.id));
    const totalOmzet = trxRows
      .filter((t) => t.status !== "void")
      .reduce((s, t) => s + t.total, 0);
    const totalDiscount = trxRows
      .filter((t) => t.status !== "void")
      .reduce((s, t) => s + t.discountTotal, 0);
    const estGrossProfit = data.transactionItems.reduce((s, item) => {
      if (!trxIds.has(item.transactionId)) return s;
      return s + (item.unitPrice - (hppById.get(item.productId) ?? 0)) * item.qty;
    }, 0);
    return { totalOmzet, totalDiscount, estGrossProfit };
  })();

  const openTrxDetail = (t: typeof data.transactions[number]) => {
    const items = data.transactionItems.filter((ti) => ti.transactionId === t.id);
    setDetail({
      title: `Struk ${t.receiptNo}`,
      subtitle: `Transaksi Penjualan Pelanggan • ${formatDateId(t.createdAt)}`,
      badge: t.paymentMethod.toUpperCase(),
      trxId: t.id,
      fields: [
        { label: "Kasir", value: t.cashierName },
        { label: "Metode Pembayaran", value: t.paymentMethod.toUpperCase() },
        { label: "Total Belanja", value: formatRupiah(t.total) },
        { label: "Diskon Promo", value: formatRupiah(t.discountTotal) },
        { label: "Uang Dibayar", value: formatRupiah(t.paidAmount) },
        { label: "Kembalian", value: formatRupiah(t.changeAmount) },
      ],
      items: items.map((it) => {
        const prod = data.products.find((p) => p.id === it.productId);
        return {
          name: it.productName,
          qty: `${it.qty} ${prod?.unit || "pcs"}`,
          price: formatRupiah(it.subtotal),
          meta: `${prod?.category || "-"} • ${formatRupiah(it.unitPrice)}/unit${it.promoApplied ? " • PROMO" : ""}`,
        };
      }),
    });
  };

  const handleExportNota = (t: typeof data.transactions[number]) => {
    const items = data.transactionItems.filter((ti) => ti.transactionId === t.id);
    const esc = (v: string) =>
      v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const storeName = data.settings?.storeName || "Warvis Store";
    const province = data.settings?.province || "";

    const itemsHtml =
      items.length === 0
        ? `<div class="muted" style="text-align:center;padding:8px 0;">Detail item tidak tersedia.</div>`
        : items
            .map((it) => {
              const prod = data.products.find((p) => p.id === it.productId);
              const unit = prod?.unit || "pcs";
              return `
                <div class="item">
                  <div class="item-name">${esc(it.productName)}${it.promoApplied ? ' <span class="tag">PROMO</span>' : ""}</div>
                  <div class="row">
                    <span class="muted">${it.qty} ${esc(unit)} x ${esc(formatRupiah(it.unitPrice))}</span>
                    <span class="bold">${esc(formatRupiah(it.subtotal))}</span>
                  </div>
                </div>
              `;
            })
            .join("");

    const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Nota ${esc(t.receiptNo)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 16px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      color: #00142F;
      background: #fff;
    }
    .receipt {
      max-width: 320px;
      margin: 0 auto;
      border: 2px solid #00142F;
      padding: 14px;
    }
    .center { text-align: center; }
    .store { font-size: 15px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.04em; }
    .muted { color: #475569; font-size: 11px; }
    .bold { font-weight: 700; }
    .divider { border-top: 1px dashed #00142F; margin: 10px 0; }
    .row { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; font-size: 12px; line-height: 1.45; }
    .item { margin-bottom: 6px; }
    .item-name { font-size: 12px; font-weight: 700; }
    .tag { font-size: 9px; border: 1px solid #00142F; padding: 0 3px; font-weight: 800; }
    .total-row { font-size: 14px; font-weight: 800; }
    .footer { margin-top: 12px; text-align: center; font-size: 11px; }
    @media print {
      @page { margin: 6mm; }
      body { padding: 0; }
      .receipt { border: none; max-width: 100%; padding: 0; }
    }
  </style>
</head>
<body>
  <div class="receipt">
    <div class="center">
      <div class="store">${esc(storeName)}</div>
      ${province ? `<div class="muted">${esc(province)}</div>` : ""}
    </div>
    <div class="divider"></div>
    <div class="row"><span class="muted">No. Struk</span><span class="bold">${esc(t.receiptNo)}</span></div>
    <div class="row"><span class="muted">Tanggal</span><span>${esc(formatDateId(t.createdAt))}</span></div>
    <div class="row"><span class="muted">Kasir</span><span>${esc(t.cashierName)}</span></div>
    <div class="row"><span class="muted">Metode</span><span>${esc(t.paymentMethod.toUpperCase())}</span></div>
    <div class="divider"></div>
    ${itemsHtml}
    <div class="divider"></div>
    ${t.discountTotal > 0 ? `<div class="row"><span>Diskon Promo</span><span>-${esc(formatRupiah(t.discountTotal))}</span></div>` : ""}
    <div class="row total-row"><span>TOTAL</span><span>${esc(formatRupiah(t.total))}</span></div>
    <div class="row"><span>Dibayar</span><span>${esc(formatRupiah(t.paidAmount))}</span></div>
    <div class="row"><span>Kembalian</span><span>${esc(formatRupiah(t.changeAmount))}</span></div>
    <div class="divider"></div>
    <div class="footer">
      <div>Terima kasih sudah berbelanja!</div>
      <div class="muted">Dicetak ulang dari Laporan Warvis</div>
    </div>
  </div>
</body>
</html>`;
    const safeNo = t.receiptNo.replace(/[^A-Za-z0-9_-]/g, "-");
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `nota-${safeNo}.html`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    showToast(`Nota ${t.receiptNo} berhasil diunduh.`, "success");
  };

  const handleExportCsv = (overrideTab?: "masuk" | "keluar" | "transaksi" | "audit") => {
    const activeTab = overrideTab || tab;
    const titleMap = {
      masuk: "LAPORAN BARANG MASUK PRODUSEN",
      keluar: "LAPORAN BARANG KELUAR NON-PENJUALAN",
      transaksi: "LAPORAN RIWAYAT TRANSAKSI KASIR",
      audit: "LAPORAN AUDIT LOG & KEPUTUSAN",
    } as const;

    const storeName = data.settings?.storeName || "Toko Berkah Jaya";
    const ownerName = data.settings?.ownerName || "Pemilik Toko";
    const region = `${data.settings?.homeRegion || "-"}, ${data.settings?.province || "-"}`;
    const now = new Date();
    const exportedAt = formatDateId(now);
    const dateSlug = now.toISOString().slice(0, 10);

    let headers: string[] = [];
    let rows: Array<Array<string | number>> = [];
    let summaryRow: Array<string | number> = [];

    const cleanReason = (raw: string) =>
      String(raw ?? "")
        .replace(/\s*[—-]\s*manual-\d+/gi, "")
        .replace(/\s+/g, " ")
        .trim();

    if (activeTab === "transaksi") {
      headers = ["No", "Tanggal", "No. Struk", "Kasir", "Metode Bayar", "Diskon (Rp)", "Total Belanja (Rp)", "Status"];
      rows = trxRows.map((t, idx) => [
        idx + 1,
        formatDateId(t.createdAt),
        t.receiptNo,
        t.cashierName,
        t.paymentMethod.toUpperCase(),
        t.discountTotal,
        t.total,
        t.status.toUpperCase(),
      ]);
      const grandTotal = trxRows.reduce((s, t) => s + t.total, 0);
      const totalDiscount = trxRows.reduce((s, t) => s + t.discountTotal, 0);
      summaryRow = ["", "TOTAL", `${trxRows.length} Transaksi`, "", "", totalDiscount, grandTotal, ""];
    } else if (activeTab === "masuk") {
      headers = ["No", "Waktu", "Nama Barang", "Jumlah", "Satuan", "Petugas", "Keterangan", "Status"];
      rows = groupedMasukRows.map((g, idx) => {
        const prod = data.products.find((p) => p.id === g.rep.productId);
        const label =
          g.items.length > 1
            ? `${g.rep.productName} (+${g.items.length - 1} barang lain)`
            : g.rep.productName;
        return [
          idx + 1,
          formatDateTimeId(g.rep.createdAt),
          label,
          g.totalQty,
          g.items.length > 1 ? "item" : prod?.unit || "unit",
          g.rep.actor,
          formatMasukReason(g.rep.reason),
          g.rep.status.toUpperCase(),
        ];
      });
      const totalQty = groupedMasukRows.reduce((s, g) => s + g.totalQty, 0);
      summaryRow = ["", "TOTAL", `${groupedMasukRows.length} Input`, totalQty, "unit", "", "", ""];
    } else if (activeTab === "keluar") {
      headers = ["No", "Waktu", "Jenis", "Nama Barang", "Jumlah", "Satuan", "Petugas", "Alasan Keluar"];
      rows = keluarRows.map((m, idx) => {
        const prod = data.products.find((p) => p.id === m.productId);
        return [
          idx + 1,
          formatDateTimeId(m.createdAt),
          m.type.toUpperCase(),
          m.productName,
          Math.abs(m.qty),
          prod?.unit || "unit",
          m.actor,
          cleanReason(m.reason),
        ];
      });
      const totalQty = keluarRows.reduce((s, m) => s + Math.abs(m.qty), 0);
      summaryRow = ["", "TOTAL", "", `${keluarRows.length} Catatan`, totalQty, "unit", "", ""];
    } else {
      headers = ["No", "Tanggal", "Aksi", "Pelaku", "Keputusan"];
      rows = auditRows.map((a, idx) => [
        idx + 1,
        formatDateId(a.createdAt),
        a.action,
        a.actor,
        a.decision,
      ]);
      summaryRow = ["", "TOTAL", `${auditRows.length} Catatan Audit`, "", ""];
    }

    const escapeCell = (v: unknown) => {
      if (typeof v === "number" && Number.isFinite(v)) return String(v);
      const s = String(v ?? "");
      if (/[;"\r\n]/.test(s)) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };
    const reportLines: Array<Array<string | number>> = [
      ["WARVIS POS", titleMap[activeTab]],
      ["Nama Toko", storeName, "Pemilik", ownerName],
      ["Wilayah", region, "Tanggal Ekspor", exportedAt],
      ["Filter Pencarian", query.trim() || "Semua Data", "Jumlah Baris", rows.length],
      [],
      headers,
      ...rows,
      ...(rows.length > 0 ? [[], summaryRow] : []),
    ];

    const csv = "\uFEFF" + reportLines.map((r) => r.map(escapeCell).join(";")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `warvis-laporan-${activeTab}-${dateSlug}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Laporan CSV berhasil diekspor.", "success");
  };

  const handleExportExcel = (overrideTab?: "masuk" | "keluar" | "transaksi" | "audit") => {
    const activeTab = overrideTab || tab;
    const titleMap = {
      masuk: "LAPORAN BARANG MASUK PRODUSEN",
      keluar: "LAPORAN BARANG KELUAR NON-PENJUALAN",
      transaksi: "LAPORAN RIWAYAT TRANSAKSI KASIR",
      audit: "LAPORAN AUDIT LOG & KEPUTUSAN",
    } as const;

    const storeName = data.settings?.storeName || "Toko Berkah Jaya";
    const ownerName = data.settings?.ownerName || "Pemilik Toko";
    const region = `${data.settings?.homeRegion || "-"}, ${data.settings?.province || "-"}`;
    const now = new Date();
    const exportedAt = formatDateId(now);
    const dateSlug = now.toISOString().slice(0, 10);

    const cleanReason = (raw: string) =>
      String(raw ?? "")
        .replace(/\s*[—-]\s*manual-\d+/gi, "")
        .replace(/\s+/g, " ")
        .trim();

    let headers: string[] = [];
    let rows: Array<Array<string | number>> = [];
    let summaryRow: Array<string | number> = [];

    if (activeTab === "transaksi") {
      headers = ["No", "Tanggal", "No. Struk", "Kasir", "Metode Bayar", "Diskon (Rp)", "Total Belanja (Rp)", "Status"];
      rows = trxRows.map((t, idx) => [
        idx + 1,
        formatDateId(t.createdAt),
        t.receiptNo,
        t.cashierName,
        t.paymentMethod.toUpperCase(),
        t.discountTotal,
        t.total,
        t.status.toUpperCase(),
      ]);
      const grandTotal = trxRows.reduce((s, t) => s + t.total, 0);
      const totalDiscount = trxRows.reduce((s, t) => s + t.discountTotal, 0);
      summaryRow = ["", "TOTAL", `${trxRows.length} Transaksi`, "", "", totalDiscount, grandTotal, ""];
    } else if (activeTab === "masuk") {
      headers = ["No", "Waktu", "Nama Barang", "Jumlah", "Satuan", "Petugas", "Keterangan", "Status"];
      rows = groupedMasukRows.map((g, idx) => {
        const prod = data.products.find((p) => p.id === g.rep.productId);
        const label =
          g.items.length > 1
            ? `${g.rep.productName} (+${g.items.length - 1} barang lain)`
            : g.rep.productName;
        return [
          idx + 1,
          formatDateTimeId(g.rep.createdAt),
          label,
          g.totalQty,
          g.items.length > 1 ? "item" : prod?.unit || "unit",
          g.rep.actor,
          formatMasukReason(g.rep.reason),
          g.rep.status.toUpperCase(),
        ];
      });
      const totalQty = groupedMasukRows.reduce((s, g) => s + g.totalQty, 0);
      summaryRow = ["", "TOTAL", `${groupedMasukRows.length} Input`, totalQty, "unit", "", "", ""];
    } else if (activeTab === "keluar") {
      headers = ["No", "Waktu", "Jenis", "Nama Barang", "Jumlah", "Satuan", "Petugas", "Alasan Keluar"];
      rows = keluarRows.map((m, idx) => {
        const prod = data.products.find((p) => p.id === m.productId);
        return [
          idx + 1,
          formatDateTimeId(m.createdAt),
          m.type.toUpperCase(),
          m.productName,
          Math.abs(m.qty),
          prod?.unit || "unit",
          m.actor,
          cleanReason(m.reason),
        ];
      });
      const totalQty = keluarRows.reduce((s, m) => s + Math.abs(m.qty), 0);
      summaryRow = ["", "TOTAL", "", `${keluarRows.length} Catatan`, totalQty, "unit", "", ""];
    } else {
      headers = ["No", "Tanggal", "Aksi", "Pelaku", "Keputusan"];
      rows = auditRows.map((a, idx) => [
        idx + 1,
        formatDateId(a.createdAt),
        a.action,
        a.actor,
        a.decision,
      ]);
      summaryRow = ["", "TOTAL", `${auditRows.length} Catatan Audit`, "", ""];
    }

    const esc = (v: unknown) =>
      String(v ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

    const colCount = headers.length;
    const headerCells = headers
      .map(
        (h) =>
          `<th style="background:#00142F;color:#FDCC22;font-weight:bold;padding:8px 10px;border:1px solid #00142F;text-align:left;">${esc(h)}</th>`
      )
      .join("");

    const bodyRows = rows
      .map((r, rIdx) => {
        const bg = rIdx % 2 === 1 ? "#F8FAFC" : "#FFFFFF";
        return `<tr>${r
          .map((cell) => {
            const isNum = typeof cell === "number";
            return `<td style="background:${bg};color:#00142F;padding:6px 10px;border:1px solid #CBD5E1;text-align:${
              isNum ? "right" : "left"
            };vertical-align:top;">${esc(cell)}</td>`;
          })
          .join("")}</tr>`;
      })
      .join("");

    const totalHtml =
      rows.length > 0
        ? `<tr>${summaryRow
            .map((cell) => {
              const isNum = typeof cell === "number";
              return `<td style="background:#FEF9C3;color:#00142F;font-weight:bold;padding:8px 10px;border:1.5px solid #00142F;text-align:${
                isNum ? "right" : "left"
              };">${esc(cell)}</td>`;
            })
            .join("")}</tr>`
        : "";

    const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" lang="id">
<head>
  <meta charset="utf-8" />
  <style>
    table { border-collapse: collapse; font-family: Calibri, Arial, sans-serif; font-size: 11pt; }
  </style>
</head>
<body>
  <table>
    <tr>
      <td colspan="${colCount}" style="background:#00142F;color:#FDCC22;font-size:14pt;font-weight:bold;padding:10px 12px;border:1px solid #00142F;">
        WARVIS POS — ${esc(titleMap[activeTab])}
      </td>
    </tr>
    <tr>
      <td style="background:#FEF9C3;font-weight:bold;padding:6px 10px;border:1px solid #CBD5E1;">Nama Toko</td>
      <td style="padding:6px 10px;border:1px solid #CBD5E1;">${esc(storeName)}</td>
      <td style="background:#FEF9C3;font-weight:bold;padding:6px 10px;border:1px solid #CBD5E1;">Pemilik</td>
      <td colspan="${Math.max(1, colCount - 3)}" style="padding:6px 10px;border:1px solid #CBD5E1;">${esc(ownerName)}</td>
    </tr>
    <tr>
      <td style="background:#FEF9C3;font-weight:bold;padding:6px 10px;border:1px solid #CBD5E1;">Wilayah</td>
      <td style="padding:6px 10px;border:1px solid #CBD5E1;">${esc(region)}</td>
      <td style="background:#FEF9C3;font-weight:bold;padding:6px 10px;border:1px solid #CBD5E1;">Tanggal Ekspor</td>
      <td colspan="${Math.max(1, colCount - 3)}" style="padding:6px 10px;border:1px solid #CBD5E1;">${esc(exportedAt)}</td>
    </tr>
    <tr>
      <td style="background:#FEF9C3;font-weight:bold;padding:6px 10px;border:1px solid #CBD5E1;">Filter</td>
      <td style="padding:6px 10px;border:1px solid #CBD5E1;">${esc(query.trim() || "Semua Data")}</td>
      <td style="background:#FEF9C3;font-weight:bold;padding:6px 10px;border:1px solid #CBD5E1;">Jumlah Baris</td>
      <td colspan="${Math.max(1, colCount - 3)}" style="padding:6px 10px;border:1px solid #CBD5E1;">${rows.length}</td>
    </tr>
    <tr><td colspan="${colCount}" style="height:10px;"></td></tr>
    <tr>${headerCells}</tr>
    ${bodyRows}
    ${totalHtml}
  </table>
</body>
</html>`;

    const blob = new Blob(["\uFEFF", html], {
      type: "application/vnd.ms-excel;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `warvis-laporan-${activeTab}-${dateSlug}.xls`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Laporan Excel berhasil diekspor.", "success");
  };

  const handleExportPdf = (overrideTab?: "masuk" | "keluar" | "transaksi" | "audit") => {
    const activeTab = overrideTab || tab;
    const titleMap = {
      masuk: "LAPORAN BARANG MASUK PRODUSEN",
      keluar: "LAPORAN BARANG KELUAR NON-PENJUALAN",
      transaksi: "LAPORAN RIWAYAT TRANSAKSI KASIR",
      audit: "LAPORAN AUDIT LOG & KEPUTUSAN",
    } as const;

    const storeName = data.settings?.storeName || "Toko Berkah Jaya";
    const ownerName = data.settings?.ownerName || "Pemilik Toko";
    const region = `${data.settings?.homeRegion || "-"}, ${data.settings?.province || "-"}`;
    const exportedAt = formatDateId(new Date());

    const cleanReason = (raw: string) =>
      String(raw ?? "")
        .replace(/\s*[—-]\s*manual-\d+/gi, "")
        .replace(/\s+/g, " ")
        .trim();

    let headers: string[] = [];
    let rows: Array<Array<string | number>> = [];
    let summaryRow: Array<string | number> = [];

    if (activeTab === "transaksi") {
      headers = ["No", "Tanggal", "No. Struk", "Kasir", "Metode", "Diskon", "Total", "Status"];
      rows = trxRows.map((t, idx) => [
        idx + 1,
        formatDateId(t.createdAt),
        t.receiptNo,
        t.cashierName,
        t.paymentMethod.toUpperCase(),
        formatRupiah(t.discountTotal),
        formatRupiah(t.total),
        t.status.toUpperCase(),
      ]);
      const grandTotal = trxRows.reduce((s, t) => s + t.total, 0);
      const totalDiscount = trxRows.reduce((s, t) => s + t.discountTotal, 0);
      summaryRow = ["", "TOTAL", `${trxRows.length} Transaksi`, "", "", formatRupiah(totalDiscount), formatRupiah(grandTotal), ""];
    } else if (activeTab === "masuk") {
      headers = ["No", "Waktu", "Nama Barang", "Jumlah", "Satuan", "Petugas", "Keterangan", "Status"];
      rows = groupedMasukRows.map((g, idx) => {
        const prod = data.products.find((p) => p.id === g.rep.productId);
        const label =
          g.items.length > 1
            ? `${g.rep.productName} (+${g.items.length - 1} barang lain)`
            : g.rep.productName;
        return [
          idx + 1,
          formatDateTimeId(g.rep.createdAt),
          label,
          g.totalQty,
          g.items.length > 1 ? "item" : prod?.unit || "unit",
          g.rep.actor,
          formatMasukReason(g.rep.reason),
          g.rep.status.toUpperCase(),
        ];
      });
      const totalQty = groupedMasukRows.reduce((s, g) => s + g.totalQty, 0);
      summaryRow = ["", "TOTAL", `${groupedMasukRows.length} Input`, totalQty, "unit", "", "", ""];
    } else if (activeTab === "keluar") {
      headers = ["No", "Waktu", "Jenis", "Nama Barang", "Jumlah", "Satuan", "Petugas", "Alasan"];
      rows = keluarRows.map((m, idx) => {
        const prod = data.products.find((p) => p.id === m.productId);
        return [
          idx + 1,
          formatDateTimeId(m.createdAt),
          m.type.toUpperCase(),
          m.productName,
          Math.abs(m.qty),
          prod?.unit || "unit",
          m.actor,
          cleanReason(m.reason),
        ];
      });
      const totalQty = keluarRows.reduce((s, m) => s + Math.abs(m.qty), 0);
      summaryRow = ["", "TOTAL", "", `${keluarRows.length} Catatan`, totalQty, "unit", "", ""];
    } else {
      headers = ["No", "Tanggal", "Aksi", "Pelaku", "Keputusan"];
      rows = auditRows.map((a, idx) => [
        idx + 1,
        formatDateId(a.createdAt),
        a.action,
        a.actor,
        a.decision,
      ]);
      summaryRow = ["", "TOTAL", `${auditRows.length} Catatan Audit`, "", ""];
    }

    const esc = (v: unknown) =>
      String(v ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

    const thHtml = headers.map((h) => `<th>${esc(h)}</th>`).join("");
    const tbHtml =
      rows.length === 0
        ? `<tr><td colspan="${headers.length}" style="text-align:center;padding:18px;">Tidak ada data.</td></tr>`
        : rows
            .map(
              (r) =>
                `<tr>${r
                  .map((c) => `<td class="${typeof c === "number" ? "num" : ""}">${esc(c)}</td>`)
                  .join("")}</tr>`
            )
            .join("") +
          `<tr class="total">${summaryRow
            .map((c) => `<td class="${typeof c === "number" ? "num" : ""}">${esc(c)}</td>`)
            .join("")}</tr>`;

    const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>${esc(titleMap[activeTab])} — ${esc(storeName)}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #00142F; margin: 0; padding: 16px; font-size: 11px; background: #FFFFFF; }
    .toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; margin-bottom: 14px; background: #F8FAFC; border: 2px solid #00142F; box-shadow: 3px 3px 0 #00142F; }
    .toolbar-note { font-size: 12px; font-weight: 700; color: #00142F; }
    .toolbar-actions { display: flex; align-items: center; gap: 8px; }
    .btn { padding: 7px 14px; border: 2px solid #00142F; font-size: 12px; font-weight: 800; cursor: pointer; box-shadow: 2px 2px 0 #00142F; }
    .btn-primary { background: #FDCC22; color: #00142F; }
    .btn-ghost { background: #FFFFFF; color: #00142F; }
    .banner { background: #00142F; color: #FDCC22; padding: 12px 16px; border: 2px solid #00142F; font-size: 15px; font-weight: 800; letter-spacing: 0.03em; }
    .meta { width: 100%; border-collapse: collapse; margin: 10px 0 14px; }
    .meta td { border: 1px solid #CBD5E1; padding: 5px 8px; }
    .meta td.lbl { background: #FEF9C3; font-weight: 700; width: 130px; }
    table.report { width: 100%; border-collapse: collapse; }
    table.report th { background: #00142F; color: #FDCC22; border: 1px solid #00142F; padding: 7px 8px; text-align: left; font-size: 11px; }
    table.report td { border: 1px solid #CBD5E1; padding: 6px 8px; vertical-align: top; }
    table.report tr:nth-child(even) td { background: #F8FAFC; }
    table.report td.num { text-align: right; font-variant-numeric: tabular-nums; }
    table.report tr.total td { background: #FEF9C3; font-weight: 800; border-top: 2px solid #00142F; }
    @media print {
      body { padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .no-print { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="toolbar no-print">
    <span class="toolbar-note">Pratinjau Laporan PDF — klik "Simpan PDF / Cetak" untuk menyimpan sebagai PDF.</span>
    <div class="toolbar-actions">
      <button type="button" class="btn btn-primary" onclick="window.print()">Simpan PDF / Cetak</button>
      <button type="button" class="btn btn-ghost" onclick="window.close()">Tutup</button>
    </div>
  </div>
  <div class="banner">WARVIS POS — ${esc(titleMap[activeTab])}</div>
  <table class="meta">
    <tr><td class="lbl">Nama Toko</td><td>${esc(storeName)}</td><td class="lbl">Pemilik</td><td>${esc(ownerName)}</td></tr>
    <tr><td class="lbl">Wilayah</td><td>${esc(region)}</td><td class="lbl">Tanggal Ekspor</td><td>${esc(exportedAt)}</td></tr>
    <tr><td class="lbl">Filter</td><td>${esc(query.trim() || "Semua Data")}</td><td class="lbl">Jumlah Baris</td><td>${rows.length}</td></tr>
  </table>
  <table class="report">
    <thead><tr>${thHtml}</tr></thead>
    <tbody>${tbHtml}</tbody>
  </table>
</body>
</html>`;

    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    showToast("Pratinjau laporan dibuka di tab baru.", "info");
  };

  useEffect(() => {
    const runExport = (detail: { type?: string; command?: string; tab?: "masuk" | "keluar" | "transaksi" | "audit" } | null) => {
      if (detail?.type === "laporan" && detail?.command === "export_csv") {
        if (detail.tab) {
          setTab(detail.tab);
        }
        handleExportCsv(detail.tab);
      }
    };
    try {
      const raw = window.sessionStorage.getItem("warvis-voice-action");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.type === "laporan") {
          window.sessionStorage.removeItem("warvis-voice-action");
          runExport(parsed);
        }
      }
    } catch {
      // ignore
    }
    const onVoice = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail?.type === "laporan") {
        window.sessionStorage.removeItem("warvis-voice-action");
        runExport(detail);
      }
    };
    window.addEventListener("warvis-voice-action", onVoice);
    return () => window.removeEventListener("warvis-voice-action", onVoice);
  });

  return (
    <div className="flex flex-col gap-6 pb-8">
      <PageHeader
        title="Laporan & Riwayat"
        actions={
          <div ref={exportMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setExportMenuOpen((v) => !v)}
              aria-expanded={exportMenuOpen}
              aria-haspopup="menu"
              className="inline-flex min-h-10 items-center gap-1.5 px-3.5 py-1.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-extrabold shadow-[2px_2px_0_#00142F] hover:brightness-95 active:translate-y-[1px] transition-all cursor-pointer"
            >
              <MaterialIcon name="download" className="material-symbols-outlined text-[16px]" />
              <span>Export</span>
              <MaterialIcon
                name="expand_more"
                className={`material-symbols-outlined text-[16px] transition-transform ${
                  exportMenuOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {exportMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-1.5 w-48 bg-white dark:bg-[#0F1D36] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[4px_4px_0_#00142F] overflow-hidden z-30"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setExportMenuOpen(false);
                    handleExportExcel();
                  }}
                  className="w-full px-3 py-2.5 flex items-center gap-2 text-left font-headline text-[12px] font-bold text-[#00142F] dark:text-slate-100 hover:bg-[#FEF9C3] dark:hover:bg-[#1E293B] border-b border-[#00142F]/15 transition-colors cursor-pointer"
                >
                  <MaterialIcon name="table_view" className="material-symbols-outlined text-[16px] text-[#15803D]" />
                  <span>Export Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setExportMenuOpen(false);
                    handleExportPdf();
                  }}
                  className="w-full px-3 py-2.5 flex items-center gap-2 text-left font-headline text-[12px] font-bold text-[#00142F] dark:text-slate-100 hover:bg-[#FEF9C3] dark:hover:bg-[#1E293B] transition-colors cursor-pointer"
                >
                  <MaterialIcon name="picture_as_pdf" className="material-symbols-outlined text-[16px] text-[#DC2626]" />
                  <span>Export PDF (.pdf)</span>
                </button>
              </div>
            )}
          </div>
        }
      />

      {/* Riwayat Tabs + Local Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap gap-1.5 p-1 bg-light-surface-container-low border-2 border-light-primary rounded-md pixel-shadow-sm">
          {(
            [
              { id: "masuk", label: loading ? "Barang Masuk" : `Barang Masuk (${groupedMasukRows.length})` },
              { id: "keluar", label: loading ? "Barang Keluar" : `Barang Keluar (${keluarRows.length})` },
              { id: "transaksi", label: loading ? "Transaksi" : `Transaksi (${trxRows.length})` },
              { id: "audit", label: loading ? "Audit Log" : `Audit Log (${auditRows.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`min-h-8 px-3 py-1 rounded-sm font-mono text-[11px] font-bold transition-all ${
                tab === t.id
                  ? "bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary shadow-[2px_2px_0_#00142F]"
                  : "bg-transparent text-light-primary border-2 border-transparent hover:bg-white/70"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <MaterialIcon name="search" className="material-symbols-outlined absolute left-2.5 top-2.5 text-light-on-surface-variant text-[18px]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari struk, barang, atau aksi..."
            className="w-full min-h-10 pl-9 pr-3 py-1.5 bg-white border-2 border-light-primary rounded-md font-body text-body-sm pixel-shadow-sm focus:outline-none focus:ring-2 focus:ring-light-secondary-container"
          />
        </div>
      </div>

      {loading ? (
        <section
          aria-busy="true"
          className="bg-white dark:bg-[#0F1D36] border-2 border-light-primary rounded-md pixel-shadow overflow-hidden animate-pulse"
        >
          <div className="px-4 py-3.5 bg-light-primary/90 flex items-center justify-between gap-4">
            <div className="h-3.5 w-24 bg-white/25 rounded-sm" />
            <div className="h-3.5 w-44 bg-white/25 rounded-sm" />
            <div className="h-3.5 w-20 bg-white/25 rounded-sm" />
            <div className="h-3.5 w-16 bg-white/25 rounded-sm" />
          </div>
          <div className="divide-y divide-light-outline-variant p-2 flex flex-col gap-2">
            {[0, 1, 2, 3, 4, 5].map((r) => (
              <div key={r} className="px-2 py-2.5 flex items-center justify-between gap-4">
                <div className="h-4 w-28 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                <div className="flex-1 flex flex-col gap-1.5">
                  <div className="h-4 w-48 bg-slate-300 dark:bg-slate-600 rounded-sm" />
                  <div className="h-3 w-36 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                </div>
                <div className="h-4 w-16 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                <div className="h-7 w-16 bg-amber-200/70 dark:bg-slate-600 rounded-sm" />
              </div>
            ))}
          </div>
        </section>
      ) : error ? (
        <Card className="p-6 flex flex-col items-center text-center gap-3">
          <MaterialIcon name="error" className="material-symbols-outlined text-[32px] text-light-error" />
          <h2 className="font-headline text-title-md font-bold text-light-primary">
            Gagal memuat laporan &amp; riwayat
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant max-w-md">
            {error}
          </p>
          <button
            type="button"
            onClick={() => void refresh()}
            className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#00142F] hover:brightness-95 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
          >
            Coba lagi
          </button>
        </Card>
      ) : (
      <section className="bg-white border-2 border-light-primary rounded-md pixel-shadow overflow-hidden">
        <div className="overflow-x-auto">
          {tab === "masuk" && (
            <>
              <div className="px-4 py-3 bg-[#F8FAFC] dark:bg-[#0B1120] border-b-2 border-[#00142F] flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex flex-wrap gap-1.5 p-1 bg-white dark:bg-[#0F1D36] border-2 border-light-primary rounded-md pixel-shadow-sm">
                  {(
                    [
                      { id: "all", label: "Semua" },
                      { id: "pembelian", label: "Pembelian" },
                      { id: "stok_awal", label: "Stok Awal" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setMasukFilter(f.id)}
                      className={`min-h-8 px-3 py-1 rounded-sm font-mono text-[11px] font-bold transition-all cursor-pointer ${
                        masukFilter === f.id
                          ? "bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary shadow-[2px_2px_0_#00142F]"
                          : "bg-transparent text-light-primary dark:text-slate-200 border-2 border-transparent hover:bg-light-surface-container-low"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <span className="px-2 py-0.5 bg-[#00142F] text-[#FDCC22] border border-[#00142F] rounded-sm font-mono text-[10px] font-extrabold">
                  {groupedMasukRows.length} Input
                </span>
              </div>
              <table className="w-full text-left border-collapse">
              <thead className="bg-light-primary text-light-on-primary">
                <tr>
                  <th className="px-4 py-3 font-label text-[12px] font-bold">Waktu</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold">Nama Barang &amp; Asal</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold text-right">Qty Masuk</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold text-right">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {groupedMasukRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center">
                      <div className="flex flex-col items-center gap-2">
                        <p className="font-body text-[12px] text-light-on-surface-variant">
                          {q ? "Tidak ada riwayat barang masuk yang cocok dengan pencarian." : "Belum ada riwayat barang masuk tercatat."}
                        </p>
                        {q ? (
                          <button
                            type="button"
                            onClick={() => setQuery("")}
                            className="px-3 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] cursor-pointer"
                          >
                            Reset Pencarian
                          </button>
                        ) : (
                          <Link
                            href="/barang-masuk"
                            className="inline-flex items-center px-3 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F]"
                          >
                            Catat Barang Masuk →
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  groupedMasukRows.map((g) => {
                    const m = g.rep;
                    const { draft } = g;
                    return (
                    <tr key={g.key} className="hover:bg-light-surface-container-low cursor-pointer" onClick={() => openMasukDetail(m)}>
                      <td className="px-4 py-3 font-mono text-[12px] whitespace-nowrap">{formatDateTimeId(m.createdAt)}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-label text-[12px] font-bold text-light-primary">
                            {g.items.length > 1
                              ? `${m.productName} (+${g.items.length - 1} lainnya)`
                              : m.productName}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded-sm border-2 font-mono text-[9px] font-extrabold uppercase ${
                              isInitialStock(m.reason)
                                ? "bg-[#E2E8F0] text-[#0F172A] border-[#00142F]"
                                : "bg-[#DCFCE7] text-[#14532D] border-[#00142F]"
                            }`}
                          >
                            {isInitialStock(m.reason) ? "Stok Awal" : "Pembelian"}
                          </span>
                          {g.items.length > 1 && (
                            <span className="px-1.5 py-0.5 rounded-sm border-2 bg-[#FDCC22] text-[#00142F] border-[#00142F] font-mono text-[9px] font-extrabold uppercase shadow-[1px_1px_0_#00142F]">
                              {g.items.length} Barang
                            </span>
                          )}
                          {draft?.receiptPhotoUrl && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setNotaPreviewUrl(draft.receiptPhotoUrl);
                              }}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm border-2 bg-[#00142F] text-[#FDCC22] border-[#00142F] font-mono text-[9px] font-extrabold uppercase hover:brightness-110 cursor-pointer"
                            >
                              <MaterialIcon name="image" className="material-symbols-outlined text-[11px]" />
                              <span>Nota</span>
                            </button>
                          )}
                        </div>
                        <div className="font-body text-[11px] text-light-on-surface-variant">{formatMasukReason(m.reason)}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[12px] text-right font-bold text-success tabular-nums">+{g.totalQty}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openMasukDetail(m);
                          }}
                          className="px-2.5 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-label text-[11px] font-bold shadow-[2px_2px_0_#00142F] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                        >
                          Detail
                        </button>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            </>
          )}

          {tab === "keluar" && (
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-primary text-light-on-primary">
                <tr>
                  <th className="px-4 py-3 font-label text-[12px] font-bold">Waktu</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold">Jenis</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold">Barang &amp; Alasan</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold text-right">Qty</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold text-right">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {keluarRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center">
                      <div className="flex flex-col items-center gap-2">
                        <p className="font-body text-[12px] text-light-on-surface-variant">
                          {q ? "Tidak ada riwayat barang keluar yang cocok dengan pencarian." : "Belum ada riwayat barang keluar tercatat."}
                        </p>
                        {q ? (
                          <button
                            type="button"
                            onClick={() => setQuery("")}
                            className="px-3 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] cursor-pointer"
                          >
                            Reset Pencarian
                          </button>
                        ) : (
                          <Link
                            href="/barang-keluar"
                            className="inline-flex items-center px-3 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F]"
                          >
                            Catat Barang Keluar →
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  keluarRows.map((m) => (
                    <tr key={m.id} className="hover:bg-light-surface-container-low cursor-pointer" onClick={() => openKeluarDetail(m)}>
                      <td className="px-4 py-3 font-mono text-[12px] whitespace-nowrap">{formatDateTimeId(m.createdAt)}</td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          variant={m.type === "expired" ? "warning" : "danger"}
                          className="uppercase"
                        >
                          {STOCK_OUT_TYPE_LABELS[m.type] || m.type}
                        </StatusBadge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-label text-[12px] font-bold text-light-primary">{m.productName}</div>
                        <div className="font-body text-[11px] text-light-on-surface-variant">{m.reason}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[12px] text-right font-bold text-light-error tabular-nums">{m.qty}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openKeluarDetail(m);
                          }}
                          className="px-2.5 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-label text-[11px] font-bold shadow-[2px_2px_0_#00142F] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                        >
                          Detail
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === "transaksi" && (
            <>
              <div className="p-3 bg-[#F8FAFC] dark:bg-[#0B1120] border-b-2 border-[#00142F] grid grid-cols-1 sm:grid-cols-3 gap-2.5 tabular-nums">
                <div className="px-3 py-2 bg-white dark:bg-[#0F1D36] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F]">
                  <span className="block font-mono text-[10px] font-bold uppercase text-light-on-surface-variant">
                    Total Omzet
                  </span>
                  <strong className="font-headline text-[15px] font-extrabold text-[#00142F] dark:text-white">
                    {formatRupiah(trxSummary.totalOmzet)}
                  </strong>
                </div>
                <div className="px-3 py-2 bg-white dark:bg-[#0F1D36] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F]">
                  <span className="block font-mono text-[10px] font-bold uppercase text-light-on-surface-variant">
                    Total Diskon
                  </span>
                  <strong className="font-headline text-[15px] font-extrabold text-[#B45309] dark:text-[#FDCC22]">
                    {formatRupiah(trxSummary.totalDiscount)}
                  </strong>
                </div>
                <div className="px-3 py-2 bg-white dark:bg-[#0F1D36] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F]">
                  <span className="block font-mono text-[10px] font-bold uppercase text-light-on-surface-variant">
                    Est. Laba Kotor
                  </span>
                  <strong className="font-headline text-[15px] font-extrabold text-[#15803D] dark:text-[#4ADE80]">
                    {formatRupiah(trxSummary.estGrossProfit)}
                  </strong>
                </div>
              </div>
              <table className="w-full text-left border-collapse">
              <thead className="bg-light-primary text-light-on-primary">
                <tr>
                  <th className="px-4 py-3 font-label text-[12px] font-bold">Waktu</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold">No. Struk</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold">Metode</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold text-right">Total</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {trxRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center">
                      <div className="flex flex-col items-center gap-2">
                        <p className="font-body text-[12px] text-light-on-surface-variant">
                          {q ? "Tidak ada transaksi yang cocok dengan pencarian." : "Belum ada transaksi penjualan tercatat."}
                        </p>
                        {q ? (
                          <button
                            type="button"
                            onClick={() => setQuery("")}
                            className="px-3 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] cursor-pointer"
                          >
                            Reset Pencarian
                          </button>
                        ) : (
                          <Link
                            href="/kasir"
                            className="inline-flex items-center px-3 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F]"
                          >
                            Buka Kasir →
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  trxRows.map((t) => (
                    <tr key={t.id} className="hover:bg-light-surface-container-low cursor-pointer" onClick={() => openTrxDetail(t)}>
                      <td className="px-4 py-3 font-mono text-[12px] whitespace-nowrap">{formatDateTimeId(t.createdAt)}</td>
                      <td className="px-4 py-3 font-mono text-[12px] font-bold text-light-primary">{t.receiptNo}</td>
                      <td className="px-4 py-3 uppercase font-mono text-[11px]">{t.paymentMethod}</td>
                      <td className="px-4 py-3 font-mono text-[12px] text-right font-bold tabular-nums">
                        {formatRupiah(t.total)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openTrxDetail(t);
                          }}
                          className="px-3 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[11px] font-extrabold shadow-[2px_2px_0_#00142F] hover:brightness-95 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                        >
                          Tinjau
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            </>
          )}

          {tab === "audit" && (
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-primary text-light-on-primary">
                <tr>
                  <th className="px-4 py-3 font-label text-[12px] font-bold">Waktu</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold">Aksi</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold">Aktor</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold">Keputusan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {auditRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center">
                      <div className="flex flex-col items-center gap-2">
                        <p className="font-body text-[12px] text-light-on-surface-variant">
                          {q ? "Tidak ada log audit yang cocok dengan pencarian." : "Belum ada catatan audit tersimpan."}
                        </p>
                        {q ? (
                          <button
                            type="button"
                            onClick={() => setQuery("")}
                            className="px-3 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] cursor-pointer"
                          >
                            Reset Pencarian
                          </button>
                        ) : (
                          <Link
                            href="/"
                            className="inline-flex items-center px-3 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F]"
                          >
                            Ke Dashboard →
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  auditRows.map((a) => {
                    const diffSummary = formatAuditDiffSummary(a.beforeJson, a.afterJson);
                    return (
                      <tr
                        key={a.id}
                        className="hover:bg-light-surface-container-low cursor-pointer"
                        onClick={() => openAuditDetail(a)}
                      >
                        <td className="px-4 py-3 font-mono text-[12px] whitespace-nowrap">{formatDateTimeId(a.createdAt)}</td>
                        <td className="px-4 py-3">
                          <div className="font-label text-[12px] font-bold text-light-primary">{a.action}</div>
                          {diffSummary && (
                            <div className="font-mono text-[10px] text-light-on-surface-variant mt-0.5 tabular-nums">
                              {diffSummary}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 font-body text-[12px]">{a.actor}</td>
                        <td className="px-4 py-3">
                          <StatusBadge
                            variant={
                              a.decision === "Disetujui" || a.decision === "Tercatat" || a.decision === "Ditambahkan"
                                ? "success"
                                : a.decision === "Ditolak" || a.decision === "Diabaikan" || a.decision === "Dihapus"
                                ? "danger"
                                : "warning"
                            }
                            className="uppercase"
                          >
                            {a.decision}
                          </StatusBadge>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>
      )}

      {/* Detail Riwayat Modal */}
      {detail && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white border-2 border-light-primary rounded-md max-w-lg w-full pixel-shadow-lg overflow-hidden">
            <div className="px-5 py-3.5 bg-light-primary text-white border-b-2 border-light-secondary-container flex items-start justify-between gap-3">
              <div>
                <span className="px-1.5 py-0.5 bg-light-secondary-container text-light-on-secondary-container font-mono text-[10px] font-bold rounded-sm">
                  {detail.badge}
                </span>
                <h2 className="font-headline text-title-lg font-bold mt-1">{detail.title}</h2>
                <p className="font-mono text-[11px] text-light-on-primary-container">{detail.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="p-1 border border-light-on-primary-container rounded-sm"
              >
                <MaterialIcon name="close" className="material-symbols-outlined text-[18px]" />
              </button>
            </div>
            <div className="p-5 flex flex-col gap-4 max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-3">
                {detail.fields.map((f) => (
                  <div key={f.label} className="p-2.5 bg-light-surface-container-low border-2 border-light-primary rounded-md pixel-shadow-sm">
                    <p className="font-mono text-[10px] text-light-on-surface-variant uppercase">{f.label}</p>
                    <p className="font-label text-[12px] font-bold text-light-primary mt-0.5">{f.value}</p>
                  </div>
                ))}
              </div>
              {detail.items && detail.items.length > 0 && (
                <div>
                  <h3 className="font-headline text-label-lg font-bold text-light-primary mb-2">
                    {detail.itemsTitle || "Rincian Item Transaksi"}
                  </h3>
                  <div className="border-2 border-light-primary rounded-md divide-y divide-light-outline-variant">
                    {detail.items.map((it, idx) => (
                      <div key={idx} className="p-2.5 flex items-center justify-between gap-2 text-[12px]">
                        <div>
                          <p className="font-bold text-light-primary">{it.name} ({it.qty})</p>
                          <p className="font-mono text-[10px] text-light-on-surface-variant">{it.meta}</p>
                        </div>
                        <span className="font-mono font-bold tabular-nums">{it.price}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {detail.receiptPhotoUrl && (
                <div>
                  <h3 className="font-headline text-label-lg font-bold text-light-primary mb-2">
                    Lampiran Nota
                  </h3>
                  <button
                    type="button"
                    onClick={() => setNotaPreviewUrl(detail.receiptPhotoUrl || null)}
                    className="w-full p-3 bg-[#F8FAFC] hover:bg-[#FEF9C3] border-2 border-[#00142F] rounded-sm shadow-[3px_3px_0_#00142F] flex items-center justify-between gap-3 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="w-8 h-8 rounded-sm bg-[#FDCC22] border-2 border-[#00142F] flex items-center justify-center shrink-0">
                        <MaterialIcon name="receipt_long" className="material-symbols-outlined text-[18px] text-[#00142F]" />
                      </span>
                      <div className="text-left">
                        <p className="font-headline text-[12px] font-extrabold text-[#00142F]">
                          Foto Nota Masuk
                        </p>
                        <p className="font-mono text-[10px] text-slate-600">
                          Klik untuk membuka gambar nota
                        </p>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 bg-[#00142F] text-[#FDCC22] rounded-sm font-mono text-[10px] font-extrabold uppercase shrink-0">
                      Lihat Nota →
                    </span>
                  </button>
                </div>
              )}
              <div className="flex justify-end gap-2.5">
                {detail.trxId && (() => {
                  const trx = data.transactions.find((t) => t.id === detail.trxId);
                  if (!trx) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => handleExportNota(trx)}
                      className="px-4 py-2 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[12px] font-extrabold shadow-[2px_2px_0_#00142F] hover:brightness-95 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                    >
                      Export Nota
                    </button>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => setDetail(null)}
                  className="px-4 py-2 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-headline text-[12px] font-bold shadow-[2px_2px_0_#00142F] hover:bg-[#FEF9C3] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                >
                  Tutup Detail
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Lightbox Foto Nota */}
      {notaPreviewUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Lampiran Foto Nota"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setNotaPreviewUrl(null);
          }}
          className="fixed inset-0 z-[70] bg-black/75 flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-[#0F1D36] border-2 border-[#00142F] rounded-sm shadow-[6px_6px_0_#00142F] max-w-2xl w-full overflow-hidden">
            <div className="px-4 py-3 bg-[#00142F] text-white border-b-2 border-[#00142F] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MaterialIcon name="receipt_long" className="material-symbols-outlined text-[18px] text-[#FDCC22]" />
                <h3 className="font-headline text-sm font-extrabold">Lampiran Foto Nota</h3>
              </div>
              <button
                type="button"
                onClick={() => setNotaPreviewUrl(null)}
                aria-label="Tutup foto nota"
                className="w-7 h-7 inline-flex items-center justify-center bg-white text-[#00142F] border-2 border-black rounded-sm font-mono text-[14px] font-extrabold shadow-[2px_2px_0_#000000] hover:bg-[#FDCC22] cursor-pointer"
              >
                ×
              </button>
            </div>
            <div className="p-4 bg-[#F8FAFC] dark:bg-[#0B1120] flex items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={notaPreviewUrl}
                alt="Lampiran Foto Nota"
                className="max-w-full max-h-[70vh] object-contain border-2 border-[#00142F] rounded-sm"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
