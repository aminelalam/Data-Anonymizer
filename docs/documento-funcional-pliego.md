# Documento Funcional · Pliego (Ofuscador Local de Documentos para IA)

| Campo | Valor |
|---|---|
| **Producto** | Pliego (`ofuscador-local`, v0.1.0) |
| **Ámbito** | Consultoría y operaciones corporativas (Minsait) |
| **Repositorio de referencia** | `https://github.com/aminelalam/Data-Anonymizer` |
| **Estado del documento** | v2.0 · Fase 2 implementada y verificada (148 Vitest + 38 Playwright E2E en verde) |
| **Fecha** | 2026-12-15 |

---

## 1. Propósito y propuesta de valor

**Pliego** es una aplicación web **100 % local y sin conexión** que permite proteger documentos confidenciales antes de compartirlos con herramientas de Inteligencia Artificial (ChatGPT, Claude, Gemini, Copilot, Azure OpenAI, etc.) y **restaurar automáticamente los datos originales** cuando la IA devuelve una respuesta de texto o un documento modificado.

En proyectos de consultoría (finanzas, RRHH, legal, operaciones, compras, tecnología o salud), los equipos se enfrentan habitualmente a un dilema: **exponer información confidencial de clientes** o **anonimizar manualmente** rompiendo tablas, fórmulas, relaciones entre documentos y proporciones numéricas.

Pliego resuelve el ciclo completo **de ida y vuelta** ejecutándose íntegramente en el navegador del usuario (Web Workers + WebAssembly + ONNX Runtime Web), sin enviar un solo byte a servidores externos:

```text
Documento original (.xlsx, .xlsm, .docx, .pptx, .pdf, .csv, .eml, imagen…)
        │
        ▼  1. Análisis 100 % local (Reglas + NER español + BETO ONNX + OCR offline)
Flujo en 1 clic (Micro/Medio/Macro) o Revisión guiada (etiquetas, escalado, supresión)
        │
        ▼  2. OutputGuard + Exportación en formato original + Mapa cifrado TTL (.pliegomap)
Consulta con la IA (mantiene estilos, fórmulas, diapositivas, ratios y coherencia)
        │
        ▼  3. Vuelta: pegar respuesta del chat o subir documento editado por IA
Documento o texto restaurado con los datos reales + aportación de la IA
```

> **Compromiso verificable:** Pliego no promete un «anonimato automático absoluto» sin criterio humano. Su compromiso es **seudonimizar y proteger entidades con trazabilidad**, mostrar de forma transparente el resultado exacto antes de compartirlo, validar la salida mediante un guardián independiente (`OutputGuard`) y preservar la utilidad analítica del documento.

---

## 2. Alcance funcional (Implementado y verificado · Fase 2)

### 2.1 Capacidades implementadas y verificadas en código

- **Ejecución 100 % local y sin red:** todo el parseo, detección, OCR, redacción de píxeles, transformación, validación y cifrado se ejecuta en el navegador del usuario bajo política CSP estricta (`default-src 'none'`), sin backend ni telemetría.
- **Flujo rápido en 1 clic (sin pantalla de mapeo) y perfiles Micro / Medio / Macro:**
  - Selector **"Nivel de ofuscación"** (`Micro` / `Medio` / `Macro`, definido en `src/core/profiles.ts`), checkbox **"Modo rápido en 1 clic"** y botón **"Ofuscar directamente (sin mapeo)"** tanto para archivos como para texto pegado.
  - Ejecuta mediante el comando `op: "quickObfuscate"` del Web Worker la detección, aplicación de políticas del perfil, validación `OutputGuard`, reescritura en formato original (o `.zip` multi-documento) y salto directo a Stage 2 (Resultado) sin pasar por la pantalla de revisión/mapeo.
- **Ingesta multi-formato (hasta 25 MiB por archivo) y expedientes multi-documento:**
  - Soporte verificado para `.xlsx`, **`.xlsm`** (con purga automática de macros `xl/vbaProject.bin` al exportar a `.xlsx` limpio), `.docx`, **`.pptx`** (diapositivas en orden real, tablas, notas del presentador, gráficos, libros incrustados y OCR offline de `ppt/media/*`), `.pdf` (nativo y escaneado), `.csv`, `.tsv`, `.txt`, `.md`, `.json`, `.eml`, imágenes (`.png`, `.jpg`, `.jpeg`, `.webp`) y texto pegado.
  - Varios archivos pueden procesarse juntos como expediente compartiendo diccionario de etiquetas y descargarse en un único `.zip`.
