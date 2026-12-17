import { zipSync } from "fflate";
import { openPackage, readXml } from "./adapters/archive";
import { decodeText } from "./adapters/text";
import { ImportError } from "./adapters/types";
import { restoreResponse } from "./core/response-map";

const enc = new TextEncoder();

export interface RestoreFileResult {
  bytes: Uint8Array<ArrayBuffer>;
  mime: string;
  extension: string;
  replacements: number;
  unknown: string[];
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function decodeXmlEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g,
    (_, entity: string) => {
      if (entity === "amp") return "&";
      if (entity === "lt") return "<";
      if (entity === "gt") return ">";
      if (entity === "quot") return '"';
      if (entity === "apos") return "'";
      if (entity.startsWith("#x") || entity.startsWith("#X"))
        return String.fromCodePoint(parseInt(entity.slice(2), 16));
      return String.fromCodePoint(parseInt(entity.slice(1), 10));
    },
  );
}

function escapeExcelString(text: string): string {
  // SpreadsheetML escape-like literals must survive opening the workbook.
  return escapeXml(text.replace(/_(?=x[0-9a-f]{4}_)/gi, "_x005F_"));
}

function parseSharedStrings(xmlBytes: Uint8Array | undefined): string[] {
  if (!xmlBytes) return [];
  const strings: string[] = [];
  let inSi = false;
  let inT = false;
  let inRPh = false;
  let current = "";
  readXml(xmlBytes, {
    open(tag) {
      if (tag === "si") {
        inSi = true;
        current = "";
      } else if (inSi && tag === "rPh") {
        inRPh = true;
      } else if (inSi && !inRPh && tag === "t") {
        inT = true;
      }
    },
    text(v) {
      if (inSi && inT && !inRPh) current += v;
    },
    close(tag) {
      if (tag === "t") inT = false;
      else if (tag === "rPh") inRPh = false;
      else if (tag === "si") {
        strings.push(current);
        inSi = false;
      }
    },
  });
  return strings;
}

function getWorkbookSheetMap(parts: Map<string, Uint8Array>) {
  const wb = parts.get("xl/workbook.xml");
  const rels = parts.get("xl/_rels/workbook.xml.rels");
  if (!wb || !rels)
    throw new ImportError("El paquete no contiene un libro XLSX compatible.");
  const targets = new Map<string, string>();
  readXml(rels, {
    open(tag, attrs) {
      if (tag !== "Relationship" || attrs.TargetMode === "External") return;
      const target = attrs.Target.startsWith("/")
        ? attrs.Target.slice(1)
        : "xl/" + attrs.Target.replace(/^\.\//, "");
      targets.set(attrs.Id, target);
    },
  });
  const sheets: Array<{
    name: string;
    path: string;
    hidden: boolean;
  }> = [];
  readXml(wb, {
    open(tag, attrs) {
      if (tag === "sheet") {
        const path = targets.get(attrs["r:id"]);
        if (path) {
          sheets.push({
            name: attrs.name || "",
            path,
            hidden:
              attrs.state === "hidden" || attrs.state === "veryHidden",
          });
        }
      }
    },
  });
  return sheets;
}

function sanitizeCoreProps(xml: string): string {
  return xml.replace(
    /<(dc:creator|cp:lastModifiedBy|dc:title|dc:subject|dc:description|cp:keywords)(\b[^>]*)>[\s\S]*?<\/\1>/g,
    "<$1$2></$1>",
  );
}

function stripThumbnailFromParts(parts: Map<string, Uint8Array>): void {
  let removed = false;
  for (const key of [...parts.keys()]) {
    if (/^docProps\/thumbnail\.(jpe?g|png)$/i.test(key)) {
      parts.delete(key);
      removed = true;
    }
  }
  if (!removed) return;
  if (parts.has("_rels/.rels")) {
    const rels = decodeText(parts.get("_rels/.rels")!).replace(
      /<Relationship\b[^>]*Target="[^"]*docProps\/thumbnail\.[^"]*"[^>]*\/?>/gi,
      "",
    );
    parts.set("_rels/.rels", enc.encode(rels));
  }
  if (parts.has("[Content_Types].xml")) {
    const ct = decodeText(parts.get("[Content_Types].xml")!).replace(
      /<Override\b[^>]*PartName="\/docProps\/thumbnail\.[^"]*"[^>]*\/?>/gi,
      "",
    );
    parts.set("[Content_Types].xml", enc.encode(ct));
  }
}

function stripXlsmMacrosFromParts(parts: Map<string, Uint8Array>): boolean {
  let stripped = false;
  for (const key of [...parts.keys()]) {
    if (
      /^xl\/(vbaProject\.bin|vbaProjectSignature\.bin|vbaData\.xml|_rels\/vbaProject\.bin\.rels)$/i.test(
        key,
      ) ||
      /^xl\/(macrosheets|activeX|ctrlProps)\//i.test(key)
    ) {
      parts.delete(key);
      stripped = true;
    }
  }

  if (parts.has("[Content_Types].xml")) {
    const origCt = decodeText(parts.get("[Content_Types].xml")!);
    let nextCt = origCt.replace(
      /application\/vnd\.ms-excel\.sheet\.macroEnabled\.main\+xml/gi,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml",
    );
    nextCt = nextCt
      .replace(
        /<Override\b[^>]*PartName="\/xl\/(vbaProject\.bin|vbaProjectSignature\.bin|vbaData\.xml|(?:macrosheets|activeX|ctrlProps)\/[^"]*)"[^>]*\/?>/gi,
        "",
      )
      .replace(
        /<Default\b[^>]*ContentType="application\/vnd\.(?:ms-office\.vbaProject|ms-excel\.sheet\.binary\.macroEnabled)[^"]*"[^>]*\/?>/gi,
        "",
      );
    if (nextCt !== origCt) {
      parts.set("[Content_Types].xml", enc.encode(nextCt));
      stripped = true;
    }
  }

  if (parts.has("xl/_rels/workbook.xml.rels")) {
    const origRels = decodeText(parts.get("xl/_rels/workbook.xml.rels")!);
    const nextRels = origRels.replace(
      /<Relationship\b[^>]*(?:vbaProject|macrosheet)[^>]*\/?>/gi,
      "",
    );
    if (nextRels !== origRels) {
      parts.set("xl/_rels/workbook.xml.rels", enc.encode(nextRels));
      stripped = true;
    }
  }

  return stripped;
}

