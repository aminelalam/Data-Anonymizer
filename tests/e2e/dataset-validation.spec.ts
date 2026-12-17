import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import * as XLSX from "xlsx";

const caso = (rel: string) => resolve("tests/dataset/casos", rel);

test.describe("Dataset integral E2E · OCR, PDF in-place, Multi-doc, Restauración y NER", () => {
  test("Stage 0 tab 'Restaurar desde IA' visible en primer plano restaura XLSX modificado con .pliegomap", async ({
    page,
  }) => {
    await page.goto("/");
    // Generate an obfuscated workbook + map first
    await page.locator("input[type=file]").setInputFiles(caso("01-rrhh-nominas.xlsx"));
    await page.getByLabel("Acción para Salario Bruto").selectOption("keep");
    await page.getByRole("button", { name: "Ver tabla preparada" }).click();

    const dlObf = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Descargar Excel original ofuscado (.xlsx)" })
      .click();
    const obfBytes = await readFile((await (await dlObf).path())!);

    await page
      .getByRole("button", { name: "Guardar mapa de esta selección" })
      .click();
    const pwd = "PasswordDataset2026";
    await page.getByLabel("Contraseña del nuevo mapa").fill(pwd);
    await page.getByRole("button", { name: "Guardar mapa cifrado" }).click();
    await expect(page.getByText(/Mapa guardado · 01-rrhh-nominas/)).toBeVisible();

    const dlMap = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Descargar copia cifrada (.pliegomap)" })
      .click();
    const mapBytes = await readFile((await (await dlMap).path())!);

    // Simulate AI editing the obfuscated workbook
    const obfBook = XLSX.read(obfBytes, { type: "buffer" });
    const personTag = String(obfBook.Sheets["Nóminas 2026"]!["A2"].v);
    obfBook.Sheets["Nóminas 2026"]!["F1"] = { t: "s", v: "Nota IA" };
    obfBook.Sheets["Nóminas 2026"]!["F2"] = { t: "s", v: `OK ${personTag}` };
    obfBook.Sheets["Nóminas 2026"]!["!ref"] = "A1:F4";
    const aiBuf = XLSX.write(obfBook, { type: "buffer", bookType: "xlsx" });

    // Close and use top-level 'Restaurar desde IA' tab directly!
    await page.getByRole("button", { name: "Cerrar caso" }).click();
    await page.getByRole("button", { name: "Restaurar desde IA" }).click();
    await expect(
      page.getByRole("heading", { name: "Restaurar documento o respuesta de la IA" }),
    ).toBeVisible();

    await page
      .getByLabel("Importar archivo de mapa cifrado")
      .setInputFiles({
        name: "nominas.pliegomap",
        mimeType: "application/json",
        buffer: mapBytes,
      });
    await page.getByLabel("Contraseña del mapa", { exact: true }).fill(pwd);
    await page.getByRole("button", { name: "Abrir para restaurar" }).click();

    await page
      .getByLabel("Documento modificado para restaurar")
      .setInputFiles({
        name: "ia-editado.xlsx",
        mimeType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        buffer: aiBuf,
      });
    await expect(
      page.getByText(/Documento restaurado \(\d+ bloques\/celdas actualizados\)/),
    ).toBeVisible();
    const dlRestored = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Descargar documento restaurado" })
      .click();
    const finalBook = XLSX.read(
      await readFile((await (await dlRestored).path())!),
      { type: "buffer" },
    );
    expect(finalBook.Sheets["Nóminas 2026"]!["F2"].v).toBe("OK Ana Ruiz Vega");
  });

  test("PDF original con layout: exporta PDF redactado sin texto oculto y restaura", async ({
    page,
  }) => {
    await page.goto("/");
    await page
      .locator("input[type=file]")
      .setInputFiles(caso("03-finanzas-factura.pdf"));
    await page.getByRole("button", { name: /Ocultar las .* coincidencias/ }).click();
    await page.getByLabel("He leído lo que sigue visible").check();
    await page.getByRole("button", { name: "Ver resultado" }).click();

    const dlPdf = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Descargar PDF original ofuscado (.pdf)" })
      .click();
    const pdfFile = await dlPdf;
    expect(pdfFile.suggestedFilename()).toBe("03-finanzas-factura-ofuscado.pdf");
    const pdfBytes = await readFile((await pdfFile.path())!);
    expect(pdfBytes.subarray(0, 5).toString()).toBe("%PDF-");

    // Restore that exact obfuscated PDF in-place via Restaurar respuesta -> Insertar documento
    await page.getByRole("button", { name: "Restaurar respuesta" }).click();
    await page.getByRole("tab", { name: /Insertar documento/ }).click();
    await page
      .getByLabel("Documento modificado para restaurar")
      .setInputFiles({
        name: "03-finanzas-factura-ofuscado.pdf",
        mimeType: "application/pdf",
        buffer: pdfBytes,
      });
    await expect(
      page.getByText(/Documento restaurado \(\d+ bloques\/celdas actualizados\)/),
    ).toBeVisible();
    const dlRestPdf = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Descargar documento restaurado" })
      .click();
    const restPdfBytes = await readFile((await (await dlRestPdf).path())!);
    expect(restPdfBytes.subarray(0, 5).toString()).toBe("%PDF-");

    // Re-open the obfuscated PDF in Pliego to verify ZERO leaked text in extracted text layer
    await page.getByRole("button", { name: "Cerrar caso" }).click();
    await page.locator("input[type=file]").setInputFiles({
      name: "03-ofuscado.pdf",
      mimeType: "application/pdf",
      buffer: pdfBytes,
    });
    const text = await page.locator(".passage textarea").first().inputValue();
    expect(text).not.toContain("12345678Z");
    expect(text).not.toContain("Mercadona S.A.");
    expect(text).not.toContain("facturacion@example.invalid");
    expect(text).toMatch(/\[[A-Z_]+_\d+\]/);
  });

  test("OCR 100% offline en imagen PNG y PDF escaneado sin peticiones externas", async ({
    page,
  }) => {
    const requests: string[] = [];
    page.on("request", (r) => requests.push(r.url()));
    await page.goto("/");
    const expectedOrigin = new URL(page.url()).origin;

    // 1. Direct PNG OCR
    await page
      .locator("input[type=file]")
      .setInputFiles(caso("04-ticket-imagen.png"));
    await expect(
      page.getByRole("heading", { name: "Revisar contenido" }),
    ).toBeVisible({ timeout: 45_000 });
    const pngText = await page.locator(".passage textarea").first().inputValue();
    expect(pngText).toContain("A46103834");
    expect(pngText).toContain("Mercadona S.A.");
    expect(pngText).toContain("ES91 2100 0418 4502 0005 1332");

    // 2. Scanned PDF OCR
    await page.getByRole("button", { name: "Cerrar caso" }).click();
    await page
      .locator("input[type=file]")
      .setInputFiles(caso("04-escaneado-factura.pdf"));
    await expect(
      page.getByRole("heading", { name: "Revisar contenido" }),
    ).toBeVisible({ timeout: 45_000 });
    const pdfOcrText = await page.locator(".passage textarea").first().inputValue();
    expect(pdfOcrText).toContain("A46103834");
    expect(pdfOcrText).toContain("Mercadona S.A.");

    expect(
      requests.every((u) => new URL(u).origin === expectedOrigin),
    ).toBe(true);
  });

  test("NER Nivel 2 (BETO ONNX int8 offline) detecta entidades fuera de diccionario y sin red externa", async ({
    page,
  }) => {
    const requests: string[] = [];
    page.on("request", (r) => requests.push(r.url()));
    await page.goto("/");
    const expectedOrigin = new URL(page.url()).origin;

    await page.getByRole("button", { name: "Texto pegado" }).click();
    await page
      .getByLabel("Modo de detección NER")
      .selectOption("onnx");
    await page
      .getByLabel("Texto para analizar")
      .fill(
        "Ayer cerramos el contrato entre Bram van Dijk y Nébula Labs en Alcobendas.",
      );
    await page.getByRole("button", { name: "Analizar texto" }).click();
    await page.getByRole("button", { name: "Revisión detallada" }).click();

    // BETO ONNX should detect at least one NER hit on entities outside the INE list
    await expect(page.locator(".ner-hit").first()).toBeVisible({
      timeout: 60_000,
    });
    expect(
      requests.every((u) => new URL(u).origin === expectedOrigin),
    ).toBe(true);
  });

  test("Expediente multi-documento (DOCX + XLSX + PDF) comparte etiquetas y exporta ZIP completo", async ({
    page,
  }) => {
    await page.goto("/");
    await page
      .locator("input[type=file]")
      .setInputFiles([
        caso("11-expediente-multidoc/contrato.docx"),
        caso("11-expediente-multidoc/facturas.xlsx"),
        caso("11-expediente-multidoc/anexo.pdf"),
      ]);
    await expect(page.getByText("Expediente (3 documentos)")).toBeVisible();

    // Test global search in DetailedReview
    await page
      .getByPlaceholder(/Buscar nombre, DNI, correo/)
      .fill("carlos.mendoza");
    await expect(page.locator("article").first()).toContainText(
      "carlos.mendoza@example.invalid",
    );
    await page.getByRole("button", { name: /Limpiar filtros/ }).click();

    await page.getByRole("button", { name: /Sustituir \d+ pendientes/ }).click();
    await page.getByLabel("He leído el texto que sigue visible.").check();
    await page.getByRole("button", { name: "Aprobar y transformar" }).click();

    const dlZip = page.waitForEvent("download");
    await page
      .getByRole("button", {
        name: /Descargar expediente completo ofuscado \(\.zip/,
      })
      .click();
    const zipBytes = await readFile((await (await dlZip).path())!);
    const zipEntries = unzipSync(zipBytes);
    expect(Object.keys(zipEntries).sort()).toEqual([
      "anexo-ofuscado.pdf",
      "contrato-ofuscado.docx",
      "facturas-ofuscado.xlsx",
    ]);
    const docxXml = strFromU8(
      unzipSync(zipEntries["contrato-ofuscado.docx"]!)["word/document.xml"]!,
    );
    expect(docxXml).not.toContain("Carlos Mendoza");
    expect(docxXml).not.toContain("12345678Z");
  });

  test("UX/UI escritorio y móvil (390px): .guide-submit elevado, sin desbordamiento horizontal y copy honesto", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: "Probar con incidencias" }).click();
    await expect(
      page.locator('option[value="keep"]').first(),
    ).toHaveText("Conservar valor (solo sustituye patrones detectados)");
    const shadow = await page
      .locator(".guide-submit")
      .evaluate((el) => getComputedStyle(el).boxShadow);
    expect(shadow).not.toBe("none");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });

  test("Caso extremo · Nivel 2 BETO ONNX sin pistas de rol/título y con nombres extranjeros/regionales, 100% offline", async ({
    page,
  }) => {
    const requests: string[] = [];
    const errors: string[] = [];
    page.on("request", (r) => requests.push(r.url()));
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/");
    const expectedOrigin = new URL(page.url()).origin;

    await page.getByRole("button", { name: "Texto pegado" }).click();
    await page.getByLabel("Modo de detección NER").selectOption("onnx");
    await page
      .getByLabel("Texto para analizar")
      .fill(
        "En la reunión de Bilbao, Iñaki Etxebarria, Núria Puigdomènech, Bram van Dijk y Sébastien Lefèvre negociaron con Telefónica Tech y CaixaBank sobre la sede de Alcobendas.",
      );
    await page.getByRole("button", { name: "Analizar texto" }).click();
    await page.getByRole("button", { name: "Revisión detallada" }).click();

    await expect(page.locator(".ner-hit").first()).toBeVisible({
      timeout: 60_000,
    });
    const hitCount = await page.locator(".ner-hit").count();
    expect(hitCount).toBeGreaterThanOrEqual(3);
    expect(errors).toEqual([]);
    expect(
      requests.every((u) => new URL(u).origin === expectedOrigin),
    ).toBe(true);
  });

  test("Caso extremo · Escalado proporcional de columnas en Excel conserva ratios y restaura el libro original", async ({
    page,
  }) => {
    await page.goto("/");
    await page.locator("input[type=file]").setInputFiles(caso("01-rrhh-nominas.xlsx"));

    const salSelect = page.getByLabel("Acción para Salario Bruto");
    await expect(salSelect).toHaveValue("keep");
    await salSelect.selectOption("scale");
    await expect(page.locator(".guide-submit")).toContainText("escaladas");

    await page.getByRole("button", { name: "Ver tabla preparada" }).click();
    const dlObf = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Descargar Excel original ofuscado (.xlsx)" })
      .click();
    const obfBytes = await readFile((await (await dlObf).path())!);
    const obfBook = XLSX.read(obfBytes, { type: "buffer", cellFormula: true });
    const d2 = Number(obfBook.Sheets["Nóminas 2026"]!["D2"].v);
    const d3 = Number(obfBook.Sheets["Nóminas 2026"]!["D3"].v);
    expect(d2).not.toBeCloseTo(42500.5, 1);
    expect(d3).not.toBeCloseTo(38000, 1);
    // Exact proportionality invariance: d2 / d3 === 42500.5 / 38000
    expect(d2 / d3).toBeCloseTo(42500.5 / 38000, 3);
    expect(obfBook.Sheets["Nóminas 2026"]!["D4"].f).toBe("SUM(D2:D3)");

    // Restore via Restaurar respuesta -> Insertar documento
    await page.getByRole("button", { name: "Restaurar respuesta" }).click();
    await page.getByRole("tab", { name: /Insertar documento/ }).click();
    await page
      .getByLabel("Documento modificado para restaurar")
      .setInputFiles({
        name: "nominas-escaladas.xlsx",
        mimeType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        buffer: obfBytes,
      });
    await expect(
      page.getByText(/Documento restaurado \(\d+ bloques\/celdas actualizados\)/),
    ).toBeVisible();
    const dlRest = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Descargar documento restaurado" })
      .click();
    const restBook = XLSX.read(
      await readFile((await (await dlRest).path())!),
      { type: "buffer" },
    );
    expect(Number(restBook.Sheets["Nóminas 2026"]!["D2"].v)).toBeCloseTo(42500.5, 2);
    expect(Number(restBook.Sheets["Nóminas 2026"]!["D3"].v)).toBeCloseTo(38000, 2);
    expect(restBook.Sheets["Nóminas 2026"]!["A2"].v).toBe("Ana Ruiz Vega");
  });

  test("Flujo rápido en 1 clic salta pantalla de mapeo, escala importes y permite guardar mapa con TTL", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByLabel("Nivel de ofuscación").selectOption("medio");
    await page
      .getByRole("checkbox", { name: /Modo rápido en 1 clic/i })
      .check();

    const dlPromise = page.waitForEvent("download");
    await page.locator("input[type=file]").setInputFiles(caso("01-rrhh-nominas.xlsx"));
    const dl = await dlPromise;
    expect(dl.suggestedFilename()).toMatch(/-ofuscado\.xlsx$/);

    // Landed straight on Stage 2 (Resultado) without ever entering ColumnReview
    await expect(page.getByRole("heading", { level: 1, name: "Resultado" })).toBeVisible();
    await expect(page.getByText(/Ofuscación directa completada/)).toBeVisible();

    const obfBytes = await readFile((await dl.path())!);
    const obfBook = XLSX.read(obfBytes, { type: "buffer", cellFormula: true });
    expect(String(obfBook.Sheets["Nóminas 2026"]!["A2"].v)).toMatch(/^\[/);
    expect(String(obfBook.Sheets["Nóminas 2026"]!["A2"].v)).not.toContain("Ana Ruiz");
    const d2 = Number(obfBook.Sheets["Nóminas 2026"]!["D2"].v);
    const d3 = Number(obfBook.Sheets["Nóminas 2026"]!["D3"].v);
    expect(d2 / d3).toBeCloseTo(42500.5 / 38000, 3);

    // Verify TTL selector is present when saving map
    await page.getByRole("button", { name: "Guardar mapa de esta selección" }).click();
    await page.getByLabel("Caducidad en este navegador").selectOption("3");
    await page.getByLabel("Contraseña del nuevo mapa").fill("FastFlowTtl2026");
    await page.getByRole("button", { name: "Guardar mapa cifrado" }).click();
    await expect(page.getByText(/Mapa guardado ·/)).toBeVisible();

    // A map holding scaled amounts must reopen in a later session and restore the book
    await page.getByRole("button", { name: "Cerrar caso" }).click();
    await page.getByRole("button", { name: "Restaurar desde IA" }).click();
    await page
      .getByLabel("Contraseña del mapa", { exact: true })
      .fill("FastFlowTtl2026");
    await page.getByRole("button", { name: "Abrir para restaurar" }).click();
    await page.getByLabel("Documento modificado para restaurar").setInputFiles({
      name: "nominas-escaladas.xlsx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer: obfBytes,
    });
    await expect(page.getByText(/Documento restaurado \(/)).toBeVisible();
    const dlRestored = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Descargar documento restaurado" })
      .click();
    const restored = XLSX.read(
      await readFile((await (await dlRestored).path())!),
      { type: "buffer" },
    ).Sheets["Nóminas 2026"]!;
    expect(restored["A2"].v).toBe("Ana Ruiz Vega");
    expect(Number(restored["D2"].v)).toBeCloseTo(42500.5, 2);
  });

  test("PowerPoint (.pptx) ofuscado y restaurado in-place en modo rápido sin fugas", async ({
    page,
  }) => {
    const pptxBytes = zipSync({
      "[Content_Types].xml": strToU8(
        '<?xml version="1.0" encoding="UTF-8"?>' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>' +
          '<Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>' +
          "</Types>",
      ),
      "ppt/presentation.xml": strToU8(
        '<?xml version="1.0" encoding="UTF-8"?>' +
          '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
          '<p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>',
      ),
      "ppt/_rels/presentation.xml.rels": strToU8(
        '<?xml version="1.0" encoding="UTF-8"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>' +
          "</Relationships>",
      ),
      "ppt/slides/slide1.xml": strToU8(
        '<?xml version="1.0" encoding="UTF-8"?>' +
          '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
          "<p:cSld><p:spTree><p:sp><p:txBody>" +
          "<a:p><a:r><a:t>Comité Minsait: cliente Ana Ruiz Vega (DNI 12345678Z, correo ana.ruiz@ejemplo.es)</a:t></a:r></a:p>" +
          "</p:txBody></p:sp></p:spTree></p:cSld></p:sld>",
      ),
    });

    await page.goto("/");
    await page
      .getByRole("checkbox", { name: /Modo rápido en 1 clic/i })
      .check();
    const dlObf = page.waitForEvent("download");
    await page.locator("input[type=file]").setInputFiles({
      name: "comite-direccion.pptx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      buffer: Buffer.from(pptxBytes),
    });
    const obfDl = await dlObf;
    expect(obfDl.suggestedFilename()).toBe("comite-direccion-ofuscado.pptx");
    const obfBytes = await readFile((await obfDl.path())!);
    const obfSlide = strFromU8(unzipSync(new Uint8Array(obfBytes))["ppt/slides/slide1.xml"]!);
    expect(obfSlide).not.toContain("12345678Z");
    expect(obfSlide).not.toContain("ana.ruiz@ejemplo.es");
    expect(obfSlide).not.toContain("Ana Ruiz Vega");
    expect(obfSlide).toContain("[DNI_1]");
    expect(obfSlide).toContain("[CORREO_1]");

    // Restore PPTX in-place via Restaurar respuesta -> Insertar documento
    await page.getByRole("button", { name: "Restaurar respuesta" }).click();
    await page.getByRole("tab", { name: /Insertar documento/ }).click();
    await page
      .getByLabel("Documento modificado para restaurar")
      .setInputFiles({
        name: "comite-direccion-ia.pptx",
        mimeType:
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        buffer: obfBytes,
      });
    await expect(
      page.getByText(/Documento restaurado \(\d+ bloques\/celdas actualizados\)/),
    ).toBeVisible();
    const dlRest = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Descargar documento restaurado" })
      .click();
    const restBytes = await readFile((await (await dlRest).path())!);
    const restSlide = strFromU8(unzipSync(new Uint8Array(restBytes))["ppt/slides/slide1.xml"]!);
    expect(restSlide).toContain("12345678Z");
    expect(restSlide).toContain("ana.ruiz@ejemplo.es");
    expect(restSlide).toContain("Ana Ruiz Vega");
  });

  test("Imagen PNG escaneada exporta imagen con píxeles redactados destructivamente sin red externa", async ({
    page,
  }) => {
    const externalRequests: string[] = [];
    page.on("request", (req) => {
      const url = req.url();
      if (
        !url.startsWith("http://127.0.0.1:") &&
        !url.startsWith("blob:") &&
        !url.startsWith("data:")
      ) {
        externalRequests.push(url);
      }
    });

    const origPng = await readFile(caso("04-ticket-imagen.png"));
    await page.goto("/");
    await page
      .getByRole("checkbox", { name: /Modo rápido en 1 clic/i })
      .check();

    const dlPromise = page.waitForEvent("download");
    await page.locator("input[type=file]").setInputFiles(caso("04-ticket-imagen.png"));
    const dl = await dlPromise;
    expect(dl.suggestedFilename()).toBe("04-ticket-imagen-ofuscado.png");

    const redactedBytes = await readFile((await dl.path())!);
    // Valid PNG magic header 89 50 4E 47
    expect(redactedBytes[0]).toBe(0x89);
    expect(redactedBytes[1]).toBe(0x50);
    expect(redactedBytes[2]).toBe(0x4e);
    expect(redactedBytes[3]).toBe(0x47);
    // Re-encoded via OffscreenCanvas with redaction rectangles -> different bytes from original
    expect(Buffer.compare(origPng, redactedBytes)).not.toBe(0);
    expect(externalRequests).toEqual([]);
  });
});
