import * as XLSX from "xlsx";
import { openPackage, checkedZip, readXml } from "./archive";
import {
  Collection,
  ImportError,
  LIMITS,
  type Block,
  type Progress,
} from "./types";

type Range = [number, number];
interface FormulaInfo {
  text: string;
  cached: boolean;
}

function cellReference(value: string) {
  if (!/^[A-Z]{1,3}[1-9]\d{0,6}$/.test(value)) return false;
  const { r, c } = XLSX.utils.decode_cell(value);
  return r < 1048576 && c < 16384;
}

function inspectSheet(xml: Uint8Array) {
  const formulas = new Map<string, FormulaInfo>();
  const hiddenRows: Range[] = [];
  const hiddenCols: Range[] = [];
  let address = "";
  let formula: FormulaInfo | undefined;
  let value = "";
  let reading = "";
  let cells = 0,
    columnMetadata = 0;
  readXml(xml, {
    open(tag, attrs) {
      const hidden = attrs.hidden === "1" || attrs.hidden === "true";
      if (tag === "row" && attrs.r) {
        const row = Number(attrs.r);
        if (!Number.isInteger(row) || row < 1 || row > 1048576)
          throw new ImportError("Posición de fila Excel no admitida.");
        if (hidden) hiddenRows.push([row, row]);
      }
      if (tag === "col") {
        const lo = Number(attrs.min),
          hi = Number(attrs.max);
        if (
          !Number.isInteger(lo) ||
          !Number.isInteger(hi) ||
          lo < 1 ||
          hi < lo ||
          hi > 16384
        )
          throw new ImportError("Posición de columna Excel no admitida.");
        columnMetadata += hi - lo + 1;
        if (columnMetadata > LIMITS.blocks)
          throw new ImportError(
            "Demasiados intervalos de formato de columna en una hoja.",
          );
        if (hidden) hiddenCols.push([lo, hi]);
      }
      if (tag === "c") {
        if (++cells > LIMITS.blocks)
          throw new ImportError("La hoja supera el límite de celdas.");
        address = attrs.r || "";
        if (address && !cellReference(address))
          throw new ImportError("Coordenada de celda Excel fuera de límites.");
        formula = undefined;
        value = "";
      } else if (tag === "f") {
        reading = tag;
        formula = { text: "", cached: false };
      } else if (tag === "v") reading = tag;
    },
    text(part) {
      if (reading === "f" && formula) formula.text += part;
      if (reading === "v") value += part;
    },
    close(tag) {
      if (tag === "c" && formula && cellReference(address)) {
        formula.cached = value.length > 0;
        formulas.set(address, formula);
      }
      if (tag === "v" || tag === "f") reading = "";
    },
  });
  return { formulas, hiddenRows, hiddenCols };
}

