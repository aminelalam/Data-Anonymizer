# Casos de uso y aceptación

**Estado** · Plan para aprobación. Cada resultado descrito debajo es un resultado esperado. Durante la implementación se completará el corpus y se ejecutarán las pruebas. La aceptación del producto requerirá evidencia obtenida con la compilación de producción.

## Qué debe poder hacer una consultora

| Caso | Situación y acción | Resultado para la persona usuaria | Evidencia |
|---|---|---|---|
| CU-01 · Preparar una consulta rápida | Pega texto de una minuta, abre un TXT o pega una tabla con tabuladores. Revisa el contexto, sustituye el cliente y generaliza una fecha. | Puede elegir la parte que enviará por su cuenta y previsualizar cómo cambia la utilidad del texto. Si hay cero coincidencias, puede leer y marcar el original. | A2, A3, A7, A8 |
| CU-02 · Conciliar posiciones | Importa un libro completo. Identifica una persona en tres hojas, confirma los vínculos y elige un rango del segundo estado después de revisar. | Obtiene la discrepancia con sus unidades y las relaciones necesarias. Las ubicaciones y otras posiciones quedan en la revisión local. | A1, A2, A8 |
| CU-03 · Corregir identificaciones | Separa dos personas de igual nombre, vincula un alias, conserva un falso positivo y marca un hecho empresarial que revela al cliente. | Cada corrección tiene alcance explícito y se puede deshacer. La propuesta se reconstruye desde el original. | A3, A4, A7 |
| CU-04 · Revisar una propuesta documentada | Abre un PDF mixto o un Word con tabla y notas. Comprueba qué páginas o partes se pudieron leer. | Puede utilizar el texto identificado con cobertura suficiente y excluir partes ambiguas. Sabe qué sigue requiriendo lectura del original. | A5 |
| CU-05 · Consultar sobre un intercambio | Abre un correo con varias respuestas, dos cuerpos alternativos y un adjunto. Revisa destinatarios, asunto, historial y firma. | Puede compartir solo el fragmento aprobado y conocer las omisiones, con el adjunto y la imagen remota fuera de la salida. | A5, A6 |
| CU-06 · Entregar y recuperar contexto | Selecciona texto, celda, rango o tabla mediante teclado. Copia, o descarga si falla el portapapeles. Pega la respuesta en la acción de restauración. | Obtiene el contenido que aprobó. Decide cuándo copiar la respuesta restaurada tras inspeccionar los tokens conocidos y desconocidos. | A1, A7 |
| CU-07 · Cambiar de cliente | Sin conexión, cancela un análisis en curso, abre otro documento y cierra el caso. | Puede continuar trabajando sin que reaparezcan datos de la sesión anterior. | A5, A6, A7 |

## Material de prueba

En la implementación habrá un inventario en `tests/fixtures` con ID, semilla, receta, huella del archivo, idioma de cada fragmento, familia, variante, partes presentes y resultado esperado. Una anotación indicará bloque, ubicación, intervalo UTF-16, entidad, alias, categoría, criticidad, decisión de referencia y alcance de cualquier conservación. Se anotarán también negativos y hechos sensibles expresados en frases completas. Los nombres y dominios serán ficticios. Los informes de ejecución contendrán identificadores de caso, contadores y códigos de diferencia. El contenido de las muestras permanecerá en el material de prueba.

