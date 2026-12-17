import { openPackage, readXml } from "./archive";
import { Collection, ImportError, LIMITS, type Progress } from "./types";

const MAX_PPTX_OCR_IMAGES = 20;

const isDrawingMl = (uri: string) =>
  uri.endsWith("/drawingml/2006/main") || uri.endsWith("/drawingml/main");

const isChartMl = (uri: string) =>
  uri.endsWith("/drawingml/2006/chart") || uri.endsWith("/drawingml/chart");

function numericSuffix(path: string): number {
  const m = /(\d+)\.[^./]+$/.exec(path);
  return m ? Number(m[1]) : 0;
}

function compareIndexedPath(a: string, b: string): number {
  const na = numericSuffix(a);
  const nb = numericSuffix(b);
  if (na !== nb) return na - nb;
  return a.localeCompare(b);
}

function resolveOoxmlTarget(baseDir: string, target: string): string {
  const clean = target.replace(/\\/g, "/");
  const raw = clean.startsWith("/") ? clean.slice(1) : baseDir + clean;
  const segments: string[] = [];
  for (const part of raw.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") segments.pop();
    else segments.push(part);
  }
  return segments.join("/");
}

function getOrderedSlidePaths(parts: Map<string, Uint8Array>): string[] {
  const pres = parts.get("ppt/presentation.xml");
  const rels = parts.get("ppt/_rels/presentation.xml.rels");
  const ordered: string[] = [];
  const seen = new Set<string>();

  if (pres && rels) {
    const targets = new Map<string, string>();
    readXml(rels, {
      open(tag, attrs) {
        if (tag !== "Relationship" || attrs.TargetMode === "External") return;
        if (!attrs.Id || !attrs.Target) return;
        targets.set(attrs.Id, resolveOoxmlTarget("ppt/", attrs.Target));
      },
    });
    readXml(pres, {
      open(tag, attrs) {
        if (tag === "sldId") {
          const rid = attrs["r:id"] ?? attrs.id;
          const target = rid ? targets.get(rid) : undefined;
          if (target && parts.has(target) && !seen.has(target)) {
            seen.add(target);
            ordered.push(target);
          }
        }
      },
    });
  }

  // Fallback or append any orphan slides not referenced by sldIdLst
  const discovered = [...parts.keys()]
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
    .sort(compareIndexedPath);
  for (const p of discovered) {
    if (!seen.has(p)) {
      seen.add(p);
      ordered.push(p);
    }
  }

  return ordered;
}

function parseDrawingXml(
  xmlBytes: Uint8Array,
  partPath: string,
  slideNum: number,
  out: Collection,
  isNotes: boolean,
): { paragraphs: number; tables: number } {
  const tables: Array<{
    index: number;
    row: number;
    col: number;
    headers: Map<number, string>;
    cellParagraphs?: string[];
  }> = [];
  let tableCount = 0;
  let paraOrdinal = 0;
  let emittedParagraphs = 0;
  let pDepth = 0;
  let current: { ordinal: number; text: string } | undefined;
  let inText = false;

  readXml(xmlBytes, {
    open(tag, _attrs, uri) {
      if (!isDrawingMl(uri)) return;
      const table = tables.at(-1);

      if (tag === "tbl") {
        tables.push({
          index: ++tableCount,
          row: 0,
          col: 0,
          headers: new Map(),
        });
        return;
      }
      if (tag === "tr" && table) {
        table.row++;
        table.col = 0;
        return;
      }
      if (tag === "tc" && table) {
        table.col++;
        table.cellParagraphs = [];
        return;
      }
      if (tag === "p") {
        if (pDepth === 0) {
          const ord = table?.cellParagraphs ? 0 : ++paraOrdinal;
          current = { ordinal: ord, text: "" };
        }
        pDepth++;
        return;
      }
      if (tag === "t" && current) {
        inText = true;
        return;
      }
      if (tag === "br" && current) {
        current.text += "\n";
        return;
      }
      if (tag === "tab" && current) {
        current.text += "\t";
      }
    },
    text(value) {
      if (inText && current) current.text += value;
    },
    close(tag, uri) {
      if (!isDrawingMl(uri)) return;
      if (tag === "t") {
        inText = false;
        return;
      }
      const table = tables.at(-1);
      if (tag === "p") {
        if (pDepth > 0) pDepth--;
        if (pDepth === 0 && current) {
          if (table?.cellParagraphs) {
            table.cellParagraphs.push(current.text);
          } else if (current.text.trim()) {
            emittedParagraphs++;
            out.add({
              id: `pptx:${partPath}:p:${current.ordinal}`,
              text: current.text,
              kind: "paragraph",
              location: isNotes
                ? `Notas ${slideNum} · bloque ${current.ordinal}`
                : `Diapositiva ${slideNum} · bloque ${current.ordinal}`,
              hidden: isNotes || undefined,
            });
          }
          current = undefined;
        }
        return;
      }
      if (tag === "tc" && table?.cellParagraphs) {
        const cellText = table.cellParagraphs.join("\n").trim();
        if (table.row === 1) {
          table.headers.set(table.col, cellText);
        }
        const sheet = isNotes
          ? `Notas ${slideNum} · Tabla ${table.index}`
          : `Diapositiva ${slideNum} · Tabla ${table.index}`;
        out.add({
          id: `pptx:${partPath}:t:${table.index}:${table.row}:${table.col}`,
          text: cellText,
          kind: "cell",
          sheet,
          row: table.row,
          col: table.col,
          context: table.headers.get(table.col),
          location: `${sheet} · fila ${table.row}, col ${table.col}`,
          hidden: isNotes || undefined,
        });
        table.cellParagraphs = undefined;
        return;
      }
      if (tag === "tbl") {
        tables.pop();
      }
    },
  });

  return { paragraphs: emittedParagraphs, tables: tableCount };
}

