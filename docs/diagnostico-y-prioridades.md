# Qué falló en Pliego y cómo comprobar las correcciones

## Estado actual del detector de texto libre

En los mismos 127 TXT de prueba de TAB, las copias que conservan una mención directa pasaron de 103 de 103 a 16 de 124. En 15 de esas 16 quedó algo más que el tratamiento profesional. Las 124 copias permitidas aún conservan pistas indirectas anotadas. El motor ahora reconoce nombres y expedientes por cómo se presentan y propone revisar sus repeticiones en todo el documento. El control final puede localizar la reaparición de un dato protegido. Un nombre desconocido puede pasar ambas comprobaciones. [Causas, cambios reproducibles y resultados por categoría](../evaluacion/tab/README.md)

| Prioridad | Qué falta incorporar | Cómo comprobarlo |
|---|---|---|
| 1 | Reconocer clientes y otras organizaciones, códigos alfanuméricos y nombres sin tratamiento. Proponer alias con una pregunta breve cuando haya duda. | Medir en documentos nuevos cuántas copias dejan nombres o códigos visibles y cuántas personas distintas se vinculan por error. |
| 2 | Revisar combinaciones de localidad, ocupación, fecha, cifra y hecho singular. Permitir generalizar el pasaje conservando lo necesario para la consulta. | Pedir a una persona que intente identificar al sujeto con la copia y a otra que resuelva la tarea empresarial con esa misma copia. |
| 3 | Priorizar las sugerencias de un detector local de entidades y agrupar las que puedan resolverse juntas. | Comparar fugas evitadas, falsas alarmas, número de decisiones, memoria y latencia en navegador. En desarrollo, spaCy añadió 22 aciertos directos y 2.138 propuestas fuera del texto anotado para proteger. |
| 4 | Reservar familias nuevas de informes, correos y tickets en castellano, catalán e inglés antes de ajustar las siguientes reglas. Incluir personas que usen la herramienta por primera vez. | Publicar por idioma las copias con fuga tras la automatización y tras la revisión humana, tiempo de revisión y consultas que pudieron resolverse. |

## El resultado que importa

Una consultora debe poder explicar una diferencia o agrupar incidencias sin revelar quién es su cliente. La unidad de éxito es **la consulta que todavía se puede resolver con la salida que realmente se copia**. Leer todas las celdas, resaltar algunos correos o impedir conexiones de red durante la sesión son condiciones necesarias. Por sí solas, no indican si el texto preparado revela identidades.

En la conversación hay dos críticas explícitas. La primera es que resulta imposible saber qué hacer ante una sucesión de celdas, categorías y campos de vinculación. Se pidió automatizar lo repetitivo y preguntar poco. La segunda es que las pruebas internas dieron una imagen demasiado optimista de la detección en documentos nuevos. También hay requisitos que se deben preservar al corregirlo: trabajar localmente, analizar el documento entero, conservar relaciones y valores útiles y dejar que la persona elija la copia final.

## Diagnóstico por causa

| Qué ocurrió | Por qué ocurrió | Consecuencia para la consultora |
|---|---|---|
| En TAB solo se propusieron cuatro cambios en 127 TXT. | Se comprobó que el adaptador había recuperado íntegro el texto. El detector se apoyaba en patrones de formato y en términos suministrados por la persona o por una cabecera de columna. La prosa importada no aporta esa cabecera. Faltaban pistas generales para nombres y fechas escritas, además de análisis de organizaciones, lugares y hechos singulares. | Abrir y procesar bien un documento podía desembocar en exportar prácticamente todo su contenido. |
| El botón de aprobar estaba disponible al resolver los hallazgos, incluso con cero detecciones. | El estado «pendiente» contaba únicamente lo que el detector ya conocía. El validador final protege decisiones y comprueba algunos patrones críticos. Desconoce qué persona o empresa designa una frase que nunca se marcó. | La pantalla trasladaba al usuario la responsabilidad de detectar las omisiones sin darle un recorrido claro para hacerlo. |
| Una hoja mostraba decenas de tarjetas con el mismo correo o ticket. | La vista principal reproducía el modelo interno de bloques, intervalos y entidades. La herramienta de corrección excepcional era también el flujo ordinario. Faltaba aprovechar el significado de la columna y la repetición de identificadores. | El esfuerzo aumentaba con el número de registros y daba pie a resolver dos apariciones de manera distinta. |
| Era difícil saber qué información convenía conservar. | La selección aparecía al final como coordenadas y texto serializado. Conservar una cifra, ocultar un ticket o eliminar una descripción tienen consecuencias distintas para una consulta de negocio. | Quitar demasiada información también estropea el resultado. Debe poder comprobarse, por ejemplo, si aún se pueden sumar dos duraciones del mismo ticket. |
| Pasaban muchas pruebas y seguían escapando identificadores. | El corpus tiene 232 archivos pero 216 son conversiones de doce familias en tres idiomas y seis formatos. Muchas pruebas comprueban geometría, exportación o decisiones ya conocidas. La comparación de NER anterior cubrió 18 TXT de plantilla. Los nombres sintéticos con números y los intervalos exactos limitan sus conclusiones. | Había evidencia de funcionamiento técnico. Faltaban evidencia de seguridad de la salida en textos nuevos y observaciones de usuarios principiantes. |
| «Anonimizar sin perder información» adelantaba una garantía imposible de deducir de las pruebas. | Las etiquetas preservan relaciones y algunas se pueden restaurar. Fechas, cargos, incidentes únicos o una descripción pueden identificar incluso sin nombres. TAB protege a una persona objetivo en textos jurídicos en inglés. Una consultora también necesita proteger clientes, proyectos y sistemas en castellano, catalán e inglés. | Hay que medir por separado detección, divulgación residual y utilidad para cada tarea e idioma. |