| ID previsto | Contenido sintético | Finalidad |
|---|---|---|
| F1 · conciliación ES | Libro con dos hojas visibles y una oculta, fila y columna ocultas, datos dispersos, alias en varias ubicaciones y rango B2:D4. Variante con hoja muy oculta. | A1, A2, A8 |
| F2 · minutas ES/CA/EN | Texto pegado y TXT con nombres repetidos, correo con alias, emoji, acentos combinados y token escrito por el autor. Variante tabulada con columnas estables. | A2, A3, A7 |
| F3 · controles ES | Documento con credencial ficticia repetida bajo un campo identificable, alias obligatorio en cabecera y controles negativos bajo etiquetas de campo. | A3, A4 |
| F4 · hilo CA/EN | EML multipart con participantes, asunto, alternativas HTML/texto, firma, cita en inglés, imagen remota con dirección señuelo y adjunto inerte con nombre señuelo. | A5, A6 |
| F5 · informe ES/CA | PDF con página de texto en dos columnas, página solo imagen y página con texto e imagen. Texto con palabras fragmentadas y referencia que cambia de sentido si se mezclan columnas. | A5, A6 |
| F6 · propuesta EN/ES | DOCX con párrafos, tabla de dos filas, encabezado, pie, comentario, revisión y vínculo. Anotar cada parte en el inventario de origen. | A5, A6 |
| F7 · ciclo de vida | Dos casos con identificadores disjuntos, archivos ordinarios truncados/cifrados, documento que rebasa un límite y variante con un parser opcional sin precargar. | A5, A6, A7 |
| F8 · evaluación reservada | Familias de documentos sintéticos con redacciones, entidades, alias y estructuras distintas de las usadas para ajustar las reglas. Incluir monolingües ES/CA/EN y fragmentos mixtos. | A8 |

## Ocho pruebas de aceptación

### A1 · Libro completo y selección final

Abrir F1 sin elegir hoja, rango ni pregunta. En el inventario de referencia figuran la misma persona en `Posición inicial!A2`, `Posición revisada!B3` y `Notas!C7` (hoja oculta), y un señuelo distinto en la fila oculta 9. Deben aparecer ubicación y visibilidad de todas esas menciones durante la revisión. Confirmar que las tres menciones son la misma persona y comprobar sus etiquetas en el resultado local. Repetir con la variante muy oculta y una columna oculta.

En la segunda hoja, B2:D2 contiene «Responsable», «Posición», «Importe» y las filas siguientes muestran las dos posiciones con la misma persona. La persona de B4 también se confirma. Seleccionar B2:D4 con teclado. El texto de copia de tabla propuesto es JSON compacto, una matriz de filas de cadenas visibles, sin metadatos, saltos finales ni cabeceras añadidas. La cadena completa esperada es

```text
[["Responsable","Posición","Importe"],["[PERSONA_1]","Inicial","100,00 EUR"],["[PERSONA_1]","Revisada","120,00 EUR"]]
```

Leer el portapapeles y compararlo carácter a carácter con esta referencia y con la vista previa. Repetir para una celda, un rango que no incluya cabecera y la tabla entera. Comprobar el foco, ancla y extremo del rango, selección con ratón equivalente y confirmación accesible del tamaño. El análisis de lo oculto no autoriza su inclusión. Una prueba aparte selecciona explícitamente contenido oculto revisado y comprueba exactamente qué cambia.

### A2 · Fidelidad del valor y de la geometría

Crear una fila con cero numérico, una celda vacía, texto «00123», fecha visible «15/03/2025», porcentaje «40%», decimal «0,40» y una celda con salto de línea, tabulador, comillas y barra vertical. Fijar los formatos numéricos en la receta y el entorno regional de referencia. Aprobar conservar esos valores. La serialización de esa única fila deberá ser

```text
[["0","","00123","15/03/2025","40%","0,40","línea 1\nlínea 2\t\"A|B\""]]
```

Un lector JSON ajeno al exportador debe recuperar siete celdas, las grafías y los caracteres originales. En el adaptador comprobar también los tipos, los valores numéricos y el formato visible, incluidas una variante de identificador numérico con formato de ceros y una fecha con el sistema de fechas alternativo del libro. Una fórmula con caché expone durante la revisión la fórmula y la procedencia de su valor. Al exportar solo entra el valor aprobado. Sin caché se muestra «valor no disponible». Una fila anterior ausente conserva las coordenadas de las posteriores y su hueco si pertenece al rango elegido. Agregar comentarios, nombre de hoja y enlace con señuelos distintos. Sus hallazgos llevan ubicaciones propias y el valor de una celda aprobada jamás arrastra el destino del vínculo ni el comentario.

