import { test, expect } from "@playwright/test";
import { resolve } from "node:path";
import { readFile } from "node:fs/promises";
const fixture = (name: string) =>
  resolve("tests/fixtures/documentos/aceptacion", name);
test("seleccionar tabla y rango con teclado después de revisar el libro", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("input[type=file]").setInputFiles({
    name: "tabla.tsv",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "A\tB\tC\tD\nref1\t00123\t0,40\t0\nref2\tuno\t\tfin\nref3\tdos\ttres\tcuatro",
    ),
  });
  await page
    .getByRole("button", { name: /Revisar celda por celda|Revisión detallada/ })
    .click();
  const check = page.getByLabel("He leído el texto que sigue visible.");
  if (await check.count()) await check.check();
  await page.getByRole("button", { name: "Aprobar y transformar" }).click();
  await page
    .getByRole("button", { name: "Seleccionar tabla completa" })
    .click();
  await expect(page.getByLabel("Celda o rango")).toHaveValue("A1:D4");
  await page.getByRole("button", { name: "Mostrar celdas revisadas" }).click();
  await page
    .getByRole("button", { name: "B2 00123", exact: true })
    .press("Enter");
  await page
    .getByRole("button", { name: "D4 cuatro", exact: true })
    .press("Shift+Enter");
  await expect(page.getByLabel("Celda o rango")).toHaveValue("B2:D4");
  await page.getByRole("button", { name: "Validar selección" }).click();
  await expect(page.locator("pre")).toHaveText(
    '[["00123","0,40","0"],["uno","","fin"],["dos","tres","cuatro"]]',
  );
  await page.getByLabel("Celda o rango").fill("A1");
  await expect(
    page.getByRole("button", { name: "Copiar selección" }),
  ).toHaveCount(0);
});
test("descargas recuperables y texto del PDF generado", async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async () => {
          throw new Error("Permiso denegado");
        },
      },
    }),
  );
  await page.goto("/");
  await page
    .locator("input[type=file]")
    .setInputFiles(fixture("sin-hallazgos.txt"));
  await page
    .getByRole("button", { name: /Revisar celda por celda|Revisión detallada/ })
    .click();
  const check = page.getByLabel("He leído el texto que sigue visible.");
  if (await check.count()) await check.check();
  await page.getByRole("button", { name: "Aprobar y transformar" }).click();
  await page.getByRole("button", { name: "Validar selección" }).click();
  await page.getByRole("button", { name: "Copiar selección" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Portapapeles no disponible",
  );
  const wait = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar PDF" }).click();
  const pdf = await readFile((await (await wait).path())!);
  await page.getByRole("button", { name: "Cerrar caso" }).click();
  await page.locator("input[type=file]").setInputFiles({
    name: "seleccion.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await page
    .getByRole("button", { name: /Revisar celda por celda|Revisión detallada/ })
    .click();
  await expect(page.locator("article textarea").first()).toHaveValue(
    /La diferencia se explica por una entrega pendiente/,
  );
});
test("cancelación y rendimiento del libro de 5000 registros", async ({
  page,
}) => {
  await page.goto("/");
  const file = page.locator("input[type=file]");
  await file.setInputFiles(fixture("volumen.xlsx"));
  const start = Date.now();
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Elegir archivo" }),
  ).toBeEnabled();
  const cancel = Date.now() - start;
  const times = [];
  for (let n = 0; n < 2; n++) {
    const t = Date.now();
    await file.setInputFiles(fixture("volumen.xlsx"));
    await expect(
      page.getByRole("heading", { name: "Revisa lo que verá la IA" }),
    ).toBeVisible({ timeout: 30000 });
    times.push(Date.now() - t);
    await page
      .getByRole("button", {
        name: /Revisar celda por celda|Revisión detallada/,
      })
      .click();
    await expect(page.locator("article")).toHaveCount(32);
    await page.getByRole("button", { name: "Cerrar caso" }).click();
  }
  console.log(
    "XLSX 5000 filas, dos casos sucesivos en ms:",
    times,
    "cancelación UI ms:",
    cancel,
  );
});
