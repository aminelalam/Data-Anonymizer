import { test, expect } from "@playwright/test";

test("5 → 60, guardar sin el documento y restaurar tras cerrar y recargar", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.getByRole("button", { name: "Pegar texto" }).click();
  await page
    .getByLabel("Texto para analizar")
    .fill(
      "Nota privada de ensayo. Hay 5 pedidos y 5 avisos. Entregamos 15 cajas. Correo alfa@example.invalid.",
    );
  await page.getByRole("button", { name: "Analizar texto" }).click();
  await page
    .getByRole("button", { name: "Cambiar números por otros" })
    .press("Enter");
  await page
    .getByRole("button", { name: "Elegir sustituto para 5", exact: true })
    .click();
  const alias = page.getByLabel("Número que verá el chat en lugar de 5");
  await alias.fill("15");
  await page.getByRole("button", { name: "Aplicar equivalencia" }).click();
  await expect(page.getByRole("alert")).toContainText("ya aparece");
  await alias.fill("60");
  await page
    .getByRole("button", { name: "Aplicar equivalencia" })
    .press("Enter");
  await expect(
    page.getByRole("button", { name: "Quitar cambio de 5" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Ocultar la coincidencia" })
    .click();
  await page.getByLabel("He leído lo que sigue visible").check();
  await page.getByRole("button", { name: "Ver resultado" }).click();
  const expected =
    "Nota privada de ensayo. Hay 60 pedidos y 60 avisos. Entregamos 15 cajas. Correo [CORREO_1].";
  await expect(page.locator(".result pre")).toHaveText(expected);
  await page.getByRole("button", { name: "Copiar selección" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    expected,
  );
  await context.setOffline(true);
  await page
    .getByRole("button", { name: "Guardar el mapa" })
    .click();
  await page.getByText("Ver tabla de equivalencias (2)").click();
  await expect(page.locator(".saved-maps table")).toContainText(
    "alfa@example.invalid",
  );
  const password = "Frase ficticia de prueba";
  await page.getByLabel("Contraseña del nuevo mapa").fill(password);
  await page.getByRole("button", { name: "Guardar mapa cifrado" }).click();
  await expect(page.getByText(/Mapa guardado ·/)).toBeVisible();
  const stored = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const r = indexedDB.open("pliego-mapas");
      r.onsuccess = () => resolve(r.result);
    });
    const row = await new Promise<Record<string, unknown>>((resolve) => {
      const r = db.transaction("mapas").objectStore("mapas").getAll();
      r.onsuccess = () => resolve(r.result[0]);
    });
    db.close();
    return {
      fields: Object.keys(row).sort(),
      encrypted: new TextDecoder().decode(row.encrypted as ArrayBuffer),
    };
  });
  expect(stored.fields).toEqual(["encrypted", "id", "iv", "salt", "version"]);
  for (const raw of [
    "alfa@example.invalid",
    password,
    "Nota privada de ensayo",
  ])
    expect(stored.encrypted).not.toContain(raw);
  await page.getByRole("button", { name: "Cerrar caso" }).click();
  await context.setOffline(false);
  await page.reload();
  await page.getByRole("button", { name: "Restaurar datos" }).click();
  await page
    .getByLabel("Contraseña del mapa", { exact: true })
    .fill("Otra contraseña");
  await page.getByRole("button", { name: "Abrir para restaurar" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Comprueba la contraseña",
  );
  await page.getByLabel("Contraseña del mapa", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Abrir para restaurar" }).click();
  await page
    .getByLabel("Respuesta del chat")
    .fill("60 pedidos, 160 cajas y 60,50 €. Escribe a [CORREO_1].");
  await page.getByRole("button", { name: "Ver restauración" }).click();
  await expect(page.locator(".response-review pre")).toHaveText(
    "5 pedidos, 160 cajas y 60,50 €. Escribe a alfa@example.invalid.",
  );
  await page.getByText("Corregir una cifra antes de copiar").click();
  await page
    .getByLabel("Respuesta restaurada editable")
    .fill("5 pedidos. Total calculado por el chat: 60.");
  await page
    .getByRole("button", { name: "Copiar respuesta restaurada" })
    .click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "5 pedidos. Total calculado por el chat: 60.",
  );
  await page.getByLabel("Restaurar los números").uncheck();
  await page.getByRole("button", { name: "Ver restauración" }).click();
  await expect(page.locator(".response-review pre")).toContainText(
    "60 pedidos",
  );
  await page.getByText(/Gestionar mapas guardados/).click();
  await page.getByRole("button", { name: "Eliminar este mapa" }).click();
  await page.getByRole("button", { name: "Confirmar eliminación" }).click();
  await expect(
    page.getByText("Todavía no hay mapas guardados en este navegador."),
  ).toBeVisible();
  const expectedOrigin = new URL(page.url()).origin;
  expect(
    requests.every(
      (url) =>
        new URL(url).origin === expectedOrigin &&
        !/alfa|privada|contraseña/i.test(url),
    ),
  ).toBe(true);
});

test("asigna cifras automáticamente, respeta el importe y el mapa activo cambia con la selección", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Pegar texto" }).click();
  await page
    .getByLabel("Texto para analizar")
    .fill("Segundos\tImporte EUR\n5\t-0,40\n5\t25");
  await page.getByRole("button", { name: "Analizar texto" }).click();
  await page.getByRole("button", { name: "Cambiar números por otros" }).click();
  await page
    .getByRole("button", { name: "Asignar sustitutos a todas las cifras" })
    .click();
  await expect(
    page.getByRole("button", { name: "Quitar cambio de -0,40" }),
  ).toBeVisible();
  await page.getByLabel("Acción para Importe EUR").selectOption("keep");
  await page.getByRole("button", { name: "Ver tabla preparada" }).click();
  const rows = page
    .getByRole("table", { name: "Tabla preparada para copiar" })
    .locator("tbody tr");
  const substitute = await rows.nth(1).locator("td").nth(1).innerText();
  const seconds = await rows.nth(1).locator("td").first().innerText();
  expect(substitute).toMatch(/^\d+$/);
  expect(await rows.nth(2).locator("td").first().innerText()).toBe(seconds);
  await page.getByText("Cambiar la selección que se copiará").click();
  await page.getByLabel("Celda o rango").fill("B2");
  await page.getByRole("button", { name: "Validar selección" }).click();
  await page
    .getByRole("button", { name: "Guardar el mapa" })
    .click();
  await page.getByText("Ver tabla de equivalencias (1)").click();
  await expect(page.locator(".saved-maps table tbody tr")).toHaveText(
    "-0,40" + substitute,
  );
  await page.getByRole("button", { name: "Restaurar respuesta" }).click();
  await page
    .getByLabel("Respuesta del chat")
    .fill(substitute + " EUR y " + seconds + " segundos.");
  await page.getByRole("button", { name: "Ver restauración" }).click();
  await expect(page.locator(".response-review pre")).toHaveText(
    "-0,40 EUR y " + seconds + " segundos.",
  );
});
