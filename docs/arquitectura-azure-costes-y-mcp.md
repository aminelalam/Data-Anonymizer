# Arquitectura en Azure, Costes de Modelos IA, Distribución Desktop e Integración MCP para Pliego

**Proyecto:** Pliego (`ofuscador-local`)  
**Alcance:** Despliegue corporativo en Microsoft Azure, análisis económico de Azure OpenAI (familia GPT-4.1, GPT-4o y o4-mini), estrategia de distribución en puestos de trabajo corporativos y arquitectura de servidor MCP local (`pliego-mcp`).

---

## 1. Resumen Ejecutivo

Pliego está diseñado bajo un principio estricto de **procesamiento 100 % en el equipo del usuario (zero-upload)**: la lectura de documentos (PDF, Excel, Word, PowerPoint, correo y texto), el OCR offline (Tesseract WASM), el reconocimiento de entidades (BETO int8 en ONNX Runtime Web monohilo) y el cifrado de mapas reversibles `.pliegomap` (PBKDF2-SHA256 con 600.000 iteraciones + AES-GCM 256 bits) se ejecutan íntegramente en el navegador del cliente.

Este diseño reduce drásticamente tanto el riesgo regulatorio (RGPD / confidencialidad de clientes) como el coste de infraestructura cloud:

| Dimensión | Recomendación principal | Coste estimado |
|---|---|---|
| **Hosting de Pliego** | **Azure Static Web Apps (Plan Standard)** con Microsoft Entra ID (SSO Minsait) y CSP estricta (`connect-src 'self'`). | **~$9 / mes** fijos (incluye 500 MB almacenamiento, 100 GB tráfico y SLA). |
| **Ofuscación y desofuscación** | Motor local de Pliego (reglas + BETO ONNX + Tesseract WASM en el navegador o `pliego-mcp`). | **$0,00** (0 tokens enviados a cloud). |
| **Análisis IA sobre contenido ofuscado** | **Enrutamiento híbrido en Azure OpenAI (EU Data Zone):** 80 % `GPT-4.1-mini` + 20 % `GPT-4.1`. | **~$12,67 / mes** para 1.000 documentos/mes (~**$0,013/doc** medio). |
| **Distribución en PC usuario** | **URL corporativa en Azure SWA + PWA instalable** desde Edge/Chrome (sin permisos de administrador). | **$0** adicional; cero fricción con antivirus/EDR. |
| **Integración con agentes / IDEs** | **Servidor MCP local (`pliego-mcp`)** por `stdio` o `127.0.0.1` que ofusca antes de llamar a Azure OpenAI EU y restaura en local. | **Solo consumo de tokens** en Azure OpenAI (datos reales nunca salen del equipo). |

---

## 2. Despliegue de Pliego en Microsoft Azure

### 2.1 Arquitectura 100 % cliente ("Zero-Upload")

En Azure, el servidor **nunca recibe ni procesa ningún documento confidencial**. Su única función es servir el paquete estático compilado (`dist/`) bajo TLS y autenticar al empleado mediante Microsoft Entra ID.

```mermaid
flowchart LR
    U["Usuario Corporativo<br/>(Edge / Chrome)"] -->|"1. HTTPS + SSO Entra ID<br/>Descarga estáticos (cacheables)"| SWA["Azure Static Web Apps<br/>(Standard + Entra ID)"]
    SWA -.->|"Opcional a escala:<br/>mismo origen /ner /ort /ocr"| BLOB["Azure Blob Storage<br/>+ Front Door (mismo dominio)"]
    subgraph PC["Navegador del Usuario (CSP connect-src 'self')"]
        DOC["Documento Original<br/>(PDF / XLSX / DOCX / PPTX)"] --> ENG["Motor Pliego<br/>WASM + BETO ONNX + Tesseract"]
        ENG --> OUT["Documento Ofuscado"]
        ENG --> MAP["Mapa .pliegomap / IndexedDB<br/>(PBKDF2 + AES-GCM 256)"]
    end
    U --> DOC
    OUT -->|"2. Solo texto/archivo ofuscado<br/>(manual o vía MCP)"| AOAI["Azure OpenAI<br/>(EU Data Zone · GPT-4.1)"]
```

### 2.2 Comparativa de opciones de despliegue en Azure

