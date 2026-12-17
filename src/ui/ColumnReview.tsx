import type { ReactNode } from "react";
import type { ColumnPlan, ColumnAction } from "../core/column-review";
import { labelExplanation } from "../core/column-review";
import { choicesForProfile } from "../core/profiles";
import {
  IconArrowRight,
  IconChevronDown,
  IconSliders,
  TokenizedText,
} from "./Icons";
import { LEVELS } from "./ImportStage";
import { letters } from "./SheetSelector";

function effect(p: ColumnPlan, action: ColumnAction) {
  const token = `[${p.category}_1]`;
  switch (action) {
    case "exact":
      return {
        after: p.sample,
        description:
          "Todo se copia tal cual, incluidos nombres, correos y códigos. Elígelo solo si quieres compartirlos.",
      };
    case "omit":
      return {
        after: "Vacía",
        description:
          p.category === "SECRETO"
            ? "Esta columna contiene credenciales. Sus celdas salen siempre en blanco."
            : "Las celdas salen en blanco. La fila y las demás columnas no se mueven.",
      };
    case "scale":
      return {
        after: p.scaledSample ?? p.sample,
        description: `Toda la columna se multiplica por un factor secreto común (×${p.scaleFactor ?? "?"}). La IA no ve los importes reales, pero las proporciones y las sumas siguen cuadrando. Se deshace al restaurar.`,
      };
    case "keep":
      return {
        after: p.keptSample,
        description:
          p.category === "IMPORTE"
            ? "La IA verá las cifras exactas."
            : "Se deja el valor. Si dentro hay un dato sensible reconocible, ese trozo sí se cambia.",
      };
    case "generalize":
      return {
        after: p.generalizedSample,
        description:
          p.category === "FECHA"
            ? "Solo se copia el año. El día y el mes no se podrán recuperar de la copia."
            : "La IA verá una franja de tamaño en lugar de la cifra. No podrá sumar ni restar.",
      };
    case "link":
      return {
        after: token,
        description: `Los nombres idénticos comparten etiqueta: si aparece dos veces, verás ${token} en ambas filas.`,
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
  tools,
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
  tools?: ReactNode;
}) {
  const sheets = [...new Set(plans.map((p) => p.sheet))];
  const sheetPlans = plans.filter((p) => p.sheet === sheet);
  const count = (...actions: ColumnAction[]) =>
    sheetPlans.filter((p) => actions.includes(choices[p.key]!)).length;
  const summary = (
    [
      [count("label", "link"), "con etiqueta", "con etiqueta"],
      [count("scale"), "escalada", "escaladas"],
      [count("generalize"), "en franjas", "en franjas"],
      [count("omit"), "vacía", "vacías"],
      [count("keep", "exact"), "sin cambios", "sin cambios"],
    ] as const
  )
    .filter(([n]) => n)
    .map(([n, one, many]) => `${n} ${n === 1 ? one : many}`)
    .join(" · ");
  const needsAttention = warnings.some((w) =>
    /oculta|fuera de cobertura|sin texto/i.test(w),
  );
  const omitted = Object.entries(omissions);

  return (
    <section className="guide">
      <div className="card flush">
        <div className="list-head">
          {sheets.length > 1 && (
            <label className="inline-field">
              Revisar hoja
              <span className="select">
                <select value={sheet} onChange={(e) => onSheet(e.target.value)}>
                  {sheets.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
                <IconChevronDown size={16} />
              </span>
            </label>
          )}
          <div className="presets">
            <span id="aplicar-nivel">Cambiar todas a la vez</span>
            <div
              className="switch compact"
              role="group"
              aria-labelledby="aplicar-nivel"
            >
              {LEVELS.map((level) => {
                const preset = choicesForProfile(plans, level.id);
                return (
                  <button
                    key={level.id}
                    type="button"
                    aria-pressed={plans.every(
                      (p) => preset[p.key] === choices[p.key],
                    )}
                    onClick={() => onChange(preset)}
                  >
                    {level.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="column-row column-labels" aria-hidden="true">
          <span>Columna</span>
          <span className="column-effect">
            <span>En tu documento</span>
            <span>Lo que verá la IA</span>
          </span>
          <span>Qué hacer</span>
        </div>

        {sheetPlans.map((p) => {
          const name = p.header || "Columna " + letters(p.column);
          const action = choices[p.key]!;
          const { after, description } = effect(p, action);
          const explain = action !== p.suggested || action === "exact";
          return (
            <div className="column-row column-choice" key={p.key}>
              <div className="column-name">
                <strong>{name}</strong>
                <small>
                  {letters(p.column)} · {p.count}{" "}
                  {p.count === 1 ? "valor" : "valores"}
                </small>
              </div>
              <div className="column-effect" id={"efecto-" + p.column}>
                <span className="before">
                  <small>En tu documento</small>
                  <span>{p.sample || "Sin valores"}</span>
                </span>
                <span className="after">
                  <small>Lo que verá la IA</small>
                  {action === "omit" ? (
                    <span className="blank">{after}</span>
                  ) : action === "scale" || action === "generalize" ? (
                    <span className="token">{after}</span>
                  ) : (
                    <span>
                      <TokenizedText text={after ?? ""} />
                    </span>
                  )}
                </span>
                <p className={explain ? "column-note" : "sr-only"}>
                  {description}
                </p>
              </div>
              <span className="select">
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
                    <option value="keep">Dejar, salvo datos sensibles</option>
                  )}
                  {p.category !== "SECRETO" && (
                    <option value="label">Cambiar por etiqueta</option>
                  )}
                  {["PERSONA", "CLIENTE"].includes(p.category) && (
                    <option value="link">Una etiqueta por nombre</option>
                  )}
                  {p.scalable && (
                    <option value="scale">Cambiar cifras en proporción</option>
                  )}
                  <option value="omit">Vaciar las celdas</option>
                  {p.generalization && (
                    <option value="generalize">{p.generalization}</option>
                  )}
                  {p.category !== "SECRETO" && (
                    <option value="exact">Dejar exactamente como está</option>
                  )}
                </select>
                <IconChevronDown size={16} />
              </span>
            </div>
          );
        })}
      </div>

      {needsAttention && (
        <p className="notice" role="note">
          Este libro tiene partes ocultas o que Pliego no puede leer. Míralas en
          «Qué partes se han leído».
        </p>
      )}

      <div className="tools">
        {omitted.length > 0 && (
          <details className="fold">
            <summary>
              Celdas que has vaciado individualmente ({omitted.length})
            </summary>
            <div className="fold-body">
              {omitted.map(([id, location]) => (
                <div key={id} className="row">
                  <span className="mono">{location}</span>
                  <button
                    type="button"
                    className="small"
                    onClick={() => onUndoOmission(id)}
                    aria-label={
                      "Volver a aplicar la opción de la columna en " + location
                    }
                  >
                    Deshacer
                  </button>
                </div>
              ))}
            </div>
          </details>
        )}
        {tools}
        <details className="fold">
          <summary>Qué partes se han leído ({warnings.length})</summary>
          <div className="fold-body">
            {warnings.map((w, i) => (
              <p key={i}>{w}</p>
            ))}
          </div>
        </details>
        <button type="button" className="quiet small" onClick={onDetail}>
          <IconSliders size={16} />
          <span>Revisar celda por celda</span>
        </button>
      </div>

      <div className="guide-submit">
        <span>
          {sheets.length > 1 && <strong>{sheet}: </strong>}
          {summary}
        </span>
        <button
          type="button"
          className="primary big"
          disabled={busy}
          onClick={() => onApply(choices, sheet)}
        >
          <span>Ver tabla preparada</span>
          <IconArrowRight size={17} />
        </button>
      </div>
    </section>
  );
}
