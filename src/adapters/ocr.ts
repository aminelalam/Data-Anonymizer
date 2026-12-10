import type { PdfTextSpan } from "./types";

export interface OcrResult {
  text: string;
  confidence: number;
  spans: PdfTextSpan[];
}

let ocrWorkerPromise: Promise<import("tesseract.js").Worker> | null = null;
let ocrBaseUrl = "";

async function getOcrWorker(baseUrl: string) {
  if (ocrWorkerPromise && ocrBaseUrl === baseUrl) return ocrWorkerPromise;
  if (ocrWorkerPromise) {
    try {
      const old = await ocrWorkerPromise;
      await old.terminate();
    } catch {
      /* ignore */
    }
    ocrWorkerPromise = null;
  }
  ocrBaseUrl = baseUrl;
  ocrWorkerPromise = (async () => {
    const Tesseract = await import("tesseract.js");
    const ocrRoot = new URL("ocr/", baseUrl).href;
    // workerBlobURL: false ensures strict CSP worker-src 'self' compliance with zero blob/network calls.
    return Tesseract.createWorker("spa+eng", 1, {
      workerPath: ocrRoot + "worker.min.js",
      corePath: ocrRoot,
      langPath: ocrRoot,
      workerBlobURL: false,
      gzip: true,
      cacheMethod: "none",
    });
  })();
  try {
    return await ocrWorkerPromise;
  } catch (e) {
    ocrWorkerPromise = null;
    throw e;
  }
}

export async function terminateOcr() {
  if (!ocrWorkerPromise) return;
  try {
    const w = await ocrWorkerPromise;
    await w.terminate();
  } catch {
    /* ignore */
  } finally {
    ocrWorkerPromise = null;
  }
}

/**
 * Run 100% offline OCR on a Blob / ImageData / Canvas using local Tesseract WASM + spa/eng models.
 * Converts pixel word bounding boxes into PDF coordinate space when pageHeight/scale are provided.
 */
export async function recognizeImageOffline(
  image: Blob | File | OffscreenCanvas,
  baseUrl: string,
  options?: {
    page?: number;
    pageWidth?: number;
    pageHeight?: number;
    pixelWidth?: number;
    pixelHeight?: number;
  },
): Promise<OcrResult> {
  const worker = await getOcrWorker(baseUrl);
  const res = await worker.recognize(image, {}, { text: true, blocks: true });
  const page = options?.page ?? 1;
  const scaleX =
    options?.pageWidth && options?.pixelWidth
      ? options.pageWidth / options.pixelWidth
      : 1;
  const scaleY =
    options?.pageHeight && options?.pixelHeight
      ? options.pageHeight / options.pixelHeight
      : 1;
  const pageHeight = options?.pageHeight ?? options?.pixelHeight ?? 842;

  const linesOut: string[] = [];
  const spans: PdfTextSpan[] = [];
  let cursor = 0;

  for (const block of res.data.blocks ?? []) {
    for (const para of block.paragraphs ?? []) {
      for (const line of para.lines ?? []) {
        let lineText = "";
        for (let i = 0; i < (line.words ?? []).length; i++) {
          const w = line.words[i]!;
          const txt = w.text;
          if (!txt) continue;
          if (i > 0) {
            lineText += " ";
            cursor += 1;
          }
          const x = w.bbox.x0 * scaleX;
          const width = Math.max(4, (w.bbox.x1 - w.bbox.x0) * scaleX);
          const height = Math.max(6, (w.bbox.y1 - w.bbox.y0) * scaleY);
          // Convert top-down image Y to PDF bottom-up Y
          const y = Math.max(0, pageHeight - w.bbox.y1 * scaleY);
          spans.push({
            page,
            start: cursor,
            end: cursor + txt.length,
            x,
            y,
            width,
            height,
            fontSize: Math.max(6, Math.min(24, height * 0.85)),
          });
          lineText += txt;
          cursor += txt.length;
        }
        if (lineText.trim()) {
          linesOut.push(lineText);
          cursor += 1; // "\n"
        }
      }
    }
  }

  const text = linesOut.length ? linesOut.join("\n") : (res.data.text || "").trim();
  return {
    text,
    confidence: Math.round(res.data.confidence ?? 0),
    spans,
  };
}