- **Detección híbrida seleccionable (3 niveles):**
  - *Solo reglas exactas (`rules`)*: patrones deterministas (DNI/NIE con letra, CIF con dígito de control, IBAN, tarjetas Luhn, NUSS, correos, teléfonos, IPv4, direcciones y secretos JSON/YAML/ENV/JWT/Bearer/Stripe/Google/PEM) y diccionario del caso.
  - *Nivel 1 · Rápido español (`fast`, < 2 ms)*: reglas exactas + nomenclátor español (INE) + heurísticas de contexto corporativo y narrativa.
  - *Nivel 2 · IA neuronal local (`onnx`)*: modelo transformer BETO cuantizado int8 en español (`onnxruntime-web`) 100 % offline para nombres propios, organizaciones y lugares sin pistas de cabecera ni tratamiento.
- **OCR 100 % offline y redacción destructiva de píxeles en imágenes:**
  - Reconocimiento óptico de caracteres en imágenes, PDFs escaneados e imágenes incrustadas en `.pptx` (`ppt/media/*`, tope 20 imágenes) mediante `tesseract.js` WASM local (`spa` + `eng`).
  - Redacción destructiva real de píxeles (`src/image-rewrite.ts` con `OffscreenCanvas` + `createImageBitmap`) que sobreescribe los rectángulos sensibles y borra metadatos EXIF/XMP al re-codificar la imagen.
- **Conservación del formato original (Vía 1 · Reescritura in-place):**
  - `.xlsx` y `.xlsm`: conserva hojas, estilos, anchos y fórmulas seguras, elimina comentarios, metadatos, `docProps/thumbnail.*` y, en `.xlsm`, elimina automáticamente `xl/vbaProject.bin` exportando un `.xlsx` seguro sin macros (`stripXlsmMacros`).
  - `.docx`: conserva estilos, negritas, tablas, encabezados y pies, eliminando `<w:del>`, miniaturas y metadatos de autor.
  - `.pptx`: reescritura OOXML in-place de párrafos `<a:t>`, tablas `<a:tbl>`, notas y gráficos preservando diseño/temas y eliminando miniaturas/metadatos (`rewritePptxInPlace`).
  - `.pdf`: redacción física sobre streams de contenido (`Tj`/`TJ`) para evitar texto confidencial oculto seleccionable manteniendo el diseño visual.
  - Imágenes (`.png`, `.jpg`, `.jpeg`, `.webp`): descarga directa de la imagen con píxeles redactados destructivamente.
- **Exportación de selección o rango (Vía 2):** selección por tabla, rango rectangular (`B2:D4`) o párrafos con salida validada para portapapeles (JSON compacto en tablas / texto plano en prosa), `.txt` UTF-8, `.csv`, `.xlsx` reconstruido o `.pdf` limpio con fuente empaquetada (`NotoSans-Regular.ttf`).
- **Etiquetas semánticas y escalado numérico proporcional:** generación de etiquetas significativas por cabecera (`[PERSONA_1]`, `[CLIENTE_1]`, `[CENTRO_COSTE_1]`, `[COL_A_1]`) y escalado de columnas numéricas por un factor secreto común por caso que conserva porcentajes, márgenes, rankings y ratios, siendo 100 % reversible.
- **Restauración completa y almacén local cifrado con caducidad automática (TTL):**
  - Restauración en una sola pasada de respuestas de chat y de archivos editados por la IA (`.xlsx`, `.xlsm`, `.docx`, `.pptx`, `.pdf`, `.csv`, `.txt`).
  - Mapas cifrados con **AES-GCM 256 bits** (PBKDF2-SHA-256, 600.000 iteraciones) en IndexedDB (`pliego-mapas` v2 con store separado `expiracion`), **caducidad automática configurable** (1, 3, 7 días por defecto o sin caducidad), purga automática (`purgeExpiredMaps`), borrado total en 2 pasos (`purgeAllMaps`) y archivo portátil `.pliegomap` con límite de importación `<= 5 MiB`.
