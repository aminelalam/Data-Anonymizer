# Análisis técnico de formatos, PowerPoint (`.pptx`), macros de Excel (`.xlsm`/Add-in), niveles «micro/medio/macro» y matriz de pruebas — Pliego

> **Alcance:** Fase 1 de análisis técnico basado en la auditoría directa del código fuente actual de Pliego (`src/adapters/*`, `src/ooxml-rewrite.ts`, `src/pdf-rewrite.ts`, `src/core/column-review.ts`, `src/core/index.ts`, `src/core/response-map.ts`, `src/worker.ts`, `src/ui/*`, `public/*` y `vercel.json`).
> **Restricción invariante:** Procesamiento 100 % local en navegador/Web Worker con CSP estricta (`default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; img-src 'self' data: blob:; connect-src 'self'`) y cero peticiones externas.

---

## 1. Auditoría de formatos actuales y hoja de ruta de cobertura total

### 1.1 Estado real verificado en el código

Actualmente `parseDocument` (`src/adapters/index.ts:36-50`) acepta **13 extensiones** (`.txt`, `.tsv`, `.csv`, `.md`, `.json`, `.xlsx`, `.pdf`, `.docx`, `.eml`, `.png`, `.jpg`, `.jpeg`, `.webp`), rechaza explícitamente contenedores OLE2 (`0xD0 0xCF` en `src/adapters/index.ts:80-83`) y aplica límites preventivos en `src/adapters/types.ts:42-53` (`inputBytes: 8 MiB`, `expandedBytes: 32 MiB`, `entryBytes: 12 MiB`, `entries: 2048`, `blocks: 50_000`, `characters: 6_000_000`, `pages: 250`, `sheets: 256`, `milliseconds: 60_000`).

### 1.2 Matriz completa de cobertura y hoja de ruta técnica

| Formato | Lectura actual | Reescritura in-place | Restauración in-place | Brechas técnicas reales detectadas en código | Prioridad | Esfuerzo estimado |
|---|---|---|---|---|---|---|
| **`.xlsx`** | Sí (`src/adapters/excel.ts`) | Sí (`rewriteXlsxInPlace`, `src/ooxml-rewrite.ts:151-268`) | Sí (`restoreXlsxInPlace`, `src/ooxml-rewrite.ts:275-439`) | Limpia `sharedStrings.xml`, `comments*.xml`, `threadedComments` y `docProps/core.xml`. **Brechas:** no limpia `xl/calcChain.xml`, `xl/pivotCache/*`, `xl/externalLinks/*`, `xl/connections.xml`, `docProps/app.xml`/`custom.xml`, nombres de hoja/definidos (`definedNames`), ni procesa `xl/charts/*`, `xl/drawings/*` o `xl/media/*`. | **P0** (endurecer) | Medio (2–3 d) |
| **`.docx`** | Sí (`src/adapters/word.ts`) | Sí (`rewriteDocxInPlace`, `src/ooxml-rewrite.ts:706-753`) | Sí (`restoreDocxInPlace`, `src/ooxml-rewrite.ts:759-797`) | Preserva estilos y runs `<w:t>` (`patchTextNodes`), limpia `w:del`, `word/comments.xml` y `docProps/core.xml`. **Brechas:** `readWord` ignora párrafos anidados (`word.ts:74-78`, afectando cuadros de texto `<w:txbxContent>`); no procesa `word/media/*`, `word/charts/*`, `word/diagrams/*` (SmartArt), hipervínculos (`_rels`), ni `docProps/app.xml`. `patchTextNodes` usa un único tramo prefijo/sufijo común (colapsa formato intermedio si hay ≥2 ediciones en un mismo párrafo). | **P1** (endurecer) | Medio (2–3 d) |
| **`.pdf` (nativo)** | Sí (`src/adapters/pdf.ts`, `pdfjs-dist`) | Sí (`rewritePdfInPlace`, `src/pdf-rewrite.ts:432-531`) | Sí (`restorePdfInPlace`, `src/pdf-rewrite.ts:537-582`) | Elimina operadores `Tj`/`TJ`/`'`/`"` del content stream y limpia `/Info`. **Brechas:** `redactContentStreamText` no decodifica hex strings `<...>` CID/Identity-H (depende de la heurística de coordenadas), no recorre Form XObjects (`/Subtype /Form`), anotaciones (`/Annots`), formularios AcroForm ni metadatos XMP (`/Metadata`). En PDFs híbridos (texto + imagen en misma página), `readPdf` (`pdf.ts:225-237`) omite OCR porque `groups.length > 0`. | **P1** (endurecer) | Medio-Alto (3–4 d) |
| **`.pdf` (escaneado)** | Sí si `enableOcr` (`pdf.ts:237-278`, `tesseract.js` WASM) | Parcial (máscara vectorial sobre imagen intacta) | Parcial (`restorePdfInPlace` usa `readPdf` sin `enableOcr` por defecto) | **Riesgo crítico de fuga forense:** `rewritePdfInPlace` dibuja un rectángulo opaco encima, pero la imagen raster `/XObject /Image` subyacente permanece intacta dentro del PDF (recuperable con `pdfimages`). Debe redactarse la imagen/rasterizar la página afectada antes de re-embeberla. | **P0** (cerrar fuga) | Medio (2–3 d) |
| **`.png` / `.jpg` / `.jpeg` / `.webp`** | Sí vía OCR (`src/adapters/index.ts:56-78`, `src/adapters/ocr.ts`) | **No** (exporta `.txt` en `worker.ts:393-401`) | **No** (rechazado en `restoreDocumentFile`) | `index.ts:61-63` llama a `recognizeImageOffline` sin `pixelWidth`/`pixelHeight`, por lo que `ocr.ts:83` asume `pageHeight = 842` (coordenadas erróneas para redacción visual). Falta módulo `src/image-rewrite.ts` para borrar píxeles sobre `OffscreenCanvas`, pintar etiquetas y eliminar EXIF/XMP/IPTC. | **P0** (eje Imágenes) | Bajo-Medio (2 d) |
| **`.pptx`** | **No** | **No** | **No** | Formato empresarial prioritario que reúne los 3 ejes (texto, tablas/gráficos numéricos e imágenes embebidas + Excel embebido en `ppt/embeddings/`). Diseño completo en Sección 2. | **P0** (crítico) | Alto (5–7 d) |
| **`.xlsm`** | **No** (`index.ts:36-50` lo rechaza) | **No** | **No** | Mismo paquete OOXML que `.xlsx` + `xl/vbaProject.bin` y `Content_Types` `macroEnabled`. Requiere política explícita limpiar→`.xlsx` (por defecto) vs. conservar `.xlsm` y restauración sobre `.xlsm` local. Diseño en Sección 3. | **P0 / P1** | Bajo-Medio (1,5–2 d) |
| **`.csv` / `.tsv`** | Sí (`src/adapters/text.ts`) | Sí en `worker.ts:374-391` (`renderCsv` / TSV) | Sí (`restoreDocumentFile`, `ooxml-rewrite.ts:819-839`) | `ResultStage.tsx:81-85` no expone la tarjeta «Formato original conservado» para `.csv`/`.tsv` individuales. `renderCsv` fuerza `;` en lugar de conservar el delimitador detectado por `detectCsvDelimiter`. | **P1** (pulir) | Muy bajo (0,5 d) |
| **`.txt` / `.md` / `.json`** | Sí (`src/adapters/text.ts`) | Sí (texto plano) | Sí (`restoreDocumentFile`) | En `.json` no hay validación de integridad sintáctica tras reemplazos (un reemplazo con comillas o escalado en campos numéricos JSON puede romper la sintaxis); falta parser opcional por nodos JSON clave/valor. | **P2** | Bajo (1 d) |
| **`.eml`** | Sí (`src/adapters/mail.ts`, `postal-mime` + `htmlparser2`) | **No** (exporta `.txt`) | **No** (`restoreDocumentFile` lo rechaza) | Solo lectura. Adjuntos omitidos (`reviewOnly`), imágenes inline `cid:` omitidas. Posible añadir reescritura `.eml` simplificada (cabeceras saneadas + cuerpo texto/HTML ofuscado) o exportación limpia `.txt`/`.html`. | **P2** | Medio (2 d) |
| **`.html` / `.htm`** | **No** (solo usado dentro de `.eml`) | **No** | **No** | `htmlparser2` v12 ya está instalado en `package.json`. Muy bajo coste añadir lectura inerte + reescritura in-place de nodos de texto eliminando `<script>`, `<iframe>`, trackers y atributos `mailto:`/`href` sensibles. | **P1** | Bajo (1–1,5 d) |
| **`.odt` / `.ods` / `.odp`** (OpenDocument) | **No** | **No** | **No** | Son contenedores ZIP + XML (`content.xml`, `styles.xml`, `meta.xml`, `Pictures/*`, `Thumbnails/thumbnail.png`). Reutilizan 100 % `openPackage` (`fflate`), `readXml` (`saxes`) y `image-rewrite.ts`. Muy demandados en AA.PP. españolas. | **P2** | Alto (4–6 d los tres) |
| **`.msg`** (Outlook OLE2) | **No** (bloqueado por `0xD0 0xCF`) | **No** | **No** | Muy común en empresas Windows/Outlook. Requiere parser CFBF/MAPI ligero 100 % local (auditable, sin red; p.ej. módulo CFBF de `cfb` o parser mínimo de streams `__substg1.0_*`). Lectura + extracción de cuerpo/participantes; exportación `.txt`/`.eml`. | **P2** | Medio (2–3 d) |
| **`.rtf`** | **No** | **No** | **No** | Formato de texto con grupos `{...}` y escapes `\uN` / `\'hh`. Uso residual en entornos legales/RRHH. Viable implementar lector ligero de texto + exportación `.txt`/`.docx` (reescritura RTF in-place no prioritaria por fragilidad de escapes). | **P3** | Medio (2 d) |
| **`.xls` / `.doc` / `.ppt`** (binario legacy 97-2003) | **No** (bloqueado por `0xD0 0xCF`) | **No viable** de forma segura | **No** | `.xls` podría leerse en modo solo-lectura con `xlsx` (SheetJS ya instalado) exportando a `.xlsx` limpio; `.doc`/`.ppt` son complejos y propensos a residuos binarios ocultos. **Recomendación:** mantener rechazo con mensaje guiado para guardar como `.xlsx`/`.docx`/`.pptx`. | **P3** | Bajo solo `.xls` lectura (1 d) |

