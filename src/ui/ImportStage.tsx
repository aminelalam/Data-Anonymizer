import { useRef, useState } from "react";
import {
  PROFILES,
  type ObfuscationProfile,
} from "../core/profiles";
import type { NerMode } from "../detectors/ner-provider";
import {
  IconArrowRight,
  IconCheck,
  IconChevronDown,
  IconFile,
  IconKey,
  IconOffline,
  IconRestore,
  IconShieldCheck,
  IconTable,
  IconText,
  IconUploadDoc,
} from "./Icons";
import { MapLibrary } from "./MapLibrary";

const EXAMPLE_TEXT =
  "Cliente\tPosición\tImporte EUR\tObservación\nTaller Lumbre\tFacturado\t1200\tIncluye ajuste de 200\nTaller Lumbre\tRegistrado\t1000\tAjuste pendiente de registrar";

const FORMATS = [
  "XLSX / XLSM",
  "DOCX",
  "PPTX",
  "PDF",
  "EML",
  "CSV / TSV",
  "TXT / MD",
  "JSON",
  "PNG / JPG",
];

const MODE_TABS = [
  { id: "Archivo", icon: IconFile },
  { id: "Texto pegado", icon: IconText },
  { id: "Restaurar desde IA", icon: IconRestore },
] as const;

