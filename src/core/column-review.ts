import type { Block } from "../adapters/types";
import { CaseEngine, type DictionaryEntry, type Finding } from "./index";
import { fieldCategory } from "../detectors/rules";
import type { NerMode } from "../detectors/ner-provider";
import type { Signal } from "../detectors/rules";

export type ColumnAction =
  | "label"
  | "omit"
  | "keep"
  | "exact"
  | "link"
  | "generalize"
  | "scale";
export interface ColumnPlan {
  key: string;
  sheet: string;
  docId?: string;
  docName?: string;
  column: number;
  header: string;
  headerId?: string;
  count: number;
  sample: string;
  keptSample: string;
  generalization?: string;
  generalizedSample?: string;
  scalable?: boolean;
  scaledSample?: string;
  scaleFactor?: number;
  category: string;
  suggested: ColumnAction;
}

const keyOf = (b: Block) => JSON.stringify([b.docId ?? "", b.sheet, b.col]);
const normalize = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
const headers: Record<string, string> = Object.assign(Object.create(null), {
  incidencia: "TICKET",
  "numero de incidencia": "TICKET",
  "id de incidencia": "TICKET",
  "ticket id": "TICKET",
  ticket: "TICKET",
  referencia: "TICKET",
  sistema: "SISTEMA",
  "codigo de aplicacion": "SISTEMA",
  aplicacion: "SISTEMA",
  correo: "CORREO",
  email: "CORREO",
  "correo electronico": "CORREO",
  "correu electronic": "CORREO",
  "email address": "CORREO",
  cliente: "CLIENTE",
  proveedor: "CLIENTE",
  proveidor: "CLIENTE",
  acreedor: "CLIENTE",
  "razon social": "CLIENTE",
  "rao social": "CLIENTE",
  empresa: "CLIENTE",
  responsable: "PERSONA",
  nombre: "PERSONA",
  apellidos: "PERSONA",
  empleado: "PERSONA",
  empleat: "PERSONA",
  trabajador: "PERSONA",
  titular: "PERSONA",
  nif: "DNI",
  dni: "DNI",
  nie: "NIE",
  cif: "CIF",
  "nif/cif": "CIF",
  "cif/nif": "CIF",
  iban: "IBAN",
  cuenta: "IBAN",
  "cuenta bancaria": "IBAN",
  telefono: "TELEFONO",
  movil: "TELEFONO",
  tfno: "TELEFONO",
  direccion: "DIRECCION",
  domicilio: "DIRECCION",
  ubicacion: "UBICACION",
  "ubicacion de custodia": "UBICACION",
  localizacion: "UBICACION",
  sede: "UBICACION",
  delegacion: "UBICACION",
  oficina: "UBICACION",
  ciudad: "UBICACION",
  municipio: "UBICACION",
  provincia: "UBICACION",
  pais: "UBICACION",
  nuss: "NUSS",
  tarjeta: "TARJETA",
  comercial: "PERSONA",
  gestor: "PERSONA",
  consultor: "PERSONA",
  director: "PERSONA",
  subcontrata: "CLIENTE",
  sociedad: "CLIENTE",
  filial: "CLIENTE",
  proyecto: "PROYECTO",
  "centro de coste": "CENTRO_COSTE",
  departamento: "DEPARTAMENTO",
  estado: "ESTADO",
  status: "ESTADO",
  duracion: "MEDIDA",
  segundos: "MEDIDA",
  "duracion (s)": "MEDIDA",
  horas: "MEDIDA",
  unidades: "MEDIDA",
  cantidad: "MEDIDA",
  importe: "IMPORTE",
  "importe eur": "IMPORTE",
  import: "IMPORTE",
  "import eur": "IMPORTE",
  amount: "IMPORTE",
  "amount eur": "IMPORTE",
  precio: "IMPORTE",
  preu: "IMPORTE",
  price: "IMPORTE",
  salario: "IMPORTE",
  "salario bruto": "IMPORTE",
  "salario neto": "IMPORTE",
  sueldo: "IMPORTE",
  facturacion: "IMPORTE",
  ventas: "IMPORTE",
  ingresos: "IMPORTE",
  costes: "IMPORTE",
  gastos: "IMPORTE",
  margen: "IMPORTE",
  beneficio: "IMPORTE",
  presupuesto: "IMPORTE",
  total: "IMPORTE",
  fecha: "FECHA",
  date: "FECHA",
  data: "FECHA",
  ano: "ANO",
  year: "ANO",
  estat: "ESTADO",
  state: "ESTADO",
  hores: "MEDIDA",
  hours: "MEDIDA",
  segons: "MEDIDA",
  seconds: "MEDIDA",
  descripcio: "TEXTO",
  description: "TEXTO",
  "short description": "TEXTO",
  albaran: "ID_INTERNO",
  albara: "ID_INTERNO",
  "delivery note": "ID_INTERNO",
  factura: "ID_INTERNO",
  "n factura": "ID_INTERNO",
  "num factura": "ID_INTERNO",
  "codigo sap": "ID_INTERNO",
  posicion: "POSICION",
  descripcion: "TEXTO",
  observacion: "TEXTO",
  resumen: "TEXTO",
  asunto: "TEXTO",
  notas: "TEXTO",
  comentarios: "TEXTO",
  concepto: "TEXTO",
  contacto: "CORREO",
  clave: "SECRETO",
  password: "SECRETO",
});
const stableCodes = new Set([
  "TICKET",
  "SISTEMA",
  "PROYECTO",
  "CORREO",
  "ID_INTERNO",
  "CIF",
  "DNI",
  "NIE",
  "IBAN",
  "TELEFONO",
  "NUSS",
  "TARJETA",
  "UBICACION",
  "DIRECCION",
  "IP",
  "DEPARTAMENTO",
  "CENTRO_COSTE",
]);
const sensitiveLabelCategories = new Set([
  "TICKET",
  "SISTEMA",
  "PROYECTO",
  "CORREO",
  "CLIENTE",
  "PERSONA",
  "ORGANIZACION",
  "ID_INTERNO",
  "DNI",
  "NIE",
  "CIF",
  "IBAN",
  "TELEFONO",
  "TARJETA",
  "NUSS",
  "DIRECCION",
  "UBICACION",
  "IP",
]);
function colLetters(col: number): string {
  let n = col;
  let out = "";
  while (n > 0) {
    out = String.fromCharCode(65 + ((n - 1) % 26)) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out || "A";
}
function semanticCategoryFromHeader(headerText: string, col: number): string {
  const clean = normalize(headerText)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!clean) return "COL_" + colLetters(col);
  const prefixed = /^\d/.test(clean) ? "COL_" + clean : clean;
  const trimmed = prefixed.slice(0, 24).replace(/_+$/g, "");
  return trimmed === "SECRETO" || trimmed === "DATO"
    ? "COL_" + colLetters(col)
    : trimmed;
}
export function generateScaleFactor(): number {
  const arr = new Uint32Array(1);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    arr[0] = Math.floor(Math.random() * 0xffffffff);
  }
  const u = (arr[0]! % 100_000) / 100_000;
  // Choose either shrink [0.4317..0.8693] or grow [1.1713..2.6789] avoiding trivial 0.5 / 1.0 / 2.0
  const raw = u < 0.45 ? 0.4317 + (u / 0.45) * 0.43 : 1.1713 + ((u - 0.45) / 0.55) * 1.49;
  return Number(raw.toFixed(4));
}
interface ParsedScalable {
  value: number;
  prefix: string;
  suffix: string;
  decimalSep: "," | ".";
  thousandsSep: "" | "." | ",";
  decimals: number;
}
export function parseScalableCell(b: Block): ParsedScalable | undefined {
  const rawText = b.text.trim();
  if (!rawText) return undefined;
  if (rawText.includes("%") || rawText.includes("‰")) return undefined;
  if (b.numberFormat) {
    const cleanFmt = b.numberFormat.replace(/"[^"]*"/g, "");
    if (cleanFmt.includes("%") || /[dmyhs]/i.test(cleanFmt)) return undefined;
  }
  const m =
    /^((?:EUR|USD|€|\$)\s*)?([-+\-−]?(?:\d{1,3}(?:[.,]\d{3})+|\d+)(?:([.,])\d{1,8})?)(\s*(?:EUR|USD|€|\$))?$/i.exec(
      rawText,
    );
  if (!m) return undefined;
  const prefix = m[1] ?? "";
  const numStr = m[2]!.replace("−", "-");
  const suffix = m[4] ?? "";
  // Avoid ID codes with leading zeros like "00123" unless explicit decimals exist
  if (/^[-+]?0\d+$/.test(numStr) && b.valueType !== "n") return undefined;

  let value: number;
  let decimalSep: "," | "." = ",";
  let thousandsSep: "" | "." | "," = "";
  let decimals = 0;

  const hasDotThousands = /^-?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(numStr);
  const hasCommaThousands = /^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(numStr);
  if (hasDotThousands) {
    thousandsSep = ".";
    decimalSep = ",";
    const decPart = numStr.split(",")[1];
    decimals = decPart ? decPart.length : 0;
    value = Number(numStr.replace(/\./g, "").replace(",", "."));
  } else if (hasCommaThousands) {
    thousandsSep = ",";
    decimalSep = ".";
    const decPart = numStr.split(".")[1];
    decimals = decPart ? decPart.length : 0;
    value = Number(numStr.replace(/,/g, ""));
  } else if (numStr.includes(",")) {
    decimalSep = ",";
    decimals = numStr.split(",")[1]?.length ?? 0;
    value = Number(numStr.replace(",", "."));
  } else if (numStr.includes(".")) {
    decimalSep = ".";
    decimals = numStr.split(".")[1]?.length ?? 0;
    value = Number(numStr);
  } else {
    value = Number(numStr);
    decimalSep = b.numberFormat?.includes(",") ? "," : ".";
  }

  if (b.valueType === "n" && typeof b.rawValue === "number" && Number.isFinite(b.rawValue)) {
    value = b.rawValue;
  }
  if (!Number.isFinite(value)) return undefined;
  return { value, prefix, suffix, decimalSep, thousandsSep, decimals };
}
export function scaleCellValue(
  b: Block,
  factor: number,
): { text: string; numeric: number } {
  const parsed = parseScalableCell(b);
  if (!parsed) throw Error(`La celda ${b.location} no es escalable proporcionalmente.`);
  const outDecimals = Math.max(parsed.decimals, 2);
  const scaled = Number((parsed.value * factor).toFixed(outDecimals));
  const fixed = Math.abs(scaled).toFixed(outDecimals);
  const [intPart, decPart] = fixed.split(".");
  const groupedInt = parsed.thousandsSep
    ? intPart!.replace(/\B(?=(\d{3})+(?!\d))/g, parsed.thousandsSep)
    : intPart!;
  const sign = scaled < 0 ? "-" : "";
  const formattedNum =
    sign + groupedInt + (outDecimals > 0 ? parsed.decimalSep + decPart : "");
  return {
    text: parsed.prefix + formattedNum + parsed.suffix,
    numeric: scaled,
  };
}
const headerCategory = (s: string) => {
  const key = normalize(s);
  return headers[key] ?? fieldCategory(key);
};
function generalizeValue(category: string, b: Block): string | undefined {
  if (category === "FECHA") {
    // A written date can have an ambiguous day and month but still an explicit year.
    return b.text
      .trim()
      .match(
        /^(?:(\d{4})[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/](\d{4}))$/,
      )
      ?.slice(1)
      .find(Boolean);
  }
  if (category !== "IMPORTE") return;
  const visible = b.text.trim();
  const numberText = visible
    .replace(/^(EUR|USD|€|\$)\s*|\s*(EUR|USD|€|\$)$/gi, "")
    .trim();
  const n =
    typeof b.rawValue === "number" && /^[-+\d.,\s]+$/.test(numberText)
      ? b.rawValue
      : /^[-+]?\d+(?:[,.]\d{1,2})?$/.test(numberText)
        ? Number(numberText.replace(",", "."))
        : NaN;
  if (!Number.isFinite(n)) return;
  const unit = visible.match(/EUR|USD|€|\$/i)?.[0].toUpperCase();
  const magnitude = Math.abs(n);
  const band =
    magnitude < 1000
      ? "Menos de mil"
      : magnitude < 10000
        ? "De mil a menos de diez mil"
        : "Diez mil o más";
  return (n < 0 ? "Negativo · " : "") + band + (unit ? " " + unit : "");
}
export function labelExplanation(category: string) {
  return ["PERSONA", "CLIENTE"].includes(category)
    ? "Cada aparición recibe su propia etiqueta. Si quieres agrupar nombres idénticos, elige la opción de vincular."
    : "Cada valor idéntico comparte la misma etiqueta en la columna para que la IA pueda cruzar, contar y agrupar filas.";
}
const shorten = (value: string) =>
  value.length > 72 ? value.slice(0, 71) + "…" : value;