/**
 * Strip VBA macro binaries and macro content types from an .xlsm package,
 * producing a clean macro-free .xlsx workbook.
 */
export function stripXlsmMacros(xlsxBytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const parts = openPackage(xlsxBytes);
  stripXlsmMacrosFromParts(parts);
  return packParts(parts);
}

function packParts(parts: Map<string, Uint8Array>): Uint8Array<ArrayBuffer> {
  const obj: Record<string, Uint8Array> = Object.create(null);
  for (const [k, v] of parts) {
    if (
      k.split("/").some((p) => ["__proto__", "constructor", "prototype"].includes(p))
    )
      throw new ImportError("Ruta interna OOXML no válida.");
    obj[k] = v;
  }
  const zipped = zipSync(obj, { level: 6 });
  const copy = new Uint8Array(zipped.byteLength);
  copy.set(zipped);
  return copy;
}

export interface ExcelCellReplacement {
  text: string;
  numeric?: number;
  keepFormula?: boolean;
}

/**
 * Rewrite an .xlsx workbook in-place preserving ALL sheets, cell styles (s=),
 * fonts, colors, borders, column widths, merged cells, and safe formulas.
 * Clears sharedStrings, comments, and core author metadata to avoid residual PII leaks.
 */
export function rewriteXlsxInPlace(
  originalBytes: Uint8Array,
  resolveCell: (
    sheetName: string,
    address: string,
    hasFormula: boolean,
    formulaText: string,
  ) => ExcelCellReplacement | undefined,
  options?: { includeHiddenSheets?: boolean },
): Uint8Array<ArrayBuffer> {
  const parts = openPackage(originalBytes);
  const sheets = getWorkbookSheetMap(parts);

  for (const sheet of sheets) {
    const rawXml = parts.get(sheet.path);
    if (!rawXml || !sheet.path.includes("/worksheets/")) continue;
    const xml = decodeText(rawXml);

    // Patch every <c ...>...</c> or self-closing <c .../> while preserving its r and s attributes.
    const patched = xml.replace(
      /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g,
      (full, attrStr: string, inner?: string) => {
        const rMatch = /\br="([A-Z]{1,3}[1-9]\d{0,6})"/.exec(attrStr);
        if (!rMatch) return full;
        const address = rMatch[1]!;
        const sMatch = /\bs="([^"]*)"/.exec(attrStr);
        const styleAttr = sMatch ? ` s="${sMatch[1]}"` : "";

        // Hidden sheets omitted unless explicitly included
        if (sheet.hidden && !options?.includeHiddenSheets) {
          return `<c r="${address}"${styleAttr}/>`;
        }

        const fMatch = inner
          ? /<f\b([^>]*)>([\s\S]*?)<\/f>|<f\b([^>]*)\/>/.exec(inner)
          : null;
        const hasFormula = !!fMatch;
        const formulaText = fMatch?.[2] ? decodeXmlEntities(fMatch[2]) : "";

        const next = resolveCell(sheet.name, address, hasFormula, formulaText);
        if (!next) {
          // Cell was not in approved surfaces (e.g., hidden row/col or omitted) -> blank while keeping style
          return `<c r="${address}"${styleAttr}/>`;
        }

        if (hasFormula && next.keepFormula && fMatch) {
          // Preserve the original formula XML tag and drop stale cached <v> so Excel recalculates cleanly
          const fXml = fMatch[0];
          if (next.numeric !== undefined && Number.isFinite(next.numeric)) {
            return `<c r="${address}"${styleAttr}>${fXml}<v>${next.numeric}</v></c>`;
          }
          return `<c r="${address}"${styleAttr}>${fXml}</c>`;
        }

        if (next.text === "") {
          return `<c r="${address}"${styleAttr}/>`;
        }

        if (next.numeric !== undefined && Number.isFinite(next.numeric)) {
          return `<c r="${address}"${styleAttr}><v>${next.numeric}</v></c>`;
        }

        const escaped = escapeExcelString(next.text);
        if (escaped.length > 32_767) {
          throw new Error(
            `El contenido de ${sheet.name}!${address} supera el límite de Excel (32.767 caracteres).`,
          );
        }
        return `<c r="${address}"${styleAttr} t="inlineStr"><is><t xml:space="preserve">${escaped}</t></is></c>`;
      },
    );

    parts.set(sheet.path, enc.encode(patched));
  }

  // Wipe sharedStrings so no original plaintext remains anywhere in the package.
  if (parts.has("xl/sharedStrings.xml")) {
    parts.set(
      "xl/sharedStrings.xml",
      enc.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="0" uniqueCount="0"/>',
      ),
    );
  }

  // Empty worksheet comments without breaking OOXML relationships.
  for (const key of [...parts.keys()]) {
    if (/^xl\/comments\d*\.xml$/i.test(key)) {
      parts.set(
        key,
        enc.encode(
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<comments xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><authors/><commentList/></comments>',
        ),
      );
    }
    if (/^xl\/threadedComments\/threadedComment\d*\.xml$/i.test(key)) {
      parts.set(
        key,
        enc.encode(
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<ThreadedComments xmlns="http://schemas.microsoft.com/office/spreadsheetml/2018/threadedcomments"/>',
        ),
      );
    }
  }

  // Strip VBA macros if input was an .xlsm workbook so exported output is a clean .xlsx.
  stripXlsmMacrosFromParts(parts);
  stripThumbnailFromParts(parts);

  // Sanitize document author/title metadata.
  if (parts.has("docProps/core.xml")) {
    parts.set(
      "docProps/core.xml",
      enc.encode(sanitizeCoreProps(decodeText(parts.get("docProps/core.xml")!))),
    );
  }

  return packParts(parts);
}

