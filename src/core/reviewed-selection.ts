export interface SheetNumber {
  value: number;
  format: string;
}

export type ReviewedSelection =
  | { kind: "text"; text: string }
  | { kind: "table"; text: string; numbers: Map<number, SheetNumber> };

// Only simple, visible quantities with an unambiguous native numeric source.
// Construct a fresh number format, since source formats can contain private text.
export function visibleNumber(
  text: string,
  source: unknown,
): SheetNumber | undefined {
  if (typeof source !== "number") return;
  if (text.trim() !== text) return;
  const digitsCount = text.replace(/\D/g, "").length;
  if (!digitsCount || digitsCount > 15) return;

  // 1) Simple decimal/integer/percentage without thousands separators (e.g. 0,40 | 10% | -5.25)
  const simple = /^-?(0|[1-9]\d*)(?:[.,](\d+))?(%)?$/.exec(text);
  if (simple) {
    const percent = simple[3] === "%";
    const decimals = simple[2]?.length ?? 0;
    const value =
      Number(text.replace(",", ".").replace("%", "")) / (percent ? 100 : 1);
    if (source !== value || Object.is(value, -0)) return;
    const format =
      "0" + (decimals ? "." + "0".repeat(decimals) : "") + (percent ? "%" : "");
    return { value, format };
  }

  // 2) Spanish/EU thousands format: 1.250,50 or 2.500 (dots for thousands, comma for decimals)
  const eu = /^-?\d{1,3}(?:\.\d{3})+(?:,(\d+))?(%)?$/.exec(text);
  if (eu) {
    const percent = eu[2] === "%";
    const decimals = eu[1]?.length ?? 0;
    const value =
      Number(text.replace(/\./g, "").replace(",", ".").replace("%", "")) /
      (percent ? 100 : 1);
    if (source !== value || Object.is(value, -0)) return;
    const format =
      "#,##0" +
      (decimals ? "." + "0".repeat(decimals) : "") +
      (percent ? "%" : "");
    return { value, format };
  }

  // 3) English thousands format: 1,250.50 or 2,500
  const us = /^-?\d{1,3}(?:,\d{3})+(?:\.(\d+))?(%)?$/.exec(text);
  if (us) {
    const percent = us[2] === "%";
    const decimals = us[1]?.length ?? 0;
    const value =
      Number(text.replace(/,/g, "").replace("%", "")) / (percent ? 100 : 1);
    if (source !== value || Object.is(value, -0)) return;
    const format =
      "#,##0" +
      (decimals ? "." + "0".repeat(decimals) : "") +
      (percent ? "%" : "");
    return { value, format };
  }

  return;
}
