# Historial de cambios

## Sin publicar

### Añadido

- Modo rápido en 1 clic y niveles Micro, Medio y Macro.
- Lectura, ofuscación y restauración de PowerPoint (`.pptx`).
- Lectura de Excel con macros (`.xlsm`), que se exporta como `.xlsx` sin macros.
- Redacción destructiva de píxeles en imágenes.
- Caducidad de los mapas guardados y borrado de todos a la vez.
- Servidor MCP local con consulta opcional a Azure OpenAI.
- Despliegue en Azure App Service y, de forma opcional, en Azure Static Web Apps.
- Prueba de extremo a extremo del servidor MCP contra Azure OpenAI (`scripts/test-mcp-azure.mjs`) y sus resultados en `mcp/README.md`.
- Niveles «Lo justo», «Equilibrado» y «Máximo» aplicables a todas las columnas de una tabla durante la revisión.
- Manual de uso, arquitectura actual, despliegue, seguridad y guía de contribución.

### Corregido

- Con una red lenta, abrir un PDF fallaba a los 20 segundos aunque el lector se estuviera descargando.
- El detector de direcciones ocultaba también el principio de la línea siguiente.
- Los mapas con importes escalados se guardaban, pero no se podían volver a abrir: la aplicación indicaba que la contraseña era incorrecta. Afectaba a los niveles Medio y Macro y a las columnas escaladas a mano. Los mapas ya guardados se abren sin hacer nada, siempre que no hayan caducado.
- El workflow de Azure Static Web Apps fallaba en el paso de despliegue. Si falta el token, ahora compila, verifica y omite solo la publicación.

### Cambiado

- El servidor envía los archivos comprimidos y deja que el navegador guarde los que no cambian.
- Interfaz rehecha desde cero:
  - «Ocultar datos» y «Restaurar datos» están siempre en la cabecera.
  - La entrada pide solo el documento y si quieres revisarlo. Lo técnico pasa a «Más opciones».
  - La revisión de tablas usa una fila por columna. Lo transformado aparece en amarillo.
  - La descarga y el guardado del mapa están juntos, al principio del resultado.
  - Para restaurar, el texto y el documento comparten pantalla, sin pestañas.
- Los nombres que siempre hay que ocultar se pueden escribir sin indicar su tipo.
- `CODEOWNERS` ya no asigna la revisión obligatoria de una persona concreta.

## 0.1.0 · 2026-12-10

- Primera versión: Excel, Word, PDF, correo, texto e imágenes, con detección en español, OCR sin conexión, escalado proporcional y restauración.
