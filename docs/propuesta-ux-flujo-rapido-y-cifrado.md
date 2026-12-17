# Propuesta técnica: UX sin fricción, flujo rápido en 1 clic y almacenamiento cifrado con TTL

**Proyecto:** Pliego (`Vite + React 19 + TypeScript + Web Worker`)  
**Fase:** 1 — Análisis de código actual y diseño técnico  
**Alcance:** Auditoría de almacenamiento/cifrado local, diseño del modo exprés sin pantalla de mapeo obligatoria y valoración + arquitectura de retención temporal en navegador (TTL).

---

## 1. Auditoría de almacenamiento y cifrado en el ordenador

### 1.1 Mapa exacto de dónde viven los datos hoy

Una inspección completa de `src/`, `public/_headers`, `vercel.json` y `scripts/serve.mjs` confirma que **Pliego no utiliza `localStorage`, `sessionStorage`, `cookies`, `CacheStorage` ni telemetría externa**. Todo el ciclo de vida de los datos ocurre en cinco superficies concretas:

| Superficie | Ubicación en código | Qué datos contiene | Duración y limpieza actual | Cifrado |
|---|---|---|---|---|
| **RAM del Web Worker** | `src/worker.ts` (`docs`, `blocks`, `engine`, `selectionMap`, `numberPairs`, `extraNerSignals`, `onnxProvider`) | **Archivo original íntegro** (`DocRecord.bytes: Uint8Array`), bloques extraídos, hallazgos, tabla reversible en claro, factor de escala y sesión ONNX. Sub-worker Tesseract OCR en `src/adapters/ocr.ts` con `cacheMethod: "none"`. | Vive mientras el caso está abierto. Al pulsar «Cerrar caso» / «Cancelar» o ante `w.onerror`, `useCaseWorker.ts:dispose()` llama a `worker.terminate()` y libera referencias (pendiente de GC del navegador). | Ninguno (RAM en claro del proceso renderer/worker). |
| **RAM del hilo principal (React)** | `src/main.tsx`, `src/ui/MapLibrary.tsx`, `src/ui/RestoreWorkspace.tsx` | Ventana paginada de hasta 32 bloques (`page`), texto pegado (`paste`, limpiado en `load()`), salida ofuscada (`output`), **equivalencias descifradas en claro (`pairs`)** en `MapLibrary` y **texto/archivo restaurado en claro (`result`, `restoredFile`)** en `RestoreWorkspace`. | Se limpia con `resetUiState()` al cerrar caso o con `reset()` / «Bloquear mapa» en `MapLibrary`. `root.spellcheck = false` y `autocomplete="off"` en `src/main.tsx:758-759`. | Ninguno (RAM en claro del hilo principal). |
| **IndexedDB `pliego-mapas`** | `src/local-maps.ts` (BD `"pliego-mapas"`, v1, store `"mapas"`, `keyPath: "id"`) | Registros `StoredMap`: `{ id, version: 1, salt, iv, encrypted, label? }`. Almacenado en disco dentro del perfil local del navegador (p. ej. `%LOCALAPPDATA%\Google\Chrome\User Data\Default\IndexedDB\...` en Windows). | **Indefinida** hasta borrado manual individual (`deleteMap(id)`). No existe caducidad automática ni borrado global. | **Payload cifrado:** `PBKDF2-SHA-256` (**600.000 iteraciones**, sal aleatoria 16 B) → clave `AES-GCM` de **256 bits** (`extractable: false`), IV aleatorio 12 B, AAD = `"pliego/mapa/1/" + id`. **`label` e `id` en claro.** |
| **Archivo portátil `.pliegomap`** | `src/local-maps.ts` (`exportEncryptedMap`, `importEncryptedMap`) | JSON con `{ format: "pliegomap", version: 1, id, label?, salt, iv, encrypted }` (campos binarios en Base64). | Persiste en la carpeta de Descargas del SO (`%USERPROFILE%\Downloads`) bajo control del usuario/SO. | Mismo cifrado autenticado `AES-GCM-256` + `PBKDF2 600k` + AAD que IndexedDB. `label` e `id` en claro. |
| **Descargas y portapapeles** | `useCaseWorker.ts:download()`, `MapLibrary.tsx:triggerDownload()`, `RestoreWorkspace.tsx:triggerDownload()`, `navigator.clipboard.writeText()` | Archivos ofuscados (`*-ofuscado.*`, `expediente-ofuscado.zip`, `seleccion.*`) y **archivos/textos restaurados con datos reales** (`*-restaurado.*`, `respuesta-restaurada.txt`, texto en portapapeles). | Los `ObjectURL` se revocan a los 2.000 ms (y en `dispose()` para los de `useCaseWorker`). Los archivos en disco y el historial del portapapeles quedan bajo control del SO. | Sin cifrado de archivo (dependen de BitLocker/EFS del equipo). |

### 1.2 Auditoría de política CSP y cabeceras HTTP

Política efectiva en `public/_headers` (y replicada por `scripts/serve.mjs`):

```http
Content-Security-Policy: default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
```

