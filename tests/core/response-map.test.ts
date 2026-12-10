import { expect, it } from "vitest";
import { CaseEngine, type Selection } from "../../src/core";
import {
  numberMatches,
  NumberInventory,
  restoreResponse,
} from "../../src/core/response-map";
import type { Block } from "../../src/adapters/types";
import { applyColumns, planColumns } from "../../src/core/column-review";

const para = (id: string, text: string): Block => ({
  id,
  location: id,
  kind: "paragraph",
  text,
});
const selection = (...blockIds: string[]): Selection => ({
  kind: "text",
  blockIds,
});

it("reconoce cifras enteras, decimales y con signo sin fragmentar fechas o códigos", () => {
  const text =
    "5, 05; (60). x60 605 60,50 5.60 60/12/2024 -60 +60 1 060 60 % [DATO_60]";
  expect(Array.from(numberMatches(text), (m) => m[0])).toEqual([
    "5",
    "05",
    "60",
    "605",
    "60,50",
    "5.60",
    "-60",
    "+60",
  ]);
  const result = restoreResponse(
    "60 y 605, [DATO_1] y [OTRO_8]. 60,50.",
    new Map([
      ["60", "5"],
      ["5", "1"],
      ["[DATO_1]", "60"],
    ]),
  );
  expect(result).toEqual({
    text: "5 y 605, 60 y [OTRO_8]. 60,50.",
    unknown: ["[OTRO_8]"],
  });
});

it("restaura el importe con su escritura original y rechaza un sustituto equivalente a una cifra existente", () => {
  const blocks = [para("a", "Hay -0,40 EUR, 12 cajas y 060,00 EUR.")];
  const inventory = new NumberInventory(blocks, []);
  expect(() =>
    inventory.change(new Map(), { kind: "set", original: "12", shared: "60" }),
  ).toThrow(/ya aparece/);
  const swaps = inventory.change(new Map(), {
    kind: "set",
    original: "-0,40",
    shared: "71",
  });
  const e = new CaseEngine(blocks, [], swaps);
  for (const f of e.findings) {
    if (f.blockId === "a" && f.start < 10)
      expect(e.hasMappedAmount(f)).toBe(true);
    e.decide(f.id, { action: "keep" });
  }
  e.approve();
  expect(e.export(selection("a"))).toBe("Hay 71 EUR, 12 cajas y 060,00 EUR.");
  expect(e.restore("71 EUR, 171 EUR y 71,50 EUR.").text).toBe(
    "-0,40 EUR, 171 EUR y 71,50 EUR.",
  );
});

it("encuentra repeticiones en todo el caso, conserva pares únicos y devuelve solo el mapa de la selección", () => {
  const blocks = [
    para("a", "Hay 5 cajas y 5 avisos. Hay 15 extras."),
    para("b", "Llegaron 9. Contacto test@example.invalid."),
  ];
  const e = new CaseEngine(blocks),
    inventory = new NumberInventory(blocks, e.findings);
  expect(inventory.options(new Map(), "5").values).toEqual([
    { original: "5", count: 2 },
    { original: "15", count: 1 },
  ]);
  const pairs = inventory.change(new Map(), {
    kind: "set",
    original: "5",
    shared: "60",
  });
  expect(() =>
    inventory.change(pairs, { kind: "set", original: "9", shared: "60" }),
  ).toThrow(/otro valor/);
  expect(() =>
    inventory.change(pairs, { kind: "set", original: "5", shared: "9" }),
  ).toThrow(/ya aparece/);
  const auto = inventory.change(pairs, { kind: "auto" });
  expect(new Set(auto.values()).size).toBe(3);
  expect(auto.get("5")).toBe("60");
  e.setNumbers(pairs);
  for (const f of e.findings) e.decide(f.id, { action: "replace" });
  e.approve();
  const included = new Map<string, string>();
  expect(e.reviewedSelection(selection("a"), included).text).toBe(
    "Hay 60 cajas y 60 avisos. Hay 15 extras.",
  );
  expect([...included]).toEqual([["60", "5"]]);
  e.setNumbers(inventory.change(pairs, { kind: "remove", original: "5" }));
  expect(() => e.export(selection("a"))).toThrow(/revisión/);
});

it("una etiqueta compartida guarda la grafía de la selección que el usuario ve", () => {
  const e = new CaseEngine([para("a", "Lumbre Alfar"), para("b", "LA")]);
  for (const [id, length] of [
    ["a", 12],
    ["b", 2],
  ] as const)
    e.decide(e.mark(id, 0, length, "CLIENTE"), {
      action: "replace",
      entity: "misma",
    });
  e.approve();
  const selected = new Map<string, string>();
  e.reviewedSelection(selection("b"), selected);
  expect([...selected]).toEqual([["[CLIENTE_1]", "LA"]]);
});

it("una generalización producida por otra decisión no puede confundirse con un sustituto", () => {
  const e = new CaseEngine(
    [para("a", "Vale 5 o seis.")],
    [],
    new Map([["5", "60"]]),
  );
  e.decide(e.mark("a", 9, 13), { action: "generalize", value: "60" });
  expect(() => e.approve()).toThrow(/idéntico/);
});

it("las columnas exactas y las credenciales siguen sus decisiones al construir el mapa", () => {
  const cells: Block[] = [
    ["Segundos", "Horas", "Password"],
    ["5", "5", "8899"],
  ].flatMap((row, r) =>
    row.map((text, c) => ({
      id: r + "-" + c,
      kind: "cell",
      row: r + 1,
      col: c + 1,
      sheet: "Hoja",
      text,
      context: ["Segundos", "Horas", "Password"][c],
      location: r + "-" + c,
    })),
  );
  const e = new CaseEngine(cells);
  expect(
    new NumberInventory(cells, e.findings).options(new Map(), "8899").total,
  ).toBe(0);
  const plans = planColumns(cells, e);
  const prepared = applyColumns(
    cells,
    [],
    plans,
    Object.fromEntries(
      plans.map((p) => [p.key, ["exact", "keep", "omit"][p.column - 1]]),
    ),
    [],
    new Map([["5", "60"]]),
  );
  const map = new Map<string, string>();
  const output = prepared.reviewedSelection(
    {
      kind: "table",
      sheet: "Hoja",
      firstCol: 1,
      lastCol: 3,
      firstRow: 2,
      lastRow: 2,
    },
    map,
  );
  expect(JSON.parse(output.text)).toEqual([["5", "60", ""]]);
  expect([...map]).toEqual([["60", "5"]]);
});
