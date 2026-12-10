# Qué debe poder hacer la consultora

**Estado: propuesta para validar.** El objetivo es que una consultora pueda preparar una consulta útil para una IA externa y ver exactamente qué información va a compartir. La decisión de copiar y la acción posterior de pegar en el chat corresponden a la persona que revisa el caso.

La expresión «anonimizar sin perder información» contiene dos promesas incompatibles con el flujo solicitado. Una etiqueta estable permite seguir a una persona entre hojas y el mapa local permite recuperar su nombre. Un cargo único o un hecho público pueden identificar al cliente incluso después de eliminar sus nombres. Generalizar un importe también puede impedir explicar una diferencia pequeña. El compromiso verificable es **seudonimizar las entidades confirmadas, mostrar el efecto de cada decisión y comprobar si la selección permite resolver la pregunta prevista**. La aplicación debe dejar revisar frases y hechos completos.

## Experiencia y condiciones de entrega

| Vista o acción | Qué hace la persona | Qué necesita ver para avanzar |
|---|---|---|
| Entrada | Prepara los recursos locales, pega texto o abre un documento completo. Puede cancelar el análisis. | Formatos disponibles, alcance del modo sin conexión y progreso por unidades conocidas. Excel empieza por el libro entero. |
| Revisión | Recorre el informe de extracción, los hallazgos y también los bloques sin hallazgos. Corrige detecciones y confirma decisiones. | En castellano, entidad propuesta, regla, ubicación, contexto y consecuencias del cambio. Se distinguen «partes procesadas», «hallazgos pendientes» y «resultado revisado». |
| Resultado | Tras la transformación, selecciona una porción del material aprobado, comprueba la vista previa y decide copiar o descargar. | Contenido final exacto y motivo localizado de cualquier bloqueo. Un cambio devuelve la aprobación al estado pendiente. |
| Restaurar respuesta | Con el caso abierto, pega la respuesta de la IA y revisa cómo se reconstruirían las referencias. | Correspondencias reconocidas, tokens desconocidos y vista previa local separada de la salida preparada para compartir. |

**Prioridad.** I1 es obligatorio para que la primera versión sea utilizable por sí sola. I2 amplía formatos sobre el mismo motor. En I3 es obligatoria la comparación del detector de entidades con el modo básico, mientras que incorporar un modelo depende de sus resultados y de su viabilidad local. La ampliación de mapas permite guardar voluntariamente las equivalencias cifradas de una selección y restaurar una respuesta tras cerrar el caso. OCR y reescritura de binarios nativos quedan para una fase posterior.

## Requisitos funcionales

