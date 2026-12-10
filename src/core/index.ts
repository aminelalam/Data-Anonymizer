import type { Block } from "../adapters/types";
import { numberMatches, restoreResponse } from "./response-map";
import { indexNarrative } from "../detectors/narrative";
import {
  detect,
  normalizeDictionary,
  type DictionaryEntry,
  type Signal,
} from "../detectors/rules";
import type { NerMode } from "../detectors/ner-provider";
import { detectSpanishNer } from "../detectors/spanish-ner";
import { OutputGuard, ResidualData, type Allowance } from "./validation";
import {
  visibleNumber,
  type ReviewedSelection,
  type SheetNumber,
} from "./reviewed-selection";
export type { DictionaryEntry };

export interface Decision {
  action: "keep" | "replace" | "generalize" | "suppress" | "scale";
  entity?: string;
  value?: string;
  numericValue?: number;
  category?: string;
  keepExact?: boolean;
}
export interface Finding {
  id: string;
  blockId: string;
  start: number;
  end: number;
  category: string;
  evidence: string[];
  signals: Signal[];
  decision?: Decision;
}
export type Selection =
  | { kind: "text"; blockIds: string[]; includeHidden?: boolean }
  | {
      kind: "table";
      sheet: string;
      firstRow: number;
      lastRow: number;
      firstCol: number;
      lastCol: number;
      includeHidden?: boolean;
    };

interface Piece {
  text: string;
  allowed: boolean;
  sourceStart?: number;
  original?: string;
  numericValue?: number;
}
interface Surface {
  block: Block;
  pieces: Piece[];
}
export class BlockConflict extends Error {
  constructor(
    readonly block: Block,
    message: string,
    readonly reviewedRange?: readonly [number, number],
  ) {
    super(message);
  }
}
const tokenPattern = /\[[A-Z][A-Z0-9_]*_[1-9]\d*\]/g;
const order = [
  "SECRETO",
  "CORREO",
  "IBAN",
  "TARJETA",
  "CIF",
  "DNI",
  "NIE",
  "NUSS",
  "TELEFONO",
  "IP",
];
const priority = (category: string) => {
  const i = order.indexOf(category);
  return i < 0 ? order.length : i;
};
function normalizeCategory(category: string) {
  const value = category
    .trim()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/[ -]+/g, "_");
  if (!/^[A-Z][A-Z0-9_]{0,31}$/.test(value))
    throw new Error("Categoría de etiqueta inválida.");
  return value;
}
function splitCluster(text: string, index: number) {
  return (
    index > 0 &&
    index < text.length &&
    (/[\uDC00-\uDFFF]/.test(text[index]) || /\p{M}/u.test(text[index]))
  );
}

export class CaseEngine {
  private blocks = new Map<string, Block>();
  private byBlock = new Map<string, Finding[]>();
  private byId = new Map<string, Finding>();
  private serial = 0;
  private approvedVersion = -1;
  private reserved = new Set<string>();
  private counters = new Map<string, number>();
  private assigned = new Map<string, string>();
  private reversible = new Map<string, string>();
  private surfaces = new Map<string, Surface>();
  private aliases: ReturnType<typeof normalizeDictionary>;
  private guard = new OutputGuard();
  private secretGuard = new OutputGuard();
  private scaleMeta?: { factor: number; columns: string[] };
  revision = 0;

