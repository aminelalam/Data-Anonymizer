# Documentos de prueba

Hay **232 documentos sintéticos** listos para importar. Puedes empezar por el [libro de conciliación](../tests/fixtures/documentos/aceptacion/libro.xlsx). Confirma que las cuatro apariciones de «Nila Bruma» corresponden a la misma persona. Selecciona B2:D4 de la segunda hoja y compara el texto con `resultadoTrasConfirmar` del [oráculo de aceptación](../tests/fixtures/oraculos/aceptacion.json). El libro contiene dos hojas visibles, una oculta y otra muy oculta. El contacto de la fila oculta 9 de la primera hoja debe aparecer en revisión y quedar fuera de la selección.

| Prueba | Archivo y observación esperada |
|---|---|
| Tipos y huecos | En la segunda hoja del libro, A12:J12 contiene cero, vacío, identificador textual, fecha, porcentaje, decimal, texto multilínea, fórmula con caché cero, fórmula sin caché e identificador numérico con formato de ceros. La caché ausente debe poder distinguirse del cero. |
| Solapamientos y decisiones | [Unicode](../tests/fixtures/documentos/aceptacion/unicode.txt) contiene un emoji, tilde descompuesta, dos homónimos, falso positivo, alias en correo, token literal y un nombre para marcado manual. [Caso mixto](../tests/fixtures/documentos/aceptacion/caso-mixto.txt) incluye alias, sistemas, proyecto, un cargo único y hechos de negocio. |
| Credenciales y validadores | [Secretos](../tests/fixtures/documentos/aceptacion/secretos.txt) contiene dos copias de la misma credencial ficticia. Verificar su ausencia en salida y mapa. [Identificadores](../tests/fixtures/documentos/aceptacion/identificadores.txt) contrasta un DNI con control correcto y otro incorrecto. Hay también NIE, IBAN y teléfono. [Texto sin coincidencias previstas](../tests/fixtures/documentos/aceptacion/sin-hallazgos.txt). |
| Tabla pegada | [TSV](../tests/fixtures/documentos/aceptacion/tabla.tsv) contiene tabulador y salto internos, comillas duplicadas, barra vertical y campo final vacío. |
| Cobertura parcial | [PDF mixto](../tests/fixtures/documentos/aceptacion/mixto.pdf) tiene tres páginas: texto, imagen, texto con imagen. [Correo](../tests/fixtures/documentos/aceptacion/correo.eml) contiene dos cuerpos, firma, historial, referencia remota bajo `.invalid` y un adjunto. [Word](../tests/fixtures/documentos/aceptacion/informe.docx) tiene tabla, cabecera, pie, comentario, texto insertado y eliminado. |
| Error y reinicio | En la carpeta de aceptación hay PDF cifrado con contraseña de prueba `ficticio`, PDF y XLSX truncados y TXT con UTF-8 inválido. Abrir después un documento válido para comprobar que los avisos y decisiones pertenecen al caso activo. |
| Escala y cancelación | [Libro de volumen](../tests/fixtures/documentos/aceptacion/volumen.xlsx) y [tabla equivalente](../tests/fixtures/documentos/aceptacion/volumen.tsv) contienen 5.000 registros de cuatro campos y una cabecera. Comprobar los extremos del rango, la respuesta de la interfaz y la cancelación. |

## Distribución y oráculos

Los 216 documentos de familias representan 12 tipos de expediente en castellano, catalán e inglés. Cada variante contiene 24 registros y aparece en seis formatos. Son **864 registros de familia antes de las conversiones**. Las traducciones y conversiones de cada familia están juntas en desarrollo o en evaluación. Los 16 documentos adicionales son los casos de aceptación y volumen.

