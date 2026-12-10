import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { strFromU8, unzipSync, zipSync } from "fflate";
import { parseDocument } from "../../src/adapters";
import { CaseEngine } from "../../src/core";
import {
  applyColumns,
  planColumns,
  scaleCellValue,
} from "../../src/core/column-review";
import { restoreResponse } from "../../src/core/response-map";
import {
  restoreDocxInPlace,
  restoreXlsxInPlace,
  rewriteDocxInPlace,
  rewriteXlsxInPlace,
} from "../../src/ooxml-rewrite";

describe("Casos extremos · Etiquetas semánticas, escalado proporcional y texto multilingüe", () => {
  it("Excel complejo multi-columna: etiquetas semánticas por columna, defecto 'keep', escalado proporcional invariante y restauración con edición IA", async () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      [
        "Centro de Coste",
        "Unidad Operativa",
        "Comercial",
        "Subcontrata",
        "Código SAP",
        "Ingresos EUR",
        "Costes EUR",
        "Margen EUR",
        "Margen %",
        "Año",
        "Notas",
      ],
      [
        "CC-MAD-01",
        "Cloud Norte",
        "Carlos Mendoza López",
        "Consultora Ibérica SLU",
        "SAP-901",
        100000,
        75000,
        25000,
        0.25,
        2026,
        "Renovación anual sin incidencias",
      ],
      [
        "CC-BCN-02",
        "Banca Sur",
        "Ana Ruiz Vega",
        "Telefónica Tech S.A.",
        "SAP-902",
        200000,
        120000,
        80000,
        0.4,
        2026,
        "Ampliación de licencias",
      ],
      [
        "CC-MAD-01",
        "Cloud Norte",
        "Pedro Soto Gil",
        "Consultora Ibérica SLU",
        "SAP-901",
        50000,
        30000,
        20000,
        0.4,
        2026,
        "Mismo centro que fila 2",
      ],
    ]);
    ws["F2"].z = "#,##0.00";
    ws["F3"].z = "#,##0.00";
    ws["F4"].z = "#,##0.00";
    ws["G2"].z = "#,##0.00";
    ws["G3"].z = "#,##0.00";
    ws["G4"].z = "#,##0.00";
    ws["H2"].f = "F2-G2";
    ws["H3"].f = "F3-G3";
    ws["H4"].f = "F4-G4";
    ws["I2"].f = "H2/F2";
    ws["I2"].z = "0.00%";
    ws["I3"].f = "H3/F3";
    ws["I3"].z = "0.00%";
    ws["I4"].f = "H4/F4";
    ws["I4"].z = "0.00%";
    XLSX.utils.book_append_sheet(wb, ws, "Finanzas");
    const origBytes = new Uint8Array(
      XLSX.write(wb, { type: "buffer", bookType: "xlsx" }),
    );
    const file = new File([origBytes], "finanzas-extremas.xlsx");
    const parsed = await parseDocument(file, () => {});
    const e0 = new CaseEngine(parsed.blocks);
    const plans = planColumns(parsed.blocks, e0, 1.4375);

    const byHeader = new Map(plans.map((p) => [p.header, p]));
    // 1. Semantic categories per column — never [DATO_1]
    expect(byHeader.get("Centro de Coste")!.category).toBe("CENTRO_COSTE");
    expect(byHeader.get("Unidad Operativa")!.category).toBe("UNIDAD_OPERATIVA");
    expect(byHeader.get("Comercial")!.category).toBe("PERSONA");
    expect(byHeader.get("Subcontrata")!.category).toBe("CLIENTE");
    expect(byHeader.get("Código SAP")!.category).toBe("ID_INTERNO");

    // 2. Default action is "keep" for general text & numeric columns, "label" for PII
    expect(byHeader.get("Notas")!.suggested).toBe("keep");
    expect(byHeader.get("Ingresos EUR")!.suggested).toBe("keep");
    expect(byHeader.get("Año")!.suggested).toBe("keep");
    expect(byHeader.get("Comercial")!.suggested).toBe("label");

    // 3. Scalability guard: currency/metrics scalable, % and Año protected/distinct
    expect(byHeader.get("Ingresos EUR")!.scalable).toBe(true);
    expect(byHeader.get("Costes EUR")!.scalable).toBe(true);
    expect(byHeader.get("Margen %")!.scalable).toBe(false);
    expect(byHeader.get("Año")!.scalable).toBe(false);

    // 4. Label distinct custom columns + scale financial columns with common secret factor
    const factor = 1.4375;
    const choices = Object.fromEntries(
      plans.map((p) => {
        if (["Centro de Coste", "Unidad Operativa"].includes(p.header)) {
          return [p.key, "label" as const];
        }
        if (["Ingresos EUR", "Costes EUR", "Margen EUR"].includes(p.header)) {
          return [p.key, "scale" as const];
        }
        return [p.key, p.suggested];
      }),
    );
    const approved = applyColumns(
      parsed.blocks,
      [],
      plans,
      choices,
      [],
      new Map(),
      undefined,
      factor,
    );
    const { values, pairs, isFormulaSafe } = approved.approvedDocument(false);
    const cellIdx = new Map(
      parsed.blocks
        .filter((b) => b.kind === "cell" && !b.reviewOnly)
        .map((b) => [b.location, b]),
    );

    const obfBytes = rewriteXlsxInPlace(
      origBytes,
      (sheetName, address, hasFormula, formulaText) => {
        const block = cellIdx.get(`${sheetName}!${address}`);
        if (!block) return undefined;
        const v = values.get(block.id);
        if (!v) return undefined;
        return {
          text: v.text,
          numeric: v.numeric,
          keepFormula:
            hasFormula && formulaText.length > 0 && isFormulaSafe(formulaText),
        };
      },
    );

    const obfBook = XLSX.read(obfBytes, { type: "array", cellFormula: true });
    const fSheet = obfBook.Sheets["Finanzas"]!;
    // Custom semantic linked tags (same Centro de Coste across rows 2 & 4 shares same tag!)
    expect(fSheet["A2"].v).toMatch(/^\[CENTRO_COSTE_\d+\]$/);
    expect(fSheet["A4"].v).toBe(fSheet["A2"].v);
    expect(fSheet["A3"].v).not.toBe(fSheet["A2"].v);
    expect(fSheet["B2"].v).toMatch(/^\[UNIDAD_OPERATIVA_\d+\]$/);
    expect(fSheet["B4"].v).toBe(fSheet["B2"].v);

    // Proportional scaling invariance & unscaled Año / % / Notas
    const sf2 = Number(fSheet["F2"].v);
    const sf3 = Number(fSheet["F3"].v);
    const sg2 = Number(fSheet["G2"].v);
    const sg3 = Number(fSheet["G3"].v);
    expect(sf2).toBeCloseTo(100000 * factor, 1);
    expect(sf3 / sf2).toBeCloseTo(200000 / 100000, 4);
    expect((sf2 - sg2) / sf2).toBeCloseTo(0.25, 4);
    expect((sf3 - sg3) / sf3).toBeCloseTo(0.4, 4);
    expect(fSheet["H2"].f).toBe("F2-G2");
    expect(fSheet["I2"].f).toBe("H2/F2");
    expect(Number(fSheet["J2"].v)).toBe(2026);
    expect(fSheet["K2"].v).toBe("Renovación anual sin incidencias");

    // 5. Simulate AI adding +10% forecast cell in column F (F5 = sf2 * 1.1) and writing chat summary
    const aiTargetXml = strFromU8(unzipSync(obfBytes)["xl/worksheets/sheet1.xml"]!);
    const aiForecastScaled = Number((sf2 * 1.1).toFixed(2));
    const injectedXml = aiTargetXml.replace(
      "</sheetData>",
      `<row r="5"><c r="A5" t="inlineStr"><is><t>${fSheet["A2"].v}</t></is></c><c r="F5"><v>${aiForecastScaled}</v></c></row></sheetData>`,
    );
    const origParts = unzipSync(obfBytes);
    origParts["xl/worksheets/sheet1.xml"] = new TextEncoder().encode(injectedXml);
    const aiObfBytes = zipSync(origParts, { level: 6 });

    const restored = restoreXlsxInPlace(aiObfBytes, pairs, true);
    const finalBook = XLSX.read(restored.bytes, { type: "array", cellFormula: true });
    const rSheet = finalBook.Sheets["Finanzas"]!;
    expect(rSheet["A2"].v).toBe("CC-MAD-01");
    expect(rSheet["A4"].v).toBe("CC-MAD-01");
    expect(rSheet["B2"].v).toBe("Cloud Norte");
    expect(Number(rSheet["F2"].v)).toBeCloseTo(100000, 2);
    expect(Number(rSheet["F3"].v)).toBeCloseTo(200000, 2);
    // AI's edited +10% number in scaled column F is proportionally unscaled back to 110,000!
    expect(Number(rSheet["F5"].v)).toBeCloseTo(110000, 1);
    expect(rSheet["A5"].v).toBe("CC-MAD-01");
    expect(Number(rSheet["J2"].v)).toBe(2026);

    // Chat text restoration with formatted scaled numbers & semantic tags
    const chatReply = `El centro ${fSheet["A2"].v} (${fSheet["B2"].v}) facturó ${scaleCellValue(cellIdx.get("Finanzas!F2")!, factor).text}.`;
    const chatRestored = restoreResponse(chatReply, pairs, true);
    expect(chatRestored.text).toContain("CC-MAD-01 (Cloud Norte)");
    expect(chatRestored.text).toContain("100.000,00");
  });

  it("Columnas sin cabecera en paralelo reciben categorías independientes COL_A / COL_B (no DATO_1 compartido)", async () => {
    const csv = new File(["Alfa;Beta\nUno;Dos\n"], "sin-cabecera.csv");
    const parsed = await parseDocument(csv, () => {});
    const e0 = new CaseEngine(parsed.blocks);
    const plans = planColumns(parsed.blocks, e0);
    // If treated without distinct headers, columns still have distinct categories
    const cats = new Set(plans.map((p) => p.category));
    expect(cats.size).toBe(2);
    expect(cats.has("DATO")).toBe(false);
    expect(plans.every((p) => p.suggested === "keep")).toBe(true);
  });

  it("DOCX adversarial con runs partidos, control de cambios (<w:del>), nombres tras roles/títulos y secretos con falsos positivos numéricos", async () => {
    const enc = new TextEncoder();
    const docXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      '<w:p><w:r><w:t>Representada por </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>Núria </w:t></w:r><w:r><w:t>Puigdomènech y D. Iñaki Etxebarria, versión v2.14.3, Pedido 987654321.</w:t></w:r></w:p>' +
      '<w:p><w:r><w:t>"apiKey": "sk_test_51Nx92837465192837465192837"</w:t></w:r><w:del><w:r><w:delText>BORRADO_CONFIDENCIAL</w:delText></w:r></w:del></w:p>' +
      "</w:body></w:document>";
    const docxZip = zipSync({
      "[Content_Types].xml": enc.encode('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'),
      "word/document.xml": enc.encode(docXml),
    });
    const parsed = await parseDocument(new File([docxZip], "adversarial.docx"), () => {});
    const engine = new CaseEngine(parsed.blocks, [], new Map(), { nerMode: "fast" });
    for (const f of engine.findings) {
      engine.decide(f.id, {
        action: f.category === "SECRETO" ? "suppress" : "replace",
      });
    }
    engine.approve();
    const { values, pairs } = engine.approvedDocument(true);
    const obf = rewriteDocxInPlace(
      docxZip,
      (original, ctx) =>
        values.get(`word:${ctx.partPath}:p:${ctx.ordinal}`)?.text ?? original,
      { includeSecondaryParts: true },
    );
    const obfXml = strFromU8(unzipSync(obf)["word/document.xml"]!);
    expect(obfXml).not.toContain("Puigdomènech");
    expect(obfXml).not.toContain("Etxebarria");
    expect(obfXml).not.toContain("sk_test_");
    expect(obfXml).not.toContain("BORRADO_CONFIDENCIAL");
    expect(obfXml).toContain("v2.14.3");
    expect(obfXml).toContain("987654321");

    const restored = restoreDocxInPlace(obf, pairs, false);
    const restoredXml = strFromU8(unzipSync(restored.bytes)["word/document.xml"]!);
    expect(restoredXml).toContain("Núria");
    expect(restoredXml).toContain("Etxebarria");
  });
});