  constructor(
    blocks: readonly Block[],
    dictionary: DictionaryEntry[] = [],
    private numberPairs: ReadonlyMap<string, string> = new Map(),
    options?: {
      nerMode?: NerMode;
      extraSignals?: ReadonlyMap<string, Signal[]>;
    },
  ) {
    const nerMode = options?.nerMode ?? "rules";
    const extraSignals = options?.extraSignals;
    if (
      dictionary.length > 1000 ||
      dictionary.some(
        (e) => e.aliases.length > 256 || e.aliases.some((a) => a.length > 1024),
      ) ||
      dictionary.reduce((n, e) => n + e.aliases.length, 0) > 2048
    )
      throw new Error("El diccionario supera el límite local.");
    this.aliases = normalizeDictionary(
      dictionary.map((e) => ({
        category: normalizeCategory(e.category),
        aliases: e.aliases,
      })),
    );
    const context = indexNarrative(blocks);
    for (const original of blocks) {
      if (this.blocks.has(original.id))
        throw new Error("Identificador de bloque duplicado.");
      const block = Object.freeze({ ...original });
      this.blocks.set(block.id, block);
      const field =
        block.kind === "cell" && block.text === block.context
          ? ""
          : block.context || "";
      const baseSignals = detect(
        block.text,
        field,
        this.aliases,
        context(block),
      );
      if (!block.reviewOnly && block.kind !== "cell" && nerMode !== "rules") {
        const fastHits = detectSpanishNer(block.text, baseSignals);
        for (const h of fastHits) baseSignals.push(h);
        if (nerMode === "onnx" && extraSignals) {
          for (const ns of extraSignals.get(block.id) ?? []) {
            if (!baseSignals.some((b) => b.start < ns.end && b.end > ns.start)) {
              baseSignals.push(ns);
            }
          }
        }
      }
      const signals = baseSignals.sort(
        (a, b) => a.start - b.start || b.end - a.end,
      );
      let group: Signal[] = [],
        end = -1;
      for (const signal of signals) {
        if (group.length && signal.start >= end) {
          this.addFinding(block.id, group);
          group = [];
        }
        group.push(signal);
        end = group.length === 1 ? signal.end : Math.max(end, signal.end);
      }
      if (group.length) this.addFinding(block.id, group);
      for (const m of block.text.matchAll(tokenPattern))
        this.reserved.add(m[0]);
    }
  }

  get findings(): Finding[] {
    return Array.from(this.byId.values());
  }
  get pending() {
    let n = 0;
    for (const f of this.byId.values()) if (!f.decision) n++;
    return n;
  }

  private addFinding(blockId: string, signals: Signal[]) {
    if (this.byId.size >= 50_000)
      throw new Error("Se ha alcanzado el límite local de hallazgos.");
    let start = Infinity,
      end = 0,
      category = signals[0].category;
    for (const s of signals) {
      start = Math.min(start, s.start);
      end = Math.max(end, s.end);
      if (priority(s.category) < priority(category)) category = s.category;
    }
    const f: Finding = {
      id: "f" + ++this.serial,
      blockId,
      start,
      end,
      category,
      signals,
      evidence: Array.from(
        new Set(signals.map((s) => s.evidence + " · " + s.rule)),
      ),
    };
    this.byId.set(f.id, f);
    if (!this.byBlock.has(blockId)) this.byBlock.set(blockId, []);
    this.byBlock.get(blockId)!.push(f);
    return f;
  }

  private invalidate() {
    this.revision++;
    this.approvedVersion = -1;
    this.surfaces.clear();
    this.reversible.clear();
  }

  setNumbers(pairs: ReadonlyMap<string, string>) {
    this.numberPairs = pairs;
    this.invalidate();
  }

  setScaleMeta(factor: number, columns: string[]) {
    this.scaleMeta = columns.length ? { factor, columns } : undefined;
  }

  hasMappedAmount(f: Finding) {
    if (
      !this.numberPairs.size ||
      !f.signals.every((s) => s.category === "IMPORTE")
    )
      return false;
    const raw = this.blocks.get(f.blockId)!.text;
    const start =
      f.start > 0 && /[+\-−]/.test(raw[f.start - 1]) ? f.start - 1 : f.start;
    for (const hit of numberMatches(raw.slice(start, f.end)))
      if (this.numberPairs.has(hit[0])) return true;
    return false;
  }

  mark(blockId: string, start: number, end: number, category = "PERSONA") {
    const block = this.blocks.get(blockId);
    if (
      !block ||
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      start >= end ||
      end > block.text.length ||
      splitCluster(block.text, start) ||
      splitCluster(block.text, end)
    )
      throw new Error(
        "El intervalo manual corta un carácter o queda fuera del bloque.",
      );
    const manual: Signal = {
      start,
      end,
      category: normalizeCategory(category),
      rule: "manual-v1",
      evidence: "Marcado manual",
    };
    const list = this.byBlock.get(blockId) || [];
    const overlaps = list.filter((f) => f.start < end && f.end > start);
    this.invalidate();
    for (const f of overlaps) this.byId.delete(f.id);
    this.byBlock.set(
      blockId,
      list.filter((f) => !overlaps.includes(f)),
    );
    const merged = this.addFinding(blockId, [
      manual,
      ...overlaps.flatMap((f) => f.signals),
    ]);
    this.byBlock.get(blockId)!.sort((a, b) => a.start - b.start);
    return merged.id;
  }

