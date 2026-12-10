import {
  PDFArray,
  PDFContentStream,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFRef,
  decodePDFRawStream,
  rgb,
  type PDFFont,
} from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import type { Block } from "./adapters/types";
import { Collection } from "./adapters/types";
import { readPdf } from "./adapters/pdf";
import { restoreResponse } from "./core/response-map";
import type { RestoreFileResult } from "./ooxml-rewrite";

let fontBytesCache: Uint8Array | undefined;
async function loadFontBytes(url: string): Promise<Uint8Array> {
  if (fontBytesCache) return fontBytesCache;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Fuente PDF local no disponible.");
  fontBytesCache = new Uint8Array(await res.arrayBuffer());
  return fontBytesCache;
}

export interface PdfRedactionBox {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  replacement: string;
  original: string;
}

type Matrix = [number, number, number, number, number, number];
function mul(a: Matrix, b: Matrix): Matrix {
  return [
    a[0] * b[0] + a[1] * b[2],
    a[0] * b[1] + a[1] * b[3],
    a[2] * b[0] + a[3] * b[2],
    a[2] * b[1] + a[3] * b[3],
    a[4] * b[0] + a[5] * b[2] + b[4],
    a[4] * b[1] + a[5] * b[3] + b[5],
  ];
}

function applyPoint(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

interface StreamToken {
  kind: "num" | "str" | "hex" | "arr" | "word" | "dict" | "ws" | "comment";
  raw: string;
  start: number;
  end: number;
}

function tokenizePdfStream(src: string): StreamToken[] {
  const tokens: StreamToken[] = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i]!;
    if (/\s/.test(ch)) {
      const start = i;
      while (i < n && /\s/.test(src[i]!)) i++;
      tokens.push({ kind: "ws", raw: src.slice(start, i), start, end: i });
      continue;
    }
    if (ch === "%") {
      const start = i;
      while (i < n && src[i] !== "\n" && src[i] !== "\r") i++;
      tokens.push({ kind: "comment", raw: src.slice(start, i), start, end: i });
      continue;
    }
    if (ch === "(") {
      const start = i;
      let depth = 1;
      i++;
      while (i < n && depth > 0) {
        if (src[i] === "\\") i += 2;
        else {
          if (src[i] === "(") depth++;
          else if (src[i] === ")") depth--;
          i++;
        }
      }
      tokens.push({ kind: "str", raw: src.slice(start, i), start, end: i });
      continue;
    }
    if (ch === "<" && src[i + 1] === "<") {
      const start = i;
      let depth = 1;
      i += 2;
      while (i < n && depth > 0) {
        if (src[i] === "<" && src[i + 1] === "<") {
          depth++;
          i += 2;
        } else if (src[i] === ">" && src[i + 1] === ">") {
          depth--;
          i += 2;
        } else i++;
      }
      tokens.push({ kind: "dict", raw: src.slice(start, i), start, end: i });
      continue;
    }
    if (ch === "<") {
      const start = i;
      i++;
      while (i < n && src[i] !== ">") i++;
      if (i < n) i++;
      tokens.push({ kind: "hex", raw: src.slice(start, i), start, end: i });
      continue;
    }
    if (ch === "[") {
      const start = i;
      let depth = 1;
      i++;
      while (i < n && depth > 0) {
        if (src[i] === "(") {
          let p = 1;
          i++;
          while (i < n && p > 0) {
            if (src[i] === "\\") i += 2;
            else {
              if (src[i] === "(") p++;
              else if (src[i] === ")") p--;
              i++;
            }
          }
        } else {
          if (src[i] === "[") depth++;
          else if (src[i] === "]") depth--;
          i++;
        }
      }
      tokens.push({ kind: "arr", raw: src.slice(start, i), start, end: i });
      continue;
    }
    const start = i;
    if (ch === "/") {
      i++;
      while (i < n && !/[\s()<>\[\]{}/%]/.test(src[i]!)) i++;
      tokens.push({ kind: "word", raw: src.slice(start, i), start, end: i });
      continue;
    }
    while (i < n && !/[\s()<>\[\]{}/%]/.test(src[i]!)) i++;
    if (i === start) i++;
    const raw = src.slice(start, i);
    const kind = /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(raw) ? "num" : "word";
    tokens.push({ kind, raw, start, end: i });
  }
  return tokens;
}

function decodePdfLiteralString(raw: string): string {
  if (!raw.startsWith("(") || !raw.endsWith(")")) return raw;
  const inner = raw.slice(1, -1);
  let out = "";
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i]!;
    if (c !== "\\") {
      out += c;
      continue;
    }
    const nxt = inner[++i];
    if (nxt === undefined) break;
    if (nxt === "n") out += "\n";
    else if (nxt === "r") out += "\r";
    else if (nxt === "t") out += "\t";
    else if (/[0-7]/.test(nxt)) {
      let oct = nxt;
      if (/[0-7]/.test(inner[i + 1] || "")) oct += inner[++i];
      if (/[0-7]/.test(inner[i + 1] || "")) oct += inner[++i];
      out += String.fromCharCode(parseInt(oct, 8));
    } else out += nxt;
  }
  return out;
}

