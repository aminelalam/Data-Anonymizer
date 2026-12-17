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
- Manual de uso, arquitectura actual, despliegue, seguridad y guía de contribución.

### Corregido

- Los mapas con importes escalados se guardaban, pero no se podían volver a abrir: la aplicación indicaba que la contraseña era incorrecta. Afectaba a los niveles Medio y Macro y a las columnas escaladas a mano. Los mapas ya guardados se abren sin hacer nada, siempre que no hayan caducado.
- El workflow de Azure Static Web Apps fallaba en el paso de despliegue. Si falta el token, ahora compila, verifica y omite solo la publicación.

### Cambiado

- `CODEOWNERS` ya no asigna la revisión obligatoria de una persona concreta.

## 0.1.0 · 2026-12-10

- Primera versión: Excel, Word, PDF, correo, texto e imágenes, con detección en español, OCR sin conexión, escalado proporcional y restauración.
