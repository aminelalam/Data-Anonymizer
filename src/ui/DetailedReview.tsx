import { useState, type ReactNode } from "react";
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

const QUICK_DECISIONS = [
  ["replace", "Etiquetar"],
  ["keep", "Conservar"],
  ["suppress", "Suprimir"],
] as const;

export function DetailedReview({
  page,
  busy,
  readProse,
  setReadProse,
  onCommand,
  onApprove,
  onAddFiles,
  onBackToGuided,
  tools,
}: {
  page: Page;
  busy: boolean;
  readProse: boolean;
  setReadProse: (v: boolean) => void;
  onCommand: (c: Command) => void | Promise<void>;
  onApprove: () => void;
  onAddFiles: (files: File[]) => void;
  onBackToGuided?: () => void;
  tools?: ReactNode;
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
    <section className="guide">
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

      <section
        className="card detailed-deck"
        aria-label="Buscar y filtrar bloques"
      >
        <div className="row">
          <div className="row start">
            <strong>
              {page.total} {page.total === 1 ? "bloque" : "bloques"}
            </strong>
            <span className={"count" + (pending ? " open" : "")}>
              {!pending && !page.findings.length && page.revision === 0
                ? "0 coincidencias con las reglas activas"
                : pending === 1
                  ? "1 pendiente"
                  : pending + " pendientes"}
            </span>
          </div>
          <div className="row start">
            <button
              type="button"
              disabled={busy || !pending}
              onClick={() =>
                onCommand({ op: "page", offset: 0, nextPending: true })
              }
            >
              Ir al pendiente
            </button>
            {pending > 0 && (
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={() => onCommand({ op: "suggest" })}
              >
                Sustituir {pending} pendientes
              </button>
            )}
          </div>
        </div>

        <label className="search">
          Buscar en todo el expediente
          <span>
            <IconSearch size={17} />
            <input
              type="search"
              placeholder="Buscar nombre, DNI, correo, cifra o ubicación"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                applySearch(e.target.value);
              }}
            />
          </span>
        </label>

        <div className="pills" role="group" aria-label="Filtros rápidos">
          {(
            [
              ["all", "Todos"],
              ["pending", "Pendientes"],
              ["findings", "Con hallazgos"],
              ["clean", "Sin hallazgos"],
              ...(page.ocrUsed ? ([["ocr", "De imagen"]] as const) : []),
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="pill"
              aria-pressed={page.filter === id}
              onClick={() => applySearch(searchInput, id)}
            >
              {label}
            </button>
          ))}
          {(searchInput || page.filter !== "all" || page.filterDocId) && (
            <button
              type="button"
              className="link"
              onClick={() => {
                setSearchInput("");
                applySearch("", "all", "");
              }}
            >
              Limpiar filtros ({shownTotal}/{page.total})
            </button>
          )}
        </div>
      </section>

      <div className="tools">
        {tools}
        <details className="fold">
          <summary>Herramientas para marcar a mano</summary>
          <div className="fold-body">
            <div className="fields">
              <label>
                Término literal
                <input
                  type="text"
                  placeholder="Nébula Labs"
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
            <div className="fields">
              <label>
                Categoría manual
                <input
                  value={manual}
                  onChange={(e) => setManual(e.target.value)}
                />
                <small>La que pone «Marcar selección o bloque».</small>
              </label>
              <label>
                Cómo buscar nombres y empresas
                <span className="select">
                  <select
                    value={page.nerMode}
                    onChange={(e) =>
                      onCommand({
                        op: "setNerMode",
                        nerMode: e.target.value as NerMode,
                      })
                    }
                  >
                    <option value="fast">Búsqueda rápida</option>
                    <option value="onnx">A fondo, con IA en tu equipo</option>
                    <option value="rules">No buscarlos</option>
                  </select>
                  <IconChevronDown size={16} />
                </span>
              </label>
            </div>
            <label className="check">
              <input
                type="checkbox"
                checked={column}
                onChange={(e) => setColumn(e.target.checked)}
              />
              <span>Al marcar, aplicar a la columna completa</span>
            </label>
          </div>
        </details>
        <details open={page.ocrUsed} className="fold">
          <summary>Qué partes se han leído ({page.warnings.length})</summary>
          <div className="fold-body">
            {page.warnings.map((w, i) => (
              <p key={i}>{w}</p>
            ))}
          </div>
        </details>
        {onBackToGuided && (
          <button type="button" className="quiet small" onClick={onBackToGuided}>
            <IconArrowLeft size={16} />
            <span>Volver a la vista sencilla</span>
          </button>
        )}
      </div>

      <p className="hint">
        Mira también los bloques sin coincidencias: un nombre, un cargo o un
        hecho pueden identificar al cliente.
      </p>

      {page.blocks.length === 0 ? (
        <p className="notice">Ningún bloque coincide con la búsqueda.</p>
      ) : (
        <div className="blocks">
          {page.blocks.map((b, idx) => (
            <article key={b.id}>
              <p className="passage-where">
                {page.offset + idx + 1}. {b.location}
                {b.ocrConfidence !== undefined
                  ? ` · de imagen (${b.ocrConfidence}%)`
                  : ""}
                {b.hidden ? " · oculto u opcional" : ""}
                {b.reviewOnly ? " · solo revisión" : ""}
              </p>
              <div className="block-content">
                <textarea
                  id={"b-" + b.id}
                  readOnly
                  aria-label={"Contenido " + b.location}
                  value={b.text}
                  rows={Math.min(5, Math.max(1, b.text.split("\n").length))}
                />
                <button
                  type="button"
                  className="small"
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
                      className={"finding" + (isNer ? " ner-hit" : "")}
                      key={f.id}
                    >
                      <button
                        type="button"
                        className={f.decision ? "decided" : ""}
                        aria-expanded={expanded === f.id}
                        disabled={busy}
                        onClick={() => startDecision(f)}
                      >
                        {f.decision ? "✓ " : ""}
                        {f.category} · {b.text.slice(f.start, f.end)}
                      </button>
                      {!f.decision && f.category !== "SECRETO" && (
                        <span className="quick-actions">
                          {QUICK_DECISIONS.map(([action, label]) => (
                            <button
                              key={action}
                              type="button"
                              className="link"
                              disabled={busy}
                              onClick={() =>
                                onCommand({
                                  op: "decide",
                                  id: f.id,
                                  same: false,
                                  decision: { action },
                                })
                              }
                            >
                              {label}
                            </button>
                          ))}
                        </span>
                      )}
                      <small>
                        {isNer && "Posible nombre, compruébalo · "}
                        {humanEvidence(f.evidence)}
                      </small>
                      {expanded === f.id && (
                        <div className="edit well">
                          <div className="fields">
                            <label>
                              Decisión
                              <span className="select">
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
                                <IconChevronDown size={16} />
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
                                    placeholder="Mismo texto para unir alias"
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
                          <label className="check">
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
        <div className="pager">
          <button
            type="button"
            className="small"
            disabled={busy || !page.offset}
            onClick={() =>
              onCommand({ op: "page", offset: Math.max(0, page.offset - 32) })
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
            className="small"
            disabled={busy || page.offset + 32 >= shownTotal}
            onClick={() => onCommand({ op: "page", offset: page.offset + 32 })}
          >
            Siguiente
          </button>
        </div>
      )}

      <div className="guide-submit">
        {page.hasProse ? (
          <label className="check">
            <input
              type="checkbox"
              checked={readProse}
              onChange={(e) => setReadProse(e.target.checked)}
            />
            <span>He leído el texto que sigue visible.</span>
          </label>
        ) : (
          <span>Aprobar confirma la revisión de todos los bloques.</span>
        )}
        <button
          type="button"
          className="primary big"
          disabled={
            busy || !!pending || !page.total || (page.hasProse && !readProse)
          }
          onClick={onApprove}
        >
          <span>Aprobar y transformar</span>
          <IconArrowRight size={17} />
        </button>
      </div>
    </section>
  );
}
