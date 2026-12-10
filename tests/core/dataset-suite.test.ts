import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { zipSync, strFromU8, unzipSync } from "fflate";
import * as XLSX from "xlsx";
import { CaseEngine } from "../../src/core";
import { applyColumns, planColumns } from "../../src/core/column-review";
import {
  NumberInventory,
  restoreResponse,
} from "../../src/core/response-map";
import { parseDocument } from "../../src/adapters";
import type { Block, PdfTextSpan } from "../../src/adapters/types";
import {
  BertWordPieceTokenizer,
  OnnxSpanishNer,
} from "../../src/detectors/onnx-ner";
import {
  renderCsv,
  restoreDocxInPlace,
  restoreXlsxInPlace,
  rewriteDocxInPlace,
  rewriteXlsxInPlace,
} from "../../src/ooxml-rewrite";
import {
  buildPdfRedactions,
  restorePdfInPlace,
  rewritePdfInPlace,
} from "../../src/pdf-rewrite";

async function readPdfInNode(bytes: Uint8Array): Promise<Block[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
  const doc = await task.promise;
  const blocks: Block[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    let text = "";
    const spans: PdfTextSpan[] = [];
    for (const raw of tc.items) {
      const item = raw as { str?: string; transform?: number[]; width?: number; height?: number };
      if (!item.str || !item.str.trim()) continue;
      if (text.length) text += "\n";
      const start = text.length;
      text += item.str;
      spans.push({
        page: p,
        start,
        end: text.length,
        x: item.transform?.[4] ?? 50,
        y: item.transform?.[5] ?? 700,
        width: Math.max(8, item.width ?? item.str.length * 6),
        height: Math.max(8, item.height || 11),
        fontSize: Math.max(8, item.height || 11),
      });
    }
    if (text) {
      blocks.push({
        id: `pdf:${p}:1`,
        kind: "paragraph",
        location: `Página ${p}`,
        text,
        pdfSpans: spans,
      });
    }
  }
  await task.destroy();
  return blocks;
}

const CASOS = "tests/dataset/casos";
const oracle = JSON.parse(
  readFileSync("tests/dataset/oraculo.json", "utf8"),
) as {
  cases: Array<Record<string, unknown>>;
};

function loadCaseFile(rel: string) {
  const bytes = readFileSync(join(CASOS, rel));
  return new File([bytes], rel.split("/").pop()!);
}

function mockPdfFontFetch() {
  const fontBytes = readFileSync("public/fonts/NotoSans-Regular.ttf");
  const orig = globalThis.fetch;
  globalThis.fetch = (async () => ({
    ok: true,
    arrayBuffer: async () =>
      fontBytes.buffer.slice(
        fontBytes.byteOffset,
        fontBytes.byteOffset + fontBytes.byteLength,
      ),
  })) as unknown as typeof fetch;
  return () => {
    globalThis.fetch = orig;
  };
}