### 1.3 Secuencia recomendada de entrega (Hoja de ruta)

1. **Ola 1 (Cierre de los 3 ejes obligatorios):**
   - `src/image-rewrite.ts` + corrección de coordenadas de `recognizeImageOffline` (`.png`/`.jpg`/`.webp` con exportación redactada in-place + borrado de EXIF).
   - Redacción real de píxeles en PDFs escaneados (`pdf-rewrite.ts` integrando `image-rewrite.ts` para destruir los píxeles del `/XObject` o rasterizar páginas escaneadas redactadas).
   - Soporte completo de **`.pptx`** (letras + tablas/gráficos/embeddings + imágenes `ppt/media/*` + restauración).
   - Soporte de **`.xlsm`** (lectura + limpieza de macros a `.xlsx` por defecto + opción de conservar + restauración sobre `.xlsm` local).
2. **Ola 2 (Endurecimiento OOXML/PDF y formatos web/ofimática frecuentes):**
   - Endurecer `.xlsx` (`calcChain.xml`, `pivotCache`, `charts`, `media`, `definedNames`, `docProps/app.xml`) y `.docx` (cuadros de texto `<w:txbxContent>`, multi-edición en `patchTextNodes`, `word/media/*`).
   - Añadir `.html`/`.htm` (reutilizando `htmlparser2`) y pulir `.csv`/`.tsv` (conservar delimitador y habilitar exportación original directa en UI).
3. **Ola 3 (Cobertura ampliada corporativa y AA.PP.):**
   - `.msg` (Outlook CFBF solo lectura + extracción a texto/expediente).
   - `.odt` / `.ods` / `.odp` (reutilizando `openPackage` + `readXml` + `image-rewrite.ts`).
   - `.rtf` (lectura) y soporte JSON estructural.

---

## 2. Viabilidad y diseño técnico completo para PowerPoint (`.pptx`)

### 2.1 Veredicto de viabilidad y reutilización del código existente

**Veredicto: 100 % viable offline, con cero dependencias nuevas obligatorias y cumpliendo estrictamente la CSP actual.**

| Pieza necesaria para `.pptx` | Estado en el repositorio actual | Reutilización / Trabajo requerido |
|---|---|---|
| Descompresión segura ZIP anti-zip-bomb + validación CRC32 | **Existe:** `openPackage()` en `src/adapters/archive.ts:21-108` (`fflate.Inflate`) | Reutilizable tal cual. Revisar `LIMITS.inputBytes` (8→25 MiB) y `LIMITS.expandedBytes` (32→64 MiB) para decks con imágenes. |
| Parser XML SAX seguro (sin XXE/DOCTYPE, tope profundidad 128) | **Existe:** `readXml()` en `src/adapters/archive.ts:124-151` (`saxes`) | Reutilizable tal cual para `presentation.xml`, `slide*.xml`, `notesSlide*.xml`, `chart*.xml`, `diagrams/data*.xml`. |
| Empaquetado ZIP + saneado `docProps/core.xml` + escape XML | **Existe:** `packParts()`, `sanitizeCoreProps()`, `escapeXml()`, `decodeXmlEntities()` en `src/ooxml-rewrite.ts:17-138` | Reutilizable. Extender saneado a `docProps/app.xml`, `docProps/custom.xml` y borrado de `docProps/thumbnail.jpeg`. |
| Reescritura de runs XML fragmentados preservando formato | **Existe:** `patchTextNodes()` en `src/ooxml-rewrite.ts:455-554` | Extender `tagName` a `"t" \| "w:t" \| "a:t"` y mejorar algoritmo de distribución cuando existen ≥2 ediciones separadas dentro del mismo `<a:p>`/`<w:p>`. |
| Escalado proporcional de números + restauración | **Existe:** `parseScalableCell()`, `scaleCellValue()`, `generateScaleFactor()` (`src/core/column-review.ts:226-323`) y `restoreXlsxInPlace()` (`src/ooxml-rewrite.ts:275-439`) | Reutilizable para tablas `<a:tbl>`, `<c:numCache>` de `chart*.xml` y hojas Excel embebidas en `ppt/embeddings/*.xlsx`. |
| Motor de detección (Reglas + NER Nivel 1 + NER Nivel 2 BETO ONNX) | **Existe:** `CaseEngine`, `detectSpanishNer`, `OnnxSpanishNer` (`src/core/index.ts`, `src/detectors/*`) | Reutilizable sin cambios de arquitectura; los bloques `pptx:*` comparten mapa de entidades y `scaleFactor` con el resto del expediente. |
| OCR local offline (WASM + modelos `spa` + `eng`) | **Existe:** `recognizeImageOffline()` (`src/adapters/ocr.ts:61-133`) con `public/ocr/*.traineddata.gz` y `workerBlobURL: false` | Añadir opción `coordinateSpace?: "pdf" \| "image"` (o devolver `pixelBbox` top-down) para pintar directamente sobre canvas sin inversión de eje Y. |
| Renderizado y redacción visual destructiva de imágenes | **No existe** (pero `OffscreenCanvas` ya se usa en el Web Worker en `src/adapters/pdf.ts:240`) | **Crear `src/image-rewrite.ts`**: `createImageBitmap(blob)` → `OffscreenCanvas` → borrado opaco de bounding boxes + etiquetado → `convertToBlob()` (elimina EXIF/XMP). |
| Lector OOXML de PowerPoint | **No existe** | **Crear `src/adapters/pptx.ts`**. |
| Reescritor y restaurador in-place de PowerPoint | **No existe** | **Añadir `rewritePptxInPlace()` y `restorePptxInPlace()`** en `src/ooxml-rewrite.ts` (o nuevo `src/pptx-rewrite.ts` importado desde allí). |