## Correcciones realizadas en esta revisión

- **Tablas.** Pliego propone una política por columna y muestra una muestra local de su contenido. Una propuesta aceptable se convierte en una tabla revisable con un clic. Tickets, códigos de sistema y correos iguales comparten etiqueta. Los nombres iguales se mantienen separados hasta que la persona confirma su relación. Para columnas desconocidas y descripciones se propone dejar sus valores en blanco. El usuario puede conservarlos si son necesarios. Se mantienen la corrección por celda, la selección de rango y la inclusión expresa de contenido oculto.
- **Texto libre.** La interfaz enseña el original, deja resolver en conjunto las coincidencias y permite quitar palabras seleccionándolas. Tras un cambio enseña el texto resultante. Se requiere confirmación de lectura antes de aprobar la prosa. Una confirmación programada o humana no acredita que hayan desaparecido las identidades.
- **Detección.** Se añadieron referencias de tickets, ciertos códigos internos, nombres precedidos por tratamientos y fechas con meses escritos. Son hipótesis acotadas y verificables con ejemplos sintéticos. Una persona mencionada sin tratamiento y una empresa descrita por su actividad siguen pudiendo pasar inadvertidas.
- **Interacción.** Se creó una skill personal de revisión guiada. Sus pruebas del producto comprueban el caso de 120 registros con seis columnas, repetición de etiquetas, conservación de segundos, exclusión inicial de una descripción, rectificación, teclado y anchuras de 390 y 1.200 píxeles. Otra prueba comprueba cómo marcar un nombre omitido en un documento con cero hallazgos. Se inspeccionó la vista de revisión en Edge. La validación con principiantes reales sigue pendiente.

## Repetición de TAB sobre producción

Mismos 127 TXT, sin diccionario. Se simularon la decisión de suprimir todas las sugerencias y la confirmación de lectura. Esta simulación **no** aporta juicio humano. Cada exportación aceptada se contrastó con los caracteres que deberían quedar después de las supresiones. El marcador oficial puntúa las propuestas de los 127 casos, incluidos los que después bloquea la exportación.

| Medida | Inicial | Segunda ejecución |
|---|---:|---:|
| Documentos con alguna propuesta | 4/127 | 127/127 |
| Menciones temporales cubiertas íntegramente | 0/2.728 | 1.823/2.728 |
| Menciones de persona cubiertas íntegramente | 0/1.121 | 7/1.121 |
| Menciones directas cubiertas íntegramente | 0/407 | 3/407 |
| Menciones cuasiidentificativas cubiertas íntegramente | 0/6.524 | 1.828/6.524 |
| Cobertura oficial de menciones | 0,0378 % | 38,75 % |
| Exportaciones bloqueadas por el control final | 0 | 24 |
| Exportaciones con una mención directa al menos parcialmente visible | 127/127 exportadas | 103/103 exportadas |

La mejora agregada se concentra en fechas. No se cubrió íntegramente ninguna de las 1.065 menciones de organización ni de las 494 de lugar. Los bloqueos se contabilizaron aparte. El efecto de las reglas sobre este conjunto ya conocido necesita una comprobación independiente antes de generalizarlo. Los rangos estrictos agrupan por posición las indicaciones de los anotadores. El evaluador oficial usa sus propios criterios por token y mención. [Datos de la repetición](../evaluacion/tab/resultados-revision.json) · [Evaluador oficial](../evaluacion/tab/metricas-revision.json) · [Metodología y línea base](../evaluacion/tab/README.md)