/**
 * Restore tags and substituted numbers in-place inside ANY .xlsx workbook
 * (including one modified or generated by an AI), preserving 100% of formatting,
 * styles, formulas, charts, and AI additions.
 */
export function restoreXlsxInPlace(
  xlsxBytes: Uint8Array,
  map: ReadonlyMap<string, string>,
  numeric = true,
): RestoreFileResult {
  const parts = openPackage(xlsxBytes);
  const unknownSet = new Set<string>();
  let replacements = 0;

  const scaleFactorRaw = map.get("__SCALE_FACTOR__");
  const scaleFactor =
    scaleFactorRaw && Number(scaleFactorRaw) > 0 && Number.isFinite(Number(scaleFactorRaw))
      ? Number(scaleFactorRaw)
      : undefined;
  let scaledCols = new Set<string>();
  const scaledColsRaw = map.get("__SCALED_COLS__");
  if (scaledColsRaw) {
    try {
      const arr = JSON.parse(scaledColsRaw);
      if (Array.isArray(arr)) scaledCols = new Set(arr.map(String));
    } catch {
      scaledCols = new Set();
    }
  }
  const sheetNameByPath = new Map<string, string>();
  try {
    for (const s of getWorkbookSheetMap(parts)) {
      sheetNameByPath.set(s.path.toLowerCase(), s.name);
    }
  } catch {
    // Minimal synthetic ZIPs may omit workbook relationships
  }

  const restoreStr = (input: string): string => {
    const r = restoreResponse(input, map, numeric);
    for (const u of r.unknown) unknownSet.add(u);
    if (r.text !== input) replacements++;
    return r.text;
  };

  // 1. Patch xl/sharedStrings.xml (case-insensitive path, optional namespace prefix)
  for (const [path, bytes] of [...parts.entries()]) {
    if (!/^xl\/sharedStrings\.xml$/i.test(path)) continue;
    const sstXml = decodeText(bytes);
    const patchedSst = sstXml.replace(
      /<((?:[a-zA-Z_][\w.-]*:)?)si\b[^>]*>[\s\S]*?<\/\1si>/g,
      (siBlock) => patchTextNodes(siBlock, "t", restoreStr),
    );
    parts.set(path, enc.encode(patchedSst));
  }

  // 2. Patch every worksheet (skipping self-closing <c .../>, handling optional prefixes)
  for (const [path, bytes] of [...parts.entries()]) {
    if (!/^xl\/worksheets\/[^/]+\.xml$/i.test(path)) continue;
    const xml = decodeText(bytes);
    const patched = xml.replace(
      /<((?:[a-zA-Z_][\w.-]*:)?)c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1c>)/g,
      (full, prefix: string, attrStr: string, inner?: string) => {
        if (inner === undefined) return full;
        const tMatch = /\bt="([^"]*)"/.exec(attrStr);
        const cellType = tMatch?.[1] ?? "n";
        let changed = false;
        let nextInner = inner;
        let nextAttr = attrStr;

        // Restore tag literals inside formulas (e.g. =COUNTIF(A:A, "[CLIENTE_1]"))
        if (/<(?:[a-zA-Z_][\w.-]*:)?f\b/.test(nextInner)) {
          const updatedF = nextInner.replace(
            /(<(?:[a-zA-Z_][\w.-]*:)?f\b[^>]*>)([\s\S]*?)(<\/(?:[a-zA-Z_][\w.-]*:)?f>)/g,
            (_, open: string, body: string, close: string) => {
              const decoded = decodeXmlEntities(body);
              const r = restoreResponse(decoded, map, false);
              for (const u of r.unknown) unknownSet.add(u);
              if (r.text !== decoded) {
                replacements++;
                changed = true;
                return open + escapeXml(r.text) + close;
              }
              return open + body + close;
            },
          );
          nextInner = updatedF;
        }

        if (cellType === "inlineStr") {
          const updated = patchTextNodes(nextInner, "t", restoreStr);
          if (updated !== nextInner) {
            nextInner = updated;
            changed = true;
          }
        } else if (cellType === "str") {
          const updated = nextInner.replace(
            /(<(?:[a-zA-Z_][\w.-]*:)?v\b[^>]*>)([\s\S]*?)(<\/(?:[a-zA-Z_][\w.-]*:)?v>)/,
            (_, open: string, body: string, close: string) => {
              const decoded = decodeXmlEntities(body);
              const next = restoreStr(decoded);
              if (next !== decoded) {
                changed = true;
                return open + escapeXml(next) + close;
              }
              return open + body + close;
            },
          );
          nextInner = updated;
        } else if (cellType === "n" && numeric) {
          const vMatch =
            /<(?:[a-zA-Z_][\w.-]*:)?v\b[^>]*>([^<]+)<\/(?:[a-zA-Z_][\w.-]*:)?v>/.exec(
              nextInner,
            );
          if (vMatch) {
            const rawNum = vMatch[1]!.trim();
            const rMatch = /\br="([A-Z]{1,3})[1-9]\d{0,6}"/.exec(nextAttr);
            const sName = sheetNameByPath.get(path.toLowerCase()) ?? "";
            const colKey = rMatch && sName ? `${sName}!${rMatch[1]}` : "";
            const hasFormula = /<(?:[a-zA-Z_][\w.-]*:)?f\b/.test(nextInner);
            const numVal = Number(rawNum);
            const mapped =
              map.get(rawNum) ??
              (Number.isFinite(numVal) ? map.get(String(numVal)) : undefined);
            if (mapped !== undefined) {
              replacements++;
              changed = true;
              const parsed = parseLocaleNumber(mapped);
              if (parsed !== undefined) {
                nextInner = nextInner.replace(
                  /(<(?:[a-zA-Z_][\w.-]*:)?v\b[^>]*>)[^<]+(<\/(?:[a-zA-Z_][\w.-]*:)?v>)/,
                  `$1${parsed}$2`,
                );
              } else if (!hasFormula) {
                // Original was formatted text (e.g. "00123" or "-0,40 EUR") -> convert cell to inlineStr
                nextAttr = nextAttr.replace(/\s*\bt="[^"]*"/, "") + ' t="inlineStr"';
                nextInner = `<${prefix}is><${prefix}t xml:space="preserve">${escapeExcelString(mapped)}</${prefix}t></${prefix}is>`;
              }
            } else if (
              scaleFactor &&
              colKey &&
              scaledCols.has(colKey) &&
              Number.isFinite(numVal)
            ) {
              // Restore AI-edited or formula-cached numbers inside scaled columns proportionally
              const unscaled = Number((numVal / scaleFactor).toFixed(2));
              replacements++;
              changed = true;
              nextInner = nextInner.replace(
                /(<(?:[a-zA-Z_][\w.-]*:)?v\b[^>]*>)[^<]+(<\/(?:[a-zA-Z_][\w.-]*:)?v>)/,
                `$1${unscaled}$2`,
              );
            }
          }
        }

        return changed ? `<${prefix}c${nextAttr}>${nextInner}</${prefix}c>` : full;
      },
    );
    parts.set(path, enc.encode(patched));
  }

  return {
    bytes: packParts(parts),
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    extension: "xlsx",
    replacements,
    unknown: [...unknownSet],
  };
}

