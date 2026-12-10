import { it, expect } from "vitest";
import { readText } from "../../src/adapters/text";
import { Collection } from "../../src/adapters/types";
import { CaseEngine } from "../../src/core";
import { applyColumns, planColumns } from "../../src/core/column-review";
it("mantiene separados homónimos, vincula a petición y mantiene las credenciales fuera del mapa", () => {
  const out = new Collection();
  readText(
    "Nombre\tClave\tEstado\nNila Sol\tpassword: ficticio\tCerrado\nNila Sol\tpassword: ficticio\tCerrado",
    out,
  );
  const p = planColumns(out.blocks, new CaseEngine(out.blocks));
  const decisions = Object.fromEntries(p.map((c) => [c.key, c.suggested]));
  const range = {
    kind: "table" as const,
    sheet: "Tabla",
    firstRow: 2,
    lastRow: 3,
    firstCol: 1,
    lastCol: 3,
  };
  const run = () => applyColumns(out.blocks, [], p, decisions);
  expect(JSON.parse(run().export(range))).toEqual([
    ["[PERSONA_1]", "", "Cerrado"],
    ["[PERSONA_2]", "", "Cerrado"],
  ]);
  decisions[p[0].key] = "link";
  expect(JSON.parse(run().export(range))[1][0]).toBe("[PERSONA_1]");
  decisions[p[1].key] = "keep";
  expect(run).toThrow();
});
it("reconoce referencias operativas y pistas en prosa sin diccionario", () => {
  const text =
    "Dr. Nil Clar anota el 12 de mayo de 2024 el ticket STRY1234567 para APP_DEMO_AUDIT.";
  const engine = new CaseEngine([
    { id: "a", kind: "text", location: "p1", text },
  ]);
  expect(
    engine.findings.map((f) => [f.category, text.slice(f.start, f.end)]),
  ).toEqual([
    ["PERSONA", "Nil Clar"],
    ["FECHA", "12 de mayo de 2024"],
    ["TICKET", "STRY1234567"],
    ["SISTEMA", "APP_DEMO_AUDIT"],
  ]);
});