function parseChartXml(
  xmlBytes: Uint8Array,
  chartPath: string,
  chartNum: number,
  out: Collection,
): number {
  let paraOrdinal = 0;
  let valOrdinal = 0;
  let pDepth = 0;
  let currentPara: { ordinal: number; text: string } | undefined;
  let inDrawingText = false;

  let cacheKind: "" | "strCache" | "numCache" = "";
  let currentFormatCode = "";
  let inFormatCode = false;
  let inChartVal = false;
  let currentVal = "";
  let extracted = 0;

  readXml(xmlBytes, {
    open(tag, _attrs, uri) {
      if (isDrawingMl(uri)) {
        if (tag === "p") {
          if (pDepth === 0) currentPara = { ordinal: ++paraOrdinal, text: "" };
          pDepth++;
        } else if (tag === "t" && currentPara) {
          inDrawingText = true;
        } else if (tag === "br" && currentPara) {
          currentPara.text += "\n";
        }
        return;
      }
      if (!isChartMl(uri)) return;
      if (tag === "strCache" || tag === "numCache") {
        cacheKind = tag;
        currentFormatCode = "";
      } else if (cacheKind === "numCache" && tag === "formatCode") {
        inFormatCode = true;
        currentFormatCode = "";
      } else if (cacheKind && tag === "v") {
        inChartVal = true;
        currentVal = "";
      }
    },
    text(value) {
      if (inDrawingText && currentPara) currentPara.text += value;
      if (inFormatCode) currentFormatCode += value;
      if (inChartVal) currentVal += value;
    },
    close(tag, uri) {
      if (isDrawingMl(uri)) {
        if (tag === "t") inDrawingText = false;
        if (tag === "p") {
          if (pDepth > 0) pDepth--;
          if (pDepth === 0 && currentPara) {
            if (currentPara.text.trim()) {
              extracted++;
              out.add({
                id: `pptx:${chartPath}:p:${currentPara.ordinal}`,
                text: currentPara.text,
                kind: "paragraph",
                location: `Gráfico ${chartNum} · texto ${currentPara.ordinal}`,
              });
            }
            currentPara = undefined;
          }
        }
        return;
      }
      if (!isChartMl(uri)) return;
      if (tag === "formatCode") {
        inFormatCode = false;
      } else if (tag === "v" && inChartVal) {
        inChartVal = false;
        valOrdinal++;
        const trimmed = currentVal.trim();
        if (trimmed) {
          extracted++;
          const num = cacheKind === "numCache" ? Number(trimmed) : NaN;
          out.add({
            id: `pptx:${chartPath}:v:${valOrdinal}`,
            text: trimmed,
            kind: "paragraph",
            location: `Gráfico ${chartNum} · valor ${valOrdinal}`,
            valueType:
              cacheKind === "numCache" && Number.isFinite(num) ? "n" : "s",
            rawValue:
              cacheKind === "numCache" && Number.isFinite(num)
                ? num
                : undefined,
            numberFormat:
              cacheKind === "numCache" && currentFormatCode
                ? currentFormatCode
                : undefined,
          });
        }
      } else if (tag === "strCache" || tag === "numCache") {
        cacheKind = "";
        currentFormatCode = "";
      }
    },
  });

  return extracted;
}