  decide(id: string, decision: Decision) {
    const f = this.byId.get(id);
    if (!f) throw new Error("El hallazgo ya no está disponible.");
    if (
      !["keep", "replace", "generalize", "suppress", "scale"].includes(
        decision.action,
      )
    )
      throw new Error("Acción desconocida.");
    if (f.category === "SECRETO" && decision.action !== "suppress")
      throw new Error("La credencial debe suprimirse.");
    if (decision.action === "generalize" && !decision.value?.trim())
      throw new Error("Introduce la generalización que quieres revisar.");
    if (decision.action === "scale" && decision.value === undefined)
      throw new Error("Falta el valor escalado de la celda.");
    if (decision.value && decision.value.length > 4096)
      throw new Error("La generalización supera el límite de longitud.");
    if (decision.action === "replace") this.token(f, decision);
    this.invalidate();
    f.decision = { ...decision };
  }

  private token(f: Finding, decision: Decision) {
    const type = normalizeCategory(decision.category || f.category);
    if (type === "SECRETO") throw new Error("La credencial debe suprimirse.");
    const key = JSON.stringify([
      type,
      decision.entity ? "linked" : "mention",
      decision.entity || f.id,
    ]);
    let token = this.assigned.get(key);
    if (!token) {
      let n = this.counters.get(type) || 0;
      do {
        token = "[" + type + "_" + ++n + "]";
      } while (this.reserved.has(token));
      this.counters.set(type, n);
      this.reserved.add(token);
      this.assigned.set(key, token);
    }
    return token;
  }

  private transform(block: Block, map?: Map<string, string>): Piece[] {
    const pieces: Piece[] = [];
    let offset = 0;
    for (const f of this.byBlock.get(block.id) || []) {
      if (f.start > offset)
        pieces.push({
          text: block.text.slice(offset, f.start),
          allowed: false,
          sourceStart: offset,
        });
      const source = block.text.slice(f.start, f.end);
      const d = f.decision;
      let text = source;
      if (d?.action === "suppress") text = "";
      if (d?.action === "generalize") text = d.value!;
      if (d?.action === "scale") {
        text = d.value!;
        if (map) {
          if (text && !map.has(text)) map.set(text, source);
          if (d.numericValue !== undefined) {
            const numKey = String(d.numericValue);
            const origRaw =
              block.rawValue !== undefined ? String(block.rawValue) : source;
            if (!map.has(numKey)) map.set(numKey, origRaw);
          }
          const plainScaled = text
            .replace(/^(?:EUR|USD|€|\$)\s*|\s*(?:EUR|USD|€|\$)$/gi, "")
            .trim();
          const plainOrig = source
            .replace(/^(?:EUR|USD|€|\$)\s*|\s*(?:EUR|USD|€|\$)$/gi, "")
            .trim();
          if (plainScaled && plainScaled !== text && !map.has(plainScaled)) {
            map.set(plainScaled, plainOrig || source);
          }
        }
      }
      if (d?.action === "replace") {
        text = this.token(f, d);
        if (map && !map.has(text)) map.set(text, source);
      }
      if (text)
        pieces.push({
          text,
          allowed:
            d?.action === "keep" ||
            d?.action === "replace" ||
            d?.action === "scale",
          sourceStart:
            !d || (d.action === "keep" && !d.keepExact) ? f.start : undefined,
          original:
            d?.action === "replace" || d?.action === "scale"
              ? source
              : undefined,
          numericValue: d?.action === "scale" ? d.numericValue : undefined,
        });
      offset = f.end;
    }
    if (offset < block.text.length)
      pieces.push({
        text: block.text.slice(offset),
        allowed: false,
        sourceStart: offset,
      });
    if (!this.numberPairs.size || block.reviewOnly) return pieces;
    const output: Piece[] = [];
    const matches = numberMatches(block.text);
    let hit = matches.next();
    let consumed = 0;
    for (const [indexOfPiece, p] of pieces.entries()) {
      if (p.sourceStart === undefined) {
        output.push(p);
        continue;
      }
      const start = p.sourceStart,
        end = start + p.text.length;
      let pos = Math.max(start, consumed);
      while (!hit.done && hit.value.index < end) {
        const { index, 0: original } = hit.value;
        const shared = this.numberPairs.get(original);
        if (shared !== undefined && index >= pos) {
          // A retained finding can begin halfway through a number (e.g. after a minus sign).
          let available = end;
          for (
            let j = indexOfPiece + 1;
            available < index + original.length &&
            pieces[j]?.sourceStart === available;
            j++
          )
            available += pieces[j].text.length;
          if (available < index + original.length) {
            hit = matches.next();
            continue;
          }
          if (pos < index)
            output.push({
              text: block.text.slice(pos, index),
              allowed: p.allowed,
            });
          output.push({ text: shared, allowed: false, original });
          map?.set(shared, original);
          pos = index + original.length;
          consumed = pos;
        }
        hit = matches.next();
      }
      if (pos < end)
        output.push({ text: block.text.slice(pos, end), allowed: p.allowed });
    }
    return output;
  }