| ID | Entrega | Comportamiento verificable |
|---|---|---|
| RF-01 | I1 | Un caso recibe texto pegado, TXT, texto tabulado, XLSX o PDF con capa textual. El análisis empieza por todo el contenido soportado del documento elegido. La primera pantalla de Excel permite abrir el libro sin elegir pregunta, hoja ni rango. |
| RF-02 | I1–I2 | Cada adaptador produce un informe de cobertura local por unidad relevante. Distingue procesado, procesado con limitaciones, omitido identificado, error localizado e inventario desconocido. Si no se conoce el denominador total, se indica. La copia parcial identifica en pantalla el subconjunto elegible. Si no hay bloques revisables, la copia queda inhabilitada. |
| RF-03 | I1 | Excel inspecciona hojas visibles, ocultas y muy ocultas, celdas pobladas en filas y columnas ocultas y componentes detallados en la matriz. Muestra hoja, coordenada y naturaleza del dato. Mantiene relación entre celda, encabezado y fila, incluso con huecos. Se inspeccionan fórmulas y enlaces como datos inertes. |
| RF-04 | I1 | En PDF se identifican páginas, fragmentos extraídos, dudas de orden y contenido visual que el lector no puede evaluar. Se puede revisar una página sin adjudicarle una cobertura visual por el mero hecho de contener texto. |
| RF-05 | I2 | En correo y DOCX se recorren las partes soportadas y se presenta el inventario local de omisiones que el lector pueda identificar. Los cuerpos alternativos del correo se revisan por separado. Se elige el contenido que se exportará sin duplicar por defecto la conversación. |
| RF-06 | I1, evaluación I3 | Reglas, validadores, contexto de campo y diccionario temporal con alias proponen coincidencias para correos, teléfonos, DNI/NIE, IBAN, secretos, personas, empresas, proyectos, sistemas e identificadores internos. Se explica el origen, también para nombres probables y valores con checksum incorrecto bajo un campo que sugiere DNI. Se evalúan textos en castellano, catalán, inglés y mezclas. |
| RF-07 | I1 | La revisión permite conservar, sustituir, generalizar o suprimir. Se puede marcar texto, frase, celda o columna, y examinar cada alcance antes de aplicar un cambio colectivo. Para cero resultados se muestra «0 coincidencias con las reglas activas» y el contenido sigue disponible para revisión manual. |
| RF-08 | I1 | Las coincidencias de una misma entidad confirmada comparten etiqueta dentro del caso. La persona puede vincular alias, separar homónimos y deshacer la vinculación. La igualdad literal solo propone una relación. Los solapamientos se muestran juntos con todos sus motivos y exigen resolver decisiones incompatibles. |
| RF-09 | I1 | Se parte siempre del original. Una sustitución reversible recibe una etiqueta tipada distinta de todo token reservado que ya figure en el documento. Al generalizar fechas o importes se ve el efecto sobre la precisión. Las credenciales confirmadas se suprimen en todas las ocurrencias confirmadas y quedan fuera del mapa reversible, al igual que las generalizaciones. |
| RF-10 | I1 | Un bloque exportable ha pasado por la revisión humana, aun cuando contenga cero coincidencias. Antes de transformar se resuelven los pendientes del contenido que se va a aprobar. Cambiar una decisión de entidad, alias o coincidencia invalida la vista previa y la salida que dependían de ella. |
| RF-11 | I1 | Solo en el resultado se elige qué copiar. En Excel se selecciona celda, rango rectangular o tabla de una hoja, también con teclado. La persona ve la hoja, los extremos del rango y el alcance efectivo. Cada valor oculto o procedente de una hoja oculta requiere inclusión explícita. Se respetan límites de fila y celda, huecos relevantes y formato de los valores aprobados. |
| RF-12 | I1 | Se valida independientemente la cadena final, incluidos encabezados, separadores y campos generados. Se bloquean literales y alias que reaparezcan contra la decisión vigente, así como secretos confirmados. Una conservación explícita autoriza solo la ocurrencia aprobada, incluso ante homónimos. Se presenta el punto de salida afectado para corregirlo. |
| RF-13 | I1 | La vista previa, el portapapeles y el TXT UTF-8 comparten el contenido aprobado. En tablas se propone JSON compacto, con filas y celdas delimitadas incluso si contienen saltos, comillas, barras y tabuladores. Si falla el portapapeles, están disponibles TXT y un PDF nuevo generado únicamente con la selección revisada, con nombres de descarga neutros. Verificar por separado el contenido del PDF generado y sus metadatos. |
| RF-14 | I1 y ampliación | La restauración opera en una sola pasada sobre las etiquetas y los números sustitutos completos de la selección. Las etiquetas desconocidas se señalan y las cifras ajenas se conservan. El mapa puede proceder del caso activo o de una instantánea local desbloqueada. La persona puede revisar y corregir la respuesta antes de copiarla. |
| RF-15 | I1–I2 | Cancelar o cerrar abandona el caso. Un error de lectura permite volver a entrada y abrir otro archivo sin heredar originales, resultados ni advertencias anteriores. Un fallo de portapapeles conserva la selección aprobada para descargarla. |

## Matriz de cobertura de entrada

«Pendiente» significa que todavía no existe evidencia de integración en esta aplicación. Al aceptar cada incremento habrá que sustituir ese estado por el resultado observado, el lector y su versión, el identificador de fixture, la fecha y las limitaciones reproducibles. El informe por documento se genera además en cada importación.

