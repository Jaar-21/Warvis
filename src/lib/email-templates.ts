import { formatDateId, formatRupiah } from "@/lib/utils";

export interface LowStockItem {
  name: string;
  stock: number;
  minStock?: number;
  unit: string;
  daysCover?: number | null;
}

export interface ExpiringBatchItem {
  productName: string;
  batchCode: string;
  qty: number;
  unit: string;
  expiryDate: string;
  daysLeft: number;
}

export interface TopProductItem {
  name: string;
  qty: number;
  revenue: number;
}

export interface PendingApprovalItem {
  title: string;
  summary: string;
  gate: string;
  createdByAgent: string;
  createdAt: string;
}

export interface AlertEmailData {
  storeName: string;
  ownerName?: string;
  generatedAt?: string;
  lowStockItems: LowStockItem[];
  expiringBatches: ExpiringBatchItem[];
  pendingActions?: PendingApprovalItem[];
}

export interface DailySummaryEmailData {
  storeName: string;
  ownerName?: string;
  dateLabel: string;
  totalRevenue: number;
  transactionCount: number;
  topProducts: TopProductItem[];
  lowStockItems: LowStockItem[];
  expiringBatches: ExpiringBatchItem[];
}

export interface CustomEmailData {
  storeName: string;
  ownerName?: string;
  title: string;
  message: string;
}

export interface OtpEmailData {
  name?: string;
  storeName?: string;
  code: string;
  expiresMinutes?: number;
}