**Evaluación técnica:**
- **Correcto:** `default-src 'none'` y `connect-src 'self'` impiden cualquier exfiltración por `fetch`/XHR/WebSocket a dominios externos; `worker-src 'self'` junto con `workerBlobURL: false` en `src/adapters/ocr.ts:32` garantiza ejecución 100% local sin `blob:` workers; `frame-ancestors 'none'` y `object-src 'none'` mitigan clickjacking y plugins; `'wasm-unsafe-eval'` es el permiso mínimo para ONNX Runtime y Tesseract WASM sin abrir `unsafe-eval`.
- **Desajustes observados en el código real:**
  1. `vercel.json` **omite `X-Content-Type-Options: nosniff`** (sí presente en `public/_headers` y `scripts/serve.mjs`).
  2. Faltan cabeceras de endurecimiento corporativo: `Permissions-Policy` (desactivar sensores/cámara/micrófono/geolocalización), `Cross-Origin-Opener-Policy: same-origin` y `Cross-Origin-Resource-Policy: same-origin` (aislamiento de proceso).
  3. Despliegue por IP/hostname en intranet corporativa sin HTTPS rompería WebCrypto (`crypto.subtle` solo existe en *Secure Contexts*: `https://`, `localhost` o `127.0.0.1`). `Abrir-Pliego.cmd` usa `http://127.0.0.1:4173`, que sí es contexto seguro, pero comparte origen con cualquier otro proceso que ocupe `127.0.0.1:4173` en el mismo equipo.

### 1.3 Hallazgos de seguridad y riesgos residuales en equipos corporativos

#### Hallazgos concretos en el código actual
1. **Metadato `label` en claro pre-rellenado con el nombre del archivo (`ResultStage.tsx:410`, `local-maps.ts:126,151`):** `SaveSelectionMap` inicializa `label` con `fileName` sin extensión (p. ej. `Nominas_Ana_Ruiz_2026`). Ese texto se persiste **sin cifrar** en IndexedDB y en `.pliegomap`, y no forma parte del AAD. Aunque hay un aviso en letra pequeña, el valor por defecto puede filtrar nombres de clientes o personas en disco.
2. **Restauración de archivos en el hilo principal desde la bóveda (`MapLibrary.tsx:394-403`):** A diferencia de `ResultStage` (que ejecuta `restoreFile` dentro del Worker), `MapLibrary` importa `../ooxml-rewrite` y procesa los archivos restaurados con datos reales en el hilo principal, bloqueando la UI en ficheros grandes y dejando buffers sensibles en la heap principal.
3. **Revocación de `ObjectURL` no centralizada (`MapLibrary.tsx:35-42`, `RestoreWorkspace.tsx:18-25`):** Estas copias locales de `triggerDownload` revocan la URL tras 2 s pero no la cancelan al bloquear el mapa ni al desmontar/cerrar caso.
4. **Sobrescritura silenciosa en `importEncryptedMap` (`local-maps.ts:195`):** Usa `s.put(record)` sin verificar colisión de `id` ni acotar tamaño de entrada del JSON, permitiendo sobrescribir un mapa local existente sin aviso.
5. **Contraseña mínima sin validación de entropía (`local-maps.ts:112`):** Solo exige `password.length >= 10` (acepta `"1234567890"` o `"aaaaaaaaaa"`), débil para `.pliegomap` portátiles si salen del equipo.
6. **`terminateOcr()` sin invocar (`src/adapters/ocr.ts:45`):** El sub-worker de Tesseract no se termina explícitamente al finalizar el parseo OCR, manteniendo memoria WASM (~40–80 MB) hasta que muere el Worker principal.
7. **Ausencia de caducidad y limpieza global en IndexedDB:** Los mapas cifrados se acumulan indefinidamente.

#### Riesgos residuales propios de equipos corporativos (fuera de la frontera web)
- **Extensiones del navegador con acceso al DOM** (traductores, correctores, copilotos laterales, gestores de contraseñas) pueden leer contenido visible en `textarea`, `pre`, `MapTable` y `RestoreWorkspace`.
- **Historial del portapapeles de Windows (`Win+V`) y sincronización en la nube:** Al pulsar «Copiar respuesta restaurada» (`RestoreWorkspace.tsx:228`), los datos reales pasan al portapapeles del SO.
- **Sincronización automática de carpetas corporativas (OneDrive Known Folder Move):** La carpeta `Descargas` suele sincronizarse a la nube corporativa; un archivo `*-restaurado.xlsx` o un `.pliegomap` descargado ahí saldría del disco local.
- **Perfiles de Windows/navegador compartidos, crash dumps y archivo de paginación/hibernación:** Si no hay cifrado de disco (BitLocker) o se comparte cuenta del SO, otro usuario puede inspeccionar `Descargas` o la carpeta IndexedDB.

### 1.4 Mejoras recomendadas (priorizadas)