function sheetPaths(parts: Map<string, Uint8Array>) {
  const workbook = parts.get("xl/workbook.xml");
  const relationships = parts.get("xl/_rels/workbook.xml.rels");
  if (!workbook || !relationships)
    throw new ImportError("El paquete no contiene un libro XLSX compatible.");
  const targets = new Map<string, string>();
  readXml(relationships, {
    open(tag, attrs) {
      if (tag !== "Relationship" || attrs.TargetMode === "External") return;
      const path = attrs.Target.startsWith("/")
        ? attrs.Target.slice(1)
        : "xl/" + attrs.Target.replace(/^\.\//, "");
      targets.set(attrs.Id, path);
    },
  });
  const paths: (string | undefined)[] = [];
  readXml(workbook, {
    open(tag, attrs) {
      if (tag === "sheet") paths.push(targets.get(attrs["r:id"]));
    },
  });
  if (paths.length > LIMITS.sheets)
    throw new ImportError("El libro supera el límite de hojas.");
  return paths;
}

function visibleValue(cell: XLSX.CellObject, date1904: boolean) {
  if (cell.v == null || cell.t === "z") return "";
  if (
    typeof cell.v === "number" &&
    cell.t === "n" &&
    typeof cell.z === "string"
  ) {
    const formatted: string = XLSX.SSF.format(cell.z, cell.v, { date1904 });
    const match =
      /^(#?,?##0(?:\.0+)?|0\.0+)(%|\s*(?:"[^"]*"|[€$]))?$/.exec(cell.z);
    if (match) {
      // Swap decimal/thousands separators ONLY in the numeric segment, never inside quoted suffixes like "U.S.D.".
      return formatted.replace(/^(\s*[-+]?\d[\d.,]*)/, (num) =>
        num.replace(/[.,]/g, (separator) => (separator === "." ? "," : ".")),
      );
    }
    return formatted;
  }
  return cell.w ?? XLSX.utils.format_cell(cell);
}

export function readExcel(
  bytes: Uint8Array,
  out: Collection,
  progress: Progress,
) {
  const parts = openPackage(bytes);
  const paths = sheetPaths(parts);
  // Capture cache presence from XML before SheetJS supplies default cell values.
  const scans = paths.map((path) => {
    const xml = path && parts.get(path);
    return xml && path?.includes("/worksheets/")
      ? inspectSheet(xml)
      : undefined;
  });
  const book = XLSX.read(checkedZip(parts), {
    type: "array",
    dense: false,
    cellStyles: true,
    cellNF: true,
    cellFormula: true,
    cellDates: false,
    cellHTML: false,
    sheetStubs: true,
  });
  if (!book.SheetNames.length || book.SheetNames.length > LIMITS.sheets)
    throw new ImportError("Libro sin hojas admitidas o con demasiadas hojas.");
  for (const [index, name] of book.SheetNames.entries()) {
    progress(`Leyendo hoja ${index + 1} de ${book.SheetNames.length}`);
    const sheet = book.Sheets[name];
    const scan = scans[index];
    const visibility = book.Workbook?.Sheets?.[index]?.Hidden ?? 0;
    const status =
      ["visible", "oculta", "muy oculta"][visibility] ??
      "visibilidad indeterminada";
    const prefix = `xlsx:${index + 1}`;
    out.add({
      id: prefix + ":name",
      kind: "sheet",
      text: name,
      sheet: name,
      location: `Hoja ${index + 1} · nombre (${status})`,
      hidden: !!visibility,
      reviewOnly: true,
      hiddenRows: scan?.hiddenRows,
      hiddenCols: scan?.hiddenCols,
    });
    if (!scan || !sheet) {
      out.warnings.push(`Hoja ${index + 1} · parte de hoja no inspeccionada.`);
      continue;
    }
    const addresses = new Set(Object.keys(sheet).filter(cellReference));
    for (const address of scan.formulas.keys()) addresses.add(address);
    const headers = new Map<number, string>();
    const ordered = Array.from(addresses, (a) => ({
      address: a,
      ...XLSX.utils.decode_cell(a),
    })).sort((a, b) => a.r - b.r || a.c - b.c);
    const first = ordered[0]?.r;
    for (const { address, r, c } of ordered) {
      const cell = (sheet[address] ?? { t: "z" }) as XLSX.CellObject;
      const row = r + 1,
        col = c + 1;
      const hidden = !!(
        visibility ||
        sheet["!rows"]?.[r]?.hidden ||
        sheet["!cols"]?.[c]?.hidden
      );
      const formula = scan.formulas.get(address);
      const missing = formula && !formula.cached;
      const text = missing
        ? "valor no disponible"
        : visibleValue(cell, !!book.Workbook?.WBProps?.date1904);
      if (r === first) headers.set(col, text);
      const base = { sheet: name, row, col, hidden, context: headers.get(col) };
      const id = `${prefix}:${address}`;
      const location = `${name}!${address}`;
      const value: Block = {
        ...base,
        id,
        text,
        location,
        kind: "cell",
        valueType: cell.t,
        numberFormat: typeof cell.z === "string" ? cell.z : undefined,
        rawValue: !missing && !(cell.v instanceof Date) ? cell.v : undefined,
        formulaCache: formula ? (missing ? "missing" : "present") : undefined,
      };
      out.add(value);
      if (formula)
        out.add({
          ...base,
          id: id + ":formula",
          kind: "formula",
          text: cell.f || formula.text,
          location:
            location +
            (missing ? " · fórmula sin caché" : " · fórmula con caché"),
          reviewOnly: true,
        });
      for (const [j, note] of (cell.c ?? []).entries()) {
        out.add({
          ...base,
          id: id + ":comment:" + j,
          kind: "comment",
          text: note.t,
          location: location + " · comentario",
          reviewOnly: true,
        });
        if (note.a)
          out.add({
            ...base,
            id: id + ":author:" + j,
            kind: "author",
            text: note.a,
            location: location + " · autor del comentario",
            reviewOnly: true,
          });
      }
      if (cell.l?.Target)
        out.add({
          ...base,
          id: id + ":link",
          kind: "link",
          text: cell.l.Target,
          location: location + " · destino del enlace",
          reviewOnly: true,
        });
    }
    out.warnings.push(
      `Hoja ${index + 1} (${status}) · ${ordered.length} celdas inventariadas y ${scan.formulas.size} fórmulas inspeccionadas.`,
    );
  }
  const names = [...parts.keys()];
  for (const [label, match] of [
    ["Macros", /vbaProject|macrosheet/i],
    ["Imágenes", /\/media\//],
    ["Objetos y dibujos", /\/(embeddings|drawings|charts)\//],
    ["Cachés y conexiones", /pivotCache|externalLink|connections\.xml/i],
  ] as const)
    out.warnings.push(
      `${label} · ${names.filter((name) => match.test(name)).length} partes reconocibles por nombre. Contenido fuera de cobertura.`,
    );
  out.warnings.push(
    "La revisión comprende las celdas y canales indicados. Metadatos del paquete, estilos, nombres definidos, reglas, objetos y otras extensiones pueden contener información adicional.",
  );
}
