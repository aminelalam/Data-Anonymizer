import { useRef, useState } from "react";
import type { NumberOptions } from "../core/response-map";
import type { Command } from "../protocol";
import { IconChevronDown, IconHash } from "./Icons";

type Request = Extract<Command, { op: "numbers" }>;
export function NumberReview({
  query,
}: {
  query: (search: string, change?: Request["change"]) => Promise<NumberOptions>;
}) {
  const [open, setOpen] = useState(false),
    [data, setData] = useState<NumberOptions>();
  const [search, setSearch] = useState(""),
    [original, choose] = useState(""),
    [shared, setShared] = useState("");
  const [error, setError] = useState(""),
    [saving, setSaving] = useState(false);
  const request = useRef(0);
  async function refresh(filter: string, change?: Request["change"]) {
    const id = ++request.current;
    setError("");
    if (change) setSaving(true);
    try {
      const next = await query(filter, change);
      if (request.current === id) {
        setData(next);
        if (change) {
          choose("");
          setShared("");
        }
      }
    } catch (e) {
      if (id === request.current)
        setError(
          e instanceof Error ? e.message : "No se pudo revisar el mapa.",
        );
    } finally {
      if (change) setSaving(false);
    }
  }
  return (
    <section className="panel number-review">
      <div className="row">
        <button
          type="button"
          className="quiet btn-sm"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
            if (!open) void refresh(search);
          }}
        >
          <IconHash size={14} />
          <span>
            Cambiar números por otros
            {data?.pairs.length ? " (" + data.pairs.length + ")" : ""}
          </span>
          <IconChevronDown size={14} />
        </button>
        <small>
          Opcional · Altera sumas y requiere comprobar cifras calculadas al
          restaurar.
        </small>
      </div>
      {open && (
        <fieldset disabled={saving} className="work">
          <p>
            Elige una cifra del documento. Si cambias 5 por 60, la copia
            mostrará 60 en cada aparición que siga visible. Las columnas
            marcadas para conservar exactamente mantienen el original.
          </p>
          <label>
            Buscar número en el documento
            <input
              inputMode="decimal"
              placeholder="Ej. 1200 o 42,50"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                choose("");
                setShared("");
                void refresh(e.target.value);
              }}
            />
          </label>
          {data && (
            <>
              <p aria-live="polite" className="tabular">
                {data.total} valores distintos
                {data.total > 30
                  ? " · Se muestran los primeros 30. Afina la búsqueda para ver los demás."
                  : ""}
                .
              </p>
              {data.values.length > 0 && (
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Original</th>
                        <th>Apariciones</th>
                        <th>Para el chat</th>
                        <th>Acción</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.values.map((v) => {
                        const pair = data.pairs.find(
                          (p) => p.original === v.original,
                        );
                        return (
                          <tr key={v.original}>
                            <td className="mono">{v.original}</td>
                            <td className="tabular">{v.count}</td>
                            <td className="mono">
                              {pair?.shared ?? "Sin cambio"}
                            </td>
                            <td>
                              <button
                                type="button"
                                className="btn-sm"
                                aria-label={
                                  "Elegir sustituto para " + v.original
                                }
                                onClick={() => {
                                  choose(v.original);
                                  setShared(pair?.shared ?? "");
                                }}
                              >
                                Elegir sustituto
                              </button>
                              {pair && (
                                <button
                                  type="button"
                                  className="quiet btn-sm"
                                  aria-label={"Quitar cambio de " + v.original}
                                  onClick={() =>
                                    void refresh(search, {
                                      kind: "remove",
                                      original: v.original,
                                    })
                                  }
                                >
                                  Quitar
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {original && (
                <div className="map-form">
                  <label>
                    Número que verá el chat en lugar de {original}
                    <input
                      autoFocus
                      inputMode="numeric"
                      maxLength={15}
                      placeholder="Por ejemplo, 60"
                      value={shared}
                      onChange={(e) => setShared(e.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="primary"
                    disabled={!shared}
                    onClick={() =>
                      void refresh(search, { kind: "set", original, shared })
                    }
                  >
                    Aplicar equivalencia
                  </button>
                </div>
              )}
              {data.total > 0 && !search && (
                <button
                  type="button"
                  onClick={() => void refresh("", { kind: "auto" })}
                >
                  Asignar sustitutos a todas las cifras
                </button>
              )}
            </>
          )}
          {error && (
            <p role="alert" className="error-msg">
              {error}
            </p>
          )}
          <small>
            Se buscan enteros e importes con un separador decimal. Fechas con
            separadores, porcentajes y dígitos dentro de palabras quedan fuera.
            Las sumas de los sustitutos cambian de significado.
          </small>
        </fieldset>
      )}
    </section>
  );
}
