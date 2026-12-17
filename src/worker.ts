import { zipSync } from "fflate";
import { parseDocument, prepare } from "./adapters";
import type { Block } from "./adapters/types";
import { BlockConflict, CaseEngine } from "./core";
import { ResidualData } from "./core/validation";
import { sheetAreas } from "./core/sheet-area";
import type {
  BlockFilter,
  Command,
  DocumentSummary,
  Page,
  Reply,
  ReviewIssue,
} from "./protocol";
import {
  applyColumns,
  generateScaleFactor,
  parseScalableCell,
  planColumns,
  scaleCellValue,
  type ColumnAction,
  type ColumnPlan,
} from "./core/column-review";
import {
  choicesForProfile,
  PROFILES,
  type ObfuscationProfile,
} from "./core/profiles";
import type { DictionaryEntry } from "./core";
import type { ReviewedSelection } from "./core/reviewed-selection";
import { fold, occurrences } from "./detectors/search";
import { NumberInventory, restoreResponse } from "./core/response-map";
import type { NerMode } from "./detectors/ner-provider";
import type { Signal } from "./detectors/rules";

interface DocRecord {
  id: string;
  name: string;
  extension?: string;
  bytes?: Uint8Array;
  warnings: string[];
  rawIdByBlockId: Map<string, string>;
  ocrUsed: boolean;
}

let docs: DocRecord[] = [];
let inventory: NumberInventory | undefined;
let numberPairs = new Map<string, string>();
let selectionMap = new Map<string, string>();
let columns: ColumnPlan[] = [];
let dictionary: DictionaryEntry[] = [];
let nerMode: NerMode = "rules";
let extraNerSignals = new Map<string, Signal[]>();
let onnxProvider: import("./detectors/onnx-ner").OnnxSpanishNer | undefined;
let activeBaseUrl = "";
let enableOcr = false;
let scaleFactor = generateScaleFactor();

let engine: CaseEngine,
  blocks: Block[] = [],
  warnings: string[] = [],
  offset = 0,
  sheets: string[] = [],
  exported: ReviewedSelection | undefined;

let searchQuery = "";
let filter: BlockFilter = "all";
let filterCategory = "";
let filterDocId = "";

const send = (msg: Reply) => self.postMessage(msg);
let dimensions: Record<string, [number, number]> = Object.create(null);
let areas: Page["areas"] = Object.create(null);
let allAreas: Page["areas"] = Object.create(null);

function filteredBlocks(): Block[] {
  const q = searchQuery.trim().toLowerCase();
  const hasFilter =
    q.length > 0 || filter !== "all" || filterCategory !== "" || filterDocId !== "";
  if (!hasFilter) return blocks;

  const byBlockFindings = new Map<string, ReturnType<CaseEngine["findings"]["filter"]>[number][]>();
  for (const f of engine.findings) {
    let arr = byBlockFindings.get(f.blockId);
    if (!arr) {
      arr = [];
      byBlockFindings.set(f.blockId, arr);
    }
    arr.push(f);
  }

  return blocks.filter((b) => {
    if (filterDocId && b.docId !== filterDocId) return false;
    const hits = byBlockFindings.get(b.id) ?? [];
    if (filter === "pending" && !hits.some((f) => !f.decision)) return false;
    if (filter === "findings" && hits.length === 0) return false;
    if (filter === "clean" && hits.length > 0) return false;
    if (filter === "ocr" && b.ocrConfidence === undefined) return false;
    if (filterCategory && !hits.some((f) => f.category === filterCategory))
      return false;
    if (q) {
      const matchText = b.text.toLowerCase().includes(q);
      const matchLoc = b.location.toLowerCase().includes(q);
      const matchCat = hits.some((f) => f.category.toLowerCase().includes(q));
      if (!matchText && !matchLoc && !matchCat) return false;
    }
    return true;
  });
}

function buildDocumentSummaries(): DocumentSummary[] {
  const pendingByDoc = new Map<string, number>();
  const countByDoc = new Map<string, number>();
  const blockDoc = new Map<string, string>();
  for (const b of blocks) {
    const dId = b.docId ?? "doc1";
    blockDoc.set(b.id, dId);
    countByDoc.set(dId, (countByDoc.get(dId) ?? 0) + 1);
  }
  for (const f of engine.findings) {
    if (!f.decision) {
      const dId = blockDoc.get(f.blockId) ?? "doc1";
      pendingByDoc.set(dId, (pendingByDoc.get(dId) ?? 0) + 1);
    }
  }
  return docs.map((d) => ({
    id: d.id,
    name: d.name,
    extension: d.extension,
    blockCount: countByDoc.get(d.id) ?? 0,
    pendingCount: pendingByDoc.get(d.id) ?? 0,
    warningCount: d.warnings.length,
    ocrUsed: d.ocrUsed,
  }));
}

function page(): Page {
  const matching = filteredBlocks();
  const safeOffset = Math.min(offset, Math.max(0, matching.length - 1));
  const shown = matching.slice(safeOffset, safeOffset + 32);
  const ids = new Set(shown.map((b) => b.id));
  return {
    blocks: shown,
    findings: engine.findings.filter((f) => ids.has(f.blockId)),
    total: blocks.length,
    filteredTotal: matching.length,
    pending: engine.pending,
    offset: safeOffset,
    sheets,
    dimensions,
    areas,
    allAreas,
    columns,
    previews: Object.fromEntries(
      shown.map((b) => [b.id, engine.previewBlock(b.id)]),
    ),
    hasProse: blocks.some((b) => !b.reviewOnly && b.kind !== "cell"),
    warnings,
    revision: engine.revision,
    sourceExtension: docs.length === 1 ? docs[0]!.extension : undefined,
    documents: buildDocumentSummaries(),
    nerMode,
    ocrUsed: docs.some((d) => d.ocrUsed),
    searchQuery,
    filter,
    filterCategory,
    filterDocId,
  };
}