| Criterio | Azure Static Web Apps (Recomendado) | Azure App Service (Linux B1) | Azure Container Apps |
|---|---|---|---|
| **Modelo operativo** | Hosting estático gestionado + Edge CDN | PaaS con servidor web (Nginx/Node) | Contenedor Nginx/Caddy serverless |
| **Procesamiento de documentos** | 100 % navegador del cliente | 100 % navegador del cliente | 100 % navegador del cliente |
| **SSO Microsoft Entra ID** | Nativo en `staticwebapp.config.json` (Free y Standard; Custom App en Standard) | Nativo (Easy Auth) | Nativo (Built-in Auth) o proxy |
| **Coste mensual estimado** | **$0** (Free, piloto) / **~$9** (Standard, producción) | **~$13–$55 / mes** (B1–S1) | **~$0–$25 / mes** (según réplicas mínimas y tráfico) |
| **Almacenamiento / límite app** | **250 MB** (Free) / **500 MB** (Standard) por entorno | 10 GB–50 GB | Según imagen de contenedor (ACR) |
| **Private Endpoint / VNet** | Disponible en plan **Standard** (Private Endpoint) | Desde planes Basic/Standard | Integración VNet nativa |
| **Mantenimiento** | Nulo (sin SO, sin parches, sin contenedores) | Bajo (runtime gestionado) | Medio (Dockerfile, ACR, revisiones) |
| **Cuándo elegirlo** | **Opción por defecto para Pliego** | Si la normativa interna exige App Service corporativo o `dist/` superase 500 MB | Si ya existe plataforma corporativa estandarizada sobre AKS/ACA |

### 2.3 Paridad estricta de cabeceras CSP, seguridad y tipos MIME

Para mantener exactamente las mismas garantías de seguridad que `public/_headers`, `vercel.json`, `vite.config.ts` y `scripts/serve.mjs`, se ha creado el archivo **`public/staticwebapp.config.json`** (que Vite copia automáticamente a `dist/staticwebapp.config.json` al ejecutar `npm run build`).

| Aspecto | Repositorio actual (`public/_headers` / `scripts/serve.mjs`) | Configuración Azure (`public/staticwebapp.config.json`) |
|---|---|---|
| **CSP** | `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'` | **Idéntica** en `globalHeaders["Content-Security-Policy"]`. |
| **Otras cabeceras** | `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff` | **Idénticas** + `X-Frame-Options: DENY` como defensa en profundidad. |
| **WASM / ONNX monohilo** | `ort.env.wasm.numThreads = 1` (`src/detectors/onnx-ner.ts`) y `workerBlobURL: false` (`src/adapters/ocr.ts`) | **Compatible al 100 %**: no requiere `COOP`/`COEP`, evitando conflictos con redirecciones de Entra ID. |
| **Tipos MIME** | `.wasm`, `.onnx`, `.gz`, `.mjs`, `.js`, `.json`, `.txt`, `.ttf`, `.woff2` | Declarados explícitamente en `mimeTypes` (`.wasm` → `application/wasm`, `.onnx` → `application/octet-stream`, `.gz` → `application/gzip`, `.mjs` → `text/javascript`, `.txt` → `text/plain; charset=utf-8`, `.ttf` → `font/ttf`, `.woff2` → `font/woff2`). |
| **Fallback SPA** | No reescribir recursos binarios como HTML | `navigationFallback.exclude` excluye `/ner/*`, `/ort/*`, `/ocr/*`, `/fonts/*`, `/assets/*`, `/.auth/*` y extensiones binarias. |
| **Límite de tamaño config** | — | `< 2 KB` (el límite oficial de Azure SWA para `staticwebapp.config.json` es **20 KB**). |

### 2.4 Gestión de assets pesados (`public/ner/`, `public/ort/`, `public/ocr/`)

Medición real del repositorio actual:

| Carpeta / Archivo | Tamaño medido | Observación operativa |
|---|---:|---|
| `public/ner/model_quantized.onnx` | **105,44 MB** | Modelo BETO NER cuantizado int8. Supera el límite de 100 MB de GitHub sin Git LFS. |
| `public/ort/` | **42,38 MB** | Runtimes ONNX WASM (`jsep.wasm` 28,15 MB + `threaded.wasm` 14,16 MB + `.mjs`). |
| `public/ocr/` | **39,80 MB** | Cores Tesseract WASM/JS + `eng.traineddata.gz` (2,82 MB) + `spa.traineddata.gz` (2,00 MB). |
| `public/fonts/` + `public/ner/vocab.txt` + otros | **0,77 MB** | Tipografía `NotoSans-Regular.ttf` (0,54 MB) y vocabulario WordPiece (0,23 MB). |
| **Total `public/`** | **188,39 MB** | — |
| **Total compilado `dist/`** | **213,28 MB** | **Cabe en SWA Standard (500 MB)** y en Free (250 MB, al 85 % de capacidad). |