Repetir la selección de un rango rectangular sobre texto tabulado y cotejar los campos, vacíos consecutivos y finales con un patrón anotado. Para TXT y texto pegado comparar por separado las dos entradas del mismo ejemplo y comprobar el aviso de una codificación no interpretable.

### A3 · Revisión y límites de las menciones

Fijar el orden de confirmación para obtener una referencia reproducible. Un bloque sintético contiene, con espacios en torno a cada barra, `🧭 Álex / Álex / Mar / alex@example.invalid / [PERSONA_1] / Nil Rierol.` El primer nombre contiene A seguida de U+0301. Su intervalo original UTF-16 es [3, 8). Reservar el token literal. Separar los dos homónimos por sus fichas documentales. Conservar el falso positivo «Mar» en esa ubicación. Sustituir todo el correo después de revisar las evidencias solapadas del correo y el alias. Marcar a mano «Nil Rierol», ausente del diccionario determinista de la prueba. Para el catálogo y orden de confirmación propuestos, el resultado exacto es

```text
🧭 [PERSONA_2] / [PERSONA_3] / Mar / [CORREO_1] / [PERSONA_1] / [PERSONA_4].
```

Verificar que la tilde desaparece junto con el nombre sustituido y que la puntuación queda intacta. Una decisión incompatible dentro del correo debe exigir resolver el conflicto antes de aprobar. En otro bloque, vincular un alias confirmado a la primera persona y comprobar que recibe su etiqueta. Ensayar el marcado de frase, celda y columna, y comparar el conjunto de ubicaciones afectadas con el inventario.

En documentos separados, ejercitar correos, teléfonos, DNI/NIE, IBAN y secretos con datos sintéticos, controles negativos y checksums válidos e inválidos. Bajo «DNI» un valor plausible con dígito/letra de control incorrecto conserva evidencia de formato y contexto para revisión. Un nombre probable conserva su origen y nivel de evidencia. Un documento sin hallazgos muestra «0 coincidencias con las reglas activas» y permite marcar manualmente una función singular o una frase empresarial. Comprobar el efecto visible de generalizar una fecha y un importe y la posibilidad de rechazar la propuesta.

### A4 · Supresión y comprobación independiente

F3 contiene el mismo marcador ficticio en dos campos de credencial. Suprimirlo en ambas ubicaciones. En una prueba unitaria, inspeccionar en memoria las claves y valores del mapa reversible y verificar la ausencia del marcador. En la interfaz, intentar restaurar su supuesto token y comprobar que no lo revela. El marcador tampoco debe aparecer en la cadena seleccionada.

En la prueba del validador, suministrar una representación de salida sintética donde un encabezado ya serializado recupera un alias cuya ocultación es obligatoria. Debe bloquearse la copia aunque el contenido de las filas sea válido. Añadir un homónimo conservado en una celda concreta y otro escrito indebidamente en una cabecera. Solo el primero tiene excepción con procedencia exacta. Repetir con acentos equivalentes, alias en dos fragmentos contiguos y controles críticos en la cadena final. Introducir en pruebas de contrato un bloque original, uno sin revisar y una revisión obsoleta. Todos deben rechazarse. Las referencias exactas, los inventarios manuales y los señuelos independientes permiten descubrir omisiones aunque el detector y el validador compartan un mismo punto ciego.

### A5 · Cobertura, errores y cancelación

