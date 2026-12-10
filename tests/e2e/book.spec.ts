import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
test("libro completo, cuatro menciones y copia exacta de la segunda hoja", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.getByText("Diccionario del caso", { exact: true }).click();
  await page
    .getByPlaceholder("CLIENTE|Taller Lumbre|Lumbre")
    .fill("PERSONA|Nila Bruma");
  await page
    .locator("input[type=file]")
    .setInputFiles("tests/fixtures/documentos/aceptacion/libro.xlsx");
  await page.getByRole("heading", { name: "Revisar contenido" }).waitFor();
  await page
    .getByRole("button", { name: /Revisar celda por celda|Revisión detallada/ })
    .click();
  for (let i = 0; i < 50; i++) {
    const next = page.getByRole("button", { name: "Ir al pendiente" });
    if (await next.isDisabled()) break;
    await next.click();
    const item = page
      .locator(".finding > button")
      .filter({ hasNotText: "✓" })
      .first();
    await item.click();
    const person = (await item.innerText()).includes("Nila Bruma");
    await page
      .getByLabel("Decisión", { exact: true })
      .selectOption(person ? "replace" : "keep");
    await page.getByLabel("Confirmo todas").check();
    await page.getByRole("button", { name: "Aplicar decisión" }).click();
    await expect(page.locator(".edit")).toHaveCount(0);
  }
  await page.getByRole("button", { name: "Aprobar y transformar" }).click();
  await page.getByRole("combobox").selectOption("Posición revisada");
  await page.getByLabel("Celda o rango").fill("B2:D4");
  await page.getByRole("button", { name: "Validar selección" }).click();
  await page.getByRole("button", { name: "Copiar selección" }).click();
  const expected = JSON.parse(
    await readFile("tests/fixtures/oraculos/aceptacion.json", "utf8"),
  )["libro.xlsx"].resultadoTrasConfirmar;
  expect(
    (await page.evaluate(() => navigator.clipboard.readText())) === expected,
  ).toBe(true);
});
