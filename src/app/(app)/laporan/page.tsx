"use client";

import React, { useEffect, useState } from "react";
import { useWarvis } from "@/components/WarvisProvider";
import { formatRupiah, formatDateId } from "@/lib/utils";
import { PageHeader, StatusBadge } from "@/components/ui";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

interface DetailModalState {
  title: string;
  subtitle: string;
  badge: string;
  trxId?: string;
  fields: Array<{ label: string; value: string }>;
  items?: Array<{ name: string; qty: string; price?: string; meta?: string }>;
}

export default function LaporanPage() {
  const { data, showToast } = useWarvis();
  const [tab, setTab] = useState<"masuk" | "keluar" | "transaksi" | "audit">("masuk");
  const [query, setQuery] = useState("");
  const [detail, setDetail] = useState<DetailModalState | null>(null);

  const q = query.trim().toLowerCase();
  const masukRows = data.movements.filter(
    (m) =>
      (m.type === "intake" || m.qty > 0) &&
      (!q || m.productName.toLowerCase().includes(q) || m.reason.toLowerCase().includes(q))
  );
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

  const openMasukDetail = (m: typeof data.movements[number]) => {
    const prod = data.products.find((p) => p.id === m.productId);
    const batch = data.batches.find((b) => b.id === m.batchId);
    setDetail({
      title: m.productName,
      subtitle: `Barang Masuk dari Produsen / Supplier • ${formatDateId(m.createdAt)}`,
      badge: "BARANG MASUK",
      fields: [
        { label: "Jenis / Kategori", value: prod?.category || "Sembako Pokok" },
        { label: "Merek", value: prod?.brand || "Umum" },
        { label: "Jumlah Masuk", value: `+${m.qty} ${prod?.unit || "unit"}` },
        { label: "Harga Beli (Batch)", value: batch ? formatRupiah(batch.buyPrice) : prod ? formatRupiah(prod.hpp) : "-" },
        { label: "Kode Batch", value: batch?.batchCode || "-" },
        { label: "Tanggal EXP", value: batch?.expiryDate ? formatDateId(batch.expiryDate) : "Tidak tercantum" },
        { label: "Dikonfirmasi Oleh", value: m.actor },
        { label: "Keterangan / Nota", value: m.reason },
      ],
    });
  };

  const openKeluarDetail = (m: typeof data.movements[number]) => {
    const prod = data.products.find((p) => p.id === m.productId);
    const batch = data.batches.find((b) => b.id === m.batchId);
    setDetail({
      title: m.productName,
      subtitle: `Barang Keluar Non-Penjualan • ${formatDateId(m.createdAt)}`,
      badge: m.type.toUpperCase(),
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

    const win = window.open("", "_blank", "width=420,height=680");
    if (!win) {
      showToast("Izinkan pop-up browser untuk export / cetak nota.", "error");
      return;
    }

    win.document.write(`<!doctype html>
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
</html>`);
    win.document.close();
    win.focus();
    setTimeout(() => {
      win.print();
    }, 150);
    showToast(`Nota ${t.receiptNo} siap dicetak / disimpan PDF.`, "success");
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
      headers = ["No", "Tanggal", "Nama Barang", "Jumlah", "Satuan", "Petugas", "Keterangan / Nota", "Status"];
      rows = masukRows.map((m, idx) => {
        const prod = data.products.find((p) => p.id === m.productId);
        return [
          idx + 1,
          formatDateId(m.createdAt),
          m.productName,
          m.qty,
          prod?.unit || "unit",
          m.actor,
          m.reason,
          m.status.toUpperCase(),
        ];
      });
      const totalQty = masukRows.reduce((s, m) => s + m.qty, 0);
      summaryRow = ["", "TOTAL", `${masukRows.length} Catatan`, totalQty, "unit", "", "", ""];
    } else if (activeTab === "keluar") {
      headers = ["No", "Tanggal", "Jenis", "Nama Barang", "Jumlah", "Satuan", "Petugas", "Alasan Keluar"];
      rows = keluarRows.map((m, idx) => {
        const prod = data.products.find((p) => p.id === m.productId);
        return [
          idx + 1,
          formatDateId(m.createdAt),
          m.type.toUpperCase(),
          m.productName,
          Math.abs(m.qty),
          prod?.unit || "unit",
          m.actor,
          m.reason,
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

    const escapeCell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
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

    const csv = "\uFEFF" + reportLines.map((r) => r.map(escapeCell).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `warvis-laporan-${activeTab}-${dateSlug}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Laporan CSV berhasil diekspor.", "success");
  };

  return (
    <div className="flex flex-col gap-6 pb-8">
      <PageHeader
        title="Laporan & Riwayat"
        actions={
          <button
            type="button"
            onClick={() => handleExportCsv()}
            className="inline-flex min-h-10 items-center gap-1.5 px-3.5 py-1.5 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-label text-[12px] font-bold pixel-shadow-sm hover:bg-dark-secondary active:translate-y-[1px] transition-all"
          >
            <MaterialIcon name="table_view" className="material-symbols-outlined text-[16px]" />
            <span>Export CSV</span>
          </button>
        }
      />

      {/* Riwayat Tabs + Local Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap gap-1.5 p-1 bg-light-surface-container-low border-2 border-light-primary rounded-md pixel-shadow-sm">
          {(
            [
              { id: "masuk", label: `Barang Masuk (${masukRows.length})` },
              { id: "keluar", label: `Barang Keluar (${keluarRows.length})` },
              { id: "transaksi", label: `Transaksi (${trxRows.length})` },
              { id: "audit", label: `Audit Log (${auditRows.length})` },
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

      <section className="bg-white border-2 border-light-primary rounded-md pixel-shadow overflow-hidden">
        <div className="overflow-x-auto">
          {tab === "masuk" && (
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-primary text-light-on-primary">
                <tr>
                  <th className="px-4 py-3 font-label text-[12px] font-bold">Tanggal</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold">Nama Barang &amp; Asal</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold text-right">Qty Masuk</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold text-right">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {masukRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center font-body text-[12px] text-light-on-surface-variant">
                      Tidak ada riwayat barang masuk yang cocok.
                    </td>
                  </tr>
                ) : (
                  masukRows.map((m) => (
                    <tr key={m.id} className="hover:bg-light-surface-container-low cursor-pointer" onClick={() => openMasukDetail(m)}>
                      <td className="px-4 py-3 font-mono text-[12px] whitespace-nowrap">{formatDateId(m.createdAt)}</td>
                      <td className="px-4 py-3">
                        <div className="font-label text-[12px] font-bold text-light-primary">{m.productName}</div>
                        <div className="font-body text-[11px] text-light-on-surface-variant">{m.reason}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[12px] text-right font-bold text-success tabular-nums">+{m.qty}</td>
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
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === "keluar" && (
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-primary text-light-on-primary">
                <tr>
                  <th className="px-4 py-3 font-label text-[12px] font-bold">Tanggal</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold">Jenis</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold">Barang &amp; Alasan</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold text-right">Qty</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold text-right">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {keluarRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center font-body text-[12px] text-light-on-surface-variant">
                      Tidak ada riwayat barang keluar yang cocok.
                    </td>
                  </tr>
                ) : (
                  keluarRows.map((m) => (
                    <tr key={m.id} className="hover:bg-light-surface-container-low cursor-pointer" onClick={() => openKeluarDetail(m)}>
                      <td className="px-4 py-3 font-mono text-[12px] whitespace-nowrap">{formatDateId(m.createdAt)}</td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          variant={m.type === "expired" ? "warning" : "danger"}
                          className="uppercase"
                        >
                          {m.type}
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
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-primary text-light-on-primary">
                <tr>
                  <th className="px-4 py-3 font-label text-[12px] font-bold">Tanggal</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold">No. Struk</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold">Metode</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold text-right">Total</th>
                  <th className="px-4 py-3 font-label text-[12px] font-bold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {trxRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center font-body text-[12px] text-light-on-surface-variant">
                      Tidak ada transaksi yang cocok.
                    </td>
                  </tr>
                ) : (
                  trxRows.map((t) => (
                    <tr key={t.id} className="hover:bg-light-surface-container-low cursor-pointer" onClick={() => openTrxDetail(t)}>
                      <td className="px-4 py-3 font-mono text-[12px] whitespace-nowrap">{formatDateId(t.createdAt)}</td>
                      <td className="px-4 py-3 font-mono text-[12px] font-bold text-light-primary">{t.receiptNo}</td>
                      <td className="px-4 py-3 uppercase font-mono text-[11px]">{t.paymentMethod}</td>
                      <td className="px-4 py-3 font-mono text-[12px] text-right font-bold tabular-nums">
                        {formatRupiah(t.total)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleExportNota(t);
                            }}
                            className="px-2.5 py-1 bg-white text-[#00142F] border-2 border-[#00142F] rounded-sm font-label text-[11px] font-bold shadow-[2px_2px_0_#00142F] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                          >
                            Export Nota
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openTrxDetail(t);
                            }}
                            className="px-2.5 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-label text-[11px] font-bold shadow-[2px_2px_0_#00142F] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                          >
                            Detail
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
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
                    <td colSpan={4} className="px-4 py-8 text-center font-body text-[12px] text-light-on-surface-variant">
                      Tidak ada log audit yang cocok.
                    </td>
                  </tr>
                ) : (
                  auditRows.map((a) => (
                    <tr key={a.id}>
                      <td className="px-4 py-3 font-mono text-[12px] whitespace-nowrap">{formatDateId(a.createdAt)}</td>
                      <td className="px-4 py-3 font-label text-[12px] font-bold text-light-primary">{a.action}</td>
                      <td className="px-4 py-3 font-body text-[12px]">{a.actor}</td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          variant={
                            a.decision === "Disetujui" || a.decision === "Tercatat"
                              ? "success"
                              : a.decision === "Ditolak" || a.decision === "Diabaikan"
                              ? "danger"
                              : "warning"
                          }
                          className="uppercase"
                        >
                          {a.decision}
                        </StatusBadge>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>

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
                    Rincian Item Transaksi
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
              <div className="flex justify-end gap-2">
                {detail.trxId && (() => {
                  const trx = data.transactions.find((t) => t.id === detail.trxId);
                  if (!trx) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => handleExportNota(trx)}
                      className="px-4 py-1.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-md font-label text-label-sm font-bold shadow-[2px_2px_0_#00142F] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                    >
                      Export Nota
                    </button>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => setDetail(null)}
                  className="px-4 py-1.5 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-label text-label-sm font-bold pixel-shadow-sm cursor-pointer"
                >
                  Tutup Detail
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