Las seis familias de desarrollo y las seis reservadas para evaluación usan plantillas diferentes. Los TXT tienen 2.592 menciones anotadas entre ambas particiones en intervalos UTF-16 sobre el texto completo. Cada tupla contiene inicio, fin exclusivo y categoría. Las tres categorías anotadas son persona, cliente y correo. Las conversiones de un mismo caso están correlacionadas y una entidad puede aparecer en varios idiomas. Para obtener denominadores útiles, contar familias además de documentos. Las métricas de este corpus sintético no miden por sí solas el comportamiento con clientes reales. Los formatos no textuales de las familias tienen expectativas de contenido verificables, sin anotación exhaustiva de sus metadatos o de sus offsets.

- [Anotaciones TXT](../tests/fixtures/oraculos/anotaciones-txt.json)
- [Particiones e idiomas](../tests/fixtures/oraculos/familias.json)
- [Huellas de todos los documentos](../tests/fixtures/oraculos/sha256.json)

## Reproducir

Los archivos ya generados funcionan sin Python. Para regenerarlos desde la raíz del proyecto, usar Python en un entorno de desarrollo con los paquetes indicados. El generador reemplaza los archivos sintéticos con sus mismos nombres.

```powershell
py -m venv .venv-corpus
.\.venv-corpus\Scripts\python -m pip install -r tests/fixtures/requirements.txt
.\.venv-corpus\Scripts\python tests/fixtures/generar.py
.\.venv-corpus\Scripts\python tests/fixtures/verificar.py
```

Se ejecutaron dos regeneraciones consecutivas y se contrastaron las 232 huellas. Se comprobó con lectores de desarrollo el inventario del libro, la caché cero frente al valor ausente, las partes Word y MIME, las páginas del PDF y las 5.000 filas de volumen. Se cotejaron los intervalos anotados y los datos de las familias entre formatos. Estas comprobaciones acreditan el contenido de los documentos de prueba. La aplicación necesita además sus pruebas de importación, revisión, privacidad y exportación.

## Resultados observados con los lectores de la aplicación

Con Node 24 y Chromium de Microsoft Edge en Windows, la ejecución conjunta de los dos archivos de prueba superó **81 de 81 pruebas**. Se puede repetir desde la raíz del proyecto con `npm test -- tests/adapters/corpus.test.ts tests/adapters/pdf-corpus.test.ts`. En equipos sin Edge instalado en su ubicación habitual de Windows, el ensayo PDF usa el Chromium de Playwright. Se instala en desarrollo con `npx playwright install chromium`.

- La batería de 43 pruebas ejercita los lectores XLSX, DOCX, EML, TXT y TSV sobre sus 180 documentos de familias y los casos dirigidos. La selección B2:D4 se obtuvo aplicando las decisiones al motor y comparando su salida exacta con el oráculo manual. Se verificaron las cuatro apariciones de la persona, la exclusión de ocultos y la inclusión explícita de una celda oculta. Se contrastaron fila ausente, caché cero, fórmula sin caché, tipos, texto multilínea y 20.004 celdas del libro de volumen frente al TSV.
- Las 38 pruebas PDF compilan el worker real en memoria, lo sirven por HTTP en loopback con la CSP del proyecto y lo ejecutan en Chromium. Se comprobaron los 24 correos esperados en cada uno de los 36 documentos de familia, el inventario de páginas de la muestra mixta y los errores para muestras cifrada y truncada.
- En Word se contrastaron las seis celdas de la tabla y se distinguieron partes secundarias y texto eliminado. En correo se comprobó que un participante requiere selección explícita y que el adjunto sigue excluido incluso al pedir contenido secundario.

Este resultado mide los casos y oráculos descritos. La prueba de los PDFs familiares contrasta contactos recuperados y la del PDF mixto comprueba grupos de texto e indicaciones de cobertura visual. La muestra carece de maquetas complejas de varias columnas, tablas anidadas o miles de correos diferentes por expediente. Los tiempos de toda la suite dependen de la compilación y el arranque del navegador. Las pruebas de adaptadores por sí solas tampoco certifican latencia de la interfaz, comunicación de red, ausencia de reidentificación o rendimiento en otros equipos.