export function planColumns(
  blocks: Block[],
  engine: CaseEngine,
  scaleFactor = generateScaleFactor(),
): ColumnPlan[] {
  if (blocks.some((b) => !b.reviewOnly && b.kind !== "cell")) return [];
  const groups = new Map<string, Block[]>();
  for (const b of blocks)
    if (b.kind === "cell" && b.col && b.sheet && !b.reviewOnly) {
      const k = keyOf(b);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(b);
    }
  const hits = new Map<string, Finding[]>();
  for (const f of engine.findings) {
    if (!hits.has(f.blockId)) hits.set(f.blockId, []);
    hits.get(f.blockId)!.push(f);
  }
  // Check whether each sheet has a multi-column header row at its minimum row
  const sheetColsByRow = new Map<string, { minRow: number; headersOk: number; total: number }>();
  for (const cells of groups.values()) {
    const first = cells[0]!;
    const sheetKey = `${first.docId ?? ""}\u0000${first.sheet!}`;
    const rest = cells.slice(1).filter((b) => b.text.trim());
    const looksTextTitle =
      first.text === first.context &&
      first.text.trim().length > 0 &&
      first.text.trim().length <= 64 &&
      first.valueType !== "n" &&
      !(hits.get(first.id)?.length ?? 0) &&
      !/^-?\d+(?:[.,]\d+)?$/.test(first.text.trim()) &&
      rest.length > 0;
    const prev = sheetColsByRow.get(sheetKey);
    const row = first.row ?? 1;
    if (!prev || row < prev.minRow) {
      sheetColsByRow.set(sheetKey, {
        minRow: row,
        headersOk: looksTextTitle ? 1 : 0,
        total: 1,
      });
    } else if (row === prev.minRow) {
      prev.total++;
      if (looksTextTitle) prev.headersOk++;
    }
  }
  const result: ColumnPlan[] = [];
  for (const [key, cells] of groups) {
    const first = cells[0]!;
    const rest = cells.slice(1).filter((b) => b.text.trim());
    const knownHeader =
      first.text === first.context ? headerCategory(first.text) : undefined;
    const restTypes = new Set(
      rest.map(
        (b) =>
          hits.get(b.id)?.find((f) => f.start === 0 && f.end === b.text.length)
            ?.category ?? "",
      ),
    );
    const firstHasHits = (hits.get(first.id)?.length ?? 0) > 0;
    const restNumeric =
      rest.length > 0 &&
      rest.every(
        (b) =>
          b.valueType === "n" ||
          /^[-+]?\d[\d.,\s]*(?:€|\$|EUR|USD|%)?$/i.test(b.text.trim()),
      );
    const sheetMeta = sheetColsByRow.get(`${first.docId ?? ""}\u0000${first.sheet!}`);
    const multiColHeaderRow =
      !!sheetMeta &&
      sheetMeta.total >= 2 &&
      sheetMeta.minRow === first.row &&
      sheetMeta.headersOk === sheetMeta.total;
    const inferredHeader =
      !knownHeader &&
      first.text === first.context &&
      first.text.trim().length > 0 &&
      first.text.trim().length <= 64 &&
      first.valueType !== "n" &&
      !firstHasHits &&
      rest.length > 0 &&
      (multiColHeaderRow ||
        (restTypes.size === 1 && Boolean([...restTypes][0])) ||
        (restNumeric && !/^[-+]?\d/.test(first.text.trim())));
    const header = knownHeader || inferredHeader ? first : undefined;
    const data = cells.filter((b) => b !== header && b.text.trim());
    const types = new Set(
      data.map(
        (b) =>
          hits.get(b.id)?.find((f) => f.start === 0 && f.end === b.text.length)
            ?.category ?? "",
      ),
    );
    const containsSecret = cells.some((b) =>
      hits
        .get(b.id)
        ?.some((f) => f.signals.some((s) => s.category === "SECRETO")),
    );
    const known = header ? headerCategory(header.text) : undefined;
    const common = types.size === 1 ? [...types][0] : undefined;
    const headerSemantic = header
      ? semanticCategoryFromHeader(header.text, first.col!)
      : undefined;
    const category = containsSecret
      ? "SECRETO"
      : known || common || headerSemantic || "COL_" + colLetters(first.col!);
    let suggested: ColumnAction = "keep";
    if (containsSecret) {
      suggested = "omit";
    } else if (sensitiveLabelCategories.has(category)) {
      suggested = "label";
    }
    const nonScalableCat = new Set([
      "SECRETO",
      "FECHA",
      "ANO",
      "DNI",
      "NIE",
      "CIF",
      "IBAN",
      "TELEFONO",
      "NUSS",
      "TARJETA",
      "IP",
    ]);
    const scalable =
      !nonScalableCat.has(category) &&
      data.length > 0 &&
      data.every((b) => parseScalableCell(b) !== undefined);
    const example =
      data.find((b) => !b.hidden && b !== first) ?? data.find((b) => !b.hidden);
    let keptSample = example?.text ?? "";
    if (example && !containsSecret) {
      for (const hit of [...(hits.get(example.id) ?? [])].sort(
        (a, b) => b.start - a.start,
      )) {
        if (!["FECHA", "IMPORTE"].includes(hit.category)) {
          keptSample =
            keptSample.slice(0, hit.start) +
            "[" +
            hit.category +
            "_…]" +
            keptSample.slice(hit.end);
        }
      }
    }
    result.push({
      key,
      sheet: first.sheet!,
      docId: first.docId,
      docName: first.docName,
      column: first.col!,
      header: header?.text ?? "",
      headerId: header?.id,
      count: data.length,
      sample: containsSecret
        ? "Credencial oculta"
        : shorten(example?.text ?? ""),
      keptSample: containsSecret ? "" : shorten(keptSample),
      generalization:
        data.length &&
        ["FECHA", "IMPORTE"].includes(category) &&
        data.every((b) => generalizeValue(category, b) !== undefined)
          ? category === "FECHA"
            ? "Mostrar solo el año"
            : "Mostrar una franja de importe"
          : undefined,
      generalizedSample: example
        ? generalizeValue(category, example)
        : undefined,
      scalable,
      scaledSample:
        scalable && example
          ? scaleCellValue(example, scaleFactor).text
          : undefined,
      scaleFactor: scalable ? scaleFactor : undefined,
      category,
      suggested,
    });
  }
  return result;
}