**Restricciones oficiales de Azure SWA y estrategia recomendada:**
- **Cuotas SWA:** Free = **250 MB** por entorno (500 MB total) y 100 GB tráfico/mes (si se agota, se detiene el servicio); Standard = **500 MB** por entorno (2 GB total), 100 GB tráfico/mes incluidos y exceso a **$0,20/GB**.
- **Riesgo de ancho de banda sin caché:** Si 1.000 usuarios descargan 188 MB en frío sin caché de larga duración, consumirían ~188 GB (~$17,60 extra en Standard, o corte del sitio en Free). Por ello, `public/staticwebapp.config.json` aplica `Cache-Control: public, max-age=31536000, immutable` a `/ner/*`, `/ort/*`, `/ocr/*`, `/fonts/*` y `/assets/*`, de modo que cada navegador descarga los modelos **una sola vez**.
- **Dos patrones de despliegue según escala:**
  1. **Patrón A — SWA Standard directo (hasta ~500 usuarios activos, recomendado para arranque rápido):**
     - No versionar `model_quantized.onnx` en Git; generarlo/descargarlo en el pipeline CI/CD (`npm run prepare:offline` o copia desde un contenedor privado de Azure Blob Storage) antes de ejecutar `npm run build` y desplegar `dist/` mediante `swa deploy` o la tarea `AzureStaticWebApp@0`.
  2. **Patrón B — SWA Standard + Azure Blob Storage detrás de Azure Front Door en el mismo origen (escala corporativa >1.000 usuarios o si se añaden más modelos):**
     - Alojar `/ner/*`, `/ort/*` y `/ocr/*` en Azure Storage Blob (coste ~$0,02/GB/mes de almacenamiento) y enrutarlos bajo el **mismo dominio corporativo** (p. ej. `https://pliego.minsait.com/ner/*`) mediante Azure Front Door o Application Gateway.
     - **Ventaja crítica de seguridad:** Al servirse desde el mismo origen, la CSP mantiene **`connect-src 'self'`** sin abrir ningún dominio externo. El paquete desplegado en SWA baja de ~213 MB a ~25 MB.

### 2.5 Activación de Microsoft Entra ID (SSO corporativo Minsait)

`public/staticwebapp.config.json` ya incluye las rutas `/login`, `/logout`, bloqueo de proveedores públicos (`github`/`twitter` → 404) y `responseOverrides` `401 → 302` hacia `/.auth/login/aad`.

Para cerrar la aplicación exclusivamente a empleados autenticados en el tenant de Minsait (plan **SWA Standard**):

1. Registrar una aplicación en **Microsoft Entra ID** (App Registration) con Redirect URI:  
   `https://<tu-dominio-pliego>/.auth/login/aad/callback`
2. En **Azure Static Web Apps → Environment variables**, añadir `AZURE_CLIENT_ID` y `AZURE_CLIENT_SECRET`.
3. En `public/staticwebapp.config.json`, añadir el bloque `"auth"` y cambiar `"allowedRoles"` de la ruta `"/*"` a `["authenticated"]`:

```json
{
  "auth": {
    "identityProviders": {
      "azureActiveDirectory": {
        "registration": {
          "openIdIssuer": "https://login.microsoftonline.com/<TENANT_ID_MINSAIT>/v2.0",
          "clientIdSettingName": "AZURE_CLIENT_ID",
          "clientSecretSettingName": "AZURE_CLIENT_SECRET"
        }
      }
    }
  },
  "routes": [
    {
      "route": "/*",
      "allowedRoles": ["authenticated"]
    }
  ]
}
```

> **Compatibilidad CSP + Entra ID:** El flujo de inicio de sesión se resuelve mediante redirecciones HTTP 302 gestionadas por la capa de plataforma de Azure SWA (`/.auth/login/aad`), no por `fetch()` desde JavaScript ni por envíos `<form>`. Por tanto, `connect-src 'self'` y `form-action 'none'` permanecen intactos sin exponer ninguna salida de datos del navegador.

### 2.6 Pasos exactos de despliegue (CLI / CI-CD)

```powershell
# 1. Instalar dependencias y preparar assets offline (WASM + OCR + BETO ONNX)
npm ci
npm run prepare:offline

# 2. Compilar dist/ (copia public/staticwebapp.config.json a dist/)
npm run build

# 3. Despliegue directo con Azure Static Web Apps CLI (desde entorno corporativo autorizado)
npx @azure/static-web-apps-cli deploy ./dist --env production --deployment-token $env:AZURE_SWA_DEPLOYMENT_TOKEN
```

En **Azure DevOps Pipelines** o **GitHub Actions**, usar la tarea oficial `AzureStaticWebApp@0` (o `Azure/static-web-apps-deploy@v1`) con `app_location: "dist"`, `skip_app_build: true` tras haber ejecutado `npm ci && npm run prepare:offline && npm run build` en pasos previos.

---

## 3. Comparativa de Modelos Azure OpenAI y Calculadora de Costes

> **Principio clave de ahorro:** La ofuscación y desofuscación con Pliego tienen coste **$0 en tokens** (se ejecutan en local). Los costes de Azure OpenAI corresponden exclusivamente al paso posterior en el que el usuario o un flujo automatizado envía el **documento ya ofuscado** al LLM para análisis, resumen, extracción o redacción.

### 3.1 Tarifas oficiales de Azure OpenAI Service (por 1.000.000 tokens)

Tarifas base verificadas de **Global Standard** y estimación para despliegues **EU Data Zone / Regional (+10 % aproximado)** recomendados para cumplimiento estricto de residencia de datos RGPD en la Unión Europea (p. ej. `Sweden Central` / `West Europe` / `Spain Central` según disponibilidad del modelo):