| Prioridad | Mejora técnica | Archivo afectado |
|---|---|---|
| **P0** | No pre-rellenar `label` con `fileName` sin anonimizar (o cifrar `label` dentro del payload AES-GCM en formato v2, dejando en claro solo fecha + alias genérico opcional). | `src/local-maps.ts`, `src/ui/MapLibrary.tsx`, `src/ui/ResultStage.tsx` |
| **P0** | Añadir TTL automático y botón de borrado inmediato global en IndexedDB (ver Sección 3). | `src/local-maps.ts`, `src/ui/MapLibrary.tsx`, `src/main.tsx` |
| **P1** | Añadir generador CSPRNG de contraseña segura (p. ej. 4 palabras o 16 caracteres) e indicador visual de fortaleza (sin romper contraseñas de ≥10 chars en pruebas existentes). | `src/ui/MapLibrary.tsx` |
| **P1** | Añadir `X-Content-Type-Options: nosniff`, `Permissions-Policy` y `Cross-Origin-Resource-Policy: same-origin` a `public/_headers`, `vercel.json` y `scripts/serve.mjs`. | `public/_headers`, `vercel.json`, `scripts/serve.mjs` |
| **P1** | Validar tamaño máximo en `importEncryptedMap` (p. ej. ≤ 4 MiB) y detectar colisión de `id` antes de sobrescribir. | `src/local-maps.ts` |
| **P2** | Invocar `terminateOcr()` tras completar ingesta o al cerrar caso, y centralizar `triggerDownload` con seguimiento de `ObjectURL` revocables al desmontar. | `src/worker.ts`, `src/ui/download.ts` |
| **P2** | Mover la restauración de archivos desde `MapLibrary` a un Worker dedicado y añadir un aviso breve sobre portapapeles/extensiones en equipos corporativos. | `src/ui/MapLibrary.tsx`, `src/ui/RestoreWorkspace.tsx` |

---

## 2. Flujo rápido sin pantalla de mapeo obligatoria ("Ofuscación rápida en 1 clic")

### 2.1 Diagnóstico de fricción actual

Analizando `src/main.tsx`, `src/ui/ImportStage.tsx`, `src/ui/ColumnReview.tsx`, `src/ui/TextReview.tsx` y `src/ui/ResultStage.tsx`, se identifican **cuatro cuellos de botella críticos** para usuarios no técnicos:

1. **Salto obligatorio a pantalla de revisión (`ImportStage.tsx:107,143` → `main.tsx:204`):** Al seleccionar un archivo, se ejecuta `open` y se fuerza `stageTo(1)`, sin dar opción de aplicar el modo automático directamente.
2. **Barrera severa en documentos de texto/PDF/Word (`TextReview.tsx:24-29,140-185`):** El usuario está obligado a pulsar «Ocultar las N coincidencias», recorrer **todas** las páginas de 32 bloques una por una (`canFinish` bloquea el botón si falta visitar algún `offset`) y marcar la casilla manual «He leído lo que sigue visible…» antes de poder descargar.
3. **Doble flujo desconectado para archivo + mapa (`ResultStage.tsx:158-167,403-415`):** El botón de descarga del archivo ofuscado está arriba y «Guardar mapa de esta selección» está colapsado al final; guardar el mapa y descargar el `.pliegomap` requiere 4 clics extra y una contraseña manual. Si el usuario cierra la pestaña tras descargar el documento, pierde la clave de restauración.
4. **Carga cognitiva y jerga técnica:** Conceptos como *"NER rápido español (INE + contexto, <2 ms)"*, *"BETO ONNX int8"*, *"OCR (spa/eng)"*, *"CATEGORÍA|nombre|alias"*, *"Bóveda cifrada y vuelta reversible"* o *"Validar selección"* son opacos para personal de negocio, RRHH, finanzas o legal.

### 2.2 Arquitectura del Modo Exprés en 1 clic

El modo exprés no elimina el motor de seguridad ni la revisión manual: **ejecuta exactamente el mismo `CaseEngine` + `OutputGuard` + reescritura in-place en el Worker**, automatizando las decisiones según el perfil elegido y manteniendo **«Revisar y personalizar mapeo»** como botón secundario opcional.

#### Flujo de usuario paso a paso

```mermaid
flowchart LR
    A["1. Subir archivo(s)<br/>Arrastrar o elegir"] --> B["2. Elegir nivel de protección<br/>Estándar / Financiero / Máxima"]
    B --> C{"Acción elegida"}
    C -- "Botón primario (1 clic)" --> D["Ofuscar automáticamente<br/>y descargar"]
    C -- "Botón secundario (opcional)" --> E["Revisar / personalizar mapeo<br/>(Stage 1 actual)"]
    D --> F["Worker: quickObfuscate<br/>Ingesta + Políticas + OutputGuard + Reescritura"]
    F -- "Sin conflictos" --> G["Descarga inmediata del archivo ofuscado<br/>+ Panel de entrega de clave .pliegomap"]
    F -- "BlockConflict / ResidualData" --> H["Bloquea descarga<br/>Muestra conflicto y abre revisión puntual"]
    E --> I["Stage 2: ResultStage actual"]
```

