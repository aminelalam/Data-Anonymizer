import { readFile, writeFile, readdir } from "node:fs/promises";
import { join } from "node:path";
const { packages } = JSON.parse(await readFile("package-lock.json", "utf8"));
const notices = [],
  inventory = [];
for (const [path, entry] of Object.entries(packages)) {
  if (!path) continue;
  const name = path.split("node_modules/").at(-1);
  inventory.push({
    name,
    version: entry.version,
    license: entry.license || null,
    origin: entry.resolved,
    integrity: entry.integrity,
    development: !!entry.dev,
  });
  if (entry.dev) continue;
  let files;
  try {
    files = await readdir(path);
  } catch {
    if (entry.optional) continue;
    throw Error("Paquete ausente en instalación: " + name);
  }
  let licenses = files.filter((f) =>
    /^(license|licence|copying|notice)(\.|$)/i.test(f),
  );
  if (name === "pdfjs-dist")
    licenses.push(
      "cmaps/LICENSE",
      "standard_fonts/LICENSE_FOXIT",
      "standard_fonts/LICENSE_LIBERATION",
    );
  for (const f of licenses)
    notices.push(
      name +
        " " +
        entry.version +
        " · " +
        f +
        "\n" +
        (await readFile(join(path, f), "utf8")),
    );
}
await writeFile("dist/LICENCIAS.txt", notices.join("\n\n"));
await writeFile("dist/dependencias.json", JSON.stringify(inventory, null, 2));
