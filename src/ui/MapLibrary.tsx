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
      k === "__SCALE_FACTOR__" ? [`×${v}`, "Factor secreto de los importes"] : [k, v],
    );
  return (
    <details className="fold">
      <summary>Ver tabla de equivalencias ({visiblePairs.length})</summary>
      <div className="fold-body">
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
          <div className="pager">
            <button
              type="button"
              className="small"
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
              className="small"
              disabled={offset + 25 >= visiblePairs.length}
              onClick={() => move(offset + 25)}
            >
              Siguientes
            </button>
          </div>
        )}
      </div>
    </details>
  );
}

/** Guarda cifradas las equivalencias de la copia que se acaba de preparar. */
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

  async function save() {
    wait(true);
    say("");
    const controller = new AbortController();
    active.current = controller;
    try {
      const id = await saveMap(
        pairs!,
        password,
        controller.signal,
        label,
        ttlDays,
      );
      if (!controller.signal.aborted) {
        setSavedId(id);
        setPassword("");
        say("Mapa guardado · " + mapTitle(id, label.trim() || undefined));
      }
    } catch (e) {
      if (!controller.signal.aborted) say(failure(e));
    } finally {
      if (!controller.signal.aborted) wait(false);
    }
  }

  return (
    <div className="saved-maps">
      {!pairs ? (
        <button
          type="button"
          className="big wide"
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
          <IconKey size={17} />
          <span>Guardar el mapa</span>
        </button>
      ) : !savedId ? (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label>
            Contraseña del nuevo mapa
            <input
              type="password"
              autoComplete="new-password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <small>
              Al menos 10 caracteres. Si la pierdes, nadie podrá abrir el mapa.
            </small>
          </label>
          <label>
            Nombre para reconocerlo (opcional)
            <input
              type="text"
              maxLength={80}
              placeholder="Nóminas del cuarto trimestre"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
            <small>El nombre no se cifra: no pongas datos sensibles.</small>
          </label>
          <label>
            Cuánto tiempo guardarlo en este navegador
            <span className="select">
              <select
                value={ttlDays === null ? "none" : String(ttlDays)}
                onChange={(e) =>
                  setTtlDays(
                    e.target.value === "none" ? null : Number(e.target.value),
                  )
                }
              >
                <option value="7">7 días (recomendado)</option>
                <option value="3">3 días</option>
                <option value="1">1 día</option>
                <option value="none">Hasta que lo elimine</option>
              </select>
              <IconChevronDown size={16} />
            </span>
          </label>
          <button
            type="submit"
            className="primary"
            disabled={busy || !password}
          >
            <IconLock size={16} />
            <span>Guardar mapa cifrado</span>
          </button>
          <MapTable pairs={pairs} />
        </form>
      ) : (
        <button
          type="button"
          className="wide"
          onClick={async () => {
            try {
              const json = await exportEncryptedMap(savedId);
              triggerDownload(
                new Blob([json], { type: "application/json;charset=utf-8" }),
                (label.trim().replace(/[^\w.-]+/g, "_") || "mapa") +
                  ".pliegomap",
              );
            } catch (e) {
              say(failure(e));
            }
          }}
        >
          <IconDownload size={16} />
          <span>Descargar copia cifrada (.pliegomap)</span>
        </button>
      )}
      {message && (
        <p role="status" className="status">
          {message}
        </p>
      )}
    </div>
  );
}