  previewBlock(blockId: string) {
    const block = this.blocks.get(blockId);
    if (!block) throw new Error("Bloque desconocido.");
    return this.transform(block)
      .map((x) => x.text)
      .join("");
  }

  approve() {
    if (this.pending)
      throw new Error("Resuelve los hallazgos pendientes antes de aprobar.");
    const guard = new OutputGuard(),
      secrets = new OutputGuard();
    const surfaces = new Map<string, Surface>(),
      reversible = new Map<string, string>();
    for (const a of this.aliases) guard.add(a.needle);
    for (const f of this.byId.values()) {
      const raw = this.blocks.get(f.blockId)!.text;
      if (f.decision?.action !== "keep" && f.decision?.action !== "scale") {
        guard.add(raw.slice(f.start, f.end));
        for (const s of f.signals) guard.add(raw.slice(s.start, s.end));
      }
      for (const s of f.signals)
        if (s.category === "SECRETO") {
          secrets.add(raw.slice(s.start, s.end), true);
          guard.add(raw.slice(s.start, s.end), true);
        }
    }
    const checkedOriginals = new Set<string>();
    const sharedNumbers = new Set(this.numberPairs.values());
    for (const block of this.blocks.values()) {
      const pieces = this.transform(block, reversible);
      if (sharedNumbers.size && !block.reviewOnly) {
        const starts = new Map<number, string>();
        let at = 0;
        for (const p of pieces) {
          if (p.original !== undefined && sharedNumbers.has(p.text))
            starts.set(at, p.text);
          at += p.text.length;
        }
        for (const hit of numberMatches(pieces.map((p) => p.text).join(""))) {
          if (sharedNumbers.has(hit[0]) && starts.get(hit.index) !== hit[0])
            throw new BlockConflict(
              block,
              "Un cambio produce un número idéntico a un sustituto. Elige otro sustituto en Revisión.",
            );
          starts.delete(hit.index);
        }
        if (starts.size)
          throw new BlockConflict(
            block,
            "Al unir el texto, un sustituto queda pegado a otro valor. Revisa este pasaje.",
          );
      }
      for (const piece of pieces) {
        const original = piece.original;
        if (original === undefined || checkedOriginals.has(original)) continue;
        try {
          secrets.checkLiterals(original, []);
        } catch (error) {
          if (!(error instanceof ResidualData)) throw error;
          throw new BlockConflict(
            block,
            "Una etiqueta permitiría restaurar una credencial. Oculta ese valor por completo.",
          );
        }
        checkedOriginals.add(original);
      }
      if (!block.reviewOnly) surfaces.set(block.id, { block, pieces });
    }
    this.guard = guard;
    this.secretGuard = secrets;
    this.reversible = reversible;
    this.surfaces = surfaces;
    this.approvedVersion = this.revision;
  }