async function ingestFiles(
  inputs: Array<File | string>,
  progressId: number,
  reset: boolean,
) {
  if (reset) {
    docs = [];
    blocks = [];
    warnings = [];
    extraNerSignals = new Map();
  }
  const multi = !reset || inputs.length > 1;
  const usedSheets = new Set<string>(
    reset ? [] : blocks.flatMap((b) => (b.sheet ? [b.sheet] : [])),
  );

  for (let i = 0; i < inputs.length; i++) {
    const item = inputs[i]!;
    const docNum = docs.length + 1;
    const docId = `doc${docNum}`;
    const docName = typeof item === "string" ? "Texto pegado" : item.name;
    const ext =
      typeof item === "string"
        ? "txt"
        : item.name.split(".").pop()?.toLowerCase();
    let bytes: Uint8Array | undefined;
    if (typeof item !== "string") {
      bytes = new Uint8Array(await item.arrayBuffer());
    }
    const parsed = await parseDocument(
      item,
      (s) =>
        send({
          id: progressId,
          progress: inputs.length > 1 ? `[${docName}] ${s}` : s,
        }),
      { enableOcr, baseUrl: activeBaseUrl || undefined },
    );

    const rawIdByBlockId = new Map<string, string>();
    const sheetRename = new Map<string, string>();
    if (multi) {
      for (const b of parsed.blocks) {
        if (b.sheet && !sheetRename.has(b.sheet)) {
          let candidate = usedSheets.has(b.sheet)
            ? `${docName} · ${b.sheet}`
            : b.sheet;
          while (usedSheets.has(candidate)) candidate += ` (${docNum})`;
          sheetRename.set(b.sheet, candidate);
          usedSheets.add(candidate);
        }
      }
    }

    const prefix = multi ? `${docId}:` : "";
    for (const b of parsed.blocks) {
      const nextId = prefix + b.id;
      rawIdByBlockId.set(nextId, b.id);
      const renamedSheet = b.sheet
        ? (sheetRename.get(b.sheet) ?? b.sheet)
        : undefined;
      blocks.push({
        ...b,
        id: nextId,
        docId,
        docName,
        sheet: renamedSheet,
        location: multi ? `${docName} · ${b.location}` : b.location,
      });
    }

    const prefixedWarnings = multi
      ? parsed.warnings.map((w) => `[${docName}] ${w}`)
      : parsed.warnings;
    warnings.push(...prefixedWarnings);

    docs.push({
      id: docId,
      name: docName,
      extension: ext,
      bytes,
      warnings: parsed.warnings,
      rawIdByBlockId,
      ocrUsed: parsed.blocks.some((b) => b.ocrConfidence !== undefined),
    });
  }

  sheets = [...new Set(blocks.flatMap((b) => (b.sheet ? [b.sheet] : [])))];
  dimensions = Object.create(null);
  for (const b of blocks) {
    if (b.sheet && b.row && b.col && !b.reviewOnly) {
      const d = dimensions[b.sheet] ?? [0, 0];
      dimensions[b.sheet] = [Math.max(d[0], b.row), Math.max(d[1], b.col)];
    }
  }
  areas = sheetAreas(blocks);
  allAreas = sheetAreas(blocks, true);
}

async function rebuildEngine(progressId: number) {
  if (nerMode === "onnx" && activeBaseUrl) {
    const { OnnxSpanishNer } = await import("./detectors/onnx-ner");
    onnxProvider ??= new OnnxSpanishNer(activeBaseUrl);
    extraNerSignals = await onnxProvider.detectBlocks(blocks, (s) =>
      send({ id: progressId, progress: s }),
    );
  }
  engine = new CaseEngine(blocks, dictionary, numberPairs, {
    nerMode,
    extraSignals: nerMode === "onnx" ? extraNerSignals : undefined,
  });
  columns = planColumns(blocks, engine, scaleFactor);
}

function hasNumericMappings(map: ReadonlyMap<string, string>) {
  return (
    numberPairs.size > 0 ||
    map.has("__SCALE_FACTOR__") ||
    Array.from(map.keys()).some((k) => /^-?\d/.test(k))
  );
}

const EXACT_STABLE_CATEGORIES = new Set([
  "CORREO",
  "TICKET",
  "SISTEMA",
  "CIF",
  "DNI",
  "NIE",
  "IBAN",
  "TELEFONO",
  "NUSS",
  "TARJETA",
  "IP",
  "ID_INTERNO",
  "PROYECTO",
]);