---

### 2.2 Arquitectura combinada de los 3 ejes en un mismo `.pptx`

```
                         archivo.pptx (ZIP OOXML)
                                   │
                        openPackage() [archive.ts]
                                   │
          ┌────────────────────────┼────────────────────────┐
          ▼                        ▼                        ▼
   EJE 1: LETRAS            EJE 2: NÚMEROS           EJE 3: IMÁGENES
  • ppt/presentation.xml   • Tablas <a:tbl> en      • ppt/media/*.png|jpg|webp
    (orden real slides)      slide*.xml (kind:cell) • ppt/media/*.svg (XML <text>)
  • ppt/slides/slide*.xml  • ppt/charts/chart*.xml  • createImageBitmap() -> W×H
    (<a:p> / <a:t>)          (<c:numCache>/<c:str>) • recognizeImageOffline()
  • ppt/notesSlides/*      • ppt/embeddings/*.xlsx    (Tesseract WASM spa+eng)
  • ppt/diagrams/data*.xml   (libro fuente real!)   • Bloques kind:"image-ocr"
  • ppt/comments/*                                    con pixelBbox por palabra
          │                        │                        │
          └────────────────────────┼────────────────────────┘
                                   ▼
            CaseEngine único (Reglas + NER L1/L2 + Diccionario
            + ColumnReview/ScaleFactor + OutputGuard + Revisión)
                                   │
          ┌────────────────────────┼────────────────────────┐
          ▼                        ▼                        ▼
   patchPptxText()         patchChartsAndEmbeds()    redactImageOffline()
  • patchTextNodes(<a:t>)  • Escala <c:numCache>    • OffscreenCanvas(W, H)
  • Limpia notes/comments    (omite % y ajusta ejes)• Borra píxeles originales
  • Sanea docProps/core,   • Reescribe in-place       y dibuja [ETIQUETA_N]
    app, custom              ppt/embeddings/*.xlsx  • convertToBlob() sin EXIF
  • Borra thumbnail.jpeg     con rewriteXlsxInPlace • Sustituye ppt/media/*
          └────────────────────────┼────────────────────────┘
                                   ▼
             packParts() -> deck-ofuscado.pptx + mapa AES-GCM
```

---

### 2.3 Detalle técnico por eje dentro de `.pptx`

#### A. Resolución de orden y relaciones (obligatorio antes de leer)
- Nunca ordenar `ppt/slides/slide*.xml` alfabéticamente (`slide10.xml` precedería a `slide2.xml`).
- Parsear `ppt/presentation.xml` (`<p:sldIdLst><p:sldId id="..." r:id="rIdX"/>`) junto con `ppt/_rels/presentation.xml.rels` para construir la lista ordenada `[slide1Path, slide2Path, ...]`.
- Por cada diapositiva `i` (`1..N`), leer su archivo de relaciones `ppt/slides/_rels/slideK.xml.rels` para descubrir:
  - Notas del orador (`Type=".../notesSlide"` → `ppt/notesSlides/notesSlide*.xml`).
  - Gráficos (`Type=".../chart"` → `ppt/charts/chart*.xml`).
  - SmartArt (`Type=".../diagramData"` → `ppt/diagrams/data*.xml`).
  - Imágenes (`Type=".../image"` → `ppt/media/image*.ext`).
  - Comentarios (`Type=".../comments"` → `ppt/comments/comment*.xml`).
  - Hipervínculos externos (`TargetMode="External"`, p.ej. `mailto:` o URLs con nombres de cliente).

#### B. Eje 1 · Letras (`slide*.xml`, `notesSlides`, `diagrams`, `comments`, `masters/layouts`)
- **Texto de formas y cuadros (`<p:txBody>`):** cada `<a:p>` genera un bloque `id: "pptx:slide:${i}:p:${ordinal}"`, `kind: "paragraph"`, `location: "Diapositiva ${i} · párrafo ${ordinal}"`. Los `<a:br/>` se concatenan como `\n` y los `<a:t>` contiguos dentro de `<a:r>` se unen para que el detector NER y las reglas vean el texto completo aunque Word/PowerPoint haya partido una palabra en múltiples runs (`<a:r>` por corrección ortográfica `err="1"` o negrita parcial).
- **Notas del orador (`notesSlide*.xml`):** se emiten con `hidden: true` y `location: "Diapositiva ${i} · notas del orador"`. Al reescribir con `includeHidden = false`, se vacían sus `<a:t>` para impedir fugas (muy frecuente que los consultores escriban nombres reales, precios de reserva o comentarios internos en las notas).
- **SmartArt (`ppt/diagrams/data*.xml` y su `drawing*.xml` asociado):** PowerPoint duplica el texto de SmartArt en `data*.xml` (`<dgm:t>`/`<a:t>`) **y** en el caché visual `ppt/diagrams/drawing*.xml` (`<a:t>`). Ambos deben parchearse con la misma transformación para que el texto ofuscado sea visible al abrir en PowerPoint y no quede texto original en caché.
- **Patrones y diseños (`slideMasters/*`, `slideLayouts/*`):** leer textos fijos (pies de página con «Confidencial Cliente X») con `hidden: true` y avisar en `warnings`.
- **Comentarios y metadatos:** inventariar `ppt/comments/comment*.xml` y `ppt/commentAuthors.xml` como `reviewOnly: true`; vaciarlos en reescritura. Limpiar `docProps/core.xml`, `docProps/app.xml` (`Company`, `Manager`), `docProps/custom.xml` y **eliminar `docProps/thumbnail.jpeg`** (y su relación en `_rels/.rels`) para evitar la fuga visual de la miniatura de portada.
- **Mejora obligatoria en `patchTextNodes` (`src/ooxml-rewrite.ts:455-554`):** actualmente calcula un único rango `[prefix, length - suffix]`. Si un párrafo tiene **dos** sustituciones en runs separados (p.ej. `"Informe para **Acme S.A.** dirigido por **Ana Ruiz**"`), el rango único sobreescribe el run intermedio `" dirigido por "` con el estilo del primer run. Se debe sustituir el cálculo de prefijo/sufijo único por un **diff por rangos modificados** (aplicando los spans `Finding` o un diff por tokens/edits independientes) de derecha a izquierda sobre los segmentos `<w:t>`/`<a:t>`.