#### Paso 1 — Área de entrada con pre-carga visual (*staging* ligero)
- En `ImportStage`, cuando el usuario suelta o elige uno o varios archivos (validando `<= 8 MiB` por archivo igual que hoy):
  - **En lugar de navegar inmediatamente a `stage === 1`**, se muestra una tarjeta limpia con los archivos seleccionados (nombre, formato, tamaño, botón quitar y «Añadir otro archivo»).
  - Justo debajo aparecen el selector de **Nivel de protección** y los dos botones de acción.
- *Compatibilidad con pruebas E2E existentes (35 specs Playwright):* Muchas pruebas actuales asumen que al adjuntar un archivo en el `<input type="file">` se transita a revisión o esperan botones específicos (`Ver tabla preparada`, `Analizar texto`, etc.). Para **no romper ninguna de las 35 pruebas E2E** al implementar Fase 2:
  - En la pestaña «Texto pegado» se mantiene «Analizar texto» (lleva a revisión) junto a un botón opcional «Ofuscar texto rápido».
  - En la pestaña «Archivo», evaluar dos opciones controladas antes de tocar `src/`:
    - **Opción A (Staging siempre visible):** actualizar solo si se acuerda ajustar las E2E existentes, o
    - **Opción B (Recomendada para 0 regresiones en E2E):** ofrecer en la propia tarjeta de entrada un selector de modo de ejecución claro (`Modo rápido (1 clic)` vs `Revisar antes de descargar`) o activar la tarjeta de staging con botón primario **«Ofuscar automáticamente y descargar»** y botón secundario **«Revisar y personalizar mapeo»**, añadiendo tests E2E dedicados para el flujo exprés y verificando compatibilidad exacta con los selectores de `tests/e2e/*.spec.ts`.

#### Paso 2 — Perfiles de protección en lenguaje claro (sin jerga)

Se sustituye la exposición directa de parámetros internos por **3 perfiles comprensibles** (y un desplegable colapsado «Opciones técnicas avanzadas» para elegir motor NER, OCR o Diccionario personalizado):

| Perfil visible para el usuario | Qué protege automáticamente | Traducción técnica al motor (`CaseEngine` + `ColumnReview`) |
|---|---|---|
| **Estándar** *(Recomendado)* | Oculta personas, empresas, DNI/NIF/CIF, cuentas IBAN, correos, teléfonos, direcciones y contraseñas. Mantiene cifras y fechas legibles. | `nerMode: "fast"`, `enableOcr: true`, `includeHidden: false`. En tablas: aplica `plan.suggested` (`SECRETO`→`omit`, categorías sensibles→`label`, resto→`keep`). En prosa: `suggest` (`SECRETO`→`suppress`, resto→`replace`). |
| **Financiero / Confidencial** | Todo lo de Estándar **+ oculta importes y salarios multiplicándolos por un factor secreto** (conserva porcentajes, rankings y sumas). | Igual que Estándar, pero en tablas toda columna con `plan.scalable && plan.category === "IMPORTE"` pasa automáticamente a `"scale"` (reversible con `__SCALE_FACTOR__`). En `PERSONA`/`CLIENTE` aplica `"link"` para mantener trazabilidad en conciliaciones. |
| **Máxima privacidad (IA local)** | Activa el detector neuronal offline para textos complejos, escala importes, generaliza fechas al año y vincula entidades entre documentos. | `nerMode: "onnx"`, `enableOcr: true`, `includeHidden: false`. En tablas: `IMPORTE` escalable → `"scale"`, `FECHA` generalizable → `"generalize"` (solo año), `PERSONA`/`CLIENTE` → `"link"`. |

> **Nota sobre compatibilidad en texto libre:** En documentos sin tablas (DOCX/PDF narrativos), el perfil *Financiero* informa claramente si no hay columnas escalables detectadas o activa la política de sustitución de importes detectados.

#### Paso 3 — Contrato del nuevo comando en `src/protocol.ts` y `src/worker.ts`

```ts
// Nuevo comando en src/protocol.ts
export type ProtectionProfile = "standard" | "financial" | "maximum";

| {
    op: "quickObfuscate";
    input: File | File[] | string;
    dictionary: { category: string; aliases: string[] }[];
    profile: ProtectionProfile;
    nerModeOverride?: NerMode;
    enableOcr: boolean;
    includeHidden?: boolean;
    baseUrl: string;
    font: string;
  }
```

**Algoritmo interno en `src/worker.ts`:**
1. Resuelve `effectiveNerMode = c.nerModeOverride ?? (c.profile === "maximum" ? "onnx" : "fast")`.
2. Ejecuta `ingestFiles(inputs, id, true)` y `rebuildEngine(id)` reportando progreso claro (`"Leyendo documento…"`, `"Detectando datos confidenciales…"`, `"Generando copia protegida…"`).
3. Aplica las decisiones automáticas sin intervención:
   - **Caso tabular (`columns.length > 0`):** construye `choices` desde `columns` aplicando las reglas del `profile` y ejecuta `applyColumns(...)` (que ya valida reglas, elimina `SECRETO` y ejecuta `engine.approve()`).
   - **Caso texto / mixto / multi-documento (`columns.length === 0`):** ejecuta la lógica de `op: "suggest"` (suprimiendo `SECRETO`, reemplazando el resto y vinculando identificadores exactos y menciones normalizadas) y llama a `engine.approve()`.