- **Despliegue Azure Static Web Apps y Servidor MCP local + Azure OpenAI:**
  - Configuración completa de Azure SWA (`public/staticwebapp.config.json`) y workflow CI/CD (`.github/workflows/azure-static-web-apps.yml`).
  - Servidor MCP local `mcp/pliego-mcp.mjs` (Node.js ESM sin dependencias externas, protocolo `stdio` JSON-RPC 2.0) con `pliego_ofuscar_texto`, `pliego_restaurar_texto` y `pliego_consultar_azure_seguro`.

### 2.2 Verificación integral en verde (Fase 2)

| Capa de verificación | Comando | Resultado verificado |
|---|---|---|
| **Pruebas unitarias, core, adaptadores, TTL, PPTX/XLSM y MCP** | `npm run test` (Vitest) | **16 archivos, 148 / 148 pruebas aprobadas** |
| **Compilación TypeScript estricta y build estático** | `npm run build` (`tsc --noEmit && vite build && node scripts/notices.mjs`) | **Exit 0** (`dist/` completo con `staticwebapp.config.json` y chunks lazy de `pptx` e `image-rewrite`) |
| **Pruebas End-to-End en navegador real (Chromium)** | `npm run e2e` (Playwright) | **38 / 38 pruebas aprobadas** (incl. flujo rápido 1-clic con TTL, PPTX ofuscado + restaurado in-place y redacción destructiva PNG con 0 peticiones externas) |

---

## 3. Perfiles de usuario

| Perfil | Objetivo principal | Funcionalidades clave utilizadas |
|---|---|---|
| **Consultor / Analista de negocio** | Preparar Excels, PowerPoints, Word, PDFs o correos de cliente para analizarlos con IA y recuperar resultados reales. | Niveles Micro/Medio/Macro, revisión por columnas, etiquetas semánticas, escalado proporcional, Vía 1 in-place y `.pliegomap` con TTL. |
| **Usuario de consulta rápida (1 clic)** | Proteger un documento o extracto en segundos sin revisar columna a columna ni configurar mapas. | Modo rápido en 1 clic (`quickObfuscate`), selector Micro/Medio/Macro, validación `OutputGuard` automática y descarga/copia directa. |
| **Gestor de expedientes (Legal / Compras / RRHH)** | Proteger simultáneamente varios documentos de un mismo caso manteniendo coherencia de etiquetas entre contrato, presentación, facturas y anexos. | Expedientes multi-documento (`addFiles`), diccionario compartido, exportación en `.zip`, búsqueda y filtros globales. |
| **Responsable de Cumplimiento / DPO / Seguridad** | Auditar que ningún dato sensible sale del equipo local, que los mapas caducan automáticamente y que las cabeceras/cifrado cumplen estándares corporativos. | CSP estricta (`default-src 'none'`), `OutputGuard`, caducidad TTL (1/3/7 días) y purga total en 2 pasos, cifrado AES-GCM 256 y borrado EXIF/XMP. |
| **Arquitecto / Equipo TI Minsait** | Publicar Pliego en Azure Static Web Apps con Entra ID e integrar el servidor MCP local con Azure OpenAI en IDEs/asistentes corporativos. | `public/staticwebapp.config.json`, `.github/workflows/azure-static-web-apps.yml`, `mcp/pliego-mcp.mjs` y suite completa de 148 + 38 tests. |

---

## 4. Flujos funcionales: Modo Rápido en 1 clic y Modo Guiado

### 4.1 Flujo Rápido en 1 clic (sin pantalla de mapeo) — *Implementado*

Disponible directamente desde la pantalla de **Entrada (`ImportStage`)** tanto para archivos como para texto pegado:

1. El usuario selecciona el **Nivel de ofuscación** (`Micro`, `Medio` o `Macro`).
2. Activa la casilla **"Modo rápido en 1 clic"** (o pulsa **"Ofuscar directamente (sin mapeo)"**).
3. El Web Worker ejecuta el comando `op: "quickObfuscate"`:
   - Parsea el documento (o expediente multi-documento) y ejecuta detección según el perfil seleccionado (`rules`, `fast` u `onnx` + OCR si aplica).
   - Deriva automáticamente las políticas de columnas mediante `choicesForProfile()` respetando invariantes de seguridad (`SECRETO` siempre suprimido).
   - Ejecuta la validación independiente `OutputGuard`.
   - Reescribe el archivo en su formato original (`.xlsx`, `.xlsm -> .xlsx`, `.docx`, `.pptx`, `.pdf`, imagen redactada o `.zip`) y presenta directamente la pantalla de **Resultado (Stage 2)** lista para copiar o descargar.