#### C. Eje 2 · Números (Tablas `<a:tbl>`, Gráficos `chart*.xml` y `ppt/embeddings/*.xlsx`)
1. **Tablas nativas (`<a:tbl>`):**
   - Cada `<a:tc>` (celda) dentro de `<a:tr>` se emite como `kind: "cell"`, `sheet: "Diapositiva ${i} · Tabla ${t}"`, `row`, `col`, `context` (cabecera fila 1), `id: "pptx:slide:${i}:t:${t}:${row}:${col}"`.
   - Permite aplicar **escalado proporcional** (`parseScalableCell` + `scaleCellValue` con el `scaleFactor` único del caso) o etiquetas/omisión, preservando exactamente todos los atributos de estilo de la celda (`<a:tcPr>`, bordes, rellenos, alineación) y de los runs (`<a:rPr>`).
2. **Gráficos OOXML (`ppt/charts/chart*.xml`) — cobertura doble obligatoria:**
   - Un gráfico nativo almacena sus datos en **dos sitios**:
     1. Caché XML dentro de `ppt/charts/chart*.xml`: títulos (`<c:title>...<a:t>`), series (`<c:ser><c:tx>...<c:v>`), categorías (`<c:cat>...<c:v>`), y valores numéricos (`<c:val><c:numRef><c:numCache><c:pt idx="k"><c:v>...</c:v></c:pt></c:numCache>`, más `<c:numLit>` y `<c:formatCode>`).
     2. Libro fuente incrustado referenciado en `ppt/charts/_rels/chart*.xml.rels` → **`ppt/embeddings/Microsoft_Excel_Worksheet*.xlsx`** (o `.xlsm`).
   - **Prevención de fuga forense:** dejar `ppt/embeddings/*.xlsx` sin tocar provoca una **fuga total** de los datos originales del gráfico.
   - **Estrategia de reescritura coherente:**
     - En lectura, parsear tanto `chart*.xml` (como bloques `kind: "chart-text"` / `kind: "chart-num"`, indicando `<c:formatCode>` para detectar `%` y excluirlo del escalado) como el `ppt/embeddings/*.xlsx` enlazado (reutilizando `readExcel` con prefijo `pptx:embed:${embedPath}:`).
     - En reescritura:
       - Aplicar `rewriteXlsxInPlace` sobre `ppt/embeddings/*.xlsx` con el mismo `CaseEngine` y `scaleFactor`.
       - Actualizar los cachés `<c:strCache>` y `<c:numCache>` en `chart*.xml` con exactamente los mismos textos sustituidos y valores numéricos escalados (multiplicados por `scaleFactor`, omitiendo series cuyo `<c:formatCode>` contenga `%` o fechas).
       - Si el eje de valores (`<c:valAx><c:scaling>`) tiene `<c:min>` o `<c:max>` fijos manuales, multiplicarlos por el mismo `scaleFactor` para que el gráfico mantenga exactamente su escala visual original.
   - **Restauración in-place (`restorePptxInPlace`):**
     - Restaurar etiquetas `[TAG_N]` y números (por mapa exacto y por `__SCALE_FACTOR__` en columnas/series escaladas) en `slide*.xml`, `notesSlide*.xml`, `diagrams/data*.xml`, `diagrams/drawing*.xml`, `chart*.xml` (cachés + ejes `<c:min>`/`<c:max>` divididos por `scaleFactor`) **y** ejecutar `restoreXlsxInPlace` sobre cada `ppt/embeddings/*.xlsx`!

#### D. Eje 3 · Imágenes embebidas (`ppt/media/*`) y módulo compartido `src/image-rewrite.ts`
- **Formatos raster soportados:** `image/png`, `image/jpeg`, `image/webp` (soportados nativamente por `createImageBitmap` + `OffscreenCanvas` en Chromium/Edge/Firefox/Safari modernos dentro de Web Worker).
- **Formatos vectoriales dentro de `ppt/media/`:**
  - `.svg`: texto XML puro (`<text>`, `<tspan>`); se puede extraer con `readXml` y parchear in-place sin OCR.
  - `.emf` / `.wmf` (metafiles Windows legacy): no decodificables por `createImageBitmap` en navegador. Política segura: emitir advertencia explícita y, en modo Macro o por elección del usuario, reemplazar por un PNG placeholder neutro `[IMAGEN_VECTORIAL_OMITIDA]`.
- **Pipeline técnico en `src/image-rewrite.ts` (reutilizable para PNG/JPG/WEBP sueltos, PPTX, DOCX, XLSX y PDF escaneado):**
  1. **Dimensiones exactas:** `const bitmap = await createImageBitmap(blob);` → `pixelWidth = bitmap.width`, `pixelHeight = bitmap.height`.
  2. **OCR offline:** llamar a `recognizeImageOffline(blob, baseUrl, { coordinateSpace: "image", pixelWidth, pixelHeight })`, guardando en cada span de palabra su caja en píxeles top-down `{ x0, y0, x1, y1 }`.
  3. **Mapeo de hallazgos a cajas visuales:** al aprobarse las decisiones del `CaseEngine` sobre el bloque `image-ocr`, cruzar los intervalos UTF-16 modificados (`[finding.start, finding.end]`) contra las palabras OCR afectadas y fusionar en una única caja por línea/entidad (`minX0 - pad`, `minY0 - pad`, `maxX1 + pad`, `maxY1 + pad`), evitando solapar palabras vecinas no afectadas.
  4. **Destrucción física de píxeles + etiquetado:**
     - Crear `new OffscreenCanvas(bitmap.width, bitmap.height)`, dibujar `bitmap` y cerrar `bitmap.close()`.
     - Para cada caja a redactar: muestrear el color medio del borde exterior de 2 px (o usar tono neutro legible `#F7FAF8` con borde `#BFD1C4`) y ejecutar `ctx.fillRect(...)` completamente opaco (`globalAlpha = 1`).
     - Si la acción es `replace` o `scale` (no `suppress`), dibujar la etiqueta (`[CLIENTE_1]`, cifra escalada, etc.) ajustando iterativamente el tamaño de fuente (`Noto Sans` / `sans-serif`) para que quepa en `box.width - 4`.
     - Soportar modo **«Ocultar imagen completa»** (para logos sin texto OCR o fotografías sensibles), rellenando toda la imagen con un marcador visual `[IMAGEN_OMITIDA]` preservando las dimensiones originales (así no se deforma el layout de la slide).
  5. **Recodificación limpia sin metadatos:** `canvas.convertToBlob({ type: mime, quality: 0.92 })` genera un PNG/JPEG/WEBP limpio **sin EXIF, GPS, IPTC ni XMP** y sin cambiar la extensión en `ppt/media/` ni `[Content_Types].xml`.
- **Restauración de imágenes:** por definición de seguridad, la redacción destructiva de píxeles en la imagen ofuscada es **irreversible** desde la imagen devuelta por la IA (no debe esconderse nunca la imagen original dentro del archivo enviado a la IA). En la UX debe comunicarse claramente: *«Las imágenes se redactan de forma irreversible en píxeles; el texto, tablas y gráficos del PPTX sí se restauran al volver de la IA»*.

---

## 3. Macros de Excel (`.xlsm`, VBA/Add-in) y especificación de niveles «micro, medio y macro»

### 3.1 Bloque A · Soporte de libros `.xlsm` existentes en Pliego