## Del menú de columnas a una copia comprobable

Se reprodujo el síntoma con una tabla ficticia. Al sustituir el cliente en una columna y conservar una descripción que repetía el nombre, la aplicación llegaba a Resultado sin tabla ni copia y enviaba la ubicación como un intervalo UTF-16. La pantalla ahora identifica hoja y celda, muestra las celdas cercanas en una vista local y permite vaciar esa celda, vaciar los valores de su columna cuando procede o abrir el original. La exportación se valida otra vez después de cada corrección. También se identificó un fallo de selección inicial en libros dispersos y con hojas ocultas. La selección inicial ahora parte de los datos visibles y se indica cuándo se ha limitado a una ventana.

Las opciones enseñan un ejemplo local antes y después. El resultado muestra los vacíos y permite recorrer todas las páginas de filas y columnas. La revisión guiada también ofrece compartir solo el año de fechas numéricas compatibles, o agrupar cuantías por magnitud cuando todos los valores se pueden interpretar. Para cantidades exactas se requiere una elección expresa en las columnas reconocidas como importes.

Se ensayaron seis consultas empresariales sintéticas. La política inicial dejaba tres precios de reserva en una tabla y perdía información necesaria en dos consultas catalanas. Con las correcciones se resuelven las seis en esas mismas familias y ninguna salida conserva un literal crítico anotado. En la versión de esa primera revisión, TAB dejó menciones directas en las 103 exportaciones autorizadas de prosa jurídica inglesa. [Evaluación empresarial](../evaluacion/consultoria/README.md) · [Medición histórica del flujo](../evaluacion/tab/resultados-flujo.json)

## Criterios de aceptación para las mejoras del producto

| Orden | Trabajo | Cómo decidir si se ha resuelto |
|---|---|---|
| 1 | **Mantener la prosa como revisión asistida.** Conservar lectura, marcado y comprobación de la copia. Explicar un bloqueo en el lugar que puede corregirse. | Ejecutar un documento con una identidad desconocida y probar que la persona puede encontrarla, corregirla y comprobar la salida. Registrar separadamente los bloqueos, las salidas útiles y las salidas con fuga. |
| 2 | **Ampliar la evaluación empresarial con familias reservadas nuevas.** Las seis primeras tablas ya se usaron para conocer fallos. Incluir informes en prosa, alias, organizaciones y hechos singulares. Separar por familia antes de ajustar los detectores y definir qué necesita cada consulta. | Publicar denominadores por categoría e idioma, menciones cubiertas por completo, documentos con fuga y consultas resolubles. Mantener TAB como regresión separada. |
| 3 | **Mejorar personas, clientes y referencias en contexto.** Comparar el motor actual con candidatos locales de reconocimiento de entidades y vinculación de menciones. Evaluar nombres sin tratamiento, abreviaturas, homónimos, nombres repetidos fuera de la misma columna y datos empresariales en frases completas. | Exigir que bajen las fugas por documento sobre la partición reservada y medir cuánto trabajo añaden los falsos positivos. Registrar memoria, latencia y licencia antes de elegir un modelo. Una subida global debida a fechas no resuelve esta prioridad. |
| 4 | **Validar la interfaz y la utilidad con consultores principiantes.** Entregar una tabla ficticia y pedir que expliquen una diferencia conservando solo lo imprescindible. Dejar que hagan la tarea sin enseñarles los botones. | Registrar dónde dudan, decisiones requeridas, tiempo, errores de copia y si pueden explicar la diferencia con la salida sola. Comparar la revisión guiada con la detallada. Publicar resultados humanos aparte de los automatizados. |
| 5 | **Decidir dónde se puede reducir más la intervención.** Acordar con el responsable qué tipos de tabla son previsibles y qué riesgo residual es aceptable. | Validar la política por columnas frente a excepciones y cambios de plantilla. Reducir preguntas solo en los perfiles que cumplan simultáneamente el objetivo de privacidad y el de utilidad. |

Para reproducir la segunda medición, seguir la guía de TAB y establecer `PLIEGO_TAB_RESULTADOS=evaluacion/tab/resultados-revision.json` y `PLIEGO_TAB_METRICAS=evaluacion/tab/metricas-revision.json` antes de ejecutar los dos evaluadores. Estos destinos conservan la línea base.