4. El usuario puede decidir no guardar mapa alguno (uso rápido) o, si lo desea, guardar el mapa cifrado con caducidad automática (TTL) desde la propia vista de resultado.

### 4.2 Flujo Guiado Reversible (4 etapas) — *Implementado*

1. **Etapa 0 · Entrada (`ImportStage`):** carga de uno o varios archivos (hasta 25 MiB) o pegado de texto, selección de perfil (`Micro` / `Medio` / `Macro`) o ajuste fino de NER/OCR, diccionario de alias y pestaña **Restaurar desde IA** en primer plano.
2. **Etapa 1 · Revisión (`ColumnReview`, `TextReview`, `DetailedReview`, `NumberReview`):**
   - Revisión tabular por columnas (*Original local → Ejemplo de copia*) con políticas `keep`, `label`, `link`, `scale`, `generalize` y `omit`.
   - Revisión avanzada por bloques en prosa, diapositivas y expedientes multi-documento con búsqueda global, filtros (`all`, `pending`, `findings`, `clean`, `ocr`), marcado manual (`labelTerm`/`labelAll`), conflictos solapados y avisos de cobertura.
3. **Etapa 2 · Resultado (`ResultStage`, `OutputPreview`, `SheetSelector`, `MapLibrary`):**
   - Validación obligatoria de `OutputGuard`.
   - **Vía 1:** descarga directa del archivo original ofuscado (`.xlsx`, `.xlsm -> .xlsx` sin macros, `.docx`, `.pptx`, `.pdf`, imagen redactada o `.zip`).
   - **Vía 2:** selección de tabla, rango rectangular (`B2:D4`) o párrafos con salida a portapapeles, `.txt`, `.csv`, `.xlsx` o `.pdf`.
   - **Custodia temporal (`MapLibrary`):** guardado cifrado en IndexedDB seleccionando caducidad (1, 3, 7 días por defecto o sin caducidad), exportación portátil `.pliegomap` y botón de borrado total en 2 pasos.
4. **Etapa 3 · Restauración (`RestoreWorkspace`):** restauración en una sola pasada de respuestas de chat o archivos editados por IA (`.xlsx`, `.xlsm`, `.docx`, `.pptx`, `.pdf`, `.csv`, `.txt`) con reversión exacta de etiquetas y escalado numérico proporcional.

---

## 5. Matriz de formatos implementados y verificados

