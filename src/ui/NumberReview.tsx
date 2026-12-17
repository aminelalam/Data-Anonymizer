import { useRef, useState } from "react";
import type { NumberOptions } from "../core/response-map";
import type { Command } from "../protocol";
import { IconChevronDown } from "./Icons";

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
    <section className="fold number-review">
      <div className="row">
        <button
          type="button"
          className="fold-toggle"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
            if (!open) void refresh(search);
          }}
        >
          <IconChevronDown size={16} />
          <span>
            Cambiar números por otros
            {data?.pairs.length ? " (" + data.pairs.length + ")" : ""}
          </span>
        </button>
      </div>
      {open && (
        <fieldset disabled={saving} className="work fold-body">
          <p>
            Si cambias 5 por 60, la IA verá 60 en todos los sitios donde siga
            visible un 5. Las sumas dejarán de cuadrar, y las columnas que dejas
            exactamente como están no cambian.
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
              <p aria-live="polite" className="hint">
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
                            <td className="num">{v.count}</td>
                            <td className="mono">
                              {pair?.shared ?? "Sin cambio"}
                            </td>
                            <td>
                              <button
                                type="button"
                                className="small"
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
                                  className="quiet small"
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
                <div className="fields">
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
            <p role="alert" className="status bad">
              {error}
            </p>
          )}
          <small>
            Se buscan enteros e importes con decimales. Quedan fuera las fechas,
            los porcentajes y los dígitos dentro de palabras.
          </small>
        </fieldset>
      )}
    </section>
  );
}
