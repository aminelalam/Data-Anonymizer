import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_TTL_DAYS,
  deleteMap,
  exportEncryptedMap,
  formatRemainingTtl,
  importEncryptedMap,
  listMapEntries,
  mapTitle,
  purgeAllMaps,
  saveMap,
  unlockMap,
  type MapEntry,
} from "../local-maps";
import {
  isInteger,
  restoreResponse,
  type ResponsePair,
} from "../core/response-map";
import {
  IconChevronDown,
  IconDownload,
  IconKey,
  IconLock,
  IconUnlock,
  IconUploadDoc,
} from "./Icons";
import { RestoreWorkspace } from "./RestoreWorkspace";

export { RestoreWorkspace as ResponseReview };

function failure(e: unknown) {
  return e instanceof Error
    ? e.message
    : "No se pudo completar la operación local.";
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function MapTable({ pairs }: { pairs: ResponsePair[] }) {
  const [offset, move] = useState(0);
  const visiblePairs = pairs
    .filter(([k]) => k !== "__SCALED_COLS__")
    .map(([k, v]): ResponsePair =>
      k === "__SCALE_FACTOR__"
        ? [`×${v}`, "Factor proporcional secreto"]
        : [k, v],
    );
  return (
    <details className="disclosure-card">
      <summary>Ver tabla de equivalencias ({visiblePairs.length})</summary>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Valor original</th>
              <th>Valor en el chat</th>
            </tr>
          </thead>
          <tbody>
            {visiblePairs
              .slice(offset, offset + 25)
              .map(([shared, original]) => (
                <tr key={shared + "::" + original}>
                  <td>{original}</td>
                  <td className="mono">{shared}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {visiblePairs.length > 25 && (
        <div className="bar tabular">
          <button
            type="button"
            className="btn-sm"
            disabled={!offset}
            onClick={() => move(offset - 25)}
          >
            Anteriores
          </button>
          <span>
            {offset + 1}–{Math.min(offset + 25, visiblePairs.length)} de{" "}
            {visiblePairs.length}
          </span>
          <button
            type="button"
            className="btn-sm"
            disabled={offset + 25 >= visiblePairs.length}
            onClick={() => move(offset + 25)}
          >
            Siguientes
          </button>
        </div>
      )}
    </details>
  );
}

export function SaveSelectionMap({
  read,
  defaultLabel = "",
}: {
  read: () => Promise<ResponsePair[]>;
  defaultLabel?: string;
}) {
  const [pairs, setPairs] = useState<ResponsePair[]>(),
    [password, setPassword] = useState(""),
    [label, setLabel] = useState(defaultLabel.replace(/\.[^.]+$/, "")),
    [ttlDays, setTtlDays] = useState<number | null>(DEFAULT_TTL_DAYS);
  const [busy, wait] = useState(false),
    [message, say] = useState(""),
    [savedId, setSavedId] = useState<string>();
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  return (
    <div className="saved-maps">
      {!pairs ? (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            wait(true);
            try {
              setPairs(await read());
            } catch (e) {
              say(failure(e));
            } finally {
              wait(false);
            }
          }}
        >
          <IconKey size={15} />
          <span>Guardar mapa de esta selección</span>
        </button>
      ) : (
        <div className="saved-maps-card">
          <h3>Guardar clave de equivalencias (mapa) para otra sesión</h3>
          <p>
            Esta clave cifra las equivalencias <code>[ETIQUETA] ↔ dato real</code>{" "}
            en la bóveda local del navegador con AES-GCM de 256 bits para
            restaurar otro día. También puedes descargar una copia portátil{" "}
            <code>.pliegomap</code>.
          </p>
          <MapTable pairs={pairs} />
          {!savedId ? (
            <div className="map-form">
              <label>
                Referencia del mapa (opcional)
                <input
                  type="text"
                  maxLength={80}
                  placeholder="Por ejemplo, Nóminas Q4"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                />
                <small>
                  Opcional y sin cifrar para reconocer el mapa; déjalo vacío si
                  el nombre incluye datos sensibles.
                </small>
              </label>
              <label>
                Contraseña del nuevo mapa
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={10}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <small>
                  Al menos 10 caracteres. Necesitarás esta contraseña para
                  abrirlo.
                </small>
              </label>
              <label>
                Caducidad en este navegador
                <span className="select-wrap">
                  <select
                    value={ttlDays === null ? "none" : String(ttlDays)}
                    onChange={(e) =>
                      setTtlDays(
                        e.target.value === "none"
                          ? null
                          : Number(e.target.value),
                      )
                    }
                  >
                    <option value="7">7 días (recomendado)</option>
                    <option value="3">3 días</option>
                    <option value="1">1 día</option>
                    <option value="none">Sin caducidad automática</option>
                  </select>
                  <IconChevronDown size={15} className="select-chevron" />
                </span>
                <small>
                  {ttlDays
                    ? `Se borrará automáticamente pasados ${ttlDays === 1 ? "1 día" : `${ttlDays} días`}.`
                    : "Permanecerá guardado hasta que lo elimines manualmente."}
                </small>
              </label>
              <button
                type="button"
                className="primary"
                disabled={busy || !password}
                onClick={async () => {
                  wait(true);
                  say("");
                  const controller = new AbortController();
                  active.current = controller;
                  try {
                    const id = await saveMap(
                      pairs,
                      password,
                      controller.signal,
                      label,
                      ttlDays,
                    );
                    if (!controller.signal.aborted) {
                      setSavedId(id);
                      setPassword("");
                      say(
                        "Mapa guardado · " +
                          mapTitle(id, label.trim() || undefined),
                      );
                    }
                  } catch (e) {
                    if (!controller.signal.aborted) say(failure(e));
                  } finally {
                    if (!controller.signal.aborted) wait(false);
                  }
                }}
              >
                <IconLock size={15} />
                <span>Guardar mapa cifrado</span>
              </button>
            </div>
          ) : (
            <div className="bar">
              <button
                type="button"
                className="primary"
                onClick={async () => {
                  try {
                    const json = await exportEncryptedMap(savedId);
                    triggerDownload(
                      new Blob([json], {
                        type: "application/json;charset=utf-8",
                      }),
                      (label.trim().replace(/[^\w.-]+/g, "_") || "mapa") +
                        ".pliegomap",
                    );
                  } catch (e) {
                    say(failure(e));
                  }
                }}
              >
                <IconDownload size={15} />
                <span>Descargar copia cifrada (.pliegomap)</span>
              </button>
            </div>
          )}
        </div>
      )}
      {message && (
        <p role="status" className="status-msg">
          {message}
        </p>
      )}
    </div>
  );
}

export function MapLibrary({
  inline = false,
  fontUrl,
  defaultRestoreTab = "text",
}: {
  inline?: boolean;
  fontUrl?: string;
  defaultRestoreTab?: "text" | "file";
}) {
  const [open, setOpen] = useState(inline),
    [entries, setEntries] = useState<MapEntry[]>([]),
    [id, select] = useState("");
  const [password, setPassword] = useState(""),
    [pairs, setPairs] = useState<ResponsePair[]>(),
    [removing, remove] = useState(false),
    [removingAll, setRemovingAll] = useState(false);
  const [message, say] = useState(""),
    [busy, wait] = useState(false);
  const importInput = useRef<HTMLInputElement>(null);

  function reset() {
    setPairs(undefined);
    setPassword("");
    remove(false);
    setRemovingAll(false);
    say("");
  }

  async function refresh(preferId?: string) {
    const all = await listMapEntries();
    setEntries(all);
    select(
      preferId && all.some((e) => e.id === preferId)
        ? preferId
        : (all[0]?.id ?? ""),
    );
  }

  useEffect(() => {
    if (inline) void run(() => refresh());
  }, [inline]);

  async function run(work: () => Promise<void>) {
    wait(true);
    say("");
    try {
      await work();
    } catch (e) {
      say(failure(e));
    } finally {
      wait(false);
    }
  }

  const activeEntry = entries.find((e) => e.id === id);
  const remainingTtl = formatRemainingTtl(activeEntry?.expiresAt);

  return (
    <div className="saved-maps">
      {!inline && (
        <button
          type="button"
          disabled={busy}
          aria-expanded={open}
          onClick={() => {
            reset();
            setOpen(!open);
            if (!open) void run(() => refresh());
          }}
        >
          <IconKey size={15} />
          <span>
            {open ? "Cerrar mapas guardados" : "Abrir un mapa guardado"}
          </span>
        </button>
      )}
      {open && (
        <fieldset className="work" disabled={busy}>
          <input
            ref={importInput}
            type="file"
            hidden
            aria-label="Importar archivo de mapa cifrado"
            accept=".pliegomap,.json"
            onChange={(e) => {
              const chosen = e.target.files?.[0];
              e.target.value = "";
              if (!chosen) return;
              void run(async () => {
                const importedId = await importEncryptedMap(
                  await chosen.text(),
                );
                reset();
                await refresh(importedId);
                say(
                  "Mapa cifrado importado. Introduce su contraseña para abrirlo.",
                );
              });
            }}
          />
          {entries.length ? (
            <>
              <div className="bar">
                <button
                  type="button"
                  className="quiet btn-sm"
                  onClick={() => importInput.current?.click()}
                >
                  <IconUploadDoc size={15} />
                  <span>Importar copia (.pliegomap)</span>
                </button>
              </div>
              <label>
                Mapa de la consulta
                <span className="select-wrap">
                  <select
                    value={id}
                    onChange={(e) => {
                      reset();
                      select(e.target.value);
                    }}
                  >
                    {entries.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.title}
                      </option>
                    ))}
                  </select>
                  <IconChevronDown size={15} className="select-chevron" />
                </span>
              </label>
              {remainingTtl && <small>{remainingTtl}</small>}
              {pairs ? (
                <>
                  <MapTable pairs={pairs} />
                  <RestoreWorkspace
                    key={id}
                    defaultTab={defaultRestoreTab}
                    numeric={pairs.some(
                      ([s]) =>
                        isInteger(s) ||
                        s === "__SCALE_FACTOR__" ||
                        /^-?\d/.test(s),
                    )}
                    restore={async (value, numbers) =>
                      restoreResponse(value, new Map(pairs), numbers)
                    }
                    restoreFile={async (file, numbers) => {
                      const { restoreDocumentFile } = await import(
                        "../ooxml-rewrite"
                      );
                      return restoreDocumentFile(
                        file,
                        new Map(pairs),
                        numbers,
                        fontUrl,
                      );
                    }}
                  />
                  <button type="button" onClick={reset}>
                    <IconLock size={15} />
                    <span>Bloquear mapa</span>
                  </button>
                </>
              ) : (
                <div className="map-form">
                  <label>
                    Contraseña del mapa
                    <input
                      type="password"
                      autoComplete="off"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="primary"
                    disabled={!password}
                    onClick={() =>
                      run(async () => {
                        setPairs(await unlockMap(id, password));
                        setPassword("");
                      })
                    }
                  >
                    <IconUnlock size={15} />
                    <span>Abrir para restaurar</span>
                  </button>
                </div>
              )}
              <div className="bar">
                <button
                  type="button"
                  className="quiet btn-sm"
                  onClick={() =>
                    run(async () => {
                      const json = await exportEncryptedMap(id);
                      const slug =
                        activeEntry?.title
                          .split(" · ")[0]
                          ?.replace(/[^\w.-]+/g, "_") ||
                        "mapa-" + id.slice(0, 10);
                      triggerDownload(
                        new Blob([json], {
                          type: "application/json;charset=utf-8",
                        }),
                        slug + ".pliegomap",
                      );
                      say("Copia cifrada descargada.");
                    })
                  }
                >
                  <IconDownload size={14} />
                  <span>Exportar copia cifrada (.pliegomap)</span>
                </button>
                {removing ? (
                  <div className="delete-confirm-box">
                    <p>
                      Se eliminará este mapa del navegador. No podrás restaurar
                      etiquetas de esa consulta salvo que hayas descargado una
                      copia <code>.pliegomap</code>.
                    </p>
                    <div className="bar">
                      <button
                        type="button"
                        className="btn-danger btn-sm"
                        onClick={() =>
                          run(async () => {
                            await deleteMap(id);
                            reset();
                            await refresh();
                            say("Mapa eliminado.");
                          })
                        }
                      >
                        Confirmar eliminación
                      </button>
                      <button
                        type="button"
                        className="btn-sm"
                        onClick={() => remove(false)}
                      >
                        Cancelar eliminación
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="quiet btn-sm"
                    onClick={() => {
                      setRemovingAll(false);
                      remove(true);
                    }}
                  >
                    Eliminar este mapa
                  </button>
                )}
                {removingAll ? (
                  <div className="delete-confirm-box">
                    <p>
                      Se eliminarán todos los mapas guardados en este navegador
                      ({entries.length}). Esta acción no afecta a las copias{" "}
                      <code>.pliegomap</code> descargadas.
                    </p>
                    <div className="bar">
                      <button
                        type="button"
                        className="btn-danger btn-sm"
                        onClick={() =>
                          run(async () => {
                            const deleted = await purgeAllMaps();
                            reset();
                            await refresh();
                            say(
                              deleted === 1
                                ? "Se ha eliminado 1 mapa guardado."
                                : `Se han eliminado ${deleted} mapas guardados.`,
                            );
                          })
                        }
                      >
                        Confirmar borrado total
                      </button>
                      <button
                        type="button"
                        className="btn-sm"
                        onClick={() => setRemovingAll(false)}
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="quiet btn-sm"
                    onClick={() => {
                      remove(false);
                      setRemovingAll(true);
                    }}
                  >
                    Eliminar todos los mapas guardados
                  </button>
                )}
              </div>
            </>
          ) : (
            !busy && (
              <div className="empty-vault">
                <span className="drop-icon-wrap" aria-hidden="true">
                  <IconKey size={22} />
                </span>
                <p>Todavía no hay mapas guardados en este navegador.</p>
                <small>
                  Guarda una clave desde la pantalla de Resultado o importa un
                  archivo <code>.pliegomap</code> cifrado desde tu equipo.
                </small>
                <button
                  type="button"
                  className="primary"
                  onClick={() => importInput.current?.click()}
                >
                  <IconUploadDoc size={15} />
                  <span>Importar copia (.pliegomap)</span>
                </button>
              </div>
            )
          )}
        </fieldset>
      )}
      {message && (
        <p role="status" className="status-msg">
          {message}
        </p>
      )}
    </div>
  );
}
