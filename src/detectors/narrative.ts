import type { Block } from "../adapters/types";
import type { Signal } from "./rules";
import { coversWordBoundary } from "./search";

// Case-sensitive name shapes. Translating a preceding cue to lowercase must
// never make ordinary lowercase prose match a proper name.
const space = "[ \\t\\u00a0]+";
const word = String.raw`(?:[dl][’'])?\p{Lu}[\p{L}\p{M}]*(?:[-’'][\p{L}\p{M}]+)*`;
const excluded =
  "(?:The|This|That|He|She|They|In|On|By|El|La|Los|Las|Els|Les|Entre|Para|Con|Sin|Por|Desde|Hacia|Hasta|Según|Segun|Sobre|Ante|Bajo|Tras|Mediante|Durante|Contra|Como|Donde|Cuando|Mientras|Aunque|Porque|Pero|Sino|También|Tambien|Además|Ademas|En|De|Del|Al|Un|Una|Unos|Unas|Este|Esta|Estos|Estas|Ese|Esa|Mr|Mrs|Ms|Dr|Court|Tribunal|Article|Section|Government)";
const atom = `(?!${excluded}(?![\\p{L}\\p{M}]))(?:(?:\\p{Lu}\\.){1,5}|${word})`;
const particles =
  "(?:(?:de|del|da|di|du|la|le|van|von|der|den|bin|al)" + space + "){0,2}";
const nameAt = new RegExp(
  atom + "(?:" + space + particles + atom + "){0,5}",
  "uy",
);
const titleAt = /(?:Mrs|Miss|Mr|Ms|Dr|Dra|Srta|Sra|Sr)\.?[ \t\u00a0]+/uy;
const titles =
  /(?<![\p{L}\p{M}\d_])(?:Mrs|Miss|Mr|Ms|Dra|Dr|Srta|Sra|Sr)\.?[ \t\u00a0]+/gu;
const role =
  /\b(?:nationals?|applicants?|claimants?|demandantes?|solicitantes?|sol·licitants?)\s*[:,]\s*|\b(?:represented by|representad[oa]s? por|representad[ae]s? per|representats? per|responsable|firmado por|signat per|(?:the (?:first |second )?applicant (?:is|was))|(?:(?:her|his|their) (?:son|daughter|spouse|husband|wife))|(?:su (?:hij[oa]|cónyuge)))\s*[:,：]?[ \t\u00a0]+/giu;
