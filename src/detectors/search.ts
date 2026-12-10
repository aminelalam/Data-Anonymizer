/** Each folded UTF-16 unit points back to the complete source character cluster. */
export function fold(text: string) {
  const parts: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  let previousSpace = false;
  for (const cluster of text.matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
    const start = cluster.index!;
    const end = start + cluster[0].length;
    const value = cluster[0]
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase();
    if (!value) continue;
    const space = /^\s+$/u.test(value);
    if (space && previousSpace) {
      ends[ends.length - 1] = end;
      continue;
    }
    previousSpace = space;
    const part = space ? " " : value;
    parts.push(part);
    for (let i = 0; i < part.length; i++) {
      starts.push(start);
      ends.push(end);
    }
  }
  return { value: parts.join(""), starts, ends };
}

export function coversWordBoundary(text: string, from: number, to: number) {
  const word = /[\p{L}\p{N}]/u;
  return (
    !(word.test(text[from] || "") && word.test(text[from - 1] || "")) &&
    !(word.test(text[to - 1] || "") && word.test(text[to] || ""))
  );
}

export function occurrences(view: ReturnType<typeof fold>, needle: string) {
  const ranges: Array<[number, number]> = [];
  if (!needle) return ranges;
  let position = 0;
  while (position <= view.value.length - needle.length) {
    const start = view.value.indexOf(needle, position);
    if (start < 0) break;
    const end = start + needle.length;
    if (coversWordBoundary(view.value, start, end))
      ranges.push([view.starts[start]!, view.ends[end - 1]!]);
    position = start + 1;
  }
  return ranges;
}
