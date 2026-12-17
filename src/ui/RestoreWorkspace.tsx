import { useRef, useState } from "react";
import type { RestoreFileResult } from "../ooxml-rewrite";
import {
  IconCopy,
  IconDownload,
  IconRestore,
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

/** Pone de vuelta los datos reales: en un texto pegado o en un documento. */
export function RestoreWorkspace({
  restore,
  restoreFile,
  numeric,
}: {
  restore: (
    value: string,
    numbers: boolean,
  ) => Promise<{ text: string; unknown: string[] }>;
  restoreFile: (file: File, numbers: boolean) => Promise<RestoreFileResult>;
  numeric: boolean;
}) {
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
          : "No se ha sustituido ningún dato: este archivo no contiene etiquetas de este mapa.";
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
      <div className="restore-ways">
        <div className="restore-text">
          <label>
            Respuesta del chat
            <textarea
              value={answer}
              placeholder="Pega aquí lo que te ha contestado la IA, con sus etiquetas [CLIENTE_1]"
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
                      : "",
                  );
                }
              } catch (e) {
                if (id === serial.current) say(failure(e));
              }
            }}
          >
            <IconRestore size={16} />
            <span>Ver restauración</span>
          </button>
        </div>
        <div
          className={"drop mini" + (drag ? " over" : "")}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            if (!fileBusy && e.dataTransfer.files[0])
              void processFile(e.dataTransfer.files[0]);
          }}
        >
          <span className="drop-icon" aria-hidden="true">
            <IconUploadDoc size={24} />
          </span>
          <p>O arrastra el documento que te ha devuelto la IA</p>
          <button
            type="button"
            disabled={fileBusy}
            onClick={() => docInput.current?.click()}
          >
            {fileBusy ? "Restaurando documento…" : "Elegir documento"}
          </button>
          <small>Excel, Word, PowerPoint, PDF, CSV o texto</small>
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
      </div>

      {numeric && (
        <div className="restore-numbers">
          <label className="check">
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
            Revisa las cifras que haya calculado el chat: un 60 nuevo y un 60
            copiado del documento se escriben igual.
          </small>
        </div>
      )}

      {fileMsg && (
        <div className="outcome">
          <p role="status">{fileMsg}</p>
          {restoredFile && (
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
              <IconDownload size={16} />
              <span>Descargar documento restaurado</span>
            </button>
          )}
        </div>
      )}

      {message && (
        <p
          role="status"
          className={
            "status" + (message.startsWith("Etiquetas desc") ? " bad" : "")
          }
        >
          {message}
        </p>
      )}
      {result !== undefined && (
        <div className="restored">
          <h3>Con tus datos reales</h3>
          <pre>{result}</pre>
          {numeric && (
            <details className="fold">
              <summary>Corregir una cifra antes de copiar</summary>
              <div className="fold-body">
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
              </div>
            </details>
          )}
          <div className="row start">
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
                    say("Selecciona el texto de la vista previa para copiarlo.");
                }
              }}
            >
              <IconCopy size={16} />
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
              <IconDownload size={16} />
              <span>Descargar TXT restaurado</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