4. Ejecuta la exportación completa preservando formato:
   - Si `docs.length > 1` → ruta `exportBundle` (`expediente-ofuscado.zip`).
   - Si `docs.length === 1` → `rewriteSingleDocument(docs[0], approved, !!c.includeHidden, c.font)` (funciona para `.xlsx`, `.docx`, `.pdf`, `.csv`, `.tsv`, `.md`, `.json`, `.txt`).
5. **Invariante de seguridad preservado:** `engine.approvedDocument()` y `OutputGuard` validan toda la salida. Si aparece un `ResidualData` o `BlockConflict`, **el Worker rechaza el comando con `issue`**, la UI **no descarga nada** y muestra el panel de conflicto existente con acceso directo a la celda/bloque problemático.
6. Devuelve en `Reply`:
   - `bytes`, `mime`, `extension` (archivo ofuscado listo para descargar)
   - `responseMap: Array.from(approved.pairs)`, `mapCount`, `hasNumericMap`
   - `page: page()` (para que el usuario pueda pulsar *"Ajustar mapeo manualmente"* si lo desea sin volver a subir ni re-parsear el archivo)
   - `quickSummary`: `{ replacedCount, suppressedCount, scaledColumnCount, docCount, warningCount }`.

#### Paso 4 — Entrega coordinada de archivo ofuscado + clave `.pliegomap`

Para que el usuario reciba **ambos artefactos sin fricción** pero sin debilitar AES-GCM 256:

1. **Opción integrada antes del clic (opcional, colapsable o inline en la tarjeta de preparación):**
   - Campo opcional *"Contraseña para proteger la clave de recuperación"* con botón **«Generar segura»** (genera clave CSPRNG de 16 caracteres copiables en 1 clic) y selector de retención en navegador (ver Sección 3).
   - Si el usuario introduce o genera la contraseña **antes** de pulsar **«Ofuscar automáticamente y descargar»**:
     - El botón descarga automáticamente el archivo ofuscado (`nombre-ofuscado.ext` o `expediente-ofuscado.zip`) **y** cifra + descarga inmediatamente `clave-recuperacion-<fecha>.pliegomap` (y la guarda en la bóveda si la retención está activa), mostrando la clave generada con botón «Copiar contraseña».
2. **Si el usuario pulsa «Ofuscar automáticamente y descargar» sin contraseña previa (1 clic puro):**
   - Descarga inmediatamente el archivo ofuscado y muestra la vista de confirmación **«Documento protegido y descargado»** con:
     - Resumen humano de cambios (*«Se han sustituido 24 datos y ocultado 1 contraseña en 2 hojas»*).
     - Tarjeta destacada (no escondida al pie): **«Guarda tu clave para poder restaurar la respuesta de la IA»**, con botón «Generar contraseña segura» + botón primario **«Descargar clave (.pliegomap)»**.
     - Protección anti-pérdida (`beforeunload`): si `mapCount > 0` y el usuario intenta cerrar/recargar sin haber guardado ni descargado el `.pliegomap`, el navegador avisa antes de cerrar.
     - Botón secundario **«Revisar o ajustar detalles del mapeo»** que permite entrar a `stage === 1` con el caso ya cargado en el Worker.

### 2.3 Mejoras de claridad y microcopy para usuarios no técnicos

| Pantalla | Copy actual (técnico / denso) | Copy propuesto (claro / orientado a acción) |
|---|---|---|
| `ImportStage` (selector NER) | *Nivel 1 · NER rápido español (INE + contexto, <2 ms)* / *Nivel 2 · IA local neuronal (BETO ONNX int8, 100% offline)* | **Estándar** · Nombres, empresas, DNI, IBAN y correos (rápido) / **Máxima privacidad** · Análisis profundo offline con IA local |
| `ImportStage` (checkbox OCR) | *OCR local offline en PDFs escaneados e imágenes (spa/eng)* | *Leer texto en PDFs escaneados y fotos (sin internet)* |
| `ImportStage` (diccionario) | *Diccionario del caso · Una entidad por línea · CATEGORÍA\|nombre\|alias* | *Palabras extra a ocultar (opcional)* — con mini-asistente simple (campo «Palabra o nombre» + selector de tipo + botón «Añadir») manteniendo el formato de líneas debajo como opción avanzada. |
| `ColumnReview` (encabezado) | *¿Qué necesita ver la IA?* / *Revisar celda por celda* | *Revisa cómo se protegerá cada columna* / *Edición avanzada (celda a celda)* |
| `ColumnReview` (acción) | *En la copia* · *Ver tabla preparada* | *Cómo proteger esta columna* · *Aplicar y continuar* |
| `ResultStage` (bóveda) | *Bóveda cifrada y vuelta reversible* / *Guardar mapa de esta selección* | *Clave para recuperar los datos reales* / *Guardar clave de recuperación (.pliegomap)* |
| `ResultStage` (selección) | *Selección para copiar o exportar* / *Validar selección* | *Copiar una parte para pegar en el chat* / *Actualizar vista previa* |
| `RestoreWorkspace` | *Introduce la respuesta o el documento modificado por la IA…* | *Recupera los datos reales en la respuesta o archivo que te devolvió la IA* |

