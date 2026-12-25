"use client";

import React, { useEffect, useState } from "react";
import { useWarvis } from "@/components/WarvisProvider";
import { formatRupiah, formatDateId } from "@/lib/utils";
import { PageHeader } from "@/components/ui";

interface DetailModalState {
  title: string;
  subtitle: string;
  badge: string;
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

  useEffect(() => {
    const runExport = (detail: { type?: string; command?: string } | null) => {
      if (detail?.type === "laporan" && detail?.command === "export_csv") {
        handleExportCsv();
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

  const handleExportCsv = () => {
    const titleMap = {
      masuk: "LAPORAN BARANG MASUK PRODUSEN",
      keluar: "LAPORAN BARANG KELUAR NON-PENJUALAN",
      transaksi: "LAPORAN RIWAYAT TRANSAKSI KASIR",
      audit: "LAPORAN AUDIT LOG AI & KEPUTUSAN",
    } as const;

    const storeName = data.settings?.storeName || "Toko Berkah Jaya";
    const exportedAt = formatDateId(new Date());

    const headers =
      tab === "transaksi"
        ? ["Tanggal", "No. Struk", "Metode Bayar", "Total Belanja"]
        : tab === "masuk" || tab === "keluar"
        ? ["Tanggal", "Jenis", "Nama Barang", "Jumlah", "Keterangan / Alasan"]
        : ["Tanggal", "Aksi", "Aktor", "Keputusan"];

    const rows =
      tab === "transaksi"
        ? trxRows.map((t) => [
            formatDateId(t.createdAt),
            t.receiptNo,
            t.paymentMethod.toUpperCase(),
            formatRupiah(t.total),
          ])
        : tab === "masuk"
        ? masukRows.map((m) => [
            formatDateId(m.createdAt),
            m.type.toUpperCase(),
            m.productName,
            `+${m.qty}`,
            m.reason,
          ])
        : tab === "keluar"
        ? keluarRows.map((m) => [
            formatDateId(m.createdAt),
            m.type.toUpperCase(),
            m.productName,
            `${m.qty}`,
            m.reason,
          ])
        : data.auditLog.map((a) => [
            formatDateId(a.createdAt),
            a.action,
            a.actor,
            a.decision,
          ]);

    const escapeCell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const reportLines = [
      [titleMap[tab]],
      [`Toko: ${storeName}`, `Tanggal Ekspor: ${exportedAt}`, `Total Baris: ${rows.length}`],
      [],
      headers,
      ...rows,
    ];

    const csv = "\uFEFF" + reportLines.map((r) => r.map(escapeCell).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `warvis-laporan-${tab}.csv`;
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
            onClick={handleExportCsv}
            className="inline-flex min-h-10 items-center gap-1.5 px-3.5 py-1.5 bg-light-secondary-container text-light-on-secondary-container border-[1.5px] border-light-primary rounded-md font-label text-[12px] font-bold hover:bg-dark-secondary"
          >
            <span className="material-symbols-outlined text-[16px]">table_view</span>
            <span>Export CSV</span>
          </button>
        }
      />

      {/* Riwayat Tabs + Local Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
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
              className={`min-h-9 px-3.5 py-1.5 border-[1.5px] border-light-primary rounded-md font-label text-[12px] font-bold transition-colors ${
                tab === t.id
                  ? "bg-light-primary text-light-secondary-container"
                  : "bg-white text-light-primary hover:bg-light-surface-container-low"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <span className="material-symbols-outlined absolute left-2.5 top-2 text-light-on-surface-variant text-[18px]">
            search
          </span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari struk, barang, atau aksi..."
            className="w-full min-h-9 pl-9 pr-3 py-1.5 bg-white border-[1.5px] border-light-primary rounded-md font-body text-body-sm focus:outline-none focus:ring-2 focus:ring-light-secondary-container"
          />
        </div>
      </div>

      <section className="bg-white border-[1.5px] border-light-primary rounded-md overflow-hidden">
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
                        <button type="button" className="px-2.5 py-1 bg-light-secondary-container border-[1.5px] border-light-primary rounded-sm font-label text-[11px] font-bold">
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
                        <span className="px-1.5 py-0.5 bg-warning-container text-on-warning-container border border-warning rounded-sm font-mono text-[10px] font-bold uppercase">
                          {m.type}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-label text-[12px] font-bold text-light-primary">{m.productName}</div>
                        <div className="font-body text-[11px] text-light-on-surface-variant">{m.reason}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[12px] text-right font-bold text-light-error tabular-nums">{m.qty}</td>
                      <td className="px-4 py-3 text-right">
                        <button type="button" className="px-2.5 py-1 bg-light-secondary-container border-[1.5px] border-light-primary rounded-sm font-label text-[11px] font-bold">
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
                  <th className="px-4 py-3 font-label text-[12px] font-bold text-right">Detail</th>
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
                        <button type="button" className="px-2.5 py-1 bg-light-secondary-container border-[1.5px] border-light-primary rounded-sm font-label text-[11px] font-bold">
                          Detail
                        </button>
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
                        <span
                          className={`px-2 py-0.5 border rounded-sm font-mono text-[10px] font-bold uppercase ${
                            a.decision === "Disetujui" || a.decision === "Tercatat"
                              ? "bg-success-container text-on-success-container border-success"
                              : a.decision === "Ditolak" || a.decision === "Diabaikan"
                              ? "bg-light-error-container text-light-on-error-container border-light-error"
                              : "bg-warning-container text-on-warning-container border-warning"
                          }`}
                        >
                          {a.decision}
                        </span>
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
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <div className="p-5 flex flex-col gap-4 max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-3">
                {detail.fields.map((f) => (
                  <div key={f.label} className="p-2.5 bg-light-surface-container-low border border-light-outline-variant rounded-md">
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
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setDetail(null)}
                  className="px-4 py-1.5 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-label text-label-sm font-bold pixel-shadow-sm"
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