export function ImportStage({
  tab,
  setTab,
  paste,
  setPaste,
  dict,
  setDict,
  profile,
  onProfileChange,
  fastMode,
  setFastMode,
  nerMode,
  setNerMode,
  enableOcr,
  setEnableOcr,
  busy,
  prepared,
  fontUrl,
  onLoad,
  onQuickLoad,
  onPrepare,
}: {
  tab: string;
  setTab: (t: string) => void;
  paste: string;
  setPaste: (v: string) => void;
  dict: string;
  setDict: (v: string) => void;
  profile: ObfuscationProfile;
  onProfileChange: (p: ObfuscationProfile) => void;
  fastMode: boolean;
  setFastMode: (v: boolean) => void;
  nerMode: NerMode;
  setNerMode: (m: NerMode) => void;
  enableOcr: boolean;
  setEnableOcr: (v: boolean) => void;
  busy: boolean;
  prepared: boolean;
  fontUrl: string;
  onLoad: (input: File | File[] | string, terms?: string) => void;
  onQuickLoad: (input: File | File[] | string, terms?: string) => void;
  onPrepare: () => void;
}) {
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const nextPickQuickRef = useRef(false);

  return (
    <div className="layout">
      <section className="panel">
        <div className="tabs" role="group" aria-label="Modo de trabajo">
          {MODE_TABS.map(({ id, icon: TabIcon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              disabled={busy}
              className={tab === id ? "active" : ""}
              onClick={() => setTab(id)}
            >
              <TabIcon size={15} />
              <span>{id}</span>
            </button>
          ))}
        </div>

        {tab === "Archivo" ? (
          <div role="tabpanel">
            <div
              className={"drop " + (drag ? "over" : "")}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                const files = Array.from(e.dataTransfer.files ?? []);
                if (!busy && files.length) {
                  const payload = files.length === 1 ? files[0]! : files;
                  if (fastMode) onQuickLoad(payload);
                  else onLoad(payload);
                }
              }}
            >
              <span className="drop-icon-wrap" aria-hidden="true">
                <IconUploadDoc size={25} />
              </span>
              <h2>Arrastra uno o varios documentos aquí</h2>
              <p>
                Conserva el diseño y las fórmulas en Excel, Word, PowerPoint o
                PDF, redacta imágenes por OCR local y comparte etiquetas entre
                archivos.
              </p>
              <div className="format-chips" aria-label="Formatos compatibles">
                {FORMATS.map((fmt) => (
                  <span className="format-chip" key={fmt}>
                    {fmt}
                  </span>
                ))}
              </div>
              <div className="drop-actions">
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={() => {
                    nextPickQuickRef.current = fastMode;
                    fileRef.current?.click();
                  }}
                >
                  Elegir archivo
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    nextPickQuickRef.current = true;
                    fileRef.current?.click();
                  }}
                >
                  Ofuscar directamente (sin mapeo)
                </button>
              </div>
              <input
                ref={fileRef}
                type="file"
                hidden
                multiple
                accept=".txt,.csv,.tsv,.md,.json,.xlsx,.xlsm,.pptx,.pdf,.eml,.docx,.png,.jpg,.jpeg,.webp"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  const runQuick = nextPickQuickRef.current || fastMode;
                  nextPickQuickRef.current = false;
                  if (files.length) {
                    const payload = files.length === 1 ? files[0]! : files;
                    if (runQuick) onQuickLoad(payload);
                    else onLoad(payload);
                  }
                  e.target.value = "";
                }}
              />
            </div>

            <div className="options-grid">
              <label className="check-inline fast-mode-check">
                <input
                  type="checkbox"
                  checked={fastMode}
                  onChange={(e) => setFastMode(e.target.checked)}
                />
                <span>
                  <strong>Modo rápido en 1 clic:</strong> ofuscar y descargar
                  directamente sin entrar en la pantalla de mapeo
                </span>
              </label>
              <label>
                Nivel de ofuscación (perfil automático)
                <span className="select-wrap">
                  <select
                    aria-label="Nivel de ofuscación"
                    value={profile}
                    onChange={(e) =>
                      onProfileChange(e.target.value as ObfuscationProfile)
                    }
                  >
                    {(["micro", "medio", "macro"] as const).map((id) => (
                      <option key={id} value={id}>
                        {PROFILES[id].title}
                      </option>
                    ))}
                  </select>
                  <IconChevronDown size={15} className="select-chevron" />
                </span>
                <small className="profile-hint">
                  {PROFILES[profile].subtitle}
                </small>
              </label>
              <label>
                Detección de nombres y empresas
                <span className="select-wrap">
                  <select
                    aria-label="Modo de detección NER"
                    value={nerMode}
                    onChange={(e) => setNerMode(e.target.value as NerMode)}
                  >
                    <option value="fast">
                      Nivel 1 · NER rápido español (INE + contexto, &lt;2 ms)
                    </option>
                    <option value="onnx">
                      Nivel 2 · IA local neuronal (BETO ONNX int8, 100% offline)
                    </option>
                    <option value="rules">
                      Solo reglas exactas (DNI, CIF, IBAN, correos, secretos)
                    </option>
                  </select>
                  <IconChevronDown size={15} className="select-chevron" />
                </span>
              </label>
              <label className="check-inline">
                <input
                  type="checkbox"
                  checked={enableOcr}
                  onChange={(e) => setEnableOcr(e.target.checked)}
                />
                <span>
                  OCR local offline en PDFs escaneados e imágenes (spa/eng)
                </span>
              </label>
            </div>

            <div className="vault-box">
              <p className="hint-inline">
                ¿Ya enviaste un archivo a la IA y quieres recuperar los datos
                reales? Abre una clave guardada o usa la pestaña{" "}
                <strong>Restaurar desde IA</strong>.
              </p>
              <MapLibrary fontUrl={fontUrl} />
            </div>
          </div>
        ) : tab === "Texto pegado" ? (
          <div role="tabpanel" className="compose">
            <label>
              Texto para analizar
              <textarea
                autoFocus
                placeholder="Pega aquí un correo, tabla tabulada, contrato o fragmento confidencial…"
                value={paste}
                onChange={(e) => setPaste(e.target.value)}
              />
            </label>
            <label>
              Nivel de ofuscación (perfil automático)
              <span className="select-wrap">
                <select
                  aria-label="Nivel de ofuscación"
                  value={profile}
                  onChange={(e) =>
                    onProfileChange(e.target.value as ObfuscationProfile)
                  }
                >
                  {(["micro", "medio", "macro"] as const).map((id) => (
                    <option key={id} value={id}>
                      {PROFILES[id].title}
                    </option>
                  ))}
                </select>
                <IconChevronDown size={15} className="select-chevron" />
              </span>
            </label>
            <label>
              Detección de nombres y empresas
              <span className="select-wrap">
                <select
                  aria-label="Modo de detección NER"
                  value={nerMode}
                  onChange={(e) => setNerMode(e.target.value as NerMode)}
                >
                  <option value="fast">
                    Nivel 1 · NER rápido español (INE + contexto, &lt;2 ms)
                  </option>
                  <option value="onnx">
                    Nivel 2 · IA local neuronal (BETO ONNX int8, 100% offline)
                  </option>
                  <option value="rules">
                    Solo reglas exactas (DNI, CIF, IBAN, correos, secretos)
                  </option>
                </select>
                <IconChevronDown size={15} className="select-chevron" />
              </span>
            </label>
            <div className="bar">
              <button
                type="button"
                className="primary"
                disabled={busy || !paste.trim()}
                onClick={() => onLoad(paste)}
              >
                Analizar texto
              </button>
              <button
                type="button"
                disabled={busy || !paste.trim()}
                onClick={() => onQuickLoad(paste)}
              >
                Ofuscar directamente (sin mapeo)
              </button>
            </div>
          </div>
        ) : (
          <div role="tabpanel">
            <h2>Restaurar documento o respuesta de la IA</h2>
            <p>
              Desbloquea la clave de equivalencias (mapa) guardada en este
              navegador o importa un archivo <code>.pliegomap</code> para
              restaurar un documento modificado por la IA o una respuesta de
              chat.
            </p>
            <MapLibrary inline fontUrl={fontUrl} defaultRestoreTab="file" />
          </div>
        )}

        {tab !== "Restaurar desde IA" && (
          <details className="disclosure-card">
            <summary>Diccionario del caso</summary>
            <label>
              Una entidad por línea · CATEGORÍA|nombre|alias
              <textarea
                value={dict}
                placeholder="CLIENTE|Taller Lumbre|Lumbre"
                onChange={(e) => setDict(e.target.value)}
              />
            </label>
          </details>
        )}
      </section>

      <div className="aside-stack">
        {tab === "Restaurar desde IA" ? (
          <aside className="aside-card">
            <div className="aside-card-header">
              <IconKey size={17} />
              <h2>Cómo funciona la recuperación</h2>
            </div>
            <p>
              Las equivalencias nunca salen de tu equipo y se descifran
              únicamente en memoria mientras restauras el archivo o respuesta.
            </p>
            <ol className="restore-steps">
              <li>
                <span className="step-badge">1</span>
                <span>
                  Elige un mapa de la bóveda local o importa un archivo{" "}
                  <code>.pliegomap</code>.
                </span>
              </li>
              <li>
                <span className="step-badge">2</span>
                <span>
                  Introduce tu contraseña de cifrado (
                  <span className="nowrap">AES-GCM</span> 256 bits).
                </span>
              </li>
              <li>
                <span className="step-badge">3</span>
                <span>
                  Pega la respuesta del chat o sube el Excel, Word o PDF editado
                  por la IA.
                </span>
              </li>
            </ol>
          </aside>
        ) : (
          <>
            <aside className="aside-card">
              <div className="aside-card-header">
                <IconShieldCheck size={17} />
                <h2>Transformación no destructiva</h2>
              </div>
              <p>
                Reemplaza identidades con etiquetas reversibles y escala cifras
                manteniendo intactos ratios, rankings y fórmulas.
              </p>
              <div className="anatomy-rows" aria-hidden="true">
                <div className="anatomy-row">
                  <span className="anatomy-src">Ana Ruiz Vega</span>
                  <span className="anatomy-arrow">
                    <IconArrowRight size={13} />
                  </span>
                  <span className="token-chip">[PERSONA_1]</span>
                </div>
                <div className="anatomy-row">
                  <span className="anatomy-src">ES91 2100 0418…</span>
                  <span className="anatomy-arrow">
                    <IconArrowRight size={13} />
                  </span>
                  <span className="token-chip">[IBAN_1]</span>
                </div>
                <div className="anatomy-row">
                  <span className="anatomy-src">42.500,50 €</span>
                  <span className="anatomy-arrow">
                    <IconArrowRight size={13} />
                  </span>
                  <span className="scaled-value-pill">×k proporcional</span>
                </div>
              </div>
            </aside>

            <aside className="aside-card">
              <div className="aside-card-header">
                <IconTable size={17} />
                <h2>Probar con un ejemplo</h2>
              </div>
              <p>
                Carga datos ficticios para comprobar el flujo completo sin usar
                archivos reales.
              </p>
              <div className="example-actions">
                <button
                  type="button"
                  className="example-btn"
                  disabled={busy}
                  onClick={() => {
                    setTab("Texto pegado");
                    setPaste(EXAMPLE_TEXT);
                    setDict("CLIENTE|Taller Lumbre");
                  }}
                >
                  <span className="example-btn-copy">
                    <span>Abrir ejemplo</span>
                    <span className="example-btn-sub">
                      Conciliación de cliente e importes
                    </span>
                  </span>
                  <IconArrowRight size={15} />
                </button>
                <button
                  type="button"
                  className="example-btn"
                  disabled={busy}
                  onClick={() =>
                    onLoad(
                      [
                        "Ticket\tEstado\tSegundos\tSistema\tCorreo\tDescripción",
                        "INC8000001\tCerrado\t375\tAPP_DEMO_CALIDAD\tcontacto@example.invalid\tProyecto ficticio del cliente",
                        "INC8000001\tCerrado\t225\tAPP_DEMO_CALIDAD\tcontacto@example.invalid\tSegunda intervención",
                      ].join("\n"),
                      "",
                    )
                  }
                >
                  <span className="example-btn-copy">
                    <span>Probar con incidencias</span>
                    <span className="example-btn-sub">
                      Tabla de 6 columnas con tickets y correos
                    </span>
                  </span>
                  <IconArrowRight size={15} />
                </button>
              </div>
            </aside>
          </>
        )}

        <aside className="aside-card">
          <div className="aside-card-header">
            <IconOffline size={17} />
            <h3>Uso sin conexión</h3>
          </div>
          <p>
            Precarga los lectores locales (PDF, OCR y fuentes) en esta pestaña
            antes de desconectar la red.
          </p>
          <button
            type="button"
            className={"offline-btn" + (prepared ? " offline-ready" : "")}
            disabled={busy || prepared}
            onClick={onPrepare}
          >
            {prepared && <IconCheck size={15} />}
            <span>
              {prepared ? "Recursos preparados" : "Preparar recursos"}
            </span>
          </button>
        </aside>
      </div>
    </div>
  );
}
