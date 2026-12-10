import type { ColumnPlan, ColumnAction } from "../core/column-review";
import { labelExplanation } from "../core/column-review";
import {
  IconArrowRight,
  IconChevronDown,
  IconSliders,
  TokenizedText,
} from "./Icons";
import { letters } from "./SheetSelector";

function actionBadge(action: ColumnAction): { label: string; tone: string } {
  switch (action) {
    case "label":
      return { label: "Etiqueta", tone: "label" };
    case "link":
      return { label: "Vinculada", tone: "label" };
    case "scale":
      return { label: "Escalada", tone: "scale" };
    case "omit":
      return { label: "Oculta", tone: "omit" };
    case "generalize":
      return { label: "Franja", tone: "generalize" };
    case "exact":
      return { label: "Exacta", tone: "generalize" };
    case "keep":
      return { label: "Conservada", tone: "keep" };
  }
}

function effect(p: ColumnPlan, action: ColumnAction) {
  const token = `[${p.category}_1]`;
  switch (action) {
    case "exact":
      return {
        after: p.sample,
        description:
          "Cada valor visible se copiará tal cual, incluidos nombres, correos, códigos, espacios y ceros iniciales. Elige esta opción si quieres compartirlos.",
      };
    case "omit":
      return {
        after: "Celda vacía",
        description:
          p.category === "SECRETO"
            ? "Esta columna contiene credenciales. Sus valores se dejan en blanco para la copia y las descargas."
            : p.category === "IMPORTE"
              ? "Los precios y presupuestos pueden ser confidenciales. Déjalos en blanco si la consulta se puede resolver sin ellos."
              : "La celda quedará vacía. La fila y las demás columnas conservarán su posición.",
      };
    case "scale":
      return {
        after: p.scaledSample ?? p.sample,
        description: `Multiplica toda la columna por un factor secreto común (×${p.scaleFactor ?? "?"}) para ocultar importes exactos manteniendo proporciones, porcentajes, rankings y sumas. Reversible al restaurar.`,
      };
    case "keep":
      return {
        after: p.keptSample,
        description:
          p.category === "IMPORTE"
            ? "La IA podrá leer las cifras exactas y calcular diferencias. Los identificadores detectados dentro de la columna se sustituyen."
            : "Se conserva el valor original por defecto (solo se sustituyen patrones confidenciales detectados).",
      };
    case "generalize":
      return {
        after: p.generalizedSample,
        description:
          p.category === "FECHA"
            ? "Solo se copiará el año. El día y el mes se perderán en la copia."
            : "Podrás distinguir tres tamaños de importe. Para calcular sumas o diferencias exactas se necesita la cifra original.",
      };
    case "link":
      return {
        after: token,
        description: `Confirmas que los nombres idénticos pertenecen a la misma entidad. Si aparece dos veces, verás ${token} en ambas filas.`,
      };
    case "label":
      return { after: token, description: labelExplanation(p.category) };
  }
}

