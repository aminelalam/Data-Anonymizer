import { expect, test, type Page } from "@playwright/test";
import * as XLSX from "xlsx";

async function openTable(page: Page, contents: string) {
  await page.goto("/");
  await page.locator("input[type=file]").setInputFiles({
    name: "ensayo.tsv",
    mimeType: "text/plain",
    buffer: Buffer.from(contents),
  });
}

test("un valor que reaparece señala la celda y se corrige sin descartar el resto", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openTable(
    page,
    "Cliente\tDescripción\tSegundos\nNeblina\tCaso Neblina\t300\nOtro\tSin cambios\t200",
  );
  const description = page.getByLabel("Acción para Descripción");
  await description.selectOption("keep");
  await expect(description).toHaveAccessibleDescription(/Caso Neblina/);
  await page
    .getByRole("button", { name: "Ver tabla preparada" })
    .press("Enter");
  const warning = page.getByRole("heading", {
    name: "Hace falta revisar Tabla!B2",
  });
  await expect(warning).toBeFocused();
  await expect(
    page.getByRole("table", { name: "Vista local de las celdas cercanas" }),
  ).toContainText("300");
  await expect(
    page.getByRole("button", {
      name: /Copiar selección|Descargar TXT|Descargar PDF/,
    }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Vaciar esta celda y volver a comprobar" })
    .click();
  await expect(
    page.getByRole("table", { name: "Tabla preparada para copiar" }),
  ).toContainText("Sin cambios");
  await page.getByRole("button", { name: "Copiar selección" }).click();
  const expected = [
    ["Cliente", "Descripción", "Segundos"],
    ["[CLIENTE_1]", "", "300"],
    ["[CLIENTE_2]", "Sin cambios", "200"],
  ];
  expect(
    JSON.parse(await page.evaluate(() => navigator.clipboard.readText())),
  ).toEqual(expected);
  await page.getByRole("button", { name: /Volver a revisión/ }).click();
  await expect(description).toHaveValue("keep");
  await page.getByRole("button", { name: "Ver tabla preparada" }).click();
  await expect(
    page.getByRole("button", { name: "Copiar selección" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: /Volver a revisión/ }).click();
  await page.getByText("Celdas que has vaciado individualmente (1)").click();
  await page
    .getByRole("button", {
      name: "Volver a aplicar la opción de la columna en Tabla!B2",
    })
    .click();
  await page.getByRole("button", { name: "Ver tabla preparada" }).click();
  await expect(warning).toBeFocused();
  await expect(
    page.getByRole("button", { name: "Copiar selección" }),
  ).toHaveCount(0);
});

test("un conflicto repetido se puede resolver en toda la columna", async ({
  page,
}) => {
  await openTable(
    page,
    "Cliente\tDescripción\nNiebla\tCaso Niebla\nNiebla\tOtro caso Niebla",
  );
  await page.getByLabel("Acción para Descripción").selectOption("keep");
  await page.getByRole("button", { name: "Ver tabla preparada" }).click();
  await page
    .getByRole("button", { name: "Vaciar todos los valores de esta columna" })
    .click();
  await expect(
    page.getByRole("table", { name: "Tabla preparada para copiar" }),
  ).not.toContainText("Niebla");
  await expect(
    page.getByRole("button", { name: "Copiar selección" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: /Volver a revisión/ }).click();
  await expect(page.getByLabel("Acción para Descripción")).toHaveValue("omit");
});

test("empieza por el rango con datos visibles, incluso si la primera hoja es oculta", async ({
  page,
}) => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([["Solo oculta"]]),
    "Interna",
  );
  const sheet = XLSX.utils.aoa_to_sheet([]);
  XLSX.utils.sheet_add_aoa(
    sheet,
    [
      ["Ticket", "Segundos"],
      ["INC8001002", 375],
    ],
    { origin: "F60001" },
  );
  XLSX.utils.book_append_sheet(book, sheet, "Actividad");
  book.Workbook = { Sheets: [{ Hidden: 1 }, { Hidden: 0 }] };
  await page.goto("/");
  await page.locator("input[type=file]").setInputFiles({
    name: "disperso.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: XLSX.write(book, { type: "buffer", bookType: "xlsx" }),
  });
  await expect(page.getByLabel("Revisar hoja")).toHaveValue("Actividad");
  await page.getByRole("button", { name: "Ver tabla preparada" }).click();
  await expect(page.getByText("Actividad · F60001:G60002")).toBeVisible();
  await expect(
    page.getByRole("table", { name: "Tabla preparada para copiar" }),
  ).toContainText("375");
  await expect(page.locator(".result")).not.toContainText("Solo oculta");
  await page.getByRole("button", { name: /Volver a revisión/ }).click();
  await expect(page.getByLabel("Revisar hoja")).toHaveValue("Actividad");
});

test("permite recorrer las filas y columnas que se van a copiar e indica los vacíos", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 780 });
  const rows = Array.from({ length: 15 }, (_, i) =>
    Array.from({ length: 10 }, (_, j) => "dato_" + i + "_" + j).join("\t"),
  );
  await openTable(page, rows.join("\n"));
  await expect(page.locator(".column-choice select")).toHaveCount(10);
  for (const select of await page.locator(".column-choice select").all()) {
    await select.selectOption("omit");
  }
  const next = page.getByRole("button", { name: "Ver tabla preparada" });
  await expect(next).toBeInViewport();
  await next.click();
  await expect(
    page.getByText(/Elegiste vaciar los valores de todas las columnas/),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Ver filas siguientes" })
    .press("Enter");
  await page
    .getByRole("button", { name: "Ver columnas siguientes" })
    .press("Enter");
  await expect(page.getByText("Filas 11–15 de 15")).toBeVisible();
  await expect(page.getByText("Columnas 9–10 de 10")).toBeVisible();
  await expect(
    page
      .getByRole("table", { name: "Tabla preparada para copiar" })
      .getByText("Vacía"),
  ).toHaveCount(10);
});

