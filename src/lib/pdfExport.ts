/**
 * Lightweight zero-dependency A4 Landscape PDF table generator (PDF 1.4).
 * Produces a direct downloadable .pdf Blob without opening a blocking window.print() popup.
 */

export interface PdfTableOptions {
  title: string;
  meta: Array<[string, string, string, string]>;
  headers: string[];
  rows: Array<Array<string | number>>;
  summaryRow?: Array<string | number>;
  filename: string;
}

function sanitizePdfText(input: unknown): string {
  return String(input ?? "")
    .replace(/[—–]/g, "-")
    .replace(/[•·]/g, "-")
    .replace(/[≤]/g, "<=")
    .replace(/[≥]/g, ">=")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapePdfStr(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function fitText(text: unknown, maxWidthPt: number, fontSize: number): string {
  const clean = sanitizePdfText(text);
  const avgCharPt = fontSize * 0.52;
  const maxChars = Math.max(3, Math.floor(maxWidthPt / avgCharPt));
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(1, maxChars - 2))}..`;
}

export function downloadTablePdf(opts: PdfTableOptions): void {
  const PAGE_W = 841.89;
  const PAGE_H = 595.28;
  const MARGIN_X = 32;
  const USABLE_W = PAGE_W - MARGIN_X * 2;
  const BOTTOM_Y = 36;

  // Compute proportional column widths from header + sample rows
  const colCount = opts.headers.length;
  const weights = opts.headers.map((h, ci) => {
    let maxLen = sanitizePdfText(h).length;
    for (const r of opts.rows.slice(0, 40)) {
      const len = sanitizePdfText(r[ci]).length;
      if (len > maxLen) maxLen = len;
    }
    if (opts.summaryRow) {
      const len = sanitizePdfText(opts.summaryRow[ci]).length;
      if (len > maxLen) maxLen = len;
    }
    if (ci === 0 && (h === "No" || h === "#")) return 4;
    return Math.min(34, Math.max(8, maxLen));
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0) || colCount;
  const colWidths = weights.map((w) => (w / totalWeight) * USABLE_W);

  const pages: string[] = [];
  let cmds: string[] = [];

  const drawRect = (
    x: number,
    yBottom: number,
    w: number,
    h: number,
    fillRgb?: [number, number, number],
    strokeRgb?: [number, number, number],
    lineWidth = 0.8
  ) => {
    cmds.push("q");
    if (fillRgb) cmds.push(`${fillRgb[0]} ${fillRgb[1]} ${fillRgb[2]} rg`);
    if (strokeRgb) {
      cmds.push(`${lineWidth} w`);
      cmds.push(`${strokeRgb[0]} ${strokeRgb[1]} ${strokeRgb[2]} RG`);
    }
    cmds.push(`${x.toFixed(2)} ${yBottom.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re`);
    if (fillRgb && strokeRgb) cmds.push("B");
    else if (fillRgb) cmds.push("f");
    else cmds.push("S");
    cmds.push("Q");
  };

  const drawText = (
    text: string,
    x: number,
    y: number,
    font: "F1" | "F2",
    size: number,
    rgb: [number, number, number]
  ) => {
    cmds.push("BT");
    cmds.push(`/${font} ${size} Tf`);
    cmds.push(`${rgb[0]} ${rgb[1]} ${rgb[2]} rg`);
    cmds.push(`1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm`);
    cmds.push(`(${escapePdfStr(text)}) Tj`);
    cmds.push("ET");
  };

  const NAVY: [number, number, number] = [0, 0.078, 0.184];
  const GOLD: [number, number, number] = [0.992, 0.8, 0.133];
  const LIGHT_GOLD: [number, number, number] = [0.996, 0.976, 0.765];
  const ZEBRA: [number, number, number] = [0.973, 0.98, 0.988];
  const WHITE: [number, number, number] = [1, 1, 1];
  const BORDER: [number, number, number] = [0.796, 0.835, 0.882];

  const drawTableHeader = (yTop: number): number => {
    const h = 22;
    let x = MARGIN_X;
    for (let i = 0; i < colCount; i++) {
      const cw = colWidths[i];
      drawRect(x, yTop - h, cw, h, NAVY, NAVY, 0.8);
      const txt = fitText(opts.headers[i], cw - 10, 9);
      drawText(txt, x + 5, yTop - 14.5, "F2", 9, GOLD);
      x += cw;
    }
    return yTop - h;
  };

  const startNewPage = (isFirst: boolean): number => {
    if (cmds.length > 0) {
      pages.push(cmds.join("\n"));
      cmds = [];
    }
    let y = PAGE_H - 32;

    // Top banner
    const bannerH = isFirst ? 30 : 24;
    drawRect(MARGIN_X, y - bannerH, USABLE_W, bannerH, NAVY, NAVY, 1.2);
    drawText(
      fitText(opts.title, USABLE_W - 20, isFirst ? 13 : 10),
      MARGIN_X + 10,
      y - (isFirst ? 19 : 15),
      "F2",
      isFirst ? 13 : 10,
      GOLD
    );
    y -= bannerH + 8;

    if (isFirst && opts.meta.length > 0) {
      const rowH = 18;
      const lblW = 95;
      const valW = (USABLE_W - lblW * 2) / 2;
      for (const [l1, v1, l2, v2] of opts.meta) {
        let x = MARGIN_X;
        drawRect(x, y - rowH, lblW, rowH, LIGHT_GOLD, BORDER, 0.6);
        drawText(fitText(l1, lblW - 8, 8.5), x + 5, y - 12, "F2", 8.5, NAVY);
        x += lblW;

        drawRect(x, y - rowH, valW, rowH, WHITE, BORDER, 0.6);
        drawText(fitText(v1, valW - 8, 8.5), x + 5, y - 12, "F1", 8.5, NAVY);
        x += valW;

        drawRect(x, y - rowH, lblW, rowH, LIGHT_GOLD, BORDER, 0.6);
        drawText(fitText(l2, lblW - 8, 8.5), x + 5, y - 12, "F2", 8.5, NAVY);
        x += lblW;

        drawRect(x, y - rowH, valW, rowH, WHITE, BORDER, 0.6);
        drawText(fitText(v2, valW - 8, 8.5), x + 5, y - 12, "F1", 8.5, NAVY);
        y -= rowH;
      }
      y -= 10;
    }

    return drawTableHeader(y);
  };

  let cursorY = startNewPage(true);
  const ROW_H = 19;

  if (opts.rows.length === 0) {
    drawRect(MARGIN_X, cursorY - 26, USABLE_W, 26, WHITE, BORDER, 0.6);
    drawText("Tidak ada data.", MARGIN_X + 10, cursorY - 16, "F1", 9, NAVY);
    cursorY -= 26;
  } else {
    opts.rows.forEach((row, rIdx) => {
      if (cursorY - ROW_H < BOTTOM_Y) {
        cursorY = startNewPage(false);
      }
      let x = MARGIN_X;
      const bg = rIdx % 2 === 1 ? ZEBRA : WHITE;
      for (let cIdx = 0; cIdx < colCount; cIdx++) {
        const cw = colWidths[cIdx];
        drawRect(x, cursorY - ROW_H, cw, ROW_H, bg, BORDER, 0.5);
        const val = row[cIdx];
        const isNum = typeof val === "number";
        const txt = fitText(val, cw - 10, 8.5);
        const tx = isNum
          ? Math.max(x + 4, x + cw - 5 - txt.length * 4.5)
          : x + 5;
        drawText(txt, tx, cursorY - 12.5, "F1", 8.5, NAVY);
        x += cw;
      }
      cursorY -= ROW_H;
    });
  }

  if (opts.summaryRow && opts.summaryRow.length > 0) {
    if (cursorY - ROW_H < BOTTOM_Y) {
      cursorY = startNewPage(false);
    }
    let x = MARGIN_X;
    for (let cIdx = 0; cIdx < colCount; cIdx++) {
      const cw = colWidths[cIdx];
      drawRect(x, cursorY - ROW_H, cw, ROW_H, LIGHT_GOLD, NAVY, 0.8);
      const val = opts.summaryRow[cIdx];
      const isNum = typeof val === "number";
      const txt = fitText(val, cw - 10, 8.5);
      const tx = isNum
        ? Math.max(x + 4, x + cw - 5 - txt.length * 4.6)
        : x + 5;
      drawText(txt, tx, cursorY - 12.5, "F2", 8.5, NAVY);
      x += cw;
    }
  }

  pages.push(cmds.join("\n"));

  // Assemble valid PDF 1.4 binary
  // Object 1: Catalog, 2: Pages, 3: Helvetica, 4: Helvetica-Bold,
  // 5..(5+N-1): Page objects, (5+N)..(5+2N-1): Content streams
  const numPages = pages.length;
  const pageKids = pages.map((_, i) => `${5 + i} 0 R`).join(" ");
  const objects: string[] = [
    `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`,
    `2 0 obj\n<< /Type /Pages /Kids [${pageKids}] /Count ${numPages} >>\nendobj\n`,
    `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n`,
    `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n`,
  ];

  pages.forEach((_, i) => {
    const contentId = 5 + numPages + i;
    objects.push(
      `${5 + i} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );
  });

  const encoder = new TextEncoder();
  pages.forEach((stream, i) => {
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
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = opts.filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
