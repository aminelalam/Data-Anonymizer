import type { Block } from "../adapters/types";
import { cellAddress } from "../adapters/text";

export interface SheetArea {
  firstRow: number;
  firstCol: number;
  lastRow: number;
  lastCol: number;
  anchorCol: number;
  anchorRow: number;
}
export function areaFor(areas: Record<string, SheetArea>, sheet: string) {
  return Object.hasOwn(areas, sheet) ? areas[sheet] : undefined;
}

export function sheetAreas(blocks: readonly Block[], includeHidden = false) {
  const areas: Record<string, SheetArea> = Object.create(null);
  for (const b of blocks) {
    if (
      b.kind !== "cell" ||
      !b.sheet ||
      !b.row ||
      !b.col ||
      b.reviewOnly ||
      (b.hidden && !includeHidden)
    )
      continue;
    const area = (areas[b.sheet] ??= {
      firstRow: b.row,
      lastRow: b.row,
      firstCol: b.col,
      lastCol: b.col,
      anchorCol: b.col,
      anchorRow: 0,
    });
    if (
      b.text &&
      (!area.anchorRow ||
        b.row < area.anchorRow ||
        (b.row === area.anchorRow && b.col < area.anchorCol))
    ) {
      area.anchorRow = b.row;
      area.anchorCol = b.col;
    }
    area.firstRow = Math.min(area.firstRow, b.row);
    area.firstCol = Math.min(area.firstCol, b.col);
    area.lastRow = Math.max(area.lastRow, b.row);
    area.lastCol = Math.max(area.lastCol, b.col);
  }
  return areas;
}

export function initialRange(area: SheetArea) {
  const large =
    (area.lastRow - area.firstRow + 1) * (area.lastCol - area.firstCol + 1) >
    100_000;
  const first = large ? area.anchorCol : area.firstCol;
  const top = large && area.anchorRow ? area.anchorRow : area.firstRow;
  const last = large ? Math.min(area.lastCol, first + 7) : area.lastCol;
  const bottom = large ? Math.min(area.lastRow, top + 9) : area.lastRow;
  return {
    limited: large,
    range: cellAddress(top, first) + ":" + cellAddress(bottom, last),
  };
}