| Modelo | Contexto | Input Global | Cached Input Global | Output Global | Batch Global (In / Out) | Input EU (+10 %) | Cached EU (+10 %) | Output EU (+10 %) | Batch EU (+10 %) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **GPT-4.1** | ~1M tokens | **$2,00** | $0,50 (-75 %) | **$8,00** | $1,00 / $4,00 | **$2,20** | $0,55 | **$8,80** | $1,10 / $4,40 |
| **GPT-4.1-mini** | ~1M tokens | **$0,40** | $0,10 (-75 %) | **$1,60** | $0,20 / $0,80 | **$0,44** | $0,11 | **$1,76** | $0,22 / $0,88 |
| **GPT-4.1-nano** | ~1M tokens | **$0,10** | $0,03 (-70 %) | **$0,40** | $0,05 / $0,20 | **$0,11** | $0,033 | **$0,44** | $0,055 / $0,22 |
| **GPT-4o** *(Standard)* | 128K tokens | **$5,00** | — | **$15,00** | — | **$5,50** | — | **$16,50** | — |
| **o4-mini** *(razonamiento)* | 200K tokens | **$1,10** | $0,28 (-75 %) | **$4,40** | $0,55 / $2,20 | **$1,21** | $0,308 | **$4,84** | $0,605 / $2,42 |

> **Notas técnicas de tarificación:**
> 1. **GPT-4.1 frente a GPT-4o:** GPT-4.1 es un **60 % más económico en input** ($2 vs $5) y un **46,7 % más económico en output** ($8 vs $15) que GPT-4o Standard, multiplicando por 8 la ventana de contexto (~1M frente a 128K tokens). No tiene sentido elegir GPT-4o en nuevos despliegues de Pliego.
> 2. **Tokens de razonamiento en `o4-mini`:** Los modelos de la serie `o` facturan los *reasoning tokens* internos como tokens de **output**. En tareas complejas de auditoría o lógica, el output facturable real puede ser de 2× a 4× el texto visible devuelto al usuario.

### 3.2 Coste real por documento según escenario

Fórmula aplicada: `Coste = (Input / 1.000.000) × Precio_Input + (Output / 1.000.000) × Precio_Output`.

#### Escenario A — Excel de 100 filas (`4.000` input + `1.500` output tokens)

| Modelo | Coste Global / doc | Coste EU Data Zone (+10 %) / doc | Documentos por $1 (EU) |
|---|---:|---:|---:|
| **GPT-4.1** | $0,0200 (2,00 ¢) | **$0,0220** (2,20 ¢) | 45 docs |
| **GPT-4.1-mini** | $0,0040 (0,40 ¢) | **$0,0044** (0,44 ¢) | 227 docs |
| **GPT-4.1-nano** | $0,0010 (0,10 ¢) | **$0,0011** (0,11 ¢) | 909 docs |
| **GPT-4o** | $0,0425 (4,25 ¢) | **$0,0468** (4,68 ¢) | 21 docs |
| **o4-mini** *(output nominal)* | $0,0110 (1,10 ¢) | **$0,0121** (1,21 ¢) | 82 docs |

#### Escenario B — PDF / Contrato de 10 páginas (`12.000` input + `2.500` output tokens)

| Modelo | Coste Global / doc | Coste EU Data Zone (+10 %) / doc | Documentos por $1 (EU) |
|---|---:|---:|---:|
| **GPT-4.1** | $0,0440 (4,40 ¢) | **$0,0484** (4,84 ¢) | 20 docs |
| **GPT-4.1-mini** | $0,0088 (0,88 ¢) | **$0,0097** (0,97 ¢) | 103 docs |
| **GPT-4.1-nano** | $0,0022 (0,22 ¢) | **$0,0024** (0,24 ¢) | 413 docs |
| **GPT-4o** | $0,0975 (9,75 ¢) | **$0,1073** (10,73 ¢) | 9 docs |
| **o4-mini** *(output nominal)* | $0,0242 (2,42 ¢) | **$0,0266** (2,66 ¢) | 37 docs |

#### Escenario C — Presentación PPTX de 20 slides + resumen (`8.000` input + `2.000` output tokens)

| Modelo | Coste Global / doc | Coste EU Data Zone (+10 %) / doc | Documentos por $1 (EU) |
|---|---:|---:|---:|
| **GPT-4.1** | $0,0320 (3,20 ¢) | **$0,0352** (3,52 ¢) | 28 docs |
| **GPT-4.1-mini** | $0,0064 (0,64 ¢) | **$0,0070** (0,70 ¢) | 142 docs |
| **GPT-4.1-nano** | $0,0016 (0,16 ¢) | **$0,0018** (0,18 ¢) | 568 docs |
| **GPT-4o** | $0,0700 (7,00 ¢) | **$0,0770** (7,70 ¢) | 13 docs |
| **o4-mini** *(output nominal)* | $0,0176 (1,76 ¢) | **$0,0194** (1,94 ¢) | 51 docs |

### 3.3 Proyección mensual por volumen (100, 1.000 y 10.000 documentos/mes)