#### Estructura OOXML diferencial respecto a `.xlsx`
Un libro `.xlsm` comparte exactamente la misma estructura de hojas, celdas, estilos y fórmulas que `.xlsx`, con cuatro diferencias:
1. `[Content_Types].xml` declara `/xl/workbook.xml` con `ContentType="application/vnd.ms-excel.sheet.macroEnabled.main+xml"` y añade `<Default Extension="bin" ContentType="application/vnd.ms-office.vbaProject"/>` (o `Override` para `/xl/vbaProject.bin`).
2. `xl/_rels/workbook.xml.rels` contiene la relación `Type="http://schemas.microsoft.com/office/2006/relationships/vbaProject"` → `Target="vbaProject.bin"`.
3. `xl/vbaProject.bin` (contenedor binario OLE2 CFBF con módulos VBA comprimidos en MS-OVBA + p-code) y opcionalmente `xl/vbaProjectSignature.bin` (firma Authenticode), `xl/macrosheets/*.xml` (macros XLM 4.0) y `xl/activeX/*`.
4. `xl/workbook.xml` y cada `xl/worksheets/sheet*.xml` pueden incluir atributo `codeName="..."` en `<workbookPr>`/`<sheetPr>` (inofensivo en `.xlsx`, pero suele reflejar nombres de negocio si no se revisa).

#### Riesgos reales de `xl/vbaProject.bin`
- **Fuga de credenciales y PII dentro del código VBA:** en hojas corporativas es habitual encontrar contraseñas de desbloqueo de hojas (`ActiveSheet.Unprotect "Clave2026"`), cadenas de conexión SQL/SAP, rutas de red (`\\srv-clientes\Mercadona\...`), direcciones de correo para envío automático por Outlook y nombres de clientes hardcodeados.
- **Rechazo por plataformas de IA y DLP:** múltiples herramientas de IA bloquean o advierten al subir `.xlsm`, y los filtros de seguridad corporativos consideran `.xlsm` formato de alto riesgo.
- **Invalidación de firma digital:** si el `.xlsm` estaba firmado (`vbaProjectSignature.bin`), modificar las hojas invalida la firma o rompe integridad del paquete.

#### Diseño técnico recomendado para `.xlsm`
1. **Admisión:** añadir `"xlsm"` a `src/adapters/index.ts`, `src/ui/ImportStage.tsx` y `src/ooxml-rewrite.ts`. `readExcel()` ya funciona sobre `.xlsm` porque `openPackage()` + `XLSX.read()` leen el ZIP OOXML; además `excel.ts:269` ya detecta `/vbaProject|macrosheet/i` en sus advertencias.
2. **Escaneo informativo de riesgo en VBA (sin ejecutar código):** opcionalmente, inspeccionar secuencias imprimibles ASCII/UTF-16LE en `xl/vbaProject.bin` (o tras descompresión RLE MS-OVBA, ~60 líneas JS puro) únicamente para emitir advertencia si aparecen correos, IPs o palabras clave de credenciales.
3. **Dos modos de exportación al ofuscar un `.xlsm`:**
   - **Modo por defecto (Recomendado · Seguro): «Eliminar macros y descargar como `.xlsx` limpio»**
     - Elimina `xl/vbaProject.bin`, `xl/vbaProjectSignature.bin`, `xl/macrosheets/*`, `xl/dialogsheets/*`, `xl/activeX/*` y sus `.rels`.
     - Reescribe `[Content_Types].xml` sustituyendo `macroEnabled.main+xml` por `sheet.main+xml` y eliminando entradas de `vbaProject`/`activeX`/`macrosheet`.
     - Elimina la `<Relationship>` hacia `vbaProject.bin` en `xl/_rels/workbook.xml.rels`.
     - Aplica el resto de `rewriteXlsxInPlace` normalmente. **Resultado:** un `.xlsx` 100 % válido en Excel e IA, sin código ejecutable ni fugas desde VBA.
   - **Modo explícito (Avanzado, con confirmación de riesgo): «Conservar macros (`.xlsm`)»**
     - Conserva `xl/vbaProject.bin` (elimina `vbaProjectSignature.bin` si existía, porque las hojas han cambiado) y mantiene la extensión `.xlsm` y el MIME `application/vnd.ms-excel.sheet.macroEnabled.12`.
     - Muestra aviso persistente: *«El código VBA interno no se ofusca automáticamente y puede contener nombres, rutas o claves»*.
4. **Flujo estrella de restauración («Inyección segura sobre `.xlsm` original»):**
   - Si el usuario ofuscó un `.xlsm` → envió el `.xlsx` limpio a la IA → la IA devolvió el `.xlsx` editado, Pliego puede:
     1. Restaurar el `.xlsx` devuelto (`restoreXlsxInPlace`), y
     2. Opcionalmente ofrecer *«Reinyectar macros de mi `.xlsm` original local»* (copiando las hojas/datos restaurados en una copia del `.xlsm` original en local), devolviendo un `.xlsm` operativo con macros intactas sin que las macros hayan salido nunca del equipo.

---

### 3.2 Bloque B · Invocar Pliego desde Excel en entorno corporativo Minsait (Macro VBA vs. Office Add-in)

| Criterio | Opción 1: Macro VBA / Complemento `.xlam` | Opción 2: Office Web Add-in (`Office.js` Task Pane) | Opción 3: Flujo Portapapeles + Lanzador local (actual mejorado) |
|---|---|---|---|
| **Políticas M365 corporativas (Minsait / Indra)** | **Bloqueada por defecto.** GPO/Intune en M365 deshabilitan macros no firmadas + bloquean MotW. Requiere certificado *Code Signing* corporativo y alta en *Trusted Locations*. | **Estándar oficial soportado.** Despliegue centralizado vía *Microsoft 365 Admin Center → Integrated Apps* (manifiesto XML/JSON unificado). | **Sin barreras.** No requiere permisos de administrador, firmas ni despliegues M365. |
| **Compatibilidad con EDR / Defender ASR** | **Alto riesgo de bloqueo.** Lanzar `Abrir-Pliego.cmd` o Edge vía `Shell` / `WScript.Shell` dispara la regla ASR estándar *"Block Office applications from creating child processes"*. | **Sin alertas ASR.** Corre dentro del contenedor WebView2 oficial de Microsoft Office sin lanzar procesos hijo. | **Sin alertas ASR.** El usuario abre `Abrir-Pliego.cmd` o la URL interna y copia/pega o arrastra el archivo. |
| **Cobertura de plataformas** | Solo Excel Desktop Windows (falla en Excel Web y limitado en macOS). | Excel Desktop Windows, macOS y Excel para la Web (M365). | Todas las plataformas con navegador moderno. |
| **Integración con datos y UX** | Puede guardar copia temporal del libro o rango, pero no interactúa con la UI web sin puente local HTTP/protocol handler. | **Excelente:** `Office.context.document.getFileAsync(Compressed)` lee el `.xlsx` completo directo en memoria del panel; `Excel.run()` lee/escribe el rango seleccionado en vivo. | Muy buena para rangos (pegar TSV) y archivos (drag & drop). |
| **Requisitos de red / CSP** | Requiere servidor local `127.0.0.1` o protocolo registrado. | Requiere **HTTPS** (alojamiento estático en intranet corporativa o certificado local confiable) y ajustar `frame-ancestors` en el build específico del Add-in (manteniendo 100 % procesamiento en cliente, cero envío de datos). | 100 % operativo hoy (`127.0.0.1:4173` o web estática con CSP estricta). |
| **Esfuerzo de desarrollo + gobierno TI** | Medio en código (2–3 d), **muy alto** en fricción de seguridad/certificados/excepciones EDR. | Medio-Alto en código (5–8 d) + trámite único y limpio de publicación en catálogo M365 corporativo. | Muy bajo (1 d para atajos de pegado/copiado directo para Excel). |

