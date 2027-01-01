import { downloadBlobFile } from "@/lib/utils";

/**
 * Zero-dependency A4 PDF table generator (PDF 1.4).
 * Produces a direct downloadable .pdf Blob without opening a blocking window.print() popup,
 * compatible with desktop browsers and Android WebView file bridge.
 */

export interface PdfTableOptions {
  title: string;
  meta: Array<[string, string, string, string]>;
  headers: string[];
  rows: Array<Array<string | number>>;
  summaryRow?: Array<string | number>;
  filename: string;
  appName?: string;
  storeName?: string;
  exportedAt?: string;
  filterLabel?: string;
  footerLeft?: string;
  footerRight?: string;
  orientation?: "auto" | "portrait" | "landscape";
  rightAlignColumns?: number[];
}

function sanitizePdfText(input: unknown): string {
  return String(input ?? "")
    .replace(/[—–]/g, "-")
    .replace(/[•·]/g, "·")
    .replace(/[≤]/g, "<=")
    .replace(/[≥]/g, ">=")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapePdfStr(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function estimateTextWidth(text: string, fontSize: number, bold = false): number {
  const factor = bold ? 0.55 : 0.51;
  return text.length * fontSize * factor;
}

function fitText(text: unknown, maxWidthPt: number, fontSize: number, bold = false): string {
  const clean = sanitizePdfText(text);
  if (estimateTextWidth(clean, fontSize, bold) <= maxWidthPt) return clean;
  const avgCharPt = fontSize * (bold ? 0.55 : 0.51);
  const maxChars = Math.max(3, Math.floor(maxWidthPt / avgCharPt));
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(1, maxChars - 2))}..`;
}

function wrapText(text: unknown, maxWidthPt: number, fontSize: number, bold = false): string[] {
  const clean = sanitizePdfText(text);
  if (!clean) return [""];
  const avgCharPt = fontSize * (bold ? 0.55 : 0.51);
  const maxChars = Math.max(4, Math.floor(maxWidthPt / avgCharPt));
  if (clean.length <= maxChars) return [clean];

  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (!current) {
      if (word.length <= maxChars) {
        current = word;
      } else {
        // Hard-break long unbroken tokens
        for (let i = 0; i < word.length; i += maxChars) {
          const chunk = word.slice(i, i + maxChars);
          if (i + maxChars < word.length) lines.push(chunk);
          else current = chunk;
        }
      }
      continue;
    }

    const candidate = `${current} ${word}`;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      lines.push(current);
      if (word.length <= maxChars) {
        current = word;
      } else {
        current = "";
        for (let i = 0; i < word.length; i += maxChars) {
          const chunk = word.slice(i, i + maxChars);
          if (i + maxChars < word.length) lines.push(chunk);
          else current = chunk;
        }
      }
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [""];
}

function isNumericDisplay(val: string | number): boolean {
  if (typeof val === "number") return true;
  const s = sanitizePdfText(val);
  return /^-?\s*Rp\s*[\d.,]+$/i.test(s) || /^-?[\d.,]+%?$/.test(s);
}

export function downloadTablePdf(opts: PdfTableOptions): void {
  const orientationMode = opts.orientation ?? "auto";
  const useLandscape =
    orientationMode === "landscape" ||
    (orientationMode === "auto" && opts.headers.length >= 6);

  const PAGE_W = useLandscape ? 841.89 : 595.28;
  const PAGE_H = useLandscape ? 595.28 : 841.89;
  const MARGIN_X = 50; // ~17.6mm
  const MARGIN_TOP = 48; // ~17mm
  const MARGIN_BOTTOM = 48; // ~17mm
  const FOOTER_CLEARANCE = MARGIN_BOTTOM + 20;
  const USABLE_W = PAGE_W - MARGIN_X * 2;

  const colCount = opts.headers.length;
  const rightAligned = new Set<number>(opts.rightAlignColumns ?? []);
  if (rightAligned.size === 0) {
    for (let ci = 0; ci < colCount; ci++) {
      const hasNumericSample = opts.rows
        .slice(0, 25)
        .some((r) => r[ci] !== undefined && r[ci] !== "" && isNumericDisplay(r[ci]));
      if (hasNumericSample && ci > 0) rightAligned.add(ci);
    }
  }

  // Proportional column widths based on header + sampled data
  const weights = opts.headers.map((h, ci) => {
    let maxLen = sanitizePdfText(h).length;
    for (const r of opts.rows.slice(0, 40)) {
      const len = sanitizePdfText(r[ci]).length;
      if (len > maxLen) maxLen = len;
    }
    if (opts.summaryRow && opts.summaryRow[ci] !== undefined) {
      const len = sanitizePdfText(opts.summaryRow[ci]).length;
      if (len > maxLen) maxLen = len;
    }
    if (ci === 0 && (h === "No" || h === "#" || h === "Cek")) return 4.5;
    return Math.min(34, Math.max(8, maxLen));
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0) || colCount;
  const colWidths = weights.map((w) => (w / totalWeight) * USABLE_W);

  const NAVY: [number, number, number] = [0, 0.078, 0.184];
  const GOLD: [number, number, number] = [0.992, 0.8, 0.133];
  const SLATE_DARK: [number, number, number] = [0.118, 0.161, 0.231];
  const SLATE_MUTED: [number, number, number] = [0.392, 0.455, 0.545];
  const META_BG: [number, number, number] = [0.973, 0.98, 0.988];
  const ZEBRA: [number, number, number] = [0.973, 0.98, 0.988];
  const TOTAL_BG: [number, number, number] = [0.945, 0.961, 0.976];
  const WHITE: [number, number, number] = [1, 1, 1];
  const BORDER: [number, number, number] = [0.886, 0.91, 0.941];

  const pages: string[] = [];
  let cmds: string[] = [];

  const drawRect = (
    target: string[],
    x: number,
    yBottom: number,
    w: number,
    h: number,
    fillRgb?: [number, number, number],
    strokeRgb?: [number, number, number],
    lineWidth = 0.6
  ) => {
    target.push("q");
    if (fillRgb) target.push(`${fillRgb[0]} ${fillRgb[1]} ${fillRgb[2]} rg`);
    if (strokeRgb) {
      target.push(`${lineWidth} w`);
      target.push(`${strokeRgb[0]} ${strokeRgb[1]} ${strokeRgb[2]} RG`);
    }
    target.push(`${x.toFixed(2)} ${yBottom.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re`);
    if (fillRgb && strokeRgb) target.push("B");
    else if (fillRgb) target.push("f");
    else target.push("S");
    target.push("Q");
  };

  const drawLine = (
    target: string[],
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    rgb: [number, number, number],
    lineWidth = 0.8
  ) => {
    target.push("q");
    target.push(`${lineWidth} w`);
    target.push(`${rgb[0]} ${rgb[1]} ${rgb[2]} RG`);
    target.push(`${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
    target.push("Q");
  };

  const drawText = (
    target: string[],
    text: string,
    x: number,
    y: number,
    font: "F1" | "F2",
    size: number,
    rgb: [number, number, number]
  ) => {
    target.push("BT");
    target.push(`/${font} ${size} Tf`);
    target.push(`${rgb[0]} ${rgb[1]} ${rgb[2]} rg`);
    target.push(`1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm`);
    target.push(`(${escapePdfStr(text)}) Tj`);
    target.push("ET");
  };

  const drawLogoMark = (target: string[], x: number, yBottom: number, size: number) => {
    drawRect(target, x, yBottom, size, size, NAVY, NAVY, 0.8);
    // Yellow corner accent bar inside mark
    drawRect(target, x + 2.5, yBottom + 2.5, size - 5, 3, GOLD);
    drawText(target, "W", x + size * 0.22, yBottom + size * 0.34, "F2", size * 0.48, WHITE);
  };

  const drawTableHeader = (yTop: number): number => {
    const h = 24;
    let x = MARGIN_X;
    for (let i = 0; i < colCount; i++) {
      const cw = colWidths[i];
      drawRect(cmds, x, yTop - h, cw, h, NAVY, NAVY, 0.6);
      const txt = fitText(opts.headers[i], cw - 12, 8.5, true);
      const isRight = rightAligned.has(i);
      const tx = isRight
        ? Math.max(x + 6, x + cw - 6 - estimateTextWidth(txt, 8.5, true))
        : x + 6;
      drawText(cmds, txt, tx, yTop - 15.5, "F2", 8.5, WHITE);
      x += cw;
    }
    return yTop - h;
  };

  const startNewPage = (isFirst: boolean): number => {
    if (cmds.length > 0) {
      pages.push(cmds.join("\n"));
      cmds = [];
    }

    let y = PAGE_H - MARGIN_TOP;
    const appName = sanitizePdfText(opts.appName || "WARVIS");
    const cleanTitle = sanitizePdfText(opts.title);

    if (isFirst) {
      const logoSize = 28;
      drawLogoMark(cmds, MARGIN_X, y - logoSize, logoSize);

      const textX = MARGIN_X + logoSize + 10;
      const rightColW = 190;
      const leftMaxW = USABLE_W - logoSize - 10 - rightColW - 12;

      drawText(cmds, appName, textX, y - 8, "F2", 8, SLATE_MUTED);
      drawText(
        cmds,
        fitText(cleanTitle, leftMaxW, 14, true),
        textX,
        y - 23,
        "F2",
        14,
        NAVY
      );
      if (opts.storeName) {
        drawText(
          cmds,
          fitText(opts.storeName, leftMaxW, 9, false),
          textX,
          y - 35,
          "F1",
          9,
          SLATE_MUTED
        );
      }

      if (opts.exportedAt) {
        const expTxt = fitText(`Diekspor: ${opts.exportedAt}`, rightColW, 8.5, false);
        const expX = PAGE_W - MARGIN_X - estimateTextWidth(expTxt, 8.5, false);
        drawText(cmds, expTxt, expX, y - 12, "F1", 8.5, SLATE_MUTED);
      }
      if (opts.filterLabel) {
        const fltTxt = fitText(opts.filterLabel, rightColW, 8.5, false);
        const fltX = PAGE_W - MARGIN_X - estimateTextWidth(fltTxt, 8.5, false);
        drawText(cmds, fltTxt, fltX, y - 24, "F1", 8.5, SLATE_MUTED);
      }

      y -= opts.storeName ? 44 : 36;
      drawLine(cmds, MARGIN_X, y, PAGE_W - MARGIN_X, y, NAVY, 1.4);
      drawLine(cmds, MARGIN_X, y - 1.8, MARGIN_X + 72, y - 1.8, GOLD, 2.2);
      y -= 12;

      if (opts.meta.length > 0) {
        const rowH = 18;
        const lblW = 92;
        const valW = (USABLE_W - lblW * 2) / 2;
        for (const [l1, v1, l2, v2] of opts.meta) {
          let x = MARGIN_X;
          drawRect(cmds, x, y - rowH, lblW, rowH, META_BG, BORDER, 0.6);
          drawText(cmds, fitText(l1, lblW - 10, 8, true), x + 6, y - 12, "F2", 8, SLATE_MUTED);
          x += lblW;

          drawRect(cmds, x, y - rowH, valW, rowH, WHITE, BORDER, 0.6);
          drawText(cmds, fitText(v1, valW - 10, 8.5, false), x + 6, y - 12, "F1", 8.5, SLATE_DARK);
          x += valW;

          drawRect(cmds, x, y - rowH, lblW, rowH, META_BG, BORDER, 0.6);
          drawText(cmds, fitText(l2, lblW - 10, 8, true), x + 6, y - 12, "F2", 8, SLATE_MUTED);
          x += lblW;

          drawRect(cmds, x, y - rowH, valW, rowH, WHITE, BORDER, 0.6);
          drawText(cmds, fitText(v2, valW - 10, 8.5, false), x + 6, y - 12, "F1", 8.5, SLATE_DARK);
          y -= rowH;
        }
        y -= 12;
      }
    } else {
      drawText(cmds, `${appName} · ${fitText(cleanTitle, USABLE_W - 180, 9.5, true)}`, MARGIN_X, y - 10, "F2", 9.5, NAVY);
      if (opts.storeName) {
        const stTxt = fitText(opts.storeName, 170, 8.5, false);
        const stX = PAGE_W - MARGIN_X - estimateTextWidth(stTxt, 8.5, false);
        drawText(cmds, stTxt, stX, y - 10, "F1", 8.5, SLATE_MUTED);
      }
      y -= 18;
      drawLine(cmds, MARGIN_X, y, PAGE_W - MARGIN_X, y, NAVY, 1);
      drawLine(cmds, MARGIN_X, y - 1.5, MARGIN_X + 48, y - 1.5, GOLD, 1.8);
      y -= 10;
    }

    return drawTableHeader(y);
  };

  let cursorY = startNewPage(true);
  const CELL_FONT = 8.5;
  const LINE_H = 11.5;

  if (opts.rows.length === 0) {
    drawRect(cmds, MARGIN_X, cursorY - 28, USABLE_W, 28, WHITE, BORDER, 0.6);
    drawText(cmds, "Tidak ada data pada periode atau filter ini.", MARGIN_X + 10, cursorY - 17, "F1", 9, SLATE_MUTED);
    cursorY -= 28;
  } else {
    opts.rows.forEach((row, rIdx) => {
      const cellLines = row.map((val, cIdx) => {
        const cw = colWidths[cIdx];
        return wrapText(val, cw - 12, CELL_FONT, false);
      });
      const maxLines = Math.max(1, ...cellLines.map((l) => l.length));
      const rowH = Math.max(20, maxLines * LINE_H + 8);

      if (cursorY - rowH < FOOTER_CLEARANCE) {
        cursorY = startNewPage(false);
      }

      let x = MARGIN_X;
      const bg = rIdx % 2 === 1 ? ZEBRA : WHITE;
      for (let cIdx = 0; cIdx < colCount; cIdx++) {
        const cw = colWidths[cIdx];
        drawRect(cmds, x, cursorY - rowH, cw, rowH, bg, BORDER, 0.5);
        const lines = cellLines[cIdx];
        const isRight = rightAligned.has(cIdx);
        lines.forEach((line, lIdx) => {
          const tx = isRight
            ? Math.max(x + 6, x + cw - 6 - estimateTextWidth(line, CELL_FONT, false))
            : x + 6;
          const ty = cursorY - 12.5 - lIdx * LINE_H;
          drawText(cmds, line, tx, ty, "F1", CELL_FONT, SLATE_DARK);
        });
        x += cw;
      }
      cursorY -= rowH;
    });
  }

  if (opts.summaryRow && opts.summaryRow.length > 0) {
    const sumLines = opts.summaryRow.map((val, cIdx) =>
      wrapText(val, colWidths[cIdx] - 12, CELL_FONT, true)
    );
    const maxLines = Math.max(1, ...sumLines.map((l) => l.length));
    const sumH = Math.max(22, maxLines * LINE_H + 8);

    if (cursorY - sumH < FOOTER_CLEARANCE) {
      cursorY = startNewPage(false);
    }

    let x = MARGIN_X;
    for (let cIdx = 0; cIdx < colCount; cIdx++) {
      const cw = colWidths[cIdx];
      drawRect(cmds, x, cursorY - sumH, cw, sumH, TOTAL_BG, BORDER, 0.6);
      drawLine(cmds, x, cursorY, x + cw, cursorY, NAVY, 1.1);
      drawLine(cmds, x, cursorY - sumH, x + cw, cursorY - sumH, NAVY, 1.1);
      const lines = sumLines[cIdx];
      const isRight = rightAligned.has(cIdx);
      lines.forEach((line, lIdx) => {
        const tx = isRight
          ? Math.max(x + 6, x + cw - 6 - estimateTextWidth(line, CELL_FONT, true))
          : x + 6;
        const ty = cursorY - 13.5 - lIdx * LINE_H;
        drawText(cmds, line, tx, ty, "F2", CELL_FONT, NAVY);
      });
      x += cw;
    }
  }

  pages.push(cmds.join("\n"));

  // Append clean footer with page numbers ("Halaman X dari Y") on every page
  const totalPages = pages.length;
  const footerLeftText = sanitizePdfText(
    opts.footerLeft ||
      (opts.exportedAt
        ? `Dicetak melalui WARVIS · ${opts.exportedAt}`
        : "Dicetak melalui WARVIS")
  );

  const finalizedPages = pages.map((pageStream, pageIdx) => {
    const footerCmds: string[] = [];
    const ruleY = MARGIN_BOTTOM + 6;
    const textY = MARGIN_BOTTOM - 6;
    drawLine(footerCmds, MARGIN_X, ruleY, PAGE_W - MARGIN_X, ruleY, BORDER, 0.7);
    drawText(footerCmds, fitText(footerLeftText, USABLE_W * 0.58, 7.5, false), MARGIN_X, textY, "F1", 7.5, SLATE_MUTED);

    const pageStr = `Halaman ${pageIdx + 1} dari ${totalPages}`;
    const rightStr = opts.footerRight
      ? `${sanitizePdfText(opts.footerRight)}  |  ${pageStr}`
      : pageStr;
    const rightTxt = fitText(rightStr, USABLE_W * 0.4, 7.5, false);
    const rightX = PAGE_W - MARGIN_X - estimateTextWidth(rightTxt, 7.5, false);
    drawText(footerCmds, rightTxt, rightX, textY, "F1", 7.5, SLATE_MUTED);

    return `${pageStream}\n${footerCmds.join("\n")}`;
  });

  // Assemble valid PDF 1.4 binary
  // Object 1: Catalog, 2: Pages, 3: Helvetica, 4: Helvetica-Bold,
  // 5..(5+N-1): Page objects, (5+N)..(5+2N-1): Content streams
  const numPages = finalizedPages.length;
  const pageKids = finalizedPages.map((_, i) => `${5 + i} 0 R`).join(" ");
  const objects: string[] = [
    `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`,
    `2 0 obj\n<< /Type /Pages /Kids [${pageKids}] /Count ${numPages} >>\nendobj\n`,
    `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n`,
    `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n`,
  ];

  finalizedPages.forEach((_, i) => {
    const contentId = 5 + numPages + i;
    objects.push(
      `${5 + i} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );
  });

  const encoder = new TextEncoder();
  finalizedPages.forEach((stream, i) => {
    const streamBytes = encoder.encode(stream).length;
    objects.push(
      `${5 + numPages + i} 0 obj\n<< /Length ${streamBytes} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  });

  let pdfStr = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(encoder.encode(pdfStr).length);
    pdfStr += obj;
  }

  const xrefOffset = encoder.encode(pdfStr).length;
  pdfStr += `xref\n0 ${objects.length + 1}\n`;
  pdfStr += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i++) {
    pdfStr += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdfStr += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  const blob = new Blob([encoder.encode(pdfStr)], { type: "application/pdf" });
  downloadBlobFile(blob, opts.filename);
}
