# Guía de contribución

## Preparar el entorno

Necesitas Node.js 24, la versión que usa la integración continua.

```bash
npm ci
npm run prepare:offline
npm run dev
```

`prepare:offline` copia el OCR y ONNX Runtime a `public/` y descarga el modelo BETO. Sin él falla una prueba y no funcionan el OCR ni el nivel Macro.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm test` | Pruebas unitarias y de lectores con Vitest |
| `npm run build` | Comprueba tipos, compila y genera el inventario de licencias |
| `npm run serve` | Sirve `dist/` en `http://127.0.0.1:4173` |
| `npm run e2e` | Pruebas de navegador con Playwright. Usa `dist/`, así que compila antes |
| `npm run verify` | Pruebas, compilación y navegador, en ese orden |

En Windows, Playwright usa Microsoft Edge si está instalado. En otros sistemas ejecuta antes `npx playwright install chromium`.

## Dónde están las pruebas

| Carpeta | Contenido |
|---|---|
| `tests/core` | Motor, detectores, mapas, MCP y dataset de 15 escenarios |
| `tests/adapters` | Lectura del corpus y protecciones ante archivos dañados |
| `tests/e2e` | Flujos completos en el navegador |
| `tests/fixtures`, `tests/dataset` | Documentos sintéticos y resultados esperados |

Usa solo datos ficticios. No subas documentos reales, ni siquiera parcialmente ofuscados.

## Cambios habituales

**Añadir un formato.** Crea el lector en `src/adapters/`, regístralo en `parseDocument`, añade la reescritura en `rewriteSingleDocument` y la vuelta en `restoreDocumentFile`. Incluye una prueba de ida y vuelta.

**Añadir un patrón confidencial.** Ponlo en `src/detectors/rules.ts`. Si es crítico, añade también una comprobación independiente en `OutputGuard`. El servidor MCP tiene sus propias reglas en `mcp/pliego-mcp.mjs`, así que repite allí el cambio.

**Cambiar lo que guarda el mapa.** Prueba a guardarlo, cerrar el caso, abrirlo de nuevo y restaurar.

Antes de tocar el motor, lee las [reglas que no se deben romper](docs/arquitectura-actual.md#reglas-que-no-se-deben-romper).

## Enviar cambios

1. Ejecuta `npm run verify`.
2. Usa mensajes con el formato `tipo(ámbito): descripción`, por ejemplo `fix(mapas): abrir mapas con importes escalados`.
3. Actualiza `CHANGELOG.md` y la documentación afectada.

Un push a `deploy-azure` publica en producción. Consulta [Despliegue](docs/despliegue.md).