function extractOperatorText(arg: StreamToken): string {
  if (arg.kind === "str") return decodePdfLiteralString(arg.raw);
  if (arg.kind === "arr") {
    let out = "";
    for (const m of arg.raw.matchAll(/\((?:\\.|[^\\()])*\)/g)) {
      out += decodePdfLiteralString(m[0]);
    }
    return out;
  }
  return "";
}

/**
 * Strip/blank PDF text operators (`Tj`, `TJ`, `'`, `"`) in a content stream whose
 * rendered position falls inside any redaction box OR whose text carries a redacted literal
 * on the same vertical line as a redaction box.
 * Preserves graphics, lines, rectangles, colors, and non-redacted text.
 */
function redactContentStreamText(
  streamText: string,
  boxes: readonly PdfRedactionBox[],
): string {
  if (!boxes.length) return streamText;
  const tokens = tokenizePdfStream(streamText);
  const stack: Matrix[] = [];
  let ctm: Matrix = [1, 0, 0, 1, 0, 0];
  let tm: Matrix = [1, 0, 0, 1, 0, 0];
  let tlm: Matrix = [1, 0, 0, 1, 0, 0];
  let leading = 0;

  const operands: StreamToken[] = [];
  const edits: Array<{ start: number; end: number; replacement: string }> = [];

  const num = (idx: number) => Number(operands[idx]?.raw ?? NaN);

  for (const tok of tokens) {
    if (tok.kind === "ws" || tok.kind === "comment") continue;
    if (tok.kind !== "word") {
      operands.push(tok);
      continue;
    }

    const op = tok.raw;
    if (op === "q") {
      stack.push([...ctm] as Matrix);
    } else if (op === "Q") {
      ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0];
    } else if (op === "cm" && operands.length >= 6) {
      const m: Matrix = [
        num(operands.length - 6),
        num(operands.length - 5),
        num(operands.length - 4),
        num(operands.length - 3),
        num(operands.length - 2),
        num(operands.length - 1),
      ];
      if (m.every(Number.isFinite)) ctm = mul(m, ctm);
    } else if (op === "BT") {
      tm = [1, 0, 0, 1, 0, 0];
      tlm = [1, 0, 0, 1, 0, 0];
    } else if (op === "Tm" && operands.length >= 6) {
      const m: Matrix = [
        num(operands.length - 6),
        num(operands.length - 5),
        num(operands.length - 4),
        num(operands.length - 3),
        num(operands.length - 2),
        num(operands.length - 1),
      ];
      if (m.every(Number.isFinite)) {
        tm = m;
        tlm = [...m] as Matrix;
      }
    } else if ((op === "Td" || op === "TD") && operands.length >= 2) {
      const tx = num(operands.length - 2);
      const ty = num(operands.length - 1);
      if (Number.isFinite(tx) && Number.isFinite(ty)) {
        if (op === "TD") leading = -ty;
        tlm = mul([1, 0, 0, 1, tx, ty], tlm);
        tm = [...tlm] as Matrix;
      }
    } else if (op === "TL" && operands.length >= 1) {
      const l = num(operands.length - 1);
      if (Number.isFinite(l)) leading = l;
    } else if (op === "T*") {
      tlm = mul([1, 0, 0, 1, 0, -leading], tlm);
      tm = [...tlm] as Matrix;
    } else if (
      (op === "Tj" || op === "TJ" || op === "'" || op === '"') &&
      operands.length >= 1
    ) {
      if (op === "'") {
        tlm = mul([1, 0, 0, 1, 0, -leading], tlm);
        tm = [...tlm] as Matrix;
      } else if (op === '"' && operands.length >= 3) {
        tlm = mul([1, 0, 0, 1, 0, -leading], tlm);
        tm = [...tlm] as Matrix;
      }
      const argTok = operands.at(-1)!;
      const [px, py] = applyPoint(mul(tm, ctm), 0, 0);
      const decodedText = extractOperatorText(argTok);

      // Check if operator origin falls inside any redaction box OR shares line with a redaction and contains redacted literal
      const hit = boxes.some((b) => {
        const yOverlap =
          py >= b.y - Math.max(6, b.height * 0.65) &&
          py <= b.y + b.height + Math.max(6, b.height * 0.65);
        if (!yOverlap) return false;
        const xOverlap = px >= b.x - 14 && px <= b.x + b.width + 6;
        if (xOverlap) return true;
        if (b.original.length >= 3 && decodedText) {
          const origFold = b.original.trim().toLowerCase();
          const decFold = decodedText.toLowerCase();
          if (decFold.includes(origFold)) return true;
        }
        return false;
      });

      if (hit) {
        if (op === "TJ" || op === "Tj") {
          edits.push({
            start: argTok.start,
            end: tok.end,
            replacement: "() Tj",
          });
        } else if (op === "'") {
          edits.push({
            start: argTok.start,
            end: tok.end,
            replacement: "() '",
          });
        } else if (op === '"' && operands.length >= 3) {
          edits.push({
            start: operands[operands.length - 3]!.start,
            end: tok.end,
            replacement: '0 0 () "',
          });
        }
      }
    }
    operands.length = 0;
  }

  if (!edits.length) return streamText;
  let out = streamText;
  for (let i = edits.length - 1; i >= 0; i--) {
    const e = edits[i]!;
    out = out.slice(0, e.start) + e.replacement + out.slice(e.end);
  }
  return out;
}

