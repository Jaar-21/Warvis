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
  const titleRow = sheet.addRow([`WARVIS | ${sanitizeExcelText(opts.title)}`]);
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

  // Info Block (Meta) — merge label/value cells cleanly so nothing clips in narrow col A
  const metaRows: Array<{
    row: ReturnType<typeof sheet.addRow>;
    v1: string;
    v2: string;
    leftValStart: number;
    leftValEnd: number;
    rightValStart: number;
    rightValEnd: number;
  }> = [];

  for (const [l1, v1Raw, l2, v2Raw] of opts.meta) {
    const r = sheet.addRow([]);
    const v1 = sanitizeExcelText(v1Raw);
    const v2 = sanitizeExcelText(v2Raw);

    let leftLblStart = 1;
    let leftLblEnd = 1;
    let leftValStart = 2;
    let leftValEnd = 2;
    let rightLblCol = 3;
    let rightValStart = 4;
    let rightValEnd = colCount;

    if (colCount >= 6) {
      leftLblStart = 1;
      leftLblEnd = 2;
      leftValStart = 3;
      leftValEnd = 4;
      rightLblCol = 5;
      rightValStart = 6;
      rightValEnd = colCount;
    } else if (colCount === 5) {
      leftLblStart = 1;
      leftLblEnd = 2;
      leftValStart = 3;
      leftValEnd = 3;
      rightLblCol = 4;
      rightValStart = 5;
      rightValEnd = 5;
    }

    if (leftLblEnd > leftLblStart) {
      sheet.mergeCells(r.number, leftLblStart, r.number, leftLblEnd);
    }
    const cLeftLbl = r.getCell(leftLblStart);
    cLeftLbl.value = sanitizeExcelText(l1);
    cLeftLbl.font = { name: "Calibri", size: 10, bold: true, color: { argb: SLATE_MUTED_HEX } };
    cLeftLbl.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA_HEX } };
    cLeftLbl.alignment = { vertical: "middle", horizontal: "left", wrapText: true };

    if (leftValEnd > leftValStart) {
      sheet.mergeCells(r.number, leftValStart, r.number, leftValEnd);
    }
    const cLeftVal = r.getCell(leftValStart);
    cLeftVal.value = v1;
    cLeftVal.font = { name: "Calibri", size: 10, color: { argb: SLATE_DARK_HEX } };
    cLeftVal.alignment = { vertical: "middle", horizontal: "left", wrapText: true };

    const cRightLbl = r.getCell(rightLblCol);
    cRightLbl.value = sanitizeExcelText(l2);
    cRightLbl.font = { name: "Calibri", size: 10, bold: true, color: { argb: SLATE_MUTED_HEX } };
    cRightLbl.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA_HEX } };
    cRightLbl.alignment = { vertical: "middle", horizontal: "left", wrapText: true };

    if (rightValEnd > rightValStart) {
      sheet.mergeCells(r.number, rightValStart, r.number, rightValEnd);
    }
    const cRightVal = r.getCell(rightValStart);
    cRightVal.value = v2;
    cRightVal.font = { name: "Calibri", size: 10, color: { argb: SLATE_DARK_HEX } };
    cRightVal.alignment = { vertical: "middle", horizontal: "left", wrapText: true };

    for (let ci = 1; ci <= colCount; ci++) {
      r.getCell(ci).border = {
        top: { style: "thin", color: { argb: BORDER_HEX } },
        bottom: { style: "thin", color: { argb: BORDER_HEX } },
        left: { style: "thin", color: { argb: BORDER_HEX } },
        right: { style: "thin", color: { argb: BORDER_HEX } },
      };
    }

    metaRows.push({
      row: r,
      v1,
      v2,
      leftValStart,
      leftValEnd,
      rightValStart,
      rightValEnd,
    });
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

  // Auto column widths (explicit width for every column, min 10 except No/#)
  const colWidths: number[] = [];
  for (let ci = 0; ci < colCount; ci++) {
    const col = sheet.getColumn(ci + 1);
    const header = opts.headers[ci] || "";
    let width: number;
    if (ci === 0 && (header === "No" || header === "#") && colCount >= 5) {
      width = 7;
    } else {
      const contentWidth = colMaxLen[ci] ?? 10;
      width = Math.min(44, Math.max(11, contentWidth + 5));
    }
    // Ensure right-side metadata label column (col 5 when >=6, col 4 when ==5) fits labels like "Tanggal Ekspor"
    if ((colCount >= 6 && ci === 4) || (colCount === 5 && ci === 3)) {
      width = Math.max(width, 16);
    }
    col.width = width;
    colWidths.push(width);
  }

  // Adjust metadata row heights dynamically based on actual merged column widths
  for (const metaItem of metaRows) {
    let leftWidth = 0;
    for (let c = metaItem.leftValStart; c <= metaItem.leftValEnd; c++) {
      leftWidth += colWidths[c - 1] ?? 12;
    }
    let rightWidth = 0;
    for (let c = metaItem.rightValStart; c <= metaItem.rightValEnd; c++) {
      rightWidth += colWidths[c - 1] ?? 12;
    }
    const leftLines = Math.max(1, Math.ceil(metaItem.v1.length / Math.max(10, leftWidth - 2)));
    const rightLines = Math.max(1, Math.ceil(metaItem.v2.length / Math.max(10, rightWidth - 2)));
    const maxMetaLines = Math.max(leftLines, rightLines);
    metaItem.row.height = Math.max(25, maxMetaLines * 14 + 10);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  downloadBlobFile(blob, opts.filename);
}
