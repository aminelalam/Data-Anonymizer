# Pliego · Ofuscador local de documentos para IA

**Pliego** es una aplicación web **100 % local y sin conexión** que protege tus documentos confidenciales antes de compartirlos con una Inteligencia Artificial (ChatGPT, Claude, Gemini, etc.) y te permite **restaurar automáticamente los datos originales** cuando la IA te devuelve la respuesta o el archivo editado.

> **En una frase:** sube tu Excel, Word, PDF, correo, CSV o imagen escaneada → oculta o sustituye datos sensibles sin perder formato ni proporciones matemáticas → pásaselo a la IA → vuelve a subir la respuesta o el documento editado y recupera los datos reales al instante.

---

## ¿Qué problema resuelve?

Trabajar con IA sobre nóminas, contratos, facturas, informes médicos o libros de contabilidad suele obligarte a elegir entre **exponer datos confidenciales** o **anonimizar manualmente** rompiendo tablas, fórmulas y relaciones.

Pliego resuelve el ciclo completo **de ida y vuelta**, ejecutándose íntegramente en tu navegador sin enviar tus documentos a ningún servidor:

```
Documento original (.xlsx, .docx, .pptx, .pdf, .csv, .eml, imagen…)
        │
        ▼  1. Análisis 100 % local (reglas + NER español + OCR offline)
Revisión guiada (etiquetas semánticas, escalado proporcional o borrado)
        │
        ▼  2. Exportación en formato original + mapa cifrado (.pliegomap)
Envías el archivo ofuscado a la IA (mantiene estilos, fórmulas y ratios)
        │
        ▼  3. Vuelta: pegas la respuesta o subes el documento editado por la IA
Documento o texto restaurado con los datos reales + cambios de la IA
```

---

## Funcionalidades principales

- **100 % local y privado**: todo corre en tu navegador mediante Web Workers y WebAssembly bajo una política CSP estricta (`default-src 'none'`, cero peticiones externas).
- **Modo rápido en 1 clic**: elige un nivel (**Micro**, **Medio** o **Macro**) y descarga la copia sin pasar por la revisión.
- **Múltiples formatos**: `.xlsx`, `.xlsm` (se exporta sin macros), `.docx`, `.pptx`, `.pdf` (nativo y escaneado), `.csv`, `.tsv`, `.txt`, `.md`, `.json`, `.eml` e imágenes (`.png`, `.jpg`, `.jpeg`, `.webp`).
- **Conservación del formato original**:
  - **Excel (`.xlsx`)**: reescritura in-place manteniendo hojas, estilos, anchos y fórmulas seguras (`SUM`, ratios, referencias entre hojas), limpiando comentarios y metadatos de autor.
  - **Word (`.docx`)**: conserva negritas, tablas, encabezados y estilos eliminando revisiones borradas (`<w:del>`) y metadatos.
  - **PDF (`.pdf`)**: redacción física directamente sobre los streams internos (`Tj`/`TJ`) para que no quede texto confidencial oculto seleccionable, manteniendo el diseño visual.
  - **PowerPoint (`.pptx`)**: conserva diseño, tablas, notas y gráficos.
  - **Imágenes**: borra los píxeles de las zonas sensibles y los metadatos EXIF/XMP.
- **OCR 100 % offline**: reconoce texto en imágenes y PDFs escaneados usando `tesseract.js` WASM local (`spa` + `eng`).
- **Detección inteligente seleccionable (NER en español + reglas)**:
  - **Nivel 1 · Rápido español (`< 2 ms`)**: nomenclátor INE + contexto empresarial + reglas exactas (DNI/NIE, CIF, IBAN, tarjetas Luhn, NUSS, correos, teléfonos, IPs, direcciones y secretos JSON/YAML/ENV/JWT/Bearer/Stripe/Google/PEM).
  - **Nivel 2 · IA neuronal local (BETO ONNX int8)**: modelo transformer en español ejecutado 100 % offline con `onnxruntime-web` para nombres propios, empresas y lugares sin pistas de contexto.
  - **Solo reglas exactas**: modo determinista sin heurísticas NER.
- **Etiquetas semánticas por columna**: en lugar de etiquetas genéricas `[DATO_1]`, cada columna genera etiquetas con significado según su cabecera (`[PERSONA_1]`, `[CLIENTE_1]`, `[CENTRO_COSTE_1]`, `[UNIDAD_OPERATIVA_1]`, `[COL_A_1]`), vinculando valores repetidos para que la IA pueda cruzar, agrupar y contar filas.
- **Escalado numérico proporcional reversible**: en columnas de importes o métricas numéricas puedes ocultar las cifras reales multiplicándolas por un factor secreto común por caso. Así **se preservan intactos los porcentajes, márgenes, rankings, proporciones y fórmulas**, y al restaurar se recuperan las cifras reales (incluyendo proyecciones editadas por la IA).
- **Expedientes multi-documento**: sube varios archivos juntos (`.docx` + `.xlsx` + `.pdf`) compartiendo el mismo diccionario de etiquetas y descárgalos en un único `.zip`.
- **Restauración directa de texto y documentos**: guarda el mapa de equivalencias cifrado con **AES-GCM 256 bits** (PBKDF2-SHA-256, 600.000 iteraciones) en IndexedDB o como archivo portátil `.pliegomap`, con caducidad automática (7 días por defecto), y restaura tanto respuestas de chat como archivos `.xlsx`, `.docx`, `.pptx`, `.pdf`, `.csv` o `.txt` devueltos por la IA.
- **Servidor MCP local opcional**: ofusca y restaura texto desde un asistente compatible. Consulta [mcp/README.md](mcp/README.md).

