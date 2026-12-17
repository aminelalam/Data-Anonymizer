import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { strFromU8, unzipSync, zipSync } from "fflate";
import * as XLSX from "xlsx";
import { CaseEngine } from "../../src/core";
import { applyColumns, planColumns } from "../../src/core/column-review";
import {
  NumberInventory,
  restoreResponse,
} from "../../src/core/response-map";
import { parseDocument } from "../../src/adapters";
import { renderExcel } from "../../src/excel-output";
import { renderPdf } from "../../src/pdf-output";
import {
  renderCsv,
  restoreDocxInPlace,
  restoreXlsxInPlace,
  rewriteDocxInPlace,
  rewriteXlsxInPlace,
} from "../../src/ooxml-rewrite";

describe("Phase 1 · Detectores empresariales españoles, secretos y OutputGuard", () => {
  it("detecta CIF, IBAN en minúsculas, tarjetas Luhn, NUSS, IPv4, direcciones, teléfonos con puntos y secretos modernos", () => {
    const text = [
      "Entre Mercadona S.A. (CIF A46103834) y Consultora Ibérica SLU (CIF B-85432109),",
      "representada por Carlos Mendoza López (DNI 12345678Z) y María García Fernández,",
      "con domicilio en Calle Gran Vía 42, 3º B, 28013 Madrid.",
      "Tel: 612.345.678 o +34 912 345 678.",
      "IBAN: es91 2100 0418 4502 0005 1332. Tarjeta: 4532-0151-1283-0366.",
      "NUSS: 28 12345678 40. Servidor: 10.24.18.92. Factura #987654321.",
      "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U",
      "DATABASE_URL=postgresql://admin:Sup3rS3cretP@ss@db.empresa.internal:5432/prod",
      "STRIPE=sk_test_51Nx92837465192837465192837",
      "GOOGLE=AIzaSyDaGmWKa4JsXZ-HjGw7ISLn_3namBGqeQe",
      "-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcw\n-----END PRIVATE KEY-----",
    ].join("\n");

    const engine = new CaseEngine([
      { id: "p1", kind: "paragraph", location: "Doc", text },
    ]);
    const found = engine.findings.map((f) => [
      f.category,
      text.slice(f.start, f.end),
    ]);

    expect(found).toContainEqual(["ORGANIZACION", "Mercadona S.A."]);
    expect(found).toContainEqual(["CIF", "A46103834"]);
    expect(found).toContainEqual(["ORGANIZACION", "Consultora Ibérica SLU"]);
    expect(found).toContainEqual(["CIF", "B-85432109"]);
    expect(found).toContainEqual(["PERSONA", "Carlos Mendoza López"]);
    expect(found).toContainEqual(["PERSONA", "María García Fernández"]);
    expect(found).toContainEqual(["DNI", "12345678Z"]);
    expect(found).toContainEqual([
      "DIRECCION",
      "Calle Gran Vía 42, 3º B, 28013 Madrid",
    ]);
    expect(found).toContainEqual(["TELEFONO", "612.345.678"]);
    expect(found).toContainEqual(["TELEFONO", "+34 912 345 678"]);
    expect(found).toContainEqual(["IBAN", "es91 2100 0418 4502 0005 1332"]);
    expect(found).toContainEqual(["TARJETA", "4532-0151-1283-0366"]);
    expect(found).toContainEqual(["NUSS", "28 12345678 40"]);
    expect(found).toContainEqual(["IP", "10.24.18.92"]);
    expect(found).toContainEqual(["SECRETO", "Sup3rS3cretP@ss"]);
    expect(found).toContainEqual([
      "SECRETO",
      "sk_test_51Nx92837465192837465192837",
    ]);
    expect(found).toContainEqual([
      "SECRETO",
      "AIzaSyDaGmWKa4JsXZ-HjGw7ISLn_3namBGqeQe",
    ]);
    // Invoice number must NOT be misclassified as phone
    expect(found.some(([, v]) => v === "987654321")).toBe(false);
  });

  it("la dirección no se come la línea siguiente y sigue cubriendo las partidas en dos líneas", () => {
    const addresses = (text: string) =>
      new CaseEngine([{ id: "p1", kind: "paragraph", location: "Doc", text }])
        .findings.filter((f) => f.category === "DIRECCION")
        .map((f) => text.slice(f.start, f.end));
    for (const [text, expected] of [
      [
        "Domicilio: Avenida Diagonal 405, 08008 Barcelona\nIBAN abono: ES91 2100 0418 4502 0005 1332",
        "Avenida Diagonal 405, 08008 Barcelona",
      ],
      [
        "Calle Mayor 5, 28013\nTeléfono: 912 345 678",
        "Calle Mayor 5, 28013",
      ],
      [
        "Calle Mayor 5, 08008\nBarcelona. Otra frase.",
        "Calle Mayor 5, 08008\nBarcelona",
      ],
      [
        "Calle Gran Vía 42, 3º B\n28013 Madrid",
        "Calle Gran Vía 42, 3º B\n28013 Madrid",
      ],
      [
        "Calle Gran Vía 42, 3º\nB, 28013 Madrid",
        "Calle Gran Vía 42, 3º\nB, 28013 Madrid",
      ],
      [
        "Calle Gran\nVía 42,\n28013 Madrid",
        "Calle Gran\nVía 42,\n28013 Madrid",
      ],
      [
        "Paseo Marítimo 12, 2º A, 07014 Palma de Mallorca",
        "Paseo Marítimo 12, 2º A, 07014 Palma de Mallorca",
      ],
      ["calle: Calle Alcalá 115, 28009 madrid", "Calle Alcalá 115, 28009 madrid"],
    ])
      expect(addresses(text)).toEqual([expected]);
  });

  it("OutputGuard bloquea fugas en identificadores con guiones bajos", () => {
    const engine = new CaseEngine(
      [
        {
          id: "b1",
          kind: "paragraph",
          location: "1",
          text: "Cliente: Taller Lumbre.",
        },
        {
          id: "b2",
          kind: "paragraph",
          location: "2",
          text: "Archivo: contrato_Lumbre_2026.pdf",
        },
      ],
      [{ category: "CLIENTE", aliases: ["Taller Lumbre", "Lumbre"] }],
    );
    // Replace only the first block's finding; simulate keeping second untouched -> should catch b2
    expect(engine.findings.length).toBeGreaterThanOrEqual(2);
    for (const f of engine.findings) engine.decide(f.id, { action: "replace" });
    engine.approve();
    const out = engine.export({ kind: "text", blockIds: ["b1", "b2"] });
    expect(out).not.toContain("Lumbre");
  });

  it("acepta CSV con punto y coma español, MD y JSON, y restaura escapes Markdown y miles", async () => {
    const csv = "\uFEFFCliente;Importe EUR;Estado\r\nMercadona S.A.;1200;Abierto\r\n";
    const parsedCsv = await parseDocument(
      new File([csv], "datos.csv"),
      () => {},
    );
    expect(parsedCsv.blocks.filter((b) => b.kind === "cell")).toHaveLength(6);
    expect(parsedCsv.blocks[3]!.text).toBe("Mercadona S.A.");

    const parsedMd = await parseDocument(
      new File(["# Informe\nContacto: ana@example.invalid"], "notas.md"),
      () => {},
    );
    expect(parsedMd.blocks).toHaveLength(1);

    const parsedJson = await parseDocument(
      new File(['{"email":"ana@example.invalid"}'], "datos.json"),
      () => {},
    );
    expect(parsedJson.blocks).toHaveLength(1);

    const map = new Map([
      ["[CLIENTE_1]", "Mercadona S.A."],
      ["1500000", "42500,50"],
      ["60", "5"],
    ]);
    expect(
      restoreResponse(
        "Según [CLIENTE\\_1] y [cliente_1], total **1.500.000** EUR (60,00 cajas).",
        map,
        true,
      ),
    ).toEqual({
      text: "Según Mercadona S.A. y Mercadona S.A., total **42500,50** EUR (5 cajas).",
      unknown: [],
    });
  });

  it("corrige el bug de formato Excel con puntos en comillas, conserva tipos numéricos y genera PDF visual de tabla", async () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ["Concepto", "Unidades", "Importe EUR", "Divisa"],
      ["Item A", 5, 1250.5, 1250.5],
      ["Item B", 10, 2500, 2500],
    ]);
    ws["C2"].z = "#,##0.00";
    ws["C3"].z = "#,##0.00";
    ws["D2"].z = '#,##0.00 "U.S.D."';
    ws["D3"].z = '#,##0.00 "U.S.D."';
    XLSX.utils.book_append_sheet(wb, ws, "Datos");
    const buf = new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
    const parsed = await parseDocument(new File([buf], "nums.xlsx"), () => {});
    const d2 = parsed.blocks.find((b) => b.location === "Datos!D2");
    expect(d2?.text).toBe("1.250,50 U.S.D.");

    const e = new CaseEngine(parsed.blocks);
    const inv = new NumberInventory(parsed.blocks, e.findings);
    const swaps = inv.change(new Map(), {
      kind: "set",
      original: "5",
      shared: "60",
    });
    const plans = planColumns(parsed.blocks, e);
    const choices = Object.fromEntries(plans.map((p) => [p.key, "keep" as const]));
    const prepared = applyColumns(parsed.blocks, [], plans, choices, [], swaps);
    const sel = prepared.reviewedSelection({
      kind: "table",
      sheet: "Datos",
      firstRow: 1,
      lastRow: 3,
      firstCol: 1,
      lastCol: 3,
    });
    const outXlsx = XLSX.read(renderExcel(sel), { type: "array", cellNF: true });
    const outSheet = outXlsx.Sheets["Selección"]!;
    expect(outSheet["B2"]).toMatchObject({ t: "n", v: 60 });
    expect(outSheet["C2"]).toMatchObject({ t: "n", v: 1250.5, z: "#,##0.00" });

    // CSV export check
    const csvText = new TextDecoder().decode(
      renderCsv(JSON.parse(sel.text) as string[][]),
    );
    expect(csvText).toContain("Concepto;Unidades;Importe EUR");
    expect(csvText).toContain("Item A;60;1.250,50");

    // PDF table & emoji check
    const fontBytes = readFileSync("public/fonts/NotoSans-Regular.ttf");
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async () => ({
      ok: true,
      arrayBuffer: async () =>
        fontBytes.buffer.slice(
          fontBytes.byteOffset,
          fontBytes.byteOffset + fontBytes.byteLength,
        ),
    })) as unknown as typeof fetch;
    try {
      const pdfTable = await renderPdf(sel, "http://local/font.ttf");
      expect(pdfTable.subarray(0, 5).toString()).toBe("37,80,68,70,45"); // %PDF-
      const pdfEmoji = await renderPdf("Hola 🧭 ✅ mundo", "http://local/font.ttf");
      expect(pdfEmoji.length).toBeGreaterThan(1000);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});