describe("Dataset integral de 15 casos reales · Vitest", () => {
  it("Caso 01 · RRHH Nóminas XLSX: detecta columnas españolas, reescribe in-place con 0 fugas y restaura cambios IA", async () => {
    const f = loadCaseFile("01-rrhh-nominas.xlsx");
    const origBytes = new Uint8Array(await f.arrayBuffer());
    const parsed = await parseDocument(f, () => {});
    const e0 = new CaseEngine(parsed.blocks);
    const plans = planColumns(parsed.blocks, e0);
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
    const approved = applyColumns(parsed.blocks, [], plans, choices);
    const { values, pairs, isFormulaSafe } = approved.approvedDocument(false);
    const cellIdx = new Map(
      parsed.blocks
        .filter((b) => b.kind === "cell" && !b.reviewOnly)
        .map((b) => [b.location, b]),
    );
    const obf = rewriteXlsxInPlace(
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
    const allXml = Object.values(unzipSync(obf))
      .map((u) => strFromU8(u))
      .join("\n");
    for (const secret of oracle.cases[0]!.mustHide as string[]) {
      expect(allXml).not.toContain(secret);
    }
    const book = XLSX.read(obf, { type: "array", cellFormula: true });
    expect(book.Sheets["Nóminas 2026"]!["D4"].f).toBe("SUM(D2:D3)");
    expect(book.Sheets["Resumen"]!["B2"].f).toBe("'Nóminas 2026'!D4");

    // Round-trip restoration
    const restored = restoreXlsxInPlace(obf, pairs, false);
    const finalBook = XLSX.read(restored.bytes, { type: "array" });
    expect(finalBook.Sheets["Nóminas 2026"]!["A2"].v).toBe("Ana Ruiz Vega");
    expect(finalBook.Sheets["Resumen"]!["A2"].v).toBe("Logística Sur S.L.");
  });

  it("Caso 02 · Contrato legal DOCX con NER Nivel 1: detecta nombres sin tratamiento, CIF y runs divididos", async () => {
    const f = loadCaseFile("02-legal-contrato.docx");
    const origBytes = new Uint8Array(await f.arrayBuffer());
    const parsed = await parseDocument(f, () => {});
    const e = new CaseEngine(parsed.blocks, [], new Map(), { nerMode: "fast" });
    const detected = e.findings.map((hit) => {
      const b = parsed.blocks.find((x) => x.id === hit.blockId)!;
      return b.text.slice(hit.start, hit.end);
    });
    for (const expected of oracle.cases[1]!.mustDetect as string[]) {
      expect(
        detected.some((d) => d.includes(expected) || expected.includes(d)),
      ).toBe(true);
    }
    for (const hit of e.findings) e.decide(hit.id, { action: "replace" });
    e.approve();
    const { values, pairs } = e.approvedDocument(true);
    const obf = rewriteDocxInPlace(
      origBytes,
      (originalText, ctx) => {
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
      },
      { includeSecondaryParts: true },
    );
    const xml = Object.values(unzipSync(obf))
      .map((u) => strFromU8(u))
      .join("\n");
    for (const secret of oracle.cases[1]!.mustHide as string[]) {
      expect(xml).not.toContain(secret);
    }
    expect(xml).toContain("<w:b/>");
    const restored = restoreDocxInPlace(obf, pairs, false);
    const restoredDoc = strFromU8(unzipSync(restored.bytes)["word/document.xml"]!);
    expect(restoredDoc).toContain("Consultora");
    expect(restoredDoc).toContain("María García Fernández");
  });

  it("Caso 03 & 09 · PDF original con layout: redacción física Tj/TJ con 0 texto oculto y restauración PDF", async () => {
    const unmock = mockPdfFontFetch();
    try {
      for (const rel of ["03-finanzas-factura.pdf", "09-salud-informe.pdf"]) {
        const f = loadCaseFile(rel);
        const origBytes = new Uint8Array(await f.arrayBuffer());
        const blocks = await readPdfInNode(origBytes);
        const e = new CaseEngine(blocks, [], new Map(), {
          nerMode: "fast",
        });
        expect(e.findings.length).toBeGreaterThan(2);
        for (const hit of e.findings) {
          e.decide(hit.id, {
            action: hit.category === "SECRETO" ? "suppress" : "replace",
          });
        }
        e.approve();
        const { values, pairs } = e.approvedDocument(false);
        const boxes = buildPdfRedactions(blocks, values);
        expect(boxes.length).toBeGreaterThan(0);

        const obfPdf = await rewritePdfInPlace(
          origBytes,
          boxes,
          "http://local/font.ttf",
        );

        // Re-extract text from rewritten PDF via pdfjs-dist and confirm 0 PII remains selectable!
        const reBlocks = await readPdfInNode(obfPdf);
        const extracted = reBlocks.map((b) => b.text).join("\n");
        expect(extracted).not.toContain("12345678Z");
        expect(extracted).not.toContain("Mercadona S.A.");
        expect(extracted).not.toContain("Lucía Navarro Ruiz");
        expect(extracted).not.toContain("facturacion@example.invalid");
        expect(extracted).toMatch(/\[[A-Z_]+_\d+\]/);

        // Restore PDF in-place from extracted obfuscated blocks!
        const restoreApproved = new Map<string, { text: string }>();
        for (const rb of reBlocks) {
          const r = restoreResponse(rb.text, pairs, false);
          if (r.text !== rb.text) restoreApproved.set(rb.id, { text: r.text });
        }
        const restoreBoxes = buildPdfRedactions(reBlocks, restoreApproved);
        const restoredBytes = await rewritePdfInPlace(
          obfPdf,
          restoreBoxes,
          "http://local/font.ttf",
        );
        const finalText = (await readPdfInNode(restoredBytes))
          .map((b) => b.text)
          .join("\n");
        expect(finalText).toContain("12345678Z");
      }
    } finally {
      unmock();
    }
  });

  it("Caso 05 & 06 · JSON DevOps y logs IT: atrapa secretos JSON/PEM/Bearer/Stripe/Google sin falsos positivos en factura", async () => {
    const jsonFile = loadCaseFile("05-devops-config.json");
    const jsonParsed = await parseDocument(jsonFile, () => {});
    const eJson = new CaseEngine(jsonParsed.blocks);
    const jsonHits = eJson.findings.map((f) =>
      jsonParsed.blocks[0]!.text.slice(f.start, f.end),
    );
    for (const secret of oracle.cases[4]!.mustDetect as string[]) {
      expect(jsonHits).toContain(secret);
    }

    const logFile = loadCaseFile("06-it-logs.txt");
    const logParsed = await parseDocument(logFile, () => {});
    const eLog = new CaseEngine(logParsed.blocks);
    const logHits = eLog.findings.map((f) =>
      logParsed.blocks[0]!.text.slice(f.start, f.end),
    );
    for (const secret of oracle.cases[5]!.mustDetect as string[]) {
      expect(logHits).toContain(secret);
    }
    expect(logHits).not.toContain("987654321");
  });

  it("Caso 07, 08, 12, 13 & 14 · CSV español, EML, Markdown NER, libro muy oculto y trampas", async () => {
    // 07 CSV
    const csvParsed = await parseDocument(
      loadCaseFile("07-crm-clientes.csv"),
      () => {},
    );
    const eCsv = new CaseEngine(csvParsed.blocks);
    const plansCsv = planColumns(csvParsed.blocks, eCsv);
    const apCsv = applyColumns(
      csvParsed.blocks,
      [],
      plansCsv,
      Object.fromEntries(plansCsv.map((p) => [p.key, p.suggested])),
    );
    const selCsv = apCsv.reviewedSelection({
      kind: "table",
      sheet: "Tabla",
      firstRow: 1,
      lastRow: 3,
      firstCol: 1,
      lastCol: 5,
    });
    const outCsv = new TextDecoder().decode(
      renderCsv(JSON.parse(selCsv.text) as string[][]),
    );
    expect(outCsv).not.toContain("Mercadona");
    expect(outCsv).not.toContain("pedro@example.invalid");

    // 08 EML
    const emlParsed = await parseDocument(
      loadCaseFile("08-soporte-correo.eml"),
      () => {},
    );
    const eEml = new CaseEngine(emlParsed.blocks, [], new Map(), {
      nerMode: "fast",
    });
    const emlDetected = eEml.findings.map((f) =>
      emlParsed.blocks.find((b) => b.id === f.blockId)!.text.slice(f.start, f.end),
    );
    expect(emlDetected).toContain("Mercadona S.A.");
    expect(emlDetected).toContain("Javier López Martín");

    // 12 Markdown + NER Nivel 1 + Markdown-escaped restore
    const mdParsed = await parseDocument(
      loadCaseFile("12-notas-reunion.md"),
      () => {},
    );
    const eMd = new CaseEngine(mdParsed.blocks, [], new Map(), {
      nerMode: "fast",
    });
    const mdDetected = eMd.findings.map((f) =>
      mdParsed.blocks[0]!.text.slice(f.start, f.end),
    );
    for (const target of oracle.cases[11]!.mustDetect as string[]) {
      expect(mdDetected).toContain(target);
    }

    // 13 Libro disperso y muy oculto
    const hiddenFile = loadCaseFile("13-libro-disperso-oculto.xlsx");
    const hiddenParsed = await parseDocument(hiddenFile, () => {});
    const eHidden = new CaseEngine(hiddenParsed.blocks);
    for (const f of eHidden.findings)
      eHidden.decide(f.id, {
        action: f.category === "SECRETO" ? "suppress" : "replace",
      });
    eHidden.approve();
    const obfHidden = rewriteXlsxInPlace(
      new Uint8Array(await hiddenFile.arrayBuffer()),
      (sheetName, address) => {
        const b = hiddenParsed.blocks.find(
          (x) => x.location === `${sheetName}!${address}`,
        );
        if (!b || b.hidden) return undefined;
        return { text: b.text };
      },
      { includeHiddenSheets: false },
    );
    const hiddenXml = Object.values(unzipSync(obfHidden))
      .map((u) => strFromU8(u))
      .join("\n");
    expect(hiddenXml).not.toContain("DATO_MUY_OCULTO");
    expect(hiddenXml).not.toContain("FILA_OCULTA_PRIVADA");

    // 14 Adversarial: OutputGuard catches underscore-joined PII
    const advParsed = await parseDocument(
      loadCaseFile("14-adversarial-trampas.txt"),
      () => {},
    );
    const eAdv = new CaseEngine(advParsed.blocks, [
      { category: "CLIENTE", aliases: ["Taller Lumbre", "Lumbre"] },
    ]);
    for (const f of eAdv.findings) eAdv.decide(f.id, { action: "replace" });
    eAdv.approve();
    const advOut = eAdv.export({
      kind: "text",
      blockIds: advParsed.blocks.map((b) => b.id),
    });
    expect(advOut).not.toContain("Lumbre");
    expect(advOut).not.toContain("4532-0151-1283-0366");
  });

  it("Caso 10 & 11 · Sustitución numérica + Expediente multi-documento compartiendo etiquetas", async () => {
    // 10 Number substitution
    const numFile = loadCaseFile("10-consultoria-conciliacion.xlsx");
    const numParsed = await parseDocument(numFile, () => {});
    const e0 = new CaseEngine(numParsed.blocks);
    const inv = new NumberInventory(numParsed.blocks, e0.findings);
    const swaps = inv.change(new Map(), {
      kind: "set",
      original: "5",
      shared: "60",
    });
    const plans = planColumns(numParsed.blocks, e0);
    const ap = applyColumns(
      numParsed.blocks,
      [],
      plans,
      Object.fromEntries(plans.map((p) => [p.key, "keep" as const])),
      [],
      swaps,
    );
    const { pairs } = ap.approvedDocument(false);
    expect(restoreResponse("Total: 60,00 unidades.", pairs, true).text).toBe(
      "Total: 5 unidades.",
    );

    // 11 Multi-doc shared entity consistency
    const doc1 = await parseDocument(
      loadCaseFile("11-expediente-multidoc/contrato.docx"),
      () => {},
    );
    const doc2 = await parseDocument(
      loadCaseFile("11-expediente-multidoc/facturas.xlsx"),
      () => {},
    );
    const doc3Bytes = new Uint8Array(
      await loadCaseFile("11-expediente-multidoc/anexo.pdf").arrayBuffer(),
    );
    const doc3Blocks = await readPdfInNode(doc3Bytes);
    const combined = [
      ...doc1.blocks.map((b) => ({ ...b, id: "d1:" + b.id, docId: "doc1" })),
      ...doc2.blocks.map((b) => ({ ...b, id: "d2:" + b.id, docId: "doc2" })),
      ...doc3Blocks.map((b) => ({ ...b, id: "d3:" + b.id, docId: "doc3" })),
    ];
    const dossierEngine = new CaseEngine(combined, [], new Map(), {
      nerMode: "fast",
    });
    for (const f of dossierEngine.findings) {
      const txt = combined
        .find((b) => b.id === f.blockId)!
        .text.slice(f.start, f.end);
      dossierEngine.decide(f.id, {
        action: "replace",
        category:
          txt === "Mercadona S.A."
            ? "ORGANIZACION"
            : txt === "Carlos Mendoza López"
              ? "PERSONA"
              : undefined,
        entity:
          txt === "Mercadona S.A."
            ? "mercadona"
            : txt === "Carlos Mendoza López"
              ? "carlos"
              : undefined,
      });
    }
    dossierEngine.approve();
    const { values } = dossierEngine.approvedDocument(false);
    const outs = [...values.values()].map((v) => v.text);
    const tagsForMercadona = outs.filter((t) => /\[ORGANIZACION_1\]/.test(t));
    expect(tagsForMercadona.length).toBeGreaterThanOrEqual(3);
  });

  it("Tokenizador BETO WordPiece para Nivel 2 ONNX procesa texto español con tildes y offsets UTF-16 exactos", () => {
    const vocabText = readFileSync("public/ner/vocab.txt", "utf8");
    const cfg = JSON.parse(readFileSync("public/ner/config.json", "utf8")) as {
      id2label: Record<string, string>;
    };
    expect(Object.values(cfg.id2label)).toContain("B-PER");
    const tok = new BertWordPieceTokenizer(vocabText);
    const sample = "Contrato con Lucía Navarro en Alcobendas.";
    const encoded = tok.encodeChunk(sample);
    expect(encoded.inputIds.length).toBeGreaterThan(5);
    const rebuilt = encoded.offsets
      .filter((o): o is [number, number] => o !== null)
      .map(([s, e]) => sample.slice(s, e))
      .join("");
    expect(rebuilt).toBe(sample.replace(/\s+/g, ""));
  });

  it("Regresión XLSX · restoreXlsxInPlace restaura celdas inlineStr tras celdas autocerradas (<c/>) y XML con prefijo (x:c/x:t)", async () => {
    // 1. Real 01-rrhh-nominas.xlsx with Salario Bruto omitted -> self-closing <c r="D2" .../> before <c r="E2" t="inlineStr">
    const f = loadCaseFile("01-rrhh-nominas.xlsx");
    const origBytes = new Uint8Array(await f.arrayBuffer());
    const parsed = await parseDocument(f, () => {});
    const e0 = new CaseEngine(parsed.blocks);
    const plans = planColumns(parsed.blocks, e0);
    const choices = Object.fromEntries(
      plans.map((p) => [
        p.key,
        p.category === "IMPORTE" ? ("omit" as const) : p.suggested,
      ]),
    );
    const approved = applyColumns(parsed.blocks, [], plans, choices);
    const { values, pairs, isFormulaSafe } = approved.approvedDocument(false);
    const cellIdx = new Map(
      parsed.blocks
        .filter((b) => b.kind === "cell" && !b.reviewOnly)
        .map((b) => [b.location, b]),
    );
    const obf = rewriteXlsxInPlace(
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
    const obfXml = strFromU8(unzipSync(obf)["xl/worksheets/sheet1.xml"]!);
    expect(obfXml).toMatch(/<c\b[^>]*r="D2"[^>]*\/>/);
    const restored = restoreXlsxInPlace(obf, pairs, false);
    expect(restored.replacements).toBeGreaterThanOrEqual(6);
    const finalBook = XLSX.read(restored.bytes, { type: "array" });
    expect(finalBook.Sheets["Nóminas 2026"]!["A2"].v).toBe("Ana Ruiz Vega");
    expect(finalBook.Sheets["Nóminas 2026"]!["B2"].v).toBe("12345678Z");
    expect(finalBook.Sheets["Nóminas 2026"]!["E2"].v).toBe("Logística Sur S.L.");
    expect(finalBook.Sheets["Nóminas 2026"]!["E3"].v).toBe("Logística Sur S.L.");

    // 2. Namespaced OOXML (<x:c>, <x:t>, <x:si>)
    const enc = new TextEncoder();
    const nsZip = zipSync({
      "[Content_Types].xml": enc.encode('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'),
      "xl/sharedStrings.xml": enc.encode(
        '<x:sst xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:si><x:t>[CLIENTE_1]</x:t></x:si></x:sst>',
      ),
      "xl/worksheets/sheet1.xml": enc.encode(
        '<x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:sheetData><x:row r="1">' +
          '<x:c r="A1" s="1"/>' +
          '<x:c r="B1" t="inlineStr"><x:is><x:t>[PERSONA_1]</x:t></x:is></x:c>' +
          '<x:c r="C1" t="s"><x:v>0</x:v></x:c>' +
          "</x:row></x:sheetData></x:worksheet>",
      ),
    });
    const nsRestored = restoreXlsxInPlace(
      nsZip,
      new Map([
        ["[PERSONA_1]", "Ana Ruiz Vega"],
        ["[CLIENTE_1]", "Logística Sur S.L."],
      ]),
      false,
    );
    expect(nsRestored.replacements).toBe(2);
    const nsParts = unzipSync(nsRestored.bytes);
    expect(strFromU8(nsParts["xl/sharedStrings.xml"]!)).toContain("Logística Sur S.L.");
    expect(strFromU8(nsParts["xl/worksheets/sheet1.xml"]!)).toContain("Ana Ruiz Vega");
  });

  it("Regresión PDF · restorePdfInPlace conserva texto no modificado junto a etiquetas restauradas", async () => {
    const unmock = mockPdfFontFetch();
    try {
      const f = loadCaseFile("03-finanzas-factura.pdf");
      const origBytes = new Uint8Array(await f.arrayBuffer());
      const blocks = await readPdfInNode(origBytes);
      const e = new CaseEngine(blocks, [], new Map(), { nerMode: "fast" });
      for (const hit of e.findings) e.decide(hit.id, { action: "replace" });
      e.approve();
      const { values, pairs } = e.approvedDocument(false);
      const boxes = buildPdfRedactions(blocks, values);
      const obfPdf = await rewritePdfInPlace(origBytes, boxes, "http://local/font.ttf");

      const restored = await restorePdfInPlace(
        obfPdf,
        pairs,
        false,
        "http://local/font.ttf",
        readPdfInNode,
      );
      expect(restored.extension).toBe("pdf");
      expect(restored.replacements).toBeGreaterThan(0);
      const restoredText = (await readPdfInNode(restored.bytes))
        .map((b) => b.text)
        .join("\n");
      expect(restoredText).toContain("12345678Z");
      expect(restoredText).toContain("Mercadona S.A.");
      expect(restoredText).toContain("FACTURA COMERCIAL");
      expect(restoredText).toContain("Concepto: Auditoría de seguridad anual");
    } finally {
      unmock();
    }
  });

  it("Regresión ONNX · detectBlocks omite carga WASM en hojas de cálculo puras (kind === cell)", async () => {
    const origFetch = globalThis.fetch;
    let fetches = 0;
    globalThis.fetch = (async () => {
      fetches++;
      throw new Error("Should not fetch ONNX assets when no prose blocks exist");
    }) as unknown as typeof fetch;
    try {
      const ner = new OnnxSpanishNer("http://local/");
      const res = await ner.detectBlocks([
        { id: "c1", kind: "cell", location: "A1", text: "Ana Ruiz Vega", sheet: "Hoja1", row: 1, col: 1 },
        { id: "c2", kind: "paragraph", location: "R1", text: "Solo revisión", reviewOnly: true },
      ]);
      expect(res.size).toBe(0);
      expect(fetches).toBe(0);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
