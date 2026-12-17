# Seguridad

## Qué protege Pliego

- **Los documentos no salen del navegador.** La aplicación web los procesa en un Web Worker y la política CSP solo permite conexiones con su propio origen.
- **Las credenciales detectadas se eliminan** y nunca se guardan en el mapa.
- **Cada salida se comprueba dos veces.** `OutputGuard` busca de nuevo los datos ocultados antes de permitir la copia o la descarga.
- **Los mapas se guardan cifrados** con AES-GCM de 256 bits y una clave derivada con PBKDF2-SHA-256 de 600.000 iteraciones.
- **Los archivos exportados se limpian** de macros, comentarios, metadatos de autor y miniaturas en los formatos de Office, y de EXIF y XMP en las imágenes.

## Qué no garantiza

- **No detecta todo.** En la [evaluación con 127 resoluciones judiciales](evaluacion/tab/README.md), 16 de 124 copias conservaban algún identificador directo después de aceptar todas las sugerencias, y todas conservaban pistas indirectas. Lee siempre la copia antes de enviarla.
- **Es seudonimización, no anonimización.** Quien tenga el mapa y su contraseña recupera los datos. El contexto también puede identificar a una persona.
- **El escalado conserva las proporciones.** Si alguien conoce una cifra real, puede deducir el factor y las demás.
- **El mapa depende de tu contraseña.** No hay forma de recuperarla. La referencia del mapa no se cifra.
- **No protege el equipo.** Las extensiones del navegador, el historial del portapapeles y las descargas quedan fuera de su control.

## Componentes que sí usan la red

| Componente | Cuándo | Qué envía |
|---|---|---|
| `npm run prepare:offline` | Al preparar la compilación | Nada tuyo. Descarga el modelo de Hugging Face |
| `pliego_consultar_azure_seguro`, del servidor MCP | Solo si se invoca y se configura | El texto ofuscado y la instrucción, al recurso de Azure OpenAI configurado |

## Comunicar una vulnerabilidad

No abras una incidencia pública con los detalles ni adjuntes documentos reales. Escribe de forma privada a la persona propietaria del repositorio, [@aminelalam](https://github.com/aminelalam), e incluye los pasos para reproducir el problema con datos ficticios.