function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function wrapEmailLayout(params: {
  badgeText: string;
  title: string;
  subtitle: string;
  bodyHtml: string;
  footerNote?: string;
}): string {
  const { badgeText, title, subtitle, bodyHtml, footerNote } = params;
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F4F5F7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#00142F;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F4F5F7;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background-color:#FFFFFF;border:2px solid #00142F;border-radius:8px;overflow:hidden;">
          <!-- Header -->
          <tr>
            <td style="background-color:#00142F;padding:20px 24px;border-bottom:3px solid #FDCC22;">
              <div style="display:inline-block;background-color:#FDCC22;color:#00142F;font-size:11px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;padding:4px 10px;border-radius:4px;margin-bottom:10px;">
                ${escapeHtml(badgeText)}
              </div>
              <h1 style="margin:0;font-size:20px;line-height:1.3;font-weight:800;color:#FFFFFF;">
                ${escapeHtml(title)}
              </h1>
              <p style="margin:6px 0 0;font-size:13px;line-height:1.4;color:#CBD5E1;">
                ${escapeHtml(subtitle)}
              </p>
            </td>
          </tr>

          <!-- Content -->
          <tr>
            <td style="padding:20px 24px;background-color:#FFFFFF;">
              ${bodyHtml}
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:14px 24px;background-color:#F8FAFC;border-top:2px solid #E2E8F0;font-size:12px;line-height:1.5;color:#475569;">
              ${escapeHtml(
                footerNote ||
                  "Email ini dikirim otomatis oleh WARVIS Notifikasi. Pantau detail stok dan kas langsung di dashboard toko Anda."
              )}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function renderLowStockSection(items: LowStockItem[]): string {
  if (items.length === 0) {
    return `
      <div style="margin-bottom:18px;">
        <h2 style="margin:0 0 8px;font-size:14px;font-weight:800;color:#00142F;">
          Stok Menipis (0)
        </h2>
        <div style="padding:12px 14px;border:1.5px solid #CBD5E1;border-radius:6px;background-color:#F8FAFC;font-size:13px;color:#334155;">
          Semua stok barang dalam kondisi aman.
        </div>
      </div>
    `;
  }

  const rows = items
    .map((item) => {
      const coverText =
        typeof item.daysCover === "number" && Number.isFinite(item.daysCover)
          ? `Cukup ${item.daysCover} hari`
          : typeof item.minStock === "number"
          ? `Batas min. ${item.minStock} ${item.unit}`
          : "Perlu restock";
      return `
        <tr>
          <td style="padding:9px 10px;border-bottom:1px solid #E2E8F0;font-size:13px;font-weight:700;color:#00142F;">
            ${escapeHtml(item.name)}
          </td>
          <td style="padding:9px 10px;border-bottom:1px solid #E2E8F0;font-size:13px;font-weight:800;color:#B91C1C;text-align:right;white-space:nowrap;">
            ${escapeHtml(item.stock)} ${escapeHtml(item.unit)}
          </td>
          <td style="padding:9px 10px;border-bottom:1px solid #E2E8F0;font-size:12px;color:#475569;text-align:right;white-space:nowrap;">
            ${escapeHtml(coverText)}
          </td>
        </tr>
      `;
    })
    .join("");

  return `
    <div style="margin-bottom:20px;">
      <h2 style="margin:0 0 8px;font-size:14px;font-weight:800;color:#00142F;">
        Stok Menipis (${items.length})
      </h2>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1.5px solid #00142F;border-radius:6px;border-collapse:collapse;overflow:hidden;">
        <thead>
          <tr style="background-color:#FEE2E2;">
            <th align="left" style="padding:8px 10px;font-size:11px;font-weight:800;text-transform:uppercase;color:#7F1D1D;border-bottom:1.5px solid #00142F;">Barang</th>
            <th align="right" style="padding:8px 10px;font-size:11px;font-weight:800;text-transform:uppercase;color:#7F1D1D;border-bottom:1.5px solid #00142F;">Sisa Stok</th>
            <th align="right" style="padding:8px 10px;font-size:11px;font-weight:800;text-transform:uppercase;color:#7F1D1D;border-bottom:1.5px solid #00142F;">Keterangan</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

function renderExpiringBatchesSection(items: ExpiringBatchItem[]): string {
  if (items.length === 0) {
    return `
      <div style="margin-bottom:12px;">
        <h2 style="margin:0 0 8px;font-size:14px;font-weight:800;color:#00142F;">
          Batch Mendekati Kedaluwarsa / FEFO (0)
        </h2>
        <div style="padding:12px 14px;border:1.5px solid #CBD5E1;border-radius:6px;background-color:#F8FAFC;font-size:13px;color:#334155;">
          Tidak ada batch yang mendekati tanggal kedaluwarsa.
        </div>
      </div>
    `;
  }

  const rows = items
    .map((item) => {
      const isOverdue = item.daysLeft <= 0;
      const statusLabel = isOverdue ? "Lewat EXP" : `Sisa ${item.daysLeft} hari`;
      const statusColor = isOverdue ? "#B91C1C" : "#92400E";
      const statusBg = isOverdue ? "#FEE2E2" : "#FEF3C7";
      return `
        <tr>
          <td style="padding:9px 10px;border-bottom:1px solid #E2E8F0;font-size:13px;color:#00142F;">
            <div style="font-weight:700;">${escapeHtml(item.productName)}</div>
            <div style="font-size:11px;color:#64748B;">Batch ${escapeHtml(item.batchCode)} · ${escapeHtml(item.qty)} ${escapeHtml(item.unit)}</div>
          </td>
          <td style="padding:9px 10px;border-bottom:1px solid #E2E8F0;font-size:12px;color:#00142F;text-align:right;white-space:nowrap;">
            ${escapeHtml(formatDateId(item.expiryDate))}
          </td>
          <td style="padding:9px 10px;border-bottom:1px solid #E2E8F0;text-align:right;white-space:nowrap;">
            <span style="display:inline-block;padding:2px 7px;border-radius:4px;background-color:${statusBg};color:${statusColor};font-size:11px;font-weight:800;">
              ${escapeHtml(statusLabel)}
            </span>
          </td>
        </tr>
      `;
    })
    .join("");

  return `
    <div style="margin-bottom:12px;">
      <h2 style="margin:0 0 8px;font-size:14px;font-weight:800;color:#00142F;">
        Batch Mendekati Kedaluwarsa / FEFO (${items.length})
      </h2>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1.5px solid #00142F;border-radius:6px;border-collapse:collapse;overflow:hidden;">
        <thead>
          <tr style="background-color:#FEF3C7;">
            <th align="left" style="padding:8px 10px;font-size:11px;font-weight:800;text-transform:uppercase;color:#78350F;border-bottom:1.5px solid #00142F;">Produk &amp; Batch</th>
            <th align="right" style="padding:8px 10px;font-size:11px;font-weight:800;text-transform:uppercase;color:#78350F;border-bottom:1.5px solid #00142F;">Tgl EXP</th>
            <th align="right" style="padding:8px 10px;font-size:11px;font-weight:800;text-transform:uppercase;color:#78350F;border-bottom:1.5px solid #00142F;">Status</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

function renderPendingActionsSection(items: PendingApprovalItem[]): string {
  if (items.length === 0) {
    return `
      <div style="margin-bottom:12px;">
        <h2 style="margin:0 0 8px;font-size:14px;font-weight:800;color:#00142F;">
          Usulan Persetujuan Menunggu (0)
        </h2>
        <div style="padding:12px 14px;border:1.5px solid #CBD5E1;border-radius:6px;background-color:#F8FAFC;font-size:13px;color:#334155;">
          Tidak ada usulan persetujuan yang sedang menunggu.
        </div>
      </div>
    `;
  }

  const rows = items
    .map(
      (item) => `
        <tr>
          <td style="padding:9px 10px;border-bottom:1px solid #E2E8F0;font-size:13px;color:#00142F;">
            <div style="font-weight:700;">${escapeHtml(item.title)}</div>
            <div style="font-size:12px;color:#475569;margin-top:2px;">${escapeHtml(item.summary)}</div>
          </td>
          <td style="padding:9px 10px;border-bottom:1px solid #E2E8F0;text-align:right;white-space:nowrap;vertical-align:top;">
            <span style="display:inline-block;padding:2px 7px;border-radius:4px;background-color:#E0F2FE;color:#075985;font-size:11px;font-weight:800;">
              ${escapeHtml(item.createdByAgent)}
            </span>
          </td>
        </tr>
      `
    )
    .join("");

  return `
    <div style="margin-bottom:12px;">
      <h2 style="margin:0 0 8px;font-size:14px;font-weight:800;color:#00142F;">
        Usulan Persetujuan Menunggu (${items.length})
      </h2>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1.5px solid #00142F;border-radius:6px;border-collapse:collapse;overflow:hidden;">
        <thead>
          <tr style="background-color:#E0F2FE;">
            <th align="left" style="padding:8px 10px;font-size:11px;font-weight:800;text-transform:uppercase;color:#0C4A6E;border-bottom:1.5px solid #00142F;">Usulan &amp; Ringkasan</th>
            <th align="right" style="padding:8px 10px;font-size:11px;font-weight:800;text-transform:uppercase;color:#0C4A6E;border-bottom:1.5px solid #00142F;">Agen</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

export function buildAlertEmailHtml(data: AlertEmailData): string {
  const greeting = data.ownerName ? `Halo ${data.ownerName},` : "Halo,";
  const approvals = data.pendingActions ?? [];
  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.5;color:#1E293B;">
      ${escapeHtml(greeting)} berikut laporan terjadwal untuk <strong>${escapeHtml(
        data.storeName
      )}</strong> mengenai stok kritis, batch mendekati kedaluwarsa (FEFO), dan usulan persetujuan.
    </p>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:18px;">
      <tr>
        <td width="33%" style="padding-right:4px;vertical-align:top;">
          <div style="padding:10px;border:1.5px solid #00142F;border-radius:6px;background-color:#FEE2E2;text-align:center;">
            <div style="font-size:10px;font-weight:800;text-transform:uppercase;color:#7F1D1D;">Stok Kritis</div>
            <div style="margin-top:2px;font-size:18px;font-weight:800;color:#991B1B;">${data.lowStockItems.length}</div>
          </div>
        </td>
        <td width="33%" style="padding:0 4px;vertical-align:top;">
          <div style="padding:10px;border:1.5px solid #00142F;border-radius:6px;background-color:#FEF3C7;text-align:center;">
            <div style="font-size:10px;font-weight:800;text-transform:uppercase;color:#78350F;">Hampir EXP</div>
            <div style="margin-top:2px;font-size:18px;font-weight:800;color:#92400E;">${data.expiringBatches.length}</div>
          </div>
        </td>
        <td width="33%" style="padding-left:4px;vertical-align:top;">
          <div style="padding:10px;border:1.5px solid #00142F;border-radius:6px;background-color:#E0F2FE;text-align:center;">
            <div style="font-size:10px;font-weight:800;text-transform:uppercase;color:#0C4A6E;">Persetujuan</div>
            <div style="margin-top:2px;font-size:18px;font-weight:800;color:#075985;">${approvals.length}</div>
          </div>
        </td>
      </tr>
    </table>

    ${renderLowStockSection(data.lowStockItems)}
    ${renderExpiringBatchesSection(data.expiringBatches)}
    ${renderPendingActionsSection(approvals)}
  `;

  return wrapEmailLayout({
    badgeText: "Laporan Terjadwal WARVIS",
    title: `Stok Kritis, FEFO & Persetujuan · ${data.storeName}`,
    subtitle: `${data.lowStockItems.length} stok kritis · ${data.expiringBatches.length} batch FEFO · ${approvals.length} persetujuan${
      data.generatedAt ? ` · ${data.generatedAt}` : ""
    }`,
    bodyHtml,
  });
}

export function buildDailySummaryEmailHtml(data: DailySummaryEmailData): string {
  const greeting = data.ownerName ? `Halo ${data.ownerName},` : "Halo,";
  const topRows =
    data.topProducts.length > 0
      ? data.topProducts
          .map(
            (p, idx) => `
          <tr>
            <td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;font-size:13px;color:#00142F;">
              <strong>${idx + 1}.</strong> ${escapeHtml(p.name)}
            </td>
            <td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;font-size:13px;color:#334155;text-align:right;white-space:nowrap;">
              ${escapeHtml(p.qty)} terjual
            </td>
            <td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;font-size:13px;font-weight:700;color:#00142F;text-align:right;white-space:nowrap;">
              ${escapeHtml(formatRupiah(p.revenue))}
            </td>
          </tr>
        `
          )
          .join("")
      : `
          <tr>
            <td colspan="3" style="padding:12px 10px;font-size:13px;color:#475569;text-align:center;">
              Belum ada transaksi tercatat hari ini.
            </td>
          </tr>
        `;

  const bodyHtml = `
    <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#1E293B;">
      ${escapeHtml(greeting)} berikut ringkasan kas harian <strong>${escapeHtml(
        data.storeName
      )}</strong> untuk <strong>${escapeHtml(data.dateLabel)}</strong>.
    </p>

    <!-- KPI Cards -->
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:20px;">
      <tr>
        <td width="50%" style="padding-right:6px;vertical-align:top;">
          <div style="padding:14px;border:2px solid #00142F;border-radius:6px;background-color:#FEF9C3;">
            <div style="font-size:11px;font-weight:800;text-transform:uppercase;color:#78350F;">Total Omzet Hari Ini</div>
            <div style="margin-top:4px;font-size:20px;font-weight:800;color:#00142F;">
              ${escapeHtml(formatRupiah(data.totalRevenue))}
            </div>
          </div>
        </td>
        <td width="50%" style="padding-left:6px;vertical-align:top;">
          <div style="padding:14px;border:2px solid #00142F;border-radius:6px;background-color:#F8FAFC;">
            <div style="font-size:11px;font-weight:800;text-transform:uppercase;color:#475569;">Jumlah Transaksi</div>
            <div style="margin-top:4px;font-size:20px;font-weight:800;color:#00142F;">
              ${escapeHtml(data.transactionCount)} transaksi
            </div>
          </div>
        </td>
      </tr>
    </table>

    <!-- Top Products -->
    <div style="margin-bottom:20px;">
      <h2 style="margin:0 0 8px;font-size:14px;font-weight:800;color:#00142F;">
        Produk Terlaris Hari Ini
      </h2>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1.5px solid #00142F;border-radius:6px;border-collapse:collapse;overflow:hidden;">
        <thead>
          <tr style="background-color:#E2E8F0;">
            <th align="left" style="padding:8px 10px;font-size:11px;font-weight:800;text-transform:uppercase;color:#00142F;border-bottom:1.5px solid #00142F;">Produk</th>
            <th align="right" style="padding:8px 10px;font-size:11px;font-weight:800;text-transform:uppercase;color:#00142F;border-bottom:1.5px solid #00142F;">Qty</th>
            <th align="right" style="padding:8px 10px;font-size:11px;font-weight:800;text-transform:uppercase;color:#00142F;border-bottom:1.5px solid #00142F;">Subtotal</th>
          </tr>
        </thead>
        <tbody>${topRows}</tbody>
      </table>
    </div>

    ${renderLowStockSection(data.lowStockItems)}
    ${renderExpiringBatchesSection(data.expiringBatches)}
  `;

  return wrapEmailLayout({
    badgeText: "Ringkasan Kas Harian",
    title: `Laporan Harian · ${data.storeName}`,
    subtitle: `${data.dateLabel} · ${data.transactionCount} transaksi · ${formatRupiah(
      data.totalRevenue
    )}`,
    bodyHtml,
  });
}

export function buildCustomNotificationEmailHtml(data: CustomEmailData): string {
  const greeting = data.ownerName ? `Halo ${data.ownerName},` : "Halo,";
  const safeParagraphs = data.message
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map(
      (line) =>
        `<p style="margin:0 0 10px;font-size:14px;line-height:1.55;color:#1E293B;">${escapeHtml(
          line
        )}</p>`
    )
    .join("");

  const bodyHtml = `
    <p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:#1E293B;">
      ${escapeHtml(greeting)}
    </p>
    ${safeParagraphs}
  `;

  return wrapEmailLayout({
    badgeText: "Notifikasi WARVIS",
    title: data.title,
    subtitle: data.storeName,
    bodyHtml,
  });
}

export function buildOtpEmailHtml(data: OtpEmailData): string {
  const greeting = data.name ? `Halo ${data.name},` : "Halo,";
  const expiresMinutes = data.expiresMinutes ?? 10;
  const storeInfo = data.storeName
    ? ` untuk mendaftarkan toko <strong>${escapeHtml(data.storeName)}</strong>`
    : "";

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.55;color:#1E293B;">
      ${escapeHtml(greeting)} gunakan kode verifikasi berikut${storeInfo} di <strong>WARVIS</strong>:
    </p>

    <div style="margin:20px 0;padding:22px 16px;background-color:#FEF9C3;border:2px solid #00142F;border-radius:8px;text-align:center;">
      <div style="font-size:11px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:#78350F;margin-bottom:8px;">
        Kode Verifikasi OTP
      </div>
      <div style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,'Liberation Mono','Courier New',monospace;font-size:36px;font-weight:800;line-height:1.2;letter-spacing:0.28em;color:#00142F;user-select:all;-webkit-user-select:all;padding-left:0.28em;">
        ${escapeHtml(data.code)}
      </div>
      <div style="margin-top:10px;font-size:12px;font-weight:700;color:#92400E;">
        Berlaku selama ${escapeHtml(expiresMinutes)} menit
      </div>
    </div>

    <div style="margin:18px 0 0;padding:12px 14px;background-color:#F8FAFC;border:1.5px solid #CBD5E1;border-radius:6px;font-size:12px;line-height:1.5;color:#334155;">
      <strong>Tips keamanan:</strong> Jangan bagikan kode ini kepada siapa pun. Jika Anda tidak merasa melakukan pendaftaran akun di WARVIS, abaikan saja email ini.
    </div>
  `;

  return wrapEmailLayout({
    badgeText: "Verifikasi Akun",
    title: "Kode OTP Registrasi WARVIS",
    subtitle: data.storeName
      ? `Konfirmasi email pendaftaran · ${data.storeName}`
      : "Konfirmasi alamat email akun Anda",
    bodyHtml,
    footerNote:
      "Email ini dikirim otomatis oleh WARVIS untuk memverifikasi pendaftaran akun Anda. Kode OTP hanya dapat digunakan satu kali.",
  });
}