test("los importes empiezan conservados por defecto y el usuario puede escalar, generalizar o vaciar", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openTable(
    page,
    "Importe EUR\tFecha\n895,50\t06/11/2025\n1350\t01/02/2026",
  );
  const amount = page.getByLabel("Acción para Importe EUR");
  await expect(amount).toHaveValue("keep");
  await amount.selectOption("scale");
  await expect(amount).toHaveAccessibleDescription(/factor secreto común/);
  await amount.selectOption("generalize");
  await expect(amount).toHaveAccessibleDescription(/Menos de mil/);
  await page.getByLabel("Acción para Fecha").selectOption("generalize");
  await page.getByRole("button", { name: "Ver tabla preparada" }).click();
  await page.getByRole("button", { name: "Copiar selección" }).click();
  expect(
    JSON.parse(await page.evaluate(() => navigator.clipboard.readText())),
  ).toEqual([
    ["Importe EUR", "Fecha"],
    ["Menos de mil", "2025"],
    ["De mil a menos de diez mil", "2026"],
  ]);
  await page.getByRole("button", { name: /Volver a revisión/ }).click();
  await amount.selectOption("omit");
  await page.getByRole("button", { name: "Ver tabla preparada" }).click();
  await expect(
    page.getByRole("table", { name: "Tabla preparada para copiar" }),
  ).not.toContainText("895,50");
  await page.getByRole("button", { name: /Volver a revisión/ }).click();
  await amount.selectOption("keep");
  await page.getByRole("button", { name: "Ver tabla preparada" }).click();
  await expect(
    page.getByRole("table", { name: "Tabla preparada para copiar" }),
  ).toContainText("895,50");
});

test("un secreto repetido dentro de una etiqueta se resuelve antes de preparar el mapa", async ({
  page,
}) => {
  await openTable(page, "Clave\tCliente\nCelesteDemo\tEquipo CelesteDemo");
  await page.getByRole("button", { name: "Ver tabla preparada" }).click();
  await expect(
    page.getByRole("heading", { name: "Hace falta revisar Tabla!B2" }),
  ).toBeFocused();
  await expect(
    page.getByText(/Una etiqueta permitiría restaurar una credencial/),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Vaciar esta celda y volver a comprobar" })
    .click();
  await expect(
    page.getByRole("table", { name: "Tabla preparada para copiar" }),
  ).toBeVisible();
  await expect(page.locator(".result")).not.toContainText("CelesteDemo");
});
