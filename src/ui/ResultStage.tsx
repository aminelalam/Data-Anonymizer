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
  IconRestore,
  IconSliders,
  TokenizedText,
} from "./Icons";
import { SaveSelectionMap } from "./MapLibrary";
import { OutputPreview } from "./OutputPreview";
import { RestoreWorkspace } from "./RestoreWorkspace";
import { SheetSelector } from "./SheetSelector";

const IMAGES = ["png", "jpg", "jpeg", "webp"];
const ORIGINAL_LABELS: Record<string, string> = {
  xlsx: "Descargar Excel ofuscado (.xlsx)",
  xlsm: "Descargar Excel sin macros (.xlsx)",
  docx: "Descargar Word ofuscado (.docx)",
  pptx: "Descargar PowerPoint ofuscado (.pptx)",
  pdf: "Descargar PDF ofuscado (.pdf)",
};

/** Posición (1 = A) de la primera columna del rango elegido. */
function firstColumn(range: string) {
  const letters = /^[A-Z]+/.exec(range.trim().toUpperCase())?.[0] ?? "";
  return [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
}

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
  const ready = output !== undefined;

  const extension = page.sourceExtension ?? "";
  const originalLabel =
    page.documents.length > 1
      ? `Descargar expediente completo ofuscado (.zip · ${page.documents.length} archivos)`
      : IMAGES.includes(extension)
        ? "Descargar imagen con los datos tapados"
        : ORIGINAL_LABELS[extension];

  const sheetPlans = page.columns.filter((p) => p.sheet === sheet);
  const changedColumns = new Set(
    sheetPlans
      .filter((p) => ["scale", "generalize"].includes(policies[p.key]!))
      .map((p) => p.column - firstColumn(range)),
  );

  async function exportOriginal() {
    const several = page.documents.length > 1;
    const r = await onCall({
      op: several ? "exportBundle" : "exportOriginal",
      includeHidden: hidden,
      font: fontUrl,
    });
    if (!r.bytes) return;
    onSyncMap(r.mapCount ?? mapCount, r.hasNumericMap ?? numeric);
    const dot = fileName.lastIndexOf(".");
    const base = dot > 0 ? fileName.slice(0, dot) : "documento";
    onDownload(
      new Blob([r.bytes], {
        type: several
          ? "application/zip"
          : (r.mime ?? "application/octet-stream"),
      }),
      several
        ? "expediente-ofuscado.zip"
        : `${base}-ofuscado.${r.extension ?? extension}`,
    );
    onMessage(
      "Descarga lista, con el formato original. Guarda el mapa si quieres restaurar los datos después.",
    );
  }

  function exportAs(
    op: "csv" | "xlsx" | "pdf",
    mime: string,
    filename: string,
  ) {
    onTask(async () => {
      const r = await onCall(op === "pdf" ? { op, font: fontUrl } : { op });
      if (r.bytes) onDownload(new Blob([r.bytes], { type: mime }), filename);
    });
  }

  return (
    <section className="result">
      <div className="result-cards">
        <div className="card">
          <h2>Llévala a la IA</h2>
          <p>
            {originalLabel
              ? "El archivo completo conserva su formato. Si te basta con un trozo, copia la selección de abajo."
              : "Copia el contenido y pégalo en el chat, o descárgalo como archivo."}
          </p>
          {originalLabel && (
            <button
              type="button"
              className="primary big wide"
              disabled={busy}
              onClick={() => onTask(exportOriginal)}
            >
              <IconDownload size={18} />
              <span>{originalLabel}</span>
            </button>
          )}
          {ready ? (
            <>
              <button
                type="button"
                className={originalLabel ? "wide" : "primary big wide"}
                disabled={busy}
                onClick={() =>
                  onTask(async () => {
                    try {
                      await navigator.clipboard.writeText(output);
                    } catch {
                      throw Error(
                        "Portapapeles no disponible. Descarga el TXT o PDF.",
                      );
                    }
                    onMessage("Selección copiada.");
                  })
                }
              >
                <IconCopy size={17} />
                <span>Copiar selección</span>
              </button>
              <div className="formats">
                <span>Descargar la selección en</span>
                <button
                  type="button"
                  className="link"
                  aria-label="Descargar TXT"
                  onClick={() =>
                    onDownload(
                      new Blob([output], { type: "text/plain;charset=utf-8" }),
                      "seleccion.txt",
                    )
                  }
                >
                  TXT
                </button>
                {sheet && (
                  <button
                    type="button"
                    className="link"
                    aria-label="Descargar CSV (.csv)"
                    disabled={busy}
                    onClick={() =>
                      exportAs("csv", "text/csv;charset=utf-8", "seleccion.csv")
                    }
                  >
                    CSV
                  </button>
                )}
                <button
                  type="button"
                  className="link"
                  aria-label="Descargar Excel (.xlsx)"
                  disabled={busy}
                  onClick={() =>
                    exportAs(
                      "xlsx",
                      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                      "seleccion.xlsx",
                    )
                  }
                >
                  Excel
                </button>
                <button
                  type="button"
                  className="link"
                  aria-label="Descargar PDF"
                  disabled={busy}
                  onClick={() =>
                    exportAs("pdf", "application/pdf", "seleccion.pdf")
                  }
                >
                  PDF
                </button>
              </div>
            </>
          ) : (
            <p className="hint">
              Para copiar un trozo, elígelo abajo y pulsa «Validar selección».
            </p>
          )}
        </div>

        <div className="card">
          <h2>Guarda el mapa para volver</h2>
          {mapCount > 0 ? (
            <>
              <p>
                El mapa recuerda qué dato real hay detrás de cada etiqueta. Sin
                él no podrás restaurar la respuesta cuando cierres esta pestaña.
              </p>
              <SaveSelectionMap
                key={copyVersion}
                defaultLabel={fileName === "Texto pegado" ? "" : fileName}
                read={async () =>
                  (await onCall({ op: "responseMap" })).responseMap!
                }
              />
            </>
          ) : (
            <p>
              {ready
                ? "Esta selección no tiene etiquetas, así que no hay nada que restaurar."
                : "Podrás guardarlo en cuanto valides o descargues la copia."}
            </p>
          )}
        </div>
      </div>

      <div className="card">
        <div className="row">
          <div className="preview-title">
            <h2 ref={previewHeading} tabIndex={-1}>
              {ready ? "Lo que verá la IA" : "Elige qué copiar"}
            </h2>
            {ready && sheet && (
              <small className="mono">
                {sheet} · {range}
              </small>
            )}
          </div>
          <button
            type="button"
            className="quiet small"
            aria-expanded={selectionOpen}
            onClick={() => setSelectionOpen(!selectionOpen)}
          >
            <IconSliders size={16} />
            <span>
              {selectionOpen
                ? "Cerrar la selección"
                : "Cambiar la selección que se copiará"}
            </span>
          </button>
        </div>

        {selectionOpen && (
          <div className="well">
            <div className="fields">
              {page.sheets.length > 0 && (
                <label>
                  Hoja
                  <span className="select">
                    <select
                      value={sheet}
                      onChange={(e) => {
                        const next = e.target.value;
                        setSheet(next);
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
                    <IconChevronDown size={16} />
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
              <button
                type="button"
                className={ready ? "" : "primary"}
                disabled={busy}
                onClick={() => onTask(onValidate)}
              >
                Validar selección
              </button>
            </div>
            <label className="check">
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
                  (await onCall({ op: "grid", sheet, row, col, hidden }))
                    .grid ?? []
                }
              />
            )}
          </div>
        )}

        {ready && (
          <>
            {sheet && defaultView?.limited && defaultView.range === range && (
              <p className="hint">
                La hoja es muy grande y solo se ha cogido una parte. Puedes
                cambiar el rango.
              </p>
            )}
            {advanced ? (
              <pre>
                <TokenizedText text={output} />
              </pre>
            ) : (
              <OutputPreview
                text={output}
                table={!!sheet}
                changedColumns={changedColumns}
                allOmitted={
                  !!sheet &&
                  sheetPlans.every((p) => policies[p.key] === "omit")
                }
              />
            )}
          </>
        )}
      </div>

      {(mapCount > 0 || ready) && (
        <div className="card">
          <div className="row">
            <div>
              <h2>¿Ya tienes la respuesta de la IA?</h2>
              <p>Pliego cambia las etiquetas por tus datos reales.</p>
            </div>
            <button
              type="button"
              aria-expanded={restore}
              onClick={() => setRestore(!restore)}
            >
              <IconRestore size={16} />
              <span>Restaurar respuesta</span>
            </button>
          </div>
          {restore && (
            <RestoreWorkspace
              key={copyVersion}
              numeric={numeric}
              restore={async (value, numbers) => {
                const r = await onCall({ op: "restore", text: value, numbers });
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
          )}
        </div>
      )}

      <button type="button" className="quiet back" onClick={onBack}>
        <IconArrowLeft size={16} />
        <span>Volver a revisión</span>
      </button>
    </section>
  );
}