**Recomendación técnica para Minsait:**
- **Descartar la macro VBA `.xlam` como vía principal de integración**, debido a las reglas ASR de Defender for Endpoint y políticas de macros firmadas de M365.
- **Corto plazo (inmediato):** soportar `.xlsm` dentro de Pliego (con limpieza a `.xlsx` por defecto) y pulir el flujo de copiar/pegar rango Excel ↔ Pliego.
- **Medio plazo (producto corporativo integrado):** construir un **Office Web Add-in (`Office.js` Task Pane)** que reutilice directamente el núcleo `src/core/`, `src/adapters/`, `src/detectors/` y `src/ooxml-rewrite.ts` servido desde hosting estático interno HTTPS, permitiendo ofuscar el rango activo o exportar el libro entero ofuscado con un clic desde la cinta de Excel sin que ningún byte salga del equipo del consultor.

---

### 3.3 Bloque C · Especificación operativa de los niveles «micro, medio y macro»

En las conversaciones funcionales sobre ofuscación empresarial, los términos **micro / medio / macro** pueden interpretarse bajo dos ejes ortogonales. Definir ambos explícitamente evita ambigüedades de diseño:

#### Interpretación 1 · Por intensidad y cobertura de ofuscación (Perfiles de privacidad)
| Nivel | Objetivo de negocio | Detectores activados | Tratamiento de números y fechas | Tratamiento de imágenes, metadatos y partes ocultas | Casos de uso típicos |
|---|---|---|---|---|---|
| **Micro** *(Quirúrgico / Mínima intervención)* | Ocultar solo secretos e identificadores directos inequívocos manteniendo máxima fidelidad analítica. | Solo reglas exactas (`nerMode: "rules"`): DNI, NIE, CIF, IBAN, tarjetas, NUSS, correos, teléfonos, IPs, secretos/tokens + diccionario del caso. | Conserva cifras exactas y fechas completas (`keep`), salvo elección manual o sustitución puntual en `NumberInventory`. | OCR desactivado por defecto. Limpia `docProps/core.xml` y comentarios; omite hojas/notas ocultas salvo inclusión expresa; en `.xlsm` limpia macros a `.xlsx`. | Logs técnicos/IT, depuración de fórmulas, conciliaciones donde importes y fechas exactas son imprescindibles. |
| **Medio** *(Estándar corporativo · Recomendado por defecto)* | Equilibrio óptimo entre privacidad empresarial y utilidad para IA en consultoría. | Reglas exactas + **NER Nivel 1** (`nerMode: "fast"`, diccionario INE + contexto español/catalán/inglés, <2 ms) + diccionario del caso. | Sugiere **escalado proporcional (`scale`)** en columnas `IMPORTE`/salarios/tarifas (conservando fórmulas, ratios y gráficos) y etiquetas vinculadas en `CLIENTE`/`TICKET`/`SISTEMA`. Fechas conservadas o generalizables a año. | OCR activado automáticamente en imágenes y páginas PDF sin texto (`enableOcr: true`). Redacción visual de entidades detectadas en `ppt/media/*`. Limpia metadatos, comentarios, `w:del`, miniaturas y `vbaProject.bin`. | 80 % del trabajo diario: nóminas, CRM, facturas, contratos Word, presentaciones PowerPoint para análisis con IA. |
| **Macro** *(Máxima protección / Exhaustivo)* | Minimizar al máximo fugas directas, indirectas y residuales en documentación altamente confidencial. | Reglas exactas + NER Nivel 1 + **NER Nivel 2 neuronal** (`nerMode: "onnx"`, BETO INT8 100 % offline) + diccionario del caso. | Escala o generaliza a franjas todos los importes (`scale` / `generalize`); generaliza fechas a **solo año**; etiqueta todas las columnas de texto no estándar y oculta descripciones libres no revisadas. | **OCR obligatorio** incluso en páginas híbridas PDF y en todas las imágenes embebidas (`ppt/media`, `word/media`, `xl/media`); opción de enmascarado total de logos/imágenes; destrucción física de píxeles en PDF escaneado; limpieza total de `pivotCache`, `externalLinks`, `notesSlides`, `hiddenSheets`, `definedNames` y `vbaProject.bin`. | M&A, auditorías legales, datos de salud/RRHH de alto riesgo, licitaciones competitivas, expedientes con secretos comerciales. |

#### Interpretación 2 · Por alcance operacional (Unidad de trabajo)
| Nivel | Unidad de entrada | Salida | Mapa de equivalencias |
|---|---|---|---|
| **Micro** | Fragmento, texto pegado o rango de celdas (`B2:F40`). | Portapapeles / TXT / tabla parcial. | Mapa de sesión para restaurar respuesta de chat. |
| **Medio** | Documento único completo (`.xlsx`, `.xlsm`, `.docx`, `.pptx`, `.pdf`, imagen). | Archivo único in-place conservando diseño/fórmulas. | Mapa cifrado AES-GCM (`.pliegomap`) para restaurar archivo devuelto por la IA. |
| **Macro** | Expediente completo multi-documento (lote heterogéneo: Excel + Word + PPTX + PDF + imágenes). | `expediente-ofuscado.zip` (`exportBundle`). | Mapa y `scaleFactor` **compartidos globalmente** (`[CLIENTE_1]` idéntico en todos los archivos). |

#### Recomendación canónica para Pliego
**Adoptar «Micro / Medio / Macro» en la interfaz como el selector de Perfil de Intensidad de Ofuscación (Interpretación 1)**, porque:
1. El alcance (fragmento / documento / expediente) ya se resuelve automáticamente sin fricción según lo que el usuario pegue o arrastre (1 archivo vs. N archivos en `ImportStage` + `DossierStrip`).
2. En cambio, elegir manualmente entre 3 modos de NER, checkbox de OCR, política de columnas numéricas/fechas y limpieza de macros/imágenes añade carga cognitiva al usuario principiante (problema ya identificado en `docs/diagnostico-y-prioridades.md`).
3. Un selector de 3 presets (**Micro · Medio [por defecto] · Macro**) traduce la decisión de negocio a una configuración determinista (`ObfuscationLevel = "micro" | "medio" | "macro"`) manteniendo la posibilidad de personalización fina en modo avanzado.

```ts
// Propuesta de contrato tipado para src/core/profiles.ts (Fase 2)
export type ObfuscationLevel = "micro" | "medio" | "macro";

export interface ObfuscationProfile {
  level: ObfuscationLevel;
  nerMode: "rules" | "fast" | "onnx";
  enableOcr: boolean;
  ocrHybridPdfPages: boolean;
  redactEmbeddedImages: boolean;
  defaultAmountAction: "keep" | "scale" | "generalize";
  defaultDateAction: "keep" | "generalize";
  stripMacrosToXlsx: boolean;
  includeHiddenByDefault: false;
  stripAuxiliaryCaches: boolean; // pivotCache, calcChain, thumbnail, externalLinks
}
```

---

## 4. Plan y casos concretos de prueba para los 3 ejes obligatorios