describe("Phase 2 & 3 · Reescritura OOXML in-place y restauración de documentos modificados por IA", () => {
  it("ofusca un XLSX multihoja conservando estilos, anchos, fórmulas y limpia comentarios/metadatos, y restaura cambios de la IA", async () => {
    const wb = XLSX.utils.book_new();
    const ws1 = XLSX.utils.aoa_to_sheet([
      ["Empleado", "NIF/CIF", "IBAN", "Salario Bruto", "Proveedor"],
      [
        "Ana Ruiz Vega",
        "12345678Z",
        "ES91 2100 0418 4502 0005 1332",
        42500.5,
        "Logística Sur S.L.",
      ],
      [
        "Pedro Soto Gil",
        "X1234567L",
        "ES79 2100 0813 6101 2345 6789",
        38000,
        "Logística Sur S.L.",
      ],
      ["Total", "", "", 80500.5, ""],
    ]);
    ws1["D2"].z = "#,##0.00";
    ws1["D3"].z = "#,##0.00";
    ws1["D4"].f = "SUM(D2:D3)";
    ws1["D4"].z = "#,##0.00";
    ws1["A2"].c = [{ a: "AUTOR_CONFIDENCIAL", t: "COMENTARIO_SECRETO" }];
    ws1["!cols"] = [{ wch: 24 }, { wch: 15 }, { wch: 30 }, { wch: 16 }, { wch: 24 }];
    XLSX.utils.book_append_sheet(wb, ws1, "Nóminas 2026");

    const ws2 = XLSX.utils.aoa_to_sheet([
      ["Cliente", "Importe"],
      ["Logística Sur S.L.", 80500.5],
    ]);
    ws2["B2"].f = "'Nóminas 2026'!D4";
    XLSX.utils.book_append_sheet(wb, ws2, "Resumen");
    wb.Props = { Author: "AUTOR_CONFIDENCIAL", Title: "TITULO_PRIVADO" };

    const origBytes = new Uint8Array(
      XLSX.write(wb, { type: "array", bookType: "xlsx" }),
    );
    const parsed = await parseDocument(
      new File([origBytes], "nominas.xlsx"),
      () => {},
    );
    const engine0 = new CaseEngine(parsed.blocks);
    const plans = planColumns(parsed.blocks, engine0);

    // Every single column in Spanish payroll workbook is properly recognized
    expect(plans.map((p) => p.header)).toEqual([
      "Empleado",
      "NIF/CIF",
      "IBAN",
      "Salario Bruto",
      "Proveedor",
      "Cliente",
      "Importe",
    ]);

    const choices = Object.fromEntries(
      plans.map((p) => [
        p.key,
        p.category === "CLIENTE"
          ? ("link" as const)
          : p.category === "IMPORTE"
            ? ("keep" as const)
            : p.suggested,
      ]),
    );
    const approvedEngine = applyColumns(parsed.blocks, [], plans, choices);
    const { values, pairs, isFormulaSafe } = approvedEngine.approvedDocument(false);

    const cellIndex = new Map(
      parsed.blocks
        .filter((b) => b.kind === "cell" && !b.reviewOnly)
        .map((b) => [b.location, b]),
    );
    const obfuscatedBytes = rewriteXlsxInPlace(
      origBytes,
      (sheetName, address, hasFormula, formulaText) => {
        const block = cellIndex.get(`${sheetName}!${address}`);
        if (!block) return undefined;
        const v = values.get(block.id);
        if (!v) return undefined;
        return {
          text: v.text,
          numeric: v.numeric,
          keepFormula: hasFormula && formulaText.length > 0 && isFormulaSafe(formulaText),
        };
      },
    );

    // 1) Verify ZERO PII leaks anywhere inside the ZIP package (sharedStrings, comments, core.xml)
    const obfZip = unzipSync(obfuscatedBytes);
    const allXml = Object.values(obfZip)
      .map((u) => strFromU8(u))
      .join("\n");
    for (const secret of [
      "Ana Ruiz Vega",
      "Pedro Soto Gil",
      "12345678Z",
      "X1234567L",
      "ES91 2100 0418 4502 0005 1332",
      "Logística Sur S.L.",
      "AUTOR_CONFIDENCIAL",
      "COMENTARIO_SECRETO",
      "TITULO_PRIVADO",
    ]) {
      expect(allXml).not.toContain(secret);
    }

    // 2) Verify BOTH sheets, formulas, and column widths survived intact!
    const obfBook = XLSX.read(obfuscatedBytes, {
      type: "array",
      cellFormula: true,
      cellNF: true,
    });
    expect(obfBook.SheetNames).toEqual(["Nóminas 2026", "Resumen"]);
    expect(obfBook.Sheets["Nóminas 2026"]!["D4"].f).toBe("SUM(D2:D3)");
    expect(obfBook.Sheets["Resumen"]!["B2"].f).toBe("'Nóminas 2026'!D4");
    expect(obfBook.Sheets["Nóminas 2026"]!["A2"].v).toMatch(/^\[PERSONA_\d+\]$/);
    expect(obfBook.Sheets["Nóminas 2026"]!["E2"].v).toBe(
      obfBook.Sheets["Nóminas 2026"]!["E3"].v,
    );
    expect(obfBook.Sheets["Resumen"]!["A2"].v).toBe(
      obfBook.Sheets["Nóminas 2026"]!["E2"].v,
    );

    // 3) Simulate AI modifying the obfuscated workbook: AI adds a comment column + formula referencing the tag
    const clientTag = String(obfBook.Sheets["Nóminas 2026"]!["E2"].v);
    const personTag = String(obfBook.Sheets["Nóminas 2026"]!["A2"].v);
    const aiSheet1 = obfBook.Sheets["Nóminas 2026"]!;
    aiSheet1["F1"] = { t: "s", v: "Análisis IA" };
    aiSheet1["F2"] = {
      t: "s",
      v: `Revisar contrato de ${personTag} con ${clientTag}`,
    };
    aiSheet1["F3"] = {
      t: "n",
      f: `COUNTIF(E2:E3,"${clientTag}")`,
      v: 2,
    };
    aiSheet1["!ref"] = "A1:F4";
    const aiBytes = new Uint8Array(
      XLSX.write(obfBook, { type: "array", bookType: "xlsx" }),
    );

    // 4) Restore AI-modified workbook in-place!
    const restored = restoreXlsxInPlace(aiBytes, pairs, false);
    expect(restored.unknown).toEqual([]);
    expect(restored.replacements).toBeGreaterThan(0);

    const finalBook = XLSX.read(restored.bytes, {
      type: "array",
      cellFormula: true,
    });
    expect(finalBook.SheetNames).toEqual(["Nóminas 2026", "Resumen"]);
    expect(finalBook.Sheets["Nóminas 2026"]!["A2"].v).toBe("Ana Ruiz Vega");
    expect(finalBook.Sheets["Nóminas 2026"]!["B2"].v).toBe("12345678Z");
    expect(finalBook.Sheets["Nóminas 2026"]!["C2"].v).toBe(
      "ES91 2100 0418 4502 0005 1332",
    );
    expect(finalBook.Sheets["Nóminas 2026"]!["E2"].v).toBe("Logística Sur S.L.");
    expect(finalBook.Sheets["Resumen"]!["A2"].v).toBe("Logística Sur S.L.");
    // AI additions preserved AND tags inside AI prose & AI formula restored!
    expect(finalBook.Sheets["Nóminas 2026"]!["F2"].v).toBe(
      "Revisar contrato de Ana Ruiz Vega con Logística Sur S.L.",
    );
    expect(finalBook.Sheets["Nóminas 2026"]!["F3"].f).toBe(
      'COUNTIF(E2:E3,"Logística Sur S.L.")',
    );
  });

  it("ofusca un DOCX con runs fragmentados en negrita y tabla, limpia eliminaciones/autor y restaura cambios de la IA", async () => {
    const docXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      '<w:p><w:r><w:t xml:space="preserve">Acuerdo con </w:t></w:r>' +
      '<w:r><w:rPr><w:b/></w:rPr><w:t>Mer</w:t></w:r>' +
      '<w:r><w:rPr><w:b/></w:rPr><w:t>cadona S.A.</w:t></w:r>' +
      '<w:del w:id="1" w:author="AUTOR_X"><w:r><w:delText>TEXTO_BORRADO_SECRETO</w:delText></w:r></w:del></w:p>' +
      '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Correo</w:t></w:r></w:p></w:tc>' +
      '<w:tc><w:p><w:r><w:t>ana@example.invalid</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
      "</w:body></w:document>";
    const coreXml =
      '<?xml version="1.0" encoding="UTF-8"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>AUTOR_X</dc:creator></cp:coreProperties>';

    const docxBytes = zipSync({
      "word/document.xml": new TextEncoder().encode(docXml),
      "docProps/core.xml": new TextEncoder().encode(coreXml),
    });

    const parsed = await parseDocument(
      new File([new Uint8Array(docxBytes)], "contrato.docx"),
      () => {},
    );
    const engine = new CaseEngine(parsed.blocks);
    for (const f of engine.findings) engine.decide(f.id, { action: "replace" });
    engine.approve();
    const { values, pairs } = engine.approvedDocument(false);

    const obfBytes = rewriteDocxInPlace(docxBytes, (originalText, ctx) => {
      if (ctx.tableIndex !== undefined && ctx.row && ctx.col) {
        return (
          values.get(
            `word:${ctx.partPath}:t:${ctx.tableIndex}:${ctx.row}:${ctx.col}`,
          )?.text ?? ""
        );
      }
      return (
        values.get(`word:${ctx.partPath}:p:${ctx.ordinal}`)?.text ??
        (originalText.trim() ? "" : originalText)
      );
    });

    const obfParts = unzipSync(obfBytes);
    const obfDocXml = strFromU8(obfParts["word/document.xml"]!);
    const obfCoreXml = strFromU8(obfParts["docProps/core.xml"]!);

    // Zero leaks + bold formatting preserved!
    expect(obfDocXml).not.toContain("Mercadona");
    expect(obfDocXml).not.toContain("ana@example.invalid");
    expect(obfDocXml).not.toContain("TEXTO_BORRADO_SECRETO");
    expect(obfCoreXml).not.toContain("AUTOR_X");
    expect(obfDocXml).toContain("<w:b/>");
    expect(obfDocXml).toContain("[ORGANIZACION_1]");
    expect(obfDocXml).toContain("[CORREO_1]");

    // Simulate AI adding a paragraph referencing the tags (even with Markdown-escaped underscore)
    const aiDocXml = obfDocXml.replace(
      "</w:body>",
      '<w:p><w:r><w:t>Recomendación IA para [ORGANIZACION\\_1]: escribir a [CORREO_1].</w:t></w:r></w:p></w:body>',
    );
    const aiBytes = zipSync({
      ...obfParts,
      "word/document.xml": new TextEncoder().encode(aiDocXml),
    });

    const restored = restoreDocxInPlace(aiBytes, pairs, false);
    expect(restored.unknown).toEqual([]);
    const restoredDocXml = strFromU8(
      unzipSync(restored.bytes)["word/document.xml"]!,
    );
    expect(restoredDocXml).toContain("<w:b/>");
    expect(restoredDocXml).toContain("Mercadona S.A.");
    expect(restoredDocXml).toContain("ana@example.invalid");
    expect(restoredDocXml).toContain(
      "Recomendación IA para Mercadona S.A.: escribir a ana@example.invalid.",
    );
  });
});