| Entrada | Cobertura prevista | Omisiones y decisiones que verá la persona | Demostrado |
|---|---|---|---|
| Texto pegado y TXT · I1 | Texto, párrafos y saltos de línea con ubicación recuperable. | La vista previa de entrada permite identificar una decodificación incorrecta. Un TXT ilegible se rechaza de forma recuperable. | Pendiente |
| Texto tabulado · I1 | Filas, columnas y celdas, incluidos huecos. Se conserva el texto de identificadores y su posición. | Documentar el dialecto admitido y su tratamiento de comillas, tabuladores y saltos internos. Si el texto es ambiguo, permitir revisarlo como texto sin inventar celdas. | Pendiente |
| XLSX · I1 | Todas las hojas, visibilidad de hoja, fila y columna, encabezados, nombre de hoja, celdas pobladas, tipo, valor visible, fórmula y caché distinguibles, comentarios y destinos de enlaces que exponga el lector. | Inventariar o declarar límite para macros, objetos, imágenes, cachés auxiliares y otras partes. Sin ejecución de fórmulas ni seguimiento de vínculos. Si falta un resultado en caché, mostrar «valor no disponible». La exportación utiliza valores revisados. Nombres de hojas, fórmulas, destinos y comentarios quedan fuera de la salida ordinaria. | Pendiente |
| PDF de texto y mixto · I1 | Texto extraíble por página con PDF.js y orden reconstruido sujeto a revisión. Registrar páginas sin texto, fragmentos y columnas ambiguas. | La cobertura visual queda indeterminada incluso en páginas con texto. Un PDF solo imagen informa de la ausencia de texto extraíble. Una página problemática no aporta contenido a la copia hasta quedar identificada y revisada. Repetir casos mixtos en I2. | Pendiente |
| EML · I2 | Con PostalMime, participantes, asunto y cuerpos de texto/plano y HTML inerte. Identificar firmas e historial cuando haya evidencia, manteniendo la revisión del texto completo si la separación es incierta. | Inventario de adjuntos omitidos solo visible localmente. No descargar imágenes, cargar referencias ni abrir adjuntos. Por defecto la salida excluye cabeceras técnicas y adjuntos. | Pendiente |
| DOCX · I2 | Párrafos y tablas con ubicación por parte, fila y celda, usando Mammoth u otro lector cuya elección se justifique. | Declarar para encabezado, pie, comentarios y revisiones si la parte se inspeccionó, se omitió o no pudo inventariarse. Explicitar el tratamiento de texto insertado y eliminado. El texto de elementos omitidos no es elegible para la copia. | Pendiente |

## Requisitos técnicos

| ID | Entrega | Contrato y forma de verificarlo |
|---|---|---|
| RT-01 | I1 | React, TypeScript estricto y Vite producen una compilación estática. Separar adaptadores, núcleo sin React ni DOM, detectores, interfaz, worker y fixtures. Los nuevos lectores invocan los mismos contratos y reglas del núcleo. |
| RT-02 | I1–I2 | Cada bloque tiene ID estable dentro del documento, tipo, ubicación, relación con bloques, visibilidad y original inmutable. En una celda son distintos valor, tipo, formato visible, fórmula y presencia de caché. La iteración dispersa conserva coordenadas y evita materializar la cuadrícula completa. |
| RT-03 | I1 | Un hallazgo conserva ID del bloque, categoría, evidencia, regla o modelo y rango semiabierto en unidades UTF-16 del original. Toda normalización que afecte a la coincidencia dispone de correspondencia con el original. Verificar tilde combinada, emoji y coincidencias anidadas con texto esperado independiente. |
| RT-04 | I1 | El exportador solo acepta bloques transformados y revisados de la revisión vigente. La selección y las decisiones determinan la aprobación de una representación concreta. Una revisión posterior, incluso en una operación asíncrona, no puede copiar una versión anterior. La validación comprueba procedencia y excepciones por ocurrencia además de ejecutar reglas críticas sobre la cadena final. |
| RT-05 | I1–I2 | El worker ejecuta las tareas costosas, emite progreso y mantiene el material voluminoso fuera de actualizaciones rutinarias de la interfaz. Cancelar o cerrar termina los workers del caso, revoca URL de objetos y descarta referencias a originales, hallazgos, mapas, diccionarios y resultados. Los mensajes tardíos se descartan por caso y revisión. El cierre no garantiza borrado físico del navegador. |
| RT-06 | I1–I3 y ampliación | Todos los recursos de ejecución residen en el despliegue. Los lectores se pueden preparar en memoria para trabajar sin conexión en la pestaña abierta. El procesamiento carece de backend, API de IA y telemetría. El guardado explícito cifra las equivalencias de la selección en IndexedDB. URLs, logs, errores e informes técnicos solo contienen diagnósticos sin contenido ni nombres privados. Evitar corrección ortográfica remota cuando la plataforma lo permita. |
| RT-07 | I1–I3 | Fijar versiones y lockfile, documentar origen, licencia y verificación de artefactos y recursos transitivos relevantes. Para XLSX usar la distribución oficial de SheetJS CE. Evaluar las dependencias con ejemplos sintéticos locales. Una versión o licencia sin verificar queda registrada como bloqueo para esa integración. |
| RT-08 | I1–I3 | Definir límites de bytes de entrada y expansión, bloques, celdas, páginas y tiempo a partir de mediciones reproducibles de CPU/navegador y memoria disponible. Verificar cancelación, UI utilizable, ausencia de copias completas por cambio y necesidad de mostrar únicamente filas visibles en pantalla. Registrar tamaño, volumen y tiempos en frío y caliente antes de anunciar capacidad. |
| RT-09 | I1–I2 | Preparar ejecución y servicio por HTTP local en loopback, build de producción, base relativa o configurable para GitHub Pages y configuración estática mínima para Cloudflare Pages y Vercel. Verificar cabeceras CSP en documento y workers para cada modalidad anunciada y documentar limitaciones del alojamiento. Cada perfil usa recursos locales bajo esa política. El despliegue es manual. |
| RT-10 | I1–I3 | Vitest verifica el núcleo y Playwright el recorrido sobre producción con su CSP. Fixtures ficticios reproducibles y resultados esperados independientes cubren las ocho familias de aceptación. La evaluación por idioma, categoría y familia de documentos separa resultados automáticos y tras revisión humana e informa de errores de fusión, utilidad, fugas críticas, tamaño de muestra y límites. |