async function rewriteSingleDocument(
  doc: DocRecord,
  approved: ReturnType<CaseEngine["approvedDocument"]>,
  includeHidden: boolean,
  fontUrl?: string,
): Promise<{ bytes: Uint8Array<ArrayBuffer>; mime: string; extension: string }> {
  const { values, isFormulaSafe } = approved;
  const docBlocks = blocks.filter((b) => b.docId === doc.id);

  if ((doc.extension === "xlsx" || doc.extension === "xlsm") && doc.bytes) {
    const { rewriteXlsxInPlace } = await import("./ooxml-rewrite");
    const cellIndex = new Map<string, Block>();
    for (const b of docBlocks) {
      if (b.kind === "cell" && !b.reviewOnly && b.sheet) {
        const rawLoc = b.docName && b.location.startsWith(`${b.docName} · `)
          ? b.location.slice(b.docName.length + 3)
          : b.location;
        cellIndex.set(rawLoc, b);
      }
    }
    const bytes = rewriteXlsxInPlace(
      doc.bytes,
      (sheetName, address, hasFormula, formulaText) => {
        const block = cellIndex.get(`${sheetName}!${address}`);
        if (!block) return undefined;
        const val = values.get(block.id);
        if (!val) return undefined;
        return {
          text: val.text,
          numeric: val.numeric,
          keepFormula:
            hasFormula && formulaText.length > 0 && isFormulaSafe(formulaText),
        };
      },
      { includeHiddenSheets: includeHidden },
    );
    return {
      bytes,
      mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      extension: "xlsx",
    };
  }

  if (doc.extension === "docx" && doc.bytes) {
    const { rewriteDocxInPlace } = await import("./ooxml-rewrite");
    const byRawId = new Map<string, Block>();
    for (const b of docBlocks) {
      const rawId = doc.rawIdByBlockId.get(b.id) ?? b.id;
      byRawId.set(rawId, b);
    }
    const bytes = rewriteDocxInPlace(
      doc.bytes,
      (originalText, ctx) => {
        if (
          ctx.tableIndex !== undefined &&
          ctx.row !== undefined &&
          ctx.col !== undefined
        ) {
          const rawCellId = `word:${ctx.partPath}:t:${ctx.tableIndex}:${ctx.row}:${ctx.col}`;
          const block = byRawId.get(rawCellId);
          const val = block ? values.get(block.id) : undefined;
          if (!val) return "";
          const lines = val.text.split("\n");
          if (lines.length === (ctx.cellParagraphCount ?? 1)) {
            return lines[ctx.cellParagraphIndex ?? 0] ?? "";
          }
          return ctx.cellParagraphIndex === 0 ? val.text : "";
        }
        const rawParaId = `word:${ctx.partPath}:p:${ctx.ordinal}`;
        const block = byRawId.get(rawParaId);
        const val = block ? values.get(block.id) : undefined;
        if (!val) return originalText.trim() ? "" : originalText;
        return val.text;
      },
      { includeSecondaryParts: includeHidden },
    );
    return {
      bytes,
      mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      extension: "docx",
    };
  }

  if (doc.extension === "pptx" && doc.bytes) {
    const { rewritePptxInPlace, rewriteXlsxInPlace } = await import(
      "./ooxml-rewrite"
    );
    const { buildImageRedactions, redactImageBytes } = await import(
      "./image-rewrite"
    );
    const { openPackage } = await import("./adapters/archive");
    const byRawId = new Map<string, Block>();
    for (const b of docBlocks) {
      const rawId = doc.rawIdByBlockId.get(b.id) ?? b.id;
      byRawId.set(rawId, b);
    }

    const mediaBlocks = docBlocks.filter(
      (b) => b.mediaPath && b.imageBoxes?.length,
    );
    const redactedMedia = new Map<string, Uint8Array>();
    if (mediaBlocks.length) {
      const pkgParts = openPackage(doc.bytes);
      const byMedia = new Map<string, Block[]>();
      for (const mb of mediaBlocks) {
        const arr = byMedia.get(mb.mediaPath!) ?? [];
        arr.push(mb);
        byMedia.set(mb.mediaPath!, arr);
      }
      for (const [mediaPath, mBlocks] of byMedia) {
        const origImg = pkgParts.get(mediaPath);
        if (!origImg) continue;
        const boxes = buildImageRedactions(mBlocks, values);
        if (!boxes.length) continue;
        const mExt = mediaPath.split(".").pop()?.toLowerCase();
        const imgMime =
          mExt === "jpg" || mExt === "jpeg"
            ? "image/jpeg"
            : mExt === "webp"
              ? "image/webp"
              : "image/png";
        redactedMedia.set(
          mediaPath,
          await redactImageBytes(origImg, imgMime, boxes),
        );
      }
    }

    const activeScaleRaw = approved.pairs.get("__SCALE_FACTOR__");
    const activeScale =
      activeScaleRaw &&
      Number(activeScaleRaw) > 0 &&
      Number.isFinite(Number(activeScaleRaw))
        ? Number(activeScaleRaw)
        : undefined;

    const bytes = rewritePptxInPlace(
      doc.bytes,
      (originalText, ctx) => {
        if (ctx.isChart && ctx.chartValueOrdinal !== undefined) {
          const rawChartValId = `pptx:${ctx.partPath}:v:${ctx.chartValueOrdinal}`;
          const block = byRawId.get(rawChartValId);
          const val = block ? values.get(block.id) : undefined;
          return val ? val.text : originalText;
        }
        if (
          ctx.tableIndex !== undefined &&
          ctx.row !== undefined &&
          ctx.col !== undefined
        ) {
          const rawCellId = `pptx:${ctx.partPath}:t:${ctx.tableIndex}:${ctx.row}:${ctx.col}`;
          const block = byRawId.get(rawCellId);
          const val = block ? values.get(block.id) : undefined;
          if (!val) return "";
          const lines = val.text.split("\n");
          if (lines.length === (ctx.cellParagraphCount ?? 1)) {
            return lines[ctx.cellParagraphIndex ?? 0] ?? "";
          }
          return ctx.cellParagraphIndex === 0 ? val.text : "";
        }
        const rawParaId = `pptx:${ctx.partPath}:p:${ctx.ordinal}`;
        const block = byRawId.get(rawParaId);
        const val = block ? values.get(block.id) : undefined;
        if (!val) return originalText.trim() ? "" : originalText;
        return val.text;
      },
      {
        includeSecondaryParts: includeHidden,
        scaleFactor: activeScale,
        redactedMedia: redactedMedia.size ? redactedMedia : undefined,
        rewriteEmbeddedXlsx: (embedPath, embedBytes) => {
          const embedPrefix = `pptx:embed:${embedPath}:`;
          const embedName = embedPath.split("/").pop() || embedPath;
          const embedCellIndex = new Map<string, Block>();
          for (const [rawId, b] of byRawId) {
            if (
              rawId.startsWith(embedPrefix) &&
              b.kind === "cell" &&
              !b.reviewOnly
            ) {
              const locPrefix = `Incrustado (${embedName}) · `;
              const withoutDoc =
                b.docName && b.location.startsWith(`${b.docName} · `)
                  ? b.location.slice(b.docName.length + 3)
                  : b.location;
              const rawLoc = withoutDoc.startsWith(locPrefix)
                ? withoutDoc.slice(locPrefix.length)
                : withoutDoc;
              embedCellIndex.set(rawLoc, b);
            }
          }
          return rewriteXlsxInPlace(
            embedBytes,
            (sheetName, address, hasFormula, formulaText) => {
              const block = embedCellIndex.get(`${sheetName}!${address}`);
              if (!block) return undefined;
              const val = values.get(block.id);
              if (!val) return undefined;
              return {
                text: val.text,
                numeric: val.numeric,
                keepFormula:
                  hasFormula &&
                  formulaText.length > 0 &&
                  isFormulaSafe(formulaText),
              };
            },
            { includeHiddenSheets: includeHidden },
          );
        },
      },
    );
    return {
      bytes,
      mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      extension: "pptx",
    };
  }

  if (
    doc.bytes &&
    (doc.extension === "png" ||
      doc.extension === "jpg" ||
      doc.extension === "jpeg" ||
      doc.extension === "webp")
  ) {
    const { buildImageRedactions, redactImageBytes } = await import(
      "./image-rewrite"
    );
    const imgMime =
      doc.extension === "jpg" || doc.extension === "jpeg"
        ? "image/jpeg"
        : doc.extension === "webp"
          ? "image/webp"
          : "image/png";
    const boxes = buildImageRedactions(docBlocks, values);
    const bytes = await redactImageBytes(doc.bytes, imgMime, boxes);
    return {
      bytes,
      mime: imgMime,
      extension: doc.extension === "jpeg" ? "jpg" : doc.extension,
    };
  }

  if (doc.extension === "pdf" && doc.bytes) {
    if (!fontUrl) throw Error("Fuente PDF local no disponible.");
    const { buildPdfRedactions, rewritePdfInPlace } = await import(
      "./pdf-rewrite"
    );
    const boxes = buildPdfRedactions(docBlocks, values);
    const bytes = await rewritePdfInPlace(doc.bytes, boxes, fontUrl);
    return { bytes, mime: "application/pdf", extension: "pdf" };
  }

  // Fallback for text/csv/tsv/md/json/eml/image: serialize approved blocks of this document
  const textBlocks = docBlocks.filter(
    (b) => !b.reviewOnly && (!b.hidden || includeHidden),
  );
  if (doc.extension === "csv" || doc.extension === "tsv") {
    const cells = textBlocks.filter((b) => b.kind === "cell" && b.row && b.col);
    const maxR = Math.max(0, ...cells.map((c) => c.row!));
    const maxC = Math.max(0, ...cells.map((c) => c.col!));
    const grid = Array.from({ length: maxR }, () => Array<string>(maxC).fill(""));
    for (const c of cells) {
      grid[c.row! - 1]![c.col! - 1] = values.get(c.id)?.text ?? "";
    }
    if (doc.extension === "csv") {
      const { renderCsv } = await import("./ooxml-rewrite");
      return { bytes: renderCsv(grid), mime: "text/csv;charset=utf-8", extension: "csv" };
    }
    const tsv = grid.map((r) => r.join("\t")).join("\n");
    const enc = new TextEncoder().encode(tsv);
    const copy = new Uint8Array(enc.byteLength);
    copy.set(enc);
    return { bytes: copy, mime: "text/tab-separated-values;charset=utf-8", extension: "tsv" };
  }

  const outText = textBlocks.map((b) => values.get(b.id)?.text ?? "").join("\n");
  const enc = new TextEncoder().encode(outText);
  const copy = new Uint8Array(enc.byteLength);
  copy.set(enc);
  return {
    bytes: copy,
    mime: "text/plain;charset=utf-8",
    extension: doc.extension === "md" || doc.extension === "json" ? doc.extension : "txt",
  };
}

