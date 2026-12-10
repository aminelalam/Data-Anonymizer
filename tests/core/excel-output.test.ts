import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { renderExcel } from "../../src/excel-output";
import { CaseEngine } from "../../src/core";
import { Collection, type Block } from "../../src/adapters/types";
import { readText } from "../../src/adapters/text";
import { applyColumns, planColumns } from "../../src/core/column-review";

describe("conservar exactamente y descargar la selección revisada", () => {
  it("permite un alias en la columna elegida y protege otra aparición y las credenciales", () => {
    const out = new Collection();
    readText(
      "Cliente\tDescripción\tResumen\tClave\nBruma\t Bruma: eco@example.invalid \tOtra Bruma\tSecretoDeEnsayo",
      out,
      true,
    );
    const plans = planColumns(out.blocks, new CaseEngine(out.blocks));
    const [client, desc, summary, secret] = plans;
    const choices = {
      [client.key]: "label",
      [desc.key]: "exact",
      [summary.key]: "keep",
      [secret.key]: "omit",
    } as const;
    const engine = applyColumns(out.blocks, [], plans, choices);
    const selection = {
      kind: "table",
      sheet: "Tabla",
      firstRow: 2,
      lastRow: 2,
      firstCol: 1,
      lastCol: 2,
    } as const;
    expect(JSON.parse(engine.export(selection))[0]).toEqual([
      "[CLIENTE_1]",
      " Bruma: eco@example.invalid ",
    ]);
    expect(() => engine.export({ ...selection, lastCol: 3 })).toThrow();
    expect(() =>
      applyColumns(out.blocks, [], plans, {
        ...choices,
        [secret.key]: "exact",
      }),
    ).toThrow();
    const replay = new Collection();
    readText(
      "Clave\tDescripción\nSecretoDeEnsayo\tDetalle SecretoDeEnsayo",
      replay,
      true,
    );
    const p = planColumns(replay.blocks, new CaseEngine(replay.blocks));
    const repeated = applyColumns(replay.blocks, [], p, {
      [p[0].key]: "omit",
      [p[1].key]: "exact",
    });
    expect(() => repeated.export(selection)).toThrow();
  });

  it("conserva números de la vista, huecos y literales sin recuperar precisión privada ni fórmulas", () => {
    const values: [string, string, number | string][] = [
      ["0,40", "n", 0.4],
      ["0", "n", 0],
      ["10%", "n", 0.1],
      ["00123", "s", "00123"],
      ["7", "n", 7.012345],
      ["=1+2", "s", "=1+2"],
      [" _x0041_ &\t\n🔒 ", "s", " _x0041_ &\t\n🔒 "],
    ];
    const cells: Block[] = values.map(([text, valueType, rawValue], i) => ({
      id: String(i),
      location: String(i),
      kind: "cell",
      sheet: "Origen",
      row: 2,
      col: i + 2,
      text,
      valueType,
      rawValue,
    }));
    const engine = new CaseEngine(cells);
    engine.approve();
    const approved = engine.reviewedSelection({
      kind: "table",
      sheet: "Origen",
      firstRow: 2,
      lastRow: 3,
      firstCol: 2,
      lastCol: 8,
    });
    const book = XLSX.read(renderExcel(approved), {
      type: "array",
      cellNF: true,
    });
    expect(book.SheetNames).toEqual(["Selección"]);
    const sheet = book.Sheets["Selección"];
    expect(sheet["!ref"]).toBe("A1:G2");
    expect(sheet.A1).toMatchObject({ t: "n", v: 0.4, z: "0.00" });
    expect(sheet.B1).toMatchObject({ t: "n", v: 0 });
    expect(sheet.C1).toMatchObject({ t: "n", v: 0.1, z: "0%" });
    for (const [ref, value] of [
      ["D1", "00123"],
      ["E1", "7"],
      ["F1", "=1+2"],
      ["G1", values[6][0]],
    ]) {
      expect(sheet[ref]).toMatchObject({ t: "s", v: value });
      expect(sheet[ref].f).toBeUndefined();
    }
    expect(sheet.A2).toBeUndefined();
  });

  it("lleva la prosa revisada a una columna y conserva las líneas vacías", () => {
    const book = XLSX.read(
      renderExcel({ kind: "text", text: "una\r\n\n=literal\n" }),
      { type: "array" },
    );
    const sheet = book.Sheets["Selección"];
    expect(sheet["!ref"]).toBe("A1:A4");
    expect(sheet.A1.v).toBe("una");
    expect(sheet.A3).toMatchObject({ t: "s", v: "=literal" });
    expect(sheet.A3.f).toBeUndefined();
    expect(() =>
      renderExcel({ kind: "text", text: "x".repeat(32768) }),
    ).toThrow(/A1/);
  });
});
