import { coversWordBoundary, fold } from "../detectors/search";

interface Node {
  children: Map<string, Node>;
  terminal?: boolean;
  substring?: boolean;
}
export interface Allowance {
  start: number;
  end: number;
}

export class ResidualData extends Error {
  constructor(
    readonly start: number,
    readonly end: number,
  ) {
    super(
      "Al formar la copia completa reaparece un dato marcado para ocultar. Cambia la selección o vuelve a revisión.",
    );
  }
}

/** Independent output pass. Re-scan the serialized string including selected headings. */
export class OutputGuard {
  private root: Node = { children: new Map() };
  // Very long marked passages stay as strings. A trie node for every character
  // of a full paragraph would make memory usage disproportionate.
  private long = new Map<string, boolean>();

  add(literal: string, substring = false) {
    const needle = fold(literal).value.trim();
    if (!needle) return;
    if (needle.length > 96) {
      this.long.set(needle, substring || !!this.long.get(needle));
      return;
    }
    let node = this.root;
    for (let i = 0; i < needle.length; i++) {
      const key = needle[i];
      if (!node.children.has(key))
        node.children.set(key, { children: new Map() });
      node = node.children.get(key)!;
    }
    node.terminal = true;
    node.substring ||= substring;
  }

  private authorize(allowances: readonly Allowance[]) {
    // Both emitters produce sorted, disjoint source-authorized intervals.
    return (start: number, end: number) => {
      let lo = 0,
        hi = allowances.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (allowances[mid].end <= start) lo = mid + 1;
        else hi = mid;
      }
      const span = allowances[lo];
      if (!span || span.start > start || span.end < end)
        throw new ResidualData(start, end);
    };
  }

  checkLiterals(text: string, allowances: readonly Allowance[]) {
    const requireAllowed = this.authorize(allowances);
    if (this.root.children.size || this.long.size) {
      const view = fold(text);
      for (const [needle, substring] of this.long) {
        for (
          let i = view.value.indexOf(needle);
          i >= 0;
          i = view.value.indexOf(needle, i + 1)
        ) {
          const end = i + needle.length;
          if (substring || coversWordBoundary(view.value, i, end))
            requireAllowed(view.starts[i], view.ends[end - 1]);
        }
      }
      for (let i = 0; i < view.value.length; i++) {
        let node: Node | undefined = this.root;
        for (let j = i; j < view.value.length; j++) {
          node = node.children.get(view.value[j]);
          if (!node) break;
          if (
            node.terminal &&
            (node.substring || coversWordBoundary(view.value, i, j + 1))
          )
            requireAllowed(view.starts[i], view.ends[j]);
        }
      }
    }
  }

  check(text: string, allowances: readonly Allowance[]) {
    this.checkLiterals(text, allowances);
    const requireAllowed = this.authorize(allowances);
    // These implementations are independent of the detector patterns.
    for (const m of text.matchAll(
      /(?<![\p{L}\p{N}._%+\-])[\p{L}\p{N}._%+\-]+@[\p{L}\p{N}\-]+(?:\.[\p{L}\p{N}\-]+)+/gu,
    ))
      requireAllowed(m.index!, m.index! + m[0].length);
    for (const m of text.matchAll(
      /\b(?:sk-[A-Za-z0-9_-]{16,}|(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|A(?:KIA|SIA)[A-Z0-9]{16}|AIza[0-9A-Za-z_-]{35}|xox[baprs]-[A-Za-z0-9-]{10,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})|-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/g,
    ))
      throw new ResidualData(m.index!, m.index! + m[0].length);
    for (const m of text.matchAll(
      /["']\b(?:password|passwd|pwd|api[_ -]?key|apikey|client[_ -]?secret|access[_ -]?token|private[_ -]?key|secret|token|clave)\b["']\s*:\s*["']([^\s"',;}{]{3,})["']/giu,
    )) {
      const s = m.index! + m[0].lastIndexOf(m[1]!);
      throw new ResidualData(s, s + m[1]!.length);
    }
  }
}
