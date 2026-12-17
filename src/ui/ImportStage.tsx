import { useRef, useState } from "react";
import type { ObfuscationProfile } from "../core/profiles";
import type { NerMode } from "../detectors/ner-provider";
import { IconCheck, IconChevronDown, IconUploadDoc } from "./Icons";

/** Extensiones que se pueden abrir, tanto al empezar como al añadir archivos. */
export const ACCEPTED_FILES =
  ".txt,.csv,.tsv,.md,.json,.xlsx,.xlsm,.pptx,.pdf,.eml,.docx,.png,.jpg,.jpeg,.webp";

const EXAMPLE_AMOUNTS =
  "Cliente\tPosición\tImporte EUR\tObservación\nTaller Lumbre\tFacturado\t1200\tIncluye ajuste de 200\nTaller Lumbre\tRegistrado\t1000\tAjuste pendiente de registrar";

const EXAMPLE_TICKETS = [
  "Ticket\tEstado\tSegundos\tSistema\tCorreo\tDescripción",
  "INC8000001\tCerrado\t375\tAPP_DEMO_CALIDAD\tcontacto@example.invalid\tProyecto ficticio del cliente",
  "INC8000001\tCerrado\t225\tAPP_DEMO_CALIDAD\tcontacto@example.invalid\tSegunda intervención",
].join("\n");

export const LEVELS: {
  id: ObfuscationProfile;
  name: string;
  hint: string;
}[] = [
  {
    id: "micro",
    name: "Lo justo",
    hint: "Busca DNI, cuentas, tarjetas, correos, teléfonos y contraseñas. Deja los importes y las fechas.",
  },
  {
    id: "medio",
    name: "Equilibrado",
    hint: "También busca nombres y empresas, y cambia los importes sin alterar sus proporciones.",
  },
  {
    id: "macro",
    name: "Máximo",
    hint: "Busca nombres con un modelo de IA en tu equipo y deja las fechas solo en el año. Tarda más.",
  },
];