#### A) Mix corporativo representativo (40 % Excel A + 40 % PDF B + 20 % PPTX C → media exacta `8.000` input / `2.000` output)

| Modelo | 100 docs/mes (Global / **EU**) | 1.000 docs/mes (Global / **EU**) | 10.000 docs/mes (Global / **EU**) |
|---|---:|---:|---:|
| **GPT-4.1** | $3,20 / **$3,52** | $32,00 / **$35,20** | $320,00 / **$352,00** |
| **GPT-4.1-mini** | $0,64 / **$0,70** | $6,40 / **$7,04** | $64,00 / **$70,40** |
| **GPT-4.1-nano** | $0,16 / **$0,18** | $1,60 / **$1,76** | $16,00 / **$17,60** |
| **GPT-4o** | $7,00 / **$7,70** | $70,00 / **$77,00** | $700,00 / **$770,00** |
| **o4-mini** *(nominal)* | $1,76 / **$1,94** | $17,60 / **$19,36** | $176,00 / **$193,60** |

#### B) Carga intensiva en Contratos / Pliegos (100 % Escenario B: `12.000` input / `2.500` output)

| Modelo | 100 docs/mes (Global / **EU**) | 1.000 docs/mes (Global / **EU**) | 10.000 docs/mes (Global / **EU**) |
|---|---:|---:|---:|
| **GPT-4.1** | $4,40 / **$4,84** | $44,00 / **$48,40** | $440,00 / **$484,00** |
| **GPT-4.1-mini** | $0,88 / **$0,97** | $8,80 / **$9,68** | $88,00 / **$96,80** |
| **GPT-4.1-nano** | $0,22 / **$0,24** | $2,20 / **$2,42** | $22,00 / **$24,20** |
| **GPT-4o** | $9,75 / **$10,73** | $97,50 / **$107,25** | $975,00 / **$1.072,50** |
| **o4-mini** *(nominal)* | $2,42 / **$2,66** | $24,20 / **$26,62** | $242,00 / **$266,20** |

#### C) Carga ligera en Hojas de Cálculo (100 % Escenario A: `4.000` input / `1.500` output)

| Modelo | 100 docs/mes (Global / **EU**) | 1.000 docs/mes (Global / **EU**) | 10.000 docs/mes (Global / **EU**) |
|---|---:|---:|---:|
| **GPT-4.1** | $2,00 / **$2,20** | $20,00 / **$22,00** | $200,00 / **$220,00** |
| **GPT-4.1-mini** | $0,40 / **$0,44** | $4,00 / **$4,40** | $40,00 / **$44,00** |
| **GPT-4.1-nano** | $0,10 / **$0,11** | $1,00 / **$1,10** | $10,00 / **$11,00** |
| **GPT-4o** | $4,25 / **$4,68** | $42,50 / **$46,75** | $425,00 / **$467,50** |
| **o4-mini** *(nominal)* | $1,10 / **$1,21** | $11,00 / **$12,10** | $110,00 / **$121,00** |

### 3.4 Impacto de Prompt Caching y Batch API

1. **Prompt Caching (automático en Azure OpenAI, -75 % en input cacheado en GPT-4.1 / 4.1-mini):**
   - **Caso 1 — Sesión interactiva multi-turno sobre un contrato ofuscado (12.000 tokens + 4 consultas de 1.000 output tokens c/u, GPT-4.1 Global):**
     - Sin caché: `4 × ($0,024 + $0,008) = $0,1280`
     - Con caché (turnos 2–4 pagan 12.000 tokens a $0,50/M + ~200 tokens pregunta): `$0,0320 + 3 × $0,0144 = $0,0752`
     - **Ahorro neto real: -41,3 %** en la sesión completa.
   - **Caso 2 — Rúbricas o plantillas corporativas repetidas (75 % del input cacheado en 10.000 contratos/mes, GPT-4.1):**
     - Global: baja de **$440,00** a **$305,00 / mes** (**-$135,00 / mes**, ahorro neto **-30,7 %**).
     - EU Data Zone: baja de **$484,00** a **$335,50 / mes** (**-$148,50 / mes**).

2. **Batch API (-50 % exacto en input y output, ventana de procesamiento hasta 24 h):**
   - Ideal para procesos masivos no interactivos: revisión nocturna de carpetas de pliegos, auditorías de cumplimiento o generación de fichas resumen en lote.
   - En **10.000 contratos/mes (Escenario B)**:
     - **GPT-4.1:** Global baja de $440 → **$220 / mes** | EU baja de $484 → **$242 / mes**.
     - **GPT-4.1-mini:** Global baja de $88 → **$44 / mes** | EU baja de $96,80 → **$48,40 / mes**.
     - **GPT-4.1-nano:** Global baja de $22 → **$11 / mes** | EU baja de $24,20 → **$12,10 / mes**.
     - **o4-mini:** Global baja de $242 → **$121 / mes** | EU baja de $266,20 → **$133,10 / mes**.

