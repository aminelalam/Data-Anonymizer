import PostalMime, { type Address } from "postal-mime";
import { Parser } from "htmlparser2";
import { Collection, ImportError } from "./types";

function htmlText(value: string) {
  const ignored = new Set([
    "script",
    "style",
    "head",
    "template",
    "object",
    "iframe",
    "svg",
  ]);
  const breaks = new Set([
    "div",
    "p",
    "br",
    "li",
    "tr",
    "blockquote",
    "section",
  ]);
  let depth = 0,
    images = 0,
    quoteDepth = 0;
  const sections: { quoted: boolean; text: string }[] = [];
  const chunks: string[] = [];
  const flush = () => {
    const text = chunks.join("").trim();
    if (text) sections.push({ quoted: quoteDepth > 0, text });
    chunks.length = 0;
  };
  const newline = () => {
    if (chunks.length && !chunks.at(-1)?.endsWith("\n")) chunks.push("\n");
  };
  const parser = new Parser(
    {
      onopentag(name) {
        if (ignored.has(name)) depth++;
        if (name === "img") images++;
        if (!depth && name === "blockquote") {
          flush();
          quoteDepth++;
        }
        if (!depth && breaks.has(name)) newline();
        if (!depth && name === "td" && chunks.length) chunks.push("\t");
      },
      onclosetag(name) {
        if (!depth && name === "blockquote") {
          flush();
          quoteDepth--;
        }
        if (ignored.has(name)) depth--;
        if (!depth && breaks.has(name)) newline();
      },
      ontext(text) {
        if (!depth) chunks.push(text);
      },
    },
    { decodeEntities: true },
  );
  parser.end(value);
  flush();
  return { sections, images };
}

export async function readMail(bytes: Uint8Array, out: Collection) {
  const mail = await PostalMime.parse(bytes, {
    forceRfc822Attachments: true,
    maxNestingDepth: 32,
    maxHeadersSize: 512 * 1024,
    maxPartCount: 256,
    maxRfc822NestingDepth: 0,
  });
  if (!mail.headers.length)
    throw new ImportError("Faltan las cabeceras del mensaje EML.");
  if (mail.subject)
    out.add({
      id: "eml:subject",
      kind: "subject",
      text: mail.subject,
      location: "Correo · asunto",
    });
  const addresses = (field: string, entries: Address[]) => {
    let n = 0;
    const add = (text: string) =>
      out.add({
        id: `eml:${field}:${++n}`,
        kind: "participant",
        text,
        location: `Correo · ${field} ${n}`,
        hidden: true,
      });
    for (const addr of entries) {
      if (addr.group && addr.name) add(addr.name);
      for (const a of addr.group ?? [addr])
        add(a.name ? `${a.name} <${a.address}>` : a.address || "");
    }
  };
  addresses("De", mail.from ? [mail.from] : []);
  addresses("Remitente", mail.sender ? [mail.sender] : []);
  addresses("Responder a", mail.replyTo || []);
  addresses("Para", mail.to || []);
  addresses("CC", mail.cc || []);
  addresses("CCO", mail.bcc || []);
  let bodyBlock = 0;
  function body(
    value: string,
    format: string,
    alternative: boolean,
    quoted = false,
  ) {
    let label = quoted ? "historial" : "cuerpo";
    let lines: string[] = [];
    const flush = () => {
      if (!lines.length) return;
      const text = lines.join("\n");
      if (text.trim())
        out.add({
          id: `eml:${format}:${++bodyBlock}`,
          kind: label,
          text,
          location: `Correo · ${format} · ${label}`,
          hidden: alternative || label !== "cuerpo",
        });
      lines = [];
    };
    for (const line of value.split(/\r\n|\n|\r/)) {
      const history =
        /^\s*(>|-----\s*(Original Message|Mensaje original|Mensaje reenviado)|On .+ wrote:|El .+ (escribió|va escriure):)/i.test(
          line,
        );
      if (history && label !== "historial") {
        flush();
        label = "historial";
      } else if (label === "cuerpo" && /^-- ?$/.test(line)) {
        flush();
        label = "firma";
      }
      lines.push(line);
    }
    flush();
  }
  if (mail.text) {
    body(mail.text, "texto", false);
    out.warnings.push(
      "Cuerpo de texto · procesado. Las firmas e historial reconocidos se incluyen solo por elección expresa.",
    );
  }
  if (mail.html) {
    const html = htmlText(mail.html);
    for (const section of html.sections)
      body(section.text, "HTML", !!mail.text, section.quoted);
    out.warnings.push(
      `Cuerpo HTML · texto extraído de forma inerte. ${mail.text ? "Alternativa disponible por elección expresa. " : ""}${html.images} imágenes omitidas. Atributos, CSS y destinos no exportables.`,
    );
  }
  for (const [i, item] of mail.attachments.entries()) {
    out.add({
      id: "eml:attachment:" + i,
      kind: "attachment",
      text: item.filename || "Sin nombre",
      location: `Correo · adjunto omitido ${i + 1}`,
      reviewOnly: true,
    });
  }
  out.warnings.push(
    `Correo · asunto, participantes y cuerpos disponibles procesados. ${mail.attachments.length} adjuntos omitidos. Firmas e historial se distinguen mediante marcadores y pueden requerir separación manual. El lector presenta los cuerpos alternativos que reconoce. Cabeceras técnicas fuera de la copia.`,
  );
}