export function ColumnReview({
  plans,
  choices,
  omissions,
  onUndoOmission,
  onChange,
  warnings,
  sheet,
  onSheet,
  busy,
  onApply,
  onDetail,
}: {
  choices: Record<string, ColumnAction>;
  omissions: Record<string, string>;
  onUndoOmission: (id: string) => void;
  onChange: (choices: Record<string, ColumnAction>) => void;
  plans: ColumnPlan[];
  warnings: string[];
  sheet: string;
  onSheet: (sheet: string) => void;
  busy: boolean;
  onApply: (actions: Record<string, ColumnAction>, sheet: string) => void;
  onDetail: () => void;
}) {
  const sheets = [...new Set(plans.map((p) => p.sheet))];
  const sheetPlans = plans.filter((p) => p.sheet === sheet);
  const labeledCount = sheetPlans.filter((p) =>
    ["label", "link"].includes(choices[p.key]!),
  ).length;
  const scaledCount = sheetPlans.filter(
    (p) => choices[p.key] === "scale",
  ).length;
  const keptCount = sheetPlans.filter((p) =>
    ["keep", "exact", "generalize"].includes(choices[p.key]!),
  ).length;
  const omittedCount = sheetPlans.filter(
    (p) => choices[p.key] === "omit",
  ).length;
  const hasCoverageRisk = warnings.some((w) =>
    /oculta|fuera de cobertura|sin texto/i.test(w),
  );

  return (
    <section className="panel guide">
      <div className="panel-head">
        <div>
          <h2>¿Qué necesita ver la IA?</h2>
          <p>
            Cada columna tiene una propuesta. Compara el original con el ejemplo
            de copia y cambia solo lo que necesites para tu consulta. El número
            definitivo de cada etiqueta aparecerá en la tabla preparada.
          </p>
        </div>
        <div className="panel-head-actions">
          <button type="button" className="quiet" onClick={onDetail}>
            <IconSliders size={15} />
            <span>Revisar celda por celda</span>
          </button>
        </div>
      </div>

      {hasCoverageRisk && (
        <div className="notice" role="note">
          Este libro contiene hojas, filas, objetos o metadatos que requieren
          atención. Revisa el detalle de cobertura abajo.
        </div>
      )}

      {Object.keys(omissions).length > 0 && (
        <details className="disclosure-card">
          <summary>
            Celdas que has vaciado individualmente (
            {Object.keys(omissions).length})
          </summary>
          {Object.entries(omissions).map(([id, location]) => (
            <p key={id} className="bar">
              <span className="mono">{location}</span>
              <button
                type="button"
                className="btn-sm"
                onClick={() => onUndoOmission(id)}
                aria-label={
                  "Volver a aplicar la opción de la columna en " + location
                }
              >
                Usar la opción de la columna
              </button>
            </p>
          ))}
        </details>
      )}

      {sheets.length > 1 && (
        <div className="sheet-picker">
          <label>
            Revisar hoja
            <span className="select-wrap">
              <select value={sheet} onChange={(e) => onSheet(e.target.value)}>
                {sheets.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <IconChevronDown size={15} className="select-chevron" />
            </span>
          </label>
        </div>
      )}

      <div className="columns-list">
        {sheetPlans.map((p) => {
          const name = p.header || "Columna " + letters(p.column);
          const action = choices[p.key]!;
          const { after, description } = effect(p, action);
          const badge = actionBadge(action);
          return (
            <div className="column-choice" key={p.key}>
              <div className="column-meta">
                <div className="column-title-row">
                  <strong>{name}</strong>
                  <span className="col-coord">Col. {letters(p.column)}</span>
                  <span className={`action-tag action-tag--${badge.tone}`}>
                    {badge.label}
                  </span>
                </div>
                <small className="tabular">
                  {p.count} {p.count === 1 ? "valor" : "valores"} · columna{" "}
                  {letters(p.column)}
                </small>
              </div>
              <label>
                En la copia
                <span className="select-wrap">
                  <select
                    aria-label={"Acción para " + name}
                    aria-describedby={"efecto-" + p.column}
                    value={action}
                    onChange={(e) =>
                      onChange({
                        ...choices,
                        [p.key]: e.target.value as ColumnAction,
                      })
                    }
                  >
                    {p.category !== "SECRETO" && (
                      <option value="keep">
                        Conservar valor (solo sustituye patrones detectados)
                      </option>
                    )}
                    {p.category !== "SECRETO" && (
                      <option value="label">
                        Sustituir por etiqueta ([{p.category}_1])
                      </option>
                    )}
                    {["PERSONA", "CLIENTE"].includes(p.category) && (
                      <option value="link">
                        Usar la misma etiqueta ([{p.category}_1]) para nombres
                        idénticos
                      </option>
                    )}
                    {p.scalable && (
                      <option value="scale">
                        Escalar cifras proporcionalmente (mantener ratios y
                        sumas)
                      </option>
                    )}
                    <option value="omit">Ocultar / vaciar las celdas</option>
                    {p.generalization && (
                      <option value="generalize">{p.generalization}</option>
                    )}
                    {p.category !== "SECRETO" && (
                      <option value="exact">
                        Conservar exactamente como está
                      </option>
                    )}
                  </select>
                  <IconChevronDown size={15} className="select-chevron" />
                </span>
              </label>
              <div className="choice-effect" id={"efecto-" + p.column}>
                {p.sample && (
                  <div className="comparison">
                    <div className="comparison-side">
                      <small>Original local</small>
                      <span className="comparison-value">{p.sample}</span>
                    </div>
                    <span className="comparison-arrow" aria-hidden="true">
                      <IconArrowRight size={15} />
                    </span>
                    <div className="comparison-side">
                      <small>Ejemplo de copia</small>
                      <strong className="comparison-value">
                        {action === "omit" ? (
                          <span className="empty-cell-pill">{after}</span>
                        ) : action === "scale" ? (
                          <span className="scaled-value-pill">{after}</span>
                        ) : (
                          <TokenizedText text={after ?? ""} />
                        )}
                      </strong>
                    </div>
                  </div>
                )}
                <p>{description}</p>
              </div>
            </div>
          );
        })}
      </div>

      <p className="guide-note">
        Al conservar texto, comprueba los nombres y los detalles que puedan
        identificar al cliente. Verás el resultado antes de copiar.
      </p>
      {sheets.length > 1 && (
        <p className="guide-note">
          Se aplicarán las opciones de las {sheets.length} hojas. La vista
          previa muestra la hoja elegida.
        </p>
      )}
      <details className="disclosure-card">
        <summary>Qué partes se han leído ({warnings.length})</summary>
        {warnings.map((w, i) => (
          <p key={i}>{w}</p>
        ))}
      </details>

      <div className="guide-submit">
        <span>
          {sheetPlans.length} columnas: {labeledCount} etiquetadas ·{" "}
          {scaledCount > 0 ? `${scaledCount} escaladas · ` : ""}
          {keptCount} conservadas · {omittedCount} vaciadas.
        </span>
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={() => onApply(choices, sheet)}
        >
          <span>{busy ? "Preparando la tabla…" : "Ver tabla preparada"}</span>
          {!busy && <IconArrowRight size={15} />}
        </button>
      </div>
    </section>
  );
}