### 3.5 Recomendación de modelo por tarea y coste con enrutamiento híbrido

| Tarea en el flujo de trabajo | Motor / Modelo recomendado | Justificación |
|---|---|---|
| **Ofuscación PII/financiera + restauración `.pliegomap`** | **Pliego local (BETO ONNX + Tesseract + reglas)** | **$0** de coste; los datos reales nunca abandonan el PC. |
| **Clasificación masiva, etiquetado o extracción JSON simple** | **GPT-4.1-nano** | Latencia mínima y ~$0,001/doc; perfecto para triaje inicial. |
| **Uso diario de consultoría (80 % del volumen):** resúmenes PPTX, análisis Excel, correos, borradores | **GPT-4.1-mini** | Mejor relación calidad/precio del catálogo (~$0,004–$0,010/doc en EU). |
| **Pliegos largos, contratos críticos, análisis jurídico/técnico profundo (20 % del volumen)** | **GPT-4.1** | Contexto de ~1M tokens (permite subir expedientes enteros sin trocear) y máxima fidelidad a instrucciones. |
| **Auditoría de incoherencias numéricas, cláusulas cruzadas o lógica compleja** | **o4-mini** | Razonamiento estructurado; fijar `max_completion_tokens` para acotar *reasoning tokens*. |

**Presupuesto mensual con enrutamiento híbrido (80 % `GPT-4.1-mini` + 20 % `GPT-4.1`, Mix 8K/2K, EU Data Zone):**
- **100 docs/mes:** **$1,27 / mes** + $9 SWA = **~$10,27 / mes total**.
- **1.000 docs/mes:** **$12,67 / mes** + $9 SWA = **~$21,67 / mes total**.
- **10.000 docs/mes:** **$126,72 / mes** + $9 SWA (+ caché/CDN) = **~$136 / mes total**.

---

## 4. Distribución en el Ordenador del Usuario (Entorno Corporativo Minsait)

En un puesto corporativo Windows estándar (sin privilegios de administrador local, con antivirus/EDR estricto, AppLocker/SmartScreen y proxy corporativo), la forma de entrega determina directamente la adopción.

### 4.1 Comparativa pragmática de alternativas

| Criterio | 1. Azure SWA + PWA instalable *(Recomendada)* | 2. Portable `Abrir-Pliego.cmd` (`scripts/serve.mjs`) | 3. App Desktop Tauri + WebView2 | 4. App Desktop Electron |
|---|---|---|---|---|
| **Permisos de administrador** | **No requiere** (Edge/Chrome ya instalados) | No requiere si Node 24 está disponible | Requiere despliegue vía Intune/SCCM o carpeta de usuario permitida | Requiere Intune/SCCM (instalador `.exe`/`.msi`) |
| **Fricción con Antivirus / EDR** | **Nula** (URL HTTPS interna autenticada con Entra ID) | **Media-Alta** (`.cmd` ejecutando `node.exe` desde `%TEMP%` suele disparar alertas EDR/SmartScreen) | **Media** (binario `.exe` requiere firma de código corporativa EV/certificado interno) | **Alta** (binario pesado + firma obligatoria + falsos positivos frecuentes) |
| **Proxy corporativo** | Transparente (hereda proxy y certificados raíz de Edge) | No usa red (loopback `127.0.0.1:4173`), salvo descarga inicial | Transparente si usa WebView2 | Requiere configuración explícita de proxy y CA corporativa |
| **Tamaño en disco del usuario** | ~190 MB en caché del navegador (descarga única) | ~220 MB + ~80 MB Node 24 portable | ~15 MB binario + ~190 MB assets (~205 MB) | ~150 MB Chromium/Node + ~190 MB assets (~340–400 MB) |
| **Actualizaciones** | **Instantáneas** al recargar la página (zero-ops) | Manual (redistribuir ZIP en red interna) | Auto-updater firmado o empaquetado Intune | Auto-updater pesado o empaquetado Intune |
| **Experiencia de escritorio** | Icono en Inicio/barra de tareas, ventana sin barras ("Instalar como app") | Consola negra abierta + pestaña del navegador | Nativa completa (acceso opcional a carpetas locales) | Nativa completa (mayor consumo de RAM) |
| **Trabajo 100 % offline** | Sí, añadiendo Service Worker PWA para precachear `dist/` | Sí (incluso sin red corporativa / *air-gapped*) | Sí, nativo desde el primer arranque | Sí, nativo desde el primer arranque |

### 4.2 Recomendación por fases para Minsait

1. **Fase 1 (Inmediata — Despliegue corporativo estándar): Azure SWA + PWA instalable.**
   - Se publica en una URL corporativa (`https://pliego.<dominio-corporativo>`) protegida con Entra ID.
   - Los usuarios abren en Microsoft Edge y pulsan *"Instalar Pliego como aplicación"* (o se despliega como acceso directo gestionado por política de Edge/Intune). Cero permisos admin, cero alertas EDR y actualizaciones instantáneas.
   - Añadiendo un `manifest.webmanifest` + Service Worker precaching en una iteración menor, funciona también sin conexión (aviones, salas restringidas).
