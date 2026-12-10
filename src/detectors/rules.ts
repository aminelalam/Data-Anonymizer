import { fold, occurrences } from "./search";
import { titledNames } from "./narrative";

export interface DictionaryEntry {
  category: string;
  aliases: string[];
}
export interface Signal {
  start: number;
  end: number;
  category: string;
  rule: string;
  evidence: string;
}
export const normalizeDictionary = (entries: readonly DictionaryEntry[]) =>
  entries
    .flatMap((entry) =>
      entry.aliases.map((alias) => ({
        category: entry.category,
        needle: fold(alias.trim()).value,
      })),
    )
    .filter((x) => x.needle);
export type AliasIndex = ReturnType<typeof normalizeDictionary>;

const fieldRules: [RegExp, string][] = [
  [
    /^(cliente|client|customer|empresa|company|organitzacio|organizacion|proveedor|proveidor|supplier|acreedor|razon social|rao social)$/u,
    "CLIENTE",
  ],
  [
    /^(persona|nom|nombre|name|responsable|owner|empleado|empleat|employee|apellidos|cognoms|titular|trabajador|treballador)$/u,
    "PERSONA",
  ],
  [/^(sistema|system|application|aplicacion)$/u, "SISTEMA"],
  [/^(proyecto|projecte|project)$/u, "PROYECTO"],
  [
    /^(identificador interno|id interno|internal id|internal identifier|codi intern|n[º°.]?\s*factura|num(?:ero)?\s*(?:de\s*)?factura)$/u,
    "ID_INTERNO",
  ],
  [/^(dni|nie|nif|dni\/nie|nif\/nie)$/u, "DNI"],
  [/^(cif|nif\/cif|cif\/nif)$/u, "CIF"],
  [/^(iban|cuenta|cuenta bancaria|compte bancari|bank account)$/u, "IBAN"],
  [/^(telefono|tel|tfno|movil|mobile|phone|telefon)$/u, "TELEFONO"],
  [/^(direccion|domicilio|adreca|address|calle)$/u, "DIRECCION"],
  [/^(nuss|naf|seguridad social|nss)$/u, "NUSS"],
  [/^(tarjeta|card|credit card|num(?:ero)?\s*tarjeta)$/u, "TARJETA"],
];
const secretField =
  /^(clave|clave de acceso|contrasena|contrasenya|password|secret|api key|token|credencial)$/u;
export function fieldCategory(normalizedHeader: string) {
  if (secretField.test(normalizedHeader)) return "SECRETO";
  return fieldRules.find(([pattern]) => pattern.test(normalizedHeader))?.[1];
}
const dniLetters = "TRWAGMYFPDXBNJZSQVHLCKE";
function validDni(value: string) {
  const compact = value
    .toUpperCase()
    .replace(/[ -]/g, "")
    .replace(/^[XYZ]/, (c) => String("XYZ".indexOf(c)));
  return dniLetters[Number(compact.slice(0, -1)) % 23] === compact.slice(-1);
}

function validCif(value: string) {
  const compact = value.toUpperCase().replace(/[ -]/g, "");
  if (!/^[ABCDEFGHJNPQRSUVW]\d{7}[0-9A-J]$/.test(compact)) return false;
  const org = compact[0]!;
  const digits = compact.slice(1, 8);
  const actual = compact[8]!;
  let evenSum = 0;
  let oddSum = 0;
  for (let i = 0; i < 7; i++) {
    const d = Number(digits[i]);
    if (i % 2 === 1) evenSum += d;
    else {
      const doubled = d * 2;
      oddSum += Math.floor(doubled / 10) + (doubled % 10);
    }
  }
  const control = (10 - ((evenSum + oddSum) % 10)) % 10;
  const letter = "JABCDEFGHI"[control]!;
  if ("PQRSWN".includes(org)) return actual === letter;
  if ("ABEH".includes(org)) return actual === String(control);
  return actual === String(control) || actual === letter;
}

