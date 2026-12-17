import { useRef, useState } from "react";
import type { RestoreFileResult } from "../ooxml-rewrite";
import {
  IconCopy,
  IconDownload,
  IconFile,
  IconRestore,
  IconText,
  IconUploadDoc,
} from "./Icons";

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

function restoredFileName(originalName: string, ext: string) {
  const dot = originalName.lastIndexOf(".");
  const base = dot > 0 ? originalName.slice(0, dot) : originalName;
  return `${base}-restaurado.${ext}`;
}

export function RestoreWorkspace({
  restore,
  restoreFile,
  numeric,
  defaultTab = "text",
}: {
  restore: (
    value: string,
    numbers: boolean,
  ) => Promise<{ text: string; unknown: string[] }>;
  restoreFile?: (file: File, numbers: boolean) => Promise<RestoreFileResult>;
  numeric: boolean;
  defaultTab?: "text" | "file";
}) {
  const [mode, setMode] = useState<"text" | "file">(
    restoreFile && defaultTab === "file" ? "file" : "text",
  );
  const [answer, setAnswer] = useState("");
  const [numbers, setNumbers] = useState(true);
  const [result, setResult] = useState<string>();
  const [message, say] = useState("");
  const [drag, setDrag] = useState(false);
  const [fileBusy, setFileBusy] = useState(false);
  const [fileMsg, setFileMsg] = useState("");
  const [restoredFile, setRestoredFile] = useState<{
    name: string;
    bytes: Uint8Array<ArrayBuffer>;
    mime: string;
  }>();
  const docInput = useRef<HTMLInputElement>(null);
  const serial = useRef(0);

  function reset() {
    serial.current++;
    setResult(undefined);
    say("");
  }

  async function processFile(chosen: File) {
    if (!restoreFile) return;
    setFileBusy(true);
    setFileMsg("");
    setRestoredFile(undefined);
    try {
      const res = await restoreFile(chosen, numbers);
      setRestoredFile(
        res.replacements > 0
          ? {
              name: restoredFileName(chosen.name, res.extension),
              bytes: res.bytes,
              mime: res.mime,
            }
          : undefined,
      );
      const base =
        res.replacements > 0
          ? `Documento restaurado (${res.replacements} bloques/celdas actualizados).`
          : "No se ha sustituido ningún dato: este archivo no contiene etiquetas del mapa activo.";
      setFileMsg(
        res.unknown.length
          ? base + " Etiquetas desconocidas: " + res.unknown.join(", ")
          : base,
      );
    } catch (err) {
      setFileMsg(failure(err));
    } finally {
      setFileBusy(false);
    }
  }

  return (
    <div className="response-review">
      <p className="hint-inline">
        Introduce la respuesta o el documento modificado por la IA para
        recuperar automáticamente los nombres, códigos y cifras reales
        conservando el formato y los cambios añadidos.
      </p>

      {numeric && (
        <div className="notice-soft">
          <label className="check-inline">
            <input
              type="checkbox"
              checked={numbers}
              onChange={(e) => {
                reset();
                setNumbers(e.target.checked);
              }}
            />
            <span>Restaurar los números que coincidan con mi mapa</span>
          </label>
          <small>
            Comprueba las cifras calculadas por el chat. Un 60 nuevo y un 60 que
            copió del documento se escriben igual.
          </small>
        </div>
      )}

      {restoreFile && (
        <div
          className="tabs subtabs"
          role="tablist"
          aria-label="Tipo de restauración"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "text"}
            className={mode === "text" ? "active" : ""}
            onClick={() => setMode("text")}
          >
            <IconText size={14} />
            <span>Pegar texto del chat</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "file"}
            className={mode === "file" ? "active" : ""}
            onClick={() => setMode("file")}
          >
            <IconFile size={14} />
            <span>Insertar documento (.xlsx, .docx, .pptx, .pdf, .csv, .txt)</span>
          </button>
        </div>
      )}

      {mode === "text" || !restoreFile ? (
        <div role="tabpanel" className="compose">
          <label>
            Respuesta del chat
            <textarea
              value={answer}
              placeholder="Pega aquí la respuesta de la IA con etiquetas como [CLIENTE_1]…"
              onChange={(e) => {
                reset();
                setAnswer(e.target.value);
              }}
            />
          </label>
          <button
            type="button"
            className="primary"
            disabled={!answer}
            onClick={async () => {
              const id = ++serial.current;
              try {
                const r = await restore(answer, numbers);
                if (id === serial.current) {
                  setResult(r.text);
                  say(
                    r.unknown.length
                      ? "Etiquetas desconocidas: " + r.unknown.join(", ")
                      : "Vista previa local de restauración.",
                  );
                }
              } catch (e) {
                if (id === serial.current) say(failure(e));
              }
            }}
          >
            <IconRestore size={15} />
            <span>Ver restauración</span>
          </button>
          {message && (
            <p role="status" className="status-msg">
              {message}
            </p>
          )}
          {result !== undefined && (
            <>
              <pre>{result}</pre>
              {numeric && (
                <details className="disclosure-card">
                  <summary>Corregir una cifra antes de copiar</summary>
                  <label>
                    Respuesta restaurada editable
                    <textarea
                      value={result}
                      onChange={(e) => {
                        serial.current++;
                        setResult(e.target.value);
                        say("Vista previa corregida.");
                      }}
                    />
                  </label>
                </details>
              )}
              <div className="bar">
                <button
                  type="button"
                  className="primary"
                  onClick={async () => {
                    const id = serial.current;
                    try {
                      await navigator.clipboard.writeText(result);
                      if (serial.current === id)
                        say("Respuesta restaurada copiada.");
                    } catch {
                      if (serial.current === id)
                        say(
                          "Selecciona el texto de la vista previa para copiarlo.",
                        );
                    }
                  }}
                >
                  <IconCopy size={15} />
                  <span>Copiar respuesta restaurada</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerDownload(
                      new Blob([result], { type: "text/plain;charset=utf-8" }),
                      "respuesta-restaurada.txt",
                    )
                  }
                >
                  <IconDownload size={15} />
                  <span>Descargar TXT restaurado</span>
                </button>
              </div>
            </>
          )}
        </div>
      ) : (
        <div role="tabpanel" className="restore-file">
          <div
            className={"drop compact-drop " + (drag ? "over" : "")}
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              if (!fileBusy && e.dataTransfer.files[0]) {
                void processFile(e.dataTransfer.files[0]);
              }
            }}
          >
            <span className="drop-icon-wrap" aria-hidden="true">
              <IconUploadDoc size={22} />
            </span>
            <p>
              Arrastra aquí el archivo devuelto o editado por la IA (
              <code>.xlsx</code>, <code>.docx</code>, <code>.pptx</code>,{" "}
              <code>.pdf</code>, <code>.csv</code>, <code>.tsv</code>,{" "}
              <code>.txt</code>, <code>.md</code>, <code>.json</code>)
            </p>
            <button
              type="button"
              className="primary"
              disabled={fileBusy}
              onClick={() => docInput.current?.click()}
            >
              {fileBusy
                ? "Restaurando documento…"
                : "Elegir documento para restaurar"}
            </button>
            <input
              ref={docInput}
              type="file"
              hidden
              aria-label="Documento modificado para restaurar"
              accept=".xlsx,.xlsm,.docx,.pptx,.pdf,.csv,.tsv,.txt,.md,.json"
              onChange={(e) => {
                const chosen = e.target.files?.[0];
                e.target.value = "";
                if (chosen) void processFile(chosen);
              }}
            />
          </div>
          {fileMsg && (
            <p role="status" className="status-msg">
              {fileMsg}
            </p>
          )}
          {restoredFile && (
            <div className="bar">
              <button
                type="button"
                className="primary"
                onClick={() =>
                  triggerDownload(
                    new Blob([restoredFile.bytes], { type: restoredFile.mime }),
                    restoredFile.name,
                  )
                }
              >
                <IconDownload size={15} />
                <span>Descargar documento restaurado</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