  export(selection: Selection): string {
    return this.reviewedSelection(selection).text;
  }

  reviewedSelection(
    selection: Selection,
    selectionMap?: Map<string, string>,
  ): ReviewedSelection {
    if (this.approvedVersion !== this.revision)
      throw new Error("La selección necesita una revisión vigente.");
    const parts: string[] = [],
      allowances: Allowance[] = [];
    const selectedPairs = selectionMap && new Map<string, string>();
    let hasScaledSelection = false;
    const sources: { start: number; end: number; block: Block }[] = [];
    let expectedTable: string[][] | undefined;
    const numbers = new Map<number, SheetNumber>();
    let length = 0;
    const append = (text: string, allowed = false) => {
      if (allowed && text)
        allowances.push({ start: length, end: length + text.length });
      parts.push(text);
      length += text.length;
      if (length > 8_000_000)
        throw new Error("La selección supera el límite de salida.");
    };
    const emit = (s: Surface, json: boolean) => {
      const start = length;
      const local: Allowance[] = [];
      let offset = 0;
      for (const p of s.pieces) {
        if (p.numericValue !== undefined) hasScaledSelection = true;
        if (
          p.original !== undefined &&
          selectedPairs &&
          !selectedPairs.has(p.text)
        )
          selectedPairs.set(p.text, p.original);
        if (p.numericValue !== undefined && selectedPairs) {
          const numKey = String(p.numericValue);
          const origRaw =
            s.block.rawValue !== undefined
              ? String(s.block.rawValue)
              : (p.original ?? numKey);
          if (!selectedPairs.has(numKey)) selectedPairs.set(numKey, origRaw);
          const plain = p.text
            .replace(/^(?:EUR|USD|€|\$)\s*|\s*(?:EUR|USD|€|\$)$/gi, "")
            .trim();
          const origPlain = (p.original ?? "")
            .replace(/^(?:EUR|USD|€|\$)\s*|\s*(?:EUR|USD|€|\$)$/gi, "")
            .trim();
          if (plain && plain !== p.text && !selectedPairs.has(plain))
            selectedPairs.set(plain, origPlain || p.original || origRaw);
        }
        if (p.allowed)
          local.push({ start: offset, end: offset + p.text.length });
        offset += p.text.length;
        append(json ? JSON.stringify(p.text).slice(1, -1) : p.text, p.allowed);
      }
      try {
        const decoded = s.pieces.map((p) => p.text).join("");
        this.guard.check(decoded, local);
        this.secretGuard.checkLiterals(decoded, []);
      } catch (error) {
        if (!(error instanceof ResidualData)) throw error;
        throw new BlockConflict(
          s.block,
          "Aquí sigue visible un dato marcado para ocultar o que coincide con un patrón confidencial.",
          [error.start, error.end],
        );
      }
      if (start < length) sources.push({ start, end: length, block: s.block });
    };
    if (selection.kind === "text") {
      if (!selection.blockIds.length)
        throw new Error("Selecciona contenido revisado.");
      for (const [index, id] of selection.blockIds.entries()) {
        const s = this.surfaces.get(id);
        if (!s || (s.block.hidden && !selection.includeHidden))
          throw new Error(
            "El bloque seleccionado no está disponible para esta copia.",
          );
        if (index) append("\n");
        emit(s, false);
      }
    } else {
      expectedTable = this.writeTable(
        selection,
        append,
        (s) => emit(s, true),
        numbers,
      );
    }
    const output = parts.join("");
    if (!output.length)
      throw new Error(
        "La selección ha quedado sin texto después de aplicar los cambios. Elige otros bloques o vuelve a revisión.",
      );
    if (expectedTable) {
      const decoded: unknown = JSON.parse(output);
      if (
        !Array.isArray(decoded) ||
        decoded.length !== expectedTable.length ||
        expectedTable.some(
          (row, i) =>
            !Array.isArray(decoded[i]) ||
            decoded[i].length !== row.length ||
            row.some((cell, j) => decoded[i][j] !== cell),
        )
      )
        throw new Error(
          "La tabla serializada difiere de la selección revisada.",
        );
    }
    try {
      this.guard.check(output, allowances);
      this.secretGuard.checkLiterals(output, []);
    } catch (error) {
      if (!(error instanceof ResidualData)) throw error;
      const source = sources.find(
        (s) => s.end > error.start && s.start < error.end,
      );
      if (source)
        throw new BlockConflict(
          source.block,
          "Al juntar el contenido de la selección reaparece un dato que necesita revisión.",
        );
      throw error;
    }
    if (selectionMap && selectedPairs) {
      selectionMap.clear();
      for (const [key, value] of selectedPairs) selectionMap.set(key, value);
      if (hasScaledSelection && this.scaleMeta) {
        selectionMap.set("__SCALE_FACTOR__", String(this.scaleMeta.factor));
        selectionMap.set(
          "__SCALED_COLS__",
          JSON.stringify(this.scaleMeta.columns),
        );
      }
    }
    return expectedTable
      ? { kind: "table", text: output, numbers }
      : { kind: "text", text: output };
  }

