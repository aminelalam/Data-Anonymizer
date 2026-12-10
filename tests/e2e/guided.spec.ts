import { expect, test } from "@playwright/test";

for (const width of [390, 1200]) {
  test(
    "prepara incidencias repetidas por columnas, a " + width + " px",
    async ({ page, context }) => {
      await page.setViewportSize({ width, height: 840 });
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.goto("/");
      const rows = Array.from({ length: 120 }, (_, i) =>
        [
          "INC8000001",
          "Cerrado",
          i % 2 ? "225" : "375",
          "APP_DEMO_CALIDAD",
          "persona@example.invalid",
          "Proyecto confidencial de prueba",
        ].join("\t"),
      );
      await page
        .locator("input[type=file]")
        .setInputFiles({
          name: "demo.tsv",
          mimeType: "text/plain",
          buffer: Buffer.from(
            [
              "Ticket\tEstado\tSegundos\tSistema\tCorreo\tDescripción",
              ...rows,
            ].join("\n"),
          ),
        });
      await expect(
        page.getByRole("heading", { name: "¿Qué necesita ver la IA?" }),
      ).toBeVisible();
      await expect(page.locator(".column-choice")).toHaveCount(6);
      await expect(page.getByLabel("Acción para Descripción")).toHaveValue(
        "keep",
      );
      await page.getByLabel("Acción para Descripción").selectOption("omit");
      await expect(page.getByText("Categoría manual")).toHaveCount(0);
      await page
        .getByRole("button", { name: "Ver tabla preparada" })
        .press("Enter");
      await expect(
        page.getByRole("table", { name: "Tabla preparada para copiar" }),
      ).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      await page.getByRole("button", { name: "Copiar selección" }).click();
      const text = await page.evaluate(() => navigator.clipboard.readText());
      const data = JSON.parse(text);
      expect(data).toHaveLength(121);
      expect(data[1]).toEqual([
        "[TICKET_1]",
        "Cerrado",
        "375",
        "[SISTEMA_1]",
        "[CORREO_1]",
        "",
      ]);
      expect(data[120]).toEqual([
        "[TICKET_1]",
        "Cerrado",
        "225",
        "[SISTEMA_1]",
        "[CORREO_1]",
        "",
      ]);
      for (const literal of [
        "INC8000001",
        "APP_DEMO_CALIDAD",
        "@example",
        "confidencial",
      ])
        expect(text.includes(literal)).toBe(false);
      await page.getByRole("button", { name: "Volver a revisión" }).click();
      await page.getByLabel("Acción para Descripción").selectOption("keep");
      await expect(
        page.getByRole("button", { name: "Copiar selección" }),
      ).toHaveCount(0);
      await page.getByRole("button", { name: "Ver tabla preparada" }).click();
      await expect(
        page.getByRole("table", { name: "Tabla preparada para copiar" }),
      ).toContainText("Proyecto confidencial de prueba");
    },
  );
}
test("texto sin pistas: lee, marca un nombre omitido y confirma la salida", async ({
  page,
}) => {
  await page.goto("/");
  const original = "El caso lo lleva Vela Brumera.";
  await page
    .locator("input[type=file]")
    .setInputFiles({
      name: "nota.txt",
      mimeType: "text/plain",
      buffer: Buffer.from(original),
    });
  await expect(
    page.getByText(/0 coincidencias con las reglas activas/),
  ).toBeVisible();
  const view = page.getByRole("button", { name: "Ver resultado" });
  await expect(view).toBeDisabled();
  const field = page.getByRole("textbox", { name: /^Original de / });
  await field.focus();
  await field.press("End");
  await field.press("ArrowLeft");
  for (let i = 0; i < "Vela Brumera".length; i++)
    await field.press("Shift+ArrowLeft");
  await page.getByRole("button", { name: "Ocultar selección" }).click();
  await expect(page.locator(".passage pre")).toHaveText("El caso lo lleva .");
  await page.getByLabel("He leído lo que sigue visible").check();
  await view.click();
  await expect(page.locator(".result pre")).toHaveText("El caso lo lleva .");
});