### 4.1 Estrategia de ejecución y entorno
- **Capa 1 · Vitest (`npm run test`):** pruebas unitarias y de integración deterministas sobre parsers, `CaseEngine`, `column-review`, `ooxml-rewrite`, `pdf-rewrite` y verificaciones forenses de ZIP/XML en Node 24 (`$env:TEMP\node-v24.22.3-win-x64`).
- **Capa 2 · Playwright (`npm run e2e`):** pruebas E2E en navegador real (Chromium/Edge) contra `npm run serve` con CSP activa y **corte de red (`context.setOffline(true)` + listener de peticiones externas)** para validar `OffscreenCanvas`, `tesseract.js` WASM, `onnxruntime-web` BETO INT8 y descargas reales.
- **Oráculo forense común:** para cada caso de prueba se definen dos listas verificables:
  - `mustHide`: literales que **no pueden aparecer** ni en el texto visible, ni en ningún XML descomprimido del ZIP (`sharedStrings`, `comments`, `notesSlides`, `docProps`, `embeddings/*.xlsx`), ni en el texto reconocido por una segunda pasada de OCR sobre imágenes redactadas.
  - `mustPreserve`: invariantes de negocio (ratios numéricos, fórmulas, etiquetas coherentes, estructura visual, restauración exacta en roundtrip).

---

### 4.2 Eje 1 · Batería de pruebas de Números

| ID | Caso de prueba | Entrada / Fixture | Verificaciones concretas (Aserciones) | Capa |
|---|---|---|---|---|
| **NUM-01** | Escalado proporcional básico y conservación de ratios/rankings | `.xlsx` con columna `Salario Bruto` (`42.500,50 €`, `38.000,00 €`, `19.250,25 €`), `scaleFactor` fijo de prueba (`0.7321`) y aleatorio | 1) Todos los importes escalados difieren del original (`mustHide`). 2) `ratio(row1/row2)` antes vs. después coincide con error `< 1e-4`. 3) El orden (ranking) es idéntico. 4) Se conservan estilos `s="..."` y separadores españoles. | Vitest |
| **NUM-02** | Fórmulas intra-hoja e inter-hoja con escalado | `.xlsx` con `SUM(D2:D4)`, `AVERAGE(D2:D4)`, `D2/D4` (porcentaje), `=SUMIF(A2:A4, "Logística Sur S.L.", D2:D4)` y referencia `'Nóminas 2026'!D4` | 1) Fórmulas seguras (`SUM`, `AVERAGE`, referencia cruzada) se preservan intactas en `<f>` y sus valores cacheados `<v>` reflejan el escalado. 2) Fórmula con literal sensible (`SUMIF(..., "Logística Sur S.L.")`) es detectada por `isFormulaSafe` → se reemplaza por valor sin fugar el literal. 3) Porcentajes (`D2/D4` con formato `0,0%`) NO se multiplican por `scaleFactor`. | Vitest |
| **NUM-03** | Casos borde numéricos: negativos, ceros, decimales finos, monedas y falsos números | Tabla con `-1.250,50 €`, `−400,00`, `0,00 €`, `0,0045`, `1,250.50 USD`, `15,5%`, `00123` (código), `28013` (CP), `2026-05-14` | 1) Negativos conservan signo `-` tras escalado y restauración. 2) `0,00` sigue siendo `0,00`. 3) `parseScalableCell` **rechaza** porcentajes (`%`, `‰`), fechas (`dmyhs`) y códigos con cero inicial (`00123` texto). 4) Formato con puntos en comillas (`#,##0.00 "U.S.D."`) mantiene intacto `"U.S.D."`. | Vitest |
| **NUM-04** | Restauración de cifras exactas + filas/totales nuevos creados por IA | `.xlsx` ofuscado escalado al que se simula edición IA (IA añade nueva fila `Proyección = 73.210,00` en columna escalada y modifica texto en otra celda) | 1) Celdas originales escaladas se restauran exactamente vía mapa. 2) La cifra nueva generada por la IA en una columna presente en `__SCALED_COLS__` se desescala automáticamente (`73210 / 0.7321 = 100000`) con tolerancia `≤ 0,01`. 3) Fórmulas añadidas por la IA (`=COUNTIF(A:A, "[CLIENTE_1]")`) restauran `[CLIENTE_1]` al cliente real. | Vitest |
| **NUM-05** | Sustitución discreta (`NumberInventory`) y formatos devueltos por LLM | Prosa/CSV con `1200`, `200`, `5`, `42500,50`; respuesta simulada de LLM con `1.500.000`, `60,00` y `60` | 1) `NumberInventory` evita colisiones con valores ya ocupados en el texto (`BlockConflict` si colisiona). 2) `restoreResponse` restaura indistintamente `1.500.000`, `1,500,000`, `60,00` y `60`. | Vitest |
| **NUM-06** | Números en tablas `<a:tbl>` y gráficos `chart*.xml` + `ppt/embeddings/*.xlsx` (`.pptx`) | Deck `.pptx` con tabla financiera + gráfico de barras vinculado a `ppt/embeddings/Microsoft_Excel_Worksheet1.xlsx` (con una serie en EUR y otra en `%`) | 1) La serie EUR se escala tanto en `<c:numCache>` como en `ppt/embeddings/*.xlsx`; la serie `%` queda intacta. 2) Si `<c:valAx><c:scaling><c:max>` estaba fijado, se reescala proporcionalmente. 3) 0 literales numéricos originales en todo el ZIP. 4) `restorePptxInPlace` restaura ambos (XML del gráfico y Excel embebido). | Vitest |

---

### 4.3 Eje 2 · Batería de pruebas de Letras

| ID | Caso de prueba | Entrada / Fixture | Verificaciones concretas (Aserciones) | Capa |
|---|---|---|---|---|
| **TXT-01** | Reglas exactas españolas y secretos modernos (sin falsos positivos) | Texto empresarial mixto con DNI/NIE válidos e inválidos, CIF (`A46103834`, `B-85432109`), IBAN minúsculas, Luhn, NUSS, IPv4, teléfonos con puntos/`+34`, JWT, URL Postgres, Stripe, Google API, PEM y `Factura #987654321` | 1) 100 % de detección en patrones válidos. 2) `987654321` NO se marca como teléfono. 3) Los secretos (`SECRETO`) solo admiten `suppress` (nunca etiqueta reversible) y quedan bloqueados por `secretGuard`. | Vitest |
| **TXT-02** | NER Nivel 1 (`fast` · `spanish-ner.ts`) en prosa sin tratamiento | Contrato `.docx` y acta `.md` en ES/CA/EN con nombres sin tratamiento («Carlos Mendoza López», «Jordi Puigdomènech Serra», «Sarah Mitchell»), empresas («Mercadona S.A.», «Consultora Ibérica SLU») y ciudades | 1) Detección de personas y organizaciones sin requerir diccionario previo. 2) Latencia de análisis `< 10 ms` en documento de 10 KB. 3) Coherencia de etiquetas `[PERSONA_1]`/`[CLIENTE_1]` en repeticiones vinculadas. | Vitest |
| **TXT-03** | NER Nivel 2 (`onnx` · BETO INT8 offline) y offsets UTF-16 | Prosa compleja con nombres atípicos/extranjeros, organizaciones sin sufijo societario (`Indra`, `Telefónica`, `Minsait`), tildes combinadas y emojis (`🧭`) | 1) `OnnxSpanishNer` carga `public/ner/model_quantized.onnx` y `vocab.txt` 100 % offline con 0 peticiones externas. 2) Offsets UTF-16 exactos sin romper clusters Unicode ni emojis. 3) Mejora recall sobre entidades no cubiertas por Nivel 1. | Vitest + Playwright |
| **TXT-04** | Runs XML fragmentados (`<w:t>` y `<a:t>`) con múltiples ediciones en un mismo párrafo | `.docx` y `.pptx` con entidad partida en 3 runs (`<t>Car</t><t b="1">los Men</t><t>doza</t>`) y **dos entidades distintas** separadas por texto con formato distinto (`"Cliente **Acme S.A.** — contacto *Ana Ruiz*"`) | 1) Ambas entidades se detectan y sustituyen correctamente. 2) El texto intermedio `" — contacto "` conserva íntegramente su formato XML original (`<w:rPr>`/`<a:rPr>`). 3) `restoreDocxInPlace` / `restorePptxInPlace` restauran el texto original y soportan variantes LLM (`[CLIENTE\_1]`, `[cliente_1]`). | Vitest |
| **TXT-05** | Canales secundarios y fugas forenses en OOXML (`.docx`, `.xlsx`, `.pptx`) | Documentos con revisiones `<w:del>`, comentarios, notas al pie, notas del orador (`notesSlide`), SmartArt (`diagrams/data*.xml`), `sharedStrings.xml`, `docProps/core.xml`, `docProps/thumbnail.jpeg` y `xl/vbaProject.bin` (`.xlsm`) | 1) Con `includeHidden = false`, el texto de notas/comentarios/revisiones/hojas ocultas se vacía y no aparece en ningún XML del ZIP. 2) `docProps/core.xml` sin autor/título y `thumbnail.jpeg` eliminado. 3) En `.xlsm` modo seguro, `vbaProject.bin` eliminado y salida válida como `.xlsx`. | Vitest |
| **TXT-06** | Coherencia multi-documento (Expediente Macro `.zip`) + `OutputGuard` | Lote de 4 archivos (`excel.xlsx` + `contrato.docx` + `deck.pptx` + `correo.eml`) mencionando todos a `"Logística Sur S.L."` y un archivo con fuga residual `contrato_Logistica_Sur_2026.pdf` | 1) `"Logística Sur S.L."` recibe la **misma etiqueta `[CLIENTE_1]`** en los 4 archivos del `.zip`. 2) `OutputGuard` bloquea la exportación si queda una mención residual en texto o en identificador con guiones bajos. | Vitest + Playwright |