---

## 3. Valoración y diseño de guardado temporal en navegador con auto-borrado (TTL)

### 3.1 Separación de alcances: qué guardar temporalmente y qué NO

Conviene distinguir estrictamente tres tipos de datos antes de hablar de guardado temporal:

1. **Archivo original en claro:** **NUNCA debe persistirse en IndexedDB.** Permanece exclusivamente en la RAM del Worker mientras el caso está abierto y desaparece al cerrar la pestaña o el caso.
2. **Alcance A — Mapas de equivalencias cifrados (`pliego-mapas`):** Hoy ya se guardan en IndexedDB, pero **sin caducidad**. Añadir TTL automático (1 / 3 / 7 días) es una mejora neta de seguridad y cumplimiento (principio de minimización y limitación del plazo de conservación).
3. **Alcance B — Historial temporal de salidas ofuscadas (opcional / *opt-in*):** Guardar temporalmente la copia *ya ofuscada* (nunca la original) para poder re-descargarla o retomar la restauración sin volver a procesarla. Su utilidad es menor que el Alcance A y consume mucha más cuota.

### 3.2 Análisis riguroso (pros, contras, PC compartido y cuotas)

#### Ventajas (Pros)
- **Higiene automática de datos:** Elimina la acumulación indefinida de claves en `IndexedDB` sin depender de la memoria del usuario.
- **Continuidad de trabajo realista:** Las consultas complejas con IA o revisiones por equipo suelen cerrarse entre el mismo día y una semana después (1–7 días cubre >95% de los flujos).
- **Reducción de fricción en la restauración:** El usuario encuentra su clave reciente al volver en la pestaña «Restaurar desde IA» con cuenta atrás clara y opción de exportar `.pliegomap` si el expediente va a durar más.

#### Desventajas y limitaciones reales (Contras)
- **Sin borrado en segundo plano con el navegador cerrado:** IndexedDB no posee un *daemon* nativo de expiración. El barrido solo ocurre cuando se abre Pliego (o mediante temporizador mientras la pestaña está abierta). Si el usuario no vuelve a abrir la app, los registros cifrados siguen en disco hasta la próxima apertura o limpieza del perfil.
- **Borrado lógico vs. borrado físico en SSD:** `objectStore.delete()` o `clear()` marca registros como borrados en LevelDB/SQLite; la compactación física depende del motor del navegador y del controlador SSD. Por ello, **el cifrado previo AES-GCM-256 es irrenunciable**: sin la contraseña, los bloques residuales no son recuperables.
- **Riesgo de pérdida prematura de clave:** Si el mapa caduca a los 3 días y el usuario no descargó `.pliegomap`, el documento devuelto por la IA ya no podrá restaurarse automáticamente. Mitigación obligatoria: mostrar claramente la fecha de caducidad, destacar en ámbar cuando falten `< 24 h` y animar a descargar `.pliegomap` para proyectos largos.

#### Análisis de riesgos en PC compartido / entorno corporativo

| Escenario | Riesgo | Mitigación obligatoria |
|---|---|---|
| **Mismo perfil de Windows/navegador compartido** | Otro usuario abre Pliego y ve la lista de mapas en IndexedDB. | 1) Todos los mapas en IndexedDB se cifran con contraseña del usuario (`PBKDF2 600k + AES-GCM 256`). 2) **Cifrar también el título/etiqueta** (o no usar el nombre real del archivo en claro) para que otro usuario ni siquiera vea nombres de clientes en el desplegable. 3) Ofrecer modo **«No guardar en este navegador (PC compartido)»** que omite IndexedDB y entrega solo `.pliegomap`. |
| **Clave efímera automática sin contraseña** | Si se guarda una `CryptoKey` en IndexedDB para evitar pedir contraseña en un guardado temporal multi-día, **cualquier persona con acceso al mismo perfil del navegador puede descifrar los datos**. | **Prohibido** guardar claves efímeras sin contraseña para persistencia de varios días en mapas reversibles. Una clave efímera sin contraseña (`extractable: false` en RAM o `sessionStorage`) solo es aceptable para la **sesión activa de la pestaña** (muere al cerrarla). Toda persistencia de 1/3/7 días en IndexedDB con equivalencias reales exige contraseña del usuario. |
| **Olvido al terminar en sala/equipo ajeno** | El usuario cierra sin limpiar. | Botón visible **«Eliminar todos los archivos temporales ahora»** + opción de TTL corto (`1 día` o `Solo esta sesión`). |

#### Cuotas y límites de IndexedDB por navegador

