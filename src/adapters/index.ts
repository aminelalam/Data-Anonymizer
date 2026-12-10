import {
  Collection,
  ImportError,
  LIMITS,
  type ParsedDocument,
  type Progress,
} from "./types";
import { decodeText, readCsv, readText } from "./text";

export type { Block, ParsedDocument } from "./types";
export { LIMITS } from "./types";

export async function prepare(): Promise<void> {
  await Promise.all([
    import("./excel"),
    import("./word"),
    import("./mail"),
    import("./pdf").then((pdf) => pdf.preparePdf()),
  ]);
}

export async function parseDocument(
  file: File | string,
  progress: Progress,
  options?: { enableOcr?: boolean; baseUrl?: string },
): Promise<ParsedDocument> {
  const out = new Collection();
  progress("Comprobando la entrada");
  try {
    if (typeof file === "string") readText(file, out);
    else {
      if (file.size > LIMITS.inputBytes)
        throw new ImportError("El archivo supera el límite de 8 MiB.");
      const extension = file.name.split(".").pop()?.toLowerCase();
      if (
        ![
          "txt",
          "tsv",
          "csv",
          "md",
          "json",
          "xlsx",
          "pdf",
          "docx",
          "eml",
          "png",
          "jpg",
          "jpeg",
          "webp",
        ].includes(extension || "")
      ) {
        throw new ImportError(
          "Formato no admitido. Selecciona TXT, CSV, TSV, MD, JSON, XLSX, PDF, DOCX, EML o imagen (PNG/JPG/WEBP).",
        );
      }
      if (["png", "jpg", "jpeg", "webp"].includes(extension || "")) {
        if (!options?.baseUrl)
          throw new ImportError("Falta la ruta base para ejecutar OCR local.");
        progress("Ejecutando OCR local sobre la imagen…");
        const { recognizeImageOffline } = await import("./ocr");
        const ocr = await recognizeImageOffline(file, options.baseUrl, {
          page: 1,
        });
        if (!ocr.text.trim())
          throw new ImportError("No se pudo extraer texto de la imagen.");
        out.add({
          id: "ocr:1",
          kind: "paragraph",
          text: ocr.text,
          location: `Imagen · OCR local (${ocr.confidence}% confianza)`,
          pdfSpans: ocr.spans,
          ocrConfidence: ocr.confidence,
        });
        out.warnings.push(
          `Imagen procesada con OCR local (${ocr.confidence}% de confianza). Revisa posibles errores de reconocimiento.`,
        );
        return { blocks: out.blocks, warnings: out.warnings };
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes[0] === 0xd0 && bytes[1] === 0xcf)
        throw new ImportError(
          "Contenedor Office cifrado o de formato antiguo. Abre una copia local sin cifrar en un formato admitido.",
        );
      if (extension === "xlsx")
        (await import("./excel")).readExcel(bytes, out, progress);
      else if (extension === "docx")
        (await import("./word")).readWord(bytes, out, progress);
      else if (extension === "eml")
        await (await import("./mail")).readMail(bytes, out);
      else if (extension === "pdf")
        await (await import("./pdf")).readPdf(bytes, out, progress, options);
      else if (extension === "csv") readCsv(decodeText(bytes), out);
      else readText(decodeText(bytes), out, extension === "tsv");
    }
    return { blocks: out.blocks, warnings: out.warnings };
  } catch (error) {
    if (error instanceof ImportError) throw error;
    if (error instanceof Error && error.name === "PasswordException")
      throw new ImportError("PDF cifrado. Abre una copia local sin cifrar.");
    throw new ImportError(
      "No se pudo leer el documento. Comprueba que esté completo, sin cifrar y en el formato indicado.",
    );
  }
}