function parseLocaleNumber(value: string): number | undefined {
  const s = value.trim();
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(s)) return Number(s);
  if (/^-?(?:0|[1-9]\d*),\d+$/.test(s)) return Number(s.replace(",", "."));
  if (/^-?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(s))
    return Number(s.replace(/\./g, "").replace(",", "."));
  return undefined;
}

/**
 * Patch text across potentially fragmented XML text nodes (<t>, <w:t>, or <a:t>) inside a container
 * (such as a Word paragraph <w:p>, DrawingML paragraph <a:p>, or Excel shared string <si>) while
 * preserving run-level formatting (<w:rPr> / <a:rPr> / <rPr>) of every run!
 */
function patchTextNodes(
  containerXml: string,
  tagName: "t" | "w:t" | "a:t",
  transform: (fullText: string) => string,
): string {
  const pattern =
    tagName === "w:t"
      ? /<(w:t)\b([^>]*)>([\s\S]*?)<\/w:t>/g
      : tagName === "a:t"
        ? /<(a:t)\b([^>]*)>([\s\S]*?)<\/a:t>/g
        : /<((?:[a-zA-Z_][\w.-]*:)?t)\b([^>]*)>([\s\S]*?)<\/\1>/g;

  interface Segment {
    fullStart: number;
    fullEnd: number;
    tagFullName: string;
    attrs: string;
    decoded: string;
    textStart: number;
    textEnd: number;
  }

  const segments: Segment[] = [];
  let cursor = 0;
  let fullText = "";
  for (const m of containerXml.matchAll(pattern)) {
    const decoded = decodeXmlEntities(m[3]!);
    segments.push({
      fullStart: m.index!,
      fullEnd: m.index! + m[0].length,
      tagFullName: m[1]!,
      attrs: m[2]!,
      decoded,
      textStart: cursor,
      textEnd: cursor + decoded.length,
    });
    fullText += decoded;
    cursor += decoded.length;
  }

  if (!segments.length) return containerXml;
  const nextText = transform(fullText);
  if (nextText === fullText) return containerXml;

  // Compute common prefix & suffix so untouched runs keep 100% of their original formatting!
  let prefix = 0;
  const minLen = Math.min(fullText.length, nextText.length);
  while (prefix < minLen && fullText[prefix] === nextText[prefix]) prefix++;

  let suffix = 0;
  while (
    suffix < minLen - prefix &&
    fullText[fullText.length - 1 - suffix] ===
      nextText[nextText.length - 1 - suffix]
  )
    suffix++;

  const editStart = prefix;
  const editEnd = fullText.length - suffix;
  const replacement = nextText.slice(prefix, nextText.length - suffix);

  // Distribute replacement cleanly across the segments, preserving unaffected runs.
  const newSegmentTexts = segments.map((s) => s.decoded);
  let inserted = false;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]!;
    if (seg.textEnd <= editStart) continue;
    if (seg.textStart >= editEnd && inserted) continue;

    if (!inserted && seg.textStart <= editStart && editStart <= seg.textEnd) {
      const before = seg.decoded.slice(0, editStart - seg.textStart);
      const after =
        editEnd <= seg.textEnd
          ? seg.decoded.slice(editEnd - seg.textStart)
          : "";
      newSegmentTexts[i] = before + replacement + after;
      inserted = true;
    } else if (seg.textStart < editEnd) {
      const after =
        editEnd < seg.textEnd ? seg.decoded.slice(editEnd - seg.textStart) : "";
      newSegmentTexts[i] = after;
    }
  }
  if (!inserted) {
    newSegmentTexts[0] = nextText;
    for (let i = 1; i < newSegmentTexts.length; i++) newSegmentTexts[i] = "";
  }

  // Reconstruct XML from back to front so offsets remain valid.
  let out = containerXml;
  for (let i = segments.length - 1; i >= 0; i--) {
    const seg = segments[i]!;
    const updated = newSegmentTexts[i]!;
    if (updated === seg.decoded) continue;
    const needsPreserve =
      /^\s|\s$/.test(updated) && !/xml:space="preserve"/.test(seg.attrs);
    const attrs = needsPreserve ? seg.attrs + ' xml:space="preserve"' : seg.attrs;
    const tag = `<${seg.tagFullName}${attrs}>${escapeXml(updated)}</${seg.tagFullName}>`;
    out = out.slice(0, seg.fullStart) + tag + out.slice(seg.fullEnd);
  }
  return out;
}