export function ImportStage({
  source,
  setSource,
  paste,
  setPaste,
  dict,
  setDict,
  profile,
  onProfileChange,
  direct,
  setDirect,
  nerMode,
  setNerMode,
  enableOcr,
  setEnableOcr,
  busy,
  prepared,
  onLoad,
  onQuickLoad,
  onPrepare,
}: {
  source: "file" | "text";
  setSource: (s: "file" | "text") => void;
  paste: string;
  setPaste: (v: string) => void;
  dict: string;
  setDict: (v: string) => void;
  profile: ObfuscationProfile;
  onProfileChange: (p: ObfuscationProfile) => void;
  direct: boolean;
  setDirect: (v: boolean) => void;
  nerMode: NerMode;
  setNerMode: (m: NerMode) => void;
  enableOcr: boolean;
  setEnableOcr: (v: boolean) => void;
  busy: boolean;
  prepared: boolean;
  onLoad: (input: File | File[] | string, terms?: string) => void;
  onQuickLoad: (input: File | File[] | string, terms?: string) => void;
  onPrepare: () => void;
}) {
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const open = direct ? onQuickLoad : onLoad;

  function openFiles(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (!busy && files.length) open(files.length === 1 ? files[0]! : files);
  }

  return (
    <>
      <section
        className={"card intake" + (drag ? " over" : "")}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null))
            setDrag(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          openFiles(e.dataTransfer.files);
        }}
      >
        <div className="switch" role="group" aria-label="Qué vas a ocultar">
          <button
            type="button"
            aria-pressed={source === "file"}
            onClick={() => setSource("file")}
          >
            Un documento
          </button>
          <button
            type="button"
            aria-pressed={source === "text"}
            onClick={() => setSource("text")}
          >
            Pegar texto
          </button>
        </div>

        {source === "file" ? (
          <div className="drop">
            <span className="drop-icon" aria-hidden="true">
              <IconUploadDoc size={30} />
            </span>
            <h2>Arrastra aquí tu documento</h2>
            <p>O varios a la vez, si son del mismo asunto.</p>
            <button
              type="button"
              className="primary big"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
            >
              Elegir archivo
            </button>
            <small>
              Excel, Word, PowerPoint, PDF, correo, CSV, texto, JSON o imagen.
              Hasta 25 MB por archivo.
            </small>
          </div>
        ) : (
          <div className="paste">
            <label>
              Texto para analizar
              <textarea
                autoFocus
                placeholder="Pega aquí un correo, un contrato o una tabla copiada de Excel"
                value={paste}
                onChange={(e) => setPaste(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="primary big"
              disabled={busy || !paste.trim()}
              onClick={() => open(paste)}
            >
              {direct ? "Ocultar los datos" : "Analizar texto"}
            </button>
          </div>
        )}
        <input
          ref={fileRef}
          type="file"
          hidden
          multiple
          aria-label="Documentos para ocultar"
          accept={ACCEPTED_FILES}
          onChange={(e) => {
            openFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </section>

      <fieldset className="choices">
        <legend>¿Quieres revisarlo antes?</legend>
        <label className="choice">
          <input
            type="radio"
            name="modo"
            checked={!direct}
            onChange={() => setDirect(false)}
          />
          <span>
            <strong>Sí, revisar primero</strong>
            <small>
              Ves qué se oculta y lo cambias si hace falta. Recomendado.
            </small>
          </span>
        </label>
        <label className="choice">
          <input
            type="radio"
            name="modo"
            checked={direct}
            onChange={() => setDirect(true)}
          />
          <span>
            <strong>No, ir directo</strong>
            <small>
              Se oculta y se descarga al momento. Compruébalo antes de
              compartirlo.
            </small>
          </span>
        </label>
      </fieldset>

      {direct && (
        <fieldset className="choices three">
          <legend>¿Cuánto quieres ocultar?</legend>
          {LEVELS.map((level) => (
            <label className="choice" key={level.id}>
              <input
                type="radio"
                name="nivel"
                checked={profile === level.id}
                onChange={() => onProfileChange(level.id)}
              />
              <span>
                <strong>{level.name}</strong>
                <small>{level.hint}</small>
              </span>
            </label>
          ))}
        </fieldset>
      )}

      <details className="fold">
        <summary>Más opciones</summary>
        <div className="fold-body options">
          <label>
            Nombres que siempre hay que ocultar
            <textarea
              value={dict}
              placeholder={"Taller Lumbre\nCLIENTE|Nébula Labs|Nébula"}
              onChange={(e) => setDict(e.target.value)}
            />
            <small>
              Uno por línea. Si quieres, indica el tipo y sus alias separados
              por una barra: <code>CLIENTE|Nébula Labs|Nébula</code>
            </small>
          </label>
          <div className="options-side">
            <label>
              Cómo buscar nombres y empresas
              <span className="select">
                <select
                  value={nerMode}
                  onChange={(e) => setNerMode(e.target.value as NerMode)}
                >
                  <option value="fast">Búsqueda rápida (recomendada)</option>
                  <option value="onnx">
                    Búsqueda a fondo, con IA en tu equipo
                  </option>
                  <option value="rules">
                    No buscarlos: solo DNI, cuentas, correos y claves
                  </option>
                </select>
                <IconChevronDown size={16} />
              </span>
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={enableOcr}
                onChange={(e) => setEnableOcr(e.target.checked)}
              />
              <span>Leer el texto de imágenes y PDF escaneados</span>
            </label>
            <div className="offline">
              <button
                type="button"
                className="small"
                disabled={busy || prepared}
                onClick={onPrepare}
              >
                {prepared && <IconCheck size={15} />}
                <span>
                  {prepared ? "Recursos preparados" : "Preparar recursos"}
                </span>
              </button>
              <small>
                Para trabajar después sin conexión en esta misma pestaña.
              </small>
            </div>
          </div>
        </div>
      </details>

      <p className="try">
        ¿Solo quieres probar? Abre{" "}
        <button
          type="button"
          className="link"
          disabled={busy}
          onClick={() => onLoad(EXAMPLE_AMOUNTS, "CLIENTE|Taller Lumbre")}
        >
          una tabla de importes
        </button>{" "}
        o{" "}
        <button
          type="button"
          className="link"
          disabled={busy}
          onClick={() => onLoad(EXAMPLE_TICKETS, "")}
        >
          una lista de incidencias
        </button>{" "}
        de ejemplo, con datos inventados.
      </p>
    </>
  );
}