| Entrada | Acciones y comprobaciones |
|---|---|
| EML F4 | Contrastar el inventario de partes MIME con participantes, asunto, cada cuerpo alternativo, historial, firma y adjunto omitido. Marcar las divisiones inciertas. Seleccionar un cuerpo y verificar que las alternativas no se concatenan por defecto. Mostrar HTML como contenido inerte. El adjunto, su nombre, las cabeceras técnicas y el destino remoto quedan fuera de la copia. El observador de red de A6 permanece a cero durante el caso precargado. |
| PDF F5 | Contrastar página a página con las tres páginas anotadas. Comprobar la frase de cada columna y el orden de los conceptos tras unir fragmentos. Donde el orden sea dudoso, señalarlo en la página y exigir revisión antes de incluir el texto. La página solo imagen queda sin texto extraído. La mixta identifica la limitación visual incluso cuando contiene texto. Solo el contenido procesado e identificado puede formar parte de la selección. |
| DOCX F6 | Contrastar el inventario de origen con los párrafos, celdas, encabezado, pie, comentario y revisión. Para cada parte verificar la capacidad declarada, la evidencia de lectura o el aviso de omisión o inventario indeterminado. Distinguir texto eliminado y vigente cuando el lector los exponga. El señalamiento de cobertura insuficiente debe impedir presentar el documento entero como inspeccionado. |
| Fallos F7 | Abrir un documento truncado, otro cifrado y otro por encima del límite. Comprobar mensaje recuperable con fase/ubicación segura y ausencia de una copia anterior habilitada. Abrir después un caso válido. Forzar en pruebas una respuesta tardía del caso cancelado después de abrir el nuevo y otra después de cerrar. Revisar progreso, resultado, etiquetas y botones del nuevo caso. Verificar terminación de workers y revocación de URLs temporales mediante instrumentos de prueba. |

Inspeccionar el hash del archivo de entrada antes y después de todas las operaciones. En I1 se ejecutan ya el caso de PDF y los fallos de sus formatos. En I2 se añaden EML y DOCX y se repite la batería del primer incremento.

### A6 · Sesión offline, comunicaciones y estado local

1. Servir una compilación de producción en loopback con base configurable. Verificar en las respuestas efectivas la política CSP del documento y la aplicable al worker. Capturar el inventario de recursos de confianza y tamaños al precargar **antes** de elegir fichero. Ejercitar la ruta configurada en un subdirectorio además de la raíz. La medición con cabeceras reales es específica de la modalidad de alojamiento probada.
2. Prueba offline. Usar un perfil de prueba limpio, precargar los recursos de los formatos anunciados y del modo elegido, cortar la red y mantener la página abierta. Abrir, revisar, exportar y restaurar en cada formato. Repetir en modo básico sin modelo. La ausencia de un recurso opcional deberá indicarse antes de abrir el fichero o desactivar solo la capacidad afectada.
3. Prueba de salida de datos independiente. Con la red del navegador habilitada y destinos limitados por el banco de pruebas local, instalar la observación antes de cargar la página. Usar señuelos diferentes en nombre de fichero, contenido, alias, nombre de adjunto y destino remoto. Observar peticiones de página/worker, pestañas nuevas, navegación, redirecciones, sockets y demás conexiones, apoyándose en eventos de navegador y registro de transporte local. Comprobar URL, cabeceras y cuerpo, así como sus formas codificadas habituales. La precarga admite únicamente recursos estáticos locales inventariados. Ya precargada la sesión, cualquier conexión de red iniciada por la app mientras maneja el caso hace fallar la prueba, aun si la bloquea la CSP. Una descarga local iniciada expresamente se verifica como tal. Ejercitar entrada, restauración, portapapeles denegado, cancelación y cierre.
4. Cotejar el estado del origen antes de abrir, después de cerrar y tras recargar **el mismo perfil**. Revisar cookies, almacenamiento local y de sesión, IndexedDB, Cache Storage y registros de service worker. Un caso ordinario deja el almacenamiento intacto. En la variante de guardado explícito, comprobar que solo persisten la referencia del mapa, la versión, la sal, el IV y las equivalencias cifradas. Reabrir con contraseña, comprobar la respuesta y eliminar la instantánea. Una descarga explícita y el portapapeles del sistema tienen ciclos de vida propios.
5. Validar el observador con un control positivo ajeno a la app que solo emita un marcador ficticio a loopback. Un intento conocido debe producir un fallo identificable. Guardar conteos, tipos de evento y resultado del cotejo. Evitar HAR, vídeos, volcados o trazas con los datos de la sesión. Registrar de forma expresa los canales o navegadores que no se lograron instrumentar.