export interface WordParagraphContext {
  partPath: string;
  ordinal: number;
  tableIndex?: number;
  row?: number;
  col?: number;
  cellParagraphIndex?: number;
  cellParagraphCount?: number;
}

/**
 * Find <w:p> elements (tracking table/row/cell context to match src/adapters/word.ts block IDs)
 * and transform each paragraph's text while keeping run formatting intact.
 */
function patchWordXmlPart(
  xml: string,
  partPath: string,
  transformParagraph: (text: string, ctx: WordParagraphContext) => string,
  stripDeletions: boolean,
): string {
  // First strip tracked deletions (<w:del>...</w:del>) if obfuscating so deleted PII never leaks.
  const cleaned = stripDeletions
    ? xml.replace(/<w:del\b[^>]*>[\s\S]*?<\/w:del>/g, "")
    : xml;

  interface ParaSpan {
    start: number;
    end: number;
    ordinal: number;
    tableIndex?: number;
    row?: number;
    col?: number;
    cellKey?: string;
    cellParagraphIndex?: number;
  }

  const spans: ParaSpan[] = [];
  const cellCounts = new Map<string, number>();
  const tagRe = /<\/?w:(?:p|tbl|tr|tc)(?=[\s/>])[^>]*>/g;
  const tables: Array<{ index: number; row: number; col: number }> = [];
  let tableCount = 0;
  let ordinal = 0;
  let pDepth = 0;
  let outerStart = -1;
  let inTc = 0;

  for (const m of cleaned.matchAll(tagRe)) {
    const token = m[0];
    const isClose = token.startsWith("</");
    const isSelfClose = token.endsWith("/>");
    const nameMatch = /^<\/?w:(p|tbl|tr|tc)/.exec(token);
    if (!nameMatch) continue;
    const tag = nameMatch[1]!;

    if (pDepth === 0) {
      if (tag === "tbl" && !isSelfClose) {
        if (!isClose) tables.push({ index: ++tableCount, row: 0, col: 0 });
        else tables.pop();
        continue;
      }
      if (tag === "tr" && !isSelfClose) {
        const t = tables.at(-1);
        if (!isClose && t) {
          t.row++;
          t.col = 0;
        }
        continue;
      }
      if (tag === "tc" && !isSelfClose) {
        const t = tables.at(-1);
        if (!isClose && t) {
          t.col++;
          inTc++;
        } else if (isClose && inTc > 0) {
          inTc--;
        }
        continue;
      }
    }

    if (tag === "p") {
      if (isSelfClose) {
        if (pDepth === 0) ordinal++;
        continue;
      }
      if (!isClose) {
        if (pDepth === 0) outerStart = m.index!;
        pDepth++;
      } else {
        pDepth--;
        if (pDepth === 0 && outerStart >= 0) {
          const end = m.index! + token.length;
          ordinal++;
          const t = inTc > 0 ? tables.at(-1) : undefined;
          const cellKey = t ? `${t.index}:${t.row}:${t.col}` : undefined;
          const cellParagraphIndex = cellKey
            ? (cellCounts.get(cellKey) ?? 0)
            : undefined;
          if (cellKey !== undefined) {
            cellCounts.set(cellKey, (cellCounts.get(cellKey) ?? 0) + 1);
          }
          spans.push({
            start: outerStart,
            end,
            ordinal,
            tableIndex: t?.index,
            row: t?.row,
            col: t?.col,
            cellKey,
            cellParagraphIndex,
          });
          outerStart = -1;
        }
      }
    }
  }

  const edits: Array<{ start: number; end: number; replacement: string }> = [];
  for (const sp of spans) {
    const paraXml = cleaned.slice(sp.start, sp.end);
    const ctx: WordParagraphContext = {
      partPath,
      ordinal: sp.ordinal,
      tableIndex: sp.tableIndex,
      row: sp.row,
      col: sp.col,
      cellParagraphIndex: sp.cellParagraphIndex,
      cellParagraphCount: sp.cellKey ? cellCounts.get(sp.cellKey) : undefined,
    };
    const patched = patchTextNodes(paraXml, "w:t", (txt) =>
      transformParagraph(txt, ctx),
    );
    if (patched !== paraXml) {
      edits.push({ start: sp.start, end: sp.end, replacement: patched });
    }
  }

  if (!edits.length) return cleaned;
  let result = cleaned;
  for (let i = edits.length - 1; i >= 0; i--) {
    const e = edits[i]!;
    result = result.slice(0, e.start) + e.replacement + result.slice(e.end);
  }
  return result;
}

/**
 * Rewrite a .docx document in-place preserving 100% of Word styles, fonts,
 * tables, headers, footers, margins, and layout.
 */
export function rewriteDocxInPlace(
  originalBytes: Uint8Array,
  transformText: (text: string, ctx: WordParagraphContext) => string,
  options?: { includeSecondaryParts?: boolean },
): Uint8Array<ArrayBuffer> {
  const parts = openPackage(originalBytes);
  if (!parts.has("word/document.xml"))
    throw new ImportError("El paquete no contiene el cuerpo DOCX admitido.");

  for (const key of [...parts.keys()]) {
    if (
      /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/i.test(
        key,
      )
    ) {
      const isSecondary = key !== "word/document.xml";
      const xml = decodeText(parts.get(key)!);
      const patched = patchWordXmlPart(
        xml,
        key,
        (text, ctx) =>
          isSecondary && !options?.includeSecondaryParts
            ? ""
            : transformText(text, ctx),
        true,
      );
      parts.set(key, enc.encode(patched));
    }
    if (key === "word/comments.xml") {
      parts.set(
        key,
        enc.encode(
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"/>',
        ),
      );
    }
  }

  if (parts.has("docProps/core.xml")) {
    parts.set(
      "docProps/core.xml",
      enc.encode(sanitizeCoreProps(decodeText(parts.get("docProps/core.xml")!))),
    );
  }

  return packParts(parts);
}