function mimeFromMediaPath(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase();
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "webp") return "image/webp";
  return "image/png";
}

export async function readPptx(
  bytes: Uint8Array,
  out: Collection,
  progress: Progress,
  options?: { enableOcr?: boolean; baseUrl?: string },
): Promise<void> {
  const parts = openPackage(bytes);
  const slidePaths = getOrderedSlidePaths(parts);
  if (!parts.has("ppt/presentation.xml") && !slidePaths.length) {
    throw new ImportError(
      "El paquete no contiene una presentación PPTX compatible.",
    );
  }
  if (slidePaths.length > LIMITS.pages) {
    throw new ImportError("La presentación supera el límite de diapositivas.");
  }

  let totalParagraphs = 0;
  let totalTables = 0;

  // 1. Slides in presentation order
  for (let i = 0; i < slidePaths.length; i++) {
    const slidePath = slidePaths[i]!;
    const slideNum = i + 1;
    progress(`Leyendo diapositiva ${slideNum} de ${slidePaths.length}`);
    const xml = parts.get(slidePath);
    if (!xml) continue;
    const stats = parseDrawingXml(xml, slidePath, slideNum, out, false);
    totalParagraphs += stats.paragraphs;
    totalTables += stats.tables;
  }

  // 2. Speaker notes (hidden by default)
  const notesPaths = [...parts.keys()]
    .filter((k) => /^ppt\/notesSlides\/notesSlide\d+\.xml$/i.test(k))
    .sort(compareIndexedPath);
  let notesBlocks = 0;
  for (let i = 0; i < notesPaths.length; i++) {
    const notesPath = notesPaths[i]!;
    const notesNum = numericSuffix(notesPath) || i + 1;
    const xml = parts.get(notesPath);
    if (!xml) continue;
    const stats = parseDrawingXml(xml, notesPath, notesNum, out, true);
    notesBlocks += stats.paragraphs + stats.tables;
  }
  if (notesPaths.length) {
    out.warnings.push(
      `Notas del presentador (${notesPaths.length} diapositivas, ${notesBlocks} bloques): ocultas por defecto; se vaciarán al exportar salvo inclusión expresa.`,
    );
  }

  // 3. Charts (cached categories, titles, and numeric values)
  const chartPaths = [...parts.keys()]
    .filter((k) => /^ppt\/charts\/chart\d+\.xml$/i.test(k))
    .sort(compareIndexedPath);
  let chartItems = 0;
  for (let i = 0; i < chartPaths.length; i++) {
    const chartPath = chartPaths[i]!;
    const chartNum = numericSuffix(chartPath) || i + 1;
    progress(`Leyendo gráfico ${i + 1} de ${chartPaths.length}`);
    const xml = parts.get(chartPath);
    if (!xml) continue;
    chartItems += parseChartXml(xml, chartPath, chartNum, out);
  }
  if (chartPaths.length) {
    out.warnings.push(
      `Gráficos (${chartPaths.length} detectados, ${chartItems} textos/valores en caché): inspeccionados en ppt/charts/.`,
    );
  }

  // 4. Embedded Excel workbooks backing charts or OLE tables
  const embedPaths = [...parts.keys()]
    .filter((k) => /^ppt\/embeddings\/[^/]+\.xlsx$/i.test(k))
    .sort((a, b) => a.localeCompare(b));
  if (embedPaths.length) {
    const { readExcel } = await import("./excel");
    for (const embedPath of embedPaths) {
      const name = embedPath.split("/").pop() || embedPath;
      const embedBytes = parts.get(embedPath);
      if (!embedBytes) continue;
      try {
        const sub = new Collection();
        readExcel(embedBytes, sub, (msg) =>
          progress(`Incrustado (${name}) · ${msg}`),
        );
        for (const b of sub.blocks) {
          out.add({
            ...b,
            id: `pptx:embed:${embedPath}:${b.id}`,
            location: `Incrustado (${name}) · ${b.location}`,
            sheet: b.sheet ? `Incrustado (${name}) · ${b.sheet}` : undefined,
          });
        }
      } catch {
        out.warnings.push(
          `Incrustado (${name}): no se pudo inspeccionar el libro Excel embebido.`,
        );
      }
    }
    out.warnings.push(
      `Libros incrustados (${embedPaths.length} archivos .xlsx en ppt/embeddings/): sus celdas ocultas se han inventariado para auditar datos detrás de los gráficos.`,
    );
  }

  // 5. Embedded images (ppt/media/*) -> optional offline OCR capped at 20 images
  const mediaPaths = [...parts.keys()]
    .filter((k) => /^ppt\/media\/[^/]+\.(png|jpe?g|webp)$/i.test(k))
    .sort((a, b) => a.localeCompare(b));
  if (mediaPaths.length) {
    if (options?.enableOcr && options?.baseUrl) {
      const { recognizeImageOffline } = await import("./ocr");
      const { imageDimensionsFromBytes } = await import("../image-rewrite");
      const limit = Math.min(mediaPaths.length, MAX_PPTX_OCR_IMAGES);
      let ocrHits = 0;
      for (let i = 0; i < limit; i++) {
        const mediaPath = mediaPaths[i]!;
        const fileName = mediaPath.split("/").pop() || mediaPath;
        const imgBytes = parts.get(mediaPath);
        if (!imgBytes) continue;
        progress(
          `Ejecutando OCR local en imagen embebida ${i + 1} de ${limit} (${fileName})…`,
        );
        const dims = imageDimensionsFromBytes(imgBytes);
        const copy = new Uint8Array(imgBytes.byteLength);
        copy.set(imgBytes);
        const blob = new Blob([copy], { type: mimeFromMediaPath(mediaPath) });
        const ocr = await recognizeImageOffline(blob, options.baseUrl, {
          page: 1,
          coordinateSpace: "image",
          pixelWidth: dims?.width,
          pixelHeight: dims?.height,
        });
        if (ocr.text.trim()) {
          ocrHits++;
          out.add({
            id: `pptx:media:${mediaPath}:ocr`,
            kind: "paragraph",
            text: ocr.text,
            location: `Imagen embebida (${fileName}) · OCR local (${ocr.confidence}% confianza)`,
            mediaPath,
            imageBoxes: ocr.imageBoxes,
            pdfSpans: ocr.spans,
            ocrConfidence: ocr.confidence,
          });
        }
      }
      const truncatedNote =
        mediaPaths.length > MAX_PPTX_OCR_IMAGES
          ? ` (limitado a las primeras ${MAX_PPTX_OCR_IMAGES} de ${mediaPaths.length})`
          : "";
      out.warnings.push(
        `Imágenes embebidas (${mediaPaths.length} en ppt/media/): OCR local ejecutado en ${limit} imágenes${truncatedNote}; texto detectado en ${ocrHits}.`,
      );
    } else {
      out.warnings.push(
        `Imágenes embebidas (${mediaPaths.length} en ppt/media/): activa OCR local para detectar y redactar texto incrustado en imágenes.`,
      );
    }
  }

  // 6. Thumbnail & comments notices
  const hasThumbnail = [...parts.keys()].some((k) =>
    /^docProps\/thumbnail\.(jpe?g|png)$/i.test(k),
  );
  if (hasThumbnail) {
    out.warnings.push(
      "Miniatura de la presentación (docProps/thumbnail.*): se eliminará automáticamente al exportar para evitar fugas visuales.",
    );
  }

  out.warnings.push(
    `PPTX · ${slidePaths.length} diapositivas procesadas (${totalParagraphs} bloques de texto y ${totalTables} tablas). Metadatos de autoría y miniatura se limpian al exportar.`,
  );
}
