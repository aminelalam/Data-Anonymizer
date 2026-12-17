import { useEffect, useRef, useState } from "react";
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
  IconLock,
  PliegoMark,
} from "./ui/Icons";
import { ImportStage } from "./ui/ImportStage";
import { MapLibrary } from "./ui/MapLibrary";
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
const steps = ["Documento", "Revisión", "Copia lista"];
const MAX_FILE = 25 * 1024 * 1024;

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
  const [mode, setMode] = useState<"hide" | "restore">("hide");
  const [source, setSource] = useState<"file" | "text">("file");
  const [paste, setPaste] = useState("");
  const [dict, setDict] = useState("");
  const [profile, setProfile] = useState<ObfuscationProfile>("medio");
  const [direct, setDirect] = useState(false);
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
    failed,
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
    if (output !== undefined)
      previewHeading.current?.focus({ preventScroll: true });
  }, [output]);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
    if (stage > 0) title.current?.focus();
  }, [stage, advanced]);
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
        const parts = s.split("|").map((x) => x.trim());
        const [category, ...aliases] =
          parts.length === 1 ? ["DATO", ...parts] : parts;
        if (!category || !aliases.length || aliases.some((a) => !a))
          throw Error(
            "En los nombres que siempre hay que ocultar, escribe uno por línea o usa TIPO|nombre|alias.",
          );
        return { category, aliases };
      });
  }

  function tooBig(files: File[]) {
    const big = files.find((f) => f.size > MAX_FILE);
    if (big)
      setMessage(
        `«${big.name}» pesa demasiado: el límite es de 25 MB por archivo.`,
        true,
      );
    return !!big;
  }

  function load(input: File | File[] | string, terms = dict) {
    const files = Array.isArray(input) ? input : typeof input === "string" ? [] : [input];
    if (tooBig(files)) return;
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
    if (tooBig(files)) return;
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

      setMessage(
        "Datos ocultos sin revisión previa. Comprueba abajo lo que verá la IA antes de compartirlo.",
      );
    });
  }

  function addFiles(files: File[]) {
    if (tooBig(files)) return;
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
        "Esta hoja no tiene valores visibles. Elige otra, o indica un rango e incluye el contenido oculto.",
        true,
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

  const restoring = stage === 0 && mode === "restore";
  const heading = restoring
    ? "Recupera los datos reales"
    : [
        "Usa la IA sin enseñar tus datos",
        "Revisa lo que verá la IA",
        output === undefined ? "Elige qué vas a compartir" : "Tu copia está lista",
      ][stage];
  const intro = restoring
    ? "Cuando la IA te responda, Pliego cambia cada etiqueta por el nombre o la cifra de verdad."
    : [
        "Pliego tapa nombres, cuentas y otros datos sensibles antes de que compartas un documento. Cuando la IA te contesta, los vuelve a poner.",
        advanced
          ? "Decide dato a dato y aprueba cuando no quede nada pendiente."
          : page?.columns.length
            ? "Cada columna ya tiene una propuesta. Cambia solo las que quieras."
            : "Lee el texto antes de compartirlo.",
        "",
      ][stage];

  const numberTool = (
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
  );

  return (
    <>
      <a className="skip-link" href="#contenido-principal">
        Ir al contenido principal
      </a>
      <header className="topbar">
        <div className="topbar-in">
          <a
            className="logo"
            href="./"
            onClick={(e) => {
              e.preventDefault();
              if (stage || busy) return;
              close();
              setMode("hide");
            }}
          >
            <PliegoMark size={30} />
            <span>Pliego</span>
          </a>
          {stage === 0 ? (
            <nav className="switch" aria-label="Qué quieres hacer">
              <button
                type="button"
                disabled={busy}
                aria-pressed={mode === "hide"}
                onClick={() => {
                  setMessage("");
                  setMode("hide");
                }}
              >
                Ocultar datos
              </button>
              <button
                type="button"
                disabled={busy}
                aria-pressed={mode === "restore"}
                onClick={() => {
                  setMessage("");
                  setMode("restore");
                }}
              >
                Restaurar datos
              </button>
            </nav>
          ) : (
            <ol className="steps" aria-label="Progreso del caso">
              {steps.map((s, i) => (
                <li
                  key={s}
                  aria-current={stage === i ? "step" : undefined}
                  className={stage > i ? "done" : ""}
                >
                  <span aria-hidden="true">
                    {stage > i ? <IconCheck size={13} /> : i + 1}
                  </span>
                  {s}
                </li>
              ))}
            </ol>
          )}
          <div className="topbar-end">
            {stage > 0 || busy || prepared ? (
              <button type="button" onClick={close} className="quiet small">
                <IconClose size={15} />
                <span>{busy ? "Cancelar" : "Cerrar caso"}</span>
              </button>
            ) : (
              <span
                className="local"
                title="La lectura, la búsqueda de datos y el cifrado ocurren en este navegador. El documento no se envía a ningún servidor."
              >
                <IconLock size={15} />
                <span>Nada sale de tu equipo</span>
              </span>
            )}
          </div>
        </div>
      </header>

      {busy && (
        <div className="working" role="status" aria-live="polite">
          <span className="spinner" aria-hidden="true" />
          <span>{progress || "Trabajando en tu equipo"}</span>
        </div>
      )}

      <main id="contenido-principal">
        <div className={"title" + (stage === 0 && !restoring ? " hero" : "")}>
          <div>
            <h1 ref={title} tabIndex={-1}>
              {heading}
            </h1>
            {intro && <p>{intro}</p>}
          </div>
          {stage === 0 && !restoring && (
            <figure className="specimen">
              <div>
                <figcaption>Tu documento</figcaption>
                <p>Ana Ruiz Vega, con DNI 12345678Z, debe 42.500,50 €.</p>
              </div>
              <div>
                <figcaption>Lo que lee la IA</figcaption>
                <p>
                  <span className="token">[PERSONA_1]</span>, con DNI{" "}
                  <span className="token">[DNI_1]</span>, debe{" "}
                  <span className="token">32.215,38 €</span>.
                </p>
              </div>
            </figure>
          )}
        </div>

        {message && !issue && !busy && (
          <div
            className={"notice" + (failed ? "" : " good")}
            role="status"
            ref={noticeRef}
            tabIndex={-1}
          >
            {message}
          </div>
        )}

        <fieldset
          disabled={busy}
          className="work stage-enter"
          key={restoring ? "restore" : stage}
        >
          {issue && (
            <section className="card conflict">
              <div className="conflict-head">
                <IconAlert size={22} />
                <h2 tabIndex={-1} ref={issueHeading}>
                  Hace falta revisar {issue.location}
                </h2>
              </div>
              <p>
                {message} Hasta que lo resuelvas no se puede copiar ni
                descargar.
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
              <div className="row start">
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
          {restoring ? (
            <MapLibrary fontUrl={font} />
          ) : stage === 0 ? (
            <ImportStage
              source={source}
              setSource={setSource}
              paste={paste}
              setPaste={setPaste}
              dict={dict}
              setDict={setDict}
              profile={profile}
              onProfileChange={handleProfileChange}
              direct={direct}
              setDirect={setDirect}
              nerMode={nerMode}
              setNerMode={setNerMode}
              enableOcr={enableOcr}
              setEnableOcr={setEnableOcr}
              busy={busy}
              prepared={prepared}
              onLoad={load}
              onQuickLoad={quickLoad}
              onPrepare={() =>
                task(async () => {
                  await call({ op: "prepare", font });
                  setPrepared(true);
                  setMessage("Listo. Ya puedes desconectar la red.");
                })
              }
            />
          ) : stage === 1 && page && !advanced ? (
            <>
              <DossierStrip
                documents={page.documents}
                activeDocId=""
                onAddFiles={addFiles}
                busy={busy}
              />
              {page.columns.length ? (
                <ColumnReview
                  tools={numberTool}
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
                    })
                  }
                  onApply={(choices, s) =>
                    task(() => prepareColumns(choices, s, omissions))
                  }
                />
              ) : (
                <TextReview
                  version={numberVersion}
                  tools={numberTool}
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
              )}
            </>
          ) : stage === 1 && page ? (
            <DetailedReview
              tools={numberTool}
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
          Pliego trabaja entero en tu navegador. No hay analítica y tus
          documentos no se envían a ningún sitio.
        </span>
        <a href="./LICENCIAS.txt">Licencias</a>
      </footer>
    </>
  );
}

const root = document.getElementById("root")!;
root.spellcheck = false;
root.setAttribute("autocomplete", "off");
createRoot(root).render(<App />);
