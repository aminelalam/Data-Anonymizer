import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { strFromU8, unzipSync } from "fflate";
import * as XLSX from "xlsx";

test("descarga sin red el rango validado con celdas exactas, vacíos y números", async ({
  page,
  context,
}) => {
  const literal = "  revisión de ejemplo@example.invalid\nsegunda línea  ";
  const source = XLSX.utils.book_new();
  const data = XLSX.utils.aoa_to_sheet([
    ["Ticket", "Descripción", "Segundos", "Observación"],
    ["INC8000001", literal, 375, "FUERA_DE_RANGO"],
    ["INC8000001", "FILA_OCULTA", 310, ""],
    ["INC8000001", "=2+2", 0, ""],
  ]);
  data["!rows"] = [{}, {}, { hidden: true }];
  data.C2.f = "300+75";
  data.B2.c = [{ a: "AUTOR_DE_ORIGEN", t: "NOTA_PRIVADA" }];
  data.B2.l = { Target: "https://example.invalid/ENLACE_PRIVADO" };
  XLSX.utils.book_append_sheet(source, data, "Hoja confidencial");
  XLSX.utils.book_append_sheet(
    source,
    XLSX.utils.aoa_to_sheet([["OTRA_HOJA"]]),
    "Anexo",
  );
  source.Props = { Author: "AUTOR_DE_ORIGEN" };
  await page.setViewportSize({ width: 390, height: 840 });
  await page.goto("/");
  await page.getByText("Más opciones").click();
  await page.getByRole("button", { name: "Preparar recursos" }).click();
  await expect(
    page.getByRole("button", { name: "Recursos preparados" }),
  ).toBeVisible();
  await context.setOffline(true);
  await page.locator("input[type=file]").setInputFiles({
    name: "origen-privado.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: XLSX.write(source, { type: "buffer", bookType: "xlsx" }),
  });
  const action = page.getByLabel("Acción para Descripción");
  await action.selectOption({ label: "Dejar exactamente como está" });
  await expect(action).toHaveAccessibleDescription(
    /incluidos nombres, correos/,
  );
  await page
    .getByRole("button", { name: "Ver tabla preparada" })
    .press("Enter");
  const downloadButton = page.getByRole("button", {
    name: "Descargar Excel (.xlsx)",
  });
  await expect(downloadButton).toBeEnabled();
  await page.getByText("Cambiar la selección que se copiará").click();
  await page.getByLabel("Celda o rango").fill("A2:C4");
  await expect(downloadButton).toHaveCount(0);
  await page.getByRole("button", { name: "Validar selección" }).click();
  const expected = [
    ["[TICKET_1]", literal, "375"],
    ["[TICKET_1]", "=2+2", "0"],
  ];
  await expect(page.locator(".result pre").first()).toHaveText(
    JSON.stringify(expected),
    { useInnerText: false },
  );
  const receive = page.waitForEvent("download");
  await downloadButton.press("Enter");
  const file = await receive;
  expect(file.suggestedFilename()).toBe("seleccion.xlsx");
  const bytes = await readFile((await file.path())!);
  const book = XLSX.read(bytes, { type: "buffer" });
  expect(book.SheetNames).toEqual(["Selección"]);
  const sheet = book.Sheets["Selección"];
  expect(XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false })).toEqual(
    expected,
  );
  expect(sheet.B2.t).toBe("s");
  expect(sheet.C1.t).toBe("n");
  expect(sheet.C2.v).toBe(0);
  const parts = unzipSync(bytes);
  const xml = Object.values(parts)
    .map((p) => strFromU8(p))
    .join("\n");
  for (const marker of [
    "<f>",
    "FUERA_DE_RANGO",
    "FILA_OCULTA",
    "OTRA_HOJA",
    "AUTOR_DE_ORIGEN",
    "NOTA_PRIVADA",
    "ENLACE_PRIVADO",
    "Hoja confidencial",
    "origen-privado",
    "INC8000001",
  ])
    expect(xml.includes(marker)).toBe(false);
  await page.getByRole("button", { name: /Volver a revisión/ }).click();
  await action.selectOption("keep");
  await expect(downloadButton).toHaveCount(0);
  await page.getByRole("button", { name: "Ver tabla preparada" }).click();
  await expect(
    page.getByRole("table", { name: "Tabla preparada para copiar" }),
  ).toContainText("[CORREO_");
  await expect(
    page.getByRole("table", { name: "Tabla preparada para copiar" }),
  ).not.toContainText("ejemplo@example.invalid");
});