const reference =
  /\b(?:applications?|appeals?|cases?|files?|claims?|expedientes?|expedients?|recursos?)\s*(?:\(\s*(?:(?:nos?\.?|núms?\.?|n[.º°]+)\s*)?|(?:nos?\.?|núms?\.?|n[.º°]+|numbers?|#|:)\s*)/giu;
const codeAt = /\d{1,7}(?:[-–]\d{1,7})?\/\d{1,7}(?![\p{L}\d/])/uy;
const separatorAt =
  /(?:[ \t\u00a0]*\([^)\n]{1,40}\))?[ \t\u00a0]*(?:,|;|\band\b|\by\b|\bi\b|&)[ \t\u00a0]*/uy;
const residence =
  /\b(?:lives? in|living in|resides? in|resident (?:in|of)|born in|practi[cs]ing in|vive en|reside en|viu a|resident a|naci[óo] en|va néixer a)[ \t\u00a0]+/giu;
const institution = new RegExp(
  "(?<![\\p{L}\\p{M}\\d_])" +
    atom +
    "(?:" +
    space +
    atom +
    "){0,3}" +
    space +
    "(?:(?:District|Regional|County|Municipal|State Security|Administrative|Commercial|Criminal)" +
    space +
    "(?:Court|Tribunal)|Hospital|Prison|University|Ltd\\.?|Limited|LLC|GmbH|Inc\\.?|Corp\\.?|SAS|S\\.r\\.l\\.|B\\.V\\.|S\\.L\\.U\\.|S\\.A\\.U\\.|S\\.L\\.L\\.|S\\.L\\.P\\.|S\\.L\\.|S\\.A\\.|S\\.C\\.P\\.|S\\.\\s*Coop\\.?|SLU|SAU|SL|SA)(?![\\p{L}\\p{M}\\d_])",
  "gu",
);
// The optional floor/door part stays on its own line. Only a postcode or its town
// may continue on the next one, and never a line that starts a "Label:" field.
const town = String.raw`\p{Lu}[\p{L}\p{M}’'-]+(?:${space}(?:(?:de|del|la|las|los|el|d[’'])${space}){0,2}\p{Lu}[\p{L}\p{M}’'-]+){0,3}`;
const wrap = String.raw`[ \t\u00a0]*\r?\n[ \t]*(?![^\n:]{0,30}:)`;
const addressPattern = new RegExp(
  String.raw`(?<![\p{L}\p{M}\d_])(?:Calle|C\/|Avenida|Avda\.?|Av\.?|Plaza|Pza\.?|Paseo|Pº|Ronda|Camino|Carrer|Avinguda|Plaça)\s+\p{Lu}[\p{L}\p{M}\s'.\-]{1,40},?\s+(?:n[º°.]?\s*)?\d{1,5}` +
    String.raw`(?:\s*[,ºª°]\s*[\p{L}\p{M}\dºª°. \t\u00a0\-]{1,25})?` +
    String.raw`(?:,?(?:[ \t\u00a0]*|${wrap})(?:[\p{L}\dºª°.]{1,4},?[ \t\u00a0]+)?\d{5}(?!\d)(?:${space}${town})?)?` +
    String.raw`(?:(?<=(?<!\d)\d{5})${wrap}${town})?`,
  "gu",
);

type Seed = { value: string; category: string };
function found(
  start: number,
  value: string,
  category: string,
  rule: string,
  evidence: string,
): Signal {
  return { start, end: start + value.length, category, rule, evidence };
}

function person(
  text: string,
  start: number,
  title: string,
  signals: Signal[],
  seeds?: Seed[],
) {
  nameAt.lastIndex = start + title.length;
  const match = nameAt.exec(text);
  if (!match) return start;
  const name = match[0].replace(/[’']s$/u, "");
  if (!title && !/[\s.]/u.test(name)) return start;
  const end = match.index + name.length;
  if (/[\p{L}\p{M}\d_]/u.test(text[match.index + match[0].length] ?? ""))
    return start;
  // Professional titles remain useful as roles; civil titles can reveal sex or marital status.
  const from = /^Dra?\.?\s/u.test(title) ? match.index : start;
  signals.push(
    found(
      from,
      text.slice(from, end),
      "PERSONA",
      title ? "tratamiento-v2" : "persona-contexto-v1",
      title
        ? "Nombre o iniciales tras un tratamiento"
        : "Nombre probable presentado por un rol",
    ),
  );
  if (/\s/u.test(name) && /\p{L}{2}/u.test(name))
    seeds?.push({ value: name, category: "PERSONA" });
  return end;
}

export function titledNames(text: string, seeds?: Seed[]) {
  const signals: Signal[] = [];
  for (const m of text.matchAll(titles))
    person(text, m.index, m[0], signals, seeds);
  return signals;
}

function contextual(text: string, seeds: Seed[]) {
  const signals = titledNames(text, seeds);
  for (const cue of text.matchAll(role)) {
    let start = cue.index + cue[0].length;
    for (;;) {
      titleAt.lastIndex = start;
      const title = titleAt.exec(text)?.[0] ?? "";
      // The general title pass has already recorded this person.
      let end: number;
      if (title) {
        nameAt.lastIndex = start + title.length;
        const name = nameAt.exec(text);
        if (!name) break;
        end = nameAt.lastIndex;
      } else end = person(text, start, "", signals, seeds);
      if (end === start) break;
      separatorAt.lastIndex = end;
      if (!separatorAt.exec(text)) break;
      start = separatorAt.lastIndex;
    }
  }
  const references = [reference];
  if (/\b(?:court|tribunal|judgment|sentencia|sentència)\b/iu.test(text))
    references.push(/(?:\(\s*|\(dec\.\),?\s+)(?:nos?\.|núms?\.)\s*/giu);
  for (const pattern of references)
    for (const cue of text.matchAll(pattern)) {
      let start = cue.index + cue[0].length;
      for (;;) {
        codeAt.lastIndex = start;
        const code = codeAt.exec(text);
        if (!code) break;
        signals.push(
          found(
            start,
            code[0],
            "ID_INTERNO",
            "expediente-v1",
            "Número con referencia explícita a un expediente",
          ),
        );
        seeds.push({ value: code[0], category: "ID_INTERNO" });
        separatorAt.lastIndex = codeAt.lastIndex;
        if (!separatorAt.exec(text)) break;
        start = separatorAt.lastIndex;
      }
    }
  for (const cue of text.matchAll(residence)) {
    nameAt.lastIndex = cue.index + cue[0].length;
    const name = nameAt.exec(text);
    if (name) {
      signals.push(
        found(
          name.index,
          name[0],
          "LUGAR",
          "lugar-contexto-v1",
          "Lugar probable de residencia, nacimiento o ejercicio",
        ),
      );
      if (name[0].length >= 3)
        seeds.push({ value: name[0], category: "LUGAR" });
    }
  }
  for (const m of text.matchAll(institution)) {
    signals.push(
      found(
        m.index,
        m[0],
        "ORGANIZACION",
        "institucion-v1",
        "Nombre con forma societaria o tipo de institución",
      ),
    );
    seeds.push({ value: m[0], category: "ORGANIZACION" });
  }
  for (const m of text.matchAll(addressPattern)) {
    signals.push(
      found(
        m.index,
        m[0],
        "DIRECCION",
        "direccion-v1",
        "Dirección postal reconocible",
      ),
    );
  }
  return signals;
}

interface Node {
  next: Map<string, Node>;
  category?: string;
}
export function indexNarrative(blocks: readonly Block[]) {
  const signalsByBlock = new Map<string, Signal[]>();
  const root: Node = { next: new Map() };
  let entries = 0;
  for (const b of blocks) {
    if (b.reviewOnly || b.kind === "cell") continue;
    const seeds: Seed[] = [];
    signalsByBlock.set(b.id, contextual(b.text, seeds));
    for (const { value, category } of seeds) {
      if (value.length > 160 || entries >= 2048) continue;
      let node = root;
      for (let i = 0; i < value.length; i++) {
        const ch = value[i];
        if (!node.next.has(ch)) node.next.set(ch, { next: new Map() });
        node = node.next.get(ch)!;
      }
      if (!node.category) {
        node.category = category;
        entries++;
      } else if (node.category !== category) node.category = "NOMBRE_PROPIO";
    }
  }
  // Match in both directions in document order. Each occurrence has its own decision and token.
  return (b: Block) => {
    const signals = signalsByBlock.get(b.id);
    signalsByBlock.delete(b.id);
    if (!signals || !entries) return signals;
    const anchored = new Set(
      signals.map((s) => s.start + ":" + s.end + ":" + s.category),
    );
    for (let i = 0; i < b.text.length; i++) {
      let node: Node | undefined = root;
      for (let j = i; j < b.text.length; j++) {
        node = node.next.get(b.text[j]);
        if (!node) break;
        const embeddedCode =
          node.category === "ID_INTERNO" &&
          (b.text[i - 1] === "/" || b.text[j + 1] === "/");
        if (
          node.category &&
          !embeddedCode &&
          coversWordBoundary(b.text, i, j + 1) &&
          !anchored.has(i + ":" + (j + 1) + ":" + node.category)
        )
          signals.push(
            found(
              i,
              b.text.slice(i, j + 1),
              node.category,
              "repeticion-contextual-v1",
              "Misma grafía que un nombre o expediente identificado en el documento",
            ),
          );
      }
    }
    return signals;
  };
}