  private writeTable(
    sel: Extract<Selection, { kind: "table" }>,
    append: (s: string) => void,
    emit: (s: Surface) => void,
    numbers: Map<number, SheetNumber>,
  ) {
    const { firstRow: r1, lastRow: r2, firstCol: c1, lastCol: c2 } = sel;
    if (
      ![r1, r2, c1, c2].every((v) => Number.isSafeInteger(v) && v >= 1) ||
      r1 > r2 ||
      c1 > c2 ||
      r2 > 1_048_576 ||
      c2 > 16_384 ||
      (r2 - r1 + 1) * (c2 - c1 + 1) > 100_000
    )
      throw new Error("El rango seleccionado es inválido o demasiado grande.");
    const cells = new Map<string, Surface>();
    let sheet: Block | undefined,
      populated = false;
    for (const b of this.blocks.values())
      if (b.sheet === sel.sheet) {
        if (
          b.hiddenRows ||
          b.hiddenCols ||
          (b.row === undefined && b.reviewOnly)
        )
          sheet = b;
        const s = this.surfaces.get(b.id);
        if (s && b.row !== undefined && b.col !== undefined) {
          populated = true;
          if (r1 <= b.row && b.row <= r2 && c1 <= b.col && b.col <= c2)
            cells.set(b.row + "," + b.col, s);
        }
      }
    if (!populated || (sheet?.hidden && !sel.includeHidden))
      throw new Error("La hoja seleccionada está vacía u oculta.");
    const visible = (
      n: number,
      flags?: ReadonlyArray<readonly [number, number]>,
    ) => sel.includeHidden || !flags?.some(([lo, hi]) => lo <= n && n <= hi);
    const cols: number[] = [];
    for (let col = c1; col <= c2; col++)
      if (visible(col, sheet?.hiddenCols)) cols.push(col);
    if (!cols.length)
      throw new Error("La selección contiene únicamente columnas ocultas.");
    append("[");
    const expected: string[][] = [];
    for (let row = r1; row <= r2; row++)
      if (visible(row, sheet?.hiddenRows)) {
        if (expected.length) append(",");
        const approvedValues: string[] = [];
        expected.push(approvedValues);
        append("[");
        for (const [i, col] of cols.entries()) {
          if (i) append(",");
          append('"');
          const cell = cells.get(row + "," + col);
          if (cell && (!cell.block.hidden || sel.includeHidden)) {
            const text = cell.pieces.map((p) => p.text).join("");
            approvedValues.push(text);
            if (
              cell.pieces.length === 1 &&
              cell.pieces[0].numericValue !== undefined
            ) {
              numbers.set((expected.length - 1) * cols.length + i, {
                value: cell.pieces[0].numericValue,
                format: cell.block.numberFormat || "0.00",
              });
            } else if (
              cell.block.valueType === "n" &&
              text === cell.block.text
            ) {
              const number = visibleNumber(text, cell.block.rawValue);
              if (number)
                numbers.set((expected.length - 1) * cols.length + i, number);
            } else if (
              cell.block.valueType === "n" &&
              this.numberPairs.size > 0 &&
              cell.pieces.length === 1 &&
              cell.pieces[0].original !== undefined &&
              /^(?:0|[1-9]\d{0,14})$/.test(text)
            ) {
              numbers.set((expected.length - 1) * cols.length + i, {
                value: Number(text),
                format: "0",
              });
            }
            emit(cell);
          } else approvedValues.push("");
          append('"');
        }
        append("]");
      }
    if (!expected.length)
      throw new Error("La selección contiene únicamente filas ocultas.");
    append("]");
    return expected;
  }