async function run(id: number, c: Command): Promise<void> {
  switch (c.op) {
    case "prepare":
      await prepare();
      await import("./excel-output");
      await import("./ooxml-rewrite");
      await import("./pdf-rewrite");
      await (await import("./pdf-output")).prepareFont(c.font);
      send({ id });
      return;
    case "open": {
      exported = undefined;
      inventory = undefined;
      numberPairs = new Map();
      selectionMap.clear();
      scaleFactor = generateScaleFactor();
      searchQuery = "";
      filter = "all";
      filterCategory = "";
      filterDocId = "";
      dictionary = c.dictionary;
      if (c.nerMode) nerMode = c.nerMode;
      if (c.enableOcr !== undefined) enableOcr = c.enableOcr;
      if (c.baseUrl) activeBaseUrl = c.baseUrl;
      const inputs = Array.isArray(c.input) ? c.input : [c.input];
      await ingestFiles(inputs, id, true);
      await rebuildEngine(id);
      offset = 0;
      break;
    }
    case "quickObfuscate": {
      exported = undefined;
      inventory = undefined;
      numberPairs = new Map();
      selectionMap.clear();
      scaleFactor = generateScaleFactor();
      searchQuery = "";
      filter = "all";
      filterCategory = "";
      filterDocId = "";
      dictionary = c.dictionary;
      const spec = PROFILES[c.profile];
      nerMode = c.nerMode ?? spec.nerMode;
      enableOcr = c.enableOcr ?? spec.enableOcr;
      if (c.baseUrl) activeBaseUrl = c.baseUrl;
      const inputs = Array.isArray(c.input) ? c.input : [c.input];
      await ingestFiles(inputs, id, true);
      await rebuildEngine(id);
      offset = 0;

      let quickPolicies: Record<string, ColumnAction> | undefined;
      if (columns.length > 0) {
        quickPolicies = choicesForProfile(columns, c.profile);
        engine = applyColumns(
          blocks,
          dictionary,
          columns,
          quickPolicies,
          [],
          numberPairs,
          {
            nerMode,
            extraSignals: nerMode === "onnx" ? extraNerSignals : undefined,
          },
          scaleFactor,
        );
      } else {
        const byId = new Map(blocks.map((b) => [b.id, b]));
        const scaledRefs: string[] = [];
        for (const f of engine.findings) {
          if (f.decision) continue;
          const blk = byId.get(f.blockId);
          const literal = blk ? blk.text.slice(f.start, f.end) : "";
          if (f.category === "SECRETO") {
            engine.decide(f.id, { action: "suppress" });
          } else if (f.category === "IMPORTE") {
            if (spec.amountAction === "omit") {
              engine.decide(f.id, { action: "suppress" });
            } else if (spec.amountAction === "keep" || engine.hasMappedAmount(f)) {
              engine.decide(f.id, { action: "keep" });
            } else if (blk) {
              const probe: Block = {
                ...blk,
                text: literal,
                valueType:
                  f.start === 0 && f.end === blk.text.length
                    ? blk.valueType
                    : undefined,
                rawValue:
                  f.start === 0 && f.end === blk.text.length
                    ? blk.rawValue
                    : undefined,
              };
              if (parseScalableCell(probe)) {
                const scaled = scaleCellValue(probe, scaleFactor);
                engine.decide(f.id, {
                  action: "scale",
                  value: scaled.text,
                  numericValue: scaled.numeric,
                });
                scaledRefs.push(blk.location);
              } else {
                engine.decide(f.id, {
                  action: "replace",
                  entity: spec.linkEntities ? literal : undefined,
                });
              }
            }
          } else if (f.category === "FECHA") {
            if (spec.dateAction === "keep") {
              engine.decide(f.id, { action: "keep" });
            } else {
              const year = /(?:19|20)\d{2}/.exec(literal)?.[0];
              if (year) {
                engine.decide(f.id, { action: "generalize", value: year });
              } else {
                engine.decide(f.id, { action: "replace" });
              }
            }
          } else {
            engine.decide(f.id, {
              action: "replace",
              entity:
                spec.linkEntities || EXACT_STABLE_CATEGORIES.has(f.category)
                  ? literal
                  : undefined,
            });
          }
        }
        const hasPptxCharts =
          docs.some((d) => d.extension === "pptx") &&
          blocks.some((b) => b.location.startsWith("Gráfico "));
        if (spec.amountAction === "scale" && (scaledRefs.length || hasPptxCharts)) {
          engine.setScaleMeta(
            scaleFactor,
            scaledRefs.length ? scaledRefs : ["PPTX:charts"],
          );
        }
        engine.approve();
      }

      const approved = engine.approvedDocument(false);
      let bytes: Uint8Array<ArrayBuffer> | undefined;
      let mime: string | undefined;
      let extension: string | undefined;

      if (docs.length > 1) {
        const bundleFiles: Record<string, Uint8Array> = Object.create(null);
        const usedNames = new Set<string>();
        for (const doc of docs) {
          send({ id, progress: `Empaquetando ${doc.name}…` });
          const res = await rewriteSingleDocument(doc, approved, false, c.font);
          const dot = doc.name.lastIndexOf(".");
          const stem = dot > 0 ? doc.name.slice(0, dot) : doc.name;
          let outName = `${stem}-ofuscado.${res.extension}`;
          let k = 2;
          while (usedNames.has(outName)) {
            outName = `${stem}-ofuscado-${k++}.${res.extension}`;
          }
          usedNames.add(outName);
          bundleFiles[outName] = res.bytes;
        }
        const zipped = zipSync(bundleFiles, { level: 6 });
        bytes = new Uint8Array(zipped.byteLength);
        bytes.set(zipped);
        mime = "application/zip";
        extension = "zip";
      } else if (docs.length === 1 && docs[0]!.bytes) {
        const res = await rewriteSingleDocument(docs[0]!, approved, false, c.font);
        bytes = res.bytes;
        mime = res.mime;
        extension = res.extension;
      }

      // Also prepare the default preview selection so Stage 2 displays text/table immediately
      const p = page();
      const firstSheet =
        p.columns.find((colPlan) => Object.hasOwn(p.areas, colPlan.sheet))?.sheet ??
        p.columns[0]?.sheet ??
        (!p.hasProse ? p.sheets[0] ?? "" : "");
      const previewMap = new Map<string, string>();
      try {
        if (firstSheet && p.areas[firstSheet]) {
          const area = p.areas[firstSheet]!;
          const maxRow = Math.min(area.lastRow, area.firstRow + 59);
          const maxCol = Math.min(area.lastCol, area.firstCol + 11);
          exported = engine.reviewedSelection(
            {
              kind: "table",
              sheet: firstSheet,
              firstRow: area.firstRow,
              lastRow: maxRow,
              firstCol: area.firstCol,
              lastCol: maxCol,
              includeHidden: false,
            },
            previewMap,
          );
        } else {
          const visibleIds = blocks
            .filter((b) => !b.reviewOnly && b.kind !== "cell" && !b.hidden)
            .map((b) => b.id);
          if (visibleIds.length) {
            exported = engine.reviewedSelection(
              { kind: "text", blockIds: visibleIds, includeHidden: false },
              previewMap,
            );
          }
        }
      } catch {
        exported = undefined;
      }

      selectionMap = approved.pairs;
      send({
        id,
        page: p,
        text: exported?.text,
        bytes,
        mime,
        extension,
        quickPolicies,
        mapCount: approved.pairs.size,
        hasNumericMap: hasNumericMappings(approved.pairs),
      });
      return;
    }
    case "addFiles": {
      if (!c.files.length) break;
      exported = undefined;
      inventory = undefined;
      if (c.enableOcr !== undefined) enableOcr = c.enableOcr;
      if (c.baseUrl) activeBaseUrl = c.baseUrl;
      // Preserve single->multi migration cleanly if 1 file was already open
      if (docs.length === 1 && !blocks[0]?.id.startsWith("doc1:")) {
        const first = docs[0]!;
        const prefix = "doc1:";
        const nextMap = new Map<string, string>();
        const singleSheet = first.name;
        blocks = blocks.map((b) => {
          const nextId = prefix + b.id;
          nextMap.set(nextId, first.rawIdByBlockId.get(b.id) ?? b.id);
          return {
            ...b,
            id: nextId,
            location: `${singleSheet} · ${b.location}`,
          };
        });
        first.rawIdByBlockId = nextMap;
        warnings = warnings.map((w) => `[${first.name}] ${w}`);
      }
      await ingestFiles(c.files, id, false);
      await rebuildEngine(id);
      offset = 0;
      break;
    }
    case "setNerMode": {
      exported = undefined;
      nerMode = c.nerMode;
      if (c.baseUrl) activeBaseUrl = c.baseUrl;
      await rebuildEngine(id);
      break;
    }
    case "columns": {
      exported = undefined;
      engine = applyColumns(
        blocks,
        dictionary,
        columns,
        c.choices,
        c.omitBlocks,
        numberPairs,
        {
          nerMode,
          extraSignals: nerMode === "onnx" ? extraNerSignals : undefined,
        },
        scaleFactor,
      );
      break;
    }
    case "hideBlock": {
      exported = undefined;
      const b = blocks.find((b) => b.id === c.blockId);
      if (!b?.text)
        throw Error("El contenido que quieres ocultar ya no está disponible.");
      engine.decide(engine.mark(b.id, 0, b.text.length, "PRIVADO"), {
        action: "suppress",
      });
      engine.approve();
      break;
    }
    case "suggest": {
      exported = undefined;
      const byId = new Map(blocks.map((b) => [b.id, b]));
      for (const f of engine.findings)
        if (!f.decision) {
          const exact = ["CORREO", "TICKET", "SISTEMA", "CIF", "DNI", "NIE", "IBAN"].includes(f.category);
          engine.decide(
            f.id,
            f.category === "SECRETO"
              ? { action: "suppress" }
              : engine.hasMappedAmount(f)
                ? { action: "keep" }
                : {
                    action: "replace",
                    entity: exact
                      ? byId.get(f.blockId)!.text.slice(f.start, f.end)
                      : undefined,
                  },
          );
        }
      break;
    }
    case "redact": {
      exported = undefined;
      engine.decide(engine.mark(c.blockId, c.start, c.end, "PRIVADO"), {
        action: "suppress",
      });
      break;
    }
    case "labelAll": {
      exported = undefined;
      const source = blocks.find((b) => b.id === c.blockId);
      if (!source) throw Error("Bloque no disponible.");
      const literal = source.text.slice(c.start, c.end).trim();
      if (!literal) throw Error("Selecciona el texto que quieres etiquetar.");
      const category = c.category || "PRIVADO";
      const needle = fold(literal).value;
      const entity = `manual:${category}:${needle}`;
      let markedAny = false;
      for (const b of blocks) {
        if (b.reviewOnly || !b.text) continue;
        const hits = occurrences(fold(b.text), needle);
        for (const [start, end] of hits) {
          engine.decide(engine.mark(b.id, start, end, category), {
            action: "replace",
            category,
            entity,
          });
          markedAny = true;
        }
      }
      if (!markedAny) {
        engine.decide(engine.mark(c.blockId, c.start, c.end, category), {
          action: "replace",
          category,
          entity,
        });
      }
      break;
    }
    case "labelTerm": {
      exported = undefined;
      const literal = c.term.trim();
      if (!literal) throw Error("Escribe un término para etiquetar.");
      const category = c.category || "DATO";
      const needle = fold(literal).value;
      const entity = `manual:${category}:${needle}`;
      let count = 0;
      for (const b of blocks) {
        if (b.reviewOnly || !b.text) continue;
        const hits = occurrences(fold(b.text), needle);
        for (const [start, end] of hits) {
          engine.decide(engine.mark(b.id, start, end, category), {
            action: "replace",
            category,
            entity,
          });
          count++;
        }
      }
      if (!count) throw Error(`No se encontró «${literal}» en el expediente.`);
      break;
    }
    case "search": {
      searchQuery = c.query;
      filter = c.filter ?? "all";
      filterCategory = c.category ?? "";
      filterDocId = c.docId ?? "";
      offset = Math.max(0, c.offset ?? 0);
      break;
    }
    case "page": {
      let start = c.offset;
      const list = filteredBlocks();
      if (c.nextPending) {
        const hit = engine.findings.find(
          (f) => !f.decision && list.some((b) => b.id === f.blockId),
        );
        if (hit) start = list.findIndex((b) => b.id === hit.blockId);
      }
      offset = Math.min(Math.max(0, start), Math.max(0, list.length - 1));
      break;
    }
    case "mark": {
      exported = undefined;
      const b = blocks.find((b) => b.id === c.blockId);
      if (!b) throw Error("Bloque no disponible.");
      const targets = c.column
        ? blocks.filter(
            (t) =>
              t.kind === "cell" &&
              t.docId === b.docId &&
              t.sheet === b.sheet &&
              t.col === b.col &&
              t.text.length,
          )
        : [b];
      for (const t of targets)
        engine.mark(
          t.id,
          c.column ? 0 : c.start,
          c.column ? t.text.length : c.end,
          c.category,
        );
      break;
    }
    case "decide": {
      exported = undefined;
      const f = engine.findings.find((t) => t.id === c.id);
      if (!f) throw Error("Hallazgo no disponible.");
      const byId = new Map(blocks.map((b) => [b.id, b.text]));
      const literal = byId.get(f.blockId)!.slice(f.start, f.end);
      const targets = c.same
        ? engine.findings.filter(
            (t) =>
              t.category === f.category &&
              byId.get(t.blockId)?.slice(t.start, t.end) === literal,
          )
        : [f];
      for (const t of targets) engine.decide(t.id, c.decision);
      break;
    }
    case "grid": {
      const [rows, cols] = dimensions[c.sheet] ?? [0, 0];
      const grid = Array.from(
        { length: Math.max(0, Math.min(8, rows - c.row + 1)) },
        () =>
          Array<string>(Math.max(0, Math.min(6, cols - c.col + 1))).fill(""),
      );
      for (const b of blocks) {
        if (
          b.sheet === c.sheet &&
          !b.reviewOnly &&
          b.row &&
          b.col &&
          b.row >= c.row &&
          b.col >= c.col &&
          b.row < c.row + grid.length &&
          b.col < c.col + grid[0].length
        )
          grid[b.row - c.row][b.col - c.col] =
            b.hidden && !c.hidden ? "Oculto" : engine.previewBlock(b.id);
      }
      send({ id, grid });
      return;
    }
    case "approve":
      if (
        blocks.some((b) => !b.reviewOnly && b.kind !== "cell") &&
        !c.readProse
      )
        throw Error("Lee el texto que sigue visible antes de aprobar.");
      engine.approve();
      break;

    case "export": {
      exported = undefined;
      const s = c.selection;
      const selection =
        s.kind === "paragraphs"
          ? {
              kind: "text" as const,
              includeHidden: s.includeHidden,
              blockIds: blocks
                .slice(s.first - 1, s.last)
                .filter(
                  (b) =>
                    !b.reviewOnly &&
                    b.kind !== "cell" &&
                    (!b.hidden || s.includeHidden),
                )
                .map((b) => b.id),
            }
          : s;
      const selected = new Map<string, string>();
      exported = engine.reviewedSelection(selection, selected);
      selectionMap = selected;
      send({
        id,
        text: exported.text,
        mapCount: selected.size,
        hasNumericMap: hasNumericMappings(selected),
      });
      return;
    }
    case "numbers": {
      inventory ??= new NumberInventory(blocks, engine.findings);
      if (c.change) {
        numberPairs = inventory.change(numberPairs, c.change);
        engine.setNumbers(numberPairs);
        exported = undefined;
        selectionMap.clear();
      }
      send({
        id,
        numbers: inventory.options(numberPairs, c.search),
        page: c.change ? page() : undefined,
      });
      return;
    }
    case "responseMap":
      if (!exported && !selectionMap.size)
        throw Error("Valida la selección antes de guardar su mapa.");
      send({ id, responseMap: Array.from(selectionMap) });
      return;
    case "restore":
      if (!exported && !selectionMap.size)
        throw Error("Valida la selección antes de restaurar la respuesta.");
      send({
        id,
        ...restoreResponse(
          c.text,
          selectionMap,
          c.numbers !== false && hasNumericMappings(selectionMap),
        ),
      });
      return;
    case "restoreFile": {
      if (!exported && !selectionMap.size)
        throw Error("Valida la selección antes de restaurar el documento.");
      const { restoreDocumentFile } = await import("./ooxml-rewrite");
      const restored = await restoreDocumentFile(
        c.file,
        selectionMap,
        c.numbers !== false && hasNumericMappings(selectionMap),
        c.font,
      );
      send({
        id,
        bytes: restored.bytes,
        mime: restored.mime,
        extension: restored.extension,
        replacements: restored.replacements,
        unknown: restored.unknown,
      });
      return;
    }
    case "exportOriginal": {
      const targetDoc =
        (c.docId ? docs.find((d) => d.id === c.docId) : docs[0]) ?? undefined;
      if (!targetDoc) throw Error("No hay documento original disponible.");
      const approved = engine.approvedDocument(!!c.includeHidden);
      const res = await rewriteSingleDocument(
        targetDoc,
        approved,
        !!c.includeHidden,
        c.font,
      );
      selectionMap = approved.pairs;
      send({
        id,
        bytes: res.bytes,
        mime: res.mime,
        extension: res.extension,
        mapCount: approved.pairs.size,
        hasNumericMap: hasNumericMappings(approved.pairs),
      });
      return;
    }
    case "exportBundle": {
      if (!docs.length) throw Error("No hay documentos en el expediente.");
      const approved = engine.approvedDocument(!!c.includeHidden);
      const bundleFiles: Record<string, Uint8Array> = Object.create(null);
      const usedNames = new Set<string>();
      for (const doc of docs) {
        send({ id, progress: `Empaquetando ${doc.name}…` });
        const res = await rewriteSingleDocument(
          doc,
          approved,
          !!c.includeHidden,
          c.font,
        );
        const dot = doc.name.lastIndexOf(".");
        const stem = dot > 0 ? doc.name.slice(0, dot) : doc.name;
        let outName = `${stem}-ofuscado.${res.extension}`;
        let k = 2;
        while (usedNames.has(outName)) {
          outName = `${stem}-ofuscado-${k++}.${res.extension}`;
        }
        usedNames.add(outName);
        bundleFiles[outName] = res.bytes;
      }
      const zipped = zipSync(bundleFiles, { level: 6 });
      const bytes = new Uint8Array(zipped.byteLength);
      bytes.set(zipped);
      selectionMap = approved.pairs;
      send({
        id,
        bytes,
        mime: "application/zip",
        extension: "zip",
        mapCount: approved.pairs.size,
        hasNumericMap: hasNumericMappings(approved.pairs),
      });
      return;
    }
    case "csv": {
      if (!exported || exported.kind !== "table")
        throw Error("Valida una tabla antes de descargar en CSV.");
      const { renderCsv } = await import("./ooxml-rewrite");
      send({
        id,
        bytes: renderCsv(JSON.parse(exported.text) as string[][]),
        mime: "text/csv;charset=utf-8",
        extension: "csv",
      });
      return;
    }
    case "pdf":
      if (!exported) throw Error("Valida la selección antes de descargar.");
      send({
        id,
        bytes: await (await import("./pdf-output")).renderPdf(exported, c.font),
      });
      return;
    case "xlsx":
      if (!exported) throw Error("Valida la selección antes de descargar.");
      send({
        id,
        bytes: (await import("./excel-output")).renderExcel(exported),
      });
      return;
    case "discardExport":
      exported = undefined;
      send({ id });
      return;
  }
  send({ id, page: page() });
}