| Navegador | Cuota típica de IndexedDB | Comportamiento bajo presión / restricciones |
|---|---|---|
| **Chrome / Edge (Chromium)** | Hasta ~60% del espacio libre en disco del volumen para el origen en modo normal. En **modo incógnito**, cuota muy reducida (a menudo ~100–500 MiB basada en RAM). | Sujeto a *eviction* automática en modo `best-effort` si el disco se llena. |
| **Firefox** | Hasta 10% del disco libre o tope por grupo eTLD+1 (hasta ~10 GiB en discos grandes). | *Eviction* LRU por origen si supera límite global. |
| **Safari / WebKit** | ~1 GiB (o fracción del disco según versión). | **ITP elimina IndexedDB tras 7 días sin interacción** en ese origen (coincide con TTL máximo de 7 días, pero conviene avisar en Safari para expedientes largos). |

**Impacto real en Pliego y recomendación de límites:**
- **Mapas (`ResponsePair[]`):** Un mapa típico de 20–500 equivalencias ocupa **2 KB – 150 KB** cifrado. Incluso 100 mapas ocupan < 15 MiB (riesgo de cuota prácticamente nulo).
- **Archivos temporales ofuscados (Alcance B):** Un expediente de 3 archivos de 8 MiB ocupa ~24 MiB; 5 expedientes ya son ~120 MiB y pueden disparar `QuotaExceededError` en modo incógnito o equipos con poco disco.
- **Veredicto técnico:**
  - **Activar por defecto (Fase 2):** TTL configurable (1 / 3 / 7 días) en **Alcance A (mapas cifrados en `pliego-mapas`)**, con opción *«No guardar en navegador (solo descargar `.pliegomap`)»*.
  - **Mantener *opt-in* desactivado por defecto (Fase 3 o bajo preferencia explícita):** Alcance B (copias temporales de salida ofuscada), con cuota máxima propia de la app de **50 MiB** (máx. 10 artefactos), consulta previa a `navigator.storage?.estimate()` y poda LRU ante `QuotaExceededError`.

### 3.3 Diseño técnico concreto del almacenamiento con TTL

#### 1) Evolución retrocompatible del esquema IndexedDB (`src/local-maps.ts`)

Subir la base `"pliego-mapas"` de versión `1` a versión `2` en `onupgradeneeded`:

```ts
// Object Store 1: "mapas" (keyPath: "id", nuevo índice: "by_expiresAt")
interface StoredMapV2 {
  id: string;
  version: 1 | 2;               // v1 = legado sin cifrado de label ni TTL obligatorio
  salt: Uint8Array<ArrayBuffer>; // 16 bytes CSPRNG
  iv: Uint8Array<ArrayBuffer>;   // 12 bytes CSPRNG
  encrypted: ArrayBuffer;        // v2 cifra JSON({ label?, pairs }) con AES-GCM-256
  label?: string;                // Solo en v1 legado o alias genérico no sensible en v2
  createdAt: number;             // Epoch ms
  expiresAt: number | null;      // Epoch ms (por defecto createdAt + ttlDays * 86_400_000)
  ttlDays?: 1 | 3 | 7;           // Opción elegida al guardar
}

// Object Store 2 (opcional si se habilita Alcance B): "temporales" (keyPath: "id", índice: "by_expiresAt")
interface StoredTempArtifact {
  id: string;
  mapId?: string;                // Enlace opcional al mapa correspondiente
  createdAt: number;
  expiresAt: number;             // Obligatorio (1, 3 o 7 días)
  sizeBytes: number;             // Para controlar techo de 50 MiB
  salt: Uint8Array<ArrayBuffer>;
  iv: Uint8Array<ArrayBuffer>;
  encrypted: ArrayBuffer;        // Cifra { filename, mime, bytesBase64/binario } del archivo YA OFUSCADO
}
```

#### 2) Endurecimiento criptográfico del TTL (AAD vinculado)
- En registros `version: 2`, el AAD de `AES-GCM-256` pasa a incluir la versión y la expiración:
  ```ts
  additionalData = new TextEncoder().encode(`pliego/mapa/2/${id}/${expiresAt ?? "none"}`)
  ```
  Así se evita que alguien modifique `expiresAt` en IndexedDB para eludir la caducidad o trasplante un registro a otro `id`.
- El `label` real del documento se cifra **dentro** del payload JSON (`{ label, pairs }`) en v2, dejando visible en el selector de la bóveda una referencia segura (p. ej. `Mapa #A4F2 · 15 dic 2026 · Expira en 6 días` o una etiqueta neutra explícitamente introducida por el usuario).
- `exportEncryptedMap()` sigue emitiendo `.pliegomap` portable (`version: 1` o `version: 2` retrocompatible en `importEncryptedMap()`, sin forzar expiración al archivo descargado por el usuario en su disco).

#### 3) Barrido automático al arrancar y en tiempo de ejecución

Añadir en `src/local-maps.ts`:
- `purgeExpiredStorage(now = Date.now()): Promise<{ deletedMaps: number; deletedTemps: number }>`:
  - Abre transacción `readwrite` sobre `"mapas"` (y `"temporales"` si existe).
  - Recorre el índice `by_expiresAt` con `IDBKeyRange.upperBound(now)` y elimina todos los registros cuya `expiresAt <= now`.
