# Arquitectura actual

Pliego es una aplicación estática de React y TypeScript. No tiene backend: todo el procesamiento ocurre en un Web Worker del navegador.

```mermaid
flowchart TD
    UI["Interfaz React<br/>src/main.tsx, src/ui"] -->|Command| W["Web Worker<br/>src/worker.ts"]
    W -->|Reply| UI
    W --> A["Lectores<br/>src/adapters"]
    A -->|Block| E["CaseEngine<br/>src/core"]
    D["Detectores<br/>src/detectors"] -->|Signal| E
    E --> G["OutputGuard<br/>src/core/validation.ts"]
    G --> R["Reescritura del original<br/>ooxml, pdf e image-rewrite"]
    G --> S["Exportación de una selección<br/>excel-output, pdf-output"]
    UI --> M["Mapas cifrados<br/>src/local-maps.ts, IndexedDB"]
```

## Recorrido de un documento

1. **Lectura.** `parseDocument` elige el lector según la extensión y devuelve bloques (`Block`): una celda, un párrafo o una parte del correo, con su ubicación exacta.
2. **Detección.** Las reglas, el diccionario y, según el modo, el detector de nombres generan señales. Las que se solapan se agrupan en un hallazgo (`Finding`).
3. **Decisión.** Cada hallazgo recibe una acción: `keep`, `replace`, `generalize`, `suppress` o `scale`. En las tablas, `column-review.ts` la aplica por columna. En el modo rápido la elige `profiles.ts`.
4. **Aprobación.** `CaseEngine.approve()` falla si quedan hallazgos sin decidir. Cualquier cambio posterior invalida la aprobación.
5. **Validación.** `OutputGuard` vuelve a buscar en la salida los datos ocultados y los patrones críticos. Usa expresiones independientes de las del detector.
6. **Exportación.** Se reescribe el archivo original o se genera uno nuevo a partir de la selección.
7. **Restauración.** `restoreResponse` sustituye etiquetas y números en una sola pasada. `restoreDocumentFile` hace lo mismo dentro del archivo.

## Módulos

| Ruta | Responsabilidad |
|---|---|
| `src/main.tsx` | Estado general y navegación entre etapas |
| `src/ui/` | Pantallas de entrada, revisión, resultado, restauración y mapas |
| `src/hooks/useCaseWorker.ts` | Crea y termina el worker, asocia respuestas y gestiona descargas |
| `src/protocol.ts` | Tipos de los mensajes `Command` y `Reply` |
| `src/worker.ts` | Ejecuta los comandos en orden y conserva el estado del caso |
| `src/adapters/` | Lectores por formato, OCR, apertura segura de ZIP y límites |
| `src/detectors/rules.ts` | Reglas exactas con dígitos de control, secretos y diccionario |
| `src/detectors/spanish-ner.ts`, `narrative.ts` | Nombres en español y contexto narrativo |
| `src/detectors/onnx-ner.ts` | Modelo BETO local con ONNX Runtime Web |
| `src/core/index.ts` | `CaseEngine`: hallazgos, decisiones, etiquetas y exportación |
| `src/core/column-review.ts` | Categoría, propuesta y escalado por columna |
| `src/core/response-map.ts` | Restauración y sustitución de números |
| `src/ooxml-rewrite.ts` | Reescritura y restauración de Excel, Word y PowerPoint |
| `src/pdf-rewrite.ts`, `src/image-rewrite.ts` | Redacción física de texto PDF y de píxeles |
| `src/local-maps.ts` | Cifrado, caducidad, importación y exportación de mapas |
| `mcp/pliego-mcp.mjs` | Servidor MCP. Es una implementación aparte que no importa `src/` |

## Comandos del worker

| Grupo | Comandos |
|---|---|
| Carga | `prepare`, `open`, `addFiles`, `quickObfuscate`, `setNerMode` |
| Navegación | `page`, `search`, `grid` |
| Revisión | `columns`, `suggest`, `decide`, `mark`, `redact`, `hideBlock`, `labelAll`, `labelTerm`, `numbers`, `approve` |
| Exportación | `export`, `exportOriginal`, `exportBundle`, `csv`, `xlsx`, `pdf`, `discardExport` |
| Vuelta | `responseMap`, `restore`, `restoreFile` |

Los comandos se procesan en cola, de uno en uno. Cancelar o cerrar un caso termina el worker.

## El mapa de equivalencias

Es una lista de pares `[valor compartido, valor original]`. La clave puede ser:

| Clave | Origen |
|---|---|
| `[CLIENTE_1]` | Etiqueta |
| `1000427` | Sustituto numérico |
| `902,46`, `902.46` | Importe escalado, tal como se ve y en forma numérica |
| `__SCALE_FACTOR__` | Factor secreto, para restaurar cifras nuevas calculadas por la IA |
| `__SCALED_COLS__` | Columnas escaladas |

Al añadir un tipo de clave, comprueba que el mapa se puede guardar, cerrar y volver a abrir. `isResponsePairs` valida la estructura al descifrarlo.

## Reglas que no se deben romper

- Un hallazgo `SECRETO` solo admite `suppress` y nunca entra en el mapa.
- Nada se exporta sin una aprobación vigente y sin pasar por `OutputGuard`.
- Una etiqueta que ya aparezca en el documento original queda reservada y no se reutiliza.
- Los datos del documento no se escriben en disco. Solo se guarda el mapa, cifrado, cuando la persona lo pide.
- La aplicación web no hace peticiones a otros dominios.

## Límites

Están definidos en `LIMITS`, en `src/adapters/types.ts`.

| Concepto | Límite |
|---|---|
| Archivo de entrada | 25 MiB |
| ZIP descomprimido, total y por entrada | 64 MiB y 12 MiB |
| Entradas de ZIP | 2.048 |
| Hojas y páginas PDF | 256 y 250 |
| Bloques | 50.000 |
| Caracteres, total y por bloque | 6.000.000 y 500.000 |
| Tiempo de lectura | 60 segundos |
| Celdas de una selección | 100.000 |
| Importación de `.pliegomap` | 5 MiB |