Ejecutar la variante offline en un caso nuevo por archivo. Preparar su worker antes de cada corte de red y desactivar la caché HTTP en la prueba. El cierre del caso anterior libera sus recursos. La interceptación del contexto se complementará con la observación de transporte para cubrir rutas que no pasen por el interceptor. Para el diseño propuesto se comprobará la precarga en memoria y la ausencia de service workers registrados. [Red en Playwright](https://playwright.dev/docs/network) · [Aislamiento y eventos de BrowserContext](https://playwright.dev/docs/api/class-browsercontext)

### A7 · Copia, descargas, restauración y revisiones

Comparar en un navegador con permisos de prueba la cadena leída realmente del portapapeles con la referencia y con lo mostrado antes de copiar. En otro contexto denegar el permiso. Descargar TXT y comparar sus caracteres con esa misma selección. Descargar el PDF recién compuesto, abrirlo con un lector de prueba independiente del generador y comprobar texto, orden, caracteres y paginación de cadenas largas. Inspeccionar también metadatos, vínculos, objetos y archivos incrustados. Cualquier dato original fuera de la selección, nombre de origen o etiqueta interna de ubicación invalida la prueba. Comprobar visualmente una muestra con acentos, columnas y líneas envueltas.

En el caso de A3, pegar una respuesta con un token conocido, uno desconocido, el literal reservado, un token con otro uso de mayúsculas y una repetición del primero. Restaurar solo las coincidencias exactas conocidas del caso, mostrarlas en vista previa y señalar las desconocidas. En el núcleo probar un valor de restitución con texto con apariencia de token para verificar que los valores sustituidos no se recorren otra vez. Las supresiones y generalizaciones carecen de camino reversible. En otro caso sin ese mapa, el mismo texto permanece sin resolver salvo los tokens que realmente pertenezcan al nuevo caso. El operador debe identificar el caso de procedencia antes de pegar respuestas, ya que las etiquetas de dos casos podrían tener la misma grafía.

Volver desde resultado a revisión, cambiar una decisión y solicitar copia inmediatamente. Debe rechazarse incluso si llega una respuesta anterior del worker. Revalidar la selección y comparar la nueva cadena exacta. Cambiar selección también exige comprobar su nueva serialización antes de copiar. Si se admite edición libre del resultado, cualquier cambio invalida su aprobación.

### A8 · Utilidad, detección y rendimiento medidos por separado

**Utilidad.** En F1, una posición inicial de 100,00 EUR y otra revisada de 120,00 EUR pertenecen al mismo cliente sintético. Una nota aprobada explica que 20,00 EUR corresponden a un ajuste de transporte incorporado en la revisión. Preparar una selección para esta consulta que incluya ambas posiciones, la relación de cliente y la nota causal. El rango breve de A1 por sí solo carece del motivo. Pedir a una segunda persona que trabaje **solo** con la salida revisada y responda localmente «¿Qué cambió y por qué?». La rúbrica exige identificar las dos posiciones del mismo cliente, el aumento de 20,00 EUR, su sentido y la causa documentada. La referencia no permite deducir la identidad del cliente por nombre, alias o señuelos del caso. Registrar si el contexto residual aún lo singulariza. Repetir tras generalizar ambos importes al mismo intervalo y registrar si esa decisión impide explicar la magnitud exacta. No se necesita un chat externo para esta comprobación.

**Diseño de la comparación.** Congelar antes de medir la versión de las reglas, diccionario, modelo candidato, recursos, umbrales y anotaciones. Separar desarrollo/ajuste y evaluación por familias, con todas las variantes, traducciones y conversiones de una familia en el mismo grupo. Evitar que reaparezcan entidades o plantillas reservadas. En evaluación, aplicar al mismo corpus (a) reglas, validadores, diccionario y contexto, (b) esa misma base más el NER precargado y (c) revisión humana real sobre cada modalidad que se evalúe. Guardar resultados en columnas distintas. Un guion automático que imita clics se contabiliza como simulación. Si es viable, asignar documentos equivalentes a revisores distintos y alternar el orden para reducir el efecto de memoria.

| Qué medir | Regla de cálculo o registro que se publicará |
|---|---|
| Tamaño y cobertura | Familias, documentos, bloques y menciones anotadas por idioma, categoría, formato y criticidad. Mostrar cuántas partes reales del fixture se extrajeron y cuántas se perdieron. |
| Precisión y recall | Emparejamiento uno a uno de categoría e intervalo exactos en el original. TP, FP y FN por categoría e idioma. Precisión = TP/(TP+FP), recall = TP/(TP+FN). Denominador cero se informa como «sin muestra». Dar por separado la evaluación sobre texto extraído y de extremo a extremo, donde las omisiones de extracción generan FN. |
| Fuga crítica | Predefinir anotaciones críticas y literales/alias prohibidos antes de ejecutar. Contar documentos con al menos una fuga en el contenido que debía exportarse y total con contenido crítico previsto. Incluir una exportación de referencia obligatoria por documento para que una salida vacía o truncada no aparente éxito. Informar también bloqueos y omisiones de contenido necesario. |
| Relaciones y utilidad | Contar pares de menciones de entidades distintas fusionados y pares de una entidad separados por error, con denominadores. Registrar tareas resueltas/intentadas y elementos de rúbrica perdidos. |
| Trabajo humano | Minutos de revisión, correcciones manuales, falsos positivos descartados, identidades separadas y fugas residuales en la salida revisada. Declarar cuántos documentos se revisaron realmente y quién adjudicó desacuerdos mediante roles. |
| Rendimiento | Equipo, CPU/RAM, sistema, navegador y versión, build, recursos, tamaños comprimidos y expandidos, hojas, páginas, celdas pobladas y extensión dispersa. Registrar arranque en frío, precarga, análisis caliente, tiempo hasta selección, latencia máxima observable de interacción, memoria si es medible y demora hasta cancelación efectiva. Informar repeticiones y distribución, con motivos de mediciones ausentes. |

**Límites y decisión.** Medir tamaños crecientes y documentos dispersos con una cuadrícula extensa y pocas celdas. Incluir archivos densos ordinarios y pruebas alrededor de cada límite propuesto (inmediatamente antes, justo en él y después). Mantener topes preventivos durante los ensayos. Comparar cancelación durante lectura, análisis y transformación y medir si se mantienen utilizables la navegación y el cierre. Elegir límites de producción a partir de este equipo de referencia y de los resultados registrados.

Antes de abrir el corpus reservado, acordar con el responsable del producto qué mejora por categoría justifica el coste en CPU, memoria, precarga, tiempo humano y errores adicionales. Integrar NER solo si se verifican el origen y la licencia de pesos y runtime, la ejecución local en el equipo objetivo y el beneficio sobre la base en los idiomas anunciados. Si falla alguna condición, documentar el impedimento, los resultados disponibles y las categorías de revisión manual. Publicar tamaños de muestra, celdas sin muestras y límites de generalización junto a cada medición.

## Evidencia necesaria para aceptar un incremento

| Incremento | Entrega que se somete a prueba |
|---|---|
| I1 | Vitest para contratos A1–A4 y A7. Playwright sobre el build de producción para el ciclo completo de texto, TXT, tabulado, XLSX y PDF. A5 y A6 para esos formatos, selección por teclado, copia, descarga TXT/PDF y restauración. Medición inicial de escala y utilidad de la base. |
| I2 | Repetición íntegra de I1 y ejecución de A5, A6 y A7 con EML/DOCX. Matriz de cobertura actualizada con versión del lector, fixture, parte, observación, omisión y referencia al resultado. |
| I3 | A8 sobre familias reservadas y decisión documentada con datos. Repetir A5–A7 en los modos realmente anunciados y ejecutar todas las regresiones sobre el build final. |

Para cada A1–A8 se registrará estado («pendiente», «superado», «fallido» o «bloqueado»), variante, versión del build, entorno, fecha, comando reproducible, conteos y limitaciones. Un bloqueo de recurso opcional se documentará con su alcance. Un criterio obligatorio fallido mantiene abierto el incremento correspondiente. El futuro comando único operará sobre fixtures sintéticos locales y generará un resumen sin contenido documental. [Guía oficial de Vitest](https://vitest.dev/guide/)