// Build a fresh candidate: a failed batch never commits a partially reviewed case.
export function applyColumns(
  blocks: Block[],
  dictionary: DictionaryEntry[],
  plans: ColumnPlan[],
  choices: Record<string, ColumnAction>,
  omitBlocks: readonly string[] = [],
  numberPairs: ReadonlyMap<string, string> = new Map(),
  engineOptions?: {
    nerMode?: NerMode;
    extraSignals?: ReadonlyMap<string, Signal[]>;
  },
  scaleFactorOverride?: number,
) {
  const engine = new CaseEngine(blocks, dictionary, numberPairs, engineOptions);
  const columns = new Map(plans.map((p) => [p.key, p]));
  const omissions = new Set(omitBlocks);
  const activeScaleFactor =
    scaleFactorOverride ??
    plans.find((p) => p.scaleFactor)?.scaleFactor ??
    generateScaleFactor();
  if (!columns.size)
    throw Error("Elige la revisión detallada para este documento.");
  for (const p of plans)
    if (
      ![
        "keep",
        "exact",
        "omit",
        "label",
        "link",
        "generalize",
        "scale",
      ].includes(choices[p.key]) ||
      (choices[p.key] === "generalize" && !p.generalization) ||
      (choices[p.key] === "scale" && !p.scalable) ||
      (choices[p.key] === "link" && p.category === "SECRETO") ||
      (p.category === "SECRETO" && choices[p.key] !== "omit")
    )
      throw Error("Revisa las opciones de las columnas.");
  const byBlock = new Map<string, Finding[]>();
  for (const f of engine.findings) {
    if (!byBlock.has(f.blockId)) byBlock.set(f.blockId, []);
    byBlock.get(f.blockId)!.push(f);
  }
  const scaledCols: string[] = [];
  for (const p of plans) {
    if (choices[p.key] === "scale") {
      scaledCols.push(`${p.sheet}!${colLetters(p.column)}`);
    }
  }
  if (scaledCols.length) engine.setScaleMeta(activeScaleFactor, scaledCols);

  for (const b of blocks) {
    if (b.text && omissions.has(b.id)) {
      engine.decide(engine.mark(b.id, 0, b.text.length, "PRIVADO"), {
        action: "suppress",
      });
      continue;
    }
    const plan = columns.get(keyOf(b)),
      hits = byBlock.get(b.id) ?? [];
    if (
      plan &&
      choices[plan.key] === "exact" &&
      b.kind === "cell" &&
      !b.reviewOnly &&
      b.text
    ) {
      // Authorize this entire occurrence, including spaces and undetected aliases.
      // The credential check still runs independently on the completed selection.
      engine.decide(engine.mark(b.id, 0, b.text.length, "DATO"), {
        action: "keep",
        keepExact: true,
      });
      continue;
    }
    if (
      plan &&
      b.kind === "cell" &&
      !b.reviewOnly &&
      b.text &&
      b.id !== plan.headerId &&
      choices[plan.key] !== "keep"
    ) {
      const omit =
        choices[plan.key] === "omit" ||
        (choices[plan.key] === "generalize" && !b.text.trim()) ||
        hits.some((f) => f.signals.some((s) => s.category === "SECRETO"));
      const id = engine.mark(b.id, 0, b.text.length, plan.category);
      if (omit) {
        engine.decide(id, { action: "suppress" });
      } else if (choices[plan.key] === "scale") {
        const scaled = scaleCellValue(b, activeScaleFactor);
        engine.decide(id, {
          action: "scale",
          value: scaled.text,
          numericValue: scaled.numeric,
        });
      } else if (choices[plan.key] === "generalize") {
        engine.decide(id, {
          action: "generalize",
          value: generalizeValue(plan.category, b),
        });
      } else {
        const linkEntity =
          stableCodes.has(plan.category) ||
          choices[plan.key] === "link" ||
          !["PERSONA", "CLIENTE"].includes(plan.category);
        engine.decide(id, {
          action: "replace",
          category: plan.category,
          entity: linkEntity ? b.text : undefined,
        });
      }
    } else {
      for (const f of hits) {
        if (f.category === "SECRETO")
          engine.decide(f.id, { action: "suppress" });
        else if (
          plan &&
          choices[plan.key] === "keep" &&
          ["FECHA", "IMPORTE"].includes(f.category)
        )
          engine.decide(f.id, { action: "keep" });
        else
          engine.decide(f.id, {
            action: "replace",
            entity: stableCodes.has(f.category)
              ? b.text.slice(f.start, f.end)
              : undefined,
          });
      }
    }
  }
  engine.approve();
  return engine;
}
