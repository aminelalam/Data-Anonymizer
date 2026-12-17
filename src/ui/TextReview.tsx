import { useEffect, useState, type ReactNode } from "react";
import type { Command, Page } from "../protocol";
import { IconArrowRight, IconSliders, TokenizedText } from "./Icons";

export function TextReview({
  page,
  onReview,
  onDetail,
  onFinish,
  tools,
  version,
}: {
  page: Page;
  onReview: (c: Command) => void;
  onDetail: () => void;
  onFinish: () => void;
  tools?: ReactNode;
  /** Cambia cuando el texto se modifica desde fuera: hay que volver a leerlo. */
  version: number;
}) {
  const [offsets, remember] = useState<Set<number>>(new Set());
  const [selection, setSelection] = useState<{
    blockId: string;
    start: number;
    end: number;
  }>();
  const [confirmed, confirm] = useState(false);
  useEffect(() => {
    confirm(false);
    setSelection(undefined);
    remember(new Set());
  }, [version]);
  const last = page.offset + page.blocks.length >= page.total;
  const canFinish =
    last &&
    Array.from(
      { length: Math.floor(page.offset / 32) },
      (_, i) => 32 * i,
    ).every((i) => offsets.has(i));

  function change(c: Command) {
    confirm(false);
    setSelection(undefined);
    onReview(c);
  }

  return (
    <section className="guide">
      <div className="card lead">
        <div>
          {page.pending > 0 ? (
            <>
              <h2>
                Hemos encontrado {page.pending}{" "}
                {page.pending === 1 ? "dato sensible" : "datos sensibles"}
              </h2>
              <p>Ocúltalos de una vez y lee después lo que queda a la vista.</p>
            </>
          ) : (
            <>
              <h2>¿Queda algo que delate a alguien?</h2>
              <p>
                {page.revision === 0 && !page.findings.length
                  ? "0 coincidencias con las reglas activas. "
                  : ""}
                Lee el original. Si ves un nombre o un detalle que falta por
                ocultar, selecciónalo con el ratón o el teclado.
              </p>
            </>
          )}
        </div>
        {page.pending > 0 && (
          <button
            type="button"
            className="primary big"
            onClick={() => change({ op: "suggest" })}
          >
            {page.pending === 1
              ? "Ocultar la coincidencia"
              : `Ocultar las ${page.pending} coincidencias`}
          </button>
        )}
      </div>

      {page.blocks.map((b) => {
        const preview = page.previews[b.id];
        const changed = preview !== b.text;
        const selected = selection?.blockId === b.id;
        return (
          <div className={"card passage" + (changed ? " split" : "")} key={b.id}>
            <p className="passage-where">
              {b.location}
              {b.hidden ? " · opcional" : ""}
              {b.reviewOnly ? " · solo revisión" : ""}
              {b.ocrConfidence !== undefined
                ? ` · texto leído de una imagen (${b.ocrConfidence}% de fiabilidad)`
                : ""}
            </p>
            <label>
              Original
              <textarea
                aria-label={"Original de " + b.location}
                readOnly
                rows={Math.min(
                  16,
                  b.text
                    .split("\n")
                    .reduce((n, line) => n + Math.ceil((line.length || 1) / 70), 0),
                )}
                value={b.text}
                onSelect={(e) => {
                  const t = e.currentTarget;
                  setSelection(
                    t.selectionEnd > t.selectionStart
                      ? {
                          blockId: b.id,
                          start: t.selectionStart,
                          end: t.selectionEnd,
                        }
                      : undefined,
                  );
                }}
              />
            </label>
            {changed && (
              <div className="passage-after">
                <span>Lo que verá la IA</span>
                <pre>
                  {preview ? (
                    <TokenizedText text={preview} />
                  ) : (
                    "Se ha quitado todo el texto."
                  )}
                </pre>
              </div>
            )}
            {selected && (
              <div className="row start passage-actions">
                <button
                  type="button"
                  className="primary small"
                  onClick={() =>
                    change({ op: "labelAll", ...selection, category: "DATO" })
                  }
                >
                  Etiquetar todas las apariciones
                </button>
                <button
                  type="button"
                  className="small"
                  onClick={() => change({ op: "redact", ...selection })}
                >
                  Ocultar selección
                </button>
              </div>
            )}
          </div>
        );
      })}

      <div className="tools">
        {tools}
        <details className="fold">
          <summary>Qué partes se han leído ({page.warnings.length})</summary>
          <div className="fold-body">
            {page.warnings.map((w, i) => (
              <p key={i}>{w}</p>
            ))}
          </div>
        </details>
        <button type="button" className="quiet small" onClick={onDetail}>
          <IconSliders size={16} />
          <span>Revisión detallada</span>
        </button>
      </div>

      <div className="guide-submit">
        {canFinish ? (
          <label className="check">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => confirm(e.target.checked)}
            />
            <span>He leído lo que sigue visible</span>
          </label>
        ) : (
          <span>
            Bloques {page.offset + 1}–{page.offset + page.blocks.length} de{" "}
            {page.total}
          </span>
        )}
        <div className="row start">
          {page.offset > 0 && (
            <button
              type="button"
              onClick={() =>
                change({ op: "page", offset: Math.max(0, page.offset - 32) })
              }
            >
              Anterior
            </button>
          )}
          {!last && (
            <button
              type="button"
              className="primary big"
              onClick={() => {
                remember(new Set([...offsets, page.offset]));
                change({ op: "page", offset: page.offset + 32 });
              }}
            >
              He revisado esta página · Siguiente
            </button>
          )}
          {canFinish && (
            <button
              type="button"
              className="primary big"
              disabled={!confirmed || !!page.pending || !page.total}
              onClick={onFinish}
            >
              <span>Ver resultado</span>
              <IconArrowRight size={17} />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