- `purgeAllTemporaryStorage(): Promise<{ deletedMaps: number; deletedTemps: number }>`:
  - Ejecuta `store.clear()` en `"mapas"` y `"temporales"` (botón **«Eliminar todos los archivos temporales ahora»**).
- **Puntos de disparo automáticos:**
  1. **Al arrancar la aplicación** (`useEffect` inicial en `src/main.tsx`), silencioso y no bloqueante.
  2. **Al abrir la bóveda / pestaña «Restaurar desde IA»** (`MapLibrary.tsx:refresh()`), antes de renderizar la lista.
  3. **Verificación defensiva en `unlockMap(id, password)`:** si `data.expiresAt !== null && Date.now() >= data.expiresAt`, borra el registro de inmediato y lanza un error claro indicando que caducó y fue eliminado.
  4. **Temporizador ligero en pestaña abierta** (`setInterval` cada 15 min) por si Pliego permanece abierto varios días seguidos.

#### 4) Interfaz de usuario del TTL y borrado inmediato

- **Selector de retención al guardar el mapa** (tanto en modo exprés como en `SaveSelectionMap`):
  - `1 día` · `3 días` · `7 días (recomendado)` · `Solo descargar .pliegomap (no guardar en navegador)`
  - Preferencia de TTL por defecto: `7 días` (en PC compartido el usuario puede cambiar en 1 clic a `Solo descargar .pliegomap`).
- **Indicador visual de tiempo restante** en cada entrada de `MapLibrary`:
  - Formato humano claro: `Caduca en 6 días`, `Caduca en 18 h` (badge ámbar de advertencia cuando `< 24 h`), `Caduca en < 1 h`.
  - Botón directo junto al badge: `Descargar copia (.pliegomap)` por si el usuario necesita conservarlo más tiempo.
- **Botón de borrado inmediato global:**
  - Visible en `MapLibrary` (tanto en `ImportStage` como en «Restaurar desde IA») cuando haya al menos 1 registro guardado:
    - Etiqueta exacta: **«Eliminar todos los archivos temporales ahora»**
    - Confirmación en línea de 1 paso (*«Se borrarán N elementos guardados en este navegador. No podrás restaurar sus archivos salvo que tengas la copia `.pliegomap`.»* → `Confirmar borrado total` / `Cancelar`).
    - Al confirmar: limpia IndexedDB, vacía el estado React (`pairs`, `entries`, `password`) y muestra mensaje `role="status"` confirmando la eliminación.

---

## 4. Plan de implementación recomendado para Fase 2 y matriz de no-regresión

### Secuencia de cambios (sin romper las 135 pruebas Vitest ni las 35 E2E Playwright)

1. **Bloque A — Criptografía, TTL y seguridad local (`src/local-maps.ts`, `public/_headers`, `vercel.json`, `scripts/serve.mjs`):**
   - Migración `pliego-mapas` v1 → v2 con `createdAt`, `expiresAt`, índice `by_expiresAt`, `purgeExpiredStorage()`, `purgeAllTemporaryStorage()`, validación de tamaño en `importEncryptedMap()`, y cifrado de `label` en v2.
   - Mantener compatibilidad total de firma en `saveMap(pairs, password, signal, label?, options?)` para no romper llamadas ni pruebas actuales.
   - Añadir cabeceras faltantes (`X-Content-Type-Options`, `Permissions-Policy`, `Cross-Origin-Resource-Policy`).
2. **Bloque B — Comando `quickObfuscate` en Worker (`src/protocol.ts`, `src/worker.ts`):**
   - Implementar `op: "quickObfuscate"` reutilizando `planColumns`, `applyColumns`, `suggest`, `engine.approve()`, `rewriteSingleDocument` y `exportBundle`.
   - Añadir tests unitarios en Vitest cubriendo perfiles `standard` / `financial` / `maximum`, bloqueo ante `ResidualData`/`BlockConflict`, y generación de mapa reversible completo.
3. **Bloque C — UX modo exprés y microcopy claro (`src/ui/ImportStage.tsx`, `src/ui/MapLibrary.tsx`, `src/ui/ResultStage.tsx`, `src/main.tsx`):**
   - Integrar el flujo de 1 clic («Ofuscar automáticamente y descargar») manteniendo «Revisar y personalizar mapeo» como botón secundario y preservando los selectores/rutas usadas por las 35 pruebas E2E actuales.
   - Integrar selector TTL (1/3/7 días / no guardar), badge de tiempo restante, generador de contraseña segura, aviso `beforeunload` si el mapa no se guardó, y botón **«Eliminar todos los archivos temporales ahora»**.
   - Añadir nueva suite E2E Playwright específica (p. ej. `tests/e2e/quick-flow-and-ttl.spec.ts`) verificando en navegador real: ofuscación en 1 clic, descarga de documento + `.pliegomap`, expiración TTL, barrido automático al arrancar y borrado total inmediato.
