import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync, zipSync } from "fflate";
import * as XLSX from "xlsx";
import { parseDocument } from "../../src/adapters";
import type { Block } from "../../src/adapters/types";
import { CaseEngine } from "../../src/core";
import {
  applyColumns,
  planColumns,
  scaleCellValue,
} from "../../src/core/column-review";
import {
  choicesForProfile,
  PROFILES,
} from "../../src/core/profiles";
import {
  buildImageRedactions,
  imageDimensionsFromBytes,
  redactImageBytes,
} from "../../src/image-rewrite";
import {
  restoreDocumentFile,
  restorePptxInPlace,
  rewritePptxInPlace,
  rewriteXlsxInPlace,
  stripXlsmMacros,
} from "../../src/ooxml-rewrite";

const enc = new TextEncoder();

/** Build a minimal 640x480 PNG header for media & dimension tests. */
function makeMinimalPng(width = 640, height = 480): Uint8Array {
  const buf = new Uint8Array(33);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0); // PNG signature
  buf.set([0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52], 8); // IHDR
  const view = new DataView(buf.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  buf[24] = 8; // bit depth
  buf[25] = 2; // RGB
  return buf;
}

/** Build a complete synthetic .pptx combining text, fragmented runs, table, chart, notes, thumbnail, media, and embedded .xlsx. */
function buildSyntheticPptx(): Uint8Array {
  // Embedded Excel workbook backing chart data
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ["Cliente", "Importe EUR"],
    ["Mercadona S.A.", 10000],
    ["Consultora Ibérica S.L.", 25000],
    ["Total", 35000],
  ]);
  ws["B2"].z = "#,##0.00";
  ws["B3"].z = "#,##0.00";
  ws["B4"].f = "SUM(B2:B3)";
  ws["B4"].z = "#,##0.00";
  XLSX.utils.book_append_sheet(wb, ws, "DatosGrafico");
  const embeddedXlsx = new Uint8Array(
    XLSX.write(wb, { type: "array", bookType: "xlsx" }),
  );

  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Default Extension="png" ContentType="image/png"/>' +
    '<Default Extension="jpeg" ContentType="image/jpeg"/>' +
    '<Default Extension="xlsx" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"/>' +
    '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>' +
    '<Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>' +
    '<Override PartName="/ppt/slides/slide2.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>' +
    '<Override PartName="/docProps/thumbnail.jpeg" ContentType="image/jpeg"/>' +
    "</Types>";

  const rootRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/thumbnail" Target="docProps/thumbnail.jpeg"/>' +
    "</Relationships>";

  const presentation =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<p:sldIdLst><p:sldId id="256" r:id="rId1"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst>' +
    "</p:presentation>";

  const presentationRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/>' +
    "</Relationships>";

  // Slide 1: prose + fragmented bold run + DNI + person + organization
  const slide1 =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
    "<p:cSld><p:spTree><p:sp><p:txBody>" +
    '<a:p><a:r><a:rPr b="1"/><a:t>Informe confidencial de Mer</a:t></a:r><a:r><a:rPr b="1"/><a:t>cadona S.A.</a:t></a:r></a:p>' +
    "<a:p><a:r><a:t>Responsable: Carlos Mendoza López (DNI 12345678Z).</a:t></a:r></a:p>" +
    "</p:txBody></p:sp></p:spTree></p:cSld></p:sld>";

  // Slide 2: table with headers + scalable amounts + percentage
  const slide2 =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
    "<p:cSld><p:spTree><p:graphicFrame><a:graphic><a:graphicData><a:tbl>" +
    "<a:tr>" +
    "<a:tc><a:txBody><a:p><a:r><a:t>Cliente</a:t></a:r></a:p></a:txBody></a:tc>" +
    "<a:tc><a:txBody><a:p><a:r><a:t>Importe EUR</a:t></a:r></a:p></a:txBody></a:tc>" +
    "<a:tc><a:txBody><a:p><a:r><a:t>Margen</a:t></a:r></a:p></a:txBody></a:tc>" +
    "</a:tr>" +
    "<a:tr>" +
    "<a:tc><a:txBody><a:p><a:r><a:t>Mercadona S.A.</a:t></a:r></a:p></a:txBody></a:tc>" +
    "<a:tc><a:txBody><a:p><a:r><a:t>10000</a:t></a:r></a:p></a:txBody></a:tc>" +
    "<a:tc><a:txBody><a:p><a:r><a:t>25%</a:t></a:r></a:p></a:txBody></a:tc>" +
    "</a:tr>" +
    "<a:tr>" +
    "<a:tc><a:txBody><a:p><a:r><a:t>Consultora Ibérica S.L.</a:t></a:r></a:p></a:txBody></a:tc>" +
    "<a:tc><a:txBody><a:p><a:r><a:t>25000</a:t></a:r></a:p></a:txBody></a:tc>" +
    "<a:tc><a:txBody><a:p><a:r><a:t>40%</a:t></a:r></a:p></a:txBody></a:tc>" +
    "</a:tr>" +
    "</a:tbl></a:graphicData></a:graphic></p:graphicFrame></p:spTree></p:cSld></p:sld>";

  // Speaker notes (hidden by default)
  const notes1 =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<p:notes xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
    "<p:cSld><p:spTree><p:sp><p:txBody>" +
    "<a:p><a:r><a:t>NOTA_CONFIDENCIAL_INTERNA sobre Carlos Mendoza López</a:t></a:r></a:p>" +
    "</p:txBody></p:sp></p:spTree></p:cSld></p:notes>";

  // Chart with string categories, currency numCache, and percentage numCache
  const chart1 =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
    "<c:chart><c:title><c:tx><c:rich><a:p><a:r><a:t>Ventas de Mercadona S.A.</a:t></a:r></a:p></c:rich></c:tx></c:title>" +
    "<c:plotArea><c:barChart>" +
    "<c:ser>" +
    '<c:cat><c:strRef><c:strCache><c:ptCount val="2"/><c:pt idx="0"><c:v>Mercadona S.A.</c:v></c:pt><c:pt idx="1"><c:v>Consultora Ibérica S.L.</c:v></c:pt></c:strCache></c:strRef></c:cat>' +
    '<c:val><c:numRef><c:numCache><c:formatCode>#,##0.00</c:formatCode><c:ptCount val="2"/><c:pt idx="0"><c:v>10000</c:v></c:pt><c:pt idx="1"><c:v>25000</c:v></c:pt></c:numCache></c:numRef></c:val>' +
    "</c:ser>" +
    "<c:ser>" +
    '<c:val><c:numRef><c:numCache><c:formatCode>0.0%</c:formatCode><c:ptCount val="2"/><c:pt idx="0"><c:v>0.25</c:v></c:pt><c:pt idx="1"><c:v>0.4</c:v></c:pt></c:numCache></c:numRef></c:val>' +
    "</c:ser>" +
    "</c:barChart></c:plotArea></c:chart></c:chartSpace>";

  const coreXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">' +
    "<dc:creator>AUTOR_PPT_SECRETO</dc:creator><dc:title>PRESENTACION_PRIVADA</dc:title>" +
    "</cp:coreProperties>";

  return zipSync({
    "[Content_Types].xml": enc.encode(contentTypes),
    "_rels/.rels": enc.encode(rootRels),
    "ppt/presentation.xml": enc.encode(presentation),
    "ppt/_rels/presentation.xml.rels": enc.encode(presentationRels),
    "ppt/slides/slide1.xml": enc.encode(slide1),
    "ppt/slides/slide2.xml": enc.encode(slide2),
    "ppt/notesSlides/notesSlide1.xml": enc.encode(notes1),
    "ppt/charts/chart1.xml": enc.encode(chart1),
    "ppt/embeddings/datos.xlsx": embeddedXlsx,
    "ppt/media/image1.png": makeMinimalPng(640, 480),
    "docProps/core.xml": enc.encode(coreXml),
    "docProps/thumbnail.jpeg": new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
  });
}

