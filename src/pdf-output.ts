import { PDFDocument, rgb, type PDFFont } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import type { ReviewedSelection } from "./core/reviewed-selection";

let fontData: Uint8Array | undefined;
export async function prepareFont(url: string) {
  if (fontData) return;
  const response = await fetch(url);
  if (!response.ok) throw Error("Fuente PDF no disponible.");
  fontData = new Uint8Array(await response.arrayBuffer());
}

function sanitizeText(text: string, supported: Set<number>): string {
  let out = "";
  for (const ch of text.replace(/\t/g, "    ")) {
    const cp = ch.codePointAt(0)!;
    if (cp === 0x0a || cp === 0x0d) out += "\n";
    else if (supported.has(cp)) out += ch;
    else if (cp >= 0xfe00 && cp <= 0xfe0f) continue; // variation selector
    else if (cp === 0x200d) continue; // ZWJ
    else out += "?";
  }
  return out;
}

function wrapText(
  text: string,
  font: PDFFont,
  size: number,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r\n?/g, "\n").split("\n")) {
    let line = "";
    let width = 0;
    for (const ch of paragraph) {
      const advance = font.widthOfTextAtSize(ch, size);
      if (width + advance > maxWidth && line.length > 0) {
        lines.push(line);
        line = ch;
        width = advance;
      } else {
        line += ch;
        width += advance;
      }
    }
    lines.push(line);
  }
  return lines.length ? lines : [""];
}

export async function renderPdf(
  input: string | ReviewedSelection,
  url: string,
) {
  await prepareFont(url);
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(fontData!, { subset: true });
  const supported = new Set(font.getCharacterSet());

  if (typeof input !== "string" && input.kind === "table") {
    const rows = JSON.parse(input.text) as string[][];
    const colCount = Math.max(1, rows[0]?.length ?? 1);
    const landscape = colCount > 5;
    const pageW = landscape ? 842 : 595;
    const pageH = landscape ? 595 : 842;
    const margin = 36;
    const usableW = pageW - margin * 2;
    const fontSize = colCount > 8 ? 7.5 : colCount > 5 ? 8.5 : 9.5;
    const lineH = fontSize + 3.5;
    const padX = 4;
    const padY = 4;
    const colW = usableW / colCount;
    const innerW = Math.max(18, colW - padX * 2);

    let page = doc.addPage([pageW, pageH]);
    let y = pageH - margin;

    const drawRow = (cells: string[], isHeader: boolean) => {
      const wrapped = cells.map((cell) =>
        wrapText(sanitizeText(cell, supported), font, fontSize, innerW),
      );
      const maxLines = Math.max(1, ...wrapped.map((l) => l.length));
      const rowH = maxLines * lineH + padY * 2;

      if (y - rowH < margin) {
        page = doc.addPage([pageW, pageH]);
        y = pageH - margin;
        if (!isHeader && rows.length > 1) drawRow(rows[0]!, true);
      }

      const rowBottom = y - rowH;
      if (isHeader) {
        page.drawRectangle({
          x: margin,
          y: rowBottom,
          width: usableW,
          height: rowH,
          color: rgb(0.93, 0.95, 0.98),
        });
      }
      for (let c = 0; c < colCount; c++) {
        const x = margin + c * colW;
        page.drawRectangle({
          x,
          y: rowBottom,
          width: colW,
          height: rowH,
          borderColor: rgb(0.78, 0.81, 0.86),
          borderWidth: 0.5,
        });
        const lines = wrapped[c] ?? [""];
        for (let l = 0; l < lines.length; l++) {
          if (lines[l]) {
            page.drawText(lines[l]!, {
              x: x + padX,
              y: y - padY - fontSize - l * lineH,
              font,
              size: fontSize,
              color: rgb(0.1, 0.12, 0.16),
            });
          }
        }
      }
      y = rowBottom;
    };

    for (let r = 0; r < rows.length; r++) {
      drawRow(rows[r]!, r === 0 && rows.length > 1);
    }
    return new Uint8Array(await doc.save());
  }

  const text = sanitizeText(
    typeof input === "string" ? input : input.text,
    supported,
  );
  let page = doc.addPage([595, 842]),
    y = 792;
  for (const line of wrapText(text, font, 10, 500)) {
    if (y < 50) {
      page = doc.addPage([595, 842]);
      y = 792;
    }
    if (line) page.drawText(line, { x: 44, y, font, size: 10 });
    y -= 16;
  }
  return new Uint8Array(await doc.save());
}
