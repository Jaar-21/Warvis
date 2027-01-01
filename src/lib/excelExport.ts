import { downloadBlobFile } from "@/lib/utils";

export interface ExcelTableOptions {
  title: string;
  sheetName?: string;
  meta: Array<[string, string, string, string]>;
  headers: string[];
  rows: Array<Array<string | number>>;
  summaryRow?: Array<string | number>;
  rightAlignColumns?: number[];
  currencyColumns?: number[];
  filename: string;
}

function sanitizeExcelText(input: unknown): string {
  return String(input ?? "")
    .replace(/[—–]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

export async function downloadTableExcel(opts: ExcelTableOptions): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "WARVIS";
  workbook.created = new Date();

  const safeSheetName = sanitizeExcelText(opts.sheetName || "Laporan")
    .replace(/[\\/?*[\]:]/g, " ")
    .slice(0, 31) || "Laporan";

  const sheet = workbook.addWorksheet(safeSheetName, {
    pageSetup: {
      paperSize: 9, // A4
      orientation: opts.headers.length >= 6 ? "landscape" : "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  const colCount = Math.max(4, opts.headers.length);
  const rightAligned = new Set<number>(opts.rightAlignColumns ?? []);
  const currencyCols = new Set<number>(opts.currencyColumns ?? []);

  const NAVY_HEX = "FF00142F";
  const GOLD_HEX = "FFFDCC22";
  const WHITE_HEX = "FFFFFFFF";
  const SLATE_DARK_HEX = "FF1E293B";
  const SLATE_MUTED_HEX = "FF475569";
  const ZEBRA_HEX = "FFF8FAFC";
  const TOTAL_BG_HEX = "FFF1F5F9";
  const BORDER_HEX = "FFE2E8F0";

  // Title Row
  const titleRow = sheet.addRow([`WARVIS · ${sanitizeExcelText(opts.title)}`]);
  sheet.mergeCells(titleRow.number, 1, titleRow.number, colCount);
  titleRow.height = 28;
  const titleCell = titleRow.getCell(1);
  titleCell.font = {
    name: "Calibri",
    size: 14,
    bold: true,
    color: { argb: NAVY_HEX },
  };
  titleCell.alignment = { vertical: "middle", horizontal: "left" };
  titleCell.border = {
    bottom: { style: "medium", color: { argb: GOLD_HEX } },
  };

  // Info Block (Meta)
  for (const [l1, v1, l2, v2] of opts.meta) {
    const r = sheet.addRow([]);
    r.height = 20;

    const c1 = r.getCell(1);
    c1.value = sanitizeExcelText(l1);
    c1.font = { name: "Calibri", size: 10, bold: true, color: { argb: SLATE_MUTED_HEX } };
    c1.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA_HEX } };
    c1.alignment = { vertical: "middle", horizontal: "left" };

    const c2 = r.getCell(2);
    c2.value = sanitizeExcelText(v1);
    c2.font = { name: "Calibri", size: 10, color: { argb: SLATE_DARK_HEX } };
    c2.alignment = { vertical: "middle", horizontal: "left", wrapText: true };

    const c3 = r.getCell(3);
    c3.value = sanitizeExcelText(l2);
    c3.font = { name: "Calibri", size: 10, bold: true, color: { argb: SLATE_MUTED_HEX } };
    c3.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA_HEX } };
    c3.alignment = { vertical: "middle", horizontal: "left" };

    if (colCount > 4) {
      sheet.mergeCells(r.number, 4, r.number, colCount);
    }
    const c4 = r.getCell(4);
    c4.value = sanitizeExcelText(v2);
    c4.font = { name: "Calibri", size: 10, color: { argb: SLATE_DARK_HEX } };
    c4.alignment = { vertical: "middle", horizontal: "left", wrapText: true };

    for (let ci = 1; ci <= colCount; ci++) {
      r.getCell(ci).border = {
        top: { style: "thin", color: { argb: BORDER_HEX } },
        bottom: { style: "thin", color: { argb: BORDER_HEX } },
        left: { style: "thin", color: { argb: BORDER_HEX } },
        right: { style: "thin", color: { argb: BORDER_HEX } },
      };
    }
  }

  // Blank spacer
  const spacer = sheet.addRow([]);
  spacer.height = 10;

  // Table Header
  const headerRow = sheet.addRow(opts.headers.map((h) => sanitizeExcelText(h)));
  headerRow.height = 24;
  headerRow.eachCell((cell, colNumber) => {
    const idx = colNumber - 1;
    const isRight = rightAligned.has(idx);
    cell.font = { name: "Calibri", size: 10.5, bold: true, color: { argb: WHITE_HEX } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY_HEX } };
    cell.alignment = {
      vertical: "middle",
      horizontal: isRight ? "right" : "left",
      wrapText: true,
    };
    cell.border = {
      top: { style: "thin", color: { argb: NAVY_HEX } },
      bottom: { style: "thin", color: { argb: NAVY_HEX } },
      left: { style: "thin", color: { argb: BORDER_HEX } },
      right: { style: "thin", color: { argb: BORDER_HEX } },
    };
  });

  // Track max length per column for auto-width
  const colMaxLen = opts.headers.map((h) => sanitizeExcelText(h).length);

  // Body Rows
  if (opts.rows.length === 0) {
    const emptyRow = sheet.addRow(["Tidak ada data pada periode atau filter ini."]);
    sheet.mergeCells(emptyRow.number, 1, emptyRow.number, colCount);
    emptyRow.height = 24;
    const cell = emptyRow.getCell(1);
    cell.font = { name: "Calibri", size: 10, italic: true, color: { argb: SLATE_MUTED_HEX } };
    cell.alignment = { vertical: "middle", horizontal: "center" };
    cell.border = {
      top: { style: "thin", color: { argb: BORDER_HEX } },
      bottom: { style: "thin", color: { argb: BORDER_HEX } },
      left: { style: "thin", color: { argb: BORDER_HEX } },
      right: { style: "thin", color: { argb: BORDER_HEX } },
    };
  } else {
    opts.rows.forEach((rowVals, rIdx) => {
      const normalized = rowVals.map((v) =>
        typeof v === "number" ? v : sanitizeExcelText(v)
      );
      const excelRow = sheet.addRow(normalized);
      const isZebra = rIdx % 2 === 1;

      normalized.forEach((val, ci) => {
        const strLen =
          typeof val === "number"
            ? currencyCols.has(ci)
              ? `Rp ${val.toLocaleString("id-ID")}`.length
              : String(val).length
            : String(val).length;
        if (strLen > (colMaxLen[ci] ?? 0)) {
          colMaxLen[ci] = strLen;
        }

        const cell = excelRow.getCell(ci + 1);
        const isNum = typeof val === "number" || rightAligned.has(ci);
        cell.font = { name: "Calibri", size: 10, color: { argb: SLATE_DARK_HEX } };
        if (isZebra) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA_HEX } };
        }
        cell.alignment = {
          vertical: "top",
          horizontal: isNum ? "right" : "left",
          wrapText: true,
        };
        if (typeof val === "number") {
          cell.numFmt = currencyCols.has(ci) ? '"Rp "#,##0' : "#,##0";
        }
        cell.border = {
          top: { style: "thin", color: { argb: BORDER_HEX } },
          bottom: { style: "thin", color: { argb: BORDER_HEX } },
          left: { style: "thin", color: { argb: BORDER_HEX } },
          right: { style: "thin", color: { argb: BORDER_HEX } },
        };
      });
    });
  }

  // Summary / TOTAL Row
  if (opts.summaryRow && opts.summaryRow.length > 0 && opts.rows.length > 0) {
    const normalizedSum = opts.summaryRow.map((v) =>
      typeof v === "number" ? v : sanitizeExcelText(v)
    );
    const sumRow = sheet.addRow(normalizedSum);
    sumRow.height = 24;

    normalizedSum.forEach((val, ci) => {
      const strLen =
        typeof val === "number"
          ? currencyCols.has(ci)
            ? `Rp ${val.toLocaleString("id-ID")}`.length
            : String(val).length
          : String(val).length;
      if (strLen > (colMaxLen[ci] ?? 0)) {
        colMaxLen[ci] = strLen;
      }

      const cell = sumRow.getCell(ci + 1);
      const isNum = typeof val === "number" || rightAligned.has(ci);
      cell.font = { name: "Calibri", size: 10.5, bold: true, color: { argb: NAVY_HEX } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOTAL_BG_HEX } };
      cell.alignment = {
        vertical: "middle",
        horizontal: isNum ? "right" : "left",
        wrapText: true,
      };
      if (typeof val === "number") {
        cell.numFmt = currencyCols.has(ci) ? '"Rp "#,##0' : "#,##0";
      }
      cell.border = {
        top: { style: "medium", color: { argb: NAVY_HEX } },
        bottom: { style: "medium", color: { argb: NAVY_HEX } },
        left: { style: "thin", color: { argb: BORDER_HEX } },
        right: { style: "thin", color: { argb: BORDER_HEX } },
      };
    });
  }

  // Auto column widths (generous padding so numbers never render as ###)
  for (let ci = 0; ci < opts.headers.length; ci++) {
    const col = sheet.getColumn(ci + 1);
    const header = opts.headers[ci];
    if (ci === 0 && (header === "No" || header === "#")) {
      col.width = 7;
      continue;
    }
    const contentWidth = colMaxLen[ci] ?? 10;
    col.width = Math.min(44, Math.max(12, contentWidth + 5));
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  downloadBlobFile(blob, opts.filename);
}
