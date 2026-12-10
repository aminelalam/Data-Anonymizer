import { useRef } from "react";
import type { DocumentSummary } from "../protocol";
import { IconFolder, IconPlus } from "./Icons";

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

  return (
    <section className="dossier-strip" aria-label="Documentos del expediente">
      <div className="dossier-main">
        <span className="dossier-title">
          <IconFolder size={15} />
          <strong>
            Expediente ({documents.length}{" "}
            {documents.length === 1 ? "documento" : "documentos"})
          </strong>
        </span>
        <div className="dossier-pills">
          {onSelectDoc && documents.length > 1 && (
            <button
              type="button"
              className={activeDocId === "" ? "pill active" : "pill"}
              onClick={() => onSelectDoc("")}
            >
              Todos
            </button>
          )}
          {documents.map((d) => (
            <button
              key={d.id}
              type="button"
              disabled={!onSelectDoc}
              className={activeDocId === d.id ? "pill active" : "pill"}
              onClick={() => onSelectDoc?.(d.id)}
            >
              <span>{d.name}</span>
              <small>
                {d.ocrUsed ? "OCR · " : ""}
                {d.pendingCount > 0 ? `${d.pendingCount} pend.` : "revisado"}
              </small>
            </button>
          ))}
        </div>
      </div>
      {onAddFiles && (
        <>
          <button
            type="button"
            className="quiet btn-sm"
            disabled={busy}
            onClick={() => addRef.current?.click()}
          >
            <IconPlus size={14} />
            <span>Añadir archivos al expediente</span>
          </button>
          <input
            ref={addRef}
            type="file"
            hidden
            multiple
            aria-label="Añadir más archivos al expediente"
            accept=".txt,.csv,.tsv,.md,.json,.xlsx,.pdf,.eml,.docx,.png,.jpg,.jpeg,.webp"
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
