# Decisiones para aprobar la construcción

## Qué problema resolveremos

Una consultora necesita preguntar por una discrepancia, resumir un correo o comparar posiciones sin entregar al proveedor de IA el expediente original. El objetivo verificable es conservar las relaciones y los hechos **necesarios para la consulta**. Un cargo único, una fecha exacta y el detalle de una operación pueden identificar a un cliente aunque desaparezca su nombre. Reemplazar nombres por etiquetas reversibles es una técnica de seudonimización. La información adicional que permite atribuir los datos y la posibilidad de identificación por contexto siguen importando. [RGPD, artículo 4.5 y considerando 26](https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32016R0679)

La aplicación dará tres respuestas separadas: qué partes leyó, qué decisiones siguen pendientes y qué texto está aprobado para salir. Una hoja oculta puede estar analizada y quedar fuera de la copia. Una página sin texto puede estar inventariada y seguir sin analizar. Un resultado con cero detecciones requiere igualmente revisión.

## Decisiones de producto propuestas

| Decisión para validar | Consecuencia que verá la consultora |
|---|---|
| Un caso contiene un solo documento o pegado. La vinculación de menciones se realiza dentro de ese caso. | Las tres hojas de un libro comparten etiquetas. Al cerrar se pierde la correspondencia. Un expediente con varios archivos relacionados requeriría ampliar el diseño. |
| Incluir PDF con capa de texto y PDF mixto desde I1. | Se puede elegir el texto de páginas procesadas. Las zonas visuales quedan señaladas como pendientes de inspección humana. I2 amplía los formatos y vuelve a probar PDF. |
| Interpretar «descarga TXT y PDF» como dos salidas generadas desde la selección revisada. | El PDF nuevo contiene la selección aprobada con maquetación sencilla. No se reproducen las páginas, firmas, imágenes ni metadatos originales. |
| Copiar la tabla como matriz JSON compacta de filas de cadenas visibles. | El chat recibe límites de celda inequívocos cuando hay saltos de línea, comillas o tabuladores. Los encabezados se incluyen al seleccionarlos. No se promete pegado como celdas nativas en otra hoja de cálculo. |
| Una persona aprueba la revisión y la selección final. Los valores que necesita para razonar se pueden conservar intencionadamente. | Para detectar una diferencia de 200 EUR se pueden conservar ambos importes. Para responder sobre una tendencia quizá baste un intervalo. Las excepciones se aplican a las apariciones confirmadas. Las credenciales confirmadas se suprimen. |
| El modo offline cubre el caso preparado en una pestaña abierta. | Antes de elegir el archivo se pueden preparar localmente los formatos y recursos. Solo se anunciarán los que pasen la prueba con red cortada. Cerrada la pestaña o terminado el worker, habrá que preparar otro caso. |
| El detector estadístico será opcional y su inclusión dependerá de la evaluación. | El circuito determinista permite trabajar por sí solo. Cada idioma y categoría tendrá su propia evidencia. La revisión humana cubre hechos empresariales y relaciones singulares. |

## Orden de trabajo tras la aprobación

Para el primer contrato de entrada se propone TXT en UTF-8 estricto (con o sin BOM) y UTF-16 con BOM identificable. Una decodificación fallida indicará cómo volver a guardar el archivo. El texto tabulado usará tabulador como separador, comillas dobles para campos con separadores o saltos, comillas duplicadas para una comilla literal y finales de registro LF o CRLF. Conservará campos vacíos finales. Una sintaxis ambigua se podrá revisar como texto.

En el resultado de Excel se podrá escribir el rango por teclado. Para elegir una tabla con nombre se mostrarán sus límites si el lector los acredita. En una hoja sin tabla declarada la interfaz permitirá confirmar el rectángulo que se tratará como tabla. Ni una fila vacía intermedia ni un encabezado repetido deben recortar automáticamente la selección. La selección tabular serializa el dato visible aprobado como cadena. Para una fórmula sin caché se propone el texto explícito «valor no disponible», que deberá aparecer idéntico en la vista previa.

