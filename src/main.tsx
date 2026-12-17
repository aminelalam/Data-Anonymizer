import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { ColumnAction } from "./core/column-review";
import { PROFILES, type ObfuscationProfile } from "./core/profiles";
import { areaFor, initialRange } from "./core/sheet-area";
import type { NerMode } from "./detectors/ner-provider";
import { useCaseWorker } from "./hooks/useCaseWorker";
import type { Command, Page, Reply } from "./protocol";
import { ColumnReview } from "./ui/ColumnReview";
import { DetailedReview } from "./ui/DetailedReview";
import { DossierStrip } from "./ui/DossierStrip";
import {
  IconAlert,
  IconCheck,
  IconClose,
  IconFile,
  IconShieldCheck,
  PliegoMark,
} from "./ui/Icons";
import { ImportStage } from "./ui/ImportStage";
import { NumberReview } from "./ui/NumberReview";
import { ResultStage } from "./ui/ResultStage";
import { letters } from "./ui/SheetSelector";
import { TextReview } from "./ui/TextReview";
import "./style.css";

const font = new URL(
  import.meta.env.BASE_URL + "fonts/NotoSans-Regular.ttf",
  document.baseURI,
).href;
const baseUrl = new URL(import.meta.env.BASE_URL, document.baseURI).href;
const stages = ["Entrada", "Revisión", "Resultado"];