describe("Batería de 3 ejes (Letras, Números, Imágenes), PowerPoint (.pptx), .xlsm y Perfiles", () => {
  it("Caso 1 (Letras) + Caso 2 (Números): parsea, ofusca in-place y restaura un .pptx completo (slides, tabla, notas, gráfico, libro embebido y miniatura)", async () => {
    const pptxBytes = buildSyntheticPptx();
    const parsed = await parseDocument(
      new File([new Uint8Array(pptxBytes)], "presentacion.pptx"),
      () => {},
    );

    // Verify all parts were extracted
    expect(
      parsed.blocks.some(
        (b) =>
          b.id === "pptx:ppt/slides/slide1.xml:p:1" &&
          b.location === "Diapositiva 1 · bloque 1" &&
          b.text.includes("Mercadona S.A."),
      ),
    ).toBe(true);
    expect(
      parsed.blocks.some(
        (b) =>
          b.id === "pptx:ppt/slides/slide2.xml:t:1:2:2" &&
          b.kind === "cell" &&
          b.context === "Importe EUR" &&
          b.text === "10000",
      ),
    ).toBe(true);
    expect(
      parsed.blocks.some(
        (b) =>
          b.id === "pptx:ppt/notesSlides/notesSlide1.xml:p:1" &&
          b.hidden === true,
      ),
    ).toBe(true);
    expect(
      parsed.blocks.some(
        (b) =>
          b.id.startsWith("pptx:embed:ppt/embeddings/datos.xlsx:") &&
          b.location.startsWith("Incrustado (datos.xlsx) · "),
      ),
    ).toBe(true);
    expect(parsed.warnings.some((w) => w.includes("Notas del presentador"))).toBe(true);
    expect(parsed.warnings.some((w) => w.includes("Gráficos"))).toBe(true);
    expect(parsed.warnings.some((w) => w.includes("Libros incrustados"))).toBe(true);
    expect(parsed.warnings.some((w) => w.includes("Imágenes embebidas"))).toBe(true);

    // Case 1 + Case 2 combined: NER fast mode + proportional scaling factor
    const scaleFactor = 1.7341;
    const engine = new CaseEngine(parsed.blocks, [], new Map(), {
      nerMode: "fast",
    });

    // Link organizations/persons/DNI via CaseEngine
    const byId = new Map(parsed.blocks.map((b) => [b.id, b]));
    for (const f of engine.findings) {
      const b = byId.get(f.blockId)!;
      const literal = b.text.slice(f.start, f.end);
      engine.decide(f.id, {
        action: "replace",
        entity: literal,
      });
    }

    // Scale numeric table cells on slide 2 + embedded Excel numeric cells
    const scaledCols: string[] = [];
    for (const b of parsed.blocks) {
      if (
        b.kind === "cell" &&
        !b.reviewOnly &&
        b.context === "Importe EUR" &&
        b.row &&
        b.row > 1
      ) {
        const scaled = scaleCellValue(b, scaleFactor);
        const markId = engine.mark(b.id, 0, b.text.length, "IMPORTE");
        engine.decide(markId, {
          action: "scale",
          value: scaled.text,
          numericValue: scaled.numeric,
        });
        if (b.sheet && !scaledCols.includes(`${b.sheet}!B`)) {
          scaledCols.push(`${b.sheet}!B`);
        }
      }
    }
    engine.setScaleMeta(scaleFactor, ["DatosGrafico!B", ...scaledCols]);
    engine.approve();
    const { values, pairs, isFormulaSafe } = engine.approvedDocument(false);

    // Rewrite PPTX in-place including embedded Excel workbook + chart scaling + redacted media swap
    const fakeRedactedPng = new Uint8Array([
      ...makeMinimalPng(640, 480),
      0xde,
      0xad,
      0xbe,
      0xef,
    ]);
    const embedPrefix = "pptx:embed:ppt/embeddings/datos.xlsx:";
    const embedCellIndex = new Map<string, Block>();
    for (const b of parsed.blocks) {
      if (b.id.startsWith(embedPrefix) && b.kind === "cell" && !b.reviewOnly) {
        const rawLoc = b.location.replace(/^Incrustado \(datos\.xlsx\) · /, "");
        embedCellIndex.set(rawLoc, b);
      }
    }

    const obfPptx = rewritePptxInPlace(
      pptxBytes,
      (originalText, ctx) => {
        if (ctx.chartValueOrdinal !== undefined) {
          return (
            values.get(`pptx:${ctx.partPath}:v:${ctx.chartValueOrdinal}`)?.text ??
            originalText
          );
        }
        if (
          ctx.tableIndex !== undefined &&
          ctx.row !== undefined &&
          ctx.col !== undefined
        ) {
          const val = values.get(
            `pptx:${ctx.partPath}:t:${ctx.tableIndex}:${ctx.row}:${ctx.col}`,
          );
          if (!val) return "";
          return ctx.cellParagraphIndex === 0 ? val.text : "";
        }
        return (
          values.get(`pptx:${ctx.partPath}:p:${ctx.ordinal}`)?.text ??
          (originalText.trim() ? "" : originalText)
        );
      },
      {
        includeSecondaryParts: false,
        scaleFactor,
        redactedMedia: new Map([["ppt/media/image1.png", fakeRedactedPng]]),
        rewriteEmbeddedXlsx: (_embedPath, origXlsx) =>
          rewriteXlsxInPlace(origXlsx, (sheetName, address, hasFormula, formulaText) => {
            const block = embedCellIndex.get(`${sheetName}!${address}`);
            if (!block) return undefined;
            const v = values.get(block.id);
            if (!v) return undefined;
            return {
              text: v.text,
              numeric: v.numeric,
              keepFormula:
                hasFormula && formulaText.length > 0 && isFormulaSafe(formulaText),
            };
          }),
      },
    );

    const obfZip = unzipSync(obfPptx);

    // 1) Thumbnail completely removed & references cleaned
    expect(obfZip["docProps/thumbnail.jpeg"]).toBeUndefined();
    expect(strFromU8(obfZip["_rels/.rels"]!)).not.toContain("thumbnail.jpeg");
    expect(strFromU8(obfZip["[Content_Types].xml"]!)).not.toContain(
      "thumbnail.jpeg",
    );

    // 2) Zero leaks across ALL XML parts (slides, notes, charts, core.xml)
    const allXml = Object.entries(obfZip)
      .filter(([k]) => k.endsWith(".xml"))
      .map(([, u]) => strFromU8(u))
      .join("\n");
    for (const secret of [
      "Mercadona",
      "Consultora Ibérica",
      "Carlos Mendoza",
      "12345678Z",
      "NOTA_CONFIDENCIAL_INTERNA",
      "AUTOR_PPT_SECRETO",
      "PRESENTACION_PRIVADA",
    ]) {
      expect(allXml).not.toContain(secret);
    }

    // 3) Run-level bold formatting preserved on Slide 1
    const obfSlide1 = strFromU8(obfZip["ppt/slides/slide1.xml"]!);
    expect(obfSlide1).toContain('<a:rPr b="1"/>');
    expect(obfSlide1).toMatch(/\[ORGANIZACION_\d+\]/);
    expect(obfSlide1).toMatch(/\[PERSONA_\d+\]/);
    expect(obfSlide1).toMatch(/\[DNI_\d+\]/);

    // 4) Case 2: Proportional scaling preserved exact ratios on slide table, chart cache, and embedded Excel
    const obfSlide2 = strFromU8(obfZip["ppt/slides/slide2.xml"]!);
    expect(obfSlide2).toContain("17341.00");
    expect(obfSlide2).toContain("43352.50");
    expect(obfSlide2).toContain("25%"); // percentages untouched
    expect(obfSlide2).toContain("40%");

    const obfChart = strFromU8(obfZip["ppt/charts/chart1.xml"]!);
    expect(obfChart).toContain("<c:v>17341</c:v>");
    expect(obfChart).toContain("<c:v>43352.5</c:v>");
    expect(obfChart).toContain("<c:v>0.25</c:v>"); // percentage series NOT scaled!
    expect(obfChart).toContain("<c:v>0.4</c:v>");

    const obfEmbedBook = XLSX.read(obfZip["ppt/embeddings/datos.xlsx"]!, {
      type: "array",
      cellFormula: true,
    });
    const embSheet = obfEmbedBook.Sheets["DatosGrafico"]!;
    expect(embSheet["B2"].v).toBeCloseTo(17341, 2);
    expect(embSheet["B3"].v).toBeCloseTo(43352.5, 2);
    expect(embSheet["B3"].v / embSheet["B2"].v).toBeCloseTo(25000 / 10000, 6);
    expect(embSheet["B4"].f).toBe("SUM(B2:B3)"); // formula preserved!

    // 5) Redacted media image replaced inside ppt/media/
    expect(obfZip["ppt/media/image1.png"]).toEqual(fakeRedactedPng);

    // 6) Restore full PPTX (including slide text, table amounts, chart cache, and embedded Excel!)
    const restored = restorePptxInPlace(obfPptx, pairs, true);
    expect(restored.extension).toBe("pptx");
    expect(restored.unknown).toEqual([]);
    expect(restored.replacements).toBeGreaterThan(0);

    const restoredZip = unzipSync(restored.bytes);
    const rSlide1 = strFromU8(restoredZip["ppt/slides/slide1.xml"]!);
    expect(rSlide1).toContain("Mercadona S.A.");
    expect(rSlide1).toContain("Carlos Mendoza López");
    expect(rSlide1).toContain("12345678Z");
    expect(rSlide1).toContain('<a:rPr b="1"/>');

    const rSlide2 = strFromU8(restoredZip["ppt/slides/slide2.xml"]!);
    expect(rSlide2).toContain("Mercadona S.A.");
    expect(rSlide2).toContain("Consultora Ibérica S.L.");
    expect(rSlide2).toContain("10000");
    expect(rSlide2).toContain("25000");

    const rChart = strFromU8(restoredZip["ppt/charts/chart1.xml"]!);
    expect(rChart).toContain("Mercadona S.A.");
    expect(rChart).toContain("<c:v>10000</c:v>");
    expect(rChart).toContain("<c:v>25000</c:v>");
    expect(rChart).toContain("<c:v>0.25</c:v>");

    const rEmbedBook = XLSX.read(restoredZip["ppt/embeddings/datos.xlsx"]!, {
      type: "array",
      cellFormula: true,
    });
    const rEmbSheet = rEmbedBook.Sheets["DatosGrafico"]!;
    expect(rEmbSheet["A2"].v).toBe("Mercadona S.A.");
    expect(rEmbSheet["A3"].v).toBe("Consultora Ibérica S.L.");
    expect(rEmbSheet["B2"].v).toBeCloseTo(10000, 2);
    expect(rEmbSheet["B3"].v).toBeCloseTo(25000, 2);

    // Also verify unified restoreDocumentFile handles .pptx cleanly
    const unified = await restoreDocumentFile(
      new File([obfPptx], "presentacion-ia.pptx"),
      pairs,
      true,
    );
    expect(unified.extension).toBe("pptx");
    expect(strFromU8(unzipSync(unified.bytes)["ppt/slides/slide1.xml"]!)).toContain(
      "Carlos Mendoza López",
    );
  });

  it("Caso 3 (Imágenes): detecta dimensiones, calcula cajas de redacción OCR precisas y redacta píxeles", async () => {
    const pngBytes = makeMinimalPng(800, 600);
    expect(imageDimensionsFromBytes(pngBytes)).toEqual({ width: 800, height: 600 });

    const ocrBlock: Block = {
      id: "ocr:1",
      kind: "paragraph",
      location: "Imagen · OCR local (94% confianza)",
      mediaPath: "ppt/media/image1.png",
      text: "Cliente: Mercadona S.A.\nDNI: 12345678Z\nClave: sk_secret_123",
      imageBoxes: [
        // Line 1: "Cliente: Mercadona S.A."
        { start: 0, end: 8, x: 20, y: 30, width: 70, height: 22 },
        { start: 9, end: 18, x: 96, y: 30, width: 95, height: 22 },
        { start: 19, end: 23, x: 196, y: 30, width: 38, height: 22 },
        // Line 2: "DNI: 12345678Z" (offset 24)
        { start: 24, end: 28, x: 20, y: 65, width: 45, height: 22 },
        { start: 29, end: 38, x: 70, y: 65, width: 110, height: 22 },
        // Line 3: "Clave: sk_secret_123" (offset 39)
        { start: 39, end: 45, x: 20, y: 100, width: 55, height: 22 },
        { start: 46, end: 59, x: 80, y: 100, width: 140, height: 22 },
      ],
    };

    // Partial line edits -> should redact ONLY the sensitive words, leaving "Cliente:" and "DNI:" intact!
    const approved = new Map([
      [
        "ocr:1",
        {
          text: "Cliente: [CLIENTE_1]\nDNI: [DNI_1]\n",
        },
      ],
    ]);

    const redactions = buildImageRedactions([ocrBlock], approved);
    expect(redactions).toHaveLength(3);
    expect(redactions[0]).toEqual({
      x: 96,
      y: 30,
      width: 138, // 196+38 - 96
      height: 22,
      replacement: "[CLIENTE_1]",
    });
    expect(redactions[1]).toEqual({
      x: 70,
      y: 65,
      width: 110,
      height: 22,
      replacement: "[DNI_1]",
    });
    expect(redactions[2]).toEqual({
      x: 20,
      y: 100,
      width: 200, // entire suppressed line 3 covered
      height: 22,
      replacement: "",
    });

    // Full block suppression -> redacts every single word box
    const suppressed = buildImageRedactions([ocrBlock], new Map([["ocr:1", { text: "" }]]));
    expect(suppressed).toHaveLength(ocrBlock.imageBoxes!.length);
    expect(suppressed.every((b) => b.replacement === "")).toBe(true);

    // Pure Node fallback returns a safe copy without throwing
    const nodeCopy = await redactImageBytes(pngBytes, "image/png", redactions);
    expect(nodeCopy).toBeInstanceOf(Uint8Array);
    expect(nodeCopy.byteLength).toBe(pngBytes.byteLength);
    expect(nodeCopy).not.toBe(pngBytes);

    // Verify browser/Worker OffscreenCanvas + createImageBitmap pixel redaction path via mocks
    const fillRectCalls: Array<[number, number, number, number]> = [];
    const fillTextCalls: string[] = [];
    const origBitmap = globalThis.createImageBitmap;
    const origCanvas = globalThis.OffscreenCanvas;
    const fakeOutput = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);

    (globalThis as Record<string, unknown>).createImageBitmap = async () => ({
      width: 800,
      height: 600,
      close() {},
    });
    (globalThis as Record<string, unknown>).OffscreenCanvas = class {
      constructor(
        public width: number,
        public height: number,
      ) {}
      getContext() {
        return {
          font: "",
          fillStyle: "",
          strokeStyle: "",
          lineWidth: 1,
          textBaseline: "",
          textAlign: "",
          drawImage() {},
          measureText(s: string) {
            return { width: s.length * 7 };
          },
          fillRect(x: number, y: number, w: number, h: number) {
            fillRectCalls.push([x, y, w, h]);
          },
          strokeRect() {},
          fillText(text: string) {
            fillTextCalls.push(text);
          },
        };
      }
      async convertToBlob() {
        return new Blob([fakeOutput], { type: "image/png" });
      }
    };

    try {
      const redactedPng = await redactImageBytes(pngBytes, "image/png", redactions);
      expect(redactedPng).toEqual(fakeOutput);
      expect(fillRectCalls).toHaveLength(3);
      expect(fillTextCalls).toEqual(["[CLIENTE_1]", "[DNI_1]"]);
    } finally {
      (globalThis as Record<string, unknown>).createImageBitmap = origBitmap;
      (globalThis as Record<string, unknown>).OffscreenCanvas = origCanvas;
    }
  });

  it("Caso 4 (.xlsm con xl/vbaProject.bin): advierte sobre macros y las elimina al reescribir produciendo un .xlsx limpio", async () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ["Cliente", "Importe EUR"],
      ["Mercadona S.A.", 15000],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, "Datos");
    const baseXlsx = new Uint8Array(
      XLSX.write(wb, { type: "array", bookType: "xlsx" }),
    );
    const parts = unzipSync(baseXlsx);

    // Inject macro binaries, macroEnabled Content-Type, and vbaProject relationship
    parts["xl/vbaProject.bin"] = enc.encode("FAKE_VBA_BINARY_PAYLOAD");
    parts["xl/vbaProjectSignature.bin"] = enc.encode("FAKE_VBA_SIG");
    const origCt = strFromU8(parts["[Content_Types].xml"]!);
    parts["[Content_Types].xml"] = enc.encode(
      origCt
        .replace(
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml",
          "application/vnd.ms-excel.sheet.macroEnabled.main+xml",
        )
        .replace(
          "</Types>",
          '<Override PartName="/xl/vbaProject.bin" ContentType="application/vnd.ms-office.vbaProject"/></Types>',
        ),
    );
    const origRels = strFromU8(parts["xl/_rels/workbook.xml.rels"]!);
    parts["xl/_rels/workbook.xml.rels"] = enc.encode(
      origRels.replace(
        "</Relationships>",
        '<Relationship Id="rIdVba" Type="http://schemas.microsoft.com/office/2006/relationships/vbaProject" Target="vbaProject.bin"/></Relationships>',
      ),
    );
    const xlsmBytes = zipSync(parts);

    // 1) Parse .xlsm and verify macro warning
    const parsed = await parseDocument(
      new File([new Uint8Array(xlsmBytes)], "modelo_macros.xlsm"),
      () => {},
    );
    expect(parsed.warnings).toContain(
      "Libro habilitado para macros (.xlsm): el código VBA no se ejecuta y se eliminará al exportar en formato limpio (.xlsx).",
    );
    expect(parsed.blocks.some((b) => b.text === "Mercadona S.A.")).toBe(true);

    // 2) Rewrite in-place -> strips vbaProject.bin, signature, rels, and fixes Content-Types
    const cleanBytes = rewriteXlsxInPlace(xlsmBytes, (sheet, addr) => {
      if (sheet === "Datos" && addr === "A1") return { text: "Cliente" };
      if (sheet === "Datos" && addr === "B1") return { text: "Importe EUR" };
      if (sheet === "Datos" && addr === "A2") return { text: "[CLIENTE_1]" };
      if (sheet === "Datos" && addr === "B2") return { text: "15000", numeric: 15000 };
      return undefined;
    });
    const cleanZip = unzipSync(cleanBytes);
    expect(cleanZip["xl/vbaProject.bin"]).toBeUndefined();
    expect(cleanZip["xl/vbaProjectSignature.bin"]).toBeUndefined();
    const cleanCt = strFromU8(cleanZip["[Content_Types].xml"]!);
    expect(cleanCt).not.toContain("macroEnabled");
    expect(cleanCt).not.toContain("vbaProject");
    expect(cleanCt).toContain(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml",
    );
    expect(strFromU8(cleanZip["xl/_rels/workbook.xml.rels"]!)).not.toContain(
      "vbaProject",
    );

    // Clean workbook opens validly in SheetJS
    const cleanBook = XLSX.read(cleanBytes, { type: "array" });
    expect(cleanBook.Sheets["Datos"]!["A2"].v).toBe("[CLIENTE_1]");
    expect(cleanBook.Sheets["Datos"]!["B2"].v).toBe(15000);

    // Direct stripXlsmMacros helper also strips macros cleanly
    const strippedDirect = unzipSync(stripXlsmMacros(xlsmBytes));
    expect(strippedDirect["xl/vbaProject.bin"]).toBeUndefined();
    expect(strFromU8(strippedDirect["[Content_Types].xml"]!)).not.toContain(
      "macroEnabled",
    );
  });

  it("Caso 5 (Perfiles Micro / Medio / Macro): genera decisiones coherentes y válidas para applyColumns", async () => {
    expect(PROFILES.micro).toMatchObject({
      id: "micro",
      nerMode: "rules",
      enableOcr: false,
      amountAction: "keep",
      dateAction: "keep",
      linkEntities: false,
    });
    expect(PROFILES.medio).toMatchObject({
      id: "medio",
      nerMode: "fast",
      enableOcr: true,
      amountAction: "scale",
      dateAction: "keep",
      linkEntities: true,
    });
    expect(PROFILES.macro).toMatchObject({
      id: "macro",
      nerMode: "onnx",
      enableOcr: true,
      amountAction: "scale",
      dateAction: "generalize",
      linkEntities: true,
    });

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ["Cliente", "Empleado", "Importe EUR", "Fecha", "Clave", "Estado"],
      [
        "Mercadona S.A.",
        "Ana Ruiz Vega",
        42500.5,
        "2026-04-15",
        ["sk", "test", "51Nx92837465192837465192837"].join("_"),
        "Activo",
      ],
      [
        "Mercadona S.A.",
        "Pedro Soto Gil",
        38000,
        "2025-11-02",
        ["sk", "test", "51My81726354081726354081726"].join("_"),
        "Cerrado",
      ],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, "Hoja1");
    const bytes = new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
    const parsed = await parseDocument(new File([bytes], "tabla.xlsx"), () => {});
    const engine = new CaseEngine(parsed.blocks);
    const plans = planColumns(parsed.blocks, engine, 1.5);

    const byHeader = (h: string) => plans.find((p) => p.header === h)!;

    // Micro: rules, keep amounts, keep dates, label (non-linked) PERSONA/CLIENTE, omit SECRETO
    const micro = choicesForProfile(plans, "micro");
    expect(micro[byHeader("Clave").key]).toBe("omit");
    expect(micro[byHeader("Importe EUR").key]).toBe("keep");
    expect(micro[byHeader("Fecha").key]).toBe("keep");
    expect(micro[byHeader("Cliente").key]).toBe("label");
    expect(micro[byHeader("Empleado").key]).toBe("label");
    expect(micro[byHeader("Estado").key]).toBe("keep");
    expect(() => applyColumns(parsed.blocks, [], plans, micro)).not.toThrow();

    // Medio: fast NER, scale amounts, keep dates, link PERSONA/CLIENTE, omit SECRETO
    const medio = choicesForProfile(plans, "medio");
    expect(medio[byHeader("Clave").key]).toBe("omit");
    expect(medio[byHeader("Importe EUR").key]).toBe("scale");
    expect(medio[byHeader("Fecha").key]).toBe("keep");
    expect(medio[byHeader("Cliente").key]).toBe("link");
    expect(medio[byHeader("Empleado").key]).toBe("link");
    const medioEngine = applyColumns(parsed.blocks, [], plans, medio);
    expect(medioEngine.approvedDocument(false).pairs.has("__SCALE_FACTOR__")).toBe(
      true,
    );

    // Macro: onnx NER, scale amounts, generalize dates to year, link PERSONA/CLIENTE, omit SECRETO
    const macro = choicesForProfile(plans, "macro");
    expect(macro[byHeader("Clave").key]).toBe("omit");
    expect(macro[byHeader("Importe EUR").key]).toBe("scale");
    expect(macro[byHeader("Fecha").key]).toBe("generalize");
    expect(macro[byHeader("Cliente").key]).toBe("link");
    expect(macro[byHeader("Empleado").key]).toBe("link");
    const macroEngine = applyColumns(parsed.blocks, [], plans, macro);
    const macroDoc = macroEngine.approvedDocument(false);
    const fechaCell = parsed.blocks.find((b) => b.location === "Hoja1!D2")!;
    expect(macroDoc.values.get(fechaCell.id)?.text).toBe("2026");
  });
});