| Etapa | Trabajo concreto | Condición para avanzar |
|---|---|---|
| I1a. Recorrido mínimo | Preparar React, TypeScript estricto, Vite y lockfile. Implementar pegado y TXT con revisión, decisiones, transformación, validación independiente, copia, descarga y restauración. Definir las interfaces del worker con este primer recorrido. | Una corrección manual cambia la salida exacta. Un secreto repetido desaparece de la copia y del mapa. La aprobación caduca al modificar una decisión. |
| I1b. Tabla y libro completo | Añadir texto tabulado y XLSX sobre el mismo motor. Mantener coordenadas dispersas y estados de cobertura. Probar navegación por teclado y selección final. | Pasan las pruebas de hojas ocultas, filas ausentes, formato visible, fórmulas con y sin caché, y copia de B2:D4. |
| I1c. PDF y primera versión utilizable | Añadir extracción por página, PDF de salida, precarga de recursos, cancelación y controles del build estático. Medir límites de recursos en un equipo identificado. | Pasa la batería aplicable a I1 en producción, incluido PDF mixto, privacidad, cierre de caso y salida TXT/PDF ante fallo del portapapeles. Entregar este circuito antes de integrar los lectores de I2. |
| I2. Correo y Word | Incorporar PostalMime y Mammoth o justificar un lector OOXML alternativo. Ensayar partes omitidas, HTML inerte y documentos con tablas. | Pasa la batería de I1 y los recorridos EML/DOCX de I2 con cobertura local visible. Se actualiza la matriz con evidencias por versión. |
| I3. Evaluación y cierre | Comparar el motor determinista con la combinación de reglas y NER. Congelar el conjunto de evaluación y los criterios antes de medir. Preparar las tres variantes de despliegue manual. | Publicar la evaluación con denominadores, idiomas, fugas por documento, tiempos y prueba de utilidad. Si hay un impedimento para el modelo, documentarlo y entregar el motor determinista con sus resultados. |

**Alcance actualizado.** Se añadió el guardado cifrado del mapa de una selección y la restauración de su respuesta en otra sesión. OCR, reescritura de originales, arranque en frío sin conexión y expedientes con múltiples documentos quedan para futuras entregas. El procesamiento y la base funcionan en el navegador.

## Riesgos que requieren una comprobación temprana

| Duda de implementación | Ensayo que decide el diseño |
|---|---|
| ¿La biblioteca de Excel inventa un valor de caché, pierde una fórmula aislada o reconstruye mal el formato local? | Confrontar el modelo leído con partes OOXML de fixtures de autoría conocida y con una referencia visual preparada de antemano. Si falta información, consultar de forma acotada la parte XML relevante o declarar el valor inaccesible. No inferir un cero. |
| ¿Se puede imponer un límite a lo que se expande dentro de un lector? | Medir por separado bytes de entrada, expansión efectiva, estructuras retenidas y tiempo de cancelación. Un tamaño declarado en ZIP y un temporizador en el hilo ocupado son insuficientes. Exigir prelectura acotada de partes, presupuesto efectivo y cancelación exterior. Si no se pueden hacer cumplir los topes, restringir la ruta de lectura antes de anunciarla. |
| ¿El lector conserva el orden semántico de columnas y tablas? | Contrastar entradas con orden conocido. Mostrar la ubicación y dejar excluir bloques dudosos. Para una extracción ambigua se necesitará revisión explícita. |
| ¿El PDF de salida conserva exactamente el significado de la selección? | Probar paginación, texto ancho, acentos, símbolos, emoji y filas multilínea. Inspeccionar texto y metadatos de la descarga con un lector independiente del generador. Si una fuente local carece de glifo, indicar el punto y ofrecer TXT. Prohibir la sustitución silenciosa. |
| ¿La validación rechaza una fuga sin bloquear el homónimo que se decidió conservar? | Comparar la salida exacta y el origen de cada tramo con expectativas independientes, incluida una fuga introducida **después** de transformar. Comprobar el texto visible y la representación serializada de las celdas. |
| ¿El modo offline y las cabeceras funcionan con recursos cargados bajo demanda? | Antes de abrir datos, preparar rutas fijas del mismo origen para parser, worker, fuentes y recursos condicionales. Cortar red y procesar cada formato anunciado. Comprobar cabeceras del documento y del propio script del worker. Registrar las diferencias de alojamiento. |

## Mandatos de los tres subagentes

| Revisión | Pregunta que responde | Entregable y relevo |
|---|---|---|
| Requisitos | ¿Qué verá y podrá decidir la consultora, incluso ante un resultado parcial? | Requisitos identificados y matriz de cobertura. Calidad recibe las obligaciones por formato. |
| Arquitectura | ¿Hay algún camino por el que un dato crudo, una versión caducada o un mensaje de otro caso llegue a la exportación? | Contratos, ciclo de vida, fronteras de confianza y riesgos residuales. Ingeniería recibe invariantes concretos. |
| Aceptación | ¿Qué prueba independiente fallaría si el programa omitiera una fuga o cambiara un dato necesario para la consulta? | Casos de uso, oráculos, evaluación y condiciones de salida. Cada incremento devuelve a requisitos y arquitectura las discrepancias encontradas. |

## Qué significa dar el visto bueno

El visto bueno aprueba el flujo, el alcance de I1 y los criterios anteriores para comenzar a construir. **Las cifras de cobertura, los navegadores certificados, el tamaño máximo y la idoneidad del NER quedan abiertos hasta la medición.** En la entrega ejecutable se documentarán `npm ci`, `npm run dev -- --host 127.0.0.1`, `npm run build`, un único `npm run verify` para pruebas y el comando de servicio HTTP local de `dist/` con las cabeceras de producción. Son contratos de entrega futuros.