| Formato | Extensión | Estado | Lectura e inspección local | Exportación / Reescritura (Vía 1 y Vía 2) | Restauración desde IA | Notas y salvaguardas |
|---|---|---|---|---|---|---|
| **Excel moderno** | `.xlsx` | **Implementado** | Hojas visibles, ocultas y muy ocultas, filas/cols ocultas, valor visible, tipo, fórmula/caché, comentarios y enlaces. | Vía 1 in-place (estilos, anchos, fórmulas seguras; purga comentarios, metadatos y `docProps/thumbnail.*`); Vía 2 por rango. | Sí (in-place `.xlsx`). | Límite de archivo 25 MiB; 32.767 caracteres/celda en Excel. |
| **Excel con macros** | `.xlsm` | **Implementado** | Lectura completa de hojas/celdas reutilizando el lector Excel + detección de proyecto VBA. | **Purga automática de macros (`stripXlsmMacros`)**: elimina `xl/vbaProject.bin` y exporta un `.xlsx` limpio y seguro para IA. | Sí (`.xlsm` soportado en `restoreDocumentFile`). | Las macros nunca se ejecutan ni se exportan en el libro entregado a la IA. |
| **Word moderno** | `.docx` | **Implementado** | Lector SAX OOXML: párrafos, tablas, encabezados, pies, comentarios y control de cambios (`<w:ins>`/`<w:del>`). | Vía 1 in-place (negritas, tablas, estilos; purga `<w:del>`, miniaturas y metadatos); Vía 2 texto/PDF/XLSX. | Sí (in-place `.docx`). | Maneja *runs* XML partidos. |
| **PowerPoint** | `.pptx` | **Implementado** | Orden real de diapositivas (`ppt/presentation.xml`), párrafos `<a:t>`, tablas `<a:tbl>`, notas (`hidden: true`), gráficos (`ppt/charts/chart*.xml`), libros incrustados (`ppt/embeddings/*.xlsx`) y OCR offline de `ppt/media/*` (máx. 20 imágenes). | Vía 1 in-place (`rewritePptxInPlace`) conservando temas, maquetación y tablas; purga miniaturas y metadatos de autor. | Sí (in-place `.pptx` mediante `restorePptxInPlace`). | Verificado en pruebas Vitest y E2E Playwright (ofuscación + restauración). |
| **PDF nativo y mixto** | `.pdf` | **Implementado** | Extracción con `pdfjs-dist` por página y coordenadas (`PdfTextSpan`); detección de páginas sin texto. | Vía 1 redacción física en streams (`Tj`/`TJ`, 0 texto oculto seleccionable); Vía 2 PDF limpio (`pdf-lib`). | Sí (in-place `.pdf`). | Páginas escaneadas procesables con OCR offline. |
| **PDF escaneado e imágenes** | `.pdf` (imagen), `.png`, `.jpg`, `.jpeg`, `.webp` | **Implementado** | OCR 100 % offline (`tesseract.js` WASM, `spa` + `eng`) devolviendo `OcrImageBox` y confianza. | **Redacción destructiva de píxeles** (`src/image-rewrite.ts` con `OffscreenCanvas` + `createImageBitmap`) eliminando metadatos EXIF/XMP; también exportación textual/PDF. | Sí en salida textual. | Verificado E2E en PNG real con 0 peticiones externas. |
| **Texto tabulado** | `.csv`, `.tsv` | **Implementado** | Autodetección de delimitador (`;`, `,`, `\t`), comillas escapadas, saltos internos y huecos. | Vía 1 / Vía 2 en `.csv`, `.xlsx`, JSON compacto o `.txt`. | Sí (texto y `.csv`). | Conserva ceros iniciales e identificadores como texto visible. |
| **Texto, Markdown, JSON** | `.txt`, `.md`, `.json` | **Implementado** | UTF-8 estricto; detección especializada de secretos JSON/ENV/YAML/JWT/Bearer/Stripe/Google/PEM. | Vía 1 / Vía 2 (copia directa, `.txt`, `.pdf`, `.xlsx`). | Sí (compatible con escapes Markdown y miles). | Decodificación corrupta rechazada de forma recuperable. |
| **Correo electrónico** | `.eml` | **Implementado** | `postal-mime` + `htmlparser2` inerte: participantes, asunto, cuerpos texto/HTML, firma/historial e inventario local de adjuntos. | Selección controlada evitando duplicar conversación ni exportar adjuntos automáticamente. | Sí sobre texto/respuesta. | Cero carga de imágenes ni enlaces remotos. |
| **Expediente múltiple** | Varios archivos -> `.zip` | **Implementado** | Procesa varios documentos bajo un único `CaseEngine` y diccionario compartido. | Paquete `.zip` (`fflate`) manteniendo coherencia de etiquetas entre documentos. | Sí por archivo o texto con el mapa compartido. | Compatible también con `quickObfuscate`. |

---

## 6. Niveles de ofuscación implementados: Micro, Medio y Macro (`src/core/profiles.ts`)

Los tres perfiles definidos en `PROFILES` y aplicados mediante `choicesForProfile()` están disponibles en la interfaz de Entrada (tanto en Modo Guiado como en Modo Rápido en 1 clic) y en el servidor MCP:

| Dimensión | `micro` · Solo patrones críticos | `medio` · Recomendado (Estándar Consultoría) | `macro` · Máxima privacidad |
|---|---|---|---|
| **Motor de detección (`nerMode`)** | `rules` (reglas deterministas locales, sin NER). | `fast` (reglas + NER español rápido INE). | `onnx` (IA neuronal local BETO ONNX int8). |
| **OCR offline (`enableOcr`)** | Desactivado (`false`). | Activado (`true`). | Activado (`true`). |
| **Secretos y credenciales (`SECRETO`)** | **Supresión obligatoria (`omit`)** fuera del mapa. | **Supresión obligatoria (`omit`)** fuera del mapa. | **Supresión obligatoria (`omit`)** fuera del mapa. |
| **Identificadores directos** (DNI/NIE, CIF, IBAN, tarjetas, teléfonos, correos) | Etiqueta semántica reversible. | Etiqueta semántica reversible. | Etiqueta semántica reversible. |
| **Personas y Clientes (`linkEntities`)** | Etiquetado independiente (`label`, `linkEntities: false`). | Vinculación coherente entre apariciones (`link`, `linkEntities: true`). | Vinculación coherente (`link`, `linkEntities: true`) + detección BETO sin pistas. |
| **Importes (`amountAction`)** | Conservación exacta (`keep`). | **Escalado proporcional reversible (`scale`)** preservando ratios y fórmulas. | **Escalado proporcional reversible (`scale`)** preservando ratios y fórmulas. |
| **Fechas (`dateAction`)** | Conservación exacta (`keep`). | Conservación exacta (`keep`). | **Generalización al año (`generalize`)**. |