function col(s: string) {
  return [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
}

function bounds(range: string) {
  const m = /^([A-Z]+)([1-9]\d*)(?::([A-Z]+)([1-9]\d*))?$/.exec(
    range.trim().toUpperCase(),
  );
  if (!m) throw Error("Introduce una celda o un rango, por ejemplo B2:D4.");
  const r = {
    firstCol: col(m[1]),
    firstRow: +m[2],
    lastCol: col(m[3] || m[1]),
    lastRow: +(m[4] || m[2]),
  };
  if (r.lastRow < r.firstRow || r.lastCol < r.firstCol)
    throw Error("El extremo final debe seguir al inicial.");
  return r;
}

function App() {
  const [stage, stageTo] = useState(0);
  const [tab, setTab] = useState("Archivo");
  const [paste, setPaste] = useState("");
  const [dict, setDict] = useState("");
  const [profile, setProfile] = useState<ObfuscationProfile>("medio");
  const [fastMode, setFastMode] = useState(false);
  const [nerMode, setNerMode] = useState<NerMode>("fast");
  const [enableOcr, setEnableOcr] = useState(true);
  const [prepared, setPrepared] = useState(false);
  const [page, setPage] = useState<Page>();
  const [fileName, setName] = useState("");
  const [sheet, setSheet] = useState("");
  const [range, setRange] = useState("A1");
  const [hidden, setHidden] = useState(false);
  const [output, out] = useState<string>();
  const [restore, setRestore] = useState(false);
  const [mapCount, setMapCount] = useState(0);
  const [numeric, setNumeric] = useState(false);
  const [copyVersion, setCopyVersion] = useState(0);
  const [numberVersion, setNumberVersion] = useState(0);
  const [readProse, setReadProse] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [policies, setPolicies] = useState<Record<string, ColumnAction>>({});
  const [policiesChanged, setPoliciesChanged] = useState(false);
  const [omissions, setOmissions] = useState<Record<string, string>>({});

  const title = useRef<HTMLHeadingElement>(null);
  const issueHeading = useRef<HTMLHeadingElement>(null);
  const previewHeading = useRef<HTMLHeadingElement>(null);

  function resetUiState() {
    setReadProse(false);
    setAdvanced(false);
    setPolicies({});
    setPoliciesChanged(false);
    setOmissions({});
    stageTo(0);
    setPage(undefined);
    out(undefined);
    setPaste("");
    setDict("");
    setName("");
    setPrepared(false);
    setRestore(false);
    setMapCount(0);
    setNumeric(false);
    setNumberVersion(0);
    setRange("A1");
    setSheet("");
    setHidden(false);
  }

  const {
    busy,
    setBusy,
    message,
    setMessage,
    progress,
    issue,
    setIssue,
    epoch,
    seq,
    worker,
    noticeRef,
    dispose,
    call,
    task,
    download,
  } = useCaseWorker(resetUiState);

  useEffect(() => {
    if (output !== undefined) previewHeading.current?.focus();
  }, [output]);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
    if (stage > 0) title.current?.focus();
  }, [stage]);
  useEffect(() => {
    if (issue && !busy) issueHeading.current?.focus();
  }, [issue, busy]);

  function close() {
    dispose();
    resetUiState();
    setIssue(undefined);
    setBusy(false);
    setMessage("");
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  function invalidate() {
    if (output !== undefined && worker.current) {
      worker.current.postMessage({
        id: ++seq.current,
        command: { op: "discardExport" } satisfies Command,
      });
    }
    out(undefined);
    setIssue(undefined);
    setMessage("");
  }

  function handleProfileChange(next: ObfuscationProfile) {
    setProfile(next);
    setNerMode(PROFILES[next].nerMode);
    setEnableOcr(PROFILES[next].enableOcr);
  }

  function parseDictLines(terms: string) {
    return terms
      .split("\n")
      .filter((s) => s.trim())
      .map((s) => {
        const [category, ...aliases] = s.split("|").map((x) => x.trim());
        if (!category || !aliases.length || aliases.some((a) => !a))
          throw Error(
            "Diccionario: usa CATEGORÍA|nombre|alias, una entidad por línea.",
          );
        return { category, aliases };
      });
  }

  function load(input: File | File[] | string, terms = dict) {
    const files = Array.isArray(input) ? input : typeof input === "string" ? [] : [input];
    for (const f of files) {
      if (f.size > 25 * 1024 * 1024) {
        setMessage(`El archivo «${f.name}» supera el límite de entrada de 25 MiB.`);
        return;
      }
    }
    void task(async () => {
      const dictionary = parseDictLines(terms);
      const r = await call({
        op: "open",
        input,
        dictionary,
        nerMode,
        enableOcr,
        baseUrl,
      });
      setPage(r.page);
      setPolicies(
        Object.fromEntries(
          (r.page?.columns ?? []).map((p) => [p.key, p.suggested]),
        ),
      );
      setSheet(
        r.page?.columns.find((p) => Object.hasOwn(r.page!.areas, p.sheet))
          ?.sheet ??
          r.page?.columns[0]?.sheet ??
          "",
      );
      setName(
        typeof input === "string"
          ? "Texto pegado"
          : Array.isArray(input)
            ? `Expediente (${input.length} archivos)`
            : input.name,
      );
      setPaste("");
      setDict("");
      if ((r.page?.documents.length ?? 0) > 1) setAdvanced(true);
      stageTo(1);
      setMessage("");
    });
  }

  function quickLoad(input: File | File[] | string, terms = dict) {
    const files = Array.isArray(input) ? input : typeof input === "string" ? [] : [input];
    for (const f of files) {
      if (f.size > 25 * 1024 * 1024) {
        setMessage(`El archivo «${f.name}» supera el límite de entrada de 25 MiB.`);
        return;
      }
    }
    void task(async () => {
      const dictionary = parseDictLines(terms);
      const r = await call({
        op: "quickObfuscate",
        input,
        dictionary,
        profile,
        nerMode,
        enableOcr,
        baseUrl,
        font,
      });
      const nextPage = r.page!;
      const label =
        typeof input === "string"
          ? "Texto pegado"
          : Array.isArray(input)
            ? `Expediente (${input.length} archivos)`
            : input.name;
      setPage(nextPage);
      setPolicies(
        r.quickPolicies ??
          Object.fromEntries(
            (nextPage.columns ?? []).map((p) => [p.key, p.suggested]),
          ),
      );
      const chosenSheet =
        nextPage.columns.find((p) => Object.hasOwn(nextPage.areas, p.sheet))
          ?.sheet ??
        nextPage.columns[0]?.sheet ??
        (!nextPage.hasProse ? (nextPage.sheets[0] ?? "") : "");
      setSheet(chosenSheet);
      const occupied = chosenSheet
        ? (areaFor(nextPage.areas, chosenSheet) ??
          areaFor(nextPage.allAreas, chosenSheet))
        : undefined;
      setRange(
        chosenSheet
          ? occupied
            ? initialRange(occupied).range
            : "A1"
          : "1-" + nextPage.total,
      );
      setHidden(false);
      setName(label);
      setPaste("");
      setDict("");
      setCopyVersion((v) => v + 1);
      setMapCount(r.mapCount ?? 0);
      setNumeric(r.hasNumericMap ?? false);
      setRestore(false);
      out(r.text);
      stageTo(2);

      if (r.bytes && typeof input !== "string") {
        const outName =
          nextPage.documents.length > 1
            ? "expediente-ofuscado.zip"
            : (() => {
                const dot = label.lastIndexOf(".");
                const base = dot > 0 ? label.slice(0, dot) : "documento";
                return `${base}-ofuscado.${r.extension ?? nextPage.sourceExtension ?? "txt"}`;
              })();
        download(
          new Blob([r.bytes], { type: r.mime ?? "application/octet-stream" }),
          outName,
        );
      }

      const profileName = profile.charAt(0).toUpperCase() + profile.slice(1);
      setMessage(
        `Ofuscación directa completada con perfil «${profileName}» (sin pantalla de mapeo). Guarda tu clave de equivalencias abajo si quieres restaurar la respuesta de la IA después.`,
      );
    });
  }

  function addFiles(files: File[]) {
    for (const f of files) {
      if (f.size > 25 * 1024 * 1024) {
        setMessage(`El archivo «${f.name}» supera el límite de 25 MiB.`);
        return;
      }
    }
    void task(async () => {
      invalidate();
      const r = await call({
        op: "addFiles",
        files,
        enableOcr,
        baseUrl,
      });
      setPage(r.page);
      setPolicies(
        Object.fromEntries(
          (r.page?.columns ?? []).map((p) => [p.key, policies[p.key] ?? p.suggested]),
        ),
      );
      if (r.page && r.page.documents.length > 1) {
        setName(`Expediente (${r.page.documents.length} archivos)`);
        setAdvanced(true);
      }
    });
  }

  function review(c: Command) {
    if (c.op !== "page" && c.op !== "search") setReadProse(false);
    out(undefined);
    setIssue(undefined);
    const cmd =
      c.op === "setNerMode" ? { ...c, baseUrl } : c;
    return task(async () => {
      const r = await call(cmd);
      setPage(r.page);
      if (c.op === "setNerMode") {
        setNerMode(c.nerMode);
        setPolicies(
          Object.fromEntries(
            (r.page?.columns ?? []).map((p) => [p.key, p.suggested]),
          ),
        );
      }
    });
  }

  function displayCopy(r: Reply) {
    setCopyVersion((v) => v + 1);
    setMapCount(r.mapCount ?? 0);
    setNumeric(r.hasNumericMap ?? false);
    setRestore(false);
    out(r.text);
  }

  async function showPrepared(p: Page, selected: string) {
    out(undefined);
    setHidden(false);
    setSheet(selected);
    setPage(p);
    stageTo(2);
    const area = areaFor(p.areas, selected);
    const dims = p.dimensions[selected];
    const occupied = area ?? areaFor(p.allAreas, selected);
    const chosen = selected
      ? occupied
        ? initialRange(occupied).range
        : "A1"
      : "1-" + p.total;
    setRange(chosen);
    if (selected && !area) {
      setMessage(
        "Esta hoja carece de valores visibles. Elige otra hoja o indica un rango y activa la inclusión de contenido oculto.",
      );
      return;
    }
    const r = await call({
      op: "export",
      selection: dims
        ? { kind: "table", sheet: selected, ...bounds(chosen) }
        : { kind: "paragraphs", first: 1, last: p.total, includeHidden: false },
    });
    displayCopy(r);
  }

  async function prepareColumns(
    choices: Record<string, ColumnAction>,
    selected: string,
    omitted: Record<string, string>,
  ) {
    setPolicies(choices);
    invalidate();
    const r = await call({
      op: "columns",
      choices,
      omitBlocks: Object.keys(omitted),
    });
    setPoliciesChanged(false);
    await showPrepared(r.page!, selected);
  }

  async function validateSelection() {
    invalidate();
    const [first, last = first] = range.split("-").map(Number);
    if (
      !sheet &&
      (!/^\d+(?:-\d+)?$/.test(range) ||
        !Number.isSafeInteger(first) ||
        !Number.isSafeInteger(last) ||
        first < 1 ||
        last > page!.total ||
        last < first)
    )
      throw Error("Introduce el primer y el último bloque, por ejemplo 1-3.");
    const r = await call({
      op: "export",
      selection: sheet
        ? { kind: "table", sheet, ...bounds(range), includeHidden: hidden }
        : { kind: "paragraphs", first, last, includeHidden: hidden },
    });
    displayCopy(r);
  }

  async function hideConflict() {
    if (!issue) return;
    const omitted = { ...omissions, [issue.blockId]: issue.location };
    setOmissions(omitted);
    if (!advanced && stage === 1 && page?.columns.length) {
      await prepareColumns(policies, sheet, omitted);
      return;
    }
    invalidate();
    const r = await call({ op: "hideBlock", blockId: issue.blockId });
    setPage(r.page);
    if (stage === 2) await validateSelection();
  }

  async function emptyConflictColumn(key: string) {
    const choices = { ...policies, [key]: "omit" as const };
    if (stage === 1) {
      await prepareColumns(choices, sheet, omissions);
      return;
    }
    setPolicies(choices);
    invalidate();
    const r = await call({
      op: "columns",
      choices,
      omitBlocks: Object.keys(omissions),
    });
    setPage(r.page);
    await validateSelection();
  }

  return (
    <>
      <a className="skip-link" href="#contenido-principal">
        Ir al contenido principal
      </a>
      <header>
        <div className="headin">
          <div className="brand-group">
            <a
              className="logo"
              href="./"
              onClick={(e) => {
                e.preventDefault();
                if (!stage && !busy) close();
              }}
            >
              <span className="mark" aria-hidden="true">
                <PliegoMark size={20} />
              </span>
              <span>Pliego</span>
            </a>
            <span className="headlabel">Ofuscador local de documentos</span>
          </div>
          <div className="header-right">
            <span
              className="local"
              title="Todo el análisis, OCR y cifrado ocurren localmente en tu navegador sin enviar datos a internet."
            >
              <span className="local-dot" aria-hidden="true" />
              <IconShieldCheck size={14} />
              <span>Procesamiento local</span>
            </span>
          </div>
        </div>
      </header>
      <main id="contenido-principal">
        <nav className="stepper" aria-label="Progreso del caso">
          {stages.map((s, i) => {
            const isCurrent = stage === i;
            const isDone = stage > i;
            return (
              <React.Fragment key={s}>
                {i > 0 && <span className="stepper-line" aria-hidden="true" />}
                <span
                  aria-current={isCurrent ? "step" : undefined}
                  className={
                    "stepper-item" +
                    (isCurrent ? " current" : isDone ? " done" : "")
                  }
                >
                  <span className="stepper-num" aria-hidden="true">
                    {isDone ? <IconCheck size={12} /> : i + 1}
                  </span>
                  <span>{s}</span>
                </span>
              </React.Fragment>
            );
          })}
        </nav>
        <div className="title">
          <div className="title-copy">
            <h1 ref={title} tabIndex={-1}>
              {["Preparar documento", "Revisar contenido", "Resultado"][stage]}
            </h1>
            {stage === 1 && fileName ? (
              <div className="case-file-badge">
                <IconFile size={14} />
                <span>{fileName}</span>
              </div>
            ) : (
              <p>
                {
                  [
                    "Importa archivos reales para ocultar datos confidenciales antes de usarlos con una IA, o restaura un archivo ya devuelto.",
                    fileName,
                    "Descarga el documento completo ofuscado conservando su formato o copia la selección validada para el chat.",
                  ][stage]
                }
              </p>
            )}
          </div>
          {(stage > 0 || busy || prepared) && (
            <button type="button" onClick={close} className="quiet">
              <IconClose size={14} />
              {busy ? "Cancelar" : "Cerrar caso"}
            </button>
          )}
        </div>
        {busy && progress && (
          <div className="progress-banner" role="status" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            <span>{progress}</span>
          </div>
        )}
        {message && !issue && !busy && (
          <div className="notice" role="status" ref={noticeRef} tabIndex={-1}>
            {message}
          </div>
        )}
        <fieldset disabled={busy} className="work stage-enter" key={stage}>
          {stage === 1 && page && (
            <div className="stage-utilities">
              <NumberReview
                query={async (search, change) => {
                  const active = epoch.current;
                  if (change) setBusy(true);
                  try {
                    const r = await call({ op: "numbers", search, change });
                    if (change && r.page && active === epoch.current) {
                      invalidate();
                      setReadProse(false);
                      setPage(r.page);
                      setNumberVersion((v) => v + 1);
                    }
                    return r.numbers!;
                  } finally {
                    if (change && active === epoch.current) setBusy(false);
                  }
                }}
              />
            </div>
          )}
          {issue && (
            <section className="panel conflict">
              <div className="conflict-head">
                <IconAlert size={20} />
                <h2 tabIndex={-1} ref={issueHeading}>
                  Hace falta revisar {issue.location}
                </h2>
              </div>
              <p>
                {message} La copia y las descargas estarán disponibles al
                validar la selección.
              </p>
              {issue.context && (
                <div className="scroll">
                  <table>
                    <caption>Vista local de las celdas cercanas</caption>
                    <thead>
                      <tr>
                        <th>Fila</th>
                        {issue.context.cells[0].map((_, j) => (
                          <th key={j}>{letters(issue.context!.col + j)}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {issue.context.cells.map((cells, i) => (
                        <tr key={i}>
                          <th>{issue.context!.row + i}</th>
                          {cells.map((v, j) => (
                            <td key={j}>{v || "Vacía"}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="bar">
                {issue.cell && (
                  <button
                    className="primary"
                    onClick={() => task(hideConflict)}
                  >
                    Vaciar esta celda y volver a comprobar
                  </button>
                )}
                {!advanced &&
                  issue.columnKey &&
                  policies[issue.columnKey] &&
                  policies[issue.columnKey] !== "omit" &&
                  page?.columns.some(
                    (p) =>
                      p.key === issue.columnKey &&
                      p.headerId !== issue.blockId &&
                      p.count > 1,
                  ) && (
                    <button
                      onClick={() =>
                        task(() => emptyConflictColumn(issue.columnKey!))
                      }
                    >
                      Vaciar todos los valores de esta columna
                    </button>
                  )}
                <button
                  onClick={() =>
                    task(async () => {
                      const target = issue;
                      invalidate();
                      const r = await call({
                        op: "page",
                        offset: target.index,
                      });
                      setPage(r.page);
                      setAdvanced(true);
                      stageTo(1);
                      requestAnimationFrame(() =>
                        document.getElementById("b-" + target.blockId)?.focus(),
                      );
                    })
                  }
                >
                  Revisar el original aquí
                </button>
              </div>
            </section>
          )}
          {stage === 0 ? (
            <ImportStage
              tab={tab}
              setTab={setTab}
              paste={paste}
              setPaste={setPaste}
              dict={dict}
              setDict={setDict}
              profile={profile}
              onProfileChange={handleProfileChange}
              fastMode={fastMode}
              setFastMode={setFastMode}
              nerMode={nerMode}
              setNerMode={setNerMode}
              enableOcr={enableOcr}
              setEnableOcr={setEnableOcr}
              busy={busy}
              prepared={prepared}
              fontUrl={font}
              onLoad={load}
              onQuickLoad={quickLoad}
              onPrepare={() =>
                task(async () => {
                  await call({ op: "prepare", font });
                  setPrepared(true);
                  setMessage("Recursos preparados para este caso.");
                })
              }
            />
          ) : stage === 1 && page && !advanced ? (
            page.columns.length ? (
              <>
                <div className="stage-utilities">
                  <DossierStrip
                    documents={page.documents}
                    activeDocId=""
                    onAddFiles={addFiles}
                    busy={busy}
                  />
                </div>
                <ColumnReview
                  plans={page.columns}
                  choices={policies}
                  omissions={omissions}
                  onUndoOmission={(id) => {
                    const remaining = { ...omissions };
                    delete remaining[id];
                    setOmissions(remaining);
                    setPoliciesChanged(true);
                    invalidate();
                  }}
                  onChange={(choices) => {
                    invalidate();
                    setPolicies(choices);
                    setPoliciesChanged(true);
                  }}
                  sheet={sheet}
                  onSheet={(next) => {
                    invalidate();
                    setSheet(next);
                  }}
                  busy={busy}
                  warnings={page.warnings}
                  onDetail={() =>
                    task(async () => {
                      if (policiesChanged) {
                        const r = await call({
                          op: "columns",
                          choices: policies,
                          omitBlocks: Object.keys(omissions),
                        });
                        setPage(r.page);
                        setPoliciesChanged(false);
                      }
                      invalidate();
                      setAdvanced(true);
                      title.current?.focus();
                    })
                  }
                  onApply={(choices, s) =>
                    task(() => prepareColumns(choices, s, omissions))
                  }
                />
              </>
            ) : (
              <>
                <div className="stage-utilities">
                  <DossierStrip
                    documents={page.documents}
                    activeDocId=""
                    onAddFiles={addFiles}
                    busy={busy}
                  />
                </div>
                <TextReview
                  key={numberVersion}
                  page={page}
                  onReview={review}
                  onDetail={() => setAdvanced(true)}
                  onFinish={() =>
                    task(async () => {
                      const r = await call({ op: "approve", readProse: true });
                      await showPrepared(
                        r.page!,
                        page.hasProse ? "" : (page.sheets[0] ?? ""),
                      );
                    })
                  }
                />
              </>
            )
          ) : stage === 1 && page ? (
            <DetailedReview
              page={page}
              busy={busy}
              readProse={readProse}
              setReadProse={setReadProse}
              onCommand={review}
              onAddFiles={addFiles}
              onBackToGuided={() => setAdvanced(false)}
              onApprove={() =>
                task(async () => {
                  const r = await call({ op: "approve", readProse });
                  const next = r.page!;
                  out(undefined);
                  setHidden(false);
                  setPage(next);
                  const chosenSheet = next.hasProse
                    ? ""
                    : (next.sheets[0] ?? "");
                  setSheet(chosenSheet);
                  setRange(chosenSheet ? "A1" : "1-" + next.total);
                  stageTo(2);
                })
              }
            />
          ) : (
            page && (
              <ResultStage
                page={page}
                fileName={fileName}
                sheet={sheet}
                setSheet={setSheet}
                range={range}
                setRange={setRange}
                hidden={hidden}
                setHidden={setHidden}
                output={output}
                advanced={advanced}
                policies={policies}
                busy={busy}
                copyVersion={copyVersion}
                mapCount={mapCount}
                numeric={numeric}
                restore={restore}
                setRestore={setRestore}
                fontUrl={font}
                previewHeading={previewHeading}
                onBack={() => {
                  invalidate();
                  stageTo(1);
                  setRestore(false);
                }}
                onInvalidate={invalidate}
                onValidate={validateSelection}
                onCall={call}
                onTask={task}
                onDownload={download}
                onMessage={setMessage}
                onSyncMap={(count, hasNum) => {
                  setCopyVersion((v) => v + 1);
                  setMapCount(count);
                  setNumeric(hasNum);
                }}
              />
            )
          )}
        </fieldset>
      </main>
      <footer>
        <span>
          <strong>Pliego</strong> · Espacio de trabajo local en navegador
        </span>
        <span>Sin telemetría · Cifrado local AES-GCM · CSP estricto</span>
      </footer>
    </>
  );
}

const root = document.getElementById("root")!;
root.spellcheck = false;
root.setAttribute("autocomplete", "off");
createRoot(root).render(<App />);