  approvedDocument(includeHidden = false): {
    values: Map<string, { text: string; numeric?: number }>;
    pairs: Map<string, string>;
    isFormulaSafe: (formula: string) => boolean;
  } {
    if (this.approvedVersion !== this.revision)
      throw new Error("La exportación necesita una revisión vigente.");
    const values = new Map<string, { text: string; numeric?: number }>();
    const pairs = new Map<string, string>();
    let hasScaledDoc = false;
    for (const s of this.surfaces.values()) {
      if (s.block.hidden && !includeHidden) continue;
      const local: Allowance[] = [];
      let offset = 0;
      let text = "";
      for (const p of s.pieces) {
        if (p.numericValue !== undefined) hasScaledDoc = true;
        if (p.original !== undefined && !pairs.has(p.text))
          pairs.set(p.text, p.original);
        if (p.numericValue !== undefined) {
          const numKey = String(p.numericValue);
          const origRaw =
            s.block.rawValue !== undefined
              ? String(s.block.rawValue)
              : (p.original ?? numKey);
          if (!pairs.has(numKey)) pairs.set(numKey, origRaw);
          const plain = p.text
            .replace(/^(?:EUR|USD|€|\$)\s*|\s*(?:EUR|USD|€|\$)$/gi, "")
            .trim();
          const origPlain = (p.original ?? "")
            .replace(/^(?:EUR|USD|€|\$)\s*|\s*(?:EUR|USD|€|\$)$/gi, "")
            .trim();
          if (plain && plain !== p.text && !pairs.has(plain))
            pairs.set(plain, origPlain || p.original || origRaw);
        }
        if (p.allowed)
          local.push({ start: offset, end: offset + p.text.length });
        offset += p.text.length;
        text += p.text;
      }
      try {
        this.guard.check(text, local);
        this.secretGuard.checkLiterals(text, []);
      } catch (error) {
        if (!(error instanceof ResidualData)) throw error;
        throw new BlockConflict(
          s.block,
          "Aquí sigue visible un dato marcado para ocultar o que coincide con un patrón confidencial.",
          [error.start, error.end],
        );
      }
      let numeric: number | undefined;
      if (s.pieces.length === 1 && s.pieces[0].numericValue !== undefined) {
        numeric = s.pieces[0].numericValue;
      } else if (s.block.valueType === "n" && text === s.block.text) {
        const vn = visibleNumber(text, s.block.rawValue);
        if (vn) numeric = vn.value;
      } else if (
        s.block.valueType === "n" &&
        this.numberPairs.size > 0 &&
        s.pieces.length === 1 &&
        s.pieces[0].original !== undefined &&
        /^(?:0|[1-9]\d{0,14})$/.test(text)
      ) {
        numeric = Number(text);
      }
      values.set(s.block.id, { text, numeric });
    }
    if (hasScaledDoc && this.scaleMeta) {
      pairs.set("__SCALE_FACTOR__", String(this.scaleMeta.factor));
      pairs.set("__SCALED_COLS__", JSON.stringify(this.scaleMeta.columns));
    }
    const isFormulaSafe = (formula: string) => {
      try {
        this.guard.check(formula, []);
        this.secretGuard.checkLiterals(formula, []);
        return true;
      } catch {
        return false;
      }
    };
    return { values, pairs, isFormulaSafe };
  }

  restore(text: string) {
    if (this.approvedVersion !== this.revision)
      throw new Error("Aprueba primero las decisiones del caso.");
    return restoreResponse(text, this.reversible, this.numberPairs.size > 0);
  }
}