---

## 7. Seguridad, privacidad y cifrado local con caducidad (TTL)

### 7.1 Principios arquitectónicos y endurecimiento verificado

1. **Procesamiento 100 % local (Zero Data Exfiltration):** ningún documento ni texto confidencial abandona el equipo. Todo el procesamiento corre en un **Web Worker dedicado por caso** (`src/worker.ts`), aislado de la UI y terminable en milisegundos al cancelar/cerrar.
2. **Política CSP y cabeceras de seguridad:** configuradas de forma consistente en servidor local (`scripts/serve.mjs`), producción Vite (`vite.config.ts`), Vercel (`vercel.json`) y Azure SWA (`public/staticwebapp.config.json`):
   - `Content-Security-Policy`: `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`
   - `Referrer-Policy: no-referrer`
   - `X-Content-Type-Options: nosniff`
   - `Permissions-Policy: camera=(), microphone=(), geolocation=()` (en `vercel.json`) y `X-Frame-Options: DENY` (en `public/staticwebapp.config.json`).
3. **Límites preventivos de admisión (`LIMITS` en `src/adapters/types.ts`):**
   - Tamaño máximo de archivo de entrada: **25 MiB** (`inputBytes`)
   - Expansión ZIP máxima total / por entrada: **64 MiB / 12 MiB** (`expandedBytes` / `entryBytes`) con comprobación real de bytes descomprimidos y CRC (`src/adapters/archive.ts`)
   - Límites máximos: **2.048** entradas ZIP, **256** hojas, **250** páginas PDF, **50.000** bloques, **6.000.000** caracteres totales (**500.000** por bloque), **20** imágenes OCR por `.pptx` y **60 segundos** por etapa de lectura.
4. **Higiene de artefactos exportados:**
   - Eliminación automática de `xl/vbaProject.bin` en `.xlsm`, eliminación de `docProps/thumbnail.*`, metadatos de autor, comentarios y `<w:del>`.
   - Redacción física sobre streams PDF (`Tj`/`TJ`) y pintura destructiva real de píxeles en imágenes eliminando metadatos EXIF/XMP.
5. **Control independiente de salida (`OutputGuard`):** `src/core/validation.ts` verifica cada salida antes de habilitar copia o descarga, bloqueando literales ocultados, alias, homónimos no autorizados y secretos.

### 7.2 Cifrado local y caducidad automática de mapas (`src/local-maps.ts`, `src/ui/MapLibrary.tsx`)

- **Cifrado autenticado:** **AES-GCM de 256 bits** (Web Crypto API) con derivación **PBKDF2-SHA-256** a **600.000 iteraciones**, sal aleatoria de **16 bytes**, IV aleatorio de **12 bytes**, AAD `"pliego/mapa/1/" + id` y contraseña mínima de **10 caracteres**.
- **Almacén IndexedDB v2 con TTL:** base de datos `"pliego-mapas"` versión 2 con store `"mapas"` y store separado `"expiracion"`.
  - **Caducidad seleccionable ("Caducidad en este navegador"):** **7 días por defecto (`DEFAULT_TTL_DAYS = 7`)**, configurable a **1 día**, **3 días**, **7 días** o **sin caducidad**.
  - **Visualización y purga:** la biblioteca muestra el tiempo restante de cada mapa, purga automáticamente los caducados (`purgeExpiredMaps()`), rechaza desbloqueo de mapas expirados (`EXPIRED_MAP_ERROR`) y ofrece un botón de confirmación en 2 pasos **"Eliminar todos los mapas guardados"** (`purgeAllMaps()`).
- **Portabilidad acotada:** exportación/importación en formato JSON cifrado `.pliegomap` con límite de tamaño de importación **`MAX_IMPORT_BYTES = 5 MiB`**. Los secretos suprimidos y generalizaciones irreversibles nunca se almacenan en el mapa.

