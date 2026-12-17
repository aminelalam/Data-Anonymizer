import { getDocument, PDFWorker } from "pdfjs-dist";
import type { TextItem } from "pdfjs-dist/types/src/display/api";
import PdfThread from "pdfjs-dist/build/pdf.worker.mjs?worker";
import {
  Collection,
  ImportError,
  LIMITS,
  type PdfTextSpan,
  type Progress,
} from "./types";

// Embed character maps and standard font programs in this lazy-loaded module.
// PDF.js receives only named resources from the distribution, including after network disconnection.
const resources = import.meta.glob<string>(
  [
    "/node_modules/pdfjs-dist/cmaps/*.bcmap",
    "/node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}",
  ],
  { eager: true, query: "?url&inline", import: "default" },
);
const byName = new Map(
  Object.entries(resources).map(([path, data]) => [
    path.split("/").at(-1),
    data,
  ]),
);

class EmbeddedFonts {
  async fetch({ filename }: { filename: string }) {
    const data = byName.get(filename);
    if (!data || !data.startsWith("data:"))
      throw new Error("Recurso PDF no disponible.");
    const raw = atob(data.slice(data.indexOf(",") + 1));
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
  }
}

let ready: Promise<PDFWorker> | undefined;
export function preparePdf() {
  if (ready) return ready;
  ready = new Promise<PDFWorker>((resolve, reject) => {
    const port = new PdfThread({ name: "lector-pdf" });
    const worker = PDFWorker.create({ port, verbosity: 0 });
    const failed = () => {
      clearTimeout(timeout);
      port.terminate();
      ready = undefined;
      reject(
        new ImportError(
          "No se pudo cargar el lector de PDF. Comprueba la conexión y vuelve a intentarlo.",
        ),
      );
    };
    // Incluye la descarga del lector: con una red lenta puede tardar.
    const timeout = setTimeout(failed, 120000);
    port.addEventListener("error", failed, { once: true });
    const started = (event: MessageEvent) => {
      if (event.data?.action !== "ready") return;
      clearTimeout(timeout);
      port.removeEventListener("message", started);
      port.removeEventListener("error", failed);
      resolve(worker);
    };
    port.addEventListener("message", started);
  });
  return ready;
}

interface Fragment {
  x: number;
  y: number;
  width: number;
  h: number;
  text: string;
  order: number;
}

function readingGroups(
  items: TextItem[],
  pageNum: number,
): Array<{ text: string; spans: PdfTextSpan[] }> {
  const fragments: Fragment[] = items.flatMap((item, order) =>
    item.str.trim().length
      ? [
          {
            x: item.transform[4],
            y: item.transform[5],
            width: Math.max(1, item.width),
            h: Math.max(
              1,
              item.height ||
                Math.hypot(item.transform[0], item.transform[1]) ||
                10,
            ),
            text: item.str,
            order,
          },
        ]
      : [],
  );
  if (!fragments.length) return [];
  // A gutter must be clear across the page. Spanning headings or rotated text stay in a single reviewed group.
  const across = [...fragments].sort((a, b) => a.x - b.x);
  let right = -Infinity,
    cut = 0,
    biggest = 0;
  for (let i = 0; i < across.length; i++) {
    const f = across[i],
      gap = f.x - right;
    const twoColumns = i >= 2 && across.length - i >= 2;
    const singleLine =
      across.length === 2 && i === 1 && Math.abs(across[0].y - f.y) < f.h / 2;
    if ((twoColumns || singleLine) && gap > Math.max(24, 3 * f.h, biggest)) {
      cut = i;
      biggest = gap;
    }
    right = Math.max(right, f.x + f.width);
  }
  return (cut ? [across.slice(0, cut), across.slice(cut)] : [across]).map(
    (group) => {
      const sorted = [...group].sort(
        (a, b) => b.y - a.y || a.x - b.x || a.order - b.order,
      );
      const lines: Fragment[][] = [];
      for (const f of sorted) {
        const last = lines.at(-1);
        if (last && Math.abs(last[0].y - f.y) <= Math.min(last[0].h, f.h) * 0.3)
          last.push(f);
        else lines.push([f]);
      }
      let out = "";
      const spans: PdfTextSpan[] = [];
      for (let li = 0; li < lines.length; li++) {
        const line = lines[li]!;
        if (li > 0) out += "\n";
        line.sort((a, b) => a.x - b.x || a.order - b.order);
        for (let i = 0; i < line.length; i++) {
          const f = line[i]!;
          const prev = line[i - 1];
          const space =
            prev &&
            f.x - prev.x - prev.width > f.h * 0.15 &&
            !/\s$/.test(prev.text) &&
            !/^\s/.test(f.text);
          if (space) out += " ";
          const start = out.length;
          out += f.text;
          const end = out.length;
          spans.push({
            page: pageNum,
            start,
            end,
            x: f.x,
            y: f.y,
            width: f.width,
            height: f.h,
            fontSize: f.h,
          });
        }
      }
      return { text: out, spans };
    },
  );
}

