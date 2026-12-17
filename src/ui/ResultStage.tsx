import { useState } from "react";
import type { ColumnAction } from "../core/column-review";
import { areaFor, initialRange } from "../core/sheet-area";
import type { RestoreFileResult } from "../ooxml-rewrite";
import type { Command, Page, Reply } from "../protocol";
import {
  IconArrowLeft,
  IconChevronDown,
  IconCopy,
  IconDownload,
  IconFile,
  IconRestore,
  IconSliders,
} from "./Icons";
import { SaveSelectionMap } from "./MapLibrary";
import { OutputPreview } from "./OutputPreview";
import { RestoreWorkspace } from "./RestoreWorkspace";
import { SheetSelector } from "./SheetSelector";

export function ResultStage({
  page,
  fileName,
  sheet,
  setSheet,
  range,
  setRange,
  hidden,
  setHidden,
  output,
  advanced,
  policies,
  busy,
  copyVersion,
  mapCount,
  numeric,
  restore,
  setRestore,
  fontUrl,
  previewHeading,
  onBack,
  onInvalidate,
  onValidate,
  onCall,
  onTask,
  onDownload,
  onMessage,
  onSyncMap,
}: {
  page: Page;
  fileName: string;
  sheet: string;
  setSheet: (s: string) => void;
  range: string;
  setRange: (r: string) => void;
  hidden: boolean;
  setHidden: (h: boolean) => void;
  output?: string;
  advanced: boolean;
  policies: Record<string, ColumnAction>;
  busy: boolean;
  copyVersion: number;
  mapCount: number;
  numeric: boolean;
  restore: boolean;
  setRestore: (r: boolean) => void;
  fontUrl: string;
  previewHeading: React.RefObject<HTMLHeadingElement | null>;
  onBack: () => void;
  onInvalidate: () => void;
  onValidate: () => Promise<void>;
  onCall: (c: Command) => Promise<Reply>;
  onTask: (w: () => Promise<void>) => void;
  onDownload: (blob: Blob, name: string) => void;
  onMessage: (m: string) => void;
  onSyncMap: (count: number, hasNumeric: boolean) => void;
}) {
  const [selectionOpen, setSelectionOpen] = useState(advanced);
  const area = areaFor(hidden ? page.allAreas : page.areas, sheet);
  const defaultView = area && initialRange(area);

  const isImageExt =
    page.sourceExtension === "png" ||
    page.sourceExtension === "jpg" ||
    page.sourceExtension === "jpeg" ||
    page.sourceExtension === "webp";

  const supportsOriginalExport =
    page.documents.length > 1 ||
    page.sourceExtension === "xlsx" ||
    page.sourceExtension === "xlsm" ||
    page.sourceExtension === "docx" ||
    page.sourceExtension === "pptx" ||
    page.sourceExtension === "pdf" ||
    isImageExt;

  const originalLabel =
    page.documents.length > 1
      ? `Descargar expediente completo ofuscado (.zip · ${page.documents.length} archivos)`
      : page.sourceExtension === "xlsx"
        ? "Descargar Excel original ofuscado (.xlsx)"
        : page.sourceExtension === "xlsm"
          ? "Descargar Excel sin macros ofuscado (.xlsx)"
          : page.sourceExtension === "docx"
            ? "Descargar Word original ofuscado (.docx)"
            : page.sourceExtension === "pptx"
              ? "Descargar PowerPoint original ofuscado (.pptx)"
              : isImageExt
                ? "Descargar imagen redactada (píxeles ocultos)"
                : "Descargar PDF original ofuscado (.pdf)";

  async function handleExportOriginal() {
    if (page.documents.length > 1) {
      const r = await onCall({
        op: "exportBundle",
        includeHidden: hidden,
        font: fontUrl,
      });
      if (r.bytes) {
        onSyncMap(r.mapCount ?? mapCount, r.hasNumericMap ?? numeric);
        onDownload(
          new Blob([r.bytes], { type: "application/zip" }),
          "expediente-ofuscado.zip",
        );
        onMessage(
          "Expediente completo exportado en formato original. Guarda la clave de equivalencias (mapa) para restaurar después.",
        );
      }
      return;
    }
    const r = await onCall({
      op: "exportOriginal",
      includeHidden: hidden,
      font: fontUrl,
    });
    if (r.bytes) {
      onSyncMap(r.mapCount ?? mapCount, r.hasNumericMap ?? numeric);
      const dot = fileName.lastIndexOf(".");
      const base = dot > 0 ? fileName.slice(0, dot) : "documento";
      onDownload(
        new Blob([r.bytes], { type: r.mime ?? "application/octet-stream" }),
        `${base}-ofuscado.${r.extension ?? page.sourceExtension}`,
      );
      onMessage(
        "Documento completo exportado conservando el formato original. Guarda el mapa si quieres restaurarlo después.",
      );
    }
  }

  return (
    <section className="panel result">
      <div className="result-topbar">
        <button type="button" className="quiet btn-sm" onClick={onBack}>
          <IconArrowLeft size={14} />
          <span>Volver a revisión</span>
        </button>
        {fileName && <span className="scope-chip">{fileName}</span>}
      </div>

      {supportsOriginalExport && (
        <div className="track-card track-original">
          <div className="track-head">
            <div>
              <span className="track-kicker">
                <IconFile size={13} />
                <span>Formato original conservado</span>
              </span>
              <h2>Documento completo listo para la IA</h2>
              <p>
                Conserva hojas, estilos, fórmulas, tablas y diseño visual para
                subirlo directamente a la IA y restaurarlo después.
              </p>
            </div>
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => onTask(handleExportOriginal)}
            >
              <IconDownload size={15} />
              <span>{originalLabel}</span>
            </button>
          </div>
        </div>
      )}

      <div className="selection-summary">
        <div className="selection-summary-info">
          <strong>Selección para copiar o exportar</strong>
          <span className="scope-chip">
            {sheet ? `Hoja «${sheet}» · Rango ${range}` : `Bloques ${range}`}
          </span>
        </div>
        <button
          type="button"
          className="quiet btn-sm"
          aria-expanded={selectionOpen}
          onClick={() => setSelectionOpen(!selectionOpen)}
        >
          <IconSliders size={14} />
          <span>
            {selectionOpen
              ? "Ocultar selección"
              : "Cambiar la selección que se copiará"}
          </span>
        </button>
      </div>

      {selectionOpen && (
        <div className="selection-drawer">
          <div className="bar">
            {page.sheets.length > 0 && (
              <label>
                Hoja
                <span className="select-wrap">
                  <select
                    value={sheet}
                    onChange={(e) => {
                      setSheet(e.target.value);
                      const next = e.target.value;
                      const occupied =
                        areaFor(page.areas, next) ??
                        areaFor(page.allAreas, next);
                      setRange(
                        next
                          ? occupied
                            ? initialRange(occupied).range
                            : "A1"
                          : "1-" + page.total,
                      );
                      setHidden(false);
                      onInvalidate();
                    }}
                  >
                    {page.hasProse && (
                      <option value="">Texto del documento (sin tablas)</option>
                    )}
                    {page.sheets.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                  <IconChevronDown size={15} className="select-chevron" />
                </span>
              </label>
            )}
            <label>
              {sheet ? "Celda o rango" : "Bloques (inicio-fin)"}
              <input
                value={range}
                onChange={(e) => {
                  setRange(e.target.value);
                  onInvalidate();
                }}
              />
            </label>
            <label className="check-inline">
              <input
                type="checkbox"
                checked={hidden}
                onChange={(e) => {
                  setHidden(e.target.checked);
                  onInvalidate();
                }}
              />
              <span>Incluir contenido oculto u opcional</span>
            </label>
          </div>
          {sheet && page.dimensions[sheet] && (
            <SheetSelector
              key={sheet + String(hidden)}
              rows={page.dimensions[sheet][0]}
              cols={page.dimensions[sheet][1]}
              range={range}
              area={area}
              onSelect={(s) => {
                setRange(s);
                onInvalidate();
              }}
              read={async (row, col) =>
                (await onCall({ op: "grid", sheet, row, col, hidden })).grid ??
                []
              }
            />
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => onTask(onValidate)}
          >
            Validar selección
          </button>
        </div>
      )}

      {output !== undefined && (
        <>
          <div className="preview-header">
            <h2 ref={previewHeading} tabIndex={-1}>
              Vista previa de copia
            </h2>
            {sheet && (
              <span className="scope-chip">
                {sheet} · {range}
              </span>
            )}
          </div>
          {sheet && defaultView?.limited && defaultView.range === range && (
            <p className="guide-note">
              La hoja es extensa. Se ha seleccionado una ventana de datos.
              Puedes cambiar el rango que se copiará.
            </p>
          )}
          {advanced ? (
            <pre>{output}</pre>
          ) : (
            <OutputPreview
              text={output}
              table={!!sheet}
              allOmitted={
                !!sheet &&
                page.columns
                  .filter((p) => p.sheet === sheet)
                  .every((p) => policies[p.key] === "omit")
              }
            />
          )}
          <div className="bar export-bar">
            <button
              type="button"
              className={supportsOriginalExport ? "" : "primary"}
              disabled={busy}
              onClick={() =>
                onTask(async () => {
                  try {
                    await navigator.clipboard.writeText(output);
                    onMessage("Selección copiada.");
                  } catch {
                    throw Error(
                      "Portapapeles no disponible. Descarga el TXT o PDF.",
                    );
                  }
                })
              }
            >
              <IconCopy size={15} />
              <span>Copiar selección</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onDownload(
                  new Blob([output], { type: "text/plain;charset=utf-8" }),
                  "seleccion.txt",
                )
              }
            >
              <IconDownload size={15} />
              <span>Descargar TXT</span>
            </button>
            {sheet && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  onTask(async () => {
                    const r = await onCall({ op: "csv" });
                    if (r.bytes)
                      onDownload(
                        new Blob([r.bytes], { type: "text/csv;charset=utf-8" }),
                        "seleccion.csv",
                      );
                  })
                }
              >
                <IconDownload size={15} />
                <span>Descargar CSV (.csv)</span>
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                onTask(async () => {
                  const r = await onCall({ op: "xlsx" });
                  if (r.bytes)
                    onDownload(
                      new Blob([r.bytes], {
                        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                      }),
                      "seleccion.xlsx",
                    );
                })
              }
            >
              <IconDownload size={15} />
              <span>Descargar Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                onTask(async () => {
                  const r = await onCall({ op: "pdf", font: fontUrl });
                  if (r.bytes)
                    onDownload(
                      new Blob([r.bytes], { type: "application/pdf" }),
                      "seleccion.pdf",
                    );
                })
              }
            >
              <IconDownload size={15} />
              <span>Descargar PDF</span>
            </button>
          </div>
        </>
      )}

      {(mapCount > 0 || output !== undefined) && (
        <div className="vault-footer">
          <span className="kicker">Bóveda cifrada y vuelta reversible</span>
          <div className="vault-actions-header">
            {mapCount > 0 && (
              <SaveSelectionMap
                key={copyVersion}
                defaultLabel={fileName === "Texto pegado" ? "" : fileName}
                read={async () =>
                  (await onCall({ op: "responseMap" })).responseMap!
                }
              />
            )}
            <button
              type="button"
              aria-expanded={restore}
              onClick={() => setRestore(!restore)}
            >
              <IconRestore size={15} />
              <span>Restaurar respuesta</span>
            </button>
          </div>

          {restore && (
            <div className="saved-maps-card">
              <RestoreWorkspace
                key={copyVersion}
                numeric={numeric}
                defaultTab="text"
                restore={async (value, numbers) => {
                  const r = await onCall({
                    op: "restore",
                    text: value,
                    numbers,
                  });
                  return { text: r.text!, unknown: r.unknown ?? [] };
                }}
                restoreFile={async (
                  file,
                  numbers,
                ): Promise<RestoreFileResult> => {
                  const r = await onCall({
                    op: "restoreFile",
                    file,
                    numbers,
                    font: fontUrl,
                  });
                  return {
                    bytes: r.bytes!,
                    mime: r.mime!,
                    extension: r.extension!,
                    replacements: r.replacements ?? 0,
                    unknown: r.unknown ?? [],
                  };
                }}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