---

## Cómo empezar

### Requisitos
- **Node.js 24** (la versión que usa la integración continua) y `npm`.

### Instalación y arranque local

```bash
# 1. Instalar dependencias
npm install

# 2. Descargar recursos locales para OCR offline y NER Nivel 2 (BETO ONNX int8)
#    (Solo hace falta una vez; crea public/ocr/, public/ort/ y public/ner/)
npm run prepare:offline

# 3. Compilar la aplicación en dist/
npm run build

# 4. Servir en local con cabeceras CSP estrictas
npm run serve
```

Abre **http://127.0.0.1:4173/** en tu navegador.

- En Windows también puedes hacer doble clic en `Abrir-Pliego.cmd` si ya tienes `dist/` compilado.
- Para desarrollo con recarga en caliente: `npm run dev`.

---

## Uso rápido en 4 pasos

1. **Entrada**: arrastra uno o varios archivos (o pega texto), elige el nivel de detección NER y si quieres OCR offline. Si ya tienes un archivo devuelto por la IA, entra directamente en la pestaña **Restaurar desde IA**.
2. **Revisión**:
   - En tablas/Excel, cada columna muestra el **Original local → Ejemplo de copia**. Por defecto las columnas generales conservan su valor (sustituyendo patrones confidenciales detectados), los identificadores se etiquetan automáticamente y las credenciales se vacían. En columnas numéricas puedes elegir **Conservar**, **Escalar proporcionalmente** u **Ocultar / vaciar**.
   - En documentos de prosa o expedientes multi-documento, puedes revisar bloque a bloque, buscar globalmente, filtrar pendientes o etiquetar un término en todo el expediente.
3. **Resultado**: descarga el archivo completo en formato original (**Vía 1**: `.xlsx`, `.docx`, `.pdf` o `.zip`) o copia/exporta un rango concreto (**Vía 2**). Guarda la clave cifrada (**Guardar mapa** / `.pliegomap`) para poder restaurar después.
4. **Restauración**: pega la respuesta del chat o sube el documento modificado por la IA en **Restaurar respuesta** / **Restaurar desde IA** para recuperar los nombres, códigos y cifras originales.

---

## Pruebas y verificación

```bash
# Pruebas unitarias, adaptadores, dataset de 15 escenarios y casos extremos (Vitest)
npm run test

# Pruebas de extremo a extremo en navegador real (Playwright)
npm run e2e

# Verificación completa (Vitest + TypeScript/Vite build + Playwright E2E)
npm run verify
```

---

## Estructura del proyecto

```text
src/
├── adapters/        # Lectores locales (Excel, Word, PowerPoint, PDF, OCR, EML, CSV/TSV/TXT)
├── core/            # Motor de casos, revisión por columnas, escalado, OutputGuard y mapas
├── detectors/       # Reglas españolas/secretos, NER Nivel 1 (INE) y NER Nivel 2 (BETO ONNX)
├── hooks/           # Comunicación tipada con el Web Worker
├── ui/              # Interfaz modular en React (Entrada, Revisión, Resultado, Restauración)
├── ooxml-rewrite.ts # Reescritura y restauración in-place para .xlsx, .docx y .pptx
├── image-rewrite.ts # Redacción destructiva de píxeles en imágenes
├── local-maps.ts    # Mapas cifrados en IndexedDB, con caducidad
├── pdf-rewrite.ts   # Redacción física en streams PDF (Tj/TJ) y restauración PDF
└── worker.ts        # Web Worker principal del motor local
mcp/                 # Servidor MCP local (Node.js, sin dependencias)
scripts/
├── prepare-offline-assets.mjs # Prepara WASM y modelos locales (OCR + BETO ONNX)
└── serve.mjs                  # Servidor estático local con CSP estricta
tests/
├── core/            # Pruebas unitarias, dataset de 15 casos y casos extremos
├── adapters/        # Corpus de validación de formatos
└── e2e/             # Pruebas Playwright en navegador real (escritorio y móvil)
```

---

## Seguridad y privacidad

- **Sin telemetría ni nube**: en la aplicación web, el procesamiento de documentos, OCR y modelos de IA se ejecuta al 100 % en el navegador del usuario.
- **Cifrado de mapas**: los mapas guardados en IndexedDB y los archivos `.pliegomap` usan AES-GCM de 256 bits con clave derivada mediante PBKDF2-SHA-256 (600.000 iteraciones y sal aleatoria). Sin la contraseña no es posible recuperarlos.
- **Revisión humana necesaria**: el detector deja pasar algunos datos. Ningún automatismo sustituye una lectura del texto antes de enviarlo a una IA externa; Pliego ofrece vista previa exacta y un segundo paso de validación (`OutputGuard`) antes de copiar o exportar.
- Consulta las garantías y los límites completos en [SECURITY.md](SECURITY.md).

---

## Documentación

- [Manual de uso](docs/manual-de-uso.md)
- [Arquitectura actual](docs/arquitectura-actual.md)
- [Despliegue](docs/despliegue.md)
- [Guía de contribución](CONTRIBUTING.md)
- [Historial de cambios](CHANGELOG.md)
- [Índice completo](docs/README.md)
