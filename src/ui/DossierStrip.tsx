import { useRef } from "react";
import type { DocumentSummary } from "../protocol";
import { IconFile, IconFolder, IconPlus } from "./Icons";
import { ACCEPTED_FILES } from "./ImportStage";

function status(d: DocumentSummary) {
  return d.pendingCount > 0
    ? `${d.pendingCount} ${d.pendingCount === 1 ? "pendiente" : "pendientes"}`
    : "revisado";
}

/** Documentos abiertos. Con varios, permite filtrar por documento. */
export function DossierStrip({
  documents,
  activeDocId,
  onSelectDoc,
  onAddFiles,
  busy,
}: {
  documents: DocumentSummary[];
  activeDocId: string;
  onSelectDoc?: (docId: string) => void;
  onAddFiles?: (files: File[]) => void;
  busy: boolean;
}) {
  const addRef = useRef<HTMLInputElement>(null);
  if (!documents.length) return null;
  const several = documents.length > 1;

  return (
    <section className="dossier" aria-label="Documentos del expediente">
      {several ? (
        <>
          <strong className="dossier-name">
            <IconFolder size={17} />
            <span>Expediente ({documents.length} documentos)</span>
          </strong>
          {onSelectDoc && (
            <div className="pills">
              <button
                type="button"
                className="pill"
                aria-pressed={activeDocId === ""}
                onClick={() => onSelectDoc("")}
              >
                Todos
              </button>
              {documents.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className="pill"
                  aria-pressed={activeDocId === d.id}
                  onClick={() => onSelectDoc(d.id)}
                >
                  <span>{d.name}</span>
                  <small>{status(d)}</small>
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <strong className="dossier-name">
          <IconFile size={17} />
          <span>{documents[0]!.name}</span>
        </strong>
      )}
      {onAddFiles && (
        <>
          <button
            type="button"
            className="quiet small"
            disabled={busy}
            onClick={() => addRef.current?.click()}
          >
            <IconPlus size={15} />
            <span>Añadir otro archivo</span>
          </button>
          <input
            ref={addRef}
            type="file"
            hidden
            multiple
            aria-label="Añadir más archivos al expediente"
            accept={ACCEPTED_FILES}
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (files.length) onAddFiles(files);
            }}
          />
        </>
      )}
    </section>
  );
}