let queue = Promise.resolve();
self.onmessage = (event: MessageEvent<{ id: number; command: Command }>) => {
  const { id, command } = event.data;
  queue = queue
    .then(() => run(id, command))
    .catch((e: unknown) => {
      send({
        id,
        validationFailed:
          e instanceof ResidualData ||
          (e instanceof BlockConflict && command.op === "export"),
        issue:
          e instanceof BlockConflict
            ? {
                ...describeConflict(e.block, command),
                reviewedRange: e.reviewedRange,
              }
            : undefined,
        error:
          e instanceof Error ? e.message : "No se pudo completar la operación.",
      });
    });
};

function describeConflict(block: Block, command: Command): ReviewIssue {
  const issue: ReviewIssue = {
    blockId: block.id,
    location: block.location,
    index: blocks.findIndex((b) => b.id === block.id),
    cell: block.kind === "cell",
    columnKey:
      block.kind === "cell"
        ? JSON.stringify([block.docId ?? "", block.sheet, block.col])
        : undefined,
  };
  if (
    command.op !== "export" ||
    command.selection.kind !== "table" ||
    !block.row ||
    !block.col
  )
    return issue;
  const s = command.selection;
  const row = Math.max(s.firstRow, block.row - 1),
    col = Math.max(s.firstCol, block.col - 1);
  const cells = Array.from({ length: Math.min(3, s.lastRow - row + 1) }, () =>
    Array<string>(Math.min(3, s.lastCol - col + 1)).fill(""),
  );
  for (const b of blocks) {
    if (
      b.sheet !== s.sheet ||
      b.kind !== "cell" ||
      b.reviewOnly ||
      (b.hidden && !s.includeHidden) ||
      !b.row ||
      !b.col ||
      b.row < row ||
      b.col < col ||
      b.row >= row + cells.length ||
      b.col >= col + cells[0].length
    )
      continue;
    const value =
      b.id === block.id ? "Revisar esta celda" : engine.previewBlock(b.id);
    cells[b.row - row][b.col - col] =
      value.length > 80 ? value.slice(0, 79) + "…" : value;
  }
  issue.context = { row, col, cells };
  return issue;
}
