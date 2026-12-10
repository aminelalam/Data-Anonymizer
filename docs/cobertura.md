# Cobertura y límites de la versión local

Las comprobaciones automatizadas utilizaron documentos ficticios y Microsoft Edge en Windows. Las 216 conversiones del corpus familiar comparten doce familias, tres idiomas y seis formatos. Las variantes y traducciones están relacionadas entre sí. El [inventario y los oráculos](corpus.md) indican cómo reproducirlas.

| Entrada | Evidencia observada | Límites de interpretación o de copia |
|---|---|---|
| Texto pegado y TXT | Revisión, marcado manual y offsets UTF-16 con emoji y tilde combinada. Copia y restauración de tokens exactos. Decodificación errónea rechazada. | Los nombres fuera del diccionario en prosa requieren revisión. Las excepciones de conservación se aplican por ocurrencia. |
| Texto tabulado | Selección por celda, tabla y rango, comillas duplicadas, delimitadores dentro de una celda y huecos. Coincidencia entre 20.004 celdas del TSV y del libro de volumen. | Las tablas de salida son matrices JSON de cadenas. Leer siempre el valor visible. |
| XLSX | Cuatro hojas, dos ocultas en grados distintos, fila oculta, fórmulas con cero y sin caché, nombre de hoja, comentarios y enlaces. El portapapeles reproduce B2:D4 de la segunda hoja después de vincular las menciones. | Se conserva la coordenada física. Una fórmula sin caché muestra «valor no disponible». Las fórmulas y enlaces no se ejecutan. La tabla completa de la interfaz es el rectángulo de datos de la hoja. Los límites de una tabla concreta se pueden ajustar por rango. No se inspecciona el contenido interno de objetos, imágenes, macros y cachés auxiliares. La fidelidad de otros formatos numéricos de Excel queda sujeta a revisión. |
| PDF | El fixture mixto permite extraer texto de las páginas 1 y 3. La página 2 figura sin texto extraíble. Se leyeron también los 36 PDF familiares. Un PDF cifrado y otro truncado dieron error recuperable. | Sin OCR. El orden de lectura se reconstruye por posiciones y debe revisarse. Una página con texto puede contener información visual sin evaluar. |
| EML | Se analizaron participantes, asunto, alternativa de texto y HTML, historial y adjunto del fixture. Los adjuntos se enumeran localmente. El lector HTML es inerte. | La librería puede agregar partes MIME. La segmentación de firmas e historial es heurística. Los participantes, alternativas e historial señalados como opcionales requieren inclusión expresa. Los adjuntos y sus nombres quedan fuera de la exportación. |
| DOCX | Párrafos, celdas de tabla, encabezado, pie, comentario y cambios identificados en las partes OOXML del fixture. Lector SAX local elegido para mantener ubicación por parte, fila y celda en el worker. | Texto eliminado solo para revisión. Partes secundarias requieren inclusión expresa. Campos, metadatos, imágenes, geometría de celdas combinadas y cuadros de texto anidados quedan fuera de cobertura. |
| Descarga | TXT UTF-8, PDF y XLSX reconstruidos desde la selección validada. El XLSX tiene una hoja con las filas y columnas elegidas, o una columna de líneas para la prosa. Las credenciales suprimidas, el mapa, los comentarios y las fórmulas del documento original quedan fuera del libro. | Excel admite 32.767 caracteres por celda. Si la representación excede el límite se indica la celda y se ofrece TXT. Los valores cuyo formato o precisión numérica no pueden reproducirse desde la vista se guardan como texto. PDF usa Noto Sans local y paginación sencilla. |

## Rendimiento y admisión

En la prueba de descarga se cortó la red tras precargar los recursos, se seleccionó un rango con una fila oculta y se reabrió el XLSX. Se cotejaron las celdas con la vista aprobada y se inspeccionó el contenido del paquete para detectar fórmulas, referencias y datos de origen omitidos. En una comprobación adicional sobre una descarga ficticia, Microsoft Excel 16.0 abrió una sola hoja, mostró un número como `0,40`, conservó el identificador `00123` y trató `=2+2` como texto literal.

En Windows con un Intel Core Ultra 7 268V, Node 24.22.3 y Edge, dos importaciones consecutivas del libro de 5.000 registros tardaron **326 y 388 ms** hasta mostrar la revisión en una ejecución de Playwright. Cancelar y recuperar la entrada tardó **69 ms** en esa ejecución. El ensayo comprende el envío del fichero, el análisis y la actualización de pantalla. La vista presenta ventanas de 32 bloques y la cuadrícula de resultado hasta 8 × 6 celdas por ventana.

Los límites configurados son presupuestos preventivos. La medición anterior demuestra funcionamiento para el libro ensayado. Falta caracterizar la memoria máxima y ajustar los límites con una distribución más amplia de equipos y documentos.

| Recurso | Tope actual |
|---|---:|
| Archivo de entrada | 8 MiB |
| ZIP expandido total / parte | 32 MiB / 12 MiB |
| Entradas ZIP / hojas / páginas PDF | 2.048 / 256 / 250 |
| Bloques / hallazgos | 50.000 / 50.000 |
| Unidades UTF-16 por bloque / totales | 500.000 / 6.000.000 |
| Superficie de selección tabular | 100.000 celdas |
| Trabajo antes de cancelar desde el hilo principal | 60 segundos |

Se comprueban los bytes expandidos de Office. El coste interno de decodificar un objeto PDF depende de PDF.js y del navegador. La aplicación puede terminar el worker. La liberación física de memoria la controla el navegador.

## Privacidad, evaluación y comprobaciones pendientes

El servidor local aplica CSP también a la respuesta de cada worker. Playwright ejercita la ruta raíz y una subruta, la preparación en memoria y el corte de red. En la prueba con señuelos se observan peticiones del contexto y WebSockets de página. El soporte demostrado corresponde al navegador y las entradas ejecutadas. Falta una auditoría independiente de transporte del sistema operativo, de extensiones de terceros y de los perfiles en alojamientos reales.

El [experimento NER](../evaluacion/README.md) compara 18 TXT reservados y publica métricas por categoría e idioma. Los resultados automáticos de fuga impiden recomendar el uso sin revisión. La prueba de conciliación muestra que se puede conservar una diferencia de 200 EUR y su causa. Aún falta medir con consultores reales el tiempo de revisión, los casos resueltos y las fugas tras la intervención humana. La aplicación no envía documentos a una IA ni certifica anonimato.