function sanitizeForFont(text: string, font: PDFFont): string {
  const supported = new Set(font.getCharacterSet());
  let out = "";
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (supported.has(cp)) out += ch;
    else out += "?";
  }
  return out;
}

/**
 * Compute per-page redaction bounding boxes by mapping transformed/removed substrings
 * inside PDF blocks to their recorded PdfTextSpan coordinates.
 */
export function buildPdfRedactions(
  blocks: readonly Block[],
  approvedValues: ReadonlyMap<string, { text: string }>,
): PdfRedactionBox[] {
  const boxes: PdfRedactionBox[] = [];
  for (const b of blocks) {
    if (b.reviewOnly || !b.pdfSpans?.length) continue;
    const approved = approvedValues.get(b.id);
    const nextText = approved ? approved.text : "";
    if (nextText === b.text) continue;

    if (!nextText) {
      // Whole block suppressed/omitted -> redact every span
      for (const sp of b.pdfSpans) {
        boxes.push({
          page: sp.page,
          x: sp.x,
          y: sp.y,
          width: sp.width,
          height: sp.height,
          fontSize: sp.fontSize,
          replacement: "",
          original: b.text.slice(sp.start, sp.end),
        });
      }
      continue;
    }

    // Align changed lines cleanly so multiple redactions on the same line never corrupt surrounding text.
    const origLines = b.text.split("\n");
    const nextLines = nextText.split("\n");
    let origOffset = 0;
    const maxLines = Math.max(origLines.length, nextLines.length);
    for (let li = 0; li < maxLines; li++) {
      const oLine = origLines[li] ?? "";
      const nLine = nextLines[li] ?? "";
      const lineStart = origOffset;
      const lineEnd = origOffset + oLine.length;
      origOffset = lineEnd + 1;
      if (oLine === nLine) continue;

      const lineSpans = b.pdfSpans.filter(
        (sp) => sp.end > lineStart && sp.start < lineEnd,
      );
      if (!lineSpans.length) continue;

      // Group contiguous spans on this line; if one span holds the whole line, replace the line cleanly.
      const first = lineSpans[0]!;
      let minX = first.x;
      let maxX = first.x + first.width;
      let minY = first.y;
      let maxH = first.height;
      for (const sp of lineSpans) {
        minX = Math.min(minX, sp.x);
        maxX = Math.max(maxX, sp.x + sp.width);
        minY = Math.min(minY, sp.y);
        maxH = Math.max(maxH, sp.height);
      }

      boxes.push({
        page: first.page,
        x: minX,
        y: minY,
        width: Math.max(10, maxX - minX),
        height: Math.max(8, maxH),
        fontSize: first.fontSize,
        replacement: nLine,
        original: oLine,
      });
    }
  }
  return boxes;
}

/**
 * Rewrite an original PDF in-place:
 * 1. Physically removes redacted text operators (`Tj`/`TJ`/`'`/`"`) from PDF content streams.
 * 2. Strips PDF /Info metadata (Author, Title, Creator, Producer, etc.).
 * 3. Draws opaque redaction masks + replacement tags (`[CLIENTE_1]`, etc.) preserving layout.
 */
