import { useState } from "react";
import type { Block } from "../adapters/types";
import type { Decision, Finding } from "../core";
import type { NerMode } from "../detectors/ner-provider";
import type { BlockFilter, Command, Page } from "../protocol";
import { DossierStrip } from "./DossierStrip";
import {
  IconArrowLeft,
  IconArrowRight,
  IconChevronDown,
  IconSearch,
} from "./Icons";

function humanEvidence(items: string[]): string {
  const readable = items.filter((s) => !/^[a-z0-9_-]+-v\d+$/i.test(s.trim()));
  return (readable.length ? readable : items).join(" · ");
}

export function DetailedReview({
  page,
  busy,
  readProse,
  setReadProse,
  onCommand,
  onApprove,
  onAddFiles,
  onBackToGuided,
}: {
  page: Page;
  busy: boolean;
  readProse: boolean;
  setReadProse: (v: boolean) => void;
  onCommand: (c: Command) => void | Promise<void>;
  onApprove: () => void;
  onAddFiles: (files: File[]) => void;
  onBackToGuided?: () => void;
}) {
  const [manual, setManual] = useState("PERSONA");
  const [column, setColumn] = useState(false);
  const [expanded, expand] = useState<string>();
  const [replyAction, act] = useState<Decision["action"]>("replace");
  const [group, setGroup] = useState("");
  const [category, setCat] = useState("");
  const [general, gen] = useState("");
  const [same, setSame] = useState(false);

  const [searchInput, setSearchInput] = useState(page.searchQuery);
  const [termToLabel, setTermToLabel] = useState("");
  const [termCat, setTermCat] = useState("CLIENTE");

  const pending = page.pending;
  const shownTotal = page.filteredTotal;

  function startDecision(f: Finding) {
    expand(expanded === f.id ? undefined : f.id);
    act(
      f.decision?.action ?? (f.category === "SECRETO" ? "suppress" : "replace"),
    );
    setGroup(f.decision?.entity ?? "");
    setCat(f.decision?.category ?? f.category);
    gen(
      f.decision?.value ??
        (f.category === "FECHA"
          ? (page.blocks
              .find((b) => b.id === f.blockId)
              ?.text.slice(f.start, f.end)
              .match(/(?:19|20)\d{2}/)?.[0] ?? "")
          : f.category === "IMPORTE"
            ? "Importe reservado"
            : ""),
    );
    setSame(false);
  }

  async function saveDecision(f: Finding) {
    await onCommand({
      op: "decide",
      id: f.id,
      same,
      decision: {
        action: replyAction,
        category,
        entity: group.trim() || (same ? f.id : undefined),
        value: replyAction === "generalize" ? general : undefined,
      },
    });
    expand(undefined);
  }

  function mark(b: Block) {
    const el = document.getElementById("b-" + b.id) as HTMLTextAreaElement;
    const start = el.selectionStart,
      end = el.selectionEnd;
    onCommand({
      op: "mark",
      blockId: b.id,
      start: start === end ? 0 : start,
      end: start === end ? b.text.length : end,
      category: manual,
      column,
    });
  }

  function applySearch(
    q: string,
    nextFilter: BlockFilter = page.filter,
    nextDocId: string = page.filterDocId,
  ) {
    onCommand({
      op: "search",
      query: q,
      filter: nextFilter,
      category: page.filterCategory,
      docId: nextDocId,
      offset: 0,
    });
  }

  return (
    <>
      <div className="stage-utilities">
        <DossierStrip
          documents={page.documents}
          activeDocId={page.filterDocId}
          onSelectDoc={
            page.documents.length > 1
              ? (docId) => applySearch(searchInput, page.filter, docId)
              : undefined
          }
          onAddFiles={onAddFiles}
          busy={busy}
        />
      </div>

      <section
        className="panel detailed-deck"
        aria-label="Buscar y filtrar bloques"
      >
        <div className="detailed-top-bar">
          <div className="detailed-stats">
            {onBackToGuided && (
              <button
                type="button"
                className="quiet btn-sm"
                onClick={onBackToGuided}
              >
                <IconArrowLeft size={14} />
                <span>Volver a vista guiada</span>
              </button>
            )}
            <strong>{page.total} bloques</strong>
            <span className={"pending-badge" + (pending ? "" : " clear")}>
              {!pending && !page.findings.length && page.revision === 0
                ? "0 coincidencias con las reglas activas"
                : pending + " pendientes"}
            </span>
          </div>

          <div className="detailed-actions">
            {pending > 0 && (
              <button
                type="button"
                className="btn-sm"
                disabled={busy}
                onClick={() => onCommand({ op: "suggest" })}
              >
                Sustituir {pending} pendientes
              </button>
            )}
            <button
              type="button"
              className="btn-sm"
              disabled={busy || !pending}
              onClick={() =>
                onCommand({ op: "page", offset: 0, nextPending: true })
              }
            >
              Ir al pendiente
            </button>
            <button
              type="button"
              className="primary"
              disabled={
                busy ||
                !!pending ||
                !page.total ||
                (page.hasProse && !readProse)
              }
              onClick={onApprove}
            >
              <span>Aprobar y transformar</span>
              <IconArrowRight size={15} />
            </button>
          </div>
        </div>

        {page.hasProse && (
          <label className="ack">
            <input
              type="checkbox"
              checked={readProse}
              onChange={(e) => setReadProse(e.target.checked)}
            />
            <span>He leído el texto que sigue visible.</span>
          </label>
        )}

        <div className="search-row">
          <label>
            Buscar en todo el expediente
            <span className="search-input-wrap">
              <IconSearch size={15} />
              <input
                type="search"
                placeholder="Buscar nombre, DNI, correo, cifra o ubicación…"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  applySearch(e.target.value);
                }}
              />
            </span>
          </label>
          <label>
            Motor NER
            <span className="select-wrap">
              <select
                aria-label="Cambiar motor NER"
                value={page.nerMode}
                onChange={(e) =>
                  onCommand({
                    op: "setNerMode",
                    nerMode: e.target.value as NerMode,
                  })
                }
              >
                <option value="fast">Nivel 1 · Rápido español</option>
                <option value="onnx">Nivel 2 · IA BETO ONNX</option>
                <option value="rules">Solo reglas</option>
              </select>
              <IconChevronDown size={15} className="select-chevron" />
            </span>
          </label>
        </div>

        <div className="detailed-tools-row">
          <div
            className="filter-pills"
            role="group"
            aria-label="Filtros rápidos"
          >
            {(
              [
                ["all", "Todos"],
                ["pending", "Pendientes"],
                ["findings", "Con hallazgos"],
                ["clean", "Sin hallazgos"],
                ...(page.ocrUsed ? ([["ocr", "OCR"]] as const) : []),
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={page.filter === id ? "pill active" : "pill"}
                onClick={() => applySearch(searchInput, id)}
              >
                {label}
              </button>
            ))}
            {(searchInput || page.filter !== "all" || page.filterDocId) && (
              <button
                type="button"
                className="quiet btn-sm"
                onClick={() => {
                  setSearchInput("");
                  applySearch("", "all", "");
                }}
              >
                Limpiar filtros ({shownTotal}/{page.total})
              </button>
            )}
          </div>
        </div>

        <div className="manual-controls">
          <label>
            Categoría manual
            <input value={manual} onChange={(e) => setManual(e.target.value)} />
          </label>
          <label className="check-inline">
            <input
              type="checkbox"
              checked={column}
              onChange={(e) => setColumn(e.target.checked)}
            />
            <span>Marcar columna completa</span>
          </label>
        </div>

        <details className="disclosure-card">
          <summary>Etiquetar un término en todo el expediente</summary>
          <div className="bar">
            <label>
              Término literal
              <input
                type="text"
                placeholder="Ej. Nébula Labs"
                value={termToLabel}
                onChange={(e) => setTermToLabel(e.target.value)}
              />
            </label>
            <label>
              Categoría
              <input
                type="text"
                value={termCat}
                onChange={(e) => setTermCat(e.target.value)}
              />
            </label>
            <button
              type="button"
              disabled={busy || !termToLabel.trim()}
              onClick={() => {
                onCommand({
                  op: "labelTerm",
                  term: termToLabel,
                  category: termCat,
                });
                setTermToLabel("");
              }}
            >
              Etiquetar todas las apariciones
            </button>
          </div>
        </details>

        <details open={page.ocrUsed} className="disclosure-card">
          <summary>Cobertura de extracción ({page.warnings.length})</summary>
          {page.warnings.map((w, i) => (
            <p key={i}>{w}</p>
          ))}
        </details>
      </section>

      <p className="guide-note">
        Revisa también los bloques sin coincidencias. Un nombre, cargo o hecho
        empresarial puede identificar al cliente. Aprobar confirma la revisión
        de todo el caso.
      </p>

      {page.blocks.length === 0 ? (
        <div className="notice">
          Ningún bloque coincide con el filtro o búsqueda actual.
        </div>
      ) : (
        <div className="blocks-stream">
          {page.blocks.map((b, idx) => (
            <article key={b.id}>
              <div className="row">
                <span className="block-location">
                  {page.offset + idx + 1}. {b.location}
                </span>
                <small className="block-meta">
                  {b.ocrConfidence !== undefined
                    ? `OCR (${b.ocrConfidence}%) · `
                    : ""}
                  {b.hidden ? "Oculto u opcional · " : ""}
                  {b.reviewOnly
                    ? "Solo revisión"
                    : b.kind === "cell"
                      ? "Celda"
                      : "Texto"}
                </small>
              </div>
              <div className="block-content-row">
                <textarea
                  id={"b-" + b.id}
                  readOnly
                  aria-label={"Contenido " + b.location}
                  value={b.text}
                  rows={Math.min(5, Math.max(1, b.text.split("\n").length))}
                />
                <button
                  type="button"
                  className="btn-sm"
                  disabled={busy || !b.text}
                  onClick={() => mark(b)}
                >
                  Marcar selección o bloque
                </button>
              </div>
              {page.findings
                .filter((f) => f.blockId === b.id)
                .map((f) => {
                  const isNer = f.signals.some((s) =>
                    s.rule.startsWith("ner-"),
                  );
                  return (
                    <div
                      className={"finding " + (isNer ? "ner-hit" : "")}
                      key={f.id}
                    >
                      <button
                        type="button"
                        aria-expanded={expanded === f.id}
                        disabled={busy}
                        onClick={() => startDecision(f)}
                      >
                        {f.decision ? "✓ " : ""}
                        {f.category} · {b.text.slice(f.start, f.end)}
                      </button>
                      {!f.decision && f.category !== "SECRETO" && (
                        <span className="quick-actions">
                          <button
                            type="button"
                            className="quiet"
                            disabled={busy}
                            onClick={() =>
                              onCommand({
                                op: "decide",
                                id: f.id,
                                same: false,
                                decision: { action: "replace" },
                              })
                            }
                          >
                            Etiquetar
                          </button>
                          <button
                            type="button"
                            className="quiet"
                            disabled={busy}
                            onClick={() =>
                              onCommand({
                                op: "decide",
                                id: f.id,
                                same: false,
                                decision: { action: "keep" },
                              })
                            }
                          >
                            Conservar
                          </button>
                          <button
                            type="button"
                            className="quiet"
                            disabled={busy}
                            onClick={() =>
                              onCommand({
                                op: "decide",
                                id: f.id,
                                same: false,
                                decision: { action: "suppress" },
                              })
                            }
                          >
                            Suprimir
                          </button>
                        </span>
                      )}
                      <small>
                        {isNer && (
                          <span className="badge-ner">Sugerencia NER · </span>
                        )}
                        {humanEvidence(f.evidence)}
                      </small>
                      {expanded === f.id && (
                        <div className="edit">
                          <div className="edit-grid">
                            <label>
                              Decisión
                              <span className="select-wrap">
                                <select
                                  aria-label="Decisión"
                                  value={replyAction}
                                  onChange={(e) =>
                                    act(e.target.value as Decision["action"])
                                  }
                                >
                                  <option value="replace">Sustituir</option>
                                  <option value="keep">Conservar</option>
                                  <option value="suppress">Suprimir</option>
                                  <option value="generalize">
                                    Generalizar
                                  </option>
                                </select>
                                <IconChevronDown
                                  size={15}
                                  className="select-chevron"
                                />
                              </span>
                            </label>
                            {replyAction === "replace" && (
                              <>
                                <label>
                                  Tipo de etiqueta
                                  <input
                                    value={category}
                                    onChange={(e) => setCat(e.target.value)}
                                  />
                                </label>
                                <label>
                                  Entidad compartida (opcional)
                                  <input
                                    value={group}
                                    onChange={(e) => setGroup(e.target.value)}
                                    placeholder="Mismo identificador para vincular alias"
                                  />
                                </label>
                              </>
                            )}
                            {replyAction === "generalize" && (
                              <label>
                                Valor generalizado
                                <input
                                  value={general}
                                  onChange={(e) => gen(e.target.value)}
                                />
                              </label>
                            )}
                          </div>
                          <label className="check-inline">
                            <input
                              type="checkbox"
                              checked={same}
                              onChange={(e) => setSame(e.target.checked)}
                            />
                            <span>
                              Confirmo todas las coincidencias idénticas de esta
                              categoría
                            </span>
                          </label>
                          <button
                            type="button"
                            className="primary"
                            disabled={busy}
                            onClick={() => saveDecision(f)}
                          >
                            Aplicar decisión
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
            </article>
          ))}
        </div>
      )}

      {shownTotal > 32 && (
        <div className="bar tabular">
          <button
            type="button"
            disabled={busy || !page.offset}
            onClick={() =>
              onCommand({
                op: "page",
                offset: Math.max(0, page.offset - 32),
              })
            }
          >
            Anterior
          </button>
          <span>
            {page.offset + 1}–{Math.min(shownTotal, page.offset + 32)} de{" "}
            {shownTotal}
          </span>
          <button
            type="button"
            disabled={busy || page.offset + 32 >= shownTotal}
            onClick={() => onCommand({ op: "page", offset: page.offset + 32 })}
          >
            Siguiente
          </button>
        </div>
      )}
    </>
  );
}
