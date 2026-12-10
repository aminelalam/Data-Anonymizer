import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { strFromU8, unzipSync } from "fflate";
import * as XLSX from "xlsx";

test("flujo completo round-trip: Excel original ofuscado, copia cifrada .pliegomap y restauración de archivo modificado por IA", async ({
  page,
}) => {
  // 1. Build a multi-sheet styled Excel with formulas and PII
  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.aoa_to_sheet([
    ["Empleado", "IBAN", "Salario Bruto", "Proveedor"],
    ["Ana Ruiz Vega", "ES91 2100 0418 4502 0005 1332", 42500.5, "Logística Sur S.L."],
    ["Pedro Soto Gil", "ES79 2100 0813 6101 2345 6789", 38000, "Logística Sur S.L."],
    ["Total", "", 80500.5, ""],
  ]);
  ws1["C2"].z = "#,##0.00";
  ws1["C3"].z = "#,##0.00";
  ws1["C4"].f = "SUM(C2:C3)";
  ws1["C4"].z = "#,##0.00";
  XLSX.utils.book_append_sheet(wb, ws1, "Nóminas");

  const ws2 = XLSX.utils.aoa_to_sheet([
    ["Cliente", "Importe"],
    ["Logística Sur S.L.", 80500.5],
  ]);
  ws2["B2"].f = "Nóminas!C4";
  XLSX.utils.book_append_sheet(wb, ws2, "Resumen");

  const sourceBuffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

  await page.goto("/");
  await page.locator("input[type=file]").setInputFiles({
    name: "nominas-q4.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: sourceBuffer,
  });

  // Check Spanish headers were recognized automatically
  await expect(page.getByLabel("Acción para Empleado")).toHaveValue("label");
  await expect(page.getByLabel("Acción para IBAN")).toHaveValue("label");
  await expect(page.getByLabel("Acción para Proveedor")).toHaveValue("label");
  await page.getByLabel("Acción para Proveedor").selectOption("link");
  await page.getByLabel("Acción para Salario Bruto").selectOption("keep");

  // Switch to sheet 2 and link Cliente too
  await page.getByLabel("Revisar hoja").selectOption("Resumen");
  await page.getByLabel("Acción para Cliente").selectOption("link");
  await page.getByLabel("Acción para Importe").selectOption("keep");

  await page.getByRole("button", { name: "Ver tabla preparada" }).click();

  // 2. Download full in-place obfuscated Excel preserving both sheets + formulas
  const dlObf = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Descargar Excel original ofuscado (.xlsx)" })
    .click();
  const obfFile = await dlObf;
  expect(obfFile.suggestedFilename()).toBe("nominas-q4-ofuscado.xlsx");
  const obfBytes = await readFile((await obfFile.path())!);

  // Verify zero leaks inside the ZIP and both sheets + formulas intact
  const obfXml = Object.values(unzipSync(obfBytes))
    .map((u) => strFromU8(u))
    .join("\n");
  for (const leak of ["Ana Ruiz Vega", "Pedro Soto Gil", "ES91 2100", "Logística Sur"]) {
    expect(obfXml).not.toContain(leak);
  }
  const obfBook = XLSX.read(obfBytes, { type: "buffer", cellFormula: true });
  expect(obfBook.SheetNames).toEqual(["Nóminas", "Resumen"]);
  expect(obfBook.Sheets["Nóminas"]!["C4"].f).toBe("SUM(C2:C3)");
  expect(obfBook.Sheets["Resumen"]!["B2"].f).toBe("Nóminas!C4");

  // 3. Save map with custom label and download encrypted .pliegomap backup
  await page
    .getByRole("button", { name: "Guardar mapa de esta selección" })
    .click();
  await page
    .getByLabel("Referencia del mapa (opcional)")
    .fill("Auditoría Q4");
  const password = "ClaveSeguraDePrueba2026";
  await page.getByLabel("Contraseña del nuevo mapa").fill(password);
  await page.getByRole("button", { name: "Guardar mapa cifrado" }).click();
  await expect(page.getByText(/Mapa guardado · Auditoría Q4/)).toBeVisible();

  const dlMap = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Descargar copia cifrada (.pliegomap)" })
    .click();
  const mapFile = await dlMap;
  const mapJson = await readFile((await mapFile.path())!, "utf8");
  expect(mapJson).toContain('"format": "pliegomap"');
  expect(mapJson).not.toContain("Ana Ruiz Vega");
  expect(mapJson).not.toContain(password);

  // 4. Close case, reload, delete from IndexedDB, then re-import .pliegomap!
  await page.getByRole("button", { name: "Cerrar caso" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Abrir un mapa guardado" }).click();
  await page.getByRole("button", { name: "Eliminar este mapa" }).click();
  await page.getByRole("button", { name: "Confirmar eliminación" }).click();
  await expect(
    page.getByText("Todavía no hay mapas guardados en este navegador."),
  ).toBeVisible();

  await page
    .getByLabel("Importar archivo de mapa cifrado")
    .setInputFiles({
      name: "auditoria-q4.pliegomap",
      mimeType: "application/json",
      buffer: Buffer.from(mapJson),
    });
  await expect(page.getByLabel("Mapa de la consulta")).toContainText(
    "Auditoría Q4",
  );
  await page.getByLabel("Contraseña del mapa", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Abrir para restaurar" }).click();

  // 5. Simulate AI editing the obfuscated Excel (adding an AI summary column)
  const personTag = String(obfBook.Sheets["Nóminas"]!["A2"].v);
  const clientTag = String(obfBook.Sheets["Nóminas"]!["D2"].v);
  obfBook.Sheets["Nóminas"]!["E1"] = { t: "s", v: "Comentario IA" };
  obfBook.Sheets["Nóminas"]!["E2"] = {
    t: "s",
    v: `OK: ${personTag} (${clientTag})`,
  };
  obfBook.Sheets["Nóminas"]!["!ref"] = "A1:E4";
  const aiEditedBuffer = XLSX.write(obfBook, {
    type: "buffer",
    bookType: "xlsx",
  });

  // 6. Upload AI-edited Excel directly in the document-restore dropzone!
  await page.getByRole("tab", { name: /Insertar documento/ }).click();
  await page
    .getByLabel("Documento modificado para restaurar")
    .setInputFiles({
      name: "nominas-ia.xlsx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer: aiEditedBuffer,
    });
  await expect(
    page.getByText(/Documento restaurado \(\d+ bloques\/celdas actualizados\)/),
  ).toBeVisible();

  const dlRestored = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Descargar documento restaurado" })
    .click();
  const restoredFile = await dlRestored;
  expect(restoredFile.suggestedFilename()).toBe("nominas-ia-restaurado.xlsx");

  const finalBook = XLSX.read(await readFile((await restoredFile.path())!), {
    type: "buffer",
    cellFormula: true,
  });
  expect(finalBook.SheetNames).toEqual(["Nóminas", "Resumen"]);
  expect(finalBook.Sheets["Nóminas"]!["A2"].v).toBe("Ana Ruiz Vega");
  expect(finalBook.Sheets["Nóminas"]!["B2"].v).toBe(
    "ES91 2100 0418 4502 0005 1332",
  );
  expect(finalBook.Sheets["Nóminas"]!["D2"].v).toBe("Logística Sur S.L.");
  expect(finalBook.Sheets["Nóminas"]!["E2"].v).toBe(
    "OK: Ana Ruiz Vega (Logística Sur S.L.)",
  );
  expect(finalBook.Sheets["Nóminas"]!["C4"].f).toBe("SUM(C2:C3)");
  expect(finalBook.Sheets["Resumen"]!["A2"].v).toBe("Logística Sur S.L.");
});

test("TextReview permite etiquetar todas las apariciones de un nombre omitido con una etiqueta reversible", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("input[type=file]").setInputFiles({
    name: "acuerdo.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "Contrato con Iberdrola para 2026. Iberdrola enviará el informe.",
    ),
  });
  const field = page.getByRole("textbox", { name: /^Original de / });
  await field.focus();
  await field.press("Home");
  for (let i = 0; i < "Contrato con ".length; i++)
    await field.press("ArrowRight");
  for (let i = 0; i < "Iberdrola".length; i++)
    await field.press("Shift+ArrowRight");
  await page
    .getByRole("button", { name: "Etiquetar todas las apariciones" })
    .click();
  await expect(page.locator(".passage pre")).toHaveText(
    "Contrato con [DATO_1] para 2026. [DATO_1] enviará el informe.",
  );
  await page.getByLabel("He leído lo que sigue visible").check();
  await page.getByRole("button", { name: "Ver resultado" }).click();
  await expect(page.locator(".result pre")).toHaveText(
    "Contrato con [DATO_1] para 2026. [DATO_1] enviará el informe.",
  );
  await page.getByRole("button", { name: "Restaurar respuesta" }).click();
  await page
    .getByLabel("Respuesta del chat")
    .fill("Resumen para [DATO\\_1]: aprobado.");
  await page.getByRole("button", { name: "Ver restauración" }).click();
  await expect(page.locator(".response-review pre")).toHaveText(
    "Resumen para Iberdrola: aprobado.",
  );
});