2. **Caso de uso especial (Entornos aislados / demos offline): `Abrir-Pliego.cmd`.**
   - Mantenerlo como herramienta de contingencia para entornos sin acceso a Azure, evitando la ruta `%TEMP%\node-...` si EDR bloquea ejecuciones desde `%TEMP%` (mover el runtime portable a una subcarpeta firmada/aprobada junto al proyecto).
3. **Fase 2 (Solo si se exige integración nativa con carpetas del PC o servidor MCP empaquetado): Tauri + WebView2 firmado.**
   - Mucho más ligero y seguro que Electron (reutiliza el WebView2 ya parcheado por Windows Update) y permite empaquetar el binario local de `pliego-mcp` en el mismo instalador MSI distribuido por Intune.

---

## 5. Integración MCP Local + Modelo en Azure (`pliego-mcp`)

### 5.1 Objetivo arquitectónico

Permitir que agentes y clientes compatibles con el **Model Context Protocol (MCP)** —como VS Code, GitHub Copilot, Claude Desktop o agentes internos— trabajen sobre documentos confidenciales (contratos, Excels financieros, presentaciones) utilizando modelos desplegados en **Azure OpenAI (GPT-4.1 / GPT-4.1-mini)** con una garantía técnica verificable:

> **Garantía de frontera de confianza:** El documento original, las entidades sensibles detectadas y el mapa de correspondencia (`.pliegomap`) **nunca abandonan el ordenador del usuario ni entran en la red hacia Azure**. Únicamente el contenido anonimizado viaja por TLS hacia el endpoint corporativo de Azure OpenAI (EU Data Zone).

### 5.2 Arquitectura y diagrama de flujo

El servidor **`pliego-mcp`** se ejecuta localmente en el equipo del usuario (proceso Node.js reutilizando los módulos TypeScript de `src/core/`, `src/adapters/`, `src/detectors/` y `src/local-maps.ts` sin depender del DOM del navegador, usando `onnxruntime-node` o `onnxruntime-web` WASM en local).

```mermaid
sequenceDiagram
    autonumber
    actor User as Usuario / Cliente MCP<br/>(VS Code, Copilot, Agente)
    participant MCP as Servidor Local pliego-mcp<br/>(stdio o 127.0.0.1)
    participant Vault as Almacén Local Cifrado<br/>(.pliegomap · AES-GCM 256)
    participant Azure as Azure OpenAI EU Data Zone<br/>(GPT-4.1 / GPT-4.1-mini)

    User->>MCP: consultar_ia_azure_seguro(ruta_archivo, prompt, modelo="gpt-4.1-mini")
    Note over MCP: Lee archivo en disco local<br/>(dentro de workspace permitido)
    MCP->>MCP: Ejecuta motor Pliego local<br/>(Reglas + BETO ONNX + OCR si PDF escaneado)
    MCP->>Vault: Guarda mapa reversible cifrado<br/>(PBKDF2-SHA256 600k + AES-GCM) → map_id
    MCP->>Azure: HTTPS TLS 1.3 (Solo texto ofuscado + prompt)<br/>Auth: Entra ID token / API Key corporativa
    Note over Azure: Zero Data Retention / EU Data Zone<br/>Solo ve [CLIENTE_1], [PERSONA_1], cifras escaladas
    Azure-->>MCP: Respuesta IA con etiquetas ofuscadas
    MCP->>Vault: Recupera mapa local (map_id)
    MCP->>MCP: Ejecuta restoreResponse() en memoria local
    MCP-->>User: Respuesta final restaurada + metadatos de auditoría (sin PII)
```

### 5.3 Transporte y despliegue local

- **Modo principal (recomendado): `stdio`** — El cliente MCP lanza `pliego-mcp` como subproceso hijo. No abre ningún puerto TCP en el equipo, eliminando por completo la superficie de ataque en red local y evitando avisos del Firewall de Windows.
- **Modo alternativo (multi-cliente en el mismo PC): HTTP Streamable MCP en `127.0.0.1` exclusivo** — Ligado estrictamente a loopback (`127.0.0.1`, nunca `0.0.0.0`), con token Bearer efímero generado al arranque y verificación estricta de cabecera `Origin` para impedir ataques DNS Rebinding desde el navegador.

### 5.4 Especificación de herramientas MCP (`pliego-mcp`)