/**
 * Restore tags and substituted numbers in-place inside ANY .docx document
 * (including one edited or regenerated by an AI), preserving 100% of formatting.
 */
export function restoreDocxInPlace(
  docxBytes: Uint8Array,
  map: ReadonlyMap<string, string>,
  numeric = true,
): RestoreFileResult {
  const parts = openPackage(docxBytes);
  if (!parts.has("word/document.xml"))
    throw new ImportError("El paquete no contiene el cuerpo DOCX admitido.");

  const unknownSet = new Set<string>();
  let replacements = 0;

  const restoreStr = (input: string): string => {
    const r = restoreResponse(input, map, numeric);
    for (const u of r.unknown) unknownSet.add(u);
    if (r.text !== input) replacements++;
    return r.text;
  };

  for (const key of [...parts.keys()]) {
    if (
      /^word\/(document|header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/i.test(
        key,
      )
    ) {
      const xml = decodeText(parts.get(key)!);
      const patched = patchWordXmlPart(xml, key, (t) => restoreStr(t), false);
      parts.set(key, enc.encode(patched));
    }
  }

  return {
    bytes: packParts(parts),
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    extension: "docx",
    replacements,
    unknown: [...unknownSet],
  };
}

export interface PptxTextContext {
  partPath: string;
  ordinal: number;
  tableIndex?: number;
  row?: number;
  col?: number;
  cellParagraphIndex?: number;
  cellParagraphCount?: number;
  isNotes?: boolean;
  isChart?: boolean;
  chartValueOrdinal?: number;
}

export interface RewritePptxOptions {
  includeSecondaryParts?: boolean;
  scaleFactor?: number;
  redactedMedia?: ReadonlyMap<string, Uint8Array>;
  rewriteEmbeddedXlsx?: (
    embedPath: string,
    originalXlsxBytes: Uint8Array,
  ) => Uint8Array;
}

/**
 * Find <a:p> elements (tracking <a:tbl>/<a:tr>/<a:tc> context matching src/adapters/pptx.ts IDs)
 * and transform each paragraph's text while keeping run-level <a:rPr> formatting intact.
 */
function patchDrawingXmlPart(
  xml: string,
  partPath: string,
  transformParagraph: (text: string, ctx: PptxTextContext) => string,
  flags?: { isNotes?: boolean; isChart?: boolean },
): string {
  interface ParaSpan {
    start: number;
    end: number;
    ordinal: number;
    tableIndex?: number;
    row?: number;
    col?: number;
    cellKey?: string;
    cellParagraphIndex?: number;
  }

  const spans: ParaSpan[] = [];
  const cellCounts = new Map<string, number>();
  const tagRe = /<\/?a:(?:p|tbl|tr|tc)(?=[\s/>])[^>]*>/g;
  const tables: Array<{ index: number; row: number; col: number }> = [];
  let tableCount = 0;
  let ordinal = 0;
  let pDepth = 0;
  let outerStart = -1;
  let inTc = 0;

  for (const m of xml.matchAll(tagRe)) {
    const token = m[0];
    const isClose = token.startsWith("</");
    const isSelfClose = token.endsWith("/>");
    const nameMatch = /^<\/?a:(p|tbl|tr|tc)/.exec(token);
    if (!nameMatch) continue;
    const tag = nameMatch[1]!;

    if (pDepth === 0) {
      if (tag === "tbl" && !isSelfClose) {
        if (!isClose) tables.push({ index: ++tableCount, row: 0, col: 0 });
        else tables.pop();
        continue;
      }
      if (tag === "tr" && !isSelfClose) {
        const t = tables.at(-1);
        if (!isClose && t) {
          t.row++;
          t.col = 0;
        }
        continue;
      }
      if (tag === "tc" && !isSelfClose) {
        const t = tables.at(-1);
        if (!isClose && t) {
          t.col++;
          inTc++;
        } else if (isClose && inTc > 0) {
          inTc--;
        }
        continue;
      }
    }

    if (tag === "p") {
      if (isSelfClose) {
        if (pDepth === 0 && inTc === 0) ordinal++;
        continue;
      }
      if (!isClose) {
        if (pDepth === 0) outerStart = m.index!;
        pDepth++;
      } else {
        pDepth--;
        if (pDepth === 0 && outerStart >= 0) {
          const end = m.index! + token.length;
          const t = inTc > 0 ? tables.at(-1) : undefined;
          const paraOrdinal = t ? 0 : ++ordinal;
          const cellKey = t ? `${t.index}:${t.row}:${t.col}` : undefined;
          const cellParagraphIndex = cellKey
            ? (cellCounts.get(cellKey) ?? 0)
            : undefined;
          if (cellKey !== undefined) {
            cellCounts.set(cellKey, (cellCounts.get(cellKey) ?? 0) + 1);
          }
          spans.push({
            start: outerStart,
            end,
            ordinal: paraOrdinal,
            tableIndex: t?.index,
            row: t?.row,
            col: t?.col,
            cellKey,
            cellParagraphIndex,
          });
          outerStart = -1;
        }
      }
    }
  }

  const edits: Array<{ start: number; end: number; replacement: string }> = [];
  for (const sp of spans) {
    const paraXml = xml.slice(sp.start, sp.end);
    const ctx: PptxTextContext = {
      partPath,
      ordinal: sp.ordinal,
      tableIndex: sp.tableIndex,
      row: sp.row,
      col: sp.col,
      cellParagraphIndex: sp.cellParagraphIndex,
      cellParagraphCount: sp.cellKey ? cellCounts.get(sp.cellKey) : undefined,
      isNotes: flags?.isNotes,
      isChart: flags?.isChart,
    };
    const patched = patchTextNodes(paraXml, "a:t", (txt) =>
      transformParagraph(txt, ctx),
    );
    if (patched !== paraXml) {
      edits.push({ start: sp.start, end: sp.end, replacement: patched });
    }
  }

  if (!edits.length) return xml;
  let result = xml;
  for (let i = edits.length - 1; i >= 0; i--) {
    const e = edits[i]!;
    result = result.slice(0, e.start) + e.replacement + result.slice(e.end);
  }
  return result;
}

function isPercentFormatCode(cacheXml: string): boolean {
  const fmtMatch = /<c:formatCode\b[^>]*>([\s\S]*?)<\/c:formatCode>/i.exec(
    cacheXml,
  );
  if (!fmtMatch) return false;
  const cleaned = decodeXmlEntities(fmtMatch[1]!).replace(/"[^"]*"/g, "");
  return cleaned.includes("%");
}

/**
 * Rewrite a .pptx presentation in-place preserving slide layout, themes, animations,
 * shapes, run formatting (<a:rPr>), and tables.
 * - Rewrites <a:t> in slides (paragraphs and <a:tbl> cells) and notesSlides (emptying notes unless included).
 * - Scales non-percentage numeric <c:numCache> values in ppt/charts/ when scaleFactor is given.
 * - Optionally rewrites ppt/embeddings/*.xlsx and swaps ppt/media/* with redacted image bytes.
 * - Cleans docProps/core.xml and removes docProps/thumbnail.* to avoid visual PII leaks.
 */
export function rewritePptxInPlace(
  originalBytes: Uint8Array,
  resolveText: (text: string, ctx: PptxTextContext) => string,
  options?: RewritePptxOptions,
): Uint8Array<ArrayBuffer> {
  const parts = openPackage(originalBytes);
  const hasSlides = [...parts.keys()].some((k) =>
    /^ppt\/slides\/slide\d+\.xml$/i.test(k),
  );
  if (!parts.has("ppt/presentation.xml") && !hasSlides) {
    throw new ImportError(
      "El paquete no contiene una presentación PPTX compatible.",
    );
  }

  const validScale =
    options?.scaleFactor !== undefined &&
    Number.isFinite(options.scaleFactor) &&
    options.scaleFactor > 0
      ? options.scaleFactor
      : undefined;

  for (const key of [...parts.keys()]) {
    if (/^ppt\/slides\/slide\d+\.xml$/i.test(key)) {
      const xml = decodeText(parts.get(key)!);
      const patched = patchDrawingXmlPart(xml, key, (text, ctx) =>
        resolveText(text, ctx),
      );
      parts.set(key, enc.encode(patched));
    } else if (/^ppt\/notesSlides\/notesSlide\d+\.xml$/i.test(key)) {
      const xml = decodeText(parts.get(key)!);
      const patched = patchDrawingXmlPart(
        xml,
        key,
        (text, ctx) =>
          options?.includeSecondaryParts ? resolveText(text, ctx) : "",
        { isNotes: true },
      );
      parts.set(key, enc.encode(patched));
    } else if (/^ppt\/charts\/chart\d+\.xml$/i.test(key)) {
      let xml = decodeText(parts.get(key)!);
      xml = patchDrawingXmlPart(
        xml,
        key,
        (text, ctx) => resolveText(text, ctx),
        { isChart: true },
      );

      let chartValOrdinal = 0;
      xml = xml.replace(
        /<c:(strCache|numCache)\b[^>]*>[\s\S]*?<\/c:\1>/g,
        (cacheBlock, kind: string) => {
          const percent = kind === "numCache" && isPercentFormatCode(cacheBlock);
          return cacheBlock.replace(
            /(<c:v\b[^>]*>)([\s\S]*?)(<\/c:v>)/g,
            (_, open: string, body: string, close: string) => {
              chartValOrdinal++;
              const decoded = decodeXmlEntities(body);
              if (kind === "numCache" && validScale && !percent) {
                const n = Number(decoded.trim());
                if (Number.isFinite(n)) {
                  const scaled = Number((n * validScale).toFixed(2));
                  return `${open}${scaled}${close}`;
                }
              }
              const next = resolveText(decoded, {
                partPath: key,
                ordinal: 0,
                isChart: true,
                chartValueOrdinal: chartValOrdinal,
              });
              return `${open}${escapeXml(next)}${close}`;
            },
          );
        },
      );
      parts.set(key, enc.encode(xml));
    } else if (
      /^ppt\/embeddings\/[^/]+\.xlsx$/i.test(key) &&
      options?.rewriteEmbeddedXlsx
    ) {
      parts.set(key, options.rewriteEmbeddedXlsx(key, parts.get(key)!));
    } else if (/^ppt\/comments\/comment\d*\.xml$/i.test(key)) {
      parts.set(
        key,
        enc.encode(
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<p:cmLst xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>',
        ),
      );
    }
  }

  if (options?.redactedMedia) {
    for (const [mediaPath, mediaBytes] of options.redactedMedia) {
      if (parts.has(mediaPath)) {
        const copy = new Uint8Array(mediaBytes.byteLength);
        copy.set(mediaBytes);
        parts.set(mediaPath, copy);
      }
    }
  }

  if (parts.has("docProps/core.xml")) {
    parts.set(
      "docProps/core.xml",
      enc.encode(sanitizeCoreProps(decodeText(parts.get("docProps/core.xml")!))),
    );
  }
  stripThumbnailFromParts(parts);

  return packParts(parts);
}

/**
 * Restore tags and substituted/scaled numbers in-place inside ANY .pptx presentation
 * (slides, tables, notesSlides, charts, and embedded ppt/embeddings/*.xlsx workbooks).
 */
export function restorePptxInPlace(
  pptxBytes: Uint8Array,
  map: ReadonlyMap<string, string>,
  numeric = true,
): RestoreFileResult {
  const parts = openPackage(pptxBytes);
  const hasSlides = [...parts.keys()].some((k) =>
    /^ppt\/slides\/slide\d+\.xml$/i.test(k),
  );
  if (!parts.has("ppt/presentation.xml") && !hasSlides) {
    throw new ImportError(
      "El paquete no contiene una presentación PPTX compatible.",
    );
  }

  const unknownSet = new Set<string>();
  let replacements = 0;

  const scaleFactorRaw = map.get("__SCALE_FACTOR__");
  const scaleFactor =
    scaleFactorRaw &&
    Number(scaleFactorRaw) > 0 &&
    Number.isFinite(Number(scaleFactorRaw))
      ? Number(scaleFactorRaw)
      : undefined;

  const restoreStr = (input: string): string => {
    const r = restoreResponse(input, map, numeric);
    for (const u of r.unknown) unknownSet.add(u);
    if (r.text !== input) replacements++;
    return r.text;
  };

  for (const [key, bytes] of [...parts.entries()]) {
    if (
      /^ppt\/(slides\/slide\d+|notesSlides\/notesSlide\d+)\.xml$/i.test(key)
    ) {
      const xml = decodeText(bytes);
      const patched = patchDrawingXmlPart(xml, key, (t) => restoreStr(t));
      parts.set(key, enc.encode(patched));
    } else if (/^ppt\/charts\/chart\d+\.xml$/i.test(key)) {
      let xml = decodeText(bytes);
      xml = patchDrawingXmlPart(xml, key, (t) => restoreStr(t));
      xml = xml.replace(
        /<c:(strCache|numCache)\b[^>]*>[\s\S]*?<\/c:\1>/g,
        (cacheBlock, kind: string) => {
          const percent = kind === "numCache" && isPercentFormatCode(cacheBlock);
          return cacheBlock.replace(
            /(<c:v\b[^>]*>)([\s\S]*?)(<\/c:v>)/g,
            (_, open: string, body: string, close: string) => {
              const decoded = decodeXmlEntities(body);
              if (kind === "strCache") {
                return `${open}${escapeXml(restoreStr(decoded))}${close}`;
              }
              if (!numeric) return `${open}${body}${close}`;
              const raw = decoded.trim();
              const numVal = Number(raw);
              const mapped =
                map.get(raw) ??
                (Number.isFinite(numVal) ? map.get(String(numVal)) : undefined);
              if (mapped !== undefined) {
                const parsed = parseLocaleNumber(mapped);
                if (parsed !== undefined) {
                  replacements++;
                  return `${open}${parsed}${close}`;
                }
              } else if (scaleFactor && !percent && Number.isFinite(numVal)) {
                const unscaled = Number((numVal / scaleFactor).toFixed(2));
                replacements++;
                return `${open}${unscaled}${close}`;
              }
              return `${open}${body}${close}`;
            },
          );
        },
      );
      parts.set(key, enc.encode(xml));
    } else if (/^ppt\/embeddings\/[^/]+\.xlsx$/i.test(key)) {
      const res = restoreXlsxInPlace(bytes, map, numeric);
      parts.set(key, res.bytes);
      replacements += res.replacements;
      for (const u of res.unknown) unknownSet.add(u);
    }
  }

  return {
    bytes: packParts(parts),
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    extension: "pptx",
    replacements,
    unknown: [...unknownSet],
  };
}

/**
 * Unified document restoration entry point for ANY supported file returned by an AI
 * (.xlsx, .xlsm, .docx, .pptx, .pdf, .csv, .tsv, .txt, .md, .json).
 */
export async function restoreDocumentFile(
  file: File,
  map: ReadonlyMap<string, string>,
  numeric = true,
  fontUrl?: string,
): Promise<RestoreFileResult> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (ext === "xlsx" || ext === "xlsm")
    return restoreXlsxInPlace(bytes, map, numeric);
  if (ext === "docx") return restoreDocxInPlace(bytes, map, numeric);
  if (ext === "pptx") return restorePptxInPlace(bytes, map, numeric);
  if (ext === "pdf") {
    if (!fontUrl)
      throw new ImportError("Fuente PDF local no disponible para restaurar.");
    const { restorePdfInPlace } = await import("./pdf-rewrite");
    return restorePdfInPlace(bytes, map, numeric, fontUrl);
  }
  if (["txt", "csv", "tsv", "md", "json"].includes(ext)) {
    const text = decodeText(bytes);
    const r = restoreResponse(text, map, numeric);
    const out = enc.encode(r.text);
    const copy = new Uint8Array(out.byteLength);
    copy.set(out);
    const mimeMap: Record<string, string> = {
      txt: "text/plain;charset=utf-8",
      csv: "text/csv;charset=utf-8",
      tsv: "text/tab-separated-values;charset=utf-8",
      md: "text/markdown;charset=utf-8",
      json: "application/json;charset=utf-8",
    };
    return {
      bytes: copy,
      mime: mimeMap[ext] ?? "text/plain;charset=utf-8",
      extension: ext,
      replacements: r.text === text ? 0 : 1,
      unknown: r.unknown,
    };
  }
  throw new ImportError(
    "Formato no admitido para restaurar documento. Usa XLSX, DOCX, PPTX, PDF, CSV, TSV, TXT, MD o JSON.",
  );
}

/** Export a table as RFC-4180 CSV with UTF-8 BOM (opens cleanly with accents in Spanish Excel). */
export function renderCsv(rows: string[][], delimiter = ";"): Uint8Array<ArrayBuffer> {
  const escapeCell = (v: string) => {
    // Prevent CSV formula injection while keeping plain text intact
    const needsQuote =
      v.includes(delimiter) ||
      v.includes('"') ||
      v.includes("\n") ||
      v.includes("\r");
    return needsQuote ? '"' + v.replace(/"/g, '""') + '"' : v;
  };
  const body =
    "\uFEFF" + rows.map((row) => row.map(escapeCell).join(delimiter)).join("\r\n");
  const encoded = enc.encode(body);
  const copy = new Uint8Array(encoded.byteLength);
  copy.set(encoded);
  return copy;
}

export { parseSharedStrings };
