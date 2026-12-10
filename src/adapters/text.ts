import { Collection, ImportError, LIMITS } from "./types";

export function cellAddress(row: number, col: number) {
  let letters = "";
  for (let n = col; n > 0; n = Math.floor((n - 1) / 26))
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  return letters + row;
}

export function decodeText(bytes: Uint8Array): string {
  const encoding =
    bytes[0] === 0xff && bytes[1] === 0xfe
      ? "utf-16le"
      : bytes[0] === 0xfe && bytes[1] === 0xff
        ? "utf-16be"
        : "utf-8";
  try {
    const value = new TextDecoder(encoding, { fatal: true }).decode(bytes);
    if (value.includes("\0")) throw new Error();
    return value;
  } catch {
    throw new ImportError(
      "Codificación no interpretable. Guarda el texto en UTF-8 o UTF-16 con marca de orden de bytes.",
    );
  }
}

export function readDelimited(
  value: string,
  out: Collection,
  delimiter: string,
  label = "Tabla",
) {
  if (value.length > LIMITS.characters)
    throw new ImportError("El texto supera el límite de caracteres.");
  if (!value.trim())
    throw new ImportError("La entrada no contiene texto para revisar.");
  // Strip leading UTF-8 BOM if present
  const input = value.startsWith("\uFEFF") ? value.slice(1) : value;
  let field = "";
  let row = 1;
  let col = 1;
  let quoted = false;
  let afterQuote = false;
  let rowEnded = false;
  const headers = new Map<number, string>();
  const finish = () => {
    if (row === 1) headers.set(col, field);
    out.add({
      id: `tab:${row}:${col}`,
      text: field,
      row,
      col,
      sheet: label,
      kind: "cell",
      valueType: "s",
      rawValue: field,
      location: `${label}!${cellAddress(row, col)}`,
      context: headers.get(col),
    });
    field = "";
    col++;
    afterQuote = false;
  };
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    rowEnded = false;
    if (quoted) {
      if (c !== '"') field += c;
      else if (input[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        afterQuote = true;
      }
    } else if (c === delimiter) {
      finish();
    } else if (c === "\r" || c === "\n") {
      if (c === "\r" && input[i + 1] === "\n") i++;
      finish();
      row++;
      col = 1;
      rowEnded = true;
    } else if (afterQuote) {
      throw new ImportError(`${label} · comillas ambiguas en la fila ${row}.`);
    } else if (c === '"' && !field) quoted = true;
    else field += c;
  }
  if (quoted)
    throw new ImportError(
      `${label} · campo sin comilla de cierre en la fila ${row}.`,
    );
  if (!rowEnded) finish();
  out.warnings.push(
    `${label} · ${out.blocks.length} campos procesados (delimitador «${delimiter === "\t" ? "TAB" : delimiter}»). Las posiciones conservan los huecos.`,
  );
}

export function detectCsvDelimiter(value: string): string {
  const input = value.startsWith("\uFEFF") ? value.slice(1) : value;
  const firstLine = input.split(/\r\n|\n|\r/, 1)[0] ?? "";
  let commas = 0,
    semicolons = 0,
    tabs = 0,
    inQuotes = false;
  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes) {
      if (ch === ",") commas++;
      else if (ch === ";") semicolons++;
      else if (ch === "\t") tabs++;
    }
  }
  if (semicolons > commas && semicolons >= tabs) return ";";
  if (tabs > commas && tabs > semicolons) return "\t";
  return ",";
}

export function readCsv(value: string, out: Collection) {
  const delimiter = detectCsvDelimiter(value);
  readDelimited(value, out, delimiter, "Tabla");
}

export function readText(value: string, out: Collection, forceTable = false) {
  if (value.length > LIMITS.characters)
    throw new ImportError("El texto supera el límite de caracteres.");
  if (!value.trim())
    throw new ImportError("La entrada no contiene texto para revisar.");
  if (!forceTable && !value.includes("\t")) {
    out.add({
      id: "text:1",
      text: value,
      location: "Texto · bloque 1",
      kind: "text",
    });
    out.warnings.push("Texto · contenido íntegro procesado.");
    return;
  }
  readDelimited(value, out, "\t", "Tabla");
}