## Incidencias y salida permitida

| Situación | Respuesta observable |
|---|---|
| Archivo cifrado, dañado, de tipo no admitido o por encima de un límite | Mensaje en castellano con etapa, parte si se conoce y acción para volver a entrada. Un fallo global impide usar residuos del análisis. |
| Partes ilegibles u omitidas dentro de un caso recuperable | La revisión muestra ubicación y motivo. Solo son elegibles bloques identificados, procesados y revisados. Los avisos de cobertura son locales. |
| Fórmula con caché ausente | La revisión muestra «valor no disponible». La vista previa representa la ausencia de valor de manera explícita y diferenciada de vacío y cero. |
| Hallazgo no resuelto, decisión incompatible o reaparición de un alias | Se indica el bloque afectado. La versión afectada queda pendiente hasta resolver y volver a validar. |
| Copia denegada por el navegador | Se mantiene la vista previa, con descarga TXT o PDF de la misma selección. El navegador, el equipo y el historial del portapapeles tienen su propio ciclo de vida. |
| Modelo opcional indisponible | Se indica qué detector está activo. El modo básico permite completar el flujo. |

## Trazabilidad con la aceptación solicitada

Los números remiten a las ocho pruebas del encargo. Cada prueba necesita una salida esperada o condición observable definida antes de ejecutar el sistema.

| Prueba | Requisitos principales | Evidencia que debe acompañar la entrega |
|---|---|---|
| 1 · Libro completo y copia B2:D4 | RF-01/02/03/08/11, RT-02/04 | Inventario esperado de hojas y hallazgos, referencias de celda y cadena exacta de la selección. |
| 2 · Fidelidad de valores | RF-03/11/13, RT-02 | Valores visibles esperados, ubicación, distinción entre vacío, cero, identificador y caché ausente. |
| 3 · Intervención humana y Unicode | RF-06/07/08/09/10, RT-03/04 | Decisiones por ocurrencia y resultado exacto tras resolver conflictos y colisión de etiquetas. |
| 4 · Secreto y alias en encabezado | RF-09/12/14, RT-04 | Ausencia del secreto en mapa y salida. Bloqueo independiente ante el encabezado contaminado. |
| 5 · Formatos, fallos y cancelación | RF-02/04/05/15, RT-05 | Cobertura por parte frente al inventario esperado y caso siguiente sin residuos. |
| 6 · Confinamiento y offline | RF-01/15, RT-05/06/09 | Dos ensayos distintos sobre el build. Uno procesa tras precargar y desconectar. Otro observa solicitudes, conexiones, navegación y almacenamiento con señuelos locales. |
| 7 · Copia y restauración | RF-10/11/12/13/14, RT-04 | Igualdad de vista previa y copia, respuesta restaurada esperada y bloqueo del resultado anterior. |
| 8 · Utilidad y rendimiento | RF-06/07/08/09, RT-07/08/10 | Informe medido en familias separadas con discrepancia explicable sin identificar al cliente. Documentar decisión del modelo y categorías sujetas a revisión. |
