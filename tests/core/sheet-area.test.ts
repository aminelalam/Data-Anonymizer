import { expect, it } from "vitest";
import { sheetAreas, initialRange } from "../../src/core/sheet-area";
import type { Block } from "../../src/adapters/types";

const cell = (
  row: number,
  col: number,
  text: string,
  hidden = false,
): Block => ({
  id: row + "-" + col,
  location: "",
  kind: "cell",
  sheet: "Datos",
  row,
  col,
  text,
  hidden,
});

it("preserva los huecos explícitos y exige incluir el contenido oculto por separado", () => {
  const blocks = [
    cell(4, 5, "Marca"),
    cell(6, 9, ""),
    cell(12, 3, "Solo local", true),
  ];
  expect(initialRange(sheetAreas(blocks).Datos).range).toBe("E4:I6");
  expect(initialRange(sheetAreas(blocks, true).Datos).range).toBe("C4:I12");
});

it("una ventana limitada comienza donde realmente hay un dato", () => {
  const area = sheetAreas([
    cell(1, 1, ""),
    cell(50000, 80, "Primero"),
    cell(100000, 1, "Segundo"),
  ]).Datos;
  expect(initialRange(area)).toEqual({
    limited: true,
    range: "CB50000:CB50009",
  });
});