---

### 4.4 Eje 3 · Batería de pruebas de Imágenes

| ID | Caso de prueba | Entrada / Fixture | Verificaciones concretas (Aserciones) | Capa |
|---|---|---|---|---|
| **IMG-01** | Imagen independiente (`.png` / `.jpg` / `.webp`) con OCR offline + redacción visual + sin EXIF | `04-ticket-imagen.png` + fixture `.jpg` sintética con EXIF (`Artist`, `GPSLatitude`, `ImageDescription`) que contiene nombre, DNI, IBAN e importe | 1) `recognizeImageOffline` extrae texto con confianza registrada y coordenadas `pixelBbox` top-down exactas, **con red desconectada** (`setOffline(true)` + 0 requests externas). 2) `redactImageOffline` genera imagen válida del mismo `width × height`. 3) **Verificación de doble pasada OCR:** volver a ejecutar Tesseract sobre la imagen redactada devuelve **0 literales** de `mustHide`. 4) Inspección binaria confirma ausencia de cabeceras EXIF/XMP. | Playwright (y unitaria con mock canvas) |
| **IMG-02** | PDF escaneado (solo imagen) sin fuga en `/XObject /Image` | `04-escaneado-factura.pdf` (página escaneada con CIF, cliente e importe) | 1) `readPdf(..., { enableOcr: true })` extrae texto con OCR local. 2) `rewritePdfInPlace` redacta visualmente los píxeles de la imagen embebida (no solo superpone un rectángulo vectorial). 3) Al extraer la imagen embebida del PDF resultante y pasar OCR de verificación, **0 datos confidenciales** son recuperables. 4) Metadatos `/Info` vacíos. | Playwright |
| **IMG-03** | PDF híbrido (texto nativo + captura de pantalla incrustada en la misma página) | Fixture PDF con párrafo nativo + imagen PNG incrustada con IBAN/DNI en la misma página (modo Macro) | 1) En perfil Macro (`ocrHybridPdfPages: true`), se analiza tanto la capa de texto nativo como la región visual/imagen. 2) Ningún literal de la captura ni del texto nativo sobrevive en el PDF ofuscado. | Playwright |
| **IMG-04** | Imágenes embebidas en PowerPoint (`ppt/media/image*.png\|jpg`) + SVG + logo sin texto | Deck `.pptx` con: Slide 1 logo corporativo (sin texto OCR), Slide 2 captura de tabla financiera (`image2.png`), Slide 3 diagrama `.svg` con nombres | 1) `image2.png` se redacta en píxeles in-place dentro de `ppt/media/image2.png`; doble pasada OCR devuelve 0 fugas y etiqueta legible. 2) `.svg` parchea `<text>` sin pérdida vectorial. 3) Logo sin texto permite marcar «Ocultar imagen completa» → sustituido por placeholder de iguales dimensiones sin deformar la slide. 4) `docProps/thumbnail.jpeg` eliminado. | Playwright |
| **IMG-05** | Prueba integral «Todo en Uno» `.pptx` (Letras + Números + Imágenes + Restauración) | Deck `.pptx` de 4 diapositivas combinando: texto narrativo con runs partidos (NER L1/L2), tabla numérica escalable, gráfico vinculado a `ppt/embeddings/*.xlsx`, imagen con DNI/IBAN y notas del orador con secreto | 1) Ofuscación completa offline con CSP estricta (0 peticiones externas). 2) Auditoría forense del ZIP resultante: 0 ocurrencias de `mustHide` en XMLs, embeddings y OCR de `ppt/media/*`. 3) Simulación de edición por IA (modifica texto y añade conclusión con `[CLIENTE_1]`). 4) `restorePptxInPlace` restaura textos, tablas, gráfico y Excel embebido conservando el diseño y notificando que las imágenes redactadas permanecen protegidas. | Playwright |

---

## 5. Resumen de decisiones clave para aprobar antes de Fase 2

1. **Prioridad inmediata (Ola 1):** implementar `src/image-rewrite.ts` (cerrando exportación real de `.png`/`.jpg`/`.webp` y la fuga de píxeles en PDFs escaneados), el soporte completo de `.pptx` (`src/adapters/pptx.ts` + reescritura/restauración en `src/ooxml-rewrite.ts` incluyendo `chart*.xml`, `ppt/embeddings/*.xlsx` y `ppt/media/*`) y el soporte `.xlsm` (con limpieza a `.xlsx` por defecto).
2. **Mejoras estructurales previas a `.pptx`:**
   - Corregir `recognizeImageOffline` (`src/adapters/ocr.ts`) para entregar `pixelBbox` top-down reales en imágenes.
   - Mejorar `patchTextNodes` (`src/ooxml-rewrite.ts:455-554`) para soportar múltiples ediciones independientes dentro de un mismo párrafo sin perder formato intermedio, y extenderlo a `<a:t>`.
   - Revisar `LIMITS.inputBytes` (8 → 25 MiB) y `LIMITS.expandedBytes` (32 → 64 MiB) para acomodar `.pptx` con imágenes sin comprometer protección anti-zip-bomb.
3. **Estrategia Excel en Minsait:** NO construir una macro VBA `.xlam` como solución principal (bloqueada por políticas de macros firmadas y reglas ASR de Defender); cubrir `.xlsm` en Pliego ahora y planificar un **Office Web Add-in (`Office.js`)** en intranet HTTPS para integración nativa en Excel.
4. **Perfiles «Micro / Medio / Macro»:** adoptarlos como selector de **intensidad de ofuscación** (`ObfuscationProfile`) con **Medio** por defecto, dejando el alcance (fragmento / documento / expediente) automático según la entrada.