export async function rewritePdfInPlace(
  originalBytes: Uint8Array,
  boxes: readonly PdfRedactionBox[],
  fontUrl: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await PDFDocument.load(originalBytes, {
    updateMetadata: false,
    ignoreEncryption: false,
  });
  doc.setTitle("");
  doc.setAuthor("");
  doc.setSubject("");
  doc.setKeywords([]);
  doc.setCreator("");
  doc.setProducer("");

  doc.registerFontkit(fontkit);
  const fontBytes = await loadFontBytes(fontUrl);
  const font = await doc.embedFont(fontBytes, { subset: true });

  const byPage = new Map<number, PdfRedactionBox[]>();
  for (const b of boxes) {
    if (!byPage.has(b.page)) byPage.set(b.page, []);
    byPage.get(b.page)!.push(b);
  }

  const pages = doc.getPages();
  for (const [pageNum, pageBoxes] of byPage) {
    const page = pages[pageNum - 1];
    if (!page) continue;

    // 1. Physically strip redacted text operators from page content streams
    const contentsRef = page.node.get(PDFName.of("Contents"));
    const refs: PDFRef[] = [];
    if (contentsRef instanceof PDFRef) refs.push(contentsRef);
    else if (contentsRef instanceof PDFArray) {
      for (let i = 0; i < contentsRef.size(); i++) {
        const item = contentsRef.get(i);
        if (item instanceof PDFRef) refs.push(item);
      }
    }

    for (const ref of refs) {
      const streamObj = doc.context.lookup(ref);
      if (!(streamObj instanceof PDFRawStream)) continue;
      let decodedBytes: Uint8Array;
      try {
        decodedBytes = decodePDFRawStream(streamObj).decode();
      } catch {
        continue;
      }
      const streamText = new TextDecoder("latin1").decode(decodedBytes);
      const redactedText = redactContentStreamText(streamText, pageBoxes);
      if (redactedText !== streamText) {
        const nextBytes = new Uint8Array(redactedText.length);
        for (let i = 0; i < redactedText.length; i++)
          nextBytes[i] = redactedText.charCodeAt(i) & 0xff;
        const newStream = doc.context.flateStream(nextBytes);
        doc.context.assign(ref, newStream);
      }
    }

    // 2. Draw opaque redaction masks + replacement tags on top
    for (const box of pageBoxes) {
      const safeLabel = sanitizeForFont(box.replacement, font);
      const size = Math.max(7, Math.min(18, box.fontSize || box.height || 10));
      let drawWidth = box.width;
      if (safeLabel) {
        const labelW = font.widthOfTextAtSize(safeLabel, size);
        drawWidth = Math.max(box.width, labelW + 4);
      }
      page.drawRectangle({
        x: Math.max(0, box.x - 1.5),
        y: Math.max(0, box.y - box.height * 0.2),
        width: drawWidth + 3,
        height: Math.max(10, box.height * 1.15),
        color: rgb(0.97, 0.98, 0.97),
        borderColor: safeLabel ? rgb(0.75, 0.82, 0.77) : undefined,
        borderWidth: safeLabel ? 0.4 : 0,
      });
      if (safeLabel) {
        const labelW = font.widthOfTextAtSize(safeLabel, size);
        const fittedSize =
          labelW > drawWidth ? Math.max(6, size * (drawWidth / labelW)) : size;
        page.drawText(safeLabel, {
          x: box.x,
          y: box.y,
          font,
          size: fittedSize,
          color: rgb(0.11, 0.25, 0.19),
        });
      }
    }
  }

  const saved = await doc.save();
  const out = new Uint8Array(saved.byteLength);
  out.set(saved);
  return out;
}

/**
 * Restore `[TAG_N]` placeholders and substituted numbers in-place inside a PDF
 * (whether originally obfuscated by Pliego or returned with AI edits).
 */
export async function restorePdfInPlace(
  pdfBytes: Uint8Array,
  map: ReadonlyMap<string, string>,
  numeric: boolean,
  fontUrl: string,
  parseBlocks?: (bytes: Uint8Array) => Promise<Block[]>,
): Promise<RestoreFileResult> {
  // Pass a detached-safe copy to pdfjs so pdfBytes remains intact for PDFDocument.load.
  const scanCopy = new Uint8Array(pdfBytes);
  const blocks = parseBlocks
    ? await parseBlocks(scanCopy)
    : await (async () => {
        const out = new Collection();
        await readPdf(scanCopy, out, () => {});
        return out.blocks;
      })();
  const approved = new Map<string, { text: string }>();
  const unknownSet = new Set<string>();
  let replacements = 0;

  for (const b of blocks) {
    const r = restoreResponse(b.text, map, numeric);
    for (const u of r.unknown) unknownSet.add(u);
    approved.set(b.id, { text: r.text });
    if (r.text !== b.text) {
      replacements++;
    }
  }

  const boxes = buildPdfRedactions(blocks, approved);
  const bytes = boxes.length
    ? await rewritePdfInPlace(pdfBytes, boxes, fontUrl)
    : (() => {
        const copy = new Uint8Array(pdfBytes.byteLength);
        copy.set(pdfBytes);
        return copy;
      })();

  return {
    bytes,
    mime: "application/pdf",
    extension: "pdf",
    replacements,
    unknown: [...unknownSet],
  };
}

// Keep PDFContentStream imported cleanly to satisfy tree-shaking/type checks if needed
export type { PDFContentStream };