export interface ReadPdfOptions {
  enableOcr?: boolean;
  baseUrl?: string;
}

export async function readPdf(
  bytes: Uint8Array,
  out: Collection,
  progress: Progress,
  options?: ReadPdfOptions,
) {
  const worker = await preparePdf();
  const canRender =
    !!options?.enableOcr &&
    !!options?.baseUrl &&
    typeof OffscreenCanvas !== "undefined";
  const task = getDocument({
    data: bytes,
    worker,
    verbosity: 0,
    useWorkerFetch: false,
    useWasm: false,
    BinaryDataFactory: EmbeddedFonts,
    useSystemFonts: false,
    disableFontFace: true,
    enableXfa: false,
    disableRange: true,
    disableStream: true,
    disableAutoFetch: true,
    stopAtErrors: true,
    isOffscreenCanvasSupported: canRender,
    isImageDecoderSupported: canRender,
  });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > LIMITS.pages)
      throw new ImportError("El PDF supera el límite de páginas.");
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      progress(`Leyendo página ${pageNum} de ${pdf.numPages}`);
      out.checkTime();
      try {
        const page = await pdf.getPage(pageNum);
        const reader = page.streamTextContent().getReader();
        const items: TextItem[] = [];
        let chars = 0;
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          for (const item of chunk.value.items as TextItem[]) {
            if (typeof item.str !== "string") continue;
            chars += item.str.length;
            if (
              items.length >= LIMITS.blocks ||
              chars > LIMITS.blockCharacters
            ) {
              await reader.cancel();
              throw new ImportError(
                `Página ${pageNum} · límite de texto o fragmentos superado.`,
              );
            }
            items.push(item);
          }
        }
        const groups = readingGroups(items, pageNum);
        if (groups.length) {
          for (const [index, g] of groups.entries())
            out.add({
              id: `pdf:${pageNum}:${index + 1}`,
              kind: "paragraph",
              text: g.text,
              location: `Página ${pageNum} · grupo ${index + 1}`,
              pdfSpans: g.spans,
            });
          out.warnings.push(
            `Página ${pageNum} · texto extraído en ${groups.length} grupo(s). Revisa el orden de lectura. Contenido visual no evaluado.`,
          );
        } else if (canRender && options?.baseUrl) {
          progress(`OCR local · página ${pageNum} de ${pdf.numPages}`);
          const viewport = page.getViewport({ scale: 2.0 });
          const canvas = new OffscreenCanvas(
            Math.max(1, Math.round(viewport.width)),
            Math.max(1, Math.round(viewport.height)),
          );
          const ctx = canvas.getContext("2d");
          if (ctx) {
            await page.render({
              canvasContext: ctx as unknown as CanvasRenderingContext2D,
              canvas: canvas as unknown as HTMLCanvasElement,
              viewport,
            }).promise;
            const blob = await canvas.convertToBlob({ type: "image/png" });
            const { recognizeImageOffline } = await import("./ocr");
            const page1Viewport = page.getViewport({ scale: 1.0 });
            const ocr = await recognizeImageOffline(blob, options.baseUrl, {
              page: pageNum,
              pageWidth: page1Viewport.width,
              pageHeight: page1Viewport.height,
              pixelWidth: canvas.width,
              pixelHeight: canvas.height,
            });
            if (ocr.text.trim()) {
              out.add({
                id: `pdf:${pageNum}:ocr`,
                kind: "paragraph",
                text: ocr.text,
                location: `Página ${pageNum} · OCR local (${ocr.confidence}% confianza)`,
                pdfSpans: ocr.spans,
                ocrConfidence: ocr.confidence,
              });
              out.warnings.push(
                `Página ${pageNum} · escaneada; texto extraído por OCR local (${ocr.confidence}% de confianza). Revisa posibles errores de lectura.`,
              );
            } else {
              out.warnings.push(
                `Página ${pageNum} · sin texto detectable tras OCR local.`,
              );
            }
          }
        } else {
          out.warnings.push(
            `Página ${pageNum} · sin texto extraíble. Activa el OCR local o revisa la imagen manualmente.`,
          );
        }
        page.cleanup();
      } catch (error) {
        if (error instanceof ImportError) throw error;
        out.warnings.push(
          `Página ${pageNum} · lectura parcial o imposible. Página omitida de la copia.`,
        );
      }
    }
    out.warnings.push(
      canRender
        ? "PDF · texto nativo + OCR local en páginas sin capa de texto. Anotaciones, formularios y metadatos quedan excluidos."
        : "PDF · solo capa de texto. Imágenes, formularios, anotaciones, adjuntos y metadatos fuera de cobertura.",
    );
  } finally {
    await task.destroy();
  }
}