function validLuhn(digits: string) {
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

function validNuss(digits: string) {
  if (!/^\d{12}$/.test(digits)) return false;
  const prov = Number(digits.slice(0, 2));
  if (prov < 1 || prov > 53) return false;
  const sub = Number(digits.slice(2, 10));
  const check = Number(digits.slice(10, 12));
  const base =
    sub < 10_000_000
      ? BigInt(prov) * 10_000_000n + BigInt(sub)
      : BigInt(digits.slice(0, 10));
  return Number(base % 97n) === check;
}

function validIban(compact: string) {
  let remainder = 0;
  for (const ch of compact.slice(4) + compact.slice(0, 4)) {
    const n = ch < "A" ? ch : String(ch.charCodeAt(0) - 55);
    for (const digit of n) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

const ibanLength: Record<string, number> = {
  ES: 24,
  DE: 22,
  GB: 22,
  FR: 27,
  PT: 25,
  IT: 27,
  NL: 18,
  BE: 16,
  AD: 24,
  CH: 21,
  IE: 22,
  AT: 20,
  LU: 20,
  DK: 18,
  FI: 18,
  SE: 24,
  NO: 15,
  PL: 28,
  RO: 24,
  BG: 22,
  CZ: 24,
  HU: 28,
  GR: 27,
  HR: 21,
  SK: 24,
  SI: 19,
  EE: 20,
  LV: 21,
  LT: 20,
  CY: 28,
  MT: 31,
  IS: 26,
  LI: 21,
  MC: 27,
  SM: 27,
  GI: 23,
  BR: 29,
  AE: 23,
  SA: 24,
  TR: 26,
};

export function detect(
  text: string,
  header: string,
  aliases: AliasIndex,
  contextualSignals?: Signal[],
): Signal[] {
  const result: Signal[] = contextualSignals ?? titledNames(text);
  function add(
    start: number,
    end: number,
    category: string,
    rule: string,
    evidence: string,
  ) {
    if (end > start) result.push({ start, end, category, rule, evidence });
  }
  const field = fold(header.trim()).value;
  for (const m of text.matchAll(
    /(?<![\p{L}\d_])(?:INC|STRY|REQ|RITM|CHG|TASK)\d{5,12}(?![\p{L}\d_])/gu,
  ))
    add(
      m.index!,
      m.index! + m[0].length,
      "TICKET",
      "referencia-v1",
      "Referencia de trabajo",
    );
  for (const m of text.matchAll(
    /(?<![\p{L}\d_])[A-Z]{2,12}(?:_[A-Z][A-Z0-9]{1,30}){2,10}(?![\p{L}\d_])/gu,
  ))
    add(
      m.index!,
      m.index! + m[0].length,
      "SISTEMA",
      "codigo-v1",
      "Posible código interno",
    );
  for (const m of text.matchAll(
    /\b\d{1,2}\s+(?:de\s+)?(?:january|february|march|april|may|june|july|august|september|october|november|december|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|gener|febrer|març|maig|juny|juliol|agost|setembre|novembre|desembre)\s+(?:de\s+)?\d{4}\b/giu,
  ))
    add(
      m.index!,
      m.index! + m[0].length,
      "FECHA",
      "mes-escrito-v1",
      "Fecha con mes escrito",
    );
  const occupied: Array<[number, number]> = [];
  const overlaps = (s: number, e: number) =>
    occupied.some(([a, b]) => a < e && b > s);
  const reserve = (s: number, e: number) => occupied.push([s, e]);

  // Secrets first so URIs/PEM/tokens are never misclassified as emails or phones.
  for (const m of text.matchAll(
    /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]{10,}?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
  )) {
    add(
      m.index!,
      m.index! + m[0].length,
      "SECRETO",
      "credencial-pem-v1",
      "Clave privada en formato PEM",
    );
    reserve(m.index!, m.index! + m[0].length);
  }
  for (const m of text.matchAll(
    /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqp|amqps|mssql|ftp|sftp|https?):\/\/([^:\s/@]+):([^\s]+)@[a-zA-Z0-9.-]+(?::\d+)?/gi,
  )) {
    const passStart = m.index! + m[0].indexOf(":" + m[2]! + "@") + 1;
    const passEnd = passStart + m[2]!.length;
    add(
      passStart,
      passEnd,
      "SECRETO",
      "credencial-uri-v1",
      "Contraseña en cadena de conexión",
    );
    reserve(m.index!, m.index! + m[0].length);
  }
  for (const m of text.matchAll(
    /\bAuthorization\s*:\s*Bearer\s+([^\s"',;]{10,})/gi,
  )) {
    const start = m.index! + m[0].length - m[1]!.length;
    add(
      start,
      start + m[1]!.length,
      "SECRETO",
      "credencial-bearer-v1",
      "Token Bearer en cabecera",
    );
    reserve(start, start + m[1]!.length);
  }
  for (const m of text.matchAll(
    /["']?\b(?:password|passwd|pwd|contrase[ñn]a|contrasenya|api[_ -]?key|apikey|client[_ -]?secret|access[_ -]?token|refresh[_ -]?token|auth[_ -]?token|private[_ -]?key|token|secret|clave)\b["']?\s*[:=]\s*["']?([^\s"',;}{]{3,})/giu,
  )) {
    const start = m.index! + m[0].lastIndexOf(m[1]!);
    if (!overlaps(start, start + m[1]!.length)) {
      add(
        start,
        start + m[1]!.length,
        "SECRETO",
        "credencial-campo-v1",
        "Valor en campo de credencial",
      );
      reserve(start, start + m[1]!.length);
    }
  }
  for (const m of text.matchAll(
    /\b(?:sk-[a-zA-Z0-9_-]{16,}|(?:sk|rk|pk)_(?:live|test)_[a-zA-Z0-9]{16,}|gh[pousr]_[a-zA-Z0-9]{20,}|github_pat_[a-zA-Z0-9_]{20,}|A(?:KIA|SIA)[A-Z0-9]{16}|AIza[0-9A-Za-z_-]{35}|xox[baprs]-[A-Za-z0-9-]{10,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g,
  )) {
    if (!overlaps(m.index!, m.index! + m[0].length)) {
      add(
        m.index!,
        m.index! + m[0].length,
        "SECRETO",
        "credencial-prefijo-v1",
        "Prefijo o formato reconocible de credencial",
      );
      reserve(m.index!, m.index! + m[0].length);
    }
  }
  for (const m of text.matchAll(
    /(?<![\p{L}\d._%+\-])[\p{L}\d._%+\-]+@[\p{L}\d\-]+(?:\.[\p{L}\d\-]+)+/gu,
  )) {
    if (!overlaps(m.index!, m.index! + m[0].length)) {
      add(
        m.index!,
        m.index! + m[0].length,
        "CORREO",
        "correo-v1",
        "Formato de correo",
      );
      reserve(m.index!, m.index! + m[0].length);
    }
  }
  for (const m of text.matchAll(/\b(?:[XYZ][ -]?\d{7}|\d{8})[ -]?[A-Z]\b/gi)) {
    const valid = validDni(m[0]);
    if (
      valid ||
      /\b(dni|nie|nif)\b/.test(field) ||
      /\b(?:dni|nie|nif)\s*[:=#]?\s*$/i.test(
        text.slice(Math.max(0, m.index! - 12), m.index!),
      )
    ) {
      add(
        m.index!,
        m.index! + m[0].length,
        /^[XYZ]/i.test(m[0]) ? "NIE" : "DNI",
        valid ? "documento-control-v1" : "documento-contexto-v1",
        valid
          ? "Letra de control verificada"
          : "Formato plausible con control incorrecto",
      );
      reserve(m.index!, m.index! + m[0].length);
    }
  }
  for (const m of text.matchAll(
    /\b[ABCDEFGHJNPQRSUVW][ -]?\d{7}[ -]?[0-9A-J]\b/gi,
  )) {
    if (overlaps(m.index!, m.index! + m[0].length)) continue;
    const valid = validCif(m[0]);
    const hasCtx =
      /\b(cif|nif)\b/.test(field) ||
      /\b(?:cif|nif)\s*[:=#]?\s*$/i.test(
        text.slice(Math.max(0, m.index! - 12), m.index!),
      );
    if (valid || hasCtx) {
      add(
        m.index!,
        m.index! + m[0].length,
        "CIF",
        valid ? "cif-control-v1" : "cif-contexto-v1",
        valid
          ? "Dígito de control CIF verificado"
          : "CIF plausible con control incorrecto",
      );
      reserve(m.index!, m.index! + m[0].length);
    }
  }
  for (const m of text.matchAll(/\b[A-Z]{2}\d{2}(?:[ -]?[A-Z0-9]){10,30}/gi)) {
    const upper = m[0].toUpperCase();
    const expected = ibanLength[upper.slice(0, 2)];
    const compact = upper.replace(/[ -]/g, "");
    if (!expected || compact.length < expected) continue;
    let chars = 0,
      end = 0;
    while (chars < expected && end < m[0].length)
      if (!/[ -]/.test(m[0][end++]!)) chars++;
    if (/^[A-Z0-9]$/i.test(text[m.index! + end] || "")) continue;
    const valid = validIban(compact.slice(0, expected));
    if (valid || field.includes("iban") || field.includes("cuenta")) {
      add(
        m.index!,
        m.index! + end,
        "IBAN",
        "iban-v1",
        valid
          ? "Módulo 97 verificado"
          : "IBAN plausible con control incorrecto",
      );
      reserve(m.index!, m.index! + end);
    }
  }
  for (const m of text.matchAll(
    /(?<![\p{L}\d])(?:4\d{3}|5[1-5]\d{2}|2[2-7]\d{2}|3[47]\d{2}|6(?:011|5\d{2}))(?:[ -]?\d{4}){2,3}(?:[ -]?\d{1,4})?(?![\p{L}\d])/gu,
  )) {
    const digits = m[0].replace(/[ -]/g, "");
    if (
      !overlaps(m.index!, m.index! + m[0].length) &&
      (validLuhn(digits) || field.includes("tarjeta") || field.includes("card"))
    ) {
      add(
        m.index!,
        m.index! + m[0].length,
        "TARJETA",
        "tarjeta-luhn-v1",
        "Número de tarjeta bancaria verificado",
      );
      reserve(m.index!, m.index! + m[0].length);
    }
  }
  for (const m of text.matchAll(
    /(?<![\p{L}\d])\d{2}[ /-]\d{8}[ /-]\d{2}(?![\p{L}\d])/gu,
  )) {
    const digits = m[0].replace(/[ /-]/g, "");
    if (
      !overlaps(m.index!, m.index! + m[0].length) &&
      (validNuss(digits) || /\b(nuss|naf|nss|seguridad social)\b/.test(field))
    ) {
      add(
        m.index!,
        m.index! + m[0].length,
        "NUSS",
        "nuss-v1",
        "Número de afiliación a la Seguridad Social",
      );
      reserve(m.index!, m.index! + m[0].length);
    }
  }
  for (const m of text.matchAll(
    /(?<![\p{L}\d.])(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?![\p{L}\d]|\.\d)/gu,
  )) {
    if (!overlaps(m.index!, m.index! + m[0].length)) {
      add(
        m.index!,
        m.index! + m[0].length,
        "IP",
        "ip-v1",
        "Dirección IPv4",
      );
      reserve(m.index!, m.index! + m[0].length);
    }
  }
  for (const m of text.matchAll(
    /(?<![\p{L}\d.#])(?:\+\d{1,3}[ .-]?)?(?:\(\d{2,4}\)[ .-]?)?\d(?:[ .-]?\d){8,14}(?![\p{L}\d]|\.\d)/gu,
  )) {
    const start = m.index!,
      end = start + m[0].length;
    if (overlaps(start, end)) continue;
    const raw = m[0];
    const hasSepOrPrefix = /[+(). -]/.test(raw);
    const phoneCtx =
      /\b(tel|tfno|telefono|movil|phone|mobile|fax)\b/.test(field) ||
      /\b(?:tel(?:[eé]fono)?|tfno|m[oó]vil|phone|fax)\s*[:.#]?\s*$/i.test(
        text.slice(Math.max(0, start - 16), start),
      );
    const refCtx =
      /\b(?:factura|pedido|ref|orden|invoice|order|albar[aá]n|n[º°])\s*[:.#-]?\s*$/i.test(
        text.slice(Math.max(0, start - 18), start),
      );
    if (refCtx && !phoneCtx) continue;
    if (hasSepOrPrefix || phoneCtx || /^[6789]\d{8}$/.test(raw)) {
      add(
        start,
        end,
        "TELEFONO",
        "telefono-v1",
        "Secuencia telefónica plausible",
      );
    }
  }
  for (const m of text.matchAll(
    /\b(?:\d{4}[-/]\d{2}[-/]\d{2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})\b/g,
  ))
    add(
      m.index!,
      m.index! + m[0].length,
      "FECHA",
      "fecha-v1",
      "Fecha generalizable",
    );
  for (const m of text.matchAll(
    /(?:\b\d+(?:[.,]\d+)*[ \u00a0]?(?:EUR\b|euros?\b|USD\b|€)|[€$]\s?\d+(?:[.,]\d+)*)/gi,
  ))
    add(
      m.index!,
      m.index! + m[0].length,
      "IMPORTE",
      "importe-v1",
      "Importe con unidad",
    );
  const trimmed = text.trim();
  if (trimmed) {
    const start = text.indexOf(trimmed);
    const category = fieldCategory(field);
    if (category && category !== "SECRETO")
      add(
        start,
        start + trimmed.length,
        category,
        "columna-v1",
        "Encabezado de columna",
      );
    if (category === "SECRETO")
      add(
        start,
        start + trimmed.length,
        "SECRETO",
        "columna-secreta-v1",
        "Campo de credencial",
      );
  }
  if (aliases.length) {
    const view = fold(text);
    for (const { category, needle } of aliases)
      for (const [start, end] of occurrences(view, needle))
        add(start, end, category, "diccionario-v1", "Alias de diccionario");
  }
  return result;
}
