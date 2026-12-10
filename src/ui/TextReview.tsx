import { useState } from "react";
import type { Command, Page } from "../protocol";
import { IconArrowRight, IconSliders } from "./Icons";

export function TextReview({
  page,
  onReview,
  onDetail,
  onFinish,
}: {
  page: Page;
  onReview: (c: Command) => void;
  onDetail: () => void;
  onFinish: () => void;
}) {
  const [offsets, remember] = useState<Set<number>>(new Set());
  const [selection, setSelection] = useState<{
    blockId: string;
    start: number;
    end: number;
  }>();
  const [confirmed, confirm] = useState(false);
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
    <section className="panel guide">
      <div className="panel-head">
        <div>
          <h2>Lee lo que seguirá visible</h2>
          {page.pending > 0 ? (
            <p>
              Hay {page.pending} coincidencias. Puedes ocultarlas juntas y
              comprobar el texto que queda.
            </p>
          ) : (
            <p>
              {page.revision === 0
                ? "0 coincidencias con las reglas activas. "
                : ""}
              Busca nombres, clientes y hechos que permitan reconocer a alguien.
              Si encuentras uno, selecciona esas palabras en el original y pulsa
              «Ocultar selección».
            </p>
          )}
        </div>
        <div className="panel-head-actions">
          {page.pending > 0 && (
            <button
              type="button"
              className="primary"
              onClick={() => change({ op: "suggest" })}
            >
              Ocultar las {page.pending} coincidencias
            </button>
          )}
          <button type="button" className="quiet" onClick={onDetail}>
            <IconSliders size={15} />
            <span>Revisión detallada</span>
          </button>
        </div>
      </div>

      {page.blocks.map((b) => (
        <div className="passage" key={b.id}>
          <div className="passage-head">
            <strong>
              {b.location}
              {b.hidden ? " · opcional" : ""}
              {b.reviewOnly ? " · solo revisión" : ""}
            </strong>
            {b.ocrConfidence !== undefined && (
              <span className="action-tag action-tag--keep">
                OCR {b.ocrConfidence}%
              </span>
            )}
          </div>
          <label>
            Original
            <textarea
              aria-label={"Original de " + b.location}
              readOnly
              rows={Math.min(9, Math.max(2, Math.ceil(b.text.length / 80)))}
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
          {selection?.blockId === b.id && (
            <div className="bar">
              <button
                type="button"
                className="primary btn-sm"
                onClick={() =>
                  change({ op: "labelAll", ...selection, category: "DATO" })
                }
              >
                Etiquetar todas las apariciones
              </button>
              <button
                type="button"
                className="btn-sm"
                onClick={() => change({ op: "redact", ...selection })}
              >
                Ocultar selección
              </button>
            </div>
          )}
          {page.previews[b.id] !== b.text && (
            <div className="passage-preview">
              <small>Después del cambio</small>
              <pre>{page.previews[b.id] || "Se ha quitado todo el texto."}</pre>
            </div>
          )}
        </div>
      ))}

      <div className="text-review-footer">
        {canFinish && (
          <label className="ack">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => confirm(e.target.checked)}
            />
            <span>
              He leído lo que sigue visible y quiero elegir qué copiar.
            </span>
          </label>
        )}
        <div className="text-review-actions">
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
              className="primary"
              disabled={!confirmed || !!page.pending || !page.total}
              onClick={onFinish}
            >
              <span>Ver resultado</span>
              <IconArrowRight size={15} />
            </button>
          )}
        </div>
      </div>

      <details className="disclosure-card">
        <summary>Qué partes se han leído ({page.warnings.length})</summary>
        {page.warnings.map((w, i) => (
          <p key={i}>{w}</p>
        ))}
      </details>
    </section>
  );
}
