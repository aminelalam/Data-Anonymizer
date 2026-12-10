import { openPackage, readXml } from "./archive";
import { Collection, ImportError, type Progress } from "./types";

function partName(path: string) {
  const file = path.split("/").pop()!;
  if (file === "document.xml") return "Documento";
  if (file.startsWith("header")) return "Encabezado " + file.match(/\d+/)?.[0];
  if (file.startsWith("footer")) return "Pie " + file.match(/\d+/)?.[0];
  if (file === "comments.xml") return "Comentarios";
  return file === "footnotes.xml" ? "Notas al pie" : "Notas finales";
}

export function readWord(
  bytes: Uint8Array,
  out: Collection,
  progress: Progress,
) {
  const parts = openPackage(bytes);
  if (!parts.has("word/document.xml"))
    throw new ImportError("El paquete no contiene el cuerpo DOCX admitido.");
  const paths = [...parts.keys()].filter((path) =>
    /^word\/(document|header\d*|footer\d*|comments|footnotes|endnotes)\.xml$/.test(
      path,
    ),
  );
  paths.sort((a, b) =>
    a === "word/document.xml"
      ? -1
      : b === "word/document.xml"
        ? 1
        : a.localeCompare(b),
  );
  for (const [index, path] of paths.entries()) {
    const label = partName(path);
    progress(`Leyendo parte Word ${index + 1} de ${paths.length}`);
    const secondary = path !== "word/document.xml";
    const tables: {
      index: number;
      row: number;
      col: number;
      content?: string[];
    }[] = [];
    let tableCount = 0,
      paragraphCount = 0,
      deleted = 0,
      inserted = 0,
      deletedCount = 0,
      insertedCount = 0;
    let current:
      | { ordinal: number; text: string; changes: string[] }
      | undefined;
    let mode = "";
    let nestedParagraphs = 0;
    const word = (uri: string) =>
      uri.endsWith("/wordprocessingml/2006/main") ||
      uri.endsWith("/wordprocessingml/main");
    const append = (text: string) => {
      if (!current || nestedParagraphs) return;
      if (deleted || mode === "delText") current.changes.push(text);
      else current.text += text;
    };
    const prefix = `word:${path}:`;
    readXml(parts.get(path)!, {
      open(tag, _attrs, uri) {
        if (!word(uri)) return;
        if (tag === "del" || tag === "moveFrom") {
          deleted++;
          deletedCount++;
        }
        if (tag === "ins" || tag === "moveTo") {
          inserted++;
          insertedCount++;
        }
        if (tag === "p" && current) {
          nestedParagraphs++;
          return;
        }
        if (nestedParagraphs) return;
        const table = tables.at(-1);
        if (tag === "tbl") tables.push({ index: ++tableCount, row: 0, col: 0 });
        if (tag === "tr" && table) {
          table.row++;
          table.col = 0;
        }
        if (tag === "tc" && table) {
          table.col++;
          table.content = [];
        }
        if (tag === "p")
          current = { ordinal: ++paragraphCount, text: "", changes: [] };
        if (tag === "t" || tag === "delText") mode = tag;
        if (tag === "tab") append("\t");
        if (tag === "br" || tag === "cr") append("\n");
      },
      text(value) {
        if (mode) append(value);
      },
      close(tag, uri) {
        if (!word(uri)) return;
        if (tag === "del" || tag === "moveFrom") deleted--;
        if (tag === "ins" || tag === "moveTo") inserted--;
        if (nestedParagraphs) {
          if (tag === "p") nestedParagraphs--;
          return;
        }
        if (tag === "t" || tag === "delText") mode = "";
        const table = tables.at(-1);
        if (tag === "p" && current) {
          const id = prefix + "p:" + current.ordinal;
          const location = `${label} · párrafo ${current.ordinal}`;
          if (table?.content) table.content.push(current.text);
          else if (current.text)
            out.add({
              id,
              text: current.text,
              kind: "paragraph",
              location,
              hidden: secondary,
            });
          if (current.changes.length)
            out.add({
              id: id + ":deleted",
              text: current.changes.join(""),
              kind: "revision",
              location: location + " · texto eliminado",
              reviewOnly: true,
            });
          current = undefined;
        }
        if (tag === "tc" && table?.content) {
          const sheet = `${label} · tabla ${table.index}`;
          out.add({
            id: `${prefix}t:${table.index}:${table.row}:${table.col}`,
            text: table.content.join("\n"),
            kind: "cell",
            sheet,
            row: table.row,
            col: table.col,
            location: `${sheet} · fila ${table.row}, celda ${table.col}`,
            hidden: secondary,
          });
          table.content = undefined;
        }
        if (tag === "tbl") tables.pop();
      },
    });
    out.warnings.push(
      `${label} · ${paragraphCount} párrafos y ${tableCount} tablas. Revisiones de inserción ${insertedCount}, de eliminación ${deletedCount}.`,
    );
  }
  out.warnings.push(
    "DOCX · contenido vigente de párrafos y celdas en orden físico. Texto eliminado solo en revisión. Encabezados, pies, comentarios y notas requieren inclusión expresa. Imágenes, cuadros de texto anidados, destinos de enlaces, campos, geometría de celdas combinadas, metadatos y elementos incorporados fuera de cobertura.",
  );
}
