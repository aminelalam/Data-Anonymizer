import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
const fixture = (file: string) =>
  resolve("tests/fixtures/documentos/aceptacion", file);
test("revisión, copia exacta, restauración y cambio de decisión", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.getByRole("button", { name: "Pegar texto" }).click();
  await page
    .getByLabel("Texto para analizar")
    .fill("Contacto: ejemplo@example.invalid");
  await page.getByRole("button", { name: "Analizar texto" }).click();
  await page
    .getByRole("button", { name: /Revisar celda por celda|Revisión detallada/ })
    .click();
  await page.getByRole("button", { name: /CORREO ·/ }).click();
  await page.getByRole("button", { name: "Aplicar decisión" }).click();
  const check = page.getByLabel("He leído el texto que sigue visible.");
  if (await check.count()) await check.check();
  await page.getByRole("button", { name: "Aprobar y transformar" }).click();
  await page.getByRole("button", { name: "Validar selección" }).click();
  await expect(page.locator("pre").first()).toHaveText("Contacto: [CORREO_1]");
  await page.getByRole("button", { name: "Copiar selección" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "Contacto: [CORREO_1]",
  );
  for (const format of ["TXT", "PDF"]) {
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Descargar " + format }).click();
    const bytes = await readFile((await (await download).path())!);
    expect(
      format === "TXT" ? bytes.toString() : bytes.subarray(0, 5).toString(),
    ).toBe(format === "TXT" ? "Contacto: [CORREO_1]" : "%PDF-");
  }
  await page.getByRole("button", { name: "Restaurar respuesta" }).click();
  await page.getByLabel("Respuesta del chat").fill("[CORREO_1] y [PERSONA_99]");
  await page.getByRole("button", { name: "Ver restauración" }).click();
  await expect(page.locator("pre").last()).toHaveText(
    "ejemplo@example.invalid y [PERSONA_99]",
  );
  await page.getByRole("button", { name: /Volver a revisión/ }).click();
  await page.getByRole("button", { name: /CORREO ·/ }).click();
  await page.getByLabel("Decisión", { exact: true }).selectOption("keep");
  await page.getByRole("button", { name: "Aplicar decisión" }).click();
  await expect(
    page.getByRole("button", { name: "Copiar selección" }),
  ).toHaveCount(0);
});
for (const name of [
  "libro.xlsx",
  "mixto.pdf",
  "informe.docx",
  "correo.eml",
  "tabla.tsv",
  "sin-hallazgos.txt",
]) {
  test("lectura sin red tras precarga: " + name, async ({ page, context }) => {
    await page.goto("/");
    await page.getByText("Más opciones").click();
    await page.getByRole("button", { name: "Preparar recursos" }).click();
    await expect(
      page.getByRole("button", { name: "Recursos preparados" }),
    ).toBeVisible({ timeout: 30000 });
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    await context.setOffline(true);
    await page.locator("input[type=file]").setInputFiles(fixture(name));
    await expect(
      page.getByRole("heading", { name: "Revisa lo que verá la IA" }),
    ).toBeVisible();
    await page
      .getByRole("button", {
        name: /Revisar celda por celda|Revisión detallada/,
      })
      .click();
    await expect(page.locator("article").first()).toBeVisible();
    for (let i = 0; i < 60; i++) {
      const next = page.getByRole("button", { name: "Ir al pendiente" });
      if (await next.isDisabled()) break;
      await next.click();
      const item = page
        .locator(".finding > button")
        .filter({ hasNotText: "✓" })
        .first();
      await item.click();
      await page
        .getByLabel("Decisión", { exact: true })
        .selectOption(
          (await item.innerText()).includes("SECRETO") ? "suppress" : "replace",
        );
      await page.getByRole("button", { name: "Aplicar decisión" }).click();
      await expect(page.locator(".edit")).toHaveCount(0);
    }
    const check = page.getByLabel("He leído el texto que sigue visible.");
    if (await check.count()) await check.check();
    await page.getByRole("button", { name: "Aprobar y transformar" }).click();
    await page.getByRole("button", { name: "Validar selección" }).click();
    await expect(
      page.getByRole("button", { name: "Descargar TXT" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Restaurar respuesta" }).click();
    await page.getByLabel("Respuesta del chat").fill("[DESCONOCIDO_99]");
    await page.getByRole("button", { name: "Ver restauración" }).click();
    await expect(page.locator("pre").last()).toHaveText("[DESCONOCIDO_99]");
    await page.getByRole("button", { name: "Cerrar caso" }).click();
    await expect(
      page.getByRole("heading", { name: "Usa la IA sin enseñar tus datos" }),
    ).toBeVisible();
  });
}
test("cobertura de red con señuelos y estado tras cierre", async ({
  page,
  context,
}) => {
  const requests: string[] = [];
  context.on("request", (r) =>
    requests.push(
      r.url() + " " + JSON.stringify(r.headers()) + " " + (r.postData() || ""),
    ),
  );
  page.on("websocket", (s) => requests.push(s.url()));
  const response = await page.goto("/pliego/");
  expect(response?.headers()["content-security-policy"]).toContain(
    "default-src 'none'",
  );
  await page.getByText("Más opciones").click();
  await page.getByRole("button", { name: "Preparar recursos" }).click();
  await expect(
    page.getByRole("button", { name: "Recursos preparados" }),
  ).toBeVisible();
  const expectedOrigin = new URL(page.url()).origin;
  expect(requests.every((r) => r.startsWith(expectedOrigin + "/"))).toBe(
    true,
  );
  await page.evaluate(() =>
    fetch("./LICENCIAS.txt?control-local=1").then((r) => r.text()),
  );
  expect(requests.some((r) => r.includes("control-local=1"))).toBe(true);
  const baseline = requests.length;
  await page.locator("input[type=file]").setInputFiles({
    name: "nombre-reservado.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("tema reservado del ensayo"),
  });
  await page
    .getByRole("button", { name: /Revisar celda por celda|Revisión detallada/ })
    .click();
  const check = page.getByLabel("He leído el texto que sigue visible.");
  if (await check.count()) await check.check();
  await page.getByRole("button", { name: "Aprobar y transformar" }).click();
  await page.getByRole("button", { name: "Validar selección" }).click();
  await expect(page.locator("pre")).toHaveText("tema reservado del ensayo");
  await page.getByRole("button", { name: "Cerrar caso" }).click();
  expect(requests.length).toBe(baseline);
  await page.reload();
  expect(
    await page.evaluate(async () => [
      localStorage.length,
      sessionStorage.length,
      (await indexedDB.databases()).length,
      (await caches.keys()).length,
      document.cookie.length,
    ]),
  ).toEqual([0, 0, 0, 0, 0]);
});
test("archivo corrupto y apertura posterior", async ({ page }) => {
  await page.goto("/");
  await page
    .locator("input[type=file]")
    .setInputFiles(fixture("truncado.xlsx"));
  await expect(page.getByRole("status")).toBeVisible();
  await page.getByRole("button", { name: "Elegir archivo" }).waitFor();
  await expect(
    page.getByRole("button", { name: "Elegir archivo" }),
  ).toBeEnabled();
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
  await expect(page.locator("pre")).toContainText("entrega pendiente");
});