| Herramienta MCP | Entradas principales | Salida | Comportamiento y frontera de seguridad |
|---|---|---|---|
| **`ofuscar_documento`** | `file_path`, `mode` (`rapido` \| `ia-local`), `obfuscate_numbers` (bool), `custom_terms` (string[]) | `anonymized_text`, `map_id`, `stats` (recuento por categoría, sin valores reales), `output_path` opcional | Lee el archivo localmente, ejecuta Pliego, persiste el mapa cifrado (`.pliegomap` o almacén cifrado de sesión) y devuelve **exclusivamente texto anonimizado**. Útil cuando el propio cliente MCP va a razonar sobre el documento. |
| **`restaurar_documento`** | `anonymized_text` (o `file_path`), `map_id`, `restore_numbers` (bool) | `restored_text`, `unmatched_tokens` (si el LLM alteró/inventó algún marcador) | Aplica `restoreResponse()` de `src/core/response-map.ts` (incluyendo normalización de guiones escapados en Markdown `\[CLIENTE\_1\]` y separadores de miles ES/EN) para devolver el resultado con los datos reales. |
| **`consultar_ia_azure_seguro`** | `file_path`, `prompt`, `deployment` (`gpt-4.1` \| `gpt-4.1-mini` \| `gpt-4.1-nano` \| `o4-mini`), `return_mode` (`restored_local_file` \| `restored_text` \| `anonymized_only`), `keep_map` (bool) | `result`, `tokens_used`, `estimated_cost_usd`, `map_id` (si `keep_map=true`) | **Flujo atómico de máxima seguridad:** ofusca en local → invoca Azure OpenAI EU Data Zone → restaura localmente → escribe opcionalmente la salida restaurada a un archivo local (`restored_local_file`) para que **ni siquiera el historial del chat MCP remoto vea los datos reales**. |

> **Nota sobre `return_mode: "restored_local_file"`:** Si el cliente MCP (por ejemplo, un asistente en la nube) envía las respuestas de las herramientas MCP al LLM principal del chat, devolver texto restaurado como salida de la herramienta reintroduciría PII en el contexto del chat. En esos clientes, `consultar_ia_azure_seguro` debe operar en modo `restored_local_file` (escribe el informe restaurado directamente en un archivo local del disco del usuario y devuelve al agente solo un resumen estadístico y la ruta del archivo) o `anonymized_only` (y el usuario restaura al final fuera del chat).

### 5.5 Configuración de Azure OpenAI para el flujo `pliego-mcp`

1. **Residencia de datos:** Crear el recurso de Azure AI Foundry / Azure OpenAI con despliegues tipo **Data Zone Standard (EU)** (recargo ~+10 % sobre Global) para garantizar procesamiento dentro del Espacio Económico Europeo.
2. **Privacidad y retención cero:** Solicitar **Modified Abuse Monitoring** (exención de almacenamiento de prompts/completions durante 30 días para revisión humana de abuso), disponible para clientes Enterprise de Microsoft. Azure OpenAI nunca entrena modelos base con datos del cliente.
3. **Autenticación corporativa sin claves estáticas:** Usar **Microsoft Entra ID** (`DefaultAzureCredential` / token interactivo del empleado con rol `Cognitive Services OpenAI User` vía RBAC) en lugar de repartir `AZURE_OPENAI_API_KEY` estáticas por los portátiles.
4. **Control de costes y cuotas:** Configurar límites de TPM/RPM por despliegue y, opcionalmente, pasar por **Azure API Management (APIM)** como *AI Gateway* corporativo para imputación de costes por proyecto/departamento (chargeback), control de presupuesto mensual y trazabilidad de consumo (registrando solo metadatos de tokens, **nunca** el cuerpo de los prompts).

### 5.6 Riesgos y controles de seguridad obligatorios en `pliego-mcp`

| Riesgo | Mitigación arquitectónica obligatoria |
|---|---|
| **Fuga por salida de herramienta MCP hacia LLM del chat** | Usar `return_mode: "restored_local_file"` por defecto en clientes conectados a LLMs externos; bloquear la devolución de PII en texto plano salvo confirmación explícita en modo local. |
| **Exfiltración de red desde `pliego-mcp`** | Lista blanca estricta de destinos HTTPS permitidos (`https://<recurso-corporativo>.openai.azure.com` o gateway APIM interno). Cualquier otro dominio rechazado en código. |
| **Acceso arbitrario a archivos (*Path Traversal*)** | Configurar `--allowed-dir` explícito (solo carpetas de trabajo autorizadas por el usuario); rechazar symlinks fuera de raíz y archivos del sistema/credenciales (`.env`, `.ssh`, `.azure`). |
| **Exposición del mapa `.pliegomap`** | Reutilizar el esquema criptográfico de `src/local-maps.ts` (PBKDF2-SHA256 600.000 iteraciones + AES-GCM 256 bits) o cifrado en memoria efímera con borrado automático tras TTL (p. ej. 60 min) y `0600` en permisos de disco. |
| **Inyección de prompts (*Indirect Prompt Injection*) dentro del documento** | Delimitar el documento ofuscado con etiquetas estructurales claras y *system prompt* defensivo indicando a GPT-4.1 que el contenido del documento son datos no confiables y nunca instrucciones ejecutables. |
| **Fuga en logs / telemetría** | Prohibir el registro de contenido documental, entidades originales o prompts en `stdout`/`stderr` o ficheros de log; registrar únicamente `timestamp`, `tool_name`, `deployment`, `input_tokens`, `output_tokens` y código de estado. |
