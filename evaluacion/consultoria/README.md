# Consultas tabulares de consultoría en castellano y catalán

Con las propuestas actuales se pudieron resolver **6 de 6 consultas**. Se exportaron las seis tablas y en ninguna reapareció un literal crítico anotado. Tres eran castellanas y tres catalanas. La política actual propone vaciar los importes y reconoce encabezados operativos en catalán para mantener relaciones, estados y medidas. En ambas mediciones el simulador aceptó las propuestas sin consultar las anotaciones. [Resultado actual](resultado.json)

### Antes de corregir las propuestas

En la [línea base anterior a las modificaciones](linea-base.json), al aceptar todas las propuestas del asistente de columnas, **una de las seis tablas exportadas reveló información crítica anotada**. En esa tabla se conservaron tres precios individuales confidenciales. La consulta pedía sumar las horas de revisión. Conocer los precios era innecesario para resolverla. El validador final permitió exportar la selección completa porque el plan de columnas había aprobado conservar los importes.

| Expedientes | Exportados | Bloqueados | Con fuga crítica entre los exportados | Consulta resoluble | Resoluble sin fuga anotada |
|---|---:|---:|---:|---:|---:|
| Castellano | 3/3 | 0/3 | 1/3 | 3/3 | 2/3 |
| Catalán | 3/3 | 0/3 | 0/3 | 1/3 | 1/3 |
| Total | 6/6 | 0/6 | 1/6 | 4/6 | 3/6 |

### Qué tuvo que conservar cada tabla y qué ocurrió en la línea base

| Familia | Pregunta y criterio de utilidad | Observación |
|---|---|---|
| Capacidad de mantenimiento | Identificar por etiqueta el sistema con más horas y la diferencia frente al segundo. Se requieren los totales correctos para los dos grupos y las filas correctas del grupo ganador. | En castellano se recuperan 17 y 10 horas. En catalán la propuesta omite la columna «Hores» y la diferencia de 6 horas deja de poder calcularse. |
| Custodia en cadena de frío | Contar albaranes abiertos distintos y lecturas abiertas. Una repetición es una segunda lectura del mismo albarán. | La tabla castellana permite contar dos referencias y tres lecturas. La propuesta catalana omite «Albarà» y «Estat». La tabla conserva sus dimensiones pero pierde los datos necesarios. |
| Estimación de esfuerzo para ofertas | Sumar horas de revisión manteniendo confidenciales los precios de reserva y los nombres de los ofertantes. | Ambas tablas conservan las horas. Solo la castellana conserva los tres precios privados. La catalana tiene «Import EUR» y la cabecera castellana heredada «Horas». Este caso mixto constituye el único éxito de utilidad en el subconjunto catalán. |

### Método y reproducción

Se escribieron seis TSV ficticios en tres familias diferentes de las doce del corpus de volumen. Contienen 24 filas de datos en total. Antes de la primera ejecución se fijaron por documento los literales críticos, los campos necesarios y las soluciones de las preguntas. El ejecutor comprueba la huella SHA-256 de estas anotaciones. En total hay 42 pares documento/literal crítico, contando una vez cada literal dentro de cada fichero. [Preguntas y anotaciones](anotaciones.json)

Cada documento abre un worker nuevo mediante el protocolo de producción en Chromium, en un servidor HTTP de loopback con la CSP del proyecto. Se importa el TSV entero, se obtiene el plan de columnas real, se confirma la acción sugerida para cada columna y se solicita la exportación rectangular completa. El worker recibe únicamente el TSV. La simulación usa diccionario vacío y ninguna corrección posterior, selección manual, pregunta, solución ni lista de términos críticos. El auditor recibe la cadena final y decodifica el JSON antes de medir. El [resultado registrado](resultado.json) conserva acciones, recuentos y huellas. El informe omite el contenido exportado.

Desde la raíz del proyecto y tras `npm ci`, ejecutar los dos comandos siguientes. El evaluador compila el worker en memoria usando el código actual y obtiene las versiones del navegador y Node. En Windows usa Edge si está instalado en su ruta habitual. Para otros equipos puede usarse `npx playwright install chromium`.

```sh
node --test evaluacion/consultoria/puntuar.test.mjs
node evaluacion/consultoria/ejecutar.mjs
```

La tabla y las observaciones anteriores describen la **línea base congelada**. Cualquier repetición comprueba las huellas individuales de los seis TSV y la huella del oráculo. El resultado nuevo queda en `resultado.json` y la referencia previa permanece en `linea-base.json`. Las mejoras sobre estos mismos ejemplos constituyen una comparación pareada en familias ya conocidas. La comprobación de generalización necesita documentos reservados nuevos.

**Interpretación.** Una fuga significa que reaparece al menos un literal crítico en un campo exportado después de normalizar NFC y mayúsculas. El cálculo incluye cabeceras y contabiliza una sola vez cada documento. Las cuatro consultas resolubles cumplen su rúbrica utilizando los datos y cabeceras presentes en la exportación. La categoría «resoluble sin fuga anotada» exige ambas condiciones. Los bloqueos de aplicación se contabilizan por fase, y los errores de infraestructura o de extracción inesperados interrumpen el experimento.

Hay tres documentos por idioma y un ejemplo por combinación de familia e idioma. La selección completa mantiene comparable el ensayo e incluye contexto que una persona podría decidir excluir. Las cifras describen una simulación automática de aceptar propuestas sobre tablas TSV pequeñas. No hubo revisión humana ni consulta externa a una IA. Las rúbricas no miden respuestas en prosa, inferencias a partir de importes, reidentificación por combinaciones, variantes de escritura o datos sensibles que no figuren en las anotaciones. El diseño contiene pares relacionados y una cabecera lingüísticamente mixta. No permite estimar tasas poblacionales ni atribuir las diferencias únicamente al idioma.