/** Pantalla de restaurar: abre un mapa guardado y devuelve los datos. */
export function MapLibrary({ fontUrl }: { fontUrl?: string }) {
  const [entries, setEntries] = useState<MapEntry[]>([]),
    [loaded, setLoaded] = useState(false),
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
    setLoaded(true);
    select(
      preferId && all.some((e) => e.id === preferId)
        ? preferId
        : (all[0]?.id ?? ""),
    );
  }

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

  useEffect(() => {
    void run(() => refresh());
  }, []);

  const activeEntry = entries.find((e) => e.id === id);
  const remainingTtl = formatRemainingTtl(activeEntry?.expiresAt);

  const importButton = (primary: boolean) => (
    <button
      type="button"
      className={primary ? "primary big" : "small"}
      onClick={() => importInput.current?.click()}
    >
      <IconUploadDoc size={17} />
      <span>Importar mapa (.pliegomap)</span>
    </button>
  );

  return (
    <fieldset className="saved-maps restore-flow" disabled={busy}>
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
            const importedId = await importEncryptedMap(await chosen.text());
            reset();
            await refresh(importedId);
            say("Mapa importado. Escribe su contraseña para abrirlo.");
          });
        }}
      />

      {!entries.length ? (
        loaded && (
          <section className="card empty">
            <span className="drop-icon" aria-hidden="true">
              <IconKey size={28} />
            </span>
            <h2>Hace falta el mapa de esa consulta</h2>
            <p>Todavía no hay mapas guardados en este navegador.</p>
            <p>
              Se guardan al terminar de ocultar un documento. Si tienes el tuyo
              en un archivo, impórtalo.
            </p>
            {importButton(true)}
          </section>
        )
      ) : pairs ? (
        <section className="card">
          <div className="row">
            <div>
              <h2>Añade la respuesta de la IA</h2>
              <p>Mapa abierto: {activeEntry?.title}</p>
            </div>
            <button type="button" className="quiet small" onClick={reset}>
              <IconLock size={15} />
              <span>Cerrar el mapa</span>
            </button>
          </div>
          <RestoreWorkspace
            key={id}
            numeric={pairs.some(
              ([s]) =>
                isInteger(s) || s === "__SCALE_FACTOR__" || /^-?\d/.test(s),
            )}
            restore={async (value, numbers) =>
              restoreResponse(value, new Map(pairs), numbers)
            }
            restoreFile={async (file, numbers) => {
              const { restoreDocumentFile } = await import("../ooxml-rewrite");
              return restoreDocumentFile(
                file,
                new Map(pairs),
                numbers,
                fontUrl,
              );
            }}
          />
          <MapTable pairs={pairs} />
        </section>
      ) : (
        <section className="card">
          <h2>Abre el mapa de tu consulta</h2>
          <p>El mapa sabe qué dato real hay detrás de cada etiqueta.</p>
          <form
            className="fields"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                setPairs(await unlockMap(id, password));
                setPassword("");
              });
            }}
          >
            <label>
              Mapa de la consulta
              <span className="select">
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
                <IconChevronDown size={16} />
              </span>
            </label>
            <label>
              Contraseña del mapa
              <input
                type="password"
                autoComplete="off"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <button type="submit" className="primary" disabled={!password}>
              <IconUnlock size={16} />
              <span>Abrir para restaurar</span>
            </button>
          </form>
          <div className="row start import-other">
            {remainingTtl && <small>{remainingTtl}</small>}
            <small>¿No está en la lista?</small>
            {importButton(false)}
          </div>
        </section>
      )}

      {message && (
        <p role="status" className="status">
          {message}
        </p>
      )}

      {entries.length > 0 && (
        <details className="fold">
          <summary>Gestionar mapas guardados ({entries.length})</summary>
          <div className="fold-body">
            <p>
              Mapa elegido: <strong>{activeEntry?.title}</strong>
            </p>
            <div className="row start">
              <button
                type="button"
                className="small"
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
                <IconDownload size={15} />
                <span>Exportar copia cifrada (.pliegomap)</span>
              </button>
              {!removing && (
                <button
                  type="button"
                  className="small danger"
                  onClick={() => {
                    setRemovingAll(false);
                    remove(true);
                  }}
                >
                  Eliminar este mapa
                </button>
              )}
              {!removingAll && (
                <button
                  type="button"
                  className="small danger"
                  onClick={() => {
                    remove(false);
                    setRemovingAll(true);
                  }}
                >
                  Eliminar todos los mapas
                </button>
              )}
            </div>
            {removing && (
              <div className="confirm">
                <p>
                  Se eliminará este mapa del navegador. No podrás restaurar esa
                  consulta salvo que tengas una copia <code>.pliegomap</code>.
                </p>
                <div className="row start">
                  <button
                    type="button"
                    className="small danger solid"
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
                    className="small"
                    onClick={() => remove(false)}
                  >
                    Conservar el mapa
                  </button>
                </div>
              </div>
            )}
            {removingAll && (
              <div className="confirm">
                <p>
                  Se eliminarán todos los mapas de este navegador (
                  {entries.length}). Las copias <code>.pliegomap</code> que
                  hayas descargado no se tocan.
                </p>
                <div className="row start">
                  <button
                    type="button"
                    className="small danger solid"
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
                    className="small"
                    onClick={() => setRemovingAll(false)}
                  >
                    Conservar los mapas
                  </button>
                </div>
              </div>
            )}
          </div>
        </details>
      )}
    </fieldset>
  );
}
