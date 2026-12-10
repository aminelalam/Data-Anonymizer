import type { Block } from "../adapters/types";
import type { Finding } from "./index";

/** Always shared value first, local original second. */
export type ResponsePair = [string, string];
export type NumberPair = { original: string; shared: string };
export type NumberOptions = {
  values: { original: string; count: number }[];
  total: number;
  pairs: NumberPair[];
};

// Match the entire written value, including its sign and decimal separator.
// Keep identifiers, percentages, dates, times and space-grouped digits intact.
const writtenNumber = new RegExp(
  [
    /(?<![\p{L}\p{M}\p{N}_+\-−/])/u.source,
    /(?<!\d[.,:'’])(?<!(?:^|[\s(=+\-])[.,])/.source, // decimal, time or leading fraction
    /(?<!(?<![\p{L}\p{M}\p{N}_])\d{1,3}[ \u00a0\u202f](?=\d{3}(?!\d)))/u.source,
    /[+\-−]?\d{1,15}(?:[.,]\d{1,15})?/.source,
    /(?![\p{L}\p{M}\p{N}_/%‰\-]|[.,:'’]\d)/u.source,
    /(?![ \u00a0\u202f]\d{3}(?!\d)|[ \u00a0\u202f][%‰])/.source,
  ].join(""),
  "gu",
);
export const isInteger = (value: string) => /^\d{1,15}$/.test(value);
export const numberMatches = (text: string) => text.matchAll(writtenNumber);
const labelPattern = /\[[A-Za-z][A-Za-z0-9_\\]*\\?_[1-9]\d*\]/gu;
// Also match thousands-grouped decimals/integers (e.g. 58.408,44, 58,408.44, 1.500.000)
const groupedSpanishDecimal =
  /(?<![\p{L}\p{M}\p{N}_+\-−/.,])\d{1,3}(?:\.\d{3})+,\d{1,15}(?![\p{L}\p{M}\p{N}_/%‰\-]|[.,:'’]\d)/gu;
const groupedEnglishDecimal =
  /(?<![\p{L}\p{M}\p{N}_+\-−/.,])\d{1,3}(?:,\d{3})+\.\d{1,15}(?![\p{L}\p{M}\p{N}_/%‰\-]|[.,:'’]\d)/gu;
const groupedInteger =
  /(?<![\p{L}\p{M}\p{N}_+\-−/.,])\d{1,3}(?:[.,]\d{3})+(?![\p{L}\p{M}\p{N}_/%‰\-]|[.,:'’]\d)/gu;
const responseValues = new RegExp(
  [
    labelPattern.source,
    groupedSpanishDecimal.source,
    groupedEnglishDecimal.source,
    groupedInteger.source,
    writtenNumber.source,
  ].join("|"),
  "gu",
);

// Reserve integer equivalents too. A chat may reformat 060 or 60,00 as 60.
function occupiedKey(value: string) {
  if (/^[+\-−]?0+(?:[.,]0+)?$/.test(value)) return "0";
  if (/^\+?\d+(?:[.,]0+)?$/.test(value))
    return value.split(/[.,]/)[0].replace(/^\+?0*/, "");
  return value;
}

export function restoreResponse(
  text: string,
  map: ReadonlyMap<string, string>,
  numeric = true,
) {
  const unknown = new Set<string>();
  const restored = text.replace(
    numeric ? responseValues : labelPattern,
    (shared) => {
      const direct = map.get(shared);
      if (direct !== undefined) return direct;
      if (shared.startsWith("[")) {
        // Handle Markdown-escaped underscores ([CLIENTE\_1]) and case variations ([cliente_1])
        const unescaped = shared.replace(/\\_/g, "_");
        const normalized = unescaped.toUpperCase();
        const found = map.get(normalized);
        if (found !== undefined) return found;
        if (/^\[[A-Z][A-Z0-9_]*_[1-9]\d*\]$/.test(unescaped))
          unknown.add(unescaped);
        return shared;
      }
      if (numeric) {
        if (/^\d{1,3}(?:\.\d{3})+,\d+$/.test(shared)) {
          const canonical = shared.replace(/\./g, "").replace(",", ".");
          const hit = map.get(canonical) ?? map.get(String(Number(canonical)));
          if (hit !== undefined) return hit;
        } else if (/^\d{1,3}(?:,\d{3})+\.\d+$/.test(shared)) {
          const canonical = shared.replace(/,/g, "");
          const hit = map.get(canonical) ?? map.get(String(Number(canonical)));
          if (hit !== undefined) return hit;
        } else if (/^\d{1,3}(?:[.,]\d{3})+$/.test(shared)) {
          const compact = shared.replace(/[.,]/g, "");
          const hit = map.get(compact);
          if (hit !== undefined) return hit;
        } else if (/^\d+[.,]\d+$/.test(shared)) {
          const canonical = shared.replace(",", ".");
          const hit =
            map.get(canonical) ??
            map.get(String(Number(canonical))) ??
            map.get(shared.split(/[.,]/)[0]!);
          if (hit !== undefined && /^\d+[.,]0+$/.test(shared)) return hit;
          const exactCanonical =
            map.get(canonical) ?? map.get(String(Number(canonical)));
          if (exactCanonical !== undefined) return exactCanonical;
        }
      }
      return shared;
    },
  );
  return { text: restored, unknown: [...unknown] };
}

export class NumberInventory {
  private counts = new Map<string, number>();
  private occupied = new Set<string>();

  constructor(blocks: readonly Block[], findings: readonly Finding[]) {
    const secrets = new Map<string, Finding[]>();
    for (const f of findings)
      if (f.signals.some((s) => s.category === "SECRETO")) {
        if (!secrets.has(f.blockId)) secrets.set(f.blockId, []);
        secrets.get(f.blockId)!.push(f);
      }
    for (const b of blocks) {
      const protectedRanges = secrets.get(b.id) ?? [];
      let index = 0;
      for (const hit of numberMatches(b.text)) {
        const value = hit[0];
        this.occupied.add(occupiedKey(value));
        while (protectedRanges[index]?.end <= hit.index) index++;
        if (
          b.reviewOnly ||
          (protectedRanges[index]?.start ?? Infinity) < hit.index + value.length
        )
          continue;
        this.counts.set(value, (this.counts.get(value) ?? 0) + 1);
      }
    }
  }

  options(pairs: ReadonlyMap<string, string>, search: string): NumberOptions {
    let total = 0;
    const values: NumberOptions["values"] = [];
    for (const [original, count] of this.counts)
      if (original.includes(search)) {
        if (values.length < 30) values.push({ original, count });
        total++;
      }
    return {
      values,
      total,
      pairs: Array.from(pairs, ([original, shared]) => ({ original, shared })),
    };
  }

  change(
    previous: ReadonlyMap<string, string>,
    command:
      | { kind: "set"; original: string; shared: string }
      | { kind: "remove"; original: string }
      | { kind: "auto" },
  ) {
    const next = new Map(previous);
    if (command.kind === "remove") {
      next.delete(command.original);
      return next;
    }
    if (command.kind === "set") {
      if (!this.counts.has(command.original))
        throw Error("Elige un número encontrado en el documento.");
      if (!isInteger(command.shared))
        throw Error("Escribe un sustituto de 1 a 15 dígitos.");
      if (this.occupied.has(occupiedKey(command.shared)))
        throw Error(
          "Ese sustituto ya aparece en el documento. Elige otro número.",
        );
      for (const [original, shared] of next)
        if (
          original !== command.original &&
          occupiedKey(shared) === occupiedKey(command.shared)
        )
          throw Error("Ese sustituto ya corresponde a otro valor.");
      next.set(command.original, command.shared);
    } else {
      if (this.counts.size > 2000)
        throw Error(
          "Hay más de 2.000 valores distintos. Busca los que necesitas y asígnalos individualmente.",
        );
      const used = new Set(Array.from(next.values(), occupiedKey));
      const random = new Uint32Array(1);
      for (const original of this.counts.keys())
        if (!next.has(original)) {
          let shared: string;
          do {
            shared = String(1_000_000 + crypto.getRandomValues(random)[0]);
          } while (this.occupied.has(shared) || used.has(shared));
          used.add(shared);
          next.set(original, shared);
        }
    }
    if (next.size > 2000)
      throw Error("El caso admite hasta 2.000 equivalencias numéricas.");
    return next;
  }
}