---

## 8. Despliegue corporativo en Microsoft Azure (Implementado)

Pliego está preparado para desplegarse como aplicación estática pura (**Zero-Upload**) en **Azure Static Web Apps**, sin servidores de aplicación ni bases de datos en la nube:

- **Configuración Azure SWA (`public/staticwebapp.config.json`):**
  - `globalHeaders` con CSP estricta (`'wasm-unsafe-eval'`, `connect-src 'self'`), `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff` y `X-Frame-Options: DENY`.
  - Declaración explícita de `mimeTypes` para `.wasm`, `.onnx`, `.gz`, `.mjs`, `.js`, `.json`, `.txt`, `.ttf` y `.woff2`.
  - Caché inmutable (`max-age=31536000, immutable`) para activos offline `/ner/*`, `/ort/*`, `/ocr/*`, `/fonts/*` y `/assets/*`, y `no-cache` para `/index.html`.
  - Rutas preparadas para autenticación corporativa **Microsoft Entra ID (`/login -> /.auth/login/aad`, `/logout`)** con bloqueo explícito (`404`) de proveedores sociales (`github`, `twitter`) y redirección `401 -> AAD`.
- **Pipeline CI/CD (`.github/workflows/azure-static-web-apps.yml`):**
  - Disparo en `push`/`pull_request` sobre `main` y `workflow_dispatch` con Node.js 24.
  - Ejecuta `npm ci` -> `npm run prepare:offline` (con `NODE_OPTIONS="--use-system-ca"`) -> `npm run build`.
  - **Verificación automática previa al despliegue:** comprueba presencia de `dist/index.html` y `dist/staticwebapp.config.json`, valida el límite oficial de **20 KB** de Azure SWA para `staticwebapp.config.json` y verifica que la CSP incluye `'wasm-unsafe-eval'`.
  - Despliega `dist/` mediante `Azure/static-web-apps-deploy@v1` (usando `AZURE_STATIC_WEB_APPS_API_TOKEN`) y limpia entornos preview al cerrar PRs.

---

## 9. Integración MCP local + Azure OpenAI (`mcp/pliego-mcp.mjs`) — *Implementada*

El repositorio incluye un servidor **Model Context Protocol (MCP)** operativo en Node.js ESM sin dependencias externas (`mcp/pliego-mcp.mjs`, documentado en `mcp/README.md`) que corre **100 % en el equipo del consultor** sobre `stdio` (JSON-RPC 2.0 compatible con NDJSON y framing `Content-Length`):

| Herramienta MCP | Parámetros principales | Funcionalidad y salvaguarda de seguridad |
|---|---|---|
| `pliego_ofuscar_texto` | `text`, `profile?` (`micro` \| `medio` \| `macro`), `scaleNumbers?` | Ofusca localmente PII española/técnica, secretos, empresas y nombres propios; escala importes proporcionalmente de forma opcional y devuelve `{ mapId, obfuscatedText, replacementsCount, scaleFactor }` conservando el mapa solo en memoria local. Funciona **100 % offline**. |
| `pliego_restaurar_texto` | `mapId`, `text`, `restoreNumbers?` | Restaura localmente etiquetas `[CATEGORIA_N]` (incluidos escapes Markdown como `[EMPRESA\_1]`) y cifras escaladas devolviendo `{ restoredText, unknownTags }`. Funciona **100 % offline**. |
| `pliego_consultar_azure_seguro` | `text`, `instruction`, `profile?`, `deployment?`, `scaleNumbers?` | Ejecuta el ciclo completo seguro: ofusca en local, envía **únicamente el texto anonimizado** al recurso corporativo de Azure OpenAI (`gpt-4.1-mini` / `gpt-4.1`, preferiblemente EU Data Zone) y restaura localmente la respuesta. Valida estrictamente protocolo **HTTPS** y lista blanca de hosts **`*.openai.azure.com`** o **`*.cognitiveservices.azure.com`**, rechazando cualquier otro destino. |

Compatible con **Antigravity (`mcp_config.json`)**, **Claude Desktop (`claude_desktop_config.json`)** y **VS Code / GitHub Copilot (`.vscode/mcp.json`)**, y verificado mediante pruebas automatizadas sobre `stdio` real en `tests/core/mcp-server.test.ts`.
