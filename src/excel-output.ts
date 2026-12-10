import * as XLSX from "xlsx";
import type { ReviewedSelection } from "./core/reviewed-selection";

function textRows(text: string) {
  const rows: string[][] = [];
  let start = 0;
  for (const separator of text.matchAll(/\r\n|[\r\n]/g)) {
    if (rows.length >= 99_999)
      throw Error(
        "El límite de esta descarga es de 100.000 filas. Reduce la selección o descarga el TXT.",
      );
    rows.push([text.slice(start, separator.index)]);
    start = separator.index + separator[0].length;
  }
  rows.push([text.slice(start)]);
  return rows;
}

export function renderExcel(
  selection: ReviewedSelection,
): Uint8Array<ArrayBuffer> {
  const rows: string[][] =
    selection.kind === "table"
      ? JSON.parse(selection.text)
      : textRows(selection.text);
  const columns = rows[0].length;
  const sheet: XLSX.WorkSheet = {};
  sheet["!ref"] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: rows.length - 1, c: columns - 1 },
  });
  for (const [r, row] of rows.entries()) {
    for (const [c, text] of row.entries()) {
      if (text === "") continue;
      const address = XLSX.utils.encode_cell({ r, c });
      const number =
        selection.kind === "table"
          ? selection.numbers.get(r * columns + c)
          : undefined;
      if (number) {
        sheet[address] = { t: "n", v: number.value, z: number.format };
        continue;
      }
      // SpreadsheetML escape-like literals must survive opening the workbook.
      const value = text.replace(/_(?=x[0-9a-f]{4}_)/gi, "_x005F_");
      if (value.length > 32_767)
        throw Error(
          "El contenido de " +
            address +
            " supera el límite de texto por celda al escribir Excel. Descarga el TXT para conservarlo completo.",
        );
      sheet[address] = { t: "s", v: value };
    }
  }
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Selección");
  return new Uint8Array(
    XLSX.write(book, {
      bookType: "xlsx",
      type: "array",
      compression: true,
      bookSST: true,
    }) as ArrayBuffer,
  );
}
